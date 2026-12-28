import type { FastifyReply } from 'fastify';
import { createReadStream, existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { AgentConfig } from './config.js';
import { isRuntimeOverridePreferred } from './game-version.js';

export const MIME_BY_EXT: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.wasm': 'application/wasm',
  '.zip': 'application/zip',
  '.7z': 'application/x-7z-compressed',
  '.jsdos': 'application/octet-stream',
  '.gba': 'application/octet-stream',
  '.gb': 'application/octet-stream',
  '.gbc': 'application/octet-stream',
  '.smc': 'application/octet-stream',
  '.sfc': 'application/octet-stream',
  '.nes': 'application/octet-stream',
  '.n64': 'application/octet-stream',
  '.z64': 'application/octet-stream',
  '.v64': 'application/octet-stream',
  '.md': 'application/octet-stream',
  '.gen': 'application/octet-stream',
  '.chd': 'application/octet-stream',
  '.nds': 'application/octet-stream',
  '.bin': 'application/octet-stream',
  '.cue': 'text/plain; charset=utf-8',
  '.iso': 'application/octet-stream',
  '.gg': 'application/octet-stream',
  '.a26': 'application/octet-stream',
  '.vb': 'application/octet-stream',
  '.data': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8',
};

const ALLOWED_MAIL_MEDIA_EXTS = new Set(['.webp', '.ogg', '.png', '.jpg', '.jpeg', '.m4a', '.webm']);
const ALLOWED_GROKBOT_MEDIA_EXTS = new Set(['.webp', '.ogg']);

export function parseMultipartFormData(
  bodyBuffer: Buffer,
  contentTypeHeader: string
): { fields: Record<string, string>; files: Array<{ fieldName: string; filename: string; data: Buffer }> } {
  const boundaryMatch = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentTypeHeader);
  if (!boundaryMatch) throw new Error('Missing multipart/form-data boundary');
  const boundary = boundaryMatch[1] ?? boundaryMatch[2];
  const delimiter = Buffer.from(`--${boundary}`);
  const headerSep = Buffer.from('\r\n\r\n');

  const fields: Record<string, string> = {};
  const files: Array<{ fieldName: string; filename: string; data: Buffer }> = [];

  let offset = bodyBuffer.indexOf(delimiter);
  while (offset !== -1) {
    const partStart = offset + delimiter.length;
    if (bodyBuffer.subarray(partStart, partStart + 2).toString('utf8') === '--') break;
    const nextOffset = bodyBuffer.indexOf(delimiter, partStart);
    if (nextOffset === -1) break;

    let partBodyStart = partStart;
    if (bodyBuffer[partBodyStart] === 13 && bodyBuffer[partBodyStart + 1] === 10) partBodyStart += 2;
    let partEnd = nextOffset;
    if (partEnd >= 2 && bodyBuffer[partEnd - 2] === 13 && bodyBuffer[partEnd - 1] === 10) partEnd -= 2;

    const partSlice = bodyBuffer.subarray(partBodyStart, partEnd);
    const sepIdx = partSlice.indexOf(headerSep);
    if (sepIdx !== -1) {
      const headersRaw = partSlice.subarray(0, sepIdx).toString('utf8');
      const data = partSlice.subarray(sepIdx + 4);
      const dispMatch = /Content-Disposition:\s*form-data;([^\r\n]+)/i.exec(headersRaw);
      if (dispMatch) {
        const nameMatch = /name="([^"]+)"/i.exec(dispMatch[1]);
        const fileMatch = /filename="([^"]*)"/i.exec(dispMatch[1]);
        const fieldName = nameMatch?.[1] ?? 'field';
        if (fileMatch) files.push({ fieldName, filename: fileMatch[1], data });
        else fields[fieldName] = data.toString('utf8');
      }
    }
    offset = nextOffset;
  }

  return { fields, files };
}

