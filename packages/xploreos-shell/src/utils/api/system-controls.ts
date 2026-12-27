import { adminUrlFor, preferHttpsAdminUrl, type DeviceControlsState, type DeviceTlsInfo, type WifiNetwork } from '@xploreos/shared';
import { AGENT_HTTP, agentFetch } from './core';
import { DEFAULT_POLICIES } from './bootstrap';

export const FALLBACK_WIFI_NETWORKS: WifiNetwork[] = [
  { ssid: 'Home-WiFi-5G', signal: 88, security: 'WPA2', active: true },
  { ssid: 'Home-WiFi-Guest', signal: 64, security: 'WPA2', active: false },
  { ssid: 'Clubhouse-Hotspot', signal: 42, security: 'WPA3', active: false },
];

export const FALLBACK_DEVICE_CONTROLS: DeviceControlsState = {
  volumePercent: 60,
  muted: false,
  maxVolumePercent: DEFAULT_POLICIES.maxVolumePercent,
  brightnessPercent: 100,
  keyboardBacklightPercent: 40,
  wifiEnabled: true,
  wifiConnected: true,
  wifiSsid: 'Home-WiFi-5G',
  wifiSignal: 88,
  batteryPresent: true,
  batteryPercent: 84,
  batteryStatus: 'charging',
  acConnected: true,
  batteryTimeRemainingMinutes: 28,
  lanIp: '127.0.0.1',
  adminUrl: adminUrlFor('127.0.0.1'),
  mode: 'mock',
  pinProtected: true,
};

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function normalizeDeviceControls(
  raw: Partial<DeviceControlsState> | { controls?: Partial<DeviceControlsState> } | null | undefined,
  base: DeviceControlsState = FALLBACK_DEVICE_CONTROLS
): DeviceControlsState {
  if (!raw || typeof raw !== 'object') return base;
  const candidate =
    'controls' in raw && raw.controls && typeof raw.controls === 'object'
      ? raw.controls
      : (raw as Partial<DeviceControlsState>);

  const maxVolumePercent = clampInt(candidate.maxVolumePercent, 0, 100, base.maxVolumePercent);
  const volumePercent = clampInt(candidate.volumePercent, 0, maxVolumePercent, Math.min(base.volumePercent, maxVolumePercent));
  const brightnessPercent = clampInt(candidate.brightnessPercent, 15, 100, base.brightnessPercent);
  const keyboardBacklightPercent = clampInt(candidate.keyboardBacklightPercent, 0, 100, base.keyboardBacklightPercent);
  const wifiSignal = clampInt(candidate.wifiSignal, 0, 100, base.wifiSignal);
  const lanIp =
    candidate.lanIp === null
      ? null
      : typeof candidate.lanIp === 'string' && candidate.lanIp.trim()
        ? candidate.lanIp.trim()
        : base.lanIp;

  return {
    volumePercent,
    muted: typeof candidate.muted === 'boolean' ? candidate.muted : base.muted,
    maxVolumePercent,
    brightnessPercent,
    keyboardBacklightPercent,
    wifiEnabled: typeof candidate.wifiEnabled === 'boolean' ? candidate.wifiEnabled : base.wifiEnabled,
    wifiConnected: typeof candidate.wifiConnected === 'boolean' ? candidate.wifiConnected : base.wifiConnected,
    wifiSsid:
      candidate.wifiSsid === null
        ? null
        : typeof candidate.wifiSsid === 'string'
          ? candidate.wifiSsid
          : base.wifiSsid,
    wifiSignal,
    batteryPresent:
      typeof candidate.batteryPresent === 'boolean' ? candidate.batteryPresent : base.batteryPresent,
    batteryPercent:
      candidate.batteryPercent === null
        ? null
        : typeof candidate.batteryPercent === 'number' && Number.isFinite(candidate.batteryPercent)
          ? clampInt(candidate.batteryPercent, 0, 100, base.batteryPercent ?? 84)
          : base.batteryPercent,
    batteryStatus:
      candidate.batteryStatus === 'charging' ||
      candidate.batteryStatus === 'discharging' ||
      candidate.batteryStatus === 'full' ||
      candidate.batteryStatus === 'not_charging' ||
      candidate.batteryStatus === 'unknown'
        ? candidate.batteryStatus
        : base.batteryStatus,
    acConnected: typeof candidate.acConnected === 'boolean' ? candidate.acConnected : base.acConnected,
    batteryTimeRemainingMinutes:
      candidate.batteryTimeRemainingMinutes === null
        ? null
        : typeof candidate.batteryTimeRemainingMinutes === 'number' &&
            Number.isFinite(candidate.batteryTimeRemainingMinutes)
          ? Math.max(0, Math.round(candidate.batteryTimeRemainingMinutes))
          : base.batteryTimeRemainingMinutes,
    lanIp,
    adminUrl: preferHttpsAdminUrl(
      typeof candidate.adminUrl === 'string' && candidate.adminUrl.trim()
        ? candidate.adminUrl.trim()
        : lanIp
          ? adminUrlFor(lanIp)
          : base.adminUrl,
      lanIp ?? '127.0.0.1'
    ),
    mode: candidate.mode === 'linux' ? 'linux' : 'mock',
    pinProtected: typeof candidate.pinProtected === 'boolean' ? candidate.pinProtected : base.pinProtected,
  };
}

function extractControlsPayload(json: Record<string, unknown>): DeviceControlsState | undefined {
  if (json.controls && typeof json.controls === 'object') {
    return normalizeDeviceControls(json.controls as Partial<DeviceControlsState>);
  }
  if (typeof json.volumePercent === 'number' || typeof json.brightnessPercent === 'number') {
    return normalizeDeviceControls(json as Partial<DeviceControlsState>);
  }
  return undefined;
}

