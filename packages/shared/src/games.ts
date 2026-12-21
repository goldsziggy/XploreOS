import { z } from 'zod';
import type { AgeTheme, DesignTokens } from './themes.js';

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

export const EMUBROWSER_CONSOLE_IDS = [
  'snes',
  'nes',
  'gba',
  'gameboy',
  'n64',
  'genesis',
  'psx',
  'nds',
  'dos',
  'gamegear',
  'saturn',
  'atari2600',
  'virtualboy',
] as const;

export const EmuBrowserConsoleIdSchema = z.enum(EMUBROWSER_CONSOLE_IDS);
export type EmuBrowserConsoleId = z.infer<typeof EmuBrowserConsoleIdSchema>;

export const EmuBrowserConsoleSummarySchema = z.object({
  id: EmuBrowserConsoleIdSchema,
  label: z.string().min(1),
  mediaType: GameMediaTypeSchema,
  count: z.number().int().nonnegative(),
});
export type EmuBrowserConsoleSummary = z.infer<typeof EmuBrowserConsoleSummarySchema>;

export const EmuBrowserCatalogItemSchema = z.object({
  id: z.string().min(1),
  slug: z.string().min(1),
  title: z.string().min(1),
  consoleId: EmuBrowserConsoleIdSchema,
  consoleLabel: z.string().min(1),
  mediaType: GameMediaTypeSchema,
  pagePath: z.string().min(1),
  coverPath: z.string().nullable(),
  installed: z.boolean(),
  installedSlug: z.string().nullable(),
});
export type EmuBrowserCatalogItem = z.infer<typeof EmuBrowserCatalogItemSchema>;

export const EmuBrowserCatalogResponseSchema = z.object({
  consoles: z.array(EmuBrowserConsoleSummarySchema),
  items: z.array(EmuBrowserCatalogItemSchema),
  totalCount: z.number().int().nonnegative(),
  fetchedAt: z.string(),
  stale: z.boolean(),
  error: z.string().optional(),
});
export type EmuBrowserCatalogResponse = z.infer<typeof EmuBrowserCatalogResponseSchema>;

export const EmuBrowserInstallRequestSchema = z.object({
  pagePath: z.string().min(1),
  economyTier: EconomyTierSchema.optional(),
  unlockCostCoins: z.number().int().nonnegative().optional(),
  earnCoinsPer15Min: z.number().int().nonnegative().optional(),
  titleOverride: z.string().min(1).max(160).optional(),
  slugOverride: z.string().min(1).max(80).optional(),
});
export type EmuBrowserInstallRequest = z.infer<typeof EmuBrowserInstallRequestSchema>;

export const EmuBrowserInstallResultSchema = z.object({
  ok: z.literal(true),
  app: AppManifestSchema,
  engine: z.enum(['emulatorjs', 'js-dos']),
  romBytes: z.number().int().nonnegative(),
  screenshotsCached: z.number().int().nonnegative(),
  runtimePrewarmed: z.boolean(),
});
export type EmuBrowserInstallResult = z.infer<typeof EmuBrowserInstallResultSchema>;

export const SUBJECTS = ['math', 'reading', 'writing', 'bible', 'science', 'logic', 'typing'] as const;
export type Subject = (typeof SUBJECTS)[number];

export const GRADE_PACKS = ['K', '1', '2'] as const;
export type GradePack = (typeof GRADE_PACKS)[number];

export const GUIDE_IDS = ['tumble', 'wren', 'juniper', 'bramble', 'pebble'] as const;
export type GuideId = (typeof GUIDE_IDS)[number];

export const GUIDE_ANIMATIONS = ['idle', 'talk', 'wave', 'cheer', 'think', 'walk'] as const;
export type GuideAnimation = (typeof GUIDE_ANIMATIONS)[number];

export const TYPING_STAGES = [
  'K0',
  'K1',
  'K2',
  'K3',
  'K4',
  'W1',
  'W2',
  'W3',
  'W4',
  'W5',
  'S1',
  'S2',
  'S3',
  'S4',
  'S5',
] as const;
export type TypingStageId = (typeof TYPING_STAGES)[number];

export const WPM_MODES = ['off', 'best', 'live'] as const;
export type WpmMode = (typeof WPM_MODES)[number];

export interface SpriteFrame {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SpriteAnimation {
  fps: number;
  loop?: boolean;
  frames: SpriteFrame[];
}

/** JSON atlas shipped beside a sprite sheet. Empty or missing sheets fall back to the portrait. */
export interface GuideAtlas {
  image: string;
  animations: Partial<Record<GuideAnimation, SpriteAnimation>>;
}

export interface GuideLines {
  greet: string[];
  cheer: string[];
  hint: string[];
  think: string[];
  timeup: string[];
  mistake: string[];
  comingSoon: string[];
  places: Record<string, string>;
  subjects?: Partial<Record<Subject, string[]>>;
}

export interface GuideVoiceClip {
  file: string;
  template: string;
  spoken: string;
  duration?: number;
}

export interface GuidePack {
  id: GuideId;
  name: string;
  creature: string;
  catchphrase: string;
  portrait: string;
  sprites: { sheet: string; atlas: string };
  /** Recorded lines. `manifest` is voices.json: line id -> clip. */
  voices?: { manifest: string };
  themes: Record<AgeTheme, { presence: string; voice: string; panel: string }>;
  lines: GuideLines;
}

export interface AttemptReport {
  skillId: string;
  itemId: string;
  correct: boolean;
  firstTry: boolean;
  hints: number;
  ms: number;
  at: number;
  extra?: { key?: string; expected?: string };
}

export interface KidGameContext {
  displayName: string;
  theme: AgeTheme;
  tokens: DesignTokens;
  gradeBySubject: Record<string, GradePack>;
  readAloud: boolean;
  reducedMotion: boolean;
  showWpm: WpmMode;
  guideId: GuideId;
  stageStart: TypingStageId;
  coins: number;
  minutesLeft: number;
  verses: AssignedVerse[];
  earnedStickers: string[];
}

export interface AssignedVerse {
  id: string;
  reference: string;
  translationLabel: string;
  text: string;
  recitalStatus: 'none' | 'pending' | 'approved' | 'try_again';
}

export interface VerseRecord {
  id: string;
  reference: string;
  translationLabel: string;
  text: string;
  createdAt: string;
  assignedProfileIds: string[];
}

export interface RecitalRecord {
  id: string;
  profileId: string;
  verseId: string;
  reference: string;
  text: string;
  status: 'pending' | 'approved' | 'try_again';
  createdAt: string;
  decidedAt: string | null;
}
