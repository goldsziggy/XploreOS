import { z } from 'zod';
import { ChildProfileSchema, ScreenTimeStatusSchema } from './profiles.js';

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
  /** School subjects this app reports. Optional so older manifests still parse. */
  subjects: z.array(z.enum(['math', 'reading', 'writing', 'bible', 'science', 'logic', 'typing'])).optional(),
  /** Grade packs bundled with the app. Content is chosen per child, not from age theme. */
  gradePacks: z.array(z.enum(['K', '1', '2'])).optional(),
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
  profileId: z.string().optional(),
  childName: z.string().optional(),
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

export const WifiNetworkSchema = z.object({
  ssid: z.string(),
  signal: z.number().int().min(0).max(100),
  security: z.string().default('WPA2'),
  active: z.boolean().default(false),
});
export type WifiNetwork = z.infer<typeof WifiNetworkSchema>;

export const BatteryStatusSchema = z.enum([
  'charging',
  'discharging',
  'full',
  'not_charging',
  'unknown',
]);
export type BatteryStatus = z.infer<typeof BatteryStatusSchema>;

export const HardwareOsdKindSchema = z.enum(['volume', 'brightness', 'keyboard', 'power']);
export type HardwareOsdKind = z.infer<typeof HardwareOsdKindSchema>;

export const DeviceControlsStateSchema = z.object({
  volumePercent: z.number().int().min(0).max(100),
  muted: z.boolean(),
  maxVolumePercent: z.number().int().min(0).max(100),
  brightnessPercent: z.number().int().min(15).max(100),
  keyboardBacklightPercent: z.number().int().min(0).max(100),
  wifiEnabled: z.boolean(),
  wifiConnected: z.boolean(),
  wifiSsid: z.string().nullable(),
  wifiSignal: z.number().int().min(0).max(100),
  batteryPresent: z.boolean().default(false),
  batteryPercent: z.number().int().min(0).max(100).nullable().default(null),
  batteryStatus: BatteryStatusSchema.default('unknown'),
  acConnected: z.boolean().default(false),
  batteryTimeRemainingMinutes: z.number().int().nonnegative().nullable().default(null),
  lanIp: z.string().nullable(),
  adminUrl: z.string(),
  mode: z.enum(['linux', 'mock']),
  pinProtected: z.boolean(),
});
export type DeviceControlsState = z.infer<typeof DeviceControlsStateSchema>;

export const ShellWsEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('COINS_UPDATED'),
    balance: z.number().int(),
    delta: z.number().int(),
    note: z.string().optional(),
    announceTts: z.boolean().optional(),
    profileId: z.string().optional(),
  }),
  z.object({
    type: z.literal('CATALOG_UPDATED'),
    slug: z.string().optional(),
  }),
  z.object({
    type: z.literal('MAIL_UPDATED'),
    unreadCount: z.number().int().nonnegative().optional(),
    unreadByChild: z.record(z.string(), z.number().int().nonnegative()).optional(),
    profileId: z.string().optional(),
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
  z.object({
    type: z.literal('GROKBOT_UPDATED'),
    isThinking: z.boolean().optional(),
    latestMessageId: z.string().optional(),
    coinsAwarded: z.number().int().optional(),
  }),
  z.object({
    type: z.literal('DEVICE_CONTROLS_UPDATED'),
    controls: DeviceControlsStateSchema,
    osd: HardwareOsdKindSchema.optional(),
  }),
  z.object({
    type: z.literal('SCREEN_TIME'),
    profileId: z.string(),
    timeUp: z.boolean(),
    bedtimeActive: z.boolean(),
    remainingMinutes: z.number().int().nonnegative(),
  }),
]);
export type ShellWsEvent = z.infer<typeof ShellWsEventSchema>;

export const GrokbotAttachmentSchema = z.object({
  type: z.enum(['image', 'audio']),
  filename: z.string(),
  localUrl: z.string(),
  caption: z.string().optional(),
});
export type GrokbotAttachment = z.infer<typeof GrokbotAttachmentSchema>;

