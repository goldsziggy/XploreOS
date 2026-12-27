import {
  getActiveTransport,
  type AppManifest,
  type EconomyTier,
  type EmuBrowserCatalogItem,
  type EmuBrowserCatalogResponse,
  type EmuBrowserConsoleId,
  type EmuBrowserInstallRequest,
  type EmuBrowserInstallResult,
  type GamepadsState,
  type GlyphkinPullResult,
  type GlyphkinUpdateStatus,
} from '@xploreos/shared';
import { apiRequest, getDashboardToken } from './core';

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

/* ============================================================================
 * Native EmuBrowser Library Catalog, Cover Proxy & 1-Click Offline Installer
 * ============================================================================ */

export async function fetchEmuBrowserCatalog(opts?: {
  consoleId?: EmuBrowserConsoleId | 'all';
  q?: string;
  refresh?: boolean;
}): Promise<EmuBrowserCatalogResponse> {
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
  const raw = await apiRequest<Partial<EmuBrowserCatalogResponse>>(
    `/api/admin/emubrowser/catalog${qs}`
  );
  return {
    consoles: Array.isArray(raw.consoles) ? raw.consoles : [],
    items: Array.isArray(raw.items) ? (raw.items as EmuBrowserCatalogItem[]) : [],
    totalCount: typeof raw.totalCount === 'number' ? raw.totalCount : Array.isArray(raw.items) ? raw.items.length : 0,
    fetchedAt: typeof raw.fetchedAt === 'string' ? raw.fetchedAt : new Date().toISOString(),
    stale: Boolean(raw.stale),
    ...(typeof raw.error === 'string' && raw.error ? { error: raw.error } : {}),
  };
}


export function getEmuBrowserCoverUrl(coverPath: string | null | undefined): string | null {
  if (!coverPath) return null;
  const trimmed = coverPath.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/apps/') || trimmed.startsWith('/assets/')) {
    return trimmed;
  }
  const params = new URLSearchParams({ path: trimmed });
  const token = getDashboardToken();
  if (token) {
    params.set('token', token);
  }
  return getActiveTransport().resolveMediaUrl(`/api/admin/emubrowser/cover?${params.toString()}`);
}

export async function installEmuBrowserGame(
  payload: EmuBrowserInstallRequest
): Promise<EmuBrowserInstallResult> {
  return apiRequest<EmuBrowserInstallResult>('/api/admin/emubrowser/install', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function uninstallEmuBrowserGame(
  slug: string
): Promise<{ ok: boolean; slug?: string }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/emubrowser/uninstall', {
    method: 'POST',
    body: JSON.stringify({ slug }),
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    slug: typeof raw.slug === 'string' ? raw.slug : slug,
  };
}


export async function fetchGamepads(): Promise<GamepadsState | null> {
  try {
    const raw = await apiRequest<Record<string, unknown>>('/api/admin/gamepads');
    return (raw.gamepads ?? raw) as GamepadsState;
  } catch {
    return null;
  }
}

export async function toggleGamepadBluetooth(powered: boolean) {
  return apiRequest<{ ok?: boolean; gamepads?: GamepadsState }>('/api/admin/gamepads/bluetooth', {
    method: 'POST',
    body: JSON.stringify({ powered }),
  });
}

export async function scanGamepads() {
  return apiRequest<{ ok?: boolean; gamepads?: GamepadsState }>('/api/admin/gamepads/scan', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function pairGamepad(mac: string) {
  return apiRequest<{ ok?: boolean; gamepads?: GamepadsState }>('/api/admin/gamepads/pair', {
    method: 'POST',
    body: JSON.stringify({ mac }),
  });
}

export async function disconnectGamepad(mac: string) {
  return apiRequest<{ ok?: boolean; gamepads?: GamepadsState }>('/api/admin/gamepads/disconnect', {
    method: 'POST',
    body: JSON.stringify({ mac }),
  });
}

export async function forgetGamepad(mac: string) {
  return apiRequest<{ ok?: boolean; gamepads?: GamepadsState }>('/api/admin/gamepads/forget', {
    method: 'POST',
    body: JSON.stringify({ mac }),
  });
}

export async function fetchGlyphkinUpdateStatus(checkRemote = false): Promise<GlyphkinUpdateStatus> {
  const qs = checkRemote ? '?check=1' : '';
  return apiRequest<GlyphkinUpdateStatus>(`/api/admin/apps/glyphkin/update-status${qs}`);
}

export async function pullLatestGlyphkin(
  source: 'auto' | 'github' | 'local' = 'auto'
): Promise<GlyphkinPullResult> {
  return apiRequest<GlyphkinPullResult>('/api/admin/apps/glyphkin/pull-latest', {
    method: 'POST',
    body: JSON.stringify({ source }),
  });
}
