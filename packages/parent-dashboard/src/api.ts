import { adminUrlFor, preferHttpsAdminUrl, type DeviceTlsInfo } from '@xploreos/shared';
import type {
  ActivePlaySession,
  AgeTheme,
  AppManifest,
  CoinLedgerEntry,
  DeviceControlsState,
  EconomyTier,
  GrokbotAttachment,
  GrokbotCloudHardening,
  GrokbotConfig,
  GrokbotMessage,
  GrokbotRemoteAgent,
  MailAttachment,
  MailContact,
  PiggyBankStatus,
  QuarantinedMailItem,
  SystemPolicies,
} from '@xploreos/shared';

export interface DeviceStatus {
  online: boolean;
  hostname?: string;
  platform?: string;
  uptimeSeconds?: number;
  adminPort?: number;
  kidPort?: number;
  mcpEndpoint?: string;
  mailMode?: string;
  connectedShellClients?: number;
}

export interface TelemetrySummary {
  totalApps?: number;
  visibleApps?: number;
  totalContacts?: number;
  quarantinedCount?: number;
  pendingReviewCount?: number;
  totalDeliveredMail?: number;
  dailyEarnedCoins?: number;
  storiesSavedToday?: number;
}

export interface GrokbotOverviewSummary {
  config: GrokbotConfig;
  messageCount: number;
  recentMessages: GrokbotMessage[];
}

export interface GrokbotConfigUpdatePayload {
  enabled?: boolean;
  mode?: 'live' | 'mock';
  allowedAgentId?: string;
  displayName?: string;
  avatarUrl?: string;
  economyTier?: 'learn' | 'create';
  maxMessagesPerHour?: number;
  earnCoinsPerQuest?: number;
  cloudHardeningChecklist?: GrokbotCloudHardening;
  accessToken?: string;
  refreshToken?: string;
  clearCredentials?: boolean;
}

export interface AdminOverview {
  balance: number;
  piggyBank: PiggyBankStatus;
  ledger: CoinLedgerEntry[];
  frozenSession: ActivePlaySession | null;
  apps: AppManifest[];
  contacts: MailContact[];
  quarantine: QuarantinedMailItem[];
  policies: SystemPolicies;
  deviceStatus: DeviceStatus;
  deviceControls?: DeviceControlsState;
  telemetry: TelemetrySummary;
  grokbot: GrokbotOverviewSummary;
  activeProfileId?: string;
  children?: DashboardChild[];
  tls?: DeviceTlsInfo;
}

export interface DashboardChild {
  id: string;
  displayName: string;
  avatarUrl: string;
  theme: AgeTheme;
  dailyLimitMinutes: number;
  appsRestricted: boolean;
  allowedAppSlugs: string[];
  balance?: number;
  screenTime?: {
    remainingMinutes: number;
    usedAwakeMinutes: number;
    extensionMinutes: number;
    limitMinutes: number;
    bedtimeActive: boolean;
    timeUp: boolean;
  };
}

export const DEFAULT_POLICIES: SystemPolicies = {
  bedtimeStart: '20:00',
  bedtimeEnd: '07:00',
  maxVolumePercent: 75,
  dailyScreenLimitMinutes: 90,
};

export const DEFAULT_DEVICE_CONTROLS: DeviceControlsState = {
  volumePercent: 60,
  muted: false,
  maxVolumePercent: DEFAULT_POLICIES.maxVolumePercent,
  brightnessPercent: 85,
  keyboardBacklightPercent: 50,
  wifiEnabled: true,
  wifiConnected: false,
  wifiSsid: null,
  wifiSignal: 0,
  batteryPresent: true,
  batteryPercent: 84,
  batteryStatus: 'charging',
  acConnected: true,
  batteryTimeRemainingMinutes: 28,
  lanIp: null,
  adminUrl: adminUrlFor('xploreos.local'),
  mode: 'mock',
  pinProtected: true,
};

export const DEFAULT_GROKBOT_HARDENING: GrokbotCloudHardening = {
  noVaultPayments: false,
  noPersonalConnectors: false,
  noLocalExec: false,
  kidSafePrompt: false,
};

