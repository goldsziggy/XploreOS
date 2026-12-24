import { z } from 'zod';

export const DeskFolderSchema = z.enum(['Desktop', 'My Stories', 'My Art', 'School', 'Trash']);
export type DeskFolder = z.infer<typeof DeskFolderSchema>;

export const DeskFileEntrySchema = z.object({
  name: z.string().min(1),
  folder: DeskFolderSchema,
  subpath: z.string().default(''),
  isDirectory: z.boolean().default(false),
  extension: z.enum(['.DOC', '.DECK', '.PNG', '.PDF', 'DIR']),
  sizeBytes: z.number().int().nonnegative(),
  createdAt: z.string().optional(),
  updatedAt: z.string(),
  childCount: z.number().int().nonnegative().optional(),
  previewText: z.string().optional(),
  previewImageUrl: z.string().optional(),
});
export type DeskFileEntry = z.infer<typeof DeskFileEntrySchema>;

export const DeskCloudSyncUploadRecordSchema = z.object({
  profileId: z.string(),
  childName: z.string(),
  folder: z.string(),
  localName: z.string(),
  driveFileName: z.string(),
  driveFileId: z.string(),
  syncedAt: z.string(),
});
export type DeskCloudSyncUploadRecord = z.infer<typeof DeskCloudSyncUploadRecordSchema>;

export const DeskCloudSyncStatusSchema = z.object({
  enabled: z.boolean(),
  autoSyncOnSave: z.boolean(),
  convertToGoogleDocs: z.boolean(),
  includeArt: z.boolean(),
  syncFolders: z.array(z.enum(['School', 'My Stories'])),
  driveFolderId: z.string().nullable(),
  driveFolderName: z.string(),
  authMode: z.enum(['service_account', 'oauth', 'unconfigured']),
  accountEmail: z.string().nullable(),
  hasCredentials: z.boolean(),
  syncing: z.boolean(),
  lastSyncedAt: z.string().nullable(),
  lastError: z.string().nullable(),
  syncedFilesCount: z.number().int().nonnegative(),
  recentUploads: z.array(DeskCloudSyncUploadRecordSchema).default([]),
});
export type DeskCloudSyncStatus = z.infer<typeof DeskCloudSyncStatusSchema>;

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

export const ParentTerminalModeSchema = z.enum(['gbot', 'admin']);
export type ParentTerminalMode = z.infer<typeof ParentTerminalModeSchema>;

export const GatewayTileIdSchema = z.enum([
  'screen-time',
  'piggy-bank',
  'today-school',
  'ask-compass',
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