export interface StreamableStaticAsset {
  filePath: string;
  size: number;
  mtimeMs: number;
  contentType: string;
}

export function buildWeakEtag(size: number, mtimeMs: number): string {
  return `W/"${size}-${Math.trunc(mtimeMs)}"`;
}

export function sendStreamWithEtag(
  reply: FastifyReply,
  asset: StreamableStaticAsset,
  cacheControl: string
) {
  const etag = buildWeakEtag(asset.size, asset.mtimeMs);
  reply.header('ETag', etag);
  reply.header('Cache-Control', cacheControl);
  const inmRaw = reply.request?.headers?.['if-none-match'];
  const inm = Array.isArray(inmRaw) ? inmRaw.join(',') : inmRaw;
  if (inm && inm.split(',').some((tok) => tok.trim() === etag || tok.trim() === '*')) {
    return reply.code(304).send();
  }
  reply.header('Content-Type', asset.contentType);
  reply.header('Content-Length', String(asset.size));
  return reply.send(createReadStream(asset.filePath));
}

export function createStaticMediaHelpers(config: AgentConfig) {
  async function resolveMailMediaAsset(filename: string): Promise<StreamableStaticAsset | null> {
    if (!filename || filename.includes('..') || filename.includes('/') || filename.includes('\\')) return null;
    const clean = path.basename(filename);
    const ext = path.extname(clean).toLowerCase();
    if (!ALLOWED_MAIL_MEDIA_EXTS.has(ext)) return null;
    const mediaDir = path.resolve(config.mailMediaDir);
    const fullPath = path.resolve(mediaDir, clean);
    if (!fullPath.startsWith(mediaDir + path.sep)) return null;
    try {
      const st = await fs.stat(fullPath);
      if (!st.isFile()) return null;
      return {
        filePath: fullPath,
        size: st.size,
        mtimeMs: st.mtimeMs,
        contentType: MIME_BY_EXT[ext] ?? 'application/octet-stream',
      };
    } catch {
      return null;
    }
  }

  async function resolveGrokbotMediaAsset(filename: string): Promise<StreamableStaticAsset | null> {
    if (!filename || filename.includes('..') || filename.includes('/') || filename.includes('\\')) return null;
    const clean = path.basename(filename);
    const ext = path.extname(clean).toLowerCase();
    if (!ALLOWED_GROKBOT_MEDIA_EXTS.has(ext)) return null;
    const mediaDir = path.resolve(config.grokbotMediaDir);
    const fullPath = path.resolve(mediaDir, clean);
    if (!fullPath.startsWith(mediaDir + path.sep)) return null;
    try {
      const st = await fs.stat(fullPath);
      if (!st.isFile()) return null;
      return {
        filePath: fullPath,
        size: st.size,
        mtimeMs: st.mtimeMs,
        contentType: MIME_BY_EXT[ext] ?? 'application/octet-stream',
      };
    } catch {
      return null;
    }
  }

  async function serveMailMediaFile(filename: string): Promise<{ buffer: Buffer; contentType: string } | null> {
    if (!filename || filename.includes('..') || filename.includes('/') || filename.includes('\\')) return null;
    const clean = path.basename(filename);
    const ext = path.extname(clean).toLowerCase();
    if (!ALLOWED_MAIL_MEDIA_EXTS.has(ext)) return null;
    const mediaDir = path.resolve(config.mailMediaDir);
    const fullPath = path.resolve(mediaDir, clean);
    if (!fullPath.startsWith(mediaDir + path.sep)) return null;
    try {
      const buffer = await fs.readFile(fullPath);
      return { buffer, contentType: MIME_BY_EXT[ext] ?? 'application/octet-stream' };
    } catch {
      return null;
    }
  }

  async function serveGrokbotMediaFile(filename: string): Promise<{ buffer: Buffer; contentType: string } | null> {
    if (!filename || filename.includes('..') || filename.includes('/') || filename.includes('\\')) return null;
    const clean = path.basename(filename);
    const ext = path.extname(clean).toLowerCase();
    if (!ALLOWED_GROKBOT_MEDIA_EXTS.has(ext)) return null;
    const mediaDir = path.resolve(config.grokbotMediaDir);
    const fullPath = path.resolve(mediaDir, clean);
    if (!fullPath.startsWith(mediaDir + path.sep)) return null;
    try {
      const buffer = await fs.readFile(fullPath);
      return { buffer, contentType: MIME_BY_EXT[ext] ?? 'application/octet-stream' };
    } catch {
      return null;
    }
  }

  async function resolveAppBundleFile(slug: string, wildcardPath: string): Promise<StreamableStaticAsset | null> {
    if (!/^[a-z0-9-]+$/.test(slug)) return null;
    const relRaw = (wildcardPath || 'index.html').replace(/\\/g, '/').replace(/^\/+/, '');
    if (!relRaw || relRaw.includes('..') || relRaw.includes('\0')) return null;

    const appsDir = path.resolve(config.appsRoot, slug);
    const starterDir = path.resolve(config.starterGamesDir, slug);
    const preferRuntime = await isRuntimeOverridePreferred(appsDir, starterDir);
    const candidateRoots = preferRuntime ? [appsDir, starterDir] : [starterDir, appsDir];
    for (const root of candidateRoots) {
      const target = path.resolve(root, relRaw);
      if (!target.startsWith(root + path.sep) && target !== root) continue;
      try {
        const stat = await fs.stat(target);
        const finalFile = stat.isDirectory() ? path.join(target, 'index.html') : target;
        const finalStat = stat.isDirectory() ? await fs.stat(finalFile) : stat;
        if (!finalStat.isFile()) continue;
        const ext = path.extname(finalFile).toLowerCase();
        return {
          filePath: finalFile,
          size: finalStat.size,
          mtimeMs: finalStat.mtimeMs,
          contentType: MIME_BY_EXT[ext] ?? 'application/octet-stream',
        };
      } catch {
        // try next root
      }
    }
    return null;
  }

  async function sendAppBundleReply(
    slug: string,
    wildcardPath: string,
    reply: FastifyReply,
    cacheControl = 'public, max-age=60, must-revalidate'
  ) {
    const asset = await resolveAppBundleFile(slug, wildcardPath);
    if (!asset) return reply.code(404).send({ ok: false, error: 'App asset not found' });
    return sendStreamWithEtag(reply, asset, cacheControl);
  }

  async function resolveStarterFile(relRaw: string): Promise<StreamableStaticAsset | null> {
    const rel = (relRaw || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (!rel || rel.includes('..') || rel.includes('\0')) return null;

    // Prefer runtime-updated copy under appsRoot/<slug> ONLY when newer than bundled starterGamesDir
    const slashIdx = rel.indexOf('/');
    const firstSeg = slashIdx > 0 ? rel.slice(0, slashIdx) : rel;
    const subRel = slashIdx > 0 ? rel.slice(slashIdx + 1) : 'index.html';
    if (firstSeg && /^[a-z0-9-]+$/.test(firstSeg) && firstSeg !== '_sdk' && firstSeg !== 'guides') {
      const overrideRoot = path.resolve(config.appsRoot, firstSeg);
      const bundledSlugRoot = path.resolve(config.starterGamesDir, firstSeg);
      const useOverride = await isRuntimeOverridePreferred(overrideRoot, bundledSlugRoot);
      const overrideTarget = path.resolve(overrideRoot, subRel || 'index.html');
      if (useOverride && (overrideTarget.startsWith(overrideRoot + path.sep) || overrideTarget === overrideRoot)) {
        try {
          const stat = await fs.stat(overrideTarget);
          const finalFile = stat.isDirectory() ? path.join(overrideTarget, 'index.html') : overrideTarget;
          const finalStat = stat.isDirectory() ? await fs.stat(finalFile) : stat;
          if (finalStat.isFile()) {
            const ext = path.extname(finalFile).toLowerCase();
            return {
              filePath: finalFile,
              size: finalStat.size,
              mtimeMs: finalStat.mtimeMs,
              contentType: MIME_BY_EXT[ext] ?? 'application/octet-stream',
            };
          }
        } catch {
          // Fall back to bundled starterGamesDir
        }
      }
    }

    const root = path.resolve(config.starterGamesDir);
    const target = path.resolve(root, rel);
    if (!target.startsWith(root + path.sep)) return null;
    try {
      const stat = await fs.stat(target);
      const finalFile = stat.isDirectory() ? path.join(target, 'index.html') : target;
      const finalStat = stat.isDirectory() ? await fs.stat(finalFile) : stat;
      if (!finalStat.isFile()) return null;
      const ext = path.extname(finalFile).toLowerCase();
      return {
        filePath: finalFile,
        size: finalStat.size,
        mtimeMs: finalStat.mtimeMs,
        contentType: MIME_BY_EXT[ext] ?? 'application/octet-stream',
      };
    } catch {
      return null;
    }
  }

  async function sendStarterFileReply(
    relRaw: string,
    reply: FastifyReply,
    cacheControl = 'public, max-age=60, must-revalidate',
    notFoundError = 'Game file not found'
  ) {
    const asset = await resolveStarterFile(relRaw);
    if (!asset) return reply.code(404).send({ ok: false, error: notFoundError });
    return sendStreamWithEtag(reply, asset, cacheControl);
  }

  async function serveStarterFile(relRaw: string) {
    const asset = await resolveStarterFile(relRaw);
    if (!asset) return null;
    try {
      const buffer = await fs.readFile(asset.filePath);
      return { buffer, contentType: asset.contentType };
    } catch {
      return null;
    }
  }

  async function serveShellDistPath(urlPath: string, reply: FastifyReply) {
    const distRoot = path.resolve(config.shellDistDir);
    if (!existsSync(distRoot)) {
      return reply.code(404).send({ ok: false, error: 'Shell dist not built yet' });
    }
    const stripped = urlPath.replace(/^\/shell(?:\/|$)/, '/');
    const requestedRel = stripped === '/' || stripped === '' ? 'index.html' : stripped.replace(/^\/+/, '');
    if (requestedRel.includes('..') || requestedRel.includes('\0')) {
      return reply.code(403).send({ ok: false, error: 'Forbidden' });
    }
    const candidate = path.resolve(distRoot, requestedRel);
    const servePath =
      candidate.startsWith(distRoot + path.sep) && existsSync(candidate) && !requestedRel.endsWith('/')
        ? candidate
        : path.join(distRoot, 'index.html');
    try {
      const st = await fs.stat(servePath);
      if (!st.isFile()) return reply.code(404).send({ ok: false, error: 'Shell bundle not found' });
      const ext = path.extname(servePath).toLowerCase();
      const cacheControl =
        ext === '.html' || ext === '.htm'
          ? 'public, max-age=0, must-revalidate'
          : 'public, max-age=3600';
      return sendStreamWithEtag(
        reply,
        {
          filePath: servePath,
          size: st.size,
          mtimeMs: st.mtimeMs,
          contentType: MIME_BY_EXT[ext] ?? 'application/octet-stream',
        },
        cacheControl
      );
    } catch {
      return reply.code(404).send({ ok: false, error: 'Shell bundle not found' });
    }
  }

  return {
    resolveMailMediaAsset,
    resolveGrokbotMediaAsset,
    serveMailMediaFile,
    serveGrokbotMediaFile,
    resolveAppBundleFile,
    sendAppBundleReply,
    resolveStarterFile,
    sendStarterFileReply,
    serveStarterFile,
    serveShellDistPath,
  };
}

export type StaticMediaHelpers = ReturnType<typeof createStaticMediaHelpers>;
