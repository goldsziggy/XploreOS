import type {
  ActivePlaySession,
  AppManifest,
  ChildProfile,
  DeviceControlsState,
  DeviceTlsInfo,
  DictationState,
  EmuBrowserCatalogItem,
  EmuBrowserCatalogResponse,
  EmuBrowserConsoleId,
  EmuBrowserInstallRequest,
  EmuBrowserInstallResult,
  GrokbotChildAssignment,
  GrokbotConfig,
  GrokbotMessage,
  GrokbotSessionStatus,
  MailContact,
  ScreenTimeGrantKind,
  ScreenTimeStatus,
  SystemPolicies,
  SystemTelemetry,
  TailscaleStatus,
  ThermalProfile,
  ThermalTelemetry,
  UnifiedWindowEntry,
} from '@xploreos/shared';
import { AGENT_HTTP, agentFetch, readJson, resolveLoopbackUrl } from './core';
import { DEFAULT_POLICIES } from './bootstrap';
import { normalizeDeviceControls } from './system-controls';

export interface ParentUnlockResult {
  ok: boolean;
  token?: string;
  mustChangePin?: boolean;
  error?: string;
}


export async function unlockParent(pin: string): Promise<ParentUnlockResult> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/parent/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin }),
    });
    const json = await readJson(res);
    if (res.status === 409 || json.mustChangePin) {
      return { ok: false, mustChangePin: true, error: 'Choose a new Parent PIN' };
    }
    if (!res.ok || json.ok === false) {
      return { ok: false, error: typeof json.error === 'string' ? json.error : 'Incorrect Parent PIN' };
    }
    return { ok: true, token: String(json.token ?? '') };
  } catch {
    return { ok: false, error: 'XploreOS could not check the Parent PIN.' };
  }
}

export async function setFirstParentPin(newPin: string): Promise<ParentUnlockResult> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/parent/pin/first-run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newPin }),
    });
    const json = await readJson(res);
    if (!res.ok || json.ok === false) {
      return { ok: false, error: typeof json.error === 'string' ? json.error : 'Could not save the Parent PIN' };
    }
    return { ok: true, token: String(json.token ?? '') };
  } catch {
    return { ok: false, error: 'XploreOS could not save the Parent PIN.' };
  }
}

