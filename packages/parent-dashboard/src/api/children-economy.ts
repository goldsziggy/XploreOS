import {
  getActiveTransport,
  type ActivePlaySession,
  type AgeTheme,
  type ChildActivityCategory,
  type ChildActivityFeedResponse,
  type ChildActivityLogEntry,
  type ChildActivitySummary,
  type ChildLiveActivity,
  type VisualTheme,
} from '@xploreos/shared';
import {
  apiRequest,
  asArray,
  getDashboardToken,
  type DashboardChild,
  type HomeschoolDaySummary,
} from './core';

export async function setDashboardChildApps(id: string, slugs: string[]) {
  return apiRequest<{ ok?: boolean }>(`/api/admin/children/${encodeURIComponent(id)}/apps`, {
    method: 'PUT',
    body: JSON.stringify({ slugs }),
  });
}

export async function updateDashboardChild(
  id: string,
  patch: {
    theme?: AgeTheme;
    visualTheme?: VisualTheme;
    macKeyboardMode?: boolean;
    dailyLimitMinutes?: number;
    displayName?: string;
    avatarUrl?: string;
  }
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


export async function createDashboardChild(payload: {
  displayName: string;
  avatarUrl?: string;
  theme?: AgeTheme;
  visualTheme?: VisualTheme;
  dailyLimitMinutes?: number;
}) {
  return apiRequest<{ ok?: boolean; child?: DashboardChild }>('/api/admin/children', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function deleteDashboardChild(id: string) {
  return apiRequest<{
    ok?: boolean;
    deletedId?: string;
    displayName?: string;
    nextActiveChildId?: string;
  }>(`/api/admin/children/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}


export async function fetchHomeschoolDaySummary(profileId: string): Promise<HomeschoolDaySummary> {
  const now = new Date();
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const [dayRes, revRes] = await Promise.all([
    apiRequest<{
      checklist?: {
        items?: Array<{ status?: string; done?: boolean }>;
      };
    }>(`/api/admin/homeschool/${encodeURIComponent(profileId)}/day?day=${encodeURIComponent(day)}`).catch(
      () => null
    ),
    apiRequest<{
      submissions?: unknown[];
      offline?: unknown[];
    }>(`/api/admin/homeschool/review?profileId=${encodeURIComponent(profileId)}`).catch(() => null),
  ]);

  const items = dayRes?.checklist?.items ?? [];
  const done = items.filter(
    (item) => item.done === true || item.status === 'done' || item.status === 'approved'
  ).length;
  const pendingReview =
    (Array.isArray(revRes?.submissions) ? revRes.submissions.length : 0) +
    (Array.isArray(revRes?.offline) ? revRes.offline.length : 0);

  return {
    done,
    total: items.length,
    pendingReview,
  };
}


/* ============================================================================
 * Live Child Activity Monitor & Chronological Activity Log (:8443 /api/admin/activity)
 * ============================================================================ */

function normalizeChildLiveActivity(
  rawInput: unknown,
  fallbackChildId: string
): ChildLiveActivity {
  const raw =
    rawInput && typeof rawInput === 'object' ? (rawInput as Record<string, unknown>) : {};
  const rawSurface = String(raw.activeSurface ?? 'desktop');
  const activeSurface: ChildLiveActivity['activeSurface'] =
    rawSurface === 'desktop' ||
    rawSurface === 'app' ||
    rawSurface === 'game' ||
    rawSurface === 'worksheet' ||
    rawSurface === 'education_center' ||
    rawSurface === 'profile_picker' ||
    rawSurface === 'idle'
      ? rawSurface
      : 'desktop';

  let activeWorksheetProgress: ChildLiveActivity['activeWorksheetProgress'] = null;
  if (raw.activeWorksheetProgress && typeof raw.activeWorksheetProgress === 'object') {
    const wp = raw.activeWorksheetProgress as Record<string, unknown>;
    const filled = Math.max(0, Math.round(Number(wp.filled ?? 0) || 0));
    const total = Math.max(0, Math.round(Number(wp.total ?? 0) || 0));
    if (total > 0) {
      activeWorksheetProgress = { filled: Math.min(filled, total), total };
    }
  }

  const rawRem = raw.playSessionRemainingSec;
  const playSessionRemainingSec =
    rawRem !== null && rawRem !== undefined && Number.isFinite(Number(rawRem))
      ? Math.max(0, Math.round(Number(rawRem)))
      : null;

  return {
    childId:
      typeof raw.childId === 'string' && raw.childId.trim()
        ? raw.childId.trim()
        : fallbackChildId || 'explorer',
    childName:
      typeof raw.childName === 'string' && raw.childName.trim()
        ? raw.childName.trim()
        : 'Explorer',
    online: Boolean(raw.online ?? false),
    activeSurface,
    activeAppSlug:
      typeof raw.activeAppSlug === 'string' && raw.activeAppSlug.trim()
        ? raw.activeAppSlug.trim()
        : null,
    activeAppTitle:
      typeof raw.activeAppTitle === 'string' && raw.activeAppTitle.trim()
        ? raw.activeAppTitle.trim()
        : 'Desktop',
    activeDetail:
      typeof raw.activeDetail === 'string' && raw.activeDetail.trim()
        ? raw.activeDetail.trim()
        : null,
    activeWorksheetId:
      typeof raw.activeWorksheetId === 'string' && raw.activeWorksheetId.trim()
        ? raw.activeWorksheetId.trim()
        : null,
    activeWorksheetProgress,
    activeGameTitle:
      typeof raw.activeGameTitle === 'string' && raw.activeGameTitle.trim()
        ? raw.activeGameTitle.trim()
        : null,
    playSessionRemainingSec,
    openWindowsCount: Math.max(0, Math.round(Number(raw.openWindowsCount ?? 0) || 0)),
    openWindowTitles: asArray<unknown>(raw.openWindowTitles)
      .map((t) => String(t).trim())
      .filter(Boolean),
    lastHeartbeatAt:
      typeof raw.lastHeartbeatAt === 'string' && raw.lastHeartbeatAt.trim()
        ? raw.lastHeartbeatAt
        : new Date().toISOString(),
    idleSeconds: Math.max(0, Math.round(Number(raw.idleSeconds ?? 0) || 0)),
    screenSnapshotAvailable: Boolean(raw.screenSnapshotAvailable ?? false),
  };
}

function normalizeChildActivityEntry(
  raw: unknown,
  fallbackChildId: string
): ChildActivityLogEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const id = typeof rec.id === 'string' ? rec.id : '';
  const title = typeof rec.title === 'string' ? rec.title.trim() : '';
  if (!id && !title) return null;
  const rawCat = String(rec.category ?? 'system');
  const category: ChildActivityCategory =
    rawCat === 'app' ||
    rawCat === 'game' ||
    rawCat === 'worksheet' ||
    rawCat === 'practice' ||
    rawCat === 'compass' ||
    rawCat === 'desk' ||
    rawCat === 'coins' ||
    rawCat === 'print' ||
    rawCat === 'system'
      ? rawCat
      : 'system';
  return {
    id: id || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    childId: typeof rec.childId === 'string' && rec.childId ? rec.childId : fallbackChildId,
    category,
    action: typeof rec.action === 'string' && rec.action ? rec.action : 'activity',
    title: title || 'Activity',
    detail: typeof rec.detail === 'string' && rec.detail.trim() ? rec.detail.trim() : null,
    appSlug: typeof rec.appSlug === 'string' && rec.appSlug.trim() ? rec.appSlug.trim() : null,
    metadata:
      rec.metadata && typeof rec.metadata === 'object'
        ? (rec.metadata as Record<string, unknown>)
        : undefined,
    createdAt:
      typeof rec.createdAt === 'string' && rec.createdAt.trim()
        ? rec.createdAt
        : new Date().toISOString(),
  };
}

function normalizeChildActivitySummary(rawInput: unknown): ChildActivitySummary {
  const raw =
    rawInput && typeof rawInput === 'object' ? (rawInput as Record<string, unknown>) : {};
  return {
    totalToday: Math.max(0, Math.round(Number(raw.totalToday ?? 0) || 0)),
    appsUsedToday: asArray<unknown>(raw.appsUsedToday)
      .map((v) => String(v).trim())
      .filter(Boolean),
    worksheetsToday: Math.max(0, Math.round(Number(raw.worksheetsToday ?? 0) || 0)),
    compassPromptsToday: Math.max(0, Math.round(Number(raw.compassPromptsToday ?? 0) || 0)),
    printsToday: Math.max(0, Math.round(Number(raw.printsToday ?? 0) || 0)),
  };
}

function normalizeChildActivityFeed(
  rawInput: unknown,
  fallbackChildId: string
): ChildActivityFeedResponse {
  const raw =
    rawInput && typeof rawInput === 'object' ? (rawInput as Record<string, unknown>) : {};
  const childId =
    typeof raw.childId === 'string' && raw.childId.trim() ? raw.childId.trim() : fallbackChildId;
  return {
    ok: raw.ok !== false,
    childId,
    live: normalizeChildLiveActivity(raw.live, childId),
    entries: asArray<unknown>(raw.entries)
      .map((item) => normalizeChildActivityEntry(item, childId))
      .filter((item): item is ChildActivityLogEntry => item !== null),
    summary: normalizeChildActivitySummary(raw.summary),
  };
}

export async function fetchChildLiveActivity(
  childId?: string
): Promise<ChildActivityFeedResponse> {
  const qs = childId ? `?childId=${encodeURIComponent(childId)}` : '';
  const raw = await apiRequest<Record<string, unknown>>(`/api/admin/activity/live${qs}`);
  return normalizeChildActivityFeed(raw, childId ?? '');
}

export async function fetchChildActivityLog(
  childId?: string,
  opts?: { category?: ChildActivityCategory | 'all' | string; limit?: number }
): Promise<ChildActivityFeedResponse> {
  const params = new URLSearchParams();
  if (childId) params.set('childId', childId);
  if (opts?.category && opts.category !== 'all') params.set('category', opts.category);
  params.set('limit', String(opts?.limit ?? 100));
  const raw = await apiRequest<Record<string, unknown>>(
    `/api/admin/activity/log?${params.toString()}`
  );
  return normalizeChildActivityFeed(raw, childId ?? '');
}


export function getActivitySnapshotUrl(cacheBust?: number | string): string {
  const params = new URLSearchParams();
  const token = getDashboardToken();
  if (token) params.set('token', token);
  if (cacheBust !== undefined) params.set('t', String(cacheBust));
  const qs = params.toString();
  const path = qs ? `/api/admin/activity/snapshot.png?${qs}` : '/api/admin/activity/snapshot.png';
  return getActiveTransport().resolveMediaUrl(path);
}
