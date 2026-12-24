import { existsSync } from 'node:fs';
import type {
  AppManifest,
  EmuBrowserConsoleId,
  GameMediaType,
  GamePackageSpec,
} from '@xploreos/shared';
import { BUNDLED_STARTER_GAMES, SHELL_BUILTIN_APPS } from '../../starter-seed.js';

export const EMUBROWSER_ORIGIN = 'https://emubrowser.com';
export const EMUBROWSER_EJS_CDN_BASE = 'https://cdn.emulatorjs.org/4.2.1/data/';
export const EMUBROWSER_EJS_STABLE_CDN_BASE = 'https://cdn.emulatorjs.org/stable/data/';
export const EMUBROWSER_JSDOS_CDN_BASE = 'https://v8.js-dos.com/latest/';
export const EMUBROWSER_USER_AGENT = 'XploreOS/0.3 (+https://github.com/goldsziggy/xplorOS; Offline Family Console)';

export const EJS_CORE_TO_LIBRETRO: Record<string, string> = {
  snes: 'snes9x',
  nes: 'fceumm',
  gba: 'mgba',
  gb: 'gambatte',
  gbc: 'gambatte',
  n64: 'mupen64plus_next',
  segaMD: 'genesis_plus_gx',
  segaGG: 'genesis_plus_gx',
  segaMS: 'smsplus',
  segaCD: 'genesis_plus_gx',
  segaSaturn: 'yabause',
  psx: 'pcsx_rearmed',
  nds: 'melonds',
  atari2600: 'stella2014',
  vb: 'beetle_vb',
};

const PSX_MOUSE_PATTERNS: readonly RegExp[] = [
  /\bmyst\b/i,
  /\briven\b/i,
  /\bbroken[\s-]*sword\b/i,
  /\bdiscworld\b/i,
  /\bsim[\s-]*city[\s-]*2000\b/i,
  /\bcommand[\s-]*(?:and|&)[\s-]*conquer\b/i,
  /\bred[\s-]*alert\b/i,
  /\bclock[\s-]*tower\b/i,
  /\blemmings\b/i,
  /\btheme[\s-]*(?:park|hospital)\b/i,
  /\bcivilization\b/i,
  /\bx[\s-]*com\b/i,
  /\bpolicenauts\b/i,
  /\bdune[\s-]*2000\b/i,
  /\bwarcraft[\s-]*(?:ii|2)\b/i,
  /\bpopulous\b/i,
  /\bwarhammer\b/i,
  /\bsyndicate[\s-]*wars\b/i,
  /\bconstructor\b/i,
  /\btransport[\s-]*tycoon\b/i,
  /\bdiablo\b/i,
  /\barea[\s-]*51\b/i,
  /\bmusic[\s-]*2000\b/i,
  /\brpg[\s-]*maker\b/i,
];

export function isPsxMouseGame(slug: string, title = ''): boolean {
  const haystack = `${slug} ${title}`.trim();
  if (!haystack) return false;
  return PSX_MOUSE_PATTERNS.some((re) => re.test(haystack));
}

export function isNativePsxRunnerAvailable(): boolean {
  if (process.platform !== 'linux') return false;
  return (
    existsSync('/var/lib/flatpak/app/org.duckstation.DuckStation/current') ||
    existsSync('/var/home/kid/.local/share/flatpak/app/org.duckstation.DuckStation/current')
  );
}

