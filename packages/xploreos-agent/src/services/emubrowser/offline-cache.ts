import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { AppManifest, EmuBrowserConsoleId } from '@xploreos/shared';
import { fetchWithTimeout } from './loopback-proxy.js';
import { parseConsoleCatalogHtml } from './metadata-scraper.js';
import { buildEmulatorJsIndexHtml, buildNativePsxPackageExtras } from './theater-isolator.js';
import {
  CONSOLE_BY_ID,
  CRAWL_CONCURRENCY,
  EMUBROWSER_CONSOLES,
  FETCH_TIMEOUT_MS,
  PROTECTED_BUILTIN_SLUGS,
  SLUG_RE,
  humanizeSlug,
  type EmuBrowserServiceDeps,
  type InstalledAppMetaFile,
  type ParsedCatalogEntry,
  type PersistedCatalogFile,
} from './types.js';

export async function loadCatalogFromDisk(catalogFile: string): Promise<PersistedCatalogFile | null> {
  if (!existsSync(catalogFile)) return null;
  try {
    const raw = await fs.readFile(catalogFile, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedCatalogFile>;
    if (parsed && Array.isArray(parsed.items) && typeof parsed.fetchedAt === 'string') {
      return {
        version: 1,
        fetchedAt: parsed.fetchedAt,
        items: parsed.items as ParsedCatalogEntry[],
      };
    }
  } catch {
    // Ignore corrupt cache file and re-crawl
  }
  return null;
}

export async function saveCatalogToDisk(
  dataDir: string,
  catalogFile: string,
  catalog: PersistedCatalogFile
): Promise<void> {
  await fs.mkdir(dataDir, { recursive: true });
  const tmp = `${catalogFile}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(catalog), 'utf8');
  await fs.rename(tmp, catalogFile);
}

export async function crawlAllConsoles(
  fetchImpl: typeof fetch,
  origin: string
): Promise<{ items: ParsedCatalogEntry[]; failedConsoles: string[] }> {
  const queue = [...EMUBROWSER_CONSOLES];
  const perConsoleItems = new Map<EmuBrowserConsoleId, ParsedCatalogEntry[]>();
  const failedConsoles: string[] = [];

  const worker = async () => {
    while (queue.length > 0) {
      const consoleMeta = queue.shift();
      if (!consoleMeta) break;
      try {
        const res = await fetchWithTimeout(fetchImpl, `${origin}/games/${consoleMeta.id}`, FETCH_TIMEOUT_MS);
        if (!res.ok) {
          failedConsoles.push(`${consoleMeta.id}:HTTP_${res.status}`);
          continue;
        }
        const html = await res.text();
        perConsoleItems.set(consoleMeta.id, parseConsoleCatalogHtml(html, consoleMeta.id));
      } catch (err) {
        failedConsoles.push(
          `${consoleMeta.id}:${err instanceof Error ? err.message.slice(0, 60) : 'fetch_error'}`
        );
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(CRAWL_CONCURRENCY, EMUBROWSER_CONSOLES.length) }, () => worker())
  );

  const seen = new Set<string>();
  const combined: ParsedCatalogEntry[] = [];
  for (const meta of EMUBROWSER_CONSOLES) {
    for (const item of perConsoleItems.get(meta.id) ?? []) {
      const key = item.pagePath.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      combined.push(item);
    }
  }

  return { items: combined, failedConsoles };
}

export async function mapInstalledByPagePathAndSlug(
  appsRoot: string,
  apps: AppManifest[]
): Promise<{ byPagePath: Map<string, string>; bySlug: Set<string> }> {
  const bySlug = new Set<string>(apps.map((a) => a.slug));
  const byPagePath = new Map<string, string>();

  await Promise.all(
    apps
      .filter((a) => (a.runner === 'webapp' && a.webapp?.mode === 'local-bundle') || a.runner === 'retro')
      .map(async (app) => {
        const metaPath = path.join(appsRoot, app.slug, 'emubrowser.json');
        if (!existsSync(metaPath)) return;
        try {
          const parsed = JSON.parse(await fs.readFile(metaPath, 'utf8')) as Partial<InstalledAppMetaFile>;
          if (typeof parsed.pagePath === 'string' && parsed.pagePath) {
            byPagePath.set(parsed.pagePath.toLowerCase(), app.slug);
          }
        } catch {
          // ignore unreadable meta file
        }
      })
  );

  return { byPagePath, bySlug };
}

export async function syncInstalledEmuBrowserBundles(opts: {
  appsRoot: string;
  kidPort: number;
  deps: EmuBrowserServiceDeps;
  nativePsxAvailable: boolean;
  log: (level: 'info' | 'warn' | 'error', message: string) => void;
}): Promise<{ upgradedNativePsx: string[]; refreshedHtml: string[] }> {
  const upgradedNativePsx: string[] = [];
  const refreshedHtml: string[] = [];
  if (!existsSync(opts.appsRoot)) return { upgradedNativePsx, refreshedHtml };

  const nativePsxReady = opts.nativePsxAvailable && typeof opts.deps.registerRetroGame === 'function';
  const appBySlug = new Map(opts.deps.listApps().map((a) => [a.slug, a]));

  let entries: string[];
  try {
    entries = await fs.readdir(opts.appsRoot);
  } catch {
    return { upgradedNativePsx, refreshedHtml };
  }

  for (const dirName of entries) {
    if (dirName.startsWith('.') || dirName === '_sdk') continue;
    const appDir = path.join(opts.appsRoot, dirName);
    const metaPath = path.join(appDir, 'emubrowser.json');
    if (!existsSync(metaPath)) continue;

    let meta: Partial<InstalledAppMetaFile>;
    try {
      meta = JSON.parse(await fs.readFile(metaPath, 'utf8')) as Partial<InstalledAppMetaFile>;
    } catch {
      continue;
    }
    if (meta.source !== 'emubrowser' || !meta.slug || !meta.romFile || !meta.consoleId) continue;

    const consoleMeta = CONSOLE_BY_ID.get(meta.consoleId);
    if (!consoleMeta) continue;
    const slug = meta.slug;
    const title = meta.title || humanizeSlug(slug);
    const existing = appBySlug.get(slug);
    if (!existing) continue;

    if (meta.engine === 'emulatorjs') {
      const indexPath = path.join(appDir, 'index.html');
      try {
        const curHtml = existsSync(indexPath) ? await fs.readFile(indexPath, 'utf8') : '';
        if (!curHtml.includes('xploreos-emu-v2')) {
          const files = await fs.readdir(appDir);
          const biosFilename = files.find((f) => /^bios\.[a-z0-9]+$/i.test(f)) ?? null;
          const coverFilename = files.find((f) => /^cover\.[a-z0-9]+$/i.test(f)) ?? null;
          const nextHtml = buildEmulatorJsIndexHtml({
            slug,
            title,
            ejsCore: consoleMeta.defaultCore,
            romFilename: meta.romFile,
            biosFilename,
            coverFilename,
          });
          await fs.writeFile(indexPath, nextHtml, 'utf8');
          refreshedHtml.push(slug);
        }
      } catch {
        // Best-effort wrapper refresh
      }
    }

    if (meta.consoleId === 'psx') {
      const mediaPath = path.join(appDir, meta.romFile);
      if (!existsSync(mediaPath)) continue;

      if (nativePsxReady && opts.deps.registerRetroGame) {
        const extras = buildNativePsxPackageExtras(slug, title, consoleMeta.platformLabel);
        const alreadyUpgraded =
          existing.runner === 'retro' &&
          existing.retro?.engine === 'psx' &&
          existing.retro.mediaPath === mediaPath &&
          existing.retro.launchExe === extras.launchExe;
        if (!alreadyUpgraded) {
          opts.deps.registerRetroGame({
            slug,
            title: existing.title || title,
            subtitle: existing.subtitle,
            economyTier: existing.economyTier,
            engine: 'psx',
            mediaPath,
            launchExe: extras.launchExe,
            iconUrl: existing.iconUrl,
            platform: 'psx',
            earnCoinsPer15Min: existing.earnCoinsPer15Min,
            dailyEarnCap: existing.dailyEarnCap,
            unlockCostCoins: existing.unlockCostCoins,
            sessionBlockMinutes: existing.sessionBlockMinutes,
            packageSpec: {
              ...(existing.packageSpec ?? {}),
              featureBullets: extras.featureBullets,
              controlsMap: extras.controlsMap,
            },
          });
          upgradedNativePsx.push(slug);
          opts.log(
            'info',
            `Upgraded PS1 game "${title}" (${slug}) to native hardware-accelerated DuckStation (input=${extras.launchExe})`
          );
        }
      } else if (!nativePsxReady && existing.runner === 'retro' && existing.retro?.engine === 'psx') {
        await opts.deps.upsertWebApp({
          slug,
          title: existing.title || title,
          subtitle: existing.subtitle,
          economyTier: existing.economyTier,
          mode: 'local-bundle',
          entryUrl: `http://127.0.0.1:${opts.kidPort}/apps/${slug}/index.html`,
          allowedDomains: [],
          iconUrl: existing.iconUrl,
          platform: 'psx',
          earnCoinsPer15Min: existing.earnCoinsPer15Min,
          dailyEarnCap: existing.dailyEarnCap,
          unlockCostCoins: existing.unlockCostCoins,
          sessionBlockMinutes: existing.sessionBlockMinutes,
          packageSpec: existing.packageSpec,
        });
      }
    }
  }

  if (upgradedNativePsx.length > 0) {
    opts.deps.broadcastCatalogUpdated();
  }
  return { upgradedNativePsx, refreshedHtml };
}

