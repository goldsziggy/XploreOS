import path from 'node:path';
import type { EmuBrowserConsoleId } from '@xploreos/shared';
import {
  CONSOLE_BY_ID,
  EMUBROWSER_JSDOS_CDN_BASE,
  humanizeSlug,
  type ParsedCatalogEntry,
  type ParsedEmuBrowserGamePage,
} from './types.js';
import {
  decodeHtmlEntities,
  makeCatalogSlug,
  stripHtmlTags,
  validatePagePath,
  validateSiteAssetPath,
} from './url-validator.js';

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
            coverPath = validateSiteAssetPath(srcMatch[1], { requireImageExt: true }).normalizedPath;
          } catch {
            coverPath = null;
          }
        }
        const altMatch = /\balt=["']([^"']*)["']/i.exec(imgTag);
        if (altMatch?.[1]) {
          imgAlt = decodeHtmlEntities(altMatch[1]).replace(/\s+cover\s*$/i, '').trim();
        }
      }

      let title = '';
      const titleDivs = extractDivBlocksByClass(itemHtml, 'views-field-title');
      if (titleDivs.length > 0) title = stripHtmlTags(titleDivs[0]);
      if (!title) {
        for (const lm of itemHtml.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)) {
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

  let title = '';
  const h1Match = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  if (h1Match) title = stripHtmlTags(h1Match[1]);
  if (!title) {
    const titleTagMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
    if (titleTagMatch) {
      title = stripHtmlTags(titleTagMatch[1]).replace(/\s*[|\-–—]\s*emu\s*browser.*$/i, '').trim();
    }
  }
  const ejsGameName = matchJsStringVar(html, 'EJS_gameName');
  if (!title && ejsGameName) title = ejsGameName;
  if (!title) title = humanizeSlug(rawSlug);

  const metaDesc1 = /<meta\b[^>]*\bname=["']description["'][^>]*\bcontent=["']([^"']*)["'][^>]*>/i.exec(html);
  const metaDesc2 = /<meta\b[^>]*\bcontent=["']([^"']*)["'][^>]*\bname=["']description["'][^>]*>/i.exec(html);
  const rawDescription = decodeHtmlEntities((metaDesc1?.[1] ?? metaDesc2?.[1] ?? '').trim());
  const cleanedDescription = rawDescription.replace(/^Play\s+.+?\s+in\s+your\s+browser\s+for\s+free!?\s*/i, '').trim();
  const description = (cleanedDescription || rawDescription || `${title} for ${meta.platformLabel}.`).slice(0, 360);

  let releaseYear = meta.defaultYear;
  const yearFieldMatch =
    /(?:release\s*(?:date|year)|first\s*release)[\s\S]{0,120}?\b(19[7-9]\d|20[0-2]\d)\b/i.exec(html) ??
    /\b(19[7-9]\d|20[0-2]\d)\b/.exec(description);
  if (yearFieldMatch) {
    const parsedYear = Number(yearFieldMatch[1]);
    if (parsedYear >= 1975 && parsedYear <= 2030) releaseYear = parsedYear;
  }

  const genres: string[] = [];
  for (const gb of extractDivBlocksByClass(html, 'field--name-field-genres')) {
    for (const lm of gb.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)) {
      const g = stripHtmlTags(lm[1]);
      if (g && !genres.includes(g)) genres.push(g);
    }
    if (genres.length === 0) {
      const txt = stripHtmlTags(gb).replace(/^Genres?\s*:?\s*/i, '').trim();
      if (txt) genres.push(txt);
    }
  }

  const ejsCoreRaw = matchJsStringVar(html, 'EJS_core');
  const ejsGameUrlRaw = matchJsStringVar(html, 'EJS_gameUrl');
  const ejsBiosUrlRaw = matchJsStringVar(html, 'EJS_biosUrl');
  const ejsPathToDataRaw = matchJsStringVar(html, 'EJS_pathtodata');
  const ejsBgRaw = matchJsStringVar(html, 'EJS_backgroundImage');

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

  const coverCandidates: string[] = [];
  for (const cb of extractDivBlocksByClass(html, 'field--name-field-cover')) {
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
      // try next
    }
  }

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
      // skip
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
