import Fastify from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import sharp from 'sharp';
import { createAgentContext } from './bootstrap/services.js';
import { registerHttpCompression } from './bootstrap/http-compress.js';
import { startAgentBackgroundTimers } from './bootstrap/timers.js';
import { registerAdminAppsRoutes } from './routes/admin-apps.routes.js';
import { registerAdminAuthRoutes } from './routes/admin-auth.routes.js';
import { registerAdminCompassRoutes } from './routes/admin-compass.routes.js';
import { registerAdminCurriculumRoutes } from './routes/admin-curriculum.routes.js';
import { registerAdminMailRoutes } from './routes/admin-mail.routes.js';
import { registerAdminOverridesRoutes } from './routes/admin-overrides.routes.js';
import { registerAdminSystemRoutes } from './routes/admin-system.routes.js';
import { registerAdminTerminalWsRoute } from './routes/admin-terminal.ws.js';
import { registerAdminWorksheetsRoutes } from './routes/admin-worksheets.routes.js';
import { registerClassroomAndVoiceRoutes } from './routes/classroom.routes.js';
import { registerKidBootstrapRoutes } from './routes/kid-bootstrap.routes.js';
import { registerKidCompassGamesRoutes } from './routes/kid-compass-games.routes.js';
import { registerKidDeskRoutes } from './routes/kid-desk.routes.js';
import { registerKidEconomyRoutes } from './routes/kid-economy.routes.js';
import { registerKidMailRoutes } from './routes/kid-mail.routes.js';
import { registerKidParentBridgeRoutes } from './routes/kid-parent-bridge.routes.js';
import { evaluateKidCors } from './services/admin-auth.js';
import { PROFILE_ID_RE } from './services/profiles.js';
import { registerAdminWebSocketRoutes } from './ws/admin-ws.js';
import { registerKidWebSocketRoutes } from './ws/kid-ws.js';

// Prevent libvips/glibc from retaining 100-250 MB of fragmented native image arenas
sharp.cache(false);
sharp.concurrency(1);

const ctx = await createAgentContext();