export async function extendChildTime(
  token: string,
  profileId: string,
  kind: ScreenTimeGrantKind,
  source: 'shell_override' | 'parent_mode' = 'shell_override'
): Promise<{ ok: boolean; error?: string; screenTime?: ScreenTimeStatus; clamped?: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/parent/children/${encodeURIComponent(profileId)}/extend`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-parent-token': token },
      body: JSON.stringify({ token, kind, source }),
    });
    const json = await readJson(res);
    if (!res.ok || json.ok === false) {
      return { ok: false, error: typeof json.error === 'string' ? json.error : 'Could not add minutes' };
    }
    return { ok: true, screenTime: json.screenTime as ScreenTimeStatus | undefined, clamped: Boolean(json.clamped) };
  } catch {
    return { ok: false, error: 'XploreOS could not add minutes.' };
  }
}

export interface ParentGrokbotSummary {
  config: GrokbotConfig;
  messageCount: number;
  recentMessages: GrokbotMessage[];
  activeCompanion?: GrokbotChildAssignment;
}

export interface ParentOverridesSummary {
  freeExploreMode: boolean;
  bedtimeOverrideUntilMs: number;
  unlockedSlugs: string[];
  pinLockedOut?: boolean;
}

export interface ParentOverview {
  children: Array<ChildProfile & { screenTime?: ScreenTimeStatus; balance?: number }>;
  apps: AppManifest[];
  quarantine: Array<{
    id: string;
    subjectPlain: string;
    reason: string;
    childName?: string;
    profileId?: string;
    status: string;
  }>;
  policies: SystemPolicies;
  mustChangePin?: boolean;
  tls?: DeviceTlsInfo;
  grokbotSession?: GrokbotSessionStatus;
  grokbot?: ParentGrokbotSummary;
  systemTelemetry?: SystemTelemetry;
  thermal?: ThermalTelemetry;
  deviceControls?: DeviceControlsState;
  tailscale?: TailscaleStatus;
  frozenSession?: ActivePlaySession | null;
  overrides?: ParentOverridesSummary;
}

function extractGrokbotSession(json: Record<string, unknown>): GrokbotSessionStatus | undefined {
  if (json.session && typeof json.session === 'object') {
    return json.session as GrokbotSessionStatus;
  }
  if (typeof json.serviceState === 'string' && typeof json.authState === 'string') {
    return json as unknown as GrokbotSessionStatus;
  }
  return undefined;
}

function extractThermalTelemetry(json: Record<string, unknown>): ThermalTelemetry | undefined {
  if (json.thermal && typeof json.thermal === 'object') {
    return json.thermal as ThermalTelemetry;
  }
  if (typeof json.thermalProfile === 'string') {
    return json as unknown as ThermalTelemetry;
  }
  return undefined;
}

export async function fetchParentOverview(token: string): Promise<ParentOverview | null> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/parent/overview`, {
      headers: { 'x-parent-token': token },
    });
    if (!res.ok) return null;
    const json = await readJson(res);
    const systemTelemetry =
      json.systemTelemetry && typeof json.systemTelemetry === 'object'
        ? (json.systemTelemetry as SystemTelemetry)
        : undefined;
    const thermal =
      json.thermal && typeof json.thermal === 'object'
        ? (json.thermal as ThermalTelemetry)
        : systemTelemetry?.thermal;
    return {
      children: Array.isArray(json.children) ? (json.children as ParentOverview['children']) : [],
      apps: Array.isArray(json.apps) ? (json.apps as AppManifest[]) : [],
      quarantine: Array.isArray(json.quarantine) ? (json.quarantine as ParentOverview['quarantine']) : [],
      policies: (json.policies as SystemPolicies) ?? DEFAULT_POLICIES,
      mustChangePin: typeof json.mustChangePin === 'boolean' ? json.mustChangePin : undefined,
      tls: json.tls && typeof json.tls === 'object' ? (json.tls as DeviceTlsInfo) : undefined,
      grokbotSession:
        json.grokbotSession && typeof json.grokbotSession === 'object'
          ? (json.grokbotSession as GrokbotSessionStatus)
          : undefined,
      grokbot:
        json.grokbot && typeof json.grokbot === 'object' ? (json.grokbot as ParentGrokbotSummary) : undefined,
      systemTelemetry,
      thermal,
      deviceControls:
        json.deviceControls && typeof json.deviceControls === 'object'
          ? normalizeDeviceControls(json.deviceControls as Partial<DeviceControlsState>)
          : undefined,
      tailscale:
        json.tailscale && typeof json.tailscale === 'object' ? (json.tailscale as TailscaleStatus) : undefined,
      frozenSession:
        json.frozenSession === null
          ? null
          : json.frozenSession && typeof json.frozenSession === 'object'
            ? (json.frozenSession as ActivePlaySession)
            : undefined,
      overrides:
        json.overrides && typeof json.overrides === 'object'
          ? (json.overrides as ParentOverridesSummary)
          : undefined,
    };
  } catch {
    return null;
  }
}

