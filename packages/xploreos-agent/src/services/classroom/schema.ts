import type {
  EducationGradeBand,
  EducationSubjectSlug,
  HomeroomBrief,
  InteractiveBoardSpec,
  LessonSessionView,
  LessonStepView,
  LessonTurn,
  SkillMasteryEntry,
  TeacherWhisperNote,
} from '@xploreos/shared';
import type { SqlDb } from '../screen-time.js';
import { findLessonTemplate } from './lessons.js';

export interface SessionRow {
  id: string;
  profile_id: string;
  template_id: string;
  title: string;
  subject: string;
  grade_band: string;
  skill_slug: string;
  fun_twist: string;
  phase: string;
  step_index: number;
  status: string;
  board_json: string;
  hints_current_step: number;
  hints_used: number;
  correct_checks: number;
  total_checks: number;
  misconceptions_json: string;
  applied_rules_json: string;
  linked_worksheet_id: string | null;
  brief_json: string | null;
  started_at: string;
  updated_at: string;
  completed_at: string | null;
}

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function ensureClassroomSchema(sqlite: SqlDb): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS classroom_sessions (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      template_id TEXT NOT NULL,
      title TEXT NOT NULL,
      subject TEXT NOT NULL,
      grade_band TEXT NOT NULL,
      skill_slug TEXT NOT NULL,
      fun_twist TEXT NOT NULL DEFAULT '',
      phase TEXT NOT NULL,
      step_index INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      board_json TEXT NOT NULL,
      hints_current_step INTEGER NOT NULL DEFAULT 0,
      hints_used INTEGER NOT NULL DEFAULT 0,
      correct_checks INTEGER NOT NULL DEFAULT 0,
      total_checks INTEGER NOT NULL DEFAULT 0,
      misconceptions_json TEXT NOT NULL DEFAULT '[]',
      applied_rules_json TEXT NOT NULL DEFAULT '[]',
      linked_worksheet_id TEXT,
      brief_json TEXT,
      started_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      completed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS classroom_sessions_profile ON classroom_sessions(profile_id, updated_at);

    CREATE TABLE IF NOT EXISTS classroom_turns (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      role TEXT NOT NULL,
      phase TEXT NOT NULL,
      text TEXT NOT NULL,
      socratic_rung INTEGER,
      correct INTEGER,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS classroom_turns_session ON classroom_turns(session_id, created_at);

    CREATE TABLE IF NOT EXISTS classroom_skill_mastery (
      profile_id TEXT NOT NULL,
      skill_slug TEXT NOT NULL,
      subject TEXT NOT NULL,
      grade_band TEXT NOT NULL,
      skill_title TEXT NOT NULL,
      mastery_score INTEGER NOT NULL,
      streak INTEGER NOT NULL DEFAULT 0,
      attempts INTEGER NOT NULL DEFAULT 1,
      avg_hint_rung REAL NOT NULL DEFAULT 1,
      misconception_tags_json TEXT NOT NULL DEFAULT '[]',
      last_practiced_at TEXT NOT NULL,
      next_review_at TEXT NOT NULL,
      PRIMARY KEY (profile_id, skill_slug)
    );

    CREATE TABLE IF NOT EXISTS classroom_whispers (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      session_id TEXT,
      instruction TEXT NOT NULL,
      created_at TEXT NOT NULL,
      applied_at TEXT
    );

    CREATE TABLE IF NOT EXISTS classroom_scheduled (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      template_id TEXT NOT NULL,
      fun_twist TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
  `);
}

export function querySkillMastery(sqlite: SqlDb, profileId: string): SkillMasteryEntry[] {
  const rows = sqlite
    .prepare('SELECT * FROM classroom_skill_mastery WHERE profile_id = ? ORDER BY mastery_score ASC, last_practiced_at DESC')
    .all(profileId) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    profileId: String(r.profile_id),
    subject: r.subject as EducationSubjectSlug,
    gradeBand: r.grade_band as EducationGradeBand,
    skillSlug: String(r.skill_slug),
    skillTitle: String(r.skill_title),
    masteryScore: Number(r.mastery_score),
    streak: Number(r.streak),
    attempts: Number(r.attempts),
    avgHintRung: Number(r.avg_hint_rung),
    misconceptionTags: safeJsonParse<string[]>(String(r.misconception_tags_json ?? '[]'), []),
    lastPracticedAt: String(r.last_practiced_at),
    nextReviewAt: String(r.next_review_at),
  }));
}

export function queryWhispers(
  sqlite: SqlDb,
  profileId: string,
  sessionId?: string | null
): TeacherWhisperNote[] {
  const rows = (sessionId
    ? sqlite
        .prepare('SELECT * FROM classroom_whispers WHERE profile_id = ? AND (session_id IS NULL OR session_id = ?) ORDER BY created_at DESC LIMIT 8')
        .all(profileId, sessionId)
    : sqlite
        .prepare('SELECT * FROM classroom_whispers WHERE profile_id = ? ORDER BY created_at DESC LIMIT 8')
        .all(profileId)) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    profileId: String(r.profile_id),
    sessionId: r.session_id ? String(r.session_id) : null,
    instruction: String(r.instruction),
    createdAt: String(r.created_at),
    appliedAt: r.applied_at ? String(r.applied_at) : null,
  }));
}

export function queryRecentBriefs(sqlite: SqlDb, profileId: string, limit = 6): HomeroomBrief[] {
  const rows = sqlite
    .prepare('SELECT brief_json FROM classroom_sessions WHERE profile_id = ? AND brief_json IS NOT NULL ORDER BY completed_at DESC LIMIT ?')
    .all(profileId, limit) as Array<{ brief_json: string }>;
  return rows
    .map((r) => safeJsonParse<HomeroomBrief | null>(r.brief_json, null))
    .filter((b): b is HomeroomBrief => b !== null);
}

export function hydrateSessionRow(sqlite: SqlDb, row: SessionRow): LessonSessionView {
  const tpl = findLessonTemplate(row.template_id);
  const stepIdx = Math.max(0, Math.min(row.step_index, tpl.steps.length - 1));
  const stepTpl = tpl.steps[stepIdx];
  const board = safeJsonParse<InteractiveBoardSpec>(row.board_json, stepTpl.board);
  const turns = (sqlite
    .prepare('SELECT * FROM classroom_turns WHERE session_id = ? ORDER BY created_at ASC, rowid ASC')
    .all(row.id) as Array<Record<string, unknown>>).map<LessonTurn>((t) => ({
    id: String(t.id),
    role: t.role as LessonTurn['role'],
    phase: t.phase as LessonTurn['phase'],
    text: String(t.text),
    ...(t.socratic_rung ? { socraticRung: Number(t.socratic_rung) as 1 | 2 | 3 } : {}),
    ...(t.correct !== null && t.correct !== undefined ? { correct: Boolean(t.correct) } : {}),
    createdAt: String(t.created_at),
  }));
  const whispers = queryWhispers(sqlite, row.profile_id, row.id);
  const rung = (row.hints_current_step <= 1 ? 1 : row.hints_current_step === 2 ? 2 : 3) as 1 | 2 | 3;

  const currentStep: LessonStepView = {
    stepId: stepTpl.stepId,
    phase: row.status === 'completed' ? 'dismissed' : stepTpl.phase,
    stepIndex: stepIdx,
    totalSteps: tpl.steps.length,
    teacherPrompt: stepTpl.teacherPrompt,
    spokenScript: stepTpl.spokenScript,
    board,
    quickChoices: stepTpl.quickChoices,
    hintAttemptCount: row.hints_current_step,
    socraticRung: rung,
    companionAppSlug: stepTpl.companionAppSlug ?? tpl.companionAppSlug,
    suggestedBellMinutes: stepTpl.suggestedBellMinutes,
    eyesOffScreen: Boolean(stepTpl.eyesOffScreen ?? tpl.eyesOffScreen),
    completed: row.status === 'completed',
  };

  const elapsedMin = Math.max(
    1,
    Math.round((Date.parse(row.completed_at ?? row.updated_at) - Date.parse(row.started_at)) / 60_000)
  );
  return {
    id: row.id,
    profileId: row.profile_id,
    templateId: row.template_id,
    title: row.title,
    subject: row.subject as EducationSubjectSlug,
    gradeBand: row.grade_band as EducationGradeBand,
    skillSlug: row.skill_slug,
    funTwist: row.fun_twist,
    phase: row.phase as LessonSessionView['phase'],
    status: row.status as LessonSessionView['status'],
    startedAt: row.started_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
    durationMinutes: elapsedMin,
    hintsUsed: row.hints_used,
    correctChecks: row.correct_checks,
    totalChecks: row.total_checks,
    linkedWorksheetId: row.linked_worksheet_id,
    companionAppSlug: tpl.companionAppSlug,
    activeWhisperCount: whispers.length,
    appliedParentRules: safeJsonParse<string[]>(row.applied_rules_json, []),
    currentStep,
    turns,
    brief: safeJsonParse<HomeroomBrief | null>(row.brief_json, null),
  };
}

export function upsertSkillMastery(sqlite: SqlDb, entry: SkillMasteryEntry): void {
  sqlite
    .prepare(
      `INSERT INTO classroom_skill_mastery
        (profile_id, skill_slug, subject, grade_band, skill_title, mastery_score, streak, attempts, avg_hint_rung,
         misconception_tags_json, last_practiced_at, next_review_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(profile_id, skill_slug) DO UPDATE SET
         mastery_score = excluded.mastery_score, streak = excluded.streak, attempts = excluded.attempts,
         avg_hint_rung = excluded.avg_hint_rung, misconception_tags_json = excluded.misconception_tags_json,
         last_practiced_at = excluded.last_practiced_at, next_review_at = excluded.next_review_at`
    )
    .run(
      entry.profileId,
      entry.skillSlug,
      entry.subject,
      entry.gradeBand,
      entry.skillTitle,
      entry.masteryScore,
      entry.streak,
      entry.attempts,
      entry.avgHintRung,
      JSON.stringify(entry.misconceptionTags),
      entry.lastPracticedAt,
      entry.nextReviewAt
    );
}
