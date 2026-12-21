/**
 * XploreOS v0.8 — CDR Sanitization, Sharp Camera Photo Cleanup, Safe PDF AcroForm
 * Extraction & Hybrid Local Tesseract TSV + GrokBot Schema Extractor.
 */
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRadioGroup,
  PDFTextField,
  type PDFObject,
} from 'pdf-lib';
import sharp from 'sharp';
import { z } from 'zod';
import {
  WorksheetAnswerKeyEntrySchema,
  WorksheetFieldSpecSchema,
  WorksheetGradeBandSchema,
  type WorksheetAnswerKeyEntry,
  type WorksheetChoiceOption,
  type WorksheetFieldSpec,
  type WorksheetGradeBand,
} from '@xploreos/shared';

const execFileAsync = promisify(execFile);

const MAX_LETTER_WIDTH = 1650;
const MAX_LETTER_HEIGHT = 2135;
const TARGET_MAX_IMAGE_BYTES = 450 * 1024;
const TESSERACT_TIMEOUT_MS = 4000;

export interface CleanedPhotoResult {
  cleanedBuffer: Buffer;
  width: number;
  height: number;
  format: 'png' | 'jpeg';
  mimeType: 'image/png' | 'image/jpeg';
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0));
}

/**
 * CDR Camera Photo Cleanup:
 * 1. Auto-orients and strips ALL EXIF/GPS/ICC metadata via `sharp(buf).rotate()`.
 * 2. Guarded dark-margin trim (never trims away more than 45% of either axis).
 * 3. Normalizes illumination & contrast and maps paper pixels onto Daylight Ivory
 *    (`#FAF7F0`) with crisp `#18181B` charcoal ink, normalized to US Letter aspect
 *    (`<= 1650x2135`) and `< 450 KB`.
 */
export async function cleanWorksheetPhotoBuffer(inputBuffer: Buffer): Promise<CleanedPhotoResult> {
  // Step 1: Auto-orient via EXIF & drop metadata
  const oriented = await sharp(inputBuffer).rotate().toBuffer();
  const baseMeta = await sharp(oriented).metadata();
  const baseW = baseMeta.width ?? 1200;
  const baseH = baseMeta.height ?? 1550;

  // Step 2: Guarded trim of dark outer table margins
  let workingBuf = oriented;
  try {
    const trimmed = await sharp(oriented)
      .trim({ threshold: 28 })
      .toBuffer({ resolveWithObject: true });
    if (
      trimmed.info.width >= Math.round(baseW * 0.55) &&
      trimmed.info.height >= Math.round(baseH * 0.55)
    ) {
      workingBuf = trimmed.data;
    }
  } catch {
    // Keep untrimmed buffer if trim fails on uniform images
  }

  // Step 3: Fit inside US Letter canvas (1650x2135 max) with Daylight Ivory padding
  const workMeta = await sharp(workingBuf).metadata();
  const srcW = workMeta.width ?? baseW;
  const srcH = workMeta.height ?? baseH;
  const targetW = Math.min(MAX_LETTER_WIDTH, Math.max(850, srcW));
  const targetH = Math.min(MAX_LETTER_HEIGHT, Math.round(targetW * (11 / 8.5)));

  // Normalize lighting/contrast in grayscale first, then map onto Daylight Ivory (#FAF7F0) -> Ink (#18181B)
  const gray = await sharp(workingBuf)
    .resize({
      width: targetW,
      height: targetH,
      fit: 'contain',
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    })
    .grayscale()
    .normalize()
    .linear(1.22, -24)
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height } = gray.info;
  const src = gray.data;
  const rgbOut = Buffer.allocUnsafe(width * height * 3);

  // Linearly map gray [0..255] onto Ink (#18181B = 24,24,27) .. Daylight Ivory (#FAF7F0 = 250,247,240)
  // Soft paper threshold cleans camera shadows while keeping crisp dark ink strokes.
  for (let i = 0, j = 0; i < src.length; i += 1, j += 3) {
    const g = src[i];
    let t: number;
    if (g >= 205) {
      t = 1;
    } else if (g <= 70) {
      t = 0;
    } else {
      t = (g - 70) / 135;
    }
    rgbOut[j] = Math.round(24 + t * (250 - 24));
    rgbOut[j + 1] = Math.round(24 + t * (247 - 24));
    rgbOut[j + 2] = Math.round(27 + t * (240 - 27));
  }

  // Try compact palette PNG first (crispest for line art & text), fallback to optimized JPEG if > 450KB
  let outBuf = await sharp(rgbOut, { raw: { width, height, channels: 3 } })
    .png({ compressionLevel: 9, palette: true, colours: 64 })
    .toBuffer();

  if (outBuf.length <= TARGET_MAX_IMAGE_BYTES) {
    return {
      cleanedBuffer: outBuf,
      width,
      height,
      format: 'png',
      mimeType: 'image/png',
    };
  }

  outBuf = await sharp(rgbOut, { raw: { width, height, channels: 3 } })
    .jpeg({ quality: 80, mozjpeg: true })
    .toBuffer();

  if (outBuf.length > TARGET_MAX_IMAGE_BYTES) {
    outBuf = await sharp(rgbOut, { raw: { width, height, channels: 3 } })
      .resize({ width: Math.min(1275, width), height: Math.min(1650, height), fit: 'inside' })
      .jpeg({ quality: 72, mozjpeg: true })
      .toBuffer();
  }

  const finalMeta = await sharp(outBuf).metadata();
  return {
    cleanedBuffer: outBuf,
    width: finalMeta.width ?? width,
    height: finalMeta.height ?? height,
    format: 'jpeg',
    mimeType: 'image/jpeg',
  };
}

