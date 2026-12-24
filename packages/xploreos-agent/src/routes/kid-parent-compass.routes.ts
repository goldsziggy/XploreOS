import type { FastifyInstance } from 'fastify';
import type {
  BotProvisionRequest,
  GrokbotBotCreateInput,
  GrokbotBotUpdateInput,
} from '@xploreos/shared';
import type { GrokbotConfigUpdateInput } from '../services/grokbot-bridge.js';
import type { UpdateSkillPackPatch } from '../services/grokbot-skill-injector.js';
import { getChild, isChildId } from '../services/profiles.js';
import type { AgentRouteContext } from './context.js';

export function registerKidParentCompassRoutes(kidServer: FastifyInstance, ctx: AgentRouteContext): void {
  kidServer.get<{ Querystring: { force?: string } }>('/api/kid/parent/grokbot/status', async (req, reply) => {
    if (!ctx.requireParent(req, reply)) return;
    const forceProbe = req.query?.force === '1' || req.query?.force === 'true';
    const session = await ctx.grokbotSession.getStatus({ forceProbe });
    return { ok: true, session, ...session };
  });

  kidServer.post<{ Body?: { token?: string; mode?: 'remote_stream' | 'local_display' } }>(
    '/api/kid/parent/grokbot/auth/start',
    async (req, reply) => {
      if (!ctx.requireParent(req, reply)) return;
      const mode = req.body?.mode === 'remote_stream' ? 'remote_stream' : 'local_display';
      try {
        const session = await ctx.grokbotSession.startAuth(mode);
        return { ok: true, session, ...session };
      } catch (err) {
        return reply.code(500).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to start Grokbot sign-in session',
        });
      }
    }
  );

  kidServer.post<{ Body?: { token?: string } }>('/api/kid/parent/grokbot/auth/stop', async (req, reply) => {
    if (!ctx.requireParent(req, reply)) return;
    const session = await ctx.grokbotSession.stopAuth();
    return { ok: true, session, ...session };
  });

  kidServer.post<{ Body?: { token?: string } }>('/api/kid/parent/grokbot/restart', async (req, reply) => {
    if (!ctx.requireParent(req, reply)) return;
    const session = await ctx.grokbotSession.restartApp();
    return { ok: true, session, ...session };
  });

  kidServer.post<{ Body?: { token?: string } }>('/api/kid/parent/grokbot/reset', async (req, reply) => {
    if (!ctx.requireParent(req, reply)) return;
    const session = await ctx.grokbotSession.resetSession();
    return { ok: true, session, ...session };
  });

  kidServer.post<{ Body?: { token?: string } }>('/api/kid/parent/grokbot/test-cli', async (req, reply) => {
    if (!ctx.requireParent(req, reply)) return;
    const probe = await ctx.grokbotBridge.probeCli();
    const session = await ctx.grokbotSession.getStatus({ forceProbe: true, probeOverride: probe });
    return { ok: true, probe, session, ...session };
  });

  kidServer.post<{ Body?: { token?: string } }>('/api/kid/parent/grokbot/autofix', async (req, reply) => {
    if (!ctx.requireParent(req, reply)) return;
    try {
      const res = await ctx.grokbotSession.autofix();
      return { ok: true, fixed: res.fixed, actionsTaken: res.actionsTaken, session: res.status, ...res.status };
    } catch (err) {
      return reply.code(500).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to run GrokBot auto-fix',
      });
    }
  });

  kidServer.post<{
    Body?: { token?: string; agentId?: string; prompt?: string; profileId?: string };
  }>('/api/kid/parent/grokbot/test-prompt', async (req, reply) => {
    if (!ctx.requireParent(req, reply)) return;
    try {
      const focusId =
        req.body?.profileId && isChildId(ctx.sqlite, req.body.profileId)
          ? req.body.profileId
          : ctx.getSessionChildId();
      const prompt = String(req.body?.prompt ?? '').trim() || 'Say hi in 1 short sentence';
      return await ctx.grokbotBridge.sendParentTestPrompt({
        agentId: req.body?.agentId,
        prompt,
        profileId: focusId,
      });
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to run Compass test prompt',
      });
    }
  });

  kidServer.get('/api/kid/parent/grokbot/config', async (req, reply) => {
    if (!ctx.requireParent(req, reply)) return;
    return { ok: true, config: ctx.grokbotBridge.getPublicConfig() };
  });

  kidServer.put<{ Body?: GrokbotConfigUpdateInput & { token?: string } }>(
    '/api/kid/parent/grokbot/config',
    async (req, reply) => {
      if (!ctx.requireParent(req, reply)) return;
      try {
        const { token: _token, ...patch } = req.body ?? {};
        const config = await ctx.grokbotBridge.updateConfig(patch);
        return { ok: true, config };
      } catch (err) {
        return reply.code(400).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to update AI Buddy config',
        });
      }
    }
  );

  const handleListAgents = async (
    req: Parameters<typeof ctx.requireParent>[0],
    reply: Parameters<typeof ctx.requireParent>[1],
    requestedProfileId?: string
  ) => {
    if (!ctx.requireParent(req, reply)) return;
    const focusId =
      requestedProfileId && isChildId(ctx.sqlite, requestedProfileId)
        ? requestedProfileId
        : ctx.getSessionChildId();
    try {
      const result = await ctx.grokbotBridge.listParentAgents(focusId);
      return { ok: true, ...result };
    } catch (err) {
      const cfg = ctx.grokbotBridge.getPublicConfig();
      const needsAuth = cfg.mode === 'live' && !cfg.hasCredentials;
      return reply.code(needsAuth ? 200 : 400).send({
        ok: false,
        needsAuth,
        mode: cfg.mode,
        allowedAgentId: cfg.allowedAgentId,
        activeCompanion: ctx.grokbotBridge.resolveEffectiveCompanion(focusId),
        cliAvailable: cfg.cliAvailable,
        cliVersion: cfg.cliVersion,
        agents: [],
        error: err instanceof Error ? err.message : 'Failed to list parent Grok Bot companions',
      });
    }
  };

  kidServer.get<{ Querystring: { profileId?: string } }>('/api/kid/parent/grokbot/agents', async (req, reply) =>
    handleListAgents(req, reply, req.query?.profileId)
  );

  kidServer.post<{ Body?: { token?: string; profileId?: string } }>(
    '/api/kid/parent/grokbot/agents',
    async (req, reply) => handleListAgents(req, reply, req.body?.profileId)
  );

  kidServer.post<{ Body?: GrokbotBotCreateInput & { token?: string } }>(
    '/api/kid/parent/grokbot/bots',
    async (req, reply) => {
      if (!ctx.requireParent(req, reply)) return;
      try {
        const { token: _token, ...payload } = (req.body ?? {}) as GrokbotBotCreateInput & { token?: string };
        if (payload.assignToProfileId && !isChildId(ctx.sqlite, payload.assignToProfileId)) {
          return reply.code(404).send({ ok: false, error: 'Child profile not found' });
        }
        const result = await ctx.grokbotBridge.createRemoteBot(payload);
        ctx.recordSystemLog('grokbot', 'info', `Parent Mode created AI companion "${result.bot.name}" (${result.bot.agentId})`);
        return { ok: true, ...result };
      } catch (err) {
        return reply.code(400).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to create AI companion',
        });
      }
    }
  );

  kidServer.patch<{ Params: { ref: string }; Body?: GrokbotBotUpdateInput & { token?: string } }>(
    '/api/kid/parent/grokbot/bots/:ref',
    async (req, reply) => {
      if (!ctx.requireParent(req, reply)) return;
      try {
        const { token: _token, ...payload } = (req.body ?? {}) as GrokbotBotUpdateInput & { token?: string };
        const result = await ctx.grokbotBridge.updateRemoteBot(decodeURIComponent(req.params.ref), payload);
        ctx.recordSystemLog('grokbot', 'info', `Parent Mode updated AI companion "${result.bot.name}" (${result.bot.agentId})`);
        return { ok: true, ...result };
      } catch (err) {
        return reply.code(400).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to update AI companion',
        });
      }
    }
  );

  kidServer.delete<{ Params: { ref: string }; Body?: { token?: string } }>(
    '/api/kid/parent/grokbot/bots/:ref',
    async (req, reply) => {
      if (!ctx.requireParent(req, reply)) return;
      try {
        const result = await ctx.grokbotBridge.deleteRemoteBot(decodeURIComponent(req.params.ref));
        ctx.recordSystemLog('grokbot', 'info', `Parent Mode deleted AI companion "${result.deletedRef}"`);
        return { ok: true, ...result };
      } catch (err) {
        return reply.code(400).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to delete AI companion',
        });
      }
    }
  );

  kidServer.post<{
    Body?: {
      token?: string;
      profileId?: string;
      agentId?: string;
      displayName?: string;
      setAsDefault?: boolean;
      clearCustom?: boolean;
    };
  }>('/api/kid/parent/grokbot/assign', async (req, reply) => {
    if (!ctx.requireParent(req, reply)) return;
    try {
      const { token: _token, ...payload } = req.body ?? {};
      if (payload.profileId && !isChildId(ctx.sqlite, payload.profileId)) {
        return reply.code(404).send({ ok: false, error: 'Child profile not found' });
      }
      const result = await ctx.grokbotBridge.assignBotToChild(payload);
      const child = payload.profileId ? getChild(ctx.sqlite, payload.profileId) : undefined;
      ctx.recordSystemLog(
        'grokbot',
        'info',
        `Parent Mode assigned AI companion ${result.activeCompanion.agentId} for ${result.activeCompanion.profileId}`
      );
      return { ok: true, ...result, ...(child ? { child } : {}) };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to assign AI companion',
      });
    }
  });

  kidServer.get('/api/kid/parent/grokbot/skills', async (req, reply) => {
    if (!ctx.requireParent(req, reply)) return;
    try {
      const result = await ctx.grokbotBridge.listRemoteSkills();
      return { ok: true, ...result };
    } catch (err) {
      const cfg = ctx.grokbotBridge.getPublicConfig();
      const needsAuth = cfg.mode === 'live' && !cfg.hasCredentials;
      return reply.code(needsAuth ? 200 : 400).send({
        ok: false,
        needsAuth,
        mode: cfg.mode,
        skills: [],
        error: err instanceof Error ? err.message : 'Failed to list Grok Bot skills',
      });
    }
  });

  kidServer.get('/api/kid/parent/grokbot/skill-pack', async (req, reply) => {
    if (!ctx.requireParent(req, reply)) return;
    try {
      return {
        ok: true,
        manifest: ctx.compassSkillInjector.loadManifest(true),
        config: ctx.compassSkillInjector.getConfig(),
      };
    } catch (err) {
      return reply.code(500).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to load Compass skill pack',
      });
    }
  });

  kidServer.patch<{ Body?: UpdateSkillPackPatch & { token?: string } }>(
    '/api/kid/parent/grokbot/skill-pack',
    async (req, reply) => {
      if (!ctx.requireParent(req, reply)) return;
      try {
        const { token: _token, ...patch } = req.body ?? {};
        return await ctx.compassSkillInjector.updateSkillPack(patch);
      } catch (err) {
        return reply.code(400).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to update Compass skill pack',
        });
      }
    }
  );

  kidServer.post<{ Body?: BotProvisionRequest & { token?: string } }>(
    '/api/kid/parent/grokbot/bots/provision',
    async (req, reply) => {
      if (!ctx.requireParent(req, reply)) return;
      try {
        const { token: _token, ...payload } = (req.body ?? {}) as BotProvisionRequest & { token?: string };
        if (payload.assignToProfileId && !isChildId(ctx.sqlite, payload.assignToProfileId)) {
          return reply.code(404).send({ ok: false, error: 'Child profile not found' });
        }
        return await ctx.compassSkillInjector.provisionBot(payload);
      } catch (err) {
        return reply.code(400).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to provision Compass bot',
        });
      }
    }
  );

  kidServer.post<{ Params: { id: string }; Body?: { token?: string } }>(
    '/api/kid/parent/grokbot/bots/:id/restore',
    async (req, reply) => {
      if (!ctx.requireParent(req, reply)) return;
      try {
        return await ctx.compassSkillInjector.restoreOriginalBot(decodeURIComponent(req.params.id));
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to restore original bot';
        return reply.code(/not found|no original/i.test(msg) ? 404 : 400).send({ ok: false, error: msg });
      }
    }
  );

  kidServer.post<{
    Body?: { token?: string; botId?: string; prompt?: string; profileId?: string; hintAttemptCount?: number };
  }>('/api/kid/parent/grokbot/test-skill-pack', async (req, reply) => {
    if (!ctx.requireParent(req, reply)) return;
    try {
      const focusId =
        req.body?.profileId && isChildId(ctx.sqlite, req.body.profileId)
          ? req.body.profileId
          : ctx.getSessionChildId();
      return await ctx.compassSkillInjector.testSkillPack({
        botId: req.body?.botId,
        prompt: req.body?.prompt,
        profileId: focusId,
        hintAttemptCount: req.body?.hintAttemptCount,
      });
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to run Compass skill pack check',
      });
    }
  });

  kidServer.post<{
    Body?: { token?: string; agentId?: string; prompt?: string; profileId?: string };
  }>('/api/kid/parent/grokbot/test-send', async (req, reply) => {
    if (!ctx.requireParent(req, reply)) return;
    try {
      const focusId =
        req.body?.profileId && isChildId(ctx.sqlite, req.body.profileId)
          ? req.body.profileId
          : ctx.getSessionChildId();
      return await ctx.grokbotBridge.sendParentTestPrompt({
        agentId: req.body?.agentId,
        prompt: String(req.body?.prompt ?? ''),
        profileId: focusId,
      });
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to run companion test prompt',
      });
    }
  });

  kidServer.get<{ Querystring: { limit?: string; profileId?: string } }>(
    '/api/kid/parent/grokbot/transcript',
    async (req, reply) => {
      if (!ctx.requireParent(req, reply)) return;
      const limit = req.query?.limit ? Number(req.query.limit) : 100;
      const focusId =
        req.query?.profileId && isChildId(ctx.sqlite, req.query.profileId)
          ? req.query.profileId
          : ctx.getSessionChildId();
      const messages = ctx.grokbotBridge.getMessages(Number.isFinite(limit) ? limit : 100, focusId);
      return { ok: true, messages, messageCount: ctx.grokbotBridge.getMessageCount(focusId) };
    }
  );

  kidServer.delete<{ Querystring: { profileId?: string }; Body?: { token?: string } }>(
    '/api/kid/parent/grokbot/transcript',
    async (req, reply) => {
      if (!ctx.requireParent(req, reply)) return;
      const prev = ctx.getSessionChildId();
      const focusId =
        req.query?.profileId && isChildId(ctx.sqlite, req.query.profileId) ? req.query.profileId : prev;
      if (focusId !== prev) ctx.grokbotBridge.setActiveProfile(focusId);
      const res = ctx.grokbotBridge.clearTranscript();
      if (focusId !== prev) ctx.bindGrokbotProfile(prev);
      return { ok: true, deleted: res.deletedCount, messages: res.messages };
    }
  );
}
