export const WORKSHEET_FIELD_KINDS = [
  'number_box',
  'carry_box',
  'text_line',
  'multiline_notes',
  'choice_bubble',
] as const;
export type WorksheetFieldKind = (typeof WORKSHEET_FIELD_KINDS)[number];

export const WORKSHEET_GRADE_BANDS = ['K', '1', '2', '3', '4'] as const;
export type WorksheetGradeBand = (typeof WORKSHEET_GRADE_BANDS)[number];

export const WORKSHEET_ORIGINS = [
  'parent_assigned',
  'subject_shelf',
  'kid_practice',
  'starter_oer',
] as const;
export type WorksheetOrigin = (typeof WORKSHEET_ORIGINS)[number];

export const WORKSHEET_SOURCE_TYPES = [
  'camera_upload',
  'pdf_upload',
  'grokbot_generated',
] as const;
export type WorksheetSourceType = (typeof WORKSHEET_SOURCE_TYPES)[number];

export const WORKSHEET_CHALLENGE_MODES = [
  'baseline',
  'easier',
  'same_challenge',
  'harder',
  'next_challenge',
] as const;
export type WorksheetChallengeMode = (typeof WORKSHEET_CHALLENGE_MODES)[number];

export const WORKSHEET_FOLLOWUP_MODES = ['easier', 'same_challenge', 'harder', 'next_challenge'] as const;
export type WorksheetFollowUpMode = (typeof WORKSHEET_FOLLOWUP_MODES)[number];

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
export type WorksheetOcrEngine = (typeof WORKSHEET_OCR_ENGINES)[number];

export const WORKSHEET_STATUSES = [
  'draft_confirm',
  'saved_library',
  'queued_tomorrow',
  'assigned',
  'in_progress',
  'submitted',
  'approved',
] as const;
export type WorksheetStatus = (typeof WORKSHEET_STATUSES)[number];

export const WORKSHEET_VISUAL_SCAFFOLD_CHOICES = [
  'auto',
  'ten_frame',
  'number_line',
  'base_ten',
  'state_map',
  'word_bank',
] as const;
export type WorksheetVisualScaffoldChoice = (typeof WORKSHEET_VISUAL_SCAFFOLD_CHOICES)[number];

export const WORKSHEET_LENGTH_CHOICES = [5, 10, 15] as const;
export type WorksheetLengthChoice = (typeof WORKSHEET_LENGTH_CHOICES)[number];
