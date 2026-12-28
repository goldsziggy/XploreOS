import { z } from 'zod';
import { EducationGradeBandSchema, EducationSubjectSlugSchema } from './education-center.js';

// ============================================================================
// Grok Voice TTS & Classroom Audio Contracts
// ============================================================================

export const GROK_VOICE_IDS = ['ara', 'eve', 'leo', 'rex', 'sal'] as const;
export const GrokVoiceIdSchema = z.enum(GROK_VOICE_IDS);
export type GrokVoiceId = z.infer<typeof GrokVoiceIdSchema>;

export const GROK_VOICE_PROVIDERS = ['auto', 'grok_tts', 'offline_local'] as const;
export const GrokVoiceProviderSchema = z.enum(GROK_VOICE_PROVIDERS);
export type GrokVoiceProvider = z.infer<typeof GrokVoiceProviderSchema>;

export interface GrokVoicePresetMeta {
  id: GrokVoiceId;
  label: string;
  role: string;
  description: string;
}

export const GROK_VOICE_PRESETS: ReadonlyArray<GrokVoicePresetMeta> = [
  { id: 'ara', label: 'Ara', role: 'Warm Teacher', description: 'Warm, calm, conversational classroom guide' },
  { id: 'eve', label: 'Eve', role: 'Upbeat Explorer', description: 'Energetic, bright, encouraging lesson energy' },
  { id: 'leo', label: 'Leo', role: 'Calm Mentor', description: 'Steady, confident voice for math and science' },
  { id: 'rex', label: 'Rex', role: 'Clear Coach', description: 'Crisp articulation for phonics and dictation' },
  { id: 'sal', label: 'Sal', role: 'Gentle Storyteller', description: 'Smooth, relaxed pacing for history and reading' },
];

export const GrokVoiceConfigSchema = z.object({
  enabled: z.boolean().default(true),
  provider: GrokVoiceProviderSchema.default('auto'),
  voiceId: GrokVoiceIdSchema.default('ara'),
  language: z.string().min(2).max(16).default('en'),
  autoSpeakTeacher: z.boolean().default(true),
  hasApiKey: z.boolean().default(false),
  activeEngine: z.enum(['grok_tts', 'offline_piper', 'browser_speech']).default('browser_speech'),
  lastError: z.string().nullable().default(null),
  updatedAt: z.string().nullable().optional(),
});
export type GrokVoiceConfig = z.infer<typeof GrokVoiceConfigSchema>;

export const DEFAULT_GROK_VOICE_CONFIG: GrokVoiceConfig = {
  enabled: true,
  provider: 'auto',
  voiceId: 'ara',
  language: 'en',
  autoSpeakTeacher: true,
  hasApiKey: false,
  activeEngine: 'browser_speech',
  lastError: null,
  updatedAt: null,
};

export const GrokVoiceConfigPatchSchema = z.object({
  enabled: z.boolean().optional(),
  provider: GrokVoiceProviderSchema.optional(),
  voiceId: GrokVoiceIdSchema.optional(),
  language: z.string().min(2).max(16).optional(),
  autoSpeakTeacher: z.boolean().optional(),
  apiKey: z.string().max(256).optional(),
  clearApiKey: z.boolean().optional(),
});
export type GrokVoiceConfigPatch = z.infer<typeof GrokVoiceConfigPatchSchema>;

// ============================================================================
// Compass Classroom (Homeschool Teacher Mode) Contracts
// ============================================================================

export const LESSON_PHASES = [
  'homeroom',
  'warmup',
  'mini_lesson',
  'guided_practice',
  'independent_work',
  'exit_ticket',
  'dismissed',
] as const;
export const LessonPhaseSchema = z.enum(LESSON_PHASES);
export type LessonPhase = z.infer<typeof LessonPhaseSchema>;

export const LESSON_PHASE_META: Record<LessonPhase, { label: string; shortLabel: string; order: number }> = {
  homeroom: { label: 'Morning Homeroom', shortLabel: 'Homeroom', order: 0 },
  warmup: { label: 'Warm-Up Bell-Ringer', shortLabel: 'Warm-Up', order: 1 },
  mini_lesson: { label: 'Chalkboard Mini-Lesson', shortLabel: 'Teach', order: 2 },
  guided_practice: { label: 'Guided Practice (We Do)', shortLabel: 'We Do', order: 3 },
  independent_work: { label: 'Independent Mastery (You Do)', shortLabel: 'You Do', order: 4 },
  exit_ticket: { label: 'Feynman Exit Ticket', shortLabel: 'Exit Ticket', order: 5 },
  dismissed: { label: 'Class Complete', shortLabel: 'Done', order: 6 },
};

