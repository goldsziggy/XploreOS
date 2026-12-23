/**
 * XploreOS v0.7 — Parent Curriculum Store (SQLite).
 *
 * Catalog + kits, per-child enrollments, the 41-week academic calendar,
 * unit completions (with homeschool review staging), staged MCP schedule
 * proposals and the two-plane MCP audit log. Every table is idempotent.
 */
import crypto from 'node:crypto';
import {
  CURRICULUM_SUBJECTS,
  CURRICULUM_WEEKDAYS,
  type AcademicWeekSummary,
  type CatalogCourseTemplate,
  type CatalogKitTemplate,
  type ChildAcademicPlan,
  type ChildCourseEnrollment,
  type CompassQuickRuleId,
  type CurriculumDeliveryMode,
  type CurriculumPacingModel,
  type CurriculumSubject,
  type CurriculumVerificationMode,
  type CurriculumWeekday,
  type DailyAssignmentStatus,
  type DailyBatchedAssignment,
  type EducationGradeBand,
  type EducationSubjectSlug,
  type McpAuditEntry,
  type McpPlane,
  type ScheduleMutationDiff,
  type WeekdayLoadMap,
} from '@xploreos/shared';
import type { SqlDb } from './screen-time.js';
import { ensureHomeschoolSchema } from './homeschool.js';
import {
  ensureChildEducationSeeded,
  getSubjectCuration,
  updateChildGrades,
  updateSubjectCuration,
} from './education-catalog.js';
import {
  addDays,
  balanceDayOffsets,
  buildWeekFrames,
  currentWeekNumber,
  daysBetween,
  dueOnDate,
  frameForDate,
  isIsoDate,
  localIsoDay,
  projectYear,
  scheduleDays,
  sortWeekdays,
  weekdayLoadFor,
  type PlanWeekFrame,
  type ScheduleCourse,
} from './curriculum-scheduler.js';

// ===========================================================================
// Seed catalog — "2026 First-Grade Balanced Kit" (Timberdoodle, 23 courses)
// ===========================================================================

export const FIRST_GRADE_KIT_ID = 'kit-first-grade-2026';
export const FIRST_GRADE_KIT_START = '2026-09-01';
export const FIRST_GRADE_KIT_END = '2027-06-08';
export const DEFAULT_REWARD_COINS = 15;
export const CURRICULUM_DIRECT_DAILY_CAP = 60;
export const PROPOSAL_TTL_MS = 24 * 60 * 60 * 1000;

/** Canonical Timberdoodle week-by-week task counts for the kit (sum = 1,844). */
export const FIRST_GRADE_KIT_WEEK_PLAN: number[] = [
  26, 50, 49, 48, 49, 47, 48, 50, 49, 47, 51, 47, 48, 50, 49, 48, 0, 0, 43, 49, 49, 49, 50, 48, 49, 48, 50, 48, 50, 48,
  50, 48, 48, 50, 47, 48, 48, 47, 47, 47, 27,
];

type SeedCourse = CatalogCourseTemplate & { dayOffset?: number; projectOrder?: number; aliases?: string[] };

function seed(
  slug: string,
  title: string,
  subject: CurriculumSubject,
  launchTarget: string,
  pacingModel: CurriculumPacingModel,
  totalUnits: number | null,
  unitLabel: string,
  defaultWeeklyPace: number,
  defaultWeekdays: CurriculumWeekday[],
  deliveryMode: CurriculumDeliveryMode,
  verificationMode: CurriculumVerificationMode,
  extra: Partial<SeedCourse> = {}
): SeedCourse {
  return {
    id: `cat-${slug}`,
    slug,
    title,
    subject,
    gradeBand: '1',
    deliveryMode,
    launchTarget,
    pacingModel,
    totalUnits,
    unitLabel,
    defaultWeeklyPace,
    defaultWeekdays,
    verificationMode,
    rewardCoins: DEFAULT_REWARD_COINS,
    publisherHint: 'Timberdoodle',
    ...extra,
  };
}

export const FIRST_GRADE_KIT_COURSES: SeedCourse[] = [
  // Language Arts (5)
  seed('all-about-reading-2', 'All About Reading Level 2', 'language_arts', 'phonogram-chunk-studio', 'unlimited_skill', null, 'lesson', 2, ['mon', 'wed'], 'hybrid_companion', 'auto_solver', {
    subtitle: 'Phonogram & Chunk Studio', accentColor: '#C2410C', tags: ['reading', 'phonics'], description: 'Phonogram tiles, chunk building and fluency reads (1/day Mon & Wed).',
  }),
  seed('spelling-you-see-b', 'Spelling You See Level B', 'language_arts', 'phonogram-chunk-studio', 'unlimited_skill', null, 'lesson', 2, ['tue', 'thu'], 'hybrid_companion', 'auto_solver', {
    subtitle: 'Chunk copywork & dictation', accentColor: '#0F766E', tags: ['spelling', 'copywork'], description: 'Chunk copywork and Thursday audio dictation (1/day Tue & Thu).',
  }),
  seed('tiger-tiger-burning-bright', 'Tiger Tiger Burning Bright', 'language_arts', 'phonogram-chunk-studio', 'finite_units', 365, 'poem', 9, [], 'content_pack', 'auto_solver', {
    subtitle: 'Daily Animal Poems', accentColor: '#B45309', tags: ['poetry', 'read-aloud'], description: '365 poems, batched about 2 a day.', dayOffset: 0,
  }),
  seed('daily-6-trait-writing-1', 'Daily 6-Trait Writing Grade 1', 'language_arts', 'story-writer', 'finite_units', 25, 'week', 1, [], 'hybrid_companion', 'photo_or_voice', {
    subtitle: 'Story Writer turn-in', tags: ['writing'], description: '25 weekly writing units turned in from Story Writer.',
  }),
  seed('imagidice', 'Imagidice', 'language_arts', 'story-writer', 'unlimited_skill', null, 'story', 1, [], 'hybrid_companion', 'photo_or_voice', {
    subtitle: 'Story dice prompts', tags: ['writing', 'storytelling'], description: 'Roll the story dice, then tell or type a tale.',
  }),
  // Math (3)
  seed('math-u-see-alpha', 'Math-U-See Alpha', 'math', 'wrap-ups-drill', 'finite_units', 30, 'lesson', 1, ['mon', 'fri'], 'hybrid_companion', 'auto_solver', {
    subtitle: 'Integer Bar Workbench', accentColor: '#2563EB', tags: ['place value', 'addition'], description: '30 lessons with color rods on the Integer Bar Workbench.',
  }),
  seed('wrap-ups-addition', 'Wrap-Ups Addition', 'math', 'wrap-ups-drill', 'unlimited_skill', null, 'drill', 1, [], 'native_app', 'auto_solver', {
    subtitle: 'String-Wrap Fact Keys', tags: ['facts', 'addition'],
  }),
  seed('wrap-ups-subtraction', 'Wrap-Ups Subtraction', 'math', 'wrap-ups-drill', 'unlimited_skill', null, 'drill', 1, [], 'native_app', 'auto_solver', {
    subtitle: 'String-Wrap Fact Keys', tags: ['facts', 'subtraction'],
  }),
  // Thinking Skills (5)
  seed('cat-and-mouse', 'Cat & Mouse', 'thinking_skills', 'clockwork-bug-bot', 'finite_units', 48, 'challenge', 1, [], 'hybrid_companion', 'auto_solver', {
    subtitle: 'Logic path challenges', tags: ['logic', 'coding'],
  }),
  seed('play-smart-coding', 'Play Smart Coding Skill Builders', 'thinking_skills', 'clockwork-bug-bot', 'finite_units', 84, 'page', 2, [], 'hybrid_companion', 'auto_solver', {
    subtitle: 'Paper-Code & Bug Lab', tags: ['coding'],
  }),
  seed('postman-observation-game', 'Postman Observation Game', 'thinking_skills', 'dispatch-desk', 'unlimited_skill', null, 'game', 1, [], 'native_app', 'auto_solver', {
    subtitle: 'Town Courier Visual Scan', tags: ['observation'],
  }),
  seed('smart-start-coding-1', 'Smart Start Beginning Coding - Grade 1', 'thinking_skills', 'clockwork-bug-bot', 'finite_units', 115, 'page', 3, [], 'hybrid_companion', 'auto_solver', {
    subtitle: 'Paper-Code & Bug Lab', tags: ['coding'],
  }),
  seed('minilu-high-iq-set', 'miniLUK High IQ Set', 'thinking_skills', 'luk-logic-deck', 'finite_units', 190, 'challenge', 5, ['mon', 'tue', 'wed', 'thu', 'fri'], 'native_app', 'auto_solver', {
    subtitle: 'Symmetry Deck 12', accentColor: '#7C3AED', tags: ['visual logic', 'symmetry'], description: '190 progressive 12-tile visual challenges, Monday through Friday.',
    aliases: ['minilu high iq set', 'miniluk'],
  }),
  // History & Social Studies (1)
  seed('story-of-the-world-1', 'The Story of the World 1', 'history', 'ancient-chronicle', 'finite_units', 44, 'chapter', 1, ['wed'], 'content_pack', 'voice_narration', {
    subtitle: 'Ancient Chronicle', accentColor: '#92400E', tags: ['ancient history', 'narration'], description: '44 Wednesday chapters with voice narration.',
  }),
  // Geography (2)
  seed('skill-sharpeners-geography-1', 'Skill Sharpeners Geography Grade 1', 'geography', 'scrunchmap-caller', 'finite_units', 135, 'page', 4, ['tue'], 'hybrid_companion', 'photo_or_voice', {
    subtitle: 'Geography Page Check-In', tags: ['maps'],
  }),
  seed('world-scrunchmap', 'World ScrunchMap', 'geography', 'scrunchmap-caller', 'unlimited_skill', null, 'hunt', 1, [], 'hybrid_companion', 'voice_narration', {
    subtitle: 'ScrunchMap Radio Caller', tags: ['maps', 'compass'],
  }),
  // Science (2)
  seed('real-science-4-kids-1', 'Real Science-4-Kids Book 1', 'science', 'maker-quest-snap', 'finite_units', 134, 'section', 4, ['thu'], 'hybrid_companion', 'parent_signoff', {
    subtitle: 'Science & Plus-Plus Lab', tags: ['chemistry', 'atoms'], description: '134 sections, 4 every Thursday.',
  }),
  seed('jr-human-body-puzzle', 'Jr. Human Body Puzzle', 'science', 'maker-quest-snap', 'unlimited_skill', null, 'puzzle', 0.25, [], 'maker_quest', 'photo_or_voice', {
    subtitle: 'Monthly maker check-in', tags: ['anatomy'],
  }),
  // STEM (1)
  seed('plus-plus-excursion', 'Plus-Plus Excursion', 'stem', 'maker-quest-snap', 'unlimited_skill', null, 'build', 2, [], 'maker_quest', 'photo_or_voice', {
    subtitle: 'Plus-Plus 3D Maker', tags: ['building'],
  }),
  // Art (4)
  seed('create-your-own-planet', 'Create Your Own Planet!', 'art', 'maker-quest-snap', 'finite_units', 240, 'page', 6, [], 'maker_quest', 'photo_or_voice', {
    subtitle: 'Planet Codex', accentColor: '#0E7490', tags: ['worldbuilding', 'drawing'], description: '240 prompts in the Planet Codex.',
  }),
  seed('build-and-grow-tree-house', 'Build & Grow Tree House', 'art', 'maker-quest-snap', 'sequential_project', 1, 'project', 1, ['fri'], 'maker_quest', 'photo_or_voice', {
    subtitle: 'Friday Craft Queue · 1', projectSlot: 'friday-craft', projectOrder: 1, tags: ['craft'],
  }),
  seed('clay-by-number-cat', 'Clay by Number Cat', 'art', 'maker-quest-snap', 'sequential_project', 1, 'project', 1, ['fri'], 'maker_quest', 'photo_or_voice', {
    subtitle: 'Friday Craft Queue · 2', projectSlot: 'friday-craft', projectOrder: 2, tags: ['craft', 'clay'],
  }),
  seed('woodland-diy-garland-kit', 'Woodland DIY Garland Kit', 'art', 'maker-quest-snap', 'sequential_project', 1, 'project', 1, ['fri'], 'maker_quest', 'photo_or_voice', {
    subtitle: 'Friday Craft Queue · 3', projectSlot: 'friday-craft', projectOrder: 3, tags: ['craft'],
  }),
];

