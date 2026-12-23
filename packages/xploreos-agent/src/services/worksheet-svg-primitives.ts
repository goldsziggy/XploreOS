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
export const COLOR_EMERALD = rgb(0.059, 0.569, 0.396); // #0F9165
export const COLOR_EMERALD_SOFT = rgb(0.847, 0.961, 0.902); // #D8F5E6
export const COLOR_AMBER_SOFT = rgb(0.996, 0.945, 0.812); // #FEF1CF
export const COLOR_CRIMSON_SOFT = rgb(0.996, 0.886, 0.886); // #FEE2E2
export const COLOR_WATER_SOFT = rgb(0.867, 0.937, 0.988); // #DDEFFC
export const COLOR_WATER_STROKE = rgb(0.275, 0.565, 0.812); // #4690CF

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
    .replace(/\u2605/g, '*')
    .replace(/\u2192/g, '->')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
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
 * Draws Math-U-See-style colored/shaded proportional integer bar strips showing
 * make-10 / part-part-whole relationships for scaffolded ('easier') math worksheets.
 */
export function drawIntegerBars(
  page: PDFPage,
  x: number,
  y: number,
  width: number,
  firstCount: number,
  secondCount: number,
  font: PDFFont
): number {
  const a = clamp(Math.floor(firstCount), 1, 10);
  const b = clamp(Math.floor(secondCount), 1, 10);
  const totalUnits = Math.max(10, a + b);
  const cardHeight = 84;

  page.drawRectangle({
    x,
    y,
    width,
    height: cardHeight,
    color: COLOR_SOFT_CARD,
    borderColor: COLOR_PAPER_BORDER,
    borderWidth: 1,
  });

  const caption =
    a + b === 10
      ? `Integer Bars (Make 10): ${a} + ${b} = 10`
      : a + b < 10
        ? `Integer Bars (Part-Part-Whole): ${a} + ${b} inside 10`
        : `Integer Bars (Bridge 10): ${a} + ${b}`;

  page.drawText(toPdfSafeText(caption), {
    x: x + 14,
    y: y + cardHeight - 15,
    size: 9,
    font,
    color: COLOR_MUTED,
  });

  const padX = 24;
  const maxBarW = Math.min(360, width - padX * 2 - 42);
  const unitW = maxBarW / totalUnits;
  const barH = 19;
  const startX = x + (width - unitW * totalUnits) / 2;
  const topBarY = y + 42;
  const botBarY = y + 15;

  const drawSegmentedBar = (
    bx: number,
    by: number,
    units: number,
    fill: ReturnType<typeof rgb>,
    label: string
  ) => {
    const bw = units * unitW;
    page.drawRectangle({
      x: bx,
      y: by,
      width: bw,
      height: barH,
      color: fill,
      borderColor: COLOR_INK,
      borderWidth: 1.1,
    });
    for (let u = 1; u < units; u += 1) {
      page.drawLine({
        start: { x: bx + u * unitW, y: by },
        end: { x: bx + u * unitW, y: by + barH },
        thickness: 0.6,
        color: COLOR_INK,
      });
    }
    page.drawText(label, {
      x: bx + bw / 2 - label.length * 3,
      y: by + 5.5,
      size: 10,
      font,
      color: COLOR_INK,
    });
  };

  // Top whole reference bar (10-bar)
  drawSegmentedBar(startX, topBarY, 10, COLOR_COBALT_SOFT, '10');
  if (totalUnits > 10) {
    drawSegmentedBar(startX + 10 * unitW, topBarY, totalUnits - 10, COLOR_WHITE, `+${totalUnits - 10}`);
  }

  // Bottom part-part bars aligned directly below
  drawSegmentedBar(startX, botBarY, a, COLOR_EMERALD_SOFT, String(a));
  drawSegmentedBar(startX + a * unitW, botBarY, b, COLOR_AMBER_SOFT, String(b));

  // If a + b < 10, draw dashed empty units up to 10 so part-part-whole gap is clear
  if (a + b < 10) {
    const remX = startX + (a + b) * unitW;
    const remW = (10 - (a + b)) * unitW;
    page.drawLine({
      start: { x: remX, y: botBarY },
      end: { x: remX + remW, y: botBarY },
      thickness: 0.9,
      color: COLOR_MUTED,
      dashArray: [3, 2],
    });
    page.drawLine({
      start: { x: remX, y: botBarY + barH },
      end: { x: remX + remW, y: botBarY + barH },
      thickness: 0.9,
      color: COLOR_MUTED,
      dashArray: [3, 2],
    });
    page.drawLine({
      start: { x: remX + remW, y: botBarY },
      end: { x: remX + remW, y: botBarY + barH },
      thickness: 0.9,
      color: COLOR_MUTED,
      dashArray: [3, 2],
    });
  }

  return cardHeight;
}

export interface StateMapCalloutRect {
  key: 'border' | 'capital' | 'region';
  label: string;
  xPt: number;
  yPt: number;
  wPt: number;
  hPt: number;
}

export interface DrawStateMapCalloutsResult {
  height: number;
  calloutRects: StateMapCalloutRect[];
}

function getStatePolygonNormalized(stateName: string): Array<[number, number]> {
  const low = stateName.trim().toLowerCase();
  if (low.includes('ohio')) {
    return [
      [0.12, 0.86],
      [0.36, 0.84],
      [0.64, 0.82],
      [0.86, 0.90],
      [0.88, 0.56],
      [0.78, 0.34],
      [0.62, 0.16],
      [0.42, 0.18],
      [0.24, 0.28],
      [0.12, 0.34],
    ];
  }
  if (low.includes('virginia')) {
    return [
      [0.08, 0.24],
      [0.32, 0.42],
      [0.54, 0.68],
      [0.72, 0.86],
      [0.88, 0.64],
      [0.84, 0.42],
      [0.92, 0.24],
    ];
  }
  if (low.includes('colorado')) {
    return [
      [0.10, 0.82],
      [0.90, 0.82],
      [0.90, 0.18],
      [0.10, 0.18],
    ];
  }
  if (low.includes('texas')) {
    return [
      [0.36, 0.92],
      [0.60, 0.92],
      [0.60, 0.66],
      [0.88, 0.62],
      [0.92, 0.38],
      [0.64, 0.10],
      [0.46, 0.26],
      [0.26, 0.22],
      [0.08, 0.46],
      [0.36, 0.50],
    ];
  }
  // Classic Pennsylvania / Keystone state silhouette
  return [
    [0.08, 0.84],
    [0.16, 0.92],
    [0.22, 0.84],
    [0.86, 0.84],
    [0.92, 0.64],
    [0.88, 0.44],
    [0.94, 0.28],
    [0.84, 0.18],
    [0.08, 0.18],
  ];
}

function drawVectorStar(
  page: PDFPage,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  color: ReturnType<typeof rgb>
): void {
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < 10; i += 1) {
    const angle = Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? outerR : innerR;
    pts.push({ x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r });
  }
  for (let i = 0; i < pts.length; i += 1) {
    const p0 = pts[i];
    const p1 = pts[(i + 1) % pts.length];
    page.drawLine({ start: p0, end: p1, thickness: 1.1, color });
  }
  page.drawCircle({ x: cx, y: cy, size: innerR * 0.65, color });
}

function drawCompassRose(page: PDFPage, cx: number, cy: number, r: number, font: PDFFont): void {
  page.drawCircle({
    x: cx,
    y: cy,
    size: r,
    color: COLOR_WHITE,
    borderColor: COLOR_INK,
    borderWidth: 1,
  });
  page.drawLine({ start: { x: cx, y: cy - r + 2 }, end: { x: cx, y: cy + r - 2 }, thickness: 1.2, color: COLOR_INK });
  page.drawLine({ start: { x: cx - r + 2, y: cy }, end: { x: cx + r - 2, y: cy }, thickness: 1.2, color: COLOR_INK });
  page.drawLine({ start: { x: cx - 3.5, y: cy + r - 8 }, end: { x: cx, y: cy + r - 2 }, thickness: 1.4, color: COLOR_CRIMSON });
  page.drawLine({ start: { x: cx + 3.5, y: cy + r - 8 }, end: { x: cx, y: cy + r - 2 }, thickness: 1.4, color: COLOR_CRIMSON });

  page.drawText('N', { x: cx - 3, y: cy + r + 3, size: 8, font, color: COLOR_CRIMSON });
  page.drawText('S', { x: cx - 2.8, y: cy - r - 9, size: 7.5, font, color: COLOR_INK });
  page.drawText('E', { x: cx + r + 3, y: cy - 3, size: 7.5, font, color: COLOR_INK });
  page.drawText('W', { x: cx - r - 10, y: cy - 3, size: 7.5, font, color: COLOR_INK });
}

function drawDashedPolygon(
  page: PDFPage,
  points: Array<{ x: number; y: number }>,
  options: { color?: ReturnType<typeof rgb>; thickness?: number; dashArray?: number[] } = {}
): void {
  const color = options.color ?? COLOR_INK;
  const thickness = options.thickness ?? 1.5;
  const dashArray = options.dashArray ?? [5, 3];
  for (let i = 0; i < points.length; i += 1) {
    const p0 = points[i];
    const p1 = points[(i + 1) % points.length];
    page.drawLine({
      start: p0,
      end: p1,
      thickness,
      color,
      dashArray,
    });
  }
}

