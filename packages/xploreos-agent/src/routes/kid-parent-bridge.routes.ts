import type { FastifyInstance } from 'fastify';
import {
  ThermalProfileSchema,
  type ScreenTimeGrantKind,
  type ScreenTimeGrantSource,
} from '@xploreos/shared';
import { createSessionToken } from '../services/admin-auth.js';
import { normalizeTerminalMode, PARENT_TERMINAL_WS_PATH } from '../services/parent-terminal.js';
import {
  createChild,
  isChildId,
  listChildren,
  setAllowedApps,
  updateChild,
} from '../services/profiles.js';
import { readParentToken, type AgentRouteContext } from './context.js';
import { registerKidParentCompassRoutes } from './kid-parent-compass.routes.js';

export function registerKidParentBridgeRoutes(kidServer: FastifyInstance, ctx: AgentRouteContext): void {
  kidServer.post<{ Body?: { pin?: string; newPin?: string } }>('/api/kid/parent/unlock', async (req, reply) => {
    if (ctx.systemControls.mustChangePin()) {
      return reply.code(409).send({
        ok: false,
        mustChangePin: true,
        error: 'Choose a new Parent PIN before continuing',
      });
    }
    const gate = ctx.pinAttempts.check();
    if (!gate.ok) {
      return reply.code(429).send({ ok: false, error: 'Too many PIN tries. Wait a minute and try again.' });
    }
    if (!ctx.systemControls.verifyPin(req.body?.pin)) {
      ctx.pinAttempts.fail();
      return reply.code(403).send({ ok: false, error: 'Incorrect Parent PIN' });
    }
    ctx.pinAttempts.succeed();
    return { ok: true, token: ctx.issueParentToken(), mustChangePin: false };
  });

  kidServer.post<{ Body?: { newPin?: string } }>('/api/kid/parent/pin/first-run', async (req, reply) => {
    if (!ctx.systemControls.mustChangePin()) {
      return reply.code(400).send({ ok: false, error: 'Parent PIN is already set' });
    }
    const res = ctx.systemControls.setPin(req.body?.newPin);
    if (!res.ok) return reply.code(400).send({ ok: false, error: res.error ?? 'Invalid PIN' });
    ctx.revokeParentTokens();
    return { ok: true, token: ctx.issueParentToken(), mustChangePin: false };
  });

  kidServer.post('/api/kid/parent/lock', async (req) => {
    const token = readParentToken(req);
    if (token) ctx.parentSessionTokens.delete(token);
    return { ok: true };
  });

  kidServer.get('/api/kid/parent/overview', async (req, reply) => {
    if (!ctx.requireParent(req, reply)) return;
    const sessionChildId = ctx.getSessionChildId();
    const policies = ctx.bridge.getPolicies();
    const stOverrides = {
      freeExploreMode: policies.freeExploreMode,
      bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs,
    };
    const children = listChildren(ctx.sqlite).map((child) => ({
      ...child,
      screenTime: ctx.screenTime.status(child.id, policies.bedtimeStart, policies.bedtimeEnd, new Date(), stOverrides),
      balance: ctx.withEconomyChild(child.id, () => ctx.bridge.getPiggyBankBalance()),
    }));
    const deviceTls = ctx.getDeviceTls();
    const [grokbotSessionStatus, systemTelemetry, tailscale] = await Promise.all([
      ctx.grokbotSession.getStatus(),
      ctx.collectSystemTelemetry(),
      ctx.tailscaleService.getStatus(deviceTls.sans ?? []),
    ]);
    const thermal = systemTelemetry.thermal ?? (await ctx.telemetryService.getThermalTelemetry());
    return {
      ok: true,
      children,
      apps: ctx.bridge.listApps(),
      quarantine: ctx.bridge.listQuarantineQueue(),
      policies,
      mustChangePin: false,
      tls: deviceTls,
      grokbotSession: grokbotSessionStatus,
      grokbot: ctx.grokbotBridge.getOverviewSummary(sessionChildId),
      aiConfig: ctx.compassSkillInjector.getConfig(),
      mcpAudit: ctx.curriculumMcp.listAuditLog(sessionChildId, 60),
      systemTelemetry,
      thermal,
      deviceControls: ctx.systemControls.getState(policies.maxVolumePercent),
      tailscale,
      frozenSession: ctx.economy.getFrozenSession(),
      overrides: {
        freeExploreMode: policies.freeExploreMode,
        bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs,
        unlockedSlugs: ctx.economy.getUnlockedSlugs(),
        pinLockedOut: ctx.pinAttempts.isLocked(),
      },
    };
  });

  kidServer.post<{
    Body?: {
      token?: string;
      displayName?: string;
      avatarUrl?: string;
      theme?: string;
      visualTheme?: string;
      macKeyboardMode?: boolean;
      dailyLimitMinutes?: number;
    };
  }>('/api/kid/parent/children', async (req, reply) => {
    if (!ctx.requireParent(req, reply)) return;
    const created = createChild(ctx.sqlite, req.body ?? {}, ctx.bridge.listApps().map((app) => app.slug));
    if (!created.ok) return reply.code(400).send(created);
    ctx.bindGrokbotProfile(created.child.id);
    ctx.grokbotBridge.setActiveProfile(ctx.getSessionChildId());
    return { ok: true, child: created.child };
  });

  kidServer.patch<{
    Params: { id: string };
    Body?: {
      token?: string;
      displayName?: string;
      avatarUrl?: string;
      theme?: string;
      visualTheme?: string;
      macKeyboardMode?: boolean;
      dailyLimitMinutes?: number;
      grokbotAgentId?: string | null;
      grokbotDisplayName?: string | null;
    };
  }>('/api/kid/parent/children/:id', async (req, reply) => {
    if (!ctx.requireParent(req, reply)) return;
    const updated = updateChild(ctx.sqlite, req.params.id, req.body ?? {});
    if (!updated.ok) return reply.code(400).send(updated);
    if (req.params.id === ctx.getSessionChildId() && typeof req.body?.macKeyboardMode === 'boolean') {
      const policies = ctx.bridge.updatePolicies({ macKeyboardMode: updated.child.macKeyboardMode });
      ctx.bridge.broadcastShellEvent({ type: 'POLICIES_UPDATED', policies });
      await ctx.systemControls.applyMacKeyboardMode(updated.child.macKeyboardMode, true);
    }
    ctx.bridge.broadcastShellEvent({
      type: 'PROFILE_UPDATED',
      profileId: req.params.id,
      theme: updated.child.theme,
      visualTheme: updated.child.visualTheme,
      macKeyboardMode: updated.child.macKeyboardMode,
      displayName: updated.child.displayName,
      avatarUrl: updated.child.avatarUrl,
      grokbotAgentId: updated.child.grokbotAgentId ?? null,
      grokbotDisplayName: updated.child.grokbotDisplayName ?? null,
    });
    return { ok: true, child: updated.child };
  });

  kidServer.delete<{ Params: { id: string } }>('/api/kid/parent/children/:id', async (req, reply) => {
    if (!ctx.requireParent(req, reply)) return;
    const result = ctx.performDeleteChild(req.params.id);
    if (!result.ok) return reply.code(result.statusCode ?? 400).send(result);
    return result;
  });

  kidServer.get<{ Querystring: { profileId?: string } }>('/api/kid/parent/store', async (req, reply) => {
    if (!ctx.requireParent(req, reply)) return;
    const profileId =
      req.query?.profileId && isChildId(ctx.sqlite, req.query.profileId) ? req.query.profileId : undefined;
    return { ok: true, ...ctx.rewardStore.getSnapshot({ profileId, includeInactive: true }) };
  });

  kidServer.post<{
    Body?: {
      title?: string;
      description?: string;
      priceCoins?: number;
      category?: string;
      icon?: string;
      active?: boolean;
      repeatable?: boolean;
    };
  }>('/api/kid/parent/store/items', async (req, reply) => {
    if (!ctx.requireParent(req, reply)) return;
    const created = ctx.rewardStore.createItem(req.body ?? {});
    if (!created.ok) return reply.code(400).send(created);
    ctx.bridge.broadcastShellEvent({ type: 'STORE_UPDATED', action: 'item_created' });
    return created;
  });

  kidServer.patch<{
    Params: { id: string };
    Body?: {
      title?: string;
      description?: string;
      priceCoins?: number;
      category?: string;
      icon?: string;
      active?: boolean;
      repeatable?: boolean;
    };
  }>('/api/kid/parent/store/items/:id', async (req, reply) => {
    if (!ctx.requireParent(req, reply)) return;
    const updated = ctx.rewardStore.updateItem(req.params.id, req.body ?? {});
    if (!updated.ok) return reply.code(updated.statusCode ?? 400).send(updated);
    ctx.bridge.broadcastShellEvent({ type: 'STORE_UPDATED', action: 'item_updated' });
    return updated;
  });

  kidServer.delete<{ Params: { id: string } }>('/api/kid/parent/store/items/:id', async (req, reply) => {
    if (!ctx.requireParent(req, reply)) return;
    const deleted = ctx.rewardStore.deleteItem(req.params.id);
    if (!deleted.ok) return reply.code(deleted.statusCode ?? 400).send(deleted);
    ctx.bridge.broadcastShellEvent({ type: 'STORE_UPDATED', action: 'item_deleted' });
    return deleted;
  });

  kidServer.post<{
    Params: { id: string };
    Body?: { action?: 'fulfill' | 'refund' };
  }>('/api/kid/parent/store/redemptions/:id', async (req, reply) => {
    if (!ctx.requireParent(req, reply)) return;
    const action = req.body?.action;
    if (action !== 'fulfill' && action !== 'refund') {
      return reply.code(400).send({ ok: false, error: 'Action must be "fulfill" or "refund".' });
    }
    const resolved = ctx.rewardStore.resolveRedemption({
      id: req.params.id,
      action,
      creditCoins: (profileId, delta, reasonType, note) =>
        ctx.withEconomyChild(profileId, () => ctx.bridge.addLedgerEntry(delta, reasonType, note)),
    });
    if (!resolved.ok) return reply.code(resolved.statusCode ?? 400).send(resolved);
    if (action === 'refund' && typeof resolved.balance === 'number') {
      ctx.bridge.broadcastShellEvent({
        type: 'COINS_UPDATED',
        balance: resolved.balance,
        delta: resolved.redemption.priceCoins,
        note: `Refund: ${resolved.redemption.itemTitle}`,
        profileId: resolved.redemption.profileId,
      });
    }
    ctx.bridge.broadcastShellEvent({
      type: 'STORE_UPDATED',
      profileId: resolved.redemption.profileId,
      action: action === 'refund' ? 'refunded' : 'fulfilled',
    });
    return resolved;
  });

  kidServer.put<{ Params: { id: string }; Body?: { token?: string; slugs?: string[] } }>(
    '/api/kid/parent/children/:id/apps',
    async (req, reply) => {
      if (!ctx.requireParent(req, reply)) return;
      const updated = setAllowedApps(
        ctx.sqlite,
        req.params.id,
        Array.isArray(req.body?.slugs) ? req.body.slugs : [],
        ctx.bridge.listApps().map((app) => app.slug)
      );
      if (!updated.ok) return reply.code(400).send(updated);
      ctx.bridge.broadcastShellEvent({ type: 'CATALOG_UPDATED' });
      return { ok: true, child: updated.child };
    }
  );

  kidServer.post<{ Params: { id: string }; Body?: { token?: string; delta?: number; note?: string } }>(
    '/api/kid/parent/children/:id/coins',
    async (req, reply) => {
      if (!ctx.requireParent(req, reply)) return;
      if (!isChildId(ctx.sqlite, req.params.id)) {
        return reply.code(404).send({ ok: false, error: 'Child profile not found' });
      }
      const delta = Number(req.body?.delta);
      if (!Number.isInteger(delta) || delta === 0) {
        return reply.code(400).send({ ok: false, error: 'delta must be a non-zero integer' });
      }
      const note = req.body?.note?.trim() || (delta > 0 ? 'Parent Bonus' : 'Parent Adjustment');
      const balance = ctx.withEconomyChild(req.params.id, () =>
        ctx.bridge.addLedgerEntry(delta, delta > 0 ? 'PARENT_REWARD' : 'PARENT_DEDUCT', note)
      );
      if (req.params.id === ctx.getSessionChildId()) {
        ctx.bridge.broadcastShellEvent({ type: 'COINS_UPDATED', balance, delta, note, profileId: req.params.id });
      }
      return { ok: true, balance, delta };
    }
  );

  kidServer.post<{
    Params: { id: string };
    Body?: { token?: string; kind?: ScreenTimeGrantKind; source?: ScreenTimeGrantSource };
  }>('/api/kid/parent/children/:id/extend', async (req, reply) => {
    if (!ctx.requireParent(req, reply)) return;
    const outcome = ctx.applyTimeGrant(req.params.id, req.body?.kind, req.body?.source ?? 'parent_mode');
    if (!outcome.ok) return reply.code(outcome.statusCode).send(outcome.body);
    return outcome.body;
  });

  kidServer.post<{
    Params: { id: string };
    Body?: { token?: string; action?: 'approve_once' | 'approve_whitelist' | 'block'; profileId?: string };
  }>('/api/kid/parent/mail/:id', async (req, reply) => {
    if (!ctx.requireParent(req, reply)) return;
    const action = req.body?.action;
    if (action !== 'approve_once' && action !== 'approve_whitelist' && action !== 'block') {
      return reply.code(400).send({ ok: false, error: 'Unknown mail action' });
    }
    const result = await ctx.bridge.moderateQuarantinedMail(req.params.id, action, undefined, req.body?.profileId);
    if (!result.ok) return reply.code(result.status === 'needs_child' ? 400 : 404).send(result);
    return { ...result, quarantine: ctx.bridge.listQuarantineQueue() };
  });

  kidServer.post<{ Body?: { token?: string; enabled?: boolean } }>(
    '/api/kid/parent/overrides/free-explore',
    async (req, reply) => {
      if (!ctx.requireParent(req, reply)) return;
      const res = ctx.bridge.setFreeExploreMode!(Boolean(req.body?.enabled));
      return { ok: true, ...res };
    }
  );

  kidServer.post<{ Body?: { token?: string; profileId?: string } }>(
    '/api/kid/parent/overrides/clear-all',
    async (req, reply) => {
      if (!ctx.requireParent(req, reply)) return;
      const res = await ctx.bridge.clearAllLocks!(req.body?.profileId);
      return { ok: true, ...res };
    }
  );

  kidServer.post<{ Body?: { token?: string; bonusMinutes?: number } }>(
    '/api/kid/parent/overrides/resume',
    async (req, reply) => {
      if (!ctx.requireParent(req, reply)) return;
      const bonusMinutes = Math.max(1, Math.min(180, Number(req.body?.bonusMinutes ?? 15)));
      const session = ctx.economy.resumePlaySession(bonusMinutes);
      if (session) {
        ctx.swayIpc.markWindowFrozen(session.appSlug, false);
        ctx.bridge.broadcastShellEvent({ type: 'PLAY_RESUMED', session });
        const extWin = ctx.swayIpc.getCachedWindows().find((w) => w.slug === session.appSlug);
        if (extWin) await ctx.swayIpc.focusWindow({ id: extWin.id, workspace: extWin.workspace });
        return { ok: true, resumed: true, session, unlockedSlugs: ctx.economy.getUnlockedSlugs() };
      }
      return { ok: true, resumed: false, session: null, unlockedSlugs: ctx.economy.getUnlockedSlugs() };
    }
  );

  kidServer.post<{ Body?: { token?: string; mode?: string } }>(
    '/api/kid/parent/terminal-ticket',
    async (req, reply) => {
      if (!ctx.requireParent(req, reply)) return;
      const mode = normalizeTerminalMode(req.body?.mode);
      const adminToken = createSessionToken(ctx.adminSessionSecret, 10 * 60 * 1000);
      const wsUrl = `wss://127.0.0.1:${ctx.config.adminPort}${PARENT_TERMINAL_WS_PATH}?mode=${encodeURIComponent(mode)}&token=${encodeURIComponent(adminToken)}`;
      ctx.recordSystemLog('parent-terminal', 'info', `Issued On-Mac Parent CLI ticket (mode=${mode})`);
      return { ok: true, wsUrl, adminToken, adminPort: ctx.config.adminPort, mode };
    }
  );

  kidServer.post<{ Body?: { token?: string; profile?: string } }>(
    '/api/kid/parent/device/thermal-profile',
    async (req, reply) => {
      if (!ctx.requireParent(req, reply)) return;
      const parsed = ThermalProfileSchema.safeParse(req.body?.profile);
      if (!parsed.success) {
        return reply.code(400).send({ ok: false, error: 'profile must be one of: quiet, balanced, cool' });
      }
      const thermal = await ctx.telemetryService.setThermalProfile(parsed.data);
      ctx.recordSystemLog('thermal', 'info', `Parent Mode set thermal profile to ${parsed.data}`);
      ctx.bridge.broadcastShellEvent({ type: 'THERMAL_UPDATED', thermal });
      return { ok: true, thermal };
    }
  );

  registerKidParentCompassRoutes(kidServer, ctx);
}
