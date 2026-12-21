/**
 * XploreOS v0.8 — Deterministic Daylight Ivory Vector Primitives & Strict SVG Sanitizer
 *
 * All worksheet models (ten-frames, number-line hops, base-ten regrouping blocks,
 * analog clocks, fraction bars, word banks, and sanitized inline SVG badges) are drawn
 * deterministically via `pdf-lib` vector operations AND can be previewed cleanly as
 * Daylight Ivory (#FAF7F0) PNG pages via `sharp(Buffer.from(svg)).png()`.
 */
import { rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import sharp from 'sharp';
import type {
  WorksheetBlueprint,
  WorksheetVisualDiagramSpec,
} from '@xploreos/shared';

export const DAYLIGHT_IVORY_HEX = '#FAF7F0';
export const INK_CHARCOAL_HEX = '#18181B';
export const INK_MUTED_HEX = '#52525B';
export const COBALT_HEX = '#1D4ED8';
export const CRIMSON_HEX = '#DC2626';
export const AMBER_HEX = '#D97706';
export const PAPER_BORDER_HEX = '#E5DEC9';
export const SOFT_FILL_HEX = '#F3EDE0';

export const COLOR_IVORY = rgb(0.980, 0.969, 0.941); // #FAF7F0
export const COLOR_INK = rgb(0.094, 0.094, 0.106); // #18181B
export const COLOR_MUTED = rgb(0.322, 0.322, 0.357); // #52525B
export const COLOR_COBALT = rgb(0.114, 0.306, 0.847); // #1D4ED8
export const COLOR_COBALT_SOFT = rgb(0.863, 0.914, 0.996); // #DCE9FE
export const COLOR_CRIMSON = rgb(0.863, 0.149, 0.149); // #DC2626
export const COLOR_AMBER = rgb(0.851, 0.467, 0.024); // #D97706
export const COLOR_PAPER_BORDER = rgb(0.898, 0.871, 0.788); // #E5DEC9
export const COLOR_SOFT_CARD = rgb(0.953, 0.929, 0.878); // #F3EDE0
export const COLOR_WHITE = rgb(1, 1, 1);

const DANGEROUS_SVG_TAGS = [
  'script',
  'foreignObject',
  'iframe',
  'object',
  'embed',
  'applet',
  'style',
  'link',
  'meta',
  'base',
  'audio',
  'video',
  'canvas',
  'animate',
  'animateTransform',
  'animateMotion',
  'set',
  'handler',
  'listener',
  'use',
  'image',
  'feImage',
  'a',
  'form',
  'input',
  'button',
  'textarea',
];

function escapeXml(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function parseHexColor(colorStr: string | undefined): ReturnType<typeof rgb> | null {
  if (!colorStr) return null;
  const raw = colorStr.trim().toLowerCase();
  if (raw === 'none' || raw === 'transparent') return null;
  if (raw === 'black') return COLOR_INK;
  if (raw === 'white') return COLOR_WHITE;
  const m3 = /^#([0-9a-f]{3})$/i.exec(raw);
  if (m3) {
    const [r, g, b] = m3[1].split('').map((c) => parseInt(c + c, 16) / 255);
    return rgb(r, g, b);
  }
  const m6 = /^#([0-9a-f]{6})$/i.exec(raw);
  if (m6) {
    const r = parseInt(m6[1].slice(0, 2), 16) / 255;
    const g = parseInt(m6[1].slice(2, 4), 16) / 255;
    const b = parseInt(m6[1].slice(4, 6), 16) / 255;
    return rgb(r, g, b);
  }
  return COLOR_INK;
}

/**
 * Safe text sanitization for standard WinAnsi PDF Helvetica fonts.
 */
export function toPdfSafeText(input: string): string {
  return String(input ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00D7/g, 'x')
    .replace(/\u2212/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Fills a PDF page with Daylight Ivory (#FAF7F0) and draws a subtle warm paper frame.
 */
export function drawDaylightIvoryPage(page: PDFPage): void {
  const { width, height } = page.getSize();
  page.drawRectangle({
    x: 0,
    y: 0,
    width,
    height,
    color: COLOR_IVORY,
  });
  page.drawRectangle({
    x: 18,
    y: 18,
    width: width - 36,
    height: height - 36,
    borderColor: COLOR_PAPER_BORDER,
    borderWidth: 1,
    color: COLOR_IVORY,
  });
}

/**
 * Draws a crisp 2x5 pair of ten-frames with cobalt dots for `firstCount`,
 * crimson dots for `secondCount`, and an optional "+N to make 10" bridge cue.
 */
export function drawTenFramePair(
  page: PDFPage,
  x: number,
  y: number,
  width: number,
  firstCount: number,
  secondCount: number,
  font: PDFFont
): number {
  const a = clamp(Math.floor(firstCount), 0, 10);
  const b = clamp(Math.floor(secondCount), 0, 10);
  const cardHeight = 84;

  // Soft card background
  page.drawRectangle({
    x,
    y,
    width,
    height: cardHeight,
    color: COLOR_SOFT_CARD,
    borderColor: COLOR_PAPER_BORDER,
    borderWidth: 1,
  });

  const gap = 22;
  const maxFrameW = Math.min(180, (width - 40 - gap) / 2);
  const cellSize = Math.min(24, maxFrameW / 5);
  const frameW = cellSize * 5;
  const frameH = cellSize * 2;
  const totalFramesW = frameW * 2 + gap;
  const startX = x + (width - totalFramesW) / 2;
  const frameY = y + 14;

  const drawSingleFrame = (fx: number, fy: number, dots: Array<'cobalt' | 'crimson'>) => {
    page.drawRectangle({
      x: fx,
      y: fy,
      width: frameW,
      height: frameH,
      color: COLOR_WHITE,
      borderColor: COLOR_INK,
      borderWidth: 1.2,
    });
    for (let col = 1; col < 5; col += 1) {
      page.drawLine({
        start: { x: fx + col * cellSize, y: fy },
        end: { x: fx + col * cellSize, y: fy + frameH },
        thickness: 0.9,
        color: COLOR_INK,
      });
    }
    page.drawLine({
      start: { x: fx, y: fy + cellSize },
      end: { x: fx + frameW, y: fy + cellSize },
      thickness: 0.9,
      color: COLOR_INK,
    });

    dots.slice(0, 10).forEach((tone, idx) => {
      const col = idx % 5;
      const rowFromTop = Math.floor(idx / 5);
      const cx = fx + col * cellSize + cellSize / 2;
      const cy = fy + (rowFromTop === 0 ? cellSize * 1.5 : cellSize * 0.5);
      page.drawCircle({
        x: cx,
        y: cy,
        size: cellSize * 0.3,
        color: tone === 'cobalt' ? COLOR_COBALT : COLOR_CRIMSON,
      });
    });
  };

  // Frame 1: `a` cobalt dots, and if a < 10 & b > 0, bridge dots shown with dashed hint / crimson cue
  const frame1Dots: Array<'cobalt' | 'crimson'> = [];
  for (let i = 0; i < a; i += 1) frame1Dots.push('cobalt');
  const neededForTen = Math.max(0, 10 - a);
  const bridgeCount = Math.min(neededForTen, b);
  const remainderCount = Math.max(0, b - bridgeCount);

  const frame2Dots: Array<'cobalt' | 'crimson'> = [];
  for (let i = 0; i < b; i += 1) frame2Dots.push('crimson');

  drawSingleFrame(startX, frameY, frame1Dots);
  drawSingleFrame(startX + frameW + gap, frameY, frame2Dots);

  // Subtle bridge cue above frames
  const cueText =
    neededForTen > 0 && bridgeCount > 0
      ? `Make 10 Bridge: ${a} + ${bridgeCount} = 10, plus ${remainderCount} left`
      : `Ten-Frame Model: ${a} + ${b}`;
  page.drawText(toPdfSafeText(cueText), {
    x: startX,
    y: frameY + frameH + 8,
    size: 9.5,
    font,
    color: COLOR_MUTED,
  });

  // Dashed cue arrow from frame 2 to empty slots in frame 1 if bridging
  if (neededForTen > 0 && bridgeCount > 0) {
    const arrowY = frameY + frameH + 2;
    const fromX = startX + frameW + gap + cellSize * 0.5;
    const toX = startX + frameW - cellSize * 0.5;
    page.drawLine({
      start: { x: fromX, y: arrowY },
      end: { x: toX, y: arrowY },
      thickness: 1.1,
      color: COLOR_AMBER,
      dashArray: [3, 2],
    });
  }

  return cardHeight;
}

/**
 * Draws a horizontal number line with tick marks, labels, and segmented dashed hop arcs
 * (`+30`, `+8`, target flag marker).
 */
export function drawNumberLineHops(
  page: PDFPage,
  x: number,
  y: number,
  width: number,
  spec: WorksheetVisualDiagramSpec,
  font: PDFFont
): number {
  const cardHeight = 82;
  page.drawRectangle({
    x,
    y,
    width,
    height: cardHeight,
    color: COLOR_SOFT_CARD,
    borderColor: COLOR_PAPER_BORDER,
    borderWidth: 1,
  });

  const minVal = typeof spec.min === 'number' ? spec.min : 20;
  const maxVal = typeof spec.max === 'number' && spec.max > minVal ? spec.max : minVal + 50;
  const step = typeof spec.step === 'number' && spec.step > 0 ? spec.step : 10;
  const startAt = typeof spec.startAt === 'number' ? spec.startAt : minVal + step;
  const hops =
    Array.isArray(spec.hops) && spec.hops.length > 0
      ? spec.hops
      : [
          { delta: 20, label: '+20' },
          { delta: 8, label: '+8' },
        ];

  const padX = 28;
  const lineStartX = x + padX;
  const lineEndX = x + width - padX;
  const lineW = Math.max(80, lineEndX - lineStartX);
  const lineY = y + 26;

  const valToX = (v: number): number => {
    const pct = clamp((v - minVal) / (maxVal - minVal), 0, 1);
    return lineStartX + pct * lineW;
  };

  // Main axis line
  page.drawLine({
    start: { x: lineStartX - 6, y: lineY },
    end: { x: lineEndX + 6, y: lineY },
    thickness: 1.4,
    color: COLOR_INK,
  });

  // Tick marks
  const maxTicks = 12;
  const effectiveStep = (maxVal - minVal) / step > maxTicks ? (maxVal - minVal) / 10 : step;
  for (let v = minVal; v <= maxVal + 0.0001; v += effectiveStep) {
    const tx = valToX(v);
    page.drawLine({
      start: { x: tx, y: lineY - 5 },
      end: { x: tx, y: lineY + 5 },
      thickness: 1,
      color: COLOR_INK,
    });
    const label = String(Math.round(v));
    page.drawText(label, {
      x: tx - label.length * 2.5,
      y: lineY - 15,
      size: 8.5,
      font,
      color: COLOR_MUTED,
    });
  }

  // Draw segmented quadratic hop arcs
  let cursor = startAt;
  page.drawCircle({
    x: valToX(cursor),
    y: lineY,
    size: 3.5,
    color: COLOR_COBALT,
  });

  for (const hop of hops) {
    const nextVal = cursor + hop.delta;
    const x0 = valToX(cursor);
    const x1 = valToX(nextVal);
    const midX = (x0 + x1) / 2;
    const arcH = Math.min(34, Math.max(18, Math.abs(x1 - x0) * 0.25));
    const segments = 10;
    for (let s = 0; s < segments; s += 1) {
      const t0 = s / segments;
      const t1 = (s + 1) / segments;
      const px0 = (1 - t0) * (1 - t0) * x0 + 2 * (1 - t0) * t0 * midX + t0 * t0 * x1;
      const py0 = lineY + 2 * (1 - t0) * t0 * arcH * 2;
      const px1 = (1 - t1) * (1 - t1) * x0 + 2 * (1 - t1) * t1 * midX + t1 * t1 * x1;
      const py1 = lineY + 2 * (1 - t1) * t1 * arcH * 2;
      page.drawLine({
        start: { x: px0, y: py0 },
        end: { x: px1, y: py1 },
        thickness: 1.3,
        color: COLOR_COBALT,
        dashArray: [3, 2],
      });
    }

    const hopLabel = hop.label ?? (hop.delta >= 0 ? `+${hop.delta}` : String(hop.delta));
    page.drawText(toPdfSafeText(hopLabel), {
      x: midX - hopLabel.length * 2.8,
      y: lineY + arcH + 4,
      size: 9,
      font,
      color: COLOR_COBALT,
    });

    cursor = nextVal;
    page.drawCircle({
      x: x1,
      y: lineY,
      size: 3,
      color: COLOR_COBALT,
    });
  }

  // Target flag marker at final cursor
  const fx = valToX(cursor);
  page.drawLine({
    start: { x: fx, y: lineY },
    end: { x: fx, y: lineY + 18 },
    thickness: 1.4,
    color: COLOR_CRIMSON,
  });
  page.drawRectangle({
    x: fx,
    y: lineY + 11,
    width: 11,
    height: 7,
    color: COLOR_CRIMSON,
  });

  if (spec.caption) {
    page.drawText(toPdfSafeText(spec.caption), {
      x: x + 12,
      y: y + cardHeight - 13,
      size: 8.5,
      font,
      color: COLOR_MUTED,
    });
  }

  return cardHeight;
}

/**
 * Draws base-ten blocks (segmented ten-rods + unit cubes) and a regrouping arrow.
 */
export function drawBaseTenRegroup(
  page: PDFPage,
  x: number,
  y: number,
  width: number,
  spec: WorksheetVisualDiagramSpec,
  font: PDFFont
): number {
  const cardHeight = 86;
  page.drawRectangle({
    x,
    y,
    width,
    height: cardHeight,
    color: COLOR_SOFT_CARD,
    borderColor: COLOR_PAPER_BORDER,
    borderWidth: 1,
  });

  const tensA = clamp(Math.floor(spec.tensA ?? 2), 0, 9);
  const onesA = clamp(Math.floor(spec.onesA ?? 7), 0, 9);
  const tensB = clamp(Math.floor(spec.tensB ?? 1), 0, 9);
  const onesB = clamp(Math.floor(spec.onesB ?? 5), 0, 9);

  const drawTenRod = (rx: number, ry: number, color: ReturnType<typeof rgb>) => {
    const rodW = 8;
    const rodH = 50;
    page.drawRectangle({
      x: rx,
      y: ry,
      width: rodW,
      height: rodH,
      color,
      borderColor: COLOR_INK,
      borderWidth: 0.7,
    });
    for (let i = 1; i < 10; i += 1) {
      page.drawLine({
        start: { x: rx, y: ry + i * 5 },
        end: { x: rx + rodW, y: ry + i * 5 },
        thickness: 0.4,
        color: COLOR_INK,
      });
    }
  };

  const drawUnitCubes = (cx: number, cy: number, count: number, color: ReturnType<typeof rgb>) => {
    const size = 7;
    for (let i = 0; i < count; i += 1) {
      const col = i % 3;
      const row = Math.floor(i / 3);
      page.drawRectangle({
        x: cx + col * (size + 2),
        y: cy + row * (size + 2),
        width: size,
        height: size,
        color,
        borderColor: COLOR_INK,
        borderWidth: 0.6,
      });
    }
  };

  const baseY = y + 14;
  let cursorX = x + 18;
  for (let i = 0; i < tensA; i += 1) {
    drawTenRod(cursorX, baseY, COLOR_COBALT_SOFT);
    cursorX += 11;
  }
  cursorX += 6;
  drawUnitCubes(cursorX, baseY, onesA, COLOR_COBALT_SOFT);
  cursorX += 38;

  // Plus sign
  page.drawText('+', {
    x: cursorX,
    y: baseY + 20,
    size: 14,
    font,
    color: COLOR_INK,
  });
  cursorX += 18;

  for (let i = 0; i < tensB; i += 1) {
    drawTenRod(cursorX, baseY, rgb(0.996, 0.886, 0.886));
    cursorX += 11;
  }
  cursorX += 6;
  drawUnitCubes(cursorX, baseY, onesB, rgb(0.996, 0.886, 0.886));
  cursorX += 40;

  // Regrouping arrow + caption
  if (onesA + onesB >= 10 && cursorX + 100 < x + width) {
    page.drawLine({
      start: { x: cursorX, y: baseY + 25 },
      end: { x: cursorX + 24, y: baseY + 25 },
      thickness: 1.5,
      color: COLOR_AMBER,
    });
    page.drawLine({
      start: { x: cursorX + 19, y: baseY + 29 },
      end: { x: cursorX + 24, y: baseY + 25 },
      thickness: 1.5,
      color: COLOR_AMBER,
    });
    page.drawLine({
      start: { x: cursorX + 19, y: baseY + 21 },
      end: { x: cursorX + 24, y: baseY + 25 },
      thickness: 1.5,
      color: COLOR_AMBER,
    });
    page.drawText('10 ones -> 1 ten!', {
      x: cursorX + 30,
      y: baseY + 22,
      size: 9,
      font,
      color: COLOR_AMBER,
    });
  }

  const label =
    spec.caption ?? `Base-Ten Model: ${tensA * 10 + onesA} + ${tensB * 10 + onesB} (regroup 10 ones into 1 ten)`;
  page.drawText(toPdfSafeText(label), {
    x: x + 16,
    y: y + cardHeight - 13,
    size: 8.5,
    font,
    color: COLOR_MUTED,
  });

  return cardHeight;
}

/**
 * Draws a crisp analog clock with hour/minute ticks and clock hands.
 */
export function drawAnalogClock(
  page: PDFPage,
  cx: number,
  cy: number,
  radius: number,
  hour: number,
  minute: number,
  font: PDFFont
): void {
  const r = clamp(radius, 18, 60);
  page.drawCircle({
    x: cx,
    y: cy,
    size: r,
    color: COLOR_WHITE,
    borderColor: COLOR_INK,
    borderWidth: 1.6,
  });

  for (let i = 0; i < 12; i += 1) {
    const angle = (Math.PI / 2) - (i * Math.PI) / 6;
    const inner = r * 0.82;
    const outer = r * 0.95;
    page.drawLine({
      start: { x: cx + Math.cos(angle) * inner, y: cy + Math.sin(angle) * inner },
      end: { x: cx + Math.cos(angle) * outer, y: cy + Math.sin(angle) * outer },
      thickness: i % 3 === 0 ? 1.4 : 0.8,
      color: COLOR_INK,
    });
    if (i % 3 === 0) {
      const numLabel = i === 0 ? '12' : String(i);
      const tx = cx + Math.cos(angle) * (r * 0.67) - numLabel.length * 2.4;
      const ty = cy + Math.sin(angle) * (r * 0.67) - 3;
      page.drawText(numLabel, { x: tx, y: ty, size: 7.5, font, color: COLOR_INK });
    }
  }

  const normHour = ((hour % 12) + 12) % 12;
  const normMin = clamp(minute, 0, 59);
  const minAngle = Math.PI / 2 - (normMin / 60) * 2 * Math.PI;
  const hourAngle = Math.PI / 2 - ((normHour + normMin / 60) / 12) * 2 * Math.PI;

  // Minute hand
  page.drawLine({
    start: { x: cx, y: cy },
    end: { x: cx + Math.cos(minAngle) * (r * 0.72), y: cy + Math.sin(minAngle) * (r * 0.72) },
    thickness: 1.5,
    color: COLOR_COBALT,
  });
  // Hour hand
  page.drawLine({
    start: { x: cx, y: cy },
    end: { x: cx + Math.cos(hourAngle) * (r * 0.48), y: cy + Math.sin(hourAngle) * (r * 0.48) },
    thickness: 2.2,
    color: COLOR_INK,
  });
  page.drawCircle({ x: cx, y: cy, size: 2.5, color: COLOR_INK });
}

/**
 * Draws segmented fraction bars with shaded numerator segments.
 */
export function drawFractionBars(
  page: PDFPage,
  x: number,
  y: number,
  width: number,
  bars: Array<{ numerator: number; denominator: number; label?: string }>,
  font: PDFFont
): number {
  const safeBars =
    bars.length > 0
      ? bars.slice(0, 4)
      : [
          { numerator: 1, denominator: 2, label: '1/2' },
          { numerator: 2, denominator: 4, label: '2/4' },
        ];
  const rowH = 22;
  const cardHeight = 20 + safeBars.length * (rowH + 6);

  page.drawRectangle({
    x,
    y,
    width,
    height: cardHeight,
    color: COLOR_SOFT_CARD,
    borderColor: COLOR_PAPER_BORDER,
    borderWidth: 1,
  });

  const barX = x + 64;
  const barW = Math.max(100, width - 82);

  safeBars.forEach((bar, idx) => {
    const denom = Math.max(1, Math.min(12, Math.floor(bar.denominator)));
    const numer = clamp(Math.floor(bar.numerator), 0, denom);
    const by = y + cardHeight - 14 - (idx + 1) * (rowH + 6) + 6;

    const lbl = bar.label ?? `${numer}/${denom}`;
    page.drawText(toPdfSafeText(lbl), {
      x: x + 14,
      y: by + 6,
      size: 9.5,
      font,
      color: COLOR_INK,
    });

    const segW = barW / denom;
    for (let s = 0; s < denom; s += 1) {
      page.drawRectangle({
        x: barX + s * segW,
        y: by,
        width: segW,
        height: rowH - 4,
        color: s < numer ? COLOR_COBALT_SOFT : COLOR_WHITE,
        borderColor: COLOR_INK,
        borderWidth: 0.9,
      });
    }
  });

  return cardHeight;
}

/**
 * Draws a warm-ivory Word Bank / Phonics Chunk card.
 */
export function drawWordBankBox(
  page: PDFPage,
  x: number,
  y: number,
  width: number,
  words: string[],
  font: PDFFont
): number {
  const cleanWords = words.map((w) => toPdfSafeText(w)).filter(Boolean).slice(0, 16);
  const cardHeight = 56;

  page.drawRectangle({
    x,
    y,
    width,
    height: cardHeight,
    color: COLOR_SOFT_CARD,
    borderColor: COLOR_AMBER,
    borderWidth: 1.2,
  });

  page.drawText('WORD & CHUNK BANK', {
    x: x + 12,
    y: y + cardHeight - 14,
    size: 8.5,
    font,
    color: COLOR_AMBER,
  });

  let cx = x + 12;
  let cy = y + cardHeight - 32;
  for (const w of cleanWords) {
    const pillW = Math.max(38, w.length * 6.5 + 16);
    if (cx + pillW > x + width - 10) {
      cx = x + 12;
      cy -= 19;
      if (cy < y + 4) break;
    }
    page.drawRectangle({
      x: cx,
      y: cy - 3,
      width: pillW,
      height: 15,
      color: COLOR_WHITE,
      borderColor: COLOR_PAPER_BORDER,
      borderWidth: 0.9,
    });
    page.drawText(w, {
      x: cx + 7,
      y: cy + 1,
      size: 9.5,
      font,
      color: COLOR_INK,
    });
    cx += pillW + 8;
  }

  return cardHeight;
}

/**
 * Strict inline SVG sanitizer:
 * Strips `<script>`, `on*`, `javascript:`, `<foreignObject>`, external `href`/`src` URLs,
 * `<style>`, `<iframe>`, `<object>`, `<embed>`, etc., leaving only clean vector primitives.
 */
export function sanitizeInlineSvg(raw: string): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return '';

  let out = trimmed
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!\[CDATA\[[\s\S]*?\]\]>/gi, '');

  const svgMatch = /<svg\b[\s\S]*?<\/svg>/i.exec(out);
  if (!svgMatch) return '';
  out = svgMatch[0];

  let prev = '';
  let guard = 0;
  while (out !== prev && guard < 8) {
    prev = out;
    guard += 1;
    for (const tag of DANGEROUS_SVG_TAGS) {
      const pairedRe = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`, 'gi');
      const openOnlyRe = new RegExp(`<\\/?${tag}\\b[^>]*\\/?>`, 'gi');
      out = out.replace(pairedRe, '').replace(openOnlyRe, '');
    }
  }

  out = out.replace(/<([a-zA-Z][a-zA-Z0-9:_-]*)([^>]*)>/g, (_whole, tagName: string, attrsRaw: string) => {
    let attrs = attrsRaw;
    attrs = attrs.replace(/\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    attrs = attrs.replace(
      /\s+(?:xlink:)?(?:href|src|action|formaction|poster)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,
      ''
    );
    attrs = attrs.replace(
      /\s+([a-zA-Z_:][a-zA-Z0-9:._-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g,
      (fullAttr, attrName: string, dq?: string, sq?: string, uq?: string) => {
        const attrVal = dq ?? sq ?? uq ?? '';
        if (
          tagName.toLowerCase() === 'svg' &&
          attrName.toLowerCase() === 'xmlns' &&
          attrVal.trim() === 'http://www.w3.org/2000/svg'
        ) {
          return ' xmlns="http://www.w3.org/2000/svg"';
        }
        if (
          /(?:javascript:|vbscript:|data:|https?:\/\/|\/\/|@import|expression\s*\(|url\s*\()/i.test(
            attrVal
          )
        ) {
          return '';
        }
        return fullAttr;
      }
    );
    return `<${tagName}${attrs}>`;
  });

  if (!/<svg\b[^>]*\bxmlns=/i.test(out)) {
    out = out.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  out = out.trim();
  if (!/^<svg\b[\s\S]*<\/svg>$/i.test(out) || out.length > 32 * 1024) {
    return '';
  }
  return out;
}

function readAttr(attrs: string, name: string): string | undefined {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const m = re.exec(attrs);
  return m ? (m[1] ?? m[2]) : undefined;
}

/**
 * Safely renders basic sanitized SVG primitives (`<rect>`, `<circle>`, `<line>`,
 * `<polygon>`, `<path>`) into a bounded box on a `pdf-lib` page.
 */
export function drawSimpleSanitizedSvg(
  page: PDFPage,
  x: number,
  y: number,
  w: number,
  h: number,
  svgMarkup: string
): boolean {
  const clean = sanitizeInlineSvg(svgMarkup);
  if (!clean) return false;

  const vbMatch = /viewBox\s*=\s*["']\s*([-\d.]+)\s+([-\d.]+)\s+([\d.]+)\s+([\d.]+)\s*["']/i.exec(clean);
  const vbX = vbMatch ? Number(vbMatch[1]) : 0;
  const vbY = vbMatch ? Number(vbMatch[2]) : 0;
  const vbW = vbMatch && Number(vbMatch[3]) > 0 ? Number(vbMatch[3]) : 100;
  const vbH = vbMatch && Number(vbMatch[4]) > 0 ? Number(vbMatch[4]) : 100;

  const scaleX = w / vbW;
  const scaleY = h / vbH;
  const scale = Math.min(scaleX, scaleY);
  const mapX = (sx: number) => x + (sx - vbX) * scale;
  const mapY = (sy: number) => y + h - (sy - vbY) * scale;

  let drawn = false;

  // <rect>
  for (const m of clean.matchAll(/<rect\b([^>]*)\/?>/gi)) {
    const attrs = m[1];
    const rx = Number(readAttr(attrs, 'x') ?? 0);
    const ry = Number(readAttr(attrs, 'y') ?? 0);
    const rw = Number(readAttr(attrs, 'width') ?? 0);
    const rh = Number(readAttr(attrs, 'height') ?? 0);
    if (!Number.isFinite(rw) || !Number.isFinite(rh) || rw <= 0 || rh <= 0) continue;
    const fill = parseHexColor(readAttr(attrs, 'fill'));
    const stroke = parseHexColor(readAttr(attrs, 'stroke'));
    const strokeWidth = Math.max(0.5, Number(readAttr(attrs, 'stroke-width') ?? 1) * scale);
    page.drawRectangle({
      x: mapX(rx),
      y: mapY(ry + rh),
      width: rw * scale,
      height: rh * scale,
      ...(fill ? { color: fill } : {}),
      ...(stroke ? { borderColor: stroke, borderWidth: strokeWidth } : {}),
    });
    drawn = true;
  }

  // <circle>
  for (const m of clean.matchAll(/<circle\b([^>]*)\/?>/gi)) {
    const attrs = m[1];
    const cx = Number(readAttr(attrs, 'cx') ?? 0);
    const cy = Number(readAttr(attrs, 'cy') ?? 0);
    const r = Number(readAttr(attrs, 'r') ?? 0);
    if (!Number.isFinite(r) || r <= 0) continue;
    const fill = parseHexColor(readAttr(attrs, 'fill'));
    const stroke = parseHexColor(readAttr(attrs, 'stroke'));
    const strokeWidth = Math.max(0.5, Number(readAttr(attrs, 'stroke-width') ?? 1) * scale);
    page.drawCircle({
      x: mapX(cx),
      y: mapY(cy),
      size: r * scale,
      ...(fill ? { color: fill } : {}),
      ...(stroke ? { borderColor: stroke, borderWidth: strokeWidth } : {}),
    });
    drawn = true;
  }

  // <line>
  for (const m of clean.matchAll(/<line\b([^>]*)\/?>/gi)) {
    const attrs = m[1];
    const x1 = Number(readAttr(attrs, 'x1') ?? 0);
    const y1 = Number(readAttr(attrs, 'y1') ?? 0);
    const x2 = Number(readAttr(attrs, 'x2') ?? 0);
    const y2 = Number(readAttr(attrs, 'y2') ?? 0);
    const stroke = parseHexColor(readAttr(attrs, 'stroke')) ?? COLOR_INK;
    const strokeWidth = Math.max(0.5, Number(readAttr(attrs, 'stroke-width') ?? 1.2) * scale);
    page.drawLine({
      start: { x: mapX(x1), y: mapY(y1) },
      end: { x: mapX(x2), y: mapY(y2) },
      thickness: strokeWidth,
      color: stroke,
    });
    drawn = true;
  }

  // <polygon> / <polyline>
  for (const m of clean.matchAll(/<(polygon|polyline)\b([^>]*)\/?>/gi)) {
    const isClosed = m[1].toLowerCase() === 'polygon';
    const attrs = m[2];
    const ptsRaw = readAttr(attrs, 'points') ?? '';
    const nums = ptsRaw
      .trim()
      .split(/[\s,]+/)
      .map(Number)
      .filter(Number.isFinite);
    if (nums.length < 4) continue;
    const stroke = parseHexColor(readAttr(attrs, 'stroke')) ?? COLOR_INK;
    const strokeWidth = Math.max(0.5, Number(readAttr(attrs, 'stroke-width') ?? 1.2) * scale);
    for (let i = 0; i + 3 < nums.length; i += 2) {
      page.drawLine({
        start: { x: mapX(nums[i]), y: mapY(nums[i + 1]) },
        end: { x: mapX(nums[i + 2]), y: mapY(nums[i + 3]) },
        thickness: strokeWidth,
        color: stroke,
      });
    }
    if (isClosed && nums.length >= 6) {
      page.drawLine({
        start: { x: mapX(nums[nums.length - 2]), y: mapY(nums[nums.length - 1]) },
        end: { x: mapX(nums[0]), y: mapY(nums[1]) },
        thickness: strokeWidth,
        color: stroke,
      });
    }
    drawn = true;
  }

  // <path> (uses pdf-lib drawSvgPath when available)
  for (const m of clean.matchAll(/<path\b([^>]*)\/?>/gi)) {
    const attrs = m[1];
    const d = readAttr(attrs, 'd');
    if (!d) continue;
    const stroke = parseHexColor(readAttr(attrs, 'stroke')) ?? COLOR_INK;
    const fill = parseHexColor(readAttr(attrs, 'fill'));
    const strokeWidth = Math.max(0.5, Number(readAttr(attrs, 'stroke-width') ?? 1.2));
    try {
      page.drawSvgPath(d, {
        x: x - vbX * scale,
        y: y + h + vbY * scale,
        scale,
        borderColor: stroke,
        borderWidth: strokeWidth,
        ...(fill ? { color: fill } : {}),
      });
      drawn = true;
    } catch {
      // Ignore unsupported SVG path commands gracefully
    }
  }

  return drawn;
}

/**
 * Dispatcher for `WorksheetVisualDiagramSpec` onto a `pdf-lib` page.
 * Returns the vertical height consumed in PDF points.
 */
export function drawVisualDiagramSpec(
  page: PDFPage,
  x: number,
  yTop: number,
  width: number,
  spec: WorksheetVisualDiagramSpec,
  font: PDFFont
): number {
  switch (spec.kind) {
    case 'ten_frame_pair': {
      const h = 84;
      return drawTenFramePair(page, x, yTop - h, width, spec.firstCount ?? 8, spec.secondCount ?? 5, font);
    }
    case 'number_line_hops': {
      const h = 82;
      return drawNumberLineHops(page, x, yTop - h, width, spec, font);
    }
    case 'base_ten_regroup': {
      const h = 86;
      return drawBaseTenRegroup(page, x, yTop - h, width, spec, font);
    }
    case 'analog_clock': {
      const h = 86;
      page.drawRectangle({
        x,
        y: yTop - h,
        width,
        height: h,
        color: COLOR_SOFT_CARD,
        borderColor: COLOR_PAPER_BORDER,
        borderWidth: 1,
      });
      drawAnalogClock(page, x + width / 2, yTop - h / 2 - 4, 32, spec.hour ?? 3, spec.minute ?? 15, font);
      if (spec.caption) {
        page.drawText(toPdfSafeText(spec.caption), {
          x: x + 12,
          y: yTop - 13,
          size: 8.5,
          font,
          color: COLOR_MUTED,
        });
      }
      return h;
    }
    case 'fraction_bars': {
      const bars = spec.bars ?? [
        { numerator: 1, denominator: 2, label: '1/2' },
        { numerator: 2, denominator: 4, label: '2/4' },
      ];
      const h = 20 + Math.min(4, Math.max(1, bars.length)) * 28;
      return drawFractionBars(page, x, yTop - h, width, bars, font);
    }
    case 'word_bank_box': {
      const h = 56;
      return drawWordBankBox(page, x, yTop - h, width, spec.words ?? [], font);
    }
    case 'sanitized_svg': {
      const h = 76;
      page.drawRectangle({
        x,
        y: yTop - h,
        width,
        height: h,
        color: COLOR_SOFT_CARD,
        borderColor: COLOR_PAPER_BORDER,
        borderWidth: 1,
      });
      if (spec.svgMarkup) {
        drawSimpleSanitizedSvg(page, x + width / 2 - 32, yTop - h + 6, 64, 64, spec.svgMarkup);
      }
      return h;
    }
  }
}

// ============================================================================
// Daylight Ivory SVG -> PNG Preview Renderer (for :8443 Blueprint Preview)
// ============================================================================

function renderVisualModelSvgMarkup(spec: WorksheetVisualDiagramSpec, x: number, y: number, w: number): { svg: string; height: number } {
  if (spec.kind === 'ten_frame_pair') {
    const a = clamp(Math.floor(spec.firstCount ?? 8), 0, 10);
    const b = clamp(Math.floor(spec.secondCount ?? 5), 0, 10);
    const cell = 30;
    const fw = cell * 5;
    const fh = cell * 2;
    const gap = 36;
    const sx = x + Math.round((w - (fw * 2 + gap)) / 2);
    const fy = y + 32;
    const parts: string[] = [
      `<rect x="${x}" y="${y}" width="${w}" height="108" rx="8" fill="#F3EDE0" stroke="#E5DEC9" stroke-width="1.5"/>`,
      `<text x="${sx}" y="${y + 22}" font-family="DejaVu Sans, Arial, sans-serif" font-size="13" fill="#52525B">Make-10 Bridge Model (${a} + ${b})</text>`,
    ];
    const drawFrame = (fx: number, count: number, fillHex: string) => {
      parts.push(`<rect x="${fx}" y="${fy}" width="${fw}" height="${fh}" fill="#FFFFFF" stroke="#18181B" stroke-width="1.6"/>`);
      for (let c = 1; c < 5; c += 1) {
        parts.push(`<line x1="${fx + c * cell}" y1="${fy}" x2="${fx + c * cell}" y2="${fy + fh}" stroke="#18181B" stroke-width="1"/>`);
      }
      parts.push(`<line x1="${fx}" y1="${fy + cell}" x2="${fx + fw}" y2="${fy + cell}" stroke="#18181B" stroke-width="1"/>`);
      for (let i = 0; i < count; i += 1) {
        const cx = fx + (i % 5) * cell + cell / 2;
        const cy = fy + Math.floor(i / 5) * cell + cell / 2;
        parts.push(`<circle cx="${cx}" cy="${cy}" r="9" fill="${fillHex}"/>`);
      }
    };
    drawFrame(sx, a, COBALT_HEX);
    drawFrame(sx + fw + gap, b, CRIMSON_HEX);
    return { svg: parts.join('\n'), height: 108 };
  }

  if (spec.kind === 'number_line_hops') {
    const minVal = spec.min ?? 20;
    const maxVal = spec.max && spec.max > minVal ? spec.max : minVal + 50;
    const startAt = spec.startAt ?? minVal + 10;
    const hops = spec.hops && spec.hops.length > 0 ? spec.hops : [{ delta: 20, label: '+20' }, { delta: 8, label: '+8' }];
    const lx0 = x + 36;
    const lx1 = x + w - 36;
    const ly = y + 74;
    const valX = (v: number) => lx0 + clamp((v - minVal) / (maxVal - minVal), 0, 1) * (lx1 - lx0);
    const parts: string[] = [
      `<rect x="${x}" y="${y}" width="${w}" height="106" rx="8" fill="#F3EDE0" stroke="#E5DEC9" stroke-width="1.5"/>`,
      `<text x="${x + 16}" y="${y + 20}" font-family="DejaVu Sans, Arial, sans-serif" font-size="12" fill="#52525B">${escapeXml(spec.caption ?? 'Number Line Hops')}</text>`,
      `<line x1="${lx0}" y1="${ly}" x2="${lx1}" y2="${ly}" stroke="#18181B" stroke-width="2"/>`,
    ];
    const step = spec.step ?? 10;
    for (let v = minVal; v <= maxVal; v += step) {
      const tx = valX(v);
      parts.push(`<line x1="${tx}" y1="${ly - 6}" x2="${tx}" y2="${ly + 6}" stroke="#18181B" stroke-width="1.4"/>`);
      parts.push(`<text x="${tx}" y="${ly + 22}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="11" fill="#52525B">${Math.round(v)}</text>`);
    }
    let cur = startAt;
    for (const hop of hops) {
      const nxt = cur + hop.delta;
      const x0 = valX(cur);
      const x1 = valX(nxt);
      const mx = (x0 + x1) / 2;
      parts.push(`<path d="M ${x0} ${ly} Q ${mx} ${ly - 44} ${x1} ${ly}" fill="none" stroke="${COBALT_HEX}" stroke-width="2" stroke-dasharray="5,3"/>`);
      parts.push(`<text x="${mx}" y="${ly - 28}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="12" font-weight="bold" fill="${COBALT_HEX}">${escapeXml(hop.label ?? `+${hop.delta}`)}</text>`);
      cur = nxt;
    }
    const fx = valX(cur);
    parts.push(`<line x1="${fx}" y1="${ly}" x2="${fx}" y2="${ly - 22}" stroke="${CRIMSON_HEX}" stroke-width="2"/>`);
    parts.push(`<rect x="${fx}" y="${ly - 22}" width="14" height="9" fill="${CRIMSON_HEX}"/>`);
    return { svg: parts.join('\n'), height: 106 };
  }

  if (spec.kind === 'base_ten_regroup') {
    const tensA = spec.tensA ?? 2;
    const onesA = spec.onesA ?? 7;
    const tensB = spec.tensB ?? 1;
    const onesB = spec.onesB ?? 5;
    const parts: string[] = [
      `<rect x="${x}" y="${y}" width="${w}" height="104" rx="8" fill="#F3EDE0" stroke="#E5DEC9" stroke-width="1.5"/>`,
      `<text x="${x + 16}" y="${y + 20}" font-family="DejaVu Sans, Arial, sans-serif" font-size="12" fill="#52525B">${escapeXml(spec.caption ?? `Base-Ten Regrouping (${tensA * 10 + onesA} + ${tensB * 10 + onesB})`)}</text>`,
    ];
    let cx = x + 22;
    const by = y + 32;
    for (let i = 0; i < tensA; i += 1) {
      parts.push(`<rect x="${cx}" y="${by}" width="11" height="58" fill="#DCE9FE" stroke="#18181B" stroke-width="1"/>`);
      cx += 15;
    }
    cx += 8;
    for (let i = 0; i < onesA; i += 1) {
      parts.push(`<rect x="${cx + (i % 3) * 12}" y="${by + Math.floor(i / 3) * 12}" width="9" height="9" fill="#DCE9FE" stroke="#18181B" stroke-width="0.9"/>`);
    }
    cx += 48;
    parts.push(`<text x="${cx}" y="${by + 36}" font-family="DejaVu Sans, Arial, sans-serif" font-size="22" font-weight="bold" fill="#18181B">+</text>`);
    cx += 26;
    for (let i = 0; i < tensB; i += 1) {
      parts.push(`<rect x="${cx}" y="${by}" width="11" height="58" fill="#FEE2E2" stroke="#18181B" stroke-width="1"/>`);
      cx += 15;
    }
    cx += 8;
    for (let i = 0; i < onesB; i += 1) {
      parts.push(`<rect x="${cx + (i % 3) * 12}" y="${by + Math.floor(i / 3) * 12}" width="9" height="9" fill="#FEE2E2" stroke="#18181B" stroke-width="0.9"/>`);
    }
    cx += 56;
    parts.push(`<text x="${cx}" y="${by + 34}" font-family="DejaVu Sans, Arial, sans-serif" font-size="13" font-weight="bold" fill="${AMBER_HEX}">10 ones -&gt; 1 ten</text>`);
    return { svg: parts.join('\n'), height: 104 };
  }

  if (spec.kind === 'word_bank_box') {
    const words = (spec.words ?? []).slice(0, 12);
    const parts: string[] = [
      `<rect x="${x}" y="${y}" width="${w}" height="74" rx="8" fill="#F3EDE0" stroke="${AMBER_HEX}" stroke-width="1.6"/>`,
      `<text x="${x + 14}" y="${y + 20}" font-family="DejaVu Sans, Arial, sans-serif" font-size="12" font-weight="bold" fill="${AMBER_HEX}">WORD &amp; CHUNK BANK</text>`,
      `<text x="${x + 14}" y="${y + 48}" font-family="DejaVu Sans, Arial, sans-serif" font-size="15" fill="#18181B">${escapeXml(words.join('   *   '))}</text>`,
    ];
    return { svg: parts.join('\n'), height: 74 };
  }

  return {
    svg: `<rect x="${x}" y="${y}" width="${w}" height="64" rx="8" fill="#F3EDE0" stroke="#E5DEC9" stroke-width="1.5"/><text x="${x + 16}" y="${y + 36}" font-family="DejaVu Sans, Arial, sans-serif" font-size="13" fill="#52525B">${escapeXml(spec.caption ?? spec.kind)}</text>`,
    height: 64,
  };
}

/**
 * Generates a clean Daylight Ivory SVG preview of a `WorksheetBlueprint` page.
 * Used with `sharp(Buffer.from(svg)).png()` to create crisp previews for `:8443` and `:4000`.
 */
export function renderBlueprintPreviewSvg(
  blueprint: WorksheetBlueprint,
  pageIndex: number,
  options: { childName?: string; width?: number; height?: number } = {}
): string {
  const width = options.width ?? 816;
  const height = options.height ?? 1056;
  const sectionsOnPage =
    blueprint.sections.length > 1 && pageIndex > 0
      ? [blueprint.sections[Math.min(pageIndex, blueprint.sections.length - 1)]]
      : pageIndex === 0 && blueprint.sections.length > 1
        ? [blueprint.sections[0]]
        : blueprint.sections;

  const lines: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect x="0" y="0" width="${width}" height="${height}" fill="${DAYLIGHT_IVORY_HEX}"/>`,
    `<rect x="24" y="24" width="${width - 48}" height="${height - 48}" rx="10" fill="${DAYLIGHT_IVORY_HEX}" stroke="${PAPER_BORDER_HEX}" stroke-width="2"/>`,
  ];

  let y = 66;
  if (pageIndex === 0) {
    lines.push(
      `<text x="52" y="${y}" font-family="DejaVu Sans, Arial, sans-serif" font-size="24" font-weight="bold" fill="${INK_CHARCOAL_HEX}">${escapeXml(blueprint.title)}</text>`
    );
    y += 24;
    const meta = `${blueprint.subject.toUpperCase()}  *  Grade ${blueprint.gradeBand}  *  ${options.childName ? `Explorer: ${options.childName}` : 'XploreOS Worksheet'}`;
    lines.push(
      `<text x="52" y="${y}" font-family="DejaVu Sans, Arial, sans-serif" font-size="13" fill="${INK_MUTED_HEX}">${escapeXml(meta)}</text>`
    );
    y += 24;
    lines.push(
      `<rect x="52" y="${y - 12}" width="${width - 104}" height="34" rx="6" fill="#F3EDE0" stroke="${PAPER_BORDER_HEX}" stroke-width="1"/>`
    );
    lines.push(
      `<text x="64" y="${y + 10}" font-family="DejaVu Sans, Arial, sans-serif" font-size="13" fill="${INK_CHARCOAL_HEX}">${escapeXml(blueprint.instructions.slice(0, 96))}</text>`
    );
    y += 42;
  } else {
    lines.push(
      `<text x="52" y="${y}" font-family="DejaVu Sans, Arial, sans-serif" font-size="18" font-weight="bold" fill="${INK_CHARCOAL_HEX}">${escapeXml(blueprint.title)} — Page ${pageIndex + 1}</text>`
    );
    y += 32;
  }

  for (const section of sectionsOnPage) {
    lines.push(
      `<text x="52" y="${y}" font-family="DejaVu Sans, Arial, sans-serif" font-size="16" font-weight="bold" fill="${COBALT_HEX}">${escapeXml(section.heading)}</text>`
    );
    y += 14;

    if (section.visualModel) {
      const vm = renderVisualModelSvgMarkup(section.visualModel, 52, y, width - 104);
      lines.push(vm.svg);
      y += vm.height + 22;
    }

    const isGrid =
      section.items.length >= 2 &&
      section.items.every(
        (it) => it.layout === 'horizontal_equation' || it.layout === 'vertical_regroup_arithmetic'
      );

    if (isGrid) {
      const cols = section.items[0].layout === 'vertical_regroup_arithmetic' ? 3 : 2;
      const colW = (width - 104 - (cols - 1) * 18) / cols;
      const rowH = section.items[0].layout === 'vertical_regroup_arithmetic' ? 148 : 74;

      section.items.forEach((item, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const ix = 52 + col * (colW + 18);
        const iy = y + row * (rowH + 14);
        if (iy + rowH > height - 48) return;

        lines.push(
          `<rect x="${ix}" y="${iy}" width="${colW}" height="${rowH}" rx="8" fill="#FFFFFF" stroke="${PAPER_BORDER_HEX}" stroke-width="1.5"/>`
        );
        lines.push(
          `<text x="${ix + 12}" y="${iy + 22}" font-family="DejaVu Sans, Arial, sans-serif" font-size="13" font-weight="bold" fill="${INK_MUTED_HEX}">#${item.number}</text>`
        );

        if (item.layout === 'vertical_regroup_arithmetic') {
          const top = String(item.topOperand ?? 27);
          const bot = String(item.bottomOperand ?? 15);
          const op = item.operator ?? '+';
          if (item.needsCarryBox !== false) {
            lines.push(
              `<rect x="${ix + colW / 2 - 22}" y="${iy + 16}" width="26" height="24" rx="4" fill="#FEF3C7" stroke="${AMBER_HEX}" stroke-width="1.4" stroke-dasharray="3,2"/>`
            );
          }
          lines.push(
            `<text x="${ix + colW / 2 + 28}" y="${iy + 64}" text-anchor="end" font-family="DejaVu Sans Mono, monospace" font-size="24" font-weight="bold" fill="${INK_CHARCOAL_HEX}">${escapeXml(top)}</text>`
          );
          lines.push(
            `<text x="${ix + colW / 2 - 28}" y="${iy + 94}" font-family="DejaVu Sans Mono, monospace" font-size="22" font-weight="bold" fill="${INK_CHARCOAL_HEX}">${escapeXml(op)}</text>`
          );
          lines.push(
            `<text x="${ix + colW / 2 + 28}" y="${iy + 94}" text-anchor="end" font-family="DejaVu Sans Mono, monospace" font-size="24" font-weight="bold" fill="${INK_CHARCOAL_HEX}">${escapeXml(bot)}</text>`
          );
          lines.push(
            `<line x1="${ix + colW / 2 - 36}" y1="${iy + 104}" x2="${ix + colW / 2 + 34}" y2="${iy + 104}" stroke="${INK_CHARCOAL_HEX}" stroke-width="2.2"/>`
          );
          lines.push(
            `<rect x="${ix + colW / 2 - 34}" y="${iy + 112}" width="70" height="28" rx="5" fill="#EFF6FF" stroke="${COBALT_HEX}" stroke-width="1.5"/>`
          );
        } else {
          lines.push(
            `<text x="${ix + 44}" y="${iy + 46}" font-family="DejaVu Sans, Arial, sans-serif" font-size="22" font-weight="bold" fill="${INK_CHARCOAL_HEX}">${escapeXml(item.promptText.slice(0, 22))}</text>`
          );
          lines.push(
            `<rect x="${ix + colW - 88}" y="${iy + 20}" width="72" height="36" rx="6" fill="#EFF6FF" stroke="${COBALT_HEX}" stroke-width="1.6"/>`
          );
        }
      });

      const totalRows = Math.ceil(section.items.length / cols);
      y += totalRows * (rowH + 14) + 18;
    } else {
      for (const item of section.items) {
        if (y > height - 110) break;
        const cardH = item.layout === 'word_problem_choices' ? 164 : 84;
        lines.push(
          `<rect x="52" y="${y}" width="${width - 104}" height="${cardH}" rx="8" fill="#FFFFFF" stroke="${PAPER_BORDER_HEX}" stroke-width="1.5"/>`
        );
        lines.push(
          `<text x="68" y="${y + 26}" font-family="DejaVu Sans, Arial, sans-serif" font-size="14" font-weight="bold" fill="${INK_CHARCOAL_HEX}">${item.number}. ${escapeXml(item.promptText.slice(0, 88))}</text>`
        );
        if (item.layout === 'word_problem_choices' && item.choices) {
          let cx = 68;
          item.choices.slice(0, 4).forEach((ch) => {
            lines.push(
              `<circle cx="${cx + 9}" cy="${y + 62}" r="9" fill="#EFF6FF" stroke="${COBALT_HEX}" stroke-width="1.6"/>`
            );
            lines.push(
              `<text x="${cx + 24}" y="${y + 67}" font-family="DejaVu Sans, Arial, sans-serif" font-size="13" fill="${INK_CHARCOAL_HEX}">${escapeXml(ch.label.slice(0, 26))}</text>`
            );
            cx += 210;
          });
          lines.push(
            `<text x="68" y="${y + 124}" font-family="DejaVu Sans, Arial, sans-serif" font-size="15" font-weight="bold" fill="${INK_CHARCOAL_HEX}">${escapeXml(item.equationStem ?? 'Total =')}</text>`
          );
          lines.push(
            `<rect x="210" y="${y + 102}" width="92" height="34" rx="6" fill="#EFF6FF" stroke="${COBALT_HEX}" stroke-width="1.6"/>`
          );
          if (item.unitSuffix) {
            lines.push(
              `<text x="312" y="${y + 124}" font-family="DejaVu Sans, Arial, sans-serif" font-size="14" fill="${INK_MUTED_HEX}">${escapeXml(item.unitSuffix)}</text>`
            );
          }
        } else {
          lines.push(
            `<rect x="68" y="${y + 42}" width="${width - 136}" height="28" rx="5" fill="#EFF6FF" stroke="${COBALT_HEX}" stroke-width="1.4"/>`
          );
        }
        y += cardH + 14;
      }
    }
  }

  lines.push('</svg>');
  return lines.join('\n');
}

export async function renderBlueprintPreviewPng(
  blueprint: WorksheetBlueprint,
  pageIndex: number,
  options: { childName?: string; width?: number; height?: number } = {}
): Promise<Buffer> {
  const svg = renderBlueprintPreviewSvg(blueprint, pageIndex, options);
  return sharp(Buffer.from(svg)).png({ compressionLevel: 8 }).toBuffer();
}
