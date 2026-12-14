import { z } from 'zod';

export const EconomyTierSchema = z.enum(['learn', 'create', 'play']);
export type EconomyTier = z.infer<typeof EconomyTierSchema>;

export const RunnerTypeSchema = z.enum(['webapp', 'retro', 'flatpak', 'builtin']);
export type RunnerType = z.infer<typeof RunnerTypeSchema>;

export const AppManifestSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1),
  subtitle: z.string().default(''),
  runner: RunnerTypeSchema,
  economyTier: EconomyTierSchema,
  iconUrl: z.string(),
  visible: z.boolean().default(true),
  earnCoinsPer15Min: z.number().int().nonnegative().default(0),
  dailyEarnCap: z.number().int().nonnegative().default(60),
  maxMilestoneCoinsPerHour: z.number().int().nonnegative().default(45),
  unlockCostCoins: z.number().int().nonnegative().default(0),
  sessionBlockMinutes: z.number().int().positive().default(15),
  webapp: z
    .object({
      mode: z.enum(['local-bundle', 'remote-allowlist']),
      entryUrl: z.string(),
      allowedDomains: z.array(z.string()).default([]),
    })
    .optional(),
  retro: z
    .object({
      engine: z.enum(['dosbox-x-win95', 'wine98', 'scummvm']),
      mediaPath: z.string(),
      launchExe: z.string().optional(),
    })
    .optional(),
  flatpak: z
    .object({
      appId: z.string(),
      args: z.array(z.string()).default([]),
    })
    .optional(),
});
export type AppManifest = z.infer<typeof AppManifestSchema>;

export const DeskFolderSchema = z.enum(['Desktop', 'My Stories', 'My Art', 'School', 'Trash']);
export type DeskFolder = z.infer<typeof DeskFolderSchema>;

export const DeskFileEntrySchema = z.object({
  name: z.string().min(1),
  folder: DeskFolderSchema,
  extension: z.enum(['.DOC', '.PNG']),
  sizeBytes: z.number().int().nonnegative(),
  updatedAt: z.string(),
  previewText: z.string().optional(),
  previewImageUrl: z.string().optional(),
});
export type DeskFileEntry = z.infer<typeof DeskFileEntrySchema>;

export const MailAttachmentSchema = z.object({
  type: z.enum(['image', 'audio']),
  filename: z.string().min(1),
  localUrl: z.string().min(1),
});
export type MailAttachment = z.infer<typeof MailAttachmentSchema>;

export const MailContactSchema = z.object({
  id: z.string().min(1),
  displayName: z.string().min(1),
  emailAddress: z.string().min(3).includes('@'),
  avatarUrl: z.string().min(1),
  alwaysReviewInbound: z.boolean().default(false),
  alwaysReviewOutbound: z.boolean().default(false),
  maxOutboundPerHour: z.number().int().positive().default(3),
});
export type MailContact = z.infer<typeof MailContactSchema>;

export const MailDirectionSchema = z.enum(['inbound', 'outbound']);
export type MailDirection = z.infer<typeof MailDirectionSchema>;

export const MailStatusSchema = z.enum([
  'delivered',
  'sent',
  'quarantined',
  'pending_parent_review',
  'blocked',
]);
export type MailStatus = z.infer<typeof MailStatusSchema>;

export const SanitizedMailCardSchema = z.object({
  id: z.string().min(1),
  direction: MailDirectionSchema,
  status: MailStatusSchema,
  contactId: z.string().nullable(),
  senderName: z.string(),
  avatarUrl: z.string(),
  subjectPlain: z.string(),
  bodySanitizedPlain: z.string(),
  attachments: z.array(MailAttachmentSchema).default([]),
  rewardCoins: z.number().int().nonnegative().default(0),
  rewardClaimed: z.boolean().default(false),
  readByKid: z.boolean().default(false),
  createdAt: z.string(),
});
export type SanitizedMailCard = z.infer<typeof SanitizedMailCardSchema>;

