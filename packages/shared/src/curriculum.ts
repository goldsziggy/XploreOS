import { z } from 'zod';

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
export const CurriculumSubjectSchema = z.enum(CURRICULUM_SUBJECTS);
export type CurriculumSubject = z.infer<typeof CurriculumSubjectSchema>;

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
export const CurriculumGradeBandSchema = z.enum(CURRICULUM_GRADE_BANDS);
export type CurriculumGradeBand = z.infer<typeof CurriculumGradeBandSchema>;

export const CURRICULUM_DELIVERY_MODES = [
  'native_app',
  'content_pack',
  'hybrid_companion',
  'maker_quest',
] as const;
export const CurriculumDeliveryModeSchema = z.enum(CURRICULUM_DELIVERY_MODES);
export type CurriculumDeliveryMode = z.infer<typeof CurriculumDeliveryModeSchema>;

export const CURRICULUM_PACING_MODELS = [
  'finite_units',
  'unlimited_skill',
  'sequential_project',
] as const;
export const CurriculumPacingModelSchema = z.enum(CURRICULUM_PACING_MODELS);
export type CurriculumPacingModel = z.infer<typeof CurriculumPacingModelSchema>;

export const CURRICULUM_WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri'] as const;
export const CurriculumWeekdaySchema = z.enum(CURRICULUM_WEEKDAYS);
export type CurriculumWeekday = z.infer<typeof CurriculumWeekdaySchema>;

export const CURRICULUM_VERIFICATION_MODES = [
  'auto_solver',
  'voice_narration',
  'photo_or_voice',
  'parent_signoff',
] as const;
export const CurriculumVerificationModeSchema = z.enum(CURRICULUM_VERIFICATION_MODES);
export type CurriculumVerificationMode = z.infer<typeof CurriculumVerificationModeSchema>;

export const CatalogCourseTemplateSchema = z.object({
  id: z.string().min(1),
  slug: z.string().min(1),
  title: z.string().min(1),
  subtitle: z.string().optional(),
  subject: CurriculumSubjectSchema,
  gradeBand: CurriculumGradeBandSchema,
  deliveryMode: CurriculumDeliveryModeSchema,
  launchTarget: z.string().min(1),
  pacingModel: CurriculumPacingModelSchema,
  totalUnits: z.number().int().positive().nullable(),
  unitLabel: z.string().min(1),
  defaultWeeklyPace: z.number().nonnegative(),
  defaultWeekdays: z.array(CurriculumWeekdaySchema),
  verificationMode: CurriculumVerificationModeSchema,
  rewardCoins: z.number().int().nonnegative().default(15),
  accentColor: z.string().optional(),
  tags: z.array(z.string()).optional(),
  description: z.string().optional(),
  projectSlot: z.string().optional(),
  isCustom: z.boolean().optional(),
  publisherHint: z.string().optional(),
});
export type CatalogCourseTemplate = z.infer<typeof CatalogCourseTemplateSchema>;

export const CatalogKitTemplateSchema = z.object({
  id: z.string().min(1),
  slug: z.string().min(1),
  title: z.string().min(1),
  subtitle: z.string(),
  gradeBand: CurriculumGradeBandSchema,
  totalWeeks: z.number().int().positive(),
  avgWeeklyTasks: z.number().nonnegative(),
  defaultBreakWeeks: z.array(z.number().int().positive()),
  courseIds: z.array(z.string().min(1)),
  description: z.string().optional(),
  badge: z.string().optional(),
});
export type CatalogKitTemplate = z.infer<typeof CatalogKitTemplateSchema>;

