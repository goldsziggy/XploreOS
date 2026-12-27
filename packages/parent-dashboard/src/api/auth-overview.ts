import type {
  ActivePlaySession,
  AgeTheme,
  DeviceTlsInfo,
  McpAuditEntry,
  PiggyBankStatus,
  SanitizedMailCard,
  SystemPolicies,
  VisualTheme,
} from '@xploreos/shared';
import {
  apiFetch,
  apiRequest,
  asArray,
  DEFAULT_POLICIES,
  DEFAULT_THERMAL_TELEMETRY,
  setDashboardToken,
  type AdminOverridesState,
  type AdminOverview,
  type DashboardChild,
  type DeviceStatus,
  type GrokbotOverviewSummary,
  type TelemetrySummary,
} from './core';
import {
  normalizeApp,
  normalizeAttachments,
  normalizeContact,
  normalizeDeviceControls,
  normalizeDictationHotkey,
  normalizeDictationMode,
  normalizeDictationState,
  normalizeLedger,
  normalizeLogEntry,
  normalizeQuarantineItem,
  normalizeSystemTelemetry,
  normalizeTailscaleStatus,
  normalizeThermalTelemetry,
  normalizeWindowEntry,
} from './normalizers';
import {
  normalizeCompassAiConfig,
  normalizeGrokbotChildAssignment,
  normalizeGrokbotConfig,
  normalizeGrokbotMessage,
  normalizeGrokbotSession,
} from './compass-normalizers';

export async function fetchAuthStatus(): Promise<{ mustChangePin: boolean; tls?: DeviceTlsInfo }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/auth/status');
  const tls = raw.tls && typeof raw.tls === 'object' ? (raw.tls as DeviceTlsInfo) : undefined;
  return { mustChangePin: Boolean(raw.mustChangePin), tls };
}

export async function loginDashboard(pin: string): Promise<void> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/session', {
    method: 'POST',
    body: JSON.stringify({ pin }),
  });
  if (typeof raw.token === 'string') setDashboardToken(raw.token);
}

export async function saveFirstParentPin(newPin: string): Promise<void> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/pin/first-run', {
    method: 'POST',
    body: JSON.stringify({ newPin }),
  });
  if (typeof raw.token === 'string') setDashboardToken(raw.token);
}

