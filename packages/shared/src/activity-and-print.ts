import { z } from 'zod';

// ============================================================================
// Printers & CUPS Driver Status Contracts
// ============================================================================

export const PrinterStateSchema = z.enum(['idle', 'printing', 'stopped', 'unknown']);
export type PrinterState = z.infer<typeof PrinterStateSchema>;

export const PrinterInfoSchema = z.object({
  name: z.string().min(1),
  description: z.string().default(''),
  uri: z.string().default(''),
  isDefault: z.boolean().default(false),
  state: PrinterStateSchema.default('unknown'),
  accepting: z.boolean().default(true),
});
export type PrinterInfo = z.infer<typeof PrinterInfoSchema>;

export const DiscoveredPrinterSchema = z.object({
  uri: z.string().min(1),
  suggestedName: z.string().min(1),
  label: z.string().min(1),
  protocol: z.enum(['ipps', 'ipp', 'dnssd', 'usb', 'other']).default('other'),
});
export type DiscoveredPrinter = z.infer<typeof DiscoveredPrinterSchema>;

export const PrintersStatusSchema = z.object({
  cupsActive: z.boolean(),
  defaultPrinter: z.string().nullable(),
  printers: z.array(PrinterInfoSchema),
  discovered: z.array(DiscoveredPrinterSchema),
  driversReady: z.array(z.string()),
  mode: z.enum(['linux', 'mock']),
  checkedAt: z.string(),
});
export type PrintersStatus = z.infer<typeof PrintersStatusSchema>;

// ============================================================================
// Live Child Activity & Chronological Activity Log Contracts
// ============================================================================

export const ChildActivityCategorySchema = z.enum([
  'app',
  'game',
  'worksheet',
  'practice',
  'compass',
  'desk',
  'coins',
  'print',
  'system',
]);
export type ChildActivityCategory = z.infer<typeof ChildActivityCategorySchema>;

export const ChildActiveSurfaceSchema = z.enum([
  'desktop',
  'app',
  'game',
  'worksheet',
  'education_center',
  'profile_picker',
  'idle',
]);
export type ChildActiveSurface = z.infer<typeof ChildActiveSurfaceSchema>;

export const ChildLiveActivitySchema = z.object({
  childId: z.string().min(1),
  childName: z.string().default('Explorer'),
  online: z.boolean(),
  activeSurface: ChildActiveSurfaceSchema,
  activeAppSlug: z.string().nullable().default(null),
  activeAppTitle: z.string().default('Desktop'),
  activeDetail: z.string().nullable().default(null),
  activeWorksheetId: z.string().nullable().default(null),
  activeWorksheetProgress: z
    .object({
      filled: z.number().int().nonnegative(),
      total: z.number().int().nonnegative(),
    })
    .nullable()
    .default(null),
  activeGameTitle: z.string().nullable().default(null),
  playSessionRemainingSec: z.number().int().nonnegative().nullable().default(null),
  openWindowsCount: z.number().int().nonnegative().default(0),
  openWindowTitles: z.array(z.string()).default([]),
  lastHeartbeatAt: z.string(),
  idleSeconds: z.number().int().nonnegative().default(0),
  screenSnapshotAvailable: z.boolean().default(false),
});
export type ChildLiveActivity = z.infer<typeof ChildLiveActivitySchema>;

export const ChildActivityLogEntrySchema = z.object({
  id: z.string().min(1),
  childId: z.string().min(1),
  category: ChildActivityCategorySchema,
  action: z.string().min(1),
  title: z.string().min(1),
  detail: z.string().nullable().default(null),
  appSlug: z.string().nullable().default(null),
  metadata: z.record(z.string(), z.unknown()).optional(),
  createdAt: z.string(),
});
export type ChildActivityLogEntry = z.infer<typeof ChildActivityLogEntrySchema>;

export const ChildActivitySummarySchema = z.object({
  totalToday: z.number().int().nonnegative(),
  appsUsedToday: z.array(z.string()),
  worksheetsToday: z.number().int().nonnegative(),
  compassPromptsToday: z.number().int().nonnegative(),
  printsToday: z.number().int().nonnegative(),
});
export type ChildActivitySummary = z.infer<typeof ChildActivitySummarySchema>;

export const ChildActivityFeedResponseSchema = z.object({
  ok: z.boolean(),
  childId: z.string(),
  live: ChildLiveActivitySchema,
  entries: z.array(ChildActivityLogEntrySchema),
  summary: ChildActivitySummarySchema,
});
export type ChildActivityFeedResponse = z.infer<typeof ChildActivityFeedResponseSchema>;
