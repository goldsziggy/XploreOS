import { z } from 'zod';

export const ActivePlaySessionSchema = z.object({
  appSlug: z.string().min(1),
  appTitle: z.string().min(1),
  pid: z.number().int().nonnegative(),
  expiresAtMs: z.number().int(),
  unlockCostCoins: z.number().int().nonnegative(),
  frozen: z.boolean(),
});
export type ActivePlaySession = z.infer<typeof ActivePlaySessionSchema>;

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
