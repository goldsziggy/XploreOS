import type {
  ScreenTimeGrant,
  ScreenTimeGrantKind,
  ScreenTimeGrantSource,
  ScreenTimeStatus,
} from '@xploreos/shared';

/** Gaps longer than this are treated as sleep or an away Mac, not awake minutes. */
export const AWAKE_GAP_CAP_MS = 90_000;

export interface SqlStatement {
  all(...args: unknown[]): unknown[];
  get(...args: unknown[]): unknown;
  run(...args: unknown[]): { changes: number };
}

export interface SqlDb {
  exec(sql: string): void;
  prepare(sql: string): SqlStatement;
}

export function localDayKey(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function minutesOfDay(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((part) => Number(part));
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

/** Bedtime may cross midnight (the default 20:00–07:00 window does). */
export function isBedtime(now: Date, bedtimeStart: string, bedtimeEnd: string): boolean {
  const cur = now.getHours() * 60 + now.getMinutes();
  const start = minutesOfDay(bedtimeStart);
  const end = minutesOfDay(bedtimeEnd);
  if (start === end) return false;
  if (start < end) return cur >= start && cur < end;
  return cur >= start || cur < end;
}

/** Whole minutes from now until bedtime starts. Zero while bedtime is already active. */
export function minutesUntilBedtime(now: Date, bedtimeStart: string, bedtimeEnd: string): number {
  if (isBedtime(now, bedtimeStart, bedtimeEnd)) return 0;
  const cur = now.getHours() * 60 + now.getMinutes();
  const start = minutesOfDay(bedtimeStart);
  if (cur <= start) return start - cur;
  return 24 * 60 - cur + start;
}

export function remainingMinutes(limitMinutes: number, usedAwakeMinutes: number, extensionMinutes: number): number {
  return Math.max(0, limitMinutes + extensionMinutes - usedAwakeMinutes);
}

export function isTimeUp(bedtimeActive: boolean, remaining: number): boolean {
  return !bedtimeActive && remaining <= 0;
}

/**
 * Seconds of awake use between two presence pings.
 * The first ping only starts the clock. A gap past the cap (sleep) counts as zero.
 */
export function accrueAwakeSeconds(lastPingMs: number | null, nowMs: number, bedtimeActive: boolean): number {
  if (bedtimeActive || lastPingMs == null) return 0;
  const delta = nowMs - lastPingMs;
  if (delta <= 0 || delta > AWAKE_GAP_CAP_MS) return 0;
  return delta / 1000;
}

export function requestedMinutesForKind(
  kind: ScreenTimeGrantKind,
  now: Date,
  bedtimeStart: string,
  bedtimeEnd: string
): number {
  if (kind === 'plus_15') return 15;
  if (kind === 'plus_30') return 30;
  if (kind === 'plus_60') return 60;
  return minutesUntilBedtime(now, bedtimeStart, bedtimeEnd);
}

export interface ResolvedGrant {
  requestedMinutes: number;
  appliedMinutes: number;
  clamped: boolean;
}

/** Grants never run past bedtime. A +60 near bedtime shrinks to the minutes that are left. */
export function resolveGrant(
  kind: ScreenTimeGrantKind,
  now: Date,
  bedtimeStart: string,
  bedtimeEnd: string
): ResolvedGrant {
  const until = minutesUntilBedtime(now, bedtimeStart, bedtimeEnd);
  const requested = requestedMinutesForKind(kind, now, bedtimeStart, bedtimeEnd);
  const applied = Math.max(0, Math.min(requested, until));
  return {
    requestedMinutes: requested,
    appliedMinutes: applied,
    clamped: applied < requested,
  };
}

interface DayRow {
  used_awake_minutes: number;
}

interface GrantRow {
  id: number;
  profile_id: string;
  day: string;
  kind: ScreenTimeGrantKind;
  requested_minutes: number;
  applied_minutes: number;
  source: ScreenTimeGrantSource;
  created_at: number;
}

interface ProfileLimitRow {
  daily_limit_minutes: number;
}

interface MemoryAccrual {
  lastPingMs: number | null;
  remainderSec: number;
}

export class ScreenTimeStore {
  private readonly memory = new Map<string, MemoryAccrual>();

  constructor(private readonly sqlite: SqlDb) {}

  ensureSchema(): void {
    this.sqlite.exec(`
      CREATE TABLE IF NOT EXISTS screen_time_days (
        profile_id TEXT NOT NULL,
        day TEXT NOT NULL,
        used_awake_minutes INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (profile_id, day)
      );
      CREATE TABLE IF NOT EXISTS screen_time_grants (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        profile_id TEXT NOT NULL,
        day TEXT NOT NULL,
        kind TEXT NOT NULL,
        requested_minutes INTEGER NOT NULL,
        applied_minutes INTEGER NOT NULL,
        source TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_screen_time_grants_profile_day
        ON screen_time_grants(profile_id, day);
    `);
  }

  status(
    profileId: string,
    bedtimeStart: string,
    bedtimeEnd: string,
    now = new Date(),
    overrides?: { freeExploreMode?: boolean; bedtimeOverrideUntilMs?: number }
  ): ScreenTimeStatus {
    const day = localDayKey(now);
    const limit = this.limitFor(profileId);
    const used = this.usedFor(profileId, day);
    const grants = this.grantsFor(profileId, day);
    const extensionMinutes = grants.reduce((sum, grant) => sum + grant.appliedMinutes, 0);
    const bedtimeOverridden = Boolean(
      overrides?.bedtimeOverrideUntilMs && overrides.bedtimeOverrideUntilMs > now.getTime()
    );
    const rawBedtime = isBedtime(now, bedtimeStart, bedtimeEnd);
    const bedtimeActive = bedtimeOverridden ? false : rawBedtime;
    const remaining = remainingMinutes(limit, used, extensionMinutes);
    const timeUp = overrides?.freeExploreMode ? false : isTimeUp(bedtimeActive, remaining);
    return {
      profileId,
      limitMinutes: limit,
      usedAwakeMinutes: used,
      extensionMinutes,
      remainingMinutes: remaining,
      bedtimeActive,
      timeUp,
      bedtimeStart,
      bedtimeEnd,
      grants,
    };
  }

  /**
   * Record a shell presence ping. Hidden or bedtime pings do not add minutes.
   * A long gap (the Mac was asleep) is dropped so only awake time counts.
   */
  ping(
    profileId: string,
    visible: boolean,
    bedtimeStart: string,
    bedtimeEnd: string,
    now = new Date(),
    overrides?: { freeExploreMode?: boolean; bedtimeOverrideUntilMs?: number }
  ): ScreenTimeStatus {
    const bedtimeOverridden = Boolean(
      overrides?.bedtimeOverrideUntilMs && overrides.bedtimeOverrideUntilMs > now.getTime()
    );
    const bedtimeActive = bedtimeOverridden ? false : isBedtime(now, bedtimeStart, bedtimeEnd);
    const current = this.status(profileId, bedtimeStart, bedtimeEnd, now, overrides);
    const state = this.memory.get(profileId) ?? { lastPingMs: null, remainderSec: 0 };
    const nowMs = now.getTime();
    let addedMinutes = false;
    if (visible && !bedtimeActive && !overrides?.freeExploreMode && !current.timeUp && current.remainingMinutes > 0) {
      state.remainderSec += accrueAwakeSeconds(state.lastPingMs, nowMs, false);
      const whole = Math.floor(state.remainderSec / 60);
      if (whole > 0) {
        const cappedWhole = Math.min(whole, current.remainingMinutes);
        if (cappedWhole > 0) {
          this.addUsedMinutes(profileId, localDayKey(now), cappedWhole);
          addedMinutes = true;
        }
        state.remainderSec = cappedWhole < whole ? 0 : state.remainderSec - whole * 60;
      }
      state.lastPingMs = nowMs;
    } else {
      state.lastPingMs = null;
      state.remainderSec = 0;
    }
    this.memory.set(profileId, state);
    return addedMinutes ? this.status(profileId, bedtimeStart, bedtimeEnd, now, overrides) : current;
  }

  /** Parent master override: unconditionally grant bonus minutes even during bedtime or when clamped. */
  grantOverride(input: {
    profileId: string;
    minutes: number;
    source: ScreenTimeGrantSource;
    bedtimeStart: string;
    bedtimeEnd: string;
    now?: Date;
    overrides?: { freeExploreMode?: boolean; bedtimeOverrideUntilMs?: number };
  }): ScreenTimeStatus {
    const now = input.now ?? new Date();
    const safeMinutes = Math.max(5, Math.min(480, Math.floor(input.minutes)));
    const day = localDayKey(now);
    const current = this.status(input.profileId, input.bedtimeStart, input.bedtimeEnd, now, input.overrides);
    // Ensure remaining becomes at least safeMinutes even if usedAwakeMinutes exceeded limit
    const deficit = Math.max(0, current.usedAwakeMinutes - (current.limitMinutes + current.extensionMinutes));
    const applied = safeMinutes + deficit;
    const kind: ScreenTimeGrantKind =
      safeMinutes <= 15 ? 'plus_15' : safeMinutes <= 30 ? 'plus_30' : 'plus_60';
    this.sqlite
      .prepare(
        `INSERT INTO screen_time_grants
          (profile_id, day, kind, requested_minutes, applied_minutes, source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.profileId,
        day,
        kind,
        safeMinutes,
        applied,
        input.source,
        Math.floor(now.getTime() / 1000)
      );
    this.memory.delete(input.profileId);
    return this.status(input.profileId, input.bedtimeStart, input.bedtimeEnd, now, input.overrides);
  }

  grant(input: {
    profileId: string;
    kind: ScreenTimeGrantKind;
    source: ScreenTimeGrantSource;
    bedtimeStart: string;
    bedtimeEnd: string;
    now?: Date;
    overrides?: { freeExploreMode?: boolean; bedtimeOverrideUntilMs?: number };
  }): { ok: true; status: ScreenTimeStatus; clamped: boolean } | { ok: false; error: string; status: ScreenTimeStatus } {
    const now = input.now ?? new Date();
    const current = this.status(input.profileId, input.bedtimeStart, input.bedtimeEnd, now, input.overrides);
    if (current.bedtimeActive) {
      return { ok: false, error: 'Bedtime has started. Extra minutes wait until tomorrow.', status: current };
    }
    const bedtimeOverridden = Boolean(
      input.overrides?.bedtimeOverrideUntilMs && input.overrides.bedtimeOverrideUntilMs > now.getTime()
    );
    let resolved = resolveGrant(input.kind, now, input.bedtimeStart, input.bedtimeEnd);
    if (bedtimeOverridden && resolved.appliedMinutes <= 0) {
      const overrideLeft = Math.max(
        1,
        Math.ceil(((input.overrides?.bedtimeOverrideUntilMs ?? now.getTime()) - now.getTime()) / 60_000)
      );
      const requested =
        input.kind === 'plus_15'
          ? 15
          : input.kind === 'plus_30'
            ? 30
            : input.kind === 'plus_60'
              ? 60
              : overrideLeft;
      const applied = Math.min(requested, overrideLeft);
      resolved = { requestedMinutes: requested, appliedMinutes: applied, clamped: applied < requested };
    }
    if (resolved.appliedMinutes <= 0) {
      return { ok: false, error: 'There is no awake time left before bedtime.', status: current };
    }
    // Clear any historical deficit if usedAwakeMinutes previously exceeded limit + extensions
    // while sitting on the TimeUpOverlay so granting +15m ALWAYS yields >= 15m remaining!
    const deficit = Math.max(0, current.usedAwakeMinutes - (current.limitMinutes + current.extensionMinutes));
    const appliedWithDeficit = resolved.appliedMinutes + deficit;
    const day = localDayKey(now);
    this.sqlite
      .prepare(
        `INSERT INTO screen_time_grants
          (profile_id, day, kind, requested_minutes, applied_minutes, source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.profileId,
        day,
        input.kind,
        resolved.requestedMinutes,
        appliedWithDeficit,
        input.source,
        Math.floor(now.getTime() / 1000)
      );
    this.memory.delete(input.profileId);
    return {
      ok: true,
      clamped: resolved.clamped,
      status: this.status(input.profileId, input.bedtimeStart, input.bedtimeEnd, now, input.overrides),
    };
  }

  private limitFor(profileId: string): number {
    const row = this.sqlite
      .prepare('SELECT daily_limit_minutes FROM profiles WHERE id = ? AND kind = ?')
      .get(profileId, 'child') as ProfileLimitRow | undefined;
    const limit = Number(row?.daily_limit_minutes ?? 90);
    if (!Number.isFinite(limit)) return 90;
    return Math.max(10, Math.min(480, Math.floor(limit)));
  }

  private usedFor(profileId: string, day: string): number {
    const row = this.sqlite
      .prepare('SELECT used_awake_minutes FROM screen_time_days WHERE profile_id = ? AND day = ?')
      .get(profileId, day) as DayRow | undefined;
    return Math.max(0, Number(row?.used_awake_minutes ?? 0));
  }

  private addUsedMinutes(profileId: string, day: string, minutes: number): void {
    this.sqlite
      .prepare(
        `INSERT INTO screen_time_days (profile_id, day, used_awake_minutes)
         VALUES (?, ?, ?)
         ON CONFLICT(profile_id, day) DO UPDATE SET
           used_awake_minutes = used_awake_minutes + excluded.used_awake_minutes`
      )
      .run(profileId, day, minutes);
  }

  private grantsFor(profileId: string, day: string): ScreenTimeGrant[] {
    const rows = this.sqlite
      .prepare(
        `SELECT id, profile_id, day, kind, requested_minutes, applied_minutes, source, created_at
         FROM screen_time_grants
         WHERE profile_id = ? AND day = ?
         ORDER BY id ASC`
      )
      .all(profileId, day) as GrantRow[];
    return rows.map((row) => ({
      id: row.id,
      profileId: row.profile_id,
      day: row.day,
      kind: row.kind,
      requestedMinutes: row.requested_minutes,
      appliedMinutes: row.applied_minutes,
      source: row.source,
      createdAt: new Date(row.created_at * 1000).toISOString(),
    }));
  }
}
