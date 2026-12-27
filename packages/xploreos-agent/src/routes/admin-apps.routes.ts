import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { AppManifest, EconomyTier, GamePackageSpec } from '@xploreos/shared';
import { parseMultipartFormData } from '../bootstrap/static-media.js';
import { extractZipBundleSafe } from '../services/sideloader.js';
import { registerAdminGameUpdateRoutes } from './admin-game-updates.routes.js';
import type { AgentRouteContext } from './context.js';

function mountParentEmuBrowserRoutes(
  server: FastifyInstance,
  prefix: string,
  parentGate: boolean,
  ctx: AgentRouteContext
): void {
  const allowParent = (req: FastifyRequest, reply: FastifyReply, allowQueryToken = false): boolean => {
    if (!parentGate) return true;
    return ctx.requireParent(req, reply, allowQueryToken);
  };

  server.get<{ Querystring: { console?: string; q?: string; refresh?: string } }>(
    `${prefix}/emubrowser/catalog`,
    async (req, reply) => {
      if (!allowParent(req, reply)) return;
      const forceRefresh = req.query?.refresh === '1' || req.query?.refresh === 'true';
      return ctx.emuBrowserService.getCatalog({
        consoleId: req.query?.console,
        q: req.query?.q,
        forceRefresh,
      });
    }
  );

  server.get<{ Querystring: { path?: string; token?: string } }>(
    `${prefix}/emubrowser/cover`,
    async (req, reply) => {
      if (!allowParent(req, reply, true)) return;
      const coverPath = String(req.query?.path ?? '').trim();
      if (!coverPath) {
        return reply.code(400).send({ ok: false, error: 'Missing cover path query parameter' });
      }
      try {
        const asset = await ctx.emuBrowserService.getCachedEmuBrowserCover(coverPath);
        reply.header('Content-Type', asset.contentType);
        reply.header('Cache-Control', 'public, max-age=86400');
        return reply.send(asset.buffer);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Cover unavailable';
        const isBadPath =
          /invalid|must start with|traversal|unsafe|unsupported|unexpected|fragment|malformed/i.test(msg);
        return reply.code(isBadPath ? 400 : 404).send({ ok: false, error: msg });
      }
    }
  );

  server.post<{
    Body?: {
      token?: string;
      pagePath?: string;
      economyTier?: EconomyTier;
      unlockCostCoins?: number;
      earnCoinsPer15Min?: number;
      titleOverride?: string;
      slugOverride?: string;
    };
  }>(`${prefix}/emubrowser/install`, async (req, reply) => {
    if (!allowParent(req, reply)) return;
    try {
      const { token: _token, ...payload } = req.body ?? {};
      const result = await ctx.emuBrowserService.installEmuBrowserGame({
        pagePath: String(payload.pagePath ?? ''),
        ...(payload.economyTier ? { economyTier: payload.economyTier } : {}),
        ...(typeof payload.unlockCostCoins === 'number' ? { unlockCostCoins: payload.unlockCostCoins } : {}),
        ...(typeof payload.earnCoinsPer15Min === 'number' ? { earnCoinsPer15Min: payload.earnCoinsPer15Min } : {}),
        ...(payload.titleOverride ? { titleOverride: payload.titleOverride } : {}),
        ...(payload.slugOverride ? { slugOverride: payload.slugOverride } : {}),
      });
      return result;
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to install EmuBrowser game',
      });
    }
  });

  server.post<{ Body?: { token?: string; slug?: string } }>(
    `${prefix}/emubrowser/uninstall`,
    async (req, reply) => {
      if (!allowParent(req, reply)) return;
      const slug = String(req.body?.slug ?? '').trim();
      const result = await ctx.emuBrowserService.uninstallEmuBrowserGame(slug, { allowAnySideloaded: false });
      if (!result.ok) {
        return reply.code(result.status).send({ ok: false, error: result.error });
      }
      return result;
    }
  );
}

