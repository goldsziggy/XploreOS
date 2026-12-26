import crypto from 'node:crypto';
import {
  SUBJECTS,
  type ChecklistItemDraft,
  type ChecklistItemView,
  type ChecklistKind,
  type ChecklistStatus,
  type GuideCue,
  type HomeschoolLineId,
  type HomeschoolRecords,
  type Subject,
  type SubjectRollup,
  type WorkSubmissionView,
} from '@xploreos/shared';
import type { SqlDb } from './screen-time.js';
import { localDayKey } from './screen-time.js';

export const CHECKLIST_ITEM_MAX = 25;
export const CHECKLIST_DAILY_CAP = 60;
export const CHECKLIST_BONUS_MAX = 60;
const DAY_MS = 24 * 60 * 60 * 1000;
const SUBJECT_SET = new Set<string>(SUBJECTS);

export const LINE = {
  itemDone: 'homeschool-00',
  listDone: 'homeschool-01',
  approved: 'homeschool-02',
  sentBack: 'homeschool-03',
  holding: 'homeschool-04',
  claimed: 'homeschool-05',
  confirmed: 'homeschool-06',
} as const satisfies Record<string, HomeschoolLineId>;

export interface ChecklistPay {
  (
    profileId: string,
    coins: number,
    reason: 'CHECKLIST_ITEM' | 'CHECKLIST_BONUS',
    note: string,
    appSlug: string | null
  ): { awarded: number; balance: number | null };
}

export interface HomeschoolOptions {
  now?: number;
  pay?: ChecklistPay;
  appDailyCap?: (slug: string) => number | null;
}

interface DayBounds {
  day: string;
  start: number;
  end: number;
  weekday: number;
}

interface ItemRow {
  id: string;
  profile_id: string;
  day: string;
  template_id: string | null;
  sort_order: number;
  kind: string;
  title: string;
  subject: string;
  coins: number;
  app_slug: string | null;
  skill_id: string | null;
  target_minutes: number | null;
  target_count: number | null;
  tool: string | null;
  worksheet_id?: string | null;
  status: string;
  progress_minutes: number;
  progress_count: number;
  coins_awarded: number;
  submission_id: string | null;
  parent_note: string | null;
  sticker_id: string | null;
  announce: string | null;
  updated_at: number;
}

interface WorkRow {
  id: string;
  profile_id: string;
  day_item_id: string | null;
  day: string;
  tool: string;
  title: string;
  subject: string;
  folder: string | null;
  filename: string | null;
  body_text: string | null;
  status: string;
  parent_note: string | null;
  sticker_id: string | null;
  coins_awarded: number;
  announce: string | null;
  created_at: number;
  decided_at: number | null;
}

interface LedgerRow {
  delta: number;
  reason_type: string;
  app_slug: string | null;
  created_at: number;
}

