/**
 * XploreOS v0.8.1 — CDR Sanitization, .HEIC Pre-Decoding, Workbook Gutter Isolation,
 * Local-Illumination Bleed-Through Wash, Morphological Solid-Rule & Word-Bank Detection,
 * Safe PDF AcroForm Extraction & Dual-Tier Local OCR + GrokBot Schema Extractor.
 */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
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
  type WorksheetOcrEngine,
} from '@xploreos/shared';
import {
  runLocalOcr,
  runLocalOcrCrops,
  type OcrCropTask,
  type OcrWordBox,
} from './ocr-runner.js';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);

const MAX_LETTER_WIDTH = 1650;
const MAX_LETTER_HEIGHT = 2135;
const TARGET_MAX_IMAGE_BYTES = 450 * 1024;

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

// ============================================================================
// Stage 1: .HEIC / .HEIF Pre-Decoder (Magic Bytes -> Sharp -> heif-convert -> heic-convert)
// ============================================================================

const HEIF_BRANDS = ['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1', 'heim', 'heis'];
const HEIF_CONVERT_CANDIDATES = ['/usr/bin/heif-convert', '/usr/local/bin/heif-convert', 'heif-convert'];

export function isHeifBuffer(buf: Buffer): boolean {
  if (buf.length < 16) return false;
  if (buf.subarray(4, 8).toString('ascii') !== 'ftyp') return false;
  const headerSlice = buf.subarray(8, Math.min(32, buf.length)).toString('ascii').toLowerCase();
  return HEIF_BRANDS.some((brand) => headerSlice.includes(brand));
}

