import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import type { WorksheetAnswerKeyEntry, WorksheetFieldSpec } from '@xploreos/shared';
import {
  cleanWorksheetPhotoBuffer,
  extractWorksheetSchema,
} from '../src/services/worksheet-ingest.js';

const FIXTURES_DIR = path.resolve(import.meta.dirname, 'fixtures/worksheets');
const TEST_RESULTS_DIR = path.resolve(import.meta.dirname, '../test-results');

const IMG_5805 = path.join(
  FIXTURES_DIR,
  '01_MathUSee_Alpha_15D_Vertical_and_Horizontal_Addition_IMG_5805.heic',
);
const IMG_5806 = path.join(
  FIXTURES_DIR,
  '02_Geography_Places_Regions_Vocabulary_Pennsylvania_Map_IMG_5806.jpeg',
);

function rectIoU(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
): number {
  const ix0 = Math.max(a.x, b.x);
  const iy0 = Math.max(a.y, b.y);
  const ix1 = Math.min(a.x + a.w, b.x + b.w);
  const iy1 = Math.min(a.y + a.h, b.y + b.h);
  if (ix1 <= ix0 || iy1 <= iy0) return 0;
  const inter = (ix1 - ix0) * (iy1 - iy0);
  const areaA = a.w * a.h;
  const areaB = b.w * b.h;
  return inter / Math.max(1e-9, areaA + areaB - inter);
}

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

async function renderDebugOverlayPng(
  cleanedBuffer: Buffer,
  width: number,
  height: number,
  fields: WorksheetFieldSpec[],
  answerKey: WorksheetAnswerKeyEntry[],
  outFileName: string,
): Promise<string> {
  await fs.mkdir(TEST_RESULTS_DIR, { recursive: true });
  const keyMap = new Map(answerKey.map((k) => [k.fieldId, k.acceptedAnswers[0] ?? '?']));

  const boxesSvg = fields
    .map((f) => {
      const rx = Math.round(f.rectPct.x * width);
      const ry = Math.round(f.rectPct.y * height);
      const rw = Math.round(f.rectPct.w * width);
      const rh = Math.round(f.rectPct.h * height);
      const ans = keyMap.get(f.id) ?? '?';
      const badgeW = Math.max(46, Math.min(140, (`#${f.index} ${ans}`).length * 10 + 16));
      const badgeY = Math.max(4, ry - 24);
      return `
        <rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" rx="6"
          fill="rgba(6, 182, 212, 0.16)" stroke="#06B6D4" stroke-width="3.5" />
        <rect x="${rx}" y="${badgeY}" width="${badgeW}" height="22" rx="5"
          fill="#0E7490" fill-opacity="0.92" />
        <text x="${rx + 8}" y="${badgeY + 16}" font-family="DejaVu Sans, Arial, sans-serif"
          font-size="14" font-weight="bold" fill="#FFFFFF">#${f.index} ${escapeXml(ans)}</text>
      `;
    })
    .join('\n');

  const overlaySvg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      ${boxesSvg}
    </svg>`,
  );

  const outPath = path.join(TEST_RESULTS_DIR, outFileName);
  await sharp(cleanedBuffer)
    .composite([{ input: overlaySvg, top: 0, left: 0 }])
    .png()
    .toFile(outPath);
  return outPath;
}

test('Fixture 1: IMG_5805.heic (Math-U-See Alpha 15D) converges to 11 exact math boxes & answer key', async () => {
  const rawBuf = await fs.readFile(IMG_5805);
  const cleaned = await cleanWorksheetPhotoBuffer(rawBuf);
  assert.ok(cleaned.cleanedBuffer.length > 1000);
  assert.ok(cleaned.cleanedBuffer.length <= 450 * 1024);

  const extracted = await extractWorksheetSchema({
    cleanedPageBuffers: [cleaned.cleanedBuffer],
    titleHint: 'Math-U-See Alpha 15D',
  });

  await renderDebugOverlayPng(
    cleaned.cleanedBuffer,
    cleaned.width,
    cleaned.height,
    extracted.fields,
    extracted.answerKey,
    'IMG_5805_boxes.png',
  );

  console.log('[IMG_5805]', {
    ocrEngineUsed: extracted.ocrEngineUsed,
    fieldCount: extracted.fields.length,
    warnings: extracted.warnings,
    summary: extracted.fields.map((f, i) => ({
      idx: f.index,
      kind: f.kind,
      rect: f.rectPct,
      prompt: f.promptSummary,
      ans: extracted.answerKey[i]?.acceptedAnswers ?? [],
    })),
  });

  assert.ok(
    extracted.ocrEngineUsed === 'tesseract_native' || extracted.ocrEngineUsed === 'tesseract_wasm',
    `expected real local OCR engine, got ${extracted.ocrEngineUsed}`,
  );
  assert.equal(
    extracted.warnings.some((w) => w.toLowerCase().includes('tesseract ocr binary not available')),
    false,
    `unexpected missing-tesseract warning: ${JSON.stringify(extracted.warnings)}`,
  );

  assert.equal(extracted.fields.length, 11, `expected 11 fields, got ${extracted.fields.length}`);
  for (let i = 0; i < extracted.fields.length; i += 1) {
    const f = extracted.fields[i];
    assert.equal(f.index, i + 1);
    assert.equal(f.kind, 'number_box');
    assert.ok(f.rectPct.x >= 0.18, `field #${f.index} leaked into left facing page: x=${f.rectPct.x}`);
  }

  for (let i = 0; i < extracted.fields.length; i += 1) {
    for (let j = i + 1; j < extracted.fields.length; j += 1) {
      assert.equal(
        rectIoU(extracted.fields[i].rectPct, extracted.fields[j].rectPct),
        0,
        `fields #${i + 1} and #${j + 1} overlap`,
      );
    }
  }

  const expectedAnswers = ['10', '10', '10', '500', '18', '14', '12', '12', '9', '13', '17'];
  const actualAnswers = extracted.answerKey.map((k) => k.acceptedAnswers[0] ?? '');
  assert.deepEqual(actualAnswers, expectedAnswers);
});

