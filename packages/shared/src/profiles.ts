import { z } from 'zod';
import { AGE_THEMES, DEFAULT_VISUAL_THEME, VISUAL_THEMES } from './themes.js';

export const AgeThemeSchema = z.enum(AGE_THEMES);
export const VisualThemeSchema = z.enum(VISUAL_THEMES);

export const PROFILE_AVATARS = [
  { id: 'fox', url: '/assets/avatar-fox.png', label: 'Fox' },
  { id: 'owl', url: '/assets/avatar-owl.png', label: 'Owl' },
  { id: 'bear', url: '/assets/avatar-bear.png', label: 'Bear' },
  { id: 'rabbit', url: '/assets/avatar-rabbit.png', label: 'Rabbit' },
  { id: 'hedgehog', url: '/assets/avatar-hedgehog.png', label: 'Hedgehog' },
  { id: 'deer', url: '/assets/avatar-deer.png', label: 'Deer' },
  { id: 'squirrel', url: '/assets/avatar-squirrel.png', label: 'Squirrel' },
  { id: 'frog', url: '/assets/avatar-frog.png', label: 'Frog' },
  { id: 'duckling', url: '/assets/avatar-duckling.png', label: 'Duckling' },
  { id: 'ladybug', url: '/assets/avatar-ladybug.png', label: 'Ladybug' },
  { id: 'sunflower', url: '/assets/avatar-sunflower.png', label: 'Sunflower' },
  { id: 'kitten', url: '/assets/avatar-kitten.png', label: 'Kitten' },
] as const;

export const PARENT_AVATAR_URL = '/assets/avatar-parent.png';

/** Paint-style SVGs kept on disk for one release. Existing profile rows still store these. */
export const LEGACY_AVATAR_URLS: Record<string, string> = {
  '/assets/avatar-fox.svg': '/assets/avatar-fox.png',
  '/assets/avatar-owl.svg': '/assets/avatar-owl.png',
  '/assets/avatar-bear.svg': '/assets/avatar-bear.png',
  '/assets/avatar-star.svg': '/assets/avatar-sunflower.png',
  '/assets/avatar-parent.svg': '/assets/avatar-parent.png',
};

export function canonicalAvatarUrl(url: string): string {
  return LEGACY_AVATAR_URLS[url] ?? url;
}

export const FIRST_CHILD_ID = 'child-explorer';
export const PARENT_PROFILE_ID = 'parent';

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