async function decodeHeifWithCli(inputBuffer: Buffer): Promise<Buffer | null> {
  for (const bin of HEIF_CONVERT_CANDIDATES) {
    if (bin.startsWith('/') && !existsSync(bin)) continue;
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xplore-heif-'));
    try {
      const inPath = path.join(tmpDir, 'input.heic');
      const outPath = path.join(tmpDir, 'output.png');
      await fs.writeFile(inPath, inputBuffer);
      await execFileAsync(bin, [inPath, outPath], { timeout: 10000 });
      if (existsSync(outPath)) {
        return await fs.readFile(outPath);
      }
      // Some heif-convert versions emit output-1.png for multi-image containers
      const files = (await fs.readdir(tmpDir)).filter((f) => f.endsWith('.png') || f.endsWith('.jpg'));
      if (files.length > 0) {
        return await fs.readFile(path.join(tmpDir, files.sort()[0]));
      }
    } catch {
      // Try next candidate
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  }
  return null;
}

async function decodeHeifWithWasm(inputBuffer: Buffer): Promise<Buffer | null> {
  try {
    const mod = require('heic-convert') as
      | ((opts: { buffer: Buffer | Uint8Array; format: 'JPEG' | 'PNG'; quality?: number }) => Promise<ArrayBuffer | Uint8Array | Buffer>)
      | { default: (opts: { buffer: Buffer | Uint8Array; format: 'JPEG' | 'PNG'; quality?: number }) => Promise<ArrayBuffer | Uint8Array | Buffer> };
    const convert = typeof mod === 'function' ? mod : mod.default;
    const decoded = await convert({
      buffer: inputBuffer,
      format: 'JPEG',
      quality: 0.94,
    });
    return Buffer.isBuffer(decoded) ? decoded : Buffer.from(new Uint8Array(decoded));
  } catch {
    return null;
  }
}

/**
 * Decodes JPEG/PNG/WebP/HEIC/HEIF camera payloads into an auto-oriented,
 * EXIF/GPS-stripped raster buffer ready for Sharp processing.
 */
export async function decodeInputImageBuffer(
  inputBuffer: Buffer,
): Promise<{ buffer: Buffer; decodedFromHeic: boolean }> {
  const looksHeif = isHeifBuffer(inputBuffer);

  // Fast path: try Sharp directly (handles JPEG/PNG/WebP, JPEG-in-.heic, and libvips+libheif)
  try {
    await sharp(inputBuffer).metadata();
    const oriented = await sharp(inputBuffer).rotate().toBuffer();
    return { buffer: oriented, decodedFromHeic: looksHeif };
  } catch (sharpErr) {
    if (!looksHeif) {
      // Still attempt HEIF fallback in case of exotic HEIF brand before rethrowing
      const cliFallback = await decodeHeifWithCli(inputBuffer);
      if (cliFallback) {
        return { buffer: await sharp(cliFallback).rotate().toBuffer(), decodedFromHeic: true };
      }
      const wasmFallback = await decodeHeifWithWasm(inputBuffer);
      if (wasmFallback) {
        return { buffer: await sharp(wasmFallback).rotate().toBuffer(), decodedFromHeic: true };
      }
      throw sharpErr;
    }
  }

  // Native libheif CLI decoder
  const cliBuf = await decodeHeifWithCli(inputBuffer);
  if (cliBuf) {
    return { buffer: await sharp(cliBuf).rotate().toBuffer(), decodedFromHeic: true };
  }

  // Offline pure-JS/WASM heic-convert fallback
  const wasmBuf = await decodeHeifWithWasm(inputBuffer);
  if (wasmBuf) {
    return { buffer: await sharp(wasmBuf).rotate().toBuffer(), decodedFromHeic: true };
  }

  throw new Error('Unable to decode HEIC/HEIF worksheet photo (neither libvips, heif-convert, nor heic-convert succeeded).');
}

// ============================================================================
// Stage 2: Workbook Spread Gutter & Dark-Sidebar Isolation + Local Illumination Wash
// ============================================================================

interface WorkbookBounds {
  x0: number;
  x1: number;
}

/**
 * Detects full-height dark decorative sidebars (e.g., Evan-Moor left bars), outer desk margins,
 * and open-workbook vertical spine/gutter shadow creases on the raw grayscale image so facing-page
 * fragments are cleanly isolated without hard-cropping the primary page geometry.
 */
function detectWorkbookContentBounds(gray: Uint8Array, width: number, height: number): WorkbookBounds {
  const stepX = Math.max(1, Math.floor(width / 200));
  const numCols = Math.ceil(width / stepX);
  const colMed = new Float32Array(numCols);
  const colDarkFrac = new Float32Array(numCols);

  const yStart = Math.floor(height * 0.14);
  const yEnd = Math.floor(height * 0.88);
  const yStep = Math.max(1, Math.floor((yEnd - yStart) / 90));
  const scratch: number[] = [];

  for (let c = 0; c < numCols; c += 1) {
    const x = Math.min(width - 1, c * stepX);
    scratch.length = 0;
    let dark = 0;
    for (let y = yStart; y < yEnd; y += yStep) {
      const v = gray[y * width + x];
      scratch.push(v);
      if (v < 92) dark += 1;
    }
    scratch.sort((a, b) => a - b);
    colMed[c] = scratch[Math.floor(scratch.length * 0.5)] ?? 200;
    colDarkFrac[c] = dark / Math.max(1, scratch.length);
  }

  // Smooth column median with 3-tap box filter
  const smooth = new Float32Array(numCols);
  for (let c = 0; c < numCols; c += 1) {
    const a = colMed[Math.max(0, c - 1)];
    const b = colMed[c];
    const d = colMed[Math.min(numCols - 1, c + 1)];
    smooth[c] = (a + b + d) / 3;
  }

  let x0 = 0;
  let x1 = width;

  // 1. Left full-height dark decorative sidebar / outer dark margin (within x <= 32%)
  const leftLimitC = Math.floor(numCols * 0.32);
  let darkRun = 0;
  let rightmostDarkEndC = -1;
  for (let c = 0; c <= leftLimitC; c += 1) {
    if (colDarkFrac[c] >= 0.5 || smooth[c] < 100) {
      darkRun += 1;
      if (darkRun >= Math.max(3, Math.floor(numCols * 0.035))) {
        rightmostDarkEndC = c;
      }
    } else {
      darkRun = 0;
    }
  }
  if (rightmostDarkEndC >= 0) {
    // Advance across transition slope until we hit bright paper
    let edgeC = rightmostDarkEndC;
    while (edgeC < Math.floor(numCols * 0.34) && smooth[edgeC] < 155) {
      edgeC += 1;
    }
    x0 = Math.min(Math.floor(width * 0.33), edgeC * stepX + Math.round(width * 0.008));
  }

  // 2. Left vertical open-book spine/gutter shadow valley (in x ∈ [12%..30%])
  if (x0 < width * 0.1) {
    const searchStart = Math.floor(numCols * 0.12);
    const searchEnd = Math.floor(numCols * 0.30);
    let minVal = 999;
    let minC = -1;
    for (let c = searchStart; c <= searchEnd; c += 1) {
      if (smooth[c] < minVal) {
        minVal = smooth[c];
        minC = c;
      }
    }
    if (minC >= 0 && minVal <= 125) {
      let leftMax = 0;
      for (let c = Math.max(0, minC - Math.floor(numCols * 0.14)); c < Math.max(0, minC - 2); c += 1) {
        if (smooth[c] > leftMax) leftMax = smooth[c];
      }
      const rightSamples: number[] = [];
      for (let c = Math.min(numCols - 1, minC + Math.floor(numCols * 0.04)); c < Math.min(numCols, minC + Math.floor(numCols * 0.18)); c += 1) {
        rightSamples.push(smooth[c]);
      }
      rightSamples.sort((a, b) => a - b);
      const rightMed = rightSamples[Math.floor(rightSamples.length / 2)] ?? 0;
      if (leftMax - minVal >= 42 && rightMed - minVal >= 25) {
        x0 = Math.min(Math.floor(width * 0.32), minC * stepX + Math.round(width * 0.022));
      }
    }
  }

  // 3. Right vertical open-book spine/gutter shadow dropoff or facing page (in x ∈ [78%..97%])
  const coreStartC = Math.max(Math.floor((x0 / width) * numCols) + Math.floor(numCols * 0.08), Math.floor(numCols * 0.35));
  const coreEndC = Math.floor(numCols * 0.78);
  const coreSamples: number[] = [];
  for (let c = coreStartC; c < coreEndC; c += 1) {
    coreSamples.push(smooth[c]);
  }
  coreSamples.sort((a, b) => a - b);
  const mainPaperMed = coreSamples[Math.floor(coreSamples.length / 2)] ?? 200;

  const rightSearchStart = Math.floor(numCols * 0.78);
  const rightSearchEnd = Math.floor(numCols * 0.97);
  let dropRun = 0;
  let dropStartC = -1;
  for (let c = rightSearchStart; c <= rightSearchEnd; c += 1) {
    if (smooth[c] < mainPaperMed - 52 && smooth[c] < 168) {
      if (dropRun === 0) dropStartC = c;
      dropRun += 1;
      if (dropRun >= Math.max(2, Math.floor(numCols * 0.015))) {
        // Walk back slightly while paper is still noticeably darkening into the spine
        let edgeC = dropStartC;
        while (edgeC > rightSearchStart && smooth[edgeC - 1] < mainPaperMed - 28) {
          edgeC -= 1;
        }
        x1 = Math.max(Math.floor(width * 0.76), edgeC * stepX - Math.round(width * 0.005));
        break;
      }
    } else {
      dropRun = 0;
      dropStartC = -1;
    }
  }

  // Safety guard: never collapse primary page width below 55%
  if (x1 - x0 < width * 0.55) {
    return { x0: 0, x1: width };
  }
  return { x0, x1 };
}

/**
 * CDR Camera Photo Cleanup:
 * 1. Decodes .HEIC/.HEIF/JPEG/PNG, auto-orients, and strips ALL EXIF/GPS/ICC metadata.
 * 2. Isolates open-workbook facing pages & full-height dark sidebars to Daylight Ivory (`#FAF7F0`).
 * 3. Runs local-illumination division (`pixel / blurred_bg`) to erase uneven phone/hand shadows
 *    and reverse-page bleed-through while keeping crisp `#18181B` printed text & solid rules.
 * 4. Normalizes to `<= 1650x2135` and `<= 450 KB`.
 */
export async function cleanWorksheetPhotoBuffer(inputBuffer: Buffer): Promise<CleanedPhotoResult> {
  const { buffer: oriented } = await decodeInputImageBuffer(inputBuffer);
  const baseMeta = await sharp(oriented).metadata();
  const srcW = baseMeta.width ?? 1200;
  const srcH = baseMeta.height ?? 1550;

  // Preserve natural page aspect while fitting cleanly inside US Letter max dimensions
  const scale = Math.min(1, MAX_LETTER_WIDTH / srcW, MAX_LETTER_HEIGHT / srcH);
  const targetW = Math.max(600, Math.round(srcW * scale));
  const targetH = Math.max(600, Math.round(srcH * scale));

  const grayRaw = await sharp(oriented)
    .resize({ width: targetW, height: targetH, fit: 'inside' })
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height } = grayRaw.info;
  const gray = grayRaw.data;

  // Detect facing-page spine valleys & full-height dark sidebars BEFORE illumination division
  const bounds = detectWorkbookContentBounds(gray, width, height);

  // Local paper illumination background (explicit `.grayscale()` keeps 1-channel raw!)
  const blurSigma = Math.max(18, Math.min(32, Math.round(width / 48)));
  const bgRaw = await sharp(gray, { raw: { width, height, channels: 1 } })
    .blur(blurSigma)
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const bg = bgRaw.data;

  const rgbOut = Buffer.allocUnsafe(width * height * 3);
  const topEdgeGuard = Math.floor(height * 0.08);
  const bottomEdgeGuard = Math.floor(height * 0.94);

  for (let y = 0; y < height; y += 1) {
    const rowOff = y * width;
    const nearTopOrBottom = y < topEdgeGuard || y > bottomEdgeGuard;
    for (let x = 0; x < width; x += 1) {
      const i = rowOff + x;
      const j = i * 3;
      const bgVal = bg[i];

      // Mask out facing pages, dark decorative sidebars, and dark desk/book-edge triangles
      if (x < bounds.x0 || x >= bounds.x1 || bgVal < 72 || (nearTopOrBottom && bgVal < 112)) {
        rgbOut[j] = 250;
        rgbOut[j + 1] = 247;
        rgbOut[j + 2] = 240;
        continue;
      }

      const norm = Math.max(0, Math.min(255, Math.round((gray[i] / Math.max(30, bgVal)) * 255)));
      let t: number;
      if (norm >= 220) {
        t = 1;
      } else if (norm <= 145) {
        t = 0;
      } else {
        t = (norm - 145) / 75;
      }

      rgbOut[j] = Math.round(24 + t * (250 - 24));
      rgbOut[j + 1] = Math.round(24 + t * (247 - 24));
      rgbOut[j + 2] = Math.round(27 + t * (240 - 27));
    }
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
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();

  if (outBuf.length > TARGET_MAX_IMAGE_BYTES) {
    outBuf = await sharp(rgbOut, { raw: { width, height, channels: 3 } })
      .resize({ width: Math.min(1275, width), height: Math.min(1650, height), fit: 'inside' })
      .jpeg({ quality: 74, mozjpeg: true })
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

export async function ingestUploadedPdfBuffer(
  pdfBuffer: Buffer,
  titleHint = 'Uploaded Worksheet',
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
// Stage 3: Morphological Solid-Rule Detector, Word-Bank Table & Symbol Geometry
// ============================================================================

interface SolidHorizontalRule {
  id: number;
  x0: number;
  x1: number;
  yTop: number;
  yBottom: number;
  yMid: number;
  yLeft: number;
  yRight: number;
  width: number;
  slope: number;
  fillRatio: number;
  meanThickness: number;
  consumedByWordBank: boolean;
}

interface WordBankTable {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  words: string[];
}

interface PageMorphology {
  width: number;
  height: number;
  gray: Uint8Array;
  rules: SolidHorizontalRule[];
  wordBankTables: WordBankTable[];
  wordBank: string[];
}

const INK_THRESHOLD = 225;

function detectSolidHorizontalRules(gray: Uint8Array, width: number, height: number): SolidHorizontalRule[] {
  const maxRuleThickness = Math.max(9, Math.min(14, Math.round(height * 0.008)));
  const thinMask = new Uint8Array(width * height);

  // 1. Keep ONLY pixels belonging to thin vertical runs (1..maxRuleThickness px tall).
  //    This cleanly strips tall vertical table dividers, downward arrow stems, stars, and solid blobs!
  for (let x = 0; x < width; x += 1) {
    let y = 0;
    while (y < height) {
      if (gray[y * width + x] < INK_THRESHOLD) {
        const runStart = y;
        while (y < height && gray[y * width + x] < INK_THRESHOLD) {
          y += 1;
        }
        const runLen = y - runStart;
        if (runLen >= 1 && runLen <= maxRuleThickness) {
          for (let ry = runStart; ry < y; ry += 1) {
            thinMask[ry * width + x] = 1;
          }
        }
      } else {
        y += 1;
      }
    }
  }

  // 2. Bridge tiny horizontal gaps (<= 4px) left where a vertical arrow stem or table divider crossed the rule.
  //    (Dashed borders have 8..20px gaps and are NEVER bridged!)
  const bridged = new Uint8Array(thinMask);
  const maxBridgeGap = Math.max(3, Math.min(5, Math.round(width * 0.0035)));
  for (let y = 1; y < height - 1; y += 1) {
    const rowOff = y * width;
    let lastInkX = -100;
    for (let x = 0; x < width; x += 1) {
      if (thinMask[rowOff + x]) {
        const gap = x - lastInkX - 1;
        if (gap >= 1 && gap <= maxBridgeGap) {
          for (let gx = lastInkX + 1; gx < x; gx += 1) {
            bridged[rowOff + gx] = 1;
          }
        }
        lastInkX = x;
      }
    }
  }

  // 3. 8-connected components on bridged thinMask (naturally follows slightly curved/slanted workbook lines!)
  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(Math.min(width * height, 512 * 1024));
  const minRuleWidth = Math.max(36, Math.round(width * 0.032));
  const maxRuleWidth = Math.round(width * 0.72);
  const rules: SolidHorizontalRule[] = [];
  let nextRuleId = 1;

  for (let y = Math.floor(height * 0.06); y < Math.floor(height * 0.94); y += 1) {
    const rowOff = y * width;
    for (let x = 0; x < width; x += 1) {
      const startIdx = rowOff + x;
      if (!bridged[startIdx] || visited[startIdx]) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = startIdx;
      visited[startIdx] = 1;

      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      const ptsX: number[] = [];
      const ptsY: number[] = [];

      while (head < tail) {
        const cur = queue[head++];
        const cy = Math.floor(cur / width);
        const cx = cur - cy * width;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        ptsX.push(cx);
        ptsY.push(cy);

        for (let dy = -1; dy <= 1; dy += 1) {
          const ny = cy + dy;
          if (ny < 0 || ny >= height) continue;
          const nRow = ny * width;
          for (let dx = -1; dx <= 1; dx += 1) {
            if (dx === 0 && dy === 0) continue;
            const nx = cx + dx;
            if (nx < 0 || nx >= width) continue;
            const nIdx = nRow + nx;
            if (bridged[nIdx] && !visited[nIdx]) {
              visited[nIdx] = 1;
              if (tail < queue.length) {
                queue[tail++] = nIdx;
              }
            }
          }
        }
      }

      const compW = maxX - minX + 1;
      if (compW < minRuleWidth || compW > maxRuleWidth) continue;

      // Compute per-column vertical centroid & thickness
      const colSumY = new Float64Array(compW);
      const colCnt = new Uint16Array(compW);
      for (let k = 0; k < ptsX.length; k += 1) {
        const dx = ptsX[k] - minX;
        colSumY[dx] += ptsY[k];
        colCnt[dx] += 1;
      }

      let filledCols = 0;
      let sumX = 0;
      let sumY = 0;
      let sumXX = 0;
      let sumXY = 0;
      let totalThick = 0;

      for (let dx = 0; dx < compW; dx += 1) {
        if (colCnt[dx] > 0) {
          filledCols += 1;
          totalThick += colCnt[dx];
          const cy = colSumY[dx] / colCnt[dx];
          sumX += dx;
          sumY += cy;
          sumXX += dx * dx;
          sumXY += dx * cy;
        }
      }

      const fillRatio = filledCols / compW;
      const meanThickness = totalThick / Math.max(1, filledCols);
      if (fillRatio < 0.80 || meanThickness > 9.5) continue;

      // Fit y(dx) = intercept + slope * dx
      const denom = filledCols * sumXX - sumX * sumX;
      const slope = denom > 1e-6 ? (filledCols * sumXY - sumX * sumY) / denom : 0;
      const intercept = (sumY - slope * sumX) / Math.max(1, filledCols);
      if (Math.abs(slope) > 0.26) continue;

      // Check linearity residual & raw (unbridged) ink continuity along fitted line
      let absResidualSum = 0;
      let rawFilledCols = 0;
      for (let dx = 0; dx < compW; dx += 1) {
        const predY = intercept + slope * dx;
        if (colCnt[dx] > 0) {
          const cy = colSumY[dx] / colCnt[dx];
          absResidualSum += Math.abs(cy - predY);
        }
        const gx = minX + dx;
        const py = Math.round(predY);
        let hasRawInk = false;
        for (let oy = -3; oy <= 3; oy += 1) {
          const ry = py + oy;
          if (ry >= 0 && ry < height && gray[ry * width + gx] < INK_THRESHOLD) {
            hasRawInk = true;
            break;
          }
        }
        if (hasRawInk) rawFilledCols += 1;
      }

      const meanResidual = absResidualSum / Math.max(1, filledCols);
      const rawFillRatio = rawFilledCols / compW;
      if (meanResidual > 3.5 || rawFillRatio < 0.78) continue;

      const yLeft = intercept;
      const yRight = intercept + slope * (compW - 1);
      const yMid = (yLeft + yRight) / 2;

      rules.push({
        id: nextRuleId++,
        x0: minX,
        x1: maxX,
        yTop: Math.min(minY, Math.round(Math.min(yLeft, yRight))),
        yBottom: Math.max(maxY, Math.round(Math.max(yLeft, yRight))),
        yMid,
        yLeft,
        yRight,
        width: compW,
        slope,
        fillRatio: rawFillRatio,
        meanThickness,
        consumedByWordBank: false,
      });
    }
  }

  // Merge collinear fragments separated by small horizontal gap (e.g., faint spot in a long underline)
  rules.sort((a, b) => (Math.abs(a.yMid - b.yMid) <= 10 ? a.x0 - b.x0 : a.yMid - b.yMid));
  const merged: SolidHorizontalRule[] = [];
  for (const r of rules) {
    const prev = merged.find(
      (m) =>
        Math.abs(m.yRight - r.yLeft) <= 8 &&
        r.x0 >= m.x1 - 6 &&
        r.x0 <= m.x1 + Math.round(width * 0.012) &&
        Math.abs(m.slope - r.slope) <= 0.08,
    );
    if (prev) {
      prev.x1 = Math.max(prev.x1, r.x1);
      prev.width = prev.x1 - prev.x0 + 1;
      prev.yTop = Math.min(prev.yTop, r.yTop);
      prev.yBottom = Math.max(prev.yBottom, r.yBottom);
      prev.yRight = r.yRight;
      prev.yMid = (prev.yLeft + prev.yRight) / 2;
    } else {
      merged.push(r);
    }
  }

  return merged;
}

function countVerticalDividersBetween(
  gray: Uint8Array,
  width: number,
  height: number,
  x0: number,
  x1: number,
  yTop: number,
  yBot: number,
): number[] {
  const spanY = Math.max(1, yBot - yTop);
  const xs: number[] = [];
  let x = Math.max(0, x0 - 6);
  const limitX = Math.min(width - 1, x1 + 6);

  while (x <= limitX) {
    let hitRows = 0;
    for (let y = yTop + 2; y <= yBot - 2; y += 1) {
      if (y < 0 || y >= height) continue;
      const hasInk =
        gray[y * width + x] < 212 ||
        (x > 0 && gray[y * width + (x - 1)] < 212) ||
        (x + 1 < width && gray[y * width + (x + 1)] < 212);
      if (hasInk) hitRows += 1;
    }
    if (hitRows / spanY >= 0.62) {
      xs.push(x);
      x += 10; // Skip past same vertical border line
    } else {
      x += 1;
    }
  }
  return xs;
}

function detectWordBankTables(
  gray: Uint8Array,
  width: number,
  height: number,
  rules: SolidHorizontalRule[],
  ocrWords: OcrWordBox[],
): WordBankTable[] {
  const tables: WordBankTable[] = [];

  for (let i = 0; i < rules.length; i += 1) {
    const top = rules[i];
    if (top.consumedByWordBank || top.width < width * 0.16) continue;

    for (let j = i + 1; j < rules.length; j += 1) {
      const bot = rules[j];
      if (bot.consumedByWordBank || bot.width < width * 0.16) continue;

      const boxH = bot.yMid - top.yMid;
      if (boxH < height * 0.025 || boxH > height * 0.14) continue;

      const interX0 = Math.max(top.x0, bot.x0);
      const interX1 = Math.min(top.x1, bot.x1);
      const overlap = Math.max(0, interX1 - interX0);
      if (overlap < Math.min(top.width, bot.width) * 0.65) continue;

      const boxX0 = Math.min(top.x0, bot.x0);
      let boxX1 = Math.max(top.x1, bot.x1);
      const dividers = countVerticalDividersBetween(
        gray,
        width,
        height,
        boxX0,
        boxX1,
        Math.round(top.yMid),
        Math.round(bot.yMid),
      );
      if (dividers.length < 2) continue;

      // Extend right boundary to include a rightmost cell whose faint outer border washed out near a curved book edge
      const yInset = Math.max(3, Math.round(boxH * 0.08));
      const extendedRightLimit = Math.min(width, boxX1 + Math.round(width * 0.22));
      const insideWords = ocrWords
        .filter((w) => {
          const cx = (w.x0 + w.x1) / 2;
          const cy = (w.y0 + w.y1) / 2;
          const cleaned = w.text.trim();
          return (
            cx >= boxX0 + 4 &&
            cx <= extendedRightLimit &&
            cy >= top.yMid + yInset &&
            cy <= bot.yMid - yInset &&
            w.conf >= 55 &&
            /^[A-Za-z][A-Za-z'-]{2,20}$/.test(cleaned)
          );
        })
        .sort((a, b) => a.x0 - b.x0);

      if (insideWords.length < 2) continue;

      for (const w of insideWords) {
        if (w.x1 + 24 > boxX1) {
          boxX1 = Math.min(width, w.x1 + 24);
        }
      }

      top.consumedByWordBank = true;
      bot.consumedByWordBank = true;
      // Consume any additional fragment rules along the same top/bottom border
      for (const r of rules) {
        if (
          !r.consumedByWordBank &&
          r.x0 >= boxX0 - 12 &&
          r.x1 <= boxX1 + 12 &&
          (Math.abs(r.yMid - top.yMid) <= 10 || Math.abs(r.yMid - bot.yMid) <= 10)
        ) {
          r.consumedByWordBank = true;
        }
      }

      const uniqueWords = Array.from(
        new Set(insideWords.map((w) => w.text.trim().toLowerCase().replace(/[^a-z'-]/g, '')).filter(Boolean)),
      );
      tables.push({
        x0: boxX0,
        y0: Math.round(top.yMid) - 4,
        x1: boxX1,
        y1: Math.round(bot.yMid) + 4,
        words: uniqueWords,
      });
      break;
    }
  }

  return tables;
}

async function analyzePageMorphology(
  cleanedBuffer: Buffer,
  ocrWords: OcrWordBox[],
): Promise<PageMorphology> {
  const raw = await sharp(cleanedBuffer).grayscale().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = raw.info;
  const gray = raw.data;

  const rules = detectSolidHorizontalRules(gray, width, height);
  const wordBankTables = detectWordBankTables(gray, width, height, rules, ocrWords);
  const wordBank = Array.from(new Set(wordBankTables.flatMap((t) => t.words)));

  return { width, height, gray, rules, wordBankTables, wordBank };
}

function hasDownwardPointerArrow(
  gray: Uint8Array,
  width: number,
  height: number,
  rule: SolidHorizontalRule,
): boolean {
  const xStart = Math.max(0, Math.round(rule.x0 + rule.width * 0.12));
  const xEnd = Math.min(width - 1, Math.round(rule.x1 - rule.width * 0.12));
  const yStart = Math.min(height - 1, Math.round(rule.yBottom + 3));
  const yEnd = Math.min(height - 1, Math.round(rule.yBottom + height * 0.055));
  const minStemLen = Math.max(14, Math.round(height * 0.012));

  for (let x = xStart; x <= xEnd; x += 1) {
    let run = 0;
    for (let y = yStart; y <= yEnd; y += 1) {
      const hit =
        gray[y * width + x] < INK_THRESHOLD ||
        (x > 0 && gray[y * width + (x - 1)] < INK_THRESHOLD) ||
        (x + 1 < width && gray[y * width + (x + 1)] < INK_THRESHOLD);
      if (hit) {
        run += 1;
        if (run >= minStemLen) return true;
      } else {
        run = 0;
      }
    }
  }
  return false;
}

function hasAdjacentCompactSymbol(
  gray: Uint8Array,
  width: number,
  height: number,
  rule: SolidHorizontalRule,
): boolean {
  // Check immediately left AND immediately right of the rule for a dense compact symbol (e.g. capital star ✪)
  const searchW = Math.round(width * 0.09);
  const searchH = Math.round(height * 0.06);

  const zones = [
    {
      x0: Math.max(0, rule.x0 - searchW),
      x1: Math.max(0, rule.x0 - 3),
      y0: Math.max(0, Math.round(rule.yLeft - searchH * 0.72)),
      y1: Math.min(height - 1, Math.round(rule.yLeft + searchH * 0.35)),
    },
    {
      x0: Math.min(width - 1, rule.x1 + 3),
      x1: Math.min(width - 1, rule.x1 + searchW),
      y0: Math.max(0, Math.round(rule.yRight - searchH * 0.72)),
      y1: Math.min(height - 1, Math.round(rule.yRight + searchH * 0.35)),
    },
  ];

  for (const z of zones) {
    if (z.x1 - z.x0 < 20 || z.y1 - z.y0 < 20) continue;
    let minX = z.x1;
    let maxX = z.x0;
    let minY = z.y1;
    let maxY = z.y0;
    let ink = 0;
    for (let y = z.y0; y <= z.y1; y += 1) {
      const rowOff = y * width;
      for (let x = z.x0; x <= z.x1; x += 1) {
        if (gray[rowOff + x] < 185) {
          ink += 1;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (ink < 180) continue;
    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    const aspect = bw / Math.max(1, bh);
    const fill = ink / Math.max(1, bw * bh);
    if (bw >= 24 && bw <= 105 && bh >= 24 && bh <= 105 && aspect >= 0.65 && aspect <= 1.5 && fill >= 0.22) {
      return true;
    }
  }
  return false;
}

function measureRegionInkBands(
  gray: Uint8Array,
  width: number,
  height: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
): Array<{ y0: number; y1: number; inkPixels: number }> {
  const rx0 = Math.max(0, Math.floor(x0));
  const rx1 = Math.min(width - 1, Math.ceil(x1));
  const ry0 = Math.max(0, Math.floor(y0));
  const ry1 = Math.min(height - 1, Math.ceil(y1));

  const bands: Array<{ y0: number; y1: number; inkPixels: number }> = [];
  let inBand = false;
  let bStart = ry0;
  let bInk = 0;

  for (let y = ry0; y <= ry1; y += 1) {
    let rowInk = 0;
    const off = y * width;
    for (let x = rx0; x <= rx1; x += 1) {
      if (gray[off + x] < 185) rowInk += 1;
    }
    if (rowInk >= 2) {
      if (!inBand) {
        inBand = true;
        bStart = y;
        bInk = 0;
      }
      bInk += rowInk;
    } else if (inBand) {
      inBand = false;
      if (y - bStart >= 4 && bInk >= 14) {
        bands.push({ y0: bStart, y1: y - 1, inkPixels: bInk });
      }
    }
  }
  if (inBand && ry1 - bStart >= 4 && bInk >= 14) {
    bands.push({ y0: bStart, y1: ry1, inkPixels: bInk });
  }

  // Merge tiny vertical gaps (<= 5px) within the same glyph line
  const merged: Array<{ y0: number; y1: number; inkPixels: number }> = [];
  for (const b of bands) {
    const prev = merged[merged.length - 1];
    if (prev && b.y0 - prev.y1 <= 5) {
      prev.y1 = b.y1;
      prev.inkPixels += b.inkPixels;
    } else {
      merged.push({ ...b });
    }
  }
  return merged;
}

// ============================================================================
// Stage 4: OCR Glyph Disambiguation, Targeted Crop Fusion & Answer Solvers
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
  const meta = await sharp(imageBuffer).metadata();
  const imgW = meta.width ?? 1200;
  const imgH = meta.height ?? 1550;
  const res = await runLocalOcr(imageBuffer, { psm: [6, 11], timeoutMs: 8000 });
  if (res.engine === 'fallback') return null;
  return res.words.map((w) => ({
    page: pageIndex,
    text: w.text,
    xPct: Number(clamp01(w.x0 / imgW).toFixed(4)),
    yPct: Number(clamp01(w.y0 / imgH).toFixed(4)),
    wPct: Number(clamp01(w.width / imgW).toFixed(4)),
    hPct: Number(clamp01(w.height / imgH).toFixed(4)),
    lineKey: `${pageIndex}:${w.lineKey}`,
    conf: w.conf,
  }));
}

/**
 * Normalizes common OCR digit confusions inside numeric/math regions
 * (e.g., Math-U-See straight-stem `9` -> `q`, open-top `4` -> `y`/`H`, `O` -> `0`, `l`/`I` -> `1`).
 */
export function normalizeNumericGlyphs(raw: string): string {
  return raw
    .replace(/[qQg]/g, '9')
    .replace(/[OoD]/g, '0')
    .replace(/[lI|!]/g, '1')
    .replace(/[Ss]/g, '5')
    .replace(/B/g, '8')
    .replace(/[Zz]/g, '2')
    .replace(/[hHyA]/g, '4');
}

function parseUnsignedIntFromMathText(raw: string): number | null {
  const normalized = normalizeNumericGlyphs(raw).replace(/[^0-9]/g, '');
  if (!normalized || normalized.length > 5) return null;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

function parseHorizontalEquation(raw: string): { itemNum?: number; a: number; op: '+' | '-'; b: number } | null {
  // Strip optional leading item number like "9.", "10.", "11,"
  let cleaned = raw.trim().replace(/[—–−]/g, '-').replace(/[t†]/g, '+');
  let itemNum: number | undefined;
  const itemMatch = /^(\d{1,2})\s*[.,)]\s*(.+)$/.exec(cleaned);
  if (itemMatch) {
    itemNum = Number(itemMatch[1]);
    cleaned = itemMatch[2].trim();
  } else {
    // Also strip a space-separated leading item number when OCR drops the period (e.g., "9 7 + 2 =")
    const spaceItemMatch = /^(\d{1,2})\s+([0-9qQgOoDlI|!SsBZzHhAy]{1,4}\s*[+\-]\s*[0-9qQgOoDlI|!SsBZzHhAy]{1,4}\s*=.*)$/.exec(cleaned);
    if (spaceItemMatch) {
      itemNum = Number(spaceItemMatch[1]);
      cleaned = spaceItemMatch[2].trim();
    }
  }
  const eqMatch = /([0-9qQgOoDlI|!SsBZzHhAy]{1,4})\s*([+\-])\s*([0-9qQgOoDlI|!SsBZzHhAy]{1,4})\s*=/.exec(cleaned);
  if (!eqMatch) return null;
  const a = parseUnsignedIntFromMathText(eqMatch[1]);
  const op = eqMatch[2] as '+' | '-';
  const b = parseUnsignedIntFromMathText(eqMatch[3]);
  if (a === null || b === null) return null;
  return { itemNum, a, op, b };
}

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

function buildVocabHints(promptText: string, wordBank: string[]): [string, string, string] {
  const bankList = wordBank.length > 0 ? wordBank.join(', ') : 'the word bank';
  return [
    `Look at the word bank (${bankList}) — which word fits the meaning of this clue?`,
    `Re-read the clue carefully: "${promptText.slice(0, 60)}" and test each word in the blank.`,
    `Say the completed sentence out loud to check that it makes sense!`,
  ];
}

function scoreWordBankMatch(clueText: string, word: string): number {
  const c = clueText.toLowerCase();
  const w = word.toLowerCase();
  let score = 0;

  if (w === 'state') {
    if (/\bpart\s+of\s+a\s+country\b/.test(c)) score += 10;
    if (/\bcountry\b/.test(c)) score += 5;
    if (/\bpart\b/.test(c)) score += 3;
    if (/\bregion\b|\bnation\b|\bfifty\b/.test(c)) score += 3;
  } else if (w === 'border') {
    if (/\bline\s+between\b/.test(c)) score += 10;
    if (/\btwo\s+places\b/.test(c)) score += 6;
    if (/\bline\b|\bboundary\b|\bedge\b|\bseparat/.test(c)) score += 4;
    if (/\boutside\b|\bdashed\b|\barrow\b/.test(c)) score += 4;
  } else if (w === 'capital') {
    if (/\bspecial\s+city\b/.test(c)) score += 10;
    if (/\bcity\b/.test(c)) score += 6;
    if (/\bspecial\b|\bleaders\b|\bgovernment\b|\bstar\b/.test(c)) score += 4;
  } else {
    // Generic overlap scoring for any other word bank term
    if (c.includes(w)) score += 2;
  }
  return score;
}

async function createPaddedCropBuffer(
  gray: Uint8Array,
  imgW: number,
  imgH: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  scale = 3,
  deskewDeg = 0,
): Promise<Buffer | null> {
  const cx0 = Math.max(0, Math.floor(x0));
  const cy0 = Math.max(0, Math.floor(y0));
  const cx1 = Math.min(imgW, Math.ceil(x1));
  const cy1 = Math.min(imgH, Math.ceil(y1));
  const cw = cx1 - cx0;
  const ch = cy1 - cy0;
  if (cw < 6 || ch < 6) return null;

  const crop = Buffer.allocUnsafe(cw * ch);
  for (let y = 0; y < ch; y += 1) {
    const srcOff = (cy0 + y) * imgW + cx0;
    for (let x = 0; x < cw; x += 1) {
      crop[y * cw + x] = gray[srcOff + x];
    }
  }

  let pipe = sharp(crop, { raw: { width: cw, height: ch, channels: 1 } })
    .resize({ width: cw * scale, height: ch * scale, kernel: 'cubic' });

  if (Math.abs(deskewDeg) >= 1.2) {
    pipe = pipe.rotate(deskewDeg, { background: { r: 255, g: 255, b: 255, alpha: 1 } });
  }

  return pipe
    .grayscale()
    .threshold(184)
    .extend({ top: 30, bottom: 30, left: 32, right: 32, background: { r: 255, g: 255, b: 255, alpha: 1 } })
    .grayscale()
    .png()
    .toBuffer();
}

/**
 * Splits a bottom operand row (e.g., `+   5` or `+ 300`) into its operator (`+` vs `-`)
 * and the horizontal bounds of the bottom numeric digits using ink column clusters.
 */
function splitBottomOperandRow(
  gray: Uint8Array,
  width: number,
  height: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
): { operator: '+' | '-'; numX0: number; numX1: number } {
  const rx0 = Math.max(0, Math.floor(x0));
  const rx1 = Math.min(width - 1, Math.ceil(x1));
  const ry0 = Math.max(0, Math.floor(y0));
  const ry1 = Math.min(height - 1, Math.ceil(y1));

  // Find contiguous horizontal ink clusters in [rx0..rx1]
  const clusters: Array<{ x0: number; x1: number; minY: number; maxY: number; ink: number }> = [];
  let inCluster = false;
  let cX0 = rx0;
  let cMinY = ry1;
  let cMaxY = ry0;
  let cInk = 0;

  for (let x = rx0; x <= rx1; x += 1) {
    let colInk = 0;
    let colMinY = ry1;
    let colMaxY = ry0;
    for (let y = ry0; y <= ry1; y += 1) {
      if (gray[y * width + x] < 185) {
        colInk += 1;
        if (y < colMinY) colMinY = y;
        if (y > colMaxY) colMaxY = y;
      }
    }
    if (colInk > 0) {
      if (!inCluster) {
        inCluster = true;
        cX0 = x;
        cMinY = colMinY;
        cMaxY = colMaxY;
        cInk = 0;
      } else {
        if (colMinY < cMinY) cMinY = colMinY;
        if (colMaxY > cMaxY) cMaxY = colMaxY;
      }
      cInk += colInk;
    } else if (inCluster) {
      inCluster = false;
      if (cInk >= 6) {
        clusters.push({ x0: cX0, x1: x - 1, minY: cMinY, maxY: cMaxY, ink: cInk });
      }
    }
  }
  if (inCluster && cInk >= 6) {
    clusters.push({ x0: cX0, x1: rx1, minY: cMinY, maxY: cMaxY, ink: cInk });
  }

  if (clusters.length >= 2) {
    const first = clusters[0];
    const firstH = first.maxY - first.minY + 1;
    const firstW = first.x1 - first.x0 + 1;
    const operator: '+' | '-' = firstH >= Math.max(7, firstW * 0.55) ? '+' : '-';
    const restX0 = clusters[1].x0;
    const restX1 = clusters[clusters.length - 1].x1;
    return { operator, numX0: restX0 - 4, numX1: restX1 + 4 };
  }

  return { operator: '+', numX0: rx0, numX1: rx1 };
}

type ClassifiedRuleKind =
  | 'vertical_sum_bar'
  | 'equation_underline'
  | 'inline_sentence_blank'
  | 'diagram_callout_line';

interface ClassifiedRuleCandidate {
  page: number;
  rule: SolidHorizontalRule;
  kind: ClassifiedRuleKind;
  itemNumber?: number;
  promptText: string;
  topNum?: number;
  bottomNum?: number;
  operator?: '+' | '-';
  diagramClue?: 'border_arrow' | 'capital_star' | 'unknown';
  topBand?: { x0: number; y0: number; x1: number; y1: number };
  bottomNumBand?: { x0: number; y0: number; x1: number; y1: number };
  eqLeftBand?: { x0: number; y0: number; x1: number; y1: number };
}

function rectsIoU(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
): number {
  const ix0 = Math.max(a.x, b.x);
  const iy0 = Math.max(a.y, b.y);
  const ix1 = Math.min(a.x + a.w, b.x + b.w);
  const iy1 = Math.min(a.y + a.h, b.y + b.h);
  if (ix1 <= ix0 || iy1 <= iy0) return 0;
  const inter = (ix1 - ix0) * (iy1 - iy0);
  const areaA = Math.max(1e-6, a.w * a.h);
  const areaB = Math.max(1e-6, b.w * b.h);
  return inter / (areaA + areaB - inter);
}

function resolveOverlapFreeRects(fields: WorksheetFieldSpec[]): void {
  for (let i = 0; i < fields.length; i += 1) {
    for (let j = i + 1; j < fields.length; j += 1) {
      const a = fields[i];
      const b = fields[j];
      if (a.page !== b.page) continue;
      if (rectsIoU(a.rectPct, b.rectPct) === 0) continue;

      // Shrink slightly along the axis with larger separation to guarantee exact 0 overlap
      const aCx = a.rectPct.x + a.rectPct.w / 2;
      const bCx = b.rectPct.x + b.rectPct.w / 2;
      const aCy = a.rectPct.y + a.rectPct.h / 2;
      const bCy = b.rectPct.y + b.rectPct.h / 2;

      if (Math.abs(aCx - bCx) >= Math.abs(aCy - bCy)) {
        const left = a.rectPct.x <= b.rectPct.x ? a : b;
        const right = left === a ? b : a;
        const mid = (left.rectPct.x + left.rectPct.w + right.rectPct.x) / 2;
        left.rectPct.w = Number(Math.max(0.02, mid - 0.002 - left.rectPct.x).toFixed(4));
        const newRightX = Math.max(right.rectPct.x, mid + 0.002);
        right.rectPct.w = Number(Math.max(0.02, right.rectPct.x + right.rectPct.w - newRightX).toFixed(4));
        right.rectPct.x = Number(newRightX.toFixed(4));
      } else {
        const top = a.rectPct.y <= b.rectPct.y ? a : b;
        const bot = top === a ? b : a;
        const mid = (top.rectPct.y + top.rectPct.h + bot.rectPct.y) / 2;
        top.rectPct.h = Number(Math.max(0.015, mid - 0.002 - top.rectPct.y).toFixed(4));
        const newBotY = Math.max(bot.rectPct.y, mid + 0.002);
        bot.rectPct.h = Number(Math.max(0.015, bot.rectPct.y + bot.rectPct.h - newBotY).toFixed(4));
        bot.rectPct.y = Number(newBotY.toFixed(4));
      }
    }
  }
}

async function extractFromMorphologyAndOcr(
  pageIndex: number,
  morph: PageMorphology,
  ocrWords: OcrWordBox[],
): Promise<{
  fields: WorksheetFieldSpec[];
  answerKey: WorksheetAnswerKeyEntry[];
  wordBank: string[];
  subject: string;
  skillTag: string;
  titleGuess: string | null;
}> {
  const { width: W, height: H, gray, rules, wordBankTables, wordBank } = morph;
  const activeRules = rules.filter((r) => {
    if (r.consumedByWordBank || r.yMid < H * 0.09 || r.yMid > H * 0.92) return false;
    if (
      wordBankTables.some(
        (tb) => r.x0 < tb.x1 + 6 && r.x1 > tb.x0 - 6 && r.yMid >= tb.y0 - 8 && r.yMid <= tb.y1 + 8,
      )
    ) {
      return false;
    }
    // Reject false horizontal segments sitting directly inside printed alphabetic words (e.g. serif baselines)
    const overlapsPrintedWord = ocrWords.some((w) => {
      if (w.conf < 55 || !/[A-Za-z]{2,}/.test(w.text)) return false;
      if (r.yMid < w.y0 - 2 || r.yMid > w.y1 + 2) return false;
      const inter = Math.min(r.x1, w.x1) - Math.max(r.x0, w.x0);
      return inter >= r.width * 0.4;
    });
    return !overlapsPrintedWord;
  });

  if (activeRules.length === 0) {
    return {
      fields: [],
      answerKey: [],
      wordBank,
      subject: 'math',
      skillTag: 'general_practice',
      titleGuess: null,
    };
  }

  const candidates: ClassifiedRuleCandidate[] = [];
  const cropTasks: OcrCropTask[] = [];

  for (const rule of activeRules) {
    // 1. Collect OCR tokens on the same horizontal baseline to the left and right of this rule
    const sameRowLeft = ocrWords
      .filter((w) => {
        const wy = (w.y0 + w.y1) / 2;
        return (
          w.x1 <= rule.x0 + 18 &&
          w.x1 >= rule.x0 - W * 0.25 &&
          Math.abs(wy - (rule.yLeft - H * 0.007)) <= H * 0.025
        );
      })
      .sort((a, b) => a.x0 - b.x0);

    const sameRowRightAll = ocrWords
      .filter((w) => {
        const wy = (w.y0 + w.y1) / 2;
        return (
          w.x0 >= rule.x1 - 14 &&
          w.x0 <= rule.x1 + W * 0.36 &&
          Math.abs(wy - (rule.yRight - H * 0.007)) <= H * 0.025
        );
      })
      .sort((a, b) => a.x0 - b.x0);

    // Only chain contiguous inline text immediately to the right of the rule (never jump across a 2-col gutter!)
    const sameRowRight: OcrWordBox[] = [];
    if (sameRowRightAll.length > 0 && sameRowRightAll[0].x0 - rule.x1 <= W * 0.06) {
      sameRowRight.push(sameRowRightAll[0]);
      for (let wi = 1; wi < sameRowRightAll.length; wi += 1) {
        if (sameRowRightAll[wi].x0 - sameRowRight[sameRowRight.length - 1].x1 <= W * 0.065) {
          sameRowRight.push(sameRowRightAll[wi]);
        } else {
          break;
        }
      }
    }

    const leftText = sameRowLeft.map((w) => w.text).join(' ').trim();
    const rightText = sameRowRight.map((w) => w.text).join(' ').trim();

    // Check A: Equation underline (`9. 7 + 2 = _____`)
    const hasEqualsLeft = /=/.test(leftText) || /\d\s*[+\-]\s*\d/.test(leftText);
    const leftInkBands = measureRegionInkBands(
      gray,
      W,
      H,
      rule.x0 - W * 0.16,
      rule.x0 - 4,
      rule.yLeft - H * 0.028,
      rule.yLeft + H * 0.008,
    );

    if (hasEqualsLeft && rightText.length === 0) {
      const parsed = parseHorizontalEquation(leftText);
      const eqLeftBand = {
        x0: rule.x0 - W * 0.22,
        y0: rule.yLeft - H * 0.048,
        x1: rule.x0 + 4,
        y1: rule.yLeft + H * 0.015,
      };
      const cand: ClassifiedRuleCandidate = {
        page: pageIndex,
        rule,
        kind: 'equation_underline',
        itemNumber: parsed?.itemNum,
        promptText: parsed ? `${parsed.a} ${parsed.op} ${parsed.b}` : leftText,
        topNum: parsed?.a,
        bottomNum: parsed?.b,
        operator: parsed?.op,
        eqLeftBand,
      };
      if (parsed === null) {
        const deskewDeg = (-Math.atan(rule.slope) * 180) / Math.PI;
        const crop = await createPaddedCropBuffer(
          gray,
          W,
          H,
          eqLeftBand.x0,
          eqLeftBand.y0,
          eqLeftBand.x1,
          eqLeftBand.y1,
          3,
          deskewDeg,
        );
        if (crop) {
          cropTasks.push({ id: `eq_${rule.id}`, imageBuffer: crop, psm: 7, whitelist: '0123456789+-=., ' });
        }
      }
      candidates.push(cand);
      continue;
    }

    // Check B: Inline sentence blank (`1. A _________ is part of a country.`)
    const rightAlphaWords = sameRowRight.filter((w) => /[A-Za-z]{2,}/.test(w.text));
    const leftAlphaWords = sameRowLeft.filter((w) => /[A-Za-z]/.test(w.text));
    if (rightAlphaWords.length >= 1 && (leftAlphaWords.length >= 1 || rule.width >= W * 0.14)) {
      // Also gather a wrapped continuation line directly beneath (e.g. "two places.") if it has no leading item number
      const nextLineWords = ocrWords
        .filter((w) => {
          const wy = (w.y0 + w.y1) / 2;
          return (
            w.x0 >= rule.x0 - W * 0.12 &&
            w.x0 <= rule.x1 + W * 0.35 &&
            wy > rule.yMid + H * 0.012 &&
            wy <= rule.yMid + H * 0.042 &&
            !/^\d+[.)]?$/.test(w.text)
          );
        })
        .sort((a, b) => a.x0 - b.x0);

      const contText = nextLineWords.map((w) => w.text).join(' ').trim();
      const fullSentence = `${leftText} _____ ${rightText}${contText ? ` ${contText}` : ''}`.trim();
      const numMatch = /^(\d{1,2})\b/.exec(leftText);

      candidates.push({
        page: pageIndex,
        rule,
        kind: 'inline_sentence_blank',
        itemNumber: numMatch ? Number(numMatch[1]) : undefined,
        promptText: fullSentence,
      });
      continue;
    }

    // Check C: Diagram / map callout line (downward pointer arrow OR adjacent compact star/circle icon)
    const hasArrow = hasDownwardPointerArrow(gray, W, H, rule);
    const hasStar = !hasArrow && hasAdjacentCompactSymbol(gray, W, H, rule);
    const aboveBands = measureRegionInkBands(
      gray,
      W,
      H,
      rule.x0 - W * 0.015,
      rule.x1 + W * 0.015,
      rule.yTop - H * 0.105,
      rule.yTop - 5,
    );

    if (hasArrow || hasStar) {
      candidates.push({
        page: pageIndex,
        rule,
        kind: 'diagram_callout_line',
        promptText: hasArrow ? 'Map border callout' : 'Map capital callout',
        diagramClue: hasArrow ? 'border_arrow' : 'capital_star',
      });
      continue;
    }

    // Check D: Vertical stacked math sum bar (`5 / + 5 / _____`, `200 / + 300 / _____`)
    if (aboveBands.length >= 2) {
      // Take the two lowest ink bands directly above the sum bar (top operand & bottom operand)
      const bottomBand = aboveBands[aboveBands.length - 1];
      const topBand = aboveBands[aboveBands.length - 2];

      // Confirm vertical separation looks like stacked arithmetic (not random far-away header text)
      const gapBetweenRows = bottomBand.y0 - topBand.y1;
      const distBottomToBar = rule.yTop - bottomBand.y1;
      if (gapBetweenRows <= H * 0.045 && distBottomToBar <= H * 0.032) {
        const split = splitBottomOperandRow(
          gray,
          W,
          H,
          rule.x0 - W * 0.01,
          rule.x1 + W * 0.01,
          bottomBand.y0,
          bottomBand.y1,
        );

        // Find tight horizontal bounds of top operand ink
        let topX0 = rule.x1;
        let topX1 = rule.x0;
        for (let y = topBand.y0; y <= topBand.y1; y += 1) {
          const off = y * W;
          for (let x = Math.max(0, rule.x0 - 8); x <= Math.min(W - 1, rule.x1 + 8); x += 1) {
            if (gray[off + x] < 185) {
              if (x < topX0) topX0 = x;
              if (x > topX1) topX1 = x;
            }
          }
        }

        // Check full-page OCR words inside topBand and bottomBand first
        const topOcr = ocrWords
          .filter((w) => {
            const cx = (w.x0 + w.x1) / 2;
            const cy = (w.y0 + w.y1) / 2;
            return cx >= rule.x0 - 15 && cx <= rule.x1 + 15 && cy >= topBand.y0 - 8 && cy <= topBand.y1 + 8;
          })
          .sort((a, b) => a.x0 - b.x0);
        const botOcr = ocrWords
          .filter((w) => {
            const cx = (w.x0 + w.x1) / 2;
            const cy = (w.y0 + w.y1) / 2;
            return cx >= split.numX0 - 10 && cx <= split.numX1 + 10 && cy >= bottomBand.y0 - 8 && cy <= bottomBand.y1 + 8;
          })
          .sort((a, b) => a.x0 - b.x0);

        const topNum = topOcr.length > 0 ? parseUnsignedIntFromMathText(topOcr.map((w) => w.text).join('')) : null;
        const botNum = botOcr.length > 0 ? parseUnsignedIntFromMathText(botOcr.map((w) => w.text).join('')) : null;

        // Find optional item number to the left of the vertical problem
        const itemTok = ocrWords.find((w) => {
          const cy = (w.y0 + w.y1) / 2;
          return (
            w.x1 <= rule.x0 + 6 &&
            w.x0 >= rule.x0 - W * 0.14 &&
            cy >= topBand.y0 - 16 &&
            cy <= bottomBand.y1 + 8 &&
            /^\d{1,2}[.,)]?$/.test(w.text)
          );
        });
        const itemNum = itemTok ? Number(itemTok.text.replace(/[^0-9]/g, '')) : undefined;

        const topRect = { x0: topX0 - 6, y0: topBand.y0 - 5, x1: topX1 + 6, y1: topBand.y1 + 5 };
        const botRect = { x0: split.numX0 - 4, y0: bottomBand.y0 - 5, x1: split.numX1 + 4, y1: bottomBand.y1 + 5 };

        // Queue crisp 3x binarized targeted crops for isolated digits or low-confidence operands
        const topConf = topOcr.length > 0 ? Math.min(...topOcr.map((w) => w.conf)) : 0;
        const botConf = botOcr.length > 0 ? Math.min(...botOcr.map((w) => w.conf)) : 0;
        const deskewDeg = (-Math.atan(rule.slope) * 180) / Math.PI;
        if (topNum === null || topConf < 88) {
          const cTop = await createPaddedCropBuffer(
            gray,
            W,
            H,
            topRect.x0,
            topRect.y0,
            topRect.x1,
            topRect.y1,
            3,
            deskewDeg,
          );
          if (cTop) {
            cropTasks.push({ id: `vtop_${rule.id}`, imageBuffer: cTop, psm: 6, whitelist: '0123456789' });
          }
        }
        if (botNum === null || botConf < 88) {
          const cBot = await createPaddedCropBuffer(
            gray,
            W,
            H,
            botRect.x0,
            botRect.y0,
            botRect.x1,
            botRect.y1,
            3,
            deskewDeg,
          );
          if (cBot) {
            cropTasks.push({ id: `vbot_${rule.id}`, imageBuffer: cBot, psm: 6, whitelist: '0123456789' });
          }
        }

        candidates.push({
          page: pageIndex,
          rule,
          kind: 'vertical_sum_bar',
          itemNumber: itemNum,
          promptText: topNum !== null && botNum !== null ? `${topNum} ${split.operator} ${botNum}` : 'Vertical arithmetic',
          topNum: topNum ?? undefined,
          bottomNum: botNum ?? undefined,
          operator: split.operator,
          topBand: topRect,
          bottomNumBand: botRect,
        });
        continue;
      }
    }

    // Fallback check: horizontal equation whose '=' was missed by full-page OCR (only ink to the left, empty right)
    if (leftInkBands.length >= 1 && rightText.length === 0 && aboveBands.length < 2) {
      const eqLeftBand = {
        x0: rule.x0 - W * 0.22,
        y0: rule.yLeft - H * 0.048,
        x1: rule.x0 + 4,
        y1: rule.yLeft + H * 0.015,
      };
      const deskewDeg = (-Math.atan(rule.slope) * 180) / Math.PI;
      const crop = await createPaddedCropBuffer(
        gray,
        W,
        H,
        eqLeftBand.x0,
        eqLeftBand.y0,
        eqLeftBand.x1,
        eqLeftBand.y1,
        3,
        deskewDeg,
      );
      if (crop) {
        cropTasks.push({ id: `eq_${rule.id}`, imageBuffer: crop, psm: 7, whitelist: '0123456789+-=., ' });
      }
      candidates.push({
        page: pageIndex,
        rule,
        kind: 'equation_underline',
        promptText: leftText || 'Horizontal equation',
        eqLeftBand,
      });
    }
  }

  // Run all queued targeted region crops in ONE fast batched local OCR session
  if (cropTasks.length > 0) {
    const cropResults = await runLocalOcrCrops(cropTasks, 8000);
    for (const c of candidates) {
      if (c.kind === 'vertical_sum_bar') {
        const rawTop = cropResults[`vtop_${c.rule.id}`];
        const rawBot = cropResults[`vbot_${c.rule.id}`];
        if (rawTop) {
          const parsedTop = parseUnsignedIntFromMathText(rawTop);
          if (parsedTop !== null) c.topNum = parsedTop;
        }
        if (rawBot) {
          const parsedBot = parseUnsignedIntFromMathText(rawBot);
          if (parsedBot !== null) c.bottomNum = parsedBot;
        }
        if (c.topNum !== undefined && c.bottomNum !== undefined) {
          c.promptText = `${c.topNum} ${c.operator ?? '+'} ${c.bottomNum}`;
        }
      } else if (c.kind === 'equation_underline') {
        const rawEq = cropResults[`eq_${c.rule.id}`];
        if (rawEq) {
          const parsed = parseHorizontalEquation(rawEq);
          if (parsed) {
            c.topNum = parsed.a;
            c.bottomNum = parsed.b;
            c.operator = parsed.op;
            if (parsed.itemNum && !c.itemNumber) c.itemNumber = parsed.itemNum;
            c.promptText = `${parsed.a} ${parsed.op} ${parsed.b}`;
          }
        }
      }
    }
  }

  // Order candidates naturally: row-major grouping (same row ONLY if close in Y AND non-overlapping in X!)
  candidates.sort((a, b) => {
    const yDiff = Math.abs(a.rule.yMid - b.rule.yMid);
    const horizOverlap = Math.min(a.rule.x1, b.rule.x1) - Math.max(a.rule.x0, b.rule.x0);
    if (yDiff <= H * 0.048 && horizOverlap <= 0) {
      return a.rule.x0 - b.rule.x0;
    }
    return a.rule.yMid - b.rule.yMid;
  });

  // Build WorksheetFieldSpec[] & WorksheetAnswerKeyEntry[]
  const fields: WorksheetFieldSpec[] = [];
  const answerKey: WorksheetAnswerKeyEntry[] = [];
  const usedSentenceBankWords = new Set<string>();
  let mathCount = 0;
  let vocabCount = 0;

  for (let i = 0; i < candidates.length; i += 1) {
    const c = candidates[i];
    const idx = i + 1;
    const fid = `f${idx}`;
    const r = c.rule;

    if (c.kind === 'vertical_sum_bar') {
      mathCount += 1;
      const boxW = Math.max(0.068, Math.min(0.16, r.width / W));
      const boxH = 0.036;
      const boxX = clamp01(r.x0 / W);
      const boxY = clamp01(r.yBottom / H + 0.004);

      fields.push({
        id: fid,
        index: idx,
        page: pageIndex,
        kind: 'number_box',
        rectPct: {
          x: Number(boxX.toFixed(4)),
          y: Number(boxY.toFixed(4)),
          w: Number(Math.min(1 - boxX, boxW).toFixed(4)),
          h: Number(Math.min(1 - boxY, boxH).toFixed(4)),
        },
        promptSummary: c.promptText,
        maxLength: 5,
        tabOrder: idx - 1,
      });

      if (c.topNum !== undefined && c.bottomNum !== undefined) {
        const op = c.operator ?? '+';
        const ans = op === '+' ? c.topNum + c.bottomNum : c.topNum - c.bottomNum;
        answerKey.push({
          fieldId: fid,
          acceptedAnswers: [String(ans)],
          gradingMode: 'exact_number',
          commonMistakeTag: op === '+' && c.topNum < 10 && c.bottomNum < 10 && ans > 10 ? 'off_by_one_bridging_ten' : undefined,
          socraticHintSeeds: buildArithmeticHints(c.topNum, op, c.bottomNum),
        });
      } else {
        answerKey.push({
          fieldId: fid,
          acceptedAnswers: [],
          gradingMode: 'parent_rubric',
        });
      }
      continue;
    }

    if (c.kind === 'equation_underline') {
      mathCount += 1;
      const boxW = Math.max(0.06, Math.min(0.14, r.width / W + 0.008));
      const boxH = 0.034;
      const boxX = clamp01(r.x0 / W - 0.002);
      const boxY = clamp01(r.yMid / H - boxH + 0.004);

      fields.push({
        id: fid,
        index: idx,
        page: pageIndex,
        kind: 'number_box',
        rectPct: {
          x: Number(boxX.toFixed(4)),
          y: Number(boxY.toFixed(4)),
          w: Number(Math.min(1 - boxX, boxW).toFixed(4)),
          h: Number(Math.min(1 - boxY, boxH).toFixed(4)),
        },
        promptSummary: c.promptText,
        maxLength: 5,
        tabOrder: idx - 1,
      });

      if (c.topNum !== undefined && c.bottomNum !== undefined) {
        const op = c.operator ?? '+';
        const ans = op === '+' ? c.topNum + c.bottomNum : c.topNum - c.bottomNum;
        answerKey.push({
          fieldId: fid,
          acceptedAnswers: [String(ans)],
          gradingMode: 'exact_number',
          commonMistakeTag: op === '+' && c.topNum < 10 && c.bottomNum < 10 && ans > 10 ? 'off_by_one_bridging_ten' : undefined,
          socraticHintSeeds: buildArithmeticHints(c.topNum, op, c.bottomNum),
        });
      } else {
        answerKey.push({
          fieldId: fid,
          acceptedAnswers: [],
          gradingMode: 'parent_rubric',
        });
      }
      continue;
    }

    if (c.kind === 'inline_sentence_blank') {
      vocabCount += 1;
      const boxW = Math.max(0.12, Math.min(0.45, r.width / W));
      const boxH = 0.030;
      const boxX = clamp01(r.x0 / W);
      const boxY = clamp01(r.yMid / H - boxH + 0.003);

      fields.push({
        id: fid,
        index: idx,
        page: pageIndex,
        kind: 'text_line',
        rectPct: {
          x: Number(boxX.toFixed(4)),
          y: Number(boxY.toFixed(4)),
          w: Number(Math.min(1 - boxX, boxW).toFixed(4)),
          h: Number(Math.min(1 - boxY, boxH).toFixed(4)),
        },
        promptSummary: c.promptText.slice(0, 72),
        tabOrder: idx - 1,
      });

      let bestWord: string | null = null;
      if (wordBank.length > 0) {
        let bestScore = -1;
        for (const wb of wordBank) {
          const s = scoreWordBankMatch(c.promptText, wb) + (usedSentenceBankWords.has(wb) ? -0.5 : 0.2);
          if (s > bestScore) {
            bestScore = s;
            bestWord = wb;
          }
        }
        if (bestScore <= 0.2) {
          const unused = wordBank.find((w) => !usedSentenceBankWords.has(w));
          bestWord = unused ?? null;
        }
        if (bestWord) usedSentenceBankWords.add(bestWord);
      }

      answerKey.push({
        fieldId: fid,
        acceptedAnswers: bestWord ? [bestWord] : [],
        gradingMode: bestWord ? 'normalized_text' : 'parent_rubric',
        ...(bestWord ? { socraticHintSeeds: buildVocabHints(c.promptText, wordBank) } : {}),
      });
      continue;
    }

    // diagram_callout_line
    vocabCount += 1;
    const boxW = Math.max(0.10, Math.min(0.28, r.width / W));
    const boxH = 0.029;
    const boxX = clamp01(r.x0 / W);
    const boxY = clamp01(r.yMid / H - boxH + 0.003);

    fields.push({
      id: fid,
      index: idx,
      page: pageIndex,
      kind: 'text_line',
      rectPct: {
        x: Number(boxX.toFixed(4)),
        y: Number(boxY.toFixed(4)),
        w: Number(Math.min(1 - boxX, boxW).toFixed(4)),
        h: Number(Math.min(1 - boxY, boxH).toFixed(4)),
      },
      promptSummary: c.promptText,
      tabOrder: idx - 1,
    });

    let mapWord: string | null = null;
    if (c.diagramClue === 'border_arrow') {
      mapWord = wordBank.find((w) => /border|boundary|edge/i.test(w)) ?? (wordBank.length > 0 ? 'border' : null);
    } else if (c.diagramClue === 'capital_star') {
      mapWord = wordBank.find((w) => /capital|city/i.test(w)) ?? (wordBank.length > 0 ? 'capital' : null);
    }

    answerKey.push({
      fieldId: fid,
      acceptedAnswers: mapWord ? [mapWord] : [],
      gradingMode: mapWord ? 'normalized_text' : 'parent_rubric',
      ...(mapWord
        ? {
            socraticHintSeeds:
              c.diagramClue === 'border_arrow'
                ? [
                    'Follow the arrow — what dashed part around the outside of the state is it pointing to?',
                    'Check the word bank: which word means the line between two places?',
                    'Write the word for the line around the outside of the state!',
                  ]
                : [
                    'Look at the star inside a circle right next to this line — what special place does a star show on a map?',
                    'Check the word bank: which word means a special city?',
                    'Write the word for the star city on the map!',
                  ],
          }
        : {}),
    });
  }

  resolveOverlapFreeRects(fields);

  // Infer title/subject/skillTag from top OCR text
  const allTextLower = ocrWords.map((w) => w.text.toLowerCase()).join(' ');
  const isGeography =
    vocabCount > mathCount &&
    /pennsylvania|country|border|capital|state|geography|map|places|regions/.test(allTextLower);
  const subject = mathCount >= vocabCount ? 'math' : isGeography ? 'geography' : 'reading';
  const skillTag =
    mathCount >= vocabCount
      ? 'addition_bridging_ten'
      : isGeography
        ? 'geography_vocabulary_map'
        : 'vocabulary_context';
  const titleGuess =
    isGeography
      ? 'Use Vocabulary: Places and Regions'
      : /systematic\s+review/i.test(allTextLower)
        ? 'Systematic Review: Addition Practice'
        : null;

  return { fields, answerKey, wordBank, subject, skillTag, titleGuess };
}

// ============================================================================
// Legacy TSV Equation & Spatial Projection Fallbacks (for synthetic / bare-'=' sheets)
// ============================================================================

const GrokbotExtractedSchema = z.object({
  title: z.string().min(1),
  subject: z.string().min(1),
  gradeBand: WorksheetGradeBandSchema.default('1'),
  skillTag: z.string().min(1).default('general_practice'),
  wordBank: z.array(z.string()).optional(),
  fields: z.array(WorksheetFieldSpecSchema),
  answerKey: z.array(WorksheetAnswerKeyEntrySchema),
});

function extractFromTsvAnchors(
  anchors: OcrAnchor[],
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

    const eqRegex = /(\d{1,3})\s*([+\-])\s*(\d{1,3})\s*=/g;
    let m: RegExpExecArray | null;
    while ((m = eqRegex.exec(joined)) !== null) {
      const a = Number(m[1]);
      const op = m[2] as '+' | '-';
      const b = Number(m[3]);
      const ans = op === '+' ? a + b : a - b;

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

async function detectBlankRegionsByProjection(
  cleanedPageBuffers: Buffer[],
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

    const bands: Array<{ y0: number; y1: number }> = [];
    let inBand = false;
    let bandStart = 0;
    for (let y = startRow; y < endRow; y += 1) {
      const hasInk = rowDark[y] >= 5;
      if (hasInk && !inBand) {
        inBand = true;
        bandStart = y;
      } else if (!hasInk && inBand) {
        inBand = false;
        if (y - bandStart >= 3) bands.push({ y0: bandStart, y1: y });
      }
    }
    if (inBand && endRow - bandStart >= 3) bands.push({ y0: bandStart, y1: endRow });

    const merged: Array<{ y0: number; y1: number }> = [];
    for (const b of bands) {
      const prev = merged[merged.length - 1];
      if (prev && b.y0 - prev.y1 <= 5) {
        prev.y1 = b.y1;
      } else {
        merged.push({ y0: b.y0, y1: b.y1 });
      }
    }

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
          answerKey.push({ fieldId: fid, acceptedAnswers: [], gradingMode: 'parent_rubric' });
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
        answerKey.push({ fieldId: fid, acceptedAnswers: [], gradingMode: 'parent_rubric' });
      }
    }
  }

  return { fields, answerKey };
}

// ============================================================================
// Stage 5: Hybrid Schema Orchestrator (Morphology + Dual-Tier Local OCR + GrokBot)
// ============================================================================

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
  wordBank?: string[];
  extractionEngine: 'grokbot' | 'offline_ocr';
  ocrEngineUsed: WorksheetOcrEngine;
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
  input: ExtractWorksheetSchemaInput,
): Promise<ExtractWorksheetSchemaResult> {
  const warnings: string[] = [];
  const allAnchors: OcrAnchor[] = [];
  const morphFields: WorksheetFieldSpec[] = [];
  const morphAnswerKeys: WorksheetAnswerKeyEntry[] = [];
  const wordBankSet = new Set<string>();
  let ocrEngineUsed: WorksheetOcrEngine = 'fallback';
  let morphSubject: string | null = null;
  let morphSkillTag: string | null = null;
  let morphTitleGuess: string | null = null;

  for (let p = 0; p < input.cleanedPageBuffers.length; p += 1) {
    const buf = input.cleanedPageBuffers[p];
    const ocrRes = await runLocalOcr(buf, { psm: [6, 11], timeoutMs: 8000 });
    if (p === 0 || ocrEngineUsed === 'fallback') {
      ocrEngineUsed = ocrRes.engine;
    }
    warnings.push(...ocrRes.warnings);

    const morph = await analyzePageMorphology(buf, ocrRes.words);
    const pageW = morph.width;
    const pageH = morph.height;

    for (const w of ocrRes.words) {
      allAnchors.push({
        page: p,
        text: w.text,
        xPct: Number(clamp01(w.x0 / pageW).toFixed(4)),
        yPct: Number(clamp01(w.y0 / pageH).toFixed(4)),
        wPct: Number(clamp01(w.width / pageW).toFixed(4)),
        hPct: Number(clamp01(w.height / pageH).toFixed(4)),
        lineKey: `${p}:${w.lineKey}`,
        conf: w.conf,
      });
    }

    const pageSolved = await extractFromMorphologyAndOcr(p, morph, ocrRes.words);
    for (const wb of pageSolved.wordBank) wordBankSet.add(wb);

    const baseIdx = morphFields.length;
    for (let k = 0; k < pageSolved.fields.length; k += 1) {
      const f = pageSolved.fields[k];
      const ak = pageSolved.answerKey[k];
      const globalIdx = baseIdx + k + 1;
      const newId = `f${globalIdx}`;
      morphFields.push({
        ...f,
        id: newId,
        index: globalIdx,
        tabOrder: globalIdx - 1,
      });
      if (ak) {
        morphAnswerKeys.push({
          ...ak,
          fieldId: newId,
        });
      }
    }
    if (pageSolved.fields.length > 0 && morphSubject === null) {
      morphSubject = pageSolved.subject;
      morphSkillTag = pageSolved.skillTag;
      morphTitleGuess = pageSolved.titleGuess;
    }
  }

  const wordBank = Array.from(wordBankSet);

  // Only ask GrokBot to refine extraction when deterministic morphology found zero fields
  // or left auto-gradable answers unresolved (keeps clean photo uploads < 2s & pixel-exact).
  const needsGrokbotExtraction =
    morphFields.length === 0 ||
    morphAnswerKeys.some((k) => k.gradingMode !== 'parent_rubric' && k.acceptedAnswers.length === 0);

  if (input.grokbotRunner && allAnchors.length > 0 && needsGrokbotExtraction) {
    const compactAnchors = allAnchors.slice(0, 180).map((a) => ({
      p: a.page,
      t: a.text,
      x: a.xPct,
      y: a.yPct,
      w: a.wPct,
      h: a.hPct,
    }));
    const prompt = [
      'Return ONLY strict JSON: { "title", "subject", "gradeBand" ("K"|"1"|"2"|"3"), "skillTag", "wordBank"?: string[], "fields": WorksheetFieldSpec[], "answerKey": WorksheetAnswerKeyEntry[] }.',
      'Place fillable answer boxes directly over blanks or below vertical sum bars using normalized 0..1 coordinates.',
      'Include 3-rung socraticHintSeeds for every auto-gradable answerKey entry.',
      `Hints: title=${input.titleHint ?? 'auto'}, subject=${input.subjectHint ?? 'auto'}, gradeBand=${input.gradeBandHint ?? '1'}.`,
      wordBank.length > 0 ? `Detected Word Bank: ${JSON.stringify(wordBank)}` : '',
      `OCR Anchors: ${JSON.stringify(compactAnchors)}`,
    ]
      .filter(Boolean)
      .join('\n');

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
            ...(parsed.wordBank?.length ? { wordBank: parsed.wordBank } : wordBank.length ? { wordBank } : {}),
            extractionEngine: 'grokbot',
            ocrEngineUsed,
            warnings,
          };
        }
      }
    } catch {
      warnings.push('GrokBot extractor unavailable; fell back to offline extractor.');
    }
  }

  // Primary Deterministic Path: Morphological Solid-Rule + Dual-Tier OCR Fusion
  if (morphFields.length > 0) {
    return {
      title: input.titleHint?.trim() || morphTitleGuess || 'Scanned Practice Worksheet',
      subject: input.subjectHint?.trim() || morphSubject || 'math',
      gradeBand: input.gradeBandHint ?? '1',
      skillTag: morphSkillTag || 'general_practice',
      fields: morphFields,
      answerKey: morphAnswerKeys,
      ...(wordBank.length > 0 ? { wordBank } : {}),
      extractionEngine: 'offline_ocr',
      ocrEngineUsed,
      warnings,
    };
  }

  // Secondary Deterministic Path: Bare `a + b =` TSV Equations (e.g., synthetic test sheets without underlines)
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
        ...(wordBank.length > 0 ? { wordBank } : {}),
        extractionEngine: 'offline_ocr',
        ocrEngineUsed,
        warnings,
      };
    }
  }

  // Last-Resort Spatial Grayscale Projection Fallback
  const projected = await detectBlankRegionsByProjection(input.cleanedPageBuffers);
  if (projected.fields.length === 0) {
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
      ocrEngineUsed,
      warnings,
    };
  }

  return {
    title: input.titleHint?.trim() || 'Scanned Practice Worksheet',
    subject: input.subjectHint?.trim() || 'general',
    gradeBand: input.gradeBandHint ?? '1',
    skillTag: 'general_practice',
    fields: projected.fields,
    answerKey: projected.answerKey,
    extractionEngine: 'offline_ocr',
    ocrEngineUsed,
    warnings,
  };
}