export async function fetchAdminOverview(profileId?: string): Promise<AdminOverview> {
  const query = profileId ? `?profileId=${encodeURIComponent(profileId)}` : '';
  const raw = await apiRequest<Record<string, unknown>>(`/api/admin/overview${query}`);

  const rawPiggy = (raw.piggyBank ?? raw.economy ?? {}) as Record<string, unknown>;
  const balance = Number(raw.balance ?? rawPiggy.balance ?? 0);
  const frozenSession = (raw.frozenSession ??
    rawPiggy.frozenSession ??
    raw.activePlaySession ??
    raw.activeSession ??
    null) as ActivePlaySession | null;

  const unlockedSlugs = asArray<string>(rawPiggy.unlockedSlugs ?? raw.unlockedSlugs);

  const piggyBank: PiggyBankStatus = {
    balance,
    dailyEarned: Number(rawPiggy.dailyEarned ?? raw.dailyEarned ?? 0),
    level: Number(rawPiggy.level ?? Math.max(1, Math.floor(balance / 50) + 1)),
    xpProgress: Number(rawPiggy.xpProgress ?? (Math.max(0, balance) % 50) * 2),
    frozenSession,
    unlockedSlugs,
  };

  const appsRaw = asArray<Record<string, unknown>>(raw.apps ?? raw.catalog);
  const ledgerRaw = asArray<Record<string, unknown>>(raw.ledger ?? raw.coinLedger ?? raw.recentLedger);
  const contactsRaw = asArray<Record<string, unknown>>(raw.contacts ?? raw.mailContacts);
  const quarantineRaw = asArray<Record<string, unknown>>(
    raw.quarantine ?? raw.quarantineQueue ?? raw.quarantinedMail
  );

  const rawPolicies = (raw.policies ?? raw.systemPolicies ?? {}) as Record<string, unknown>;
  const rawOverrides =
    raw.overrides && typeof raw.overrides === 'object'
      ? (raw.overrides as Record<string, unknown>)
      : undefined;

  const freeExploreMode = Boolean(
    rawOverrides?.freeExploreMode ??
      rawPolicies.freeExploreMode ??
      raw.freeExploreMode ??
      DEFAULT_POLICIES.freeExploreMode
  );
  const bedtimeOverrideUntilMs = Math.max(
    0,
    Number(
      rawOverrides?.bedtimeOverrideUntilMs ??
        rawPolicies.bedtimeOverrideUntilMs ??
        DEFAULT_POLICIES.bedtimeOverrideUntilMs
    ) || 0
  );

  const policies: SystemPolicies = {
    bedtimeStart: String(rawPolicies.bedtimeStart ?? DEFAULT_POLICIES.bedtimeStart),
    bedtimeEnd: String(rawPolicies.bedtimeEnd ?? DEFAULT_POLICIES.bedtimeEnd),
    maxVolumePercent: Number(rawPolicies.maxVolumePercent ?? DEFAULT_POLICIES.maxVolumePercent),
    dailyScreenLimitMinutes: Number(
      rawPolicies.dailyScreenLimitMinutes ?? DEFAULT_POLICIES.dailyScreenLimitMinutes
    ),
    freeExploreMode,
    bedtimeOverrideUntilMs,
    dictationHotkey: normalizeDictationHotkey(rawPolicies.dictationHotkey),
    dictationMode: normalizeDictationMode(rawPolicies.dictationMode),
    macKeyboardMode:
      rawPolicies.macKeyboardMode !== undefined
        ? Boolean(rawPolicies.macKeyboardMode)
        : rawPolicies.mac_keyboard_mode !== undefined
          ? Boolean(rawPolicies.mac_keyboard_mode)
          : DEFAULT_POLICIES.macKeyboardMode,
  };

  const overrides: AdminOverridesState = {
    freeExploreMode,
    bedtimeOverrideUntilMs,
    unlockedSlugs: asArray<string>(rawOverrides?.unlockedSlugs ?? unlockedSlugs),
    pinLockoutActive:
      rawOverrides?.pinLockoutActive !== undefined
        ? Boolean(rawOverrides.pinLockoutActive)
        : undefined,
    dismissedTimeUp:
      rawOverrides?.dismissedTimeUp !== undefined
        ? Boolean(rawOverrides.dismissedTimeUp)
        : undefined,
  };

  const rawDevice = (raw.deviceStatus ?? raw.device ?? {}) as Record<string, unknown>;
  const deviceStatus: DeviceStatus = {
    online: rawDevice.online !== undefined ? Boolean(rawDevice.online) : true,
    hostname: rawDevice.hostname ? String(rawDevice.hostname) : 'xploreos.local',
    platform: rawDevice.platform ? String(rawDevice.platform) : undefined,
    uptimeSeconds: rawDevice.uptimeSeconds !== undefined ? Number(rawDevice.uptimeSeconds) : undefined,
    adminPort: rawDevice.adminPort !== undefined ? Number(rawDevice.adminPort) : 8443,
    kidPort: rawDevice.kidPort !== undefined ? Number(rawDevice.kidPort) : 4000,
    mcpEndpoint: rawDevice.mcpEndpoint ? String(rawDevice.mcpEndpoint) : '/mcp',
    mailMode: rawDevice.mailMode ? String(rawDevice.mailMode) : undefined,
    connectedShellClients:
      rawDevice.connectedShellClients !== undefined
        ? Number(rawDevice.connectedShellClients)
        : undefined,
  };

  const rawTelemetry = (raw.telemetry ?? raw.telemetrySummary ?? {}) as Record<string, unknown>;
  const apps = appsRaw.map(normalizeApp);
  const contacts = contactsRaw.map(normalizeContact);
  const quarantine = quarantineRaw.map(normalizeQuarantineItem);

  const telemetry: TelemetrySummary = {
    totalApps: Number(rawTelemetry.totalApps ?? apps.length),
    visibleApps: Number(rawTelemetry.visibleApps ?? apps.filter((a) => a.visible).length),
    totalContacts: Number(rawTelemetry.totalContacts ?? contacts.length),
    quarantinedCount: Number(
      rawTelemetry.quarantinedCount ?? quarantine.filter((q) => q.status === 'quarantined').length
    ),
    pendingReviewCount: Number(
      rawTelemetry.pendingReviewCount ??
        quarantine.filter((q) => q.status === 'pending_parent_review').length
    ),
    totalDeliveredMail:
      rawTelemetry.totalDeliveredMail !== undefined
        ? Number(rawTelemetry.totalDeliveredMail)
        : undefined,
    dailyEarnedCoins: Number(rawTelemetry.dailyEarnedCoins ?? piggyBank.dailyEarned),
    storiesSavedToday:
      rawTelemetry.storiesSavedToday !== undefined
        ? Number(rawTelemetry.storiesSavedToday)
        : undefined,
  };

  const systemTelemetry =
    normalizeSystemTelemetry(raw.systemTelemetry ?? raw.hardwareTelemetry) ??
    normalizeSystemTelemetry(rawTelemetry);

  const tailscale =
    raw.tailscale && typeof raw.tailscale === 'object'
      ? normalizeTailscaleStatus(raw.tailscale)
      : undefined;

  const dictation =
    raw.dictation && typeof raw.dictation === 'object'
      ? normalizeDictationState(raw.dictation)
      : undefined;

  const windowsRaw = asArray<Record<string, unknown>>(raw.windows ?? raw.externalWindows);
  const windows = windowsRaw.map(normalizeWindowEntry);

  const logsRaw = asArray<Record<string, unknown>>(raw.systemLogs ?? raw.logs);
  const systemLogs = logsRaw.length > 0 ? logsRaw.map(normalizeLogEntry) : undefined;

  const rawGrokbot = (raw.grokbot ?? {}) as Record<string, unknown>;
  const grokbotRecent = asArray<Record<string, unknown>>(
    rawGrokbot.recentMessages ?? rawGrokbot.messages
  ).map(normalizeGrokbotMessage);
  const activeCompanion = normalizeGrokbotChildAssignment(
    rawGrokbot.activeCompanion ?? rawGrokbot.active_companion
  );
  const grokbot: GrokbotOverviewSummary = {
    config: normalizeGrokbotConfig(rawGrokbot.config ?? rawGrokbot),
    messageCount: Number(rawGrokbot.messageCount ?? grokbotRecent.length),
    recentMessages: grokbotRecent,
    ...(activeCompanion ? { activeCompanion } : {}),
  };

  const rawDeviceControls = raw.deviceControls ?? raw.device_controls;
  const deviceControls =
    rawDeviceControls && typeof rawDeviceControls === 'object'
      ? normalizeDeviceControls(rawDeviceControls, policies.maxVolumePercent)
      : undefined;

  const grokbotSession = normalizeGrokbotSession(raw.grokbotSession ?? raw.grokbot_session);
  const aiConfig = normalizeCompassAiConfig(
    raw.aiConfig ?? raw.ai_config ?? rawGrokbot.aiConfig ?? rawGrokbot.ai_config
  );
  const mcpAuditRaw = asArray<Record<string, unknown>>(
    raw.mcpAudit ?? raw.mcp_audit ?? rawGrokbot.mcpAudit
  );
  const mcpAudit: McpAuditEntry[] | undefined =
    mcpAuditRaw.length > 0
      ? mcpAuditRaw
          .map((e) => ({
            id: String(e.id ?? ''),
            plane: (e.plane === 'parent_store' ? 'parent_store' : 'kid_tutor') as McpAuditEntry['plane'],
            profileId: String(e.profileId ?? e.profile_id ?? ''),
            appSlug: typeof e.appSlug === 'string' ? e.appSlug : typeof e.app_slug === 'string' ? e.app_slug : null,
            toolName: String(e.toolName ?? e.tool_name ?? ''),
            displayTag: String(e.displayTag ?? e.display_tag ?? ''),
            summary: String(e.summary ?? ''),
            createdAt: String(e.createdAt ?? e.created_at ?? new Date().toISOString()),
          }))
          .filter((e) => e.toolName.length > 0)
      : undefined;
  const thermal =
    normalizeThermalTelemetry(raw.thermal) ??
    systemTelemetry?.thermal ??
    (systemTelemetry && (systemTelemetry.cpuTempC !== null || systemTelemetry.fanRpm !== null)
      ? {
          ...DEFAULT_THERMAL_TELEMETRY,
          cpuTempC: systemTelemetry.cpuTempC,
          fanRpms: systemTelemetry.fanRpm !== null ? [systemTelemetry.fanRpm] : [],
        }
      : undefined);

  const rawHomeschool =
    raw.homeschoolSummary && typeof raw.homeschoolSummary === 'object'
      ? (raw.homeschoolSummary as Record<string, unknown>)
      : null;
  const homeschoolSummary = rawHomeschool
    ? {
        done: Number(rawHomeschool.done ?? 0),
        total: Number(rawHomeschool.total ?? 0),
        pendingReview: Number(rawHomeschool.pendingReview ?? 0),
      }
    : undefined;

  return {
    balance,
    piggyBank,
    ledger: ledgerRaw.map(normalizeLedger),
    frozenSession,
    apps,
    contacts,
    quarantine,
    recentDeliveredMail: asArray<SanitizedMailCard>(raw.recentDeliveredMail ?? raw.deliveredMail),
    policies,
    deviceStatus,
    deviceControls,
    telemetry,
    systemTelemetry,
    tailscale,
    dictation,
    windows,
    overrides,
    systemLogs,
    grokbot,
    grokbotSession,
    ...(aiConfig ? { aiConfig } : {}),
    ...(mcpAudit ? { mcpAudit } : {}),
    thermal,
    activeProfileId: typeof raw.activeProfileId === 'string' ? raw.activeProfileId : undefined,
    children: asArray<DashboardChild>(raw.children),
    ...(homeschoolSummary ? { homeschoolSummary } : {}),
    tls: raw.tls && typeof raw.tls === 'object' ? (raw.tls as DeviceTlsInfo) : undefined,
  };
}

