import { z } from 'zod';

export const WORKSHEET_FIELD_KINDS = [
  'number_box',
  'carry_box',
  'text_line',
  'multiline_notes',
  'choice_bubble',
] as const;
export const WorksheetFieldKindSchema = z.enum(WORKSHEET_FIELD_KINDS);
export type WorksheetFieldKind = z.infer<typeof WorksheetFieldKindSchema>;

export const WorksheetRectPctSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  w: z.number().min(0.005).max(1),
  h: z.number().min(0.005).max(1),
});
export type WorksheetRectPct = z.infer<typeof WorksheetRectPctSchema>;

export const WorksheetChoiceOptionSchema = z.object({
  value: z.string().min(1),
  label: z.string().min(1),
  rectPct: WorksheetRectPctSchema,
});
export type WorksheetChoiceOption = z.infer<typeof WorksheetChoiceOptionSchema>;

export const WorksheetFieldSpecSchema = z.object({
  id: z.string().min(1),
  index: z.number().int().positive(),
  page: z.number().int().nonnegative(),
  kind: WorksheetFieldKindSchema,
  rectPct: WorksheetRectPctSchema,
  promptSummary: z.string().default(''),
  choiceOptions: z.array(WorksheetChoiceOptionSchema).optional(),
  maxLength: z.number().int().positive().optional(),
  tabOrder: z.number().int().nonnegative(),
});
export type WorksheetFieldSpec = z.infer<typeof WorksheetFieldSpecSchema>;

export const WORKSHEET_GRADE_BANDS = ['K', '1', '2', '3'] as const;
export const WorksheetGradeBandSchema = z.enum(WORKSHEET_GRADE_BANDS);
export type WorksheetGradeBand = z.infer<typeof WorksheetGradeBandSchema>;

export const WORKSHEET_SOURCE_TYPES = [
  'camera_upload',
  'pdf_upload',
  'grokbot_generated',
] as const;
export const WorksheetSourceTypeSchema = z.enum(WORKSHEET_SOURCE_TYPES);
export type WorksheetSourceType = z.infer<typeof WorksheetSourceTypeSchema>;

export const WORKSHEET_CHALLENGE_MODES = [
  'baseline',
  'easier',
  'same_challenge',
  'harder',
  'next_challenge',
] as const;
export const WorksheetChallengeModeSchema = z.enum(WORKSHEET_CHALLENGE_MODES);
export type WorksheetChallengeMode = z.infer<typeof WorksheetChallengeModeSchema>;

export const WORKSHEET_FOLLOWUP_MODES = ['easier', 'same_challenge', 'harder', 'next_challenge'] as const;
export const WorksheetFollowUpModeSchema = z.enum(WORKSHEET_FOLLOWUP_MODES);
export type WorksheetFollowUpMode = z.infer<typeof WorksheetFollowUpModeSchema>;

export type CanonicalFollowUpMode = 'easier' | 'same_challenge' | 'harder';

export function normalizeFollowUpMode(mode: unknown): CanonicalFollowUpMode {
  if (mode === 'easier') return 'easier';
  if (mode === 'same_challenge') return 'same_challenge';
  return 'harder';
}

export const WORKSHEET_OCR_ENGINES = [
  'tesseract_native',
  'tesseract_wasm',
  'pdf_acroform',
  'fallback',
] as const;
export const WorksheetOcrEngineSchema = z.enum(WORKSHEET_OCR_ENGINES);
export type WorksheetOcrEngine = z.infer<typeof WorksheetOcrEngineSchema>;

export const WORKSHEET_STATUSES = [
  'draft_confirm',
  'assigned',
  'in_progress',
  'submitted',
  'approved',
] as const;
export const WorksheetStatusSchema = z.enum(WORKSHEET_STATUSES);
export type WorksheetStatus = z.infer<typeof WorksheetStatusSchema>;

/**
 * Kid-Safe Worksheet Document — STRICTLY ZERO answer-key fields.
 * Served on :4000 /api/kid/worksheets/* and visible to mcp:kid_tutor.
 */