export const CLASSROOM_BOARD_KINDS = [
  'ten_frame_bridge',
  'number_line_jump',
  'elkonin_boxes',
  'balance_scale',
  'light_beam_lab',
  'compass_rose_lab',
  'sketch_pad',
] as const;
export const ClassroomBoardKindSchema = z.enum(CLASSROOM_BOARD_KINDS);
export type ClassroomBoardKind = z.infer<typeof ClassroomBoardKindSchema>;

export const InteractiveBoardSpecSchema = z.object({
  kind: ClassroomBoardKindSchema,
  title: z.string().min(1),
  prompt: z.string().min(1),
  caption: z.string().optional(),
  // Ten-frame bridge params
  firstCount: z.number().int().min(0).max(10).optional(),
  secondCount: z.number().int().min(0).max(10).optional(),
  movedDots: z.number().int().min(0).max(10).optional(),
  // Number-line params
  min: z.number().int().optional(),
  max: z.number().int().optional(),
  startAt: z.number().int().optional(),
  currentAt: z.number().int().optional(),
  stepChoices: z.array(z.number().int()).optional(),
  // Elkonin phoneme box params
  wordClue: z.string().optional(),
  boxCount: z.number().int().min(2).max(7).optional(),
  placedTiles: z.array(z.string()).optional(),
  tileChoices: z.array(z.string()).optional(),
  heartIndices: z.array(z.number().int().nonnegative()).optional(),
  interactiveMode: z.enum(['build', 'inspect', 'heart_pick']).optional(),
  // Balance scale params
  leftExpr: z.string().optional(),
  rightKnown: z.number().int().optional(),
  // Interactive Science & Geography lab params
  targetMaterial: z.enum(['glass', 'wax_paper', 'wood']).optional(),
  highlightDirection: z.enum(['N', 'E', 'S', 'W']).optional(),
  // Freehand / field lab guide
  guideLines: z.array(z.string()).optional(),
  revealStep: z.number().int().nonnegative().default(0),
});
export type InteractiveBoardSpec = z.infer<typeof InteractiveBoardSpecSchema>;

export const ClassroomQuickChoiceSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  value: z.string().min(1),
});
export type ClassroomQuickChoice = z.infer<typeof ClassroomQuickChoiceSchema>;

export const LessonStepViewSchema = z.object({
  stepId: z.string().min(1),
  phase: LessonPhaseSchema,
  stepIndex: z.number().int().nonnegative(),
  totalSteps: z.number().int().positive(),
  teacherPrompt: z.string().min(1),
  spokenScript: z.string().min(1),
  board: InteractiveBoardSpecSchema,
  quickChoices: z.array(ClassroomQuickChoiceSchema).default([]),
  hintAttemptCount: z.number().int().nonnegative().default(0),
  socraticRung: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(1),
  companionAppSlug: z.string().nullable().optional(),
  suggestedBellMinutes: z.number().int().positive().max(30).default(5),
  eyesOffScreen: z.boolean().default(false),
  completed: z.boolean().default(false),
});
export type LessonStepView = z.infer<typeof LessonStepViewSchema>;

export const LessonTurnSchema = z.object({
  id: z.string().min(1),
  role: z.enum(['teacher', 'child', 'system']),
  phase: LessonPhaseSchema,
  text: z.string().min(1),
  socraticRung: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  correct: z.boolean().nullable().optional(),
  createdAt: z.string(),
});
export type LessonTurn = z.infer<typeof LessonTurnSchema>;

export const LessonCatalogItemSchema = z.object({
  templateId: z.string().min(1),
  title: z.string().min(1),
  subtitle: z.string().min(1),
  gradeBand: EducationGradeBandSchema,
  subject: EducationSubjectSlugSchema,
  skillSlug: z.string().min(1),
  durationMinutes: z.number().int().positive().default(15),
  boardKind: ClassroomBoardKindSchema,
  companionAppSlug: z.string().nullable().optional(),
  eyesOffScreen: z.boolean().default(false),
  scheduledByParent: z.boolean().default(false),
  reviewRecommended: z.boolean().default(false),
  masteryScore: z.number().min(0).max(100).optional(),
  funTwist: z.string().optional(),
});
export type LessonCatalogItem = z.infer<typeof LessonCatalogItemSchema>;

