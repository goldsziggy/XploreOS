export const CURRICULUM_SUBJECTS = [
  'language_arts',
  'math',
  'thinking_skills',
  'history',
  'geography',
  'science',
  'stem',
  'art',
] as const;
export type CurriculumSubject = (typeof CURRICULUM_SUBJECTS)[number];

export const CURRICULUM_SUBJECT_LABELS: Record<CurriculumSubject, string> = {
  language_arts: 'Language Arts',
  math: 'Math',
  thinking_skills: 'Thinking Skills',
  history: 'History & Social Studies',
  geography: 'Geography',
  science: 'Science',
  stem: 'STEM',
  art: 'Art',
};

export const CURRICULUM_GRADE_BANDS = ['K', '1', '2'] as const;
export type CurriculumGradeBand = (typeof CURRICULUM_GRADE_BANDS)[number];

export const CURRICULUM_DELIVERY_MODES = [
  'native_app',
  'content_pack',
  'hybrid_companion',
  'maker_quest',
] as const;
export type CurriculumDeliveryMode = (typeof CURRICULUM_DELIVERY_MODES)[number];

export const CURRICULUM_PACING_MODELS = [
  'finite_units',
  'unlimited_skill',
  'sequential_project',
] as const;
export type CurriculumPacingModel = (typeof CURRICULUM_PACING_MODELS)[number];

export const CURRICULUM_WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri'] as const;
export type CurriculumWeekday = (typeof CURRICULUM_WEEKDAYS)[number];

export const CURRICULUM_VERIFICATION_MODES = [
  'auto_solver',
  'voice_narration',
  'photo_or_voice',
  'parent_signoff',
] as const;
export type CurriculumVerificationMode = (typeof CURRICULUM_VERIFICATION_MODES)[number];
