import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { createWriteStream, existsSync } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import {
  EMUBROWSER_CONSOLE_IDS,
  EmuBrowserInstallRequestSchema,
  type AppManifest,
  type EmuBrowserCatalogItem,
  type EmuBrowserCatalogResponse,
  type EmuBrowserConsoleId,
  type EmuBrowserConsoleSummary,
  type EmuBrowserInstallRequest,
  type EmuBrowserInstallResult,
  type GameMediaType,
  type GamePackageSpec,
} from '@xploreos/shared';
import { BUNDLED_STARTER_GAMES, SHELL_BUILTIN_APPS } from '../starter-seed.js';

export const EMUBROWSER_ORIGIN = 'https://emubrowser.com';
export const EMUBROWSER_EJS_CDN_BASE = 'https://cdn.emulatorjs.org/4.2.1/data/';
export const EMUBROWSER_EJS_STABLE_CDN_BASE = 'https://cdn.emulatorjs.org/stable/data/';
export const EMUBROWSER_JSDOS_CDN_BASE = 'https://v8.js-dos.com/latest/';
export const EMUBROWSER_USER_AGENT = 'XploreOS/0.3 (+https://github.com/goldsziggy/xplorOS; Offline Family Console)';

/** Default libretro WASM core name used by EmulatorJS 4.2.1 for each system ID. */
const EJS_CORE_TO_LIBRETRO: Record<string, string> = {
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

/**
 * PlayStation 1 titles with native PlayStation Mouse (SCPH-1030) point-and-click support.
 * Matched against sanitized slug or normalized title so native DuckStation binds Port 1
 * directly to the host trackpad/mouse instead of requiring D-pad cursor movement.
 */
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

/**
 * Fast zero-fork check for whether the native hardware-accelerated DuckStation Flatpak
 * is installed on the Linux appliance (used to run PS1 games at locked 60fps + PS1 Mouse).
 */
export function isNativePsxRunnerAvailable(): boolean {
  if (process.platform !== 'linux') return false;
  return (
    existsSync('/var/lib/flatpak/app/org.duckstation.DuckStation/current') ||
    existsSync('/var/home/kid/.local/share/flatpak/app/org.duckstation.DuckStation/current')
  );
}

function trimTagline(text: string, maxLen = 220): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const slice = clean.slice(0, maxLen);
  // Prefer ending at a full sentence boundary if one exists past halfway
  const lastSentence = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('! '), slice.lastIndexOf('? '));
  if (lastSentence >= Math.floor(maxLen * 0.45)) {
    return slice.slice(0, lastSentence + 1).trim();
  }
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(maxLen * 0.5) ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[,;:\-]+$/, '').trim()}…`;
}

const CATALOG_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const CRAWL_CONCURRENCY = 4;
const FETCH_TIMEOUT_MS = 15_000;
const ASSET_FETCH_TIMEOUT_MS = 30_000;
const ROM_DOWNLOAD_TIMEOUT_MS = 10 * 60_000; // 10 min for large PSX/Saturn CHDs
const MAX_ROM_BYTES = 750 * 1024 * 1024; // 750 MB safety cap
const MAX_BIOS_BYTES = 50 * 1024 * 1024; // 50 MB safety cap
const MAX_IMAGE_BYTES = 12 * 1024 * 1024; // 12 MB safety cap
const MAX_RUNTIME_ASSET_BYTES = 80 * 1024 * 1024; // 80 MB safety cap for WASM cores

export const PAGE_PATH_RE = /^\/games?\/([a-z0-9-]+)\/([a-zA-Z0-9._-]+)$/;
const SLUG_RE = /^[a-z0-9-]+$/;
const PROTECTED_BUILTIN_SLUGS = new Set<string>([
  ...BUNDLED_STARTER_GAMES.map((g) => g.slug),
  ...SHELL_BUILTIN_APPS.map((a) => a.slug),
]);

const NON_GAME_LISTING_SLUGS = new Set([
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
  {
    id: 'snes',
    label: 'SNES',
    platformLabel: 'Super Nintendo (SNES)',
    mediaType: 'snes-cart',
    defaultCore: 'snes',
    defaultYear: 1994,
    defaultGenre: '16-Bit Classic',
    accentColor: '#7C3AED',
  },
  {
    id: 'nes',
    label: 'NES',
    platformLabel: 'Nintendo (NES)',
    mediaType: 'nes-cart',
    defaultCore: 'nes',
    defaultYear: 1989,
    defaultGenre: '8-Bit Classic',
    accentColor: '#DC2626',
  },
  {
    id: 'gba',
    label: 'GBA',
    platformLabel: 'Game Boy Advance',
    mediaType: 'gba-cart',
    defaultCore: 'gba',
    defaultYear: 2003,
    defaultGenre: 'Handheld Adventure',
    accentColor: '#4F46E5',
  },
  {
    id: 'gameboy',
    label: 'Game Boy',
    platformLabel: 'Game Boy / Color',
    mediaType: 'gba-cart',
    defaultCore: 'gb',
    defaultYear: 1995,
    defaultGenre: 'Pocket Classic',
    accentColor: '#6366F1',
  },
  {
    id: 'n64',
    label: 'N64',
    platformLabel: 'Nintendo 64',
    mediaType: 'n64-cart',
    defaultCore: 'n64',
    defaultYear: 1998,
    defaultGenre: '64-Bit 3D Adventure',
    accentColor: '#0284C7',
  },
  {
    id: 'genesis',
    label: 'Genesis',
    platformLabel: 'Sega Genesis',
    mediaType: 'genesis-cart',
    defaultCore: 'segaMD',
    defaultYear: 1993,
    defaultGenre: '16-Bit Action',
    accentColor: '#1D4ED8',
  },
  {
    id: 'psx',
    label: 'PS1',
    platformLabel: 'PlayStation (PS1)',
    mediaType: 'cd-jewel',
    defaultCore: 'psx',
    defaultYear: 1998,
    defaultGenre: '32-Bit Disc Classic',
    accentColor: '#0EA5E9',
  },
  {
    id: 'nds',
    label: 'NDS',
    platformLabel: 'Nintendo DS',
    mediaType: 'gba-cart',
    defaultCore: 'nds',
    defaultYear: 2007,
    defaultGenre: 'Dual-Screen Handheld',
    accentColor: '#0891B2',
  },
  {
    id: 'dos',
    label: 'DOS',
    platformLabel: 'MS-DOS Classic',
    mediaType: 'cd-jewel',
    defaultCore: 'dos',
    defaultYear: 1994,
    defaultGenre: 'Classic PC & DOS',
    accentColor: '#F59E0B',
  },
  {
    id: 'gamegear',
    label: 'Game Gear',
    platformLabel: 'Sega Game Gear',
    mediaType: 'gba-cart',
    defaultCore: 'segaGG',
    defaultYear: 1993,
    defaultGenre: 'Color Handheld Classic',
    accentColor: '#2563EB',
  },
  {
    id: 'saturn',
    label: 'Saturn',
    platformLabel: 'Sega Saturn',
    mediaType: 'cd-jewel',
    defaultCore: 'segaSaturn',
    defaultYear: 1996,
    defaultGenre: '32-Bit Arcade CD',
    accentColor: '#3B82F6',
  },
  {
    id: 'atari2600',
    label: 'Atari 2600',
    platformLabel: 'Atari 2600',
    mediaType: 'nes-cart',
    defaultCore: 'atari2600',
    defaultYear: 1982,
    defaultGenre: 'Retro Arcade',
    accentColor: '#EA580C',
  },
  {
    id: 'virtualboy',
    label: 'Virtual Boy',
    platformLabel: 'Virtual Boy',
    mediaType: 'gba-cart',
    defaultCore: 'vb',
    defaultYear: 1995,
    defaultGenre: '3D Tabletop Classic',
    accentColor: '#EF4444',
  },
];

const CONSOLE_BY_ID = new Map<EmuBrowserConsoleId, EmuBrowserConsoleMeta>(
  EMUBROWSER_CONSOLES.map((c) => [c.id, c])
);

const ALLOWED_IMAGE_EXTS = new Set(['.webp', '.png', '.jpg', '.jpeg', '.gif']);
const ALLOWED_ROM_EXTS = new Set([
  '.zip',
  '.7z',
  '.rar',
  '.sfc',
  '.smc',
  '.nes',
  '.gba',
  '.gb',
  '.gbc',
  '.z64',
  '.n64',
  '.v64',
  '.md',
  '.gen',
  '.smd',
  '.bin',
  '.cue',
  '.chd',
  '.iso',
  '.pbp',
  '.nds',
  '.gg',
  '.sms',
  '.a26',
  '.vb',
  '.vboy',
  '.jsdos',
  '.rom',
  '.img',
]);

const RUNTIME_MIME_BY_EXT: Record<string, string> = {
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

const IMAGE_MIME_BY_EXT: Record<string, string> = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
};

const NAMED_HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
  copy: '©',
  reg: '®',
  trade: '™',
  eacute: 'é',
  egrave: 'è',
  uuml: 'ü',
  ouml: 'ö',
  auml: 'ä',
  ntilde: 'ñ',
  ccedil: 'ç',
  szlig: 'ß',
  times: '×',
};

export function decodeHtmlEntities(input: string): string {
  if (!input || !input.includes('&')) return input;
  return input.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]+);/g, (full, body: string) => {
    if (body.startsWith('#x') || body.startsWith('#X')) {
      const code = Number.parseInt(body.slice(2), 16);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        try {
          return String.fromCodePoint(code);
        } catch {
          return full;
        }
      }
      return full;
    }
    if (body.startsWith('#')) {
      const code = Number.parseInt(body.slice(1), 10);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        try {
          return String.fromCodePoint(code);
        } catch {
          return full;
        }
      }
      return full;
    }
    const mapped = NAMED_HTML_ENTITIES[body.toLowerCase()];
    return mapped !== undefined ? mapped : full;
  });
}

function stripHtmlTags(raw: string): string {
  return decodeHtmlEntities(raw.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeConsoleId(raw: string): EmuBrowserConsoleId | null {
  const clean = raw.trim().toLowerCase();
  if ((EMUBROWSER_CONSOLE_IDS as readonly string[]).includes(clean)) {
    return clean as EmuBrowserConsoleId;
  }
  if (clean === 'gb' || clean === 'gbc') return 'gameboy';
  if (clean === 'ps1' || clean === 'playstation') return 'psx';
  if (clean === 'megadrive' || clean === 'md' || clean === 'segamd') return 'genesis';
  if (clean === 'gg' || clean === 'segagg') return 'gamegear';
  if (clean === 'vb') return 'virtualboy';
  if (clean === 'msdos') return 'dos';
  return null;
}

export function sanitizeSlug(raw: string, fallback = 'retro-game'): string {
  const clean = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  return clean || fallback;
}

export function makeCatalogSlug(consoleId: EmuBrowserConsoleId, rawPageSlug: string): string {
  const base = sanitizeSlug(rawPageSlug, 'game');
  if (base.startsWith(`${consoleId}-`)) return base.slice(0, 72);
  return sanitizeSlug(`${consoleId}-${base}`, `${consoleId}-game`);
}

function humanizeSlug(slug: string): string {
  return slug
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

/**
 * Balanced <div> extractor for matching a CSS class token cleanly across nested markup.
 */
export function extractDivBlocksByClass(html: string, className: string): string[] {
  const results: string[] = [];
  const openRe = new RegExp(
    `<div\\b[^>]*\\bclass=["'][^"']*\\b${className.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b[^"']*["'][^>]*>`,
    'gi'
  );
  const tagRe = /<\/?div\b[^>]*>/gi;

  let match: RegExpExecArray | null;
  while ((match = openRe.exec(html)) !== null) {
    const startInner = match.index + match[0].length;
    tagRe.lastIndex = startInner;
    let depth = 1;
    let endInner = -1;
    let tagMatch: RegExpExecArray | null;
    while ((tagMatch = tagRe.exec(html)) !== null) {
      if (tagMatch[0].startsWith('</')) {
        depth -= 1;
        if (depth === 0) {
          endInner = tagMatch.index;
          break;
        }
      } else if (!tagMatch[0].endsWith('/>')) {
        depth += 1;
      }
    }
    if (endInner !== -1) {
      results.push(html.slice(startInner, endInner));
      openRe.lastIndex = endInner + 6;
    } else {
      break;
    }
  }
  return results;
}