// ============================================================================
// CDR PDF Sanitization & AcroForm Field Extraction
// ============================================================================

const DANGEROUS_PDF_KEYS = ['JS', 'JavaScript', 'AA', 'OpenAction', 'Launch', 'RichMedia', 'EmbeddedFiles'];

function stripDangerousPdfActions(pdfDoc: PDFDocument): number {
  let strippedCount = 0;
  const visited = new Set<PDFObject>();

  const cleanDict = (dict: PDFDict) => {
    if (visited.has(dict)) return;
    visited.add(dict);

    for (const keyName of DANGEROUS_PDF_KEYS) {
      const key = PDFName.of(keyName);
      if (dict.has(key)) {
        dict.delete(key);
        strippedCount += 1;
      }
    }

    // Check /Names -> /JavaScript
    const namesObj = dict.lookupMaybe(PDFName.of('Names'), PDFDict);
    if (namesObj) {
      if (namesObj.has(PDFName.of('JavaScript'))) {
        namesObj.delete(PDFName.of('JavaScript'));
        strippedCount += 1;
      }
      if (namesObj.has(PDFName.of('EmbeddedFiles'))) {
        namesObj.delete(PDFName.of('EmbeddedFiles'));
        strippedCount += 1;
      }
    }

    // Strip external /URI or /JavaScript action dicts (/A)
    const actionObj = dict.lookupMaybe(PDFName.of('A'), PDFDict);
    if (actionObj) {
      const sVal = actionObj.get(PDFName.of('S'));
      const sText = sVal ? sVal.toString() : '';
      if (
        actionObj.has(PDFName.of('JS')) ||
        actionObj.has(PDFName.of('URI')) ||
        sText === '/JavaScript' ||
        sText === '/URI' ||
        sText === '/Launch'
      ) {
        dict.delete(PDFName.of('A'));
        strippedCount += 1;
      }
    }

    // Recurse into page annotations (/Annots)
    const annots = dict.lookupMaybe(PDFName.of('Annots'), PDFArray);
    if (annots) {
      for (let i = 0; i < annots.size(); i += 1) {
        const annotDict = annots.lookupMaybe(i, PDFDict);
        if (annotDict) {
          cleanDict(annotDict);
        }
      }
    }
  };

  cleanDict(pdfDoc.catalog);
  for (const page of pdfDoc.getPages()) {
    cleanDict(page.node);
  }
  return strippedCount;
}

export interface IngestUploadedPdfResult {
  sanitizedPdfBytes: Uint8Array;
  pageCount: number;
  fields: WorksheetFieldSpec[];
  warnings: string[];
  previewPngBuffers: Buffer[];
}