export function ensureHomeschoolSchema(sqlite: SqlDb): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS checklist_template (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      weekday INTEGER NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      subject TEXT NOT NULL,
      coins INTEGER NOT NULL DEFAULT 0,
      app_slug TEXT,
      skill_id TEXT,
      target_minutes INTEGER,
      target_count INTEGER,
      tool TEXT
    );
    CREATE INDEX IF NOT EXISTS checklist_template_profile ON checklist_template(profile_id, weekday, sort_order);
    CREATE TABLE IF NOT EXISTS checklist_weekday_bonus (
      profile_id TEXT NOT NULL,
      weekday INTEGER NOT NULL,
      bonus_coins INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (profile_id, weekday)
    );
    CREATE TABLE IF NOT EXISTS checklist_day (
      profile_id TEXT NOT NULL,
      day TEXT NOT NULL,
      bonus_coins INTEGER NOT NULL DEFAULT 0,
      bonus_awarded INTEGER NOT NULL DEFAULT 0,
      bonus_done INTEGER NOT NULL DEFAULT 0,
      customized INTEGER NOT NULL DEFAULT 0,
      bonus_announce TEXT,
      PRIMARY KEY (profile_id, day)
    );
    CREATE TABLE IF NOT EXISTS checklist_day_item (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      day TEXT NOT NULL,
      template_id TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      subject TEXT NOT NULL,
      coins INTEGER NOT NULL DEFAULT 0,
      app_slug TEXT,
      skill_id TEXT,
      target_minutes INTEGER,
      target_count INTEGER,
      tool TEXT,
      worksheet_id TEXT,
      status TEXT NOT NULL DEFAULT 'open',
      progress_minutes REAL NOT NULL DEFAULT 0,
      progress_count INTEGER NOT NULL DEFAULT 0,
      coins_awarded INTEGER NOT NULL DEFAULT 0,
      submission_id TEXT,
      parent_note TEXT,
      sticker_id TEXT,
      announce TEXT,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS checklist_day_item_profile ON checklist_day_item(profile_id, day, sort_order);
    CREATE TABLE IF NOT EXISTS work_submission (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      day_item_id TEXT,
      day TEXT NOT NULL,
      tool TEXT NOT NULL,
      title TEXT NOT NULL,
      subject TEXT NOT NULL,
      folder TEXT,
      filename TEXT,
      body_text TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      parent_note TEXT,
      sticker_id TEXT,
      coins_awarded INTEGER NOT NULL DEFAULT 0,
      announce TEXT,
      created_at INTEGER NOT NULL,
      decided_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS work_submission_profile ON work_submission(profile_id, status, created_at);
    CREATE INDEX IF NOT EXISTS work_submission_profile_day ON work_submission(profile_id, day);
  `);

  // Safe idempotent column migration for existing databases
  try {
    const dayItemCols = sqlite.prepare('PRAGMA table_info(checklist_day_item)').all() as Array<{ name: string }>;
    if (!dayItemCols.some((c) => c.name === 'worksheet_id')) {
      sqlite.exec('ALTER TABLE checklist_day_item ADD COLUMN worksheet_id TEXT;');
    }
  } catch {
    // Ignore on read-only or ephemeral test states
  }
}

export function budgetChecklistCoins(input: {
  requested: number;
  earnedChecklistToday: number;
  earnedOnAppToday: number;
  appDailyCap: number | null;
  kind: 'item' | 'bonus';
}): { awarded: number; rateLimited: boolean } {
  const requestedInt = Math.max(0, Math.floor(Number.isFinite(input.requested) ? input.requested : 0));
  const hardMax = input.kind === 'item' ? CHECKLIST_ITEM_MAX : CHECKLIST_BONUS_MAX;
  const capped = Math.min(hardMax, requestedInt);
  const checklistRemaining = Math.max(0, CHECKLIST_DAILY_CAP - Math.max(0, input.earnedChecklistToday));
  const appRemaining =
    input.appDailyCap == null ? capped : Math.max(0, input.appDailyCap - Math.max(0, input.earnedOnAppToday));
  const awarded = Math.min(capped, checklistRemaining, appRemaining);
  return { awarded, rateLimited: requestedInt > 0 && awarded < requestedInt };
}

export function dayBounds(day: string): DayBounds | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const [year, month, date] = day.split('-').map((part) => Number(part));
  const start = new Date(year, month - 1, date).getTime();
  if (Number.isNaN(start)) return null;
  return { day, start, end: start + DAY_MS, weekday: new Date(start).getDay() };
}

export function todayBounds(now = Date.now()): DayBounds {
  const day = localDayKey(new Date(now));
  return dayBounds(day) ?? { day, start: now, end: now + DAY_MS, weekday: new Date(now).getDay() };
}

export function saveWeekdayTemplate(
  sqlite: SqlDb,
  profileId: string,
  weekday: number,
  bonusCoins: number,
  items: unknown
): { ok: true; weekday: number; bonusCoins: number; items: ChecklistItemDraft[] } | { ok: false; error: string } {
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) return { ok: false, error: 'Pick a weekday' };
  const cleaned = cleanDrafts(items);
  if (!cleaned.ok) return cleaned;
  const bonus = clampBonus(bonusCoins);
  const replace = sqlite.prepare(
    `INSERT INTO checklist_template
      (id, profile_id, weekday, sort_order, kind, title, subject, coins, app_slug, skill_id, target_minutes, target_count, tool)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  sqlite.prepare('DELETE FROM checklist_template WHERE profile_id = ? AND weekday = ?').run(profileId, weekday);
  cleaned.items.forEach((item, index) => {
    replace.run(
      item.id || crypto.randomUUID(),
      profileId,
      weekday,
      index,
      item.kind,
      item.title,
      item.subject,
      item.coins,
      item.appSlug ?? null,
      item.skillId ?? null,
      item.targetMinutes ?? null,
      item.targetCount ?? null,
      item.tool ?? null
    );
  });
  sqlite
    .prepare(
      `INSERT INTO checklist_weekday_bonus (profile_id, weekday, bonus_coins) VALUES (?, ?, ?)
       ON CONFLICT(profile_id, weekday) DO UPDATE SET bonus_coins = excluded.bonus_coins`
    )
    .run(profileId, weekday, bonus);
  // Invalidate any uncustomized, untouched materialized days for this weekday so the next read rebuilds from template
  const uncustomizedDays = sqlite
    .prepare('SELECT day FROM checklist_day WHERE profile_id = ? AND customized = 0')
    .all(profileId) as Array<{ day: string }>;
  for (const row of uncustomizedDays) {
    if (dayBounds(row.day)?.weekday !== weekday) continue;
    const existingItems = dayItems(sqlite, profileId, row.day);
    if (existingItems.every((it) => it.status === 'open')) {
      sqlite.prepare('DELETE FROM checklist_day_item WHERE profile_id = ? AND day = ?').run(profileId, row.day);
      sqlite.prepare('DELETE FROM checklist_day WHERE profile_id = ? AND day = ?').run(profileId, row.day);
    }
  }
  return { ok: true, weekday, bonusCoins: bonus, items: cleaned.items };
}

export function getWeekdayTemplate(sqlite: SqlDb, profileId: string): Array<{
  weekday: number;
  bonusCoins: number;
  items: ChecklistItemDraft[];
}> {
  const bonuses = new Map<number, number>();
  for (const row of sqlite.prepare('SELECT weekday, bonus_coins FROM checklist_weekday_bonus WHERE profile_id = ?').all(profileId) as Array<{
    weekday: number;
    bonus_coins: number;
  }>) {
    bonuses.set(row.weekday, row.bonus_coins);
  }
  const grouped = new Map<number, ChecklistItemDraft[]>();
  for (const row of sqlite
    .prepare('SELECT * FROM checklist_template WHERE profile_id = ? ORDER BY weekday, sort_order, title')
    .all(profileId) as Array<Record<string, unknown>>) {
    const weekday = Number(row.weekday);
    const list = grouped.get(weekday) ?? [];
    list.push(draftFromRow(row));
    grouped.set(weekday, list);
  }
  return Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    bonusCoins: bonuses.get(weekday) ?? 0,
    items: grouped.get(weekday) ?? [],
  }));
}