export async function parentJson(
  token: string,
  path: string,
  method: string,
  body?: unknown,
  timeoutMs?: number
): Promise<{ ok: boolean; error?: string; json: Record<string, unknown> }> {
  try {
    const headers: Record<string, string> = { 'x-parent-token': token };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    const signal =
      timeoutMs && typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(timeoutMs)
        : undefined;
    const res = await agentFetch(`${AGENT_HTTP}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify({ ...(body as object), token }),
      signal,
    });
    const json = await readJson(res);
    if (!res.ok || json.ok === false) {
      return { ok: false, error: typeof json.error === 'string' ? json.error : 'Request failed', json };
    }
    return { ok: true, json };
  } catch {
    return { ok: false, error: 'XploreOS could not save that.', json: {} };
  }
}


export interface ParentTerminalTicketResult {
  ok: boolean;
  wsUrl?: string;
  adminToken?: string;
  adminPort?: number;
  error?: string;
}

export async function fetchParentTerminalTicket(
  token: string,
  mode: 'gbot' | 'admin' = 'gbot'
): Promise<ParentTerminalTicketResult> {
  const res = await parentJson(token, '/api/kid/parent/terminal-ticket', 'POST', { mode }, 10_000);
  if (!res.ok) {
    return { ok: false, error: res.error ?? 'Could not open Parent CLI session' };
  }
  return {
    ok: true,
    wsUrl: typeof res.json.wsUrl === 'string' ? res.json.wsUrl : undefined,
    adminToken: typeof res.json.adminToken === 'string' ? res.json.adminToken : undefined,
    adminPort: typeof res.json.adminPort === 'number' ? res.json.adminPort : 8443,
  };
}


export async function setParentThermalProfile(
  token: string,
  profile: ThermalProfile
): Promise<{ ok: boolean; thermal?: ThermalTelemetry; error?: string }> {
  const res = await parentJson(token, '/api/kid/parent/device/thermal-profile', 'POST', { profile });
  return {
    ok: res.ok,
    thermal: extractThermalTelemetry(res.json),
    error: res.error,
  };
}

export async function fetchParentEmuBrowserCatalog(
  token: string,
  opts?: {
    consoleId?: EmuBrowserConsoleId | 'all';
    q?: string;
    refresh?: boolean;
  }
): Promise<{ ok: boolean; catalog?: EmuBrowserCatalogResponse; error?: string }> {
  const params = new URLSearchParams();
  if (opts?.consoleId && opts.consoleId !== 'all') {
    params.set('console', opts.consoleId);
  }
  const trimmedQ = opts?.q?.trim();
  if (trimmedQ) {
    params.set('q', trimmedQ);
  }
  if (opts?.refresh) {
    params.set('refresh', '1');
  }
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await parentJson(token, `/api/kid/parent/emubrowser/catalog${qs}`, 'GET', undefined, 45_000);
  if (!res.ok) {
    return { ok: false, error: res.error ?? 'Could not load EmuBrowser catalog.' };
  }
  const raw = res.json;
  const items = Array.isArray(raw.items) ? (raw.items as EmuBrowserCatalogItem[]) : [];
  const catalog: EmuBrowserCatalogResponse = {
    consoles: Array.isArray(raw.consoles) ? (raw.consoles as EmuBrowserCatalogResponse['consoles']) : [],
    items,
    totalCount: typeof raw.totalCount === 'number' ? raw.totalCount : items.length,
    fetchedAt: typeof raw.fetchedAt === 'string' ? raw.fetchedAt : new Date().toISOString(),
    stale: Boolean(raw.stale),
    ...(typeof raw.error === 'string' && raw.error ? { error: raw.error } : {}),
  };
  return { ok: true, catalog };
}

export function getParentEmuBrowserCoverUrl(
  token: string,
  coverPath: string | null | undefined
): string | null {
  if (!coverPath) return null;
  const trimmed = coverPath.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/apps/') || trimmed.startsWith('/assets/')) {
    return resolveLoopbackUrl(trimmed);
  }
  const params = new URLSearchParams({ path: trimmed });
  if (token) params.set('token', token);
  return resolveLoopbackUrl(`/api/kid/parent/emubrowser/cover?${params.toString()}`);
}

export async function installParentEmuBrowserGame(
  token: string,
  payload: EmuBrowserInstallRequest
): Promise<{ ok: boolean; result?: EmuBrowserInstallResult; error?: string }> {
  const res = await parentJson(token, '/api/kid/parent/emubrowser/install', 'POST', payload, 180_000);
  if (!res.ok) {
    return { ok: false, error: res.error ?? 'Could not install game offline.' };
  }
  return {
    ok: true,
    result: res.json as unknown as EmuBrowserInstallResult,
  };
}

export async function uninstallParentEmuBrowserGame(
  token: string,
  slug: string
): Promise<{ ok: boolean; slug?: string; error?: string }> {
  const res = await parentJson(token, '/api/kid/parent/emubrowser/uninstall', 'POST', { slug }, 20_000);
  if (!res.ok) {
    return { ok: false, error: res.error ?? 'Could not remove game.' };
  }
  return {
    ok: true,
    slug: typeof res.json.slug === 'string' ? res.json.slug : slug,
  };
}


export async function setParentFreeExplore(
  token: string,
  enabled: boolean
): Promise<{ ok: boolean; error?: string }> {
  const result = await parentJson(token, '/api/kid/parent/overrides/free-explore', 'POST', { enabled });
  return { ok: result.ok, error: result.error };
}

export async function clearParentLocks(
  token: string,
  profileId?: string
): Promise<{ ok: boolean; error?: string }> {
  const result = await parentJson(token, '/api/kid/parent/overrides/clear-all', 'POST', profileId ? { profileId } : {});
  return { ok: result.ok, error: result.error };
}

export async function resumeParentFrozenApp(
  token: string,
  bonusMinutes = 15
): Promise<{ ok: boolean; resumed?: boolean; session?: ActivePlaySession | null; unlockedSlugs?: string[]; error?: string }> {
  const result = await parentJson(token, '/api/kid/parent/overrides/resume', 'POST', { bonusMinutes });
  if (!result.ok) return { ok: false, error: result.error ?? 'Could not resume paused app' };
  const data = result.json ?? {};
  return {
    ok: true,
    resumed: Boolean(data.resumed),
    session: (data.session as ActivePlaySession | null | undefined) ?? null,
    unlockedSlugs: Array.isArray(data.unlockedSlugs) ? (data.unlockedSlugs as string[]) : undefined,
  };
}