function buildFallbackPdfPreviewSvg(title: string, pageIndex: number, pageCount: number, fieldCount: number): string {
  const safeTitle = title.replace(/[<>&"']/g, '').slice(0, 64) || 'Uploaded PDF Worksheet';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="816" height="1056" viewBox="0 0 816 1056">
    <rect x="0" y="0" width="816" height="1056" fill="#FAF7F0"/>
    <rect x="28" y="28" width="760" height="1000" rx="10" fill="#FAF7F0" stroke="#E5DEC9" stroke-width="2"/>
    <text x="56" y="88" font-family="DejaVu Sans, Arial, sans-serif" font-size="24" font-weight="bold" fill="#18181B">${safeTitle}</text>
    <text x="56" y="120" font-family="DejaVu Sans, Arial, sans-serif" font-size="14" fill="#52525B">Sanitized Fillable PDF · Page ${pageIndex + 1} of ${pageCount} · ${fieldCount} detected field(s)</text>
    <line x1="56" y1="142" x2="760" y2="142" stroke="#E5DEC9" stroke-width="1.5"/>
  </svg>`;
}

/**
 * Loads an uploaded `.pdf`, strips active scripts/external URI actions (CDR),
 * extracts existing safe AcroForm text/radio widgets into `WorksheetFieldSpec[]`,
 * and produces page preview PNGs (using `pdftoppm` when installed, or clean vector SVG fallback).
 */
export async function ingestUploadedPdfBuffer(
  pdfBuffer: Buffer,
  titleHint = 'Uploaded Worksheet'
): Promise<IngestUploadedPdfResult> {
  const warnings: string[] = [];
  const pdfDoc = await PDFDocument.load(pdfBuffer, { ignoreEncryption: true });

  const stripped = stripDangerousPdfActions(pdfDoc);
  if (stripped > 0) {
    warnings.push(`CDR removed ${stripped} active PDF script/action object(s).`);
  }

  const pages = pdfDoc.getPages();
  const pageCount = Math.max(1, pages.length);
  const pageRefToIndex = new Map<string, number>();
  pages.forEach((p, idx) => {
    pageRefToIndex.set(p.ref.toString(), idx);
  });

  const fields: WorksheetFieldSpec[] = [];
  let idxCounter = 0;

  try {
    const form = pdfDoc.getForm();
    const rawFields = form.getFields();

    for (const f of rawFields) {
      const name = f.getName();
      const widgets = f.acroField.getWidgets();
      if (widgets.length === 0) continue;

      if (f instanceof PDFRadioGroup) {
        const options = f.getOptions();
        const choiceOptions: WorksheetChoiceOption[] = [];
        let firstPageIdx = 0;
        let minX = 1;
        let minY = 1;
        let maxX = 0;
        let maxY = 0;

        widgets.forEach((w, wIdx) => {
          const pRef = w.P();
          const pIdx = pRef ? (pageRefToIndex.get(pRef.toString()) ?? 0) : 0;
          if (wIdx === 0) firstPageIdx = pIdx;
          const page = pages[pIdx] ?? pages[0];
          const { width: pw, height: ph } = page.getSize();
          const rect = w.getRectangle();
          const rx = clamp01(rect.x / pw);
          const rw = Math.max(0.015, Math.min(1 - rx, rect.width / pw));
          const rh = Math.max(0.015, Math.min(1, rect.height / ph));
          const ry = clamp01(1 - (rect.y + rect.height) / ph);
          minX = Math.min(minX, rx);
          minY = Math.min(minY, ry);
          maxX = Math.max(maxX, rx + rw);
          maxY = Math.max(maxY, ry + rh);
          const optVal = options[wIdx] ?? String.fromCharCode(65 + wIdx);
          choiceOptions.push({
            value: optVal,
            label: optVal,
            rectPct: {
              x: Number(rx.toFixed(4)),
              y: Number(ry.toFixed(4)),
              w: Number(rw.toFixed(4)),
              h: Number(rh.toFixed(4)),
            },
          });
        });

        idxCounter += 1;
        fields.push({
          id: name.replace(/^field_/, '') || `f${idxCounter}`,
          index: idxCounter,
          page: firstPageIdx,
          kind: 'choice_bubble',
          rectPct: {
            x: Number(clamp01(minX).toFixed(4)),
            y: Number(clamp01(minY).toFixed(4)),
            w: Number(Math.max(0.03, Math.min(1, maxX - minX)).toFixed(4)),
            h: Number(Math.max(0.02, Math.min(1, maxY - minY)).toFixed(4)),
          },
          promptSummary: name.replace(/^field_/, '').replace(/_/g, ' '),
          choiceOptions,
          tabOrder: idxCounter - 1,
        });
        continue;
      }

      if (f instanceof PDFTextField) {
        const w = widgets[0];
        const pRef = w.P();
        const pIdx = pRef ? (pageRefToIndex.get(pRef.toString()) ?? 0) : 0;
        const page = pages[pIdx] ?? pages[0];
        const { width: pw, height: ph } = page.getSize();
        const rect = w.getRectangle();
        const rx = clamp01(rect.x / pw);
        const rw = Math.max(0.02, Math.min(1 - rx, rect.width / pw));
        const rh = Math.max(0.018, Math.min(1, rect.height / ph));
        const ry = clamp01(1 - (rect.y + rect.height) / ph);

        idxCounter += 1;
        const isMultiline = f.isMultiline();
        const kind: WorksheetFieldSpec['kind'] = isMultiline
          ? 'multiline_notes'
          : rw <= 0.05 && rh <= 0.035
            ? 'carry_box'
            : rw <= 0.14
              ? 'number_box'
              : 'text_line';

        fields.push({
          id: name.replace(/^field_/, '') || `f${idxCounter}`,
          index: idxCounter,
          page: pIdx,
          kind,
          rectPct: {
            x: Number(rx.toFixed(4)),
            y: Number(ry.toFixed(4)),
            w: Number(rw.toFixed(4)),
            h: Number(rh.toFixed(4)),
          },
          promptSummary: name.replace(/^field_/, '').replace(/_/g, ' '),
          tabOrder: idxCounter - 1,
        });
      }
    }
  } catch {
    warnings.push('Uploaded PDF had no extractable AcroForm fields.');
  }

  const sanitizedPdfBytes = await pdfDoc.save();

  // Attempt raster preview via pdftoppm on Linux/macOS; cleanly fall back to SVG preview
  const previewPngBuffers: Buffer[] = [];
  let usedPdftoppm = false;
  try {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xplore-pdf-prev-'));
    try {
      const tmpPdf = path.join(tmpDir, 'in.pdf');
      const outPrefix = path.join(tmpDir, 'page');
      await fs.writeFile(tmpPdf, sanitizedPdfBytes);
      await execFileAsync('pdftoppm', ['-png', '-r', '130', tmpPdf, outPrefix], {
        timeout: 4000,
      });
      const files = (await fs.readdir(tmpDir))
        .filter((f) => f.startsWith('page-') && f.endsWith('.png'))
        .sort();
      for (const f of files) {
        previewPngBuffers.push(await fs.readFile(path.join(tmpDir, f)));
      }
      if (previewPngBuffers.length > 0) usedPdftoppm = true;
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  } catch {
    usedPdftoppm = false;
  }

  if (!usedPdftoppm) {
    for (let p = 0; p < pageCount; p += 1) {
      const svg = buildFallbackPdfPreviewSvg(titleHint, p, pageCount, fields.length);
      const png = await sharp(Buffer.from(svg)).png().toBuffer();
      previewPngBuffers.push(png);
    }
  }

  return {
    sanitizedPdfBytes,
    pageCount,
    fields,
    warnings,
    previewPngBuffers,
  };
}

// ============================================================================
// Hybrid Local Tesseract TSV + GrokBot Schema Extractor + Offline Fallback
// ============================================================================

export interface OcrAnchor {
  page: number;
  text: string;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  lineKey: string;
  conf: number;
}

export async function runTesseractTsv(imageBuffer: Buffer, pageIndex: number): Promise<OcrAnchor[] | null> {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xplore-ocr-'));
  try {
    const meta = await sharp(imageBuffer).metadata();
    const imgW = meta.width ?? 1200;
    const imgH = meta.height ?? 1550;
    const imgPath = path.join(tmpDir, `page-${pageIndex}.png`);
    await sharp(imageBuffer).png().toFile(imgPath);

    const { stdout } = await execFileAsync(
      'tesseract',
      [imgPath, 'stdout', '--oem', '1', '--psm', '6', 'tsv'],
      { timeout: TESSERACT_TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024 }
    );

    const anchors: OcrAnchor[] = [];
    const lines = stdout.split(/\r?\n/);
    for (let i = 1; i < lines.length; i += 1) {
      const cols = lines[i].split('\t');
      if (cols.length < 12) continue;
      const text = cols[11]?.trim();
      if (!text) continue;
      const conf = Number(cols[10]);
      if (Number.isFinite(conf) && conf < 20) continue;
      const left = Number(cols[6]);
      const top = Number(cols[7]);
      const width = Number(cols[8]);
      const height = Number(cols[9]);
      if (!Number.isFinite(left) || !Number.isFinite(top) || width <= 0 || height <= 0) continue;

      anchors.push({
        page: pageIndex,
        text,
        xPct: Number(clamp01(left / imgW).toFixed(4)),
        yPct: Number(clamp01(top / imgH).toFixed(4)),
        wPct: Number(clamp01(width / imgW).toFixed(4)),
        hPct: Number(clamp01(height / imgH).toFixed(4)),
        lineKey: `${pageIndex}:${cols[2]}:${cols[3]}:${cols[4]}`,
        conf: Number.isFinite(conf) ? conf : 50,
      });
    }
    return anchors;
  } catch {
    return null;
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

const GrokbotExtractedSchema = z.object({
  title: z.string().min(1),
  subject: z.string().min(1),
  gradeBand: WorksheetGradeBandSchema.default('1'),
  skillTag: z.string().min(1).default('general_practice'),
  fields: z.array(WorksheetFieldSpecSchema),
  answerKey: z.array(WorksheetAnswerKeyEntrySchema),
});

function buildArithmeticHints(a: number, op: '+' | '-', b: number): [string, string, string] {
  if (op === '+') {
    const bigger = Math.max(a, b);
    const smaller = Math.min(a, b);
    const toTen = bigger < 10 ? 10 - bigger : 10 - (bigger % 10);
    return [
      `Start at ${bigger} — how many hops bring you to the next ten first?`,
      `Split ${smaller} so ${Math.min(toTen, smaller)} helps ${bigger} reach a friendly ten, then count what is left!`,
      `After making a friendly ten, add the remaining ${Math.max(0, smaller - toTen)} — what sum do you land on?`,
    ];
  }
  return [
    `Start at ${a} on a number line and picture hopping back ${b} steps!`,
    `Think of ${a} - ${b} as finding the gap from ${b} up to ${a}.`,
    `Hop from ${b} to the next ten first, then count the remaining hops to ${a}!`,
  ];
}

function extractFromTsvAnchors(
  anchors: OcrAnchor[]
): {
  fields: WorksheetFieldSpec[];
  answerKey: WorksheetAnswerKeyEntry[];
  skillTag: string;
  subject: string;
} {
  const byLine = new Map<string, OcrAnchor[]>();
  for (const a of anchors) {
    const list = byLine.get(a.lineKey) ?? [];
    list.push(a);
    byLine.set(a.lineKey, list);
  }

  const fields: WorksheetFieldSpec[] = [];
  const answerKey: WorksheetAnswerKeyEntry[] = [];
  let idx = 0;
  let mathMatches = 0;

  for (const lineAnchors of byLine.values()) {
    lineAnchors.sort((a, b) => a.xPct - b.xPct);
    const joined = lineAnchors.map((a) => a.text).join(' ');

    // Match one or more equations on a single printed line (e.g. "1. 8 + 7 = ___   2. 9 + 6 = ___")
    const eqRegex = /(\d{1,3})\s*([+\-])\s*(\d{1,3})\s*=/g;
    let m: RegExpExecArray | null;
    while ((m = eqRegex.exec(joined)) !== null) {
      const a = Number(m[1]);
      const op = m[2] as '+' | '-';
      const b = Number(m[3]);
      const ans = op === '+' ? a + b : a - b;

      // Locate the '=' anchor near this match
      const eqAnchor =
        lineAnchors.find((tok) => tok.text.includes('=') && tok.xPct >= (m!.index / Math.max(1, joined.length)) * 0.7) ??
        lineAnchors[lineAnchors.length - 1];

      const boxX = clamp01(eqAnchor.xPct + eqAnchor.wPct + 0.012);
      const boxW = Math.min(0.11, Math.max(0.06, 0.94 - boxX));
      const boxH = Math.max(0.032, Math.min(0.055, eqAnchor.hPct * 1.65));
      const boxY = clamp01(eqAnchor.yPct - (boxH - eqAnchor.hPct) / 2);

      idx += 1;
      mathMatches += 1;
      const fid = `f${idx}`;
      fields.push({
        id: fid,
        index: idx,
        page: eqAnchor.page,
        kind: 'number_box',
        rectPct: {
          x: Number(boxX.toFixed(4)),
          y: Number(boxY.toFixed(4)),
          w: Number(boxW.toFixed(4)),
          h: Number(boxH.toFixed(4)),
        },
        promptSummary: `${a} ${op} ${b}`,
        maxLength: 4,
        tabOrder: idx - 1,
      });
      answerKey.push({
        fieldId: fid,
        acceptedAnswers: [String(ans)],
        gradingMode: 'exact_number',
        commonMistakeTag: op === '+' && a < 10 && b < 10 && ans > 10 ? 'off_by_one_bridging_ten' : undefined,
        socraticHintSeeds: buildArithmeticHints(a, op, b),
      });
    }

    // Also match underscore blanks when no math equation matched on this line
    if (mathMatches === 0 || !eqRegex.test(joined)) {
      const blankToken = lineAnchors.find((tok) => /^_{3,}$/.test(tok.text) || tok.text === '___');
      if (blankToken && !/\d\s*[+\-]\s*\d\s*=/.test(joined)) {
        idx += 1;
        const fid = `f${idx}`;
        fields.push({
          id: fid,
          index: idx,
          page: blankToken.page,
          kind: 'text_line',
          rectPct: {
            x: Number(clamp01(blankToken.xPct).toFixed(4)),
            y: Number(clamp01(blankToken.yPct - 0.008).toFixed(4)),
            w: Number(Math.max(0.12, Math.min(0.4, blankToken.wPct + 0.04)).toFixed(4)),
            h: Number(Math.max(0.032, blankToken.hPct * 1.6).toFixed(4)),
          },
          promptSummary: joined.slice(0, 48),
          tabOrder: idx - 1,
        });
        answerKey.push({
          fieldId: fid,
          acceptedAnswers: [],
          gradingMode: 'parent_rubric',
        });
      }
    }
  }

  return {
    fields,
    answerKey,
    skillTag: mathMatches > 0 ? 'addition_bridging_ten' : 'worksheet_practice',
    subject: mathMatches > 0 ? 'math' : 'reading',
  };
}

/**
 * Pixel-row grayscale projection fallback when `tesseract` is unavailable (e.g., Windows dev/unit tests).
 * Detects printed dark-ink horizontal bands on the cleaned page and places aligned `number_box`
 * fields on the right side of each detected equation band!
 */
async function detectBlankRegionsByProjection(
  cleanedPageBuffers: Buffer[]
): Promise<{ fields: WorksheetFieldSpec[]; answerKey: WorksheetAnswerKeyEntry[] }> {
  const fields: WorksheetFieldSpec[] = [];
  const answerKey: WorksheetAnswerKeyEntry[] = [];
  let idx = 0;

  for (let pageIndex = 0; pageIndex < cleanedPageBuffers.length; pageIndex += 1) {
    const buf = cleanedPageBuffers[pageIndex];
    const scaled = await sharp(buf)
      .resize({ width: 320, height: 414, fit: 'fill' })
      .grayscale()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const { width: w, height: h } = scaled.info;
    const data = scaled.data;

    // Count dark ink pixels per row (skip top 14% title band & bottom 6% footer)
    const startRow = Math.floor(h * 0.16);
    const endRow = Math.floor(h * 0.92);
    const rowDark = new Uint16Array(h);
    for (let y = startRow; y < endRow; y += 1) {
      let dark = 0;
      const offset = y * w;
      for (let x = Math.floor(w * 0.06); x < Math.floor(w * 0.94); x += 1) {
        if (data[offset + x] < 150) dark += 1;
      }
      rowDark[y] = dark;
    }

    // Group contiguous ink bands
    const bands: Array<{ y0: number; y1: number; maxRightX: number }> = [];
    let inBand = false;
    let bandStart = 0;
    for (let y = startRow; y < endRow; y += 1) {
      const hasInk = rowDark[y] >= 5;
      if (hasInk && !inBand) {
        inBand = true;
        bandStart = y;
      } else if (!hasInk && inBand) {
        inBand = false;
        if (y - bandStart >= 3) {
          bands.push({ y0: bandStart, y1: y, maxRightX: 0 });
        }
      }
    }
    if (inBand && endRow - bandStart >= 3) {
      bands.push({ y0: bandStart, y1: endRow, maxRightX: 0 });
    }

    // Merge bands separated by tiny gaps (< 5 px)
    const merged: Array<{ y0: number; y1: number }> = [];
    for (const b of bands) {
      const prev = merged[merged.length - 1];
      if (prev && b.y0 - prev.y1 <= 5) {
        prev.y1 = b.y1;
      } else {
        merged.push({ y0: b.y0, y1: b.y1 });
      }
    }

    // For each detected band, check left-half vs right-half columns (handles 1-col or 2-col math sheets)
    for (const band of merged.slice(0, 12)) {
      const checkRegion = (xMin: number, xMax: number): number | null => {
        let rightmostInk = -1;
        let darkCount = 0;
        for (let y = band.y0; y <= band.y1; y += 1) {
          for (let x = xMin; x < xMax; x += 1) {
            if (data[y * w + x] < 150) {
              darkCount += 1;
              if (x > rightmostInk) rightmostInk = x;
            }
          }
        }
        return darkCount >= 12 ? rightmostInk : null;
      };

      const leftInkEnd = checkRegion(Math.floor(w * 0.06), Math.floor(w * 0.48));
      const rightInkEnd = checkRegion(Math.floor(w * 0.52), Math.floor(w * 0.94));
      const bandCenterY = (band.y0 + band.y1) / 2 / h;
      const boxH = Math.max(0.036, Math.min(0.055, (band.y1 - band.y0) / h + 0.012));
      const boxY = clamp01(bandCenterY - boxH / 2);

      if (leftInkEnd !== null && rightInkEnd !== null) {
        // Two-column row
        for (const [endPx, colLimitPct] of [
          [leftInkEnd, 0.48],
          [rightInkEnd, 0.94],
        ] as const) {
          idx += 1;
          const fid = `f${idx}`;
          const xPct = Math.min(colLimitPct - 0.09, clamp01(endPx / w + 0.015));
          fields.push({
            id: fid,
            index: idx,
            page: pageIndex,
            kind: 'number_box',
            rectPct: {
              x: Number(xPct.toFixed(4)),
              y: Number(boxY.toFixed(4)),
              w: 0.095,
              h: Number(boxH.toFixed(4)),
            },
            promptSummary: `Problem #${idx}`,
            maxLength: 6,
            tabOrder: idx - 1,
          });
          answerKey.push({
            fieldId: fid,
            acceptedAnswers: [],
            gradingMode: 'parent_rubric',
          });
        }
      } else if (leftInkEnd !== null) {
        idx += 1;
        const fid = `f${idx}`;
        const xPct = Math.min(0.84, clamp01(leftInkEnd / w + 0.02));
        fields.push({
          id: fid,
          index: idx,
          page: pageIndex,
          kind: 'number_box',
          rectPct: {
            x: Number(xPct.toFixed(4)),
            y: Number(boxY.toFixed(4)),
            w: 0.11,
            h: Number(boxH.toFixed(4)),
          },
          promptSummary: `Problem #${idx}`,
          maxLength: 8,
          tabOrder: idx - 1,
        });
        answerKey.push({
          fieldId: fid,
          acceptedAnswers: [],
          gradingMode: 'parent_rubric',
        });
      }
    }
  }

  return { fields, answerKey };
}

