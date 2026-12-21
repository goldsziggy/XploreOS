import { z } from 'zod';
import { ChildProfileSchema, ScreenTimeStatusSchema, VisualThemeSchema } from './profiles.js';
import { CanvasMcpCommandSchema, ScheduleMutationDiffSchema } from './curriculum.js';

export const EconomyTierSchema = z.enum(['learn', 'create', 'play']);
export type EconomyTier = z.infer<typeof EconomyTierSchema>;

export const RunnerTypeSchema = z.enum(['webapp', 'retro', 'flatpak', 'builtin']);
export type RunnerType = z.infer<typeof RunnerTypeSchema>;

export const GameMediaTypeSchema = z.enum([
  'snes-cart',
  'nes-cart',
  'gba-cart',
  'n64-cart',
  'genesis-cart',
  'cd-jewel',
  'xplore-module',
]);
export type GameMediaType = z.infer<typeof GameMediaTypeSchema>;

export const GameControlMappingSchema = z.object({
  keys: z.string().min(1),
  gamepad: z.string().optional(),
  action: z.string().min(1),
});
export type GameControlMapping = z.infer<typeof GameControlMappingSchema>;

export const GameManualPageSchema = z.object({
  title: z.string().min(1),
  subtitle: z.string().optional(),
  body: z.string().min(1),
  bullets: z.array(z.string()).default([]),
  callout: z.string().optional(),
});
export type GameManualPage = z.infer<typeof GameManualPageSchema>;

export const GamePackageSpecSchema = z.object({
  mediaType: GameMediaTypeSchema,
  frontCoverUrl: z.string(),
  backScreenshots: z.array(z.string()).default([]),
  releaseYear: z.number().int().min(1975).max(2099),
  genre: z.string().min(1),
  platformLabel: z.string().min(1),
  cachedOffline: z.boolean().default(true),
  tagline: z.string().optional(),
  featureBullets: z.array(z.string()).default([]),
  accentColor: z.string().optional(),
  boxCode: z.string().optional(),
  controlsMap: z.array(GameControlMappingSchema).default([]),
  manualPages: z.array(GameManualPageSchema).default([]),
});
export type GamePackageSpec = z.infer<typeof GamePackageSpecSchema>;

export const GameSaveSlotSchema = z.object({
  slotId: z.string().min(1),
  label: z.string().min(1),
  updatedAt: z.string(),
  playMinutes: z.number().int().nonnegative().default(0),
  summary: z.string().default(''),
  thumbnailUrl: z.string().nullable().default(null),
  tier: z.enum(['core', 'medium', 'hard']).optional(),
});
export type GameSaveSlot = z.infer<typeof GameSaveSlotSchema>;

export const GameProgressSummarySchema = z.object({
  roundsCompleted: z.number().int().nonnegative().default(0),
  accuracyPercent: z.number().int().min(0).max(100).default(0),
  progressPercent: z.number().int().min(0).max(100).default(0),
  bestTier: z.enum(['core', 'medium', 'hard']).optional(),
  lastPlayedAt: z.string().nullable().default(null),
});
export type GameProgressSummary = z.infer<typeof GameProgressSummarySchema>;

export const GamepadConnectionSchema = z.enum(['usb', 'bluetooth']);
export type GamepadConnection = z.infer<typeof GamepadConnectionSchema>;

export const GamepadDeviceSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  connection: GamepadConnectionSchema,
  connected: z.boolean(),
  paired: z.boolean().default(false),
  trusted: z.boolean().default(false),
  batteryPercent: z.number().int().min(0).max(100).nullable().default(null),
  vendor: z.string().optional(),
  modeHint: z.string().optional(),
});
export type GamepadDevice = z.infer<typeof GamepadDeviceSchema>;

export const GamepadsStateSchema = z.object({
  bluetoothAvailable: z.boolean(),
  bluetoothPowered: z.boolean(),
  scanning: z.boolean(),
  connectedCount: z.number().int().nonnegative(),
  controllers: z.array(GamepadDeviceSchema),
  discovered: z.array(GamepadDeviceSchema),
  lastError: z.string().nullable().default(null),
  mode: z.enum(['linux', 'mock']),
});
export type GamepadsState = z.infer<typeof GamepadsStateSchema>;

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
      engine: z.enum(['dosbox-x-win95', 'wine98', 'scummvm', 'snes', 'nes', 'gba', 'n64', 'genesis', 'psx']),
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
  packageSpec: GamePackageSpecSchema.optional(),
});
export type AppManifest = z.infer<typeof AppManifestSchema>;

export const DeskFolderSchema = z.enum(['Desktop', 'My Stories', 'My Art', 'School', 'Trash']);
export type DeskFolder = z.infer<typeof DeskFolderSchema>;

