import type { FastifyInstance } from 'fastify';
import type {
  DeviceControlsState,
  DictationHotkey,
  DictationMode,
  ScreenTimeGrantKind,
  SystemPolicies,
} from '@xploreos/shared';
import {
  createChild,
  getChild,
  isChildId,
  listChildren,
  setAllowedApps,
  updateChild,
} from '../services/profiles.js';
import { listReview, readTodayChecklistSummary } from '../services/homeschool.js';
import type { AgentRouteContext } from './context.js';

export function registerAdminOverridesRoutes(adminServer: FastifyInstance, ctx: AgentRouteContext): void {
  adminServer.get<{ Querystring: { profileId?: string } }>('/api/admin/overview', async (req) => {
    const requested = req.query?.profileId;
    const sessionChildId = ctx.getSessionChildId();
    const focusId = requested && isChildId(ctx.sqlite, requested) ? requested : sessionChildId;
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
    const focused = ctx.withEconomyChild(focusId, () => {
      const piggyBank = ctx.bridge.getPiggyBankStatus();
      return {
        balance: piggyBank.balance,
        piggyBank,
        ledger: ctx.bridge.getRecentLedger(30),
      };
    });
    const deviceTls = ctx.getDeviceTls();
    const [telemetrySummary, tailscale, systemTelemetry, grokbotSessionStatus] = await Promise.all([
      ctx.withEconomyChild(focusId, () => ctx.bridge.getTelemetrySummary()),
      ctx.tailscaleService.getStatus(deviceTls.sans ?? []),
      ctx.collectSystemTelemetry(),
      ctx.grokbotSession.getStatus(),
    ]);
    const windows = ctx.swayIpc.getCachedWindows();
    const thermal = systemTelemetry.thermal ?? (await ctx.telemetryService.getThermalTelemetry());
    let homeschoolSummary: { done: number; total: number; pendingReview: number } | undefined;
    try {
      const check = readTodayChecklistSummary(ctx.sqlite, focusId);
      const rev = listReview(ctx.sqlite, focusId);
      const pendingReview =
        (Array.isArray(rev?.submissions) ? rev.submissions.length : 0) +
        (Array.isArray(rev?.offline) ? rev.offline.length : 0);
      homeschoolSummary = { done: check.done, total: check.total, pendingReview };
    } catch {
      // Optional when homeschool schema not initialized in minimal tests
    }
    return {
      ...focused,
      activeProfileId: focusId,
      children,
      ...(homeschoolSummary ? { homeschoolSummary } : {}),
      frozenSession: ctx.economy.getFrozenSession(),
      activePlaySession: ctx.economy.getActivePlaySession(),
      apps: ctx.bridge.listApps(),
      contacts: ctx.bridge.listContacts(),
      quarantine: ctx.bridge.listQuarantineQueue(),
      policies,
      deviceStatus: ctx.bridge.getDeviceStatus(),
      deviceControls: ctx.systemControls.getState(policies.maxVolumePercent),
      telemetry: telemetrySummary,
      systemTelemetry,
      thermal,
      tailscale,
      dictation: ctx.dictationService.getState(),
      windows,
      overrides: {
        freeExploreMode: policies.freeExploreMode,
        bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs,
        unlockedSlugs: ctx.economy.getUnlockedSlugs(),
        pinLockedOut: ctx.pinAttempts.isLocked(),
      },
      systemLogs: [...ctx.systemAuditLogs].reverse().slice(0, 100),
      grokbot: ctx.grokbotBridge.getOverviewSummary(focusId),
      grokbotSession: grokbotSessionStatus,
      aiConfig: ctx.compassSkillInjector.getConfig(),
      mcpAudit: ctx.curriculumMcp.listAuditLog(focusId, 60),
      mustChangePin: ctx.systemControls.mustChangePin(),
      tls: deviceTls,
    };
  });

  adminServer.post<{
    Body?: {
      displayName?: string;
      avatarUrl?: string;
      theme?: string;
      visualTheme?: string;
      macKeyboardMode?: boolean;
      dailyLimitMinutes?: number;
    };
  }>('/api/admin/children', async (req, reply) => {
    const created = createChild(ctx.sqlite, req.body ?? {}, ctx.bridge.listApps().map((app) => app.slug));
    if (!created.ok) return reply.code(400).send(created);
    ctx.grokbotBridge.setActiveProfile(created.child.id);
    ctx.grokbotBridge.setActiveProfile(ctx.getSessionChildId());
    return { ok: true, child: created.child };
  });

  adminServer.patch<{
    Params: { id: string };
    Body?: {
      displayName?: string;
      avatarUrl?: string;
      theme?: string;
      visualTheme?: string;
      macKeyboardMode?: boolean;
      dailyLimitMinutes?: number;
      grokbotAgentId?: string | null;
      grokbotDisplayName?: string | null;
    };
  }>('/api/admin/children/:id', async (req, reply) => {
    const updated = updateChild(ctx.sqlite, req.params.id, req.body ?? {});
    if (!updated.ok) return reply.code(400).send(updated);
    if (req.params.id === ctx.getSessionChildId()) {
      ctx.broadcastScreenTime(req.params.id);
      if (typeof req.body?.macKeyboardMode === 'boolean') {
        const policies = ctx.bridge.updatePolicies({ macKeyboardMode: updated.child.macKeyboardMode });
        ctx.bridge.broadcastShellEvent({ type: 'POLICIES_UPDATED', policies });
        await ctx.systemControls.applyMacKeyboardMode(updated.child.macKeyboardMode, true);
      }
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

  adminServer.delete<{ Params: { id: string } }>('/api/admin/children/:id', async (req, reply) => {
    const result = ctx.performDeleteChild(req.params.id);
    if (!result.ok) return reply.code(result.statusCode ?? 400).send(result);
    return result;
  });

  adminServer.put<{ Params: { id: string }; Body?: { slugs?: string[] } }>(
    '/api/admin/children/:id/apps',
    async (req, reply) => {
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

  adminServer.post<{ Params: { id: string }; Body?: { kind?: ScreenTimeGrantKind } }>(
    '/api/admin/children/:id/extend',
    async (req, reply) => {
      const outcome = ctx.applyTimeGrant(req.params.id, req.body?.kind, 'dashboard');
      if (!outcome.ok) return reply.code(outcome.statusCode).send(outcome.body);
      return outcome.body;
    }
  );

  // ---------------- Admin Reward Store ----------------
  adminServer.get<{ Querystring: { profileId?: string } }>('/api/admin/store', async (req) => {
    const profileId =
      req.query?.profileId && isChildId(ctx.sqlite, req.query.profileId) ? req.query.profileId : undefined;
    return { ok: true, ...ctx.rewardStore.getSnapshot({ profileId, includeInactive: true }) };
  });

  adminServer.post<{
    Body?: {
      title?: string;
      description?: string;
      priceCoins?: number;
      category?: string;
      icon?: string;
      active?: boolean;
      repeatable?: boolean;
    };
  }>('/api/admin/store/items', async (req, reply) => {
    const created = ctx.rewardStore.createItem(req.body ?? {});
    if (!created.ok) return reply.code(400).send(created);
    ctx.bridge.broadcastShellEvent({ type: 'STORE_UPDATED', action: 'item_created' });
    return created;
  });

  adminServer.patch<{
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
  }>('/api/admin/store/items/:id', async (req, reply) => {
    const updated = ctx.rewardStore.updateItem(req.params.id, req.body ?? {});
    if (!updated.ok) return reply.code(updated.statusCode ?? 400).send(updated);
    ctx.bridge.broadcastShellEvent({ type: 'STORE_UPDATED', action: 'item_updated' });
    return updated;
  });

  adminServer.delete<{ Params: { id: string } }>('/api/admin/store/items/:id', async (req, reply) => {
    const deleted = ctx.rewardStore.deleteItem(req.params.id);
    if (!deleted.ok) return reply.code(deleted.statusCode ?? 400).send(deleted);
    ctx.bridge.broadcastShellEvent({ type: 'STORE_UPDATED', action: 'item_deleted' });
    return deleted;
  });

  adminServer.post<{
    Params: { id: string };
    Body?: { action?: 'fulfill' | 'refund' };
  }>('/api/admin/store/redemptions/:id', async (req, reply) => {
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

  // ---------------- Economy & Overrides ----------------
  adminServer.post<{ Body: { delta: number; note?: string; announceOnScreenTts?: boolean; profileId?: string } }>(
    '/api/admin/coins/adjust',
    async (req, reply) => {
      const delta = Number(req.body?.delta);
      if (!Number.isInteger(delta) || delta === 0) {
        return reply.code(400).send({ ok: false, error: 'delta must be a non-zero integer' });
      }
      const focusId =
        req.body?.profileId && isChildId(ctx.sqlite, req.body.profileId)
          ? req.body.profileId
          : ctx.getEconomyChildId();
      const note = req.body?.note?.trim() || (delta > 0 ? 'Parent Bonus' : 'Parent Adjustment');
      const announce = req.body?.announceOnScreenTts ?? true;

      const balance = ctx.withEconomyChild(focusId, () =>
        ctx.bridge.addLedgerEntry(delta, delta > 0 ? 'PARENT_REWARD' : 'PARENT_DEDUCT', note)
      );
      ctx.bridge.broadcastShellEvent({
        type: 'COINS_UPDATED',
        balance,
        delta,
        note,
        announceTts: announce,
        profileId: focusId,
      });

      if (announce) {
        const msg = delta > 0 ? `+${delta} Magic Coins! ${note}` : `${delta} Coins: ${note}`;
        ctx.bridge.broadcastShellEvent({ type: 'SCREEN_BANNER', message: msg, speakTts: true });
        ctx.economy.speakOfflineTts(msg);
      }

      return { ok: true, balance, delta };
    }
  );

  adminServer.post<{ Body?: { bonusMinutes?: number } }>(
    '/api/admin/economy/resume-play',
    async (req) => {
      const bonusMinutes = Math.max(1, Number(req.body?.bonusMinutes ?? 15));
      const session = ctx.economy.resumePlaySession(bonusMinutes);
      if (session) {
        ctx.swayIpc.markWindowFrozen(session.appSlug, false);
        const extWin = ctx.swayIpc.getCachedWindows().find((w) => w.slug === session.appSlug);
        if (extWin) {
          await ctx.swayIpc.focusWindow({ id: extWin.id, workspace: extWin.workspace });
        }
      }
      ctx.recordSystemLog('overrides', 'info', `Resumed play session (+${bonusMinutes}m SIGCONT)`);
      ctx.bridge.broadcastShellEvent({ type: 'PLAY_RESUMED', session });
      return { ok: true, session, bonusMinutes };
    }
  );

  adminServer.post<{ Body?: { profileId?: string } }>('/api/admin/overrides/clear-all', async (req) => {
    const result = await ctx.bridge.clearAllLocks!(req.body?.profileId);
    return { ok: true, ...result };
  });

  adminServer.post<{ Body?: { enabled?: boolean } }>('/api/admin/overrides/free-explore', async (req) => {
    const result = ctx.bridge.setFreeExploreMode!(Boolean(req.body?.enabled));
    return { ok: true, ...result };
  });

  adminServer.post<{ Body?: { overrideMinutes?: number } }>('/api/admin/overrides/bedtime', async (req) => {
    const mins = Math.max(0, Number(req.body?.overrideMinutes ?? 0));
    const result = ctx.bridge.setBedtimeOverride!(mins);
    return { ok: true, ...result };
  });

  adminServer.post<{ Body?: { profileId?: string; bonusMinutes?: number } }>(
    '/api/admin/overrides/dismiss-timeup',
    async (req) => {
      const targetId =
        req.body?.profileId && isChildId(ctx.sqlite, req.body.profileId)
          ? req.body.profileId
          : ctx.getSessionChildId();
      const bonusMinutes = Math.max(5, Number(req.body?.bonusMinutes ?? 30));
      const policies = ctx.bridge.getPolicies();
      const st = ctx.screenTime.grantOverride({
        profileId: targetId,
        minutes: bonusMinutes,
        source: 'dashboard',
        bedtimeStart: policies.bedtimeStart,
        bedtimeEnd: policies.bedtimeEnd,
        overrides: {
          freeExploreMode: policies.freeExploreMode,
          bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs,
        },
      });
      ctx.recordSystemLog('overrides', 'info', `Dismissed TimeUp for ${targetId} (+${bonusMinutes}m)`);
      ctx.bridge.broadcastShellEvent({
        type: 'OVERRIDES_UPDATED',
        freeExploreMode: policies.freeExploreMode,
        bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs,
        unlockedSlugs: ctx.economy.getUnlockedSlugs(),
        dismissedTimeUp: true,
      });
      ctx.broadcastScreenTime(targetId);
      return { ok: true, screenTime: st };
    }
  );

  adminServer.post<{ Body?: { slug?: string; durationMinutes?: number } }>(
    '/api/admin/overrides/unlock-app',
    async (req) => {
      const slug = String(req.body?.slug ?? '*').trim() || '*';
      const durationMinutes = Math.max(1, Number(req.body?.durationMinutes ?? 60));
      const result = ctx.bridge.unlockAppOverride!(slug, durationMinutes);
      return { ok: true, ...result };
    }
  );

  adminServer.post<{ Body?: { slug?: string } }>('/api/admin/overrides/launch-app', async (req, reply) => {
    const slug = String(req.body?.slug ?? '').trim();
    const app = ctx.bridge.listApps().find((a) => a.slug === slug);
    if (!app) return reply.code(404).send({ ok: false, error: `App "${slug}" not found` });
    ctx.bridge.unlockAppOverride!(slug, 60);
    if (app.runner !== 'builtin') {
      const launched = await ctx.swayIpc.launchExternalApp(app, ctx.getSessionChildId());
      if (launched.pid > 0) ctx.economy.setActivePlayPid(app.slug, launched.pid);
    }
    const windows = await ctx.swayIpc.listExternalWindows();
    const activeWorkspace = await ctx.swayIpc.getActiveWorkspace();
    ctx.bridge.broadcastShellEvent({ type: 'WINDOWS_UPDATED', windows, activeWorkspace });
    return { ok: true, slug, windows, activeWorkspace };
  });

  adminServer.post<{ Body?: { slug?: string; pid?: number; id?: string } }>(
    '/api/admin/overrides/close-app',
    async (req) => {
      await ctx.swayIpc.closeExternalApp({
        id: req.body?.id,
        slug: req.body?.slug,
        pid: typeof req.body?.pid === 'number' ? req.body.pid : undefined,
      });
      const windows = await ctx.swayIpc.listExternalWindows();
      const activeWorkspace = await ctx.swayIpc.getActiveWorkspace();
      ctx.bridge.broadcastShellEvent({ type: 'WINDOWS_UPDATED', windows, activeWorkspace });
      return { ok: true, windows, activeWorkspace };
    }
  );

  adminServer.post('/api/admin/overrides/clear-pin-lockout', async () => {
    ctx.pinAttempts.reset();
    ctx.recordSystemLog('overrides', 'info', 'Parent PIN attempt lockout cleared');
    return { ok: true, pinLockedOut: false };
  });

  adminServer.put<{ Body?: { hotkey?: DictationHotkey; mode?: DictationMode } }>(
    '/api/admin/dictation/config',
    async (req, reply) => {
      try {
        const policies = ctx.bridge.updatePolicies({
          ...(req.body?.hotkey ? { dictationHotkey: req.body.hotkey } : {}),
          ...(req.body?.mode ? { dictationMode: req.body.mode } : {}),
        });
        ctx.bridge.broadcastShellEvent({ type: 'POLICIES_UPDATED', policies });
        ctx.recordSystemLog(
          'dictation',
          'info',
          `Updated dictation config: hotkey=${policies.dictationHotkey}, mode=${policies.dictationMode}`
        );
        return { ok: true, policies, dictation: ctx.dictationService.getState() };
      } catch (err) {
        return reply.code(400).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Invalid dictation configuration',
        });
      }
    }
  );

  adminServer.put<{ Body: Partial<SystemPolicies> }>('/api/admin/policies', async (req, reply) => {
    try {
      const prevPolicies = ctx.bridge.getPolicies();
      const policies = ctx.bridge.updatePolicies(req.body ?? {});
      ctx.bridge.broadcastShellEvent({ type: 'POLICIES_UPDATED', policies });
      const sessionChildId = ctx.getSessionChildId();
      if (
        typeof req.body?.macKeyboardMode === 'boolean' ||
        prevPolicies.macKeyboardMode !== policies.macKeyboardMode
      ) {
        const updatedChild = updateChild(ctx.sqlite, sessionChildId, {
          macKeyboardMode: policies.macKeyboardMode,
        });
        const child = updatedChild.ok ? updatedChild.child : getChild(ctx.sqlite, sessionChildId);
        ctx.bridge.broadcastShellEvent({
          type: 'PROFILE_UPDATED',
          profileId: sessionChildId,
          theme: child?.theme,
          visualTheme: child?.visualTheme,
          macKeyboardMode: policies.macKeyboardMode,
          displayName: child?.displayName,
          avatarUrl: child?.avatarUrl,
        });
        await ctx.systemControls.applyMacKeyboardMode(policies.macKeyboardMode, true);
        ctx.recordSystemLog(
          'keyboard',
          'info',
          `Parent set Mac Keyboard Mode to ${policies.macKeyboardMode ? 'ON' : 'OFF'}`
        );
      }
      let deviceControls: DeviceControlsState | undefined;
      if (
        prevPolicies.maxVolumePercent !== policies.maxVolumePercent ||
        req.body?.maxVolumePercent !== undefined
      ) {
        deviceControls = await ctx.systemControls.enforceMaxVolume(policies.maxVolumePercent);
        ctx.bridge.broadcastShellEvent({ type: 'DEVICE_CONTROLS_UPDATED', controls: deviceControls });
      }
      return { ok: true, policies, ...(deviceControls ? { deviceControls } : {}) };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Invalid policies payload',
      });
    }
  });
}