export function trimTagline(text: string, maxLen = 220): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const slice = clean.slice(0, maxLen);
  const lastSentence = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('! '), slice.lastIndexOf('? '));
  if (lastSentence >= Math.floor(maxLen * 0.45)) {
    return slice.slice(0, lastSentence + 1).trim();
  }
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(maxLen * 0.5) ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[,;:\-]+$/, '').trim()}…`;
}

export function humanizeSlug(slug: string): string {
  return slug
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

export const CATALOG_TTL_MS = 6 * 60 * 60 * 1000;
export const CRAWL_CONCURRENCY = 4;
export const FETCH_TIMEOUT_MS = 15_000;
export const ASSET_FETCH_TIMEOUT_MS = 30_000;
export const ROM_DOWNLOAD_TIMEOUT_MS = 10 * 60_000;
export const MAX_ROM_BYTES = 750 * 1024 * 1024;
export const MAX_BIOS_BYTES = 50 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
export const MAX_RUNTIME_ASSET_BYTES = 80 * 1024 * 1024;

export const PAGE_PATH_RE = /^\/games?\/([a-z0-9-]+)\/([a-zA-Z0-9._-]+)$/;
export const SLUG_RE = /^[a-z0-9-]+$/;
export const PROTECTED_BUILTIN_SLUGS = new Set<string>([
  ...BUNDLED_STARTER_GAMES.map((g) => g.slug),
  ...SHELL_BUILTIN_APPS.map((a) => a.slug),
]);
export const NON_GAME_LISTING_SLUGS = new Set([
  'most-popular',
  'popular',
  'newest',
  'latest',
  'top-rated',
  'random',
  'all',
]);

export interface EmuBrowserConsoleMeta {
  id: EmuBrowserConsoleId;
  label: string;
  platformLabel: string;
  mediaType: GameMediaType;
  defaultCore: string;
  defaultYear: number;
  defaultGenre: string;
  accentColor: string;
}

export const EMUBROWSER_CONSOLES: readonly EmuBrowserConsoleMeta[] = [
  { id: 'snes', label: 'SNES', platformLabel: 'Super Nintendo (SNES)', mediaType: 'snes-cart', defaultCore: 'snes', defaultYear: 1994, defaultGenre: '16-Bit Classic', accentColor: '#7C3AED' },
  { id: 'nes', label: 'NES', platformLabel: 'Nintendo (NES)', mediaType: 'nes-cart', defaultCore: 'nes', defaultYear: 1989, defaultGenre: '8-Bit Classic', accentColor: '#DC2626' },
  { id: 'gba', label: 'GBA', platformLabel: 'Game Boy Advance', mediaType: 'gba-cart', defaultCore: 'gba', defaultYear: 2003, defaultGenre: 'Handheld Adventure', accentColor: '#4F46E5' },
  { id: 'gameboy', label: 'Game Boy', platformLabel: 'Game Boy / Color', mediaType: 'gba-cart', defaultCore: 'gb', defaultYear: 1995, defaultGenre: 'Pocket Classic', accentColor: '#6366F1' },
  { id: 'n64', label: 'N64', platformLabel: 'Nintendo 64', mediaType: 'n64-cart', defaultCore: 'n64', defaultYear: 1998, defaultGenre: '64-Bit 3D Adventure', accentColor: '#0284C7' },
  { id: 'genesis', label: 'Genesis', platformLabel: 'Sega Genesis', mediaType: 'genesis-cart', defaultCore: 'segaMD', defaultYear: 1993, defaultGenre: '16-Bit Action', accentColor: '#1D4ED8' },
  { id: 'psx', label: 'PS1', platformLabel: 'PlayStation (PS1)', mediaType: 'cd-jewel', defaultCore: 'psx', defaultYear: 1998, defaultGenre: '32-Bit Disc Classic', accentColor: '#0EA5E9' },
  { id: 'nds', label: 'NDS', platformLabel: 'Nintendo DS', mediaType: 'gba-cart', defaultCore: 'nds', defaultYear: 2007, defaultGenre: 'Dual-Screen Handheld', accentColor: '#0891B2' },
  { id: 'dos', label: 'DOS', platformLabel: 'MS-DOS Classic', mediaType: 'cd-jewel', defaultCore: 'dos', defaultYear: 1994, defaultGenre: 'Classic PC & DOS', accentColor: '#F59E0B' },
  { id: 'gamegear', label: 'Game Gear', platformLabel: 'Sega Game Gear', mediaType: 'gba-cart', defaultCore: 'segaGG', defaultYear: 1993, defaultGenre: 'Color Handheld Classic', accentColor: '#2563EB' },
  { id: 'saturn', label: 'Saturn', platformLabel: 'Sega Saturn', mediaType: 'cd-jewel', defaultCore: 'segaSaturn', defaultYear: 1996, defaultGenre: '32-Bit Arcade CD', accentColor: '#3B82F6' },
  { id: 'atari2600', label: 'Atari 2600', platformLabel: 'Atari 2600', mediaType: 'nes-cart', defaultCore: 'atari2600', defaultYear: 1982, defaultGenre: 'Retro Arcade', accentColor: '#EA580C' },
  { id: 'virtualboy', label: 'Virtual Boy', platformLabel: 'Virtual Boy', mediaType: 'gba-cart', defaultCore: 'vb', defaultYear: 1995, defaultGenre: '3D Tabletop Classic', accentColor: '#EF4444' },
];

export const CONSOLE_BY_ID = new Map<EmuBrowserConsoleId, EmuBrowserConsoleMeta>(
  EMUBROWSER_CONSOLES.map((c) => [c.id, c])
);

export const ALLOWED_IMAGE_EXTS = new Set(['.webp', '.png', '.jpg', '.jpeg', '.gif']);
export const ALLOWED_ROM_EXTS = new Set([
  '.zip', '.7z', '.rar', '.sfc', '.smc', '.nes', '.gba', '.gb', '.gbc',
  '.z64', '.n64', '.v64', '.md', '.gen', '.smd', '.bin', '.cue', '.chd',
  '.iso', '.pbp', '.nds', '.gg', '.sms', '.a26', '.vb', '.vboy', '.jsdos',
  '.rom', '.img',
]);

export const RUNTIME_MIME_BY_EXT: Record<string, string> = {
  '.wasm': 'application/wasm',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.html': 'text/html; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.data': 'application/octet-stream',
  '.zip': 'application/octet-stream',
  '.7z': 'application/octet-stream',
  '.bin': 'application/octet-stream',
};

export const IMAGE_MIME_BY_EXT: Record<string, string> = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
};

export interface ParsedCatalogEntry {
  id: string;
  slug: string;
  title: string;
  consoleId: EmuBrowserConsoleId;
  consoleLabel: string;
  mediaType: GameMediaType;
  pagePath: string;
  coverPath: string | null;
}

export interface ParsedEmuBrowserGamePage {
  pagePath: string;
  consoleId: EmuBrowserConsoleId;
  rawSlug: string;
  title: string;
  description: string;
  releaseYear: number;
  genres: string[];
  coverPath: string | null;
  screenshotPaths: string[];
  engine: 'emulatorjs' | 'js-dos';
  ejsCore?: string;
  ejsGameUrl?: string;
  ejsBiosUrl?: string | null;
  ejsPathToData?: string | null;
  jsDosUrl?: string;
  jsDosBackend?: string;
  jsDosCdnBase?: string;
}

export interface ValidatedRuntimePath {
  prefix: 'data' | 'js-dos';
  relPath: string;
  cacheRelPath: string;
  upstreamUrl: string;
  fallbackUpstreamUrls: string[];
  contentType: string;
}

export interface PersistedCatalogFile {
  version: 1;
  fetchedAt: string;
  items: ParsedCatalogEntry[];
}

export interface InstalledAppMetaFile {
  source: 'emubrowser';
  pagePath: string;
  consoleId: EmuBrowserConsoleId;
  slug: string;
  title: string;
  engine: 'emulatorjs' | 'js-dos';
  romFile: string;
  romBytes: number;
  installedAt: string;
}

export interface EmuBrowserServiceDeps {
  dataDir: string;
  appsRoot: string;
  kidPort?: number;
  origin?: string;
  jsDosCdnBase?: string;
  fetchImpl?: typeof fetch;
  listApps: () => AppManifest[];
  upsertWebApp: (input: {
    slug: string;
    title: string;
    subtitle?: string;
    economyTier: 'learn' | 'create' | 'play';
    mode?: 'local-bundle' | 'remote-allowlist';
    entryUrl: string;
    allowedDomains?: string[];
    iconUrl?: string;
    earnCoinsPer15Min?: number;
    dailyEarnCap?: number;
    unlockCostCoins?: number;
    sessionBlockMinutes?: number;
    packageSpec?: Partial<GamePackageSpec>;
    platform?: string;
  }) => Promise<{ app: AppManifest; policyPath?: string }>;
  registerRetroGame?: (input: {
    slug: string;
    title: string;
    subtitle?: string;
    economyTier: 'learn' | 'create' | 'play';
    engine: 'dosbox-x-win95' | 'wine98' | 'scummvm' | 'snes' | 'nes' | 'gba' | 'n64' | 'genesis' | 'psx';
    mediaPath: string;
    launchExe?: string;
    iconUrl?: string;
    earnCoinsPer15Min?: number;
    dailyEarnCap?: number;
    unlockCostCoins?: number;
    sessionBlockMinutes?: number;
    packageSpec?: Partial<GamePackageSpec>;
    platform?: string;
  }) => AppManifest;
  isNativePsxAvailable?: () => boolean;
  deleteAppRow: (slug: string) => boolean;
  broadcastCatalogUpdated: (slug?: string) => void;
  recordLog?: (source: string, level: 'info' | 'warn' | 'error', message: string) => void;
}
