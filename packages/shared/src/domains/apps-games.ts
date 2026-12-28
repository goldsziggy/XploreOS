import { z } from 'zod';
import type { AppManifest } from '../games.js';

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

export interface GlyphkinReleaseMeta {
  slug: 'glyphkin';
  version: string;
  tag: string;
  commit: string | null;
  commitSubject?: string | null;
  releaseName?: string | null;
  publishedAt?: string | null;
  source: 'local-repo' | 'github-release' | 'bundled' | 'demo-sandbox' | string;
  repoUrl: string;
  syncedAt: string | null;
  fileCount?: number;
}

export interface GlyphkinLatestCandidate {
  tag: string;
  name: string;
  publishedAt: string | null;
  assetName: string;
  assetSizeBytes: number;
  downloadUrl: string;
  source: 'github-release' | 'local-repo';
  commit?: string | null;
}

export interface GlyphkinUpdateStatus {
  ok: boolean;
  slug: 'glyphkin';
  installed: GlyphkinReleaseMeta;
  installedSource: 'runtime-override' | 'bundled' | 'missing';
  latest: GlyphkinLatestCandidate | null;
  updateAvailable: boolean;
  checkedAt: string;
  error?: string;
}

export interface GlyphkinPullResult {
  ok: boolean;
  slug: 'glyphkin';
  app?: AppManifest;
  installed?: GlyphkinReleaseMeta;
  source?: 'github-release' | 'local-repo' | 'demo-sandbox';
  fileCount?: number;
  alreadyUpToDate?: boolean;
  message: string;
  error?: string;
}
