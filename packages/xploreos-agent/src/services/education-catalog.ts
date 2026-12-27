/**
 * XploreOS v0.9 — Education Center SQLite Catalog, Parent Curation & Practice Ledger.
 *
 * Security Invariant:
 * - `getKidEducationCenterSnapshot` NEVER exposes `worksheet_answer_keys`, `acceptedAnswers`,
 *   or `expectedAnswers` to the child plane (:4000).
 */
import crypto from 'node:crypto';
import {
  AdminEducationCenterStateSchema,
  COMPASS_QUICK_RULE_IDS,
  EDUCATION_GRADE_BANDS,
  EDUCATION_SUBJECT_SLUGS,
  EducationCenterSnapshotSchema,
  EducationGradeBandSchema,
  EducationSubjectSlugSchema,
  KidPracticeQuotaStatusSchema,
  SubjectCompassCurationSchema,
  WorksheetBlueprintSchema,
  normalizeEducationSubjectSlug,
  type AdminEducationCenterState,
  type AgeTheme,
  type AllowedSkillChip,
  type ChildGradeCuration,
  type CompassQuickRuleId,
  type EducationAssignedItem,
  type EducationCenterSnapshot,
  type EducationGradeBand,
  type EducationSubjectSlug,
  type KidPracticeLedgerItem,
  type KidPracticeQuotaStatus,
  type RecentMissedSkill,
  type StarterOerBlueprintSummary,
  type SubjectCompassCuration,
  type WorksheetBlueprint,
  type WorksheetDocument,
} from '@xploreos/shared';
import type { SqlDb } from './screen-time.js';
import { seedStarterOerBlueprints } from '../seeds/grades-1-2-honors-oer.js';
import { getToday } from './curriculum-store.js';

export const DEFAULT_DAILY_BONUS_MAX_COUNT = 2;
export const DEFAULT_BONUS_COINS_PER_SHEET = 5;
export const DEFAULT_MIN_ACCURACY_PCT = 80;

