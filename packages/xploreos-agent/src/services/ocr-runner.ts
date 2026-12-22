/**
 * XploreOS v0.8.1 — Offline Dual-Tier Local OCR Runner.
 *
 * Tier 1: Native `tesseract` CLI (`/usr/bin/tesseract`, `/usr/local/bin/tesseract`, `tesseract`)
 *         running multi-pass `--oem 1 --psm 6` + `--psm 11` TSV extraction.
 * Tier 2: 100% Offline local `tesseract.js` WASM using bundled `eng.traineddata.gz`
 *         (ZERO external CDN fetches; works identically on Windows dev, CI, and Fedora Atomic).
 */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import sharp from 'sharp';
import type { WorksheetOcrEngine } from '@xploreos/shared';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface OcrWordBox {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  width: number;
  height: number;
  conf: number;
  lineKey: string;
  blockNum: number;
  parNum: number;
  lineNum: number;
  psm: number;
}

export interface OcrLineBox {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  width: number;
  height: number;
  conf: number;
  lineKey: string;
  psm: number;
  words: OcrWordBox[];
}

export interface OcrRunOptions {
  psm?: number[];
  timeoutMs?: number;
  whitelist?: string;
}

export interface OcrRunResult {
  engine: Extract<WorksheetOcrEngine, 'tesseract_native' | 'tesseract_wasm' | 'fallback'>;
  words: OcrWordBox[];
  lines: OcrLineBox[];
  warnings: string[];
}

const NATIVE_TESSERACT_CANDIDATES = ['/usr/bin/tesseract', '/usr/local/bin/tesseract', 'tesseract'];

let cachedNativeBinary: string | null | undefined = undefined;

async function findNativeTesseractBinary(): Promise<string | null> {
  if (cachedNativeBinary !== undefined) return cachedNativeBinary;

  for (const candidate of NATIVE_TESSERACT_CANDIDATES) {
    if (candidate.startsWith('/') && !existsSync(candidate)) continue;
    try {
      await execFileAsync(candidate, ['--version'], { timeout: 2500 });
      cachedNativeBinary = candidate;
      return candidate;
    } catch {
      // Try next candidate
    }
  }
  cachedNativeBinary = null;
  return null;
}

export function resolveLocalOcrLangDir(): { dir: string; gzip: boolean } | null {
  const candidates: string[] = [];
  if (process.env.XPLOREOS_OCR_DATA_DIR) {
    candidates.push(process.env.XPLOREOS_OCR_DATA_DIR);
  }
  candidates.push(
    path.resolve(__dirname, '../../assets/ocr'),
    path.resolve(__dirname, '../../../assets/ocr'),
    path.resolve(process.cwd(), 'assets/ocr'),
    path.resolve(process.cwd(), 'packages/xploreos-agent/assets/ocr'),
    '/var/lib/xploreos/ocr',
    '/usr/lib/xploreos-agent/assets/ocr',
  );

  // Also check installed @tesseract.js-data/eng package locally
  try {
    const pkgJsonPath = require.resolve('@tesseract.js-data/eng/package.json');
    const pkgRoot = path.dirname(pkgJsonPath);
    candidates.push(
      path.join(pkgRoot, '4.0.0_best_int'),
      path.join(pkgRoot, '4.0.0'),
      path.join(pkgRoot, '4.0.0_fast'),
    );
  } catch {
    // Optional package lookup
  }

  for (const dir of candidates) {
    if (!dir) continue;
    if (existsSync(path.join(dir, 'eng.traineddata.gz'))) {
      return { dir, gzip: true };
    }
    if (existsSync(path.join(dir, 'eng.traineddata'))) {
      return { dir, gzip: false };
    }
  }
  return null;
}

function boxIoU(a: Pick<OcrWordBox, 'x0' | 'y0' | 'x1' | 'y1'>, b: Pick<OcrWordBox, 'x0' | 'y0' | 'x1' | 'y1'>): number {
  const ix0 = Math.max(a.x0, b.x0);
  const iy0 = Math.max(a.y0, b.y0);
  const ix1 = Math.min(a.x1, b.x1);
  const iy1 = Math.min(a.y1, b.y1);
  if (ix1 <= ix0 || iy1 <= iy0) return 0;
  const inter = (ix1 - ix0) * (iy1 - iy0);
  const areaA = Math.max(1, (a.x1 - a.x0) * (a.y1 - a.y0));
  const areaB = Math.max(1, (b.x1 - b.x0) * (b.y1 - b.y0));
  return inter / (areaA + areaB - inter);
}

