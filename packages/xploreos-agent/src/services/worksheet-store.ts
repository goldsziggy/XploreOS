/**
 * XploreOS v0.8 — Fillable Worksheet SQLite Store & Lifecycle Orchestrator.
 *
 * Security Invariants:
 * - `worksheet_answer_keys` is strictly isolated from `/api/kid/*`, kid PDFs, and `mcp:kid_tutor`.
 * - Kid-facing reads ALWAYS pass through `toKidSafeWorksheetDocument()`.
 * - Admin-only reads (`getWorksheetAdminDetail`) bundle `answerKey`, `latestAttempt`, and `blueprint`.
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import {
  SUBJECTS,
  WorksheetAnswerKeyEntrySchema,
  WorksheetBlueprintSchema,
  WorksheetFieldSpecSchema,
  WorksheetGradeBandSchema,
  normalizeEducationSubjectSlug,
  normalizeFollowUpMode,
  type ActiveWorksheetProgressEvent,
  type AgeTheme,
  type KidPracticeQuotaStatus,
  type ParentWorksheetGenerateRequest,
  type ParentWorksheetRefineRequest,
  type ShellWsEvent,
  type Subject,
  type WorksheetAdminDetail,
  type WorksheetAnswerKeyEntry,
  type WorksheetAttemptSummary,
  type WorksheetBlueprint,
  type WorksheetChallengeMode,
  type WorksheetDeliveryTarget,
  type WorksheetDocument,
  type WorksheetFieldGradeResult,
  type WorksheetFieldSpec,
  type WorksheetFollowUpMode,
  type WorksheetGradeBand,
  type WorksheetOcrEngine,
  type WorksheetOrigin,
  type WorksheetSmartSpark,
  type WorksheetSourceType,
  type WorksheetStatus,
} from '@xploreos/shared';
import type { SqlDb } from './screen-time.js';
import type { ChrootedDeskFs } from './desk-fs.js';
import { loadChecklist, todayBounds } from './homeschool.js';
import {
  ensureEducationCenterSchema,
  getEducationSettings,
  getKidPracticeQuotaStatus,
  normalizeGradeBand,
  recordKidPracticeAttempt,
} from './education-catalog.js';
import { resolveCompassDirectiveEnvelope } from './compass-directive-resolver.js';
import {
  cleanWorksheetPhotoBuffer,
  extractWorksheetSchema,
  ingestUploadedPdfBuffer,
} from './worksheet-ingest.js';
import { runLocalOcr } from './ocr-runner.js';
import {
  compileBlueprintWorksheetPdf,
  compileIngestedWorksheetPdf,
  compilePrintablePdfWithKey,
  generateAdaptiveFollowUpBlueprint,
  updatePdfFormValues,
} from './worksheet-pdf-builder.js';
import { gradeWorksheetSubmission } from './worksheet-grader.js';
import {
  generateWorksheetFromPrompt,
  getSmartSparksForChild,
  refineWorksheetBlueprint,
} from './worksheet-generator.js';

const SUBJECT_SET = new Set<string>(SUBJECTS);

export function ensureWorksheetSchema(sqlite: SqlDb): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS worksheets (
      id TEXT PRIMARY KEY,
      child_id TEXT NOT NULL,
      title TEXT NOT NULL,
      subject TEXT NOT NULL,
      grade_band TEXT NOT NULL,
      skill_tag TEXT NOT NULL,
      source_type TEXT NOT NULL,
      parent_worksheet_id TEXT,
      challenge_mode TEXT,
      page_count INTEGER NOT NULL,
      desk_relative_path TEXT NOT NULL,
      reward_coins INTEGER NOT NULL DEFAULT 15,
      status TEXT NOT NULL,
      fields_json TEXT NOT NULL,
      saved_values_json TEXT NOT NULL DEFAULT '{}',
      scratchwork_json TEXT,
      blueprint_json TEXT,
      extraction_engine TEXT,
      ocr_engine_used TEXT,
      word_bank_json TEXT,
      warnings_json TEXT,
      checklist_item_id TEXT,
      saved_library_only INTEGER NOT NULL DEFAULT 0,
      scheduled_for_date TEXT,
      origin TEXT NOT NULL DEFAULT 'parent_assigned',
      applied_compass_rules_json TEXT,
      oer_attribution TEXT,
      bonus_coins_awarded INTEGER NOT NULL DEFAULT 0,
      storage_dir TEXT NOT NULL,
      pdf_path TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS worksheets_child_updated ON worksheets(child_id, updated_at);

    CREATE TABLE IF NOT EXISTS worksheet_answer_keys (
      worksheet_id TEXT NOT NULL,
      field_id TEXT NOT NULL,
      accepted_answers_json TEXT NOT NULL,
      grading_mode TEXT NOT NULL,
      common_mistake_tag TEXT,
      socratic_hints_json TEXT,
      PRIMARY KEY (worksheet_id, field_id)
    );

    CREATE TABLE IF NOT EXISTS worksheet_attempts (
      attempt_id TEXT PRIMARY KEY,
      worksheet_id TEXT NOT NULL,
      child_id TEXT NOT NULL,
      auto_gradable_count INTEGER NOT NULL,
      correct_count INTEGER NOT NULL,
      missed_field_ids_json TEXT NOT NULL,
      missed_prompts_json TEXT NOT NULL,
      total_hint_count INTEGER NOT NULL DEFAULT 0,
      hints_by_field_json TEXT NOT NULL DEFAULT '{}',
      field_results_json TEXT NOT NULL DEFAULT '[]',
      saved_values_json TEXT NOT NULL DEFAULT '{}',
      scratchwork_json TEXT,
      submitted_pdf_path TEXT NOT NULL,
      submitted_at TEXT NOT NULL,
      approved_at TEXT,
      parent_note TEXT,
      coins_awarded INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS worksheet_attempts_ws ON worksheet_attempts(worksheet_id, submitted_at);
    CREATE INDEX IF NOT EXISTS idx_worksheet_attempts_child_submitted ON worksheet_attempts(child_id, submitted_at DESC);

    CREATE TABLE IF NOT EXISTS worksheet_hint_counters (
      worksheet_id TEXT NOT NULL,
      field_id TEXT NOT NULL,
      hint_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (worksheet_id, field_id)
    );
  `);

  // Safe idempotent column migrations on worksheets (v0.8.1 + v0.9)
  try {
    const wsCols = sqlite.prepare('PRAGMA table_info(worksheets)').all() as Array<{ name: string }>;
    if (wsCols.length > 0 && !wsCols.some((c) => c.name === 'word_bank_json')) {
      sqlite.exec('ALTER TABLE worksheets ADD COLUMN word_bank_json TEXT;');
    }
    if (wsCols.length > 0 && !wsCols.some((c) => c.name === 'ocr_engine_used')) {
      sqlite.exec('ALTER TABLE worksheets ADD COLUMN ocr_engine_used TEXT;');
    }
    if (wsCols.length > 0 && !wsCols.some((c) => c.name === 'saved_library_only')) {
      sqlite.exec('ALTER TABLE worksheets ADD COLUMN saved_library_only INTEGER NOT NULL DEFAULT 0;');
    }
    if (wsCols.length > 0 && !wsCols.some((c) => c.name === 'scheduled_for_date')) {
      sqlite.exec('ALTER TABLE worksheets ADD COLUMN scheduled_for_date TEXT;');
    }
    if (wsCols.length > 0 && !wsCols.some((c) => c.name === 'origin')) {
      sqlite.exec("ALTER TABLE worksheets ADD COLUMN origin TEXT NOT NULL DEFAULT 'parent_assigned';");
    }
    if (wsCols.length > 0 && !wsCols.some((c) => c.name === 'applied_compass_rules_json')) {
      sqlite.exec('ALTER TABLE worksheets ADD COLUMN applied_compass_rules_json TEXT;');
    }
    if (wsCols.length > 0 && !wsCols.some((c) => c.name === 'oer_attribution')) {
      sqlite.exec('ALTER TABLE worksheets ADD COLUMN oer_attribution TEXT;');
    }
    if (wsCols.length > 0 && !wsCols.some((c) => c.name === 'bonus_coins_awarded')) {
      sqlite.exec('ALTER TABLE worksheets ADD COLUMN bonus_coins_awarded INTEGER NOT NULL DEFAULT 0;');
    }
  } catch {
    // Ignore when worksheets table is unavailable
  }

  // Safe idempotent column migration on checklist_day_item
  try {
    const cols = sqlite.prepare('PRAGMA table_info(checklist_day_item)').all() as Array<{ name: string }>;
    if (cols.length > 0 && !cols.some((c) => c.name === 'worksheet_id')) {
      sqlite.exec('ALTER TABLE checklist_day_item ADD COLUMN worksheet_id TEXT;');
    }
  } catch {
    // Ignore when homeschool table is not initialized in standalone unit tests
  }
}

interface WorksheetRow {
  id: string;
  child_id: string;
  title: string;
  subject: string;
  grade_band: string;
  skill_tag: string;
  source_type: string;
  parent_worksheet_id: string | null;
  challenge_mode: string | null;
  page_count: number;
  desk_relative_path: string;
  reward_coins: number;
  status: string;
  fields_json: string;
  saved_values_json: string;
  scratchwork_json: string | null;
  blueprint_json: string | null;
  extraction_engine: string | null;
  ocr_engine_used: string | null;
  word_bank_json: string | null;
  warnings_json: string | null;
  checklist_item_id: string | null;
  saved_library_only?: number;
  scheduled_for_date?: string | null;
  origin?: string | null;
  applied_compass_rules_json?: string | null;
  oer_attribution?: string | null;
  bonus_coins_awarded?: number | null;
  storage_dir: string;
  pdf_path: string;
  created_at: string;
  updated_at: string;
}

interface AnswerKeyRow {
  worksheet_id: string;
  field_id: string;
  accepted_answers_json: string;
  grading_mode: string;
  common_mistake_tag: string | null;
  socratic_hints_json: string | null;
}

interface AttemptRow {
  attempt_id: string;
  worksheet_id: string;
  child_id: string;
  auto_gradable_count: number;
  correct_count: number;
  missed_field_ids_json: string;
  missed_prompts_json: string;
  total_hint_count: number;
  hints_by_field_json: string;
  field_results_json: string;
  saved_values_json: string;
  scratchwork_json: string | null;
  submitted_pdf_path: string;
  submitted_at: string;
  approved_at: string | null;
  parent_note: string | null;
  coins_awarded: number;
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function normalizeHomeschoolSubject(raw: string): Subject {
  const low = String(raw ?? '').trim().toLowerCase();
  if (SUBJECT_SET.has(low)) return low as Subject;
  if (low.includes('math') || low.includes('arith')) return 'math';
  if (low.includes('read') || low.includes('phon')) return 'reading';
  if (low.includes('writ') || low.includes('spell')) return 'writing';
  if (low.includes('sci')) return 'science';
  if (low.includes('hist')) return 'reading';
  if (low.includes('typ')) return 'typing';
  if (low.includes('bible')) return 'bible';
  if (low.includes('logic')) return 'logic';
  return 'math';
}

export function sanitizeWorksheetFilename(title: string): string {
  const stem = String(title ?? '')
    .trim()
    .replace(/\.pdf$/i, '')
    .replace(/[^a-zA-Z0-9._ -]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return `${stem || 'Worksheet'}.pdf`;
}

function toKidSafeDocument(row: WorksheetRow, mode: 'kid' | 'admin' = 'kid'): WorksheetDocument {
  const fields = safeJsonParse<WorksheetFieldSpec[]>(row.fields_json, []);
  const savedValues = safeJsonParse<Record<string, string>>(row.saved_values_json, {});
  const parsedScratchwork = row.scratchwork_json
    ? safeJsonParse<Record<string, string> | undefined>(row.scratchwork_json, undefined)
    : undefined;
  const scratchworkDataUrls =
    parsedScratchwork && Object.keys(parsedScratchwork).length > 0 ? parsedScratchwork : undefined;
  const rawWordBank = row.word_bank_json
    ? safeJsonParse<string[] | undefined>(row.word_bank_json, undefined)
    : undefined;
  const wordBank = Array.isArray(rawWordBank)
    ? rawWordBank.map((w) => String(w).trim()).filter(Boolean)
    : undefined;
  const pageCount = Math.max(1, row.page_count || 1);
  const previewPrefix = mode === 'admin' ? `/api/admin/worksheets/${row.id}` : `/api/kid/worksheets/${row.id}`;
  const previewPageUrls = Array.from(
    { length: pageCount },
    (_, i) => `${previewPrefix}/page/${i}.png`
  );

  const appliedRulesRaw = row.applied_compass_rules_json
    ? safeJsonParse<string[] | undefined>(row.applied_compass_rules_json, undefined)
    : undefined;
  const appliedCompassRulesSummary = Array.isArray(appliedRulesRaw)
    ? appliedRulesRaw.map((r) => String(r).trim()).filter(Boolean)
    : undefined;
  const rawOrigin = row.origin ?? 'parent_assigned';
  const origin: WorksheetOrigin =
    rawOrigin === 'subject_shelf' || rawOrigin === 'kid_practice' || rawOrigin === 'starter_oer'
      ? rawOrigin
      : 'parent_assigned';

  return {
    id: row.id,
    childId: row.child_id,
    title: row.title,
    subject: row.subject,
    gradeBand: (['K', '1', '2', '3', '4'].includes(row.grade_band) ? row.grade_band : '1') as WorksheetGradeBand,
    skillTag: row.skill_tag,
    sourceType: row.source_type as WorksheetSourceType,
    ...(row.parent_worksheet_id ? { parentWorksheetId: row.parent_worksheet_id } : {}),
    ...(row.challenge_mode ? { challengeMode: row.challenge_mode as WorksheetChallengeMode } : {}),
    pageCount,
    deskRelativePath: row.desk_relative_path,
    rewardCoins: row.reward_coins,
    status: row.status as WorksheetStatus,
    fields,
    ...(wordBank && wordBank.length > 0 ? { wordBank } : {}),
    savedValues,
    ...(scratchworkDataUrls ? { scratchworkDataUrls } : {}),
    previewPageUrls,
    pdfUrl: `${previewPrefix}/pdf`,
    checklistItemId: row.checklist_item_id ?? null,
    savedLibraryOnly: Boolean(row.saved_library_only),
    scheduledForDate: row.scheduled_for_date ?? null,
    origin,
    ...(appliedCompassRulesSummary && appliedCompassRulesSummary.length > 0
      ? { appliedCompassRulesSummary }
      : {}),
    ...(row.oer_attribution ? { oerAttribution: row.oer_attribution } : {}),
    ...(typeof row.bonus_coins_awarded === 'number' ? { bonusCoinsAwarded: row.bonus_coins_awarded } : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toAnswerKeyEntries(rows: AnswerKeyRow[]): WorksheetAnswerKeyEntry[] {
  return rows.map((r) => {
    const acceptedAnswers = safeJsonParse<string[]>(r.accepted_answers_json, []);
    const hints = r.socratic_hints_json
      ? safeJsonParse<string[] | undefined>(r.socratic_hints_json, undefined)
      : undefined;
    const socraticHintSeeds: [string, string, string] | undefined =
      Array.isArray(hints) && hints.length >= 3
        ? [String(hints[0]), String(hints[1]), String(hints[2])]
        : undefined;
    return {
      fieldId: r.field_id,
      acceptedAnswers,
      gradingMode: r.grading_mode as WorksheetAnswerKeyEntry['gradingMode'],
      ...(r.common_mistake_tag ? { commonMistakeTag: r.common_mistake_tag } : {}),
      ...(socraticHintSeeds ? { socraticHintSeeds } : {}),
    };
  });
}

function toAttemptSummary(row: AttemptRow, ws?: WorksheetRow): WorksheetAttemptSummary {
  const pageCount = Math.max(1, ws?.page_count ?? 1);
  return {
    attemptId: row.attempt_id,
    worksheetId: row.worksheet_id,
    childId: row.child_id,
    ...(ws
      ? {
          worksheetTitle: ws.title,
          deskRelativePath: ws.desk_relative_path,
          subject: ws.subject,
          skillTag: ws.skill_tag,
          gradeBand: (['K', '1', '2', '3', '4'].includes(ws.grade_band) ? ws.grade_band : '1') as WorksheetGradeBand,
          rewardCoins: ws.reward_coins,
          previewPageUrls: Array.from(
            { length: pageCount },
            (_, i) => `/api/admin/worksheets/${ws.id}/page/${i}.png`
          ),
        }
      : {}),
    autoGradableCount: row.auto_gradable_count,
    correctCount: row.correct_count,
    missedFieldIds: safeJsonParse<string[]>(row.missed_field_ids_json, []),
    missedPromptsSummary: safeJsonParse<string[]>(row.missed_prompts_json, []),
    totalHintCount: row.total_hint_count,
    hintsByField: safeJsonParse<Record<string, number>>(row.hints_by_field_json, {}),
    fieldResults: safeJsonParse<WorksheetFieldGradeResult[]>(row.field_results_json, []),
    savedValues: safeJsonParse<Record<string, string>>(row.saved_values_json, {}),
    ...(row.scratchwork_json && row.scratchwork_json !== '{}'
      ? { scratchworkDataUrls: safeJsonParse<Record<string, string>>(row.scratchwork_json, {}) }
      : {}),
    submittedPdfUrl: `/api/admin/worksheets/${row.worksheet_id}/pdf`,
    submittedAt: row.submitted_at,
    ...(row.approved_at ? { approvedAt: row.approved_at } : {}),
    parentNote: row.parent_note ?? null,
    coinsAwarded: row.coins_awarded,
  };
}

// ============================================================================
// Pure SQLite Query Helpers (Safe for MCP & Services)
// ============================================================================

const KID_VISIBLE_STATUS_SQL = `status IN ('assigned', 'in_progress', 'submitted', 'approved')`;

export function nextSchoolDayIso(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + 1);
  // Advance Saturday (6) or Sunday (0) to Monday
  while (d.getDay() === 0 || d.getDay() === 6) {
    d.setDate(d.getDate() + 1);
  }
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function ensureChecklistItemForWorksheet(
  sqlite: SqlDb,
  row: { id: string; child_id: string; title: string; subject: string; checklist_item_id: string | null },
  rewardCoins: number,
  nowMs: number
): string | null {
  const bounds = todayBounds(nowMs);
  try {
    loadChecklist(sqlite, row.child_id, bounds.day, { now: nowMs });
  } catch {
    // Ignore if checklist tables aren't initialized
  }

  let checklistItemId = row.checklist_item_id;
  try {
    const subject = normalizeHomeschoolSubject(row.subject);
    sqlite
      .prepare(
        `INSERT INTO checklist_day (profile_id, day, bonus_coins, bonus_awarded, customized)
         VALUES (?, ?, 0, 0, 1)
         ON CONFLICT(profile_id, day) DO UPDATE SET customized = 1`
      )
      .run(row.child_id, bounds.day);

    const existingItem = checklistItemId
      ? (sqlite
          .prepare('SELECT id FROM checklist_day_item WHERE id = ?')
          .get(checklistItemId) as { id: string } | undefined)
      : undefined;

    if (existingItem) {
      sqlite
        .prepare(
          `UPDATE checklist_day_item
           SET title = ?, subject = ?, coins = ?, app_slug = 'xplore-preview', tool = 'xplore-preview', worksheet_id = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(row.title.slice(0, 80), subject, rewardCoins, row.id, nowMs, existingItem.id);
    } else {
      checklistItemId = `chk-ws-${crypto.randomUUID().slice(0, 10)}`;
      const maxOrderRow = sqlite
        .prepare('SELECT COALESCE(MAX(sort_order), -1) AS max_sort FROM checklist_day_item WHERE profile_id = ? AND day = ?')
        .get(row.child_id, bounds.day) as { max_sort: number };
      const sortOrder = (maxOrderRow?.max_sort ?? -1) + 1;
      sqlite
        .prepare(
          `INSERT INTO checklist_day_item
            (id, profile_id, day, template_id, sort_order, kind, title, subject, coins, app_slug, skill_id, target_minutes, target_count, tool, worksheet_id, status, progress_minutes, progress_count, coins_awarded, submission_id, parent_note, sticker_id, announce, updated_at)
           VALUES (?, ?, ?, NULL, ?, 'turn_in', ?, ?, ?, 'xplore-preview', NULL, NULL, 1, 'xplore-preview', ?, 'open', 0, 0, 0, NULL, NULL, NULL, NULL, ?)`
        )
        .run(
          checklistItemId,
          row.child_id,
          bounds.day,
          sortOrder,
          row.title.slice(0, 80),
          subject,
          rewardCoins,
          row.id,
          nowMs
        );
    }
  } catch {
    // Allow worksheet assignment even in isolated DBs without homeschool schema
  }
  return checklistItemId;
}

/**
 * Promotes `queued_tomorrow` worksheets whose `scheduled_for_date <= today`
 * into active `assigned` Desk/School worksheets + Today checklist items.
 */
