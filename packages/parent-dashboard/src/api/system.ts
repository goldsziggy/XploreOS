import type {
  DeskCloudSyncStatus,
  DeviceControlsState,
  DeviceTlsInfo,
  DictationHotkey,
  DictationMode,
  DictationState,
  DiscoveredPrinter,
  PrinterInfo,
  PrintersStatus,
  SystemPolicies,
  SystemTelemetry,
  TailscaleStatus,
  ThermalProfile,
  ThermalTelemetry,
} from '@xploreos/shared';
import { apiRequest, asArray, DEFAULT_THERMAL_TELEMETRY, type SystemLogEntry } from './core';
import {
  extractControlsFromResponse,
  normalizeDictationState,
  normalizeLogEntry,
  normalizeSystemTelemetry,
  normalizeTailscaleStatus,
  normalizeThermalTelemetry,
} from './normalizers';

export async function updateDictationConfig(payload: {
  hotkey?: DictationHotkey;
  mode?: DictationMode;
}): Promise<{ ok: boolean; dictation?: DictationState }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/dictation/config', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    dictation:
      raw.dictation && typeof raw.dictation === 'object'
        ? normalizeDictationState(raw.dictation)
        : undefined,
  };
}

export async function fetchTailscaleStatus(): Promise<TailscaleStatus> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/tailscale/status');
  return normalizeTailscaleStatus(raw.tailscale ?? raw.status ?? raw);
}

export async function tailscaleUp(authKey?: string): Promise<TailscaleStatus> {
  const trimmed = authKey?.trim();
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/tailscale/up', {
    method: 'POST',
    body: JSON.stringify(trimmed ? { authKey: trimmed } : {}),
  });
  return normalizeTailscaleStatus(raw.tailscale ?? raw.status ?? raw);
}

export async function tailscaleDown(): Promise<TailscaleStatus> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/tailscale/down', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  return normalizeTailscaleStatus(raw.tailscale ?? raw.status ?? raw);
}

export async function regenerateTlsCert(): Promise<{
  ok: boolean;
  tls?: DeviceTlsInfo;
  certSans?: string[];
  message?: string;
}> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/tls/regenerate', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    tls: raw.tls && typeof raw.tls === 'object' ? (raw.tls as DeviceTlsInfo) : undefined,
    certSans: asArray<string>(raw.certSans ?? (raw.tls as Record<string, unknown> | undefined)?.sans),
    message: typeof raw.message === 'string' ? raw.message : undefined,
  };
}

export async function fetchSystemTelemetry(): Promise<SystemTelemetry | undefined> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/telemetry');
  return normalizeSystemTelemetry(raw.telemetry ?? raw.systemTelemetry ?? raw);
}

export async function fetchSystemLogs(): Promise<SystemLogEntry[]> {
  const raw = await apiRequest<Record<string, unknown> | unknown[]>('/api/admin/logs');
  const list = Array.isArray(raw)
    ? raw
    : asArray<Record<string, unknown>>(
        (raw as Record<string, unknown>).logs ??
          (raw as Record<string, unknown>).entries ??
          (raw as Record<string, unknown>).systemLogs
      );
  return list
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map(normalizeLogEntry);
}


export async function updatePolicies(policies: Partial<SystemPolicies>) {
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


export async function setThermalProfile(
  profile: ThermalProfile
): Promise<{ ok: boolean; thermal: ThermalTelemetry }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/device/thermal-profile', {
    method: 'POST',
    body: JSON.stringify({ profile }),
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    thermal:
      normalizeThermalTelemetry(raw.thermal ?? raw) ?? {
        ...DEFAULT_THERMAL_TELEMETRY,
        thermalProfile: profile,
      },
  };
}


export interface DeskCloudSyncConfigPatch {
  enabled?: boolean;
  autoSyncOnSave?: boolean;
  convertToGoogleDocs?: boolean;
  includeArt?: boolean;
  syncFolders?: Array<'School' | 'My Stories'>;
  driveFolderId?: string | null;
  driveFolderName?: string;
  serviceAccountJson?: string;
  oauthClientId?: string;
  oauthClientSecret?: string;
  oauthRefreshToken?: string;
  clearCredentials?: boolean;
}

export async function fetchDeskCloudSyncStatus(): Promise<DeskCloudSyncStatus | null> {
  try {
    const raw = await apiRequest<{ ok?: boolean; status?: DeskCloudSyncStatus }>('/api/admin/cloud-sync/status');
    return raw.status ?? null;
  } catch {
    return null;
  }
}

