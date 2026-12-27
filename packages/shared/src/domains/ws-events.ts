import { z } from 'zod';
import { ChildProfileSchema, ScreenTimeStatusSchema, VisualThemeSchema } from '../profiles.js';
import { CanvasMcpCommandSchema, ScheduleMutationDiffSchema } from '../curriculum.js';
import { CompassAiConfigSchema } from '../compass.js';
import { AppManifestSchema } from '../games.js';
import { ActiveWorksheetProgressEventSchema, WorksheetStatusSchema } from '../worksheets.js';
import { GrokVoiceIdSchema, GrokVoiceProviderSchema, LessonPhaseSchema } from '../classroom.js';
import {
  ActivePlaySessionSchema,
  DeviceControlsStateSchema,
  DictationStateSchema,
  HardwareOsdKindSchema,
  PiggyBankStatusSchema,
  SystemPoliciesSchema,
} from './economy.js';
import {
  DeskFolderSchema,
  SystemTelemetrySchema,
  TailscaleStatusSchema,
  ThermalTelemetrySchema,
  UnifiedWindowEntrySchema,
} from './system.js';
import { GameProgressSummarySchema, GamepadsStateSchema } from './apps-games.js';
import { GrokbotBootstrapSummarySchema, GrokbotSessionStatusSchema } from './grokbot.js';