async function readExtractedBundleMetadata(
  slug: string,
  appDir: string,
  extractedFiles: string[],
  fallbackSubtitle: string
): Promise<{
  bundleIconUrl?: string;
  bundleSubtitle: string;
  bundlePackageSpec: Partial<GamePackageSpec>;
}> {
  let bundleIconUrl: string | undefined;
  let bundleSubtitle = fallbackSubtitle;
  const bundlePackageSpec: Partial<GamePackageSpec> = {
    mediaType: 'xplore-module',
    cachedOffline: true,
  };
  const toAppAssetUrl = (rel: string): string => `/apps/${slug}/${rel.replace(/^\.\//, '').replace(/^\/+/, '')}`;
  try {
    const rawManifest = await fs.readFile(path.join(appDir, 'manifest.json'), 'utf8');
    const meta = JSON.parse(rawManifest) as Record<string, unknown>;
    if (!bundleSubtitle && typeof meta.description === 'string' && meta.description.trim()) {
      bundleSubtitle = meta.description.trim().slice(0, 120);
    }
    if (typeof meta.frontCoverUrl === 'string' && meta.frontCoverUrl.trim()) {
      const coverUrl = toAppAssetUrl(meta.frontCoverUrl.trim());
      bundleIconUrl = coverUrl;
      bundlePackageSpec.frontCoverUrl = coverUrl;
    }
    if (typeof meta.description === 'string' && meta.description.trim()) {
      bundlePackageSpec.tagline = meta.description.trim();
    }
    if (typeof meta.category === 'string' && meta.category.trim()) {
      bundlePackageSpec.genre = meta.category.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    }
    if (meta.controlsMap && typeof meta.controlsMap === 'object' && !Array.isArray(meta.controlsMap)) {
      bundlePackageSpec.controlsMap = Object.entries(meta.controlsMap as Record<string, unknown>).map(
        ([actionKey, keysVal]) => ({
          keys: Array.isArray(keysVal) ? keysVal.map(String).join(' / ') : String(keysVal ?? ''),
          action: actionKey.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()),
        })
      );
    }
    const screenshots: string[] = [];
    for (const cand of [
      'assets/backgrounds/title_panorama.webp',
      'assets/world/map_home_row_meadows.webp',
      'assets/backgrounds/home_row_meadows_battle.webp',
    ]) {
      if (extractedFiles.includes(cand)) screenshots.push(`/apps/${slug}/${cand}`);
    }
    if (screenshots.length > 0) bundlePackageSpec.backScreenshots = screenshots;

    const manualRel = typeof meta.manualUrl === 'string' ? meta.manualUrl.replace(/^\.\//, '') : 'manual.json';
    const rawManual = await fs.readFile(path.join(appDir, manualRel), 'utf8').catch(() => '');
    if (rawManual) {
      const manualJson = JSON.parse(rawManual) as {
        pages?: Array<{ title?: string; subtitle?: string; body?: string; tips?: string[]; bullets?: string[] }>;
      };
      if (Array.isArray(manualJson.pages) && manualJson.pages.length > 0) {
        bundlePackageSpec.manualPages = manualJson.pages.map((p, idx) => ({
          title: String(p.title ?? `Page ${idx + 1}`),
          ...(typeof p.subtitle === 'string' ? { subtitle: p.subtitle } : {}),
          body: String(p.body ?? ''),
          bullets: Array.isArray(p.tips)
            ? p.tips.map(String)
            : Array.isArray(p.bullets)
              ? p.bullets.map(String)
              : [],
        }));
      }
    }
  } catch {
    // Optional manifest.json / manual.json not present or invalid — keep clean defaults
  }
  return { bundleIconUrl, bundleSubtitle, bundlePackageSpec };
}