export async function updateDeskCloudSyncConfig(patch: DeskCloudSyncConfigPatch): Promise<{
  ok?: boolean;
  status?: DeskCloudSyncStatus;
  error?: string;
}> {
  return apiRequest<{ ok?: boolean; status?: DeskCloudSyncStatus; error?: string }>('/api/admin/cloud-sync/config', {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
}

export async function runDeskCloudSyncNow(profileId?: string): Promise<{
  ok: boolean;
  uploaded: number;
  skipped: number;
  errors: string[];
  status?: DeskCloudSyncStatus;
}> {
  return apiRequest<{
    ok: boolean;
    uploaded: number;
    skipped: number;
    errors: string[];
    status?: DeskCloudSyncStatus;
  }>('/api/admin/cloud-sync/run', {
    method: 'POST',
    body: JSON.stringify(profileId ? { profileId } : {}),
  });
}


/* ============================================================================
 * Printers & CUPS Driver Management (:8443 /api/admin/printers)
 * ============================================================================ */

function normalizePrinterInfo(raw: unknown): PrinterInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const name = typeof rec.name === 'string' ? rec.name.trim() : '';
  if (!name) return null;
  const rawState = String(rec.state ?? 'unknown');
  const state: PrinterInfo['state'] =
    rawState === 'idle' || rawState === 'printing' || rawState === 'stopped' ? rawState : 'unknown';
  return {
    name,
    description: typeof rec.description === 'string' ? rec.description : '',
    uri: typeof rec.uri === 'string' ? rec.uri : '',
    isDefault: Boolean(rec.isDefault ?? false),
    state,
    accepting: rec.accepting !== undefined ? Boolean(rec.accepting) : true,
  };
}

function normalizeDiscoveredPrinter(raw: unknown): DiscoveredPrinter | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const uri = typeof rec.uri === 'string' ? rec.uri.trim() : '';
  if (!uri) return null;
  const rawProto = String(rec.protocol ?? 'other');
  const protocol: DiscoveredPrinter['protocol'] =
    rawProto === 'ipps' || rawProto === 'ipp' || rawProto === 'dnssd' || rawProto === 'usb'
      ? rawProto
      : 'other';
  const suggestedName =
    typeof rec.suggestedName === 'string' && rec.suggestedName.trim()
      ? rec.suggestedName.trim()
      : 'XploreOS_Printer';
  const label =
    typeof rec.label === 'string' && rec.label.trim() ? rec.label.trim() : suggestedName;
  return { uri, suggestedName, label, protocol };
}

function normalizePrintersStatus(rawInput: unknown): PrintersStatus {
  const raw =
    rawInput && typeof rawInput === 'object' ? (rawInput as Record<string, unknown>) : {};
  const src =
    raw.status && typeof raw.status === 'object' ? (raw.status as Record<string, unknown>) : raw;
  const printers = asArray<unknown>(src.printers)
    .map(normalizePrinterInfo)
    .filter((item): item is PrinterInfo => item !== null);
  const discovered = asArray<unknown>(src.discovered)
    .map(normalizeDiscoveredPrinter)
    .filter((item): item is DiscoveredPrinter => item !== null);
  const driversReady = asArray<unknown>(src.driversReady)
    .map((d) => String(d).trim())
    .filter(Boolean);
  return {
    cupsActive: Boolean(src.cupsActive ?? false),
    defaultPrinter:
      typeof src.defaultPrinter === 'string' && src.defaultPrinter.trim()
        ? src.defaultPrinter.trim()
        : printers.find((p) => p.isDefault)?.name ?? null,
    printers,
    discovered,
    driversReady,
    mode: src.mode === 'linux' ? 'linux' : 'mock',
    checkedAt:
      typeof src.checkedAt === 'string' && src.checkedAt.trim()
        ? src.checkedAt
        : new Date().toISOString(),
  };
}

export async function fetchPrintersStatus(): Promise<PrintersStatus> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/printers');
  return normalizePrintersStatus(raw);
}

export async function autoSetupPrinters(payload?: {
  uri?: string;
  name?: string;
}): Promise<{ ok: boolean; configured: string[]; status: PrintersStatus }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/printers/setup', {
    method: 'POST',
    body: JSON.stringify(payload ?? {}),
  });
  return {
    ok: raw.ok !== false,
    configured: asArray<unknown>(raw.configured).map((v) => String(v)).filter(Boolean),
    status: normalizePrintersStatus(raw.status ?? raw),
  };
}

export async function setDefaultPrinter(
  name: string
): Promise<{ ok: boolean; status: PrintersStatus }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/printers/default', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
  return {
    ok: raw.ok !== false,
    status: normalizePrintersStatus(raw.status ?? raw),
  };
}

export async function printTestPage(
  printer?: string
): Promise<{ ok: boolean; jobId?: string; printer: string }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/printers/test-page', {
    method: 'POST',
    body: JSON.stringify(printer ? { printer } : {}),
  });
  return {
    ok: raw.ok !== false,
    jobId: typeof raw.jobId === 'string' && raw.jobId.trim() ? raw.jobId.trim() : undefined,
    printer: typeof raw.printer === 'string' && raw.printer.trim() ? raw.printer.trim() : printer ?? 'Default Printer',
  };
}

export async function printWorksheetToCups(
  worksheetId: string,
  opts?: { includeKey?: boolean; printer?: string }
): Promise<{ ok: boolean; jobId?: string; printer: string }> {
  const raw = await apiRequest<Record<string, unknown>>(
    `/api/admin/printers/print-worksheet/${encodeURIComponent(worksheetId)}`,
    {
      method: 'POST',
      body: JSON.stringify({
        includeKey: Boolean(opts?.includeKey ?? false),
        ...(opts?.printer ? { printer: opts.printer } : {}),
      }),
    }
  );
  return {
    ok: raw.ok !== false,
    jobId: typeof raw.jobId === 'string' && raw.jobId.trim() ? raw.jobId.trim() : undefined,
    printer:
      typeof raw.printer === 'string' && raw.printer.trim()
        ? raw.printer.trim()
        : opts?.printer ?? 'Default Printer',
  };
}
