/**
 * XploreOS Compass Visual SVG Renderer (Daylight Ivory · Socratic No-Spoiler).
 *
 * Compiles math & pedagogical `CompassVisualDirective` specs into crisp 720px-wide SVGs
 * ready for `sharp(Buffer.from(svg)).webp()` or embedding into local `pdf-lib` PDFs.
 */
import type { CompassVisualDirective } from './parser.js';
import {
  PALETTE,
  clamp,
  esc,
  renderLiteracyAndExtraVisualSvg,
  sanitizeCompassSvg,
  wrapCardSvg,
  type RenderedCompassVisual,
} from './svg-helpers.js';

export { sanitizeCompassSvg, type RenderedCompassVisual };

export function renderCompassVisualSvg(d: CompassVisualDirective): RenderedCompassVisual {
  const W = 720;
  const { CARD, BORDER, INK, MUTED, COBALT, COBALT_SOFT, CRIMSON, CRIMSON_SOFT, AMBER, AMBER_SOFT, EMERALD_SOFT } = PALETTE;

  if (d.kind === 'ten_frame_pair') {
    const a = clamp(Math.floor(d.firstCount ?? 9), 0, 10);
    const b = clamp(Math.floor(d.secondCount ?? 8), 0, 10);
    const needed = Math.max(0, 10 - a);
    const bridge = Math.min(needed, b);
    const H = 310;
    const cell = 52;
    const fw = cell * 5;
    const fh = cell * 2;
    const gap = 58;
    const sx1 = Math.round((W - (fw * 2 + gap)) / 2);
    const sx2 = sx1 + fw + gap;
    const fy = 114;

    const parts: string[] = [
      `<text x="${sx1 + fw / 2}" y="82" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="15" font-weight="bold" fill="${COBALT}">Start with ${a}</text>`,
      `<text x="${sx2 + fw / 2}" y="82" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="15" font-weight="bold" fill="${CRIMSON}">Add ${b} more</text>`,
    ];

    const drawGrid = (fx: number) => {
      parts.push(`<rect x="${fx}" y="${fy}" width="${fw}" height="${fh}" rx="6" fill="#FFFFFF" stroke="${INK}" stroke-width="2.2"/>`);
      for (let c = 1; c < 5; c += 1) {
        parts.push(`<line x1="${fx + c * cell}" y1="${fy}" x2="${fx + c * cell}" y2="${fy + fh}" stroke="${INK}" stroke-width="1.3"/>`);
      }
      parts.push(`<line x1="${fx}" y1="${fy + cell}" x2="${fx + fw}" y2="${fy + cell}" stroke="${INK}" stroke-width="1.3"/>`);
    };
    drawGrid(sx1);
    drawGrid(sx2);

    for (let i = 0; i < a; i += 1) {
      const cx = sx1 + (i % 5) * cell + cell / 2;
      const cy = fy + Math.floor(i / 5) * cell + cell / 2;
      parts.push(`<circle cx="${cx}" cy="${cy}" r="16" fill="${COBALT}"/>`);
    }
    for (let i = a; i < a + bridge; i += 1) {
      const cx = sx1 + (i % 5) * cell + cell / 2;
      const cy = fy + Math.floor(i / 5) * cell + cell / 2;
      parts.push(`<circle cx="${cx}" cy="${cy}" r="15" fill="${AMBER_SOFT}" stroke="${AMBER}" stroke-width="2.4" stroke-dasharray="5,3"/>`);
    }
    for (let i = 0; i < b; i += 1) {
      const cx = sx2 + (i % 5) * cell + cell / 2;
      const cy = fy + Math.floor(i / 5) * cell + cell / 2;
      if (i < bridge) {
        parts.push(`<circle cx="${cx}" cy="${cy}" r="19" fill="${AMBER_SOFT}" stroke="${AMBER}" stroke-width="2.2" stroke-dasharray="4,3"/>`);
      }
      parts.push(`<circle cx="${cx}" cy="${cy}" r="15" fill="${CRIMSON}"/>`);
    }

    if (bridge > 0) {
      const fromX = sx2 + cell / 2;
      const toX = sx1 + (a % 5) * cell + cell / 2;
      const midX = (fromX + toX) / 2;
      const bridgeLabel = `Move ${bridge} to make 10!`;
      const pillW = Math.max(148, Math.round(bridgeLabel.length * 7.8 + 26));
      parts.push(`<path d="M ${fromX} ${fy - 4} Q ${midX} ${fy - 44} ${toX} ${fy - 4}" fill="none" stroke="${AMBER}" stroke-width="3" stroke-dasharray="7,4"/>`);
      parts.push(`<polygon points="${toX - 6},${fy - 12} ${toX + 6},${fy - 12} ${toX},${fy - 1}" fill="${AMBER}"/>`);
      parts.push(`<rect x="${midX - pillW / 2}" y="${fy - 46}" width="${pillW}" height="24" rx="12" fill="${AMBER_SOFT}" stroke="${AMBER}" stroke-width="1.5"/>`);
      parts.push(`<text x="${midX}" y="${fy - 30}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="12.5" font-weight="bold" fill="${AMBER}">${esc(bridgeLabel)}</text>`);
    }

    const eqY = fy + fh + 22;
    parts.push(`<rect x="${sx1}" y="${eqY}" width="${fw * 2 + gap}" height="34" rx="8" fill="${CARD}" stroke="${BORDER}" stroke-width="1.4"/>`);
    const eqText =
      bridge > 0
        ? `Make 10 Bridge:  ${a} + ${bridge} = 10   ->   10 + [ ? ] = ___`
        : `Count both ten-frames:  ${a} + ${b} = ___`;
    parts.push(`<text x="${W / 2}" y="${eqY + 22}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="15" font-weight="bold" fill="${INK}">${esc(eqText)}</text>`);

    const title = d.title || `Make-10 Ten-Frames: ${a} + ${b}`;
    const caption = d.caption || 'Move dots to fill the first ten-frame — how many red dots stay in the second frame?';
    return { svg: wrapCardSvg(W, H, title, caption, parts.join('\n')), width: W, height: H, title, isArt: false };
  }

  if (d.kind === 'number_line_hops') {
    const H = 260;
    const minVal = typeof d.min === 'number' ? d.min : 0;
    const maxVal = typeof d.max === 'number' && d.max > minVal ? d.max : minVal + 20;
    const step = typeof d.step === 'number' && d.step > 0 ? d.step : Math.max(1, Math.round((maxVal - minVal) / 10));
    const startAt = typeof d.startAt === 'number' ? d.startAt : minVal;
    const hops = Array.isArray(d.hops) && d.hops.length > 0 ? d.hops : [{ delta: 1, label: '+1' }, { delta: 7, label: '+7' }];
    const lx0 = 56;
    const lx1 = W - 56;
    const ly = 168;
    const valX = (v: number) => lx0 + clamp((v - minVal) / (maxVal - minVal), 0, 1) * (lx1 - lx0);

    const parts: string[] = [
      `<line x1="${lx0 - 12}" y1="${ly}" x2="${lx1 + 12}" y2="${ly}" stroke="${INK}" stroke-width="2.6"/>`,
    ];
    const effStep = (maxVal - minVal) / step > 14 ? Math.ceil((maxVal - minVal) / 10) : step;
    for (let v = minVal; v <= maxVal + 0.001; v += effStep) {
      const tx = valX(v);
      parts.push(`<line x1="${tx}" y1="${ly - 8}" x2="${tx}" y2="${ly + 8}" stroke="${INK}" stroke-width="1.6"/>`);
      parts.push(`<text x="${tx}" y="${ly + 28}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="13" fill="${MUTED}">${Math.round(v)}</text>`);
    }

    let cur = startAt;
    parts.push(`<circle cx="${valX(cur)}" cy="${ly}" r="7" fill="${COBALT}"/>`);
    parts.push(`<text x="${valX(cur)}" y="${ly + 46}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="12" font-weight="bold" fill="${COBALT}">Start (${startAt})</text>`);

    for (const hop of hops) {
      const nxt = cur + hop.delta;
      const x0 = valX(cur);
      const x1 = valX(nxt);
      const mx = (x0 + x1) / 2;
      const arcTop = ly - Math.min(72, Math.max(38, Math.abs(x1 - x0) * 0.35));
      parts.push(`<path d="M ${x0} ${ly - 4} Q ${mx} ${arcTop} ${x1} ${ly - 4}" fill="none" stroke="${COBALT}" stroke-width="2.6" stroke-dasharray="6,4"/>`);
      const dir = x1 >= x0 ? 1 : -1;
      parts.push(`<polygon points="${x1},${ly - 4} ${x1 - dir * 9},${ly - 13} ${x1 - dir * 2},${ly - 15}" fill="${COBALT}"/>`);
      const lbl = (hop.label || (hop.delta >= 0 ? `+${hop.delta}` : String(hop.delta))).slice(0, 18);
      const pillW = Math.max(52, Math.round(lbl.length * 8.2 + 22));
      parts.push(`<rect x="${mx - pillW / 2}" y="${arcTop - 10}" width="${pillW}" height="24" rx="12" fill="${COBALT_SOFT}" stroke="${COBALT}" stroke-width="1.4"/>`);
      parts.push(`<text x="${mx}" y="${arcTop + 6}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="12.5" font-weight="bold" fill="${COBALT}">${esc(lbl)}</text>`);
      cur = nxt;
      parts.push(`<circle cx="${x1}" cy="${ly}" r="5" fill="${COBALT}"/>`);
    }

    const fx = valX(cur);
    parts.push(`<line x1="${fx}" y1="${ly}" x2="${fx}" y2="${ly - 46}" stroke="${CRIMSON}" stroke-width="2.6"/>`);
    parts.push(`<rect x="${fx}" y="${ly - 46}" width="32" height="22" rx="4" fill="${CRIMSON}"/>`);
    parts.push(`<text x="${fx + 16}" y="${ly - 30}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="14" font-weight="bold" fill="#FFFFFF">?</text>`);

    const title = d.title || 'Number Line Jumps';
    const caption = d.caption || 'Follow the hops from the blue dot — what number is under the red ? flag?';
    return { svg: wrapCardSvg(W, H, title, caption, parts.join('\n')), width: W, height: H, title, isArt: false };
  }

  if (d.kind === 'base_ten_regroup') {
    const H = 250;
    const tensA = clamp(Math.floor(d.tensA ?? 2), 0, 9);
    const onesA = clamp(Math.floor(d.onesA ?? 7), 0, 9);
    const tensB = clamp(Math.floor(d.tensB ?? 1), 0, 9);
    const onesB = clamp(Math.floor(d.onesB ?? 5), 0, 9);
    const parts: string[] = [];
    const by = 92;

    const drawGroup = (startX: number, tens: number, ones: number, fill: string, stroke: string, label: string) => {
      let cx = startX;
      parts.push(`<text x="${startX}" y="${by - 12}" font-family="DejaVu Sans, Arial, sans-serif" font-size="14" font-weight="bold" fill="${stroke}">${label}</text>`);
      for (let i = 0; i < tens; i += 1) {
        parts.push(`<rect x="${cx}" y="${by}" width="16" height="96" rx="2" fill="${fill}" stroke="${INK}" stroke-width="1.3"/>`);
        for (let seg = 1; seg < 10; seg += 1) {
          parts.push(`<line x1="${cx}" y1="${by + seg * 9.6}" x2="${cx + 16}" y2="${by + seg * 9.6}" stroke="${INK}" stroke-width="0.6"/>`);
        }
        cx += 22;
      }
      cx += 8;
      for (let i = 0; i < ones; i += 1) {
        const ox = cx + (i % 3) * 18;
        const oy = by + Math.floor(i / 3) * 18;
        parts.push(`<rect x="${ox}" y="${oy}" width="14" height="14" rx="2" fill="${fill}" stroke="${INK}" stroke-width="1.1"/>`);
      }
      return cx + 62;
    };

    let curX = drawGroup(40, tensA, onesA, COBALT_SOFT, COBALT, `${tensA * 10 + onesA}`);
    parts.push(`<text x="${curX}" y="${by + 54}" font-family="DejaVu Sans, Arial, sans-serif" font-size="28" font-weight="bold" fill="${INK}">+</text>`);
    curX = drawGroup(curX + 34, tensB, onesB, CRIMSON_SOFT, CRIMSON, `${tensB * 10 + onesB}`);

    if (onesA + onesB >= 10 && curX + 120 < W) {
      parts.push(`<rect x="${curX + 8}" y="${by + 24}" width="146" height="44" rx="10" fill="${AMBER_SOFT}" stroke="${AMBER}" stroke-width="1.6"/>`);
      parts.push(`<text x="${curX + 81}" y="${by + 44}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="12.5" font-weight="bold" fill="${AMBER}">10 ones -&gt; 1 ten!</text>`);
      parts.push(`<text x="${curX + 81}" y="${by + 60}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="11.5" fill="${MUTED}">How many left over?</text>`);
    }

    const title = d.title || `Base-Ten Blocks: ${tensA * 10 + onesA} + ${tensB * 10 + onesB}`;
    const caption = d.caption || 'Count the ones cubes first — can you trade 10 ones for a new ten-rod?';
    return { svg: wrapCardSvg(W, H, title, caption, parts.join('\n')), width: W, height: H, title, isArt: false };
  }

  if (d.kind === 'integer_bars') {
    const H = 240;
    const a = clamp(Math.floor(d.firstCount ?? 4), 1, 10);
    const b = clamp(Math.floor(d.secondCount ?? 6), 1, 10);
    const total = Math.max(10, a + b);
    const unitW = Math.min(44, Math.floor((W - 110) / total));
    const sx = Math.round((W - unitW * total) / 2);
    const parts: string[] = [];

    const bar = (x: number, y: number, n: number, fill: string, label: string) => {
      const bw = n * unitW;
      parts.push(`<rect x="${x}" y="${y}" width="${bw}" height="38" rx="4" fill="${fill}" stroke="${INK}" stroke-width="1.8"/>`);
      for (let u = 1; u < n; u += 1) {
        parts.push(`<line x1="${x + u * unitW}" y1="${y}" x2="${x + u * unitW}" y2="${y + 38}" stroke="${INK}" stroke-width="0.9"/>`);
      }
      parts.push(`<text x="${x + bw / 2}" y="${y + 25}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="16" font-weight="bold" fill="${INK}">${esc(label)}</text>`);
    };

    bar(sx, 84, 10, COBALT_SOFT, '10');
    bar(sx, 138, a, EMERALD_SOFT, String(a));
    bar(sx + a * unitW, 138, b, AMBER_SOFT, String(b));
    if (a + b < 10) {
      parts.push(`<rect x="${sx + (a + b) * unitW}" y="138" width="${(10 - a - b) * unitW}" height="38" rx="4" fill="none" stroke="${MUTED}" stroke-width="1.6" stroke-dasharray="5,4"/>`);
    }

    const title = d.title || `Integer Bars: ${a} + ${b}`;
    const caption = d.caption || 'Compare the bottom bars against the 10-bar on top!';
    return { svg: wrapCardSvg(W, H, title, caption, parts.join('\n')), width: W, height: H, title, isArt: false };
  }

  return renderLiteracyAndExtraVisualSvg(d, W);
}