export const DEFAULT_GROKBOT_CONFIG: GrokbotConfig = {
  enabled: true,
  mode: 'mock',
  allowedAgentId: 'bot-sparky-tutor',
  displayName: 'Sparky',
  avatarUrl: '/assets/avatar-grokbot-pal.jpg',
  economyTier: 'learn',
  maxMessagesPerHour: 20,
  earnCoinsPerQuest: 5,
  hasCredentials: false,
  connectionStatus: 'mock',
  lastError: null,
  cloudHardeningChecklist: { ...DEFAULT_GROKBOT_HARDENING },
};

function asArray<T>(val: unknown): T[] {
  return Array.isArray(val) ? (val as T[]) : [];
}

function normalizeAttachments(raw: unknown): MailAttachment[] {
  if (Array.isArray(raw)) {
    return raw.filter(
      (item): item is MailAttachment =>
        Boolean(item) && typeof item === 'object' && 'localUrl' in item
    );
  }
  if (typeof raw === 'string' && raw.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as MailAttachment[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function normalizeApp(raw: Record<string, unknown>): AppManifest {
  let manifestObj: Record<string, unknown> = {};
  if (typeof raw.manifestJson === 'string') {
    try {
      manifestObj = JSON.parse(raw.manifestJson) as Record<string, unknown>;
    } catch {
      manifestObj = {};
    }
  }

  return {
    slug: String(raw.slug ?? manifestObj.slug ?? ''),
    title: String(raw.title ?? manifestObj.title ?? raw.slug ?? 'Untitled App'),
    subtitle: String(raw.subtitle ?? manifestObj.subtitle ?? ''),
    runner: (raw.runner ?? manifestObj.runner ?? 'webapp') as AppManifest['runner'],
    economyTier: (raw.economyTier ??
      raw.economy_tier ??
      manifestObj.economyTier ??
      'learn') as EconomyTier,
    iconUrl: String(raw.iconUrl ?? manifestObj.iconUrl ?? ''),
    visible: Boolean(raw.visible ?? manifestObj.visible ?? true),
    earnCoinsPer15Min: Number(
      raw.earnCoinsPer15Min ?? raw.earn_coins_per_15m ?? manifestObj.earnCoinsPer15Min ?? 0
    ),
    dailyEarnCap: Number(raw.dailyEarnCap ?? raw.daily_earn_cap ?? manifestObj.dailyEarnCap ?? 60),
    maxMilestoneCoinsPerHour: Number(
      raw.maxMilestoneCoinsPerHour ?? manifestObj.maxMilestoneCoinsPerHour ?? 45
    ),
    unlockCostCoins: Number(
      raw.unlockCostCoins ?? raw.unlock_cost_coins ?? manifestObj.unlockCostCoins ?? 0
    ),
    sessionBlockMinutes: Number(
      raw.sessionBlockMinutes ?? raw.session_block_minutes ?? manifestObj.sessionBlockMinutes ?? 15
    ),
    subjects: (raw.subjects ?? manifestObj.subjects) as AppManifest['subjects'],
    gradePacks: (raw.gradePacks ?? manifestObj.gradePacks) as AppManifest['gradePacks'],
    webapp: (raw.webapp ?? manifestObj.webapp) as AppManifest['webapp'],
    retro: (raw.retro ?? manifestObj.retro) as AppManifest['retro'],
    flatpak: (raw.flatpak ?? manifestObj.flatpak) as AppManifest['flatpak'],
  };
}

function normalizeQuarantineItem(raw: Record<string, unknown>): QuarantinedMailItem {
  return {
    id: String(raw.id ?? ''),
    direction: (raw.direction === 'outbound' ? 'outbound' : 'inbound') as 'inbound' | 'outbound',
    status: String(raw.status ?? 'quarantined') as QuarantinedMailItem['status'],
    contactId: raw.contactId != null ? String(raw.contactId) : null,
    rawSenderAddress: String(raw.rawSenderAddress ?? raw.raw_sender_address ?? 'unknown@sender'),
    subjectPlain: String(raw.subjectPlain ?? raw.subject_plain ?? '(No Subject)'),
    bodySanitizedPlain: String(raw.bodySanitizedPlain ?? raw.body_sanitized_plain ?? ''),
    attachments: normalizeAttachments(raw.attachments ?? raw.attachmentsJson ?? raw.attachments_json),
    reason: String(raw.reason ?? raw.quarantineReason ?? raw.quarantine_reason ?? 'Held by CDR policy'),
    createdAt: String(raw.createdAt ?? raw.created_at ?? new Date().toISOString()),
  };
}

function normalizeLedger(raw: Record<string, unknown>): CoinLedgerEntry {
  return {
    id: Number(raw.id ?? 0),
    delta: Number(raw.delta ?? 0),
    reasonType: String(raw.reasonType ?? raw.reason_type ?? 'ADJUSTMENT'),
    appSlug: raw.appSlug != null ? String(raw.appSlug) : raw.app_slug != null ? String(raw.app_slug) : null,
    note: raw.note != null ? String(raw.note) : null,
    createdAt: String(raw.createdAt ?? raw.created_at ?? new Date().toISOString()),
  };
}

function normalizeContact(raw: Record<string, unknown>): MailContact {
  return {
    id: String(raw.id ?? ''),
    displayName: String(raw.displayName ?? raw.display_name ?? 'Family'),
    emailAddress: String(raw.emailAddress ?? raw.email_address ?? ''),
    avatarUrl: String(raw.avatarUrl ?? raw.avatar_url ?? ''),
    alwaysReviewInbound: Boolean(raw.alwaysReviewInbound ?? raw.always_review_inbound ?? false),
    alwaysReviewOutbound: Boolean(raw.alwaysReviewOutbound ?? raw.always_review_outbound ?? false),
    maxOutboundPerHour: Number(raw.maxOutboundPerHour ?? raw.max_outbound_per_hour ?? 3),
  };
}

function normalizeGrokbotHardening(raw: unknown): GrokbotCloudHardening {
  let obj: Record<string, unknown> = {};
  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    try {
      obj = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      obj = {};
    }
  } else if (raw && typeof raw === 'object') {
    obj = raw as Record<string, unknown>;
  }
  return {
    noVaultPayments: Boolean(obj.noVaultPayments ?? false),
    noPersonalConnectors: Boolean(obj.noPersonalConnectors ?? false),
    noLocalExec: Boolean(obj.noLocalExec ?? false),
    kidSafePrompt: Boolean(obj.kidSafePrompt ?? false),
  };
}

function normalizeGrokbotConfig(rawInput: unknown): GrokbotConfig {
  const raw =
    rawInput && typeof rawInput === 'object' ? (rawInput as Record<string, unknown>) : {};
  const mode = raw.mode === 'live' ? 'live' : 'mock';
  const economyTier = raw.economyTier === 'create' ? 'create' : 'learn';
  const rawStatus = String(raw.connectionStatus ?? (mode === 'mock' ? 'mock' : 'unconfigured'));
  const connectionStatus: GrokbotConfig['connectionStatus'] =
    rawStatus === 'connected' ||
    rawStatus === 'mock' ||
    rawStatus === 'unconfigured' ||
    rawStatus === 'error'
      ? rawStatus
      : mode === 'mock'
        ? 'mock'
        : 'unconfigured';

  return {
    enabled: raw.enabled !== undefined ? Boolean(raw.enabled) : DEFAULT_GROKBOT_CONFIG.enabled,
    mode,
    allowedAgentId: String(raw.allowedAgentId ?? raw.allowed_agent_id ?? DEFAULT_GROKBOT_CONFIG.allowedAgentId),
    displayName: String(raw.displayName ?? raw.display_name ?? DEFAULT_GROKBOT_CONFIG.displayName),
    avatarUrl: String(raw.avatarUrl ?? raw.avatar_url ?? DEFAULT_GROKBOT_CONFIG.avatarUrl),
    economyTier,
    maxMessagesPerHour: Math.max(
      1,
      Number(raw.maxMessagesPerHour ?? raw.max_messages_per_hour ?? DEFAULT_GROKBOT_CONFIG.maxMessagesPerHour)
    ),
    earnCoinsPerQuest: Math.max(
      0,
      Number(raw.earnCoinsPerQuest ?? raw.earn_coins_per_quest ?? DEFAULT_GROKBOT_CONFIG.earnCoinsPerQuest)
    ),
    hasCredentials: Boolean(raw.hasCredentials ?? raw.has_credentials ?? false),
    connectionStatus,
    lastError:
      raw.lastError != null
        ? String(raw.lastError)
        : raw.last_error != null
          ? String(raw.last_error)
          : null,
    cloudHardeningChecklist: normalizeGrokbotHardening(
      raw.cloudHardeningChecklist ?? raw.cloud_hardening_checklist
    ),
  };
}

function normalizeGrokbotAttachments(raw: unknown): GrokbotAttachment[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string' && raw.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = [];
    }
  }
  return list
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .filter((item) => typeof item.localUrl === 'string' && item.localUrl.length > 0)
    .map((item) => ({
      type: item.type === 'audio' ? 'audio' : 'image',
      filename: String(item.filename ?? 'attachment.webp'),
      localUrl: String(item.localUrl),
      caption: item.caption != null ? String(item.caption) : undefined,
    }));
}

