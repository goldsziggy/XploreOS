/**
 * XploreOS v0.7 — Zero-dependency Timberdoodle Scheduler PDF importer.
 *
 * Pure Node.js (`zlib.inflateSync` + PDF `BT..ET` `Tj`/`TJ` stream decoder).
 * Works identically on Windows and Fedora Linux with zero native or npm PDF deps.
 */
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type {
  CurriculumSubject,
  ParsedPdfCourse,
  ParsedPdfWeek,
  PdfImportDateRange,
  PdfImportResult,
} from '@xploreos/shared';
import type { SqlDb } from './screen-time.js';
import {
  FIRST_GRADE_KIT,
  FIRST_GRADE_KIT_COURSES,
  FIRST_GRADE_KIT_END,
  FIRST_GRADE_KIT_ID,
  FIRST_GRADE_KIT_START,
  FIRST_GRADE_KIT_WEEK_PLAN,
  findCatalogCourseByTitle,
  stageProposal,
  type CurriculumAction,
} from './curriculum-store.js';
import {
  buildWeekFrames,
  isoFromShortLabel,
  parsePaceText,
  parseWhenText,
  shortDateLabel,
} from './curriculum-scheduler.js';

export const BUNDLED_PDF_FILENAME = "Maximilian's Year Overview - 2026 First-Grade Curriculum Kit.pdf";

export function resolveBundledCurriculumPdfPath(extraRoots: string[] = []): string | null {
  const candidates = [
    ...extraRoots.map((root) => path.resolve(root, 'docs', 'curriculum', BUNDLED_PDF_FILENAME)),
    path.resolve(process.cwd(), 'docs', 'curriculum', BUNDLED_PDF_FILENAME),
    path.resolve(process.cwd(), '..', '..', 'docs', 'curriculum', BUNDLED_PDF_FILENAME),
    path.resolve(process.cwd(), '..', 'docs', 'curriculum', BUNDLED_PDF_FILENAME),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

// ===========================================================================
// Low-level pure-Node PDF text block extractor
// ===========================================================================

function decodePdfLiteral(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const next = raw[i + 1];
    if (next === undefined) break;
    i += 1;
    if (next === 'n') out += '\n';
    else if (next === 'r') out += '\r';
    else if (next === 't') out += '\t';
    else if (next === 'b') out += '\b';
    else if (next === 'f') out += '\f';
    else if (next === '(' || next === ')' || next === '\\') out += next;
    else if (next === '\r') {
      if (raw[i + 1] === '\n') i += 1;
    } else if (next === '\n') {
      // Escaped line continuation in PDF string literal.
    } else if (/[0-7]/.test(next)) {
      let oct = next;
      if (/[0-7]/.test(raw[i + 1] ?? '')) {
        oct += raw[i + 1];
        i += 1;
        if (/[0-7]/.test(raw[i + 1] ?? '')) {
          oct += raw[i + 1];
          i += 1;
        }
      }
      out += String.fromCharCode(parseInt(oct, 8));
    } else {
      out += next;
    }
  }
  return out;
}

function tryInflate(slice: Buffer): Buffer | null {
  const attempts = [slice, slice.subarray(0, Math.max(0, slice.length - 1)), slice.subarray(0, Math.max(0, slice.length - 2))];
  for (const buf of attempts) {
    if (buf.length === 0) continue;
    try {
      return zlib.inflateSync(buf);
    } catch {
      try {
        return zlib.inflateRawSync(buf);
      } catch {
        // Keep trying trimmed trailer variants.
      }
    }
  }
  return null;
}

function extractTextFromBtBlock(body: string): string {
  const parts: string[] = [];
  const opRe = /\((?:\\.|[^\\)])*\)\s*(?:Tj|'|")|\[((?:\\.|[^\]])*)\]\s*TJ/g;
  let match: RegExpExecArray | null;
  while ((match = opRe.exec(body)) !== null) {
    const token = match[0];
    if (token.startsWith('[')) {
      const inner = match[1] ?? '';
      const litRe = /\((?:\\.|[^\\)])*\)/g;
      let lit: RegExpExecArray | null;
      let combined = '';
      while ((lit = litRe.exec(inner)) !== null) {
        combined += decodePdfLiteral(lit[0].slice(1, -1));
      }
      if (combined) parts.push(combined);
    } else {
      const endParen = token.lastIndexOf(')');
      if (endParen > 0) {
        parts.push(decodePdfLiteral(token.slice(1, endParen)));
      }
    }
  }
  return parts.join('').replace(/\u00a0/g, ' ').trim();
}

