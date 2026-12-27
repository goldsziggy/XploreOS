import { z } from 'zod';
import {
  WorksheetDocumentSchema,
  WorksheetOriginSchema,
  type WorksheetDocument,
  type WorksheetOrigin,
} from './worksheets.js';
import {
  COMPASS_QUICK_RULE_IDS,
  EDUCATION_GRADE_BANDS,
  EDUCATION_SUBJECT_SLUGS,
} from './constants/education-center.js';

export * from './constants/education-center.js';

export const EducationGradeBandSchema = z.enum(EDUCATION_GRADE_BANDS);
export const EducationSubjectSlugSchema = z.enum(EDUCATION_SUBJECT_SLUGS);
export const CompassQuickRuleIdSchema = z.enum(COMPASS_QUICK_RULE_IDS);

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