const QUICK_RULE_SET = new Set<string>(COMPASS_QUICK_RULE_IDS);

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function localDateKey(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function normalizeGradeBand(raw: unknown, fallback: EducationGradeBand = '1'): EducationGradeBand {
  const s = String(raw ?? '').trim().toUpperCase();
  if (s === 'K' || s === 'KINDERGARTEN' || s === 'GRADE K') return 'K';
  if (s === '1' || s === 'GRADE 1' || s === 'GRADE_1' || s === '1ST') return '1';
  if (s === '2' || s === 'GRADE 2' || s === 'GRADE_2' || s === '2ND') return '2';
  if (s === '3' || s === 'GRADE 3' || s === 'GRADE_3' || s === '3RD') return '3';
  if (s === '4' || s === 'GRADE 4' || s === 'GRADE_4' || s === '4TH') return '4';
  return fallback;
}

function sanitizeQuickRules(raw: unknown): CompassQuickRuleId[] {
  if (!Array.isArray(raw)) return [];
  const out: CompassQuickRuleId[] = [];
  for (const r of raw) {
    const s = String(r ?? '').trim();
    if (QUICK_RULE_SET.has(s) && !out.includes(s as CompassQuickRuleId)) {
      out.push(s as CompassQuickRuleId);
    }
  }
  return out;
}

// ============================================================================
// Rich Default Honors Skill Chips & OER Spines by GradeBand x Subject
// ============================================================================

const DEFAULT_OER_SPINE_BY_GRADE_SUBJECT: Record<EducationGradeBand, Record<EducationSubjectSlug, string>> = {
  K: {
    math: 'im-math-gk',
    reading_ela: 'ufli-ckla-gk',
    writing: 'ckla-writing-gk',
    science: 'openscied-gk',
    history_geo: 'ckhg-gk',
    logic_coding: 'cs-unplugged-gk',
  },
  '1': {
    math: 'im-math-g1',
    reading_ela: 'ufli-ckla-g1',
    writing: 'ckla-writing-g1',
    science: 'openscied-g1',
    history_geo: 'ckhg-g1',
    logic_coding: 'cs-unplugged-ai4k12-g1',
  },
  '2': {
    math: 'im-math-g2',
    reading_ela: 'ufli-ckla-g2',
    writing: 'ckla-writing-g2',
    science: 'openscied-g2',
    history_geo: 'ckhg-g2',
    logic_coding: 'cs-unplugged-ai4k12-g2',
  },
  '3': {
    math: 'im-math-g3',
    reading_ela: 'ckla-g3',
    writing: 'ckla-writing-g3',
    science: 'openscied-g3',
    history_geo: 'ckhg-g3',
    logic_coding: 'cs-unplugged-ai4k12-g3',
  },
  '4': {
    math: 'im-math-g4',
    reading_ela: 'ckla-g4',
    writing: 'ckla-writing-g4',
    science: 'openscied-g4',
    history_geo: 'ckhg-g4',
    logic_coding: 'cs-unplugged-ai4k12-g4',
  },
};

export function defaultQuickRulesForSubject(subject: EducationSubjectSlug): CompassQuickRuleId[] {
  switch (subject) {
    case 'math':
      return ['ten_frames', 'mixed_equals_sign', 'honors_stretch_star'];
    case 'reading_ela':
      return ['decodable_only', 'elkonin_boxes'];
    case 'writing':
      return ['decodable_only', 'short_stories_15w'];
    case 'science':
    case 'history_geo':
    case 'logic_coding':
      return ['svg_diagrams', 'honors_stretch_star'];
  }
}

export function defaultSkillChipsFor(
  gradeBand: EducationGradeBand,
  subject: EducationSubjectSlug
): AllowedSkillChip[] {
  if (gradeBand === 'K') {
    const map: Record<EducationSubjectSlug, AllowedSkillChip[]> = {
      math: [
        { slug: 'make_ten_frames', label: 'Make 10 Ten-Frames', oerStandardCode: 'K.OA.A.4' },
        { slug: 'number_bonds_10', label: 'Number Bonds to 10', oerStandardCode: 'K.OA.A.3' },
        { slug: 'teen_tens_ones', label: 'Teen Numbers (10 + Ones)', oerStandardCode: 'K.NBT.A.1' },
      ],
      reading_ela: [
        { slug: 'cvc_short_vowels', label: 'CVC Short Vowels', oerStandardCode: 'RF.K.2' },
        { slug: 'elkonin_phonemes', label: '3-Sound Elkonin Boxes', oerStandardCode: 'RF.K.2.D' },
        { slug: 'heart_words_k', label: 'Heart Words Mapping', oerStandardCode: 'RF.K.3.C' },
      ],
      writing: [
        { slug: 'label_and_caption', label: 'Word Labels & Captions', oerStandardCode: 'W.K.2' },
        { slug: 'cvc_sentence_encoding', label: 'Dictated CVC Sentences', oerStandardCode: 'L.K.2' },
      ],
      science: [
        { slug: 'pushes_and_pulls', label: 'Pushes & Pulls Lab', oerStandardCode: 'K-PS2-1' },
        { slug: 'sunlight_warmth', label: 'Sunlight & Shade Models', oerStandardCode: 'K-PS3-1' },
      ],
      history_geo: [
        { slug: 'map_symbols_home', label: 'Map Keys & Symbols', oerStandardCode: 'CKHG.K.U1' },
        { slug: 'continents_oceans_intro', label: '7 Continents Intro', oerStandardCode: 'CKHG.K.U2' },
      ],
      logic_coding: [
        { slug: 'pattern_sequences', label: 'Pattern & Arrow Steps', oerStandardCode: 'CSTA.1A-AP-08' },
        { slug: 'sorting_attributes', label: 'Shape & Rule Sorting', oerStandardCode: 'CSTA.1A-DA-06' },
      ],
    };
    return map[subject];
  }

  if (gradeBand === '1') {
    const map: Record<EducationSubjectSlug, AllowedSkillChip[]> = {
      math: [
        { slug: 'make_ten_bridging', label: 'Make-a-Ten Bridging', oerStandardCode: '1.OA.C.6' },
        { slug: 'balance_equations', label: 'Balance Equations (Mixed =)', oerStandardCode: '1.OA.D.7' },
        { slug: 'place_value_120', label: 'Tens & Ones to 120', oerStandardCode: '1.NBT.B.2' },
        { slug: 'compare_bar_models', label: 'Comparison Bar Models', oerStandardCode: '1.OA.A.1' },
      ],
      reading_ela: [
        { slug: 'elkonin_digraphs', label: 'Elkonin Digraphs (sh/ch/ck)', oerStandardCode: 'RF.1.3.A' },
        { slug: 'vowel_teams_vce', label: 'Vowel Teams & Silent-e', oerStandardCode: 'RF.1.3.C' },
        { slug: 'decodable_dispatch', label: 'Decodable Comprehension', oerStandardCode: 'RL.1.1' },
        { slug: 'suffix_builders_g1', label: 'Endings (-ed, -ing)', oerStandardCode: 'RF.1.3.F' },
      ],
      writing: [
        { slug: 'because_but_so', label: 'Because / But / So Expansion', oerStandardCode: 'W.1.2' },
        { slug: 'sentence_mechanics', label: 'Complete Sentence Check', oerStandardCode: 'L.1.2' },
        { slug: 'early_prefixes_un_re', label: 'Prefixes (un-, re-)', oerStandardCode: 'L.1.4.B' },
      ],
      science: [
        { slug: 'light_barriers_ray', label: 'Light Barriers & Shadows', oerStandardCode: '1-PS4-3' },
        { slug: 'sound_vibrations_cer', label: 'Sound Vibrations CER', oerStandardCode: '1-PS4-1' },
        { slug: 'sky_patterns_biomimicry', label: 'Sky Arcs & Biomimicry', oerStandardCode: '1-ESS1-1' },
      ],
      history_geo: [
        { slug: 'compass_rose_maps', label: 'Compass Rose & Grid Maps', oerStandardCode: 'CKHG.G1.U1' },
        { slug: 'river_civilizations', label: 'Mesopotamia & Ancient Egypt', oerStandardCode: 'CKHG.G1.U2' },
        { slug: 'state_borders_capitals', label: 'State Borders & Capitals', oerStandardCode: 'CKHG.G1.U1' },
      ],
      logic_coding: [
        { slug: 'courier_route_debug', label: 'Sequence Bug Finder', oerStandardCode: 'CSTA.1A-AP-14' },
        { slug: 'repeat_loops_pixels', label: 'Loops & Pixel Encoding', oerStandardCode: 'CSTA.1A-AP-10' },
        { slug: 'ai_pattern_bias_k2', label: 'AI Pattern Spotter', oerStandardCode: 'AI4K12.K2.BI3' },
      ],
    };
    return map[subject];
  }

  if (gradeBand === '2') {
    const map: Record<EducationSubjectSlug, AllowedSkillChip[]> = {
      math: [
        { slug: 'three_digit_bundling', label: '3-Digit Place Value Bundling', oerStandardCode: '2.NBT.A.1' },
        { slug: 'vertical_regrouping', label: 'Vertical Regrouping (Carry Box)', oerStandardCode: '2.NBT.B.7' },
        { slug: 'comparison_tape_diagrams', label: '2-Step Comparison Tape Models', oerStandardCode: '2.OA.A.1' },
        { slug: 'arrays_and_coins', label: 'Arrays & Exact Change', oerStandardCode: '2.OA.C.4' },
      ],
      reading_ela: [
        { slug: 'six_syllable_splitter', label: '6 Syllable Types Splitter', oerStandardCode: 'RF.2.3.C' },
        { slug: 'morphological_word_sums', label: 'Morphological Word Sums', oerStandardCode: 'L.2.4.B' },
        { slug: 'dual_witness_evidence', label: 'Dual-Witness Evidence Audit', oerStandardCode: 'RI.2.9' },
      ],
      writing: [
        { slug: 'compound_sentences_fanboys', label: 'Compound Sentences (FANBOYS)', oerStandardCode: 'L.2.1.F' },
        { slug: 'cer_evidence_paragraph', label: 'CER Evidence Paragraphs', oerStandardCode: 'W.2.2' },
      ],
      science: [
        { slug: 'material_properties_matrix', label: 'Material Properties Matrix', oerStandardCode: '2-PS1-2' },
        { slug: 'fair_test_erosion', label: 'Fair-Test Erosion Model', oerStandardCode: '2-ESS2-1' },
        { slug: 'reversible_heating', label: 'Reversible vs Irreversible Heat', oerStandardCode: '2-PS1-4' },
      ],
      history_geo: [
        { slug: 'map_scale_distances', label: 'Map Scale & Coordinates', oerStandardCode: 'CKHG.G2.GEO' },
        { slug: 'ancient_asia_greece', label: 'Ancient India, China & Greece', oerStandardCode: 'CKHG.G2.U1' },
        { slug: 'us_geography_constitution', label: 'U.S. Regions & Constitution', oerStandardCode: 'CKHG.G2.U2' },
      ],
      logic_coding: [
        { slug: 'boolean_gate_sorter', label: 'Boolean Gates (AND/OR/NOT)', oerStandardCode: 'CSTA.1A-AP-10' },
        { slug: 'edison_ai_fact_audit', label: 'AI Hallucination Fact Audit', oerStandardCode: 'AI4K12.K2.BI3' },
        { slug: 'state_trace_loops', label: 'Nested Loop State Tracing', oerStandardCode: 'CSTA.1A-AP-14' },
      ],
    };
    return map[subject];
  }

  // Grades 3 & 4 Honors Stretch chips
  const gNum = gradeBand;
  const map: Record<EducationSubjectSlug, AllowedSkillChip[]> = {
    math: [
      { slug: `g${gNum}_multiplication_arrays`, label: 'Multiplication & Area Models', oerStandardCode: `${gNum}.OA.A.1` },
      { slug: `g${gNum}_fractions_numberline`, label: 'Fractions on Number Lines', oerStandardCode: `${gNum}.NF.A.2` },
      { slug: `g${gNum}_multistep_bar_models`, label: 'Multi-Step Bar Models', oerStandardCode: `${gNum}.OA.D.8` },
    ],
    reading_ela: [
      { slug: `g${gNum}_latin_greek_roots`, label: 'Latin & Greek Roots Matrix', oerStandardCode: `L.${gNum}.4.B` },
      { slug: `g${gNum}_nonfiction_synthesis`, label: 'Evidence & Main Idea Audit', oerStandardCode: `RI.${gNum}.1` },
    ],
    writing: [
      { slug: `g${gNum}_structured_cer_essay`, label: 'Claim-Evidence-Reasoning', oerStandardCode: `W.${gNum}.1` },
      { slug: `g${gNum}_complex_sentences`, label: 'Complex Sentence Clauses', oerStandardCode: `L.${gNum}.1` },
    ],
    science: [
      { slug: `g${gNum}_forces_energy_models`, label: 'Forces, Energy & Systems', oerStandardCode: `${gNum}-PS2-1` },
      { slug: `g${gNum}_data_table_analysis`, label: 'Experimental Data Tables', oerStandardCode: `${gNum}-ETS1-3` },
    ],
    history_geo: [
      { slug: `g${gNum}_primary_sources_timelines`, label: 'Primary Sources & Timelines', oerStandardCode: `CKHG.G${gNum}.U1` },
      { slug: `g${gNum}_latitude_scale_maps`, label: 'Coordinate & Scale Mapping', oerStandardCode: `CKHG.G${gNum}.GEO` },
    ],
    logic_coding: [
      { slug: `g${gNum}_binary_conditionals`, label: 'Binary & Compound Logic', oerStandardCode: 'CSTA.1B-AP-10' },
      { slug: `g${gNum}_ai_verification_audit`, label: 'AI Source Verification', oerStandardCode: 'AI4K12.35.BI3' },
    ],
  };
  return map[subject];
}

// ============================================================================
// 1. SQLite Schema & Safe Migrations
// ============================================================================

const initializedEducationDbs = new WeakSet<object>();

export function ensureEducationCenterSchema(sqlite: SqlDb): void {
  if (initializedEducationDbs.has(sqlite)) return;
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS child_education_grades (
      child_id TEXT NOT NULL,
      grade_band TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 0,
      is_primary INTEGER NOT NULL DEFAULT 0,
      label_tag TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (child_id, grade_band)
    );

    CREATE TABLE IF NOT EXISTS child_subject_curations (
      child_id TEXT NOT NULL,
      grade_band TEXT NOT NULL,
      subject TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      allow_kid_practice INTEGER NOT NULL DEFAULT 1,
      quick_rules_json TEXT NOT NULL DEFAULT '[]',
      compass_instructions TEXT NOT NULL DEFAULT '',
      allowed_skills_json TEXT NOT NULL DEFAULT '[]',
      rigor_tier TEXT NOT NULL DEFAULT 'honors',
      oer_spine_id TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      PRIMARY KEY (child_id, grade_band, subject)
    );

    CREATE TABLE IF NOT EXISTS child_education_settings (
      child_id TEXT PRIMARY KEY,
      global_compass_notes TEXT NOT NULL DEFAULT '',
      daily_bonus_max_count INTEGER NOT NULL DEFAULT 2,
      bonus_coins_per_sheet INTEGER NOT NULL DEFAULT 5,
      min_accuracy_pct INTEGER NOT NULL DEFAULT 80,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS kid_practice_daily_ledger (
      id TEXT PRIMARY KEY,
      child_id TEXT NOT NULL,
      date_key TEXT NOT NULL,
      worksheet_id TEXT NOT NULL,
      grade_band TEXT NOT NULL,
      subject TEXT NOT NULL,
      skill_slug TEXT NOT NULL,
      fun_twist TEXT,
      correct_count INTEGER,
      total_count INTEGER,
      score_pct INTEGER,
      bonus_coins_granted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS kid_practice_daily_ledger_child_date
      ON kid_practice_daily_ledger(child_id, date_key);

    CREATE TABLE IF NOT EXISTS starter_oer_blueprints (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      grade_band TEXT NOT NULL,
      subject TEXT NOT NULL,
      skill_tag TEXT NOT NULL,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      standards_codes_json TEXT NOT NULL DEFAULT '[]',
      oer_attribution TEXT NOT NULL,
      oer_license TEXT NOT NULL DEFAULT 'CC BY 4.0',
      blueprint_json TEXT NOT NULL
    );
  `);

  // Safe idempotent column migrations on `worksheets`
  try {
    const wsCols = sqlite.prepare('PRAGMA table_info(worksheets)').all() as Array<{ name: string }>;
    if (wsCols.length > 0) {
      const names = new Set(wsCols.map((c) => c.name));
      if (!names.has('origin')) {
        sqlite.exec("ALTER TABLE worksheets ADD COLUMN origin TEXT NOT NULL DEFAULT 'parent_assigned';");
      }
      if (!names.has('applied_compass_rules_json')) {
        sqlite.exec('ALTER TABLE worksheets ADD COLUMN applied_compass_rules_json TEXT;');
      }
      if (!names.has('oer_attribution')) {
        sqlite.exec('ALTER TABLE worksheets ADD COLUMN oer_attribution TEXT;');
      }
      if (!names.has('bonus_coins_awarded')) {
        sqlite.exec('ALTER TABLE worksheets ADD COLUMN bonus_coins_awarded INTEGER NOT NULL DEFAULT 0;');
      }
    }
  } catch {
    // Ignore when worksheets table is not yet created
  }

  seedStarterOerBlueprints(sqlite);
  initializedEducationDbs.add(sqlite);
}

// ============================================================================
// 2. Default Child Seeding
// ============================================================================

function detectChildTheme(sqlite: SqlDb, childId: string): AgeTheme {
  try {
    const row = sqlite.prepare('SELECT theme FROM profiles WHERE id = ?').get(childId) as
      | { theme?: string }
      | undefined;
    if (row?.theme === 'little' || row?.theme === 'explorers' || row?.theme === 'adventurers') {
      return row.theme;
    }
  } catch {
    // Ignore when profiles table absent in isolated tests
  }
  return 'explorers';
}

export function ensureChildEducationSeeded(
  sqlite: SqlDb,
  childId: string,
  ageTheme?: AgeTheme
): void {
  ensureEducationCenterSchema(sqlite);

  const nowIso = new Date().toISOString();
  const theme = ageTheme ?? detectChildTheme(sqlite, childId);

  sqlite
    .prepare(
      `INSERT OR IGNORE INTO child_education_settings (
         child_id, global_compass_notes, daily_bonus_max_count,
         bonus_coins_per_sheet, min_accuracy_pct, updated_at
       ) VALUES (?, '', ?, ?, ?, ?)`
    )
    .run(
      childId,
      DEFAULT_DAILY_BONUS_MAX_COUNT,
      DEFAULT_BONUS_COINS_PER_SHEET,
      DEFAULT_MIN_ACCURACY_PCT,
      nowIso
    );

  const existingGrades = sqlite
    .prepare('SELECT COUNT(*) AS cnt FROM child_education_grades WHERE child_id = ?')
    .get(childId) as { cnt: number };

  const primaryBand: EducationGradeBand =
    theme === 'little' ? 'K' : theme === 'adventurers' ? '2' : '1';
  const stretchBand: EducationGradeBand =
    theme === 'little' ? '1' : theme === 'adventurers' ? '3' : '2';

  if (Number(existingGrades?.cnt ?? 0) === 0) {
    const insGrade = sqlite.prepare(`
      INSERT OR IGNORE INTO child_education_grades (
        child_id, grade_band, enabled, is_primary, label_tag, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?)
    `);

    EDUCATION_GRADE_BANDS.forEach((band, idx) => {
      const isPrimary = band === primaryBand;
      const isStretch = band === stretchBand;
      const enabled = isPrimary || isStretch;
      const labelTag = isPrimary ? 'Core' : isStretch ? 'Stretch' : null;
      insGrade.run(childId, band, enabled ? 1 : 0, isPrimary ? 1 : 0, labelTag, idx);
    });
  }

  const existingCurations = sqlite
    .prepare('SELECT COUNT(*) AS cnt FROM child_subject_curations WHERE child_id = ?')
    .get(childId) as { cnt: number };

  if (Number(existingCurations?.cnt ?? 0) < EDUCATION_GRADE_BANDS.length * EDUCATION_SUBJECT_SLUGS.length) {
    const insCur = sqlite.prepare(`
      INSERT OR IGNORE INTO child_subject_curations (
        child_id, grade_band, subject, enabled, allow_kid_practice,
        quick_rules_json, compass_instructions, allowed_skills_json,
        rigor_tier, oer_spine_id, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, '', ?, 'honors', ?, ?)
    `);

    for (const band of EDUCATION_GRADE_BANDS) {
      const isPrimary = band === primaryBand;
      const isStretch = band === stretchBand;
      for (const subject of EDUCATION_SUBJECT_SLUGS) {
        // Primary Core grade unlocks all 6 subjects; Stretch grade unlocks Math + Reading by default
        // (parents can unlock Science/History/Writing/Logic via Dashboard or Compass MCP!)
        const subjectEnabled = isPrimary ? true : isStretch ? subject === 'math' || subject === 'reading_ela' : false;
        const quickRules = defaultQuickRulesForSubject(subject);
        const skills = defaultSkillChipsFor(band, subject);
        const spine = DEFAULT_OER_SPINE_BY_GRADE_SUBJECT[band][subject];
        insCur.run(
          childId,
          band,
          subject,
          subjectEnabled ? 1 : 0,
          1,
          JSON.stringify(quickRules),
          JSON.stringify(skills),
          spine,
          nowIso
        );
      }
    }
  }
}

// ============================================================================
// 3. Settings & Row Mappers
// ============================================================================

export interface ChildEducationSettings {
  childId: string;
  globalCompassNotes: string;
  dailyBonusMaxCount: number;
  bonusCoinsPerSheet: number;
  minAccuracyPct: number;
  updatedAt: string;
}

export function getEducationSettings(sqlite: SqlDb, childId: string): ChildEducationSettings {
  ensureChildEducationSeeded(sqlite, childId);
  const row = sqlite
    .prepare('SELECT * FROM child_education_settings WHERE child_id = ?')
    .get(childId) as
    | {
        child_id: string;
        global_compass_notes: string;
        daily_bonus_max_count: number;
        bonus_coins_per_sheet: number;
        min_accuracy_pct: number;
        updated_at: string;
      }
    | undefined;
  return {
    childId,
    globalCompassNotes: row?.global_compass_notes ?? '',
    dailyBonusMaxCount: Math.max(1, Number(row?.daily_bonus_max_count ?? DEFAULT_DAILY_BONUS_MAX_COUNT)),
    bonusCoinsPerSheet: Math.max(0, Number(row?.bonus_coins_per_sheet ?? DEFAULT_BONUS_COINS_PER_SHEET)),
    minAccuracyPct: Math.max(0, Math.min(100, Number(row?.min_accuracy_pct ?? DEFAULT_MIN_ACCURACY_PCT))),
    updatedAt: row?.updated_at ?? new Date().toISOString(),
  };
}

interface GradeRow {
  child_id: string;
  grade_band: string;
  enabled: number;
  is_primary: number;
  label_tag: string | null;
  sort_order: number;
}

interface CurationRow {
  child_id: string;
  grade_band: string;
  subject: string;
  enabled: number;
  allow_kid_practice: number;
  quick_rules_json: string;
  compass_instructions: string;
  allowed_skills_json: string;
  rigor_tier: string;
  oer_spine_id: string;
  updated_at: string;
}

function rowToGrade(row: GradeRow, pendingCount?: number): ChildGradeCuration {
  const gradeBand = normalizeGradeBand(row.grade_band);
  const labelTag =
    row.label_tag === 'Core' || row.label_tag === 'Stretch' || row.label_tag === 'Review'
      ? row.label_tag
      : undefined;
  return {
    childId: row.child_id,
    gradeBand,
    enabled: Boolean(row.enabled),
    isPrimary: Boolean(row.is_primary),
    ...(labelTag ? { labelTag } : {}),
    ...(pendingCount !== undefined ? { pendingCount } : {}),
  };
}

function rowToCuration(row: CurationRow): SubjectCompassCuration {
  const gradeBand = normalizeGradeBand(row.grade_band);
  const subject = normalizeEducationSubjectSlug(row.subject);
  const quickRules = sanitizeQuickRules(safeJsonParse<unknown[]>(row.quick_rules_json, []));
  const rawSkills = safeJsonParse<AllowedSkillChip[]>(row.allowed_skills_json, []);
  const allowedSkillChips =
    Array.isArray(rawSkills) && rawSkills.length > 0
      ? rawSkills.filter((s) => s && typeof s.slug === 'string' && typeof s.label === 'string')
      : defaultSkillChipsFor(gradeBand, subject);
  return SubjectCompassCurationSchema.parse({
    childId: row.child_id,
    gradeBand,
    subject,
    enabled: Boolean(row.enabled),
    allowKidPractice: Boolean(row.allow_kid_practice),
    quickRules,
    compassInstructions: String(row.compass_instructions ?? '').slice(0, 600),
    allowedSkillChips,
    rigorTier: row.rigor_tier === 'core' ? 'core' : 'honors',
    oerSpineId: row.oer_spine_id || DEFAULT_OER_SPINE_BY_GRADE_SUBJECT[gradeBand][subject],
    updatedAt: row.updated_at || new Date().toISOString(),
  });
}

// ============================================================================
// 4. CRUD & Snapshot Helpers
// ============================================================================

export function getSubjectCuration(
  sqlite: SqlDb,
  childId: string,
  gradeBand: EducationGradeBand,
  subject: EducationSubjectSlug
): SubjectCompassCuration {
  ensureChildEducationSeeded(sqlite, childId);
  const normGrade = normalizeGradeBand(gradeBand);
  const normSubj = normalizeEducationSubjectSlug(subject);
  const row = sqlite
    .prepare(
      'SELECT * FROM child_subject_curations WHERE child_id = ? AND grade_band = ? AND subject = ?'
    )
    .get(childId, normGrade, normSubj) as CurationRow | undefined;
  if (row) return rowToCuration(row);

  const nowIso = new Date().toISOString();
  return {
    childId,
    gradeBand: normGrade,
    subject: normSubj,
    enabled: false,
    allowKidPractice: true,
    quickRules: defaultQuickRulesForSubject(normSubj),
    compassInstructions: '',
    allowedSkillChips: defaultSkillChipsFor(normGrade, normSubj),
    rigorTier: 'honors',
    oerSpineId: DEFAULT_OER_SPINE_BY_GRADE_SUBJECT[normGrade][normSubj],
    updatedAt: nowIso,
  };
}

export interface UpdateChildGradesInput {
  grades?: Array<{
    gradeBand: EducationGradeBand;
    enabled: boolean;
    isPrimary?: boolean;
    labelTag?: 'Core' | 'Stretch' | 'Review' | null;
  }>;
  enabledGrades?: EducationGradeBand[];
  primaryGrade?: EducationGradeBand;
  globalCompassNotes?: string;
  dailyBonusMaxCount?: number;
  bonusCoinsPerSheet?: number;
  minAccuracyPct?: number;
}

export function updateChildGrades(
  sqlite: SqlDb,
  childId: string,
  input: UpdateChildGradesInput
): AdminEducationCenterState {
  ensureChildEducationSeeded(sqlite, childId);
  const nowIso = new Date().toISOString();

  if (Array.isArray(input.grades) && input.grades.length > 0) {
    const stmt = sqlite.prepare(`
      UPDATE child_education_grades
      SET enabled = ?, is_primary = ?, label_tag = ?
      WHERE child_id = ? AND grade_band = ?
    `);
    for (const g of input.grades) {
      const band = EducationGradeBandSchema.parse(normalizeGradeBand(g.gradeBand));
      const enabled = Boolean(g.enabled);
      const isPrimary = enabled && Boolean(g.isPrimary);
      const labelTag =
        g.labelTag === 'Core' || g.labelTag === 'Stretch' || g.labelTag === 'Review'
          ? g.labelTag
          : isPrimary
            ? 'Core'
            : enabled
              ? 'Stretch'
              : null;
      stmt.run(enabled ? 1 : 0, isPrimary ? 1 : 0, labelTag, childId, band);
    }
  } else if (Array.isArray(input.enabledGrades)) {
    const enabledSet = new Set(input.enabledGrades.map((g) => normalizeGradeBand(g)));
    const primary = input.primaryGrade ? normalizeGradeBand(input.primaryGrade) : undefined;
    if (primary) enabledSet.add(primary);
    const stmt = sqlite.prepare(`
      UPDATE child_education_grades
      SET enabled = ?, is_primary = ?, label_tag = ?
      WHERE child_id = ? AND grade_band = ?
    `);
    for (const band of EDUCATION_GRADE_BANDS) {
      const enabled = enabledSet.has(band);
      const isPrimary = primary ? band === primary : false;
      const labelTag = isPrimary ? 'Core' : enabled ? 'Stretch' : null;
      stmt.run(enabled ? 1 : 0, isPrimary ? 1 : 0, labelTag, childId, band);
    }
  }

  // Ensure at least one enabled grade is marked primary
  const allRows = sqlite
    .prepare('SELECT * FROM child_education_grades WHERE child_id = ? ORDER BY sort_order ASC')
    .all(childId) as GradeRow[];
  const enabledRows = allRows.filter((r) => Boolean(r.enabled));
  if (enabledRows.length > 0) {
    const primaryRows = enabledRows.filter((r) => Boolean(r.is_primary));
    const chosenPrimary =
      (input.primaryGrade
        ? enabledRows.find((r) => r.grade_band === normalizeGradeBand(input.primaryGrade))
        : undefined) ??
      primaryRows[0] ??
      enabledRows[0];
    if (chosenPrimary) {
      sqlite
        .prepare('UPDATE child_education_grades SET is_primary = CASE WHEN grade_band = ? THEN 1 ELSE 0 END WHERE child_id = ?')
        .run(chosenPrimary.grade_band, childId);
    }
  }

  if (
    input.globalCompassNotes !== undefined ||
    input.dailyBonusMaxCount !== undefined ||
    input.bonusCoinsPerSheet !== undefined ||
    input.minAccuracyPct !== undefined
  ) {
    const current = getEducationSettings(sqlite, childId);
    const notes =
      input.globalCompassNotes !== undefined
        ? String(input.globalCompassNotes).trim().slice(0, 600)
        : current.globalCompassNotes;
    const maxCount =
      input.dailyBonusMaxCount !== undefined && Number.isFinite(Number(input.dailyBonusMaxCount))
        ? Math.max(1, Math.min(10, Math.floor(Number(input.dailyBonusMaxCount))))
        : current.dailyBonusMaxCount;
    const coins =
      input.bonusCoinsPerSheet !== undefined && Number.isFinite(Number(input.bonusCoinsPerSheet))
        ? Math.max(0, Math.min(25, Math.floor(Number(input.bonusCoinsPerSheet))))
        : current.bonusCoinsPerSheet;
    const minAcc =
      input.minAccuracyPct !== undefined && Number.isFinite(Number(input.minAccuracyPct))
        ? Math.max(50, Math.min(100, Math.floor(Number(input.minAccuracyPct))))
        : current.minAccuracyPct;
    sqlite
      .prepare(
        `UPDATE child_education_settings
         SET global_compass_notes = ?, daily_bonus_max_count = ?, bonus_coins_per_sheet = ?, min_accuracy_pct = ?, updated_at = ?
         WHERE child_id = ?`
      )
      .run(notes, maxCount, coins, minAcc, nowIso, childId);
  }

  return getAdminEducationCenterState(sqlite, childId);
}

export interface UpdateSubjectCurationPatch {
  enabled?: boolean;
  allowKidPractice?: boolean;
  quickRules?: CompassQuickRuleId[];
  compassInstructions?: string;
  allowedSkillChips?: AllowedSkillChip[];
  rigorTier?: 'core' | 'honors';
  oerSpineId?: string;
}

export function updateSubjectCuration(
  sqlite: SqlDb,
  childId: string,
  gradeBand: EducationGradeBand,
  subject: EducationSubjectSlug,
  patch: UpdateSubjectCurationPatch
): SubjectCompassCuration {
  ensureChildEducationSeeded(sqlite, childId);
  const normGrade = EducationGradeBandSchema.parse(normalizeGradeBand(gradeBand));
  const normSubj = EducationSubjectSlugSchema.parse(normalizeEducationSubjectSlug(subject));
  const current = getSubjectCuration(sqlite, childId, normGrade, normSubj);
  const nowIso = new Date().toISOString();

  const nextEnabled = patch.enabled !== undefined ? Boolean(patch.enabled) : current.enabled;
  const nextAllowKid =
    patch.allowKidPractice !== undefined ? Boolean(patch.allowKidPractice) : current.allowKidPractice;
  const nextQuickRules =
    patch.quickRules !== undefined ? sanitizeQuickRules(patch.quickRules) : current.quickRules;
  const nextInstructions =
    patch.compassInstructions !== undefined
      ? String(patch.compassInstructions).trim().slice(0, 600)
      : current.compassInstructions;
  const nextSkills =
    Array.isArray(patch.allowedSkillChips) && patch.allowedSkillChips.length > 0
      ? patch.allowedSkillChips.map((s) => ({
          slug: String(s.slug).trim(),
          label: String(s.label).trim(),
          oerStandardCode: String(s.oerStandardCode ?? '').trim(),
        }))
      : current.allowedSkillChips;
  const nextRigor = patch.rigorTier === 'core' || patch.rigorTier === 'honors' ? patch.rigorTier : current.rigorTier;
  const nextSpine = patch.oerSpineId ? String(patch.oerSpineId).trim() : current.oerSpineId;

  sqlite
    .prepare(
      `INSERT INTO child_subject_curations (
         child_id, grade_band, subject, enabled, allow_kid_practice,
         quick_rules_json, compass_instructions, allowed_skills_json,
         rigor_tier, oer_spine_id, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(child_id, grade_band, subject) DO UPDATE SET
         enabled = excluded.enabled,
         allow_kid_practice = excluded.allow_kid_practice,
         quick_rules_json = excluded.quick_rules_json,
         compass_instructions = excluded.compass_instructions,
         allowed_skills_json = excluded.allowed_skills_json,
         rigor_tier = excluded.rigor_tier,
         oer_spine_id = excluded.oer_spine_id,
         updated_at = excluded.updated_at`
    )
    .run(
      childId,
      normGrade,
      normSubj,
      nextEnabled ? 1 : 0,
      nextAllowKid ? 1 : 0,
      JSON.stringify(nextQuickRules),
      nextInstructions,
      JSON.stringify(nextSkills),
      nextRigor,
      nextSpine,
      nowIso
    );

  // If enabling a subject inside a disabled grade, automatically unlock that grade band too
  if (nextEnabled) {
    sqlite
      .prepare(
        `UPDATE child_education_grades
         SET enabled = 1, label_tag = COALESCE(label_tag, 'Stretch')
         WHERE child_id = ? AND grade_band = ? AND enabled = 0`
      )
      .run(childId, normGrade);
  }

  return getSubjectCuration(sqlite, childId, normGrade, normSubj);
}

// ============================================================================
// 5. Practice Quota & Daily Ledger
// ============================================================================

export function getKidPracticeQuotaStatus(
  sqlite: SqlDb,
  childId: string,
  dateKey = localDateKey()
): KidPracticeQuotaStatus {
  ensureChildEducationSeeded(sqlite, childId);
  const settings = getEducationSettings(sqlite, childId);
  const row = sqlite
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM kid_practice_daily_ledger
       WHERE child_id = ? AND date_key = ? AND bonus_coins_granted > 0`
    )
    .get(childId, dateKey) as { cnt: number } | undefined;

  const bonusEarnedCount = Number(row?.cnt ?? 0);
  const remainingBonusSheets = Math.max(0, settings.dailyBonusMaxCount - bonusEarnedCount);

  return KidPracticeQuotaStatusSchema.parse({
    dateKey,
    bonusEarnedCount,
    dailyBonusMaxCount: settings.dailyBonusMaxCount,
    bonusCoinsPerSheet: settings.bonusCoinsPerSheet,
    remainingBonusSheets,
  });
}

export interface RecordKidPracticeAttemptInput {
  childId: string;
  dateKey?: string;
  worksheetId: string;
  gradeBand: EducationGradeBand;
  subject: EducationSubjectSlug;
  skillSlug: string;
  funTwist?: string | null;
  correctCount: number;
  totalCount: number;
  scorePct: number;
  bonusCoinsGranted?: number;
}

export function recordKidPracticeAttempt(
  sqlite: SqlDb,
  input: RecordKidPracticeAttemptInput
): { entry: KidPracticeLedgerItem; quota: KidPracticeQuotaStatus; bonusCoinsGranted: number } {
  ensureChildEducationSeeded(sqlite, input.childId);
  const dateKey = input.dateKey ?? localDateKey();
  const settings = getEducationSettings(sqlite, input.childId);
  const beforeQuota = getKidPracticeQuotaStatus(sqlite, input.childId, dateKey);

  const scorePct = Math.max(0, Math.min(100, Math.round(input.scorePct)));
  const computedBonus =
    input.bonusCoinsGranted !== undefined
      ? Math.max(0, Math.floor(input.bonusCoinsGranted))
      : scorePct >= settings.minAccuracyPct && beforeQuota.remainingBonusSheets > 0
        ? settings.bonusCoinsPerSheet
        : 0;

  const id = `kpl-${crypto.randomUUID().slice(0, 12)}`;
  const nowIso = new Date().toISOString();
  const normGrade = normalizeGradeBand(input.gradeBand);
  const normSubj = normalizeEducationSubjectSlug(input.subject);

  sqlite
    .prepare(
      `INSERT INTO kid_practice_daily_ledger (
         id, child_id, date_key, worksheet_id, grade_band, subject, skill_slug,
         fun_twist, correct_count, total_count, score_pct, bonus_coins_granted, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      input.childId,
      dateKey,
      input.worksheetId,
      normGrade,
      normSubj,
      input.skillSlug,
      input.funTwist ?? null,
      Math.max(0, Math.floor(input.correctCount)),
      Math.max(0, Math.floor(input.totalCount)),
      scorePct,
      computedBonus,
      nowIso
    );

  const afterQuota = getKidPracticeQuotaStatus(sqlite, input.childId, dateKey);

  let title = `${normSubj.toUpperCase()} Practice`;
  let savedToShelf = false;
  try {
    const ws = sqlite
      .prepare('SELECT title, origin FROM worksheets WHERE id = ?')
      .get(input.worksheetId) as { title?: string; origin?: string } | undefined;
    if (ws?.title) title = ws.title;
    if (ws?.origin === 'subject_shelf') savedToShelf = true;
  } catch {
    // Ignore if worksheets table absent
  }

  const entry: KidPracticeLedgerItem = {
    id,
    childId: input.childId,
    dateKey,
    worksheetId: input.worksheetId,
    title,
    gradeBand: normGrade,
    subject: normSubj,
    skillSlug: input.skillSlug,
    ...(input.funTwist ? { funTwist: input.funTwist } : {}),
    correctCount: Math.max(0, Math.floor(input.correctCount)),
    totalCount: Math.max(0, Math.floor(input.totalCount)),
    scorePct,
    bonusCoinsGranted: computedBonus,
    dailyBonusIndex: afterQuota.bonusEarnedCount,
    dailyBonusMax: afterQuota.dailyBonusMaxCount,
    savedToShelf,
    createdAt: nowIso,
  };

  return { entry, quota: afterQuota, bonusCoinsGranted: computedBonus };
}

export function saveKidPracticeToShelf(
  sqlite: SqlDb,
  childId: string,
  worksheetId: string
): { ok: boolean; worksheetId: string; error?: string } {
  ensureEducationCenterSchema(sqlite);
  try {
    const row = sqlite
      .prepare('SELECT id, child_id FROM worksheets WHERE id = ?')
      .get(worksheetId) as { id: string; child_id: string } | undefined;
    if (!row || row.child_id !== childId) {
      return { ok: false, worksheetId, error: 'Practice worksheet not found for explorer' };
    }
    sqlite
      .prepare(
        `UPDATE worksheets
         SET origin = 'subject_shelf', status = 'saved_library', saved_library_only = 0, updated_at = ?
         WHERE id = ?`
      )
      .run(new Date().toISOString(), worksheetId);
    return { ok: true, worksheetId };
  } catch (err) {
    return {
      ok: false,
      worksheetId,
      error: err instanceof Error ? err.message : 'Failed to save practice sheet to shelf',
    };
  }
}

// ============================================================================
// 6. Starter OER Catalog Queries
// ============================================================================

interface StarterOerRow {
  id: string;
  code: string;
  grade_band: string;
  subject: string;
  skill_tag: string;
  title: string;
  subtitle: string;
  standards_codes_json: string;
  oer_attribution: string;
  oer_license: string;
  blueprint_json: string;
}

function rowToStarterSummary(row: StarterOerRow): StarterOerBlueprintSummary {
  const bp = safeJsonParse<WorksheetBlueprint | null>(row.blueprint_json, null);
  const itemCount = bp ? bp.sections.reduce((acc, s) => acc + s.items.length, 0) : 5;
  return {
    id: row.id,
    code: row.code,
    gradeBand: normalizeGradeBand(row.grade_band),
    subject: normalizeEducationSubjectSlug(row.subject),
    skillTag: row.skill_tag,
    title: row.title,
    subtitle: row.subtitle,
    standardsCodes: safeJsonParse<string[]>(row.standards_codes_json, []),
    oerAttribution: row.oer_attribution,
    oerLicense: row.oer_license,
    itemCount: Math.max(1, itemCount),
  };
}

export function listStarterOerCatalog(
  sqlite: SqlDb,
  filters?: { gradeBand?: EducationGradeBand; subject?: EducationSubjectSlug }
): StarterOerBlueprintSummary[] {
  ensureEducationCenterSchema(sqlite);
  const rows = sqlite
    .prepare('SELECT * FROM starter_oer_blueprints ORDER BY grade_band ASC, code ASC')
    .all() as StarterOerRow[];
  return rows
    .map(rowToStarterSummary)
    .filter((item) => (!filters?.gradeBand ? true : item.gradeBand === normalizeGradeBand(filters.gradeBand)))
    .filter((item) =>
      !filters?.subject ? true : item.subject === normalizeEducationSubjectSlug(filters.subject)
    );
}

export function getStarterOerBlueprintByCode(
  sqlite: SqlDb,
  codeOrId: string
): { summary: StarterOerBlueprintSummary; blueprint: WorksheetBlueprint } | null {
  ensureEducationCenterSchema(sqlite);
  const needle = String(codeOrId ?? '').trim();
  if (!needle) return null;
  const row = sqlite
    .prepare('SELECT * FROM starter_oer_blueprints WHERE upper(code) = upper(?) OR id = ? LIMIT 1')
    .get(needle, needle) as StarterOerRow | undefined;
  if (!row) return null;
  const bp = WorksheetBlueprintSchema.parse(JSON.parse(row.blueprint_json));
  return {
    summary: rowToStarterSummary(row),
    blueprint: bp,
  };
}

// ============================================================================
// 7. Admin & Kid Snapshots (Zero Answer Keys on Kid Snapshot!)
// ============================================================================

function loadCurationsMap(
  sqlite: SqlDb,
  childId: string,
  gradeFilter?: Set<EducationGradeBand>
): Record<string, SubjectCompassCuration[]> {
  const rows = sqlite
    .prepare('SELECT * FROM child_subject_curations WHERE child_id = ? ORDER BY grade_band ASC, subject ASC')
    .all(childId) as CurationRow[];
  const byGrade: Record<string, SubjectCompassCuration[]> = {};
  for (const r of rows) {
    const cur = rowToCuration(r);
    if (gradeFilter && !gradeFilter.has(cur.gradeBand)) continue;
    if (!byGrade[cur.gradeBand]) byGrade[cur.gradeBand] = [];
    byGrade[cur.gradeBand].push(cur);
  }
  for (const band of Object.keys(byGrade)) {
    byGrade[band].sort(
      (a, b) =>
        EDUCATION_SUBJECT_SLUGS.indexOf(a.subject) - EDUCATION_SUBJECT_SLUGS.indexOf(b.subject)
    );
  }
  return byGrade;
}

function loadRecentPracticeFeed(sqlite: SqlDb, childId: string, limit = 25): KidPracticeLedgerItem[] {
  const settings = getEducationSettings(sqlite, childId);
  const rows = sqlite
    .prepare(
      `SELECT l.*, w.title AS ws_title, w.origin AS ws_origin
       FROM kid_practice_daily_ledger l
       LEFT JOIN worksheets w ON w.id = l.worksheet_id
       WHERE l.child_id = ?
       ORDER BY l.created_at DESC
       LIMIT ?`
    )
    .all(childId, Math.max(1, Math.min(100, limit))) as Array<{
    id: string;
    child_id: string;
    date_key: string;
    worksheet_id: string;
    grade_band: string;
    subject: string;
    skill_slug: string;
    fun_twist: string | null;
    correct_count: number | null;
    total_count: number | null;
    score_pct: number | null;
    bonus_coins_granted: number;
    created_at: string;
    ws_title?: string | null;
    ws_origin?: string | null;
  }>;

  // Count per-day bonus indices
  const dayBonusCounts = new Map<string, number>();
  const reversed = [...rows].reverse();
  const indexById = new Map<string, number>();
  for (const r of reversed) {
    if (r.bonus_coins_granted > 0) {
      const next = (dayBonusCounts.get(r.date_key) ?? 0) + 1;
      dayBonusCounts.set(r.date_key, next);
      indexById.set(r.id, next);
    } else {
      indexById.set(r.id, dayBonusCounts.get(r.date_key) ?? 0);
    }
  }

  return rows.map((r) => ({
    id: r.id,
    childId: r.child_id,
    dateKey: r.date_key,
    worksheetId: r.worksheet_id,
    title: r.ws_title || `${r.skill_slug.replace(/_/g, ' ')} Practice`,
    gradeBand: normalizeGradeBand(r.grade_band),
    subject: normalizeEducationSubjectSlug(r.subject),
    skillSlug: r.skill_slug,
    ...(r.fun_twist ? { funTwist: r.fun_twist } : {}),
    ...(r.correct_count !== null ? { correctCount: r.correct_count } : {}),
    ...(r.total_count !== null ? { totalCount: r.total_count } : {}),
    scorePct: r.score_pct,
    bonusCoinsGranted: r.bonus_coins_granted,
    dailyBonusIndex: indexById.get(r.id) ?? 0,
    dailyBonusMax: settings.dailyBonusMaxCount,
    savedToShelf: r.ws_origin === 'subject_shelf',
    createdAt: r.created_at,
  }));
}

export function getAdminEducationCenterState(
  sqlite: SqlDb,
  childId: string
): AdminEducationCenterState {
  ensureChildEducationSeeded(sqlite, childId);
  const settings = getEducationSettings(sqlite, childId);
  const gradeRows = sqlite
    .prepare('SELECT * FROM child_education_grades WHERE child_id = ? ORDER BY sort_order ASC')
    .all(childId) as GradeRow[];

  // Count pending assigned worksheets per grade band
  const pendingByGrade = new Map<string, number>();
  try {
    const wsCounts = sqlite
      .prepare(
        `SELECT grade_band, COUNT(*) AS cnt
         FROM worksheets
         WHERE child_id = ? AND status IN ('assigned', 'in_progress') AND COALESCE(origin, 'parent_assigned') != 'kid_practice'
         GROUP BY grade_band`
      )
      .all(childId) as Array<{ grade_band: string; cnt: number }>;
    for (const r of wsCounts) {
      pendingByGrade.set(normalizeGradeBand(r.grade_band), Number(r.cnt));
    }
  } catch {
    // Worksheets table optional
  }

  const grades = gradeRows.map((r) =>
    rowToGrade(r, pendingByGrade.get(normalizeGradeBand(r.grade_band)) ?? 0)
  );
  const curationsByGrade = loadCurationsMap(sqlite, childId);
  const practiceQuota = getKidPracticeQuotaStatus(sqlite, childId);
  const recentPracticeFeed = loadRecentPracticeFeed(sqlite, childId, 25);
  const starterOerCatalog = listStarterOerCatalog(sqlite);

  return AdminEducationCenterStateSchema.parse({
    childId,
    grades,
    curationsByGrade,
    practiceQuota,
    recentPracticeFeed,
    starterOerCatalog,
    globalCompassNotes: settings.globalCompassNotes,
  });
}

interface RawWorksheetForSnapshot {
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
  word_bank_json: string | null;
  checklist_item_id: string | null;
  saved_library_only?: number;
  scheduled_for_date?: string | null;
  origin?: string | null;
  applied_compass_rules_json?: string | null;
  oer_attribution?: string | null;
  bonus_coins_awarded?: number | null;
  created_at: string;
  updated_at: string;
}

function rowToKidSafeWorksheet(row: RawWorksheetForSnapshot): WorksheetDocument {
  const pageCount = Math.max(1, row.page_count || 1);
  const fields = safeJsonParse<WorksheetDocument['fields']>(row.fields_json, []);
  const savedValues = safeJsonParse<Record<string, string>>(row.saved_values_json, {});
  const scratchworkDataUrls = row.scratchwork_json
    ? safeJsonParse<Record<string, string> | undefined>(row.scratchwork_json, undefined)
    : undefined;
  const wordBank = row.word_bank_json
    ? safeJsonParse<string[] | undefined>(row.word_bank_json, undefined)
    : undefined;
  const appliedRules = row.applied_compass_rules_json
    ? safeJsonParse<string[] | undefined>(row.applied_compass_rules_json, undefined)
    : undefined;
  const rawOrigin = row.origin ?? 'parent_assigned';
  const origin: WorksheetDocument['origin'] =
    rawOrigin === 'subject_shelf' || rawOrigin === 'kid_practice' || rawOrigin === 'starter_oer'
      ? rawOrigin
      : 'parent_assigned';

  return {
    id: row.id,
    childId: row.child_id,
    title: row.title,
    subject: row.subject,
    gradeBand: normalizeGradeBand(row.grade_band),
    skillTag: row.skill_tag,
    sourceType: row.source_type as WorksheetDocument['sourceType'],
    ...(row.parent_worksheet_id ? { parentWorksheetId: row.parent_worksheet_id } : {}),
    ...(row.challenge_mode ? { challengeMode: row.challenge_mode as WorksheetDocument['challengeMode'] } : {}),
    pageCount,
    deskRelativePath: row.desk_relative_path,
    rewardCoins: row.reward_coins,
    status: row.status as WorksheetDocument['status'],
    fields,
    ...(Array.isArray(wordBank) && wordBank.length > 0 ? { wordBank } : {}),
    savedValues,
    ...(scratchworkDataUrls ? { scratchworkDataUrls } : {}),
    previewPageUrls: Array.from({ length: pageCount }, (_, i) => `/api/admin/worksheets/${row.id}/page/${i}.png`),
    pdfUrl: `/api/kid/worksheets/${row.id}/pdf`,
    checklistItemId: row.checklist_item_id ?? null,
    savedLibraryOnly: Boolean(row.saved_library_only),
    scheduledForDate: row.scheduled_for_date ?? null,
    origin,
    ...(Array.isArray(appliedRules) && appliedRules.length > 0 ? { appliedCompassRulesSummary: appliedRules } : {}),
    ...(row.oer_attribution ? { oerAttribution: row.oer_attribution } : {}),
    ...(typeof row.bonus_coins_awarded === 'number' ? { bonusCoinsAwarded: row.bonus_coins_awarded } : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Kid-Safe Education Center Snapshot (:4000 `/api/kid/education-center`) —
 * STRICTLY ZERO answer keys or expected answers.
 */
export function getKidEducationCenterSnapshot(
  sqlite: SqlDb,
  childId: string,
  opts: { aiLive?: boolean } = {}
): EducationCenterSnapshot {
  ensureChildEducationSeeded(sqlite, childId);

  const gradeRows = sqlite
    .prepare('SELECT * FROM child_education_grades WHERE child_id = ? AND enabled = 1 ORDER BY sort_order ASC')
    .all(childId) as GradeRow[];

  const enabledBands = new Set<EducationGradeBand>(gradeRows.map((r) => normalizeGradeBand(r.grade_band)));
  const primaryBand =
    gradeRows.find((r) => Boolean(r.is_primary))?.grade_band ?? gradeRows[0]?.grade_band ?? '1';
  const primaryGrade = normalizeGradeBand(primaryBand);

  const curationsByGrade = loadCurationsMap(sqlite, childId, enabledBands);

  const assignedItems: EducationAssignedItem[] = [];
  const practiceShelfItems: WorksheetDocument[] = [];
  const pendingCountByGrade = new Map<EducationGradeBand, number>();

  // 1. Assigned Worksheets + Subject Practice Shelf Worksheets
  // Project explicit metadata columns (skipping multi-MB scratchwork_json / blueprint_json blobs)
  try {
    const wsRows = sqlite
      .prepare(
        `SELECT id, child_id, title, subject, grade_band, skill_tag, source_type,
                parent_worksheet_id, challenge_mode, page_count, desk_relative_path,
                reward_coins, status, fields_json, saved_values_json,
                NULL AS scratchwork_json, word_bank_json, checklist_item_id,
                saved_library_only, scheduled_for_date, origin,
                applied_compass_rules_json, oer_attribution, bonus_coins_awarded,
                created_at, updated_at
         FROM worksheets
         WHERE child_id = ?
         ORDER BY updated_at DESC
         LIMIT 80`
      )
      .all(childId) as RawWorksheetForSnapshot[];

    for (const row of wsRows) {
      const doc = rowToKidSafeWorksheet(row);
      const subj = normalizeEducationSubjectSlug(doc.subject);
      const isShelfOrPractice = doc.origin === 'subject_shelf' || doc.origin === 'kid_practice';

      if (isShelfOrPractice) {
        if (doc.status !== 'draft_confirm') {
          practiceShelfItems.push(doc);
        }
        continue;
      }

      if (
        doc.status === 'assigned' ||
        doc.status === 'in_progress' ||
        doc.status === 'submitted' ||
        doc.status === 'approved'
      ) {
        const mappedStatus: EducationAssignedItem['status'] =
          doc.status === 'assigned'
            ? 'todo'
            : doc.status === 'in_progress'
              ? 'in_progress'
              : doc.status === 'submitted'
                ? 'submitted'
                : 'approved';
        if (mappedStatus === 'todo' || mappedStatus === 'in_progress') {
          pendingCountByGrade.set(doc.gradeBand, (pendingCountByGrade.get(doc.gradeBand) ?? 0) + 1);
        }
        assignedItems.push({
          id: `ws-item-${doc.id}`,
          kind: 'worksheet',
          title: doc.title,
          subtitle: doc.oerAttribution ? 'Fillable Honors OER PDF' : 'Fillable Worksheet PDF',
          gradeBand: doc.gradeBand,
          subject: subj,
          status: mappedStatus,
          rewardCoins: doc.rewardCoins,
          worksheetId: doc.id,
          checklistItemId: doc.checklistItemId ?? null,
          launchTarget: 'xplore-preview',
          deskRelativePath: doc.deskRelativePath,
          previewPageUrl: doc.previewPageUrls?.[0],
          itemCount: Math.max(1, doc.fields.length),
        });
      }
    }
  } catch {
    // Ignore when worksheets table unavailable
  }

  // 2. Active Today Curriculum Interactive App Assignments (synced with TODAY)
  try {
    const today = getToday(sqlite, childId);
    for (const a of today.assignments) {
      const subj = normalizeEducationSubjectSlug(a.subject);
      const mappedStatus: EducationAssignedItem['status'] =
        a.status === 'approved'
          ? 'approved'
          : a.status === 'done'
            ? 'done'
            : a.status === 'staged_review'
              ? 'submitted'
              : a.status === 'in_progress'
                ? 'in_progress'
                : 'todo';
      if (mappedStatus === 'todo' || mappedStatus === 'in_progress') {
        pendingCountByGrade.set(primaryGrade, (pendingCountByGrade.get(primaryGrade) ?? 0) + 1);
      }
      assignedItems.push({
        id: `cur-item-${a.enrollmentId}`,
        kind: 'interactive_app',
        title: a.title,
        subtitle: `${a.unitsDueToday} ${a.unitLabel}${a.unitsDueToday === 1 ? '' : 's'} due today`,
        gradeBand: primaryGrade,
        subject: subj,
        status: mappedStatus,
        rewardCoins: a.rewardCoins,
        enrollmentId: a.enrollmentId,
        launchTarget: a.launchTarget,
      });
    }
  } catch {
    // Curriculum tables optional
  }

  // 3. Recent Missed Skills (strictly labels + slugs, ZERO answer keys!)
  const recentMissedSkills: RecentMissedSkill[] = [];
  const seenMissed = new Set<string>();
  try {
    const attemptRows = sqlite
      .prepare(
        `SELECT a.missed_prompts_json, w.grade_band, w.subject, w.skill_tag
         FROM worksheet_attempts a
         INNER JOIN worksheets w ON w.id = a.worksheet_id
         WHERE a.child_id = ?
         ORDER BY a.submitted_at DESC
         LIMIT 12`
      )
      .all(childId) as Array<{
      missed_prompts_json: string;
      grade_band: string;
      subject: string;
      skill_tag: string;
    }>;

    for (const r of attemptRows) {
      const missed = safeJsonParse<string[]>(r.missed_prompts_json, []);
      if (missed.length === 0) continue;
      const g = normalizeGradeBand(r.grade_band);
      const s = normalizeEducationSubjectSlug(r.subject);
      const slug = r.skill_tag || 'tricky_misses';
      const key = `${g}:${s}:${slug}`;
      if (seenMissed.has(key)) continue;
      seenMissed.add(key);
      recentMissedSkills.push({
        gradeBand: g,
        subject: s,
        skillSlug: slug,
        label: `Review: ${missed.slice(0, 2).join(', ').slice(0, 48)}`,
      });
      if (recentMissedSkills.length >= 6) break;
    }
  } catch {
    // Ignore when worksheet_attempts absent
  }

  const activeGrades = gradeRows.map((r) =>
    rowToGrade(r, pendingCountByGrade.get(normalizeGradeBand(r.grade_band)) ?? 0)
  );

  const practiceQuota = getKidPracticeQuotaStatus(sqlite, childId);

  return EducationCenterSnapshotSchema.parse({
    childId,
    activeGrades,
    curationsByGrade,
    assignedItems,
    practiceShelfItems: practiceShelfItems.slice(0, 24),
    recentMissedSkills,
    practiceQuota,
    aiLive: Boolean(opts.aiLive),
  });
}