export function validatePagePath(rawPath: string): { consoleId: EmuBrowserConsoleId; rawSlug: string; pagePath: string } {
  if (typeof rawPath !== 'string') {
    throw new Error('pagePath must be a string');
  }
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed.length > 260 || trimmed.includes('..') || trimmed.includes('\0') || trimmed.includes('\\')) {
    throw new Error('Invalid EmuBrowser pagePath');
  }
  const m = PAGE_PATH_RE.exec(trimmed);
  if (!m) {
    throw new Error(`Invalid EmuBrowser pagePath "${trimmed}"`);
  }
  const consoleId = normalizeConsoleId(m[1]);
  if (!consoleId) {
    throw new Error(`Unsupported EmuBrowser console "${m[1]}"`);
  }
  const rawSlug = m[2];
  if (NON_GAME_LISTING_SLUGS.has(rawSlug.toLowerCase())) {
    throw new Error(`"${trimmed}" is a listing page, not a game page`);
  }
  return { consoleId, rawSlug, pagePath: trimmed };
}

export function validateSiteAssetPath(
  rawPath: string,
  opts: { allowQueryItokOnly?: boolean; requireImageExt?: boolean } = {}
): { normalizedPath: string; pathname: string; ext: string } {
  if (typeof rawPath !== 'string') {
    throw new Error('Asset path must be a string');
  }
  let clean = decodeHtmlEntities(rawPath.trim());
  if (!clean || clean.length > 512) {
    throw new Error('Invalid EmuBrowser asset path');
  }
  // Strip origin only if it strictly matches https://emubrowser.com
  if (clean.startsWith(`${EMUBROWSER_ORIGIN}/`)) {
    clean = clean.slice(EMUBROWSER_ORIGIN.length);
  }
  // Reject scheme injection, protocol-relative URLs, backslashes, NUL, control chars
  if (
    !clean.startsWith('/sites/default/files/') ||
    clean.startsWith('//') ||
    clean.includes('\\') ||
    clean.includes('\0') ||
    /[\r\n\t]/.test(clean) ||
    /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(clean)
  ) {
    throw new Error('EmuBrowser asset path must start with /sites/default/files/');
  }

  const qIdx = clean.indexOf('?');
  const hIdx = clean.indexOf('#');
  if (hIdx !== -1) {
    throw new Error('Fragment identifiers are not allowed in asset paths');
  }
  const pathname = qIdx >= 0 ? clean.slice(0, qIdx) : clean;
  const query = qIdx >= 0 ? clean.slice(qIdx + 1) : '';

  if (query && opts.allowQueryItokOnly !== false) {
    if (!/^itok=[a-zA-Z0-9_-]{1,64}$/.test(query)) {
      throw new Error('Unexpected query parameters in EmuBrowser asset path');
    }
  }

  // Decode percent-encoding once to verify no hidden traversal or backslashes
  let decodedPathname = pathname;
  try {
    decodedPathname = decodeURIComponent(pathname);
  } catch {
    throw new Error('Malformed percent-encoding in EmuBrowser asset path');
  }
  if (
    decodedPathname.includes('..') ||
    decodedPathname.includes('\\') ||
    decodedPathname.includes('\0') ||
    decodedPathname.includes('//') ||
    !decodedPathname.startsWith('/sites/default/files/')
  ) {
    throw new Error('Path traversal blocked in EmuBrowser asset path');
  }

  const segments = decodedPathname.split('/').filter(Boolean);
  for (const seg of segments) {
    if (seg === '.' || seg === '..' || seg.includes(':')) {
      throw new Error('Unsafe path segment in EmuBrowser asset path');
    }
  }

  const ext = path.extname(decodedPathname).toLowerCase();
  if (opts.requireImageExt && !ALLOWED_IMAGE_EXTS.has(ext)) {
    throw new Error(`Unsupported cover image extension "${ext || '(none)'}"`);
  }

  return {
    normalizedPath: query ? `${pathname}?${query}` : pathname,
    pathname,
    ext,
  };
}

export function encodeUpstreamAssetUrl(siteRelativePath: string, origin = EMUBROWSER_ORIGIN): string {
  const qIdx = siteRelativePath.indexOf('?');
  const rawPathname = qIdx >= 0 ? siteRelativePath.slice(0, qIdx) : siteRelativePath;
  const query = qIdx >= 0 ? siteRelativePath.slice(qIdx) : '';
  const encodedSegments = rawPathname
    .split('/')
    .map((seg) => {
      if (!seg) return '';
      let decoded = seg;
      try {
        decoded = decodeURIComponent(seg);
      } catch {
        decoded = seg;
      }
      return encodeURIComponent(decoded);
    })
    .join('/');
  return `${origin.replace(/\/+$/, '')}${encodedSegments}${query}`;
}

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

/**
 * Strictly parses `<div class="views-view-responsive-grid__item">` inside `<div class="view-content">`
 * so sidebar links, navigation bars, and cross-console carousels are excluded.
 */