function normalizeGrokbotMessage(raw: Record<string, unknown>): GrokbotMessage {
  const rawStatus = String(raw.status ?? 'complete');
  const status: GrokbotMessage['status'] =
    rawStatus === 'sent' ||
    rawStatus === 'streaming' ||
    rawStatus === 'complete' ||
    rawStatus === 'interrupted' ||
    rawStatus === 'error'
      ? rawStatus
      : 'complete';

  let suggestedReplies: string[] = [];
  const rawSuggested = raw.suggestedReplies ?? raw.suggested_replies;
  if (Array.isArray(rawSuggested)) {
    suggestedReplies = rawSuggested.map((s) => String(s)).filter(Boolean);
  } else if (typeof rawSuggested === 'string' && rawSuggested.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(rawSuggested);
      if (Array.isArray(parsed)) suggestedReplies = parsed.map((s) => String(s)).filter(Boolean);
    } catch {
      suggestedReplies = [];
    }
  }

  return {
    id: String(raw.id ?? ''),
    role: raw.role === 'kid' ? 'kid' : 'bot',
    textSanitized: String(raw.textSanitized ?? raw.text_sanitized ?? ''),
    attachments: normalizeGrokbotAttachments(raw.attachments ?? raw.attachmentsJson ?? raw.attachments_json),
    suggestedReplies,
    status,
    coinsAwarded: Math.max(0, Number(raw.coinsAwarded ?? raw.coins_awarded ?? 0)),
    createdAt: String(raw.createdAt ?? raw.created_at ?? new Date().toISOString()),
  };
}

