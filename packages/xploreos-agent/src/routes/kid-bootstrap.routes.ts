import type { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import {
  COMPASS_DEFAULT_ALIAS,
  DEFAULT_VISUAL_THEME,
  isVisualTheme,
  type ChildActiveSurface,
} from '@xploreos/shared';
import { getToday } from '../services/curriculum-store.js';
import { computeAllGameProgress } from '../services/game-packaging.js';
import { readTodayChecklistSummary } from '../services/homeschool.js';
import {
  getChild,
  isChildId,
  listPickerProfiles,
  updateChild,
} from '../services/profiles.js';
import { findRemoteDesktopScript, type AgentRouteContext } from './context.js';

export function registerKidBootstrapRoutes(kidServer: FastifyInstance, ctx: AgentRouteContext): void {
  kidServer.get('/api/kid/profiles', async () => {
    const profiles = listPickerProfiles(ctx.sqlite).map((profile) => {
      if (profile.kind !== 'child') return profile;
      const coins = ctx.withEconomyChild(profile.id, () => ctx.bridge.getPiggyBankBalance());
      let todayDone = 0;
      let todayTotal = 0;
      let guideId = 'tumble';
      try {
        const check = readTodayChecklistSummary(ctx.sqlite, profile.id);
        todayDone += check.done;
        todayTotal += check.total;
        guideId = check.guideId;
      } catch {
        // Ignore if checklist schema not yet populated
      }
      try {
        const curr = getToday(ctx.sqlite, profile.id);
        if (curr.weekNumber > 0 && Array.isArray(curr.assignments)) {
          todayTotal += curr.assignments.length;
          todayDone += curr.assignments.filter((a) => a.status === 'done' || a.status === 'approved').length;
        }
      } catch {
        // Ignore if curriculum not enrolled
      }
      return { ...profile, coins, todayDone, todayTotal, guideId };
    });
    return {
      profiles,
      activeChildId: ctx.getSessionChildId(),
      mustChangePin: ctx.systemControls.mustChangePin(),
      unreadByChild: ctx.mailHelpers.unreadCountsByChild(),
    };
  });

  kidServer.post<{ Body?: { profileId?: string } }>('/api/kid/session', async (req, reply) => {
    const profileId = String(req.body?.profileId ?? '');
    if (!isChildId(ctx.sqlite, profileId)) {
      return reply.code(404).send({ ok: false, error: 'Choose an explorer' });
    }
    ctx.bindChildSession(profileId);
    const profile = getChild(ctx.sqlite, profileId);
    if (profile) void ctx.systemControls.applyMacKeyboardMode(profile.macKeyboardMode);
    return { ok: true, profile, screenTime: ctx.kidScreenTime(profileId) };
  });

  kidServer.post<{ Body?: { visible?: boolean } }>('/api/kid/presence', async (req) => {
    const policies = ctx.bridge.getPolicies();
    const status = ctx.screenTime.ping(
      ctx.getSessionChildId(),
      req.body?.visible !== false,
      policies.bedtimeStart,
      policies.bedtimeEnd,
      new Date(),
      {
        freeExploreMode: policies.freeExploreMode,
        bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs,
      }
    );
    return { ok: true, screenTime: status };
  });

  kidServer.get('/api/kid/bootstrap', async () => {
    const sessionChildId = ctx.getSessionChildId();
    const piggyBank = ctx.bridge.getPiggyBankStatus();
    const child = getChild(ctx.sqlite, sessionChildId);
    const allowedSlugs = child?.appsRestricted ? new Set(child.allowedAppSlugs) : null;
    const apps = child
      ? ctx.bridge
          .listApps()
          .filter((app) => app.visible && (!allowedSlugs || allowedSlugs.has(app.slug)))
      : [];
    const policies = ctx.bridge.getPolicies();
    const screenTimeStatus = ctx.kidScreenTime();
    const gameProgress = computeAllGameProgress(
      ctx.sqlite,
      sessionChildId,
      apps.map((app) => app.slug)
    );
    return {
      balance: piggyBank.balance,
      piggyBank,
      apps,
      policies,
      frozenSession: piggyBank.frozenSession,
      unlockedSlugs: policies.freeExploreMode
        ? apps.filter((a) => a.economyTier === 'play').map((a) => a.slug)
        : piggyBank.unlockedSlugs,
      unreadMailCount: ctx.mailHelpers.getUnreadMailCount(),
      grokbot: (() => {
        const summary = ctx.grokbotBridge.getBootstrapSummary();
        const aiCfg = ctx.compassSkillInjector.getConfig();
        return {
          ...summary,
          displayName:
            aiCfg.displayAlias ||
            (summary.displayName && summary.displayName !== 'Sparky'
              ? summary.displayName
              : COMPASS_DEFAULT_ALIAS),
        };
      })(),
      aiConfig: ctx.compassSkillInjector.getConfig(),
      deviceControls: ctx.systemControls.getState(policies.maxVolumePercent),
      mustChangePin: ctx.systemControls.mustChangePin(),
      profile: child,
      visualTheme: child?.visualTheme ?? DEFAULT_VISUAL_THEME,
      macKeyboardMode: child?.macKeyboardMode ?? policies.macKeyboardMode ?? true,
      screenTime: screenTimeStatus,
      freeExploreMode: policies.freeExploreMode,
      bedtimeOverrideActive: policies.bedtimeOverrideUntilMs > Date.now(),
      externalWindows: ctx.swayIpc.getCachedWindows(),
      activeWorkspace: ctx.swayIpc.getCachedActiveWorkspace(),
      dictation: ctx.dictationService.getState(),
      gameProgress,
      gamepads: ctx.gamepadService.getCachedState(),
    };
  });

  kidServer.get('/api/kid/swaybar-state', async () => {
    const sessionChildId = ctx.getSessionChildId();
    const child = getChild(ctx.sqlite, sessionChildId);
    const coins = ctx.bridge.getPiggyBankBalance();
    const policies = ctx.bridge.getPolicies();
    const st = ctx.kidScreenTime(sessionChildId);
    const pubCfg = ctx.grokbotBridge.getPublicConfig();
    const aiCfg = ctx.compassSkillInjector.getConfig();
    const displayName =
      aiCfg.displayAlias ||
      (pubCfg.displayName && pubCfg.displayName !== 'Sparky'
        ? pubCfg.displayName
        : COMPASS_DEFAULT_ALIAS);
    const visualTheme = child?.visualTheme ?? DEFAULT_VISUAL_THEME;
    let checklist: { done: number; total: number } = { done: 0, total: 0 };
    let todayDone = 0;
    let todayTotal = 0;
    try {
      const summary = readTodayChecklistSummary(ctx.sqlite, sessionChildId);
      checklist = { done: summary.done, total: summary.total };
      todayDone += summary.done;
      todayTotal += summary.total;
    } catch {
      // Ignore if checklist schema is not yet populated
    }
    try {
      const curr = getToday(ctx.sqlite, sessionChildId);
      if (curr.weekNumber > 0 && Array.isArray(curr.assignments)) {
        todayTotal += curr.assignments.length;
        todayDone += curr.assignments.filter((a) => a.status === 'done' || a.status === 'approved').length;
      }
    } catch {
      // Ignore if curriculum not enrolled
    }

    return {
      ok: true,
      profile: child
        ? {
            id: child.id,
            displayName: child.displayName,
            theme: child.theme,
            visualTheme,
          }
        : null,
      visualTheme,
      coins,
      balance: coins,
      todayDone,
      todayTotal,
      freeExploreMode: policies.freeExploreMode,
      screenTime: st,
      checklist,
      grokbot: {
        displayName,
        configured: pubCfg.hasCredentials,
        enabled: pubCfg.enabled,
        mode: pubCfg.mode,
      },
      aiConfig: {
        pauseAi: !pubCfg.enabled,
        displayAlias: aiCfg.displayAlias,
      },
      activeWorkspace: ctx.swayIpc.getCachedActiveWorkspace(),
      externalWindows: ctx.swayIpc
        .getCachedWindows()
        .map((w) => ({ title: w.title, focused: w.focused })),
      deviceControls: ctx.systemControls.getState(policies.maxVolumePercent),
      dictation: ctx.dictationService.getState(),
    };
  });

  kidServer.post<{
    Body?: { theme?: string; visualTheme?: string; guideId?: string; wallpaper?: string; macKeyboardMode?: boolean };
  }>('/api/kid/profile/preferences', async (req, reply) => {
    const sessionChildId = ctx.getSessionChildId();
    const body = req.body ?? {};
    const profilePatch: { theme?: string; visualTheme?: string; macKeyboardMode?: boolean } = {};
    if (body.theme && (body.theme === 'little' || body.theme === 'explorers' || body.theme === 'adventurers')) {
      profilePatch.theme = body.theme;
    }
    if (body.visualTheme !== undefined) {
      if (!isVisualTheme(body.visualTheme)) {
        return reply.code(400).send({ ok: false, error: 'Unknown visual theme' });
      }
      profilePatch.visualTheme = body.visualTheme;
    }
    if (typeof body.macKeyboardMode === 'boolean') {
      profilePatch.macKeyboardMode = body.macKeyboardMode;
    }
    if (Object.keys(profilePatch).length > 0) {
      const updated = updateChild(ctx.sqlite, sessionChildId, profilePatch);
      if (!updated.ok) return reply.code(400).send(updated);
    }
    if (typeof body.macKeyboardMode === 'boolean') {
      const policies = ctx.bridge.updatePolicies({ macKeyboardMode: body.macKeyboardMode });
      ctx.bridge.broadcastShellEvent({ type: 'POLICIES_UPDATED', policies });
      await ctx.systemControls.applyMacKeyboardMode(body.macKeyboardMode, true);
      ctx.recordSystemLog(
        'keyboard',
        'info',
        `Switched keyboard mode to ${body.macKeyboardMode ? 'Mac (Cmd+Arrows)' : 'PC (Ctrl+Arrows)'}`
      );
    }
    if (body.guideId && /^[a-z0-9_-]{1,32}$/i.test(body.guideId)) {
      ctx.sqlite
        .prepare(
          `INSERT INTO child_learning (profile_id, guide_id, updated_at)
           VALUES (?, ?, ?)
           ON CONFLICT(profile_id) DO UPDATE SET guide_id = excluded.guide_id, updated_at = excluded.updated_at`
        )
        .run(sessionChildId, body.guideId, Math.floor(Date.now() / 1000));
    }
    const profile = getChild(ctx.sqlite, sessionChildId);
    const wallpaper = typeof body.wallpaper === 'string' && body.wallpaper.trim() ? body.wallpaper.trim() : undefined;
    ctx.bridge.broadcastShellEvent({
      type: 'PROFILE_UPDATED',
      profileId: sessionChildId,
      theme: profile?.theme,
      visualTheme: profile?.visualTheme,
      macKeyboardMode: profile?.macKeyboardMode,
      ...(wallpaper ? { wallpaper } : {}),
      guideId: body.guideId,
      displayName: profile?.displayName,
      avatarUrl: profile?.avatarUrl,
    });
    return { ok: true, profile, wallpaper: wallpaper ?? null };
  });

  kidServer.get('/api/kid/tls-spki', async (_req, reply) => {
    try {
      const cert = new crypto.X509Certificate(ctx.getTlsMaterial().cert);
      const spkiDer = cert.publicKey.export({ type: 'spki', format: 'der' });
      const spki = crypto.createHash('sha256').update(spkiDer).digest('base64');
      reply.header('Cache-Control', 'no-store');
      return { ok: true, spki };
    } catch {
      return reply.code(503).send({ ok: false, spki: '' });
    }
  });

  kidServer.get('/api/kid/telemetry', async () => ctx.collectSystemTelemetry());

  kidServer.post('/api/kid/activity/heartbeat', async (req) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const childId = ctx.getSessionChildId();
    const rawProgress =
      body.activeWorksheetProgress && typeof body.activeWorksheetProgress === 'object'
        ? (body.activeWorksheetProgress as Record<string, unknown>)
        : null;

    const live = ctx.activityTracker.recordHeartbeat({
      childId,
      childName: getChild(ctx.sqlite, childId)?.displayName,
      surface: (body.surface ?? body.activeSurface) as ChildActiveSurface | undefined,
      activeAppSlug: typeof body.activeAppSlug === 'string' ? body.activeAppSlug : null,
      activeAppTitle: typeof body.activeAppTitle === 'string' ? body.activeAppTitle : undefined,
      activeDetail: typeof body.activeDetail === 'string' ? body.activeDetail : null,
      activeWorksheetId: typeof body.activeWorksheetId === 'string' ? body.activeWorksheetId : null,
      activeWorksheetProgress:
        rawProgress && Number.isFinite(Number(rawProgress.filled)) && Number.isFinite(Number(rawProgress.total))
          ? { filled: Number(rawProgress.filled), total: Number(rawProgress.total) }
          : null,
      activeGameTitle: typeof body.activeGameTitle === 'string' ? body.activeGameTitle : null,
      playSessionRemainingSec:
        typeof body.playSessionRemainingSec === 'number' && Number.isFinite(body.playSessionRemainingSec)
          ? body.playSessionRemainingSec
          : null,
      openWindowsCount:
        typeof body.openWindowsCount === 'number' && Number.isFinite(body.openWindowsCount)
          ? body.openWindowsCount
          : undefined,
      openWindowTitles: Array.isArray(body.openWindowTitles) ? body.openWindowTitles.map(String) : undefined,
      idleSeconds:
        typeof body.idleSeconds === 'number' && Number.isFinite(body.idleSeconds)
          ? body.idleSeconds
          : undefined,
      screenSnapshotAvailable: Boolean(findRemoteDesktopScript()),
    });

    return { ok: true, live };
  });
}
