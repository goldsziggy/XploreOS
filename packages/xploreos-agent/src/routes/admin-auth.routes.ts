import type { FastifyInstance } from 'fastify';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { sendStreamWithEtag } from '../bootstrap/static-media.js';
import { createXploreOsMcpServer } from '../mcp/server.js';
import {
  adminPathNeedsAuth,
  createSessionToken,
  evaluateAdminCors,
  verifySessionToken,
} from '../services/admin-auth.js';
import { PARENT_TERMINAL_WS_PATH } from '../services/parent-terminal.js';
import {
  readAdminRequestToken,
  sendParentSession,
  type AgentRouteContext,
} from './context.js';

export function registerAdminAuthRoutes(adminServer: FastifyInstance, ctx: AgentRouteContext): void {
  adminServer.addHook('onRequest', async (req, reply) => {
    const pathOnly = req.url.split('?')[0] ?? req.url;
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    const corsDecision = evaluateAdminCors({
      origin,
      hostHeader: typeof req.headers.host === 'string' ? req.headers.host : undefined,
      allowedOrigins: ctx.configuredCorsOrigins,
    });
    const isAdminWs =
      pathOnly === '/ws/admin' ||
      pathOnly === '/ws/admin/grokbot-auth' ||
      pathOnly === PARENT_TERMINAL_WS_PATH;
    const allowLocalParentTerminalOrigin =
      pathOnly === PARENT_TERMINAL_WS_PATH &&
      (origin === `http://127.0.0.1:${ctx.config.kidPort}` || origin === `http://localhost:${ctx.config.kidPort}`);
    if (origin && !corsDecision.allow && !allowLocalParentTerminalOrigin) {
      if (pathOnly.startsWith('/api/') || pathOnly === '/mcp' || pathOnly.startsWith('/mcp/') || isAdminWs) {
        return reply.code(403).send({ ok: false, error: 'Cross-origin request blocked' });
      }
      return;
    }
    if (origin && (corsDecision.allow || allowLocalParentTerminalOrigin)) {
      reply.header('Access-Control-Allow-Origin', origin);
      reply.header('Access-Control-Allow-Credentials', 'true');
      reply.header('Vary', 'Origin');
      reply.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Admin-Token, X-Parent-Token');
      reply.header('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      if (req.method === 'OPTIONS') return reply.code(204).send();
    }

    if (!isAdminWs && !adminPathNeedsAuth(req.url, req.method)) return;
    const isAdminCover = pathOnly === '/api/admin/emubrowser/cover' && req.method === 'GET';
    const isAdminWorksheetMedia =
      req.method === 'GET' &&
      /^\/api\/admin\/worksheets\/[^/]+\/(?:pdf|print-pdf|page\/\d+\.png)$/.test(pathOnly);
    const isAdminActivitySnapshot =
      req.method === 'GET' && pathOnly === '/api/admin/activity/snapshot.png';
    const token = readAdminRequestToken(
      req,
      isAdminWs || isAdminCover || isAdminWorksheetMedia || isAdminActivitySnapshot
    );
    if (!verifySessionToken(token, ctx.adminSessionSecret)) {
      return reply.code(401).send({ ok: false, error: 'Parent sign-in required', code: 'AUTH_REQUIRED' });
    }
  });

  adminServer.addHook('onResponse', ctx.checklistBroadcastHook);

  adminServer.addContentTypeParser(
    ['application/zip', 'application/pdf', 'application/octet-stream', 'multipart/form-data'],
    { parseAs: 'buffer' },
    (_req, body, done) => {
      done(null, body);
    }
  );

  adminServer.get('/api/admin/auth/status', async () => ({
    ok: true,
    mustChangePin: ctx.systemControls.mustChangePin(),
    https: true,
    tls: ctx.getDeviceTls(),
  }));

  adminServer.get('/api/admin/health', async () => ({
    ok: true,
    status: 'ok',
    dualStack: ctx.getAdminBindHost() === '::',
    bindHost: ctx.getAdminBindHost(),
    adminPort: ctx.config.adminPort,
    certSans: ctx.getDeviceTls().sans ?? [],
  }));

  adminServer.get('/api/admin/tls/cert.pem', async (_req, reply) => {
    reply.header('Content-Type', 'application/x-pem-file');
    reply.header('Content-Disposition', 'attachment; filename="xploreos-admin.crt"');
    return reply.send(ctx.getTlsMaterial().cert);
  });

  adminServer.get('/api/admin/tls/cert.crt', async (_req, reply) => {
    reply.header('Content-Type', 'application/x-pem-file');
    reply.header('Content-Disposition', 'attachment; filename="xploreos-admin.crt"');
    return reply.send(ctx.getTlsMaterial().cert);
  });

  adminServer.post<{ Body?: { pin?: string } }>('/api/admin/session', async (req, reply) => {
    if (ctx.systemControls.mustChangePin()) {
      return reply.code(409).send({
        ok: false,
        mustChangePin: true,
        code: 'PIN_CHANGE_REQUIRED',
        error: 'Choose a new Parent PIN before signing in',
      });
    }
    const gate = ctx.pinAttempts.check();
    if (!gate.ok) {
      return reply.code(429).send({ ok: false, error: 'Too many PIN tries. Wait a minute and try again.' });
    }
    if (!ctx.systemControls.verifyPin(req.body?.pin)) {
      ctx.pinAttempts.fail();
      return reply.code(401).send({ ok: false, error: 'Incorrect Parent PIN' });
    }
    ctx.pinAttempts.succeed();
    const token = createSessionToken(ctx.adminSessionSecret, 12 * 60 * 60 * 1000);
    sendParentSession(reply, token);
    return { ok: true, token, mustChangePin: false };
  });

  adminServer.post<{ Body?: { newPin?: string } }>('/api/admin/pin/first-run', async (req, reply) => {
    if (!ctx.systemControls.mustChangePin()) {
      return reply.code(400).send({ ok: false, error: 'Parent PIN is already set' });
    }
    const res = ctx.systemControls.setPin(req.body?.newPin);
    if (!res.ok) return reply.code(400).send({ ok: false, error: res.error ?? 'Invalid PIN' });
    ctx.revokeParentTokens();
    const token = createSessionToken(ctx.adminSessionSecret, 12 * 60 * 60 * 1000);
    sendParentSession(reply, token);
    return { ok: true, token, mustChangePin: false };
  });

  // Stateless Streamable HTTP MCP Endpoint (fresh McpServer + Transport per request)
  adminServer.post('/mcp', async (req, reply) => {
    const currentAccept = String(req.raw.headers.accept ?? '');
    if (!currentAccept.includes('application/json') || !currentAccept.includes('text/event-stream')) {
      req.raw.headers.accept = 'application/json, text/event-stream';
    }

    const server = createXploreOsMcpServer(ctx.bridge, ctx.economy);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    reply.hijack();
    reply.raw.on('close', () => {
      void transport.close();
      void server.close();
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req.raw, reply.raw, req.body);
    } catch (err) {
      console.error('[xploreos-mcp] Error handling MCP request:', err);
      if (!reply.raw.headersSent) {
        reply.raw.writeHead(500, { 'Content-Type': 'application/json' });
        reply.raw.end(
          JSON.stringify({
            jsonrpc: '2.0',
            error: { code: -32603, message: 'Internal MCP server error' },
            id: null,
          })
        );
      }
    }
  });

  adminServer.route({
    method: ['GET', 'DELETE'],
    url: '/mcp',
    handler: async (_req, reply) =>
      reply.code(405).send({
        jsonrpc: '2.0',
        error: { code: -32000, message: 'Method not allowed on stateless MCP endpoint; use POST /mcp' },
        id: null,
      }),
  });

  adminServer.get<{ Params: { filename: string } }>('/media/mail/:filename', async (req, reply) => {
    const asset = await ctx.staticMedia.resolveMailMediaAsset(req.params.filename);
    if (!asset) return reply.code(404).send({ ok: false, error: 'Mail media not found' });
    return sendStreamWithEtag(reply, asset, 'private, max-age=3600');
  });

  adminServer.get<{ Params: { filename: string } }>('/media/grokbot/:filename', async (req, reply) => {
    const asset = await ctx.staticMedia.resolveGrokbotMediaAsset(req.params.filename);
    if (!asset) return reply.code(404).send({ ok: false, error: 'Buddy media not found' });
    return sendStreamWithEtag(reply, asset, 'private, max-age=3600');
  });
}