function normalizeGrokbotAgent(raw: Record<string, unknown>): GrokbotRemoteAgent {
  return {
    agentId: String(raw.agentId ?? raw.agent_id ?? raw.id ?? ''),
    name: String(raw.name ?? raw.displayName ?? raw.agentId ?? 'Grok Bot'),
    description: String(raw.description ?? ''),
    avatarUrl: raw.avatarUrl ? String(raw.avatarUrl) : undefined,
    status: raw.status ? String(raw.status) : undefined,
  };
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function normalizeDeviceControls(
  rawInput: unknown,
  fallbackMaxVolume = DEFAULT_POLICIES.maxVolumePercent
): DeviceControlsState {
  const raw =
    rawInput && typeof rawInput === 'object' ? (rawInput as Record<string, unknown>) : {};
  const maxVolumePercent = clampInt(
    raw.maxVolumePercent ?? raw.max_volume_percent,
    0,
    100,
    fallbackMaxVolume
  );
  const rawVolume = clampInt(
    raw.volumePercent ?? raw.volume_percent,
    0,
    100,
    Math.min(DEFAULT_DEVICE_CONTROLS.volumePercent, maxVolumePercent)
  );
  const wifiEnabled =
    raw.wifiEnabled !== undefined
      ? Boolean(raw.wifiEnabled)
      : raw.wifi_enabled !== undefined
        ? Boolean(raw.wifi_enabled)
        : DEFAULT_DEVICE_CONTROLS.wifiEnabled;
  const wifiConnected =
    raw.wifiConnected !== undefined
      ? Boolean(raw.wifiConnected)
      : raw.wifi_connected !== undefined
        ? Boolean(raw.wifi_connected)
        : DEFAULT_DEVICE_CONTROLS.wifiConnected;
  const rawSsid = raw.wifiSsid ?? raw.wifi_ssid;
  const wifiSsid = typeof rawSsid === 'string' && rawSsid.trim() ? rawSsid.trim() : null;
  const rawLanIp = raw.lanIp ?? raw.lan_ip;
  const lanIp = typeof rawLanIp === 'string' && rawLanIp.trim() ? rawLanIp.trim() : null;
  const rawAdminUrl = raw.adminUrl ?? raw.admin_url;
  const adminUrl = preferHttpsAdminUrl(
    typeof rawAdminUrl === 'string' && rawAdminUrl.trim()
      ? rawAdminUrl.trim()
      : lanIp
        ? adminUrlFor(lanIp)
        : DEFAULT_DEVICE_CONTROLS.adminUrl
  );

  return {
    volumePercent: Math.min(rawVolume, maxVolumePercent),
    muted: Boolean(raw.muted ?? DEFAULT_DEVICE_CONTROLS.muted),
    maxVolumePercent,
    brightnessPercent: clampInt(
      raw.brightnessPercent ?? raw.brightness_percent,
      15,
      100,
      DEFAULT_DEVICE_CONTROLS.brightnessPercent
    ),
    keyboardBacklightPercent: clampInt(
      raw.keyboardBacklightPercent ?? raw.keyboard_backlight_percent,
      0,
      100,
      DEFAULT_DEVICE_CONTROLS.keyboardBacklightPercent
    ),
    wifiEnabled,
    wifiConnected: wifiEnabled && wifiConnected,
    wifiSsid: wifiEnabled ? wifiSsid : null,
    wifiSignal: wifiEnabled
      ? clampInt(raw.wifiSignal ?? raw.wifi_signal, 0, 100, DEFAULT_DEVICE_CONTROLS.wifiSignal)
      : 0,
    batteryPresent:
      raw.batteryPresent !== undefined
        ? Boolean(raw.batteryPresent)
        : raw.battery_present !== undefined
          ? Boolean(raw.battery_present)
          : DEFAULT_DEVICE_CONTROLS.batteryPresent,
    batteryPercent: (() => {
      const rawPct = raw.batteryPercent ?? raw.battery_percent;
      if (rawPct === null) return null;
      if (rawPct === undefined) return DEFAULT_DEVICE_CONTROLS.batteryPercent;
      return clampInt(rawPct, 0, 100, DEFAULT_DEVICE_CONTROLS.batteryPercent ?? 84);
    })(),
    batteryStatus: (() => {
      const rawStat = String(
        raw.batteryStatus ?? raw.battery_status ?? DEFAULT_DEVICE_CONTROLS.batteryStatus
      );
      if (
        rawStat === 'charging' ||
        rawStat === 'discharging' ||
        rawStat === 'full' ||
        rawStat === 'not_charging' ||
        rawStat === 'unknown'
      ) {
        return rawStat;
      }
      return DEFAULT_DEVICE_CONTROLS.batteryStatus;
    })(),
    acConnected:
      raw.acConnected !== undefined
        ? Boolean(raw.acConnected)
        : raw.ac_connected !== undefined
          ? Boolean(raw.ac_connected)
          : DEFAULT_DEVICE_CONTROLS.acConnected,
    batteryTimeRemainingMinutes: (() => {
      const rawMins = raw.batteryTimeRemainingMinutes ?? raw.battery_time_remaining_minutes;
      if (rawMins === null) return null;
      if (rawMins === undefined) return DEFAULT_DEVICE_CONTROLS.batteryTimeRemainingMinutes;
      const num = Number(rawMins);
      return Number.isFinite(num) && num >= 0 ? Math.round(num) : null;
    })(),
    lanIp,
    adminUrl,
    mode: raw.mode === 'linux' ? 'linux' : 'mock',
    pinProtected:
      raw.pinProtected !== undefined
        ? Boolean(raw.pinProtected)
        : raw.pin_protected !== undefined
          ? Boolean(raw.pin_protected)
          : DEFAULT_DEVICE_CONTROLS.pinProtected,
  };
}

function extractControlsFromResponse(raw: Record<string, unknown>): DeviceControlsState | undefined {
  const candidate =
    raw.controls ??
    raw.deviceControls ??
    raw.device_controls ??
    (raw.volumePercent !== undefined || raw.brightnessPercent !== undefined || raw.wifiEnabled !== undefined
      ? raw
      : undefined);
  return candidate && typeof candidate === 'object' ? normalizeDeviceControls(candidate) : undefined;
}

export class AdminAuthError extends Error {
  code: 'AUTH_REQUIRED' | 'PIN_CHANGE_REQUIRED';
  constructor(message: string, code: 'AUTH_REQUIRED' | 'PIN_CHANGE_REQUIRED') {
    super(message);
    this.code = code;
  }
}

let dashboardToken: string | null = null;
try {
  dashboardToken = sessionStorage.getItem('xploreos.dashboardToken');
} catch {
  dashboardToken = null;
}

export function setDashboardToken(token: string | null): void {
  dashboardToken = token;
  try {
    if (token) sessionStorage.setItem('xploreos.dashboardToken', token);
    else sessionStorage.removeItem('xploreos.dashboardToken');
  } catch {
    // Ignore storage failures in private modes.
  }
}

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (dashboardToken) headers.set('Authorization', `Bearer ${dashboardToken}`);

  const res = await fetch(path, { ...init, headers, credentials: 'include' });
  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { message: text };
    }
  }

  if (!res.ok) {
    if (res.status === 401) {
      setDashboardToken(null);
      throw new AdminAuthError('Parent sign-in required', 'AUTH_REQUIRED');
    }
    if (res.status === 409) {
      throw new AdminAuthError('Choose a new Parent PIN', 'PIN_CHANGE_REQUIRED');
    }
    let errMsg = `HTTP ${res.status} ${res.statusText}`;
    if (parsed && typeof parsed === 'object') {
      const rec = parsed as Record<string, unknown>;
      if (typeof rec.error === 'string' && rec.error.trim()) {
        errMsg = rec.error;
      } else if (typeof rec.message === 'string' && rec.message.trim()) {
        errMsg = rec.message;
      }
    }
    throw new Error(errMsg);
  }

  return (parsed ?? {}) as T;
}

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

  const piggyBank: PiggyBankStatus = {
    balance,
    dailyEarned: Number(rawPiggy.dailyEarned ?? raw.dailyEarned ?? 0),
    level: Number(rawPiggy.level ?? Math.max(1, Math.floor(balance / 50) + 1)),
    xpProgress: Number(rawPiggy.xpProgress ?? (Math.max(0, balance) % 50) * 2),
    frozenSession,
    unlockedSlugs: asArray<string>(rawPiggy.unlockedSlugs ?? raw.unlockedSlugs),
  };

  const appsRaw = asArray<Record<string, unknown>>(raw.apps ?? raw.catalog);
  const ledgerRaw = asArray<Record<string, unknown>>(raw.ledger ?? raw.coinLedger ?? raw.recentLedger);
  const contactsRaw = asArray<Record<string, unknown>>(raw.contacts ?? raw.mailContacts);
  const quarantineRaw = asArray<Record<string, unknown>>(
    raw.quarantine ?? raw.quarantineQueue ?? raw.quarantinedMail
  );

  const rawPolicies = (raw.policies ?? raw.systemPolicies ?? {}) as Record<string, unknown>;
  const policies: SystemPolicies = {
    bedtimeStart: String(rawPolicies.bedtimeStart ?? DEFAULT_POLICIES.bedtimeStart),
    bedtimeEnd: String(rawPolicies.bedtimeEnd ?? DEFAULT_POLICIES.bedtimeEnd),
    maxVolumePercent: Number(rawPolicies.maxVolumePercent ?? DEFAULT_POLICIES.maxVolumePercent),
    dailyScreenLimitMinutes: Number(
      rawPolicies.dailyScreenLimitMinutes ?? DEFAULT_POLICIES.dailyScreenLimitMinutes
    ),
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

  const rawGrokbot = (raw.grokbot ?? {}) as Record<string, unknown>;
  const grokbotRecent = asArray<Record<string, unknown>>(
    rawGrokbot.recentMessages ?? rawGrokbot.messages
  ).map(normalizeGrokbotMessage);
  const grokbot: GrokbotOverviewSummary = {
    config: normalizeGrokbotConfig(rawGrokbot.config ?? rawGrokbot),
    messageCount: Number(rawGrokbot.messageCount ?? grokbotRecent.length),
    recentMessages: grokbotRecent,
  };

  const rawDeviceControls = raw.deviceControls ?? raw.device_controls;
  const deviceControls =
    rawDeviceControls && typeof rawDeviceControls === 'object'
      ? normalizeDeviceControls(rawDeviceControls, policies.maxVolumePercent)
      : undefined;

  return {
    balance,
    piggyBank,
    ledger: ledgerRaw.map(normalizeLedger),
    frozenSession,
    apps,
    contacts,
    quarantine,
    policies,
    deviceStatus,
    deviceControls,
    telemetry,
    grokbot,
    activeProfileId: typeof raw.activeProfileId === 'string' ? raw.activeProfileId : undefined,
    children: asArray<DashboardChild>(raw.children),
    tls: raw.tls && typeof raw.tls === 'object' ? (raw.tls as DeviceTlsInfo) : undefined,
  };
}

