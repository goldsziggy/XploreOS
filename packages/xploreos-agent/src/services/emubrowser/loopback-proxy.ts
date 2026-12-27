import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { createWriteStream, existsSync } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import {
  ASSET_FETCH_TIMEOUT_MS,
  EJS_CORE_TO_LIBRETRO,
  EMUBROWSER_USER_AGENT,
  FETCH_TIMEOUT_MS,
  IMAGE_MIME_BY_EXT,
  MAX_IMAGE_BYTES,
  MAX_RUNTIME_ASSET_BYTES,
} from './types.js';
import { encodeUpstreamAssetUrl, validateRuntimeAssetPath, validateSiteAssetPath } from './url-validator.js';

export interface ProxyContext {
  origin: string;
  jsDosCdnBase: string;
  coversDir: string;
  runtimeDir: string;
  fetchImpl: typeof fetch;
}

export async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  url: string,
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<Response> {
  return fetchImpl(url, {
    method: 'GET',
    redirect: 'follow',
    headers: { 'User-Agent': EMUBROWSER_USER_AGENT, Accept: '*/*' },
    signal: AbortSignal.timeout(timeoutMs),
  });
}

const MAX_CONCURRENT_COVER_FETCHES = 6;
let activeCoverFetches = 0;
const coverWaitQueue: Array<() => void> = [];
const coverFetchInFlight = new Map<
  string,
  Promise<{ buffer: Buffer; contentType: string; cacheHit: boolean }>
>();

async function withCoverFetchSlot<T>(task: () => Promise<T>): Promise<T> {
  if (activeCoverFetches >= MAX_CONCURRENT_COVER_FETCHES) {
    await new Promise<void>((resolve) => {
      coverWaitQueue.push(resolve);
    });
  }
  activeCoverFetches += 1;
  try {
    return await task();
  } finally {
    activeCoverFetches -= 1;
    const next = coverWaitQueue.shift();
    if (next) next();
  }
}