export function saveDayPlan(
  sqlite: SqlDb,
  profileId: string,
  day: string,
  bonusCoins: number,
  items: unknown,
  now = Date.now()
): { ok: true; day: string } | { ok: false; error: string } {
  const bounds = dayBounds(day);
  if (!bounds) return { ok: false, error: 'Pick a day' };
  const cleaned = cleanDrafts(items);
  if (!cleaned.ok) return cleaned;
  ensureDayRow(sqlite, profileId, bounds, clampBonus(bonusCoins), 1);
  sqlite.prepare('UPDATE checklist_day SET bonus_coins = ?, customized = 1 WHERE profile_id = ? AND day = ?').run(clampBonus(bonusCoins), profileId, day);
  const existing = dayItems(sqlite, profileId, day);
  const keep = new Set<string>();
  const upsert = sqlite.prepare(
    `INSERT INTO checklist_day_item
      (id, profile_id, day, template_id, sort_order, kind, title, subject, coins, app_slug, skill_id, target_minutes, target_count, tool, worksheet_id, status, progress_minutes, progress_count, coins_awarded, submission_id, parent_note, sticker_id, announce, updated_at)
     VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  cleaned.items.forEach((item, index) => {
    const prior = item.id ? existing.find((row) => row.id === item.id) : undefined;
    const id = prior?.id ?? crypto.randomUUID();
    keep.add(id);
    if (prior) {
      sqlite
        .prepare(
          `UPDATE checklist_day_item SET sort_order = ?, kind = ?, title = ?, subject = ?, coins = ?, app_slug = ?, skill_id = ?, target_minutes = ?, target_count = ?, tool = ?, worksheet_id = ?, updated_at = ?
           WHERE id = ? AND profile_id = ?`
        )
        .run(
          index,
          item.kind,
          item.title,
          item.subject,
          item.coins,
          item.appSlug ?? null,
          item.skillId ?? null,
          item.targetMinutes ?? null,
          item.targetCount ?? null,
          item.tool ?? null,
          item.worksheetId ?? prior.worksheet_id ?? null,
          now,
          id,
          profileId
        );
    } else {
      upsert.run(
        id,
        profileId,
        day,
        index,
        item.kind,
        item.title,
        item.subject,
        item.coins,
        item.appSlug ?? null,
        item.skillId ?? null,
        item.targetMinutes ?? null,
        item.targetCount ?? null,
        item.tool ?? null,
        item.worksheetId ?? null,
        'open',
        0,
        0,
        0,
        null,
        null,
        null,
        null,
        now
      );
    }
  });
  for (const row of existing) {
    if (!keep.has(row.id)) sqlite.prepare('DELETE FROM checklist_day_item WHERE id = ? AND profile_id = ?').run(row.id, profileId);
  }
  return { ok: true, day };
}

export function resetDayToTemplate(
  sqlite: SqlDb,
  profileId: string,
  day: string
): { ok: true } | { ok: false; error: string } {
  const bounds = dayBounds(day);
  if (!bounds) return { ok: false, error: 'Pick a day' };
  const items = dayItems(sqlite, profileId, day);
  if (items.some((item) => item.status !== 'open')) {
    return { ok: false, error: 'This day already has progress. Edit the items instead of resetting.' };
  }
  sqlite.prepare('DELETE FROM checklist_day_item WHERE profile_id = ? AND day = ?').run(profileId, day);
  sqlite.prepare('DELETE FROM checklist_day WHERE profile_id = ? AND day = ?').run(profileId, day);
  return { ok: true };
}

export interface ChecklistSnapshot {
  day: string;
  weekday: number;
  bonusCoins: number;
  bonusAwarded: boolean;
  customized: boolean;
  items: ChecklistItemView[];
  work: ReturnType<typeof toWork>[];
  cues: GuideCue[];
  guideId: string;
}

export function readTodayChecklistSummary(
  sqlite: SqlDb,
  profileId: string,
  now = Date.now()
): { done: number; total: number; guideId: string } {
  const bounds = todayBounds(now);
  materialize(sqlite, profileId, bounds, now);
  const items = dayItems(sqlite, profileId, bounds.day);
  const done = items.filter((item) => item.status === 'done' || item.status === 'approved').length;
  return {
    done,
    total: items.length,
    guideId: guideFor(sqlite, profileId),
  };
}

export function loadChecklist(sqlite: SqlDb, profileId: string, day: string | undefined, options: HomeschoolOptions = {}): ChecklistSnapshot | { ok: false; error: string } {
  const now = options.now ?? Date.now();
  const bounds = day ? dayBounds(day) : todayBounds(now);
  if (!bounds) return { ok: false, error: 'Pick a day' };
  materialize(sqlite, profileId, bounds, now);
  syncAppGoals(sqlite, profileId, bounds, options);
  const cues = takeAnnouncements(sqlite, profileId, bounds.day);
  const header = dayHeader(sqlite, profileId, bounds.day);
  return {
    day: bounds.day,
    weekday: bounds.weekday,
    bonusCoins: header?.bonus_coins ?? 0,
    bonusAwarded: Boolean(header?.bonus_done),
    customized: Boolean(header?.customized),
    items: dayItems(sqlite, profileId, bounds.day).map(toView),
    work: workForDay(sqlite, profileId, bounds.day).map(toWork),
    cues,
    guideId: guideFor(sqlite, profileId),
  };
}

export function claimOffline(
  sqlite: SqlDb,
  profileId: string,
  itemId: string,
  now = Date.now()
): { ok: true; cues: GuideCue[] } | { ok: false; error: string } {
  const item = itemById(sqlite, itemId);
  if (!item || item.profile_id !== profileId) return { ok: false, error: 'That checklist item is not on today\'s list' };
  if (item.kind !== 'offline') return { ok: false, error: 'Only an offline task can be marked done by the explorer' };
  if (item.status !== 'open' && item.status !== 'sent_back') return { ok: false, error: 'That task is already with a grown-up' };
  sqlite
    .prepare(`UPDATE checklist_day_item SET status = 'awaiting_parent', announce = ?, updated_at = ? WHERE id = ?`)
    .run(LINE.claimed, now, itemId);
  return { ok: true, cues: [{ lineId: LINE.claimed, itemId }] };
}

export function confirmOffline(
  sqlite: SqlDb,
  itemId: string,
  stickerId: string | null,
  options: HomeschoolOptions = {}
): { ok: true; cues: GuideCue[]; awarded: number } | { ok: false; error: string } {
  const now = options.now ?? Date.now();
  const item = itemById(sqlite, itemId);
  if (!item) return { ok: false, error: 'That task is not waiting' };
  if (item.kind !== 'offline' || item.status !== 'awaiting_parent') return { ok: false, error: 'That task is not waiting for a grown-up' };
  const sticker = cleanSticker(stickerId);
  const locked = sqlite
    .prepare(
      `UPDATE checklist_day_item SET status = 'done', sticker_id = ?, announce = ?, updated_at = ? WHERE id = ? AND status = 'awaiting_parent'`
    )
    .run(sticker, LINE.confirmed, now, itemId);
  if (locked.changes < 1) return { ok: false, error: 'That task is not waiting for a grown-up' };
  const awarded = payItem(sqlite, item, options, 'A grown-up checked an offline task');
  sqlite.prepare('UPDATE checklist_day_item SET coins_awarded = ? WHERE id = ?').run(awarded, itemId);
  if (sticker) grantSticker(sqlite, item.profile_id, sticker, now);
  const cues: GuideCue[] = [{ lineId: LINE.confirmed, itemId }];
  const bonus = maybeBonus(sqlite, item.profile_id, item.day, options);
  if (bonus.cue) cues.push(bonus.cue);
  return { ok: true, cues, awarded };
}

export function submitWork(
  sqlite: SqlDb,
  profileId: string,
  input: {
    itemId?: string | null;
    tool?: string | null;
    title?: string | null;
    subject?: string | null;
    folder?: string | null;
    filename?: string | null;
    bodyText?: string | null;
    day?: string | null;
  },
  now = Date.now()
): { ok: true; id: string; status: string; cues: GuideCue[] } | { ok: false; error: string } {
  const bounds = input.day ? dayBounds(input.day) : todayBounds(now);
  if (!bounds) return { ok: false, error: 'Pick a day' };
  materialize(sqlite, profileId, bounds, now);
  const tool = cleanSlug(input.tool) || 'story-writer';
  const title = cleanText(input.title, 80) || 'My work';
  const explicit = input.itemId ? itemById(sqlite, input.itemId) : undefined;
  const linked =
    explicit && explicit.profile_id === profileId && explicit.kind === 'turn_in' && (explicit.status === 'open' || explicit.status === 'sent_back')
      ? explicit
      : dayItems(sqlite, profileId, bounds.day).find(
          (item) =>
            item.kind === 'turn_in' &&
            (item.status === 'open' || item.status === 'sent_back') &&
            (item.tool === tool || item.app_slug === tool)
        );
  const subject = asSubject(input.subject) || (linked ? (linked.subject as Subject) : 'writing');
  const id = crypto.randomUUID();
  sqlite
    .prepare(
      `INSERT INTO work_submission
        (id, profile_id, day_item_id, day, tool, title, subject, folder, filename, body_text, status, announce, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
    )
    .run(
      id,
      profileId,
      linked?.id ?? null,
      linked?.day ?? bounds.day,
      tool,
      title,
      subject,
      cleanText(input.folder, 40) || null,
      cleanText(input.filename, 80) || null,
      cleanText(input.bodyText, 8000) || null,
      linked ? null : LINE.holding,
      now
    );
  const cues: GuideCue[] = [{ lineId: LINE.holding, itemId: linked?.id }];
  if (linked) {
    sqlite
      .prepare(
        `UPDATE checklist_day_item SET status = 'turned_in', submission_id = ?, parent_note = NULL, announce = ?, updated_at = ? WHERE id = ?`
      )
      .run(id, LINE.holding, now, linked.id);
  }
  return { ok: true, id, status: 'pending', cues };
}

export function listReview(sqlite: SqlDb, profileId?: string): {
  submissions: ReturnType<typeof toWork>[];
  offline: ChecklistItemView[];
} {
  const pending = (profileId
    ? sqlite.prepare(`SELECT * FROM work_submission WHERE status = 'pending' AND profile_id = ? ORDER BY created_at`).all(profileId)
    : sqlite.prepare(`SELECT * FROM work_submission WHERE status = 'pending' ORDER BY created_at`).all()
  ) as WorkRow[];
  const offline = (profileId
    ? sqlite.prepare(`SELECT * FROM checklist_day_item WHERE kind = 'offline' AND status = 'awaiting_parent' AND profile_id = ? ORDER BY updated_at`).all(profileId)
    : sqlite.prepare(`SELECT * FROM checklist_day_item WHERE kind = 'offline' AND status = 'awaiting_parent' ORDER BY updated_at`).all()
  ) as ItemRow[];
  return { submissions: pending.map(toWork), offline: offline.map(toView) };
}

export function getWork(sqlite: SqlDb, id: string): ReturnType<typeof toWork> | null {
  const row = sqlite.prepare('SELECT * FROM work_submission WHERE id = ?').get(id) as WorkRow | undefined;
  return row ? toWork(row) : null;
}

export function approveWork(
  sqlite: SqlDb,
  id: string,
  stickerId: string | null,
  options: HomeschoolOptions = {}
): { ok: true; awarded: number; cues: GuideCue[] } | { ok: false; error: string } {
  const now = options.now ?? Date.now();
  const row = sqlite.prepare('SELECT * FROM work_submission WHERE id = ?').get(id) as WorkRow | undefined;
  if (!row) return { ok: false, error: 'That work is not in the queue' };
  if (row.status === 'approved') return { ok: true, awarded: row.coins_awarded, cues: [] };
  if (row.status !== 'pending') return { ok: false, error: 'That work was already sent back' };
  const sticker = cleanSticker(stickerId);
  const locked = sqlite
    .prepare(`UPDATE work_submission SET status = 'approved', decided_at = ?, parent_note = NULL WHERE id = ? AND status = 'pending'`)
    .run(now, id);
  if (locked.changes < 1) return { ok: true, awarded: 0, cues: [] };
  const item = row.day_item_id ? itemById(sqlite, row.day_item_id) : undefined;
  const awarded = item && (item.status === 'turned_in' || item.status === 'open') ? payItem(sqlite, item, options, `Approved ${row.title}`) : 0;
  sqlite
    .prepare(`UPDATE work_submission SET sticker_id = ?, coins_awarded = ?, announce = ? WHERE id = ?`)
    .run(sticker, awarded, item ? null : LINE.approved, id);
  const cues: GuideCue[] = [{ lineId: LINE.approved, itemId: item?.id }];
  if (item) {
    sqlite
      .prepare(
        `UPDATE checklist_day_item SET status = 'approved', coins_awarded = ?, sticker_id = ?, announce = ?, parent_note = NULL, updated_at = ? WHERE id = ?`
      )
      .run(awarded, sticker, LINE.approved, now, item.id);
    const bonus = maybeBonus(sqlite, item.profile_id, item.day, options);
    if (bonus.cue) cues.push(bonus.cue);
  }
  if (sticker) grantSticker(sqlite, row.profile_id, sticker, now);
  return { ok: true, awarded, cues };
}

export function returnWork(
  sqlite: SqlDb,
  id: string,
  note: string,
  now = Date.now()
): { ok: true; cues: GuideCue[] } | { ok: false; error: string } {
  const text = cleanText(note, 280);
  if (!text) return { ok: false, error: 'Write a short note for the explorer' };
  const row = sqlite.prepare('SELECT * FROM work_submission WHERE id = ?').get(id) as WorkRow | undefined;
  if (!row || row.status !== 'pending') return { ok: false, error: 'That work is not waiting for review' };
  sqlite
    .prepare(`UPDATE work_submission SET status = 'sent_back', parent_note = ?, decided_at = ?, announce = ? WHERE id = ?`)
    .run(text, now, LINE.sentBack, id);
  if (row.day_item_id) {
    sqlite
      .prepare(
        `UPDATE checklist_day_item SET status = 'sent_back', parent_note = ?, announce = ?, updated_at = ? WHERE id = ? AND status = 'turned_in'`
      )
      .run(text, LINE.sentBack, now, row.day_item_id);
  }
  return { ok: true, cues: [{ lineId: LINE.sentBack, itemId: row.day_item_id ?? undefined, note: text }] };
}

export function buildRecords(
  sqlite: SqlDb,
  profileId: string,
  from: string,
  to: string,
  apps: Array<{ slug: string; title: string; subjects?: string[] | null }>
): HomeschoolRecords | { ok: false; error: string } {
  const start = dayBounds(from);
  const end = dayBounds(to);
  if (!start || !end || start.start > end.start) return { ok: false, error: 'Pick a start and end date' };
  const rangeEnd = end.end;
  const subjects = new Map<string, SubjectRollup>();
  const rollup = (subject: string) => {
    const key = subject || 'unspecified';
    const row = subjects.get(key) ?? { subject: key, minutes: 0, checklistItems: 0, gameRounds: 0, approvedWork: 0 };
    subjects.set(key, row);
    return row;
  };
  const appSubjects = new Map(apps.map((app) => [app.slug, (app.subjects ?? []).filter((subject) => SUBJECT_SET.has(subject))]));
  const sessions = safeAll<{ app_slug: string; active_minutes: number; started_at: number }>(
    sqlite,
    'SELECT app_slug, active_minutes, started_at FROM activity_sessions WHERE profile_id = ?',
    profileId
  );
  for (const session of sessions) {
    if (!inRange(session.started_at, start.start, rangeEnd)) continue;
    const tags = appSubjects.get(session.app_slug) ?? [];
    const share = tags.length > 0 ? session.active_minutes / tags.length : session.active_minutes;
    const targets = tags.length > 0 ? tags : ['unspecified'];
    for (const subject of targets) rollup(subject).minutes += share;
  }
  const events = safeAll<{ game_slug: string; payload_json: string; at: number; kind: string }>(
    sqlite,
    `SELECT game_slug, payload_json, at, kind FROM learning_event WHERE profile_id = ?`,
    profileId
  );
  for (const event of events) {
    if (event.kind !== 'round' || !inRange(event.at, start.start, rangeEnd)) continue;
    let payload: { subjects?: unknown; minutes?: unknown } = {};
    try {
      payload = JSON.parse(event.payload_json) as { subjects?: unknown; minutes?: unknown };
    } catch {
      payload = {};
    }
    const tags = Array.isArray(payload.subjects) ? payload.subjects.filter((subject): subject is string => typeof subject === 'string') : [];
    const used = tags.length > 0 ? tags : appSubjects.get(event.game_slug) ?? [];
    const targets = used.length > 0 ? used : ['unspecified'];
    for (const subject of targets) rollup(subject).gameRounds += 1;
    const hasSession = sessions.some((session) => session.app_slug === event.game_slug && inRange(session.started_at, start.start, rangeEnd));
    if (!hasSession && typeof payload.minutes === 'number' && payload.minutes > 0) {
      const share = payload.minutes / targets.length;
      for (const subject of targets) rollup(subject).minutes += share;
    }
  }
  const items = dayItems(sqlite, profileId).filter(
    (item) => (item.status === 'done' || item.status === 'approved') && item.day >= from && item.day <= to
  );
  for (const item of items) rollup(item.subject).checklistItems += 1;
  const approved = (sqlite.prepare(`SELECT * FROM work_submission WHERE profile_id = ? AND status = 'approved' ORDER BY decided_at`).all(profileId) as WorkRow[]).filter(
    (row) => row.day >= from && row.day <= to
  );
  for (const row of approved) rollup(row.subject).approvedWork += 1;
  const subjectRows = [...subjects.values()].sort((a, b) => a.subject.localeCompare(b.subject));
  const work = approved.map(toWork);
  return { profileId, from, to, subjects: subjectRows, approvedWork: work, csv: recordsCsv(profileId, from, to, subjectRows, items, events, sessions, work, start.start, rangeEnd) };
}

function recordsCsv(
  profileId: string,
  from: string,
  to: string,
  subjects: SubjectRollup[],
  items: ItemRow[],
  events: Array<{ game_slug: string; payload_json: string; at: number; kind: string }>,
  sessions: Array<{ app_slug: string; active_minutes: number; started_at: number }>,
  work: ReturnType<typeof toWork>[],
  startMs: number,
  endMs: number
): string {
  const lines = ['date,profile,kind,subject,title,minutes,coins,status'];
  for (const row of subjects) {
    lines.push([from, profileId, 'subject-total', row.subject, '', round1(row.minutes), '', `${row.checklistItems} items, ${row.gameRounds} rounds, ${row.approvedWork} approved`].map(csvCell).join(','));
  }
  for (const item of items) {
    lines.push([item.day, profileId, 'checklist', item.subject, item.title, round1(item.progress_minutes), item.coins_awarded, item.status].map(csvCell).join(','));
  }
  for (const event of events) {
    if (event.kind !== 'round' || !inRange(event.at, startMs, endMs)) continue;
    let payload: { subjects?: unknown } = {};
    try {
      payload = JSON.parse(event.payload_json) as { subjects?: unknown };
    } catch {
      payload = {};
    }
    const tags = Array.isArray(payload.subjects) ? payload.subjects.filter((subject) => typeof subject === 'string').join(' ') : '';
    lines.push([localDayKey(new Date(event.at > 10_000_000_000 ? event.at : event.at * 1000)), profileId, 'game-round', tags, event.game_slug, '', '', 'round'].map(csvCell).join(','));
  }
  for (const session of sessions) {
    if (!inRange(session.started_at, startMs, endMs)) continue;
    lines.push([localDayKey(new Date(session.started_at > 10_000_000_000 ? session.started_at : session.started_at * 1000)), profileId, 'app-time', '', session.app_slug, session.active_minutes, '', 'session'].map(csvCell).join(','));
  }
  for (const piece of work) {
    lines.push([piece.day, profileId, 'approved-work', piece.subject, piece.title, '', piece.coinsAwarded, piece.status].map(csvCell).join(','));
  }
  return `${lines.join('\n')}\n`;
}

function materialize(sqlite: SqlDb, profileId: string, bounds: DayBounds, now: number): void {
  const header = dayHeader(sqlite, profileId, bounds.day);
  if (header) return;
  const bonusRow = sqlite
    .prepare('SELECT bonus_coins FROM checklist_weekday_bonus WHERE profile_id = ? AND weekday = ?')
    .get(profileId, bounds.weekday) as { bonus_coins: number } | undefined;
  const templates = sqlite
    .prepare('SELECT * FROM checklist_template WHERE profile_id = ? AND weekday = ? ORDER BY sort_order, title')
    .all(profileId, bounds.weekday) as Array<Record<string, unknown>>;
  const insert = sqlite.prepare(
    `INSERT INTO checklist_day_item
      (id, profile_id, day, template_id, sort_order, kind, title, subject, coins, app_slug, skill_id, target_minutes, target_count, tool, status, progress_minutes, progress_count, coins_awarded, submission_id, parent_note, sticker_id, announce, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', 0, 0, 0, NULL, NULL, NULL, NULL, ?)`
  );
  sqlite.exec('SAVEPOINT xplore_materialize');
  try {
    ensureDayRow(sqlite, profileId, bounds, bonusRow?.bonus_coins ?? 0, 0);
    templates.forEach((row, index) => {
      insert.run(
        crypto.randomUUID(),
        profileId,
        bounds.day,
        row.id,
        index,
        row.kind,
        row.title,
        row.subject,
        row.coins,
        row.app_slug ?? null,
        row.skill_id ?? null,
        row.target_minutes ?? null,
        row.target_count ?? null,
        row.tool ?? null,
        now
      );
    });
    sqlite.exec('RELEASE SAVEPOINT xplore_materialize');
  } catch (err) {
    sqlite.exec('ROLLBACK TO SAVEPOINT xplore_materialize; RELEASE SAVEPOINT xplore_materialize');
    throw err;
  }
}

function syncAppGoals(sqlite: SqlDb, profileId: string, bounds: DayBounds, options: HomeschoolOptions): void {
  const now = options.now ?? Date.now();
  for (const item of dayItems(sqlite, profileId, bounds.day)) {
    if (item.kind !== 'app_goal' || item.status !== 'open') continue;
    const progress = measure(sqlite, profileId, bounds, item);
    const met = progress.minutes >= (item.target_minutes ?? 0) && progress.count >= (item.target_count ?? (item.target_minutes ? 0 : 1));
    if (!met) {
      if (progress.minutes !== item.progress_minutes || progress.count !== item.progress_count) {
        sqlite
          .prepare('UPDATE checklist_day_item SET progress_minutes = ?, progress_count = ?, updated_at = ? WHERE id = ?')
          .run(progress.minutes, progress.count, now, item.id);
      }
      continue;
    }
    const changed = sqlite
      .prepare(
        `UPDATE checklist_day_item SET status = 'done', progress_minutes = ?, progress_count = ?, announce = ?, updated_at = ?
         WHERE id = ? AND status = 'open'`
      )
      .run(progress.minutes, progress.count, LINE.itemDone, now, item.id);
    if (changed.changes < 1) continue;
    const awarded = payItem(sqlite, item, options, item.title);
    sqlite.prepare('UPDATE checklist_day_item SET coins_awarded = ? WHERE id = ?').run(awarded, item.id);
  }
  maybeBonus(sqlite, profileId, bounds.day, options);
}

function measure(
  sqlite: SqlDb,
  profileId: string,
  bounds: DayBounds,
  item: ItemRow
): { minutes: number; count: number } {
  let minutes = 0;
  let count = 0;
  let eventMinutes = 0;
  const startSec = Math.floor(bounds.start / 1000);
  const endSec = Math.floor(bounds.end / 1000);
  if (item.app_slug) {
    for (const session of safeAll<{ active_minutes: number; started_at: number }>(
      sqlite,
      `SELECT active_minutes, started_at FROM activity_sessions
       WHERE profile_id = ? AND app_slug = ?
         AND ((started_at >= ? AND started_at < ?) OR (started_at >= ? AND started_at < ?))`,
      profileId,
      item.app_slug,
      bounds.start,
      bounds.end,
      startSec,
      endSec
    )) {
      if (inRange(session.started_at, bounds.start, bounds.end)) minutes += Number(session.active_minutes) || 0;
    }
    for (const event of safeAll<{ payload_json: string; at: number; kind: string }>(
      sqlite,
      `SELECT payload_json, at, kind FROM learning_event
       WHERE profile_id = ? AND game_slug = ?
         AND ((at >= ? AND at < ?) OR (at >= ? AND at < ?))`,
      profileId,
      item.app_slug,
      bounds.start,
      bounds.end,
      startSec,
      endSec
    )) {
      if (!inRange(event.at, bounds.start, bounds.end)) continue;
      if (event.kind === 'round' && !item.skill_id) count += 1;
      try {
        const payload = JSON.parse(event.payload_json) as { minutes?: unknown };
        if (typeof payload.minutes === 'number') eventMinutes += payload.minutes;
      } catch {
        // Ignore a bad payload and keep the session minutes.
      }
    }
    if (minutes === 0) minutes = eventMinutes;
  }
  if (item.skill_id === 'verse' || item.skill_id === 'bible.verse') {
    count = safeAll<{ created_at: number }>(
      sqlite,
      `SELECT created_at FROM verse_recital
       WHERE profile_id = ?
         AND ((created_at >= ? AND created_at < ?) OR (created_at >= ? AND created_at < ?))`,
      profileId,
      bounds.start,
      bounds.end,
      startSec,
      endSec
    ).filter((row) => inRange(row.created_at, bounds.start, bounds.end)).length;
  } else if (item.skill_id) {
    count = safeAll<{ skill_id: string; at: number }>(
      sqlite,
      `SELECT skill_id, at FROM attempt_log
       WHERE profile_id = ?
         AND ((at >= ? AND at < ?) OR (at >= ? AND at < ?))`,
      profileId,
      bounds.start,
      bounds.end,
      startSec,
      endSec
    ).filter(
      (row) => inRange(row.at, bounds.start, bounds.end) && (row.skill_id === item.skill_id || row.skill_id.startsWith(`${item.skill_id}.`))
    ).length;
  }
  return { minutes: round1(minutes), count };
}

function maybeBonus(sqlite: SqlDb, profileId: string, day: string, options: HomeschoolOptions): { cue: GuideCue | null } {
  const header = dayHeader(sqlite, profileId, day);
  const items = dayItems(sqlite, profileId, day);
  if (!header || header.bonus_done || header.bonus_coins <= 0 || items.length === 0) return { cue: null };
  if (!items.every((item) => item.status === 'done' || item.status === 'approved')) return { cue: null };
  const marked = sqlite
    .prepare(`UPDATE checklist_day SET bonus_done = 1, bonus_announce = ? WHERE profile_id = ? AND day = ? AND bonus_done = 0`)
    .run(LINE.listDone, profileId, day);
  if (marked.changes < 1) return { cue: null };
  const earned = earnedToday(sqlite, profileId, dayBounds(day)!);
  const budget = budgetChecklistCoins({
    requested: header.bonus_coins,
    earnedChecklistToday: earned.checklist,
    earnedOnAppToday: 0,
    appDailyCap: null,
    kind: 'bonus',
  });
  let awarded = 0;
  if (budget.awarded > 0 && options.pay) {
    awarded = options.pay(profileId, budget.awarded, 'CHECKLIST_BONUS', 'Finished the whole list', null).awarded;
  }
  sqlite.prepare('UPDATE checklist_day SET bonus_awarded = ? WHERE profile_id = ? AND day = ?').run(awarded, profileId, day);
  return { cue: { lineId: LINE.listDone } };
}

function payItem(sqlite: SqlDb, item: ItemRow, options: HomeschoolOptions, note: string): number {
  if (item.coins <= 0) return 0;
  const earned = earnedToday(sqlite, item.profile_id, dayBounds(item.day)!);
  const appCap = item.app_slug && options.appDailyCap ? options.appDailyCap(item.app_slug) : item.app_slug ? CHECKLIST_DAILY_CAP : null;
  const budget = budgetChecklistCoins({
    requested: item.coins,
    earnedChecklistToday: earned.checklist,
    earnedOnAppToday: item.app_slug ? earned.byApp.get(item.app_slug) ?? 0 : 0,
    appDailyCap: appCap,
    kind: 'item',
  });
  if (budget.awarded <= 0 || !options.pay) return 0;
  return options.pay(item.profile_id, budget.awarded, 'CHECKLIST_ITEM', note, item.app_slug).awarded;
}

function earnedToday(sqlite: SqlDb, profileId: string, bounds: DayBounds): { checklist: number; byApp: Map<string, number> } {
  const checklistReasons = new Set(['CHECKLIST_ITEM', 'CHECKLIST_BONUS']);
  const byApp = new Map<string, number>();
  let checklist = 0;
  for (const row of safeAll<LedgerRow>(sqlite, 'SELECT delta, reason_type, app_slug, created_at FROM coin_ledger WHERE profile_id = ?', profileId)) {
    if (row.delta <= 0 || !inRange(row.created_at, bounds.start, bounds.end)) continue;
    if (row.app_slug) byApp.set(row.app_slug, (byApp.get(row.app_slug) ?? 0) + row.delta);
    if (checklistReasons.has(row.reason_type)) checklist += row.delta;
  }
  return { checklist, byApp };
}

function takeAnnouncements(sqlite: SqlDb, profileId: string, day: string): GuideCue[] {
  const cues: GuideCue[] = [];
  const header = dayHeader(sqlite, profileId, day);
  if (header?.bonus_announce) {
    cues.push({ lineId: header.bonus_announce as HomeschoolLineId });
    sqlite.prepare('UPDATE checklist_day SET bonus_announce = NULL WHERE profile_id = ? AND day = ?').run(profileId, day);
  }
  let hadItemAnnounce = false;
  for (const item of dayItems(sqlite, profileId, day)) {
    if (!item.announce) continue;
    hadItemAnnounce = true;
    cues.push({
      lineId: item.announce as HomeschoolLineId,
      itemId: item.id,
      note: item.announce === LINE.sentBack ? item.parent_note ?? undefined : undefined,
    });
  }
  if (hadItemAnnounce) {
    sqlite.prepare(`UPDATE checklist_day_item SET announce = NULL WHERE profile_id = ? AND day = ? AND announce IS NOT NULL`).run(profileId, day);
  }
  let hadWorkAnnounce = false;
  for (const row of workForDay(sqlite, profileId, day)) {
    if (!row.announce || row.day_item_id) continue;
    hadWorkAnnounce = true;
    cues.push({
      lineId: row.announce as HomeschoolLineId,
      note: row.announce === LINE.sentBack ? row.parent_note ?? undefined : undefined,
    });
  }
  if (hadWorkAnnounce) {
    sqlite.prepare(`UPDATE work_submission SET announce = NULL WHERE profile_id = ? AND day = ? AND announce IS NOT NULL AND day_item_id IS NULL`).run(profileId, day);
  }
  const seen = new Set<string>();
  return cues.filter((cue) => {
    const key = `${cue.lineId}:${cue.itemId ?? ''}:${cue.note ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function ensureDayRow(sqlite: SqlDb, profileId: string, bounds: DayBounds, bonus: number, customized: number): void {
  sqlite
    .prepare(
      `INSERT INTO checklist_day (profile_id, day, bonus_coins, bonus_awarded, customized)
       VALUES (?, ?, ?, 0, ?)
       ON CONFLICT(profile_id, day) DO NOTHING`
    )
    .run(profileId, bounds.day, bonus, customized);
}

function guideFor(sqlite: SqlDb, profileId: string): string {
  try {
    const row = sqlite.prepare('SELECT guide_id FROM child_learning WHERE profile_id = ?').get(profileId) as { guide_id?: string } | undefined;
    return row?.guide_id || 'tumble';
  } catch {
    return 'tumble';
  }
}

function dayHeader(sqlite: SqlDb, profileId: string, day: string): { bonus_coins: number; bonus_awarded: number; bonus_done: number; customized: number; bonus_announce: string | null } | undefined {
  return sqlite.prepare('SELECT bonus_coins, bonus_awarded, bonus_done, customized, bonus_announce FROM checklist_day WHERE profile_id = ? AND day = ?').get(profileId, day) as
    | { bonus_coins: number; bonus_awarded: number; bonus_done: number; customized: number; bonus_announce: string | null }
    | undefined;
}

function dayItems(sqlite: SqlDb, profileId: string, day?: string): ItemRow[] {
  if (day) return sqlite.prepare('SELECT * FROM checklist_day_item WHERE profile_id = ? AND day = ? ORDER BY sort_order, title').all(profileId, day) as ItemRow[];
  return sqlite.prepare('SELECT * FROM checklist_day_item WHERE profile_id = ? ORDER BY day, sort_order').all(profileId) as ItemRow[];
}

function itemById(sqlite: SqlDb, id: string): ItemRow | undefined {
  return sqlite.prepare('SELECT * FROM checklist_day_item WHERE id = ?').get(id) as ItemRow | undefined;
}

function workForDay(sqlite: SqlDb, profileId: string, day: string): WorkRow[] {
  return sqlite.prepare('SELECT * FROM work_submission WHERE profile_id = ? AND day = ? ORDER BY created_at').all(profileId, day) as WorkRow[];
}

function grantSticker(sqlite: SqlDb, profileId: string, stickerId: string, now: number): void {
  try {
    sqlite.prepare('INSERT OR IGNORE INTO sticker_earned (profile_id, sticker_id, at, source) VALUES (?, ?, ?, ?)').run(profileId, stickerId, now, 'checklist');
  } catch {
    // Sticker book is optional if the learning schema is not on this database.
  }
}

function toView(row: ItemRow): ChecklistItemView {
  return {
    id: row.id,
    kind: row.kind as ChecklistKind,
    title: row.title,
    subject: row.subject as Subject,
    coins: row.coins,
    appSlug: row.app_slug,
    skillId: row.skill_id,
    targetMinutes: row.target_minutes,
    targetCount: row.target_count,
    tool: row.tool,
    worksheetId: row.worksheet_id ?? null,
    status: row.status as ChecklistStatus,
    progressMinutes: row.progress_minutes,
    progressCount: row.progress_count,
    coinsAwarded: row.coins_awarded,
    parentNote: row.parent_note,
    stickerId: row.sticker_id,
    submissionId: row.submission_id,
  };
}

function toWork(row: WorkRow) {
  return {
    id: row.id,
    profileId: row.profile_id,
    dayItemId: row.day_item_id,
    day: row.day,
    tool: row.tool,
    title: row.title,
    subject: row.subject,
    folder: row.folder,
    filename: row.filename,
    bodyText: row.body_text,
    status: row.status as 'pending' | 'approved' | 'sent_back',
    parentNote: row.parent_note,
    stickerId: row.sticker_id,
    coinsAwarded: row.coins_awarded,
    createdAt: new Date(row.created_at).toISOString(),
    decidedAt: row.decided_at ? new Date(row.decided_at).toISOString() : null,
  };
}

function draftFromRow(row: Record<string, unknown>): ChecklistItemDraft {
  return {
    id: String(row.id),
    kind: row.kind as ChecklistKind,
    title: String(row.title),
    subject: row.subject as Subject,
    coins: Number(row.coins) || 0,
    appSlug: (row.app_slug as string | null) ?? null,
    skillId: (row.skill_id as string | null) ?? null,
    targetMinutes: (row.target_minutes as number | null) ?? null,
    targetCount: (row.target_count as number | null) ?? null,
    tool: (row.tool as string | null) ?? null,
  };
}

function cleanDrafts(items: unknown): { ok: true; items: ChecklistItemDraft[] } | { ok: false; error: string } {
  if (!Array.isArray(items)) return { ok: false, error: 'Add the checklist items' };
  if (items.length > 12) return { ok: false, error: 'A day can hold up to 12 items' };
  const cleaned: ChecklistItemDraft[] = [];
  for (const raw of items) {
    const item = cleanDraft(raw);
    if ('error' in item) return { ok: false, error: item.error };
    cleaned.push(item);
  }
  return { ok: true, items: cleaned };
}

function cleanDraft(raw: unknown): ChecklistItemDraft | { error: string } {
  if (!raw || typeof raw !== 'object') return { error: 'Each checklist item needs a title' };
  const row = raw as Record<string, unknown>;
  const kind = row.kind;
  if (kind !== 'app_goal' && kind !== 'turn_in' && kind !== 'offline') return { error: 'Unknown checklist item type' };
  const title = cleanText(row.title, 80);
  if (!title) return { error: 'Each checklist item needs a title' };
  const subject = asSubject(row.subject);
  if (!subject) return { error: 'Pick a subject for each item' };
  const coins = Math.min(CHECKLIST_ITEM_MAX, Math.max(0, Math.floor(Number(row.coins ?? 0))));
  const appSlug = cleanSlug(row.appSlug ?? row.app_slug);
  const skillId = cleanSkill(row.skillId ?? row.skill_id);
  const tool = cleanSlug(row.tool);
  const targetMinutes = positiveInt(row.targetMinutes ?? row.target_minutes, 180);
  const targetCount = positiveInt(row.targetCount ?? row.target_count, 20);
  if (kind === 'app_goal' && !appSlug && !skillId) return { error: 'An app goal needs an app or a skill' };
  if (kind === 'turn_in' && !tool) return { error: 'A turn-in item needs a tool' };
  return {
    id: typeof row.id === 'string' ? row.id : undefined,
    kind,
    title,
    subject,
    coins,
    appSlug: appSlug || null,
    skillId: skillId || null,
    targetMinutes,
    targetCount,
    tool: tool || null,
    worksheetId: typeof row.worksheetId === 'string' && row.worksheetId.trim()
      ? row.worksheetId.trim().slice(0, 80)
      : typeof row.worksheet_id === 'string' && row.worksheet_id.trim()
        ? row.worksheet_id.trim().slice(0, 80)
        : null,
  };
}

function asSubject(value: unknown): Subject | null {
  const subject = String(value ?? '');
  return SUBJECT_SET.has(subject) ? (subject as Subject) : null;
}

function cleanSlug(value: unknown): string {
  const slug = String(value ?? '').trim().toLowerCase();
  return /^[a-z0-9-]{1,48}$/.test(slug) ? slug : '';
}

function cleanSkill(value: unknown): string {
  const skill = String(value ?? '').trim().toLowerCase();
  return /^[a-z0-9.*-]{1,64}$/.test(skill) ? skill : '';
}

function cleanSticker(value: string | null): string | null {
  const sticker = String(value ?? '').trim().toLowerCase();
  return /^[a-z0-9.-]{1,64}$/.test(sticker) ? sticker : null;
}

function cleanText(value: unknown, max: number): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function positiveInt(value: unknown, max: number): number | null {
  const number = Math.floor(Number(value));
  if (!Number.isFinite(number) || number <= 0) return null;
  return Math.min(max, number);
}

function clampBonus(value: number): number {
  return Math.min(CHECKLIST_BONUS_MAX, Math.max(0, Math.floor(Number(value) || 0)));
}

function inRange(value: number, startMs: number, endMs: number): boolean {
  if (value >= startMs && value < endMs) return true;
  const startSec = Math.floor(startMs / 1000);
  const endSec = Math.floor(endMs / 1000);
  return value >= startSec && value < endSec && value < 10_000_000_000;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function csvCell(value: unknown): string {
  const text = String(value ?? '');
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function safeAll<T>(sqlite: SqlDb, sql: string, ...args: unknown[]): T[] {
  try {
    return sqlite.prepare(sql).all(...args) as T[];
  } catch {
    return [];
  }
}