export const TeacherWhisperNoteSchema = z.object({
  id: z.string().min(1),
  profileId: z.string().min(1),
  sessionId: z.string().nullable().optional(),
  instruction: z.string().min(1).max(280),
  createdAt: z.string(),
  appliedAt: z.string().nullable().optional(),
});
export type TeacherWhisperNote = z.infer<typeof TeacherWhisperNoteSchema>;

export const SkillMasteryEntrySchema = z.object({
  profileId: z.string().min(1),
  subject: EducationSubjectSlugSchema,
  gradeBand: EducationGradeBandSchema,
  skillSlug: z.string().min(1),
  skillTitle: z.string().min(1),
  masteryScore: z.number().int().min(0).max(100),
  streak: z.number().int().nonnegative(),
  attempts: z.number().int().nonnegative(),
  avgHintRung: z.number().min(1).max(3),
  misconceptionTags: z.array(z.string()).default([]),
  lastPracticedAt: z.string(),
  nextReviewAt: z.string(),
});
export type SkillMasteryEntry = z.infer<typeof SkillMasteryEntrySchema>;

export const HomeroomBriefSchema = z.object({
  sessionId: z.string().min(1),
  profileId: z.string().min(1),
  lessonTitle: z.string().min(1),
  subject: EducationSubjectSlugSchema,
  gradeBand: EducationGradeBandSchema,
  skillSlug: z.string().min(1),
  durationMinutes: z.number().int().nonnegative(),
  whatClicked: z.string().min(1),
  whatWobbled: z.string().min(1),
  nextWarmupSuggestion: z.string().min(1),
  exitTicketResponse: z.string().optional(),
  linkedWorksheetId: z.string().nullable().optional(),
  completedAt: z.string(),
});
export type HomeroomBrief = z.infer<typeof HomeroomBriefSchema>;

export const LessonSessionViewSchema = z.object({
  id: z.string().min(1),
  profileId: z.string().min(1),
  templateId: z.string().min(1),
  title: z.string().min(1),
  subject: EducationSubjectSlugSchema,
  gradeBand: EducationGradeBandSchema,
  skillSlug: z.string().min(1),
  funTwist: z.string().default(''),
  phase: LessonPhaseSchema,
  status: z.enum(['active', 'completed', 'paused']),
  startedAt: z.string(),
  updatedAt: z.string(),
  completedAt: z.string().nullable().optional(),
  durationMinutes: z.number().int().nonnegative().default(0),
  hintsUsed: z.number().int().nonnegative().default(0),
  correctChecks: z.number().int().nonnegative().default(0),
  totalChecks: z.number().int().nonnegative().default(0),
  linkedWorksheetId: z.string().nullable().optional(),
  companionAppSlug: z.string().nullable().optional(),
  activeWhisperCount: z.number().int().nonnegative().default(0),
  appliedParentRules: z.array(z.string()).default([]),
  currentStep: LessonStepViewSchema,
  turns: z.array(LessonTurnSchema).default([]),
  brief: HomeroomBriefSchema.nullable().optional(),
});
export type LessonSessionView = z.infer<typeof LessonSessionViewSchema>;

export const KidClassroomStateSchema = z.object({
  profileId: z.string().min(1),
  childName: z.string().min(1),
  teacherAlias: z.string().min(1).default('Compass'),
  aiLive: z.boolean().default(false),
  voice: GrokVoiceConfigSchema,
  activeSession: LessonSessionViewSchema.nullable(),
  homeroomLessons: z.array(LessonCatalogItemSchema).default([]),
  masterySummary: z.array(SkillMasteryEntrySchema).default([]),
  recentBriefs: z.array(HomeroomBriefSchema).default([]),
});
export type KidClassroomState = z.infer<typeof KidClassroomStateSchema>;

export const AdminClassroomOverviewSchema = z.object({
  profileId: z.string().min(1),
  voice: GrokVoiceConfigSchema,
  activeSession: LessonSessionViewSchema.nullable(),
  scheduledLessons: z.array(LessonCatalogItemSchema).default([]),
  masteryGradebook: z.array(SkillMasteryEntrySchema).default([]),
  recentBriefs: z.array(HomeroomBriefSchema).default([]),
  activeWhispers: z.array(TeacherWhisperNoteSchema).default([]),
});
export type AdminClassroomOverview = z.infer<typeof AdminClassroomOverviewSchema>;