export async function setDashboardChildApps(id: string, slugs: string[]) {
  return apiRequest<{ ok?: boolean }>(`/api/admin/children/${encodeURIComponent(id)}/apps`, {
    method: 'PUT',
    body: JSON.stringify({ slugs }),
  });
}

export async function updateDashboardChild(
  id: string,
  patch: { theme?: AgeTheme; dailyLimitMinutes?: number; displayName?: string; avatarUrl?: string }
) {
  return apiRequest<{ ok?: boolean }>(`/api/admin/children/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export async function extendDashboardChild(id: string, kind: 'plus_15' | 'plus_30' | 'plus_60' | 'until_bedtime') {
  return apiRequest<{ ok?: boolean }>(`/api/admin/children/${encodeURIComponent(id)}/extend`, {
    method: 'POST',
    body: JSON.stringify({ kind }),
  });
}

export async function adjustCoins(payload: {
  delta: number;
  note: string;
  announceOnScreenTts?: boolean;
  profileId?: string;
}) {
  return apiRequest<{ ok?: boolean; balance?: number }>('/api/admin/coins/adjust', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function resumePausedPlay(bonusMinutes: number) {
  return apiRequest<{ ok?: boolean; session?: ActivePlaySession | null }>(
    '/api/admin/economy/resume-play',
    {
      method: 'POST',
      body: JSON.stringify({ bonusMinutes }),
    }
  );
}

export async function updatePolicies(policies: SystemPolicies) {
  return apiRequest<{ ok?: boolean; policies?: SystemPolicies }>('/api/admin/policies', {
    method: 'PUT',
    body: JSON.stringify(policies),
  });
}

export async function setAdminVolume(payload: {
  volumePercent?: number;
  muted?: boolean;
}): Promise<{ ok: boolean; controls?: DeviceControlsState }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/controls/volume', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    controls: extractControlsFromResponse(raw),
  };
}

export async function setAdminBrightness(payload: {
  brightnessPercent?: number;
  keyboardBacklightPercent?: number;
}): Promise<{ ok: boolean; controls?: DeviceControlsState }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/controls/brightness', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    controls: extractControlsFromResponse(raw),
  };
}

export async function toggleAdminWifi(
  enabled: boolean
): Promise<{ ok: boolean; controls?: DeviceControlsState }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/controls/wifi/toggle', {
    method: 'POST',
    body: JSON.stringify({ enabled }),
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    controls: extractControlsFromResponse(raw),
  };
}

export async function updateParentPin(
  pin: string
): Promise<{ ok: boolean; pinProtected?: boolean }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/controls/pin', {
    method: 'PUT',
    body: JSON.stringify({ pin }),
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    pinProtected:
      raw.pinProtected !== undefined
        ? Boolean(raw.pinProtected)
        : raw.pin_protected !== undefined
          ? Boolean(raw.pin_protected)
          : true,
  };
}

export async function sendParentPostcard(payload: {
  fromPersonaName: string;
  subject: string;
  messageText: string;
  rewardCoins: number;
  profileId?: string;
}) {
  return apiRequest<{ ok?: boolean; id?: string }>('/api/admin/mail/postcard', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function sendWritingPrompt(payload: {
  title: string;
  prompt: string;
  rewardCoins: number;
  profileId?: string;
}) {
  return apiRequest<{ ok?: boolean; id?: string }>('/api/admin/mail/writing-prompt', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function sideloadZipBundle(payload: {
  slug: string;
  title: string;
  economyTier: EconomyTier;
  earnCoinsPer15Min: number;
  unlockCostCoins: number;
  zipBase64: string;
  filename?: string;
}) {
  return apiRequest<{ ok?: boolean; app?: AppManifest; extractedFiles?: number }>(
    '/api/admin/apps/sideload-zip',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function registerWebApp(payload: {
  slug: string;
  title: string;
  entryUrl: string;
  allowedDomains: string[];
  economyTier: EconomyTier;
  earnCoinsPer15Min?: number;
  unlockCostCoins?: number;
}) {
  return apiRequest<{ ok?: boolean; app?: AppManifest; policyPath?: string }>(
    '/api/admin/apps/webapp',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function registerRetroApp(payload: {
  slug: string;
  title: string;
  engine: 'dosbox-x-win95' | 'wine98' | 'scummvm';
  mediaPath: string;
  launchExe?: string;
  economyTier: EconomyTier;
  earnCoinsPer15Min?: number;
  unlockCostCoins?: number;
}) {
  return apiRequest<{ ok?: boolean; app?: AppManifest }>('/api/admin/apps/retro', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function patchApp(
  slug: string,
  patch: Partial<{
    visible: boolean;
    economyTier: EconomyTier;
    earnCoinsPer15Min: number;
    dailyEarnCap: number;
    unlockCostCoins: number;
    sessionBlockMinutes: number;
  }>
) {
  return apiRequest<{ ok?: boolean; app?: AppManifest }>(
    `/api/admin/apps/${encodeURIComponent(slug)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }
  );
}