function boxOverlapSmaller(a: Pick<OcrWordBox, 'x0' | 'y0' | 'x1' | 'y1'>, b: Pick<OcrWordBox, 'x0' | 'y0' | 'x1' | 'y1'>): number {
  const ix0 = Math.max(a.x0, b.x0);
  const iy0 = Math.max(a.y0, b.y0);
  const ix1 = Math.min(a.x1, b.x1);
  const iy1 = Math.min(a.y1, b.y1);
  if (ix1 <= ix0 || iy1 <= iy0) return 0;
  const inter = (ix1 - ix0) * (iy1 - iy0);
  const areaA = Math.max(1, (a.x1 - a.x0) * (a.y1 - a.y0));
  const areaB = Math.max(1, (b.x1 - b.x0) * (b.y1 - b.y0));
  return inter / Math.min(areaA, areaB);
}

export function parseTsvWords(tsv: string, psm: number): OcrWordBox[] {
  const out: OcrWordBox[] = [];
  const rows = tsv.split(/\r?\n/);
  for (let i = 0; i < rows.length; i += 1) {
    const cols = rows[i].split('\t');
    if (cols.length < 12) continue;
    const level = Number(cols[0]);
    if (level !== 5 && !Number.isFinite(level)) continue;
    if (Number.isFinite(level) && level !== 5) continue;

    const text = (cols[11] ?? '').trim();
    if (!text) continue;

    const blockNum = Number(cols[2]) || 0;
    const parNum = Number(cols[3]) || 0;
    const lineNum = Number(cols[4]) || 0;
    const left = Number(cols[6]);
    const top = Number(cols[7]);
    const width = Number(cols[8]);
    const height = Number(cols[9]);
    const conf = Number(cols[10]);

    if (!Number.isFinite(left) || !Number.isFinite(top) || width <= 0 || height <= 0) continue;
    // Allow low-confidence short symbols ('+', '=', single digits) since sparse digits often get 10-40 conf
    const minConf = text.length <= 2 ? 0 : 12;
    if (Number.isFinite(conf) && conf < minConf) continue;

    out.push({
      text,
      x0: left,
      y0: top,
      x1: left + width,
      y1: top + height,
      width,
      height,
      conf: Number.isFinite(conf) ? conf : 50,
      lineKey: `p${psm}:${blockNum}:${parNum}:${lineNum}`,
      blockNum,
      parNum,
      lineNum,
      psm,
    });
  }
  return out;
}

function mergeMultiPassWords(passWordLists: OcrWordBox[][]): OcrWordBox[] {
  const merged: OcrWordBox[] = [];
  for (const list of passWordLists) {
    for (const w of list) {
      let duplicateIdx = -1;
      for (let i = 0; i < merged.length; i += 1) {
        const existing = merged[i];
        const iou = boxIoU(existing, w);
        const ov = boxOverlapSmaller(existing, w);
        if (iou >= 0.45 || (ov >= 0.8 && Math.abs(existing.y0 - w.y0) <= Math.max(existing.height, w.height) * 0.6)) {
          duplicateIdx = i;
          break;
        }
      }
      if (duplicateIdx === -1) {
        merged.push(w);
      } else {
        const existing = merged[duplicateIdx];
        // Prefer cleaner alphanumeric text or significantly higher confidence
        const wScore = w.conf + (/[0-9A-Za-z+=]/.test(w.text) ? 8 : 0) + (w.psm === 6 ? 3 : 0);
        const eScore = existing.conf + (/[0-9A-Za-z+=]/.test(existing.text) ? 8 : 0) + (existing.psm === 6 ? 3 : 0);
        if (wScore > eScore) {
          merged[duplicateIdx] = w;
        }
      }
    }
  }
  merged.sort((a, b) => (Math.abs(a.y0 - b.y0) <= 12 ? a.x0 - b.x0 : a.y0 - b.y0));
  return merged;
}

function groupWordsIntoLines(words: OcrWordBox[]): OcrLineBox[] {
  const byKey = new Map<string, OcrWordBox[]>();
  for (const w of words) {
    const arr = byKey.get(w.lineKey) ?? [];
    arr.push(w);
    byKey.set(w.lineKey, arr);
  }
  const lines: OcrLineBox[] = [];
  for (const [lineKey, ws] of byKey.entries()) {
    ws.sort((a, b) => a.x0 - b.x0);
    const x0 = Math.min(...ws.map((w) => w.x0));
    const y0 = Math.min(...ws.map((w) => w.y0));
    const x1 = Math.max(...ws.map((w) => w.x1));
    const y1 = Math.max(...ws.map((w) => w.y1));
    const avgConf = ws.reduce((s, w) => s + w.conf, 0) / Math.max(1, ws.length);
    lines.push({
      text: ws.map((w) => w.text).join(' '),
      x0,
      y0,
      x1,
      y1,
      width: x1 - x0,
      height: y1 - y0,
      conf: Number(avgConf.toFixed(1)),
      lineKey,
      psm: ws[0].psm,
      words: ws,
    });
  }
  lines.sort((a, b) => (Math.abs(a.y0 - b.y0) <= 14 ? a.x0 - b.x0 : a.y0 - b.y0));
  return lines;
}