export function registerAdminAppsRoutes(
  kidServer: FastifyInstance,
  adminServer: FastifyInstance,
  ctx: AgentRouteContext
): void {
  mountParentEmuBrowserRoutes(kidServer, '/api/kid/parent', true, ctx);
  mountParentEmuBrowserRoutes(kidServer, '/api/parent', true, ctx);
  mountParentEmuBrowserRoutes(adminServer, '/api/admin', false, ctx);
  registerAdminGameUpdateRoutes(kidServer, adminServer, ctx);

  adminServer.post('/api/admin/apps/sideload-zip', { bodyLimit: 80 * 1024 * 1024 }, async (req, reply) => {
    try {
      const contentType = String(req.headers['content-type'] ?? '').toLowerCase();
      let slug = '';
      let title = '';
      let subtitle = '';
      let economyTier: EconomyTier = 'learn';
      let earnCoinsPer15Min: number | undefined;
      let unlockCostCoins: number | undefined;
      let zipBuffer: Buffer | null = null;

      if (contentType.includes('multipart/form-data') && Buffer.isBuffer(req.body)) {
        const parsed = parseMultipartFormData(req.body, String(req.headers['content-type'] ?? ''));
        slug = (parsed.fields.slug ?? '').trim();
        title = (parsed.fields.title ?? '').trim();
        subtitle = (parsed.fields.subtitle ?? '').trim();
        if (
          parsed.fields.economyTier === 'learn' ||
          parsed.fields.economyTier === 'create' ||
          parsed.fields.economyTier === 'play'
        ) {
          economyTier = parsed.fields.economyTier;
        }
        if (parsed.fields.earnCoinsPer15Min !== undefined) earnCoinsPer15Min = Number(parsed.fields.earnCoinsPer15Min);
        if (parsed.fields.unlockCostCoins !== undefined) unlockCostCoins = Number(parsed.fields.unlockCostCoins);
        zipBuffer = parsed.files[0]?.data ?? null;
      } else if (
        (contentType.includes('application/zip') || contentType.includes('application/octet-stream')) &&
        Buffer.isBuffer(req.body)
      ) {
        const q = (req.query ?? {}) as Record<string, string | undefined>;
        slug = String(q.slug ?? req.headers['x-xploreos-slug'] ?? '').trim();
        title = String(q.title ?? req.headers['x-xploreos-title'] ?? slug).trim();
        subtitle = String(q.subtitle ?? req.headers['x-xploreos-subtitle'] ?? '').trim();
        const tierRaw = String(q.economyTier ?? req.headers['x-xploreos-tier'] ?? 'learn');
        if (tierRaw === 'learn' || tierRaw === 'create' || tierRaw === 'play') economyTier = tierRaw;
        if (q.earnCoinsPer15Min !== undefined) earnCoinsPer15Min = Number(q.earnCoinsPer15Min);
        if (q.unlockCostCoins !== undefined) unlockCostCoins = Number(q.unlockCostCoins);
        zipBuffer = req.body;
      } else {
        const body = (req.body ?? {}) as Record<string, unknown>;
        slug = String(body.slug ?? '').trim();
        title = String(body.title ?? '').trim();
        subtitle = String(body.subtitle ?? '').trim();
        if (body.economyTier === 'learn' || body.economyTier === 'create' || body.economyTier === 'play') {
          economyTier = body.economyTier;
        }
        if (body.earnCoinsPer15Min !== undefined) earnCoinsPer15Min = Number(body.earnCoinsPer15Min);
        if (body.unlockCostCoins !== undefined) unlockCostCoins = Number(body.unlockCostCoins);
        if (typeof body.zipBase64 === 'string' && body.zipBase64.trim()) {
          const cleanB64 = body.zipBase64.includes(',')
            ? body.zipBase64.slice(body.zipBase64.indexOf(',') + 1)
            : body.zipBase64;
          zipBuffer = Buffer.from(cleanB64, 'base64');
        }
      }

      slug = slug.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
      if (!slug) return reply.code(400).send({ ok: false, error: 'Valid slug is required' });
      if (!title) title = slug.replace(/-/g, ' ').toUpperCase();
      if (!zipBuffer || zipBuffer.length === 0) {
        return reply.code(400).send({ ok: false, error: 'ZIP payload is required' });
      }

      const extracted = await extractZipBundleSafe(zipBuffer, ctx.config.appsRoot, slug);
      const entryUrl = `/apps/${slug}/${extracted.entryFile}`;
      const { bundleIconUrl, bundleSubtitle, bundlePackageSpec } = await readExtractedBundleMetadata(
        slug,
        extracted.appDir,
        extracted.extractedFiles,
        subtitle
      );

      const { app } = await ctx.bridge.upsertWebApp({
        slug,
        title,
        subtitle: bundleSubtitle || 'Sideloaded Offline HTML5 Bundle',
        economyTier,
        mode: 'local-bundle',
        entryUrl,
        iconUrl: bundleIconUrl,
        allowedDomains: [],
        earnCoinsPer15Min: earnCoinsPer15Min ?? (economyTier === 'learn' ? 15 : 0),
        unlockCostCoins: unlockCostCoins ?? (economyTier === 'play' ? 20 : 0),
        packageSpec: bundlePackageSpec,
      });

      ctx.bridge.broadcastShellEvent({ type: 'CATALOG_UPDATED', slug: app.slug });
      return {
        ok: true,
        app,
        extractedFiles: extracted.extractedFiles.length,
        extractedPaths: extracted.extractedFiles,
        entryFile: extracted.entryFile,
      };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to sideload ZIP bundle',
      });
    }
  });

  adminServer.post<{
    Body: {
      slug: string;
      title: string;
      subtitle?: string;
      entryUrl: string;
      allowedDomains?: string[];
      economyTier?: EconomyTier;
      iconUrl?: string;
      earnCoinsPer15Min?: number;
      unlockCostCoins?: number;
      platform?: string;
      packageSpec?: Partial<GamePackageSpec>;
    };
  }>('/api/admin/apps/webapp', async (req, reply) => {
    const slug = String(req.body?.slug ?? '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-|-$/g, '');
    const title = String(req.body?.title ?? '').trim();
    const entryUrl = String(req.body?.entryUrl ?? '').trim();
    if (!slug || !title || !entryUrl) {
      return reply.code(400).send({ ok: false, error: 'slug, title, and entryUrl are required' });
    }

    const economyTier: EconomyTier = req.body?.economyTier ?? 'learn';
    const inferredMode =
      entryUrl.startsWith('/apps/') || entryUrl.startsWith('/games/') || entryUrl.startsWith('http://127.0.0.1')
        ? 'local-bundle'
        : 'remote-allowlist';
    const result = await ctx.bridge.upsertWebApp({
      slug,
      title,
      subtitle: req.body?.subtitle,
      economyTier,
      mode: inferredMode,
      entryUrl,
      allowedDomains: Array.isArray(req.body?.allowedDomains) ? req.body.allowedDomains : [],
      iconUrl: req.body?.iconUrl,
      earnCoinsPer15Min: req.body?.earnCoinsPer15Min,
      unlockCostCoins: req.body?.unlockCostCoins,
      platform: req.body?.platform,
      packageSpec: req.body?.packageSpec,
    });

    ctx.bridge.broadcastShellEvent({ type: 'CATALOG_UPDATED', slug: result.app.slug });
    return { ok: true, app: result.app, policyPath: result.policyPath };
  });

  adminServer.post<{
    Body: {
      slug: string;
      title: string;
      subtitle?: string;
      engine: 'dosbox-x-win95' | 'wine98' | 'scummvm' | 'snes' | 'nes' | 'gba' | 'n64' | 'genesis' | 'psx';
      mediaPath: string;
      launchExe?: string;
      economyTier?: EconomyTier;
      iconUrl?: string;
      earnCoinsPer15Min?: number;
      unlockCostCoins?: number;
      platform?: string;
      packageSpec?: Partial<GamePackageSpec>;
    };
  }>('/api/admin/apps/retro', async (req, reply) => {
    const slug = String(req.body?.slug ?? '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-|-$/g, '');
    const title = String(req.body?.title ?? '').trim();
    const mediaPath = String(req.body?.mediaPath ?? '').trim();
    const engine = req.body?.engine;
    const validEngines = ['dosbox-x-win95', 'wine98', 'scummvm', 'snes', 'nes', 'gba', 'n64', 'genesis', 'psx'];
    if (!slug || !title || !mediaPath || !validEngines.includes(engine)) {
      return reply
        .code(400)
        .send({ ok: false, error: 'slug, title, mediaPath, and valid engine are required' });
    }

    const app = ctx.bridge.registerRetroGame({
      slug,
      title,
      subtitle: req.body?.subtitle,
      engine,
      mediaPath,
      launchExe: req.body?.launchExe,
      economyTier: req.body?.economyTier ?? 'learn',
      iconUrl: req.body?.iconUrl,
      earnCoinsPer15Min: req.body?.earnCoinsPer15Min,
      unlockCostCoins: req.body?.unlockCostCoins,
      platform: req.body?.platform,
      packageSpec: req.body?.packageSpec,
    });
    ctx.bridge.broadcastShellEvent({ type: 'CATALOG_UPDATED', slug: app.slug });
    return { ok: true, app };
  });

  adminServer.get('/api/admin/gamepads', async () => {
    const gamepads = await ctx.gamepadService.refresh(true);
    return { ok: true, gamepads };
  });

  adminServer.post<{ Body?: { powered?: boolean } }>('/api/admin/gamepads/bluetooth', async (req) => {
    const gamepads = await ctx.gamepadService.setBluetoothPower(Boolean(req.body?.powered));
    return { ok: true, gamepads };
  });

  adminServer.post<{ Body?: { action?: 'start' | 'stop'; durationSec?: number } }>(
    '/api/admin/gamepads/scan',
    async (req) => {
      const gamepads =
        req.body?.action === 'stop'
          ? await ctx.gamepadService.stopScan()
          : await ctx.gamepadService.startScan(req.body?.durationSec ?? 18);
      return { ok: true, gamepads };
    }
  );

  adminServer.post<{ Body?: { mac?: string } }>('/api/admin/gamepads/pair', async (req, reply) => {
    const res = await ctx.gamepadService.pairAndConnect(String(req.body?.mac ?? ''));
    if (!res.ok) return reply.code(400).send({ ok: false, error: res.error ?? 'Pairing failed', gamepads: res.state });
    return { ok: true, gamepads: res.state };
  });

  adminServer.post<{ Body?: { mac?: string } }>('/api/admin/gamepads/disconnect', async (req) => {
    const gamepads = await ctx.gamepadService.disconnect(String(req.body?.mac ?? ''));
    return { ok: true, gamepads };
  });

  adminServer.post<{ Body?: { mac?: string } }>('/api/admin/gamepads/forget', async (req) => {
    const gamepads = await ctx.gamepadService.forget(String(req.body?.mac ?? ''));
    return { ok: true, gamepads };
  });

  adminServer.patch<{
    Params: { slug: string };
    Body: {
      visible?: boolean;
      economyTier?: EconomyTier;
      earnCoinsPer15Min?: number;
      dailyEarnCap?: number;
      unlockCostCoins?: number;
      sessionBlockMinutes?: number;
    };
  }>('/api/admin/apps/:slug', async (req, reply) => {
    const { slug } = req.params;
    let updated: AppManifest | null = null;

    if (req.body?.visible !== undefined) {
      updated = await ctx.bridge.setAppVisibility(slug, Boolean(req.body.visible));
      if (!updated) return reply.code(404).send({ ok: false, error: `App "${slug}" not found` });
    }

    if (
      req.body?.economyTier !== undefined ||
      req.body?.earnCoinsPer15Min !== undefined ||
      req.body?.dailyEarnCap !== undefined ||
      req.body?.unlockCostCoins !== undefined ||
      req.body?.sessionBlockMinutes !== undefined
    ) {
      updated = await ctx.bridge.configureAppEconomy({
        slug,
        economyTier: req.body.economyTier,
        earnCoinsPer15Min: req.body.earnCoinsPer15Min,
        dailyEarnCap: req.body.dailyEarnCap,
        unlockCostCoins: req.body.unlockCostCoins,
        sessionBlockMinutes: req.body.sessionBlockMinutes,
      });
      if (!updated) return reply.code(404).send({ ok: false, error: `App "${slug}" not found` });
    }

    if (!updated) {
      const existing = ctx.bridge.listApps().find((a) => a.slug === slug);
      if (!existing) return reply.code(404).send({ ok: false, error: `App "${slug}" not found` });
      updated = existing;
    }

    ctx.bridge.broadcastShellEvent({ type: 'CATALOG_UPDATED', slug });
    return { ok: true, app: updated };
  });

  adminServer.delete<{ Params: { slug: string } }>('/api/admin/apps/:slug', async (req, reply) => {
    const result = await ctx.emuBrowserService.uninstallEmuBrowserGame(req.params.slug, {
      allowAnySideloaded: true,
    });
    if (!result.ok) {
      return reply.code(result.status).send({ ok: false, error: result.error });
    }
    return result;
  });
}