/**
 * Extract ordered text blocks (one entry per PDF `BT..ET` block) from all
 * FlateDecode and uncompressed content streams in a PDF buffer.
 */
export function extractPdfTextBlocks(pdfBuffer: Buffer): string[] {
  const latin = pdfBuffer.toString('latin1');
  const streamRe = /\bstream\r?\n/g;
  const contentStreams: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = streamRe.exec(latin)) !== null) {
    if (latin.slice(Math.max(0, match.index - 3), match.index) === 'end') continue;
    const start = match.index + match[0].length;
    const end = latin.indexOf('endstream', start);
    if (end === -1) break;
    const dictStart = latin.lastIndexOf('<<', match.index);
    const dict = dictStart >= 0 ? latin.slice(dictStart, match.index) : '';
    const isImage = /\/Subtype\s*\/Image\b/.test(dict);
    const isFlate = /\/FlateDecode\b/.test(dict);
    if (!isImage) {
      const raw = pdfBuffer.subarray(start, end);
      const decoded = isFlate ? tryInflate(raw) : raw;
      if (decoded) {
        const text = decoded.toString('latin1');
        if (text.includes('BT') && /T[jJ]/.test(text)) {
          contentStreams.push(text);
        }
      }
    }
    streamRe.lastIndex = end + 9;
  }

  const blocks: string[] = [];
  for (const streamText of contentStreams) {
    const btRe = /BT([\s\S]*?)ET/g;
    let bt: RegExpExecArray | null;
    while ((bt = btRe.exec(streamText)) !== null) {
      const text = extractTextFromBtBlock(bt[1]);
      if (text) blocks.push(text);
    }
  }
  return blocks;
}

// ===========================================================================
// Timberdoodle Scheduler structured parser
// ===========================================================================