export interface ExtractWorksheetSchemaInput {
  cleanedPageBuffers: Buffer[];
  titleHint?: string;
  subjectHint?: string;
  gradeBandHint?: WorksheetGradeBand;
  grokbotRunner?: (prompt: string) => Promise<string | null>;
}

export interface ExtractWorksheetSchemaResult {
  title: string;
  subject: string;
  gradeBand: WorksheetGradeBand;
  skillTag: string;
  fields: WorksheetFieldSpec[];
  answerKey: WorksheetAnswerKeyEntry[];
  extractionEngine: 'grokbot' | 'offline_ocr';
  warnings: string[];
}

function tryParseGrokbotExtraction(raw: string): z.infer<typeof GrokbotExtractedSchema> | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(candidate.slice(start, end + 1));
    // Clamp coordinates defensively before Zod validation
    if (Array.isArray(parsed?.fields)) {
      for (const f of parsed.fields) {
        if (f?.rectPct && typeof f.rectPct === 'object') {
          f.rectPct.x = clamp01(Number(f.rectPct.x));
          f.rectPct.y = clamp01(Number(f.rectPct.y));
          f.rectPct.w = Math.max(0.01, Math.min(1 - f.rectPct.x, Number(f.rectPct.w) || 0.1));
          f.rectPct.h = Math.max(0.01, Math.min(1 - f.rectPct.y, Number(f.rectPct.h) || 0.04));
        }
      }
    }
    const validated = GrokbotExtractedSchema.safeParse(parsed);
    return validated.success ? validated.data : null;
  } catch {
    return null;
  }
}

