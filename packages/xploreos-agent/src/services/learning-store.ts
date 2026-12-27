import crypto from 'node:crypto';
import {
  GRADE_PACKS,
  GUIDE_IDS,
  SUBJECTS,
  TYPING_STAGES,
  type AssignedVerse,
  type GradePack,
  type GuideId,
  type KidGameContext,
  type RecitalRecord,
  type Subject,
  type TypingStageId,
  type VerseRecord,
  type WpmMode,
} from '@xploreos/shared';
import type { SqlDb } from './screen-time.js';
import {
  coinsForRound,
  currentStage,
  dayKey,
  isTypingStage,
  median,
  nextMastery,
  nextStepText,
  offerEasierFromBatch,
  reviewDueAt,
  rollupCutoff,
  stageGate,
  starsForAccuracy,
  subjectOfSkill,
  type AttemptPoint,
  type MasteryLevel,
} from './skills.js';

const SAVE_CAP = 64 * 1024;
const STAGES = new Set<string>(TYPING_STAGES);

const STAGE_STICKERS: Record<string, string> = {
  K0: 'typing.key.letter',
  K1: 'typing.key.home',
  W1: 'typing.word.cvc',
  W4: 'typing.sentence',
  W5: 'typing.copy.verse',
  S1: 'typing.short.edit',
};

export interface StoredAttempt {
  skillId: string;
  itemId: string;
  correct: boolean;
  firstTry: boolean;
  hints: number;
  ms: number;
  at: number;
  extra?: { key?: string; expected?: string };
}

export interface ResultsInput {
  game?: unknown;
  roundId?: unknown;
  stageId?: unknown;
  profileId?: unknown;
  attempts?: unknown;
}

export interface PayResult {
  awarded: number;
  balance: number;
  rateLimited: boolean;
}

export interface ResultsOutput {
  ok: true;
  deduplicated: boolean;
  mashed: boolean;
  stars: 1 | 2 | 3;
  awards: Array<{ coins: number; label: string }>;
  levelUps: string[];
  stickers: string[];
  offerEasier: boolean;
  weakKeys: string[];
  stage: { id: string; passed: boolean; gate: string; nextStep: string };
  awarded: number;
  balance: number | null;
}

