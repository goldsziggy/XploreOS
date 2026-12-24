import path from 'node:path';
import { EMUBROWSER_CONSOLE_IDS, type EmuBrowserConsoleId } from '@xploreos/shared';
import {
  ALLOWED_IMAGE_EXTS,
  EMUBROWSER_EJS_CDN_BASE,
  EMUBROWSER_EJS_STABLE_CDN_BASE,
  EMUBROWSER_JSDOS_CDN_BASE,
  EMUBROWSER_ORIGIN,
  NON_GAME_LISTING_SLUGS,
  PAGE_PATH_RE,
  RUNTIME_MIME_BY_EXT,
  type ValidatedRuntimePath,
} from './types.js';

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

export function stripHtmlTags(raw: string): string {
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

export function validatePagePath(rawPath: string): { consoleId: EmuBrowserConsoleId; rawSlug: string; pagePath: string } {
  if (typeof rawPath !== 'string') throw new Error('pagePath must be a string');
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed.length > 260 || trimmed.includes('..') || trimmed.includes('\0') || trimmed.includes('\\')) {
    throw new Error('Invalid EmuBrowser pagePath');
  }
  const m = PAGE_PATH_RE.exec(trimmed);
  if (!m) throw new Error(`Invalid EmuBrowser pagePath "${trimmed}"`);
  const consoleId = normalizeConsoleId(m[1]);
  if (!consoleId) throw new Error(`Unsupported EmuBrowser console "${m[1]}"`);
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
  if (typeof rawPath !== 'string') throw new Error('Asset path must be a string');
  let clean = decodeHtmlEntities(rawPath.trim());
  if (!clean || clean.length > 512) throw new Error('Invalid EmuBrowser asset path');
  if (clean.startsWith(`${EMUBROWSER_ORIGIN}/`)) {
    clean = clean.slice(EMUBROWSER_ORIGIN.length);
  }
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
  if (hIdx !== -1) throw new Error('Fragment identifiers are not allowed in asset paths');
  const pathname = qIdx >= 0 ? clean.slice(0, qIdx) : clean;
  const query = qIdx >= 0 ? clean.slice(qIdx + 1) : '';

  if (query && opts.allowQueryItokOnly !== false) {
    if (!/^itok=[a-zA-Z0-9_-]{1,64}$/.test(query)) {
      throw new Error('Unexpected query parameters in EmuBrowser asset path');
    }
  }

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

  for (const seg of decodedPathname.split('/').filter(Boolean)) {
    if (seg === '.' || seg === '..' || seg.includes(':')) {
      throw new Error('Unsafe path segment in EmuBrowser asset path');
    }
  }

  const ext = path.extname(decodedPathname).toLowerCase();
  if (opts.requireImageExt && !ALLOWED_IMAGE_EXTS.has(ext)) {
    throw new Error(`Unsupported cover image extension "${ext || '(none)'}"`);
  }

  return { normalizedPath: query ? `${pathname}?${query}` : pathname, pathname, ext };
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

export function validateRuntimeAssetPath(
  rawWildcard: string,
  opts?: { emubrowserOrigin?: string; ejsCdnBase?: string; ejsStableCdnBase?: string; jsDosCdnBase?: string }
): ValidatedRuntimePath {
  if (typeof rawWildcard !== 'string') throw new Error('Runtime asset path must be a string');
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
  if (parts.length < 2) throw new Error('Runtime asset path must include prefix and filename');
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

  const fallbackUpstreamUrls =
    prefix === 'data'
      ? [`${ejsCdnBase}/${relPath}`, `${ejsStableCdnBase}/${relPath}`].filter(
          (u, idx, arr) => u !== upstreamUrl && arr.indexOf(u) === idx
        )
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
