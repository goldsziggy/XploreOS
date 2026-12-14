import { z } from 'zod';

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
  webapp: z.object({
    mode: z.enum(['local-bundle', 'remote-allowlist']),
    entryUrl: z.string(),
    allowedDomains: z.array(z.string()).default([]),
  }).optional(),
  retro: z.object({
    engine: z.enum(['dosbox-x-win95', 'wine98', 'scummvm']),
    mediaPath: z.string(),
    launchExe: z.string().optional(),
  }).optional(),
  flatpak: z.object({
    appId: z.string(),
    args: z.array(z.string()).default([]),
  }).optional(),
});

export type AppManifest = z.infer<typeof AppManifestSchema>;

export interface DeskFileEntry {
  name: string;
  folder: 'My Stories' | 'My Art' | 'School' | 'Trash';
  extension: '.DOC' | '.PNG';
  sizeBytes: number;
  updatedAt: string;
  previewText?: string;
  previewImageUrl?: string;
}
