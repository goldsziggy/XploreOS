import { z } from 'zod';

export const COMPASS_DEFAULT_ALIAS = 'Compass';
export const COMPASS_SKILL_PACK_ID = 'xploreos-compass';
export const COMPASS_SKILL_PACK_VERSION = '1.0.0';

export const COMPASS_DEFAULT_MODULE_IDS = [
  '00-core-identity-and-rails',
  '01-socratic-pedagogy',
  '02-mcp-canvas-choreography',
  '03-creative-desk-bridges',
  '04-hybrid-physical-tutor',
  '05-parent-ops-and-scheduling',
  '08-visual-explanations-and-pdfs',
] as const;

export const SkillPackPlaneSchema = z.enum(['mcp:kid_tutor', 'mcp:parent_store']);
export type SkillPackPlane = z.infer<typeof SkillPackPlaneSchema>;

export const SkillPackModuleSpecSchema = z.object({
  id: z.string().min(1),
  filename: z.string().min(1),
  title: z.string().min(1),
  summary: z.string().default(''),
  plane: SkillPackPlaneSchema,
  locked: z.boolean().default(false),
  defaultEnabled: z.boolean().default(true),
  enabled: z.boolean().optional(),
  markdown: z.string().optional(),
});
export type SkillPackModuleSpec = z.infer<typeof SkillPackModuleSpecSchema>;

export const SkillPackManifestSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  version: z.string().min(1),
  description: z.string().default(''),
  modules: z.array(SkillPackModuleSpecSchema),
});
export type SkillPackManifest = z.infer<typeof SkillPackManifestSchema>;

export const BotProvisionModeSchema = z.enum(['create', 'reuse']);
export type BotProvisionMode = z.infer<typeof BotProvisionModeSchema>;

export const CompassAiConfigSchema = z.object({
  activeBotId: z.string().nullable().default(null),
  botName: z.string().min(1).default(COMPASS_DEFAULT_ALIAS),
  displayAlias: z.string().min(1).default(COMPASS_DEFAULT_ALIAS),
  provisionMode: BotProvisionModeSchema.default('create'),
  hasBackup: z.boolean().default(false),
  backupFile: z.string().nullable().optional(),
  backupCreatedAt: z.string().nullable().optional(),
  activeSkillPackId: z.string().min(1).default(COMPASS_SKILL_PACK_ID),
  activeSkillPackVersion: z.string().min(1).default(COMPASS_SKILL_PACK_VERSION),
  enabledSkillModules: z.array(z.string().min(1)).default([...COMPASS_DEFAULT_MODULE_IDS]),
  customFamilyRules: z.array(z.string().min(1)).default([]),
  injectedAt: z.string().nullable().optional(),
});
export type CompassAiConfig = z.infer<typeof CompassAiConfigSchema>;

export const BotProvisionRequestSchema = z.object({
  mode: BotProvisionModeSchema,
  botName: z.string().min(1).max(64).optional(),
  existingBotId: z.string().min(1).optional(),
  displayAlias: z.string().min(1).max(40).optional(),
  aliasAsCompass: z.boolean().optional(),
  backupOriginal: z.boolean().optional(),
  enabledSkillModules: z.array(z.string().min(1)).optional(),
  customFamilyRules: z.array(z.string().min(1)).optional(),
  assignToProfileId: z.string().min(1).optional(),
});
export type BotProvisionRequest = z.infer<typeof BotProvisionRequestSchema>;

export const BotProvisionResultSchema = z.object({
  ok: z.boolean(),
  mode: BotProvisionModeSchema,
  botId: z.string(),
  botName: z.string(),
  displayAlias: z.string(),
  hasBackup: z.boolean(),
  backupFile: z.string().nullable().optional(),
  config: CompassAiConfigSchema,
  injectedModules: z.array(z.string()),
  nativeSkillsSynced: z.array(z.string()).optional(),
  nativeSkillsError: z.string().nullable().optional(),
  error: z.string().nullable().optional(),
});
export type BotProvisionResult = z.infer<typeof BotProvisionResultSchema>;

export const BotRestoreResultSchema = z.object({
  ok: z.boolean(),
  botId: z.string(),
  restoredFrom: z.string().nullable().optional(),
  config: CompassAiConfigSchema,
  error: z.string().nullable().optional(),
});
export type BotRestoreResult = z.infer<typeof BotRestoreResultSchema>;

export const SkillPackTestResultSchema = z.object({
  ok: z.boolean(),
  mode: z.enum(['live', 'mock']),
  botId: z.string(),
  botName: z.string(),
  displayAlias: z.string(),
  prompt: z.string(),
  reply: z.string(),
  durationMs: z.number().int().nonnegative(),
  socraticHoldVerified: z.boolean(),
  zeroExternalLinksVerified: z.boolean(),
  mcpBridgeReady: z.boolean(),
  piiRedacted: z.boolean().default(true),
  activeSkillPackVersion: z.string(),
  enabledSkillModules: z.array(z.string()),
  mcpToolsAvailable: z.array(z.string()).default([]),
  error: z.string().nullable().optional(),
});
export type SkillPackTestResult = z.infer<typeof SkillPackTestResultSchema>;

export const DEFAULT_COMPASS_AI_CONFIG: CompassAiConfig = {
  activeBotId: null,
  botName: COMPASS_DEFAULT_ALIAS,
  displayAlias: COMPASS_DEFAULT_ALIAS,
  provisionMode: 'create',
  hasBackup: false,
  backupFile: null,
  backupCreatedAt: null,
  activeSkillPackId: COMPASS_SKILL_PACK_ID,
  activeSkillPackVersion: COMPASS_SKILL_PACK_VERSION,
  enabledSkillModules: [...COMPASS_DEFAULT_MODULE_IDS],
  customFamilyRules: [],
  injectedAt: null,
};
