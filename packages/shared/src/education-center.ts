import { z } from 'zod';
import {
  WorksheetDocumentSchema,
  WorksheetOriginSchema,
  type WorksheetDocument,
  type WorksheetOrigin,
} from './worksheets.js';

export const EDUCATION_GRADE_BANDS = ['K', '1', '2', '3', '4'] as const;
export const EducationGradeBandSchema = z.enum(EDUCATION_GRADE_BANDS);
export type EducationGradeBand = z.infer<typeof EducationGradeBandSchema>;

export const EDUCATION_GRADE_LABELS: Record<EducationGradeBand, string> = {
  K: 'K',
  '1': 'Grade 1',
  '2': 'Grade 2',
  '3': 'Grade 3',
  '4': 'Grade 4',
};

export const EDUCATION_SUBJECT_SLUGS = [
  'math',
  'reading_ela',
  'writing',
  'science',
  'history_geo',
  'logic_coding',
] as const;
export const EducationSubjectSlugSchema = z.enum(EDUCATION_SUBJECT_SLUGS);
export type EducationSubjectSlug = z.infer<typeof EducationSubjectSlugSchema>;

export interface EducationSubjectMeta {
  slug: EducationSubjectSlug;
  label: string;
  shortLabel: string;
  kidLabel: string;
  accentColor: string;
  icon: string;
}

export const EDUCATION_SUBJECT_META: Record<EducationSubjectSlug, EducationSubjectMeta> = {
  math: {
    slug: 'math',
    label: 'Math',
    shortLabel: 'Math',
    kidLabel: 'Math',
    accentColor: '#38bdf8',
    icon: 'math',
  },
  reading_ela: {
    slug: 'reading_ela',
    label: 'Reading & ELA',
    shortLabel: 'Reading',
    kidLabel: 'Reading & Phonics',
    accentColor: '#f59e0b',
    icon: 'reading',
  },
  writing: {
    slug: 'writing',
    label: 'Writing',
    shortLabel: 'Writing',
    kidLabel: 'Writing',
    accentColor: '#a78bfa',
    icon: 'writing',
  },
  science: {
    slug: 'science',
    label: 'Science',
    shortLabel: 'Science',
    kidLabel: 'Science',
    accentColor: '#10b981',
    icon: 'science',
  },
  history_geo: {
    slug: 'history_geo',
    label: 'History & Maps',
    shortLabel: 'History',
    kidLabel: 'History & Maps',
    accentColor: '#f97316',
    icon: 'history',
  },
  logic_coding: {
    slug: 'logic_coding',
    label: 'Logic & Coding',
    shortLabel: 'Logic',
    kidLabel: 'Logic & Coding',
    accentColor: '#22d3ee',
    icon: 'logic',
  },
};

export function normalizeEducationSubjectSlug(raw: unknown): EducationSubjectSlug {
  const s = String(raw ?? '').trim().toLowerCase();
  if ((EDUCATION_SUBJECT_SLUGS as readonly string[]).includes(s)) {
    return s as EducationSubjectSlug;
  }
  if (s === 'ela_reading' || s === 'language_arts' || s === 'reading' || s === 'phonics' || s === 'ela') {
    return 'reading_ela';
  }
  if (s === 'logic_cs' || s === 'logic' || s === 'coding' || s === 'stem' || s === 'thinking_skills' || s === 'cs') {
    return 'logic_coding';
  }
  if (s === 'history' || s === 'geography' || s === 'social_studies' || s === 'maps') {
    return 'history_geo';
  }
  if (s.includes('writ') || s.includes('grammar') || s.includes('spell')) {
    return 'writing';
  }
  if (s.includes('sci') || s.includes('lab') || s.includes('bio') || s.includes('earth')) {
    return 'science';
  }
  return 'math';
}

export const COMPASS_QUICK_RULE_IDS = [
  'ten_frames',
  'integer_bars',
  'no_borrowing',
  'mixed_equals_sign',
  'decodable_only',
  'elkonin_boxes',
  'short_stories_15w',
  'svg_diagrams',
  'honors_stretch_star',
] as const;
export const CompassQuickRuleIdSchema = z.enum(COMPASS_QUICK_RULE_IDS);
export type CompassQuickRuleId = z.infer<typeof CompassQuickRuleIdSchema>;

export interface CompassQuickRuleMeta {
  id: CompassQuickRuleId;
  label: string;
  shortLabel: string;
  directive: string;
  subjects: EducationSubjectSlug[];
}

