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

export function registerAdminCompassRoutes(adminServer: FastifyInstance, ctx: AgentRouteContext): void {
  const resolveFocusProfile = (requested?: string): string =>
    requested && isChildId(ctx.sqlite, requested) ? requested : ctx.getSessionChildId();

  adminServer.get('/api/admin/grokbot/config', async () => {
    return { ok: true, config: ctx.grokbotBridge.getPublicConfig() };
  });

  adminServer.put<{ Body: GrokbotConfigUpdateInput }>('/api/admin/grokbot/config', async (req, reply) => {
    try {
      const config = await ctx.grokbotBridge.updateConfig(req.body ?? {});
      return { ok: true, config };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to update AI Buddy config',
      });
    }
  });

  const handleListAgents = async (focusId: string, reply: { code: (s: number) => { send: (v: unknown) => unknown } }) => {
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
        error: err instanceof Error ? err.message : 'Failed to list parent Grok Bot agents',
      });
    }
  };

  adminServer.get<{ Querystring: { profileId?: string } }>('/api/admin/grokbot/agents', async (req, reply) => {
    return handleListAgents(resolveFocusProfile(req.query?.profileId), reply);
  });

  adminServer.post<{ Body?: { profileId?: string } }>('/api/admin/grokbot/agents', async (req, reply) => {
    return handleListAgents(resolveFocusProfile(req.body?.profileId), reply);
  });

  adminServer.get<{ Params: { ref: string } }>('/api/admin/grokbot/bots/:ref', async (req, reply) => {
    try {
      const result = await ctx.grokbotBridge.getRemoteBot(decodeURIComponent(req.params.ref));
      return { ok: true, ...result };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch AI companion';
      return reply.code(/not found|no bot/i.test(msg) ? 404 : 400).send({ ok: false, error: msg });
    }
  });

  adminServer.post<{ Body?: GrokbotBotCreateInput }>('/api/admin/grokbot/bots', async (req, reply) => {
    try {
      const payload = (req.body ?? {}) as GrokbotBotCreateInput;
      if (payload.assignToProfileId && !isChildId(ctx.sqlite, payload.assignToProfileId)) {
        return reply.code(404).send({ ok: false, error: 'Child profile not found' });
      }
      const result = await ctx.grokbotBridge.createRemoteBot(payload);
      ctx.recordSystemLog('grokbot', 'info', `Created AI companion "${result.bot.name}" (${result.bot.agentId})`);
      return { ok: true, ...result };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to create AI companion',
      });
    }
  });

  adminServer.patch<{ Params: { ref: string }; Body?: GrokbotBotUpdateInput }>(
    '/api/admin/grokbot/bots/:ref',
    async (req, reply) => {
      try {
        const result = await ctx.grokbotBridge.updateRemoteBot(
          decodeURIComponent(req.params.ref),
          (req.body ?? {}) as GrokbotBotUpdateInput
        );
        ctx.recordSystemLog('grokbot', 'info', `Updated AI companion "${result.bot.name}" (${result.bot.agentId})`);
        return { ok: true, ...result };
      } catch (err) {
        return reply.code(400).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to update AI companion',
        });
      }
    }
  );

  adminServer.delete<{ Params: { ref: string } }>('/api/admin/grokbot/bots/:ref', async (req, reply) => {
    try {
      const result = await ctx.grokbotBridge.deleteRemoteBot(decodeURIComponent(req.params.ref));
      ctx.recordSystemLog('grokbot', 'info', `Deleted AI companion "${result.deletedRef}"`);
      return { ok: true, ...result };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to delete AI companion',
      });
    }
  });

  adminServer.post<{
    Body?: {
      profileId?: string;
      agentId?: string;
      displayName?: string;
      setAsDefault?: boolean;
      clearCustom?: boolean;
    };
  }>('/api/admin/grokbot/assign', async (req, reply) => {
    try {
      const payload = req.body ?? {};
      if (payload.profileId && !isChildId(ctx.sqlite, payload.profileId)) {
        return reply.code(404).send({ ok: false, error: 'Child profile not found' });
      }
      const result = await ctx.grokbotBridge.assignBotToChild(payload);
      const child = payload.profileId ? getChild(ctx.sqlite, payload.profileId) : undefined;
      ctx.recordSystemLog(
        'grokbot',
        'info',
        `Assigned AI companion ${result.activeCompanion.agentId} for ${result.activeCompanion.profileId}`
      );
      return { ok: true, ...result, ...(child ? { child } : {}) };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to assign AI companion',
      });
    }
  });

  adminServer.get('/api/admin/grokbot/skills', async (_req, reply) => {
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

  adminServer.post<{ Body?: { agentId?: string; prompt?: string; profileId?: string } }>(
    '/api/admin/grokbot/test-send',
    async (req, reply) => {
      try {
        const result = await ctx.grokbotBridge.sendParentTestPrompt({
          agentId: req.body?.agentId,
          prompt: String(req.body?.prompt ?? ''),
          profileId: resolveFocusProfile(req.body?.profileId),
        });
        return result;
      } catch (err) {
        return reply.code(400).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to run companion test prompt',
        });
      }
    }
  );

  adminServer.get<{ Querystring: { limit?: string; profileId?: string } }>(
    '/api/admin/grokbot/transcript',
    async (req) => {
      const limit = req.query?.limit ? Number(req.query.limit) : 100;
      const focusId = resolveFocusProfile(req.query?.profileId);
      const messages = ctx.grokbotBridge.getMessages(Number.isFinite(limit) ? limit : 100, focusId);
      return { ok: true, messages, messageCount: ctx.grokbotBridge.getMessageCount(focusId) };
    }
  );

  adminServer.delete<{ Querystring: { profileId?: string } }>('/api/admin/grokbot/transcript', async (req) => {
    const focusId = resolveFocusProfile(req.query?.profileId);
    const prev = ctx.getSessionChildId();
    if (focusId !== prev) ctx.grokbotBridge.setActiveProfile(focusId);
    const res = ctx.grokbotBridge.clearTranscript();
    if (focusId !== prev) ctx.bindGrokbotProfile(prev);
    return { ok: true, deleted: res.deletedCount, messages: res.messages };
  });

  adminServer.get<{ Querystring: { force?: string } }>('/api/admin/grokbot/status', async (req) => {
    const forceProbe = req.query?.force === '1' || req.query?.force === 'true';
    const session = await ctx.grokbotSession.getStatus({ forceProbe });
    return { ok: true, session, ...session };
  });

  adminServer.post<{ Body?: { mode?: 'remote_stream' | 'local_display' } }>(
    '/api/admin/grokbot/auth/start',
    async (req, reply) => {
      const mode = req.body?.mode === 'local_display' ? 'local_display' : 'remote_stream';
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

  adminServer.post('/api/admin/grokbot/auth/stop', async () => {
    const session = await ctx.grokbotSession.stopAuth();
    return { ok: true, session, ...session };
  });

  adminServer.post('/api/admin/grokbot/restart', async () => {
    const session = await ctx.grokbotSession.restartApp();
    return { ok: true, session, ...session };
  });

  adminServer.post('/api/admin/grokbot/reset', async () => {
    const session = await ctx.grokbotSession.resetSession();
    return { ok: true, session, ...session };
  });

  adminServer.post('/api/admin/grokbot/test-cli', async () => {
    const probe = await ctx.grokbotBridge.probeCli();
    const session = await ctx.grokbotSession.getStatus({ forceProbe: true, probeOverride: probe });
    return { ok: true, probe, session, ...session };
  });

  adminServer.post('/api/admin/grokbot/autofix', async (_req, reply) => {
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

  adminServer.get('/api/admin/grokbot/skill-pack', async (_req, reply) => {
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

  adminServer.patch<{ Body?: UpdateSkillPackPatch }>('/api/admin/grokbot/skill-pack', async (req, reply) => {
    try {
      const res = await ctx.compassSkillInjector.updateSkillPack(req.body ?? {});
      ctx.recordSystemLog(
        'compass-skill-pack',
        'info',
        `Updated Compass skill pack (${res.config.enabledSkillModules.length} modules enabled)`
      );
      return res;
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to update Compass skill pack',
      });
    }
  });

  adminServer.post<{ Body?: BotProvisionRequest }>('/api/admin/grokbot/bots/provision', async (req, reply) => {
    try {
      const payload = (req.body ?? {}) as BotProvisionRequest;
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
  });

  adminServer.post<{ Params: { id: string } }>('/api/admin/grokbot/bots/:id/restore', async (req, reply) => {
    try {
      return await ctx.compassSkillInjector.restoreOriginalBot(decodeURIComponent(req.params.id));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to restore original bot';
      return reply.code(/not found|no original/i.test(msg) ? 404 : 400).send({ ok: false, error: msg });
    }
  });

  adminServer.post<{
    Body?: { botId?: string; prompt?: string; profileId?: string; hintAttemptCount?: number };
  }>('/api/admin/grokbot/test-skill-pack', async (req, reply) => {
    try {
      return await ctx.compassSkillInjector.testSkillPack({
        botId: req.body?.botId,
        prompt: req.body?.prompt,
        profileId: resolveFocusProfile(req.body?.profileId),
        hintAttemptCount: req.body?.hintAttemptCount,
      });
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to test Compass skill pack',
      });
    }
  });

  adminServer.post<{ Body?: { agentId?: string; prompt?: string; profileId?: string } }>(
    '/api/admin/grokbot/test-prompt',
    async (req, reply) => {
      try {
        const prompt = String(req.body?.prompt ?? '').trim() || 'Say hi in 1 short sentence';
        return await ctx.grokbotBridge.sendParentTestPrompt({
          agentId: req.body?.agentId,
          prompt,
          profileId: resolveFocusProfile(req.body?.profileId),
        });
      } catch (err) {
        return reply.code(400).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to run Compass test prompt',
        });
      }
    }
  );
}