export function ensureLearningSchema(sqlite: SqlDb): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS skill_progress (
      profile_id TEXT NOT NULL,
      skill_id TEXT NOT NULL,
      level INTEGER NOT NULL DEFAULT 0,
      attempts INTEGER NOT NULL DEFAULT 0,
      correct INTEGER NOT NULL DEFAULT 0,
      streak INTEGER NOT NULL DEFAULT 0,
      median_ms INTEGER NOT NULL DEFAULT 0,
      last_seen INTEGER NOT NULL DEFAULT 0,
      due_at INTEGER NOT NULL DEFAULT 0,
      awarded_level INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (profile_id, skill_id)
    );
    CREATE TABLE IF NOT EXISTS attempt_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      profile_id TEXT NOT NULL,
      game_slug TEXT NOT NULL,
      skill_id TEXT NOT NULL,
      item_id TEXT NOT NULL,
      correct INTEGER NOT NULL,
      first_try INTEGER NOT NULL,
      hints INTEGER NOT NULL DEFAULT 0,
      ms INTEGER NOT NULL,
      at INTEGER NOT NULL,
      extra_json TEXT
    );
    CREATE INDEX IF NOT EXISTS attempt_log_profile_at ON attempt_log(profile_id, at);
    CREATE INDEX IF NOT EXISTS attempt_log_skill ON attempt_log(profile_id, skill_id, id);
    CREATE INDEX IF NOT EXISTS idx_attempt_log_profile_game ON attempt_log(profile_id, game_slug);
    CREATE TABLE IF NOT EXISTS skill_daily (
      profile_id TEXT NOT NULL,
      skill_id TEXT NOT NULL,
      day TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      correct INTEGER NOT NULL DEFAULT 0,
      minutes REAL NOT NULL DEFAULT 0,
      PRIMARY KEY (profile_id, skill_id, day)
    );
    CREATE TABLE IF NOT EXISTS game_save (
      profile_id TEXT NOT NULL,
      game_slug TEXT NOT NULL,
      key TEXT NOT NULL,
      json TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (profile_id, game_slug, key)
    );
    CREATE TABLE IF NOT EXISTS sticker_earned (
      profile_id TEXT NOT NULL,
      sticker_id TEXT NOT NULL,
      at INTEGER NOT NULL,
      source TEXT NOT NULL,
      PRIMARY KEY (profile_id, sticker_id)
    );
    CREATE TABLE IF NOT EXISTS child_grade (
      profile_id TEXT NOT NULL,
      subject TEXT NOT NULL,
      grade TEXT NOT NULL,
      PRIMARY KEY (profile_id, subject)
    );
    CREATE TABLE IF NOT EXISTS typing_key_stats (
      profile_id TEXT NOT NULL,
      key TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      errors INTEGER NOT NULL DEFAULT 0,
      median_ms INTEGER NOT NULL DEFAULT 0,
      recent_ms_json TEXT NOT NULL DEFAULT '[]',
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (profile_id, key)
    );
    CREATE TABLE IF NOT EXISTS verse (
      id TEXT PRIMARY KEY,
      reference TEXT NOT NULL,
      translation_label TEXT NOT NULL DEFAULT '',
      text TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS verse_assign (
      profile_id TEXT NOT NULL,
      verse_id TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (profile_id, verse_id)
    );
    CREATE TABLE IF NOT EXISTS verse_recital (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      verse_id TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      decided_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_verse_recital_profile_created ON verse_recital(profile_id, created_at);
    CREATE TABLE IF NOT EXISTS stage_round (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      profile_id TEXT NOT NULL,
      stage_id TEXT NOT NULL,
      accuracy REAL NOT NULL,
      day TEXT NOT NULL,
      stars INTEGER NOT NULL,
      at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS stage_passed (
      profile_id TEXT NOT NULL,
      stage_id TEXT NOT NULL,
      at INTEGER NOT NULL,
      PRIMARY KEY (profile_id, stage_id)
    );
    CREATE TABLE IF NOT EXISTS child_learning (
      profile_id TEXT PRIMARY KEY,
      guide_id TEXT NOT NULL DEFAULT 'tumble',
      show_wpm TEXT NOT NULL DEFAULT 'off',
      start_stage TEXT NOT NULL DEFAULT 'K0',
      reduced_motion INTEGER NOT NULL DEFAULT 0,
      read_aloud INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS learning_event (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      profile_id TEXT NOT NULL,
      game_slug TEXT NOT NULL,
      kind TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_learning_event_profile_slug_at ON learning_event(profile_id, game_slug, at);
    CREATE TABLE IF NOT EXISTS round_seen (
      profile_id TEXT NOT NULL,
      round_id TEXT NOT NULL,
      at INTEGER NOT NULL,
      PRIMARY KEY (profile_id, round_id)
    );
    CREATE TABLE IF NOT EXISTS three_star_bonus (
      profile_id TEXT NOT NULL,
      level_key TEXT NOT NULL,
      day TEXT NOT NULL,
      PRIMARY KEY (profile_id, level_key, day)
    );
  `);
}

function cleanSlug(value: unknown): string {
  const slug = String(value ?? '').trim();
  return /^[a-z0-9-]{1,48}$/.test(slug) ? slug : '';
}

function cleanText(value: unknown, max: number): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function asGuide(value: unknown): GuideId {
  return (GUIDE_IDS as readonly string[]).includes(String(value)) ? (String(value) as GuideId) : 'tumble';
}

function asWpm(value: unknown): WpmMode {
  return value === 'best' || value === 'live' || value === 'off' ? value : 'off';
}

function asGrade(value: unknown): GradePack {
  return value === '1' || value === '2' || value === 'K' ? value : 'K';
}

function asStage(value: unknown): TypingStageId {
  return isTypingStage(String(value ?? '')) ? (String(value) as TypingStageId) : 'K0';
}

interface LearningRow {
  guide_id: string;
  show_wpm: string;
  start_stage: string;
  reduced_motion: number;
  read_aloud: number;
}

function readLearning(sqlite: SqlDb, profileId: string): LearningRow {
  const row = sqlite.prepare('SELECT * FROM child_learning WHERE profile_id = ?').get(profileId) as LearningRow | undefined;
  return (
    row ?? {
      guide_id: 'tumble',
      show_wpm: 'off',
      start_stage: 'K0',
      reduced_motion: 0,
      read_aloud: 1,
    }
  );
}

export function getGrades(sqlite: SqlDb, profileId: string): Record<Subject, GradePack> {
  const rows = sqlite.prepare('SELECT subject, grade FROM child_grade WHERE profile_id = ?').all(profileId) as Array<{
    subject: string;
    grade: string;
  }>;
  const grades = Object.fromEntries(SUBJECTS.map((subject) => [subject, 'K'])) as Record<Subject, GradePack>;
  for (const row of rows) {
    if ((SUBJECTS as readonly string[]).includes(row.subject)) {
      grades[row.subject as Subject] = asGrade(row.grade);
    }
  }
  return grades;
}

export function setGrades(sqlite: SqlDb, profileId: string, input: Record<string, unknown>): Record<Subject, GradePack> {
  const update = sqlite.prepare(
    `INSERT INTO child_grade (profile_id, subject, grade) VALUES (?, ?, ?)
     ON CONFLICT(profile_id, subject) DO UPDATE SET grade = excluded.grade`
  );
  for (const subject of SUBJECTS) {
    if (input[subject] !== undefined && (GRADE_PACKS as readonly string[]).includes(String(input[subject]))) {
      update.run(profileId, subject, String(input[subject]));
    }
  }
  return getGrades(sqlite, profileId);
}

export function setLearningPrefs(
  sqlite: SqlDb,
  profileId: string,
  prefs: { guideId?: unknown; showWpm?: unknown; startStage?: unknown; reducedMotion?: unknown; readAloud?: unknown }
): LearningRow {
  const current = readLearning(sqlite, profileId);
  const next = {
    guide_id: prefs.guideId === undefined ? current.guide_id : asGuide(prefs.guideId),
    show_wpm: prefs.showWpm === undefined ? asWpm(current.show_wpm) : asWpm(prefs.showWpm),
    start_stage: prefs.startStage === undefined ? asStage(current.start_stage) : asStage(prefs.startStage),
    reduced_motion: prefs.reducedMotion === undefined ? current.reduced_motion : prefs.reducedMotion ? 1 : 0,
    read_aloud: prefs.readAloud === undefined ? current.read_aloud : prefs.readAloud ? 1 : 0,
  };
  sqlite
    .prepare(
      `INSERT INTO child_learning (profile_id, guide_id, show_wpm, start_stage, reduced_motion, read_aloud)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(profile_id) DO UPDATE SET
         guide_id = excluded.guide_id,
         show_wpm = excluded.show_wpm,
         start_stage = excluded.start_stage,
         reduced_motion = excluded.reduced_motion,
         read_aloud = excluded.read_aloud`
    )
    .run(profileId, next.guide_id, next.show_wpm, next.start_stage, next.reduced_motion, next.read_aloud);
  return next;
}

function sanitizeAttempts(raw: unknown, now: number): StoredAttempt[] {
  if (!Array.isArray(raw)) return [];
  const out: StoredAttempt[] = [];
  for (const item of raw.slice(0, 40)) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const skillId = cleanText(row.skillId, 80);
    const itemId = cleanText(row.itemId, 80);
    if (!skillId || !itemId) continue;
    const ms = Math.max(0, Math.min(60_000, Math.round(Number(row.ms) || 0)));
    const at = Number(row.at);
    const extra = row.extra && typeof row.extra === 'object' ? (row.extra as { key?: unknown; expected?: unknown }) : {};
    out.push({
      skillId,
      itemId,
      correct: Boolean(row.correct),
      firstTry: Boolean(row.firstTry),
      hints: Math.max(0, Math.min(5, Math.round(Number(row.hints) || 0))),
      ms,
      at: Number.isFinite(at) ? Math.round(at) : now,
      extra: {
        ...(typeof extra.key === 'string' ? { key: extra.key.slice(0, 16) } : {}),
        ...(typeof extra.expected === 'string' ? { expected: extra.expected.slice(0, 16) } : {}),
      },
    });
  }
  return out;
}

function historyFor(sqlite: SqlDb, profileId: string, skillId: string): AttemptPoint[] {
  const rows = sqlite
    .prepare(
      `SELECT correct, first_try, hints, at FROM attempt_log
       WHERE profile_id = ? AND skill_id = ?
       ORDER BY id DESC LIMIT 12`
    )
    .all(profileId, skillId) as Array<{ correct: number; first_try: number; hints: number; at: number }>;
  return rows.reverse().map((row) => ({
    correct: row.correct === 1,
    firstTry: row.first_try === 1,
    hinted: row.hints > 0,
    at: row.at,
  }));
}

function grantSticker(sqlite: SqlDb, profileId: string, stickerId: string, source: string, now: number): boolean {
  const result = sqlite
    .prepare('INSERT OR IGNORE INTO sticker_earned (profile_id, sticker_id, at, source) VALUES (?, ?, ?, ?)')
    .run(profileId, stickerId, now, source);
  return result.changes > 0;
}

function passedStages(sqlite: SqlDb, profileId: string): string[] {
  const rows = sqlite.prepare('SELECT stage_id FROM stage_passed WHERE profile_id = ?').all(profileId) as Array<{
    stage_id: string;
  }>;
  return rows.map((row) => row.stage_id);
}

function emptyResult(stageId: string): ResultsOutput {
  const stage = asStage(stageId);
  return {
    ok: true,
    deduplicated: false,
    mashed: false,
    stars: 1,
    awards: [],
    levelUps: [],
    stickers: [],
    offerEasier: false,
    weakKeys: [],
    stage: { id: stage, passed: false, gate: '0 of 2 days at 90%', nextStep: nextStepText(stage) },
    awarded: 0,
    balance: null,
  };
}

export function applyResults(
  sqlite: SqlDb,
  profileId: string,
  input: ResultsInput,
  now: number,
  pay?: (coins: number, label: string, slug: string) => PayResult
): ResultsOutput {
  const game = cleanSlug(input.game) || 'greenhollow';
  const attempts = sanitizeAttempts(input.attempts, now);
  const stageId = STAGES.has(String(input.stageId ?? '')) ? String(input.stageId) : '';
  if (attempts.length === 0) return emptyResult(stageId || 'K0');

  const roundId = cleanText(input.roundId, 80);
  if (roundId) {
    const seen = sqlite.prepare('SELECT round_id FROM round_seen WHERE profile_id = ? AND round_id = ?').get(profileId, roundId);
    if (seen) {
      const again = emptyResult(stageId || 'K0');
      again.deduplicated = true;
      return again;
    }
    sqlite.prepare('INSERT INTO round_seen (profile_id, round_id, at) VALUES (?, ?, ?)').run(profileId, roundId, now);
  }

  const insertAttempt = sqlite.prepare(
    `INSERT INTO attempt_log
      (profile_id, game_slug, skill_id, item_id, correct, first_try, hints, ms, at, extra_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const upsertSkill = sqlite.prepare(
    `INSERT INTO skill_progress
      (profile_id, skill_id, level, attempts, correct, streak, median_ms, last_seen, due_at, awarded_level)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(profile_id, skill_id) DO UPDATE SET
       level = excluded.level,
       attempts = skill_progress.attempts + 1,
       correct = skill_progress.correct + excluded.correct,
       streak = excluded.streak,
       median_ms = excluded.median_ms,
       last_seen = excluded.last_seen,
       due_at = excluded.due_at,
       awarded_level = excluded.awarded_level`
  );

  const levelUps: string[] = [];
  const stickers: string[] = [];
  let skillLevelsPassed = 0;

  for (const attempt of attempts) {
    insertAttempt.run(
      profileId,
      game,
      attempt.skillId,
      attempt.itemId,
      attempt.correct ? 1 : 0,
      attempt.firstTry ? 1 : 0,
      attempt.hints,
      attempt.ms,
      attempt.at,
      JSON.stringify(attempt.extra ?? {})
    );
    if (attempt.extra?.key) updateKeyStat(sqlite, profileId, attempt.extra.key, attempt, now);
    const prior = sqlite
      .prepare('SELECT level, attempts, correct, streak, median_ms, awarded_level FROM skill_progress WHERE profile_id = ? AND skill_id = ?')
      .get(profileId, attempt.skillId) as
      | { level: number; attempts: number; correct: number; streak: number; median_ms: number; awarded_level: number }
      | undefined;
    const history = historyFor(sqlite, profileId, attempt.skillId);
    const missed = !(attempt.correct && attempt.firstTry);
    const level = nextMastery((prior?.level ?? 0) as MasteryLevel, history, missed);
    const streak = missed ? 0 : (prior?.streak ?? 0) + 1;
    const recentMs = history.map(() => attempt.ms);
    const due = reviewDueAt(level, attempt.at, missed);
    const awardedLevel = prior?.awarded_level ?? 0;
    let nextAwarded = awardedLevel;
    if (level > awardedLevel) {
      skillLevelsPassed += level - awardedLevel;
      for (let step = awardedLevel + 1; step <= level; step += 1) levelUps.push(`${attempt.skillId}:${step}`);
      if (level >= 3 && awardedLevel < 3) {
        if (grantSticker(sqlite, profileId, attempt.skillId, game, now)) stickers.push(attempt.skillId);
      }
      nextAwarded = level;
    }
    upsertSkill.run(
      profileId,
      attempt.skillId,
      level,
      1,
      attempt.correct ? 1 : 0,
      streak,
      median([prior?.median_ms ?? attempt.ms, attempt.ms, ...recentMs.slice(0, 3)]),
      attempt.at,
      due,
      nextAwarded
    );
  }

  const firstTryHits = attempts.filter((attempt) => attempt.correct && attempt.firstTry).length;
  const accuracy = firstTryHits / attempts.length;
  const medianMs = median(attempts.map((attempt) => attempt.ms));
  const stars = starsForAccuracy(accuracy);
  const learning = readLearning(sqlite, profileId);
  let stagePassed = false;
  let gateText = '0 of 2 days at 90%';
  if (stageId) {
    sqlite
      .prepare('INSERT INTO stage_round (profile_id, stage_id, accuracy, day, stars, at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(profileId, stageId, accuracy, dayKey(now), stars, now);
    const rounds = sqlite
      .prepare('SELECT accuracy, day FROM stage_round WHERE profile_id = ? AND stage_id = ?')
      .all(profileId, stageId) as Array<{ accuracy: number; day: string }>;
    const gate = stageGate(rounds);
    gateText = `${Math.min(2, gate.qualifyingDays.length)} of 2 days at 90%`;
    const already = sqlite.prepare('SELECT stage_id FROM stage_passed WHERE profile_id = ? AND stage_id = ?').get(profileId, stageId);
    if (gate.passed && !already) {
      sqlite.prepare('INSERT INTO stage_passed (profile_id, stage_id, at) VALUES (?, ?, ?)').run(profileId, stageId, now);
      stagePassed = true;
      const sticker = STAGE_STICKERS[stageId];
      if (sticker && grantSticker(sqlite, profileId, sticker, stageId, now)) stickers.push(sticker);
    }
  }

  const bonusKey = stageId || game;
  const bonusPaid = Boolean(
    sqlite
      .prepare('SELECT day FROM three_star_bonus WHERE profile_id = ? AND level_key = ? AND day = ?')
      .get(profileId, bonusKey, dayKey(now))
  );
  const award = coinsForRound({
    accuracy,
    medianMs,
    stars,
    stagePassed,
    threeStarAlreadyPaid: bonusPaid,
    skillLevelsPassed,
  });
  if (stars === 3 && !award.mashed && !bonusPaid) {
    sqlite.prepare('INSERT OR IGNORE INTO three_star_bonus (profile_id, level_key, day) VALUES (?, ?, ?)').run(profileId, bonusKey, dayKey(now));
  }

  let awarded = 0;
  let balance: number | null = null;
  if (award.coins > 0 && pay) {
    const paid = pay(award.coins, award.parts.map((part) => part.label).join(', '), game);
    awarded = paid.awarded;
    balance = paid.balance;
  }

  const passed = passedStages(sqlite, profileId);
  const stage = currentStage(learning.start_stage, passed);
  sqlite
    .prepare('INSERT INTO learning_event (profile_id, game_slug, kind, payload_json, at) VALUES (?, ?, ?, ?, ?)')
    .run(
      profileId,
      game,
      'round',
      JSON.stringify({
        stageId: stageId || null,
        stars,
        accuracy,
        minutes: attempts.reduce((sum, attempt) => sum + attempt.ms, 0) / 60_000,
        mashed: award.mashed,
        subjects: [...new Set(attempts.map((attempt) => subjectOfSkill(attempt.skillId)))],
      }),
      now
    );

  const weakKeys = listWeakKeys(sqlite, profileId).slice(0, 5);
  return {
    ok: true,
    deduplicated: false,
    mashed: award.mashed,
    stars,
    awards: awarded > 0 ? [{ coins: awarded, label: award.parts.map((part) => part.label).join(', ') }] : [],
    levelUps,
    stickers,
    offerEasier: offerEasierFromBatch(attempts),
    weakKeys,
    stage: {
      id: stageId || stage,
      passed: stagePassed,
      gate: gateText,
      nextStep: nextStepText(stage),
    },
    awarded,
    balance,
  };
}

function updateKeyStat(sqlite: SqlDb, profileId: string, key: string, attempt: StoredAttempt, now: number): void {
  const name = key.toLowerCase().slice(0, 16);
  const prior = sqlite
    .prepare('SELECT attempts, errors, recent_ms_json FROM typing_key_stats WHERE profile_id = ? AND key = ?')
    .get(profileId, name) as { attempts: number; errors: number; recent_ms_json: string } | undefined;
  let recent: number[] = [];
  try {
    const parsed = JSON.parse(prior?.recent_ms_json ?? '[]') as unknown;
    if (Array.isArray(parsed)) recent = parsed.filter((n) => typeof n === 'number').slice(-20);
  } catch {
    recent = [];
  }
  recent.push(attempt.ms);
  const error = attempt.correct && attempt.firstTry ? 0 : 1;
  sqlite
    .prepare(
      `INSERT INTO typing_key_stats (profile_id, key, attempts, errors, median_ms, recent_ms_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(profile_id, key) DO UPDATE SET
         attempts = typing_key_stats.attempts + 1,
         errors = typing_key_stats.errors + excluded.errors,
         median_ms = excluded.median_ms,
         recent_ms_json = excluded.recent_ms_json,
         updated_at = excluded.updated_at`
    )
    .run(profileId, name, 1, error, median(recent), JSON.stringify(recent.slice(-21)), now);
}

function listWeakKeys(sqlite: SqlDb, profileId: string): string[] {
  const rows = sqlite
    .prepare('SELECT key, attempts, errors, median_ms FROM typing_key_stats WHERE profile_id = ? AND attempts >= 4')
    .all(profileId) as Array<{ key: string; attempts: number; errors: number; median_ms: number }>;
  const childMedian = median(rows.map((row) => row.median_ms).filter((n) => n > 0));
  return rows
    .filter((row) => row.errors / row.attempts > 0.15 || (childMedian > 0 && row.median_ms > childMedian * 2))
    .sort((a, b) => b.errors / b.attempts - a.errors / a.attempts)
    .map((row) => row.key);
}

export function rollupOldAttempts(sqlite: SqlDb, now: number): { removed: number } {
  const cutoff = rollupCutoff(now);
  const rows = sqlite
    .prepare('SELECT profile_id, skill_id, at, correct, ms FROM attempt_log WHERE at < ?')
    .all(cutoff) as Array<{ profile_id: string; skill_id: string; at: number; correct: number; ms: number }>;
  const groups = new Map<string, { profileId: string; skillId: string; day: string; attempts: number; correct: number; ms: number }>();
  for (const row of rows) {
    const day = dayKey(row.at);
    const key = `${row.profile_id}|${row.skill_id}|${day}`;
    const group = groups.get(key) ?? {
      profileId: row.profile_id,
      skillId: row.skill_id,
      day,
      attempts: 0,
      correct: 0,
      ms: 0,
    };
    group.attempts += 1;
    group.correct += row.correct ? 1 : 0;
    group.ms += row.ms;
    groups.set(key, group);
  }
  const upsert = sqlite.prepare(
    `INSERT INTO skill_daily (profile_id, skill_id, day, attempts, correct, minutes)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(profile_id, skill_id, day) DO UPDATE SET
       attempts = skill_daily.attempts + excluded.attempts,
       correct = skill_daily.correct + excluded.correct,
       minutes = skill_daily.minutes + excluded.minutes`
  );
  for (const group of groups.values()) {
    upsert.run(group.profileId, group.skillId, group.day, group.attempts, group.correct, group.ms / 60_000);
  }
  const removed = sqlite.prepare('DELETE FROM attempt_log WHERE at < ?').run(cutoff).changes;
  return { removed };
}

export function saveGame(sqlite: SqlDb, profileId: string, game: string, key: string, value: unknown, now: number): { ok: true } | { ok: false; error: string } {
  const slug = cleanSlug(game);
  const saveKey = cleanText(key, 48);
  if (!slug || !saveKey) return { ok: false, error: 'Save needs a game and a key' };
  const json = JSON.stringify(value ?? null);
  if (json.length > SAVE_CAP) return { ok: false, error: 'That save is over 64 KB' };
  sqlite
    .prepare(
      `INSERT INTO game_save (profile_id, game_slug, key, json, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(profile_id, game_slug, key) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at`
    )
    .run(profileId, slug, saveKey, json, now);
  return { ok: true };
}

export function loadGame(sqlite: SqlDb, profileId: string, game: string, key: string): unknown {
  const row = sqlite
    .prepare('SELECT json FROM game_save WHERE profile_id = ? AND game_slug = ? AND key = ?')
    .get(profileId, cleanSlug(game), cleanText(key, 48)) as { json: string } | undefined;
  if (!row) return null;
  try {
    return JSON.parse(row.json) as unknown;
  } catch {
    return null;
  }
}

export function listVerses(sqlite: SqlDb): VerseRecord[] {
  const verses = sqlite.prepare('SELECT * FROM verse ORDER BY created_at ASC').all() as Array<{
    id: string;
    reference: string;
    translation_label: string;
    text: string;
    created_at: number;
  }>;
  const assigns = sqlite.prepare('SELECT profile_id, verse_id FROM verse_assign').all() as Array<{
    profile_id: string;
    verse_id: string;
  }>;
  return verses.map((verse) => ({
    id: verse.id,
    reference: verse.reference,
    translationLabel: verse.translation_label,
    text: verse.text,
    createdAt: new Date(verse.created_at).toISOString(),
    assignedProfileIds: assigns.filter((row) => row.verse_id === verse.id).map((row) => row.profile_id),
  }));
}

export function createVerse(
  sqlite: SqlDb,
  input: { reference?: unknown; translationLabel?: unknown; text?: unknown },
  now: number
): { ok: true; verse: VerseRecord } | { ok: false; error: string } {
  const reference = cleanText(input.reference, 80);
  const text = String(input.text ?? '').trim().slice(0, 500);
  const translationLabel = cleanText(input.translationLabel, 80);
  if (!reference) return { ok: false, error: 'Add a short name or reference' };
  if (!text) return { ok: false, error: 'Type the verse. Nothing is bundled.' };
  const id = `verse-${crypto.randomBytes(4).toString('hex')}`;
  sqlite
    .prepare('INSERT INTO verse (id, reference, translation_label, text, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(id, reference, translationLabel, text, now);
  const verse = listVerses(sqlite).find((item) => item.id === id);
  if (!verse) return { ok: false, error: 'Could not save that verse' };
  return { ok: true, verse };
}

export function updateVerse(
  sqlite: SqlDb,
  id: string,
  input: { reference?: unknown; translationLabel?: unknown; text?: unknown }
): { ok: true; verse: VerseRecord } | { ok: false; error: string } {
  const existing = listVerses(sqlite).find((item) => item.id === id);
  if (!existing) return { ok: false, error: 'Verse not found' };
  const reference = input.reference === undefined ? existing.reference : cleanText(input.reference, 80);
  const text = input.text === undefined ? existing.text : String(input.text).trim().slice(0, 500);
  const translationLabel = input.translationLabel === undefined ? existing.translationLabel : cleanText(input.translationLabel, 80);
  if (!reference || !text) return { ok: false, error: 'Reference and verse text are both required' };
  sqlite.prepare('UPDATE verse SET reference = ?, translation_label = ?, text = ? WHERE id = ?').run(reference, translationLabel, text, id);
  const verse = listVerses(sqlite).find((item) => item.id === id);
  if (!verse) return { ok: false, error: 'Verse not found' };
  return { ok: true, verse };
}

export function deleteVerse(sqlite: SqlDb, id: string): { ok: true } | { ok: false; error: string } {
  const result = sqlite.prepare('DELETE FROM verse WHERE id = ?').run(id);
  if (result.changes === 0) return { ok: false, error: 'Verse not found' };
  sqlite.prepare('DELETE FROM verse_assign WHERE verse_id = ?').run(id);
  sqlite.prepare('DELETE FROM verse_recital WHERE verse_id = ?').run(id);
  return { ok: true };
}

export function assignVerse(sqlite: SqlDb, verseId: string, profileId: string, assigned: boolean): { ok: true } | { ok: false; error: string } {
  const verse = sqlite.prepare('SELECT id FROM verse WHERE id = ?').get(verseId);
  if (!verse) return { ok: false, error: 'Verse not found' };
  if (assigned) {
    const count = sqlite.prepare('SELECT COUNT(*) AS n FROM verse_assign WHERE profile_id = ?').get(profileId) as { n: number };
    sqlite
      .prepare('INSERT OR IGNORE INTO verse_assign (profile_id, verse_id, sort_order) VALUES (?, ?, ?)')
      .run(profileId, verseId, Number(count?.n ?? 0));
  } else {
    sqlite.prepare('DELETE FROM verse_assign WHERE profile_id = ? AND verse_id = ?').run(profileId, verseId);
  }
  return { ok: true };
}

export function assignedVerses(sqlite: SqlDb, profileId: string): AssignedVerse[] {
  const rows = sqlite
    .prepare(
      `SELECT v.id, v.reference, v.translation_label, v.text
       FROM verse v
       JOIN verse_assign a ON a.verse_id = v.id
       WHERE a.profile_id = ?
       ORDER BY a.sort_order ASC, v.created_at ASC`
    )
    .all(profileId) as Array<{ id: string; reference: string; translation_label: string; text: string }>;
  return rows.map((row) => {
    const recital = sqlite
      .prepare(
        `SELECT status FROM verse_recital WHERE profile_id = ? AND verse_id = ? ORDER BY created_at DESC LIMIT 1`
      )
      .get(profileId, row.id) as { status: string } | undefined;
    const status = recital?.status;
    return {
      id: row.id,
      reference: row.reference,
      translationLabel: row.translation_label,
      text: row.text,
      recitalStatus: status === 'pending' || status === 'approved' || status === 'try_again' ? status : 'none',
    };
  });
}

export function createRecital(sqlite: SqlDb, profileId: string, verseId: string, now: number): { ok: true; recital: RecitalRecord } | { ok: false; error: string } {
  const assigned = sqlite.prepare('SELECT verse_id FROM verse_assign WHERE profile_id = ? AND verse_id = ?').get(profileId, verseId);
  if (!assigned) return { ok: false, error: 'That verse is not assigned to this explorer' };
  const pending = sqlite
    .prepare(`SELECT id FROM verse_recital WHERE profile_id = ? AND verse_id = ? AND status = 'pending'`)
    .get(profileId, verseId) as { id: string } | undefined;
  if (pending) {
    const existing = listRecitals(sqlite, profileId).find((item) => item.id === pending.id);
    if (existing) return { ok: true, recital: existing };
  }
  const id = `recital-${crypto.randomBytes(4).toString('hex')}`;
  sqlite
    .prepare('INSERT INTO verse_recital (id, profile_id, verse_id, status, created_at, decided_at) VALUES (?, ?, ?, ?, ?, NULL)')
    .run(id, profileId, verseId, 'pending', now);
  const recital = listRecitals(sqlite, profileId).find((item) => item.id === id);
  if (!recital) return { ok: false, error: 'Could not file that recital' };
  return { ok: true, recital };
}

export function listRecitals(sqlite: SqlDb, profileId?: string): RecitalRecord[] {
  const rows = (
    profileId
      ? sqlite
          .prepare(
            `SELECT r.*, v.reference, v.text FROM verse_recital r JOIN verse v ON v.id = r.verse_id
             WHERE r.profile_id = ? ORDER BY r.created_at DESC`
          )
          .all(profileId)
      : sqlite
          .prepare(
            `SELECT r.*, v.reference, v.text FROM verse_recital r JOIN verse v ON v.id = r.verse_id
             ORDER BY r.created_at DESC`
          )
          .all()
  ) as Array<{
    id: string;
    profile_id: string;
    verse_id: string;
    status: string;
    created_at: number;
    decided_at: number | null;
    reference: string;
    text: string;
  }>;
  return rows.map((row) => ({
    id: row.id,
    profileId: row.profile_id,
    verseId: row.verse_id,
    reference: row.reference,
    text: row.text,
    status: row.status === 'approved' || row.status === 'try_again' ? row.status : 'pending',
    createdAt: new Date(row.created_at).toISOString(),
    decidedAt: row.decided_at ? new Date(row.decided_at).toISOString() : null,
  }));
}

export function decideRecital(
  sqlite: SqlDb,
  id: string,
  status: 'approved' | 'try_again',
  now: number,
  pay?: (profileId: string, coins: number, label: string) => PayResult
): { ok: true; recital: RecitalRecord; awarded: number; sticker: string | null } | { ok: false; error: string } {
  const row = sqlite.prepare('SELECT * FROM verse_recital WHERE id = ?').get(id) as
    | { id: string; profile_id: string; verse_id: string; status: string }
    | undefined;
  if (!row) return { ok: false, error: 'Recital not found' };
  if (row.status === 'approved') {
    const existing = listRecitals(sqlite, row.profile_id).find((item) => item.id === id);
    if (!existing) return { ok: false, error: 'Recital not found' };
    return { ok: true, recital: existing, awarded: 0, sticker: null };
  }
  sqlite.prepare('UPDATE verse_recital SET status = ?, decided_at = ? WHERE id = ?').run(status, now, id);
  let awarded = 0;
  let sticker: string | null = null;
  if (status === 'approved') {
    if (pay) {
      const paid = pay(row.profile_id, 15, 'Verse approved');
      awarded = paid.awarded;
    }
    const stickerId = 'bible.verse.approved';
    if (grantSticker(sqlite, row.profile_id, stickerId, 'verse-approval', now)) sticker = stickerId;
    saveGame(sqlite, row.profile_id, 'greenhollow', 'lantern', { lit: true, verseId: row.verse_id }, now);
  }
  const recital = listRecitals(sqlite, row.profile_id).find((item) => item.id === id);
  if (!recital) return { ok: false, error: 'Recital not found' };
  return { ok: true, recital, awarded, sticker };
}

export function earnedStickerIds(sqlite: SqlDb, profileId: string): string[] {
  const rows = sqlite.prepare('SELECT sticker_id FROM sticker_earned WHERE profile_id = ? ORDER BY at ASC').all(profileId) as Array<{
    sticker_id: string;
  }>;
  return rows.map((row) => row.sticker_id);
}

export function buildKidContext(
  sqlite: SqlDb,
  profileId: string,
  child: { displayName: string; theme: KidGameContext['theme'] },
  tokens: KidGameContext['tokens'],
  extras: { coins: number; minutesLeft: number }
): KidGameContext {
  const learning = readLearning(sqlite, profileId);
  return {
    displayName: child.displayName,
    theme: child.theme,
    tokens,
    gradeBySubject: getGrades(sqlite, profileId),
    readAloud: learning.read_aloud !== 0,
    reducedMotion: learning.reduced_motion === 1,
    showWpm: asWpm(learning.show_wpm),
    guideId: asGuide(learning.guide_id),
    stageStart: asStage(learning.start_stage),
    coins: extras.coins,
    minutesLeft: extras.minutesLeft,
    verses: assignedVerses(sqlite, profileId),
    earnedStickers: earnedStickerIds(sqlite, profileId),
  };
}

export interface SkillsReport {
  keys: Array<{ key: string; attempts: number; errors: number; errorRate: number; medianMs: number; shade: 'new' | 'learning' | 'solid' }>;
  accuracyByDay: Array<{ day: string; game: string; accuracy: number }>;
  hardKeys: Array<{ key: string; errorRate: number; suggestion: string }>;
  stage: { id: TypingStageId; gate: string; nextStep: string };
  minutesBySubject: Record<string, number>;
  showWpm: WpmMode;
  startStage: TypingStageId;
  guideId: GuideId;
  grades: Record<Subject, GradePack>;
  skills: Array<{ id: string; level: number; subject: string }>;
}

export function skillsReport(sqlite: SqlDb, profileId: string, now: number): SkillsReport {
  const learning = readLearning(sqlite, profileId);
  const keyRows = sqlite
    .prepare('SELECT key, attempts, errors, median_ms FROM typing_key_stats WHERE profile_id = ? ORDER BY key')
    .all(profileId) as Array<{ key: string; attempts: number; errors: number; median_ms: number }>;
  const keys = keyRows.map((row) => {
    const errorRate = row.attempts ? row.errors / row.attempts : 0;
    const shade: 'new' | 'learning' | 'solid' = row.attempts < 4 ? 'new' : errorRate > 0.15 ? 'learning' : 'solid';
    return { key: row.key, attempts: row.attempts, errors: row.errors, errorRate, medianMs: row.median_ms, shade };
  });
  const since = now - 14 * 24 * 60 * 60 * 1000;
  const attemptRows = sqlite
    .prepare('SELECT game_slug, at, correct, first_try, ms, skill_id FROM attempt_log WHERE profile_id = ? AND at >= ?')
    .all(profileId, since) as Array<{ game_slug: string; at: number; correct: number; first_try: number; ms: number; skill_id: string }>;
  const dailyRows = sqlite
    .prepare('SELECT skill_id, day, attempts, correct, minutes FROM skill_daily WHERE profile_id = ?')
    .all(profileId) as Array<{ skill_id: string; day: string; attempts: number; correct: number; minutes: number }>;
  const byDayGame = new Map<string, { hits: number; total: number }>();
  for (const row of attemptRows) {
    const key = `${dayKey(row.at)}|${row.game_slug}`;
    const bucket = byDayGame.get(key) ?? { hits: 0, total: 0 };
    bucket.total += 1;
    if (row.correct && row.first_try) bucket.hits += 1;
    byDayGame.set(key, bucket);
  }
  const accuracyByDay = [...byDayGame.entries()].map(([key, bucket]) => {
    const [day, game] = key.split('|');
    return { day, game, accuracy: bucket.total ? bucket.hits / bucket.total : 0 };
  });
  const minutesBySubject: Record<string, number> = {};
  for (const row of attemptRows) {
    const subject = subjectOfSkill(row.skill_id);
    minutesBySubject[subject] = (minutesBySubject[subject] ?? 0) + row.ms / 60_000;
  }
  for (const row of dailyRows) {
    const subject = subjectOfSkill(row.skill_id);
    minutesBySubject[subject] = (minutesBySubject[subject] ?? 0) + row.minutes;
  }
  const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
  const weekKeys = new Map<string, { attempts: number; errors: number }>();
  const weekRows = sqlite
    .prepare(`SELECT extra_json, correct, first_try FROM attempt_log WHERE profile_id = ? AND at >= ?`)
    .all(profileId, weekAgo) as Array<{ extra_json: string | null; correct: number; first_try: number }>;
  for (const row of weekRows) {
    let key = '';
    try {
      const extra = JSON.parse(row.extra_json || '{}') as { key?: string };
      key = String(extra.key ?? '').toLowerCase();
    } catch {
      key = '';
    }
    if (!key) continue;
    const bucket = weekKeys.get(key) ?? { attempts: 0, errors: 0 };
    bucket.attempts += 1;
    if (!(row.correct && row.first_try)) bucket.errors += 1;
    weekKeys.set(key, bucket);
  }
  const hardKeys = [...weekKeys.entries()]
    .filter(([, bucket]) => bucket.attempts >= 4)
    .map(([key, bucket]) => ({
      key,
      errorRate: bucket.errors / bucket.attempts,
      suggestion: `Practice ${key} in Key Garden.`,
    }))
    .sort((a, b) => b.errorRate - a.errorRate)
    .slice(0, 5);
  const passed = passedStages(sqlite, profileId);
  const stage = currentStage(learning.start_stage, passed);
  const stageRounds = sqlite
    .prepare('SELECT accuracy, day FROM stage_round WHERE profile_id = ? AND stage_id = ?')
    .all(profileId, stage) as Array<{ accuracy: number; day: string }>;
  const gate = stageGate(stageRounds);
  const skills = (
    sqlite.prepare('SELECT skill_id, level FROM skill_progress WHERE profile_id = ? ORDER BY skill_id').all(profileId) as Array<{
      skill_id: string;
      level: number;
    }>
  ).map((row) => ({ id: row.skill_id, level: row.level, subject: subjectOfSkill(row.skill_id) }));
  return {
    keys,
    accuracyByDay,
    hardKeys,
    stage: {
      id: stage,
      gate: `${Math.min(2, gate.qualifyingDays.length)} of 2 days at 90%`,
      nextStep: nextStepText(stage),
    },
    minutesBySubject,
    showWpm: asWpm(learning.show_wpm),
    startStage: asStage(learning.start_stage),
    guideId: asGuide(learning.guide_id),
    grades: getGrades(sqlite, profileId),
    skills,
  };
}

/** The signed-in session wins. A game cannot name a different child. */
export function profileForResults(sessionProfileId: string, claimed: unknown): string {
  void claimed;
  return sessionProfileId;
}