export const ChildCourseEnrollmentSchema = z.object({
  id: z.string().min(1),
  profileId: z.string().min(1),
  courseId: z.string().min(1),
  slug: z.string().min(1),
  title: z.string().min(1),
  subject: CurriculumSubjectSchema,
  deliveryMode: CurriculumDeliveryModeSchema,
  launchTarget: z.string().min(1),
  pacingModel: CurriculumPacingModelSchema,
  totalUnits: z.number().int().positive().nullable(),
  completedUnits: z.number().int().nonnegative().default(0),
  unitLabel: z.string().min(1),
  weeklyPace: z.number().nonnegative(),
  weekdays: z.array(CurriculumWeekdaySchema),
  verificationMode: CurriculumVerificationModeSchema,
  rewardCoins: z.number().int().nonnegative().default(15),
  projectSlot: z.string().nullable().optional(),
  projectOrder: z.number().int().nonnegative().default(0),
  active: z.boolean().default(true),
  isCustom: z.boolean().default(false),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ChildCourseEnrollment = z.infer<typeof ChildCourseEnrollmentSchema>;

export const AcademicWeekSummarySchema = z.object({
  profileId: z.string().min(1),
  weekNumber: z.number().int().positive(),
  startDate: z.string(),
  endDate: z.string(),
  label: z.string(),
  isBreakWeek: z.boolean(),
  breakReason: z.string().nullable().optional(),
  plannedTasks: z.number().int().nonnegative(),
  completedTasks: z.number().int().nonnegative(),
  isProRated: z.boolean().optional(),
});
export type AcademicWeekSummary = z.infer<typeof AcademicWeekSummarySchema>;

export const DAILY_ASSIGNMENT_STATUSES = [
  'todo',
  'in_progress',
  'staged_review',
  'done',
  'approved',
] as const;
export const DailyAssignmentStatusSchema = z.enum(DAILY_ASSIGNMENT_STATUSES);
export type DailyAssignmentStatus = z.infer<typeof DailyAssignmentStatusSchema>;

export const DailyBatchedAssignmentSchema = z.object({
  enrollmentId: z.string().min(1),
  courseId: z.string().min(1),
  slug: z.string().min(1),
  title: z.string().min(1),
  subject: CurriculumSubjectSchema,
  deliveryMode: CurriculumDeliveryModeSchema,
  launchTarget: z.string().min(1),
  currentUnitStart: z.number().int().nonnegative(),
  unitLabel: z.string().min(1),
  unitsDueToday: z.number().int().nonnegative(),
  unitsCompletedToday: z.number().int().nonnegative(),
  totalCourseUnits: z.number().int().positive().nullable(),
  completedCourseUnits: z.number().int().nonnegative(),
  status: DailyAssignmentStatusSchema,
  rewardCoins: z.number().int().nonnegative(),
  verificationMode: CurriculumVerificationModeSchema,
  stagedSubmissionId: z.string().nullable().optional(),
  weekday: CurriculumWeekdaySchema.optional(),
});
export type DailyBatchedAssignment = z.infer<typeof DailyBatchedAssignmentSchema>;

export const WeekdayLoadMapSchema = z.object({
  mon: z.number().int().nonnegative(),
  tue: z.number().int().nonnegative(),
  wed: z.number().int().nonnegative(),
  thu: z.number().int().nonnegative(),
  fri: z.number().int().nonnegative(),
});
export type WeekdayLoadMap = z.infer<typeof WeekdayLoadMapSchema>;

export const ChildAcademicPlanSchema = z.object({
  profileId: z.string().min(1),
  kitId: z.string().nullable().optional(),
  startDate: z.string(),
  endDate: z.string(),
  totalWeeks: z.number().int().positive(),
  currentWeekNumber: z.number().int().positive(),
  weekdayLoad: WeekdayLoadMapSchema,
  weeks: z.array(AcademicWeekSummarySchema),
  enrollments: z.array(ChildCourseEnrollmentSchema),
  todayAssignments: z.array(DailyBatchedAssignmentSchema),
  totalPlannedTasks: z.number().int().nonnegative(),
  totalCompletedTasks: z.number().int().nonnegative(),
});
export type ChildAcademicPlan = z.infer<typeof ChildAcademicPlanSchema>;

export const CanvasStateSnapshotSchema = z.object({
  appSlug: z.string().min(1),
  appTitle: z.string().min(1),
  enrollmentId: z.string().nullable().optional(),
  unitNumber: z.number().int().nonnegative().nullable().optional(),
  prompt: z.string().optional(),
  state: z.record(z.string(), z.unknown()),
  updatedAt: z.string(),
});
export type CanvasStateSnapshot = z.infer<typeof CanvasStateSnapshotSchema>;

export const CanvasMcpCommandSchema = z.object({
  commandId: z.string().min(1),
  appSlug: z.string().min(1),
  toolName: z.string().min(1),
  args: z.record(z.string(), z.unknown()),
  spokenHint: z.string().optional(),
  displayTag: z.string().min(1),
  createdAt: z.string(),
});
export type CanvasMcpCommand = z.infer<typeof CanvasMcpCommandSchema>;

export const MCP_PLANES = ['kid_tutor', 'parent_store'] as const;
export const McpPlaneSchema = z.enum(MCP_PLANES);
export type McpPlane = z.infer<typeof McpPlaneSchema>;

export const McpAuditEntrySchema = z.object({
  id: z.string().min(1),
  plane: McpPlaneSchema,
  profileId: z.string().min(1),
  appSlug: z.string().nullable().optional(),
  toolName: z.string().min(1),
  displayTag: z.string().min(1),
  summary: z.string(),
  createdAt: z.string(),
});
export type McpAuditEntry = z.infer<typeof McpAuditEntrySchema>;

export const SCHEDULE_MUTATION_STATUSES = [
  'pending',
  'applied',
  'cancelled',
  'expired',
] as const;
export const ScheduleMutationStatusSchema = z.enum(SCHEDULE_MUTATION_STATUSES);
export type ScheduleMutationStatus = z.infer<typeof ScheduleMutationStatusSchema>;

export const ScheduleMutationDiffSchema = z.object({
  proposalId: z.string().min(1),
  profileId: z.string().min(1),
  summary: z.string(),
  mcpCalls: z.array(z.string()),
  weekdayLoadBefore: WeekdayLoadMapSchema,
  weekdayLoadAfter: WeekdayLoadMapSchema,
  affectedWeeks: z.array(z.number().int().positive()).optional(),
  coursesAffected: z.array(z.string()).optional(),
  status: ScheduleMutationStatusSchema,
  createdAt: z.string(),
  expiresAt: z.string(),
  actionKind: z.string().optional(),
  details: z.record(z.string(), z.unknown()).optional(),
});
export type ScheduleMutationDiff = z.infer<typeof ScheduleMutationDiffSchema>;

export const ParsedPdfCourseSchema = z.object({
  rawTitle: z.string().min(1),
  subject: CurriculumSubjectSchema,
  rawSubject: z.string().optional(),
  rawUnits: z.string(),
  totalUnits: z.number().int().positive().nullable(),
  unitLabel: z.string().min(1),
  rawPace: z.string(),
  weeklyPace: z.number().nonnegative(),
  rawWhen: z.string().nullable().optional(),
  weekdays: z.array(CurriculumWeekdaySchema),
  matchedCourseId: z.string().nullable().optional(),
  matchedSlug: z.string().nullable().optional(),
  isCustomTracker: z.boolean().default(false),
});
export type ParsedPdfCourse = z.infer<typeof ParsedPdfCourseSchema>;

export const ParsedPdfWeekSchema = z.object({
  weekNumber: z.number().int().positive(),
  startLabel: z.string(),
  startDate: z.string().optional(),
  plannedTasks: z.number().int().nonnegative(),
  isBreakWeek: z.boolean(),
});
export type ParsedPdfWeek = z.infer<typeof ParsedPdfWeekSchema>;

export const PdfImportDateRangeSchema = z.object({
  startDate: z.string(),
  endDate: z.string(),
  rawLabel: z.string().optional(),
});
export type PdfImportDateRange = z.infer<typeof PdfImportDateRangeSchema>;

export const PdfImportResultSchema = z.object({
  title: z.string().optional(),
  kitTitle: z.string().optional(),
  dateRange: PdfImportDateRangeSchema,
  totalWeeks: z.number().int().positive(),
  totalTasks: z.number().int().nonnegative(),
  avgWeeklyTasks: z.number().nonnegative().optional(),
  subjects: z.array(CurriculumSubjectSchema),
  courses: z.array(ParsedPdfCourseSchema),
  weeks: z.array(ParsedPdfWeekSchema),
  matchedCourseCount: z.number().int().nonnegative(),
  customTrackerCount: z.number().int().nonnegative(),
  proposal: ScheduleMutationDiffSchema,
});
export type PdfImportResult = z.infer<typeof PdfImportResultSchema>;
