import { z } from 'zod';

export * from '../games.js';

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
