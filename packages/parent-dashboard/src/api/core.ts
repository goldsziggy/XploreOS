import {
  adminUrlFor,
  getActiveTransport,
  type ActivePlaySession,
  type AgeTheme,
  type AppManifest,
  type CoinLedgerEntry,
  type CompassAiConfig,
  type DeviceControlsState,
  type DeviceTlsInfo,
  type DictationState,
  type GrokbotChildAssignment,
  type GrokbotCloudHardening,
  type GrokbotConfig,
  type GrokbotMessage,
  type GrokbotSessionStatus,
  type MailContact,
  type McpAuditEntry,
  type PiggyBankStatus,
  type QuarantinedMailItem,
  type SanitizedMailCard,
  type SystemPolicies,
  type SystemTelemetry,
  type TailscaleStatus,
  type ThermalTelemetry,
  type UnifiedWindowEntry,
  type VisualTheme,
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

export interface AdminOverridesState {
  freeExploreMode: boolean;
  bedtimeOverrideUntilMs: number;
  unlockedSlugs: string[];
  pinLockoutActive?: boolean;
  dismissedTimeUp?: boolean;
}

export interface SystemLogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'warn' | 'error' | 'audit' | string;
  source: string;
  message: string;
  details?: string;
}

export interface GrokbotOverviewSummary {
  config: GrokbotConfig;
  messageCount: number;
  recentMessages: GrokbotMessage[];
  activeCompanion?: GrokbotChildAssignment;
}

export interface GrokbotConfigUpdatePayload {
  enabled?: boolean;
  mode?: 'live' | 'mock';
  engine?: 'grok-bot-cli' | 'connect-rpc' | 'mock';
  allowedAgentId?: string;
  displayName?: string;
  avatarUrl?: string;
  economyTier?: 'learn' | 'create';
  maxMessagesPerHour?: number;
  earnCoinsPerQuest?: number;
  redactPii?: boolean;
  blockExternalLinks?: boolean;
  ageFilterEnabled?: boolean;
  autoModerate?: boolean;
  cloudHardeningChecklist?: GrokbotCloudHardening;
  accessToken?: string;
  refreshToken?: string;
  gatewayUrl?: string;
  gatewayToken?: string;
  clearCredentials?: boolean;
}

export interface DashboardChild {
  id: string;
  displayName: string;
  avatarUrl: string;
  theme: AgeTheme;
  visualTheme?: VisualTheme;
  macKeyboardMode?: boolean;
  dailyLimitMinutes: number;
  appsRestricted: boolean;
  allowedAppSlugs: string[];
  grokbotAgentId?: string | null;
  grokbotDisplayName?: string | null;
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

export interface AdminOverview {
  balance: number;
  piggyBank: PiggyBankStatus;
  ledger: CoinLedgerEntry[];
  frozenSession: ActivePlaySession | null;
  apps: AppManifest[];
  contacts: MailContact[];
  quarantine: QuarantinedMailItem[];
  recentDeliveredMail?: SanitizedMailCard[];
  policies: SystemPolicies;
  deviceStatus: DeviceStatus;
  deviceControls?: DeviceControlsState;
  telemetry: TelemetrySummary;
  systemTelemetry?: SystemTelemetry;
  tailscale?: TailscaleStatus;
  dictation?: DictationState;
  windows?: UnifiedWindowEntry[];
  overrides?: AdminOverridesState;
  systemLogs?: SystemLogEntry[];
  grokbot: GrokbotOverviewSummary;
  grokbotSession?: GrokbotSessionStatus;
  aiConfig?: CompassAiConfig;
  mcpAudit?: McpAuditEntry[];
  thermal?: ThermalTelemetry;
  activeProfileId?: string;
  children?: DashboardChild[];
  homeschoolSummary?: HomeschoolDaySummary;
  tls?: DeviceTlsInfo;
}

export interface HomeschoolDaySummary {
  done: number;
  total: number;
  pendingReview: number;
}

export const DEFAULT_POLICIES: SystemPolicies = {
  bedtimeStart: '20:00',
  bedtimeEnd: '07:00',
  maxVolumePercent: 75,
  dailyScreenLimitMinutes: 90,
  freeExploreMode: false,
  bedtimeOverrideUntilMs: 0,
  dictationHotkey: 'right_cmd',
  dictationMode: 'both',
  macKeyboardMode: true,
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


export const DEFAULT_TAILSCALE_STATUS: TailscaleStatus = {
  installed: false,
  serviceActive: false,
  backendState: 'Stopped',
  connected: false,
  tailnetIp: null,
  magicDnsName: null,
  magicDnsUrl: null,
  loginUrl: null,
  kidAirgapVerified: false,
  certIncludesTailscale: false,
  certSans: [],
  lastError: null,
};

export const DEFAULT_DICTATION_STATE: DictationState = {
  status: 'idle',
  hotkey: 'right_cmd',
  mode: 'both',
  latched: false,
  level: 0,
  partialText: '',
  lastTranscript: '',
  engine: 'mock',
  engineReady: false,
  targetSurface: 'none',
  error: null,
};

export const DEFAULT_THERMAL_TELEMETRY: ThermalTelemetry = {
  cpuTempC: null,
  fanRpms: [],
  fanMinRpm: null,
  fanMaxRpm: null,
  thermalProfile: 'balanced',
  fanControlActive: false,
  dgpuPoweredOff: false,
};


export function asArray<T>(val: unknown): T[] {
  return Array.isArray(val) ? (val as T[]) : [];
}

export function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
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


export function getDashboardToken(): string | null {
  if (dashboardToken) return dashboardToken;
  try {
    return sessionStorage.getItem('xploreos.dashboardToken');
  } catch {
    return null;
  }
}

export async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  if (init?.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (dashboardToken) headers.set('Authorization', `Bearer ${dashboardToken}`);
  return getActiveTransport().fetch(path, { ...init, headers, credentials: 'include' });
}

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(path, init);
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

export function buildAuthenticatedWsUrl(wsPath: string): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const normalized = wsPath.startsWith('/') ? wsPath : `/${wsPath}`;
  let url = `${proto}//${window.location.host}${normalized}`;
  try {
    const token = sessionStorage.getItem('xploreos.dashboardToken');
    if (token) {
      url += `${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;
    }
  } catch {
    // Same-origin HttpOnly cookie authenticates HTTPS sessions
  }
  return url;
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
