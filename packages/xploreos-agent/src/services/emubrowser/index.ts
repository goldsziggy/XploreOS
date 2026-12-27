import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import {
  EmuBrowserInstallRequestSchema,
  type AppManifest,
  type EmuBrowserCatalogItem,
  type EmuBrowserCatalogResponse,
  type EmuBrowserConsoleId,
  type EmuBrowserConsoleSummary,
  type EmuBrowserInstallRequest,
  type EmuBrowserInstallResult,
} from '@xploreos/shared';
import {
  downloadImageToFile,
  fetchWithTimeout,
  getCachedEmuBrowserCover,
  prewarmRuntime,
  resolveRuntimeAsset,
  resolveRuntimeAssetFile,
  streamDownloadToFile,
  type ProxyContext,
} from './loopback-proxy.js';
import { extractDivBlocksByClass, parseConsoleCatalogHtml, parseEmuBrowserGamePage } from './metadata-scraper.js';
import {
  crawlAllConsoles,
  loadCatalogFromDisk,
  mapInstalledByPagePathAndSlug,
  saveCatalogToDisk,
  syncInstalledEmuBrowserBundles,
  uninstallInstalledEmuBrowserGame,
} from './offline-cache.js';
import {
  buildEmulatorJsIndexHtml,
  buildJsDosIndexHtml,
  buildNativePsxPackageExtras,
} from './theater-isolator.js';
import {
  ALLOWED_ROM_EXTS,
  ASSET_FETCH_TIMEOUT_MS,
  CATALOG_TTL_MS,
  CONSOLE_BY_ID,
  EMUBROWSER_CONSOLES,
  EMUBROWSER_EJS_CDN_BASE,
  EMUBROWSER_EJS_STABLE_CDN_BASE,
  EMUBROWSER_JSDOS_CDN_BASE,
  EMUBROWSER_ORIGIN,
  EMUBROWSER_USER_AGENT,
  FETCH_TIMEOUT_MS,
  MAX_BIOS_BYTES,
  MAX_ROM_BYTES,
  PAGE_PATH_RE,
  PROTECTED_BUILTIN_SLUGS,
  ROM_DOWNLOAD_TIMEOUT_MS,
  SLUG_RE,
  isNativePsxRunnerAvailable,
  isPsxMouseGame,
  trimTagline,
  type EmuBrowserConsoleMeta,
  type EmuBrowserServiceDeps,
  type InstalledAppMetaFile,
  type ParsedCatalogEntry,
  type ParsedEmuBrowserGamePage,
  type PersistedCatalogFile,
  type ValidatedRuntimePath,
} from './types.js';
import {
  decodeHtmlEntities,
  encodeUpstreamAssetUrl,
  makeCatalogSlug,
  normalizeConsoleId,
  sanitizeSlug,
  validatePagePath,
  validateRuntimeAssetPath,
  validateSiteAssetPath,
} from './url-validator.js';

export {
  EMUBROWSER_CONSOLES,
  EMUBROWSER_EJS_CDN_BASE,
  EMUBROWSER_EJS_STABLE_CDN_BASE,
  EMUBROWSER_JSDOS_CDN_BASE,
  EMUBROWSER_ORIGIN,
  EMUBROWSER_USER_AGENT,
  PAGE_PATH_RE,
  buildEmulatorJsIndexHtml,
  buildJsDosIndexHtml,
  decodeHtmlEntities,
  encodeUpstreamAssetUrl,
  extractDivBlocksByClass,
  isNativePsxRunnerAvailable,
  isPsxMouseGame,
  makeCatalogSlug,
  normalizeConsoleId,
  parseConsoleCatalogHtml,
  parseEmuBrowserGamePage,
  sanitizeSlug,
  validatePagePath,
  validateRuntimeAssetPath,
  validateSiteAssetPath,
  type EmuBrowserConsoleMeta,
  type EmuBrowserServiceDeps,
  type ParsedCatalogEntry,
  type ParsedEmuBrowserGamePage,
  type ValidatedRuntimePath,
};

export class EmuBrowserService {
  private readonly dataDir: string;
  private readonly appsRoot: string;
  private readonly catalogFile: string;
  private readonly coversDir: string;
  private readonly runtimeDir: string;
  private readonly kidPort: number;
  private readonly origin: string;
  private readonly jsDosCdnBase: string;
  private readonly fetchImpl: typeof fetch;
  private readonly deps: EmuBrowserServiceDeps;