/* ============================================================================
 * Master Lock Overrides (v0.3 Absolute Parent Override Plane)
 * ============================================================================ */

export async function clearAllLocks(profileId?: string) {
  return apiRequest<{ ok?: boolean; message?: string }>('/api/admin/overrides/clear-all', {
    method: 'POST',
    body: JSON.stringify(profileId ? { profileId } : {}),
  });
}

export async function setFreeExploreMode(enabled: boolean) {
  return apiRequest<{ ok?: boolean; freeExploreMode?: boolean }>('/api/admin/overrides/free-explore', {
    method: 'POST',
    body: JSON.stringify({ enabled }),
  });
}

export async function setBedtimeOverride(overrideMinutes: number) {
  return apiRequest<{ ok?: boolean; bedtimeOverrideUntilMs?: number }>('/api/admin/overrides/bedtime', {
    method: 'POST',
    body: JSON.stringify({ overrideMinutes }),
  });
}

export async function dismissTimeUp(payload?: { profileId?: string; bonusMinutes?: number }) {
  return apiRequest<{ ok?: boolean }>('/api/admin/overrides/dismiss-timeup', {
    method: 'POST',
    body: JSON.stringify(payload ?? {}),
  });
}

export async function unlockAppOverride(payload: { slug: string; durationMinutes?: number }) {
  return apiRequest<{ ok?: boolean; unlockedSlugs?: string[] }>('/api/admin/overrides/unlock-app', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function launchAppOverride(slug: string) {
  return apiRequest<{ ok?: boolean; pid?: number }>('/api/admin/overrides/launch-app', {
    method: 'POST',
    body: JSON.stringify({ slug }),
  });
}

export async function closeAppOverride(payload: { slug?: string; pid?: number }) {
  return apiRequest<{ ok?: boolean }>('/api/admin/overrides/close-app', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function clearPinLockout() {
  return apiRequest<{ ok?: boolean }>('/api/admin/overrides/clear-pin-lockout', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}


export async function logoutDashboard(): Promise<void> {
  setDashboardToken(null);
  try {
    await apiFetch('/api/admin/session', { method: 'DELETE' });
  } catch {
    // Best-effort cookie clear
  }
}