/**
 * Renders a crisp vector US state or multi-state regional map inside a Daylight Ivory
 * bordered frame, complete with dashed borders, bold state name, circled capital star,
 * pointer arrows, optional Compass Rose, and exact PDF coordinates for write-on callout lines.
 */
export function drawStateMapCallouts(
  page: PDFPage,
  x: number,
  y: number,
  width: number,
  height: number,
  spec: WorksheetVisualDiagramSpec,
  font: PDFFont
): DrawStateMapCalloutsResult {
  const variant = spec.mapVariant ?? 'single_state';
  const stateName = toPdfSafeText(spec.stateName || 'Pennsylvania');
  const titleText = toPdfSafeText(
    spec.regionTitle ||
      spec.caption ||
      (variant === 'multi_state_region'
        ? `${stateName} Coastal Region Map`
        : `${stateName} State Map`)
  );

  // Outer Daylight Ivory bordered map frame
  page.drawRectangle({
    x,
    y,
    width,
    height,
    color: COLOR_WHITE,
    borderColor: COLOR_PAPER_BORDER,
    borderWidth: 1.3,
  });

  // Subtle top title ribbon
  page.drawRectangle({
    x: x + 1,
    y: y + height - 22,
    width: width - 2,
    height: 21,
    color: COLOR_SOFT_CARD,
  });
  page.drawLine({
    start: { x, y: y + height - 22 },
    end: { x: x + width, y: y + height - 22 },
    thickness: 0.9,
    color: COLOR_PAPER_BORDER,
  });
  page.drawText(titleText, {
    x: x + 12,
    y: y + height - 15,
    size: 9.5,
    font,
    color: COLOR_INK,
  });

  const calloutRects: StateMapCalloutRect[] = [];
  const innerTop = y + height - 28;
  const innerBottom = y + 14;
  const innerH = Math.max(100, innerTop - innerBottom);

  if (variant === 'multi_state_region') {
    const mapLeft = x + 18;
    const mapW = Math.min(310, width * 0.58);
    const mapRight = mapLeft + mapW;
    const waterW = 54;

    page.drawRectangle({
      x: mapRight - waterW,
      y: innerBottom,
      width: waterW,
      height: innerH,
      color: COLOR_WATER_SOFT,
      borderColor: COLOR_WATER_STROKE,
      borderWidth: 0.8,
    });
    for (let wy = innerBottom + 24; wy < innerTop - 16; wy += 28) {
      page.drawLine({
        start: { x: mapRight - waterW + 10, y: wy },
        end: { x: mapRight - 10, y: wy },
        thickness: 0.7,
        color: COLOR_WATER_STROKE,
        dashArray: [6, 4],
      });
    }
    page.drawText('OCEAN', {
      x: mapRight - waterW + 10,
      y: innerBottom + 10,
      size: 7.5,
      font,
      color: COLOR_WATER_STROKE,
    });

    const polyNorth = [
      { x: mapLeft + 16, y: innerTop - 6 },
      { x: mapRight - waterW + 6, y: innerTop - 6 },
      { x: mapRight - waterW + 12, y: innerBottom + innerH * 0.66 },
      { x: mapLeft + 10, y: innerBottom + innerH * 0.68 },
    ];
    const polyMain = [
      { x: mapLeft + 10, y: innerBottom + innerH * 0.68 },
      { x: mapRight - waterW + 12, y: innerBottom + innerH * 0.66 },
      { x: mapRight - waterW + 28, y: innerBottom + innerH * 0.52 },
      { x: mapRight - waterW + 6, y: innerBottom + innerH * 0.42 },
      { x: mapRight - waterW + 2, y: innerBottom + innerH * 0.28 },
      { x: mapLeft + 14, y: innerBottom + innerH * 0.28 },
    ];
    const polySouth = [
      { x: mapLeft + 14, y: innerBottom + innerH * 0.28 },
      { x: mapRight - waterW + 2, y: innerBottom + innerH * 0.28 },
      { x: mapRight - waterW - 4, y: innerBottom + 6 },
      { x: mapLeft + 20, y: innerBottom + 6 },
    ];

    page.drawRectangle({
      x: mapLeft + 12,
      y: innerBottom + innerH * 0.29,
      width: mapRight - waterW - mapLeft - 8,
      height: innerH * 0.38,
      color: COLOR_SOFT_CARD,
    });

    drawDashedPolygon(page, polyNorth, { color: COLOR_MUTED, thickness: 1.1, dashArray: [4, 3] });
    drawDashedPolygon(page, polySouth, { color: COLOR_MUTED, thickness: 1.1, dashArray: [4, 3] });
    drawDashedPolygon(page, polyMain, { color: COLOR_INK, thickness: 1.7, dashArray: [5, 3] });

    const neighbors = spec.neighborLabels ?? ['North State', 'South State'];
    page.drawText(toPdfSafeText(neighbors[0] ?? 'North State'), {
      x: mapLeft + 44,
      y: innerBottom + innerH * 0.78,
      size: 8.5,
      font,
      color: COLOR_MUTED,
    });
    page.drawText(stateName.toUpperCase(), {
      x: mapLeft + 38,
      y: innerBottom + innerH * 0.48,
      size: 11.5,
      font,
      color: COLOR_INK,
    });
    page.drawText(toPdfSafeText(neighbors[1] ?? 'South State'), {
      x: mapLeft + 44,
      y: innerBottom + innerH * 0.14,
      size: 8.5,
      font,
      color: COLOR_MUTED,
    });

    // Circled capital star inside primary state
    const starX = mapLeft + mapW * 0.56;
    const starY = innerBottom + innerH * 0.46;
    page.drawCircle({
      x: starX,
      y: starY,
      size: 7.5,
      color: COLOR_WHITE,
      borderColor: COLOR_INK,
      borderWidth: 1.2,
    });
    drawVectorStar(page, starX, starY, 5.2, 2.2, COLOR_CRIMSON);

    const calloutX = mapRight + 20;
    const calloutW = Math.max(96, x + width - calloutX - 16);

    // 1. Border callout
    const borderLineY = innerTop - 32;
    const borderTargetX = mapLeft + mapW * 0.42;
    const borderTargetY = innerBottom + innerH * 0.68;
    page.drawLine({ start: { x: calloutX - 4, y: borderLineY + 6 }, end: { x: borderTargetX, y: borderLineY + 6 }, thickness: 1.1, color: COLOR_INK });
    page.drawLine({ start: { x: borderTargetX, y: borderLineY + 6 }, end: { x: borderTargetX, y: borderTargetY + 3 }, thickness: 1.1, color: COLOR_INK });
    page.drawLine({ start: { x: borderTargetX - 3.5, y: borderTargetY + 8 }, end: { x: borderTargetX, y: borderTargetY + 2 }, thickness: 1.1, color: COLOR_INK });
    page.drawLine({ start: { x: borderTargetX + 3.5, y: borderTargetY + 8 }, end: { x: borderTargetX, y: borderTargetY + 2 }, thickness: 1.1, color: COLOR_INK });
    page.drawLine({ start: { x: calloutX, y: borderLineY }, end: { x: calloutX + calloutW, y: borderLineY }, thickness: 1.3, color: COLOR_INK });
    calloutRects.push({
      key: 'border',
      label: spec.borderCalloutLabel ?? 'border',
      xPt: calloutX,
      yPt: borderLineY + 2,
      wPt: calloutW,
      hPt: 20,
    });

    // 2. Capital callout
    const capLineY = starY - 4;
    page.drawLine({ start: { x: starX + 9, y: starY }, end: { x: calloutX - 4, y: starY }, thickness: 1.1, color: COLOR_INK });
    page.drawLine({ start: { x: calloutX, y: capLineY }, end: { x: calloutX + calloutW, y: capLineY }, thickness: 1.3, color: COLOR_INK });
    calloutRects.push({
      key: 'capital',
      label: spec.capitalCalloutLabel ?? 'capital',
      xPt: calloutX,
      yPt: capLineY + 2,
      wPt: calloutW,
      hPt: 20,
    });

    // 3. Coast / Region callout
    const coastLineY = innerBottom + 26;
    const coastTargetX = mapRight - waterW + 2;
    const coastTargetY = innerBottom + innerH * 0.34;
    page.drawLine({ start: { x: coastTargetX, y: coastTargetY }, end: { x: calloutX - 4, y: coastLineY + 6 }, thickness: 1.1, color: COLOR_COBALT });
    page.drawLine({ start: { x: calloutX, y: coastLineY }, end: { x: calloutX + calloutW, y: coastLineY }, thickness: 1.3, color: COLOR_INK });
    calloutRects.push({
      key: 'region',
      label: 'coast',
      xPt: calloutX,
      yPt: coastLineY + 2,
      wPt: calloutW,
      hPt: 20,
    });

    if (spec.showCompassRose !== false) {
      drawCompassRose(page, x + width - 38, y + height - 50, 14, font);
    }

    return { height, calloutRects };
  }

  // Single-state vector map variant
  const polyNorm = getStatePolygonNormalized(stateName);
  const stateBoxX = x + 32;
  const stateBoxY = innerBottom + 10;
  const stateBoxW = Math.min(265, width * 0.52);
  const stateBoxH = Math.max(92, innerH - 36);

  const pts = polyNorm.map(([nx, ny]) => ({
    x: stateBoxX + nx * stateBoxW,
    y: stateBoxY + ny * stateBoxH,
  }));

  page.drawRectangle({
    x: stateBoxX + stateBoxW * 0.12,
    y: stateBoxY + stateBoxH * 0.21,
    width: stateBoxW * 0.74,
    height: stateBoxH * 0.60,
    color: COLOR_SOFT_CARD,
  });

  drawDashedPolygon(page, pts, { color: COLOR_INK, thickness: 1.7, dashArray: [6, 3.5] });

  const nameSize = 13.5;
  const approxNameW = stateName.length * 7.2;
  page.drawText(stateName, {
    x: stateBoxX + stateBoxW * 0.48 - approxNameW / 2,
    y: stateBoxY + stateBoxH * 0.54,
    size: nameSize,
    font,
    color: COLOR_INK,
  });

  // Circled capital star inside lower-right area of state
  const starX = stateBoxX + stateBoxW * 0.66;
  const starY = stateBoxY + stateBoxH * 0.34;
  page.drawCircle({
    x: starX,
    y: starY,
    size: 8,
    color: COLOR_WHITE,
    borderColor: COLOR_INK,
    borderWidth: 1.2,
  });
  drawVectorStar(page, starX, starY, 5.5, 2.3, COLOR_CRIMSON);

  const calloutX = stateBoxX + stateBoxW + 34;
  const calloutW = Math.max(115, x + width - calloutX - 24);

  // 1. Border callout: T-pointer + downward arrow pointing to dashed border
  const borderArrowX = stateBoxX + stateBoxW * 0.72;
  const borderTopY = stateBoxY + stateBoxH * 0.84;
  const borderLineY = borderTopY + 14;
  page.drawLine({ start: { x: borderArrowX, y: borderLineY + 6 }, end: { x: calloutX - 6, y: borderLineY + 6 }, thickness: 1.2, color: COLOR_INK });
  page.drawLine({ start: { x: borderArrowX, y: borderLineY + 6 }, end: { x: borderArrowX, y: borderTopY + 2 }, thickness: 1.2, color: COLOR_INK });
  page.drawLine({ start: { x: borderArrowX - 4, y: borderTopY + 8 }, end: { x: borderArrowX, y: borderTopY + 2 }, thickness: 1.2, color: COLOR_INK });
  page.drawLine({ start: { x: borderArrowX + 4, y: borderTopY + 8 }, end: { x: borderArrowX, y: borderTopY + 2 }, thickness: 1.2, color: COLOR_INK });
  page.drawLine({ start: { x: calloutX, y: borderLineY }, end: { x: calloutX + calloutW, y: borderLineY }, thickness: 1.4, color: COLOR_INK });
  calloutRects.push({
    key: 'border',
    label: spec.borderCalloutLabel ?? 'border',
    xPt: calloutX,
    yPt: borderLineY + 2,
    wPt: calloutW,
    hPt: 22,
  });

  // 2. Capital callout: horizontal pointer from circled star to solid write-on line
  const capLineY = starY - 4;
  page.drawLine({ start: { x: starX + 10, y: starY }, end: { x: calloutX - 6, y: starY }, thickness: 1.2, color: COLOR_INK });
  page.drawLine({ start: { x: starX + 15, y: starY + 3.5 }, end: { x: starX + 10, y: starY }, thickness: 1.2, color: COLOR_INK });
  page.drawLine({ start: { x: starX + 15, y: starY - 3.5 }, end: { x: starX + 10, y: starY }, thickness: 1.2, color: COLOR_INK });
  page.drawLine({ start: { x: calloutX, y: capLineY }, end: { x: calloutX + calloutW, y: capLineY }, thickness: 1.4, color: COLOR_INK });
  calloutRects.push({
    key: 'capital',
    label: spec.capitalCalloutLabel ?? 'capital',
    xPt: calloutX,
    yPt: capLineY + 2,
    wPt: calloutW,
    hPt: 22,
  });

  if (spec.showCompassRose) {
    drawCompassRose(page, x + width - 34, y + 34, 13, font);
  }

  return { height, calloutRects };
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

// ============================================================================
// v0.9 Honors Vector Primitives (Elkonin, Balance Scale, Tape, Word Sum, Grid)
// ============================================================================

function drawMiniHeartBadge(page: PDFPage, cx: number, cy: number): void {
  page.drawCircle({ x: cx - 2.3, y: cy + 1.5, size: 2.5, color: COLOR_CRIMSON });
  page.drawCircle({ x: cx + 2.3, y: cy + 1.5, size: 2.5, color: COLOR_CRIMSON });
  page.drawLine({
    start: { x: cx - 4.4, y: cy + 0.5 },
    end: { x: cx, y: cy - 4.2 },
    thickness: 2.2,
    color: COLOR_CRIMSON,
  });
  page.drawLine({
    start: { x: cx + 4.4, y: cy + 0.5 },
    end: { x: cx, y: cy - 4.2 },
    thickness: 2.2,
    color: COLOR_CRIMSON,
  });
  page.drawCircle({ x: cx, y: cy - 0.5, size: 2.3, color: COLOR_CRIMSON });
}

/**
 * Draws Science-of-Reading phoneme-grapheme Elkonin sound boxes with optional
 * crimson Heart Word icons above irregular graphemes.
 */
export function drawElkoninSoundBoxes(
  page: PDFPage,
  x: number,
  y: number,
  width: number,
  spec: WorksheetVisualDiagramSpec,
  font: PDFFont
): number {
  const words =
    spec.elkoninWords && spec.elkoninWords.length > 0
      ? spec.elkoninWords.slice(0, 4)
      : [
          { label: 'ship (3 sounds)', boxCount: 3, filledSounds: ['sh', 'i', 'p'] },
          { label: 'said (Heart Word)', boxCount: 3, filledSounds: ['s', 'ai', 'd'], heartIndices: [1] },
        ];
  const cols = words.length >= 2 ? 2 : 1;
  const rows = Math.ceil(words.length / cols);
  const rowH = 44;
  const cardHeight = 24 + rows * rowH + 8;

  page.drawRectangle({
    x,
    y,
    width,
    height: cardHeight,
    color: COLOR_SOFT_CARD,
    borderColor: COLOR_PAPER_BORDER,
    borderWidth: 1,
  });

  page.drawText(toPdfSafeText(spec.caption ?? 'Elkonin Sound Boxes (1 sound per box; heart = tricky part)'), {
    x: x + 12,
    y: y + cardHeight - 14,
    size: 8.5,
    font,
    color: COLOR_MUTED,
  });

  const colW = (width - 24 - (cols - 1) * 14) / cols;
  words.forEach((w, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const cellX = x + 12 + col * (colW + 14);
    const cellTopY = y + cardHeight - 24 - row * rowH;

    page.drawText(toPdfSafeText(w.label), {
      x: cellX,
      y: cellTopY - 10,
      size: 8.5,
      font,
      color: COLOR_INK,
    });

    const boxCount = clamp(Math.floor(w.boxCount || 3), 2, 8);
    const boxW = Math.min(28, (colW - 6) / boxCount);
    const boxH = 21;
    const boxY = cellTopY - 36;
    const heartSet = new Set(w.heartIndices ?? []);

    for (let b = 0; b < boxCount; b += 1) {
      const bx = cellX + b * (boxW + 2);
      const isHeart = heartSet.has(b);
      page.drawRectangle({
        x: bx,
        y: boxY,
        width: boxW,
        height: boxH,
        color: isHeart ? COLOR_CRIMSON_SOFT : COLOR_WHITE,
        borderColor: isHeart ? COLOR_CRIMSON : COLOR_INK,
        borderWidth: isHeart ? 1.3 : 1,
      });
      if (isHeart) {
        drawMiniHeartBadge(page, bx + boxW / 2, boxY + boxH + 4);
      }
      const sound = w.filledSounds?.[b];
      if (sound) {
        const clean = toPdfSafeText(sound);
        page.drawText(clean, {
          x: bx + boxW / 2 - clean.length * 2.8,
          y: boxY + 6.5,
          size: 9.5,
          font,
          color: isHeart ? COLOR_CRIMSON : COLOR_COBALT,
        });
      }
    }
  });

  return cardHeight;
}

/**
 * Draws a fulcrum balance-scale equivalence model (`9 + 4  =  10 + [ ]`).
 */
export function drawBalanceScaleEquation(
  page: PDFPage,
  x: number,
  y: number,
  width: number,
  spec: WorksheetVisualDiagramSpec,
  font: PDFFont
): number {
  const cardHeight = 90;
  page.drawRectangle({
    x,
    y,
    width,
    height: cardHeight,
    color: COLOR_SOFT_CARD,
    borderColor: COLOR_PAPER_BORDER,
    borderWidth: 1,
  });

  page.drawText(toPdfSafeText(spec.caption ?? 'Balance Scale Equivalence — Both trays must equal the same value!'), {
    x: x + 12,
    y: y + cardHeight - 14,
    size: 8.5,
    font,
    color: COLOR_MUTED,
  });

  const cx = x + width / 2;
  const baseY = y + 12;
  const fulcrumTopY = y + 36;
  const beamY = fulcrumTopY;
  const beamHalfW = Math.min(148, width * 0.34);

  // Fulcrum triangle
  page.drawLine({ start: { x: cx - 18, y: baseY }, end: { x: cx + 18, y: baseY }, thickness: 1.8, color: COLOR_INK });
  page.drawLine({ start: { x: cx - 14, y: baseY }, end: { x: cx, y: fulcrumTopY }, thickness: 1.6, color: COLOR_INK });
  page.drawLine({ start: { x: cx + 14, y: baseY }, end: { x: cx, y: fulcrumTopY }, thickness: 1.6, color: COLOR_INK });

  // Horizontal balance beam
  page.drawLine({
    start: { x: cx - beamHalfW, y: beamY },
    end: { x: cx + beamHalfW, y: beamY },
    thickness: 2.2,
    color: COLOR_INK,
  });

  // Central "=" badge
  page.drawCircle({
    x: cx,
    y: beamY,
    size: 10,
    color: COLOR_AMBER_SOFT,
    borderColor: COLOR_AMBER,
    borderWidth: 1.2,
  });
  page.drawText('=', {
    x: cx - 3.5,
    y: beamY - 4,
    size: 12,
    font,
    color: COLOR_INK,
  });

  // Left & Right trays
  const trayW = 112;
  const trayH = 24;
  const trayY = beamY + 8;
  const leftX = cx - beamHalfW - trayW / 2 + 26;
  const rightX = cx + beamHalfW - trayW / 2 - 26;

  // Stems
  page.drawLine({ start: { x: leftX + trayW / 2, y: beamY }, end: { x: leftX + trayW / 2, y: trayY }, thickness: 1.4, color: COLOR_INK });
  page.drawLine({ start: { x: rightX + trayW / 2, y: beamY }, end: { x: rightX + trayW / 2, y: trayY }, thickness: 1.4, color: COLOR_INK });

  const leftText = toPdfSafeText(spec.balanceLeft || '9 + 4');
  const rightText = toPdfSafeText(spec.balanceRight || '10 + [ ]');

  page.drawRectangle({
    x: leftX,
    y: trayY,
    width: trayW,
    height: trayH,
    color: COLOR_COBALT_SOFT,
    borderColor: COLOR_COBALT,
    borderWidth: 1.2,
  });
  page.drawText(leftText, {
    x: leftX + trayW / 2 - leftText.length * 3.3,
    y: trayY + 7.5,
    size: 11,
    font,
    color: COLOR_INK,
  });

  page.drawRectangle({
    x: rightX,
    y: trayY,
    width: trayW,
    height: trayH,
    color: COLOR_EMERALD_SOFT,
    borderColor: COLOR_EMERALD,
    borderWidth: 1.2,
  });
  page.drawText(rightText, {
    x: rightX + trayW / 2 - rightText.length * 3.3,
    y: trayY + 7.5,
    size: 11,
    font,
    color: COLOR_INK,
  });

  return cardHeight;
}

/**
 * Draws a Singapore-style Comparison Tape / Bar Diagram with top bar, bottom bar,
 * and dashed difference bracket.
 */
export function drawComparisonTapeDiagram(
  page: PDFPage,
  x: number,
  y: number,
  width: number,
  spec: WorksheetVisualDiagramSpec,
  font: PDFFont
): number {
  const cardHeight = 92;
  page.drawRectangle({
    x,
    y,
    width,
    height: cardHeight,
    color: COLOR_SOFT_CARD,
    borderColor: COLOR_PAPER_BORDER,
    borderWidth: 1,
  });

  page.drawText(toPdfSafeText(spec.caption ?? 'Comparison Tape Diagram (Bar Model)'), {
    x: x + 12,
    y: y + cardHeight - 14,
    size: 8.5,
    font,
    color: COLOR_MUTED,
  });

  const labelW = 104;
  const barX = x + 14 + labelW;
  const fullBarW = Math.max(140, width - labelW - 36);
  const shortBarW = Math.round(fullBarW * 0.66);
  const diffW = fullBarW - shortBarW;
  const barH = 21;
  const topBarY = y + 46;
  const botBarY = y + 16;

  const topLabel = toPdfSafeText(spec.tapeTopLabel || 'Group A');
  const topVal = toPdfSafeText(spec.tapeTopValue || '64');
  const botLabel = toPdfSafeText(spec.tapeBottomLabel || 'Group B');
  const botVal = toPdfSafeText(spec.tapeBottomValue || '?');
  const diffLabel = toPdfSafeText(spec.tapeDiffLabel || '18 fewer');

  page.drawText(topLabel.slice(0, 18), {
    x: x + 12,
    y: topBarY + 6,
    size: 9,
    font,
    color: COLOR_INK,
  });
  page.drawRectangle({
    x: barX,
    y: topBarY,
    width: fullBarW,
    height: barH,
    color: COLOR_COBALT_SOFT,
    borderColor: COLOR_COBALT,
    borderWidth: 1.2,
  });
  page.drawText(topVal, {
    x: barX + fullBarW / 2 - topVal.length * 3,
    y: topBarY + 6,
    size: 10.5,
    font,
    color: COLOR_INK,
  });

  page.drawText(botLabel.slice(0, 18), {
    x: x + 12,
    y: botBarY + 6,
    size: 9,
    font,
    color: COLOR_INK,
  });
  page.drawRectangle({
    x: barX,
    y: botBarY,
    width: shortBarW,
    height: barH,
    color: COLOR_EMERALD_SOFT,
    borderColor: COLOR_EMERALD,
    borderWidth: 1.2,
  });
  page.drawText(botVal, {
    x: barX + shortBarW / 2 - botVal.length * 3,
    y: botBarY + 6,
    size: 10.5,
    font,
    color: COLOR_INK,
  });

  // Dashed difference gap box aligned with top bar
  const diffX = barX + shortBarW;
  page.drawLine({ start: { x: diffX, y: botBarY }, end: { x: diffX + diffW, y: botBarY }, thickness: 1, color: COLOR_AMBER, dashArray: [3, 2] });
  page.drawLine({ start: { x: diffX, y: botBarY + barH }, end: { x: diffX + diffW, y: botBarY + barH }, thickness: 1, color: COLOR_AMBER, dashArray: [3, 2] });
  page.drawLine({ start: { x: diffX + diffW, y: botBarY }, end: { x: diffX + diffW, y: botBarY + barH }, thickness: 1, color: COLOR_AMBER, dashArray: [3, 2] });
  page.drawText(diffLabel, {
    x: diffX + diffW / 2 - diffLabel.length * 2.6,
    y: botBarY + 6.5,
    size: 9,
    font,
    color: COLOR_AMBER,
  });

  return cardHeight;
}

/**
 * Draws morphological / syllable word-sum frames (`[ re ] + [ view ] + [ ing ] -> ____`).
 */
export function drawSyllableWordSum(
  page: PDFPage,
  x: number,
  y: number,
  width: number,
  spec: WorksheetVisualDiagramSpec,
  font: PDFFont
): number {
  const sums =
    spec.wordSums && spec.wordSums.length > 0
      ? spec.wordSums.slice(0, 3)
      : [
          { parts: ['re', 'view', 'ing'], resultHint: 'look again' },
          { parts: ['un', 'lock', 'able'], resultHint: 'can open' },
        ];
  const rowH = 26;
  const cardHeight = 24 + sums.length * rowH + 6;

  page.drawRectangle({
    x,
    y,
    width,
    height: cardHeight,
    color: COLOR_SOFT_CARD,
    borderColor: COLOR_PAPER_BORDER,
    borderWidth: 1,
  });

  page.drawText(toPdfSafeText(spec.caption ?? 'Morphological Word Sums (Prefix + Base + Suffix)'), {
    x: x + 12,
    y: y + cardHeight - 14,
    size: 8.5,
    font,
    color: COLOR_MUTED,
  });

  sums.forEach((ws, idx) => {
    const ry = y + cardHeight - 24 - (idx + 1) * rowH + 5;
    let cx = x + 16;
    ws.parts.slice(0, 4).forEach((part, pIdx) => {
      const clean = toPdfSafeText(part);
      const pw = Math.max(40, clean.length * 6.5 + 16);
      const fill = pIdx === 0 ? COLOR_COBALT_SOFT : pIdx === ws.parts.length - 1 ? COLOR_AMBER_SOFT : COLOR_WHITE;
      page.drawRectangle({
        x: cx,
        y: ry,
        width: pw,
        height: 19,
        color: fill,
        borderColor: COLOR_INK,
        borderWidth: 0.9,
      });
      page.drawText(clean, {
        x: cx + pw / 2 - clean.length * 2.8,
        y: ry + 5.5,
        size: 9.5,
        font,
        color: COLOR_INK,
      });
      cx += pw + 5;
      if (pIdx < ws.parts.length - 1) {
        page.drawText('+', { x: cx, y: ry + 5, size: 11, font, color: COLOR_MUTED });
        cx += 12;
      }
    });

    // Arrow
    const arrowY = ry + 9.5;
    page.drawLine({ start: { x: cx + 4, y: arrowY }, end: { x: cx + 24, y: arrowY }, thickness: 1.3, color: COLOR_COBALT });
    page.drawLine({ start: { x: cx + 19, y: arrowY + 3.5 }, end: { x: cx + 24, y: arrowY }, thickness: 1.3, color: COLOR_COBALT });
    page.drawLine({ start: { x: cx + 19, y: arrowY - 3.5 }, end: { x: cx + 24, y: arrowY }, thickness: 1.3, color: COLOR_COBALT });
    cx += 32;

    const hintW = Math.max(70, x + width - cx - 16);
    page.drawRectangle({
      x: cx,
      y: ry,
      width: Math.min(160, hintW),
      height: 19,
      color: COLOR_WHITE,
      borderColor: COLOR_COBALT,
      borderWidth: 0.9,
    });
    if (ws.resultHint) {
      page.drawText(toPdfSafeText(`(${ws.resultHint})`).slice(0, 24), {
        x: cx + 6,
        y: ry + 5.5,
        size: 8,
        font,
        color: COLOR_MUTED,
      });
    }
  });

  return cardHeight;
}

/**
 * Draws a coordinate map grid with labeled markers (`start`, `goal`, `river`, `city`, `gate`),
 * N/E/S/W compass rose, and optional bar scale.
 */
export function drawMapGridCompass(
  page: PDFPage,
  x: number,
  y: number,
  width: number,
  spec: WorksheetVisualDiagramSpec,
  font: PDFFont
): number {
  const cols = clamp(Math.floor(spec.gridCols ?? 5), 3, 8);
  const rows = clamp(Math.floor(spec.gridRows ?? 4), 3, 8);
  const cardHeight = 128;

  page.drawRectangle({
    x,
    y,
    width,
    height: cardHeight,
    color: COLOR_WHITE,
    borderColor: COLOR_PAPER_BORDER,
    borderWidth: 1.2,
  });

  // Top bar
  page.drawRectangle({
    x: x + 1,
    y: y + cardHeight - 20,
    width: width - 2,
    height: 19,
    color: COLOR_SOFT_CARD,
  });
  page.drawText(toPdfSafeText(spec.gridTitle ?? spec.caption ?? 'Coordinate Map Grid'), {
    x: x + 12,
    y: y + cardHeight - 14,
    size: 9,
    font,
    color: COLOR_INK,
  });

  const gridAreaW = Math.min(340, width - 120);
  const gridAreaH = cardHeight - 40;
  const cellW = gridAreaW / cols;
  const cellH = gridAreaH / rows;
  const gx = x + 22;
  const gy = y + 14;

  // Grid cells
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const cx = gx + c * cellW;
      const cy = gy + (rows - 1 - r) * cellH;
      page.drawRectangle({
        x: cx,
        y: cy,
        width: cellW,
        height: cellH,
        color: COLOR_IVORY,
        borderColor: COLOR_PAPER_BORDER,
        borderWidth: 0.8,
      });
    }
  }

  // Column letters & Row numbers
  for (let c = 0; c < cols; c += 1) {
    const colLbl = String.fromCharCode(65 + c);
    page.drawText(colLbl, {
      x: gx + c * cellW + cellW / 2 - 2.5,
      y: gy - 10,
      size: 7.5,
      font,
      color: COLOR_MUTED,
    });
  }
  for (let r = 0; r < rows; r += 1) {
    page.drawText(String(r + 1), {
      x: gx - 12,
      y: gy + (rows - 1 - r) * cellH + cellH / 2 - 3,
      size: 7.5,
      font,
      color: COLOR_MUTED,
    });
  }

  // Markers
  for (const mk of spec.gridMarkers ?? []) {
    const mc = clamp(mk.col, 0, cols - 1);
    const mr = clamp(mk.row, 0, rows - 1);
    const mx = gx + mc * cellW + cellW / 2;
    const my = gy + (rows - 1 - mr) * cellH + cellH / 2;
    const tone =
      mk.kind === 'start'
        ? COLOR_EMERALD
        : mk.kind === 'goal'
          ? COLOR_CRIMSON
          : mk.kind === 'river'
            ? COLOR_WATER_STROKE
            : mk.kind === 'gate'
              ? COLOR_AMBER
              : COLOR_COBALT;
    page.drawCircle({ x: mx, y: my + 3, size: 4.5, color: tone });
    const lbl = toPdfSafeText(mk.label).slice(0, 12);
    page.drawText(lbl, {
      x: mx - lbl.length * 2.1,
      y: my - 9,
      size: 7,
      font,
      color: COLOR_INK,
    });
  }

  // Compass rose on right
  const roseX = x + width - 48;
  const roseY = y + cardHeight - 54;
  drawCompassRose(page, roseX, roseY, 15, font);

  // Optional bar scale below compass rose
  if (spec.gridScaleLabel) {
    const sx = gx + gridAreaW + 16;
    const sy = y + 24;
    const barW = Math.min(72, x + width - sx - 12);
    if (barW >= 32) {
      page.drawRectangle({ x: sx, y: sy, width: barW / 2, height: 5, color: COLOR_INK });
      page.drawRectangle({
        x: sx + barW / 2,
        y: sy,
        width: barW / 2,
        height: 5,
        color: COLOR_WHITE,
        borderColor: COLOR_INK,
        borderWidth: 0.8,
      });
      page.drawText(toPdfSafeText(spec.gridScaleLabel).slice(0, 24), {
        x: sx - 4,
        y: sy - 11,
        size: 7.2,
        font,
        color: COLOR_MUTED,
      });
    }
  }

  return cardHeight;
}