test('Fixture 2: IMG_5806.jpeg (Geography Places & Regions Pennsylvania Map) converges to word bank + 5 exact blanks', async () => {
  const rawBuf = await fs.readFile(IMG_5806);
  const cleaned = await cleanWorksheetPhotoBuffer(rawBuf);
  assert.ok(cleaned.cleanedBuffer.length > 1000);
  assert.ok(cleaned.cleanedBuffer.length <= 450 * 1024);

  const extracted = await extractWorksheetSchema({
    cleanedPageBuffers: [cleaned.cleanedBuffer],
    titleHint: 'Places and Regions Vocabulary',
  });

  await renderDebugOverlayPng(
    cleaned.cleanedBuffer,
    cleaned.width,
    cleaned.height,
    extracted.fields,
    extracted.answerKey,
    'IMG_5806_boxes.png',
  );

  console.log('[IMG_5806]', {
    ocrEngineUsed: extracted.ocrEngineUsed,
    wordBank: extracted.wordBank,
    fieldCount: extracted.fields.length,
    warnings: extracted.warnings,
    summary: extracted.fields.map((f, i) => ({
      idx: f.index,
      kind: f.kind,
      rect: f.rectPct,
      prompt: f.promptSummary,
      ans: extracted.answerKey[i]?.acceptedAnswers ?? [],
    })),
  });

  assert.ok(
    extracted.ocrEngineUsed === 'tesseract_native' || extracted.ocrEngineUsed === 'tesseract_wasm',
    `expected real local OCR engine, got ${extracted.ocrEngineUsed}`,
  );

  const bankLower = (extracted.wordBank ?? []).map((w) => w.toLowerCase()).sort();
  assert.deepEqual(bankLower, ['border', 'capital', 'state']);

  assert.equal(extracted.fields.length, 5, `expected 5 fields, got ${extracted.fields.length}`);
  for (let i = 0; i < extracted.fields.length; i += 1) {
    const f = extracted.fields[i];
    assert.equal(f.index, i + 1);
    assert.equal(f.kind, 'text_line');
    // Zero fields overlap the Word Bank box (y ≈ 0.20..0.28)
    assert.ok(f.rectPct.y >= 0.28, `field #${f.index} overlaps word bank box: y=${f.rectPct.y}`);
  }

  const upperSentenceFields = extracted.fields.filter((f) => f.rectPct.y < 0.55);
  const lowerMapFields = extracted.fields.filter((f) => f.rectPct.y >= 0.55);
  assert.equal(upperSentenceFields.length, 3, 'expected 3 inline sentence blanks in upper half');
  assert.equal(lowerMapFields.length, 2, 'expected 2 map callout blanks in lower Pennsylvania map region');

  for (let i = 0; i < extracted.fields.length; i += 1) {
    for (let j = i + 1; j < extracted.fields.length; j += 1) {
      assert.equal(
        rectIoU(extracted.fields[i].rectPct, extracted.fields[j].rectPct),
        0,
        `fields #${i + 1} and #${j + 1} overlap`,
      );
    }
  }

  const expectedAnswers = ['state', 'border', 'capital', 'border', 'capital'];
  const actualAnswers = extracted.answerKey.map((k) => (k.acceptedAnswers[0] ?? '').toLowerCase());
  assert.deepEqual(actualAnswers, expectedAnswers);
});