  private memoryCatalog: PersistedCatalogFile | null = null;
  private refreshInFlight: Promise<{ catalog: PersistedCatalogFile; stale: boolean; error?: string }> | null = null;

  constructor(deps: EmuBrowserServiceDeps) {
    this.deps = deps;
    this.dataDir = path.resolve(deps.dataDir);
    this.appsRoot = path.resolve(deps.appsRoot);
    this.catalogFile = path.join(this.dataDir, 'emubrowser-catalog.json');
    this.coversDir = path.join(this.dataDir, 'emubrowser-covers');
    this.runtimeDir = path.join(this.dataDir, 'emubrowser-runtime');
    this.kidPort = deps.kidPort ?? 4000;
    this.origin = (deps.origin ?? EMUBROWSER_ORIGIN).replace(/\/+$/, '');
    this.jsDosCdnBase = (deps.jsDosCdnBase ?? EMUBROWSER_JSDOS_CDN_BASE).replace(/\/+$/, '') + '/';
    this.fetchImpl = deps.fetchImpl ?? globalThis.fetch;
  }

  private proxyCtx(): ProxyContext {
    return {
      origin: this.origin,
      jsDosCdnBase: this.jsDosCdnBase,
      coversDir: this.coversDir,
      runtimeDir: this.runtimeDir,
      fetchImpl: this.fetchImpl,
    };
  }

  private log(level: 'info' | 'warn' | 'error', message: string): void {
    this.deps.recordLog?.('emubrowser', level, message);
  }

  private isNativePsxAvailable(): boolean {
    return this.deps.isNativePsxAvailable ? this.deps.isNativePsxAvailable() : isNativePsxRunnerAvailable();
  }

  private startCatalogRefresh(): Promise<{ catalog: PersistedCatalogFile; stale: boolean; error?: string }> {
    if (!this.refreshInFlight) {
      this.refreshInFlight = (async () => {
        const { items, failedConsoles } = await crawlAllConsoles(this.fetchImpl, this.origin);
        if (items.length > 0) {
          const next: PersistedCatalogFile = { version: 1, fetchedAt: new Date().toISOString(), items };
          this.memoryCatalog = next;
          await saveCatalogToDisk(this.dataDir, this.catalogFile, next).catch((err) => {
            this.log(
              'warn',
              `Failed to persist EmuBrowser catalog cache: ${err instanceof Error ? err.message : String(err)}`
            );
          });
          const partialWarning =
            failedConsoles.length > 0
              ? `Partially indexed (${failedConsoles.length} console page${failedConsoles.length === 1 ? '' : 's'} unavailable)`
              : undefined;
          return { catalog: next, stale: failedConsoles.length > 0, error: partialWarning };
        }
        const errMsg =
          failedConsoles.length > 0
            ? `EmuBrowser catalog offline or unreachable (${failedConsoles.slice(0, 3).join(', ')})`
            : 'EmuBrowser returned no games';
        if (this.memoryCatalog) return { catalog: this.memoryCatalog, stale: true, error: errMsg };
        return { catalog: { version: 1 as const, fetchedAt: '', items: [] }, stale: true, error: errMsg };
      })().finally(() => {
        this.refreshInFlight = null;
      });
    }
    return this.refreshInFlight;
  }

  private async ensureCatalogLoaded(
    forceRefresh = false
  ): Promise<{ catalog: PersistedCatalogFile | null; stale: boolean; error?: string }> {
    if (!this.memoryCatalog) {
      this.memoryCatalog = await loadCatalogFromDisk(this.catalogFile);
    }

    const now = Date.now();
    const cachedMs = this.memoryCatalog?.fetchedAt ? Date.parse(this.memoryCatalog.fetchedAt) : 0;
    const hasCachedItems = Boolean(this.memoryCatalog && this.memoryCatalog.items.length > 0);
    const isFresh = Boolean(
      hasCachedItems &&
        Number.isFinite(cachedMs) &&
        now - cachedMs < CATALOG_TTL_MS
    );

    if (isFresh && !forceRefresh) return { catalog: this.memoryCatalog, stale: false };

    // Stale-while-revalidate: serve persisted catalog immediately (<5ms) while refreshing
    // upstream in the background so opening the Game Browser on Mac never stalls on a cold crawl.
    if (hasCachedItems && !forceRefresh) {
      void this.startCatalogRefresh().catch(() => undefined);
      return { catalog: this.memoryCatalog, stale: false };
    }

    return await this.startCatalogRefresh();
  }