export async function extractWorksheetSchema(
  input: ExtractWorksheetSchemaInput
): Promise<ExtractWorksheetSchemaResult> {
  const warnings: string[] = [];
  const allAnchors: OcrAnchor[] = [];
  let tesseractAvailable = true;

  for (let p = 0; p < input.cleanedPageBuffers.length; p += 1) {
    const anchors = await runTesseractTsv(input.cleanedPageBuffers[p], p);
    if (anchors === null) {
      tesseractAvailable = false;
      break;
    }
    allAnchors.push(...anchors);
  }

  if (!tesseractAvailable) {
    warnings.push('Local tesseract OCR binary not available; used spatial layout detection.');
  }

  // Try GrokBot live extractor when runner is supplied and anchors exist
  if (input.grokbotRunner && allAnchors.length > 0) {
    const compactAnchors = allAnchors.slice(0, 180).map((a) => ({
      p: a.page,
      t: a.text,
      x: a.xPct,
      y: a.yPct,
      w: a.wPct,
      h: a.hPct,
    }));
    const prompt = [
      'Return ONLY strict JSON: { "title", "subject", "gradeBand" ("K"|"1"|"2"|"3"), "skillTag", "fields": WorksheetFieldSpec[], "answerKey": WorksheetAnswerKeyEntry[] }.',
      'Place fillable answer boxes directly over blanks or to the right of "=" using normalized 0..1 coordinates.',
      'Include 3-rung socraticHintSeeds for every auto-gradable answerKey entry.',
      `Hints: title=${input.titleHint ?? 'auto'}, subject=${input.subjectHint ?? 'auto'}, gradeBand=${input.gradeBandHint ?? '1'}.`,
      `OCR Anchors: ${JSON.stringify(compactAnchors)}`,
    ].join('\n');

    try {
      const raw = await input.grokbotRunner(prompt);
      if (raw) {
        const parsed = tryParseGrokbotExtraction(raw);
        if (parsed && parsed.fields.length > 0) {
          return {
            title: parsed.title,
            subject: parsed.subject,
            gradeBand: parsed.gradeBand,
            skillTag: parsed.skillTag,
            fields: parsed.fields,
            answerKey: parsed.answerKey,
            extractionEngine: 'grokbot',
            warnings,
          };
        }
      }
    } catch {
      warnings.push('GrokBot extractor unavailable; fell back to offline extractor.');
    }
  }

  // Deterministic Offline OCR Extractor
  if (allAnchors.length > 0) {
    const fromTsv = extractFromTsvAnchors(allAnchors);
    if (fromTsv.fields.length > 0) {
      return {
        title: input.titleHint?.trim() || 'Scanned Practice Worksheet',
        subject: input.subjectHint?.trim() || fromTsv.subject,
        gradeBand: input.gradeBandHint ?? '1',
        skillTag: fromTsv.skillTag,
        fields: fromTsv.fields,
        answerKey: fromTsv.answerKey,
        extractionEngine: 'offline_ocr',
        warnings,
      };
    }
  }

  // Spatial grayscale projection fallback when tesseract wasn't available or detected no explicit "="
  const projected = await detectBlankRegionsByProjection(input.cleanedPageBuffers);
  if (projected.fields.length === 0) {
    // Provide 4 clean starter boxes so the parent confirm overlay always has editable fields
    const starterFields: WorksheetFieldSpec[] = [0, 1, 2, 3].map((i) => ({
      id: `f${i + 1}`,
      index: i + 1,
      page: 0,
      kind: 'number_box',
      rectPct: {
        x: i % 2 === 0 ? 0.34 : 0.78,
        y: Number((0.26 + Math.floor(i / 2) * 0.12).toFixed(4)),
        w: 0.11,
        h: 0.045,
      },
      promptSummary: `Problem #${i + 1}`,
      maxLength: 8,
      tabOrder: i,
    }));
    const starterKeys: WorksheetAnswerKeyEntry[] = starterFields.map((f) => ({
      fieldId: f.id,
      acceptedAnswers: [],
      gradingMode: 'parent_rubric',
    }));
    warnings.push('No explicit answer blanks detected; placed 4 editable starter fields for Parent review.');
    return {
      title: input.titleHint?.trim() || 'Scanned Practice Worksheet',
      subject: input.subjectHint?.trim() || 'math',
      gradeBand: input.gradeBandHint ?? '1',
      skillTag: 'general_practice',
      fields: starterFields,
      answerKey: starterKeys,
      extractionEngine: 'offline_ocr',
      warnings,
    };
  }

  return {
    title: input.titleHint?.trim() || 'Scanned Practice Worksheet',
    subject: input.subjectHint?.trim() || 'math',
    gradeBand: input.gradeBandHint ?? '1',
    skillTag: 'addition_bridging_ten',
    fields: projected.fields,
    answerKey: projected.answerKey,
    extractionEngine: 'offline_ocr',
    warnings,
  };
}