export const FIRST_GRADE_KIT: CatalogKitTemplate = {
  id: FIRST_GRADE_KIT_ID,
  slug: 'first-grade-2026',
  title: '2026 First-Grade Balanced Kit',
  subtitle: '23 courses · 8 subjects · 41 weeks',
  gradeBand: '1',
  totalWeeks: 41,
  avgWeeklyTasks: 45,
  defaultBreakWeeks: [17, 18],
  courseIds: FIRST_GRADE_KIT_COURSES.map((c) => c.id),
  description: 'Sep 1, 2026 – Jun 8, 2027 · 1,844 tasks · ~45 a week, with a two-week winter break (Weeks 17 & 18).',
  badge: 'Timberdoodle 2026',
};

const KIT_META: Record<string, { template: CatalogKitTemplate; startDate: string; endDate: string; weekPlan?: number[] }> = {
  [FIRST_GRADE_KIT_ID]: {
    template: FIRST_GRADE_KIT,
    startDate: FIRST_GRADE_KIT_START,
    endDate: FIRST_GRADE_KIT_END,
    weekPlan: FIRST_GRADE_KIT_WEEK_PLAN,
  },
};

const SUBJECT_DEFAULT_TARGET: Record<CurriculumSubject, string> = {
  language_arts: 'phonogram-chunk-studio',
  math: 'wrap-ups-drill',
  thinking_skills: 'luk-logic-deck',
  history: 'ancient-chronicle',
  geography: 'scrunchmap-caller',
  science: 'maker-quest-snap',
  stem: 'maker-quest-snap',
  art: 'maker-quest-snap',
};

/** Curriculum subject → homeschool records subject. */
export const HOMESCHOOL_SUBJECT: Record<CurriculumSubject, string> = {
  language_arts: 'reading',
  math: 'math',
  thinking_skills: 'logic',
  history: 'reading',
  geography: 'science',
  science: 'science',
  stem: 'science',
  art: 'writing',
};

// ===========================================================================
// Schema
// ===========================================================================