export async function fetchDeviceControls(): Promise<{ controls: DeviceControlsState; offline: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/controls`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as Record<string, unknown>;
    const controls = extractControlsPayload(data) ?? FALLBACK_DEVICE_CONTROLS;
    return { controls, offline: false };
  } catch {
    return { controls: FALLBACK_DEVICE_CONTROLS, offline: true };
  }
}

export interface DeviceControlMutationResult {
  ok: boolean;
  controls?: DeviceControlsState;
  error?: string;
  unauthorized?: boolean;
  offline?: boolean;
}

export async function updateVolumeControl(payload: {
  volumePercent?: number;
  delta?: number;
  muted?: boolean;
}): Promise<DeviceControlMutationResult> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/controls/volume`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        error: typeof json.error === 'string' ? json.error : `Volume update failed (HTTP ${res.status})`,
        offline: false,
      };
    }
    return {
      ok: true,
      controls: extractControlsPayload(json),
      offline: false,
    };
  } catch {
    return { ok: false, offline: true };
  }
}

export async function updateBrightnessControl(payload: {
  brightnessPercent?: number;
  delta?: number;
  keyboardBacklightPercent?: number;
  keyboardDelta?: number;
}): Promise<DeviceControlMutationResult> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/controls/brightness`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        error: typeof json.error === 'string' ? json.error : `Brightness update failed (HTTP ${res.status})`,
        offline: false,
      };
    }
    return {
      ok: true,
      controls: extractControlsPayload(json),
      offline: false,
    };
  } catch {
    return { ok: false, offline: true };
  }
}

export async function verifyParentPin(pin: string): Promise<{ ok: boolean; error?: string; offline?: boolean }> {
  const cleanPin = pin.trim();
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/controls/parent-unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: cleanPin }),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok || json.ok === false) {
      return {
        ok: false,
        error: typeof json.error === 'string' ? json.error : 'Incorrect Parent PIN. Please try again.',
        offline: false,
      };
    }
    return { ok: true, offline: false };
  } catch {
    return { ok: false, error: 'XploreOS could not check the Parent PIN.', offline: true };
  }
}

export async function scanWifiNetworks(
  pin: string,
  parentToken?: string
): Promise<{ ok: boolean; networks: WifiNetwork[]; controls?: DeviceControlsState; error?: string; unauthorized?: boolean; offline?: boolean }> {
  const cleanPin = pin.trim();
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (parentToken) headers['x-parent-token'] = parentToken;
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/controls/wifi/scan`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ pin: cleanPin, ...(parentToken ? { token: parentToken } : {}) }),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.status === 403 || res.status === 401) {
      return {
        ok: false,
        networks: [],
        unauthorized: true,
        error: typeof json.error === 'string' ? json.error : 'Parent PIN required to scan Wi-Fi.',
        offline: false,
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        networks: [],
        error: typeof json.error === 'string' ? json.error : `Wi-Fi scan failed (HTTP ${res.status})`,
        offline: false,
      };
    }
    const rawNetworks = Array.isArray(json.networks) ? json.networks : [];
    const networks: WifiNetwork[] = rawNetworks
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item) => ({
        ssid: typeof item.ssid === 'string' ? item.ssid : '',
        signal: clampInt(item.signal, 0, 100, 50),
        security: typeof item.security === 'string' && item.security.trim() ? item.security : 'WPA2',
        active: Boolean(item.active),
      }))
      .filter((n) => n.ssid.length > 0);
    return { ok: true, networks, controls: extractControlsPayload(json), offline: false };
  } catch {
    return { ok: false, networks: [], unauthorized: true, error: 'Parent PIN required.', offline: true };
  }
}

export async function connectWifiNetwork(
  pin: string,
  ssid: string,
  password?: string,
  parentToken?: string
): Promise<DeviceControlMutationResult> {
  const cleanPin = pin.trim();
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (parentToken) headers['x-parent-token'] = parentToken;
    const body: { pin: string; ssid: string; password?: string; token?: string } = { pin: cleanPin, ssid };
    if (password && password.length > 0) {
      body.password = password;
    }
    if (parentToken) {
      body.token = parentToken;
    }
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/controls/wifi/connect`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.status === 403 || res.status === 401) {
      return {
        ok: false,
        unauthorized: true,
        error: typeof json.error === 'string' ? json.error : 'Parent PIN required to change Wi-Fi.',
        offline: false,
      };
    }
    if (!res.ok || json.ok === false) {
      return {
        ok: false,
        error: typeof json.error === 'string' ? json.error : `Could not connect to ${ssid} (HTTP ${res.status})`,
        offline: false,
      };
    }
    return {
      ok: true,
      controls: extractControlsPayload(json),
      offline: false,
    };
  } catch {
    return { ok: false, offline: true };
  }
}

export async function toggleWifiRadio(
  pin: string,
  enabled: boolean,
  parentToken?: string
): Promise<DeviceControlMutationResult> {
  const cleanPin = pin.trim();
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (parentToken) headers['x-parent-token'] = parentToken;
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/controls/wifi/toggle`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ pin: cleanPin, enabled, ...(parentToken ? { token: parentToken } : {}) }),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.status === 403 || res.status === 401) {
      return {
        ok: false,
        unauthorized: true,
        error: typeof json.error === 'string' ? json.error : 'Parent PIN required to toggle Wi-Fi.',
        offline: false,
      };
    }
    if (!res.ok || json.ok === false) {
      return {
        ok: false,
        error: typeof json.error === 'string' ? json.error : `Could not toggle Wi-Fi (HTTP ${res.status})`,
        offline: false,
      };
    }
    return {
      ok: true,
      controls: extractControlsPayload(json),
      offline: false,
    };
  } catch {
    return { ok: false, offline: true };
  }
}