export function parseConsoleCatalogHtml(html: string, consoleId: EmuBrowserConsoleId): ParsedCatalogEntry[] {
  const meta = CONSOLE_BY_ID.get(consoleId);
  if (!meta) return [];

  const viewContents = extractDivBlocksByClass(html, 'view-content');
  const seenPaths = new Set<string>();
  const items: ParsedCatalogEntry[] = [];

  for (const block of viewContents) {
    const gridItems = extractDivBlocksByClass(block, 'views-view-responsive-grid__item');
    if (gridItems.length === 0) continue;

    for (const itemHtml of gridItems) {
      const hrefMatch = /<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>/i.exec(itemHtml);
      if (!hrefMatch) continue;
      const rawHref = decodeHtmlEntities(hrefMatch[1]).split(/[?#]/)[0]?.trim() ?? '';
      let parsedPath: { consoleId: EmuBrowserConsoleId; rawSlug: string; pagePath: string };
      try {
        parsedPath = validatePagePath(rawHref);
      } catch {
        continue;
      }

      const dedupKey = parsedPath.pagePath.toLowerCase();
      if (seenPaths.has(dedupKey)) continue;
      seenPaths.add(dedupKey);

      // Extract cover image path strictly inside /sites/default/files/
      let coverPath: string | null = null;
      const imgTagMatch = /<img\b[^>]*>/i.exec(itemHtml);
      let imgAlt = '';
      if (imgTagMatch) {
        const imgTag = imgTagMatch[0];
        const srcMatch =
          /\bsrc=["']([^"']+)["']/i.exec(imgTag) ??
          /\bdata-src=["']([^"']+)["']/i.exec(imgTag) ??
          /\bsrcset=["']([^"'\s,]+)/i.exec(imgTag);
        if (srcMatch?.[1]) {
          try {
            const validated = validateSiteAssetPath(srcMatch[1], { requireImageExt: true });
            coverPath = validated.normalizedPath;
          } catch {
            coverPath = null;
          }
        }
        const altMatch = /\balt=["']([^"']*)["']/i.exec(imgTag);
        if (altMatch?.[1]) {
          imgAlt = decodeHtmlEntities(altMatch[1])
            .replace(/\s+cover\s*$/i, '')
            .trim();
        }
      }

      // Extract title from .views-field-title first, then link text, then alt, then slug
      let title = '';
      const titleDivs = extractDivBlocksByClass(itemHtml, 'views-field-title');
      if (titleDivs.length > 0) {
        title = stripHtmlTags(titleDivs[0]);
      }
      if (!title) {
        const allLinks = [...itemHtml.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)];
        for (const lm of allLinks) {
          const text = stripHtmlTags(lm[1]);
          if (text) {
            title = text;
            break;
          }
        }
      }
      if (!title) title = imgAlt || humanizeSlug(parsedPath.rawSlug);

      const effectiveConsoleId = parsedPath.consoleId === consoleId ? consoleId : parsedPath.consoleId;
      const effectiveMeta = CONSOLE_BY_ID.get(effectiveConsoleId) ?? meta;

      items.push({
        id: `${effectiveConsoleId}:${parsedPath.rawSlug.toLowerCase()}`,
        slug: makeCatalogSlug(effectiveConsoleId, parsedPath.rawSlug),
        title,
        consoleId: effectiveConsoleId,
        consoleLabel: effectiveMeta.label,
        mediaType: effectiveMeta.mediaType,
        pagePath: parsedPath.pagePath,
        coverPath,
      });
    }
  }

  return items;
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
  // EmulatorJS fields
  ejsCore?: string;
  ejsGameUrl?: string;
  ejsBiosUrl?: string | null;
  ejsPathToData?: string | null;
  // js-dos fields
  jsDosUrl?: string;
  jsDosBackend?: string;
  jsDosCdnBase?: string;
}

function matchJsStringVar(html: string, varName: string): string | null {
  const re = new RegExp(
    `(?:window\\.|var\\s+|let\\s+|const\\s+)?\\b${varName}\\s*=\\s*(?:"([^"\\\\]*(?:\\\\.[^"\\\\]*)*)"|'([^'\\\\]*(?:\\\\.[^'\\\\]*)*)')`,
    'i'
  );
  const m = re.exec(html);
  if (!m) return null;
  const raw = m[1] ?? m[2] ?? '';
  return decodeHtmlEntities(raw.replace(/\\(['"\\/])/g, '$1')).trim();
}

export function parseEmuBrowserGamePage(
  html: string,
  pagePathInput: string,
  fallbackCoverPath?: string | null
): ParsedEmuBrowserGamePage {
  const { consoleId, rawSlug, pagePath } = validatePagePath(pagePathInput);
  const meta = CONSOLE_BY_ID.get(consoleId)!;

  // Title: <h1> -> <title> stripping "| EmuBrowser" -> EJS_gameName -> humanized slug
  let title = '';
  const h1Match = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  if (h1Match) title = stripHtmlTags(h1Match[1]);
  if (!title) {
    const titleTagMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
    if (titleTagMatch) {
      title = stripHtmlTags(titleTagMatch[1])
        .replace(/\s*[|\-–—]\s*emu\s*browser.*$/i, '')
        .trim();
    }
  }
  const ejsGameName = matchJsStringVar(html, 'EJS_gameName');
  if (!title && ejsGameName) title = ejsGameName;
  if (!title) title = humanizeSlug(rawSlug);

  // Meta description (handles attribute order either way)
  let rawDescription = '';
  const metaDesc1 = /<meta\b[^>]*\bname=["']description["'][^>]*\bcontent=["']([^"']*)["'][^>]*>/i.exec(html);
  const metaDesc2 = /<meta\b[^>]*\bcontent=["']([^"']*)["'][^>]*\bname=["']description["'][^>]*>/i.exec(html);
  rawDescription = decodeHtmlEntities((metaDesc1?.[1] ?? metaDesc2?.[1] ?? '').trim());

  // Strip site promo prefix like "Play ActRaiser for the Super Nintendo ... in your browser for free!"
  const cleanedDescription = rawDescription
    .replace(/^Play\s+.+?\s+in\s+your\s+browser\s+for\s+free!?\s*/i, '')
    .trim();
  const description = (cleanedDescription || rawDescription || `${title} for ${meta.platformLabel}.`).slice(0, 360);

  // Release year: check release field first, then description text
  let releaseYear = meta.defaultYear;
  const yearFieldMatch =
    /(?:release\s*(?:date|year)|first\s*release)[\s\S]{0,120}?\b(19[7-9]\d|20[0-2]\d)\b/i.exec(html) ??
    /\b(19[7-9]\d|20[0-2]\d)\b/.exec(description);
  if (yearFieldMatch) {
    const parsedYear = Number(yearFieldMatch[1]);
    if (parsedYear >= 1975 && parsedYear <= 2030) releaseYear = parsedYear;
  }

  // Genres from field--name-field-genres
  const genres: string[] = [];
  const genreBlocks = extractDivBlocksByClass(html, 'field--name-field-genres');
  for (const gb of genreBlocks) {
    const links = [...gb.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)];
    for (const lm of links) {
      const g = stripHtmlTags(lm[1]);
      if (g && !genres.includes(g)) genres.push(g);
    }
    if (genres.length === 0) {
      const txt = stripHtmlTags(gb).replace(/^Genres?\s*:?\s*/i, '').trim();
      if (txt) genres.push(txt);
    }
  }

  // Detect engine (EmulatorJS vs js-dos)
  const ejsCoreRaw = matchJsStringVar(html, 'EJS_core');
  const ejsGameUrlRaw = matchJsStringVar(html, 'EJS_gameUrl');
  const ejsBiosUrlRaw = matchJsStringVar(html, 'EJS_biosUrl');
  const ejsPathToDataRaw = matchJsStringVar(html, 'EJS_pathtodata');
  const ejsBgRaw = matchJsStringVar(html, 'EJS_backgroundImage');

  // js-dos detection: Dos(document.getElementById(...), { url: "/sites/default/files/...jsdos", backend: "...", background: "..." })
  const dosBlockMatch = /Dos\s*\([\s\S]{0,1200}?\)\s*;?/i.exec(html);
  const dosBlock = dosBlockMatch?.[0] ?? '';
  const dosUrlMatch =
    /\burl\s*:\s*["']([^"']+\.jsdos(?:\?[^"']*)?)["']/i.exec(dosBlock) ??
    /["'](\/sites\/default\/files\/[^"']+\.jsdos(?:\?[^"']*)?)["']/i.exec(html);
  const dosBackendMatch = /\bbackend\s*:\s*["']([a-zA-Z0-9_-]+)["']/i.exec(dosBlock);
  const dosBgMatch = /\bbackground\s*:\s*["']([^"']+)["']/i.exec(dosBlock);
  const dosScriptMatch = /<script\b[^>]*\bsrc=["'](https:\/\/[^"']*js-dos\.com\/[^"']*\/)js-dos\.js["']/i.exec(html);

  let engine: 'emulatorjs' | 'js-dos';
  let ejsCore: string | undefined;
  let ejsGameUrl: string | undefined;
  let ejsBiosUrl: string | null = null;
  let ejsPathToData: string | null = null;
  let jsDosUrl: string | undefined;
  let jsDosBackend: string | undefined;
  let jsDosCdnBase: string | undefined;

  if (ejsGameUrlRaw) {
    engine = 'emulatorjs';
    ejsCore = (ejsCoreRaw || meta.defaultCore).replace(/[^a-zA-Z0-9_-]/g, '') || meta.defaultCore;
    ejsGameUrl = validateSiteAssetPath(ejsGameUrlRaw, { allowQueryItokOnly: false }).normalizedPath;
    if (ejsBiosUrlRaw) {
      try {
        ejsBiosUrl = validateSiteAssetPath(ejsBiosUrlRaw, { allowQueryItokOnly: false }).normalizedPath;
      } catch {
        ejsBiosUrl = null;
      }
    }
    ejsPathToData = ejsPathToDataRaw || '/sites/default/files/emu/data/';
  } else if (dosUrlMatch?.[1]) {
    engine = 'js-dos';
    jsDosUrl = validateSiteAssetPath(dosUrlMatch[1], { allowQueryItokOnly: false }).normalizedPath;
    jsDosBackend = dosBackendMatch?.[1] || 'dosboxX';
    jsDosCdnBase = dosScriptMatch?.[1] || EMUBROWSER_JSDOS_CDN_BASE;
  } else {
    throw new Error(`Could not detect EmulatorJS or js-dos game payload on ${pagePath}`);
  }

  // Cover path priority: field--name-field-cover large IGDB cover -> EJS_backgroundImage / js-dos background -> article large cover -> fallback
  const coverCandidates: string[] = [];
  const coverBlocks = extractDivBlocksByClass(html, 'field--name-field-cover');
  for (const cb of coverBlocks) {
    const imgMatch = /<img\b[^>]*\bsrc=["']([^"']+)["']/i.exec(cb);
    if (imgMatch?.[1]) coverCandidates.push(imgMatch[1]);
  }
  if (ejsBgRaw) coverCandidates.push(ejsBgRaw);
  if (dosBgMatch?.[1]) coverCandidates.push(dosBgMatch[1]);
  const largeCoverMatch = /["'](\/sites\/default\/files\/styles\/large\/public\/igdb\/covers\/[^"']+)["']/i.exec(html);
  if (largeCoverMatch?.[1]) coverCandidates.push(largeCoverMatch[1]);
  if (fallbackCoverPath) coverCandidates.push(fallbackCoverPath);

  let coverPath: string | null = null;
  for (const cand of coverCandidates) {
    try {
      coverPath = validateSiteAssetPath(cand, { requireImageExt: true }).normalizedPath;
      break;
    } catch {
      // try next cover candidate
    }
  }

  // Extract up to 4 unique IGDB screenshots (/igdb/screenshots/...)
  const screenshotPaths: string[] = [];
  const seenShotBasenames = new Set<string>();
  const shotRe = /["'](\/sites\/default\/files\/[^"']*\/igdb\/screenshots\/[^"']+)["']/gi;
  let shotMatch: RegExpExecArray | null;
  while ((shotMatch = shotRe.exec(html)) !== null && screenshotPaths.length < 4) {
    try {
      const validated = validateSiteAssetPath(shotMatch[1], { requireImageExt: true });
      const baseKey = path.basename(validated.pathname).toLowerCase();
      if (seenShotBasenames.has(baseKey)) continue;
      seenShotBasenames.add(baseKey);
      screenshotPaths.push(validated.normalizedPath);
    } catch {
      // skip invalid image path
    }
  }

  return {
    pagePath,
    consoleId,
    rawSlug,
    title,
    description,
    releaseYear,
    genres,
    coverPath,
    screenshotPaths,
    engine,
    ...(ejsCore ? { ejsCore } : {}),
    ...(ejsGameUrl ? { ejsGameUrl } : {}),
    ...(ejsBiosUrl !== null ? { ejsBiosUrl } : {}),
    ...(ejsPathToData ? { ejsPathToData } : {}),
    ...(jsDosUrl ? { jsDosUrl } : {}),
    ...(jsDosBackend ? { jsDosBackend } : {}),
    ...(jsDosCdnBase ? { jsDosCdnBase } : {}),
  };
}

function escapeHtmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonInline(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

/**
 * Generates a 100% ad-free, 8BitDo/USB gamepad-ready, theme-aware, XploreOS-SDK-bridged
 * EmulatorJS HTML5 wrapper that scopes saves per active child profile.
 */
export function buildEmulatorJsIndexHtml(opts: {
  slug: string;
  title: string;
  ejsCore: string;
  romFilename: string;
  biosFilename?: string | null;
  coverFilename?: string | null;
}): string {
  const safeTitle = escapeHtmlAttr(opts.title);
  const biosLine = opts.biosFilename
    ? `        window.EJS_biosUrl = ${safeJsonInline(`./${opts.biosFilename}`)};\n`
    : '';
  const bgLine = opts.coverFilename
    ? `        window.EJS_backgroundImage = ${safeJsonInline(`./${opts.coverFilename}`)};\n`
    : '';
  const isHeavy3dCore = ['psx', 'n64', 'nds', 'segaSaturn'].includes(opts.ejsCore);
  const psxDefaultOptionsLine =
    opts.ejsCore === 'psx'
      ? `        window.EJS_defaultOptions = {\n          pcsx_rearmed_frameskip_type: 'auto',\n          pcsx_rearmed_frameskip_threshold: '33',\n          pcsx_rearmed_spu_interpolation: 'off',\n          pcsx_rearmed_spu_reverb: 'disabled',\n          pcsx_rearmed_dithering: 'disabled',\n          pcsx_rearmed_cd_readahead: '16',\n        };\n`
      : '';
  const dprCapSnippet = isHeavy3dCore
    ? `      // Cap 3D WebGL emulator canvas DPR to 1x so 2x Retina displays don't 4x fillrate overhead
      try {
        if ((window.devicePixelRatio || 1) > 1) {
          Object.defineProperty(window, 'devicePixelRatio', { get: () => 1, configurable: true });
        }
      } catch {}\n`
    : '';

  return `<!doctype html>
<!-- xploreos-emu-v2 -->
<html lang="en" data-visual-theme="obsidian">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>${safeTitle}</title>
  <style>
    :root {
      --xplore-bg: #0e1117;
      --xplore-accent: #f59e0b;
    }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: var(--xplore-bg);
      color: #f3f4f6;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    #game {
      width: 100%;
      height: 100%;
      display: block;
      outline: none;
    }
  </style>
</head>
<body>
  <div id="game" tabindex="0"></div>
  <script>
    (function () {
      const APP_SLUG = ${safeJsonInline(opts.slug)};
      const APP_TITLE = ${safeJsonInline(opts.title)};
      const EJS_CORE = ${safeJsonInline(opts.ejsCore)};
      const ROM_FILE = ${safeJsonInline(`./${opts.romFilename}`)};
${dprCapSnippet}

      function hashProfileGameId(profileId, slug) {
        const key = String(profileId || 'default') + ':' + String(slug || 'game');
        let h = 2166136261;
        for (let i = 0; i < key.length; i += 1) {
          h ^= key.charCodeAt(i);
          h = Math.imul(h, 16777619);
        }
        return ((h >>> 0) % 2147483640) + 1;
      }

      function applyAudio(audio) {
        if (!audio || typeof audio !== 'object') return;
        const muted = Boolean(audio.muted) || Number(audio.volumePercent) === 0;
        const vol = muted ? 0 : Math.max(0, Math.min(1, Number(audio.volumePercent ?? 100) / 100));
        try {
          if (window.EJS_emulator && typeof window.EJS_emulator.setVolume === 'function') {
            window.EJS_emulator.setVolume(vol);
          }
        } catch {}
      }

      function applyTheme(payload) {
        if (!payload || typeof payload !== 'object') return;
        if (payload.visualTheme) document.documentElement.dataset.visualTheme = String(payload.visualTheme);
        const accent = payload.tokens && payload.tokens.color && payload.tokens.color.gold;
        if (typeof accent === 'string' && accent) {
          document.documentElement.style.setProperty('--xplore-accent', accent);
        }
      }

      function focusEmulator() {
        try {
          window.focus();
          const target = document.querySelector('#game canvas') || document.getElementById('game');
          if (target && typeof target.focus === 'function') target.focus();
        } catch {}
      }

      // Lightweight XploreOS SDK postMessage bridge (avoids synthetic gamepad->key duplication with EmulatorJS native Gamepad API)
      function requestShellContext() {
        if (window.parent === window) return Promise.resolve(null);
        return new Promise((resolve) => {
          const requestId = 'emu-ctx-' + Date.now();
          let done = false;
          const finish = (ctx) => {
            if (done) return;
            done = true;
            window.removeEventListener('message', onMsg);
            resolve(ctx || null);
          };
          const timer = window.setTimeout(() => finish(null), 350);
          function onMsg(ev) {
            const data = ev && ev.data;
            if (!data || typeof data !== 'object') return;
            if (data.type === 'XPLOREOS_CONTEXT' && (!data.requestId || data.requestId === requestId)) {
              window.clearTimeout(timer);
              finish(data.context || null);
            }
          }
          window.addEventListener('message', onMsg);
          try {
            window.parent.postMessage({ type: 'XPLOREOS_READY', requestId }, '*');
          } catch {
            window.clearTimeout(timer);
            finish(null);
          }
        });
      }

      window.addEventListener('message', (ev) => {
        const data = ev && ev.data;
        if (!data || typeof data !== 'object') return;
        if (data.type === 'XPLOREOS_THEME') applyTheme(data);
        else if (data.type === 'XPLOREOS_AUDIO') applyAudio(data.audio);
        else if (data.type === 'XPLOREOS_FLUSH') {
          try {
            window.parent.postMessage({ type: 'XPLOREOS_FLUSHED', requestId: data.requestId, result: null }, '*');
          } catch {}
        }
      });

      window.addEventListener('load', focusEmulator);
      window.addEventListener('pointerdown', focusEmulator);

      requestShellContext().then((ctx) => {
        if (ctx) {
          applyTheme(ctx);
          if (ctx.audio) applyAudio(ctx.audio);
        }
        const params = new URLSearchParams(window.location.search);
        const profileId =
          params.get('profileId') ||
          (ctx && (ctx.profileId || ctx.id || ctx.displayName)) ||
          'default';

        window.EJS_player = '#game';
        window.EJS_core = EJS_CORE;
        window.EJS_gameUrl = ROM_FILE;
${biosLine}${bgLine}        window.EJS_pathtodata = '/emubrowser-runtime/data/';
        window.EJS_startOnLoaded = true;
        window.EJS_gameName = APP_TITLE;
        window.EJS_color = '#f59e0b';
        window.EJS_gameID = hashProfileGameId(profileId, APP_SLUG);
        window.EJS_threads = false;
        window.EJS_noAutoFocus = false;
${psxDefaultOptionsLine}        window.EJS_Buttons = {
          playPause: true,
          restart: true,
          mute: true,
          settings: true,
          fullscreen: true,
          saveState: true,
          loadState: true,
          screenRecord: false,
          gamepad: true,
          cheat: false,
          volume: true,
          saveSavFiles: true,
          loadSavFiles: true,
          quickSave: true,
          quickLoad: true,
          screenshot: true,
          cacheManager: false,
        };
        window.EJS_ready = function () {
          focusEmulator();
          if (ctx && ctx.audio) applyAudio(ctx.audio);
        };
        window.EJS_onGameStart = function () {
          focusEmulator();
        };

        const loader = document.createElement('script');
        loader.src = '/emubrowser-runtime/data/loader.js';
        loader.async = false;
        document.body.appendChild(loader);
      });
    })();
  </script>
</body>
</html>
`;
}

/**
 * Generates a 100% ad-free, air-gapped js-dos v8 HTML5 wrapper serving all assets
 * from `/emubrowser-runtime/js-dos/` and mounting `./game.jsdos` fullscreen.
 */
export function buildJsDosIndexHtml(opts: {
  slug: string;
  title: string;
  bundleFilename: string;
  backend?: string;
  coverFilename?: string | null;
}): string {
  const safeTitle = escapeHtmlAttr(opts.title);
  const backend = opts.backend || 'dosboxX';
  const bgProp = opts.coverFilename ? `          background: ${safeJsonInline(`./${opts.coverFilename}`)},\n` : '';

  return `<!doctype html>
<html lang="en" data-visual-theme="obsidian">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>${safeTitle}</title>
  <link rel="stylesheet" href="/emubrowser-runtime/js-dos/js-dos.css" />
  <style>
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #0e1117;
      color: #f3f4f6;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    #dos {
      width: 100%;
      height: 100%;
      outline: none;
    }
  </style>
</head>
<body>
  <div id="dos" tabindex="0"></div>
  <script src="/emubrowser-runtime/js-dos/js-dos.js"></script>
  <script>
    (function () {
      const APP_SLUG = ${safeJsonInline(opts.slug)};
      const BUNDLE_URL = ${safeJsonInline(`./${opts.bundleFilename}`)};
      const BACKEND = ${safeJsonInline(backend)};

      function focusDos() {
        try {
          window.focus();
          const target = document.querySelector('#dos canvas') || document.getElementById('dos');
          if (target && typeof target.focus === 'function') target.focus();
        } catch {}
      }

      function requestShellContext() {
        if (window.parent === window) return Promise.resolve(null);
        return new Promise((resolve) => {
          const requestId = 'dos-ctx-' + Date.now();
          let done = false;
          const finish = (ctx) => {
            if (done) return;
            done = true;
            window.removeEventListener('message', onMsg);
            resolve(ctx || null);
          };
          const timer = window.setTimeout(() => finish(null), 350);
          function onMsg(ev) {
            const data = ev && ev.data;
            if (!data || typeof data !== 'object') return;
            if (data.type === 'XPLOREOS_CONTEXT' && (!data.requestId || data.requestId === requestId)) {
              window.clearTimeout(timer);
              finish(data.context || null);
            }
          }
          window.addEventListener('message', onMsg);
          try {
            window.parent.postMessage({ type: 'XPLOREOS_READY', requestId }, '*');
          } catch {
            window.clearTimeout(timer);
            finish(null);
          }
        });
      }

      window.addEventListener('message', (ev) => {
        const data = ev && ev.data;
        if (!data || typeof data !== 'object') return;
        if (data.type === 'XPLOREOS_THEME' && data.visualTheme) {
          document.documentElement.dataset.visualTheme = String(data.visualTheme);
        } else if (data.type === 'XPLOREOS_FLUSH') {
          try {
            window.parent.postMessage({ type: 'XPLOREOS_FLUSHED', requestId: data.requestId, result: null }, '*');
          } catch {}
        }
      });

      window.addEventListener('load', focusDos);
      window.addEventListener('pointerdown', focusDos);

      requestShellContext().then((ctx) => {
        if (ctx && ctx.visualTheme) {
          document.documentElement.dataset.visualTheme = String(ctx.visualTheme);
        }
        const params = new URLSearchParams(window.location.search);
        const profileId =
          params.get('profileId') ||
          (ctx && (ctx.profileId || ctx.id || ctx.displayName)) ||
          'default';

        const el = document.getElementById('dos');
        if (typeof window.Dos === 'function' && el) {
          window.Dos(el, {
            url: BUNDLE_URL,
            pathPrefix: '/emubrowser-runtime/js-dos/emulators/',
            backend: BACKEND,
            autoStart: true,
            kiosk: true,
            theme: 'dark',
            noCloud: true,
            noNetworking: true,
            quickSave: true,
            room: 'xploreos-' + profileId + '-' + APP_SLUG,
${bgProp}          });
          window.setTimeout(focusDos, 400);
        }
      });
    })();
  </script>
</body>
</html>
`;
}

export interface ValidatedRuntimePath {
  prefix: 'data' | 'js-dos';
  relPath: string;
  cacheRelPath: string;
  upstreamUrl: string;
  fallbackUpstreamUrls: string[];
  contentType: string;
}

export function validateRuntimeAssetPath(
  rawWildcard: string,
  opts?: { emubrowserOrigin?: string; ejsCdnBase?: string; ejsStableCdnBase?: string; jsDosCdnBase?: string }
): ValidatedRuntimePath {
  if (typeof rawWildcard !== 'string') {
    throw new Error('Runtime asset path must be a string');
  }
  const clean = rawWildcard.replace(/^\/+/, '');
  if (
    !clean ||
    clean.length > 300 ||
    clean.includes('\\') ||
    clean.includes('\0') ||
    clean.includes('?') ||
    clean.includes('#') ||
    clean.includes(':') ||
    clean.includes('..')
  ) {
    throw new Error('Invalid runtime asset path');
  }

  let decoded = clean;
  try {
    decoded = decodeURIComponent(clean);
  } catch {
    throw new Error('Malformed encoding in runtime asset path');
  }
  if (
    decoded.includes('..') ||
    decoded.includes('\\') ||
    decoded.includes('\0') ||
    decoded.includes('?') ||
    decoded.includes('#') ||
    decoded.includes(':')
  ) {
    throw new Error('Unsafe runtime asset path');
  }

  const parts = decoded.split('/');
  if (parts.length < 2) {
    throw new Error('Runtime asset path must include prefix and filename');
  }
  const prefix = parts[0];
  if (prefix !== 'data' && prefix !== 'js-dos') {
    throw new Error(`Disallowed runtime prefix "${prefix}"`);
  }
  const relSegments = parts.slice(1);
  for (const seg of relSegments) {
    if (!seg || seg === '.' || seg === '..' || seg.startsWith('.') || !/^[a-zA-Z0-9._-]+$/.test(seg)) {
      throw new Error(`Unsafe runtime asset segment "${seg}"`);
    }
  }

  const relPath = relSegments.join('/');
  const ext = path.extname(relPath).toLowerCase();
  const contentType = RUNTIME_MIME_BY_EXT[ext] ?? 'application/octet-stream';
  const origin = (opts?.emubrowserOrigin ?? EMUBROWSER_ORIGIN).replace(/\/+$/, '');
  const ejsCdnBase = (opts?.ejsCdnBase ?? EMUBROWSER_EJS_CDN_BASE).replace(/\/+$/, '');
  const ejsStableCdnBase = (opts?.ejsStableCdnBase ?? EMUBROWSER_EJS_STABLE_CDN_BASE).replace(/\/+$/, '');
  const jsDosBase = (opts?.jsDosCdnBase ?? EMUBROWSER_JSDOS_CDN_BASE).replace(/\/+$/, '');

  const upstreamUrl =
    prefix === 'data'
      ? `${origin}/sites/default/files/emu/data/${relPath}`
      : `${jsDosBase}/${relPath}`;

  // emubrowser.com hosts loader.js/emulator.min.js (v4.2.1) without cores/*; fall back to
  // official EmulatorJS CDN so air-gapped UID kid loads cores strictly via 127.0.0.1:4000.
  const fallbackUpstreamUrls =
    prefix === 'data'
      ? [`${ejsCdnBase}/${relPath}`, `${ejsStableCdnBase}/${relPath}`].filter((u, idx, arr) => u !== upstreamUrl && arr.indexOf(u) === idx)
      : [];

  return {
    prefix,
    relPath,
    cacheRelPath: `${prefix}/${relPath}`,
    upstreamUrl,
    fallbackUpstreamUrls,
    contentType,
  };
}

interface PersistedCatalogFile {
  version: 1;
  fetchedAt: string;
  items: ParsedCatalogEntry[];
}

interface InstalledAppMetaFile {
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

export class EmuBrowserService {
  private readonly dataDir: string;
  private readonly appsRoot: string;
  private readonly catalogFile: string;
  private readonly coversDir: string;
  private readonly runtimeDir: string;
  private readonly kidPort: number;
  private readonly origin: string;
  private readonly jsDosCdnBase: string;
  private readonly fetchImpl: typeof fetch;
  private readonly deps: EmuBrowserServiceDeps;

  private memoryCatalog: PersistedCatalogFile | null = null;
  private refreshInFlight: Promise<{ catalog: PersistedCatalogFile; stale: boolean; error?: string }> | null = null;

  constructor(deps: EmuBrowserServiceDeps) {
    this.deps = deps;
    this.dataDir = path.resolve(deps.dataDir);
    this.appsRoot = path.resolve(deps.appsRoot);
    this.catalogFile = path.join(this.dataDir, 'emubrowser-catalog.json');
    this.coversDir = path.join(this.dataDir, 'emubrowser-covers');
    this.runtimeDir = path.join(this.dataDir, 'emubrowser-runtime');
    this.kidPort = deps.kidPort ?? 4000;
    this.origin = (deps.origin ?? EMUBROWSER_ORIGIN).replace(/\/+$/, '');
    this.jsDosCdnBase = (deps.jsDosCdnBase ?? EMUBROWSER_JSDOS_CDN_BASE).replace(/\/+$/, '') + '/';
    this.fetchImpl = deps.fetchImpl ?? globalThis.fetch;
  }

  private log(level: 'info' | 'warn' | 'error', message: string): void {
    this.deps.recordLog?.('emubrowser', level, message);
  }

  private async fetchWithTimeout(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<Response> {
    return this.fetchImpl(url, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent': EMUBROWSER_USER_AGENT,
        Accept: '*/*',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
  }

  private async loadCatalogFromDisk(): Promise<PersistedCatalogFile | null> {
    if (!existsSync(this.catalogFile)) return null;
    try {
      const raw = await fs.readFile(this.catalogFile, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedCatalogFile>;
      if (parsed && Array.isArray(parsed.items) && typeof parsed.fetchedAt === 'string') {
        return {
          version: 1,
          fetchedAt: parsed.fetchedAt,
          items: parsed.items as ParsedCatalogEntry[],
        };
      }
    } catch {
      // Ignore corrupt cache file and re-crawl
    }
    return null;
  }

  private async saveCatalogToDisk(catalog: PersistedCatalogFile): Promise<void> {
    await fs.mkdir(this.dataDir, { recursive: true });
    const tmp = `${this.catalogFile}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(catalog), 'utf8');
    await fs.rename(tmp, this.catalogFile);
  }

  private async crawlAllConsoles(): Promise<{ items: ParsedCatalogEntry[]; failedConsoles: string[] }> {
    const queue = [...EMUBROWSER_CONSOLES];
    const perConsoleItems = new Map<EmuBrowserConsoleId, ParsedCatalogEntry[]>();
    const failedConsoles: string[] = [];

    const worker = async () => {
      while (queue.length > 0) {
        const consoleMeta = queue.shift();
        if (!consoleMeta) break;
        try {
          const res = await this.fetchWithTimeout(`${this.origin}/games/${consoleMeta.id}`, FETCH_TIMEOUT_MS);
          if (!res.ok) {
            failedConsoles.push(`${consoleMeta.id}:HTTP_${res.status}`);
            continue;
          }
          const html = await res.text();
          const parsed = parseConsoleCatalogHtml(html, consoleMeta.id);
          perConsoleItems.set(consoleMeta.id, parsed);
        } catch (err) {
          failedConsoles.push(
            `${consoleMeta.id}:${err instanceof Error ? err.message.slice(0, 60) : 'fetch_error'}`
          );
        }
      }
    };

    const workers = Array.from({ length: Math.min(CRAWL_CONCURRENCY, EMUBROWSER_CONSOLES.length) }, () => worker());
    await Promise.all(workers);

    // Flatten in canonical console order and deduplicate by pagePath
    const seen = new Set<string>();
    const combined: ParsedCatalogEntry[] = [];
    for (const meta of EMUBROWSER_CONSOLES) {
      const list = perConsoleItems.get(meta.id) ?? [];
      for (const item of list) {
        const key = item.pagePath.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        combined.push(item);
      }
    }

    return { items: combined, failedConsoles };
  }

  private async ensureCatalogLoaded(
    forceRefresh = false
  ): Promise<{ catalog: PersistedCatalogFile | null; stale: boolean; error?: string }> {
    if (!this.memoryCatalog) {
      this.memoryCatalog = await this.loadCatalogFromDisk();
    }

    const now = Date.now();
    const cachedMs = this.memoryCatalog?.fetchedAt ? Date.parse(this.memoryCatalog.fetchedAt) : 0;
    const isFresh = Boolean(
      this.memoryCatalog &&
        this.memoryCatalog.items.length > 0 &&
        Number.isFinite(cachedMs) &&
        now - cachedMs < CATALOG_TTL_MS
    );

    if (isFresh && !forceRefresh) {
      return { catalog: this.memoryCatalog, stale: false };
    }

    if (!this.refreshInFlight) {
      this.refreshInFlight = (async (): Promise<{ catalog: PersistedCatalogFile; stale: boolean; error?: string }> => {
        const { items, failedConsoles } = await this.crawlAllConsoles();
        if (items.length > 0) {
          const next: PersistedCatalogFile = {
            version: 1,
            fetchedAt: new Date().toISOString(),
            items,
          };
          this.memoryCatalog = next;
          await this.saveCatalogToDisk(next).catch((err) => {
            this.log('warn', `Failed to persist EmuBrowser catalog cache: ${err instanceof Error ? err.message : String(err)}`);
          });
          const partialWarning =
            failedConsoles.length > 0
              ? `Partially indexed (${failedConsoles.length} console page${failedConsoles.length === 1 ? '' : 's'} unavailable)`
              : undefined;
          return { catalog: next, stale: failedConsoles.length > 0, error: partialWarning };
        }

        const errMsg =
          failedConsoles.length > 0
            ? `EmuBrowser catalog offline or unreachable (${failedConsoles.slice(0, 3).join(', ')})`
            : 'EmuBrowser returned no games';
        if (this.memoryCatalog) {
          return { catalog: this.memoryCatalog, stale: true, error: errMsg };
        }
        return {
          catalog: { version: 1 as const, fetchedAt: '', items: [] },
          stale: true,
          error: errMsg,
        };
      })().finally(() => {
        this.refreshInFlight = null;
      });
    }

    return await this.refreshInFlight;
  }

  private isNativePsxAvailable(): boolean {
    return this.deps.isNativePsxAvailable ? this.deps.isNativePsxAvailable() : isNativePsxRunnerAvailable();
  }

  private buildNativePsxPackageExtras(slug: string, title: string, platformLabel: string): {
    launchExe: 'mouse' | 'gamepad';
    featureBullets: string[];
    controlsMap: Array<{ keys: string; gamepad?: string; action: string }>;
  } {
    const mouseGame = isPsxMouseGame(slug, title);
    if (mouseGame) {
      return {
        launchExe: 'mouse',
        featureBullets: [
          `${platformLabel} classic accelerated natively at 60 FPS HD (DuckStation)`,
          'Full PlayStation Mouse support — point and click with trackpad or USB mouse',
          'Private per-explorer Memory Cards & Save States stored locally on device',
        ],
        controlsMap: [
          { keys: 'Trackpad / Mouse', action: 'Move hand cursor smoothly' },
          { keys: 'Left Click / Tap', action: 'Explore scenes & interact with objects' },
          { keys: 'Right Click / Two-Finger Tap', action: 'Game options / zip mode' },
          { keys: 'Esc', action: 'Pause menu & release mouse cursor' },
          { keys: 'F12', action: 'Return to XploreOS Desktop' },
        ],
      };
    }
    return {
      launchExe: 'gamepad',
      featureBullets: [
        `${platformLabel} classic accelerated natively at 60 FPS HD (DuckStation)`,
        'Full keyboard & USB/8BitDo gamepad support with hardware OpenGL scaling',
        'Private per-explorer Memory Cards & Save States stored locally on device',
      ],
      controlsMap: [
        { keys: 'Arrow Keys / WASD', gamepad: 'D-Pad / Left Stick', action: 'Move' },
        { keys: 'K or Z', gamepad: 'A / Cross', action: 'Confirm / Jump / Action' },
        { keys: 'L or X', gamepad: 'B / Circle', action: 'Cancel / Back' },
        { keys: 'J / I', gamepad: 'X / Y', action: 'Square / Triangle' },
        { keys: 'Enter / Esc / F12', gamepad: 'Start', action: 'Start / Pause / Home' },
      ],
    };
  }

  private async mapInstalledByPagePathAndSlug(): Promise<{
    byPagePath: Map<string, string>;
    bySlug: Set<string>;
  }> {
    const apps = this.deps.listApps();
    const bySlug = new Set<string>(apps.map((a) => a.slug));
    const byPagePath = new Map<string, string>();

    await Promise.all(
      apps
        .filter((a) => (a.runner === 'webapp' && a.webapp?.mode === 'local-bundle') || a.runner === 'retro')
        .map(async (app) => {
          const metaPath = path.join(this.appsRoot, app.slug, 'emubrowser.json');
          if (!existsSync(metaPath)) return;
          try {
            const raw = await fs.readFile(metaPath, 'utf8');
            const parsed = JSON.parse(raw) as Partial<InstalledAppMetaFile>;
            if (typeof parsed.pagePath === 'string' && parsed.pagePath) {
              byPagePath.set(parsed.pagePath.toLowerCase(), app.slug);
            }
          } catch {
            // ignore unreadable meta file
          }
        })
    );

    return { byPagePath, bySlug };
  }

  /**
   * Synchronizes already-installed EmuBrowser bundles on agent startup:
   * - Upgrades installed PS1 bundles (e.g. Myst, Spyro, Oddworld) to the native hardware-accelerated
   *   DuckStation retro runner (with PlayStationMouse enabled for mouse titles like Myst) whenever
   *   DuckStation Flatpak is installed, and falls back to the browser runner if DuckStation is absent.
   * - Refreshes legacy EmulatorJS index.html wrappers with v2 DPR/core optimizations.
   */
  async syncInstalledBundles(): Promise<{ upgradedNativePsx: string[]; refreshedHtml: string[] }> {
    const upgradedNativePsx: string[] = [];
    const refreshedHtml: string[] = [];
    if (!existsSync(this.appsRoot)) return { upgradedNativePsx, refreshedHtml };

    const nativePsxReady = this.isNativePsxAvailable() && typeof this.deps.registerRetroGame === 'function';
    const appBySlug = new Map(this.deps.listApps().map((a) => [a.slug, a]));

    let entries: string[];
    try {
      entries = await fs.readdir(this.appsRoot);
    } catch {
      return { upgradedNativePsx, refreshedHtml };
    }

    for (const dirName of entries) {
      if (dirName.startsWith('.') || dirName === '_sdk') continue;
      const appDir = path.join(this.appsRoot, dirName);
      const metaPath = path.join(appDir, 'emubrowser.json');
      if (!existsSync(metaPath)) continue;

      let meta: Partial<InstalledAppMetaFile>;
      try {
        meta = JSON.parse(await fs.readFile(metaPath, 'utf8')) as Partial<InstalledAppMetaFile>;
      } catch {
        continue;
      }
      if (meta.source !== 'emubrowser' || !meta.slug || !meta.romFile || !meta.consoleId) continue;

      const consoleMeta = CONSOLE_BY_ID.get(meta.consoleId);
      if (!consoleMeta) continue;
      const slug = meta.slug;
      const title = meta.title || humanizeSlug(slug);
      const existing = appBySlug.get(slug);
      if (!existing) continue;

      // Refresh legacy EmulatorJS index.html wrapper in-place with v2 optimizations
      if (meta.engine === 'emulatorjs') {
        const indexPath = path.join(appDir, 'index.html');
        try {
          const curHtml = existsSync(indexPath) ? await fs.readFile(indexPath, 'utf8') : '';
          if (!curHtml.includes('xploreos-emu-v2')) {
            const files = await fs.readdir(appDir);
            const biosFilename = files.find((f) => /^bios\.[a-z0-9]+$/i.test(f)) ?? null;
            const coverFilename = files.find((f) => /^cover\.[a-z0-9]+$/i.test(f)) ?? null;
            const nextHtml = buildEmulatorJsIndexHtml({
              slug,
              title,
              ejsCore: consoleMeta.defaultCore,
              romFilename: meta.romFile,
              biosFilename,
              coverFilename,
            });
            await fs.writeFile(indexPath, nextHtml, 'utf8');
            refreshedHtml.push(slug);
          }
        } catch {
          // Best-effort wrapper refresh
        }
      }

      // Upgrade/sync PlayStation 1 titles to native DuckStation runner when available
      if (meta.consoleId === 'psx') {
        const mediaPath = path.join(appDir, meta.romFile);
        if (!existsSync(mediaPath)) continue;

        if (nativePsxReady && this.deps.registerRetroGame) {
          const extras = this.buildNativePsxPackageExtras(slug, title, consoleMeta.platformLabel);
          const alreadyUpgraded =
            existing.runner === 'retro' &&
            existing.retro?.engine === 'psx' &&
            existing.retro.mediaPath === mediaPath &&
            existing.retro.launchExe === extras.launchExe;
          if (!alreadyUpgraded) {
            this.deps.registerRetroGame({
              slug,
              title: existing.title || title,
              subtitle: existing.subtitle,
              economyTier: existing.economyTier,
              engine: 'psx',
              mediaPath,
              launchExe: extras.launchExe,
              iconUrl: existing.iconUrl,
              platform: 'psx',
              earnCoinsPer15Min: existing.earnCoinsPer15Min,
              dailyEarnCap: existing.dailyEarnCap,
              unlockCostCoins: existing.unlockCostCoins,
              sessionBlockMinutes: existing.sessionBlockMinutes,
              packageSpec: {
                ...(existing.packageSpec ?? {}),
                featureBullets: extras.featureBullets,
                controlsMap: extras.controlsMap,
              },
            });
            upgradedNativePsx.push(slug);
            this.log(
              'info',
              `Upgraded PS1 game "${title}" (${slug}) to native hardware-accelerated DuckStation (input=${extras.launchExe})`
            );
          }
        } else if (!nativePsxReady && existing.runner === 'retro' && existing.retro?.engine === 'psx') {
          await this.deps.upsertWebApp({
            slug,
            title: existing.title || title,
            subtitle: existing.subtitle,
            economyTier: existing.economyTier,
            mode: 'local-bundle',
            entryUrl: `http://127.0.0.1:${this.kidPort}/apps/${slug}/index.html`,
            allowedDomains: [],
            iconUrl: existing.iconUrl,
            platform: 'psx',
            earnCoinsPer15Min: existing.earnCoinsPer15Min,
            dailyEarnCap: existing.dailyEarnCap,
            unlockCostCoins: existing.unlockCostCoins,
            sessionBlockMinutes: existing.sessionBlockMinutes,
            packageSpec: existing.packageSpec,
          });
        }
      }
    }

    if (upgradedNativePsx.length > 0) {
      this.deps.broadcastCatalogUpdated();
    }
    return { upgradedNativePsx, refreshedHtml };
  }

  async getCatalog(opts?: {
    consoleId?: string;
    q?: string;
    forceRefresh?: boolean;
  }): Promise<EmuBrowserCatalogResponse> {
    const { catalog, stale, error } = await this.ensureCatalogLoaded(Boolean(opts?.forceRefresh));
    const rawItems = catalog?.items ?? [];
    const { byPagePath, bySlug } = await this.mapInstalledByPagePathAndSlug();

    // Compute per-console counts from the full catalog
    const counts = new Map<EmuBrowserConsoleId, number>();
    for (const c of EMUBROWSER_CONSOLES) counts.set(c.id, 0);
    for (const item of rawItems) {
      counts.set(item.consoleId, (counts.get(item.consoleId) ?? 0) + 1);
    }

    const consoles: EmuBrowserConsoleSummary[] = EMUBROWSER_CONSOLES.map((c) => ({
      id: c.id,
      label: c.label,
      mediaType: c.mediaType,
      count: counts.get(c.id) ?? 0,
    }));

    const consoleFilter = opts?.consoleId && opts.consoleId !== 'all' ? normalizeConsoleId(opts.consoleId) : null;
    const qLower = (opts?.q ?? '').trim().toLowerCase();

    const filtered: EmuBrowserCatalogItem[] = [];
    for (const item of rawItems) {
      if (consoleFilter && item.consoleId !== consoleFilter) continue;
      if (qLower) {
        const matches =
          item.title.toLowerCase().includes(qLower) ||
          item.slug.toLowerCase().includes(qLower) ||
          item.consoleLabel.toLowerCase().includes(qLower) ||
          item.consoleId.toLowerCase().includes(qLower);
        if (!matches) continue;
      }
      const installedSlug =
        byPagePath.get(item.pagePath.toLowerCase()) ??
        (bySlug.has(item.slug) ? item.slug : null);
      filtered.push({
        ...item,
        installed: installedSlug !== null,
        installedSlug,
      });
    }

    return {
      consoles,
      items: filtered,
      totalCount: filtered.length,
      fetchedAt: catalog?.fetchedAt ?? '',
      stale,
      ...(error ? { error } : {}),
    };
  }

  async getCachedEmuBrowserCover(
    rawCoverPath: string
  ): Promise<{ buffer: Buffer; contentType: string; cacheHit: boolean }> {
    const validated = validateSiteAssetPath(rawCoverPath, { allowQueryItokOnly: true, requireImageExt: true });
    const ext = validated.ext || '.webp';
    const hash = crypto.createHash('sha256').update(validated.normalizedPath).digest('hex');
    const filename = `${hash}${ext}`;
    const cachePath = path.resolve(this.coversDir, filename);
    if (!cachePath.startsWith(this.coversDir + path.sep)) {
      throw new Error('Cover cache path escapes covers directory');
    }

    if (existsSync(cachePath)) {
      const buffer = await fs.readFile(cachePath);
      return {
        buffer,
        contentType: IMAGE_MIME_BY_EXT[ext] ?? 'image/webp',
        cacheHit: true,
      };
    }

    const upstreamUrl = encodeUpstreamAssetUrl(validated.normalizedPath, this.origin);
    const res = await this.fetchWithTimeout(upstreamUrl, ASSET_FETCH_TIMEOUT_MS);
    if (!res.ok) {
      throw new Error(`Failed to fetch EmuBrowser cover (HTTP ${res.status})`);
    }
    const contentTypeHeader = (res.headers.get('content-type') ?? '').toLowerCase();
    if (contentTypeHeader && !contentTypeHeader.startsWith('image/')) {
      throw new Error(`Upstream cover did not return an image (${contentTypeHeader})`);
    }

    const arrayBuf = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
      throw new Error('Upstream cover image size out of allowed bounds');
    }

    await fs.mkdir(this.coversDir, { recursive: true });
    const tmp = `${cachePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    await fs.writeFile(tmp, buffer);
    await fs.rename(tmp, cachePath);

    return {
      buffer,
      contentType: IMAGE_MIME_BY_EXT[ext] ?? (contentTypeHeader.split(';')[0] || 'image/webp'),
      cacheHit: false,
    };
  }

  async resolveRuntimeAsset(
    rawWildcard: string
  ): Promise<{ buffer: Buffer; contentType: string; cacheHit: boolean }> {
    const validated = validateRuntimeAssetPath(rawWildcard, {
      emubrowserOrigin: this.origin,
      jsDosCdnBase: this.jsDosCdnBase,
    });
    const cachePath = path.resolve(this.runtimeDir, validated.cacheRelPath);
    if (!cachePath.startsWith(this.runtimeDir + path.sep)) {
      throw new Error('Runtime cache path escapes runtime directory');
    }

    if (existsSync(cachePath)) {
      const buffer = await fs.readFile(cachePath);
      return {
        buffer,
        contentType: validated.contentType,
        cacheHit: true,
      };
    }

    const candidateUrls = [validated.upstreamUrl, ...validated.fallbackUpstreamUrls];
    let res: Response | null = null;
    let lastStatus = 0;
    let lastErr: unknown = null;
    for (const url of candidateUrls) {
      try {
        const attempt = await this.fetchWithTimeout(url, ASSET_FETCH_TIMEOUT_MS);
        if (attempt.ok) {
          res = attempt;
          break;
        }
        lastStatus = attempt.status;
      } catch (err) {
        lastErr = err;
      }
    }
    if (!res) {
      if (lastStatus > 0) {
        throw new Error(`Runtime asset unavailable (HTTP ${lastStatus})`);
      }
      throw lastErr instanceof Error ? lastErr : new Error('Runtime asset unavailable');
    }

    const contentLengthHeader = Number(res.headers.get('content-length') ?? 0);
    if (Number.isFinite(contentLengthHeader) && contentLengthHeader > MAX_RUNTIME_ASSET_BYTES) {
      throw new Error('Runtime asset exceeds maximum size cap');
    }

    const arrayBuf = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    if (buffer.length > MAX_RUNTIME_ASSET_BYTES) {
      throw new Error('Runtime asset exceeds maximum size cap');
    }

    await fs.mkdir(path.dirname(cachePath), { recursive: true });
    const tmp = `${cachePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    await fs.writeFile(tmp, buffer);
    await fs.rename(tmp, cachePath);

    return {
      buffer,
      contentType: validated.contentType,
      cacheHit: false,
    };
  }

  private async prewarmRuntime(
    engine: 'emulatorjs' | 'js-dos',
    opts?: { ejsCore?: string; jsDosBackend?: string }
  ): Promise<boolean> {
    if (engine === 'emulatorjs') {
      const requiredAssets = ['data/loader.js', 'data/emulator.min.js', 'data/emulator.min.css'];
      const optionalAssets = [
        'data/compression/extract7z.js',
        'data/compression/libunrar.js',
        'data/compression/extractzip.js',
        'data/compression/unzip.js',
      ];
      const libretroCore = opts?.ejsCore ? EJS_CORE_TO_LIBRETRO[opts.ejsCore] : undefined;
      if (libretroCore) {
        optionalAssets.push(
          `data/cores/reports/${libretroCore}.json`,
          `data/cores/${libretroCore}-wasm.data`,
          `data/cores/${libretroCore}-legacy-wasm.data`
        );
      }
      let coreOk = true;
      await Promise.all(
        requiredAssets.map(async (asset) => {
          try {
            await this.resolveRuntimeAsset(asset);
          } catch {
            coreOk = false;
          }
        })
      );
      await Promise.all(
        optionalAssets.map(async (asset) => {
          await this.resolveRuntimeAsset(asset).catch(() => {});
        })
      );
      return coreOk;
    }

    // js-dos bootstrap assets
    const requiredAssets = ['js-dos/js-dos.js', 'js-dos/js-dos.css', 'js-dos/emulators/emulators.js'];
    const optionalAssets =
      opts?.jsDosBackend === 'dosbox'
        ? ['js-dos/emulators/wdosbox.js', 'js-dos/emulators/wdosbox.wasm']
        : ['js-dos/emulators/wdosbox-x.js', 'js-dos/emulators/wdosbox-x.wasm'];
    let coreOk = true;
    await Promise.all(
      requiredAssets.map(async (asset) => {
        try {
          await this.resolveRuntimeAsset(asset);
        } catch {
          coreOk = false;
        }
      })
    );
    await Promise.all(
      optionalAssets.map(async (asset) => {
        await this.resolveRuntimeAsset(asset).catch(() => {});
      })
    );
    return coreOk;
  }

  private async streamDownloadToFile(
    upstreamUrl: string,
    destPath: string,
    maxBytes: number,
    timeoutMs: number
  ): Promise<number> {
    const res = await this.fetchWithTimeout(upstreamUrl, timeoutMs);
    if (!res.ok) {
      throw new Error(`Download failed (HTTP ${res.status}) for ${upstreamUrl}`);
    }
    const contentLength = Number(res.headers.get('content-length') ?? 0);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      throw new Error(`File exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB)`);
    }

    if (!res.body) {
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length === 0) throw new Error('Downloaded file is empty');
      if (buf.length > maxBytes) {
        throw new Error(`File exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB)`);
      }
      await fs.writeFile(destPath, buf);
      return buf.length;
    }

    const nodeStream = Readable.fromWeb(res.body as unknown as import('node:stream/web').ReadableStream);
    const out = createWriteStream(destPath);
    let totalBytes = 0;

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const fail = (err: Error) => {
        if (settled) return;
        settled = true;
        nodeStream.destroy();
        out.destroy();
        reject(err);
      };
      nodeStream.on('data', (chunk: Buffer) => {
        totalBytes += chunk.length;
        if (totalBytes > maxBytes) {
          fail(new Error(`File exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB)`));
        }
      });
      nodeStream.on('error', (err) => fail(err instanceof Error ? err : new Error(String(err))));
      out.on('error', (err) => fail(err instanceof Error ? err : new Error(String(err))));
      out.on('finish', () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      });
      nodeStream.pipe(out);
    });

    if (totalBytes === 0) {
      throw new Error('Downloaded ROM payload was empty');
    }
    return totalBytes;
  }

  private async downloadImageToFile(sitePath: string, destBasePath: string): Promise<string | null> {
    try {
      const validated = validateSiteAssetPath(sitePath, { allowQueryItokOnly: true, requireImageExt: true });
      const ext = validated.ext || '.webp';
      const upstreamUrl = encodeUpstreamAssetUrl(validated.normalizedPath, this.origin);
      const res = await this.fetchWithTimeout(upstreamUrl, ASSET_FETCH_TIMEOUT_MS);
      if (!res.ok) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length === 0 || buf.length > MAX_IMAGE_BYTES) return null;
      const destFile = `${destBasePath}${ext}`;
      await fs.writeFile(destFile, buf);
      return path.basename(destFile);
    } catch {
      return null;
    }
  }

  async installEmuBrowserGame(rawInput: EmuBrowserInstallRequest): Promise<EmuBrowserInstallResult> {
    const input = EmuBrowserInstallRequestSchema.parse(rawInput);
    const validatedPage = validatePagePath(input.pagePath);
    const consoleMeta = CONSOLE_BY_ID.get(validatedPage.consoleId)!;

    let slug = input.slugOverride
      ? sanitizeSlug(input.slugOverride, '')
      : makeCatalogSlug(validatedPage.consoleId, validatedPage.rawSlug);
    if (!slug || !SLUG_RE.test(slug)) {
      throw new Error('Invalid game slug');
    }
    if (PROTECTED_BUILTIN_SLUGS.has(slug)) {
      if (input.slugOverride) {
        throw new Error(`Slug "${slug}" is reserved for a built-in XploreOS app`);
      }
      slug = sanitizeSlug(`emu-${slug}`);
    }

    // Look up catalog cover fallback if cached
    const cachedCatalogItem = this.memoryCatalog?.items.find(
      (i) => i.pagePath.toLowerCase() === validatedPage.pagePath.toLowerCase()
    );

    const pageRes = await this.fetchWithTimeout(`${this.origin}${validatedPage.pagePath}`, FETCH_TIMEOUT_MS);
    if (!pageRes.ok) {
      throw new Error(`Could not fetch game page ${validatedPage.pagePath} (HTTP ${pageRes.status})`);
    }
    const pageHtml = await pageRes.text();
    const parsed = parseEmuBrowserGamePage(pageHtml, validatedPage.pagePath, cachedCatalogItem?.coverPath);
    const title = input.titleOverride?.trim() || parsed.title;

    await fs.mkdir(this.appsRoot, { recursive: true });
    const targetDir = path.resolve(this.appsRoot, slug);
    if (!targetDir.startsWith(this.appsRoot + path.sep)) {
      throw new Error('Target app directory escapes APPS_ROOT');
    }

    const stagingDir = path.resolve(this.appsRoot, `.tmp-${slug}-${crypto.randomBytes(6).toString('hex')}`);
    await fs.mkdir(stagingDir, { recursive: true });

    try {
      // 1. Download ROM or .jsdos bundle
      const payloadSitePath = parsed.engine === 'emulatorjs' ? parsed.ejsGameUrl! : parsed.jsDosUrl!;
      const payloadValidated = validateSiteAssetPath(payloadSitePath, { allowQueryItokOnly: false });
      const rawExt = payloadValidated.ext;
      const romExt = ALLOWED_ROM_EXTS.has(rawExt)
        ? rawExt
        : parsed.engine === 'js-dos'
          ? '.jsdos'
          : '.zip';
      const romFilename = `game${romExt}`;
      const romUpstreamUrl = encodeUpstreamAssetUrl(payloadValidated.normalizedPath, this.origin);
      const romBytes = await this.streamDownloadToFile(
        romUpstreamUrl,
        path.join(stagingDir, romFilename),
        MAX_ROM_BYTES,
        ROM_DOWNLOAD_TIMEOUT_MS
      );

      // 2. Download optional BIOS
      let biosFilename: string | null = null;
      if (parsed.engine === 'emulatorjs' && parsed.ejsBiosUrl) {
        const biosValidated = validateSiteAssetPath(parsed.ejsBiosUrl, { allowQueryItokOnly: false });
        const biosExt = biosValidated.ext && /^[a-z0-9.]{2,8}$/i.test(biosValidated.ext) ? biosValidated.ext : '.bin';
        biosFilename = `bios${biosExt}`;
        const biosUpstreamUrl = encodeUpstreamAssetUrl(biosValidated.normalizedPath, this.origin);
        await this.streamDownloadToFile(
          biosUpstreamUrl,
          path.join(stagingDir, biosFilename),
          MAX_BIOS_BYTES,
          ASSET_FETCH_TIMEOUT_MS
        );
      }

      // 3. Download cover & up to 4 screenshots
      let coverFilename: string | null = null;
      if (parsed.coverPath) {
        coverFilename = await this.downloadImageToFile(parsed.coverPath, path.join(stagingDir, 'cover'));
      }
      if (!coverFilename && cachedCatalogItem?.coverPath && cachedCatalogItem.coverPath !== parsed.coverPath) {
        coverFilename = await this.downloadImageToFile(cachedCatalogItem.coverPath, path.join(stagingDir, 'cover'));
      }

      const shotFilenames: string[] = [];
      const shotResults = await Promise.all(
        parsed.screenshotPaths
          .slice(0, 4)
          .map((shotPath, idx) => this.downloadImageToFile(shotPath, path.join(stagingDir, `shot-${idx}`)))
      );
      for (const fname of shotResults) {
        if (fname) shotFilenames.push(fname);
      }

      // 4. Generate 100% ad-free offline index.html
      const indexHtml =
        parsed.engine === 'emulatorjs'
          ? buildEmulatorJsIndexHtml({
              slug,
              title,
              ejsCore: parsed.ejsCore ?? consoleMeta.defaultCore,
              romFilename,
              biosFilename,
              coverFilename,
            })
          : buildJsDosIndexHtml({
              slug,
              title,
              bundleFilename: romFilename,
              backend: parsed.jsDosBackend,
              coverFilename,
            });
      await fs.writeFile(path.join(stagingDir, 'index.html'), indexHtml, 'utf8');

      // 5. Write EmuBrowser installation metadata
      const installMeta: InstalledAppMetaFile = {
        source: 'emubrowser',
        pagePath: parsed.pagePath,
        consoleId: parsed.consoleId,
        slug,
        title,
        engine: parsed.engine,
        romFile: romFilename,
        romBytes,
        installedAt: new Date().toISOString(),
      };
      await fs.writeFile(path.join(stagingDir, 'emubrowser.json'), JSON.stringify(installMeta, null, 2), 'utf8');

      // 6. Atomic swap into <APPS_ROOT>/<slug>
      await fs.rm(targetDir, { recursive: true, force: true });
      await fs.rename(stagingDir, targetDir);

      // 7. Best-effort pre-warm runtime + libretro core files into <DATA_DIR>/emubrowser-runtime/
      const runtimePrewarmed = await this.prewarmRuntime(parsed.engine, {
        ejsCore: parsed.ejsCore ?? consoleMeta.defaultCore,
        jsDosBackend: parsed.jsDosBackend,
      }).catch(() => false);

      // 8. Register app: use native DuckStation retro runner for PS1 when available, else local-bundle webapp
      const economyTier = input.economyTier ?? 'play';
      const coverUrl = coverFilename ? `/apps/${slug}/${coverFilename}` : '/assets/icon-launchpad.jpg';
      const backScreenshots =
        shotFilenames.length > 0 ? shotFilenames.map((f) => `/apps/${slug}/${f}`) : [coverUrl];
      const genre = parsed.genres.length > 0 ? parsed.genres.slice(0, 2).join(' · ') : consoleMeta.defaultGenre;
      const tagline = trimTagline(parsed.description, 220);

      let app: AppManifest;
      if (parsed.consoleId === 'psx' && this.isNativePsxAvailable() && this.deps.registerRetroGame) {
        const nativeExtras = this.buildNativePsxPackageExtras(slug, title, consoleMeta.platformLabel);
        app = this.deps.registerRetroGame({
          slug,
          title,
          subtitle: `${consoleMeta.label} · ${genre}`,
          economyTier,
          engine: 'psx',
          mediaPath: path.join(targetDir, romFilename),
          launchExe: nativeExtras.launchExe,
          iconUrl: coverUrl,
          platform: parsed.consoleId,
          earnCoinsPer15Min: input.earnCoinsPer15Min ?? (economyTier === 'learn' ? 15 : 0),
          unlockCostCoins: input.unlockCostCoins ?? (economyTier === 'play' ? 20 : 0),
          packageSpec: {
            mediaType: consoleMeta.mediaType,
            frontCoverUrl: coverUrl,
            backScreenshots,
            releaseYear: parsed.releaseYear,
            genre,
            platformLabel: consoleMeta.platformLabel,
            tagline,
            accentColor: consoleMeta.accentColor,
            featureBullets: nativeExtras.featureBullets,
            controlsMap: nativeExtras.controlsMap,
            cachedOffline: true,
          },
        });
      } else {
        const res = await this.deps.upsertWebApp({
          slug,
          title,
          subtitle: `${consoleMeta.label} · ${genre}`,
          economyTier,
          mode: 'local-bundle',
          entryUrl: `http://127.0.0.1:${this.kidPort}/apps/${slug}/index.html`,
          allowedDomains: [],
          iconUrl: coverUrl,
          platform: parsed.consoleId,
          earnCoinsPer15Min: input.earnCoinsPer15Min ?? (economyTier === 'learn' ? 15 : 0),
          unlockCostCoins: input.unlockCostCoins ?? (economyTier === 'play' ? 20 : 0),
          packageSpec: {
            mediaType: consoleMeta.mediaType,
            frontCoverUrl: coverUrl,
            backScreenshots,
            releaseYear: parsed.releaseYear,
            genre,
            platformLabel: consoleMeta.platformLabel,
            tagline,
            accentColor: consoleMeta.accentColor,
            featureBullets: [
              `${consoleMeta.platformLabel} classic cached 100% offline`,
              'Ad-free fullscreen play with keyboard & USB/8BitDo gamepad support',
              'Private per-explorer save states stored locally on device',
            ],
            cachedOffline: true,
          },
        });
        app = res.app;
      }

      this.deps.broadcastCatalogUpdated(app.slug);
      this.log(
        'info',
        `Installed offline ${consoleMeta.label} game "${title}" (${slug}, ${Math.round(romBytes / 1024)} KB, engine=${parsed.engine})`
      );

      return {
        ok: true,
        app,
        engine: parsed.engine,
        romBytes,
        screenshotsCached: shotFilenames.length,
        runtimePrewarmed,
      };
    } catch (err) {
      await fs.rm(stagingDir, { recursive: true, force: true }).catch(() => {});
      throw err;
    }
  }

  async uninstallEmuBrowserGame(
    slug: string,
    opts?: { allowAnySideloaded?: boolean }
  ): Promise<{ ok: true; slug: string } | { ok: false; status: number; error: string }> {
    const cleanSlug = String(slug ?? '').trim();
    if (!cleanSlug || !SLUG_RE.test(cleanSlug)) {
      return { ok: false, status: 400, error: 'Invalid app slug' };
    }
    if (PROTECTED_BUILTIN_SLUGS.has(cleanSlug)) {
      return { ok: false, status: 403, error: `Built-in app "${cleanSlug}" cannot be removed` };
    }

    const existing = this.deps.listApps().find((a) => a.slug === cleanSlug);
    if (!existing) {
      return { ok: false, status: 404, error: `App "${cleanSlug}" not found` };
    }
    if (existing.runner === 'builtin') {
      return { ok: false, status: 403, error: `Built-in app "${cleanSlug}" cannot be removed` };
    }

    const appDir = path.resolve(this.appsRoot, cleanSlug);
    const hasEmuBrowserBundle =
      appDir.startsWith(this.appsRoot + path.sep) && existsSync(path.join(appDir, 'emubrowser.json'));
    const isLocalBundle =
      (existing.runner === 'webapp' && existing.webapp?.mode === 'local-bundle') || hasEmuBrowserBundle;
    if (!isLocalBundle && !opts?.allowAnySideloaded) {
      return {
        ok: false,
        status: 403,
        error: `App "${cleanSlug}" is not an offline local-bundle installation`,
      };
    }

    if (isLocalBundle) {
      if (!appDir.startsWith(this.appsRoot + path.sep)) {
        return { ok: false, status: 403, error: 'App directory path escapes APPS_ROOT' };
      }
      await fs.rm(appDir, { recursive: true, force: true });
    }

    const deleted = this.deps.deleteAppRow(cleanSlug);
    if (!deleted) {
      return { ok: false, status: 404, error: `App "${cleanSlug}" not found in catalog` };
    }

    this.deps.broadcastCatalogUpdated(cleanSlug);
    this.log('info', `Uninstalled offline game "${existing.title}" (${cleanSlug})`);
    return { ok: true, slug: cleanSlug };
  }
}