export async function simulateInboundEmail(payload?: {
  from?: string;
  subject?: string;
  url?: string;
  htmlBody?: string;
  attachImage?: boolean;
}) {
  return apiRequest<{ ok?: boolean; item?: QuarantinedMailItem; id?: string }>(
    '/api/admin/mail/simulate-inbound',
    {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    }
  );
}

export async function moderateMailItem(
  id: string,
  payload: {
    action: 'approve_whitelist' | 'approve_once' | 'block';
    displayName?: string;
    profileId?: string;
  }
) {
  return apiRequest<{ ok?: boolean; status?: string }>(
    `/api/admin/mail/${encodeURIComponent(id)}/moderate`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function createContact(payload: {
  id?: string;
  displayName: string;
  emailAddress: string;
  avatarUrl: string;
  alwaysReviewInbound: boolean;
  alwaysReviewOutbound: boolean;
  maxOutboundPerHour: number;
}) {
  return apiRequest<{ ok?: boolean; contact?: MailContact }>('/api/admin/contacts', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateContact(
  id: string,
  payload: Partial<{
    displayName: string;
    emailAddress: string;
    avatarUrl: string;
    alwaysReviewInbound: boolean;
    alwaysReviewOutbound: boolean;
    maxOutboundPerHour: number;
  }>
) {
  return apiRequest<{ ok?: boolean; contact?: MailContact }>(
    `/api/admin/contacts/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    }
  );
}

export async function deleteContact(id: string) {
  return apiRequest<{ ok?: boolean }>(`/api/admin/contacts/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function getGrokbotConfig(): Promise<GrokbotConfig> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/grokbot/config');
  return normalizeGrokbotConfig(raw.config ?? raw);
}

export async function updateGrokbotConfig(
  payload: GrokbotConfigUpdatePayload
): Promise<{ ok: boolean; config: GrokbotConfig }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/grokbot/config', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    config: normalizeGrokbotConfig(raw.config ?? raw),
  };
}

export async function fetchParentGrokbotAgents(): Promise<{
  ok: boolean;
  mode: 'live' | 'mock';
  allowedAgentId: string;
  agents: GrokbotRemoteAgent[];
  error?: string;
}> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/grokbot/agents', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  const listRaw = Array.isArray(raw)
    ? (raw as Record<string, unknown>[])
    : asArray<Record<string, unknown>>(raw.agents);
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    mode: raw.mode === 'live' ? 'live' : 'mock',
    allowedAgentId: String(raw.allowedAgentId ?? ''),
    agents: listRaw.map(normalizeGrokbotAgent).filter((a) => a.agentId.length > 0),
    error: typeof raw.error === 'string' && raw.error ? raw.error : undefined,
  };
}

export async function getGrokbotTranscript(): Promise<{
  ok: boolean;
  messages: GrokbotMessage[];
  messageCount: number;
}> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/grokbot/transcript');
  const listRaw = Array.isArray(raw)
    ? (raw as Record<string, unknown>[])
    : asArray<Record<string, unknown>>(raw.messages ?? raw.transcript);
  const messages = listRaw.map(normalizeGrokbotMessage);
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    messages,
    messageCount: Number(raw.messageCount ?? messages.length),
  };
}

export async function clearGrokbotTranscript(): Promise<{ ok: boolean; deleted?: number }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/grokbot/transcript', {
    method: 'DELETE',
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    deleted: raw.deleted !== undefined ? Number(raw.deleted) : undefined,
  };
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Failed to encode file as base64'));
        return;
      }
      const commaIdx = reader.result.indexOf(',');
      resolve(commaIdx >= 0 ? reader.result.slice(commaIdx + 1) : reader.result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('File read failed'));
    reader.readAsDataURL(file);
  });
}