function resolveNativeTessdataDir(): string | null {
  const dirs = [
    process.env.XPLOREOS_OCR_DATA_DIR,
    '/var/lib/xploreos/ocr',
    path.resolve(__dirname, '../../assets/ocr'),
  ].filter((d): d is string => Boolean(d));
  for (const dir of dirs) {
    if (existsSync(path.join(dir, 'eng.traineddata'))) {
      return dir;
    }
  }
  return null;
}

async function runNativeTesseract(
  binary: string,
  pngBuffer: Buffer,
  psms: number[],
  timeoutMs: number,
  whitelist?: string,
): Promise<OcrWordBox[] | null> {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xplore-ocr-'));
  const tessdataDir = resolveNativeTessdataDir();
  try {
    const imgPath = path.join(tmpDir, 'page.png');
    await fs.writeFile(imgPath, pngBuffer);

    const passLists: OcrWordBox[][] = [];
    for (const psm of psms) {
      const args = [
        imgPath,
        'stdout',
        ...(tessdataDir ? ['--tessdata-dir', tessdataDir] : []),
        '--oem',
        '1',
        '--psm',
        String(psm),
        '--dpi',
        '200',
        '-c',
        'tessedit_create_tsv=1',
        '-c',
        'tessedit_create_txt=0',
      ];
      if (whitelist) {
        args.push('-c', `tessedit_char_whitelist=${whitelist}`);
      }
      const { stdout } = await execFileAsync(binary, args, {
        timeout: timeoutMs,
        maxBuffer: 8 * 1024 * 1024,
      });
      passLists.push(parseTsvWords(stdout, psm));
    }
    return mergeMultiPassWords(passLists);
  } catch {
    return null;
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function runWasmTesseract(
  pngBuffer: Buffer,
  psms: number[],
  timeoutMs: number,
  whitelist?: string,
): Promise<OcrWordBox[] | null> {
  const langInfo = resolveLocalOcrLangDir();
  if (!langInfo) return null;

  // Dynamic import of local tesseract.js (strictly local workerPath & langPath — ZERO CDN!)
  const tesseractMod = await import('tesseract.js');
  const createWorker = tesseractMod.createWorker ?? (tesseractMod as unknown as { default: typeof tesseractMod }).default?.createWorker;
  if (!createWorker) return null;

  let workerPath: string | undefined;
  try {
    workerPath = require.resolve('tesseract.js/src/worker-script/node/index.js');
  } catch {
    workerPath = undefined;
  }

  const worker = await createWorker('eng', 1, {
    langPath: langInfo.dir,
    gzip: langInfo.gzip,
    cacheMethod: 'none',
    ...(workerPath ? { workerPath } : {}),
    logger: () => {},
  });

  const effectiveTimeout = Math.max(timeoutMs, 20000);
  let timer: NodeJS.Timeout | undefined;

  try {
    const work = (async (): Promise<OcrWordBox[]> => {
      const passLists: OcrWordBox[][] = [];
      for (const psm of psms) {
        const params: Record<string, string> = {
          tessedit_pageseg_mode: String(psm),
          user_defined_dpi: '200',
        };
        if (whitelist) {
          params.tessedit_char_whitelist = whitelist;
        }
        await worker.setParameters(params as never);
        const result = await worker.recognize(pngBuffer, {}, { tsv: true, text: false, blocks: false });
        const tsv = result?.data?.tsv ?? '';
        passLists.push(parseTsvWords(tsv, psm));
      }
      return mergeMultiPassWords(passLists);
    })();

    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('WASM OCR timed out')), effectiveTimeout);
    });

    return await Promise.race([work, timeoutPromise]);
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
    await worker.terminate().catch(() => {});
  }
}

/**
 * Cleanly resets any cached OCR state (workers are terminated per call so Node exits cleanly).
 */
export async function shutdownOcrWorker(): Promise<void> {
  // Workers are terminated cleanly in runWasmTesseract's finally block.
}

/**
 * Runs Tier-1 native `tesseract` CLI (multi-pass PSM 6 + PSM 11 TSV) and seamlessly falls back
 * to Tier-2 100%-offline local `tesseract.js` WASM using bundled `eng.traineddata.gz`.
 */