export const COMPASS_QUICK_RULES_META: Record<CompassQuickRuleId, CompassQuickRuleMeta> = {
  ten_frames: {
    id: 'ten_frames',
    label: 'Ten-Frames',
    shortLabel: 'Ten-Frames',
    directive: 'Include vector double ten-frame diagrams to scaffold Make-a-Ten grouping.',
    subjects: ['math'],
  },
  integer_bars: {
    id: 'integer_bars',
    label: 'Integer Bars',
    shortLabel: 'Integer Bars',
    directive: 'Use Math-U-See style color-coded integer bar visuals alongside number problems.',
    subjects: ['math'],
  },
  no_borrowing: {
    id: 'no_borrowing',
    label: 'No Borrowing',
    shortLabel: 'No Borrowing',
    directive: 'Do not include multi-digit subtraction with borrowing/regrouping unless explicitly bridging within 20.',
    subjects: ['math'],
  },
  mixed_equals_sign: {
    id: 'mixed_equals_sign',
    label: 'Mixed = Sign',
    shortLabel: 'Mixed = Sign',
    directive: 'Vary equals-sign placement (e.g., 14 = [ ] + 6 and 9 + 4 = 10 + [ ]) to teach relational equivalence.',
    subjects: ['math'],
  },
  decodable_only: {
    id: 'decodable_only',
    label: 'Decodable Only',
    shortLabel: 'Decodable Only',
    directive: 'Enforce Science of Reading decodable text aligned to UFLI/CKLA phonics scope; zero picture-guessing prompts.',
    subjects: ['reading_ela', 'writing'],
  },
  elkonin_boxes: {
    id: 'elkonin_boxes',
    label: 'Elkonin Boxes',
    shortLabel: 'Elkonin Boxes',
    directive: 'Render vector phoneme-grapheme Elkonin sound boxes for orthographic mapping.',
    subjects: ['reading_ela', 'writing'],
  },
  short_stories_15w: {
    id: 'short_stories_15w',
    label: 'Short Stories',
    shortLabel: 'Short Stories',
    directive: 'Keep word problems and narrative prompts concise (<= 15 words per sentence).',
    subjects: ['math', 'reading_ela', 'writing', 'science', 'history_geo', 'logic_coding'],
  },
  svg_diagrams: {
    id: 'svg_diagrams',
    label: 'Simple Diagrams',
    shortLabel: 'Diagram Labels',
    directive: 'Include clean labeled vector SVG diagrams (ray paths, maps, tape models, or logic gates).',
    subjects: ['math', 'science', 'history_geo', 'logic_coding'],
  },
  honors_stretch_star: {
    id: 'honors_stretch_star',
    label: 'Honors ★ Stretch',
    shortLabel: 'Honors ★',
    directive: 'Include a final non-routine ★ Honors Stretch transfer problem at the bottom of the sheet.',
    subjects: ['math', 'reading_ela', 'writing', 'science', 'history_geo', 'logic_coding'],
  },
};

export const AllowedSkillChipSchema = z.object({
  slug: z.string().min(1),
  label: z.string().min(1),
  oerStandardCode: z.string().default(''),
});
export type AllowedSkillChip = z.infer<typeof AllowedSkillChipSchema>;

export const ChildGradeCurationSchema = z.object({
  childId: z.string().min(1),
  gradeBand: EducationGradeBandSchema,
  enabled: z.boolean(),
  isPrimary: z.boolean(),
  labelTag: z.enum(['Core', 'Stretch', 'Review']).optional(),
  pendingCount: z.number().int().nonnegative().optional(),
});
export type ChildGradeCuration = z.infer<typeof ChildGradeCurationSchema>;

export const SubjectCompassCurationSchema = z.object({
  childId: z.string().min(1),
  gradeBand: EducationGradeBandSchema,
  subject: EducationSubjectSlugSchema,
  enabled: z.boolean(),
  allowKidPractice: z.boolean(),
  quickRules: z.array(CompassQuickRuleIdSchema).default([]),
  compassInstructions: z.string().max(600).default(''),
  allowedSkillChips: z.array(AllowedSkillChipSchema).default([]),
  rigorTier: z.enum(['core', 'honors']).default('honors'),
  oerSpineId: z.string().default(''),
  updatedAt: z.string(),
});
export type SubjectCompassCuration = z.infer<typeof SubjectCompassCurationSchema>;

export const KidPracticeRequestSchema = z.object({
  childId: z.string().min(1),
  gradeBand: EducationGradeBandSchema,
  subject: EducationSubjectSlugSchema,
  skillSlug: z.union([z.literal('tricky_misses'), z.string().min(1)]),
  funTwist: z.string().max(120).optional(),
  itemCount: z.union([z.literal(5), z.literal(10)]).default(5),
  format: z.enum(['fillable_pdf', 'interactive_drill']).default('fillable_pdf'),
});
export type KidPracticeRequest = z.infer<typeof KidPracticeRequestSchema>;

export const KidPracticeQuotaStatusSchema = z.object({
  dateKey: z.string().min(1),
  bonusEarnedCount: z.number().int().nonnegative(),
  dailyBonusMaxCount: z.number().int().positive().default(2),
  bonusCoinsPerSheet: z.number().int().nonnegative().default(5),
  remainingBonusSheets: z.number().int().nonnegative(),
});
export type KidPracticeQuotaStatus = z.infer<typeof KidPracticeQuotaStatusSchema>;

