/**
 * XploreOS — Live Child Activity & Chronological Activity Log Service.
 *
 * Tracks real-time per-child presence (surface, active app/game, worksheet progress,
 * open Sway windows, play session countdown) and maintains a 30-day / 2000-entry
 * chronological SQLite log with automatic historical backfill on first read.
 */
import crypto from 'node:crypto';
import {
  ChildActiveSurfaceSchema,
  ChildActivityCategorySchema,
  ChildActivityLogEntrySchema,
  ChildActivitySummarySchema,
  ChildLiveActivitySchema,
  type ActivePlaySession,
  type ChildActiveSurface,
  type ChildActivityCategory,
  type ChildActivityLogEntry,
  type ChildActivitySummary,
  type ChildLiveActivity,
  type ShellWsEvent,
  type UnifiedWindowEntry,
} from '@xploreos/shared';
import type { SqlDb } from './screen-time.js';

const ONLINE_HEARTBEAT_TTL_MS = 90_000;
const SWITCH_DEDUP_WINDOW_MS = 30_000;
const RETENTION_DAYS = 30;
const MAX_ENTRIES_PER_CHILD = 2000;
const PRUNE_EVERY_INSERTS = 50;
const PRUNE_INTERVAL_MS = 60 * 60 * 1000;

export function ensureActivitySchema(sqlite: SqlDb): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS child_activity_log (
      id TEXT PRIMARY KEY,
      child_id TEXT NOT NULL,
      category TEXT NOT NULL,
      action TEXT NOT NULL,
      title TEXT NOT NULL,
      detail TEXT,
      app_slug TEXT,
      metadata_json TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS child_activity_log_child_created
      ON child_activity_log(child_id, created_at DESC);
  `);
}

export interface ActivityHeartbeatInput {
  childId: string;
  childName?: string;
  surface?: ChildActiveSurface;
  activeSurface?: ChildActiveSurface;
  activeAppSlug?: string | null;
  activeAppTitle?: string;
  activeDetail?: string | null;
  activeWorksheetId?: string | null;
  activeWorksheetProgress?: { filled: number; total: number } | null;
  activeGameTitle?: string | null;
  playSessionRemainingSec?: number | null;
  openWindowsCount?: number;
  openWindowTitles?: string[];
  idleSeconds?: number;
  screenSnapshotAvailable?: boolean;
}

export interface ActivityEventInput {
  childId: string;
  category: ChildActivityCategory;
  action: string;
  title: string;
  detail?: string | null;
  appSlug?: string | null;
  metadata?: Record<string, unknown>;
  createdAt?: string;
}

export interface LiveActivityMergeOptions {
  childName?: string;
  activePlaySession?: ActivePlaySession | null;
  openWindows?: UnifiedWindowEntry[];
  screenSnapshotAvailable?: boolean;
}

interface InternalLiveState {
  live: ChildLiveActivity;
  lastHeartbeatMs: number;
  lastSwitchKey: string | null;
  lastSwitchLoggedMs: number;
}

interface ActivityLogRow {
  id: string;
  child_id: string;
  category: string;
  action: string;
  title: string;
  detail: string | null;
  app_slug: string | null;
  metadata_json: string | null;
  created_at: string;
}

function toIsoTimestamp(raw: unknown, fallbackMs: number): string {
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) {
      return new Date(parsed).toISOString();
    }
  }
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    // Drizzle `{ mode: 'timestamp' }` stores Unix seconds (< 1e12), whereas Date.now() stores ms
    const ms = raw < 1e12 ? raw * 1000 : raw;
    return new Date(ms).toISOString();
  }
  return new Date(fallbackMs).toISOString();
}

function startOfLocalDayIso(nowMs: number): string {
  const d = new Date(nowMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).toISOString();
}

function normalizeSurface(raw: unknown, fallback: ChildActiveSurface = 'desktop'): ChildActiveSurface {
  const parsed = ChildActiveSurfaceSchema.safeParse(raw);
  return parsed.success ? parsed.data : fallback;
}

function normalizeCategory(raw: unknown): ChildActivityCategory {
  const parsed = ChildActivityCategorySchema.safeParse(raw);
  return parsed.success ? parsed.data : 'system';
}

function safeJsonParseObject(raw: string | null): Record<string, unknown> | undefined {
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Ignore malformed metadata JSON
  }
  return undefined;
}

function rowToEntry(row: ActivityLogRow): ChildActivityLogEntry {
  const metadata = safeJsonParseObject(row.metadata_json);
  return ChildActivityLogEntrySchema.parse({
    id: row.id,
    childId: row.child_id,
    category: normalizeCategory(row.category),
    action: row.action,
    title: row.title,
    detail: row.detail ?? null,
    appSlug: row.app_slug ?? null,
    ...(metadata ? { metadata } : {}),
    createdAt: row.created_at,
  });
}

export interface ActivityTrackerOptions {
  sqlite: SqlDb;
  broadcastShellEvent?: (event: ShellWsEvent) => void;
  getChildName?: (childId: string) => string | undefined;
  now?: () => number;
}

export class ActivityTrackerService {
  private readonly sqlite: SqlDb;
  private readonly broadcastShellEvent?: (event: ShellWsEvent) => void;
  private readonly getChildName?: (childId: string) => string | undefined;
  private readonly nowFn: () => number;
  private readonly liveByChild = new Map<string, InternalLiveState>();
  private readonly backfilledChildren = new Set<string>();
  private readonly pruneStateByChild = new Map<string, { insertsSincePrune: number; lastPrunedMs: number }>();

  constructor(opts: ActivityTrackerOptions) {
    this.sqlite = opts.sqlite;
    this.broadcastShellEvent = opts.broadcastShellEvent;
    this.getChildName = opts.getChildName;
    this.nowFn = opts.now ?? (() => Date.now());
    ensureActivitySchema(this.sqlite);
  }

  recordHeartbeat(input: ActivityHeartbeatInput): ChildLiveActivity {
    const nowMs = this.nowFn();
    const childId = input.childId;
    const prev = this.liveByChild.get(childId);

    const surface = normalizeSurface(
      input.surface ?? input.activeSurface,
      input.activeGameTitle
        ? 'game'
        : input.activeWorksheetId
          ? 'worksheet'
          : input.activeAppSlug
            ? 'app'
            : 'desktop'
    );

    const activeAppSlug =
      typeof input.activeAppSlug === 'string' && input.activeAppSlug.trim()
        ? input.activeAppSlug.trim()
        : null;
    const activeAppTitle =
      typeof input.activeAppTitle === 'string' && input.activeAppTitle.trim()
        ? input.activeAppTitle.trim()
        : surface === 'desktop'
          ? 'Desktop'
          : surface === 'education_center'
            ? 'Education Center'
            : surface === 'profile_picker'
              ? 'Profile Picker'
              : activeAppSlug ?? 'Desktop';
    const activeDetail =
      typeof input.activeDetail === 'string' && input.activeDetail.trim()
        ? input.activeDetail.trim().slice(0, 240)
        : null;
    const activeWorksheetId =
      typeof input.activeWorksheetId === 'string' && input.activeWorksheetId.trim()
        ? input.activeWorksheetId.trim()
        : null;
    const activeWorksheetProgress =
      input.activeWorksheetProgress &&
      Number.isFinite(input.activeWorksheetProgress.filled) &&
      Number.isFinite(input.activeWorksheetProgress.total)
        ? {
            filled: Math.max(0, Math.floor(input.activeWorksheetProgress.filled)),
            total: Math.max(0, Math.floor(input.activeWorksheetProgress.total)),
          }
        : null;
    const activeGameTitle =
      typeof input.activeGameTitle === 'string' && input.activeGameTitle.trim()
        ? input.activeGameTitle.trim()
        : null;
    const playSessionRemainingSec =
      typeof input.playSessionRemainingSec === 'number' && Number.isFinite(input.playSessionRemainingSec)
        ? Math.max(0, Math.floor(input.playSessionRemainingSec))
        : null;
    const openWindowTitles = Array.isArray(input.openWindowTitles)
      ? input.openWindowTitles
          .map((t) => String(t ?? '').trim())
          .filter(Boolean)
          .slice(0, 20)
      : [];
    const openWindowsCount =
      typeof input.openWindowsCount === 'number' && Number.isFinite(input.openWindowsCount)
        ? Math.max(openWindowTitles.length, Math.floor(input.openWindowsCount))
        : openWindowTitles.length;
    const idleSeconds =
      typeof input.idleSeconds === 'number' && Number.isFinite(input.idleSeconds)
        ? Math.max(0, Math.floor(input.idleSeconds))
        : 0;

    const childName =
      input.childName?.trim() ||
      this.getChildName?.(childId) ||
      prev?.live.childName ||
      'Explorer';

    const live: ChildLiveActivity = ChildLiveActivitySchema.parse({
      childId,
      childName,
      online: true,
      activeSurface: surface,
      activeAppSlug,
      activeAppTitle,
      activeDetail,
      activeWorksheetId,
      activeWorksheetProgress,
      activeGameTitle,
      playSessionRemainingSec,
      openWindowsCount,
      openWindowTitles,
      lastHeartbeatAt: new Date(nowMs).toISOString(),
      idleSeconds,
      screenSnapshotAvailable: Boolean(input.screenSnapshotAvailable),
    });

    const prevSlug = prev?.live.activeAppSlug ?? null;
    const prevTitle = prev?.live.activeAppTitle ?? null;
    const prevSurface = prev?.live.activeSurface ?? null;
    const prevDetail = prev?.live.activeDetail ?? null;

    const isConcreteActivitySurface =
      surface === 'app' ||
      surface === 'game' ||
      surface === 'worksheet' ||
      surface === 'education_center';

    const appOrTitleChanged = activeAppSlug !== prevSlug || activeAppTitle !== prevTitle;
    const switchKey = isConcreteActivitySurface
      ? `${surface}::${activeAppSlug ?? ''}::${activeGameTitle ?? activeAppTitle}`
      : null;

    let lastSwitchKey = prev?.lastSwitchKey ?? null;
    let lastSwitchLoggedMs = prev?.lastSwitchLoggedMs ?? 0;

    this.liveByChild.set(childId, {
      live,
      lastHeartbeatMs: nowMs,
      lastSwitchKey,
      lastSwitchLoggedMs,
    });

    let loggedSwitch = false;
    if (isConcreteActivitySurface && appOrTitleChanged && switchKey) {
      const sameSwitchRecently =
        switchKey === lastSwitchKey && nowMs - lastSwitchLoggedMs < SWITCH_DEDUP_WINDOW_MS;
      if (!sameSwitchRecently) {
        const isGame = surface === 'game' || Boolean(activeGameTitle);
        const category: ChildActivityCategory = isGame
          ? 'game'
          : surface === 'worksheet'
            ? 'worksheet'
            : 'app';
        const displayName = activeGameTitle || activeAppTitle;
        const action = isGame
          ? 'playing_game'
          : surface === 'worksheet'
            ? 'opened_worksheet'
            : 'opened_app';
        const title = isGame ? `Playing ${displayName}` : `Opened ${displayName}`;

        lastSwitchKey = switchKey;
        lastSwitchLoggedMs = nowMs;
        this.liveByChild.set(childId, {
          live,
          lastHeartbeatMs: nowMs,
          lastSwitchKey,
          lastSwitchLoggedMs,
        });

        this.recordEvent({
          childId,
          category,
          action,
          title,
          detail: activeDetail,
          appSlug: activeAppSlug,
          metadata: {
            surface,
            ...(activeWorksheetId ? { worksheetId: activeWorksheetId } : {}),
          },
        });
        loggedSwitch = true;
      }
    }

    if (
      !loggedSwitch &&
      (appOrTitleChanged || surface !== prevSurface || activeDetail !== prevDetail)
    ) {
      this.broadcastShellEvent?.({
        type: 'CHILD_ACTIVITY_UPDATED',
        profileId: childId,
        activeAppSlug: live.activeAppSlug,
        activeAppTitle: live.activeAppTitle,
        activeDetail: live.activeDetail,
      });
    }

    return live;
  }

  recordEvent(input: ActivityEventInput): ChildActivityLogEntry {
    const nowMs = this.nowFn();
    const id = `act-${crypto.randomUUID().slice(0, 12)}`;
    const category = normalizeCategory(input.category);
    const action = String(input.action ?? 'event').trim().slice(0, 80) || 'event';
    const title = String(input.title ?? action).trim().slice(0, 180) || action;
    const detail =
      typeof input.detail === 'string' && input.detail.trim()
        ? input.detail.trim().slice(0, 400)
        : null;
    const appSlug =
      typeof input.appSlug === 'string' && input.appSlug.trim()
        ? input.appSlug.trim().slice(0, 80)
        : null;
    const createdAt = input.createdAt ?? new Date(nowMs).toISOString();
    const metadataJson =
      input.metadata && Object.keys(input.metadata).length > 0
        ? JSON.stringify(input.metadata).slice(0, 4000)
        : null;

    this.sqlite
      .prepare(
        `INSERT INTO child_activity_log
          (id, child_id, category, action, title, detail, app_slug, metadata_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, input.childId, category, action, title, detail, appSlug, metadataJson, createdAt);

    // Prevent backfill from re-running for a child that now has live events
    this.backfilledChildren.add(input.childId);

    const pruneState = this.pruneStateByChild.get(input.childId);
    if (
      !pruneState ||
      pruneState.insertsSincePrune + 1 >= PRUNE_EVERY_INSERTS ||
      nowMs - pruneState.lastPrunedMs >= PRUNE_INTERVAL_MS
    ) {
      this.pruneChildHistory(input.childId, nowMs);
      this.pruneStateByChild.set(input.childId, { insertsSincePrune: 0, lastPrunedMs: nowMs });
    } else {
      pruneState.insertsSincePrune += 1;
    }

    const entry = ChildActivityLogEntrySchema.parse({
      id,
      childId: input.childId,
      category,
      action,
      title,
      detail,
      appSlug,
      ...(input.metadata ? { metadata: input.metadata } : {}),
      createdAt,
    });

    const currentLive = this.liveByChild.get(input.childId)?.live;
    this.broadcastShellEvent?.({
      type: 'CHILD_ACTIVITY_UPDATED',
      profileId: input.childId,
      activeAppSlug: currentLive?.activeAppSlug ?? appSlug,
      activeAppTitle: currentLive?.activeAppTitle ?? title,
      activeDetail: currentLive?.activeDetail ?? detail,
      entryId: entry.id,
    });

    return entry;
  }

  private pruneChildHistory(childId: string, nowMs: number): void {
    try {
      const cutoffIso = new Date(nowMs - RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
      this.sqlite
        .prepare('DELETE FROM child_activity_log WHERE child_id = ? AND created_at < ?')
        .run(childId, cutoffIso);

      const countRow = this.sqlite
        .prepare('SELECT COUNT(*) AS cnt FROM child_activity_log WHERE child_id = ?')
        .get(childId) as { cnt?: number } | undefined;
      if (Number(countRow?.cnt ?? 0) > MAX_ENTRIES_PER_CHILD) {
        this.sqlite
          .prepare(
            `DELETE FROM child_activity_log
             WHERE child_id = ?
               AND id NOT IN (
                 SELECT id FROM child_activity_log
                 WHERE child_id = ?
                 ORDER BY created_at DESC, rowid DESC
                 LIMIT ?
               )`
          )
          .run(childId, childId, MAX_ENTRIES_PER_CHILD);
      }
    } catch {
      // Pruning is best-effort
    }
  }

  getLiveActivity(childId: string, opts: LiveActivityMergeOptions = {}): ChildLiveActivity {
    const nowMs = this.nowFn();
    const state = this.liveByChild.get(childId);
    const childName =
      opts.childName?.trim() ||
      this.getChildName?.(childId) ||
      state?.live.childName ||
      'Explorer';

    const openWindows = opts.openWindows ?? [];
    const swayWindowTitles = openWindows.map((w) => w.title).filter(Boolean);
    const focusedWindow = openWindows.find((w) => w.focused && !w.minimized) ?? null;

    const activePlay = opts.activePlaySession && !opts.activePlaySession.frozen
      ? opts.activePlaySession
      : null;
    const playRemainingFromSession = activePlay
      ? Math.max(0, Math.floor((activePlay.expiresAtMs - nowMs) / 1000))
      : null;

    if (!state) {
      const hasExternalSignal = Boolean(activePlay || focusedWindow);
      const surface: ChildActiveSurface = activePlay
        ? 'game'
        : focusedWindow
          ? 'app'
          : 'idle';
      return ChildLiveActivitySchema.parse({
        childId,
        childName,
        online: hasExternalSignal,
        activeSurface: surface,
        activeAppSlug: activePlay?.appSlug ?? focusedWindow?.slug ?? null,
        activeAppTitle: activePlay?.appTitle ?? focusedWindow?.title ?? 'Desktop',
        activeDetail: activePlay ? 'Active play session' : null,
        activeWorksheetId: null,
        activeWorksheetProgress: null,
        activeGameTitle: activePlay?.appTitle ?? null,
        playSessionRemainingSec: playRemainingFromSession,
        openWindowsCount: openWindows.length,
        openWindowTitles: swayWindowTitles,
        lastHeartbeatAt: new Date(nowMs).toISOString(),
        idleSeconds: 0,
        screenSnapshotAvailable: Boolean(opts.screenSnapshotAvailable),
      });
    }

    const elapsedMs = Math.max(0, nowMs - state.lastHeartbeatMs);
    const online = elapsedMs <= ONLINE_HEARTBEAT_TTL_MS;
    const mergedTitles = [
      ...new Set([...state.live.openWindowTitles, ...swayWindowTitles]),
    ].slice(0, 20);
    const mergedCount = Math.max(state.live.openWindowsCount, openWindows.length, mergedTitles.length);

    let activeSurface: ChildActiveSurface = online ? state.live.activeSurface : 'idle';
    let activeAppSlug = state.live.activeAppSlug;
    let activeAppTitle = state.live.activeAppTitle;
    let activeGameTitle = state.live.activeGameTitle;

    if (activePlay) {
      activeGameTitle = activeGameTitle ?? activePlay.appTitle;
      if (activeSurface === 'desktop' || activeSurface === 'idle') {
        activeSurface = 'game';
        activeAppSlug = activePlay.appSlug;
        activeAppTitle = activePlay.appTitle;
      }
    } else if (focusedWindow && (activeSurface === 'desktop' || !online)) {
      activeAppSlug = focusedWindow.slug;
      activeAppTitle = focusedWindow.title;
      if (online) activeSurface = 'app';
    }

    const idleSeconds = online
      ? state.live.idleSeconds
      : Math.max(state.live.idleSeconds, Math.floor(elapsedMs / 1000));

    return ChildLiveActivitySchema.parse({
      ...state.live,
      childName,
      online,
      activeSurface,
      activeAppSlug,
      activeAppTitle,
      activeGameTitle,
      playSessionRemainingSec:
        playRemainingFromSession !== null
          ? playRemainingFromSession
          : state.live.playSessionRemainingSec,
      openWindowsCount: mergedCount,
      openWindowTitles: mergedTitles,
      idleSeconds,
      screenSnapshotAvailable:
        opts.screenSnapshotAvailable !== undefined
          ? opts.screenSnapshotAvailable
          : state.live.screenSnapshotAvailable,
    });
  }

  /**
   * Counts kid print events within the rolling last hour for rate limiting.
   */
  countRecentEvents(childId: string, category: ChildActivityCategory, action: string, windowMs: number): number {
    const cutoffIso = new Date(this.nowFn() - windowMs).toISOString();
    const row = this.sqlite
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM child_activity_log
         WHERE child_id = ? AND category = ? AND action = ? AND created_at >= ?`
      )
      .get(childId, category, action, cutoffIso) as { cnt?: number } | undefined;
    return Number(row?.cnt ?? 0);
  }

  getActivityFeed(
    childId: string,
    opts: { category?: string; limit?: number; search?: string } = {}
  ): { entries: ChildActivityLogEntry[]; summary: ChildActivitySummary } {
    this.ensureBackfilledIfEmpty(childId);

    const limit = Math.max(1, Math.min(500, Math.floor(Number(opts.limit ?? 100) || 100)));
    const categoryParsed = opts.category
      ? ChildActivityCategorySchema.safeParse(opts.category)
      : null;
    const categoryFilter = categoryParsed?.success ? categoryParsed.data : null;
    const search = typeof opts.search === 'string' ? opts.search.trim().toLowerCase() : '';

    let rows: ActivityLogRow[];
    if (categoryFilter && search) {
      const like = `%${search}%`;
      rows = this.sqlite
        .prepare(
          `SELECT id, child_id, category, action, title, detail, app_slug, metadata_json, created_at
           FROM child_activity_log
           WHERE child_id = ? AND category = ?
             AND (LOWER(title) LIKE ? OR LOWER(COALESCE(detail, '')) LIKE ? OR LOWER(action) LIKE ? OR LOWER(COALESCE(app_slug, '')) LIKE ?)
           ORDER BY created_at DESC, rowid DESC
           LIMIT ?`
        )
        .all(childId, categoryFilter, like, like, like, like, limit) as ActivityLogRow[];
    } else if (categoryFilter) {
      rows = this.sqlite
        .prepare(
          `SELECT id, child_id, category, action, title, detail, app_slug, metadata_json, created_at
           FROM child_activity_log
           WHERE child_id = ? AND category = ?
           ORDER BY created_at DESC, rowid DESC
           LIMIT ?`
        )
        .all(childId, categoryFilter, limit) as ActivityLogRow[];
    } else if (search) {
      const like = `%${search}%`;
      rows = this.sqlite
        .prepare(
          `SELECT id, child_id, category, action, title, detail, app_slug, metadata_json, created_at
           FROM child_activity_log
           WHERE child_id = ?
             AND (LOWER(title) LIKE ? OR LOWER(COALESCE(detail, '')) LIKE ? OR LOWER(action) LIKE ? OR LOWER(COALESCE(app_slug, '')) LIKE ?)
           ORDER BY created_at DESC, rowid DESC
           LIMIT ?`
        )
        .all(childId, like, like, like, like, limit) as ActivityLogRow[];
    } else {
      rows = this.sqlite
        .prepare(
          `SELECT id, child_id, category, action, title, detail, app_slug, metadata_json, created_at
           FROM child_activity_log
           WHERE child_id = ?
           ORDER BY created_at DESC, rowid DESC
           LIMIT ?`
        )
        .all(childId, limit) as ActivityLogRow[];
    }

    const entries = rows.map(rowToEntry);
    const summary = this.computeTodaySummary(childId);

    return { entries, summary };
  }

  private computeTodaySummary(childId: string): ChildActivitySummary {
    const todayStartIso = startOfLocalDayIso(this.nowFn());
    const todayRows = this.sqlite
      .prepare(
        `SELECT category, action, title, app_slug
         FROM child_activity_log
         WHERE child_id = ? AND created_at >= ?
         ORDER BY created_at DESC`
      )
      .all(childId, todayStartIso) as Array<{
      category: string;
      action: string;
      title: string;
      app_slug: string | null;
    }>;

    const appsSet = new Set<string>();
    let worksheetsToday = 0;
    let compassPromptsToday = 0;
    let printsToday = 0;

    for (const r of todayRows) {
      if (r.app_slug) {
        appsSet.add(r.app_slug);
      } else if (r.category === 'app' || r.category === 'game') {
        const cleanTitle = r.title.replace(/^(?:Opened|Playing|Launched|Unlocked)\s+/i, '').trim();
        if (cleanTitle) appsSet.add(cleanTitle);
      }

      if (r.category === 'worksheet' || r.category === 'practice') {
        worksheetsToday += 1;
      }
      if (r.category === 'compass') {
        compassPromptsToday += 1;
      }
      if (r.category === 'print') {
        printsToday += 1;
      }
    }

    return ChildActivitySummarySchema.parse({
      totalToday: todayRows.length,
      appsUsedToday: [...appsSet],
      worksheetsToday,
      compassPromptsToday,
      printsToday,
    });
  }

  private ensureBackfilledIfEmpty(childId: string): void {
    if (this.backfilledChildren.has(childId)) return;
    this.backfilledChildren.add(childId);

    const existing = this.sqlite
      .prepare('SELECT COUNT(*) AS cnt FROM child_activity_log WHERE child_id = ?')
      .get(childId) as { cnt?: number } | undefined;
    if (Number(existing?.cnt ?? 0) > 0) return;

    const nowMs = this.nowFn();
    const insert = this.sqlite.prepare(
      `INSERT OR IGNORE INTO child_activity_log
        (id, child_id, category, action, title, detail, app_slug, metadata_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    // 1. Backfill recent worksheet attempts
    try {
      const attempts = this.sqlite
        .prepare(
          `SELECT a.attempt_id, a.worksheet_id, a.auto_gradable_count, a.correct_count, a.submitted_at,
                  w.title AS ws_title, w.subject AS ws_subject
           FROM worksheet_attempts a
           LEFT JOIN worksheets w ON w.id = a.worksheet_id
           WHERE a.child_id = ?
           ORDER BY a.submitted_at DESC
           LIMIT 40`
        )
        .all(childId) as Array<{
        attempt_id: string;
        worksheet_id: string;
        auto_gradable_count: number;
        correct_count: number;
        submitted_at: string;
        ws_title: string | null;
        ws_subject: string | null;
      }>;

      for (const a of attempts) {
        const wsTitle = a.ws_title || 'Worksheet';
        const detail =
          a.auto_gradable_count > 0
            ? `${a.correct_count}/${a.auto_gradable_count} auto-graded${a.ws_subject ? ` · ${a.ws_subject}` : ''}`
            : a.ws_subject
              ? `Subject: ${a.ws_subject}`
              : 'Submitted for review';
        insert.run(
          `bf-ws-${a.attempt_id}`,
          childId,
          'worksheet',
          'worksheet_submitted',
          `Submitted ${wsTitle}`,
          detail,
          'xplore-preview',
          JSON.stringify({ worksheetId: a.worksheet_id, attemptId: a.attempt_id, backfilled: true }),
          toIsoTimestamp(a.submitted_at, nowMs)
        );
      }
    } catch {
      // Table may not exist in lightweight DBs
    }

    // 2. Backfill kid practice daily ledger
    try {
      const practices = this.sqlite
        .prepare(
          `SELECT l.id, l.worksheet_id, l.grade_band, l.subject, l.skill_slug,
                  l.score_pct, l.bonus_coins_granted, l.created_at, w.title AS ws_title
           FROM kid_practice_daily_ledger l
           LEFT JOIN worksheets w ON w.id = l.worksheet_id
           WHERE l.child_id = ?
           ORDER BY l.created_at DESC
           LIMIT 40`
        )
        .all(childId) as Array<{
        id: string;
        worksheet_id: string;
        grade_band: string;
        subject: string;
        skill_slug: string;
        score_pct: number | null;
        bonus_coins_granted: number;
        created_at: string;
        ws_title: string | null;
      }>;

      for (const p of practices) {
        const label = p.ws_title || p.skill_slug;
        const scorePart = p.score_pct !== null && p.score_pct !== undefined ? ` · ${p.score_pct}%` : '';
        insert.run(
          `bf-prac-${p.id}`,
          childId,
          'practice',
          'practice_completed',
          `Practice: ${label}`,
          `Grade ${p.grade_band} ${p.subject}${scorePart}`,
          'education-center',
          JSON.stringify({ worksheetId: p.worksheet_id, skillSlug: p.skill_slug, backfilled: true }),
          toIsoTimestamp(p.created_at, nowMs)
        );
      }
    } catch {
      // Table may not exist in lightweight DBs
    }

    // 3. Backfill recent coin ledger entries
    try {
      const coins = this.sqlite
        .prepare(
          `SELECT id, delta, reason_type, app_slug, note, created_at
           FROM coin_ledger
           WHERE profile_id = ?
           ORDER BY created_at DESC, id DESC
           LIMIT 50`
        )
        .all(childId) as Array<{
        id: number;
        delta: number;
        reason_type: string;
        app_slug: string | null;
        note: string | null;
        created_at: number | string;
      }>;

      for (const c of coins) {
        const sign = c.delta >= 0 ? '+' : '';
        insert.run(
          `bf-coin-${c.id}`,
          childId,
          'coins',
          c.delta >= 0 ? 'coins_earned' : 'coins_spent',
          (c.note && c.note.trim()) || c.reason_type,
          `${sign}${c.delta} coins (${c.reason_type})`,
          c.app_slug ?? null,
          JSON.stringify({ delta: c.delta, reasonType: c.reason_type, backfilled: true }),
          toIsoTimestamp(c.created_at, nowMs)
        );
      }
    } catch {
      // Table may not exist in lightweight DBs
    }

    // 4. Backfill recent Compass / kid_tutor MCP audit calls
    try {
      const mcpRows = this.sqlite
        .prepare(
          `SELECT id, app_slug, tool_name, summary, created_at
           FROM mcp_audit_log
           WHERE profile_id = ? AND plane = 'kid_tutor'
           ORDER BY created_at DESC
           LIMIT 40`
        )
        .all(childId) as Array<{
        id: string;
        app_slug: string | null;
        tool_name: string;
        summary: string;
        created_at: number | string;
      }>;

      for (const m of mcpRows) {
        insert.run(
          `bf-mcp-${m.id}`,
          childId,
          'compass',
          m.tool_name,
          `Compass Tutor (${m.tool_name})`,
          m.summary.slice(0, 240),
          m.app_slug ?? 'ask-compass',
          JSON.stringify({ toolName: m.tool_name, backfilled: true }),
          toIsoTimestamp(m.created_at, nowMs)
        );
      }
    } catch {
      // Table may not exist in lightweight DBs
    }
  }
}