export async function runLocalOcr(
  imageBuffer: Buffer,
  options?: OcrRunOptions,
): Promise<OcrRunResult> {
  const psms = options?.psm && options.psm.length > 0 ? options.psm : [6, 11];
  const timeoutMs = options?.timeoutMs ?? 8000;
  const warnings: string[] = [];

  // Ensure crisp PNG input for Tesseract
  const pngBuffer = await sharp(imageBuffer).png().toBuffer();

  // Tier 1: Native CLI
  const nativeBin = await findNativeTesseractBinary();
  if (nativeBin) {
    const words = await runNativeTesseract(nativeBin, pngBuffer, psms, timeoutMs, options?.whitelist);
    if (words !== null && words.length > 0) {
      return {
        engine: 'tesseract_native',
        words,
        lines: groupWordsIntoLines(words),
        warnings,
      };
    }
    warnings.push('Native tesseract CLI returned no text; switched to local offline WASM OCR.');
  }

  // Tier 2: Local Offline WASM (ZERO CDN)
  const wasmWords = await runWasmTesseract(pngBuffer, psms, timeoutMs, options?.whitelist);
  if (wasmWords !== null) {
    return {
      engine: 'tesseract_wasm',
      words: wasmWords,
      lines: groupWordsIntoLines(wasmWords),
      warnings,
    };
  }

  warnings.push('Offline OCR engines unavailable; fell back to spatial layout detection.');
  return {
    engine: 'fallback',
    words: [],
    lines: [],
    warnings,
  };
}

export interface OcrCropTask {
  id: string;
  imageBuffer: Buffer;
  psm?: number;
  whitelist?: string;
}

/**
 * Batch-OCRs small cropped regions (e.g., isolated vertical math operands) using a single
 * reused local WASM worker or native CLI calls, returning raw text per crop ID.
 */
export async function runLocalOcrCrops(
  tasks: OcrCropTask[],
  timeoutMs = 8000,
): Promise<Record<string, string>> {
  const results: Record<string, string> = {};
  if (tasks.length === 0) return results;

  const nativeBin = await findNativeTesseractBinary();
  if (nativeBin) {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xplore-ocr-crop-'));
    const tessdataDir = resolveNativeTessdataDir();
    try {
      for (const task of tasks) {
        const imgPath = path.join(tmpDir, `${task.id}.png`);
        await sharp(task.imageBuffer).png().toFile(imgPath);
        const primaryPsm = task.psm ?? 7;
        const attempts: Array<{ psm: number; useWhitelist: boolean }> = [
          { psm: primaryPsm, useWhitelist: Boolean(task.whitelist) },
          ...(primaryPsm !== 7 ? [{ psm: 7, useWhitelist: Boolean(task.whitelist) }] : []),
          { psm: 8, useWhitelist: Boolean(task.whitelist) },
          { psm: 10, useWhitelist: Boolean(task.whitelist) },
          ...(task.whitelist
            ? [
                { psm: 8, useWhitelist: false },
                { psm: 10, useWhitelist: false },
              ]
            : []),
        ];
        let text = '';
        for (const attempt of attempts) {
          const args = [
            imgPath,
            'stdout',
            ...(tessdataDir ? ['--tessdata-dir', tessdataDir] : []),
            '--oem',
            '1',
            '--psm',
            String(attempt.psm),
            '--dpi',
            '250',
          ];
          if (attempt.useWhitelist && task.whitelist) {
            args.push('-c', `tessedit_char_whitelist=${task.whitelist}`);
          }
          try {
            const { stdout } = await execFileAsync(nativeBin, args, { timeout: timeoutMs });
            const trimmed = stdout.trim();
            if (trimmed) {
              text = trimmed;
              break;
            }
          } catch {
            // Try next PSM fallback
          }
        }
        results[task.id] = text;
      }
      return results;
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  const langInfo = resolveLocalOcrLangDir();
  if (!langInfo) return results;

  const tesseractMod = await import('tesseract.js');
  const createWorker =
    tesseractMod.createWorker ??
    (tesseractMod as unknown as { default: typeof tesseractMod }).default?.createWorker;
  if (!createWorker) return results;

  let workerPath: string | undefined;
  try {
    workerPath = require.resolve('tesseract.js/src/worker-script/node/index.js');
  } catch {
    workerPath = undefined;
  }

  const worker = await createWorker('eng', 1, {
    langPath: langInfo.dir,
    gzip: langInfo.gzip,
    cacheMethod: 'none',
    ...(workerPath ? { workerPath } : {}),
    logger: () => {},
  });

  try {
    for (const task of tasks) {
      const pngBuf = await sharp(task.imageBuffer).png().toBuffer();
      const params: Record<string, string> = {
        tessedit_pageseg_mode: String(task.psm ?? 7),
        user_defined_dpi: '250',
        tessedit_char_whitelist: task.whitelist ?? '',
      };
      await worker.setParameters(params as never);
      const res = await worker.recognize(pngBuf, {}, { text: true, tsv: false, blocks: false });
      results[task.id] = (res?.data?.text ?? '').trim();
    }
  } catch {
    // Return any partial crop results gathered so far
  } finally {
    await worker.terminate().catch(() => {});
  }

  return results;
}