  async syncInstalledBundles(): Promise<{ upgradedNativePsx: string[]; refreshedHtml: string[] }> {
    return syncInstalledEmuBrowserBundles({
      appsRoot: this.appsRoot,
      kidPort: this.kidPort,
      deps: this.deps,
      nativePsxAvailable: this.isNativePsxAvailable(),
      log: (level, msg) => this.log(level, msg),
    });
  }

  async getCatalog(opts?: {
    consoleId?: string;
    q?: string;
    forceRefresh?: boolean;
  }): Promise<EmuBrowserCatalogResponse> {
    const { catalog, stale, error } = await this.ensureCatalogLoaded(Boolean(opts?.forceRefresh));
    const rawItems = catalog?.items ?? [];
    const { byPagePath, bySlug } = await mapInstalledByPagePathAndSlug(this.appsRoot, this.deps.listApps());

    const counts = new Map<EmuBrowserConsoleId, number>();
    for (const c of EMUBROWSER_CONSOLES) counts.set(c.id, 0);
    for (const item of rawItems) counts.set(item.consoleId, (counts.get(item.consoleId) ?? 0) + 1);

    const consoles: EmuBrowserConsoleSummary[] = EMUBROWSER_CONSOLES.map((c) => ({
      id: c.id,
      label: c.label,
      mediaType: c.mediaType,
      count: counts.get(c.id) ?? 0,
    }));

    const consoleFilter = opts?.consoleId && opts.consoleId !== 'all' ? normalizeConsoleId(opts.consoleId) : null;
    const qLower = (opts?.q ?? '').trim().toLowerCase();

    const filtered: EmuBrowserCatalogItem[] = [];
    for (const item of rawItems) {
      if (consoleFilter && item.consoleId !== consoleFilter) continue;
      if (qLower) {
        const matches =
          item.title.toLowerCase().includes(qLower) ||
          item.slug.toLowerCase().includes(qLower) ||
          item.consoleLabel.toLowerCase().includes(qLower) ||
          item.consoleId.toLowerCase().includes(qLower);
        if (!matches) continue;
      }
      const installedSlug =
        byPagePath.get(item.pagePath.toLowerCase()) ?? (bySlug.has(item.slug) ? item.slug : null);
      filtered.push({ ...item, installed: installedSlug !== null, installedSlug });
    }

    return {
      consoles,
      items: filtered,
      totalCount: filtered.length,
      fetchedAt: catalog?.fetchedAt ?? '',
      stale,
      ...(error ? { error } : {}),
    };
  }

  async getCachedEmuBrowserCover(rawCoverPath: string) {
    return getCachedEmuBrowserCover(this.proxyCtx(), rawCoverPath);
  }

  async resolveRuntimeAsset(rawWildcard: string) {
    return resolveRuntimeAsset(this.proxyCtx(), rawWildcard);
  }

  async resolveRuntimeAssetFile(rawWildcard: string) {
    return resolveRuntimeAssetFile(this.proxyCtx(), rawWildcard);
  }