export function ensureCurriculumSchema(sqlite: SqlDb): void {
  ensureHomeschoolSchema(sqlite);
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS curriculum_catalog (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL,
      title TEXT NOT NULL,
      subject TEXT NOT NULL,
      grade_band TEXT NOT NULL,
      is_custom INTEGER NOT NULL DEFAULT 0,
      owner_profile_id TEXT,
      template_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS curriculum_catalog_subject ON curriculum_catalog(subject, grade_band);
    CREATE TABLE IF NOT EXISTS curriculum_kits (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL,
      title TEXT NOT NULL,
      grade_band TEXT NOT NULL,
      template_json TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      week_plan_json TEXT NOT NULL DEFAULT '[]',
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS child_course_enrollments (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      course_id TEXT NOT NULL,
      slug TEXT NOT NULL,
      title TEXT NOT NULL,
      subject TEXT NOT NULL,
      delivery_mode TEXT NOT NULL,
      launch_target TEXT NOT NULL,
      pacing_model TEXT NOT NULL,
      total_units INTEGER,
      completed_units INTEGER NOT NULL DEFAULT 0,
      unit_label TEXT NOT NULL,
      weekly_pace REAL NOT NULL DEFAULT 1,
      weekdays_json TEXT NOT NULL DEFAULT '[]',
      verification_mode TEXT NOT NULL,
      reward_coins INTEGER NOT NULL DEFAULT 15,
      project_slot TEXT,
      project_order INTEGER NOT NULL DEFAULT 0,
      day_offset INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      is_custom INTEGER NOT NULL DEFAULT 0,
      kit_id TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS child_course_enrollments_unique ON child_course_enrollments(profile_id, course_id);
    CREATE TABLE IF NOT EXISTS child_academic_weeks (
      profile_id TEXT NOT NULL,
      week_number INTEGER NOT NULL,
      sunday TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      label TEXT NOT NULL,
      is_break_week INTEGER NOT NULL DEFAULT 0,
      break_reason TEXT,
      planned_tasks INTEGER NOT NULL DEFAULT 0,
      base_planned_tasks INTEGER NOT NULL DEFAULT 0,
      base_computed_tasks INTEGER NOT NULL DEFAULT 0,
      is_pro_rated INTEGER NOT NULL DEFAULT 0,
      kit_id TEXT,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (profile_id, week_number)
    );
    CREATE TABLE IF NOT EXISTS child_unit_completions (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      enrollment_id TEXT NOT NULL,
      course_id TEXT NOT NULL,
      day TEXT NOT NULL,
      week_number INTEGER,
      unit_start INTEGER NOT NULL DEFAULT 0,
      units INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      submission_id TEXT,
      day_item_id TEXT,
      notes TEXT,
      transcript TEXT,
      art_filename TEXT,
      coins_awarded INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS child_unit_completions_profile ON child_unit_completions(profile_id, day);
    CREATE INDEX IF NOT EXISTS child_unit_completions_enrollment ON child_unit_completions(enrollment_id, day);
    CREATE TABLE IF NOT EXISTS staged_mcp_proposals (
      proposal_id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      tool_name TEXT NOT NULL,
      action_kind TEXT,
      summary TEXT NOT NULL,
      diff_json TEXT NOT NULL,
      actions_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      decided_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS staged_mcp_proposals_profile ON staged_mcp_proposals(profile_id, status, created_at);
    CREATE TABLE IF NOT EXISTS curriculum_mcp_audit (
      id TEXT PRIMARY KEY,
      plane TEXT NOT NULL,
      profile_id TEXT NOT NULL,
      app_slug TEXT,
      tool_name TEXT NOT NULL,
      display_tag TEXT NOT NULL,
      summary TEXT NOT NULL,
      args_json TEXT NOT NULL DEFAULT '{}',
      mode TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS curriculum_mcp_audit_profile ON curriculum_mcp_audit(profile_id, created_at);
  `);
  seedCurriculumCatalog(sqlite);
}

export function seedCurriculumCatalog(sqlite: SqlDb, now = Date.now()): void {
  const upsertCourse = sqlite.prepare(
    `INSERT INTO curriculum_catalog (id, slug, title, subject, grade_band, is_custom, owner_profile_id, template_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 0, NULL, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET slug = excluded.slug, title = excluded.title, subject = excluded.subject,
       grade_band = excluded.grade_band, template_json = excluded.template_json, updated_at = excluded.updated_at`
  );
  for (const course of FIRST_GRADE_KIT_COURSES) {
    upsertCourse.run(course.id, course.slug, course.title, course.subject, course.gradeBand, JSON.stringify(course), now, now);
  }
  const upsertKit = sqlite.prepare(
    `INSERT INTO curriculum_kits (id, slug, title, grade_band, template_json, start_date, end_date, week_plan_json, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET slug = excluded.slug, title = excluded.title, grade_band = excluded.grade_band,
       template_json = excluded.template_json, start_date = excluded.start_date, end_date = excluded.end_date,
       week_plan_json = excluded.week_plan_json, updated_at = excluded.updated_at`
  );
  for (const meta of Object.values(KIT_META)) {
    upsertKit.run(
      meta.template.id,
      meta.template.slug,
      meta.template.title,
      meta.template.gradeBand,
      JSON.stringify(meta.template),
      meta.startDate,
      meta.endDate,
      JSON.stringify(meta.weekPlan ?? []),
      now
    );
  }
}

// ===========================================================================
// Row types & mapping
// ===========================================================================

interface EnrollmentRow {
  id: string;
  profile_id: string;
  course_id: string;
  slug: string;
  title: string;
  subject: string;
  delivery_mode: string;
  launch_target: string;
  pacing_model: string;
  total_units: number | null;
  completed_units: number;
  unit_label: string;
  weekly_pace: number;
  weekdays_json: string;
  verification_mode: string;
  reward_coins: number;
  project_slot: string | null;
  project_order: number;
  day_offset: number;
  active: number;
  is_custom: number;
  kit_id: string | null;
  sort_order: number;
  created_at: number;
  updated_at: number;
}

interface WeekRow {
  profile_id: string;
  week_number: number;
  sunday: string;
  start_date: string;
  end_date: string;
  label: string;
  is_break_week: number;
  break_reason: string | null;
  planned_tasks: number;
  base_planned_tasks: number;
  base_computed_tasks: number;
  is_pro_rated: number;
  kit_id: string | null;
}

interface CompletionRow {
  id: string;
  profile_id: string;
  enrollment_id: string;
  course_id: string;
  day: string;
  week_number: number | null;
  unit_start: number;
  units: number;
  status: string;
  submission_id: string | null;
  day_item_id: string | null;
  notes: string | null;
  transcript: string | null;
  art_filename: string | null;
  coins_awarded: number;
  created_at: number;
}

interface ProposalRow {
  proposal_id: string;
  profile_id: string;
  status: string;
  tool_name: string;
  action_kind: string | null;
  summary: string;
  diff_json: string;
  actions_json: string;
  created_at: number;
  expires_at: number;
}

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function weekdaysOf(raw: string): CurriculumWeekday[] {
  const list = parseJson<unknown>(raw, []);
  return Array.isArray(list) ? sortWeekdays(list.filter((d): d is string => typeof d === 'string')) : [];
}

function toEnrollment(row: EnrollmentRow): ChildCourseEnrollment {
  return {
    id: row.id,
    profileId: row.profile_id,
    courseId: row.course_id,
    slug: row.slug,
    title: row.title,
    subject: row.subject as CurriculumSubject,
    deliveryMode: row.delivery_mode as CurriculumDeliveryMode,
    launchTarget: row.launch_target,
    pacingModel: row.pacing_model as CurriculumPacingModel,
    totalUnits: row.total_units,
    completedUnits: row.completed_units,
    unitLabel: row.unit_label,
    weeklyPace: row.weekly_pace,
    weekdays: weekdaysOf(row.weekdays_json),
    verificationMode: row.verification_mode as CurriculumVerificationMode,
    rewardCoins: row.reward_coins,
    projectSlot: row.project_slot,
    projectOrder: row.project_order,
    active: Boolean(row.active),
    isCustom: Boolean(row.is_custom),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function toScheduleCourse(row: EnrollmentRow): ScheduleCourse {
  return {
    id: row.id,
    title: row.title,
    pacingModel: row.pacing_model as CurriculumPacingModel,
    totalUnits: row.total_units,
    completedUnits: row.completed_units,
    weeklyPace: row.weekly_pace,
    weekdays: weekdaysOf(row.weekdays_json),
    dayOffset: row.day_offset,
    projectSlot: row.project_slot,
    projectOrder: row.project_order,
    active: Boolean(row.active),
  };
}

function enrollmentRows(sqlite: SqlDb, profileId: string): EnrollmentRow[] {
  return sqlite
    .prepare('SELECT * FROM child_course_enrollments WHERE profile_id = ? ORDER BY sort_order, created_at, title')
    .all(profileId) as EnrollmentRow[];
}

function enrollmentRow(sqlite: SqlDb, profileId: string, id: string): EnrollmentRow | undefined {
  return sqlite.prepare('SELECT * FROM child_course_enrollments WHERE id = ? AND profile_id = ?').get(id, profileId) as EnrollmentRow | undefined;
}

function weekRows(sqlite: SqlDb, profileId: string): WeekRow[] {
  return sqlite.prepare('SELECT * FROM child_academic_weeks WHERE profile_id = ? ORDER BY week_number').all(profileId) as WeekRow[];
}

// ===========================================================================
// Catalog
// ===========================================================================

export interface CatalogQuery {
  subject?: string;
  grade?: string;
  q?: string;
  profileId?: string;
}

export function listCatalog(sqlite: SqlDb, query: CatalogQuery = {}): { kits: CatalogKitTemplate[]; courses: CatalogCourseTemplate[] } {
  const rows = sqlite.prepare('SELECT template_json, is_custom, owner_profile_id FROM curriculum_catalog ORDER BY is_custom, rowid').all() as Array<{
    template_json: string;
    is_custom: number;
    owner_profile_id: string | null;
  }>;
  const q = String(query.q ?? '').trim().toLowerCase();
  const subject = String(query.subject ?? '').trim();
  const grade = String(query.grade ?? '').trim();
  const courses = rows
    .filter((row) => !row.is_custom || !query.profileId || !row.owner_profile_id || row.owner_profile_id === query.profileId)
    .map((row) => cleanTemplate(parseJson<SeedCourse | null>(row.template_json, null)))
    .filter((course): course is CatalogCourseTemplate => Boolean(course))
    .filter((course) => !subject || course.subject === subject)
    .filter((course) => !grade || course.gradeBand === grade)
    .filter((course) => !q || matchesQuery(course, q));
  const kits = (sqlite.prepare('SELECT template_json FROM curriculum_kits ORDER BY rowid').all() as Array<{ template_json: string }>)
    .map((row) => parseJson<CatalogKitTemplate | null>(row.template_json, null))
    .filter((kit): kit is CatalogKitTemplate => Boolean(kit))
    .filter((kit) => !grade || kit.gradeBand === grade)
    .filter((kit) => !q || `${kit.title} ${kit.subtitle} ${kit.description ?? ''}`.toLowerCase().includes(q) || courses.some((c) => kit.courseIds.includes(c.id)));
  return { kits, courses };
}

function matchesQuery(course: CatalogCourseTemplate, q: string): boolean {
  const hay = `${course.title} ${course.subtitle ?? ''} ${course.description ?? ''} ${(course.tags ?? []).join(' ')} ${course.launchTarget} ${course.subject}`.toLowerCase();
  return q.split(/\s+/).every((word) => hay.includes(word));
}

function cleanTemplate(course: SeedCourse | null): CatalogCourseTemplate | null {
  if (!course) return null;
  const { dayOffset: _offset, projectOrder: _order, aliases: _aliases, ...rest } = course;
  return rest;
}

export function getCatalogCourse(sqlite: SqlDb, idOrSlug: string): SeedCourse | null {
  const row = sqlite.prepare('SELECT template_json FROM curriculum_catalog WHERE id = ? OR slug = ?').get(idOrSlug, idOrSlug) as
    | { template_json: string }
    | undefined;
  return row ? parseJson<SeedCourse | null>(row.template_json, null) : null;
}

export function normalizeTitle(text: string): string {
  return text
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Find a catalog course by (fuzzy) title — used by the PDF importer and the parent MCP plane. */
export function findCatalogCourseByTitle(sqlite: SqlDb, title: string): CatalogCourseTemplate | null {
  const wanted = normalizeTitle(title);
  if (!wanted) return null;
  const rows = (sqlite.prepare('SELECT template_json FROM curriculum_catalog ORDER BY is_custom, rowid').all() as Array<{ template_json: string }>)
    .map((row) => parseJson<SeedCourse | null>(row.template_json, null))
    .filter((c): c is SeedCourse => Boolean(c));
  const names = (c: SeedCourse) => [c.title, c.slug.replace(/-/g, ' '), c.subtitle ?? '', ...(c.aliases ?? [])].map(normalizeTitle).filter(Boolean);
  const exact = rows.find((c) => names(c).includes(wanted));
  if (exact) return cleanTemplate(exact);
  const contains = rows.find((c) => names(c).some((n) => n.length >= 6 && (n.includes(wanted) || wanted.includes(n))));
  if (contains) return cleanTemplate(contains);
  const words = wanted.split(' ').filter((w) => w.length > 2);
  let best: SeedCourse | null = null;
  let bestScore = 0;
  for (const course of rows) {
    const hay = new Set(normalizeTitle(course.title).split(' '));
    const score = words.filter((w) => hay.has(w)).length / Math.max(words.length, hay.size);
    if (score > bestScore) {
      bestScore = score;
      best = course;
    }
  }
  return best && bestScore >= 0.6 ? cleanTemplate(best) : null;
}

export interface CustomCourseInput {
  title: string;
  subject?: string;
  totalUnits?: number | null;
  unitLabel?: string;
  weeklyPace?: number;
  weekdays?: string[];
  launchTarget?: string;
  verificationMode?: string;
  deliveryMode?: string;
  rewardCoins?: number;
  publisherHint?: string;
  description?: string;
}

function cleanText(value: unknown, max: number): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function slugify(text: string): string {
  return normalizeTitle(text).replace(/\s+/g, '-').slice(0, 48) || 'course';
}

function asSubject(value: unknown): CurriculumSubject | null {
  const v = String(value ?? '').trim().toLowerCase().replace(/[\s&-]+/g, '_');
  if ((CURRICULUM_SUBJECTS as readonly string[]).includes(v)) return v as CurriculumSubject;
  if (v.startsWith('language') || v === 'reading' || v === 'writing') return 'language_arts';
  if (v.startsWith('history') || v === 'social_studies') return 'history';
  if (v.startsWith('thinking') || v === 'logic') return 'thinking_skills';
  return null;
}

function cleanPace(value: unknown, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.min(25, Math.round(n * 100) / 100);
}

function cleanCoins(value: unknown, fallback: number): number {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.min(25, n);
}

function cleanWeekdays(value: unknown): CurriculumWeekday[] | null {
  if (value == null) return null;
  if (!Array.isArray(value)) return null;
  return sortWeekdays(value.filter((d): d is string => typeof d === 'string'));
}

/** Create a parent-authored physical book / kit tracker in the catalog. */
export function createCustomCourse(sqlite: SqlDb, profileId: string, input: CustomCourseInput, now = Date.now()): CatalogCourseTemplate | { error: string } {
  const title = cleanText(input.title, 90);
  if (!title) return { error: 'Give the book or kit a title' };
  const subject = asSubject(input.subject) ?? 'language_arts';
  const totalRaw = input.totalUnits == null ? null : Math.floor(Number(input.totalUnits));
  const totalUnits = totalRaw && Number.isFinite(totalRaw) && totalRaw > 0 ? Math.min(2000, totalRaw) : null;
  const verification = ['auto_solver', 'voice_narration', 'photo_or_voice', 'parent_signoff'].includes(String(input.verificationMode))
    ? (input.verificationMode as CurriculumVerificationMode)
    : 'parent_signoff';
  const delivery = ['native_app', 'content_pack', 'hybrid_companion', 'maker_quest'].includes(String(input.deliveryMode))
    ? (input.deliveryMode as CurriculumDeliveryMode)
    : 'hybrid_companion';
  const launch = /^[a-z0-9-]{1,48}$/.test(String(input.launchTarget ?? '')) ? String(input.launchTarget) : SUBJECT_DEFAULT_TARGET[subject];
  const slug = `custom-${slugify(title)}-${crypto.randomUUID().slice(0, 6)}`;
  const course: CatalogCourseTemplate = {
    id: `cat-${slug}`,
    slug,
    title,
    subject,
    gradeBand: '1',
    deliveryMode: delivery,
    launchTarget: launch,
    pacingModel: totalUnits ? 'finite_units' : 'unlimited_skill',
    totalUnits,
    unitLabel: cleanText(input.unitLabel, 24) || (totalUnits ? 'page' : 'session'),
    defaultWeeklyPace: cleanPace(input.weeklyPace, 1),
    defaultWeekdays: cleanWeekdays(input.weekdays) ?? [],
    verificationMode: verification,
    rewardCoins: cleanCoins(input.rewardCoins, DEFAULT_REWARD_COINS),
    isCustom: true,
    publisherHint: cleanText(input.publisherHint, 60) || undefined,
    description: cleanText(input.description, 240) || 'Custom hybrid tracker for a physical book or kit.',
    tags: ['custom'],
  };
  sqlite
    .prepare(
      `INSERT INTO curriculum_catalog (id, slug, title, subject, grade_band, is_custom, owner_profile_id, template_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`
    )
    .run(course.id, course.slug, course.title, course.subject, course.gradeBand, profileId, JSON.stringify(course), now, now);
  return course;
}

// ===========================================================================
// Enrollments
// ===========================================================================

export interface EnrollOptions {
  courseId?: string | null;
  customCourse?: CustomCourseInput | null;
  weeklyPace?: number;
  weekdays?: string[];
  rewardCoins?: number;
  kitId?: string | null;
  dayOffset?: number;
  projectOrder?: number;
  now?: number;
}

export function enrollCourse(sqlite: SqlDb, profileId: string, options: EnrollOptions): { ok: true; enrollment: ChildCourseEnrollment } | { ok: false; error: string } {
  const now = options.now ?? Date.now();
  let template: SeedCourse | null = null;
  if (options.customCourse && typeof options.customCourse === 'object') {
    const created = createCustomCourse(sqlite, profileId, options.customCourse, now);
    if ('error' in created) return { ok: false, error: created.error };
    template = created;
  } else if (options.courseId) {
    template = getCatalogCourse(sqlite, String(options.courseId));
  }
  if (!template) return { ok: false, error: 'Pick a course from the catalog or describe a custom book' };
  ensurePlan(sqlite, profileId, now);
  const result = upsertEnrollment(sqlite, profileId, template, options, now);
  refreshPlannedTasks(sqlite, profileId, now);
  return { ok: true, enrollment: toEnrollment(result) };
}

function upsertEnrollment(sqlite: SqlDb, profileId: string, template: SeedCourse, options: EnrollOptions, now: number): EnrollmentRow {
  const weekdays = cleanWeekdays(options.weekdays) ?? template.defaultWeekdays ?? [];
  const pace = cleanPace(options.weeklyPace, template.defaultWeeklyPace);
  const coins = cleanCoins(options.rewardCoins, template.rewardCoins ?? DEFAULT_REWARD_COINS);
  const existing = sqlite.prepare('SELECT * FROM child_course_enrollments WHERE profile_id = ? AND course_id = ?').get(profileId, template.id) as
    | EnrollmentRow
    | undefined;
  const order = options.projectOrder ?? template.projectOrder ?? 0;
  if (existing) {
    sqlite
      .prepare(
        `UPDATE child_course_enrollments SET active = 1, weekly_pace = ?, weekdays_json = ?, reward_coins = ?, kit_id = COALESCE(?, kit_id),
           day_offset = COALESCE(?, day_offset), project_order = ?, updated_at = ? WHERE id = ?`
      )
      .run(pace, JSON.stringify(weekdays), coins, options.kitId ?? null, options.dayOffset ?? null, order, now, existing.id);
    return enrollmentRow(sqlite, profileId, existing.id)!;
  }
  const id = `enr-${crypto.randomUUID()}`;
  const sortRow = sqlite.prepare('SELECT COALESCE(MAX(sort_order), -1) AS n FROM child_course_enrollments WHERE profile_id = ?').get(profileId) as { n: number };
  sqlite
    .prepare(
      `INSERT INTO child_course_enrollments
        (id, profile_id, course_id, slug, title, subject, delivery_mode, launch_target, pacing_model, total_units, completed_units, unit_label,
         weekly_pace, weekdays_json, verification_mode, reward_coins, project_slot, project_order, day_offset, active, is_custom, kit_id, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      profileId,
      template.id,
      template.slug,
      template.title,
      template.subject,
      template.deliveryMode,
      template.launchTarget,
      template.pacingModel,
      template.totalUnits,
      template.unitLabel,
      pace,
      JSON.stringify(weekdays),
      template.verificationMode,
      coins,
      template.projectSlot ?? null,
      order,
      options.dayOffset ?? template.dayOffset ?? 0,
      template.isCustom ? 1 : 0,
      options.kitId ?? null,
      Number(sortRow?.n ?? -1) + 1,
      now,
      now
    );
  return enrollmentRow(sqlite, profileId, id)!;
}

export interface EnrollmentPatch {
  weeklyPace?: number;
  weekdays?: string[];
  rewardCoins?: number;
  active?: boolean;
  projectOrder?: number;
  completedUnits?: number;
  dayOffset?: number;
}

export function updateEnrollment(
  sqlite: SqlDb,
  profileId: string,
  id: string,
  patch: EnrollmentPatch,
  now = Date.now()
): { ok: true; enrollment: ChildCourseEnrollment } | { ok: false; error: string } {
  const row = enrollmentRow(sqlite, profileId, id);
  if (!row) return { ok: false, error: 'That course is not on this explorer’s plan' };
  const weekdays = cleanWeekdays(patch.weekdays);
  const completed =
    patch.completedUnits === undefined
      ? row.completed_units
      : Math.max(0, Math.min(row.total_units ?? 100_000, Math.floor(Number(patch.completedUnits) || 0)));
  const order = patch.projectOrder === undefined ? row.project_order : Math.max(0, Math.floor(Number(patch.projectOrder) || 0));
  const offset = patch.dayOffset === undefined ? row.day_offset : Math.max(0, Math.floor(Number(patch.dayOffset) || 0)) % 5;
  sqlite
    .prepare(
      `UPDATE child_course_enrollments SET weekly_pace = ?, weekdays_json = ?, reward_coins = ?, active = ?, project_order = ?, completed_units = ?, day_offset = ?, updated_at = ?
       WHERE id = ? AND profile_id = ?`
    )
    .run(
      patch.weeklyPace === undefined ? row.weekly_pace : cleanPace(patch.weeklyPace, row.weekly_pace),
      JSON.stringify(weekdays ?? weekdaysOf(row.weekdays_json)),
      patch.rewardCoins === undefined ? row.reward_coins : cleanCoins(patch.rewardCoins, row.reward_coins),
      patch.active === undefined ? row.active : patch.active ? 1 : 0,
      order,
      completed,
      offset,
      now,
      id,
      profileId
    );
  refreshPlannedTasks(sqlite, profileId, now);
  return { ok: true, enrollment: toEnrollment(enrollmentRow(sqlite, profileId, id)!) };
}

export function unenrollCourse(sqlite: SqlDb, profileId: string, id: string, now = Date.now()): { ok: true; removed: ChildCourseEnrollment } | { ok: false; error: string } {
  const row = enrollmentRow(sqlite, profileId, id);
  if (!row) return { ok: false, error: 'That course is not on this explorer’s plan' };
  sqlite.prepare('DELETE FROM child_course_enrollments WHERE id = ? AND profile_id = ?').run(id, profileId);
  refreshPlannedTasks(sqlite, profileId, now);
  return { ok: true, removed: toEnrollment(row) };
}

export function listEnrollments(sqlite: SqlDb, profileId: string): ChildCourseEnrollment[] {
  return enrollmentRows(sqlite, profileId).map(toEnrollment);
}

export function findEnrollmentByTitle(sqlite: SqlDb, profileId: string, text: string): ChildCourseEnrollment | null {
  const wanted = normalizeTitle(text);
  if (!wanted) return null;
  const rows = enrollmentRows(sqlite, profileId);
  const hit =
    rows.find((r) => normalizeTitle(r.title) === wanted || r.slug === text || r.id === text) ??
    rows.find((r) => normalizeTitle(r.title).includes(wanted) || wanted.includes(normalizeTitle(r.title))) ??
    rows.find((r) => wanted.split(' ').filter((w) => w.length > 3).some((w) => normalizeTitle(r.title).split(' ').includes(w)));
  return hit ? toEnrollment(hit) : null;
}

/** Rotate flexible courses so each weekday carries a similar load. */
export function balanceDays(sqlite: SqlDb, profileId: string, now = Date.now()): WeekdayLoadMap {
  const rows = enrollmentRows(sqlite, profileId);
  const courses = rows.map(toScheduleCourse);
  const pinned = new Set(rows.filter((r) => getCatalogCourse(sqlite, r.course_id)?.dayOffset !== undefined).map((r) => r.id));
  const offsets = balanceDayOffsets(courses, pinned);
  const update = sqlite.prepare('UPDATE child_course_enrollments SET day_offset = ?, updated_at = ? WHERE id = ? AND profile_id = ?');
  for (const [id, offset] of offsets) update.run(offset, now, id, profileId);
  refreshPlannedTasks(sqlite, profileId, now);
  return weekdayLoadFor(enrollmentRows(sqlite, profileId).map(toScheduleCourse));
}

/** Reorder a sequential project slot (e.g. the Friday craft queue). */
export function queueProjects(sqlite: SqlDb, profileId: string, order: string[], now = Date.now()): { ok: true } | { ok: false; error: string } {
  const rows = enrollmentRows(sqlite, profileId);
  const update = sqlite.prepare('UPDATE child_course_enrollments SET project_order = ?, updated_at = ? WHERE id = ? AND profile_id = ?');
  let position = 1;
  for (const ref of order) {
    const row = rows.find((r) => r.id === ref || r.slug === ref || r.course_id === ref || normalizeTitle(r.title) === normalizeTitle(ref));
    if (!row || !row.project_slot) continue;
    update.run(position, now, row.id, profileId);
    position += 1;
  }
  if (position === 1) return { ok: false, error: 'None of those projects are in a project slot' };
  refreshPlannedTasks(sqlite, profileId, now);
  return { ok: true };
}

// ===========================================================================
// Academic calendar (41 weeks)
// ===========================================================================

function defaultAcademicStart(now: number): string {
  const today = localIsoDay(now);
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  return `${month >= 7 ? year : year - 1}-09-01`;
}

/** Ensure a profile has a calendar; creates a generic 41-week plan if missing. */
export function ensurePlan(sqlite: SqlDb, profileId: string, now = Date.now()): void {
  const exists = sqlite.prepare('SELECT 1 AS x FROM child_academic_weeks WHERE profile_id = ? LIMIT 1').get(profileId);
  if (exists) return;
  const start = defaultAcademicStart(now);
  const span = daysBetween(FIRST_GRADE_KIT_START, FIRST_GRADE_KIT_END);
  rebuildWeeks(sqlite, profileId, { startDate: start, endDate: addDays(start, span), kitId: null, breakWeeks: FIRST_GRADE_KIT.defaultBreakWeeks, now });
}

interface RebuildOptions {
  startDate: string;
  endDate: string;
  kitId: string | null;
  breakWeeks: number[];
  /** Canonical planned counts (Timberdoodle export) per week, index 0 = week 1. */
  basePlanned?: number[];
  /** Breaks the canonical counts were generated with (defaults to `breakWeeks`). */
  baseBreakWeeks?: number[];
  breakReasons?: Map<number, string>;
  now?: number;
}

function rebuildWeeks(sqlite: SqlDb, profileId: string, options: RebuildOptions): void {
  const now = options.now ?? Date.now();
  const frames = buildWeekFrames(options.startDate, options.endDate);
  const courses = enrollmentRows(sqlite, profileId).map(toScheduleCourse);
  const baseBreaks = new Set(options.baseBreakWeeks ?? options.breakWeeks);
  const baseProjection = projectYear(courses, frames, baseBreaks);
  const breaks = new Set(options.breakWeeks);
  sqlite.prepare('DELETE FROM child_academic_weeks WHERE profile_id = ?').run(profileId);
  const insert = sqlite.prepare(
    `INSERT INTO child_academic_weeks
      (profile_id, week_number, sunday, start_date, end_date, label, is_break_week, break_reason, planned_tasks, base_planned_tasks, base_computed_tasks, is_pro_rated, kit_id, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`
  );
  frames.forEach((frame, index) => {
    const computed = baseProjection[index]?.total ?? 0;
    const canonical = options.basePlanned?.[index];
    const isBreak = breaks.has(frame.weekNumber);
    insert.run(
      profileId,
      frame.weekNumber,
      frame.sunday,
      frame.startDate,
      frame.endDate,
      frame.label,
      isBreak ? 1 : 0,
      isBreak ? options.breakReasons?.get(frame.weekNumber) ?? defaultBreakReason(frame) : null,
      typeof canonical === 'number' ? canonical : computed,
      computed,
      frame.isProRated ? 1 : 0,
      options.kitId,
      now
    );
  });
  refreshPlannedTasks(sqlite, profileId, now);
}

function defaultBreakReason(frame: PlanWeekFrame): string {
  const month = Number(frame.sunday.slice(5, 7));
  if (month === 12 || (month === 1 && Number(frame.sunday.slice(8, 10)) <= 3)) return 'Winter break';
  if (month === 11) return 'Thanksgiving break';
  if (month === 3 || month === 4) return 'Spring break';
  return 'Family break';
}

function planFrames(sqlite: SqlDb, profileId: string): { frames: PlanWeekFrame[]; rows: WeekRow[] } {
  const rows = weekRows(sqlite, profileId);
  if (rows.length === 0) return { frames: [], rows };
  return { frames: buildWeekFrames(rows[0].start_date, rows[rows.length - 1].end_date), rows };
}

/**
 * Re-flow planned task counts: canonical base + (projection now − projection
 * at seeding). Break weeks are 0; finite pointers pause across breaks.
 */
export function refreshPlannedTasks(sqlite: SqlDb, profileId: string, now = Date.now()): void {
  const { frames, rows } = planFrames(sqlite, profileId);
  if (rows.length === 0) return;
  const breaks = new Set(rows.filter((r) => r.is_break_week).map((r) => r.week_number));
  const projection = projectYear(enrollmentRows(sqlite, profileId).map(toScheduleCourse), frames, breaks);
  const update = sqlite.prepare('UPDATE child_academic_weeks SET planned_tasks = ?, updated_at = ? WHERE profile_id = ? AND week_number = ?');
  for (const row of rows) {
    const computedNow = projection.find((p) => p.weekNumber === row.week_number)?.total ?? 0;
    const planned = row.is_break_week ? 0 : Math.max(0, row.base_planned_tasks + computedNow - row.base_computed_tasks);
    if (planned !== row.planned_tasks) update.run(planned, now, profileId, row.week_number);
  }
}

export function setBreakWeek(
  sqlite: SqlDb,
  profileId: string,
  weekNumber: number,
  isBreakWeek: boolean,
  reason?: string | null,
  now = Date.now()
): { ok: true; week: AcademicWeekSummary } | { ok: false; error: string } {
  ensurePlan(sqlite, profileId, now);
  const row = sqlite.prepare('SELECT * FROM child_academic_weeks WHERE profile_id = ? AND week_number = ?').get(profileId, Math.floor(weekNumber)) as WeekRow | undefined;
  if (!row) return { ok: false, error: `Week ${weekNumber} is not on this plan` };
  sqlite
    .prepare('UPDATE child_academic_weeks SET is_break_week = ?, break_reason = ?, updated_at = ? WHERE profile_id = ? AND week_number = ?')
    .run(isBreakWeek ? 1 : 0, isBreakWeek ? cleanText(reason, 60) || 'Family break' : null, now, profileId, row.week_number);
  refreshPlannedTasks(sqlite, profileId, now);
  const updated = sqlite.prepare('SELECT * FROM child_academic_weeks WHERE profile_id = ? AND week_number = ?').get(profileId, row.week_number) as WeekRow;
  return { ok: true, week: toWeekSummary(updated, completedByWeek(sqlite, profileId)) };
}

export interface KitEnrollOptions {
  startDate?: string;
  breakWeeks?: number[];
  now?: number;
}

export function enrollKit(sqlite: SqlDb, profileId: string, kitId: string, options: KitEnrollOptions = {}): { ok: true; enrolled: number } | { ok: false; error: string } {
  const now = options.now ?? Date.now();
  const meta = KIT_META[kitId] ?? Object.values(KIT_META).find((m) => m.template.slug === kitId);
  if (!meta) return { ok: false, error: 'That kit is not in the store' };
  const start = isIsoDate(options.startDate) ? options.startDate : meta.startDate;
  const end = start === meta.startDate ? meta.endDate : addDays(start, daysBetween(meta.startDate, meta.endDate));
  const templates = meta.template.courseIds.map((id) => getCatalogCourse(sqlite, id)).filter((c): c is SeedCourse => Boolean(c));
  for (const template of templates) upsertEnrollment(sqlite, profileId, template, { kitId: meta.template.id }, now);
  // Balance flexible courses across the week (pinned hints like the poem batching stay put).
  const rows = enrollmentRows(sqlite, profileId).filter((r) => r.kit_id === meta.template.id);
  const pinned = new Set(rows.filter((r) => templates.find((t) => t.id === r.course_id)?.dayOffset !== undefined).map((r) => r.id));
  const offsets = balanceDayOffsets(rows.map(toScheduleCourse), pinned);
  const update = sqlite.prepare('UPDATE child_course_enrollments SET day_offset = ? WHERE id = ?');
  for (const [id, offset] of offsets) update.run(offset, id);
  const breakWeeks = Array.isArray(options.breakWeeks)
    ? [...new Set(options.breakWeeks.map((w) => Math.floor(Number(w))).filter((w) => w >= 1 && w <= 60))]
    : meta.template.defaultBreakWeeks;
  rebuildWeeks(sqlite, profileId, {
    startDate: start,
    endDate: end,
    kitId: meta.template.id,
    breakWeeks,
    basePlanned: start === meta.startDate ? meta.weekPlan : undefined,
    baseBreakWeeks: start === meta.startDate ? meta.template.defaultBreakWeeks : breakWeeks,
    now,
  });
  return { ok: true, enrolled: templates.length };
}

/** Replace the calendar with an imported plan (e.g. a Timberdoodle export). */
export function applyImportedCalendar(
  sqlite: SqlDb,
  profileId: string,
  input: { startDate: string; endDate: string; weeks: Array<{ weekNumber: number; plannedTasks: number; isBreakWeek: boolean }>; kitId?: string | null },
  now = Date.now()
): void {
  const frames = buildWeekFrames(input.startDate, input.endDate);
  const breakWeeks = input.weeks.filter((w) => w.isBreakWeek).map((w) => w.weekNumber);
  const basePlanned = frames.map((frame) => input.weeks.find((w) => w.weekNumber === frame.weekNumber)?.plannedTasks ?? 0);
  rebuildWeeks(sqlite, profileId, {
    startDate: input.startDate,
    endDate: input.endDate,
    kitId: input.kitId ?? null,
    breakWeeks,
    basePlanned,
    now,
  });
}

function completedByWeek(sqlite: SqlDb, profileId: string): Map<number, number> {
  const map = new Map<number, number>();
  for (const row of sqlite
    .prepare(
      `SELECT week_number, COALESCE(SUM(units), 0) AS n FROM child_unit_completions
       WHERE profile_id = ? AND status IN ('done', 'staged_review', 'approved') AND week_number IS NOT NULL GROUP BY week_number`
    )
    .all(profileId) as Array<{ week_number: number; n: number }>) {
    map.set(row.week_number, Number(row.n) || 0);
  }
  return map;
}

function toWeekSummary(row: WeekRow, completed: Map<number, number>): AcademicWeekSummary {
  return {
    profileId: row.profile_id,
    weekNumber: row.week_number,
    startDate: row.start_date,
    endDate: row.end_date,
    label: row.label,
    isBreakWeek: Boolean(row.is_break_week),
    breakReason: row.break_reason,
    plannedTasks: row.planned_tasks,
    completedTasks: completed.get(row.week_number) ?? 0,
    isProRated: Boolean(row.is_pro_rated),
  };
}

// ===========================================================================
// Daily batched assignments
// ===========================================================================

function completionsOn(sqlite: SqlDb, profileId: string, day: string): CompletionRow[] {
  return sqlite.prepare('SELECT * FROM child_unit_completions WHERE profile_id = ? AND day = ? ORDER BY created_at').all(profileId, day) as CompletionRow[];
}

const COUNTED = new Set(['done', 'staged_review', 'approved']);

function assignmentsFor(sqlite: SqlDb, profileId: string, day: string): DailyBatchedAssignment[] {
  const { frames, rows } = planFrames(sqlite, profileId);
  if (rows.length === 0) return [];
  const breaks = new Set(rows.filter((r) => r.is_break_week).map((r) => r.week_number));
  const enrollRows = enrollmentRows(sqlite, profileId);
  const completions = completionsOn(sqlite, profileId, day);
  const doneToday = new Map<string, number>();
  for (const c of completions) if (COUNTED.has(c.status)) doneToday.set(c.enrollment_id, (doneToday.get(c.enrollment_id) ?? 0) + c.units);
  const due = dueOnDate(enrollRows.map(toScheduleCourse), frames, breaks, day, doneToday);
  return due.map(({ course, unitsDue, weekday }) => {
    const row = enrollRows.find((r) => r.id === course.id)!;
    const mine = completions.filter((c) => c.enrollment_id === row.id);
    const unitsCompletedToday = doneToday.get(row.id) ?? 0;
    const staged = [...mine].reverse().find((c) => c.status === 'staged_review');
    let status: DailyAssignmentStatus = 'todo';
    if (staged) status = 'staged_review';
    else if (unitsCompletedToday >= unitsDue && mine.some((c) => c.status === 'approved')) status = 'approved';
    else if (unitsCompletedToday >= unitsDue) status = 'done';
    else if (unitsCompletedToday > 0 || mine.some((c) => c.status === 'in_progress')) status = 'in_progress';
    return {
      enrollmentId: row.id,
      courseId: row.course_id,
      slug: row.slug,
      title: row.title,
      subject: row.subject as CurriculumSubject,
      deliveryMode: row.delivery_mode as CurriculumDeliveryMode,
      launchTarget: row.launch_target,
      currentUnitStart: Math.max(0, row.completed_units - unitsCompletedToday) + 1,
      unitLabel: row.unit_label,
      unitsDueToday: unitsDue,
      unitsCompletedToday,
      totalCourseUnits: row.total_units,
      completedCourseUnits: row.completed_units,
      status,
      rewardCoins: row.reward_coins,
      verificationMode: row.verification_mode as CurriculumVerificationMode,
      stagedSubmissionId: staged?.submission_id ?? null,
      weekday,
    };
  });
}

export interface TodaySnapshot {
  profileId: string;
  day: string;
  weekNumber: number;
  weekLabel: string;
  isBreakWeek: boolean;
  assignments: DailyBatchedAssignment[];
}

export function getToday(sqlite: SqlDb, profileId: string, now = Date.now()): TodaySnapshot {
  syncCurriculumSubmissions(sqlite, profileId, now);
  const day = localIsoDay(now);
  const { frames, rows } = planFrames(sqlite, profileId);
  const weekNumber = currentWeekNumber(frames, day);
  const row = rows.find((r) => r.week_number === weekNumber);
  const inPlan = Boolean(frameForDate(frames, day));
  return {
    profileId,
    day,
    weekNumber,
    weekLabel: row?.label ?? `Week ${weekNumber}`,
    isBreakWeek: inPlan && Boolean(row?.is_break_week),
    assignments: assignmentsFor(sqlite, profileId, day),
  };
}

export function buildPlan(sqlite: SqlDb, profileId: string, options: { now?: number; week?: number } = {}): ChildAcademicPlan {
  const now = options.now ?? Date.now();
  ensurePlan(sqlite, profileId, now);
  syncCurriculumSubmissions(sqlite, profileId, now);
  const { frames, rows } = planFrames(sqlite, profileId);
  const today = localIsoDay(now);
  const currentWeek = currentWeekNumber(frames, today);
  let assignmentDay = today;
  if (options.week && Number.isFinite(options.week) && options.week !== currentWeek) {
    const frame = frames.find((f) => f.weekNumber === Math.floor(Number(options.week)));
    if (frame?.schoolDays[0]) assignmentDay = frame.schoolDays[0];
  }
  const completed = completedByWeek(sqlite, profileId);
  const weeks = rows.map((row) => toWeekSummary(row, completed));
  const enrollRows = enrollmentRows(sqlite, profileId);
  const totalCompleted = Number(
    (
      sqlite
        .prepare(`SELECT COALESCE(SUM(units), 0) AS n FROM child_unit_completions WHERE profile_id = ? AND status IN ('done', 'staged_review', 'approved')`)
        .get(profileId) as { n: number }
    ).n
  );
  return {
    profileId,
    kitId: rows[0]?.kit_id ?? null,
    startDate: rows[0]?.start_date ?? today,
    endDate: rows[rows.length - 1]?.end_date ?? today,
    totalWeeks: Math.max(1, rows.length),
    currentWeekNumber: currentWeek,
    weekdayLoad: weekdayLoadFor(enrollRows.map(toScheduleCourse)),
    weeks,
    enrollments: enrollRows.map(toEnrollment),
    todayAssignments: assignmentsFor(sqlite, profileId, assignmentDay),
    totalPlannedTasks: weeks.reduce((sum, w) => sum + w.plannedTasks, 0),
    totalCompletedTasks: totalCompleted,
  };
}

// ===========================================================================
// Progress, staging & homeschool review integration
// ===========================================================================

export interface ProgressInput {
  enrollmentId: string;
  unitsDelta?: number;
  unitNumber?: number;
  status?: string;
  notes?: string;
  transcript?: string;
  artFilename?: string;
}

export interface ProgressDeps {
  now?: number;
  /** Pays verified solver completions (never used for staged work). */
  pay?: (profileId: string, coins: number, note: string, appSlug: string | null) => { awarded: number; balance: number | null };
  coins?: (profileId: string) => number | null;
}

export type ProgressResult =
  | { ok: true; assignment: DailyBatchedAssignment; coinsAwarded: number; balance: number | null; submissionId?: string; completionId: string }
  | { ok: false; error: string };

export function recordProgress(sqlite: SqlDb, profileId: string, input: ProgressInput, deps: ProgressDeps = {}): ProgressResult {
  const now = deps.now ?? Date.now();
  const row = enrollmentRow(sqlite, profileId, String(input.enrollmentId ?? ''));
  if (!row || !row.active) return { ok: false, error: 'That course is not on today’s plan' };
  ensurePlan(sqlite, profileId, now);
  const day = localIsoDay(now);
  const { frames } = planFrames(sqlite, profileId);
  const weekNumber = frameForDate(frames, day)?.weekNumber ?? null;
  const requested = String(input.status ?? 'done');
  const status = ['todo', 'in_progress', 'staged_review', 'done', 'approved'].includes(requested) ? requested : 'done';
  if (status === 'approved') return { ok: false, error: 'Only a grown-up can approve work' };
  const notes = cleanText(input.notes, 600) || null;
  const transcript = String(input.transcript ?? '').trim().slice(0, 8000) || null;
  const artFilename = cleanText(input.artFilename, 120) || null;
  const id = `cmp-${crypto.randomUUID()}`;
  const unitStart = row.completed_units + 1;

  if (status === 'in_progress' || status === 'todo') {
    sqlite
      .prepare(
        `INSERT INTO child_unit_completions (id, profile_id, enrollment_id, course_id, day, week_number, unit_start, units, status, notes, transcript, art_filename, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'in_progress', ?, ?, ?, ?, ?)`
      )
      .run(id, profileId, row.id, row.course_id, day, weekNumber, unitStart, notes, transcript, artFilename, now, now);
    return finish(0, undefined);
  }

  const delta = input.unitsDelta === undefined ? 1 : Math.floor(Number(input.unitsDelta));
  let units = Number.isFinite(delta) ? Math.max(0, Math.min(20, delta)) : 1;
  if (row.total_units != null) units = Math.min(units, Math.max(0, row.total_units - row.completed_units));
  if (units === 0 && row.total_units != null && row.completed_units >= row.total_units) {
    return { ok: false, error: `${row.title} is already complete — amazing work!` };
  }
  const needsReview = status === 'staged_review' || row.verification_mode !== 'auto_solver';
  sqlite.prepare('UPDATE child_course_enrollments SET completed_units = completed_units + ?, updated_at = ? WHERE id = ?').run(units, now, row.id);

  if (needsReview) {
    const staged = stageHomeschoolWork(sqlite, profileId, row, { day, unitStart, units, transcript, notes, artFilename, now });
    sqlite
      .prepare(
        `INSERT INTO child_unit_completions (id, profile_id, enrollment_id, course_id, day, week_number, unit_start, units, status, submission_id, day_item_id, notes, transcript, art_filename, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'staged_review', ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, profileId, row.id, row.course_id, day, weekNumber, unitStart, units, staged.submissionId, staged.dayItemId, notes, transcript, artFilename, now, now);
    return finish(0, staged.submissionId);
  }

  sqlite
    .prepare(
      `INSERT INTO child_unit_completions (id, profile_id, enrollment_id, course_id, day, week_number, unit_start, units, status, notes, transcript, art_filename, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'done', ?, ?, ?, ?, ?)`
    )
    .run(id, profileId, row.id, row.course_id, day, weekNumber, unitStart, units, notes, transcript, artFilename, now, now);

  // Verified solver completion: pay once per course per day when today's batch is met.
  let coinsAwarded = 0;
  const assignment = assignmentsFor(sqlite, profileId, day).find((a) => a.enrollmentId === row.id);
  const alreadyPaid = sqlite
    .prepare('SELECT COALESCE(SUM(coins_awarded), 0) AS n FROM child_unit_completions WHERE enrollment_id = ? AND day = ?')
    .get(row.id, day) as { n: number };
  if (assignment && assignment.unitsCompletedToday >= assignment.unitsDueToday && Number(alreadyPaid.n) === 0 && row.reward_coins > 0 && deps.pay) {
    const paidToday = sqlite
      .prepare(`SELECT COALESCE(SUM(coins_awarded), 0) AS n FROM child_unit_completions WHERE profile_id = ? AND day = ? AND status = 'done'`)
      .get(profileId, day) as { n: number };
    const budget = Math.max(0, Math.min(row.reward_coins, CURRICULUM_DIRECT_DAILY_CAP - Number(paidToday.n)));
    if (budget > 0) {
      const paid = deps.pay(profileId, budget, `${row.title}: ${assignment.unitsDueToday} ${row.unit_label}${assignment.unitsDueToday === 1 ? '' : 's'} done`, row.launch_target);
      coinsAwarded = paid.awarded;
      sqlite.prepare('UPDATE child_unit_completions SET coins_awarded = ? WHERE id = ?').run(coinsAwarded, id);
    }
  }
  return finish(coinsAwarded, undefined);

  function finish(coinsAwarded: number, submissionId: string | undefined): ProgressResult {
    const fresh = enrollmentRow(sqlite, profileId, row!.id)!;
    const assignment =
      assignmentsFor(sqlite, profileId, day).find((a) => a.enrollmentId === fresh.id) ?? syntheticAssignment(sqlite, fresh, day, submissionId);
    return {
      ok: true,
      assignment,
      coinsAwarded,
      balance: deps.coins ? deps.coins(profileId) : null,
      ...(submissionId ? { submissionId } : {}),
      completionId: id,
    };
  }
}

function syntheticAssignment(sqlite: SqlDb, row: EnrollmentRow, day: string, submissionId?: string): DailyBatchedAssignment {
  const mine = completionsOn(sqlite, row.profile_id, day).filter((c) => c.enrollment_id === row.id);
  const doneToday = mine.filter((c) => COUNTED.has(c.status)).reduce((sum, c) => sum + c.units, 0);
  const staged = [...mine].reverse().find((c) => c.status === 'staged_review');
  return {
    enrollmentId: row.id,
    courseId: row.course_id,
    slug: row.slug,
    title: row.title,
    subject: row.subject as CurriculumSubject,
    deliveryMode: row.delivery_mode as CurriculumDeliveryMode,
    launchTarget: row.launch_target,
    currentUnitStart: Math.max(0, row.completed_units - doneToday) + 1,
    unitLabel: row.unit_label,
    unitsDueToday: 0,
    unitsCompletedToday: doneToday,
    totalCourseUnits: row.total_units,
    completedCourseUnits: row.completed_units,
    status: staged ? 'staged_review' : doneToday > 0 ? 'done' : mine.length > 0 ? 'in_progress' : 'todo',
    rewardCoins: row.reward_coins,
    verificationMode: row.verification_mode as CurriculumVerificationMode,
    stagedSubmissionId: staged?.submission_id ?? submissionId ?? null,
    weekday: undefined,
  };
}

/**
 * Put staged curriculum work into the existing homeschool review queue: a
 * `turn_in` checklist item worth the course reward plus a pending
 * `work_submission`. Parent approval (existing route) pays +15 and logs the
 * work into the homeschool records.
 */
function stageHomeschoolWork(
  sqlite: SqlDb,
  profileId: string,
  row: EnrollmentRow,
  input: { day: string; unitStart: number; units: number; transcript: string | null; notes: string | null; artFilename: string | null; now: number }
): { submissionId: string; dayItemId: string } {
  const subject = HOMESCHOOL_SUBJECT[row.subject as CurriculumSubject] ?? 'reading';
  const unitText =
    input.units > 1 ? `${row.unit_label}s ${input.unitStart}–${input.unitStart + input.units - 1}` : `${row.unit_label} ${input.unitStart}`;
  const title = `${row.title} · ${unitText}`.slice(0, 80);
  const dayItemId = crypto.randomUUID();
  const submissionId = crypto.randomUUID();
  const coins = Math.min(25, Math.max(0, row.reward_coins));
  const sort = sqlite.prepare('SELECT COALESCE(MAX(sort_order), 0) AS n FROM checklist_day_item WHERE profile_id = ? AND day = ?').get(profileId, input.day) as { n: number };
  sqlite
    .prepare(
      `INSERT INTO checklist_day_item
        (id, profile_id, day, template_id, sort_order, kind, title, subject, coins, app_slug, skill_id, target_minutes, target_count, tool, status, progress_minutes, progress_count, coins_awarded, submission_id, parent_note, sticker_id, announce, updated_at)
       VALUES (?, ?, ?, NULL, ?, 'turn_in', ?, ?, ?, ?, NULL, NULL, NULL, ?, 'turned_in', 0, 0, 0, ?, NULL, NULL, 'homeschool-04', ?)`
    )
    .run(dayItemId, profileId, input.day, Number(sort?.n ?? 0) + 1, title, subject, coins, row.launch_target, row.launch_target, submissionId, input.now);
  const body = [input.transcript, input.notes].filter(Boolean).join('\n\n') || null;
  sqlite
    .prepare(
      `INSERT INTO work_submission
        (id, profile_id, day_item_id, day, tool, title, subject, folder, filename, body_text, status, announce, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', NULL, ?)`
    )
    .run(
      submissionId,
      profileId,
      dayItemId,
      input.day,
      row.launch_target,
      title,
      subject,
      input.artFilename ? 'My Art' : null,
      input.artFilename,
      body,
      input.now
    );
  return { submissionId, dayItemId };
}

/** Pull parent decisions from the homeschool review queue back into curriculum progress. */
export function syncCurriculumSubmissions(sqlite: SqlDb, profileId: string, now = Date.now()): void {
  const staged = sqlite
    .prepare(`SELECT * FROM child_unit_completions WHERE profile_id = ? AND status = 'staged_review' AND submission_id IS NOT NULL`)
    .all(profileId) as CompletionRow[];
  for (const completion of staged) {
    const work = sqlite.prepare('SELECT status, coins_awarded FROM work_submission WHERE id = ?').get(completion.submission_id) as
      | { status: string; coins_awarded: number }
      | undefined;
    if (!work || work.status === 'pending') continue;
    if (work.status === 'approved') {
      sqlite
        .prepare(`UPDATE child_unit_completions SET status = 'approved', coins_awarded = ?, updated_at = ? WHERE id = ?`)
        .run(work.coins_awarded, now, completion.id);
    } else {
      sqlite.prepare(`UPDATE child_unit_completions SET status = 'returned', updated_at = ? WHERE id = ?`).run(now, completion.id);
      sqlite
        .prepare('UPDATE child_course_enrollments SET completed_units = MAX(0, completed_units - ?), updated_at = ? WHERE id = ?')
        .run(completion.units, now, completion.enrollment_id);
    }
  }
}

export function getCompletion(sqlite: SqlDb, id: string): CompletionRow | undefined {
  return sqlite.prepare('SELECT * FROM child_unit_completions WHERE id = ?').get(id) as CompletionRow | undefined;
}

// ===========================================================================
// Staged MCP proposals (Plane B) — never mutate until the parent applies
// ===========================================================================

export type EducationCurationMutation =
  | {
      kind: 'set_grade_enabled';
      gradeBand: EducationGradeBand;
      enabled: boolean;
      isPrimary?: boolean;
      labelTag?: 'Core' | 'Stretch' | 'Review' | null;
    }
  | {
      kind: 'update_subject_curation';
      gradeBand: EducationGradeBand;
      subject: EducationSubjectSlug;
      enabled?: boolean;
      allowKidPractice?: boolean;
      addQuickRules?: CompassQuickRuleId[];
      removeQuickRules?: CompassQuickRuleId[];
      quickRules?: CompassQuickRuleId[];
      compassInstructions?: string;
      appendInstruction?: string;
      rigorTier?: 'core' | 'honors';
    }
  | {
      kind: 'set_global_compass_notes';
      globalCompassNotes: string;
    };

export type CurriculumAction =
  | { kind: 'set_break'; weekNumber: number; isBreakWeek: boolean; reason?: string | null }
  | { kind: 'enroll'; courseId?: string | null; customCourse?: CustomCourseInput | null; weeklyPace?: number; weekdays?: string[]; rewardCoins?: number }
  | { kind: 'unenroll'; enrollmentId: string }
  | { kind: 'update'; enrollmentId: string; patch: EnrollmentPatch }
  | { kind: 'enroll_kit'; kitId: string; startDate?: string; breakWeeks?: number[] }
  | { kind: 'balance_days' }
  | { kind: 'queue_projects'; order: string[] }
  | {
      kind: 'import_plan';
      startDate: string;
      endDate: string;
      kitId?: string | null;
      weeks: Array<{ weekNumber: number; plannedTasks: number; isBreakWeek: boolean }>;
      courses: Array<{ courseId?: string | null; customCourse?: CustomCourseInput | null; weeklyPace: number; weekdays: string[] }>;
    }
  | { kind: 'education_curation'; mutations: EducationCurationMutation[] }
  | { kind: 'noop' };

export function applyActions(sqlite: SqlDb, profileId: string, actions: CurriculumAction[], now = Date.now()): { ok: true } | { ok: false; error: string } {
  ensurePlan(sqlite, profileId, now);
  sqlite.exec('SAVEPOINT curriculum_apply');
  try {
    for (const action of actions) {
      const res = applyOne(sqlite, profileId, action, now);
      if (!res.ok) {
        sqlite.exec('ROLLBACK TO curriculum_apply');
        sqlite.exec('RELEASE curriculum_apply');
        return res;
      }
    }
    sqlite.exec('RELEASE curriculum_apply');
    return { ok: true };
  } catch (err) {
    sqlite.exec('ROLLBACK TO curriculum_apply');
    sqlite.exec('RELEASE curriculum_apply');
    return { ok: false, error: err instanceof Error ? err.message : 'Could not update the plan' };
  }
}

function applyOne(sqlite: SqlDb, profileId: string, action: CurriculumAction, now: number): { ok: true } | { ok: false; error: string } {
  switch (action.kind) {
    case 'set_break': {
      const res = setBreakWeek(sqlite, profileId, action.weekNumber, action.isBreakWeek, action.reason, now);
      return res.ok ? { ok: true } : res;
    }
    case 'enroll': {
      const res = enrollCourse(sqlite, profileId, { ...action, now });
      return res.ok ? { ok: true } : res;
    }
    case 'unenroll': {
      const res = unenrollCourse(sqlite, profileId, action.enrollmentId, now);
      return res.ok ? { ok: true } : res;
    }
    case 'update': {
      const res = updateEnrollment(sqlite, profileId, action.enrollmentId, action.patch, now);
      return res.ok ? { ok: true } : res;
    }
    case 'enroll_kit': {
      const res = enrollKit(sqlite, profileId, action.kitId, { startDate: action.startDate, breakWeeks: action.breakWeeks, now });
      return res.ok ? { ok: true } : res;
    }
    case 'balance_days':
      balanceDays(sqlite, profileId, now);
      return { ok: true };
    case 'queue_projects':
      return queueProjects(sqlite, profileId, action.order, now);
    case 'import_plan': {
      for (const course of action.courses) {
        const res = enrollCourse(sqlite, profileId, {
          courseId: course.courseId ?? null,
          customCourse: course.customCourse ?? null,
          weeklyPace: course.weeklyPace,
          weekdays: course.weekdays.length > 0 ? course.weekdays : undefined,
          kitId: action.kitId ?? null,
          now,
        });
        if (!res.ok) return res;
      }
      const kitRows = enrollmentRows(sqlite, profileId).filter((r) => r.active);
      const pinned = new Set(kitRows.filter((r) => getCatalogCourse(sqlite, r.course_id)?.dayOffset !== undefined).map((r) => r.id));
      const offsets = balanceDayOffsets(kitRows.map(toScheduleCourse), pinned);
      const update = sqlite.prepare('UPDATE child_course_enrollments SET day_offset = ? WHERE id = ?');
      for (const [id, offset] of offsets) update.run(offset, id);
      applyImportedCalendar(sqlite, profileId, { startDate: action.startDate, endDate: action.endDate, weeks: action.weeks, kitId: action.kitId }, now);
      return { ok: true };
    }
    case 'education_curation': {
      ensureChildEducationSeeded(sqlite, profileId);
      for (const mut of action.mutations) {
        if (mut.kind === 'set_grade_enabled') {
          updateChildGrades(sqlite, profileId, {
            grades: [
              {
                gradeBand: mut.gradeBand,
                enabled: mut.enabled,
                ...(mut.isPrimary !== undefined ? { isPrimary: mut.isPrimary } : {}),
                ...(mut.labelTag !== undefined ? { labelTag: mut.labelTag } : {}),
              },
            ],
          });
        } else if (mut.kind === 'set_global_compass_notes') {
          updateChildGrades(sqlite, profileId, {
            globalCompassNotes: mut.globalCompassNotes,
          });
        } else if (mut.kind === 'update_subject_curation') {
          const cur = getSubjectCuration(sqlite, profileId, mut.gradeBand, mut.subject);
          let nextRules = mut.quickRules ? [...mut.quickRules] : [...cur.quickRules];
          if (mut.addQuickRules) {
            for (const r of mut.addQuickRules) {
              if (!nextRules.includes(r)) nextRules.push(r);
            }
          }
          if (mut.removeQuickRules) {
            const rem = new Set(mut.removeQuickRules);
            nextRules = nextRules.filter((r) => !rem.has(r));
          }
          let nextInstr = cur.compassInstructions;
          if (mut.compassInstructions !== undefined) {
            nextInstr = mut.compassInstructions;
          } else if (mut.appendInstruction) {
            nextInstr = nextInstr
              ? `${nextInstr}; ${mut.appendInstruction}`.slice(0, 600)
              : mut.appendInstruction.slice(0, 600);
          }
          updateSubjectCuration(sqlite, profileId, mut.gradeBand, mut.subject, {
            ...(mut.enabled !== undefined ? { enabled: mut.enabled } : {}),
            ...(mut.allowKidPractice !== undefined ? { allowKidPractice: mut.allowKidPractice } : {}),
            quickRules: nextRules,
            compassInstructions: nextInstr,
            ...(mut.rigorTier ? { rigorTier: mut.rigorTier } : {}),
          });
        }
      }
      return { ok: true };
    }
    case 'noop':
      return { ok: true };
    default:
      return { ok: false, error: 'Unknown plan change' };
  }
}

/** Dry-run actions inside a savepoint and roll back — exact before/after diff with zero side effects. */
export function simulateActions(
  sqlite: SqlDb,
  profileId: string,
  actions: CurriculumAction[],
  now = Date.now()
): { ok: true; before: ChildAcademicPlan; after: ChildAcademicPlan } | { ok: false; error: string; before: ChildAcademicPlan } {
  const before = buildPlan(sqlite, profileId, { now });
  sqlite.exec('SAVEPOINT curriculum_simulate');
  try {
    const res = applyActions(sqlite, profileId, actions, now);
    if (!res.ok) return { ok: false, error: res.error, before };
    const after = buildPlan(sqlite, profileId, { now });
    return { ok: true, before, after };
  } finally {
    sqlite.exec('ROLLBACK TO curriculum_simulate');
    sqlite.exec('RELEASE curriculum_simulate');
  }
}

export interface StageProposalInput {
  profileId: string;
  toolName: string;
  mcpCalls: string[];
  summary: string;
  actions: CurriculumAction[];
  actionKind?: string;
  details?: Record<string, unknown>;
  coursesAffected?: string[];
  now?: number;
}

export function stageProposal(sqlite: SqlDb, input: StageProposalInput): { ok: true; proposal: ScheduleMutationDiff } | { ok: false; error: string } {
  const now = input.now ?? Date.now();
  const sim = simulateActions(sqlite, input.profileId, input.actions, now);
  if (!sim.ok) return { ok: false, error: sim.error };
  const affectedWeeks = sim.after.weeks
    .filter((week) => {
      const prior = sim.before.weeks.find((w) => w.weekNumber === week.weekNumber);
      return !prior || prior.plannedTasks !== week.plannedTasks || prior.isBreakWeek !== week.isBreakWeek;
    })
    .map((week) => week.weekNumber);
  const beforeIds = new Set(sim.before.enrollments.map((e) => `${e.id}:${e.weeklyPace}:${e.weekdays.join(',')}:${e.active}:${e.projectOrder}`));
  const changedCourses = sim.after.enrollments.filter((e) => !beforeIds.has(`${e.id}:${e.weeklyPace}:${e.weekdays.join(',')}:${e.active}:${e.projectOrder}`)).map((e) => e.title);
  const removed = sim.before.enrollments.filter((e) => !sim.after.enrollments.some((a) => a.id === e.id)).map((e) => e.title);
  const proposal: ScheduleMutationDiff = {
    proposalId: `prop-${crypto.randomUUID()}`,
    profileId: input.profileId,
    summary: input.summary,
    mcpCalls: input.mcpCalls,
    weekdayLoadBefore: sim.before.weekdayLoad,
    weekdayLoadAfter: sim.after.weekdayLoad,
    affectedWeeks,
    coursesAffected: input.coursesAffected ?? [...new Set([...changedCourses, ...removed])].slice(0, 40),
    status: 'pending',
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + PROPOSAL_TTL_MS).toISOString(),
    actionKind: input.actionKind ?? input.toolName,
    details: {
      ...(input.details ?? {}),
      totalPlannedBefore: sim.before.totalPlannedTasks,
      totalPlannedAfter: sim.after.totalPlannedTasks,
    },
  };
  sqlite
    .prepare(`UPDATE staged_mcp_proposals SET status = 'expired', decided_at = ? WHERE profile_id = ? AND status = 'pending'`)
    .run(now, input.profileId);
  sqlite
    .prepare(
      `INSERT INTO staged_mcp_proposals (proposal_id, profile_id, status, tool_name, action_kind, summary, diff_json, actions_json, created_at, expires_at)
       VALUES (?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(proposal.proposalId, input.profileId, input.toolName, proposal.actionKind ?? null, input.summary, JSON.stringify(proposal), JSON.stringify(input.actions), now, now + PROPOSAL_TTL_MS);
  return { ok: true, proposal };
}

function toProposal(row: ProposalRow): ScheduleMutationDiff {
  const diff = parseJson<ScheduleMutationDiff>(row.diff_json, {} as ScheduleMutationDiff);
  return { ...diff, status: row.status as ScheduleMutationDiff['status'] };
}

function expireStale(sqlite: SqlDb, now: number): void {
  sqlite.prepare(`UPDATE staged_mcp_proposals SET status = 'expired', decided_at = ? WHERE status = 'pending' AND expires_at <= ?`).run(now, now);
}

export function getPendingProposal(sqlite: SqlDb, profileId: string, now = Date.now()): ScheduleMutationDiff | null {
  expireStale(sqlite, now);
  const row = sqlite
    .prepare(`SELECT * FROM staged_mcp_proposals WHERE profile_id = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 1`)
    .get(profileId) as ProposalRow | undefined;
  return row ? toProposal(row) : null;
}

export function getProposal(sqlite: SqlDb, proposalId: string, now = Date.now()): (ScheduleMutationDiff & { toolName: string }) | null {
  expireStale(sqlite, now);
  const row = sqlite.prepare('SELECT * FROM staged_mcp_proposals WHERE proposal_id = ?').get(proposalId) as ProposalRow | undefined;
  return row ? { ...toProposal(row), toolName: row.tool_name } : null;
}

export function applyProposal(
  sqlite: SqlDb,
  proposalId: string,
  now = Date.now()
): { ok: true; proposal: ScheduleMutationDiff; plan: ChildAcademicPlan } | { ok: false; error: string; code?: number } {
  expireStale(sqlite, now);
  const row = sqlite.prepare('SELECT * FROM staged_mcp_proposals WHERE proposal_id = ?').get(proposalId) as ProposalRow | undefined;
  if (!row) return { ok: false, error: 'That proposal was not found', code: 404 };
  if (row.status !== 'pending') return { ok: false, error: `That proposal is already ${row.status}`, code: 409 };
  const actions = parseJson<CurriculumAction[]>(row.actions_json, []);
  const res = applyActions(sqlite, row.profile_id, actions, now);
  if (!res.ok) return { ok: false, error: res.error, code: 400 };
  sqlite.prepare(`UPDATE staged_mcp_proposals SET status = 'applied', decided_at = ? WHERE proposal_id = ?`).run(now, proposalId);
  const fresh = sqlite.prepare('SELECT * FROM staged_mcp_proposals WHERE proposal_id = ?').get(proposalId) as ProposalRow;
  return { ok: true, proposal: toProposal(fresh), plan: buildPlan(sqlite, row.profile_id, { now }) };
}

export function cancelProposal(sqlite: SqlDb, proposalId: string, now = Date.now()): { ok: true; proposal: ScheduleMutationDiff } | { ok: false; error: string; code?: number } {
  const row = sqlite.prepare('SELECT * FROM staged_mcp_proposals WHERE proposal_id = ?').get(proposalId) as ProposalRow | undefined;
  if (!row) return { ok: false, error: 'That proposal was not found', code: 404 };
  if (row.status === 'pending') {
    sqlite.prepare(`UPDATE staged_mcp_proposals SET status = 'cancelled', decided_at = ? WHERE proposal_id = ?`).run(now, proposalId);
  }
  const fresh = sqlite.prepare('SELECT * FROM staged_mcp_proposals WHERE proposal_id = ?').get(proposalId) as ProposalRow;
  return { ok: true, proposal: toProposal(fresh) };
}

export function proposalProfile(sqlite: SqlDb, proposalId: string): string | null {
  const row = sqlite.prepare('SELECT profile_id FROM staged_mcp_proposals WHERE proposal_id = ?').get(proposalId) as { profile_id: string } | undefined;
  return row?.profile_id ?? null;
}

// ===========================================================================
// MCP audit log (both planes)
// ===========================================================================

export function recordMcpAudit(
  sqlite: SqlDb,
  entry: { plane: McpPlane; profileId: string; appSlug?: string | null; toolName: string; displayTag: string; summary: string; args?: Record<string, unknown>; mode?: string; now?: number }
): McpAuditEntry {
  const now = entry.now ?? Date.now();
  const id = `mcp-${crypto.randomUUID()}`;
  sqlite
    .prepare(
      `INSERT INTO curriculum_mcp_audit (id, plane, profile_id, app_slug, tool_name, display_tag, summary, args_json, mode, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(id, entry.plane, entry.profileId, entry.appSlug ?? null, entry.toolName, entry.displayTag, entry.summary.slice(0, 500), JSON.stringify(entry.args ?? {}).slice(0, 4000), entry.mode ?? null, now);
  return {
    id,
    plane: entry.plane,
    profileId: entry.profileId,
    appSlug: entry.appSlug ?? null,
    toolName: entry.toolName,
    displayTag: entry.displayTag,
    summary: entry.summary.slice(0, 500),
    createdAt: new Date(now).toISOString(),
  };
}

export function listMcpAudit(sqlite: SqlDb, profileId: string, limit = 40): McpAuditEntry[] {
  const rows = sqlite
    .prepare('SELECT * FROM curriculum_mcp_audit WHERE profile_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?')
    .all(profileId, Math.max(1, Math.min(200, Math.floor(limit)))) as Array<{
    id: string;
    plane: string;
    profile_id: string;
    app_slug: string | null;
    tool_name: string;
    display_tag: string;
    summary: string;
    created_at: number;
  }>;
  return rows.map((row) => ({
    id: row.id,
    plane: row.plane as McpPlane,
    profileId: row.profile_id,
    appSlug: row.app_slug,
    toolName: row.tool_name,
    displayTag: row.display_tag,
    summary: row.summary,
    createdAt: new Date(row.created_at).toISOString(),
  }));
}

/** Telemetry for `curriculum.analyze_telemetry`: pace vs. plan per course. */
export function analyzeTelemetry(sqlite: SqlDb, profileId: string, now = Date.now()): Record<string, unknown> {
  const plan = buildPlan(sqlite, profileId, { now });
  const { frames, rows } = planFrames(sqlite, profileId);
  const breaks = new Set(rows.filter((r) => r.is_break_week).map((r) => r.week_number));
  const projection = projectYear(enrollmentRows(sqlite, profileId).map(toScheduleCourse), frames, breaks);
  const elapsed = projection.filter((p) => p.weekNumber < plan.currentWeekNumber);
  const courses = plan.enrollments
    .filter((e) => e.active)
    .map((e) => {
      const expected = elapsed.reduce((sum, p) => sum + (p.byCourse.get(e.id) ?? 0), 0);
      return {
        enrollmentId: e.id,
        title: e.title,
        completedUnits: e.completedUnits,
        expectedUnits: expected,
        delta: e.completedUnits - expected,
        status: e.completedUnits >= expected ? 'on_track' : e.completedUnits >= expected * 0.75 ? 'slightly_behind' : 'behind',
      };
    });
  const busiest = (Object.entries(plan.weekdayLoad) as Array<[CurriculumWeekday, number]>).sort((a, b) => b[1] - a[1])[0];
  return {
    currentWeekNumber: plan.currentWeekNumber,
    totalPlannedTasks: plan.totalPlannedTasks,
    totalCompletedTasks: plan.totalCompletedTasks,
    weekdayLoad: plan.weekdayLoad,
    busiestDay: busiest?.[0] ?? null,
    behind: courses.filter((c) => c.status === 'behind').map((c) => c.title),
    courses,
  };
}

export { CURRICULUM_WEEKDAYS, scheduleDays };
