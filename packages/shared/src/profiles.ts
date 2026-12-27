import { z } from 'zod';
import { AGE_THEMES, DEFAULT_VISUAL_THEME, VISUAL_THEMES } from './themes.js';

export * from './constants/profiles.js';

export const AgeThemeSchema = z.enum(AGE_THEMES);
export const VisualThemeSchema = z.enum(VISUAL_THEMES);

export const PickerProfileSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['child', 'parent']),
  displayName: z.string().min(1),
  avatarUrl: z.string().min(1),
  theme: AgeThemeSchema.optional(),
  visualTheme: VisualThemeSchema.optional(),
  macKeyboardMode: z.boolean().optional(),
  coins: z.number().int().optional(),
  todayDone: z.number().int().nonnegative().optional(),
  todayTotal: z.number().int().nonnegative().optional(),
  guideId: z.string().optional(),
});
export type PickerProfile = z.infer<typeof PickerProfileSchema>;

export const ChildProfileSchema = z.object({
  id: z.string().min(1),
  displayName: z.string().min(1),
  avatarUrl: z.string().min(1),
  theme: AgeThemeSchema,
  visualTheme: VisualThemeSchema.default(DEFAULT_VISUAL_THEME),
  macKeyboardMode: z.boolean().default(true),
  dailyLimitMinutes: z.number().int().min(10).max(480),
  appsRestricted: z.boolean(),
  allowedAppSlugs: z.array(z.string()),
  sortOrder: z.number().int(),
  grokbotAgentId: z.string().nullable().optional(),
  grokbotDisplayName: z.string().nullable().optional(),
});
export type ChildProfile = z.infer<typeof ChildProfileSchema>;

export const ScreenTimeGrantKindSchema = z.enum([
  'plus_15',
  'plus_30',
  'plus_60',
  'until_bedtime',
]);
export type ScreenTimeGrantKind = z.infer<typeof ScreenTimeGrantKindSchema>;

export const ScreenTimeGrantSourceSchema = z.enum([
  'shell_override',
  'parent_mode',
  'dashboard',
]);
export type ScreenTimeGrantSource = z.infer<typeof ScreenTimeGrantSourceSchema>;

export const ScreenTimeGrantSchema = z.object({
  id: z.number().int(),
  profileId: z.string(),
  day: z.string(),
  kind: ScreenTimeGrantKindSchema,
  requestedMinutes: z.number().int().nonnegative(),
  appliedMinutes: z.number().int().nonnegative(),
  source: ScreenTimeGrantSourceSchema,
  createdAt: z.string(),
});
export type ScreenTimeGrant = z.infer<typeof ScreenTimeGrantSchema>;

export const ScreenTimeStatusSchema = z.object({
  profileId: z.string(),
  limitMinutes: z.number().int().nonnegative(),
  usedAwakeMinutes: z.number().int().nonnegative(),
  extensionMinutes: z.number().int().nonnegative(),
  remainingMinutes: z.number().int().nonnegative(),
  bedtimeActive: z.boolean(),
  timeUp: z.boolean(),
  bedtimeStart: z.string(),
  bedtimeEnd: z.string(),
  grants: z.array(ScreenTimeGrantSchema),
});
export type ScreenTimeStatus = z.infer<typeof ScreenTimeStatusSchema>;