  async installEmuBrowserGame(rawInput: EmuBrowserInstallRequest): Promise<EmuBrowserInstallResult> {
    const input = EmuBrowserInstallRequestSchema.parse(rawInput);
    const validatedPage = validatePagePath(input.pagePath);
    const consoleMeta = CONSOLE_BY_ID.get(validatedPage.consoleId)!;

    let slug = input.slugOverride
      ? sanitizeSlug(input.slugOverride, '')
      : makeCatalogSlug(validatedPage.consoleId, validatedPage.rawSlug);
    if (!slug || !SLUG_RE.test(slug)) throw new Error('Invalid game slug');
    if (PROTECTED_BUILTIN_SLUGS.has(slug)) {
      if (input.slugOverride) throw new Error(`Slug "${slug}" is reserved for a built-in XploreOS app`);
      slug = sanitizeSlug(`emu-${slug}`);
    }

    const cachedCatalogItem = this.memoryCatalog?.items.find(
      (i) => i.pagePath.toLowerCase() === validatedPage.pagePath.toLowerCase()
    );

    const pageRes = await fetchWithTimeout(this.fetchImpl, `${this.origin}${validatedPage.pagePath}`, FETCH_TIMEOUT_MS);
    if (!pageRes.ok) {
      throw new Error(`Could not fetch game page ${validatedPage.pagePath} (HTTP ${pageRes.status})`);
    }
    const parsed = parseEmuBrowserGamePage(await pageRes.text(), validatedPage.pagePath, cachedCatalogItem?.coverPath);
    const title = input.titleOverride?.trim() || parsed.title;

    await fs.mkdir(this.appsRoot, { recursive: true });
    const targetDir = path.resolve(this.appsRoot, slug);
    if (!targetDir.startsWith(this.appsRoot + path.sep)) throw new Error('Target app directory escapes APPS_ROOT');

    const stagingDir = path.resolve(this.appsRoot, `.tmp-${slug}-${crypto.randomBytes(6).toString('hex')}`);
    await fs.mkdir(stagingDir, { recursive: true });

    try {
      const payloadSitePath = parsed.engine === 'emulatorjs' ? parsed.ejsGameUrl! : parsed.jsDosUrl!;
      const payloadValidated = validateSiteAssetPath(payloadSitePath, { allowQueryItokOnly: false });
      const romExt = ALLOWED_ROM_EXTS.has(payloadValidated.ext)
        ? payloadValidated.ext
        : parsed.engine === 'js-dos'
          ? '.jsdos'
          : '.zip';
      const romFilename = `game${romExt}`;
      const romBytes = await streamDownloadToFile(
        this.fetchImpl,
        encodeUpstreamAssetUrl(payloadValidated.normalizedPath, this.origin),
        path.join(stagingDir, romFilename),
        MAX_ROM_BYTES,
        ROM_DOWNLOAD_TIMEOUT_MS
      );

      let biosFilename: string | null = null;
      if (parsed.engine === 'emulatorjs' && parsed.ejsBiosUrl) {
        const biosValidated = validateSiteAssetPath(parsed.ejsBiosUrl, { allowQueryItokOnly: false });
        const biosExt = biosValidated.ext && /^[a-z0-9.]{2,8}$/i.test(biosValidated.ext) ? biosValidated.ext : '.bin';
        biosFilename = `bios${biosExt}`;
        await streamDownloadToFile(
          this.fetchImpl,
          encodeUpstreamAssetUrl(biosValidated.normalizedPath, this.origin),
          path.join(stagingDir, biosFilename),
          MAX_BIOS_BYTES,
          ASSET_FETCH_TIMEOUT_MS
        );
      }

      let coverFilename: string | null = null;
      if (parsed.coverPath) {
        coverFilename = await downloadImageToFile(this.fetchImpl, this.origin, parsed.coverPath, path.join(stagingDir, 'cover'));
      }
      if (!coverFilename && cachedCatalogItem?.coverPath && cachedCatalogItem.coverPath !== parsed.coverPath) {
        coverFilename = await downloadImageToFile(
          this.fetchImpl,
          this.origin,
          cachedCatalogItem.coverPath,
          path.join(stagingDir, 'cover')
        );
      }

      const shotFilenames: string[] = [];
      const shotResults = await Promise.all(
        parsed.screenshotPaths
          .slice(0, 4)
          .map((shotPath, idx) =>
            downloadImageToFile(this.fetchImpl, this.origin, shotPath, path.join(stagingDir, `shot-${idx}`))
          )
      );
      for (const fname of shotResults) if (fname) shotFilenames.push(fname);

      const indexHtml =
        parsed.engine === 'emulatorjs'
          ? buildEmulatorJsIndexHtml({
              slug,
              title,
              ejsCore: parsed.ejsCore ?? consoleMeta.defaultCore,
              romFilename,
              biosFilename,
              coverFilename,
            })
          : buildJsDosIndexHtml({
              slug,
              title,
              bundleFilename: romFilename,
              backend: parsed.jsDosBackend,
              coverFilename,
            });
      await fs.writeFile(path.join(stagingDir, 'index.html'), indexHtml, 'utf8');

      const installMeta: InstalledAppMetaFile = {
        source: 'emubrowser',
        pagePath: parsed.pagePath,
        consoleId: parsed.consoleId,
        slug,
        title,
        engine: parsed.engine,
        romFile: romFilename,
        romBytes,
        installedAt: new Date().toISOString(),
      };
      await fs.writeFile(path.join(stagingDir, 'emubrowser.json'), JSON.stringify(installMeta, null, 2), 'utf8');

      await fs.rm(targetDir, { recursive: true, force: true });
      await fs.rename(stagingDir, targetDir);

      const runtimePrewarmed = await prewarmRuntime(this.proxyCtx(), parsed.engine, {
        ejsCore: parsed.ejsCore ?? consoleMeta.defaultCore,
        jsDosBackend: parsed.jsDosBackend,
      }).catch(() => false);

      const economyTier = input.economyTier ?? 'play';
      const coverUrl = coverFilename ? `/apps/${slug}/${coverFilename}` : '/assets/icon-launchpad.jpg';
      const backScreenshots =
        shotFilenames.length > 0 ? shotFilenames.map((f) => `/apps/${slug}/${f}`) : [coverUrl];
      const genre = parsed.genres.length > 0 ? parsed.genres.slice(0, 2).join(' · ') : consoleMeta.defaultGenre;
      const tagline = trimTagline(parsed.description, 220);

      let app: AppManifest;
      if (parsed.consoleId === 'psx' && this.isNativePsxAvailable() && this.deps.registerRetroGame) {
        const nativeExtras = buildNativePsxPackageExtras(slug, title, consoleMeta.platformLabel);
        app = this.deps.registerRetroGame({
          slug,
          title,
          subtitle: `${consoleMeta.label} · ${genre}`,
          economyTier,
          engine: 'psx',
          mediaPath: path.join(targetDir, romFilename),
          launchExe: nativeExtras.launchExe,
          iconUrl: coverUrl,
          platform: parsed.consoleId,
          earnCoinsPer15Min: input.earnCoinsPer15Min ?? (economyTier === 'learn' ? 15 : 0),
          unlockCostCoins: input.unlockCostCoins ?? (economyTier === 'play' ? 20 : 0),
          packageSpec: {
            mediaType: consoleMeta.mediaType,
            frontCoverUrl: coverUrl,
            backScreenshots,
            releaseYear: parsed.releaseYear,
            genre,
            platformLabel: consoleMeta.platformLabel,
            tagline,
            accentColor: consoleMeta.accentColor,
            featureBullets: nativeExtras.featureBullets,
            controlsMap: nativeExtras.controlsMap,
            cachedOffline: true,
          },
        });
      } else {
        const res = await this.deps.upsertWebApp({
          slug,
          title,
          subtitle: `${consoleMeta.label} · ${genre}`,
          economyTier,
          mode: 'local-bundle',
          entryUrl: `http://127.0.0.1:${this.kidPort}/apps/${slug}/index.html`,
          allowedDomains: [],
          iconUrl: coverUrl,
          platform: parsed.consoleId,
          earnCoinsPer15Min: input.earnCoinsPer15Min ?? (economyTier === 'learn' ? 15 : 0),
          unlockCostCoins: input.unlockCostCoins ?? (economyTier === 'play' ? 20 : 0),
          packageSpec: {
            mediaType: consoleMeta.mediaType,
            frontCoverUrl: coverUrl,
            backScreenshots,
            releaseYear: parsed.releaseYear,
            genre,
            platformLabel: consoleMeta.platformLabel,
            tagline,
            accentColor: consoleMeta.accentColor,
            featureBullets: [
              `${consoleMeta.platformLabel} classic cached 100% offline`,
              'Ad-free fullscreen play with keyboard & USB/8BitDo gamepad support',
              'Private per-explorer save states stored locally on device',
            ],
            cachedOffline: true,
          },
        });
        app = res.app;
      }

      this.deps.broadcastCatalogUpdated(app.slug);
      this.log(
        'info',
        `Installed offline ${consoleMeta.label} game "${title}" (${slug}, ${Math.round(romBytes / 1024)} KB, engine=${parsed.engine})`
      );

      return {
        ok: true,
        app,
        engine: parsed.engine,
        romBytes,
        screenshotsCached: shotFilenames.length,
        runtimePrewarmed,
      };
    } catch (err) {
      await fs.rm(stagingDir, { recursive: true, force: true }).catch(() => {});
      throw err;
    }
  }

  async uninstallEmuBrowserGame(
    slug: string,
    opts?: { allowAnySideloaded?: boolean }
  ): Promise<{ ok: true; slug: string } | { ok: false; status: number; error: string }> {
    return uninstallInstalledEmuBrowserGame({
      slug,
      appsRoot: this.appsRoot,
      deps: this.deps,
      allowAnySideloaded: opts?.allowAnySideloaded,
      log: (level, msg) => this.log(level, msg),
    });
  }
}