export const DeskFileEntrySchema = z.object({
  name: z.string().min(1),
  folder: DeskFolderSchema,
  subpath: z.string().default(''),
  isDirectory: z.boolean().default(false),
  extension: z.enum(['.DOC', '.PNG', 'DIR']),
  sizeBytes: z.number().int().nonnegative(),
  createdAt: z.string().optional(),
  updatedAt: z.string(),
  childCount: z.number().int().nonnegative().optional(),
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

export const DictationHotkeySchema = z.enum(['right_cmd', 'right_alt', 'f13', 'disabled']);
export type DictationHotkey = z.infer<typeof DictationHotkeySchema>;

export const DictationModeSchema = z.enum(['hold', 'toggle', 'both']);
export type DictationMode = z.infer<typeof DictationModeSchema>;

export const SystemPoliciesSchema = z.object({
  bedtimeStart: z.string().regex(/^\d{2}:\d{2}$/).default('20:00'),
  bedtimeEnd: z.string().regex(/^\d{2}:\d{2}$/).default('07:00'),
  maxVolumePercent: z.number().int().min(0).max(100).default(75),
  dailyScreenLimitMinutes: z.number().int().min(10).max(480).default(90),
  freeExploreMode: z.boolean().default(false),
  bedtimeOverrideUntilMs: z.number().int().nonnegative().default(0),
  dictationHotkey: DictationHotkeySchema.default('right_cmd'),
  dictationMode: DictationModeSchema.default('both'),
  macKeyboardMode: z.boolean().default(true),
});
export type SystemPolicies = z.infer<typeof SystemPoliciesSchema>;

export const UnifiedWindowEntrySchema = z.object({
  id: z.string().min(1),
  source: z.enum(['builtin', 'wayland']),
  slug: z.string().min(1),
  title: z.string().min(1),
  appId: z.string().optional(),
  pid: z.number().int().nonnegative().default(0),
  workspace: z.number().int().default(1),
  focused: z.boolean().default(false),
  minimized: z.boolean().default(false),
  frozen: z.boolean().default(false),
  iconUrl: z.string().optional(),
});
export type UnifiedWindowEntry = z.infer<typeof UnifiedWindowEntrySchema>;

export const DictationStateSchema = z.object({
  status: z.enum(['idle', 'listening', 'transcribing', 'injected', 'error']),
  hotkey: DictationHotkeySchema.default('right_cmd'),
  mode: DictationModeSchema.default('both'),
  latched: z.boolean().default(false),
  level: z.number().min(0).max(1).default(0),
  peakRms: z.number().min(0).max(1).optional(),
  silentWarning: z.boolean().optional(),
  partialText: z.string().default(''),
  lastTranscript: z.string().default(''),
  engine: z.enum(['whisper-cpp', 'sherpa-onnx', 'faster-whisper', 'mock']).default('mock'),
  engineReady: z.boolean().default(false),
  targetSurface: z.enum(['dom', 'wayland', 'none']).default('none'),
  error: z.string().nullable().default(null),
});
export type DictationState = z.infer<typeof DictationStateSchema>;

export const TailscaleStatusSchema = z.object({
  installed: z.boolean(),
  serviceActive: z.boolean(),
  backendState: z.string(),
  connected: z.boolean(),
  tailnetIp: z.string().nullable(),
  tailnetIpv6: z.string().nullable().optional(),
  magicDnsName: z.string().nullable(),
  magicDnsUrl: z.string().nullable(),
  loginUrl: z.string().nullable(),
  kidAirgapVerified: z.boolean(),
  certIncludesTailscale: z.boolean(),
  certSans: z.array(z.string()).default([]),
  lastError: z.string().nullable().default(null),
});
export type TailscaleStatus = z.infer<typeof TailscaleStatusSchema>;

export const ThermalProfileSchema = z.enum(['quiet', 'balanced', 'cool']);
export type ThermalProfile = z.infer<typeof ThermalProfileSchema>;

export const ThermalTelemetrySchema = z.object({
  cpuTempC: z.number().nullable().default(null),
  fanRpms: z.array(z.number().int().nonnegative()).default([]),
  fanMinRpm: z.number().int().nonnegative().nullable().default(null),
  fanMaxRpm: z.number().int().nonnegative().nullable().default(null),
  thermalProfile: ThermalProfileSchema.default('balanced'),
  fanControlActive: z.boolean().default(false),
  dgpuPoweredOff: z.boolean().default(false),
});
export type ThermalTelemetry = z.infer<typeof ThermalTelemetrySchema>;

export const GrokbotSessionStatusSchema = z.object({
  appInstalled: z.boolean(),
  appVersion: z.string().nullable(),
  clientKind: z.enum(['native', 'chromium-fallback', 'none']).default('none'),
  serviceState: z.enum(['running', 'stopped', 'error']),
  authState: z.enum(['authenticated', 'needs_login', 'expired', 'checking']),
  cliHealthy: z.boolean(),
  activeAuthMode: z.enum(['none', 'remote_stream', 'local_display']),
  authStreamWsPath: z.string().nullable(),
  lastCheckedAt: z.string(),
  lastAuthError: z.string().nullable(),
});
export type GrokbotSessionStatus = z.infer<typeof GrokbotSessionStatusSchema>;

export const GatewayTileIdSchema = z.enum([
  'screen-time',
  'piggy-bank',
  'today-school',
  'ask-sparky',
  'games',
  'clubhouse-mail',
  'theme-keys',
  'mac-tailscale',
]);
export type GatewayTileId = z.infer<typeof GatewayTileIdSchema>;

export const SystemTelemetrySchema = z.object({
  hostname: z.string(),
  osVersion: z.string(),
  bootcImage: z.string().nullable().default(null),
  hardwareModel: z.string(),
  cpuModel: z.string(),
  cpuLoadPercent: z.number().min(0).max(100),
  memoryUsedMb: z.number().int().nonnegative(),
  memoryTotalMb: z.number().int().nonnegative(),
  storageUsedGb: z.number().nonnegative(),
  storageTotalGb: z.number().nonnegative(),
  fanRpm: z.number().int().nonnegative().nullable().default(null),
  cpuTempC: z.number().nullable().default(null),
  thermal: ThermalTelemetrySchema.optional(),
  uptimeSeconds: z.number().int().nonnegative(),
  displayWidth: z.number().int().positive(),
  displayHeight: z.number().int().positive(),
  displayScale: z.number().positive(),
  batteryPercent: z.number().int().min(0).max(100).nullable().default(null),
  batteryStatus: z.string().default('unknown'),
  batteryHealthPercent: z.number().int().min(0).max(100).nullable().default(null),
  batteryCycleCount: z.number().int().nonnegative().nullable().default(null),
  acConnected: z.boolean().default(false),
  wifiSsid: z.string().nullable().default(null),
  lanIp: z.string().nullable().default(null),
  tailscaleIp: z.string().nullable().default(null),
  tailscaleHostname: z.string().nullable().default(null),
  nftablesActive: z.boolean().default(false),
  kidAirgapVerified: z.boolean().default(false),
  activeWorkspace: z.number().int().default(1),
});
export type SystemTelemetry = z.infer<typeof SystemTelemetrySchema>;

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

export const HardwareOsdKindSchema = z.enum([
  'volume',
  'brightness',
  'keyboard',
  'power',
  'dictation',
  'night_warmth',
]);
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
  z.object({
    type: z.literal('GROKBOT_STREAM_CHUNK'),
    messageId: z.string(),
    chunk: z.string(),
    fullText: z.string(),
    done: z.boolean(),
  }),
  z.object({
    type: z.literal('DICTATION_STATE'),
    dictation: DictationStateSchema,
  }),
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
  z.object({
    type: z.literal('TAILSCALE_UPDATED'),
    tailscale: TailscaleStatusSchema,
  }),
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
  z.object({
    type: z.literal('CHECKLIST_UPDATED'),
    profileId: z.string().optional(),
  }),
  z.object({
    type: z.literal('GAMEPADS_UPDATED'),
    gamepads: GamepadsStateSchema,
  }),
  z.object({
    type: z.literal('GROKBOT_SESSION_UPDATED'),
    session: GrokbotSessionStatusSchema,
  }),
  z.object({
    type: z.literal('THERMAL_UPDATED'),
    thermal: ThermalTelemetrySchema,
  }),
  z.object({
    type: z.literal('CURRICULUM_UPDATED'),
    profileId: z.string().optional(),
    weekNumber: z.number().int().optional(),
  }),
  z.object({
    type: z.literal('MCP_CANVAS_COMMAND'),
    command: CanvasMcpCommandSchema,
  }),
  z.object({
    type: z.literal('MCP_PROPOSAL_UPDATED'),
    profileId: z.string(),
    proposal: ScheduleMutationDiffSchema.nullable(),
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
});
export type GrokbotTestPromptResult = z.infer<typeof GrokbotTestPromptResultSchema>;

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

export * from './themes.js';
export * from './profiles.js';
export * from './games.js';
export * from './homeschool.js';
export * from './admin-url.js';
export * from './shell-apps.js';
export * from './curriculum.js';
