import type { FastifyInstance } from 'fastify';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { ThermalProfileSchema } from '@xploreos/shared';
import { MIME_BY_EXT, sendStreamWithEtag } from '../bootstrap/static-media.js';
import type { DeskCloudSyncConfigUpdate } from '../services/desk-cloud-sync.js';
import { isChildId } from '../services/profiles.js';
import type { AgentRouteContext } from './context.js';

export function registerAdminSystemRoutes(adminServer: FastifyInstance, ctx: AgentRouteContext): void {
  // ---------------- Admin Controls ----------------
  adminServer.get<{ Querystring: { refresh?: string } }>('/api/admin/controls', async (req) => {
    if (req.query?.refresh === '1' || req.query?.refresh === 'true') {
      const controls = await ctx.systemControls.refreshFromSystem(true);
      return { ok: true, controls };
    }
    ctx.systemControls.refreshPowerState();
    return { ok: true, controls: ctx.systemControls.getState() };
  });

  adminServer.post<{
    Body?: { volumePercent?: number; delta?: number; muted?: boolean; toggleMute?: boolean };
  }>('/api/admin/controls/volume', async (req) => {
    const controls = await ctx.applyVolumeMutation(req.body ?? {});
    return { ok: true, controls };
  });

  adminServer.post<{
    Body?: {
      brightnessPercent?: number;
      delta?: number;
      keyboardBacklightPercent?: number;
      keyboardDelta?: number;
    };
  }>('/api/admin/controls/brightness', async (req) => {
    const controls = await ctx.applyBrightnessMutation(req.body ?? {});
    return { ok: true, controls };
  });

  adminServer.post('/api/admin/controls/wifi/scan', async () => {
    const networks = await ctx.systemControls.scanWifi();
    return { ok: true, networks, controls: ctx.systemControls.getState() };
  });

  adminServer.post<{ Body?: { ssid?: string; password?: string } }>(
    '/api/admin/controls/wifi/connect',
    async (req, reply) => {
      const ssid = String(req.body?.ssid ?? '').trim();
      if (!ssid) return reply.code(400).send({ ok: false, error: 'Wi-Fi SSID is required' });
      const result = await ctx.systemControls.connectWifi(ssid, req.body?.password);
      if (!result.ok) {
        return reply.code(400).send({
          ok: false,
          error: result.error ?? 'Unable to connect to Wi-Fi network',
          controls: result.controls,
        });
      }
      ctx.bridge.broadcastShellEvent({ type: 'DEVICE_CONTROLS_UPDATED', controls: result.controls });
      return { ok: true, controls: result.controls };
    }
  );

  adminServer.post<{ Body?: { enabled?: boolean } }>(
    '/api/admin/controls/wifi/toggle',
    async (req, reply) => {
      if (typeof req.body?.enabled !== 'boolean') {
        return reply.code(400).send({ ok: false, error: 'enabled boolean is required' });
      }
      const controls = await ctx.systemControls.toggleWifi(req.body.enabled);
      ctx.bridge.broadcastShellEvent({ type: 'DEVICE_CONTROLS_UPDATED', controls });
      return { ok: true, controls };
    }
  );

  adminServer.put<{ Body?: { pin?: string } }>('/api/admin/controls/pin', async (req, reply) => {
    const res = ctx.systemControls.setPin(req.body?.pin);
    if (!res.ok) return reply.code(400).send({ ok: false, error: res.error ?? 'Invalid PIN' });
    ctx.revokeParentTokens();
    return { ok: true, pinProtected: true };
  });

  // ---------------- Thermal, Tailscale, TLS, Telemetry, Logs ----------------
  adminServer.post<{ Body?: { profile?: string } }>('/api/admin/device/thermal-profile', async (req, reply) => {
    const parsed = ThermalProfileSchema.safeParse(req.body?.profile);
    if (!parsed.success) {
      return reply.code(400).send({ ok: false, error: 'profile must be one of: quiet, balanced, cool' });
    }
    const thermal = await ctx.telemetryService.setThermalProfile(parsed.data);
    ctx.recordSystemLog('thermal', 'info', `Parent set thermal profile to ${parsed.data}`);
    ctx.bridge.broadcastShellEvent({ type: 'THERMAL_UPDATED', thermal });
    return { ok: true, thermal };
  });

  adminServer.get<{ Querystring: { force?: string } }>('/api/admin/tailscale/status', async (req) => {
    const force = req.query?.force === '1' || req.query?.force === 'true';
    let status = await ctx.tailscaleService.getStatus(ctx.getDeviceTls().sans ?? [], { force });
    if (status.connected && !status.certIncludesTailscale) {
      await ctx.ensureTlsSansCurrent(status);
      status = await ctx.tailscaleService.getStatus(ctx.getDeviceTls().sans ?? [], { force: true });
    }
    return status;
  });

  adminServer.post<{ Body?: { authKey?: string } }>('/api/admin/tailscale/up', async (req) => {
    const status = await ctx.tailscaleService.bringUp({ authKey: req.body?.authKey });
    let finalStatus = status;
    if (status.connected && !status.certIncludesTailscale) {
      try {
        const regen = await ctx.regenerateTlsWithNetworkSans();
        finalStatus = regen.tailscale;
      } catch (err) {
        ctx.recordSystemLog(
          'tls',
          'warn',
          `Auto TLS SAN update skipped: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
    return { ok: true, tailscale: finalStatus };
  });

  adminServer.post('/api/admin/tailscale/down', async () => {
    const tailscale = await ctx.tailscaleService.bringDown();
    ctx.recordSystemLog('tailscale', 'info', 'Tailscale brought down by Parent');
    return { ok: true, tailscale };
  });

  adminServer.post('/api/admin/tls/regenerate', async (_req, reply) => {
    try {
      const res = await ctx.regenerateTlsWithNetworkSans();
      return { ok: true, ...res };
    } catch (err) {
      return reply.code(500).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to regenerate TLS certificate',
      });
    }
  });

  adminServer.get('/api/admin/telemetry', async () => ctx.collectSystemTelemetry());

  adminServer.get('/api/admin/logs', async () => ({
    logs: [...ctx.systemAuditLogs].reverse().slice(0, 150),
  }));

  // ---------------- Parent-only Google Drive Desk Sync ----------------
  adminServer.get('/api/admin/cloud-sync/status', async () => ({
    ok: true,
    status: ctx.deskCloudSync.getStatus(),
  }));

  adminServer.put<{ Body?: DeskCloudSyncConfigUpdate }>('/api/admin/cloud-sync/config', async (req, reply) => {
    try {
      const status = await ctx.deskCloudSync.updateConfig(req.body ?? {});
      return { ok: true, status };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to update Google Drive sync settings',
      });
    }
  });

  adminServer.post<{ Body?: { profileId?: string } }>('/api/admin/cloud-sync/run', async (req, reply) => {
    try {
      const profileId =
        typeof req.body?.profileId === 'string' && isChildId(ctx.sqlite, req.body.profileId)
          ? req.body.profileId
          : undefined;
      return await ctx.deskCloudSync.syncNow(profileId);
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Google Drive sync failed',
      });
    }
  });

  // ---------------- Static App, Game, Shared Asset & Dashboard SPA Serving ----------------
  adminServer.get<{ Params: { slug: string } }>('/apps/:slug', async (req, reply) => {
    return ctx.staticMedia.sendAppBundleReply(req.params.slug, 'index.html', reply);
  });

  adminServer.get<{ Params: { slug: string; '*': string } }>('/apps/:slug/*', async (req, reply) => {
    return ctx.staticMedia.sendAppBundleReply(req.params.slug, req.params['*'] || 'index.html', reply);
  });

  adminServer.get<{ Params: { '*': string } }>('/games/*', async (req, reply) =>
    ctx.staticMedia.sendStarterFileReply(
      req.params['*'] || 'index.html',
      reply,
      'public, max-age=3600',
      'Game asset not found'
    )
  );

  adminServer.get<{ Params: { '*': string } }>('/assets/*', async (req, reply) => {
    const rel = (req.params['*'] ?? '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (!rel || rel.includes('..') || rel.includes('\0')) {
      return reply.code(403).send({ ok: false, error: 'Forbidden' });
    }
    const candidateRoots = [
      path.resolve(ctx.config.parentDashboardDist, 'assets'),
      ...ctx.config.sharedAssetsDirs.map((d) => path.resolve(d)),
    ];
    for (const root of candidateRoots) {
      const target = path.resolve(root, rel);
      if (!target.startsWith(root + path.sep)) continue;
      try {
        const st = await fs.stat(target);
        if (!st.isFile()) continue;
        const ext = path.extname(target).toLowerCase();
        return sendStreamWithEtag(
          reply,
          {
            filePath: target,
            size: st.size,
            mtimeMs: st.mtimeMs,
            contentType: MIME_BY_EXT[ext] ?? 'application/octet-stream',
          },
          'public, max-age=3600'
        );
      } catch {
        // try next asset directory
      }
    }
    return reply.code(404).send({ ok: false, error: 'Asset not found' });
  });

  adminServer.setNotFoundHandler(async (req, reply) => {
    const urlPath = (req.url ?? '/').split('?')[0];
    if (
      req.method !== 'GET' ||
      urlPath.startsWith('/api/') ||
      urlPath.startsWith('/ws') ||
      urlPath.startsWith('/mcp') ||
      urlPath.startsWith('/apps/') ||
      urlPath.startsWith('/games/') ||
      urlPath.startsWith('/media/')
    ) {
      return reply.code(404).send({ ok: false, error: `Not found: ${req.method} ${urlPath}` });
    }

    const distRoot = path.resolve(ctx.config.parentDashboardDist);
    if (!existsSync(distRoot)) {
      return reply
        .code(200)
        .type('text/html')
        .send(
          '<!doctype html><html><body><h1>XploreOS Parent Control Plane</h1><p>Admin API & MCP server online. Build <code>@xploreos/parent-dashboard</code> to serve the web UI here.</p></body></html>'
        );
    }

    const requestedRel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
    if (requestedRel.includes('..') || requestedRel.includes('\0')) {
      return reply.code(403).send({ ok: false, error: 'Forbidden' });
    }

    const candidate = path.resolve(distRoot, requestedRel);
    const servePath =
      candidate.startsWith(distRoot + path.sep) && existsSync(candidate) && !urlPath.endsWith('/')
        ? candidate
        : path.join(distRoot, 'index.html');

    try {
      const st = await fs.stat(servePath);
      if (!st.isFile()) return reply.code(404).send({ ok: false, error: 'Dashboard bundle not found' });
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
      return reply.code(404).send({ ok: false, error: 'Dashboard bundle not found' });
    }
  });
}
