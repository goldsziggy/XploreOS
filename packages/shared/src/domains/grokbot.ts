import { z } from 'zod';

export const GrokbotAppSessionCheckSchema = z.object({
  present: z.boolean().default(false),
  usable: z.boolean().default(false),
  code: z.string().nullable().optional(),
  error: z.string().nullable().optional(),
});
export type GrokbotAppSessionCheck = z.infer<typeof GrokbotAppSessionCheckSchema>;

export const GrokbotDiscoveredBotSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.string().default('ready'),
  title: z.string().optional(),
  description: z.string().optional(),
  avatarColor: z.string().optional(),
  avatarShape: z.string().optional(),
});
export type GrokbotDiscoveredBot = z.infer<typeof GrokbotDiscoveredBotSchema>;

export const GrokbotSessionStatusSchema = z.object({
  appInstalled: z.boolean(),
  appVersion: z.string().nullable(),
  clientKind: z.enum(['native', 'chromium-fallback', 'none']).default('none'),
  serviceState: z.enum(['running', 'stopped', 'error']),
  authState: z.enum(['authenticated', 'needs_login', 'expired', 'checking']),
  signedInDetected: z.boolean().default(false),
  profileSynced: z.boolean().default(false),
  cliHealthy: z.boolean(),
  gatewayAuthPresent: z.boolean().default(false),
  grokBotAppSession: GrokbotAppSessionCheckSchema.default({ present: false, usable: false }),
  discoveredUsersCount: z.number().int().nonnegative().default(0),
  discoveredBots: z.array(GrokbotDiscoveredBotSchema).default([]),
  activeBotId: z.string().nullable().default(null),
  activeAuthMode: z.enum(['none', 'remote_stream', 'local_display']),
  authStreamWsPath: z.string().nullable(),
  lastCheckedAt: z.string(),
  lastAuthError: z.string().nullable(),
  suggestedFix: z.string().nullable().default(null),
});
export type GrokbotSessionStatus = z.infer<typeof GrokbotSessionStatusSchema>;

export const GrokbotAttachmentKindSchema = z.enum([
  'diagram',
  'illustration',
  'photo',
  'guide_pdf',
  'practice_pdf',
  'coloring_pdf',
]);
export type GrokbotAttachmentKind = z.infer<typeof GrokbotAttachmentKindSchema>;

export const GrokbotAttachmentSchema = z.object({
  type: z.enum(['image', 'audio', 'pdf']),
  filename: z.string(),
  localUrl: z.string(),
  caption: z.string().optional(),
  kind: GrokbotAttachmentKindSchema.optional(),
  previewUrl: z.string().optional(),
  worksheetId: z.string().optional(),
  deskPath: z.string().optional(),
  pageCount: z.number().int().positive().optional(),
});
export type GrokbotAttachment = z.infer<typeof GrokbotAttachmentSchema>;

export const GrokbotCloudHardeningSchema = z.object({
  noVaultPayments: z.boolean(),
  noPersonalConnectors: z.boolean(),
  noLocalExec: z.boolean(),
  kidSafePrompt: z.boolean(),
});
export type GrokbotCloudHardening = z.infer<typeof GrokbotCloudHardeningSchema>;

export const GBOT_AVATAR_COLORS = [
  'black',
  'brown',
  'red',
  'orange',
  'yellow',
  'green',
  'cyan',
  'blue',
  'violet',
  'magenta',
  'gray',
] as const;
export const GrokbotAvatarColorSchema = z.enum(GBOT_AVATAR_COLORS);
export type GrokbotAvatarColor = z.infer<typeof GrokbotAvatarColorSchema>;

export const GBOT_AVATAR_SHAPES = [
  'blob',
  'pebble',
  'bean',
  'egg',
  'squircle',
  'tablet',
  'capsule',
  'cylinder',
  'hex',
  'gem',
  'crystal',
  'wedge',
  'shield',
  'dome',
  'arch',
  'cloud',
  'teardrop',
  'leaf',
] as const;
export const GrokbotAvatarShapeSchema = z.enum(GBOT_AVATAR_SHAPES);
export type GrokbotAvatarShape = z.infer<typeof GrokbotAvatarShapeSchema>;