export const WorksheetDocumentSchema = z.object({
  id: z.string().min(1),
  childId: z.string().min(1),
  title: z.string().min(1),
  subject: z.string().min(1),
  gradeBand: WorksheetGradeBandSchema,
  skillTag: z.string().min(1),
  sourceType: WorksheetSourceTypeSchema,
  parentWorksheetId: z.string().optional(),
  challengeMode: WorksheetChallengeModeSchema.optional(),
  pageCount: z.number().int().positive(),
  deskRelativePath: z.string().min(1),
  rewardCoins: z.number().int().nonnegative().default(15),
  status: WorksheetStatusSchema,
  fields: z.array(WorksheetFieldSpecSchema),
  wordBank: z.array(z.string()).optional(),
  savedValues: z.record(z.string(), z.string()).default({}),
  scratchworkDataUrls: z.record(z.string(), z.string()).optional(),
  previewPageUrls: z.array(z.string()).optional(),
  pdfUrl: z.string().optional(),
  checklistItemId: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type WorksheetDocument = z.infer<typeof WorksheetDocumentSchema>;

export const WORKSHEET_GRADING_MODES = [
  'exact_number',
  'normalized_text',
  'choice_id',
  'parent_rubric',
] as const;
export const WorksheetGradingModeSchema = z.enum(WORKSHEET_GRADING_MODES);
export type WorksheetGradingMode = z.infer<typeof WorksheetGradingModeSchema>;

/**
 * Admin / Daemon ONLY — NEVER exposed to /api/kid/*, PDF metadata, or mcp:kid_tutor.
 */
export const WorksheetAnswerKeyEntrySchema = z.object({
  fieldId: z.string().min(1),
  acceptedAnswers: z.array(z.string()),
  gradingMode: WorksheetGradingModeSchema,
  commonMistakeTag: z.string().optional(),
  socraticHintSeeds: z.tuple([z.string(), z.string(), z.string()]).optional(),
});
export type WorksheetAnswerKeyEntry = z.infer<typeof WorksheetAnswerKeyEntrySchema>;

export const WorksheetFieldGradeResultSchema = z.object({
  fieldId: z.string().min(1),
  index: z.number().int().positive(),
  promptSummary: z.string(),
  submittedValue: z.string(),
  expectedAnswers: z.array(z.string()),
  gradingMode: WorksheetGradingModeSchema,
  status: z.enum(['correct', 'missed', 'needs_parent_review', 'blank']),
  hintCount: z.number().int().nonnegative().default(0),
});
export type WorksheetFieldGradeResult = z.infer<typeof WorksheetFieldGradeResultSchema>;

/**
 * Admin :8443 Review Payload — graded worksheet attempt summary.
 */
export const WorksheetAttemptSummarySchema = z.object({
  attemptId: z.string().min(1),
  worksheetId: z.string().min(1),
  childId: z.string().min(1),
  worksheetTitle: z.string().optional(),
  deskRelativePath: z.string().optional(),
  subject: z.string().optional(),
  skillTag: z.string().optional(),
  gradeBand: WorksheetGradeBandSchema.optional(),
  rewardCoins: z.number().int().nonnegative().optional(),
  autoGradableCount: z.number().int().nonnegative(),
  correctCount: z.number().int().nonnegative(),
  missedFieldIds: z.array(z.string()),
  missedPromptsSummary: z.array(z.string()),
  totalHintCount: z.number().int().nonnegative(),
  hintsByField: z.record(z.string(), z.number().int().nonnegative()),
  fieldResults: z.array(WorksheetFieldGradeResultSchema).default([]),
  savedValues: z.record(z.string(), z.string()).default({}),
  scratchworkDataUrls: z.record(z.string(), z.string()).optional(),
  submittedPdfUrl: z.string(),
  previewPageUrls: z.array(z.string()).optional(),
  submittedAt: z.string().optional(),
  approvedAt: z.string().optional(),
  parentNote: z.string().nullable().optional(),
  coinsAwarded: z.number().int().nonnegative().default(0),
});
export type WorksheetAttemptSummary = z.infer<typeof WorksheetAttemptSummarySchema>;

export const WORKSHEET_VISUAL_DIAGRAM_KINDS = [
  'ten_frame_pair',
  'integer_bars',
  'number_line_hops',
  'base_ten_regroup',
  'analog_clock',
  'fraction_bars',
  'word_bank_box',
  'state_map_callouts',
  'sanitized_svg',
] as const;
export const WorksheetVisualDiagramKindSchema = z.enum(WORKSHEET_VISUAL_DIAGRAM_KINDS);
export type WorksheetVisualDiagramKind = z.infer<typeof WorksheetVisualDiagramKindSchema>;

export const WorksheetVisualDiagramSpecSchema = z.object({
  kind: WorksheetVisualDiagramKindSchema,
  caption: z.string().optional(),
  // Ten-frame pair
  firstCount: z.number().int().min(0).max(20).optional(),
  secondCount: z.number().int().min(0).max(20).optional(),
  // Number line hops
  min: z.number().optional(),
  max: z.number().optional(),
  step: z.number().positive().optional(),
  startAt: z.number().optional(),
  hops: z.array(z.object({ delta: z.number(), label: z.string().optional() })).optional(),
  // Base-ten regrouping
  tensA: z.number().int().min(0).max(9).optional(),
  onesA: z.number().int().min(0).max(9).optional(),
  tensB: z.number().int().min(0).max(9).optional(),
  onesB: z.number().int().min(0).max(9).optional(),
  // Analog clock
  hour: z.number().int().min(1).max(12).optional(),
  minute: z.number().int().min(0).max(59).optional(),
  // Fraction bars
  bars: z
    .array(
      z.object({
        numerator: z.number().int().nonnegative(),
        denominator: z.number().int().positive(),
        label: z.string().optional(),
      }),
    )
    .optional(),
  // Word bank
  words: z.array(z.string()).optional(),
  // State / region map callouts (vector polygon + dashed border + capital star + pointer arrows)
  stateName: z.string().optional(),
  regionTitle: z.string().optional(),
  borderCalloutLabel: z.string().optional(),
  capitalCalloutLabel: z.string().optional(),
  showCompassRose: z.boolean().optional(),
  neighborLabels: z.array(z.string()).optional(),
  mapVariant: z.enum(['single_state', 'multi_state_region']).optional(),
  // Sanitized inline SVG
  svgMarkup: z.string().optional(),
});
export type WorksheetVisualDiagramSpec = z.infer<typeof WorksheetVisualDiagramSpecSchema>;

export const WORKSHEET_BLUEPRINT_ITEM_LAYOUTS = [
  'horizontal_equation',
  'vertical_regroup_arithmetic',
  'word_problem_choices',
  'phonics_fill_chunk',
  'inline_sentence_blank',
  'map_callout_label',
  'short_response_ruled',
] as const;
export const WorksheetBlueprintItemLayoutSchema = z.enum(WORKSHEET_BLUEPRINT_ITEM_LAYOUTS);
export type WorksheetBlueprintItemLayout = z.infer<typeof WorksheetBlueprintItemLayoutSchema>;

export const WorksheetBlueprintItemSchema = z.object({
  id: z.string().min(1),
  number: z.number().int().positive(),
  layout: WorksheetBlueprintItemLayoutSchema,
  promptText: z.string().min(1),
  tokens: z.array(z.string()).default([]),
  topOperand: z.number().int().optional(),
  bottomOperand: z.number().int().optional(),
  operator: z.enum(['+', '-', 'x']).optional(),
  needsCarryBox: z.boolean().optional(),
  choices: z.array(z.object({ value: z.string(), label: z.string() })).optional(),
  equationStem: z.string().optional(),
  unitSuffix: z.string().optional(),
  illustrationSvg: z.string().optional(),
  fields: z.array(
    z.object({
      id: z.string().min(1),
      kind: WorksheetFieldKindSchema,
      promptSummary: z.string(),
      maxLength: z.number().int().positive().optional(),
      choiceValues: z.array(z.string()).optional(),
    }),
  ),
  answerKeys: z.array(WorksheetAnswerKeyEntrySchema),
});
export type WorksheetBlueprintItem = z.infer<typeof WorksheetBlueprintItemSchema>;

export const WorksheetBlueprintSectionSchema = z.object({
  heading: z.string().min(1),
  visualModel: WorksheetVisualDiagramSpecSchema.optional(),
  items: z.array(WorksheetBlueprintItemSchema).min(1),
});
export type WorksheetBlueprintSection = z.infer<typeof WorksheetBlueprintSectionSchema>;

/**
 * GrokBot Structured JSON -> Deterministic Vector Fillable PDF Blueprint.
 */
export const WorksheetBlueprintSchema = z.object({
  title: z.string().min(1),
  subtitle: z.string().default(''),
  subject: z.string().min(1),
  gradeBand: WorksheetGradeBandSchema,
  skillTag: z.string().min(1),
  challengeMode: WorksheetFollowUpModeSchema,
  pedagogicalRationale: z.string(),
  instructions: z.string(),
  wordBank: z.array(z.string()).optional(),
  rewardCoins: z.number().int().nonnegative().default(15),
  sections: z.array(WorksheetBlueprintSectionSchema).min(1),
});
export type WorksheetBlueprint = z.infer<typeof WorksheetBlueprintSchema>;

/**
 * Admin-only worksheet detail bundle (includes answerKey + latestAttempt + blueprint).
 */
export const WorksheetAdminDetailSchema = z.object({
  worksheet: WorksheetDocumentSchema,
  answerKey: z.array(WorksheetAnswerKeyEntrySchema),
  latestAttempt: WorksheetAttemptSummarySchema.nullable().default(null),
  blueprint: WorksheetBlueprintSchema.nullable().optional(),
  extractionEngine: z.enum(['grokbot', 'offline_ocr', 'pdf_acroform', 'blueprint']).optional(),
  ocrEngineUsed: WorksheetOcrEngineSchema.optional(),
  warnings: z.array(z.string()).default([]),
});
export type WorksheetAdminDetail = z.infer<typeof WorksheetAdminDetailSchema>;