export async function promoteQueuedWorksheetsForToday(
  sqlite: SqlDb,
  deskFs: ChrootedDeskFs,
  childId?: string,
  options: {
    todayIso?: string;
    broadcastShellEvent?: (event: ShellWsEvent) => void;
  } = {}
): Promise<WorksheetDocument[]> {
  const nowMs = Date.now();
  const todayIso = options.todayIso ?? todayBounds(nowMs).day;
  const dueRows = (childId
    ? sqlite
        .prepare(
          `SELECT * FROM worksheets
           WHERE child_id = ? AND status = 'queued_tomorrow'
             AND scheduled_for_date IS NOT NULL AND scheduled_for_date <= ?
           ORDER BY updated_at ASC`
        )
        .all(childId, todayIso)
    : sqlite
        .prepare(
          `SELECT * FROM worksheets
           WHERE status = 'queued_tomorrow'
             AND scheduled_for_date IS NOT NULL AND scheduled_for_date <= ?
           ORDER BY updated_at ASC`
        )
        .all(todayIso)) as WorksheetRow[];

  const promoted: WorksheetDocument[] = [];
  for (const row of dueRows) {
    if (!existsSync(row.pdf_path)) continue;
    const pdfBytes = await fs.readFile(row.pdf_path);
    const targetFileName = sanitizeWorksheetFilename(row.title);
    const savedDesk = await deskFs.savePdfBuffer(
      'School',
      targetFileName,
      pdfBytes,
      undefined,
      row.child_id
    );
    const checklistItemId = ensureChecklistItemForWorksheet(sqlite, row, row.reward_coins, nowMs);
    const nowIso = new Date(nowMs).toISOString();
    sqlite
      .prepare(
        `UPDATE worksheets
         SET status = 'assigned', saved_library_only = 0, scheduled_for_date = NULL,
             desk_relative_path = ?, checklist_item_id = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(savedDesk.deskRelativePath, checklistItemId ?? null, nowIso, row.id);

    options.broadcastShellEvent?.({
      type: 'WORKSHEET_UPDATED',
      profileId: row.child_id,
      worksheetId: row.id,
      status: 'assigned',
      title: row.title,
    });
    options.broadcastShellEvent?.({ type: 'CHECKLIST_UPDATED', profileId: row.child_id });
    options.broadcastShellEvent?.({ type: 'FILES_UPDATED', folder: 'School' });

    const doc = getWorksheetKidSafe(sqlite, row.id);
    if (doc) promoted.push(doc);
  }
  return promoted;
}

const WORKSHEET_LIST_COLUMNS = `
  id, child_id, title, subject, grade_band, skill_tag, source_type,
  parent_worksheet_id, challenge_mode, page_count, desk_relative_path,
  reward_coins, status, fields_json, saved_values_json, '{}' AS scratchwork_json,
  blueprint_json, extraction_engine, ocr_engine_used, word_bank_json,
  warnings_json, checklist_item_id, saved_library_only, scheduled_for_date,
  origin, applied_compass_rules_json, oer_attribution, bonus_coins_awarded,
  storage_dir, pdf_path, created_at, updated_at
`;

const ATTEMPT_LIST_COLUMNS = `
  attempt_id, worksheet_id, child_id, auto_gradable_count, correct_count,
  missed_field_ids_json, missed_prompts_json, total_hint_count, hints_by_field_json,
  field_results_json, saved_values_json, '{}' AS scratchwork_json,
  submitted_pdf_path, submitted_at, approved_at, parent_note, coins_awarded
`;

export function listWorksheetsKidSafe(sqlite: SqlDb, childId?: string): WorksheetDocument[] {
  const rows = (childId
    ? sqlite
        .prepare(
          `SELECT ${WORKSHEET_LIST_COLUMNS} FROM worksheets WHERE child_id = ? AND ${KID_VISIBLE_STATUS_SQL} ORDER BY updated_at DESC`
        )
        .all(childId)
    : sqlite
        .prepare(
          `SELECT ${WORKSHEET_LIST_COLUMNS} FROM worksheets WHERE ${KID_VISIBLE_STATUS_SQL} ORDER BY updated_at DESC`
        )
        .all()) as WorksheetRow[];
  return rows.map((r) => toKidSafeDocument(r, 'kid'));
}

export function listWorksheetsAdmin(sqlite: SqlDb, childId?: string): WorksheetAdminDetail[] {
  const rows = (childId
    ? sqlite
        .prepare(`SELECT ${WORKSHEET_LIST_COLUMNS} FROM worksheets WHERE child_id = ? ORDER BY updated_at DESC`)
        .all(childId)
    : sqlite
        .prepare(`SELECT ${WORKSHEET_LIST_COLUMNS} FROM worksheets ORDER BY updated_at DESC`)
        .all()) as WorksheetRow[];
  if (rows.length === 0) return [];

  const allKeyRows = (childId
    ? sqlite
        .prepare(
          `SELECT * FROM worksheet_answer_keys
           WHERE worksheet_id IN (SELECT id FROM worksheets WHERE child_id = ?)`
        )
        .all(childId)
    : sqlite.prepare('SELECT * FROM worksheet_answer_keys').all()) as AnswerKeyRow[];
  const keysByWorksheet = new Map<string, AnswerKeyRow[]>();
  for (const keyRow of allKeyRows) {
    const list = keysByWorksheet.get(keyRow.worksheet_id);
    if (list) {
      list.push(keyRow);
    } else {
      keysByWorksheet.set(keyRow.worksheet_id, [keyRow]);
    }
  }

  const latestAttemptRows = (childId
    ? sqlite
        .prepare(
          `SELECT ${ATTEMPT_LIST_COLUMNS}
           FROM (
             SELECT ${ATTEMPT_LIST_COLUMNS},
                    ROW_NUMBER() OVER (PARTITION BY worksheet_id ORDER BY submitted_at DESC, rowid DESC) AS rn
             FROM worksheet_attempts
             WHERE worksheet_id IN (SELECT id FROM worksheets WHERE child_id = ?)
           )
           WHERE rn = 1`
        )
        .all(childId)
    : sqlite
        .prepare(
          `SELECT ${ATTEMPT_LIST_COLUMNS}
           FROM (
             SELECT ${ATTEMPT_LIST_COLUMNS},
                    ROW_NUMBER() OVER (PARTITION BY worksheet_id ORDER BY submitted_at DESC, rowid DESC) AS rn
             FROM worksheet_attempts
           )
           WHERE rn = 1`
        )
        .all()) as AttemptRow[];
  const attemptByWorksheet = new Map<string, AttemptRow>();
  for (const attemptRow of latestAttemptRows) {
    attemptByWorksheet.set(attemptRow.worksheet_id, attemptRow);
  }

  return rows.map((row) =>
    assembleAdminDetail(row, keysByWorksheet.get(row.id) ?? [], attemptByWorksheet.get(row.id))
  );
}

export function getWorksheetKidSafe(sqlite: SqlDb, id: string): WorksheetDocument | null {
  const row = sqlite.prepare('SELECT * FROM worksheets WHERE id = ?').get(id) as WorksheetRow | undefined;
  return row ? toKidSafeDocument(row, 'kid') : null;
}

export function getWorksheetByDeskPath(
  sqlite: SqlDb,
  childId: string,
  deskRelativePath: string
): WorksheetDocument | null {
  const norm = String(deskRelativePath ?? '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/^Desk\//i, '')
    .trim();
  if (!norm) return null;

  const exact = sqlite
    .prepare('SELECT * FROM worksheets WHERE child_id = ? AND lower(desk_relative_path) = lower(?) ORDER BY updated_at DESC LIMIT 1')
    .get(childId, norm) as WorksheetRow | undefined;
  if (exact) return toKidSafeDocument(exact, 'kid');

  // Fallback match by basename inside School/
  const base = path.posix.basename(norm).toLowerCase();
  const rows = sqlite
    .prepare('SELECT * FROM worksheets WHERE child_id = ? ORDER BY updated_at DESC')
    .all(childId) as WorksheetRow[];
  const hit = rows.find((r) => path.posix.basename(r.desk_relative_path).toLowerCase() === base);
  return hit ? toKidSafeDocument(hit, 'kid') : null;
}

export function getActiveWorksheetForChild(sqlite: SqlDb, childId: string): WorksheetDocument | null {
  const row = sqlite
    .prepare(
      `SELECT * FROM worksheets WHERE child_id = ? AND status IN ('in_progress', 'assigned', 'submitted') ORDER BY updated_at DESC LIMIT 1`
    )
    .get(childId) as WorksheetRow | undefined;
  if (row) return toKidSafeDocument(row, 'kid');
  const latest = sqlite
    .prepare('SELECT * FROM worksheets WHERE child_id = ? ORDER BY updated_at DESC LIMIT 1')
    .get(childId) as WorksheetRow | undefined;
  return latest ? toKidSafeDocument(latest, 'kid') : null;
}

function assembleAdminDetail(
  row: WorksheetRow,
  keyRows: AnswerKeyRow[],
  attemptRow: AttemptRow | undefined
): WorksheetAdminDetail {
  const blueprint = row.blueprint_json
    ? safeJsonParse<WorksheetBlueprint | null>(row.blueprint_json, null)
    : null;
  const warnings = safeJsonParse<string[]>(row.warnings_json, []);

  return {
    worksheet: toKidSafeDocument(row, 'admin'),
    answerKey: toAnswerKeyEntries(keyRows),
    latestAttempt: attemptRow ? toAttemptSummary(attemptRow, row) : null,
    ...(blueprint ? { blueprint } : {}),
    ...(row.extraction_engine
      ? {
          extractionEngine: row.extraction_engine as WorksheetAdminDetail['extractionEngine'],
        }
      : {}),
    ...(row.ocr_engine_used
      ? {
          ocrEngineUsed: row.ocr_engine_used as WorksheetOcrEngine,
        }
      : {}),
    warnings,
  };
}

function buildAdminDetail(
  sqlite: SqlDb,
  row: WorksheetRow,
  includeScratchwork = true
): WorksheetAdminDetail {
  const keyRows = sqlite
    .prepare('SELECT * FROM worksheet_answer_keys WHERE worksheet_id = ?')
    .all(row.id) as AnswerKeyRow[];
  const attemptCols = includeScratchwork ? '*' : ATTEMPT_LIST_COLUMNS;
  const attemptRow = sqlite
    .prepare(`SELECT ${attemptCols} FROM worksheet_attempts WHERE worksheet_id = ? ORDER BY submitted_at DESC LIMIT 1`)
    .get(row.id) as AttemptRow | undefined;

  return assembleAdminDetail(row, keyRows, attemptRow);
}

export function getWorksheetAdminDetail(sqlite: SqlDb, id: string): WorksheetAdminDetail | null {
  const row = sqlite.prepare('SELECT * FROM worksheets WHERE id = ?').get(id) as WorksheetRow | undefined;
  return row ? buildAdminDetail(sqlite, row) : null;
}

export function getHintCountsByField(sqlite: SqlDb, worksheetId: string): Record<string, number> {
  const rows = sqlite
    .prepare('SELECT field_id, hint_count FROM worksheet_hint_counters WHERE worksheet_id = ?')
    .all(worksheetId) as Array<{ field_id: string; hint_count: number }>;
  const out: Record<string, number> = {};
  for (const r of rows) {
    if (r.hint_count > 0) out[r.field_id] = r.hint_count;
  }
  return out;
}

export function incrementWorksheetHintCounter(
  sqlite: SqlDb,
  worksheetId: string,
  fieldId: string
): number {
  const nowIso = new Date().toISOString();
  sqlite
    .prepare(
      `INSERT INTO worksheet_hint_counters (worksheet_id, field_id, hint_count, updated_at)
       VALUES (?, ?, 1, ?)
       ON CONFLICT(worksheet_id, field_id) DO UPDATE SET
         hint_count = worksheet_hint_counters.hint_count + 1,
         updated_at = excluded.updated_at`
    )
    .run(worksheetId, fieldId, nowIso);
  const row = sqlite
    .prepare('SELECT hint_count FROM worksheet_hint_counters WHERE worksheet_id = ? AND field_id = ?')
    .get(worksheetId, fieldId) as { hint_count: number } | undefined;
  return row?.hint_count ?? 1;
}

/**
 * Kid-Safe Socratic Hint Lookup:
 * Queries ONLY `socratic_hints_json` and `common_mistake_tag` from `worksheet_answer_keys`.
 * NEVER returns `accepted_answers_json` or leaks numeric/text answers.
 */
export function getSocraticHintSeedForField(
  sqlite: SqlDb,
  worksheetId: string,
  fieldId: string,
  rung: 1 | 2 | 3
): { hint: string | null; commonMistakeTag: string | null } {
  const row = sqlite
    .prepare(
      'SELECT socratic_hints_json, common_mistake_tag FROM worksheet_answer_keys WHERE worksheet_id = ? AND field_id = ?'
    )
    .get(worksheetId, fieldId) as
    | { socratic_hints_json: string | null; common_mistake_tag: string | null }
    | undefined;
  if (!row) return { hint: null, commonMistakeTag: null };
  const seeds = safeJsonParse<string[]>(row.socratic_hints_json, []);
  const hint = seeds[Math.min(seeds.length - 1, Math.max(0, rung - 1))] ?? seeds[0] ?? null;
  return {
    hint: typeof hint === 'string' && hint.trim() ? hint.trim() : null,
    commonMistakeTag: row.common_mistake_tag ?? null,
  };
}

// ============================================================================
// WorksheetStoreService (Full Lifecycle + Filesystem + Events)
// ============================================================================

export interface WorksheetStoreDeps {
  sqlite: SqlDb;
  worksheetsRootDir: string;
  deskFs: ChrootedDeskFs;
  broadcastShellEvent: (event: ShellWsEvent) => void;
  getChildInfo?: (childId: string) => { displayName: string; theme: AgeTheme } | null;
  getChildGrades?: (childId: string) => Record<string, string>;
  isAiPaused?: () => boolean;
  payWorksheetCoins?: (
    childId: string,
    coins: number,
    note: string
  ) => { awarded: number; balance: number };
  runGrokbotJson?: (prompt: string) => Promise<string | null>;
}

export interface IngestWorksheetInput {
  childId: string;
  title?: string;
  subject?: string;
  gradeBand?: WorksheetGradeBand;
  skillTag?: string;
  rewardCoins?: number;
  sourceType?: 'camera_upload' | 'pdf_upload';
  /** Base64 image or PDF strings (supports data:...;base64,... prefix or raw base64) */
  pagesBase64?: string[];
  /** Single-page convenience alias */
  fileBase64?: string;
  mimeType?: string;
  filename?: string;
}

export interface UpdateWorksheetFieldsInput {
  title?: string;
  subject?: string;
  gradeBand?: WorksheetGradeBand;
  skillTag?: string;
  rewardCoins?: number;
  wordBank?: string[];
  fields?: WorksheetFieldSpec[];
  answerKey?: WorksheetAnswerKeyEntry[];
}

function decodeBase64Payload(raw: string): { buffer: Buffer; mimeHint: string } {
  const trimmed = String(raw ?? '').trim();
  const dataUrlMatch = /^data:([^;]+);base64,(.+)$/is.exec(trimmed);
  if (dataUrlMatch) {
    return {
      mimeHint: dataUrlMatch[1].toLowerCase(),
      buffer: Buffer.from(dataUrlMatch[2].replace(/\s+/g, ''), 'base64'),
    };
  }
  return {
    mimeHint: '',
    buffer: Buffer.from(trimmed.replace(/\s+/g, ''), 'base64'),
  };
}

function isPdfBuffer(buf: Buffer): boolean {
  return buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-';
}

export class WorksheetStoreService {
  constructor(private readonly deps: WorksheetStoreDeps) {
    ensureWorksheetSchema(this.deps.sqlite);
  }

  private getRow(id: string): WorksheetRow | null {
    const row = this.deps.sqlite
      .prepare('SELECT * FROM worksheets WHERE id = ?')
      .get(id) as WorksheetRow | undefined;
    return row ?? null;
  }

  private saveAnswerKeys(worksheetId: string, answerKey: WorksheetAnswerKeyEntry[]): void {
    const del = this.deps.sqlite.prepare('DELETE FROM worksheet_answer_keys WHERE worksheet_id = ?');
    const ins = this.deps.sqlite.prepare(
      `INSERT INTO worksheet_answer_keys
        (worksheet_id, field_id, accepted_answers_json, grading_mode, common_mistake_tag, socratic_hints_json)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    del.run(worksheetId);
    for (const entry of answerKey) {
      ins.run(
        worksheetId,
        entry.fieldId,
        JSON.stringify(entry.acceptedAnswers ?? []),
        entry.gradingMode,
        entry.commonMistakeTag ?? null,
        entry.socraticHintSeeds ? JSON.stringify(entry.socraticHintSeeds) : null
      );
    }
  }

  private resolveDeskPdfPath(childId: string, deskRelativePath: string): string | null {
    const deskRoot = this.deps.deskFs.getProfileDeskRoot(childId);
    const cleaned = deskRelativePath.replace(/\\/g, '/').replace(/^\/+/, '').replace(/^Desk\//i, '');
    if (!cleaned || cleaned.includes('..')) return null;
    const full = path.resolve(deskRoot, cleaned);
    if (!full.startsWith(path.resolve(deskRoot) + path.sep)) return null;
    return full;
  }

  getPdfPath(id: string): { pdfPath: string; title: string; childId: string } | null {
    const row = this.getRow(id);
    if (!row || !existsSync(row.pdf_path)) return null;
    return { pdfPath: row.pdf_path, title: row.title, childId: row.child_id };
  }

  getPagePreviewPath(id: string, pageIndex: number): string | null {
    const row = this.getRow(id);
    if (!row) return null;
    const idx = Math.max(0, Math.floor(pageIndex));
    const pngPath = path.join(row.storage_dir, `page-${idx}.png`);
    if (existsSync(pngPath)) return pngPath;
    const jpgPath = path.join(row.storage_dir, `page-${idx}.jpg`);
    if (existsSync(jpgPath)) return jpgPath;
    return null;
  }

  async ingestWorksheet(input: IngestWorksheetInput): Promise<WorksheetAdminDetail> {
    const rawInputs = [
      ...(Array.isArray(input.pagesBase64) ? input.pagesBase64 : []),
      ...(input.fileBase64 ? [input.fileBase64] : []),
    ].filter((s) => typeof s === 'string' && s.trim().length > 0);

    if (rawInputs.length === 0) {
      throw new Error('Provide at least one worksheet photo or PDF payload');
    }

    const id = `ws-${crypto.randomUUID().slice(0, 12)}`;
    const storageDir = path.resolve(this.deps.worksheetsRootDir, id);
    await fs.mkdir(storageDir, { recursive: true });
    const pdfPath = path.join(storageDir, 'worksheet.pdf');

    const decoded = rawInputs.map(decodeBase64Payload);
    const firstBuf = decoded[0].buffer;
    const isPdfUpload =
      input.sourceType === 'pdf_upload' ||
      decoded[0].mimeHint === 'application/pdf' ||
      (input.mimeType ?? '').toLowerCase().includes('pdf') ||
      (input.filename ?? '').toLowerCase().endsWith('.pdf') ||
      isPdfBuffer(firstBuf);

    const nowIso = new Date().toISOString();
    let title = input.title?.trim() || (input.filename ? input.filename.replace(/\.\w+$/, '').replace(/[_-]+/g, ' ').trim() : '') || 'New Fillable Worksheet';
    let subject = input.subject?.trim() || 'math';
    let gradeBand: WorksheetGradeBand = input.gradeBand ?? '1';
    let skillTag = input.skillTag?.trim() || 'general_practice';
    let pageCount = 1;
    let fields: WorksheetFieldSpec[] = [];
    let answerKey: WorksheetAnswerKeyEntry[] = [];
    let wordBank: string[] | undefined;
    let extractionEngine: WorksheetAdminDetail['extractionEngine'] = 'offline_ocr';
    let ocrEngineUsed: WorksheetOcrEngine | undefined;
    let warnings: string[] = [];
    const sourceType: WorksheetSourceType = isPdfUpload ? 'pdf_upload' : 'camera_upload';

    if (isPdfUpload) {
      const pdfRes = await ingestUploadedPdfBuffer(firstBuf, title);
      pageCount = pdfRes.pageCount;
      fields = pdfRes.fields;
      warnings = [...pdfRes.warnings];
      extractionEngine = fields.length > 0 ? 'pdf_acroform' : 'offline_ocr';
      ocrEngineUsed = fields.length > 0 ? 'pdf_acroform' : undefined;
      await fs.writeFile(pdfPath, pdfRes.sanitizedPdfBytes);

      for (let i = 0; i < pdfRes.previewPngBuffers.length; i += 1) {
        await fs.writeFile(path.join(storageDir, `page-${i}.png`), pdfRes.previewPngBuffers[i]);
      }

      // If PDF had no AcroForm fields, run hybrid OCR extraction on preview pages
      if (fields.length === 0 && pdfRes.previewPngBuffers.length > 0) {
        const extracted = await extractWorksheetSchema({
          cleanedPageBuffers: pdfRes.previewPngBuffers,
          titleHint: title,
          subjectHint: input.subject,
          gradeBandHint: gradeBand,
          grokbotRunner: this.deps.runGrokbotJson,
        });
        const extMeta = extracted as { wordBank?: string[]; ocrEngineUsed?: WorksheetOcrEngine };
        title = input.title?.trim() || extracted.title;
        subject = input.subject?.trim() || extracted.subject;
        gradeBand = input.gradeBand ?? extracted.gradeBand;
        skillTag = input.skillTag?.trim() || extracted.skillTag;
        fields = extracted.fields;
        answerKey = extracted.answerKey;
        wordBank = Array.isArray(extMeta.wordBank)
          ? extMeta.wordBank.map((w) => String(w).trim()).filter(Boolean)
          : undefined;
        extractionEngine = extracted.extractionEngine;
        ocrEngineUsed = extMeta.ocrEngineUsed ?? 'fallback';
        warnings.push(...extracted.warnings);

        // Compile fillable AcroForm widgets over the rendered page previews
        await compileIngestedWorksheetPdf({
          cleanedPageBuffers: pdfRes.previewPngBuffers,
          fields,
          outputPdfPath: pdfPath,
          title,
        });
      } else {
        answerKey = fields.map((f) => ({
          fieldId: f.id,
          acceptedAnswers: [],
          gradingMode: 'parent_rubric',
        }));
      }
    } else {
      // Camera / photo upload (single or multi-page)
      const cleanedBuffers: Buffer[] = [];
      for (let i = 0; i < decoded.length; i += 1) {
        const cleaned = await cleanWorksheetPhotoBuffer(decoded[i].buffer);
        cleanedBuffers.push(cleaned.cleanedBuffer);
        const ext = cleaned.format === 'jpeg' ? 'jpg' : 'png';
        await fs.writeFile(path.join(storageDir, `page-${i}.${ext}`), cleaned.cleanedBuffer);
        // Always ensure a PNG copy exists at page-<i>.png for consistent preview serving
        if (ext !== 'png') {
          await fs.writeFile(path.join(storageDir, `page-${i}.png`), cleaned.cleanedBuffer);
        }
      }

      const extracted = await extractWorksheetSchema({
        cleanedPageBuffers: cleanedBuffers,
        titleHint: input.title,
        subjectHint: input.subject,
        gradeBandHint: input.gradeBand,
        grokbotRunner: this.deps.runGrokbotJson,
      });
      const extMeta = extracted as { wordBank?: string[]; ocrEngineUsed?: WorksheetOcrEngine };

      title = input.title?.trim() || extracted.title;
      subject = input.subject?.trim() || extracted.subject;
      gradeBand = input.gradeBand ?? extracted.gradeBand;
      skillTag = input.skillTag?.trim() || extracted.skillTag;
      fields = extracted.fields;
      answerKey = extracted.answerKey;
      wordBank = Array.isArray(extMeta.wordBank)
        ? extMeta.wordBank.map((w) => String(w).trim()).filter(Boolean)
        : undefined;
      extractionEngine = extracted.extractionEngine;
      ocrEngineUsed = extMeta.ocrEngineUsed ?? 'fallback';
      warnings = extracted.warnings;

      const compiled = await compileIngestedWorksheetPdf({
        cleanedPageBuffers: cleanedBuffers,
        fields,
        outputPdfPath: pdfPath,
        title,
      });
      pageCount = compiled.pageCount;
    }

    const deskRelativePath = `School/${sanitizeWorksheetFilename(title)}`;
    const rewardCoins = Math.max(0, Math.min(50, Math.floor(input.rewardCoins ?? 15)));

    this.deps.sqlite
      .prepare(
        `INSERT INTO worksheets (
          id, child_id, title, subject, grade_band, skill_tag, source_type,
          parent_worksheet_id, challenge_mode, page_count, desk_relative_path,
          reward_coins, status, fields_json, saved_values_json, scratchwork_json,
          blueprint_json, extraction_engine, ocr_engine_used, word_bank_json, warnings_json, checklist_item_id,
          storage_dir, pdf_path, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 'baseline', ?, ?, ?, 'draft_confirm', ?, '{}', NULL, NULL, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.childId,
        title,
        subject,
        gradeBand,
        skillTag,
        sourceType,
        pageCount,
        deskRelativePath,
        rewardCoins,
        JSON.stringify(fields),
        extractionEngine,
        ocrEngineUsed ?? null,
        wordBank && wordBank.length > 0 ? JSON.stringify(wordBank) : null,
        JSON.stringify(warnings),
        storageDir,
        pdfPath,
        nowIso,
        nowIso
      );

    this.saveAnswerKeys(id, answerKey);
    this.deps.broadcastShellEvent({
      type: 'WORKSHEET_UPDATED',
      profileId: input.childId,
      worksheetId: id,
      status: 'draft_confirm',
      title,
    });

    return getWorksheetAdminDetail(this.deps.sqlite, id)!;
  }

  async updateWorksheetFields(
    id: string,
    patch: UpdateWorksheetFieldsInput
  ): Promise<WorksheetAdminDetail | null> {
    const row = this.getRow(id);
    if (!row) return null;

    const title = patch.title?.trim() || row.title;
    const subject = patch.subject?.trim() || row.subject;
    const gradeBand = patch.gradeBand
      ? WorksheetGradeBandSchema.parse(patch.gradeBand)
      : (row.grade_band as WorksheetGradeBand);
    const skillTag = patch.skillTag?.trim() || row.skill_tag;
    const rewardCoins =
      patch.rewardCoins !== undefined
        ? Math.max(0, Math.min(50, Math.floor(patch.rewardCoins)))
        : row.reward_coins;

    const fields: WorksheetFieldSpec[] = patch.fields
      ? patch.fields.map((f, idx) =>
          WorksheetFieldSpecSchema.parse({
            ...f,
            index: f.index ?? idx + 1,
            tabOrder: f.tabOrder ?? idx,
          })
        )
      : safeJsonParse<WorksheetFieldSpec[]>(row.fields_json, []);

    const deskRelativePath =
      row.status === 'draft_confirm'
        ? `School/${sanitizeWorksheetFilename(title)}`
        : row.desk_relative_path;

    const wordBankJson =
      patch.wordBank !== undefined
        ? (() => {
            const clean = patch.wordBank.map((w) => String(w).trim()).filter(Boolean);
            return clean.length > 0 ? JSON.stringify(clean) : null;
          })()
        : row.word_bank_json;

    const nowIso = new Date().toISOString();

    this.deps.sqlite
      .prepare(
        `UPDATE worksheets SET
          title = ?, subject = ?, grade_band = ?, skill_tag = ?, reward_coins = ?,
          desk_relative_path = ?, fields_json = ?, word_bank_json = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        title,
        subject,
        gradeBand,
        skillTag,
        rewardCoins,
        deskRelativePath,
        JSON.stringify(fields),
        wordBankJson,
        nowIso,
        id
      );

    if (patch.answerKey) {
      const validatedKeys = patch.answerKey.map((k) => WorksheetAnswerKeyEntrySchema.parse(k));
      this.saveAnswerKeys(id, validatedKeys);
    }

    // Recompile PDF when cleaned page images exist (camera uploads / re-tagged drafts)
    const cleanedBuffers: Buffer[] = [];
    for (let p = 0; p < row.page_count; p += 1) {
      const jpgPath = path.join(row.storage_dir, `page-${p}.jpg`);
      const pngPath = path.join(row.storage_dir, `page-${p}.png`);
      if (existsSync(jpgPath)) {
        cleanedBuffers.push(await fs.readFile(jpgPath));
      } else if (existsSync(pngPath) && row.source_type === 'camera_upload') {
        cleanedBuffers.push(await fs.readFile(pngPath));
      }
    }
    const savedValues = safeJsonParse<Record<string, string>>(row.saved_values_json, {});
    if (cleanedBuffers.length > 0 && row.source_type !== 'grokbot_generated') {
      await compileIngestedWorksheetPdf({
        cleanedPageBuffers: cleanedBuffers,
        fields,
        savedValues,
        outputPdfPath: row.pdf_path,
        title,
      });
    }

    // If already assigned, sync updated PDF onto Desk
    if (row.status !== 'draft_confirm' && existsSync(row.pdf_path)) {
      const deskPdf = this.resolveDeskPdfPath(row.child_id, deskRelativePath);
      if (deskPdf) {
        const bytes = await fs.readFile(row.pdf_path);
        const filename = path.posix.basename(deskRelativePath);
        await this.deps.deskFs.savePdfBuffer('School', filename, bytes, undefined, row.child_id);
      }
    }

    this.deps.broadcastShellEvent({
      type: 'WORKSHEET_UPDATED',
      profileId: row.child_id,
      worksheetId: id,
      status: row.status as WorksheetStatus,
      title,
    });

    return getWorksheetAdminDetail(this.deps.sqlite, id);
  }

  async assignWorksheet(
    id: string,
    options: { rewardCoins?: number } = {}
  ): Promise<WorksheetAdminDetail | null> {
    const row = this.getRow(id);
    if (!row) return null;

    const rewardCoins =
      options.rewardCoins !== undefined
        ? Math.max(0, Math.min(50, Math.floor(options.rewardCoins)))
        : row.reward_coins;

    const pdfBytes = await fs.readFile(row.pdf_path);
    const targetFileName = sanitizeWorksheetFilename(row.title);
    const savedDesk = await this.deps.deskFs.savePdfBuffer(
      'School',
      targetFileName,
      pdfBytes,
      undefined,
      row.child_id
    );

    // Ensure today's checklist is materialized before adding a linked turn-in item
    const nowMs = Date.now();
    const checklistItemId = ensureChecklistItemForWorksheet(this.deps.sqlite, row, rewardCoins, nowMs);

    const nowIso = new Date(nowMs).toISOString();
    const nextStatus: WorksheetStatus =
      row.status === 'draft_confirm' || row.status === 'saved_library' || row.status === 'queued_tomorrow'
        ? 'assigned'
        : (row.status as WorksheetStatus);

    this.deps.sqlite
      .prepare(
        `UPDATE worksheets
         SET status = ?, saved_library_only = 0, scheduled_for_date = NULL,
             desk_relative_path = ?, reward_coins = ?, checklist_item_id = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(nextStatus, savedDesk.deskRelativePath, rewardCoins, checklistItemId ?? null, nowIso, id);

    this.deps.broadcastShellEvent({
      type: 'WORKSHEET_UPDATED',
      profileId: row.child_id,
      worksheetId: id,
      status: nextStatus,
      title: row.title,
    });
    this.deps.broadcastShellEvent({ type: 'CHECKLIST_UPDATED', profileId: row.child_id });
    this.deps.broadcastShellEvent({ type: 'FILES_UPDATED', folder: 'School' });

    return getWorksheetAdminDetail(this.deps.sqlite, id);
  }

  async saveWorksheetDraft(
    id: string,
    childId: string,
    input: {
      savedValues?: Record<string, string>;
      scratchworkDataUrls?: Record<string, string>;
    }
  ): Promise<WorksheetDocument | null> {
    const row = this.getRow(id);
    if (!row || row.child_id !== childId) return null;

    const existingValues = safeJsonParse<Record<string, string>>(row.saved_values_json, {});
    const mergedValues: Record<string, string> = { ...existingValues };
    if (input.savedValues && typeof input.savedValues === 'object') {
      for (const [k, v] of Object.entries(input.savedValues)) {
        mergedValues[String(k)] = String(v ?? '').slice(0, 500);
      }
    }

    const existingScratch = row.scratchwork_json
      ? safeJsonParse<Record<string, string>>(row.scratchwork_json, {})
      : {};
    const mergedScratch =
      input.scratchworkDataUrls && typeof input.scratchworkDataUrls === 'object'
        ? { ...existingScratch, ...input.scratchworkDataUrls }
        : Object.keys(existingScratch).length > 0
          ? existingScratch
          : null;

    const fields = safeJsonParse<WorksheetFieldSpec[]>(row.fields_json, []);
    const nextStatus: WorksheetStatus =
      row.status === 'assigned' || row.status === 'draft_confirm'
        ? 'in_progress'
        : (row.status as WorksheetStatus);
    const nowIso = new Date().toISOString();

    this.deps.sqlite
      .prepare(
        `UPDATE worksheets SET status = ?, saved_values_json = ?, scratchwork_json = ?, updated_at = ? WHERE id = ?`
      )
      .run(
        nextStatus,
        JSON.stringify(mergedValues),
        mergedScratch ? JSON.stringify(mergedScratch) : null,
        nowIso,
        id
      );

    // Sync real AcroForm field values into both internal PDF and Desk/School PDF
    if (existsSync(row.pdf_path)) {
      try {
        const updatedBytes = await updatePdfFormValues(row.pdf_path, fields, mergedValues);
        const deskPdf = this.resolveDeskPdfPath(row.child_id, row.desk_relative_path);
        if (deskPdf && existsSync(path.dirname(deskPdf))) {
          const fname = path.posix.basename(row.desk_relative_path);
          const normRel = row.desk_relative_path.replace(/\\/g, '/').replace(/^Desk\//i, '');
          const subpath = normRel.startsWith('School/Practice/') ? 'Practice' : undefined;
          await this.deps.deskFs.savePdfBuffer('School', fname, updatedBytes, subpath, row.child_id);
        }
      } catch {
        // Non-fatal if PDF rewrite is momentarily busy
      }
    }

    this.deps.broadcastShellEvent({
      type: 'WORKSHEET_UPDATED',
      profileId: row.child_id,
      worksheetId: id,
      status: nextStatus,
      title: row.title,
    });

    return getWorksheetKidSafe(this.deps.sqlite, id);
  }

  async submitWorksheet(
    id: string,
    childId: string,
    input: {
      savedValues?: Record<string, string>;
      scratchworkDataUrls?: Record<string, string>;
      dateKey?: string;
    } = {}
  ): Promise<{
    attemptId: string;
    worksheet: WorksheetDocument;
    practiceResult?: {
      correctCount: number;
      totalCount: number;
      scorePct: number;
      passed: boolean;
      bonusCoinsGranted: number;
      practiceQuota: KidPracticeQuotaStatus;
      balance?: number;
    };
  } | null> {
    const savedDoc = await this.saveWorksheetDraft(id, childId, input);
    if (!savedDoc) return null;

    const row = this.getRow(id)!;
    const keyRows = this.deps.sqlite
      .prepare('SELECT * FROM worksheet_answer_keys WHERE worksheet_id = ?')
      .all(id) as AnswerKeyRow[];
    const answerKey = toAnswerKeyEntries(keyRows);
    const hintsByField = getHintCountsByField(this.deps.sqlite, id);

    const graded = gradeWorksheetSubmission({
      worksheet: savedDoc,
      answerKey,
      savedValues: savedDoc.savedValues,
      hintsByField,
    });

    const attemptId = `att-${crypto.randomUUID().slice(0, 12)}`;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const submittedPdfPath = path.join(row.storage_dir, `submitted-${attemptId}.pdf`);

    if (existsSync(row.pdf_path)) {
      await fs.copyFile(row.pdf_path, submittedPdfPath).catch(() => {});
    }

    const isKidPractice = row.origin === 'kid_practice';
    let practiceResult:
      | {
          correctCount: number;
          totalCount: number;
          scorePct: number;
          passed: boolean;
          bonusCoinsGranted: number;
          practiceQuota: KidPracticeQuotaStatus;
          balance?: number;
        }
      | undefined;

    let attemptCoinsAwarded = 0;

    if (isKidPractice) {
      ensureEducationCenterSchema(this.deps.sqlite);
      const settings = getEducationSettings(this.deps.sqlite, childId);
      const totalCount = graded.autoGradableCount;
      const scorePct =
        totalCount > 0 ? Math.round((graded.correctCount / totalCount) * 100) : 100;
      const passed = scorePct >= settings.minAccuracyPct;
      const quotaBefore = getKidPracticeQuotaStatus(this.deps.sqlite, childId, input.dateKey);
      const alreadyBonusAwarded = Number(row.bonus_coins_awarded ?? 0) > 0;
      let bonusCoinsGranted = 0;
      let balance: number | undefined;

      if (passed && quotaBefore.remainingBonusSheets > 0 && !alreadyBonusAwarded && settings.bonusCoinsPerSheet > 0) {
        if (this.deps.payWorksheetCoins) {
          const paid = this.deps.payWorksheetCoins(
            childId,
            settings.bonusCoinsPerSheet,
            `Compass Self-Practice Bonus (+${settings.bonusCoinsPerSheet}c)`
          );
          bonusCoinsGranted = paid.awarded;
          balance = paid.balance;
        } else {
          bonusCoinsGranted = settings.bonusCoinsPerSheet;
        }
      }

      attemptCoinsAwarded = bonusCoinsGranted;
      const recorded = recordKidPracticeAttempt(this.deps.sqlite, {
        childId,
        dateKey: input.dateKey,
        worksheetId: id,
        gradeBand: normalizeGradeBand(row.grade_band),
        subject: normalizeEducationSubjectSlug(row.subject),
        skillSlug: row.skill_tag || 'general_practice',
        correctCount: graded.correctCount,
        totalCount,
        scorePct,
        bonusCoinsGranted,
      });

      this.deps.sqlite
        .prepare(
          `UPDATE worksheets
           SET status = 'submitted',
               bonus_coins_awarded = CASE WHEN COALESCE(bonus_coins_awarded, 0) > 0 THEN bonus_coins_awarded ELSE ? END,
               updated_at = ?
           WHERE id = ?`
        )
        .run(bonusCoinsGranted, nowIso, id);

      practiceResult = {
        correctCount: graded.correctCount,
        totalCount,
        scorePct,
        passed,
        bonusCoinsGranted,
        practiceQuota: recorded.quota,
        ...(balance !== undefined ? { balance } : {}),
      };
    } else {
      this.deps.sqlite
        .prepare(`UPDATE worksheets SET status = 'submitted', updated_at = ? WHERE id = ?`)
        .run(nowIso, id);
    }

    this.deps.sqlite
      .prepare(
        `INSERT INTO worksheet_attempts (
          attempt_id, worksheet_id, child_id, auto_gradable_count, correct_count,
          missed_field_ids_json, missed_prompts_json, total_hint_count, hints_by_field_json,
          field_results_json, saved_values_json, scratchwork_json, submitted_pdf_path,
          submitted_at, approved_at, parent_note, coins_awarded
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`
      )
      .run(
        attemptId,
        id,
        childId,
        graded.autoGradableCount,
        graded.correctCount,
        JSON.stringify(graded.missedFieldIds),
        JSON.stringify(graded.missedPromptsSummary),
        graded.totalHintCount,
        JSON.stringify(graded.hintsByField),
        JSON.stringify(graded.fieldResults),
        JSON.stringify(savedDoc.savedValues),
        row.scratchwork_json,
        submittedPdfPath,
        nowIso,
        isKidPractice ? nowIso : null,
        attemptCoinsAwarded
      );

    // Link non-self-practice submissions into Homeschool review queue + Today checklist item
    if (!isKidPractice) {
      try {
        const bounds = todayBounds(nowMs);
        const workId = `ws-sub-${attemptId}`;
        const subject = normalizeHomeschoolSubject(row.subject);
        const filename = path.posix.basename(row.desk_relative_path);
        const summaryText = `Fillable PDF submitted (${graded.correctCount}/${graded.autoGradableCount} auto-checked, ${graded.totalHintCount} Compass hint${graded.totalHintCount === 1 ? '' : 's'}).`;

        this.deps.sqlite
          .prepare(
            `INSERT INTO work_submission
              (id, profile_id, day_item_id, day, tool, title, subject, folder, filename, body_text, status, announce, created_at)
             VALUES (?, ?, ?, ?, 'xplore-preview', ?, ?, 'School', ?, ?, 'pending', NULL, ?)`
          )
          .run(
            workId,
            childId,
            row.checklist_item_id ?? null,
            bounds.day,
            row.title.slice(0, 80),
            subject,
            filename,
            summaryText,
            nowMs
          );

        if (row.checklist_item_id) {
          this.deps.sqlite
            .prepare(
              `UPDATE checklist_day_item SET status = 'turned_in', submission_id = ?, updated_at = ? WHERE id = ?`
            )
            .run(workId, nowMs, row.checklist_item_id);
        }
      } catch {
        // Optional homeschool tables
      }
    }

    this.deps.broadcastShellEvent({
      type: 'WORKSHEET_UPDATED',
      profileId: childId,
      worksheetId: id,
      status: 'submitted',
      title: row.title,
    });
    this.deps.broadcastShellEvent({ type: 'CHECKLIST_UPDATED', profileId: childId });
    if (isKidPractice) {
      this.deps.broadcastShellEvent({
        type: 'EDUCATION_CENTER_UPDATED',
        profileId: childId,
        gradeBand: row.grade_band,
        subject: normalizeEducationSubjectSlug(row.subject),
      });
    }

    const freshKidSafe = getWorksheetKidSafe(this.deps.sqlite, id)!;
    return {
      attemptId,
      worksheet: freshKidSafe,
      ...(practiceResult ? { practiceResult } : {}),
    };
  }

  approveWorksheet(
    id: string,
    input: { parentNote?: string; coins?: number } = {}
  ): { detail: WorksheetAdminDetail; coinsAwarded: number; balance?: number } | null {
    const row = this.getRow(id);
    if (!row) return null;

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const parentNote = typeof input.parentNote === 'string' ? input.parentNote.trim().slice(0, 280) : null;
    const requestedCoins =
      input.coins !== undefined
        ? Math.max(0, Math.min(50, Math.floor(input.coins)))
        : row.reward_coins;

    const alreadyApproved = row.status === 'approved';
    let coinsAwarded = 0;
    let balance: number | undefined;

    if (!alreadyApproved && requestedCoins > 0 && this.deps.payWorksheetCoins) {
      const paid = this.deps.payWorksheetCoins(
        row.child_id,
        requestedCoins,
        `Approved worksheet: ${row.title}`
      );
      coinsAwarded = paid.awarded;
      balance = paid.balance;
    } else if (!alreadyApproved) {
      coinsAwarded = requestedCoins;
    }

    const latestAttempt = this.deps.sqlite
      .prepare('SELECT attempt_id FROM worksheet_attempts WHERE worksheet_id = ? ORDER BY submitted_at DESC LIMIT 1')
      .get(id) as { attempt_id: string } | undefined;

    if (latestAttempt) {
      this.deps.sqlite
        .prepare(
          `UPDATE worksheet_attempts
           SET approved_at = COALESCE(approved_at, ?), parent_note = COALESCE(?, parent_note), coins_awarded = CASE WHEN coins_awarded > 0 THEN coins_awarded ELSE ? END
           WHERE attempt_id = ?`
        )
        .run(nowIso, parentNote, coinsAwarded, latestAttempt.attempt_id);
    }

    this.deps.sqlite
      .prepare(`UPDATE worksheets SET status = 'approved', updated_at = ? WHERE id = ?`)
      .run(nowIso, id);

    // Mark checklist item & work_submission approved for #homeschool-records
    try {
      const bounds = todayBounds(nowMs);
      const subject = normalizeHomeschoolSubject(row.subject);
      const filename = path.posix.basename(row.desk_relative_path);

      if (row.checklist_item_id) {
        this.deps.sqlite
          .prepare(
            `UPDATE checklist_day_item
             SET status = 'approved', coins_awarded = CASE WHEN coins_awarded > 0 THEN coins_awarded ELSE ? END, parent_note = ?, updated_at = ?
             WHERE id = ?`
          )
          .run(coinsAwarded, parentNote, nowMs, row.checklist_item_id);
      }

      const existingSub = latestAttempt
        ? (this.deps.sqlite
            .prepare('SELECT id FROM work_submission WHERE id = ?')
            .get(`ws-sub-${latestAttempt.attempt_id}`) as { id: string } | undefined)
        : undefined;

      if (existingSub) {
        this.deps.sqlite
          .prepare(
            `UPDATE work_submission
             SET status = 'approved', parent_note = ?, coins_awarded = CASE WHEN coins_awarded > 0 THEN coins_awarded ELSE ? END, decided_at = ?
             WHERE id = ?`
          )
          .run(parentNote, coinsAwarded, nowMs, existingSub.id);
      } else {
        this.deps.sqlite
          .prepare(
            `INSERT INTO work_submission
              (id, profile_id, day_item_id, day, tool, title, subject, folder, filename, body_text, status, parent_note, coins_awarded, created_at, decided_at)
             VALUES (?, ?, ?, ?, 'xplore-preview', ?, ?, 'School', ?, ?, 'approved', ?, ?, ?, ?)`
          )
          .run(
            `ws-app-${crypto.randomUUID().slice(0, 10)}`,
            row.child_id,
            row.checklist_item_id ?? null,
            bounds.day,
            row.title.slice(0, 80),
            subject,
            filename,
            'Approved fillable PDF worksheet.',
            parentNote,
            coinsAwarded,
            nowMs,
            nowMs
          );
      }
    } catch {
      // Optional homeschool tables
    }

    this.deps.broadcastShellEvent({
      type: 'WORKSHEET_UPDATED',
      profileId: row.child_id,
      worksheetId: id,
      status: 'approved',
      title: row.title,
    });
    this.deps.broadcastShellEvent({ type: 'CHECKLIST_UPDATED', profileId: row.child_id });

    return {
      detail: getWorksheetAdminDetail(this.deps.sqlite, id)!,
      coinsAwarded,
      ...(balance !== undefined ? { balance } : {}),
    };
  }

  async generateFollowUpWorksheet(
    sourceId: string,
    input: {
      attemptId?: string;
      mode: WorksheetFollowUpMode;
      parentNote?: string;
      autoAssign?: boolean;
    }
  ): Promise<WorksheetAdminDetail | null> {
    const sourceDetail = getWorksheetAdminDetail(this.deps.sqlite, sourceId);
    if (!sourceDetail) return null;

    const canonicalMode = normalizeFollowUpMode(input.mode);

    let attempt: WorksheetAttemptSummary | null = sourceDetail.latestAttempt;
    if (input.attemptId) {
      const aRow = this.deps.sqlite
        .prepare('SELECT * FROM worksheet_attempts WHERE attempt_id = ?')
        .get(input.attemptId) as AttemptRow | undefined;
      const srcRow = this.getRow(sourceId);
      if (aRow && srcRow) attempt = toAttemptSummary(aRow, srcRow);
    }

    const childInfo = this.deps.getChildInfo?.(sourceDetail.worksheet.childId);
    let effectiveSource = sourceDetail.worksheet;
    let sourcePageText: string | undefined;

    // Auto-heal pre-v0.8.1 OCR-blind camera scans (e.g., generic "Problem #1" / default "math")
    // by re-reading saved page-0.png with local Tesseract OCR before generating a follow-up!
    const srcRowForOcr = this.getRow(sourceId);
    const hasGenericPrompts =
      effectiveSource.fields.length === 0 ||
      effectiveSource.fields.every((f) => /^Problem\s*#?\d+$/i.test(f.promptSummary.trim()));
    const isBlindScan =
      effectiveSource.sourceType === 'camera_upload' &&
      (hasGenericPrompts ||
        !sourceDetail.ocrEngineUsed ||
        sourceDetail.ocrEngineUsed === 'fallback');

    if (srcRowForOcr && isBlindScan) {
      const page0Path = path.join(srcRowForOcr.storage_dir, 'page-0.png');
      if (existsSync(page0Path)) {
        try {
          const page0Buf = await fs.readFile(page0Path);
          const reExtracted = await extractWorksheetSchema({
            cleanedPageBuffers: [page0Buf],
          });
          if (reExtracted.ocrEngineUsed && reExtracted.ocrEngineUsed !== 'fallback') {
            const refreshedTitle =
              effectiveSource.title === 'Scanned Practice Worksheet' && reExtracted.title
                ? reExtracted.title
                : effectiveSource.title;
            const refreshedWordBank =
              reExtracted.wordBank && reExtracted.wordBank.length > 0
                ? reExtracted.wordBank
                : effectiveSource.wordBank;
            const refreshedFields =
              hasGenericPrompts && reExtracted.fields.length > 0
                ? reExtracted.fields
                : effectiveSource.fields;

            effectiveSource = {
              ...effectiveSource,
              title: refreshedTitle,
              subject: reExtracted.subject || effectiveSource.subject,
              skillTag: reExtracted.skillTag || effectiveSource.skillTag,
              ...(refreshedWordBank && refreshedWordBank.length > 0
                ? { wordBank: refreshedWordBank }
                : {}),
              fields: refreshedFields,
            };

            // Persist the healed metadata back onto the source row so future refreshes & cards show it cleanly
            this.deps.sqlite
              .prepare(
                `UPDATE worksheets
                 SET title = ?, subject = ?, skill_tag = ?, ocr_engine_used = ?,
                     word_bank_json = COALESCE(?, word_bank_json), updated_at = ?
                 WHERE id = ?`
              )
              .run(
                effectiveSource.title,
                effectiveSource.subject,
                effectiveSource.skillTag,
                reExtracted.ocrEngineUsed,
                refreshedWordBank && refreshedWordBank.length > 0
                  ? JSON.stringify(refreshedWordBank)
                  : null,
                new Date().toISOString(),
                sourceId
              );
          }

          const ocr = await runLocalOcr(page0Buf, { psm: [6, 11], timeoutMs: 8_000 });
          const joined = ocr.lines.map((l) => l.text).join(' | ').trim();
          if (joined) sourcePageText = joined;
        } catch {
          // Best-effort auto-heal; proceed cleanly even if page-0.png cannot be OCR'd
        }
      }
    }

    const { blueprint, engine } = await generateAdaptiveFollowUpBlueprint({
      sourceWorksheet: effectiveSource,
      latestAttempt: attempt,
      childName: childInfo?.displayName,
      ageTheme: childInfo?.theme ?? 'explorers',
      mode: canonicalMode,
      parentNote: input.parentNote,
      sourcePageText,
      grokbotRunner: this.deps.runGrokbotJson,
    });

    return this.createFromBlueprint({
      childId: sourceDetail.worksheet.childId,
      blueprint: {
        ...blueprint,
        challengeMode: canonicalMode,
      },
      parentWorksheetId: sourceId,
      extractionEngine: engine,
      childName: childInfo?.displayName,
      autoAssign: input.autoAssign,
    });
  }

  async createFromBlueprint(input: {
    childId: string;
    blueprint: WorksheetBlueprint;
    parentWorksheetId?: string | null;
    extractionEngine?: 'grokbot' | 'blueprint';
    childName?: string;
    autoAssign?: boolean;
    warnings?: string[];
    origin?: WorksheetOrigin;
    appliedCompassRulesSummary?: string[];
    oerAttribution?: string;
    deskSubfolder?: string;
    initialStatus?: WorksheetStatus;
    writeToDesk?: boolean;
  }): Promise<WorksheetAdminDetail> {
    const bp = WorksheetBlueprintSchema.parse(input.blueprint);
    const canonicalMode = normalizeFollowUpMode(bp.challengeMode);
    const id = `ws-${crypto.randomUUID().slice(0, 12)}`;
    const storageDir = path.resolve(this.deps.worksheetsRootDir, id);
    await fs.mkdir(storageDir, { recursive: true });
    const pdfPath = path.join(storageDir, 'worksheet.pdf');

    const compiled = await compileBlueprintWorksheetPdf({
      blueprint: {
        ...bp,
        challengeMode: canonicalMode,
      },
      childName: input.childName,
      outputPdfPath: pdfPath,
      pagePreviewDir: storageDir,
    });

    const wordBank = compiled.wordBank ?? bp.wordBank;
    const nowIso = new Date().toISOString();
    const targetFileName = sanitizeWorksheetFilename(bp.title);
    let deskRelativePath = input.deskSubfolder
      ? `School/${input.deskSubfolder}/${targetFileName}`
      : `School/${targetFileName}`;

    if (input.writeToDesk) {
      const savedDesk = await this.deps.deskFs.savePdfBuffer(
        'School',
        targetFileName,
        compiled.pdfBytes,
        input.deskSubfolder,
        input.childId
      );
      deskRelativePath = savedDesk.deskRelativePath;
    }

    const origin: WorksheetOrigin = input.origin ?? bp.origin ?? 'parent_assigned';
    const appliedRules = input.appliedCompassRulesSummary ?? bp.appliedCompassRulesSummary;
    const oerAttribution = input.oerAttribution ?? bp.oerAttribution ?? null;
    const status: WorksheetStatus = input.initialStatus ?? 'draft_confirm';

    this.deps.sqlite
      .prepare(
        `INSERT INTO worksheets (
          id, child_id, title, subject, grade_band, skill_tag, source_type,
          parent_worksheet_id, challenge_mode, page_count, desk_relative_path,
          reward_coins, status, fields_json, saved_values_json, scratchwork_json,
          blueprint_json, extraction_engine, ocr_engine_used, word_bank_json, warnings_json, checklist_item_id,
          saved_library_only, scheduled_for_date, origin, applied_compass_rules_json, oer_attribution, bonus_coins_awarded,
          storage_dir, pdf_path, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'grokbot_generated', ?, ?, ?, ?, ?, ?, ?, '{}', NULL, ?, ?, 'fallback', ?, ?, NULL, 0, NULL, ?, ?, ?, 0, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.childId,
        bp.title,
        bp.subject,
        bp.gradeBand,
        bp.skillTag,
        input.parentWorksheetId ?? null,
        canonicalMode,
        compiled.pageCount,
        deskRelativePath,
        bp.rewardCoins,
        status,
        JSON.stringify(compiled.fields),
        JSON.stringify({ ...bp, challengeMode: canonicalMode }),
        input.extractionEngine ?? 'blueprint',
        wordBank && wordBank.length > 0 ? JSON.stringify(wordBank) : null,
        JSON.stringify(input.warnings ?? []),
        origin,
        appliedRules && appliedRules.length > 0 ? JSON.stringify(appliedRules) : null,
        oerAttribution,
        storageDir,
        pdfPath,
        nowIso,
        nowIso
      );

    this.saveAnswerKeys(id, compiled.answerKey);

    this.deps.broadcastShellEvent({
      type: 'WORKSHEET_UPDATED',
      profileId: input.childId,
      worksheetId: id,
      status,
      title: bp.title,
    });
    if (input.writeToDesk) {
      this.deps.broadcastShellEvent({ type: 'FILES_UPDATED', folder: 'School' });
    }

    if (input.autoAssign) {
      const assigned = await this.assignWorksheet(id);
      if (assigned) return assigned;
    }

    return getWorksheetAdminDetail(this.deps.sqlite, id)!;
  }

  async createKidPracticeWorksheet(input: {
    childId: string;
    blueprint: WorksheetBlueprint;
    extractionEngine?: 'grokbot' | 'blueprint';
    childName?: string;
    appliedCompassRulesSummary?: string[];
  }): Promise<WorksheetDocument> {
    const detail = await this.createFromBlueprint({
      childId: input.childId,
      blueprint: {
        ...input.blueprint,
        origin: 'kid_practice',
        ...(input.appliedCompassRulesSummary
          ? { appliedCompassRulesSummary: input.appliedCompassRulesSummary }
          : {}),
      },
      extractionEngine: input.extractionEngine ?? 'blueprint',
      childName: input.childName,
      origin: 'kid_practice',
      appliedCompassRulesSummary:
        input.appliedCompassRulesSummary ?? input.blueprint.appliedCompassRulesSummary,
      oerAttribution: input.blueprint.oerAttribution,
      deskSubfolder: 'Practice',
      initialStatus: 'assigned',
      writeToDesk: true,
    });

    this.deps.broadcastShellEvent({
      type: 'EDUCATION_CENTER_UPDATED',
      profileId: input.childId,
      gradeBand: detail.worksheet.gradeBand,
      subject: normalizeEducationSubjectSlug(detail.worksheet.subject),
    });

    return getWorksheetKidSafe(this.deps.sqlite, detail.worksheet.id)!;
  }

  // ============================================================================
  // v0.9 Prompt-to-PDF Generator, Refine, Delivery, Clone & Live Progress
  // ============================================================================

  private readChildGradeMap(childId: string): Record<string, string> {
    if (this.deps.getChildGrades) {
      try {
        return this.deps.getChildGrades(childId);
      } catch {
        // Fallback to SQLite query
      }
    }
    try {
      const rows = this.deps.sqlite
        .prepare('SELECT subject, grade FROM child_grade WHERE profile_id = ?')
        .all(childId) as Array<{ subject: string; grade: string }>;
      const map: Record<string, string> = {};
      for (const r of rows) map[r.subject] = r.grade;
      return map;
    } catch {
      return {};
    }
  }

  getSmartSparks(childId: string): WorksheetSmartSpark[] {
    return getSmartSparksForChild(this.deps.sqlite, childId);
  }

  async promoteQueuedForToday(childId?: string, todayIso?: string): Promise<WorksheetDocument[]> {
    return promoteQueuedWorksheetsForToday(this.deps.sqlite, this.deps.deskFs, childId, {
      todayIso,
      broadcastShellEvent: this.deps.broadcastShellEvent,
    });
  }

  async generateWorksheet(input: ParentWorksheetGenerateRequest): Promise<WorksheetAdminDetail> {
    const childInfo = this.deps.getChildInfo?.(input.childId);
    const gradeBySubject = this.readChildGradeMap(input.childId);
    const aiPaused = this.deps.isAiPaused?.() ?? false;

    // Resolve Layer 1 Parent SubjectCompassCuration automatically
    let appliedRulesSummary: string[] = [];
    let effectivePrompt = input.prompt;
    try {
      ensureEducationCenterSchema(this.deps.sqlite);
      const inferredSubject = normalizeEducationSubjectSlug(input.subjectHint ?? input.prompt);
      const inferredGrade = normalizeGradeBand(
        gradeBySubject[inferredSubject] ??
          gradeBySubject.math ??
          (childInfo?.theme === 'little' ? 'K' : childInfo?.theme === 'adventurers' ? '2' : '1')
      );
      const envelope = resolveCompassDirectiveEnvelope(this.deps.sqlite, {
        childId: input.childId,
        gradeBand: inferredGrade,
        subject: inferredSubject,
        plane: 'parent_store',
        parentPrompt: input.prompt,
      });
      appliedRulesSummary = envelope.layer1ParentAuthority.appliedRulesSummary;
      if (envelope.layer1ParentAuthority.quickRules.includes('no_borrowing') && !/no\s+subtract/i.test(effectivePrompt)) {
        // Keep prompt intact while informing LLM runner if live
      }
    } catch {
      // Education tables optional in isolated legacy unit tests
    }

    const { blueprint, engine, warnings } = await generateWorksheetFromPrompt({
      request: {
        ...input,
        prompt: effectivePrompt,
      },
      childName: childInfo?.displayName,
      ageTheme: childInfo?.theme ?? 'explorers',
      gradeBySubject,
      aiPaused,
      grokbotRunner: this.deps.runGrokbotJson,
    });

    // Re-resolve applied Compass rules against the compiled blueprint's exact (gradeBand, subject)
    try {
      const bpSubject = normalizeEducationSubjectSlug(blueprint.subject ?? input.subjectHint ?? input.prompt);
      const bpGrade = normalizeGradeBand(blueprint.gradeBand);
      const exactEnvelope = resolveCompassDirectiveEnvelope(this.deps.sqlite, {
        childId: input.childId,
        gradeBand: bpGrade,
        subject: bpSubject,
        plane: 'parent_store',
        parentPrompt: input.prompt,
      });
      if (exactEnvelope.layer1ParentAuthority.appliedRulesSummary.length > 0) {
        appliedRulesSummary = exactEnvelope.layer1ParentAuthority.appliedRulesSummary;
      }
    } catch {
      // Non-fatal
    }

    return this.createFromBlueprint({
      childId: input.childId,
      blueprint: {
        ...blueprint,
        ...(appliedRulesSummary.length > 0 ? { appliedCompassRulesSummary: appliedRulesSummary } : {}),
      },
      extractionEngine: engine,
      childName: childInfo?.displayName,
      appliedCompassRulesSummary: appliedRulesSummary,
      warnings,
    });
  }

  async refineWorksheet(
    id: string,
    input: Omit<ParentWorksheetRefineRequest, 'worksheetId'>
  ): Promise<WorksheetAdminDetail | null> {
    const row = this.getRow(id);
    const existingDetail = getWorksheetAdminDetail(this.deps.sqlite, id);
    if (!row || !existingDetail) return null;

    const childInfo = this.deps.getChildInfo?.(row.child_id);
    const aiPaused = this.deps.isAiPaused?.() ?? false;

    const { blueprint, engine, warnings } = await refineWorksheetBlueprint({
      existingBlueprint: existingDetail.blueprint ?? null,
      existingWorksheet: existingDetail.worksheet,
      existingAnswerKey: existingDetail.answerKey,
      request: {
        worksheetId: id,
        tweakPrompt: input.tweakPrompt,
        quickChip: input.quickChip,
      },
      childName: childInfo?.displayName,
      ageTheme: childInfo?.theme ?? 'explorers',
      aiPaused,
      grokbotRunner: this.deps.runGrokbotJson,
    });

    await fs.mkdir(row.storage_dir, { recursive: true });
    const compiled = await compileBlueprintWorksheetPdf({
      blueprint,
      childName: childInfo?.displayName,
      outputPdfPath: row.pdf_path,
      pagePreviewDir: row.storage_dir,
    });

    // Clean up any stale preview pages if refined sheet has fewer pages
    if (row.page_count > compiled.pageCount) {
      for (let p = compiled.pageCount; p < row.page_count; p += 1) {
        await fs.unlink(path.join(row.storage_dir, `page-${p}.png`)).catch(() => {});
        await fs.unlink(path.join(row.storage_dir, `page-${p}.jpg`)).catch(() => {});
      }
    }

    const wordBank = compiled.wordBank ?? blueprint.wordBank;
    const nowIso = new Date().toISOString();
    const nextSourceType: WorksheetSourceType =
      input.quickChip === 'remake_vector' ? 'grokbot_generated' : (row.source_type as WorksheetSourceType);
    const deskRelativePath =
      row.status === 'draft_confirm' || row.status === 'saved_library' || row.status === 'queued_tomorrow'
        ? `School/${sanitizeWorksheetFilename(blueprint.title)}`
        : row.desk_relative_path;

    this.deps.sqlite
      .prepare(
        `UPDATE worksheets SET
          title = ?, subject = ?, grade_band = ?, skill_tag = ?, source_type = ?,
          challenge_mode = ?, page_count = ?, desk_relative_path = ?, reward_coins = ?,
          fields_json = ?, blueprint_json = ?, extraction_engine = ?,
          word_bank_json = ?, warnings_json = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        blueprint.title,
        blueprint.subject,
        blueprint.gradeBand,
        blueprint.skillTag,
        nextSourceType,
        normalizeFollowUpMode(blueprint.challengeMode),
        compiled.pageCount,
        deskRelativePath,
        blueprint.rewardCoins,
        JSON.stringify(compiled.fields),
        JSON.stringify(blueprint),
        engine,
        wordBank && wordBank.length > 0 ? JSON.stringify(wordBank) : null,
        JSON.stringify(warnings),
        nowIso,
        id
      );

    this.saveAnswerKeys(id, compiled.answerKey);

    // If already assigned onto the child's Desk, sync the updated vector PDF immediately
    if ((row.status === 'assigned' || row.status === 'in_progress') && existsSync(row.pdf_path)) {
      const fname = path.posix.basename(deskRelativePath);
      await this.deps.deskFs.savePdfBuffer('School', fname, compiled.pdfBytes, undefined, row.child_id);
      this.deps.broadcastShellEvent({ type: 'FILES_UPDATED', folder: 'School' });
    }

    this.deps.broadcastShellEvent({
      type: 'WORKSHEET_UPDATED',
      profileId: row.child_id,
      worksheetId: id,
      status: row.status as WorksheetStatus,
      title: blueprint.title,
    });

    return getWorksheetAdminDetail(this.deps.sqlite, id);
  }

  async deliverWorksheet(
    id: string,
    input: {
      childId?: string;
      delivery: WorksheetDeliveryTarget;
      rewardCoins?: number;
      scheduledForDate?: string;
    }
  ): Promise<WorksheetAdminDetail | null> {
    let row = this.getRow(id);
    if (!row) return null;

    // Allow redirecting an unassigned draft to a target child if requested
    if (
      input.childId &&
      input.childId !== row.child_id &&
      (row.status === 'draft_confirm' || row.status === 'saved_library' || row.status === 'queued_tomorrow')
    ) {
      this.deps.sqlite
        .prepare('UPDATE worksheets SET child_id = ?, updated_at = ? WHERE id = ?')
        .run(input.childId, new Date().toISOString(), id);
      row = this.getRow(id)!;
    }

    const rewardCoins =
      input.rewardCoins !== undefined
        ? Math.max(0, Math.min(50, Math.floor(input.rewardCoins)))
        : row.reward_coins;

    if (input.delivery === 'assign_today') {
      return this.assignWorksheet(id, { rewardCoins });
    }

    const nowIso = new Date().toISOString();
    if (input.delivery === 'queue_tomorrow') {
      const targetDate =
        input.scheduledForDate && /^\d{4}-\d{2}-\d{2}$/.test(input.scheduledForDate)
          ? input.scheduledForDate
          : nextSchoolDayIso();
      this.deps.sqlite
        .prepare(
          `UPDATE worksheets
           SET status = 'queued_tomorrow', saved_library_only = 0, scheduled_for_date = ?,
               reward_coins = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(targetDate, rewardCoins, nowIso, id);

      this.deps.broadcastShellEvent({
        type: 'WORKSHEET_UPDATED',
        profileId: row.child_id,
        worksheetId: id,
        status: 'queued_tomorrow',
        title: row.title,
      });

      return getWorksheetAdminDetail(this.deps.sqlite, id);
    }

    if (input.delivery === 'pin_practice_shelf') {
      let deskRelativePath = row.desk_relative_path;
      if (existsSync(row.pdf_path)) {
        const pdfBytes = await fs.readFile(row.pdf_path);
        const targetFileName = sanitizeWorksheetFilename(row.title);
        const savedDesk = await this.deps.deskFs.savePdfBuffer(
          'School',
          targetFileName,
          pdfBytes,
          'Practice',
          row.child_id
        );
        deskRelativePath = savedDesk.deskRelativePath;
      }

      this.deps.sqlite
        .prepare(
          `UPDATE worksheets
           SET origin = 'subject_shelf', status = 'saved_library', saved_library_only = 0,
               scheduled_for_date = NULL, desk_relative_path = ?, reward_coins = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(deskRelativePath, rewardCoins, nowIso, id);

      this.deps.broadcastShellEvent({
        type: 'WORKSHEET_UPDATED',
        profileId: row.child_id,
        worksheetId: id,
        status: 'saved_library',
        title: row.title,
      });
      this.deps.broadcastShellEvent({ type: 'FILES_UPDATED', folder: 'School' });
      this.deps.broadcastShellEvent({
        type: 'EDUCATION_CENTER_UPDATED',
        profileId: row.child_id,
        gradeBand: row.grade_band,
        subject: normalizeEducationSubjectSlug(row.subject),
      });

      return getWorksheetAdminDetail(this.deps.sqlite, id);
    }

    // `print_only` & `save_library` -> cleanly saved on Saved & Recent Shelf without cluttering Desk
    this.deps.sqlite
      .prepare(
        `UPDATE worksheets
         SET status = 'saved_library', saved_library_only = 1, scheduled_for_date = NULL,
             reward_coins = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(rewardCoins, nowIso, id);

    this.deps.broadcastShellEvent({
      type: 'WORKSHEET_UPDATED',
      profileId: row.child_id,
      worksheetId: id,
      status: 'saved_library',
      title: row.title,
    });

    return getWorksheetAdminDetail(this.deps.sqlite, id);
  }

  async cloneWorksheet(
    id: string,
    input: {
      targetChildId: string;
      title?: string;
      gradeBand?: WorksheetGradeBand;
      status?: 'draft_confirm' | 'saved_library';
    }
  ): Promise<WorksheetAdminDetail | null> {
    const srcRow = this.getRow(id);
    const srcDetail = getWorksheetAdminDetail(this.deps.sqlite, id);
    if (!srcRow || !srcDetail) return null;

    const targetChildId = input.targetChildId;
    const childInfo = this.deps.getChildInfo?.(targetChildId);
    const targetStatus: WorksheetStatus = input.status === 'saved_library' ? 'saved_library' : 'draft_confirm';
    const savedLibraryOnly = targetStatus === 'saved_library' ? 1 : 0;

    const newId = `ws-${crypto.randomUUID().slice(0, 12)}`;
    const storageDir = path.resolve(this.deps.worksheetsRootDir, newId);
    await fs.mkdir(storageDir, { recursive: true });
    const pdfPath = path.join(storageDir, 'worksheet.pdf');

    const title = input.title?.trim() || srcRow.title;
    const gradeBand: WorksheetGradeBand = input.gradeBand
      ? WorksheetGradeBandSchema.parse(input.gradeBand)
      : (srcRow.grade_band as WorksheetGradeBand);

    let pageCount = srcRow.page_count;
    let fields = srcDetail.worksheet.fields;
    let answerKey = srcDetail.answerKey;
    let blueprintJson = srcRow.blueprint_json;
    let wordBankJson = srcRow.word_bank_json;

    if (srcDetail.blueprint) {
      const clonedBp: WorksheetBlueprint = {
        ...srcDetail.blueprint,
        title,
        gradeBand,
      };
      const compiled = await compileBlueprintWorksheetPdf({
        blueprint: clonedBp,
        childName: childInfo?.displayName,
        outputPdfPath: pdfPath,
        pagePreviewDir: storageDir,
      });
      pageCount = compiled.pageCount;
      fields = compiled.fields;
      answerKey = compiled.answerKey;
      blueprintJson = JSON.stringify(clonedBp);
      const wb = compiled.wordBank ?? clonedBp.wordBank;
      wordBankJson = wb && wb.length > 0 ? JSON.stringify(wb) : null;
    } else {
      // Copy original PDF & page preview images cleanly with blank saved values
      if (existsSync(srcRow.pdf_path)) {
        await fs.copyFile(srcRow.pdf_path, pdfPath);
        try {
          await updatePdfFormValues(pdfPath, fields, {});
        } catch {
          // Best effort clearing copied AcroForm values
        }
      }
      for (let p = 0; p < srcRow.page_count; p += 1) {
        for (const ext of ['png', 'jpg'] as const) {
          const srcImg = path.join(srcRow.storage_dir, `page-${p}.${ext}`);
          if (existsSync(srcImg)) {
            await fs.copyFile(srcImg, path.join(storageDir, `page-${p}.${ext}`));
          }
        }
      }
    }

    const nowIso = new Date().toISOString();
    const deskRelativePath = `School/${sanitizeWorksheetFilename(title)}`;

    this.deps.sqlite
      .prepare(
        `INSERT INTO worksheets (
          id, child_id, title, subject, grade_band, skill_tag, source_type,
          parent_worksheet_id, challenge_mode, page_count, desk_relative_path,
          reward_coins, status, fields_json, saved_values_json, scratchwork_json,
          blueprint_json, extraction_engine, ocr_engine_used, word_bank_json, warnings_json, checklist_item_id,
          saved_library_only, scheduled_for_date, storage_dir, pdf_path, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '{}', NULL, ?, ?, ?, ?, ?, NULL, ?, NULL, ?, ?, ?, ?)`
      )
      .run(
        newId,
        targetChildId,
        title,
        srcRow.subject,
        gradeBand,
        srcRow.skill_tag,
        srcRow.source_type,
        id,
        srcRow.challenge_mode,
        pageCount,
        deskRelativePath,
        srcRow.reward_coins,
        targetStatus,
        JSON.stringify(fields),
        blueprintJson,
        srcRow.extraction_engine,
        srcRow.ocr_engine_used,
        wordBankJson,
        srcRow.warnings_json ?? '[]',
        savedLibraryOnly,
        storageDir,
        pdfPath,
        nowIso,
        nowIso
      );

    this.saveAnswerKeys(newId, answerKey);

    this.deps.broadcastShellEvent({
      type: 'WORKSHEET_UPDATED',
      profileId: targetChildId,
      worksheetId: newId,
      status: targetStatus,
      title,
    });

    return getWorksheetAdminDetail(this.deps.sqlite, newId);
  }

  recordWorksheetProgress(
    worksheetId: string,
    childId: string,
    input: {
      filledFieldCount: number;
      totalFieldCount: number;
      activeFieldIndex?: number;
    }
  ): ActiveWorksheetProgressEvent | null {
    const row = this.getRow(worksheetId);
    if (!row || row.child_id !== childId) return null;

    const totalFieldCount = Math.max(0, Math.floor(Number(input.totalFieldCount) || 0));
    const filledFieldCount = Math.max(
      0,
      Math.min(totalFieldCount || Number.MAX_SAFE_INTEGER, Math.floor(Number(input.filledFieldCount) || 0))
    );
    const activeFieldIndex =
      input.activeFieldIndex !== undefined && Number.isFinite(Number(input.activeFieldIndex))
        ? Math.max(0, Math.floor(Number(input.activeFieldIndex)))
        : undefined;

    if (row.status === 'assigned' && filledFieldCount > 0) {
      this.deps.sqlite
        .prepare(`UPDATE worksheets SET status = 'in_progress', updated_at = ? WHERE id = ?`)
        .run(new Date().toISOString(), worksheetId);
      this.deps.broadcastShellEvent({
        type: 'WORKSHEET_UPDATED',
        profileId: childId,
        worksheetId,
        status: 'in_progress',
        title: row.title,
      });
    }

    const progress: ActiveWorksheetProgressEvent = {
      worksheetId,
      childId,
      filledFieldCount,
      totalFieldCount,
      ...(activeFieldIndex !== undefined ? { activeFieldIndex } : {}),
    };

    this.deps.broadcastShellEvent({
      type: 'WORKSHEET_PROGRESS',
      progress,
    });

    return progress;
  }

  async compilePrintablePdf(id: string, includeKey: boolean): Promise<{ pdfBytes: Uint8Array; filename: string } | null> {
    const detail = getWorksheetAdminDetail(this.deps.sqlite, id);
    const row = this.getRow(id);
    if (!detail || !row || !existsSync(row.pdf_path)) return null;

    const pdfBytes = await compilePrintablePdfWithKey({
      worksheet: detail.worksheet,
      sourcePdfPath: row.pdf_path,
      answerKey: detail.answerKey,
      includeKey,
    });

    const baseName = sanitizeWorksheetFilename(detail.worksheet.title).replace(/\.pdf$/i, '');
    const filename = includeKey ? `${baseName}_With_Key.pdf` : `${baseName}.pdf`;
    return { pdfBytes, filename };
  }

  async deleteWorksheet(id: string): Promise<boolean> {
    const row = this.getRow(id);
    if (!row) return false;

    this.deps.sqlite.prepare('DELETE FROM worksheet_answer_keys WHERE worksheet_id = ?').run(id);
    this.deps.sqlite.prepare('DELETE FROM worksheet_attempts WHERE worksheet_id = ?').run(id);
    this.deps.sqlite.prepare('DELETE FROM worksheet_hint_counters WHERE worksheet_id = ?').run(id);
    this.deps.sqlite.prepare('DELETE FROM worksheets WHERE id = ?').run(id);

    if (row.checklist_item_id) {
      try {
        this.deps.sqlite
          .prepare(`DELETE FROM checklist_day_item WHERE id = ? AND status = 'open'`)
          .run(row.checklist_item_id);
      } catch {
        // Ignore
      }
    }

    if (row.storage_dir && existsSync(row.storage_dir)) {
      await fs.rm(row.storage_dir, { recursive: true, force: true }).catch(() => {});
    }

    const deskPdf = this.resolveDeskPdfPath(row.child_id, row.desk_relative_path);
    if (deskPdf && existsSync(deskPdf)) {
      await fs.unlink(deskPdf).catch(() => {});
      this.deps.broadcastShellEvent({ type: 'FILES_UPDATED', folder: 'School' });
    }

    this.deps.broadcastShellEvent({ type: 'CHECKLIST_UPDATED', profileId: row.child_id });
    return true;
  }
}