export const GrokbotConfigSchema = z.object({
  enabled: z.boolean(),
  mode: z.enum(['live', 'mock']),
  engine: z.enum(['grok-bot-cli', 'connect-rpc', 'mock']).default('grok-bot-cli'),
  cliAvailable: z.boolean().default(false),
  cliVersion: z.string().nullable().default(null),
  allowedAgentId: z.string(),
  displayName: z.string(),
  avatarUrl: z.string(),
  economyTier: z.enum(['learn', 'create']),
  maxMessagesPerHour: z.number().int().positive(),
  earnCoinsPerQuest: z.number().int().nonnegative(),
  hasCredentials: z.boolean(),
  hasGatewayConfig: z.boolean().optional(),
  gatewayUrl: z.string().nullable().optional(),
  connectionStatus: z.enum(['connected', 'mock', 'unconfigured', 'error']),
  lastError: z.string().nullable().optional(),
  redactPii: z.boolean().default(true),
  blockExternalLinks: z.boolean().default(true),
  ageFilterEnabled: z.boolean().default(true),
  autoModerate: z.boolean().default(true),
  cloudHardeningChecklist: GrokbotCloudHardeningSchema,
});
export type GrokbotConfig = z.infer<typeof GrokbotConfigSchema>;

export const GrokbotRemoteAgentSchema = z.object({
  agentId: z.string(),
  name: z.string(),
  title: z.string().optional(),
  description: z.string().default(''),
  kind: z.enum(['bot', 'group']).optional(),
  avatarUrl: z.string().optional(),
  avatarShape: z.string().optional(),
  avatarColor: z.string().optional(),
  notifyOnAgentUpdates: z.boolean().optional(),
  hiddenFromSidebar: z.boolean().optional(),
  status: z.string().optional(),
  source: z.enum(['live', 'mock', 'files']).optional(),
});
export type GrokbotRemoteAgent = z.infer<typeof GrokbotRemoteAgentSchema>;

export const GrokbotSkillSchema = z.object({
  id: z.string(),
  name: z.string(),
  source: z.string(),
  description: z.string().optional(),
});
export type GrokbotSkill = z.infer<typeof GrokbotSkillSchema>;

export const GrokbotChildAssignmentSchema = z.object({
  profileId: z.string(),
  agentId: z.string(),
  displayName: z.string(),
  isCustom: z.boolean().default(false),
});
export type GrokbotChildAssignment = z.infer<typeof GrokbotChildAssignmentSchema>;

export const GrokbotBotCreateInputSchema = z.object({
  name: z.string().min(1).max(64),
  title: z.string().max(80).optional(),
  description: z.string().max(2000).optional(),
  avatarShape: GrokbotAvatarShapeSchema.optional(),
  avatarColor: GrokbotAvatarColorSchema.optional(),
  assignToProfileId: z.string().optional(),
  setAsDefault: z.boolean().optional(),
});
export type GrokbotBotCreateInput = z.infer<typeof GrokbotBotCreateInputSchema>;

export const GrokbotBotUpdateInputSchema = z.object({
  name: z.string().min(1).max(64).optional(),
  title: z.string().max(80).optional(),
  description: z.string().max(2000).optional(),
  avatarShape: GrokbotAvatarShapeSchema.optional(),
  avatarColor: GrokbotAvatarColorSchema.optional(),
  notifyOnAgentUpdates: z.boolean().optional(),
  hiddenFromSidebar: z.boolean().optional(),
});
export type GrokbotBotUpdateInput = z.infer<typeof GrokbotBotUpdateInputSchema>;

export const GrokbotTestPromptResultSchema = z.object({
  ok: z.boolean(),
  mode: z.enum(['live', 'mock']),
  agentId: z.string(),
  botName: z.string(),
  prompt: z.string(),
  reply: z.string(),
  durationMs: z.number().int().nonnegative(),
  latencyMs: z.number().int().nonnegative().optional(),
  guardrailCheck: z
    .object({
      verified: z.boolean(),
      linksBlocked: z.number().int().nonnegative(),
      piiRedacted: z.boolean(),
      ageFiltered: z.boolean(),
    })
    .optional(),
  error: z.string().nullable().optional(),
});
export type GrokbotTestPromptResult = z.infer<typeof GrokbotTestPromptResultSchema>;

export const GrokbotThreadSchema = z.object({
  id: z.string(),
  title: z.string(),
  preview: z.string().default(''),
  messageCount: z.number().int().nonnegative().default(0),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type GrokbotThread = z.infer<typeof GrokbotThreadSchema>;

export const GrokbotMessageSchema = z.object({
  id: z.string(),
  threadId: z.string().optional(),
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
  offlineFallbackActive: z.boolean().optional(),
  syncWarning: z.string().nullable().optional(),
  activeThreadId: z.string().optional(),
  threads: z.array(GrokbotThreadSchema).optional(),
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
