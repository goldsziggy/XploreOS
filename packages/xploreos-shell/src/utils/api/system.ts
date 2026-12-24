import type { ChildActiveSurface, DictationState, SystemTelemetry, UnifiedWindowEntry } from '@xploreos/shared';
import { AGENT_HTTP, agentFetch, readJson } from './core';

export * from './system-controls';

// ============================================================
// v0.3 Unified Windowing, System Telemetry, Dictation & Overrides
// ============================================================

export async function fetchExternalWindows(): Promise<{
  windows: UnifiedWindowEntry[];
  activeWorkspace: number;
  offline: boolean;
}> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/windows`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await readJson(res);
    const windows = Array.isArray(json.windows) ? (json.windows as UnifiedWindowEntry[]) : [];
    const activeWorkspace = typeof json.activeWorkspace === 'number' ? json.activeWorkspace : 1;
    return { windows, activeWorkspace, offline: false };
  } catch {
    return { windows: [], activeWorkspace: 1, offline: true };
  }
}

export async function launchExternalWindow(slug: string): Promise<{ ok: boolean; error?: string; offline?: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/windows/launch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug }),
    });
    const json = await readJson(res);
    if (!res.ok || json.ok === false) {
      return { ok: false, error: typeof json.error === 'string' ? json.error : `Could not launch ${slug}` };
    }
    return { ok: true };
  } catch {
    return { ok: false, offline: true };
  }
}

export async function focusExternalWindow(payload: {
  id?: string;
  workspace?: number;
  slug?: string;
}): Promise<{ ok: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/windows/focus`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return { ok: res.ok };
  } catch {
    return { ok: false };
  }
}

export async function closeExternalWindow(payload: {
  id?: string;
  pid?: number;
  slug?: string;
}): Promise<{ ok: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/windows/close`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return { ok: res.ok };
  } catch {
    return { ok: false };
  }
}

export async function returnToHomeShell(): Promise<{ ok: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/windows/home`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    return { ok: res.ok };
  } catch {
    return { ok: false };
  }
}

export const FALLBACK_TELEMETRY: SystemTelemetry = {
  hostname: 'xploreos.local',
  osVersion: 'XploreOS 0.3 · Fedora 45 Atomic (Sway)',
  bootcImage: 'ghcr.io/goldsziggy/xploreos:v0.3',
  hardwareModel: 'MacBookPro12,1 (Retina, 13-inch, Early 2015)',
  cpuModel: 'Intel Core i5-5257U @ 2.70GHz',
  cpuLoadPercent: 14,
  memoryUsedMb: 2140,
  memoryTotalMb: 8192,
  storageUsedGb: 34.2,
  storageTotalGb: 251,
  fanRpm: 1850,
  cpuTempC: 48,
  uptimeSeconds: 4620,
  displayWidth: 2560,
  displayHeight: 1600,
  displayScale: 2,
  batteryPercent: 94,
  batteryStatus: 'charging',
  batteryHealthPercent: 86,
  batteryCycleCount: 312,
  acConnected: true,
  wifiSsid: 'Home-WiFi-5G',
  lanIp: '192.168.1.156',
  tailscaleIp: null,
  tailscaleHostname: null,
  nftablesActive: true,
  kidAirgapVerified: true,
  activeWorkspace: 1,
};

export async function fetchSystemTelemetry(): Promise<{ telemetry: SystemTelemetry; offline: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/telemetry`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await readJson(res);
    const raw = (json.telemetry && typeof json.telemetry === 'object' ? json.telemetry : json) as Partial<SystemTelemetry>;
    return {
      telemetry: { ...FALLBACK_TELEMETRY, ...raw },
      offline: false,
    };
  } catch {
    return { telemetry: FALLBACK_TELEMETRY, offline: true };
  }
}

export const DEFAULT_DICTATION_STATE: DictationState = {
  status: 'idle',
  hotkey: 'right_cmd',
  mode: 'both',
  latched: false,
  level: 0,
  peakRms: 0,
  silentWarning: false,
  partialText: '',
  lastTranscript: '',
  engine: 'mock',
  engineReady: false,
  targetSurface: 'none',
  error: null,
};

export async function fetchDictationState(): Promise<DictationState> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/dictation/state`);
    if (!res.ok) return DEFAULT_DICTATION_STATE;
    const json = await readJson(res);
    const raw = (json.dictation && typeof json.dictation === 'object' ? json.dictation : json) as Partial<DictationState>;
    return { ...DEFAULT_DICTATION_STATE, ...raw };
  } catch {
    return DEFAULT_DICTATION_STATE;
  }
}

export async function startDictation(): Promise<{ ok: boolean; dictation?: DictationState; offline?: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/dictation/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const json = await readJson(res);
    if (!res.ok) return { ok: false };
    const rawState = json.dictation ?? json.state;
    const dictation =
      rawState && typeof rawState === 'object'
        ? { ...DEFAULT_DICTATION_STATE, ...(rawState as Partial<DictationState>) }
        : undefined;
    return { ok: true, dictation };
  } catch {
    return { ok: false, offline: true };
  }
}

export async function stopDictation(): Promise<{
  ok: boolean;
  text?: string;
  transcriptId?: string;
  dictation?: DictationState;
  offline?: boolean;
}> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/dictation/stop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const json = await readJson(res);
    if (!res.ok) return { ok: false };
    const rawState = json.dictation ?? json.state;
    const dictation =
      rawState && typeof rawState === 'object'
        ? { ...DEFAULT_DICTATION_STATE, ...(rawState as Partial<DictationState>) }
        : undefined;
    const text = typeof json.text === 'string' ? json.text : '';
    const transcriptId = typeof json.transcriptId === 'string' ? json.transcriptId : undefined;
    return { ok: true, text, transcriptId, dictation };
  } catch {
    return { ok: false, offline: true };
  }
}

export async function uploadDictationAudio(
  audioBase64: string,
  mimeType: string,
  opts?: { inject?: boolean }
): Promise<{ ok: boolean; text?: string; transcriptId?: string; error?: string; offline?: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/dictation/audio`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audioBase64, mimeType, inject: Boolean(opts?.inject) }),
    });
    const json = await readJson(res);
    if (!res.ok || json.ok === false) {
      return { ok: false, error: typeof json.error === 'string' ? json.error : 'Transcription failed' };
    }
    return {
      ok: true,
      text: typeof json.text === 'string' ? json.text : '',
      transcriptId: typeof json.transcriptId === 'string' ? json.transcriptId : undefined,
    };
  } catch {
    return { ok: false, offline: true };
  }
}


// ============================================================
// Kid Desktop Live Activity Heartbeat & Universal Print Helpers
// ============================================================

export interface KidActivityHeartbeatPayload {
  activeSurface: ChildActiveSurface;
  activeAppSlug: string | null;
  activeAppTitle: string;
  activeDetail?: string | null;
  activeWorksheetId?: string | null;
  activeWorksheetProgress?: { filled: number; total: number } | null;
  activeGameTitle?: string | null;
  openWindowsCount: number;
  openWindowTitles: string[];
  idleSeconds: number;
}

export async function sendKidActivityHeartbeat(payload: KidActivityHeartbeatPayload): Promise<void> {
  try {
    await agentFetch(`${AGENT_HTTP}/api/kid/activity/heartbeat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    // Fire-and-forget safe: never disrupt kid desktop when offline
  }
}
