import type {
  ChildProfile,
  EducationAssignedItem,
  EducationCenterSnapshot,
  KidBootstrapResponse,
  PiggyBankStatus,
  ScreenTimeStatus,
  WorksheetDocument,
} from '@xploreos/shared';
import { broadcastStateChanged, broadcastWsEvent } from './demo-bus.ts';
import { saveDemoState } from './demo-db.ts';
import type { DemoChildEconomyState, DemoStoreState } from './demo-types.ts';

export const DEMO_ADMIN_TOKEN = 'xploreos-web-demo-parent-token';

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export function errorResponse(error: string, status = 400, extra?: Record<string, unknown>): Response {
  return jsonResponse({ ok: false, error, ...(extra ?? {}) }, status);
}

export async function readJsonBody(init?: RequestInit): Promise<Record<string, unknown>> {
  if (!init?.body) return {};
  if (typeof init.body === 'string') {
    try {
      const parsed = JSON.parse(init.body);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return {};
}

export function getActiveChild(
  state: DemoStoreState,
  requestedProfileId?: string | null
): { profile: ChildProfile; child: DemoChildEconomyState } {
  const id =
    (requestedProfileId && state.childrenState[requestedProfileId] ? requestedProfileId : null) ??
    (state.childrenState[state.activeProfileId] ? state.activeProfileId : null) ??
    state.profiles[0].id;
  const profile = state.profiles.find((p) => p.id === id) ?? state.profiles[0];
  const child = state.childrenState[profile.id];
  return { profile, child };
}

export function computeScreenTime(
  state: DemoStoreState,
  profile: ChildProfile,
  child: DemoChildEconomyState
): ScreenTimeStatus {
  const limitMinutes = profile.dailyLimitMinutes;
  const effectiveLimit = limitMinutes + child.extensionMinutes;
  const remainingMinutes = state.simulatedTimeUp
    ? 0
    : Math.max(0, effectiveLimit - child.usedAwakeMinutes);
  const timeUp = !state.policies.freeExploreMode && (state.simulatedTimeUp || remainingMinutes <= 0);
  return {
    profileId: profile.id,
    limitMinutes,
    usedAwakeMinutes: child.usedAwakeMinutes,
    extensionMinutes: child.extensionMinutes,
    remainingMinutes,
    bedtimeActive: false,
    timeUp,
    bedtimeStart: state.policies.bedtimeStart,
    bedtimeEnd: state.policies.bedtimeEnd,
    grants: child.grants,
  };
}

export function buildPiggyBank(state: DemoStoreState, child: DemoChildEconomyState): PiggyBankStatus {
  return {
    balance: child.balance,
    dailyEarned: child.dailyEarned,
    level: Math.max(1, Math.floor(child.balance / 50) + 1),
    xpProgress: (Math.max(0, child.balance) % 50) * 2,
    frozenSession: state.frozenSession,
    unlockedSlugs: child.unlockedSlugs,
  };
}

export function awardCoins(
  state: DemoStoreState,
  profileId: string,
  delta: number,
  reasonType: string,
  note: string,
  appSlug: string | null = null
): number {
  const { child } = getActiveChild(state, profileId);
  child.balance = Math.max(0, child.balance + delta);
  if (delta > 0) child.dailyEarned += delta;
  child.ledger.unshift({
    id: Date.now() + Math.floor(Math.random() * 1000),
    delta,
    reasonType,
    appSlug,
    note,
    createdAt: new Date().toISOString(),
  });
  child.ledger = child.ledger.slice(0, 60);
  broadcastWsEvent({
    type: 'COINS_UPDATED',
    balance: child.balance,
    delta,
    note,
    profileId,
  });
  return child.balance;
}

export function recordActivity(
  state: DemoStoreState,
  childId: string,
  category: 'app' | 'game' | 'worksheet' | 'practice' | 'compass' | 'desk' | 'coins' | 'print' | 'system',
  action: string,
  title: string,
  detail: string | null = null,
  appSlug: string | null = null
): void {
  const entryId = `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  state.activityLog.unshift({
    id: entryId,
    childId,
    category,
    action,
    title,
    detail,
    appSlug,
    createdAt: new Date().toISOString(),
  });
  state.activityLog = state.activityLog.slice(0, 120);
  broadcastWsEvent({
    type: 'CHILD_ACTIVITY_UPDATED',
    profileId: childId,
    activeAppSlug: appSlug,
    activeAppTitle: title,
    activeDetail: detail,
    entryId,
  });
}

export function buildKidBootstrap(state: DemoStoreState, profileId?: string | null): KidBootstrapResponse {
  const { profile, child } = getActiveChild(state, profileId);
  const unreadMailCount = child.mail.filter((m) => m.direction === 'inbound' && !m.readByKid).length;
  return {
    balance: child.balance,
    piggyBank: buildPiggyBank(state, child),
    apps: state.apps,
    policies: state.policies,
    frozenSession: state.frozenSession,
    unlockedSlugs: child.unlockedSlugs,
    unreadMailCount,
    grokbot: {
      enabled: state.grokbotConfig.enabled,
      displayName: state.aiConfig.displayAlias || state.grokbotConfig.displayName,
      avatarUrl: state.grokbotConfig.avatarUrl,
      mode: 'mock',
    },
    aiConfig: state.aiConfig,
    deviceControls: state.deviceControls,
    mustChangePin: state.mustChangePin,
    profile,
    screenTime: computeScreenTime(state, profile, child),
    freeExploreMode: state.policies.freeExploreMode,
    bedtimeOverrideActive: state.policies.bedtimeOverrideUntilMs > Date.now(),
    externalWindows: state.windows,
    activeWorkspace: 1,
    dictation: state.dictation,
    telemetry: state.systemTelemetry,
    macKeyboardMode: profile.macKeyboardMode,
    gameProgress: child.gameProgress,
    gamepads: state.gamepads,
  };
}

export function buildEducationCenterSnapshot(
  state: DemoStoreState,
  profileId?: string | null
): EducationCenterSnapshot {
  const { profile, child } = getActiveChild(state, profileId);
  const childWorksheets: WorksheetDocument[] = Object.values(state.worksheets)
    .filter((w) => w.doc.childId === profile.id)
    .map((w) => w.doc);

  const assignedItems: EducationAssignedItem[] = childWorksheets.map((ws) => ({
    id: `ed-ws-${ws.id}`,
    kind: 'worksheet',
    title: ws.title,
    subtitle: ws.oerAttribution ?? `Grade ${ws.gradeBand} · ${ws.subject}`,
    gradeBand: ws.gradeBand,
    subject: ws.subject === 'reading_ela' ? 'reading_ela' : 'math',
    status: ws.status === 'submitted' ? 'submitted' : ws.status === 'approved' ? 'approved' : 'todo',
    rewardCoins: ws.rewardCoins,
    worksheetId: ws.id,
    checklistItemId: ws.checklistItemId ?? null,
    deskRelativePath: ws.deskRelativePath,
    previewPageUrl: ws.previewPageUrls?.[0],
    itemCount: ws.fields.length || 6,
  }));

  return {
    childId: profile.id,
    activeGrades: child.activeGrades,
    curationsByGrade: child.curationsByGrade,
    assignedItems,
    practiceShelfItems: childWorksheets,
    recentMissedSkills: child.recentMissedSkills,
    practiceQuota: child.practiceQuota,
    aiLive: true,
  };
}

export function buildAdminOverview(state: DemoStoreState, profileId?: string | null): Record<string, unknown> {
  const { profile, child } = getActiveChild(state, profileId);
  const allThreadMsgs = Object.values(child.grokbotMessagesByThread).flat();
  const childrenSummary = state.profiles.map((p) => {
    const cs = state.childrenState[p.id];
    const st = computeScreenTime(state, p, cs);
    return {
      ...p,
      balance: cs.balance,
      screenTime: {
        remainingMinutes: st.remainingMinutes,
        usedAwakeMinutes: st.usedAwakeMinutes,
        extensionMinutes: st.extensionMinutes,
        limitMinutes: st.limitMinutes,
        bedtimeActive: st.bedtimeActive,
        timeUp: st.timeUp,
      },
    };
  });

  return {
    balance: child.balance,
    piggyBank: buildPiggyBank(state, child),
    ledger: child.ledger,
    frozenSession: state.frozenSession,
    apps: state.apps,
    contacts: state.contacts,
    quarantine: state.quarantine,
    recentDeliveredMail: child.mail,
    policies: state.policies,
    mustChangePin: state.mustChangePin,
    deviceStatus: {
      online: true,
      hostname: state.systemTelemetry.hostname,
      platform: 'web-demo-sandbox',
      uptimeSeconds: state.systemTelemetry.uptimeSeconds,
      adminPort: 8443,
      kidPort: 4000,
      mcpEndpoint: 'sandbox://mcp',
      mailMode: 'sandbox-cdr',
      connectedShellClients: 1,
    },
    deviceControls: state.deviceControls,
    telemetry: {
      totalApps: state.apps.length,
      visibleApps: state.apps.filter((a) => a.visible).length,
      totalContacts: state.contacts.length,
      quarantinedCount: state.quarantine.length,
      pendingReviewCount: state.workSubmissions.filter((w) => w.status === 'pending').length,
      totalDeliveredMail: child.mail.length,
      dailyEarnedCoins: child.dailyEarned,
      storiesSavedToday: 1,
    },
    systemTelemetry: state.systemTelemetry,
    tailscale: state.tailscale,
    dictation: state.dictation,
    windows: state.windows,
    overrides: {
      freeExploreMode: state.policies.freeExploreMode,
      bedtimeOverrideUntilMs: state.policies.bedtimeOverrideUntilMs,
      unlockedSlugs: child.unlockedSlugs,
      pinLockoutActive: false,
      dismissedTimeUp: !state.simulatedTimeUp,
    },
    systemLogs: state.systemLogs,
    grokbot: {
      config: state.grokbotConfig,
      messageCount: allThreadMsgs.length,
      recentMessages: allThreadMsgs.slice(-15),
      activeCompanion: {
        profileId: profile.id,
        agentId: profile.grokbotAgentId ?? 'bot-compass-tutor',
        displayName: profile.grokbotDisplayName ?? 'Compass',
        isCustom: false,
      },
    },
    grokbotSession: state.grokbotSession,
    aiConfig: state.aiConfig,
    mcpAudit: state.mcpAudit,
    thermal: state.thermal,
    activeProfileId: profile.id,
    children: childrenSummary,
  };
}

export async function commitDemoState(state: DemoStoreState, reason?: string): Promise<void> {
  await saveDemoState(state);
  broadcastStateChanged(reason);
}