export const GrokbotCloudHardeningSchema = z.object({
  noVaultPayments: z.boolean(),
  noPersonalConnectors: z.boolean(),
  noLocalExec: z.boolean(),
  kidSafePrompt: z.boolean(),
});
export type GrokbotCloudHardening = z.infer<typeof GrokbotCloudHardeningSchema>;

export const GrokbotConfigSchema = z.object({
  enabled: z.boolean(),
  mode: z.enum(['live', 'mock']),
  allowedAgentId: z.string(),
  displayName: z.string(),
  avatarUrl: z.string(),
  economyTier: z.enum(['learn', 'create']),
  maxMessagesPerHour: z.number().int().positive(),
  earnCoinsPerQuest: z.number().int().nonnegative(),
  hasCredentials: z.boolean(),
  connectionStatus: z.enum(['connected', 'mock', 'unconfigured', 'error']),
  lastError: z.string().nullable().optional(),
  cloudHardeningChecklist: GrokbotCloudHardeningSchema,
});
export type GrokbotConfig = z.infer<typeof GrokbotConfigSchema>;

export const GrokbotRemoteAgentSchema = z.object({
  agentId: z.string(),
  name: z.string(),
  description: z.string().default(''),
  avatarUrl: z.string().optional(),
  status: z.string().optional(),
});
export type GrokbotRemoteAgent = z.infer<typeof GrokbotRemoteAgentSchema>;

export const GrokbotMessageSchema = z.object({
  id: z.string(),
  role: z.enum(['kid', 'bot']),
  textSanitized: z.string(),
  attachments: z.array(GrokbotAttachmentSchema).default([]),
  suggestedReplies: z.array(z.string()).default([]),
  status: z.enum(['sent', 'streaming', 'complete', 'interrupted', 'error']),
  coinsAwarded: z.number().int().nonnegative().default(0),
  createdAt: z.string(),
});
export type GrokbotMessage = z.infer<typeof GrokbotMessageSchema>;

export const GrokbotStarterPromptSchema = z.object({
  id: z.string(),
  emoji: z.string(),
  title: z.string(),
  prompt: z.string(),
  accent: z.string(),
});
export type GrokbotStarterPrompt = z.infer<typeof GrokbotStarterPromptSchema>;

export const GrokbotKidStateSchema = z.object({
  enabled: z.boolean(),
  mode: z.enum(['live', 'mock']),
  displayName: z.string(),
  avatarUrl: z.string(),
  economyTier: z.enum(['learn', 'create']),
  remainingThisHour: z.number().int().nonnegative(),
  maxMessagesPerHour: z.number().int().positive(),
  isThinking: z.boolean(),
  bedtimeLocked: z.boolean(),
  messages: z.array(GrokbotMessageSchema),
  suggestedReplies: z.array(z.string()),
  starterPrompts: z.array(GrokbotStarterPromptSchema),
});
export type GrokbotKidState = z.infer<typeof GrokbotKidStateSchema>;

export const GrokbotBootstrapSummarySchema = z.object({
  enabled: z.boolean(),
  displayName: z.string(),
  avatarUrl: z.string(),
  mode: z.enum(['live', 'mock']),
});
export type GrokbotBootstrapSummary = z.infer<typeof GrokbotBootstrapSummarySchema>;

export const KidBootstrapResponseSchema = z.object({
  balance: z.number().int(),
  piggyBank: PiggyBankStatusSchema,
  apps: z.array(AppManifestSchema),
  policies: SystemPoliciesSchema,
  frozenSession: ActivePlaySessionSchema.nullable(),
  unlockedSlugs: z.array(z.string()),
  unreadMailCount: z.number().int().nonnegative(),
  grokbot: GrokbotBootstrapSummarySchema.optional(),
  deviceControls: DeviceControlsStateSchema.optional(),
  mustChangePin: z.boolean().optional(),
  profile: ChildProfileSchema.optional(),
  screenTime: ScreenTimeStatusSchema.optional(),
});
export type KidBootstrapResponse = z.infer<typeof KidBootstrapResponseSchema>;

export * from './themes.js';
export * from './profiles.js';
export * from './games.js';
export * from './homeschool.js';
export * from './admin-url.js';
export * from './shell-apps.js';