export async function uninstallInstalledEmuBrowserGame(opts: {
  slug: string;
  appsRoot: string;
  deps: EmuBrowserServiceDeps;
  allowAnySideloaded?: boolean;
  log: (level: 'info' | 'warn' | 'error', msg: string) => void;
}): Promise<{ ok: true; slug: string } | { ok: false; status: number; error: string }> {
  const cleanSlug = String(opts.slug ?? '').trim();
  if (!cleanSlug || !SLUG_RE.test(cleanSlug)) {
    return { ok: false, status: 400, error: 'Invalid app slug' };
  }
  if (PROTECTED_BUILTIN_SLUGS.has(cleanSlug)) {
    return { ok: false, status: 403, error: `Built-in app "${cleanSlug}" cannot be removed` };
  }

  const existing = opts.deps.listApps().find((a) => a.slug === cleanSlug);
  if (!existing) return { ok: false, status: 404, error: `App "${cleanSlug}" not found` };
  if (existing.runner === 'builtin') {
    return { ok: false, status: 403, error: `Built-in app "${cleanSlug}" cannot be removed` };
  }

  const appDir = path.resolve(opts.appsRoot, cleanSlug);
  const hasEmuBrowserBundle =
    appDir.startsWith(opts.appsRoot + path.sep) && existsSync(path.join(appDir, 'emubrowser.json'));
  const isLocalBundle =
    (existing.runner === 'webapp' && existing.webapp?.mode === 'local-bundle') || hasEmuBrowserBundle;
  if (!isLocalBundle && !opts.allowAnySideloaded) {
    return {
      ok: false,
      status: 403,
      error: `App "${cleanSlug}" is not an offline local-bundle installation`,
    };
  }

  if (isLocalBundle) {
    if (!appDir.startsWith(opts.appsRoot + path.sep)) {
      return { ok: false, status: 403, error: 'App directory path escapes APPS_ROOT' };
    }
    await fs.rm(appDir, { recursive: true, force: true });
  }

  const deleted = opts.deps.deleteAppRow(cleanSlug);
  if (!deleted) return { ok: false, status: 404, error: `App "${cleanSlug}" not found in catalog` };

  opts.deps.broadcastCatalogUpdated(cleanSlug);
  opts.log('info', `Uninstalled offline game "${existing.title}" (${cleanSlug})`);
  return { ok: true, slug: cleanSlug };
}
