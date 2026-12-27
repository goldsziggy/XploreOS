import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { getGlyphkinUpdateStatus, pullLatestGlyphkin } from '../services/game-updater.js';
import type { AgentRouteContext } from './context.js';

function mountGlyphkinUpdateRoutes(
  server: FastifyInstance,
  prefix: string,
  parentGate: boolean,
  ctx: AgentRouteContext
): void {
  const allowParent = (req: FastifyRequest, reply: FastifyReply): boolean => {
    if (!parentGate) return true;
    return ctx.requireParent(req, reply);
  };

  server.get<{ Querystring: { check?: string } }>(
    `${prefix}/apps/glyphkin/update-status`,
    async (req, reply) => {
      if (!allowParent(req, reply)) return;
      const checkRemote = req.query?.check === '1' || req.query?.check === 'true';
      return getGlyphkinUpdateStatus(ctx.config, { checkRemote });
    }
  );

  server.post<{ Body?: { source?: 'auto' | 'github' | 'local' } }>(
    `${prefix}/apps/glyphkin/pull-latest`,
    async (req, reply) => {
      if (!allowParent(req, reply)) return;
      try {
        const rawSource = req.body?.source;
        const source = rawSource === 'github' || rawSource === 'local' ? rawSource : 'auto';
        const result = await pullLatestGlyphkin(ctx.config, ctx.bridge, { source });
        if (!result.ok) {
          return reply.code(502).send(result);
        }
        ctx.recordSystemLog('apps', 'info', result.message);
        return result;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to pull latest Glyphkin';
        return reply.code(500).send({
          ok: false,
          slug: 'glyphkin',
          message: msg,
          error: msg,
        });
      }
    }
  );
}

export function registerAdminGameUpdateRoutes(
  kidServer: FastifyInstance,
  adminServer: FastifyInstance,
  ctx: AgentRouteContext
): void {
  mountGlyphkinUpdateRoutes(kidServer, '/api/kid/parent', true, ctx);
  mountGlyphkinUpdateRoutes(kidServer, '/api/parent', true, ctx);
  mountGlyphkinUpdateRoutes(adminServer, '/api/admin', false, ctx);

  // Read-only installed version info for Kid Shell Open Box inspector
  kidServer.get<{ Querystring: { check?: string } }>('/api/kid/apps/glyphkin/version', async (req) => {
    const checkRemote = req.query?.check === '1' || req.query?.check === 'true';
    return getGlyphkinUpdateStatus(ctx.config, { checkRemote });
  });

  // Safe first-party update endpoint for kids inside Glyphkin Open Box:
  // strictly pinned to the official goldsziggy/glyphkin release/repo (no arbitrary URLs,
  // slugs, or economy changes) and coalesced in-flight against duplicate clicks.
  kidServer.post('/api/kid/apps/glyphkin/pull-latest', async (_req, reply) => {
    try {
      const result = await pullLatestGlyphkin(ctx.config, ctx.bridge, { source: 'auto' });
      if (!result.ok) {
        return reply.code(502).send(result);
      }
      ctx.recordSystemLog('apps', 'info', result.message);
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to pull latest Glyphkin';
      return reply.code(500).send({
        ok: false,
        slug: 'glyphkin',
        message: msg,
        error: msg,
      });
    }
  });
}