export const ShellWsEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('COINS_UPDATED'),
    balance: z.number().int(),
    delta: z.number().int(),
    note: z.string().optional(),
    announceTts: z.boolean().optional(),
    profileId: z.string().optional(),
  }),
  z.object({ type: z.literal('CATALOG_UPDATED'), slug: z.string().optional() }),
  z.object({
    type: z.literal('MAIL_UPDATED'),
    unreadCount: z.number().int().nonnegative().optional(),
    unreadByChild: z.record(z.string(), z.number().int().nonnegative()).optional(),
    profileId: z.string().optional(),
  }),
  z.object({ type: z.literal('PLAY_FROZEN'), session: ActivePlaySessionSchema }),
  z.object({ type: z.literal('PLAY_RESUMED'), session: ActivePlaySessionSchema.nullable().optional() }),
  z.object({ type: z.literal('SCREEN_BANNER'), message: z.string(), speakTts: z.boolean().optional() }),
  z.object({
    type: z.literal('WRITING_PROMPT'),
    title: z.string(),
    prompt: z.string(),
    rewardCoins: z.number().int().nonnegative(),
  }),
  z.object({ type: z.literal('FILES_UPDATED'), folder: DeskFolderSchema.optional() }),
  z.object({ type: z.literal('POLICIES_UPDATED'), policies: SystemPoliciesSchema }),
  z.object({
    type: z.literal('GROKBOT_UPDATED'),
    isThinking: z.boolean().optional(),
    latestMessageId: z.string().optional(),
    threadId: z.string().optional(),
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
  z.object({
    type: z.literal('GROKBOT_STREAM_CHUNK'),
    messageId: z.string(),
    threadId: z.string().optional(),
    chunk: z.string(),
    fullText: z.string(),
    done: z.boolean(),
  }),
  z.object({ type: z.literal('DICTATION_STATE'), dictation: DictationStateSchema }),
  z.object({
    type: z.literal('DICTATION_TEXT'),
    text: z.string(),
    target: z.enum(['dom', 'wayland']),
    transcriptId: z.string().optional(),
    peakRms: z.number().min(0).max(1).optional(),
  }),
  z.object({
    type: z.literal('WINDOWS_UPDATED'),
    windows: z.array(UnifiedWindowEntrySchema),
    activeWorkspace: z.number().int(),
  }),
  z.object({
    type: z.literal('OVERRIDES_UPDATED'),
    freeExploreMode: z.boolean(),
    bedtimeOverrideUntilMs: z.number().int().nonnegative(),
    unlockedSlugs: z.array(z.string()),
    dismissedTimeUp: z.boolean().optional(),
  }),
  z.object({ type: z.literal('TAILSCALE_UPDATED'), tailscale: TailscaleStatusSchema }),
  z.object({
    type: z.literal('PROFILE_UPDATED'),
    profileId: z.string(),
    theme: z.enum(['little', 'explorers', 'adventurers']).optional(),
    visualTheme: VisualThemeSchema.optional(),
    macKeyboardMode: z.boolean().optional(),
    wallpaper: z.string().optional(),
    guideId: z.string().optional(),
    displayName: z.string().optional(),
    avatarUrl: z.string().optional(),
    grokbotAgentId: z.string().nullable().optional(),
    grokbotDisplayName: z.string().nullable().optional(),
  }),
  z.object({ type: z.literal('CHECKLIST_UPDATED'), profileId: z.string().optional() }),
  z.object({ type: z.literal('GAMEPADS_UPDATED'), gamepads: GamepadsStateSchema }),
  z.object({ type: z.literal('GROKBOT_SESSION_UPDATED'), session: GrokbotSessionStatusSchema }),
  z.object({ type: z.literal('THERMAL_UPDATED'), thermal: ThermalTelemetrySchema }),
  z.object({
    type: z.literal('CURRICULUM_UPDATED'),
    profileId: z.string().optional(),
    weekNumber: z.number().int().optional(),
  }),
  z.object({ type: z.literal('MCP_CANVAS_COMMAND'), command: CanvasMcpCommandSchema }),
  z.object({
    type: z.literal('MCP_PROPOSAL_UPDATED'),
    profileId: z.string(),
    proposal: ScheduleMutationDiffSchema.nullable(),
  }),
  z.object({
    type: z.literal('WORKSHEET_UPDATED'),
    profileId: z.string(),
    worksheetId: z.string(),
    status: WorksheetStatusSchema,
    title: z.string().optional(),
  }),
  z.object({ type: z.literal('WORKSHEET_PROGRESS'), progress: ActiveWorksheetProgressEventSchema }),
  z.object({
    type: z.literal('EDUCATION_CENTER_UPDATED'),
    profileId: z.string(),
    gradeBand: z.string().optional(),
    subject: z.string().optional(),
  }),
  z.object({
    type: z.literal('CHILD_ACTIVITY_UPDATED'),
    profileId: z.string(),
    activeAppSlug: z.string().nullable().optional(),
    activeAppTitle: z.string().optional(),
    activeDetail: z.string().nullable().optional(),
    entryId: z.string().optional(),
  }),
  z.object({
    type: z.literal('PROFILE_DELETED'),
    profileId: z.string(),
    nextActiveChildId: z.string().optional(),
  }),
  z.object({
    type: z.literal('STORE_UPDATED'),
    profileId: z.string().optional(),
    action: z.enum(['item_created', 'item_updated', 'item_deleted', 'redeemed', 'fulfilled', 'refunded']).optional(),
  }),
  z.object({
    type: z.literal('CLASSROOM_UPDATED'),
    profileId: z.string(),
    sessionId: z.string().nullable().optional(),
    phase: LessonPhaseSchema.optional(),
    whisperAdded: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('VOICE_CONFIG_UPDATED'),
    enabled: z.boolean(),
    provider: GrokVoiceProviderSchema,
    voiceId: GrokVoiceIdSchema,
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
  grokbot: GrokbotBootstrapSummarySchema.optional(),
  aiConfig: CompassAiConfigSchema.optional(),
  deviceControls: DeviceControlsStateSchema.optional(),
  mustChangePin: z.boolean().optional(),
  profile: ChildProfileSchema.optional(),
  screenTime: ScreenTimeStatusSchema.optional(),
  freeExploreMode: z.boolean().optional(),
  bedtimeOverrideActive: z.boolean().optional(),
  externalWindows: z.array(UnifiedWindowEntrySchema).optional(),
  activeWorkspace: z.number().int().optional(),
  dictation: DictationStateSchema.optional(),
  telemetry: SystemTelemetrySchema.optional(),
  macKeyboardMode: z.boolean().optional(),
  gameProgress: z.record(z.string(), GameProgressSummarySchema).optional(),
  gamepads: GamepadsStateSchema.optional(),
});
export type KidBootstrapResponse = z.infer<typeof KidBootstrapResponseSchema>;