export const QuarantinedMailItemSchema = z.object({
  id: z.string().min(1),
  direction: MailDirectionSchema,
  status: MailStatusSchema,
  contactId: z.string().nullable(),
  rawSenderAddress: z.string(),
  subjectPlain: z.string(),
  bodySanitizedPlain: z.string(),
  attachments: z.array(MailAttachmentSchema).default([]),
  reason: z.string(),
  createdAt: z.string(),
});
export type QuarantinedMailItem = z.infer<typeof QuarantinedMailItemSchema>;

export const ActivePlaySessionSchema = z.object({
  appSlug: z.string().min(1),
  appTitle: z.string().min(1),
  pid: z.number().int().nonnegative(),
  expiresAtMs: z.number().int(),
  unlockCostCoins: z.number().int().nonnegative(),
  frozen: z.boolean(),
});
export type ActivePlaySession = z.infer<typeof ActivePlaySessionSchema>;

export const SystemPoliciesSchema = z.object({
  bedtimeStart: z.string().regex(/^\d{2}:\d{2}$/).default('20:00'),
  bedtimeEnd: z.string().regex(/^\d{2}:\d{2}$/).default('07:00'),
  maxVolumePercent: z.number().int().min(0).max(100).default(75),
  dailyScreenLimitMinutes: z.number().int().min(10).max(480).default(90),
});
export type SystemPolicies = z.infer<typeof SystemPoliciesSchema>;

export const PiggyBankStatusSchema = z.object({
  balance: z.number().int(),
  dailyEarned: z.number().int().nonnegative(),
  level: z.number().int().positive(),
  xpProgress: z.number().min(0).max(100),
  frozenSession: ActivePlaySessionSchema.nullable(),
  unlockedSlugs: z.array(z.string()),
});
export type PiggyBankStatus = z.infer<typeof PiggyBankStatusSchema>;

export const CoinLedgerEntrySchema = z.object({
  id: z.number().int(),
  delta: z.number().int(),
  reasonType: z.string(),
  appSlug: z.string().nullable(),
  note: z.string().nullable(),
  createdAt: z.string(),
});
export type CoinLedgerEntry = z.infer<typeof CoinLedgerEntrySchema>;

export const ShellWsEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('COINS_UPDATED'),
    balance: z.number().int(),
    delta: z.number().int(),
    note: z.string().optional(),
    announceTts: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('CATALOG_UPDATED'),
    slug: z.string().optional(),
  }),
  z.object({
    type: z.literal('MAIL_UPDATED'),
    unreadCount: z.number().int().nonnegative().optional(),
  }),
  z.object({
    type: z.literal('PLAY_FROZEN'),
    session: ActivePlaySessionSchema,
  }),
  z.object({
    type: z.literal('PLAY_RESUMED'),
    session: ActivePlaySessionSchema.nullable().optional(),
  }),
  z.object({
    type: z.literal('SCREEN_BANNER'),
    message: z.string(),
    speakTts: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('WRITING_PROMPT'),
    title: z.string(),
    prompt: z.string(),
    rewardCoins: z.number().int().nonnegative(),
  }),
  z.object({
    type: z.literal('FILES_UPDATED'),
    folder: DeskFolderSchema.optional(),
  }),
  z.object({
    type: z.literal('POLICIES_UPDATED'),
    policies: SystemPoliciesSchema,
  }),
]);
export type ShellWsEvent = z.infer<typeof ShellWsEventSchema>;

export const KidBootstrapResponseSchema = z.object({
  balance: z.number().int(),
  piggyBank: PiggyBankStatusSchema,
  apps: z.array(AppManifestSchema),
  policies: SystemPoliciesSchema,
  frozenSession: ActivePlaySessionSchema.nullable(),
  unlockedSlugs: z.array(z.string()),
  unreadMailCount: z.number().int().nonnegative(),
});
export type KidBootstrapResponse = z.infer<typeof KidBootstrapResponseSchema>;