export const EducationAssignedItemSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['worksheet', 'interactive_app']),
  title: z.string().min(1),
  subtitle: z.string().default(''),
  gradeBand: EducationGradeBandSchema,
  subject: EducationSubjectSlugSchema,
  status: z.enum(['todo', 'in_progress', 'submitted', 'done', 'approved']),
  rewardCoins: z.number().int().nonnegative().default(15),
  worksheetId: z.string().optional(),
  checklistItemId: z.string().nullable().optional(),
  enrollmentId: z.string().optional(),
  launchTarget: z.string().optional(),
  deskRelativePath: z.string().optional(),
  previewPageUrl: z.string().optional(),
  itemCount: z.number().int().positive().optional(),
});
export type EducationAssignedItem = z.infer<typeof EducationAssignedItemSchema>;

export const RecentMissedSkillSchema = z.object({
  gradeBand: EducationGradeBandSchema,
  subject: EducationSubjectSlugSchema,
  skillSlug: z.string().min(1),
  label: z.string().min(1),
});
export type RecentMissedSkill = z.infer<typeof RecentMissedSkillSchema>;

/**
 * Kid-Safe Education Center Snapshot (:4000 `/api/kid/education-center`) —
 * STRICTLY ZERO answer keys.
 */
export const EducationCenterSnapshotSchema = z.object({
  childId: z.string().min(1),
  activeGrades: z.array(ChildGradeCurationSchema),
  curationsByGrade: z.record(z.string(), z.array(SubjectCompassCurationSchema)),
  assignedItems: z.array(EducationAssignedItemSchema),
  practiceShelfItems: z.array(WorksheetDocumentSchema),
  recentMissedSkills: z.array(RecentMissedSkillSchema),
  practiceQuota: KidPracticeQuotaStatusSchema,
  aiLive: z.boolean(),
});
export type EducationCenterSnapshot = z.infer<typeof EducationCenterSnapshotSchema>;

export const KidPracticeLedgerItemSchema = z.object({
  id: z.string().min(1),
  childId: z.string().min(1),
  dateKey: z.string().min(1),
  worksheetId: z.string().min(1),
  title: z.string().min(1),
  gradeBand: EducationGradeBandSchema,
  subject: EducationSubjectSlugSchema,
  skillSlug: z.string().min(1),
  funTwist: z.string().optional(),
  correctCount: z.number().int().nonnegative().optional(),
  totalCount: z.number().int().nonnegative().optional(),
  scorePct: z.number().int().min(0).max(100).nullable().optional(),
  bonusCoinsGranted: z.number().int().nonnegative().default(0),
  dailyBonusIndex: z.number().int().nonnegative().optional(),
  dailyBonusMax: z.number().int().positive().optional(),
  savedToShelf: z.boolean().optional(),
  createdAt: z.string(),
});
export type KidPracticeLedgerItem = z.infer<typeof KidPracticeLedgerItemSchema>;

export const StarterOerBlueprintSummarySchema = z.object({
  id: z.string().min(1),
  code: z.string().min(1),
  gradeBand: EducationGradeBandSchema,
  subject: EducationSubjectSlugSchema,
  skillTag: z.string().min(1),
  title: z.string().min(1),
  subtitle: z.string().default(''),
  standardsCodes: z.array(z.string()).default([]),
  oerAttribution: z.string().min(1),
  oerLicense: z.string().default('CC BY 4.0'),
  itemCount: z.number().int().positive().default(6),
});
export type StarterOerBlueprintSummary = z.infer<typeof StarterOerBlueprintSummarySchema>;

export const CompassSamplePreviewResultSchema = z.object({
  gradeBand: EducationGradeBandSchema,
  subject: EducationSubjectSlugSchema,
  promptText: z.string().min(1),
  visualModelLabel: z.string().default(''),
  socraticHintRung1: z.string().default(''),
  appliedRulesSummary: z.array(z.string()).default([]),
  mode: z.enum(['live', 'offline_deterministic']),
});
export type CompassSamplePreviewResult = z.infer<typeof CompassSamplePreviewResultSchema>;

export const AdminEducationCenterStateSchema = z.object({
  childId: z.string().min(1),
  grades: z.array(ChildGradeCurationSchema),
  curationsByGrade: z.record(z.string(), z.array(SubjectCompassCurationSchema)),
  practiceQuota: KidPracticeQuotaStatusSchema,
  recentPracticeFeed: z.array(KidPracticeLedgerItemSchema),
  starterOerCatalog: z.array(StarterOerBlueprintSummarySchema),
  globalCompassNotes: z.string().default(''),
});
export type AdminEducationCenterState = z.infer<typeof AdminEducationCenterStateSchema>;

export { WorksheetOriginSchema, type WorksheetOrigin, type WorksheetDocument };