/**
 * Estimates vertical height (in PDF points) required for a `WorksheetVisualDiagramSpec`
 * so `compileBlueprintWorksheetPdf` can paginate cleanly with zero overlaps.
 */
export function estimateVisualDiagramHeight(spec?: WorksheetVisualDiagramSpec): number {
  if (!spec) return 0;
  switch (spec.kind) {
    case 'ten_frame_pair':
      return 84;
    case 'integer_bars':
      return 84;
    case 'state_map_callouts':
      return spec.mapVariant === 'multi_state_region' ? 210 : 185;
    case 'number_line_hops':
      return 82;
    case 'base_ten_regroup':
      return 86;
    case 'analog_clock':
      return 86;
    case 'fraction_bars': {
      const len = Math.min(4, Math.max(1, spec.bars?.length ?? 2));
      return 20 + len * 28;
    }
    case 'word_bank_box':
      return 56;
    case 'elkonin_sound_boxes': {
      const wordsLen = Math.min(4, Math.max(1, spec.elkoninWords?.length ?? 2));
      const rows = Math.ceil(wordsLen / (wordsLen >= 2 ? 2 : 1));
      return 24 + rows * 44 + 8;
    }
    case 'balance_scale_equation':
      return 90;
    case 'comparison_tape_diagram':
      return 92;
    case 'syllable_word_sum': {
      const len = Math.min(3, Math.max(1, spec.wordSums?.length ?? 2));
      return 24 + len * 26 + 6;
    }
    case 'map_grid_compass':
      return 128;
    case 'sanitized_svg':
      return 76;
  }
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
    case 'integer_bars': {
      const h = 84;
      return drawIntegerBars(page, x, yTop - h, width, spec.firstCount ?? 4, spec.secondCount ?? 6, font);
    }
    case 'state_map_callouts': {
      const h = spec.mapVariant === 'multi_state_region' ? 210 : 185;
      return drawStateMapCallouts(page, x, yTop - h, width, h, spec, font).height;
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
    case 'elkonin_sound_boxes': {
      const h = estimateVisualDiagramHeight(spec);
      return drawElkoninSoundBoxes(page, x, yTop - h, width, spec, font);
    }
    case 'balance_scale_equation': {
      const h = 90;
      return drawBalanceScaleEquation(page, x, yTop - h, width, spec, font);
    }
    case 'comparison_tape_diagram': {
      const h = 92;
      return drawComparisonTapeDiagram(page, x, yTop - h, width, spec, font);
    }
    case 'syllable_word_sum': {
      const h = estimateVisualDiagramHeight(spec);
      return drawSyllableWordSum(page, x, yTop - h, width, spec, font);
    }
    case 'map_grid_compass': {
      const h = 128;
      return drawMapGridCompass(page, x, yTop - h, width, spec, font);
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
      if (spec.caption) {
        page.drawText(toPdfSafeText(spec.caption).slice(0, 96), {
          x: x + 12,
          y: yTop - 13,
          size: 8,
          font,
          color: COLOR_MUTED,
        });
      }
      if (spec.svgMarkup) {
        drawSimpleSanitizedSvg(page, x + width / 2 - 90, yTop - h + 6, 180, 52, spec.svgMarkup);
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

  if (spec.kind === 'integer_bars') {
    const a = clamp(Math.floor(spec.firstCount ?? 4), 1, 10);
    const b = clamp(Math.floor(spec.secondCount ?? 6), 1, 10);
    const totalUnits = Math.max(10, a + b);
    const maxBarW = Math.min(480, w - 80);
    const unitW = maxBarW / totalUnits;
    const barH = 26;
    const sx = x + Math.round((w - unitW * totalUnits) / 2);
    const topY = y + 30;
    const botY = y + 66;
    const parts: string[] = [
      `<rect x="${x}" y="${y}" width="${w}" height="108" rx="8" fill="#F3EDE0" stroke="#E5DEC9" stroke-width="1.5"/>`,
      `<text x="${x + 16}" y="${y + 20}" font-family="DejaVu Sans, Arial, sans-serif" font-size="12" fill="#52525B">${escapeXml(spec.caption ?? `Integer Bars (Make 10): ${a} + ${b}`)}</text>`,
    ];
    const barSvg = (bx: number, by: number, units: number, fill: string, label: string) => {
      const bw = units * unitW;
      parts.push(`<rect x="${bx}" y="${by}" width="${bw}" height="${barH}" fill="${fill}" stroke="#18181B" stroke-width="1.4"/>`);
      for (let u = 1; u < units; u += 1) {
        parts.push(`<line x1="${bx + u * unitW}" y1="${by}" x2="${bx + u * unitW}" y2="${by + barH}" stroke="#18181B" stroke-width="0.8"/>`);
      }
      parts.push(`<text x="${bx + bw / 2}" y="${by + 18}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="13" font-weight="bold" fill="#18181B">${escapeXml(label)}</text>`);
    };
    barSvg(sx, topY, 10, '#DCE9FE', '10');
    barSvg(sx, botY, a, '#D8F5E6', String(a));
    barSvg(sx + a * unitW, botY, b, '#FEF1CF', String(b));
    if (a + b < 10) {
      parts.push(`<rect x="${sx + (a + b) * unitW}" y="${botY}" width="${(10 - (a + b)) * unitW}" height="${barH}" fill="none" stroke="#52525B" stroke-width="1.2" stroke-dasharray="4,3"/>`);
    }
    return { svg: parts.join('\n'), height: 108 };
  }

  if (spec.kind === 'state_map_callouts') {
    const isMulti = spec.mapVariant === 'multi_state_region';
    const boxH = isMulti ? 250 : 220;
    const stateName = spec.stateName || 'Pennsylvania';
    const title = spec.regionTitle || spec.caption || `${stateName} Map`;
    const parts: string[] = [
      `<rect x="${x}" y="${y}" width="${w}" height="${boxH}" rx="8" fill="#FFFFFF" stroke="#E5DEC9" stroke-width="1.6"/>`,
      `<rect x="${x + 1}" y="${y + 1}" width="${w - 2}" height="28" rx="7" fill="#F3EDE0"/>`,
      `<text x="${x + 14}" y="${y + 20}" font-family="DejaVu Sans, Arial, sans-serif" font-size="13" font-weight="bold" fill="#18181B">${escapeXml(title)}</text>`,
    ];
    if (isMulti) {
      const mx = x + 28;
      const my = y + 42;
      const mw = Math.round(w * 0.52);
      const mh = boxH - 60;
      parts.push(`<rect x="${mx + mw - 66}" y="${my}" width="66" height="${mh}" fill="#DDEFFC" stroke="#4690CF" stroke-width="1"/>`);
      parts.push(`<rect x="${mx + 14}" y="${my + 42}" width="${mw - 78}" height="${Math.round(mh * 0.44)}" fill="#F3EDE0" stroke="#18181B" stroke-width="2" stroke-dasharray="6,4"/>`);
      parts.push(`<rect x="${mx + 18}" y="${my + 6}" width="${mw - 84}" height="34" fill="none" stroke="#52525B" stroke-width="1.3" stroke-dasharray="5,4"/>`);
      parts.push(`<rect x="${mx + 18}" y="${my + 44 + Math.round(mh * 0.44)}" width="${mw - 84}" height="36" fill="none" stroke="#52525B" stroke-width="1.3" stroke-dasharray="5,4"/>`);
      parts.push(`<text x="${mx + 56}" y="${my + 86}" font-family="DejaVu Sans, Arial, sans-serif" font-size="16" font-weight="bold" fill="#18181B">${escapeXml(stateName.toUpperCase())}</text>`);
      const sx = mx + Math.round(mw * 0.58);
      const sy = my + 98;
      parts.push(`<circle cx="${sx}" cy="${sy}" r="10" fill="#FFFFFF" stroke="#18181B" stroke-width="1.5"/>`);
      parts.push(`<text x="${sx}" y="${sy + 5}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="13" fill="${CRIMSON_HEX}">*</text>`);
      const cx = mx + mw + 28;
      const cw = Math.max(120, x + w - cx - 22);
      parts.push(`<line x1="${mx + 120}" y1="${my + 42}" x2="${cx - 8}" y2="${my + 26}" stroke="#18181B" stroke-width="1.4"/>`);
      parts.push(`<rect x="${cx}" y="${my + 10}" width="${cw}" height="28" rx="5" fill="#EFF6FF" stroke="${COBALT_HEX}" stroke-width="1.5"/>`);
      parts.push(`<line x1="${sx + 12}" y1="${sy}" x2="${cx - 8}" y2="${sy}" stroke="#18181B" stroke-width="1.4"/>`);
      parts.push(`<rect x="${cx}" y="${sy - 14}" width="${cw}" height="28" rx="5" fill="#EFF6FF" stroke="${COBALT_HEX}" stroke-width="1.5"/>`);
      parts.push(`<line x1="${mx + mw - 66}" y1="${my + mh - 36}" x2="${cx - 8}" y2="${my + mh - 24}" stroke="${COBALT_HEX}" stroke-width="1.4"/>`);
      parts.push(`<rect x="${cx}" y="${my + mh - 38}" width="${cw}" height="28" rx="5" fill="#EFF6FF" stroke="${COBALT_HEX}" stroke-width="1.5"/>`);
      if (spec.showCompassRose !== false) {
        const rx = x + w - 46;
        const ry = y + 58;
        parts.push(`<circle cx="${rx}" cy="${ry}" r="16" fill="#FFFFFF" stroke="#18181B" stroke-width="1.3"/>`);
        parts.push(`<line x1="${rx}" y1="${ry - 14}" x2="${rx}" y2="${ry + 14}" stroke="#18181B" stroke-width="1.3"/>`);
        parts.push(`<line x1="${rx - 14}" y1="${ry}" x2="${rx + 14}" y2="${ry}" stroke="#18181B" stroke-width="1.3"/>`);
        parts.push(`<text x="${rx}" y="${ry - 19}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="10" font-weight="bold" fill="${CRIMSON_HEX}">N</text>`);
      }
    } else {
      const polyNorm = getStatePolygonNormalized(stateName);
      const sx0 = x + 42;
      const sy0 = y + 54;
      const sw = Math.min(340, Math.round(w * 0.48));
      const sh = boxH - 80;
      const polyStr = polyNorm.map(([nx, ny]) => `${(sx0 + nx * sw).toFixed(1)},${(sy0 + (1 - ny) * sh).toFixed(1)}`).join(' ');
      parts.push(`<polygon points="${polyStr}" fill="#F3EDE0" stroke="#18181B" stroke-width="2.2" stroke-dasharray="7,4"/>`);
      parts.push(`<text x="${sx0 + sw * 0.48}" y="${sy0 + sh * 0.48}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="18" font-weight="bold" fill="#18181B">${escapeXml(stateName)}</text>`);
      const starX = sx0 + sw * 0.66;
      const starY = sy0 + sh * 0.68;
      parts.push(`<circle cx="${starX}" cy="${starY}" r="10" fill="#FFFFFF" stroke="#18181B" stroke-width="1.6"/>`);
      parts.push(`<text x="${starX}" y="${starY + 5}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="14" fill="${CRIMSON_HEX}">*</text>`);
      const cx = sx0 + sw + 44;
      const cw = Math.max(140, x + w - cx - 26);
      const arrowX = sx0 + sw * 0.72;
      const topBorderY = sy0 + sh * 0.16;
      parts.push(`<polyline points="${arrowX},${topBorderY} ${arrowX},${topBorderY - 18} ${cx - 8},${topBorderY - 18}" fill="none" stroke="#18181B" stroke-width="1.5"/>`);
      parts.push(`<rect x="${cx}" y="${topBorderY - 32}" width="${cw}" height="30" rx="5" fill="#EFF6FF" stroke="${COBALT_HEX}" stroke-width="1.6"/>`);
      parts.push(`<line x1="${starX + 12}" y1="${starY}" x2="${cx - 8}" y2="${starY}" stroke="#18181B" stroke-width="1.5"/>`);
      parts.push(`<rect x="${cx}" y="${starY - 15}" width="${cw}" height="30" rx="5" fill="#EFF6FF" stroke="${COBALT_HEX}" stroke-width="1.6"/>`);
    }
    return { svg: parts.join('\n'), height: boxH };
  }

  if (spec.kind === 'word_bank_box') {
    const words = (spec.words ?? []).slice(0, 12);
    const cols = Math.min(Math.max(3, words.length <= 3 ? words.length : 3), 6);
    const rows = Math.max(1, Math.ceil(words.length / cols));
    const cardH = 34 + rows * 32;
    const cellW = (w - 28 - (cols - 1) * 10) / cols;
    const parts: string[] = [
      `<rect x="${x}" y="${y}" width="${w}" height="${cardH}" rx="8" fill="#F3EDE0" stroke="${AMBER_HEX}" stroke-width="1.6"/>`,
      `<text x="${x + 14}" y="${y + 20}" font-family="DejaVu Sans, Arial, sans-serif" font-size="12" font-weight="bold" fill="${AMBER_HEX}">WORD BANK</text>`,
    ];
    words.forEach((word, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const wx = x + 14 + col * (cellW + 10);
      const wy = y + 28 + row * 30;
      parts.push(`<rect x="${wx}" y="${wy}" width="${cellW}" height="24" rx="5" fill="#FFFFFF" stroke="#E5DEC9" stroke-width="1.2"/>`);
      parts.push(`<text x="${wx + cellW / 2}" y="${wy + 16}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="13" font-weight="bold" fill="#18181B">${escapeXml(word)}</text>`);
    });
    return { svg: parts.join('\n'), height: cardH };
  }

  if (spec.kind === 'elkonin_sound_boxes') {
    const words = (spec.elkoninWords ?? [{ label: 'ship', boxCount: 3, filledSounds: ['sh', 'i', 'p'] }]).slice(0, 4);
    const cols = words.length >= 2 ? 2 : 1;
    const rows = Math.ceil(words.length / cols);
    const cardH = 34 + rows * 56;
    const colW = (w - 36) / cols;
    const parts: string[] = [
      `<rect x="${x}" y="${y}" width="${w}" height="${cardH}" rx="8" fill="#F3EDE0" stroke="#E5DEC9" stroke-width="1.5"/>`,
      `<text x="${x + 14}" y="${y + 20}" font-family="DejaVu Sans, Arial, sans-serif" font-size="12" fill="#52525B">${escapeXml(spec.caption ?? 'Elkonin Sound Boxes')}</text>`,
    ];
    words.forEach((word, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const wx = x + 14 + col * (colW + 10);
      const wy = y + 32 + row * 54;
      parts.push(`<text x="${wx}" y="${wy + 11}" font-family="DejaVu Sans, Arial, sans-serif" font-size="11.5" font-weight="bold" fill="#18181B">${escapeXml(word.label)}</text>`);
      const heartSet = new Set(word.heartIndices ?? []);
      const bw = Math.min(38, (colW - 16) / Math.max(2, word.boxCount));
      for (let b = 0; b < word.boxCount; b += 1) {
        const bx = wx + b * (bw + 4);
        const by = wy + 18;
        const isHeart = heartSet.has(b);
        parts.push(`<rect x="${bx}" y="${by}" width="${bw}" height="28" rx="4" fill="${isHeart ? '#FEE2E2' : '#FFFFFF'}" stroke="${isHeart ? CRIMSON_HEX : '#18181B'}" stroke-width="1.5"/>`);
        if (isHeart) {
          parts.push(`<circle cx="${bx + bw / 2}" cy="${by - 4}" r="4" fill="${CRIMSON_HEX}"/>`);
        }
        const snd = word.filledSounds?.[b];
        if (snd) {
          parts.push(`<text x="${bx + bw / 2}" y="${by + 19}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="13" font-weight="bold" fill="${isHeart ? CRIMSON_HEX : COBALT_HEX}">${escapeXml(snd)}</text>`);
        }
      }
    });
    return { svg: parts.join('\n'), height: cardH };
  }

  if (spec.kind === 'balance_scale_equation') {
    const cx = x + w / 2;
    const parts: string[] = [
      `<rect x="${x}" y="${y}" width="${w}" height="108" rx="8" fill="#F3EDE0" stroke="#E5DEC9" stroke-width="1.5"/>`,
      `<text x="${x + 14}" y="${y + 20}" font-family="DejaVu Sans, Arial, sans-serif" font-size="12" fill="#52525B">${escapeXml(spec.caption ?? 'Balance Scale Equivalence')}</text>`,
      `<polygon points="${cx},${y + 62} ${cx - 20},${y + 96} ${cx + 20},${y + 96}" fill="#E5DEC9" stroke="#18181B" stroke-width="1.8"/>`,
      `<line x1="${cx - 190}" y1="${y + 62}" x2="${cx + 190}" y2="${y + 62}" stroke="#18181B" stroke-width="3"/>`,
      `<circle cx="${cx}" cy="${y + 62}" r="13" fill="#FEF1CF" stroke="${AMBER_HEX}" stroke-width="1.6"/>`,
      `<text x="${cx}" y="${y + 67}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="16" font-weight="bold" fill="#18181B">=</text>`,
      `<rect x="${cx - 220}" y="${y + 30}" width="140" height="28" rx="6" fill="#DCE9FE" stroke="${COBALT_HEX}" stroke-width="1.6"/>`,
      `<text x="${cx - 150}" y="${y + 49}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="14" font-weight="bold" fill="#18181B">${escapeXml(spec.balanceLeft ?? '9 + 4')}</text>`,
      `<rect x="${cx + 80}" y="${y + 30}" width="140" height="28" rx="6" fill="#D8F5E6" stroke="#0F9165" stroke-width="1.6"/>`,
      `<text x="${cx + 150}" y="${y + 49}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="14" font-weight="bold" fill="#18181B">${escapeXml(spec.balanceRight ?? '10 + [ ]')}</text>`,
    ];
    return { svg: parts.join('\n'), height: 108 };
  }

  if (spec.kind === 'comparison_tape_diagram') {
    const barX = x + 144;
    const fullW = Math.max(180, w - 170);
    const shortW = Math.round(fullW * 0.66);
    const parts: string[] = [
      `<rect x="${x}" y="${y}" width="${w}" height="110" rx="8" fill="#F3EDE0" stroke="#E5DEC9" stroke-width="1.5"/>`,
      `<text x="${x + 14}" y="${y + 20}" font-family="DejaVu Sans, Arial, sans-serif" font-size="12" fill="#52525B">${escapeXml(spec.caption ?? 'Comparison Tape Diagram')}</text>`,
      `<text x="${x + 14}" y="${y + 52}" font-family="DejaVu Sans, Arial, sans-serif" font-size="12.5" font-weight="bold" fill="#18181B">${escapeXml(spec.tapeTopLabel ?? 'Group A')}</text>`,
      `<rect x="${barX}" y="${y + 32}" width="${fullW}" height="28" rx="4" fill="#DCE9FE" stroke="${COBALT_HEX}" stroke-width="1.5"/>`,
      `<text x="${barX + fullW / 2}" y="${y + 51}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="13.5" font-weight="bold" fill="#18181B">${escapeXml(spec.tapeTopValue ?? '64')}</text>`,
      `<text x="${x + 14}" y="${y + 88}" font-family="DejaVu Sans, Arial, sans-serif" font-size="12.5" font-weight="bold" fill="#18181B">${escapeXml(spec.tapeBottomLabel ?? 'Group B')}</text>`,
      `<rect x="${barX}" y="${y + 68}" width="${shortW}" height="28" rx="4" fill="#D8F5E6" stroke="#0F9165" stroke-width="1.5"/>`,
      `<text x="${barX + shortW / 2}" y="${y + 87}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="13.5" font-weight="bold" fill="#18181B">${escapeXml(spec.tapeBottomValue ?? '?')}</text>`,
      `<rect x="${barX + shortW}" y="${y + 68}" width="${fullW - shortW}" height="28" rx="4" fill="none" stroke="${AMBER_HEX}" stroke-width="1.5" stroke-dasharray="5,3"/>`,
      `<text x="${barX + shortW + (fullW - shortW) / 2}" y="${y + 87}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="12" font-weight="bold" fill="${AMBER_HEX}">${escapeXml(spec.tapeDiffLabel ?? 'difference')}</text>`,
    ];
    return { svg: parts.join('\n'), height: 110 };
  }

  if (spec.kind === 'syllable_word_sum') {
    const sums = (spec.wordSums ?? [{ parts: ['re', 'view', 'ing'] }]).slice(0, 3);
    const cardH = 32 + sums.length * 34;
    const parts: string[] = [
      `<rect x="${x}" y="${y}" width="${w}" height="${cardH}" rx="8" fill="#F3EDE0" stroke="#E5DEC9" stroke-width="1.5"/>`,
      `<text x="${x + 14}" y="${y + 20}" font-family="DejaVu Sans, Arial, sans-serif" font-size="12" fill="#52525B">${escapeXml(spec.caption ?? 'Morphological Word Sums')}</text>`,
    ];
    sums.forEach((ws, idx) => {
      const ry = y + 30 + idx * 32;
      let cx = x + 18;
      ws.parts.forEach((p, pIdx) => {
        const pw = Math.max(54, p.length * 9 + 18);
        parts.push(`<rect x="${cx}" y="${ry}" width="${pw}" height="24" rx="4" fill="${pIdx === 0 ? '#DCE9FE' : '#FFFFFF'}" stroke="#18181B" stroke-width="1.2"/>`);
        parts.push(`<text x="${cx + pw / 2}" y="${ry + 16}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="12.5" font-weight="bold" fill="#18181B">${escapeXml(p)}</text>`);
        cx += pw + 6;
        if (pIdx < ws.parts.length - 1) {
          parts.push(`<text x="${cx + 4}" y="${ry + 17}" font-family="DejaVu Sans, Arial, sans-serif" font-size="14" font-weight="bold" fill="#52525B">+</text>`);
          cx += 18;
        }
      });
      parts.push(`<text x="${cx + 8}" y="${ry + 17}" font-family="DejaVu Sans, Arial, sans-serif" font-size="14" font-weight="bold" fill="${COBALT_HEX}">-&gt;</text>`);
      parts.push(`<rect x="${cx + 34}" y="${ry}" width="150" height="24" rx="4" fill="#FFFFFF" stroke="${COBALT_HEX}" stroke-width="1.2"/>`);
    });
    return { svg: parts.join('\n'), height: cardH };
  }

  if (spec.kind === 'map_grid_compass') {
    const cols = clamp(spec.gridCols ?? 5, 3, 8);
    const rows = clamp(spec.gridRows ?? 4, 3, 8);
    const boxH = 156;
    const gx = x + 28;
    const gy = y + 36;
    const gw = Math.min(440, w - 150);
    const gh = boxH - 54;
    const cw = gw / cols;
    const ch = gh / rows;
    const parts: string[] = [
      `<rect x="${x}" y="${y}" width="${w}" height="${boxH}" rx="8" fill="#FFFFFF" stroke="#E5DEC9" stroke-width="1.5"/>`,
      `<rect x="${x + 1}" y="${y + 1}" width="${w - 2}" height="26" rx="7" fill="#F3EDE0"/>`,
      `<text x="${x + 14}" y="${y + 18}" font-family="DejaVu Sans, Arial, sans-serif" font-size="12.5" font-weight="bold" fill="#18181B">${escapeXml(spec.gridTitle ?? spec.caption ?? 'Coordinate Map Grid')}</text>`,
    ];
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        parts.push(`<rect x="${gx + c * cw}" y="${gy + r * ch}" width="${cw}" height="${ch}" fill="#FAF7F0" stroke="#E5DEC9" stroke-width="1"/>`);
      }
    }
    for (const mk of spec.gridMarkers ?? []) {
      const mx = gx + clamp(mk.col, 0, cols - 1) * cw + cw / 2;
      const my = gy + clamp(mk.row, 0, rows - 1) * ch + ch / 2;
      const fill = mk.kind === 'goal' ? CRIMSON_HEX : mk.kind === 'start' ? '#0F9165' : COBALT_HEX;
      parts.push(`<circle cx="${mx}" cy="${my - 3}" r="5.5" fill="${fill}"/>`);
      parts.push(`<text x="${mx}" y="${my + 12}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="9.5" fill="#18181B">${escapeXml(mk.label)}</text>`);
    }
    const rx = x + w - 58;
    const ry = y + 72;
    parts.push(`<circle cx="${rx}" cy="${ry}" r="18" fill="#FFFFFF" stroke="#18181B" stroke-width="1.3"/>`);
    parts.push(`<line x1="${rx}" y1="${ry - 16}" x2="${rx}" y2="${ry + 16}" stroke="#18181B" stroke-width="1.3"/>`);
    parts.push(`<line x1="${rx - 16}" y1="${ry}" x2="${rx + 16}" y2="${ry}" stroke="#18181B" stroke-width="1.3"/>`);
    parts.push(`<text x="${rx}" y="${ry - 21}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="10.5" font-weight="bold" fill="${CRIMSON_HEX}">N</text>`);
    if (spec.gridScaleLabel) {
      parts.push(`<text x="${rx}" y="${y + boxH - 16}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="9.5" fill="#52525B">${escapeXml(spec.gridScaleLabel)}</text>`);
    }
    return { svg: parts.join('\n'), height: boxH };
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
    blueprint.sections.length > 2 && pageIndex > 0
      ? [blueprint.sections[Math.min(pageIndex, blueprint.sections.length - 1)]]
      : blueprint.sections.length === 2 && pageIndex > 0
        ? [blueprint.sections[1]]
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
      const isVertical = section.items[0].layout === 'vertical_regroup_arithmetic';
      const cols = isVertical ? (section.items.length >= 7 ? 4 : 3) : 2;
      const colW = (width - 104 - (cols - 1) * 16) / cols;
      const hasCarry = section.items.some((it) => it.needsCarryBox !== false && it.fields.some((f) => f.kind === 'carry_box'));
      const rowH = isVertical ? (hasCarry ? 148 : 118) : 70;

      section.items.forEach((item, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const ix = 52 + col * (colW + 16);
        const iy = y + row * (rowH + 12);
        if (iy + rowH > height - 44) return;

        lines.push(
          `<rect x="${ix}" y="${iy}" width="${colW}" height="${rowH}" rx="8" fill="#FFFFFF" stroke="${PAPER_BORDER_HEX}" stroke-width="1.5"/>`
        );
        lines.push(
          `<text x="${ix + 12}" y="${iy + 20}" font-family="DejaVu Sans, Arial, sans-serif" font-size="12" font-weight="bold" fill="${INK_MUTED_HEX}">#${item.number}</text>`
        );

        if (item.layout === 'vertical_regroup_arithmetic') {
          const top = String(item.topOperand ?? 27);
          const bot = String(item.bottomOperand ?? 15);
          const op = item.operator ?? '+';
          const showCarry = item.needsCarryBox !== false && item.fields.some((f) => f.kind === 'carry_box');
          const yShift = showCarry ? 0 : -24;
          if (showCarry) {
            lines.push(
              `<rect x="${ix + colW / 2 - 22}" y="${iy + 16}" width="26" height="24" rx="4" fill="#FEF3C7" stroke="${AMBER_HEX}" stroke-width="1.4" stroke-dasharray="3,2"/>`
            );
          }
          lines.push(
            `<text x="${ix + colW / 2 + 28}" y="${iy + 64 + yShift}" text-anchor="end" font-family="DejaVu Sans Mono, monospace" font-size="22" font-weight="bold" fill="${INK_CHARCOAL_HEX}">${escapeXml(top)}</text>`
          );
          lines.push(
            `<text x="${ix + colW / 2 - 28}" y="${iy + 90 + yShift}" font-family="DejaVu Sans Mono, monospace" font-size="20" font-weight="bold" fill="${INK_CHARCOAL_HEX}">${escapeXml(op)}</text>`
          );
          lines.push(
            `<text x="${ix + colW / 2 + 28}" y="${iy + 90 + yShift}" text-anchor="end" font-family="DejaVu Sans Mono, monospace" font-size="22" font-weight="bold" fill="${INK_CHARCOAL_HEX}">${escapeXml(bot)}</text>`
          );
          lines.push(
            `<line x1="${ix + colW / 2 - 34}" y1="${iy + 99 + yShift}" x2="${ix + colW / 2 + 32}" y2="${iy + 99 + yShift}" stroke="${INK_CHARCOAL_HEX}" stroke-width="2"/>`
          );
          lines.push(
            `<rect x="${ix + colW / 2 - 32}" y="${iy + 106 + yShift}" width="66" height="26" rx="5" fill="#EFF6FF" stroke="${COBALT_HEX}" stroke-width="1.5"/>`
          );
        } else {
          const cleanPrompt = item.promptText.trim();
          const maxChars = 24;
          const displayPrompt =
            cleanPrompt.length > maxChars ? `${cleanPrompt.slice(0, maxChars - 1).trimEnd()}…` : cleanPrompt;
          const fontSize = displayPrompt.length <= 12 ? 20 : displayPrompt.length <= 18 ? 15 : 12.5;
          lines.push(
            `<text x="${ix + 40}" y="${iy + 44}" font-family="DejaVu Sans, Arial, sans-serif" font-size="${fontSize}" font-weight="bold" fill="${INK_CHARCOAL_HEX}">${escapeXml(displayPrompt)}</text>`
          );
          lines.push(
            `<rect x="${ix + colW - 84}" y="${iy + 18}" width="70" height="34" rx="6" fill="#EFF6FF" stroke="${COBALT_HEX}" stroke-width="1.6"/>`
          );
        }
      });

      const totalRows = Math.ceil(section.items.length / cols);
      y += totalRows * (rowH + 12) + 16;
    } else {
      for (const item of section.items) {
        if (item.layout === 'map_callout_label') {
          if (y > height - 64) break;
          lines.push(
            `<rect x="52" y="${y}" width="${width - 104}" height="32" rx="6" fill="#F3EDE0" stroke="${PAPER_BORDER_HEX}" stroke-width="1"/>`
          );
          lines.push(
            `<text x="66" y="${y + 21}" font-family="DejaVu Sans, Arial, sans-serif" font-size="12" fill="${INK_CHARCOAL_HEX}">Map Callout #${item.number}: ${escapeXml(item.promptText.slice(0, 74))}</text>`
          );
          y += 38;
          continue;
        }
        if (item.layout === 'inline_sentence_blank') {
          if (y > height - 80) break;
          const cardH = 64;
          lines.push(
            `<rect x="52" y="${y}" width="${width - 104}" height="${cardH}" rx="7" fill="#FFFFFF" stroke="${PAPER_BORDER_HEX}" stroke-width="1.3"/>`
          );
          lines.push(
            `<text x="68" y="${y + 24}" font-family="DejaVu Sans, Arial, sans-serif" font-size="13.5" fill="${INK_CHARCOAL_HEX}">${item.number}. ${escapeXml(item.promptText.slice(0, 92))}</text>`
          );
          lines.push(
            `<rect x="68" y="${y + 34}" width="170" height="22" rx="4" fill="#EFF6FF" stroke="${COBALT_HEX}" stroke-width="1.4"/>`
          );
          y += cardH + 10;
          continue;
        }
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