const FULL_MONTHS: Record<string, number> = {
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  may: 5,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

const SUBJECT_HEADERS: Record<string, CurriculumSubject> = {
  'language arts': 'language_arts',
  math: 'math',
  mathematics: 'math',
  'thinking skills': 'thinking_skills',
  'history & social studies': 'history',
  'history and social studies': 'history',
  history: 'history',
  geography: 'geography',
  science: 'science',
  stem: 'stem',
  art: 'art',
  'art & crafts': 'art',
};

function parseLongDate(raw: string): string | null {
  const m = /^([A-Za-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(raw.trim());
  if (!m) return null;
  const month = FULL_MONTHS[m[1].toLowerCase()];
  if (!month) return null;
  return `${m[3]}-${String(month).padStart(2, '0')}-${String(Number(m[2])).padStart(2, '0')}`;
}

function parseDateRange(blocks: string[]): PdfImportDateRange {
  for (const block of blocks.slice(0, 25)) {
    const m = /([A-Za-z]+\.?\s+\d{1,2},?\s+\d{4})\s*[-–—]\s*([A-Za-z]+\.?\s+\d{1,2},?\s+\d{4})/.exec(block);
    if (m) {
      const start = parseLongDate(m[1]);
      const end = parseLongDate(m[2]);
      if (start && end) return { startDate: start, endDate: end, rawLabel: block.trim() };
    }
  }
  return { startDate: '2026-09-01', endDate: '2027-06-08', rawLabel: 'September 1, 2026 - June 8, 2027' };
}

function parseUnitsBlock(raw: string): { totalUnits: number | null; unitLabel: string } | null {
  const trimmed = raw.trim();
  if (/^unlimited$/i.test(trimmed)) return { totalUnits: null, unitLabel: 'session' };
  const m = /^(\d+)\s+([A-Za-z][A-Za-z\s-]{1,24})$/.exec(trimmed);
  if (!m) return null;
  const total = Number(m[1]);
  if (!Number.isFinite(total) || total <= 0) return null;
  const labelWord = m[2].trim().toLowerCase();
  if (!/^(poem|poems|week|weeks|lesson|lessons|challenge|challenges|page|pages|chapter|chapters|section|sections|project|projects|book|books|unit|units|day|days|card|cards|game|games|activity|activities|experiment|experiments|sheet|sheets)$/.test(labelWord)) {
    return null;
  }
  const singular = labelWord.endsWith('ies')
    ? `${labelWord.slice(0, -3)}y`
    : labelWord.endsWith('s') && !labelWord.endsWith('ss')
      ? labelWord.slice(0, -1)
      : labelWord;
  return { totalUnits: total, unitLabel: singular };
}

function isPaceBlock(raw: string): boolean {
  return /^\d+(?:\.\d+)?\s*\/\s*(day|week|month|wk|mo)$/i.test(raw.trim());
}

function isWhenBlock(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 48) return false;
  if (/^(mon|tue|wed|thu|fri|sat|sun)/i.test(trimmed) && parseWhenText(trimmed).length > 0) {
    // Make sure it's pure weekday tokens & separators, not a book title.
    return /^(?:(?:mon(?:day)?s?|tue(?:sday)?s?|wed(?:nesday)?s?|thu(?:rsday)?s?|fri(?:day)?s?|sat(?:urday)?s?|sun(?:day)?s?)(?:\s*[,&/-]\s*|\s+and\s+|\s+|$))+$/i.test(trimmed);
  }
  return false;
}

function joinWrappedTitle(fragments: string[]): string {
  let out = '';
  for (const raw of fragments) {
    const part = raw.trim();
    if (!part) continue;
    if (!out) {
      out = part;
    } else if (out.endsWith('-') && !/\s-$/.test(out)) {
      out += part;
    } else {
      out += ` ${part}`;
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

export interface ParsedTimberdoodlePdf {
  title: string;
  kitTitle?: string;
  dateRange: PdfImportDateRange;
  totalWeeks: number;
  totalTasks: number;
  avgWeeklyTasks: number;
  subjects: CurriculumSubject[];
  courses: ParsedPdfCourse[];
  weeks: ParsedPdfWeek[];
}

export function parseTimberdoodlePdfBuffer(pdfBuffer: Buffer): ParsedTimberdoodlePdf {
  const blocks = extractPdfTextBlocks(pdfBuffer);
  if (blocks.length === 0) {
    throw new Error('Could not read any text from this PDF file');
  }

  const dateRange = parseDateRange(blocks);
  const startYear = Number(dateRange.startDate.slice(0, 4)) || 2026;

  // Header metadata (before "Courses by Subject")
  const coursesHeaderIdx = blocks.findIndex((b) => /courses by subject/i.test(b));
  const headerBlocks = coursesHeaderIdx > 0 ? blocks.slice(0, coursesHeaderIdx) : blocks.slice(0, 12);

  let title = '';
  let kitTitle: string | undefined;
  const dateIdx = headerBlocks.findIndex((b) => /20\d\d.*-.*20\d\d/.test(b));
  if (dateIdx >= 2) {
    kitTitle = headerBlocks[dateIdx - 1];
    title = headerBlocks.slice(0, dateIdx - 1).join(' ').replace(/\s+/g, ' ').trim();
  } else if (headerBlocks.length >= 2) {
    title = `${headerBlocks[0]} ${headerBlocks[1]}`.trim();
    kitTitle = headerBlocks[2];
  }

  let declaredWeeks = 0;
  let declaredTasks = 0;
  let declaredAvg = 0;
  for (let i = 0; i < headerBlocks.length - 1; i += 1) {
    const num = Number(headerBlocks[i].replace(/,/g, ''));
    if (!Number.isFinite(num)) continue;
    const label = headerBlocks[i + 1].toLowerCase();
    if (label === 'weeks') declaredWeeks = Math.round(num);
    else if (label === 'total tasks') declaredTasks = Math.round(num);
    else if (label.includes('avg tasks')) declaredAvg = num;
  }

  // Courses table (between "WHEN" column header and "Week-by-Week Overview")
  const weekOverviewIdx = blocks.findIndex((b) => /week-by-week overview/i.test(b));
  let courseStart = coursesHeaderIdx >= 0 ? coursesHeaderIdx + 1 : 0;
  const whenColIdx = blocks.findIndex((b, idx) => idx >= courseStart && idx < (weekOverviewIdx > 0 ? weekOverviewIdx : blocks.length) && /^when$/i.test(b.trim()));
  if (whenColIdx >= 0) courseStart = whenColIdx + 1;
  const courseEnd = weekOverviewIdx >= 0 ? weekOverviewIdx : blocks.length;

  const subjects: CurriculumSubject[] = [];
  const courses: ParsedPdfCourse[] = [];
  let activeSubject: CurriculumSubject = 'language_arts';
  let activeRawSubject = 'Language Arts';
  let titleBuf: string[] = [];

  for (let i = courseStart; i < courseEnd; i += 1) {
    const token = blocks[i].trim();
    if (!token || /^(course|units|weekly pace|when)$/i.test(token)) continue;

    const subjectHit = SUBJECT_HEADERS[token.toLowerCase()];
    if (subjectHit && titleBuf.length === 0) {
      activeSubject = subjectHit;
      activeRawSubject = token;
      if (!subjects.includes(subjectHit)) subjects.push(subjectHit);
      continue;
    }

    const unitsHit = parseUnitsBlock(token);
    if (unitsHit && i + 1 < courseEnd && isPaceBlock(blocks[i + 1])) {
      const rawTitle = joinWrappedTitle(titleBuf);
      titleBuf = [];
      const rawPace = blocks[i + 1].trim();
      let rawWhen: string | null = null;
      if (i + 2 < courseEnd && isWhenBlock(blocks[i + 2])) {
        rawWhen = blocks[i + 2].trim();
        i += 2;
      } else {
        i += 1;
      }
      if (rawTitle) {
        const weekdays = parseWhenText(rawWhen);
        const weeklyPace = parsePaceText(rawPace, weekdays);
        if (!subjects.includes(activeSubject)) subjects.push(activeSubject);
        courses.push({
          rawTitle,
          subject: activeSubject,
          rawSubject: activeRawSubject,
          rawUnits: token,
          totalUnits: unitsHit.totalUnits,
          unitLabel: unitsHit.unitLabel,
          rawPace,
          weeklyPace,
          rawWhen,
          weekdays,
          matchedCourseId: null,
          matchedSlug: null,
          isCustomTracker: true,
        });
      }
      continue;
    }

    titleBuf.push(token);
  }

  // Week-by-Week Overview (between "Week-by-Week Overview" and "Schedule Details")
  const detailsIdx = blocks.findIndex((b, idx) => idx > Math.max(0, weekOverviewIdx) && /schedule details/i.test(b));
  const weekStart = weekOverviewIdx >= 0 ? weekOverviewIdx + 1 : courseEnd;
  const weekEnd = detailsIdx >= 0 ? detailsIdx : blocks.length;

  const weeks: ParsedPdfWeek[] = [];
  for (let i = weekStart; i < weekEnd; i += 1) {
    const wm = /^week\s+(\d+)$/i.exec(blocks[i].trim());
    if (!wm) continue;
    const weekNumber = Number(wm[1]);
    const labelToken = (blocks[i + 1] ?? '').trim();
    const tasksToken = (blocks[i + 2] ?? '').trim();
    const tm = /^(\d+)\s+tasks?$/i.exec(tasksToken);
    if (!tm) continue;
    const plannedTasks = Number(tm[1]);
    const startDate = isoFromShortLabel(labelToken, startYear) ?? undefined;
    weeks.push({
      weekNumber,
      startLabel: labelToken,
      startDate,
      plannedTasks,
      isBreakWeek: plannedTasks === 0,
    });
    i += 2;
  }
  weeks.sort((a, b) => a.weekNumber - b.weekNumber);

  const computedTasks = weeks.reduce((sum, w) => sum + w.plannedTasks, 0);
  const totalWeeks = weeks.length || declaredWeeks || 41;
  const totalTasks = computedTasks || declaredTasks;
  const avgWeeklyTasks = declaredAvg || (totalWeeks > 0 ? Math.round(totalTasks / totalWeeks) : 0);

  return {
    title: title || "Homeschool Year Overview",
    kitTitle,
    dateRange,
    totalWeeks,
    totalTasks,
    avgWeeklyTasks,
    subjects,
    courses,
    weeks,
  };
}

// ===========================================================================
// Auto-link against SQLite catalog & stage a 1-tap Apply proposal
// ===========================================================================

const CANONICAL_WEEKDAY_LABELS: Record<string, string> = {
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
};

/**
 * Canonical parsed representation of the 2026 First-Grade Balanced Kit PDF
 * (used when `useBundledFixture: true` runs on a deployed appliance where
 * `docs/curriculum/*.pdf` is not bundled onto disk).
 */
export function buildCanonicalFirstGradeParsedPdf(): ParsedTimberdoodlePdf {
  const frames = buildWeekFrames(FIRST_GRADE_KIT_START, FIRST_GRADE_KIT_END);
  const weeks: ParsedPdfWeek[] = frames.map((frame, idx) => {
    const plannedTasks = FIRST_GRADE_KIT_WEEK_PLAN[idx] ?? 0;
    return {
      weekNumber: frame.weekNumber,
      startLabel: shortDateLabel(frame.sunday),
      startDate: frame.sunday,
      plannedTasks,
      isBreakWeek: plannedTasks === 0,
    };
  });
  const subjects: CurriculumSubject[] = [];
  const courses: ParsedPdfCourse[] = FIRST_GRADE_KIT_COURSES.map((course) => {
    if (!subjects.includes(course.subject)) subjects.push(course.subject);
    const rawUnits =
      course.totalUnits == null
        ? 'Unlimited'
        : `${course.totalUnits} ${course.unitLabel}${course.totalUnits === 1 ? '' : 's'}`;
    const rawPace =
      course.defaultWeeklyPace === 0.25
        ? '1/month'
        : course.defaultWeekdays.length === 2 && course.defaultWeeklyPace === 2
          ? '1/day'
          : `${course.defaultWeeklyPace}/week`;
    const explicitWhen =
      course.defaultWeekdays.length > 0 && course.defaultWeekdays.length < 5 && !course.projectSlot
        ? course.defaultWeekdays.map((d) => CANONICAL_WEEKDAY_LABELS[d] ?? d).join(', ')
        : null;
    return {
      rawTitle: course.title,
      subject: course.subject,
      rawUnits,
      totalUnits: course.totalUnits,
      unitLabel: course.unitLabel,
      rawPace,
      weeklyPace: course.defaultWeeklyPace,
      rawWhen: explicitWhen,
      weekdays: explicitWhen ? [...course.defaultWeekdays] : [],
      matchedCourseId: null,
      matchedSlug: null,
      isCustomTracker: true,
    };
  });
  const totalTasks = weeks.reduce((sum, w) => sum + w.plannedTasks, 0);
  return {
    title: "Maximilian's Homeschool Year",
    kitTitle: '2026 First-Grade Curriculum Kit',
    dateRange: {
      startDate: FIRST_GRADE_KIT_START,
      endDate: FIRST_GRADE_KIT_END,
      rawLabel: 'September 1, 2026 - June 8, 2027',
    },
    totalWeeks: weeks.length,
    totalTasks,
    avgWeeklyTasks: FIRST_GRADE_KIT.avgWeeklyTasks,
    subjects,
    courses,
    weeks,
  };
}

function finalizeParsedPdfImport(
  sqlite: SqlDb,
  profileId: string,
  parsed: ParsedTimberdoodlePdf,
  options: { filename?: string; now?: number } = {}
): { ok: true; importResult: PdfImportResult } | { ok: false; error: string } {
  const now = options.now ?? Date.now();
  if (parsed.courses.length === 0 && parsed.weeks.length === 0) {
    return { ok: false, error: 'No courses or weekly schedule found in this PDF' };
  }

  let matchedCourseCount = 0;
  let customTrackerCount = 0;
  const linkedCourses: ParsedPdfCourse[] = parsed.courses.map((course) => {
    const match = findCatalogCourseByTitle(sqlite, course.rawTitle);
    if (match) {
      matchedCourseCount += 1;
      return {
        ...course,
        matchedCourseId: match.id,
        matchedSlug: match.slug,
        isCustomTracker: false,
      };
    }
    customTrackerCount += 1;
    return {
      ...course,
      matchedCourseId: null,
      matchedSlug: null,
      isCustomTracker: true,
    };
  });

  const breakWeeks = parsed.weeks.filter((w) => w.isBreakWeek).map((w) => w.weekNumber);
  const looksLikeFirstGradeKit =
    /first-grade/i.test(parsed.kitTitle ?? '') || matchedCourseCount >= 15;

  const actions: CurriculumAction[] = [
    {
      kind: 'import_plan',
      startDate: parsed.dateRange.startDate,
      endDate: parsed.dateRange.endDate,
      kitId: looksLikeFirstGradeKit ? FIRST_GRADE_KIT_ID : null,
      weeks: parsed.weeks.map((w) => ({
        weekNumber: w.weekNumber,
        plannedTasks: w.plannedTasks,
        isBreakWeek: w.isBreakWeek,
      })),
      courses: linkedCourses.map((course) => ({
        courseId: course.matchedCourseId ?? null,
        customCourse: course.isCustomTracker
          ? {
              title: course.rawTitle,
              subject: course.subject,
              totalUnits: course.totalUnits,
              unitLabel: course.unitLabel,
              weeklyPace: course.weeklyPace,
              weekdays: course.weekdays,
              deliveryMode: 'hybrid_companion',
              verificationMode: 'parent_signoff',
              publisherHint: 'Imported PDF',
            }
          : null,
        weeklyPace: course.weeklyPace,
        weekdays: course.weekdays,
      })),
    },
  ];

  const mcpCalls: string[] = [
    `store.parse_curriculum_plan(${JSON.stringify(options.filename ?? BUNDLED_PDF_FILENAME)})`,
    `store.enroll(${linkedCourses.length} courses: ${matchedCourseCount} catalog, ${customTrackerCount} custom)`,
  ];
  if (breakWeeks.length > 0) {
    mcpCalls.push(`schedule.set_break([${breakWeeks.join(', ')}])`);
  }

  const summary = `Import ${parsed.kitTitle ?? parsed.title} (${parsed.totalWeeks} weeks, ${linkedCourses.length} courses, ${parsed.totalTasks} tasks${breakWeeks.length > 0 ? `, break weeks ${breakWeeks.join(' & ')}` : ''})`;

  const staged = stageProposal(sqlite, {
    profileId,
    toolName: 'store.parse_curriculum_plan',
    actionKind: 'import_plan',
    mcpCalls,
    summary,
    actions,
    coursesAffected: linkedCourses.map((c) => c.rawTitle),
    details: {
      filename: options.filename ?? BUNDLED_PDF_FILENAME,
      matchedCourseCount,
      customTrackerCount,
      totalWeeks: parsed.totalWeeks,
      totalTasks: parsed.totalTasks,
      breakWeeks,
    },
    now,
  });
  if (!staged.ok) return { ok: false, error: staged.error };

  const importResult: PdfImportResult = {
    title: parsed.title,
    kitTitle: parsed.kitTitle,
    dateRange: parsed.dateRange,
    totalWeeks: parsed.totalWeeks,
    totalTasks: parsed.totalTasks,
    avgWeeklyTasks: parsed.avgWeeklyTasks,
    subjects: parsed.subjects,
    courses: linkedCourses,
    weeks: parsed.weeks,
    matchedCourseCount,
    customTrackerCount,
    proposal: staged.proposal,
  };
  return { ok: true, importResult };
}

export function importTimberdoodlePdf(
  sqlite: SqlDb,
  profileId: string,
  pdfBuffer: Buffer,
  options: { filename?: string; now?: number } = {}
): { ok: true; importResult: PdfImportResult } | { ok: false; error: string } {
  let parsed: ParsedTimberdoodlePdf;
  try {
    parsed = parseTimberdoodlePdfBuffer(pdfBuffer);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unable to parse curriculum PDF' };
  }
  return finalizeParsedPdfImport(sqlite, profileId, parsed, options);
}

export async function importBundledFixturePdf(
  sqlite: SqlDb,
  profileId: string,
  extraRoots: string[] = [],
  now = Date.now(),
  options: { allowDiskLookup?: boolean } = {}
): Promise<{ ok: true; importResult: PdfImportResult } | { ok: false; error: string }> {
  const pdfPath = options.allowDiskLookup === false ? null : resolveBundledCurriculumPdfPath(extraRoots);
  if (pdfPath) {
    const buffer = await fs.readFile(pdfPath);
    return importTimberdoodlePdf(sqlite, profileId, buffer, { filename: BUNDLED_PDF_FILENAME, now });
  }
  // Deployed appliance fallback when docs/curriculum/*.pdf is not present on disk.
  return finalizeParsedPdfImport(sqlite, profileId, buildCanonicalFirstGradeParsedPdf(), {
    filename: BUNDLED_PDF_FILENAME,
    now,
  });
}