// 1. Kid Loopback Server (127.0.0.1:4000)
const kidServer = Fastify({ bodyLimit: 35 * 1024 * 1024 });
const kidCorsExtra = (process.env.XPLOREOS_KID_CORS_ORIGINS ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
await kidServer.register(cors, {
  origin: (origin, cb) => {
    cb(null, evaluateKidCors(origin, kidCorsExtra));
  },
});
await kidServer.register(websocket);
registerHttpCompression(kidServer);

kidServer.addContentTypeParser(
  ['application/pdf', 'application/octet-stream', 'multipart/form-data'],
  { parseAs: 'buffer' },
  (_req, body, done) => {
    done(null, body);
  }
);

const CHILD_ID_CACHE_TTL_MS = 10_000;
let cachedChildIds = new Set<string>();
let negativeChildIds = new Set<string>();
let childIdsCachedAtMs = 0;

function refreshCachedChildIds(now: number): void {
  const rows = ctx.sqlite
    .prepare(`SELECT id FROM profiles WHERE kind = 'child'`)
    .all() as Array<{ id: string }>;
  cachedChildIds = new Set(rows.map((r) => r.id));
  negativeChildIds = new Set();
  childIdsCachedAtMs = now;
}

function isCachedChildId(profileId: string): boolean {
  if (!PROFILE_ID_RE.test(profileId)) return false;
  const now = Date.now();
  if (now - childIdsCachedAtMs >= CHILD_ID_CACHE_TTL_MS) {
    refreshCachedChildIds(now);
  }
  if (cachedChildIds.has(profileId)) return true;
  if (negativeChildIds.has(profileId)) return false;
  refreshCachedChildIds(now);
  if (cachedChildIds.has(profileId)) return true;
  negativeChildIds.add(profileId);
  return false;
}

kidServer.addHook('onRequest', async (req) => {
  const header = req.headers['x-xplore-profile'];
  const profileId = Array.isArray(header) ? header[0] : header;
  if (profileId && isCachedChildId(profileId)) ctx.bindChildSession(profileId);
});
kidServer.addHook('onResponse', ctx.checklistBroadcastHook);

// 2. Parent Control Plane & MCP Server (HTTPS :8443)
const tlsMaterial = ctx.getTlsMaterial();
const adminServer = Fastify({
  https: { key: tlsMaterial.key, cert: tlsMaterial.cert },
  bodyLimit: 80 * 1024 * 1024,
});
await adminServer.register(websocket);
registerHttpCompression(adminServer);
ctx.setAdminServer(adminServer);

// 3. Register WebSocket Handlers & Route Modules
registerKidWebSocketRoutes(kidServer, ctx);
registerKidBootstrapRoutes(kidServer, ctx);
registerKidDeskRoutes(kidServer, ctx);
registerKidEconomyRoutes(kidServer, ctx);
registerKidMailRoutes(kidServer, ctx);
registerKidCompassGamesRoutes(kidServer, ctx);
registerKidParentBridgeRoutes(kidServer, ctx);

registerAdminAuthRoutes(adminServer, ctx);
registerAdminWebSocketRoutes(adminServer, ctx);
registerAdminTerminalWsRoute(adminServer, ctx);
registerAdminCurriculumRoutes(kidServer, adminServer, ctx);
registerAdminWorksheetsRoutes(kidServer, adminServer, ctx);
registerAdminAppsRoutes(kidServer, adminServer, ctx);
registerAdminOverridesRoutes(adminServer, ctx);
registerAdminCompassRoutes(adminServer, ctx);
registerAdminMailRoutes(adminServer, ctx);
registerAdminSystemRoutes(adminServer, ctx);
registerClassroomAndVoiceRoutes(kidServer, adminServer, ctx);

// 4. Listen on Kid Loopback (:4000) First, Then Admin HTTPS (:8443) & Background Tasks
await kidServer.listen({ host: '127.0.0.1', port: ctx.config.kidPort });
const timers = startAgentBackgroundTimers(ctx);

// Sync EmuBrowser bundles asynchronously so :4000 is immediately responsive on cold boot
void ctx.emuBrowserService.syncInstalledBundles().catch((err) => {
  ctx.recordSystemLog(
    'emubrowser',
    'warn',
    `syncInstalledBundles failed: ${err instanceof Error ? err.message : String(err)}`
  );
});

// 5. Bind Parent Control Plane (:8443) & Wire Graceful Shutdown
adminServer.server.on('tlsClientError', (err: Error, tlsSocket: { remoteAddress?: string }) => {
  const peer = tlsSocket?.remoteAddress ?? 'unknown';
  ctx.recordSystemLog('tls', 'warn', `TLS handshake error from ${peer}: ${err.message}`);
  console.warn(`[xploreos-tls] Handshake error from ${peer}: ${err.message}`);
});

try {
  // Bind dual-stack IPv6+IPv4 (:: with ipv6Only: false) so mDNS IPv6, LAN IPv4,
  // Tailscale 100.x.y.z, and Tailscale fd7a:115c:a1e0:: all reach :8443 cleanly.
  await adminServer.listen({
    host: '::',
    port: ctx.config.adminPort,
    ipv6Only: false,
  } as { host: string; port: number; ipv6Only: boolean });
  ctx.setAdminBindHost('::');
} catch {
  ctx.setAdminBindHost('0.0.0.0');
  await adminServer.listen({ host: '0.0.0.0', port: ctx.config.adminPort });
}

// Auto-refresh TLS SANs with active LAN/Tailscale addresses & pre-warm hardware telemetry cache
void ctx.ensureTlsSansCurrent();
void ctx.collectSystemTelemetry().catch(() => {});

const bindHost = ctx.getAdminBindHost();
console.log(`[xploreos-agent] Kid loopback API listening on http://127.0.0.1:${ctx.config.kidPort}`);
console.log(
  `[xploreos-agent] Parent Control Plane & MCP listening on https://${bindHost === '::' ? '[::]' : bindHost}:${ctx.config.adminPort}`
);
if (tlsMaterial.created) {
  console.log(`[xploreos-agent] Created TLS certificate at ${tlsMaterial.certPath}`);
}
if (ctx.systemControls.mustChangePin()) {
  console.log('[xploreos-agent] Parent PIN must be changed before the dashboard or Parent Mode will unlock');
}

let shuttingDown = false;

async function shutdown(): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  timers.stop();
  ctx.grokbotSession.dispose();
  ctx.parentTerminal.dispose();
  ctx.swayIpc.stopPolling();
  await ctx.dictationService.dispose().catch(() => {});
  ctx.deskFs.stopTuxPaintWatcher();
  ctx.deskCloudSync.stop();
  await ctx.mailWorker.stop().catch(() => {});
  await kidServer.close().catch(() => {});
  await adminServer.close().catch(() => {});
  try {
    ctx.sqlite.close();
  } catch {
    // Already closed
  }
  process.exit(0);
}

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