export async function getCachedEmuBrowserCover(
  ctx: ProxyContext,
  rawCoverPath: string
): Promise<{ buffer: Buffer; contentType: string; cacheHit: boolean }> {
  const validated = validateSiteAssetPath(rawCoverPath, { allowQueryItokOnly: true, requireImageExt: true });
  const ext = validated.ext || '.webp';
  const hash = crypto.createHash('sha256').update(validated.normalizedPath).digest('hex');
  const cachePath = path.resolve(ctx.coversDir, `${hash}${ext}`);
  if (!cachePath.startsWith(ctx.coversDir + path.sep)) {
    throw new Error('Cover cache path escapes covers directory');
  }

  if (existsSync(cachePath)) {
    const buffer = await fs.readFile(cachePath);
    return { buffer, contentType: IMAGE_MIME_BY_EXT[ext] ?? 'image/webp', cacheHit: true };
  }

  const existing = coverFetchInFlight.get(cachePath);
  if (existing) {
    return existing;
  }

  const pending = withCoverFetchSlot(async () => {
    if (existsSync(cachePath)) {
      const buffer = await fs.readFile(cachePath);
      return { buffer, contentType: IMAGE_MIME_BY_EXT[ext] ?? 'image/webp', cacheHit: true };
    }
    const upstreamUrl = encodeUpstreamAssetUrl(validated.normalizedPath, ctx.origin);
    const res = await fetchWithTimeout(ctx.fetchImpl, upstreamUrl, ASSET_FETCH_TIMEOUT_MS);
    if (!res.ok) throw new Error(`Failed to fetch EmuBrowser cover (HTTP ${res.status})`);
    const contentTypeHeader = (res.headers.get('content-type') ?? '').toLowerCase();
    if (contentTypeHeader && !contentTypeHeader.startsWith('image/')) {
      throw new Error(`Upstream cover did not return an image (${contentTypeHeader})`);
    }

    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
      throw new Error('Upstream cover image size out of allowed bounds');
    }

    await fs.mkdir(ctx.coversDir, { recursive: true });
    const tmp = `${cachePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    await fs.writeFile(tmp, buffer);
    await fs.rename(tmp, cachePath);

    return {
      buffer,
      contentType: IMAGE_MIME_BY_EXT[ext] ?? (contentTypeHeader.split(';')[0] || 'image/webp'),
      cacheHit: false,
    };
  }).finally(() => {
    if (coverFetchInFlight.get(cachePath) === pending) {
      coverFetchInFlight.delete(cachePath);
    }
  });

  coverFetchInFlight.set(cachePath, pending);
  return pending;
}

export interface ResolvedRuntimeAssetFile {
  filePath: string;
  size: number;
  mtimeMs: number;
  contentType: string;
  cacheHit: boolean;
}

async function writeResponseToFileCapped(
  res: Response,
  destPath: string,
  maxBytes: number,
  tooLargeMsg: string
): Promise<void> {
  if (!res.body) {
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length > maxBytes) throw new Error(tooLargeMsg);
    await fs.writeFile(destPath, buffer);
    return;
  }

  const nodeStream = Readable.fromWeb(res.body as unknown as import('node:stream/web').ReadableStream);
  const out = createWriteStream(destPath);
  let totalBytes = 0;

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      nodeStream.destroy();
      out.destroy();
      reject(err);
    };
    nodeStream.on('data', (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) fail(new Error(tooLargeMsg));
    });
    nodeStream.on('error', (err) => fail(err instanceof Error ? err : new Error(String(err))));
    out.on('error', (err) => fail(err instanceof Error ? err : new Error(String(err))));
    out.on('finish', () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    });
    nodeStream.pipe(out);
  });
}

export async function resolveRuntimeAssetFile(
  ctx: ProxyContext,
  rawWildcard: string
): Promise<ResolvedRuntimeAssetFile> {
  const validated = validateRuntimeAssetPath(rawWildcard, {
    emubrowserOrigin: ctx.origin,
    jsDosCdnBase: ctx.jsDosCdnBase,
  });
  const cachePath = path.resolve(ctx.runtimeDir, validated.cacheRelPath);
  if (!cachePath.startsWith(ctx.runtimeDir + path.sep)) {
    throw new Error('Runtime cache path escapes runtime directory');
  }

  if (existsSync(cachePath)) {
    const st = await fs.stat(cachePath);
    if (st.isFile()) {
      return {
        filePath: cachePath,
        size: st.size,
        mtimeMs: st.mtimeMs,
        contentType: validated.contentType,
        cacheHit: true,
      };
    }
  }

  const candidateUrls = [validated.upstreamUrl, ...validated.fallbackUpstreamUrls];
  let res: Response | null = null;
  let lastStatus = 0;
  let lastErr: unknown = null;
  for (const url of candidateUrls) {
    try {
      const attempt = await fetchWithTimeout(ctx.fetchImpl, url, ASSET_FETCH_TIMEOUT_MS);
      if (attempt.ok) {
        res = attempt;
        break;
      }
      lastStatus = attempt.status;
    } catch (err) {
      lastErr = err;
    }
  }
  if (!res) {
    if (lastStatus > 0) throw new Error(`Runtime asset unavailable (HTTP ${lastStatus})`);
    throw lastErr instanceof Error ? lastErr : new Error('Runtime asset unavailable');
  }

  const contentLengthHeader = Number(res.headers.get('content-length') ?? 0);
  if (Number.isFinite(contentLengthHeader) && contentLengthHeader > MAX_RUNTIME_ASSET_BYTES) {
    throw new Error('Runtime asset exceeds maximum size cap');
  }

  await fs.mkdir(path.dirname(cachePath), { recursive: true });
  const tmp = `${cachePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    await writeResponseToFileCapped(
      res,
      tmp,
      MAX_RUNTIME_ASSET_BYTES,
      'Runtime asset exceeds maximum size cap'
    );
    await fs.rename(tmp, cachePath);
  } catch (err) {
    await fs.unlink(tmp).catch(() => {});
    throw err;
  }

  const st = await fs.stat(cachePath);
  return {
    filePath: cachePath,
    size: st.size,
    mtimeMs: st.mtimeMs,
    contentType: validated.contentType,
    cacheHit: false,
  };
}

export async function resolveRuntimeAsset(
  ctx: ProxyContext,
  rawWildcard: string
): Promise<{ buffer: Buffer; contentType: string; cacheHit: boolean }> {
  const asset = await resolveRuntimeAssetFile(ctx, rawWildcard);
  const buffer = await fs.readFile(asset.filePath);
  return { buffer, contentType: asset.contentType, cacheHit: asset.cacheHit };
}

export async function prewarmRuntime(
  ctx: ProxyContext,
  engine: 'emulatorjs' | 'js-dos',
  opts?: { ejsCore?: string; jsDosBackend?: string }
): Promise<boolean> {
  if (engine === 'emulatorjs') {
    const requiredAssets = ['data/loader.js', 'data/emulator.min.js', 'data/emulator.min.css'];
    const optionalAssets = [
      'data/compression/extract7z.js',
      'data/compression/libunrar.js',
      'data/compression/extractzip.js',
      'data/compression/unzip.js',
    ];
    const libretroCore = opts?.ejsCore ? EJS_CORE_TO_LIBRETRO[opts.ejsCore] : undefined;
    if (libretroCore) {
      optionalAssets.push(
        `data/cores/reports/${libretroCore}.json`,
        `data/cores/${libretroCore}-wasm.data`,
        `data/cores/${libretroCore}-legacy-wasm.data`
      );
    }
    let coreOk = true;
    await Promise.all(
      requiredAssets.map(async (asset) => {
        try {
          await resolveRuntimeAssetFile(ctx, asset);
        } catch {
          coreOk = false;
        }
      })
    );
    await Promise.all(optionalAssets.map((asset) => resolveRuntimeAssetFile(ctx, asset).catch(() => {})));
    return coreOk;
  }

  const requiredAssets = ['js-dos/js-dos.js', 'js-dos/js-dos.css', 'js-dos/emulators/emulators.js'];
  const optionalAssets =
    opts?.jsDosBackend === 'dosbox'
      ? ['js-dos/emulators/wdosbox.js', 'js-dos/emulators/wdosbox.wasm']
      : ['js-dos/emulators/wdosbox-x.js', 'js-dos/emulators/wdosbox-x.wasm'];
  let coreOk = true;
  await Promise.all(
    requiredAssets.map(async (asset) => {
      try {
        await resolveRuntimeAssetFile(ctx, asset);
      } catch {
        coreOk = false;
      }
    })
  );
  await Promise.all(optionalAssets.map((asset) => resolveRuntimeAssetFile(ctx, asset).catch(() => {})));
  return coreOk;
}

export async function streamDownloadToFile(
  fetchImpl: typeof fetch,
  upstreamUrl: string,
  destPath: string,
  maxBytes: number,
  timeoutMs: number
): Promise<number> {
  const res = await fetchWithTimeout(fetchImpl, upstreamUrl, timeoutMs);
  if (!res.ok) throw new Error(`Download failed (HTTP ${res.status}) for ${upstreamUrl}`);
  const contentLength = Number(res.headers.get('content-length') ?? 0);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new Error(`File exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB)`);
  }

  if (!res.body) {
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0) throw new Error('Downloaded file is empty');
    if (buf.length > maxBytes) {
      throw new Error(`File exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB)`);
    }
    await fs.writeFile(destPath, buf);
    return buf.length;
  }

  const nodeStream = Readable.fromWeb(res.body as unknown as import('node:stream/web').ReadableStream);
  const out = createWriteStream(destPath);
  let totalBytes = 0;

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      nodeStream.destroy();
      out.destroy();
      reject(err);
    };
    nodeStream.on('data', (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        fail(new Error(`File exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB)`));
      }
    });
    nodeStream.on('error', (err) => fail(err instanceof Error ? err : new Error(String(err))));
    out.on('error', (err) => fail(err instanceof Error ? err : new Error(String(err))));
    out.on('finish', () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    });
    nodeStream.pipe(out);
  });

  if (totalBytes === 0) throw new Error('Downloaded ROM payload was empty');
  return totalBytes;
}

export async function downloadImageToFile(
  fetchImpl: typeof fetch,
  origin: string,
  sitePath: string,
  destBasePath: string
): Promise<string | null> {
  try {
    const validated = validateSiteAssetPath(sitePath, { allowQueryItokOnly: true, requireImageExt: true });
    const ext = validated.ext || '.webp';
    const upstreamUrl = encodeUpstreamAssetUrl(validated.normalizedPath, origin);
    const res = await fetchWithTimeout(fetchImpl, upstreamUrl, ASSET_FETCH_TIMEOUT_MS);
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0 || buf.length > MAX_IMAGE_BYTES) return null;
    const destFile = `${destBasePath}${ext}`;
    await fs.writeFile(destFile, buf);
    return path.basename(destFile);
  } catch {
    return null;
  }
}
