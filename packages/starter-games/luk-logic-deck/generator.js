/**
 * Symmetry Deck 12 — deterministic zero-reading visual IQ deck generator.
 *
 * 190 decks (`Deck 1..190`): Core 1-63 · Medium 64-127 · Hard 128-190.
 * Every deck holds 12 numbered prompt tiles and a 12-slot answer tray. Each
 * prompt has exactly one matching answer (verified by `verifyDeck`). All art is
 * inline SVG; colors are CSS custom properties so every visual theme can style
 * the tile faces. Deck N is seeded from its number, so it is identical every time.
 *
 * Pure ES module: importable by the browser game and by Node test scripts.
 */
import { createRng, hashString } from '../_sdk/procedural-director.js';

export const SLUG = 'luk-logic-deck';
export const DECK_COUNT = 190;
export const TILE_COUNT = 12;
export const TIER_RANGES = { core: [1, 63], medium: [64, 127], hard: [128, 190] };
export const KINDS = ['match', 'rotate', 'shadow', 'count', 'missing', 'odd'];

export const KIND_META = {
  match: { label: 'Pattern Match', icon: '◐' },
  rotate: { label: 'Quarter-Turn Symmetry', icon: '↻' },
  shadow: { label: 'Shadow Match', icon: '◼' },
  count: { label: 'Count the Shapes', icon: '⁘' },
  missing: { label: 'Missing Piece', icon: '◩' },
  odd: { label: 'Odd One Out', icon: '◇' },
};

const SPOKEN = {
  match: {
    core: 'Find the exact twin of each numbered tile in the tray.',
    medium: 'Find the exact twin. Check the shape and the color!',
    hard: 'Find the exact twin pattern. Look at every little square!',
  },
  rotate: {
    core: 'Each tile shows a shape and a turn arrow. Find the shape after one quarter turn.',
    medium: 'Count the turn arrows. Find the shape after it turns that many quarter steps.',
    hard: 'Count the turn arrows, then spin the pattern in your mind. Watch out for mirror twins!',
  },
  shadow: {
    core: 'Find the dark shadow that matches each colorful shape.',
    medium: 'Find the shadow with the very same outline.',
    hard: 'Each shadow turned one quarter step. Find the shadow that matches!',
  },
  count: {
    core: 'Count the shapes on each tile. Find the dot frame with the same amount.',
    medium: 'Only count the shapes that match the little key in the corner.',
    hard: 'Count both sides together. Find the dot frame with that many.',
  },
  missing: {
    core: 'Each picture has an empty corner. Fold it along the line to find the piece that fits.',
    medium: 'Use the mirror line to find the missing piece.',
    hard: 'Spin the picture halfway around in your mind to find the missing piece.',
  },
  odd: {
    core: 'Three pictures on each tile are twins. Find the one that is different.',
    medium: 'Three pictures match. Find the one that turned a different way.',
    hard: 'Three pictures match. Find the mirror-image sneak!',
  },
};

// ---------------------------------------------------------------------------
// Deck numbering helpers
// ---------------------------------------------------------------------------

export function clampDeck(n) {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return 1;
  return Math.max(1, Math.min(DECK_COUNT, v));
}

export function tierForDeck(n) {
  const d = clampDeck(n);
  if (d <= TIER_RANGES.core[1]) return 'core';
  if (d <= TIER_RANGES.medium[1]) return 'medium';
  return 'hard';
}

export function kindForDeck(n) {
  return KINDS[(clampDeck(n) - 1) % KINDS.length];
}

export function firstDeckOfTier(tier) {
  return (TIER_RANGES[tier] || TIER_RANGES.core)[0];
}

// ---------------------------------------------------------------------------
// SVG primitives
// ---------------------------------------------------------------------------

const r1 = (v) => Math.round(v * 10) / 10;
const col = (i) => (i < 0 ? 'var(--luk-ink)' : `var(--luk-c${i})`);
const INK = 'var(--luk-ink)';
const FACE = 'var(--luk-face)';
const COLOR_COUNT = 6;

function polyPath(pts) {
  return `M${pts.map(([x, y]) => `${r1(x)} ${r1(y)}`).join(' L')} Z`;
}

function regularPts(n, r, startDeg = -90) {
  return Array.from({ length: n }, (_, i) => {
    const a = ((startDeg + (360 / n) * i) * Math.PI) / 180;
    return [50 + r * Math.cos(a), 50 + r * Math.sin(a)];
  });
}

function starPts(n, ro, ri) {
  const pts = [];
  for (let i = 0; i < n * 2; i += 1) {
    const r = i % 2 === 0 ? ro : ri;
    const a = ((-90 + (180 / n) * i) * Math.PI) / 180;
    pts.push([50 + r * Math.cos(a), 54 + r * Math.sin(a)]);
  }
  return pts;
}

/** Icon outlines in a 100x100 box. */
export const ICONS = {
  circle: 'M14 50 A36 36 0 1 0 86 50 A36 36 0 1 0 14 50 Z',
  square: 'M18 18 H82 V82 H18 Z',
  triangle: 'M50 12 L88 84 L12 84 Z',
  diamond: 'M50 10 L88 50 L50 90 L12 50 Z',
  star: polyPath(starPts(5, 42, 18)),
  hexagon: polyPath(regularPts(6, 38, 0)),
  pentagon: polyPath(regularPts(5, 40)),
  plus: 'M38 12 H62 V38 H88 V62 H62 V88 H38 V62 H12 V38 H38 Z',
  heart: 'M50 86 C20 64 8 46 16 30 C24 14 44 16 50 32 C56 16 76 14 84 30 C92 46 80 64 50 86 Z',
  moon: 'M62 12 A38 38 0 1 0 62 88 A46 46 0 0 1 62 12 Z',
  arrow: 'M12 40 H54 V20 L88 50 L54 80 V60 H12 Z',
  drop: 'M50 10 C58 26 80 46 80 62 A30 30 0 0 1 20 62 C20 46 42 26 50 10 Z',
  house: 'M50 12 L88 46 H76 V88 H24 V46 H12 Z',
  bolt: 'M60 8 L22 56 H46 L38 92 L78 42 H54 Z',
  cloud: 'M26 76 A16 16 0 0 1 24 44 A22 22 0 0 1 64 32 A21 21 0 0 1 80 76 Z',
  tree: 'M50 8 L82 52 H62 V90 H38 V52 H18 Z',
  leaf: 'M18 82 C18 40 48 16 86 14 C84 52 60 82 18 82 Z',
  crown: 'M12 80 L16 28 L34 52 L50 20 L66 52 L84 28 L88 80 Z',
  fish: 'M10 50 C26 24 58 24 72 50 C58 76 26 76 10 50 Z M70 50 L92 30 V70 Z',
};
export const ICON_NAMES = Object.keys(ICONS);

function boxTransform(box) {
  return `translate(${r1(box.x)} ${r1(box.y)}) scale(${Math.round((box.s / 100) * 1000) / 1000})`;
}

function iconMarkup(name, color, style, box) {
  const d = ICONS[name];
  const c = col(color);
  const inner = 'transform="translate(50 50) scale(0.48) translate(-50 -50)"';
  const edge = `stroke:${INK};stroke-width:3.2;stroke-linejoin:round`;
  let body;
  switch (style) {
    case 'silhouette':
      body = `<path d="${d}" style="fill:${INK}"/>`;
      break;
    case 'ring':
      body = `<path d="${d}" style="fill:none;stroke:${c};stroke-width:10;stroke-linejoin:round"/>`;
      break;
    case 'dot':
      body = `<path d="${d}" style="fill:${c};${edge}"/><circle cx="50" cy="54" r="8" style="fill:${INK}"/>`;
      break;
    case 'detail':
      body =
        `<path d="${d}" style="fill:${c};${edge}"/>` +
        `<path d="${d}" ${inner} style="fill:${FACE};opacity:0.55"/>` +
        `<circle cx="50" cy="54" r="5" style="fill:${INK}"/>`;
      break;
    default:
      body = `<path d="${d}" style="fill:${c};${edge}"/>`;
  }
  return `<g transform="${boxTransform(box)}">${body}</g>`;
}

/**
 * Grid glyph. `cells` values: 0 empty, v>0 uses colors[v-1] (color index, -1 = ink).
 */
function gridMarkup(cells, g, box, opts = {}) {
  const cs = box.s / g;
  const colors = opts.colors || [0];
  const missing = opts.missing || null;
  let out = '';
  if (opts.frame) {
    out += `<rect x="${r1(box.x - 2)}" y="${r1(box.y - 2)}" width="${r1(box.s + 4)}" height="${r1(box.s + 4)}" rx="4" style="fill:none;stroke:${INK};stroke-opacity:0.22;stroke-width:1.6"/>`;
    for (let i = 1; i < g; i += 1) {
      const p = r1(box.x + i * cs);
      const q = r1(box.y + i * cs);
      out += `<path d="M${p} ${r1(box.y)} V${r1(box.y + box.s)} M${r1(box.x)} ${q} H${r1(box.x + box.s)}" style="stroke:${INK};stroke-opacity:0.1;stroke-width:1"/>`;
    }
  }
  for (let idx = 0; idx < cells.length; idx += 1) {
    const v = cells[idx];
    const x = box.x + (idx % g) * cs;
    const y = box.y + Math.floor(idx / g) * cs;
    if (missing && missing.has(idx)) continue;
    if (!v) continue;
    if (opts.silhouette) {
      out += `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(cs + 0.6)}" height="${r1(cs + 0.6)}" style="fill:${INK}"/>`;
    } else {
      const ci = colors[(v - 1) % colors.length];
      out += `<rect x="${r1(x + 1.2)}" y="${r1(y + 1.2)}" width="${r1(cs - 2.4)}" height="${r1(cs - 2.4)}" rx="2.4" style="fill:${col(ci)};stroke:${INK};stroke-width:1.6"/>`;
    }
  }
  if (missing && missing.size) {
    const idxs = [...missing];
    const rs = idxs.map((i) => Math.floor(i / g));
    const csIdx = idxs.map((i) => i % g);
    const x0 = box.x + Math.min(...csIdx) * cs;
    const y0 = box.y + Math.min(...rs) * cs;
    const w = (Math.max(...csIdx) - Math.min(...csIdx) + 1) * cs;
    const h = (Math.max(...rs) - Math.min(...rs) + 1) * cs;
    out += `<rect x="${r1(x0 + 1)}" y="${r1(y0 + 1)}" width="${r1(w - 2)}" height="${r1(h - 2)}" rx="3" style="fill:${INK};fill-opacity:0.06;stroke:${INK};stroke-width:2;stroke-dasharray:4 3"/>`;
  }
  return out;
}

function turnArrows(k) {
  let out = '';
  for (let i = 0; i < k; i += 1) {
    const cx = 88 - i * 15;
    const cy = 17;
    out +=
      `<path d="M${cx - 7} ${cy} A7 7 0 0 1 ${cx} ${cy - 7}" style="fill:none;stroke:${INK};stroke-width:2.6;stroke-linecap:round"/>` +
      `<path d="M${cx - 3} ${cy - 11} L${cx + 2} ${cy - 7} L${cx - 3} ${cy - 3}" style="fill:none;stroke:${INK};stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round"/>`;
  }
  return out;
}

function frameMarkup(n) {
  let out = `<rect x="8" y="24" width="84" height="52" rx="6" style="fill:none;stroke:${INK};stroke-opacity:0.25;stroke-width:1.6"/>`;
  for (let i = 0; i < 15; i += 1) {
    const cx = 18 + (i % 5) * 16;
    const cy = 34 + Math.floor(i / 5) * 16;
    out +=
      i < n
        ? `<circle cx="${cx}" cy="${cy}" r="6.2" style="fill:${INK}"/>`
        : `<circle cx="${cx}" cy="${cy}" r="5.4" style="fill:none;stroke:${INK};stroke-opacity:0.22;stroke-width:1.4"/>`;
  }
  return out;
}

function svg(inner, cls = '') {
  return `<svg class="luk-svg${cls ? ` ${cls}` : ''}" viewBox="0 0 100 100" aria-hidden="true" focusable="false">${inner}</svg>`;
}

// ---------------------------------------------------------------------------
// Grid math
// ---------------------------------------------------------------------------

export function rotCW(cells, g) {
  const out = new Array(g * g);
  for (let r = 0; r < g; r += 1) {
    for (let c = 0; c < g; c += 1) {
      out[r * g + c] = cells[(g - 1 - c) * g + r];
    }
  }
  return out;
}

export function rotK(cells, g, k) {
  let out = [...cells];
  for (let i = 0; i < ((k % 4) + 4) % 4; i += 1) out = rotCW(out, g);
  return out;
}

export function mirrorH(cells, g) {
  const out = new Array(g * g);
  for (let r = 0; r < g; r += 1) {
    for (let c = 0; c < g; c += 1) out[r * g + c] = cells[r * g + (g - 1 - c)];
  }
  return out;
}

/** Translate content to the top-left so position inside the grid does not matter. */
function normalize(cells, g) {
  let minR = g;
  let minC = g;
  cells.forEach((v, i) => {
    if (!v) return;
    minR = Math.min(minR, Math.floor(i / g));
    minC = Math.min(minC, i % g);
  });
  if (minR === g) return [...cells];
  const out = new Array(g * g).fill(0);
  cells.forEach((v, i) => {
    if (!v) return;
    out[(Math.floor(i / g) - minR) * g + ((i % g) - minC)] = v;
  });
  return out;
}

const keyOf = (cells) => cells.join('');

export function canonRot(cells, g) {
  let best = null;
  for (let k = 0; k < 4; k += 1) {
    const key = keyOf(normalize(rotK(cells, g, k), g));
    if (best === null || key < best) best = key;
  }
  return best;
}

function canonAll(cells, g) {
  const a = canonRot(cells, g);
  const b = canonRot(mirrorH(cells, g), g);
  return a < b ? a : b;
}

function hasRotSymmetry(cells, g) {
  const base = keyOf(normalize(cells, g));
  return keyOf(normalize(rotK(cells, g, 1), g)) === base || keyOf(normalize(rotK(cells, g, 2), g)) === base;
}

function isChiral(cells, g) {
  return canonRot(cells, g) !== canonRot(mirrorH(cells, g), g);
}

function isConnected(cells, g) {
  const filled = cells.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
  if (!filled.length) return false;
  const seen = new Set([filled[0]]);
  const stack = [filled[0]];
  while (stack.length) {
    const i = stack.pop();
    const r = Math.floor(i / g);
    const c = i % g;
    const nbrs = [];
    if (r > 0) nbrs.push(i - g);
    if (r < g - 1) nbrs.push(i + g);
    if (c > 0) nbrs.push(i - 1);
    if (c < g - 1) nbrs.push(i + 1);
    for (const n of nbrs) {
      if (cells[n] && !seen.has(n)) {
        seen.add(n);
        stack.push(n);
      }
    }
  }
  return seen.size === filled.length;
}

/** Random connected glyph with no rotational symmetry. `accent` paints one cell with value 2. */
function randomGlyph(rng, g, minCells, maxCells, opts = {}) {
  for (let attempt = 0; attempt < 400; attempt += 1) {
    const n = rng.int(minCells, maxCells);
    const idxs = rng.sample([...Array(g * g).keys()], n);
    const cells = new Array(g * g).fill(0);
    idxs.forEach((i) => {
      cells[i] = 1;
    });
    if (!isConnected(cells, g)) continue;
    if (opts.twoColor) {
      idxs.forEach((i) => {
        cells[i] = rng.chance(0.5) ? 1 : 2;
      });
      if (!cells.includes(1) || !cells.includes(2)) continue;
    } else if (opts.accent) {
      cells[rng.pick(idxs)] = 2;
    }
    if (hasRotSymmetry(cells, g)) continue;
    if (opts.chiral && !isChiral(cells, g)) continue;
    return cells;
  }
  return null;
}

/** Collect `count` glyphs whose `classFn` keys are all distinct. */
function distinctGlyphs(rng, count, make, classFn) {
  const out = [];
  const seen = new Set();
  for (let attempt = 0; attempt < 4000 && out.length < count; attempt += 1) {
    const cells = make();
    if (!cells) continue;
    const keys = classFn(cells);
    if (keys.some((k) => seen.has(k))) continue;
    keys.forEach((k) => seen.add(k));
    out.push(cells);
  }
  if (out.length < count) throw new Error(`[luk-logic-deck] could not build ${count} distinct glyphs`);
  return out;
}

// ---------------------------------------------------------------------------
// Items: icons or grids, rendered inside a box
// ---------------------------------------------------------------------------

function itemMarkup(item, box) {
  if (item.type === 'icon') return iconMarkup(item.icon, item.color, item.style || 'solid', box);
  return gridMarkup(item.cells, item.g, box, { colors: item.colors, frame: item.frame, silhouette: item.silhouette });
}

function itemKey(item) {
  if (item.type === 'icon') return `i:${item.icon}:${item.color}:${item.style || 'solid'}`;
  return `g${item.g}:${keyOf(item.cells)}:${(item.colors || []).join(',')}:${item.silhouette ? 's' : 'c'}`;
}

const PROMPT_BOX = { x: 20, y: 24, s: 64 };
const ANSWER_BOX = { x: 16, y: 16, s: 68 };

// ---------------------------------------------------------------------------
// Kind builders — each returns 12 prompts with independently derived expectKey
// and 12 answers (answers[i] is the match for prompts[i]).
// ---------------------------------------------------------------------------

function buildMatch(rng, tier) {
  let items;
  if (tier === 'core') {
    items = rng.sample(ICON_NAMES, 12).map((icon) => ({ type: 'icon', icon, color: rng.int(0, COLOR_COUNT - 1), style: 'solid' }));
  } else if (tier === 'medium') {
    const icons = rng.sample(ICON_NAMES, 4);
    const colors = rng.sample([0, 1, 2, 3, 4, 5], 3);
    const styles = rng.shuffle(['solid', 'dot', 'ring']);
    items = [];
    icons.forEach((icon, a) => colors.forEach((color, b) => items.push({ type: 'icon', icon, color, style: styles[(a + b) % 3] })));
  } else {
    const colors = rng.sample([0, 1, 2, 3, 4, 5], 2);
    const base = new Array(9).fill(0).map(() => rng.int(0, 2));
    const seen = new Set();
    items = [];
    for (let attempt = 0; attempt < 2000 && items.length < 12; attempt += 1) {
      const cells = [...base];
      const flips = rng.int(1, 3);
      for (let f = 0; f < flips; f += 1) {
        const i = rng.int(0, 8);
        cells[i] = (cells[i] + rng.int(1, 2)) % 3;
      }
      if (cells.filter((v) => v).length < 3) continue;
      const k = keyOf(cells);
      if (seen.has(k)) continue;
      seen.add(k);
      items.push({ type: 'grid', g: 3, cells, colors, frame: true });
    }
  }
  return items.map((item) => ({
    prompt: { svg: svg(itemMarkup(item, PROMPT_BOX)), expectKey: itemKey(item) },
    answer: { svg: svg(itemMarkup(item, ANSWER_BOX)), key: itemKey(item) },
    hint: (t) =>
      tier === 'hard'
        ? `Check Tile ${t} one row at a time. Which tray pattern has every square the same?`
        : `Look at Tile ${t}'s shape and color. Which tray picture is its exact twin?`,
  }));
}

function buildRotate(rng, tier) {
  const g = tier === 'hard' ? 4 : 3;
  const colorA = rng.int(0, COLOR_COUNT - 1);
  const colorB = (colorA + rng.int(1, COLOR_COUNT - 1)) % COLOR_COUNT;
  const colors = [colorA, colorB];
  let glyphs;
  if (tier === 'core') {
    glyphs = distinctGlyphs(rng, 12, () => randomGlyph(rng, 3, 4, 6), (c) => [canonRot(c, 3)]);
  } else {
    const make =
      tier === 'hard'
        ? () => randomGlyph(rng, 4, 5, 7, { twoColor: true, chiral: true })
        : () => randomGlyph(rng, 3, 4, 6, { accent: true, chiral: true });
    const halves = distinctGlyphs(rng, 6, make, (c) => [canonRot(c, g), canonRot(mirrorH(c, g), g)]);
    glyphs = [];
    halves.forEach((c) => glyphs.push(c, mirrorH(c, g)));
  }
  return glyphs.map((cells) => {
    const k = tier === 'core' ? 1 : rng.int(1, 3);
    const turned = rotK(cells, g, k);
    const steps = k === 1 ? 'one quarter-step' : k === 2 ? 'two quarter-steps' : 'three quarter-steps';
    return {
      prompt: {
        svg: svg(gridMarkup(cells, g, { x: 20, y: 28, s: 60 }, { colors, frame: true }) + turnArrows(k)),
        expectKey: canonRot(cells, g),
        turns: k,
      },
      answer: { svg: svg(gridMarkup(turned, g, ANSWER_BOX, { colors, frame: true })), key: canonRot(turned, g) },
      hint: (t) => `Check Tile ${t} — what happens if that shape turns ${steps}?`,
    };
  });
}

function buildShadow(rng, tier) {
  if (tier === 'core') {
    return rng.sample(ICON_NAMES, 12).map((icon) => {
      const color = rng.int(0, COLOR_COUNT - 1);
      return {
        prompt: { svg: svg(iconMarkup(icon, color, 'detail', PROMPT_BOX)), expectKey: `sil:${icon}` },
        answer: { svg: svg(iconMarkup(icon, color, 'silhouette', ANSWER_BOX)), key: `sil:${icon}` },
        hint: (t) => `Trace Tile ${t}'s outline with your finger. Which dark shadow has the very same edges?`,
      };
    });
  }
  const turn = tier === 'hard' ? 1 : 0;
  const masks = distinctGlyphs(
    rng,
    12,
    () => randomGlyph(rng, 4, 5, 7),
    (c) => [turn ? canonRot(c, 4) : keyOf(normalize(c, 4))]
  );
  return masks.map((mask) => {
    const cells = mask.map((v) => (v ? rng.int(1, 4) : 0));
    const colors = rng.sample([0, 1, 2, 3, 4, 5], 4);
    const shadow = rotK(mask, 4, turn);
    const promptKey = turn ? canonRot(cells.map((v) => (v ? 1 : 0)), 4) : keyOf(normalize(cells.map((v) => (v ? 1 : 0)), 4));
    const answerKey = turn ? canonRot(shadow, 4) : keyOf(normalize(shadow, 4));
    return {
      prompt: {
        svg: svg(gridMarkup(cells, 4, { x: 20, y: 28, s: 60 }, { colors }) + (turn ? turnArrows(1) : '')),
        expectKey: promptKey,
      },
      answer: { svg: svg(gridMarkup(shadow, 4, ANSWER_BOX, { silhouette: true })), key: answerKey },
      hint: (t) =>
        turn
          ? `Look at Tile ${t}. If its shadow turned one quarter-step, which edge would end up on top?`
          : `Trace Tile ${t}'s outline. Which shadow has the same bumps and corners?`,
    };
  });
}

function buildCount(rng, tier) {
  const counts = tier === 'hard' ? rng.shuffle([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]) : rng.shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  const grid16 = [];
  for (let r = 0; r < 4; r += 1) for (let c = 0; c < 4; c += 1) grid16.push([26 + c * 20, 30 + r * 20]);
  return counts.map((n) => {
    const placed = []; // { icon, color, x, y, s, side }
    let keyBadge = '';
    let divider = '';
    if (tier === 'hard') {
      const [iconA, iconB] = rng.sample(ICON_NAMES, 2);
      const colorA = rng.int(0, COLOR_COUNT - 1);
      const colorB = (colorA + rng.int(1, COLOR_COUNT - 1)) % COLOR_COUNT;
      const a = rng.int(Math.max(1, n - 9), Math.min(9, n - 1));
      const b = n - a;
      const slots = (x0) => {
        const s = [];
        for (let r = 0; r < 3; r += 1) for (let c = 0; c < 3; c += 1) s.push([x0 + c * 14, 36 + r * 22]);
        return s;
      };
      rng.sample(slots(14), a).forEach(([x, y]) => placed.push({ icon: iconA, color: colorA, x, y, s: 12, side: 'L' }));
      rng.sample(slots(60), b).forEach(([x, y]) => placed.push({ icon: iconB, color: colorB, x, y, s: 12, side: 'R' }));
      divider = `<path d="M50 26 V94" style="stroke:${INK};stroke-opacity:0.35;stroke-width:1.6;stroke-dasharray:3 3"/>`;
    } else if (tier === 'medium') {
      const [target, other] = rng.sample(ICON_NAMES, 2);
      const color = rng.int(0, COLOR_COUNT - 1);
      const d = rng.int(2, Math.min(4, 16 - n));
      const pos = rng.sample(grid16, n + d);
      pos.forEach(([x, y], i) => {
        const jx = rng.int(-2, 2);
        const jy = rng.int(-2, 2);
        placed.push({ icon: i < n ? target : other, color, x: x + jx, y: y + jy, s: 15 });
      });
      keyBadge =
        `<circle cx="88" cy="12" r="10" style="fill:${FACE};stroke:${INK};stroke-width:1.8"/>` +
        iconMarkup(target, color, 'solid', { x: 81, y: 5, s: 14 });
      placed.target = target;
    } else {
      const icon = rng.pick(ICON_NAMES);
      const color = rng.int(0, COLOR_COUNT - 1);
      rng.sample(grid16, n).forEach(([x, y]) => {
        placed.push({ icon, color, x: x + rng.int(-2, 2), y: y + rng.int(-2, 2), s: 16 });
      });
    }
    const body = placed.map((p) => iconMarkup(p.icon, p.color, 'solid', { x: p.x - p.s / 2, y: p.y - p.s / 2, s: p.s })).join('');
    // Independently derive the expected count from what is drawn.
    const seen = tier === 'medium' ? placed.filter((p) => p.icon === placed.target).length : placed.length;
    return {
      prompt: { svg: svg(divider + body + keyBadge), expectKey: `n${seen}` },
      answer: { svg: svg(frameMarkup(n)), key: `n${n}` },
      hint: (t) =>
        tier === 'medium'
          ? `On Tile ${t}, only count the shapes that match the little key. Touch each one — how many?`
          : tier === 'hard'
            ? `Count the left side of Tile ${t}, then keep counting on the right. Where do you land?`
            : `Touch each shape on Tile ${t} as you count. Which dot frame shows that many?`,
    };
  });
}

function symImage(idx, sym) {
  const r = Math.floor(idx / 4);
  const c = idx % 4;
  if (sym === 'vm') return r * 4 + (3 - c);
  if (sym === 'hm') return (3 - r) * 4 + c;
  return (3 - r) * 4 + (3 - c);
}

function blockIdx(r0, c0) {
  return [r0 * 4 + c0, r0 * 4 + c0 + 1, (r0 + 1) * 4 + c0, (r0 + 1) * 4 + c0 + 1];
}

function buildMissing(rng, tier) {
  const nColors = tier === 'core' ? 2 : 3;
  const palette = [...rng.sample([0, 1, 2, 3, 4, 5], 2), -1].slice(0, Math.max(nColors, 2));
  const out = [];
  const seen = new Set();
  for (let attempt = 0; attempt < 3000 && out.length < 12; attempt += 1) {
    const sym = tier === 'hard' ? 'r180' : tier === 'medium' ? rng.pick(['vm', 'hm']) : 'vm';
    const cells = new Array(16).fill(0);
    for (let i = 0; i < 16; i += 1) {
      if (cells[i]) continue;
      const v = rng.int(1, nColors);
      cells[i] = v;
      cells[symImage(i, sym)] = v;
    }
    const positions = [];
    for (let r0 = 0; r0 < 3; r0 += 1) {
      for (let c0 = 0; c0 < 3; c0 += 1) {
        const blk = blockIdx(r0, c0);
        const img = new Set(blk.map((i) => symImage(i, sym)));
        if (blk.some((i) => img.has(i))) continue;
        positions.push(blk);
      }
    }
    const blk = rng.pick(positions);
    const answerCells = blk.map((i) => cells[i]);
    if (new Set(answerCells).size === 1) continue;
    const key = answerCells.join('');
    if (seen.has(key)) continue;
    seen.add(key);
    // Derive the expectation from the visible mirror/turn partner cells only.
    const expectKey = blk.map((i) => cells[symImage(i, sym)]).join('');
    let guide = '';
    if (sym === 'vm') guide = `<path d="M52 16 V96" style="stroke:${INK};stroke-opacity:0.5;stroke-width:1.8;stroke-dasharray:4 3"/>`;
    else if (sym === 'hm') guide = `<path d="M14 60 H94" style="stroke:${INK};stroke-opacity:0.5;stroke-width:1.8;stroke-dasharray:4 3"/>`;
    else guide = `<circle cx="52" cy="60" r="3.4" style="fill:${INK}"/><circle cx="52" cy="60" r="7" style="fill:none;stroke:${INK};stroke-opacity:0.5;stroke-width:1.4;stroke-dasharray:2 2"/>`;
    const grid = gridMarkup(cells, 4, { x: 18, y: 26, s: 68 }, { colors: palette, missing: new Set(blk) });
    out.push({
      prompt: { svg: svg(grid + guide), expectKey },
      answer: { svg: svg(gridMarkup(answerCells, 2, { x: 20, y: 20, s: 60 }, { colors: palette })), key },
      hint: (t) =>
        sym === 'r180'
          ? `Spin Tile ${t} halfway around in your mind. Which colors land in the empty spot?`
          : `Fold Tile ${t} along its dashed line. What would cover the empty corner?`,
    });
  }
  if (out.length < 12) throw new Error('[luk-logic-deck] could not build missing-piece deck');
  return out;
}

function buildOdd(rng, tier) {
  let items;
  if (tier === 'core') {
    items = rng.shuffle(rng.sample(ICON_NAMES, 12).map((icon) => ({ type: 'icon', icon, color: rng.int(0, COLOR_COUNT - 1), style: 'solid' })));
  } else if (tier === 'medium') {
    const color = rng.int(0, COLOR_COUNT - 1);
    const glyphs = distinctGlyphs(rng, 3, () => randomGlyph(rng, 3, 4, 5), (c) => [canonAll(c, 3)]);
    items = [];
    glyphs.forEach((cells) => {
      for (let k = 0; k < 4; k += 1) items.push({ type: 'grid', g: 3, cells: rotK(cells, 3, k), colors: [color], frame: true });
    });
    const offset = rng.int(0, 11);
    items = items.slice(offset).concat(items.slice(0, offset));
  } else {
    const colors = rng.sample([0, 1, 2, 3, 4, 5], 2);
    const glyphs = distinctGlyphs(rng, 6, () => randomGlyph(rng, 3, 4, 6, { accent: true, chiral: true }), (c) => [canonAll(c, 3)]);
    items = [];
    glyphs.forEach((cells) => {
      items.push({ type: 'grid', g: 3, cells, colors, frame: true });
      items.push({ type: 'grid', g: 3, cells: mirrorH(cells, 3), colors, frame: true });
    });
  }
  const boxes = [
    { x: 14, y: 20, s: 34 },
    { x: 54, y: 20, s: 34 },
    { x: 14, y: 60, s: 34 },
    { x: 54, y: 60, s: 34 },
  ];
  const rows = items.map((item, i) => {
    const odd = items[(i + 1) % items.length];
    const oddPos = rng.int(0, 3);
    const quad = boxes.map((_, q) => (q === oddPos ? odd : item));
    const counts = new Map();
    quad.forEach((it) => counts.set(itemKey(it), (counts.get(itemKey(it)) || 0) + 1));
    const single = [...counts.entries()].filter(([, v]) => v === 1).map(([k]) => k);
    return {
      prompt: {
        svg: svg(quad.map((it, q) => itemMarkup(it, boxes[q])).join('')),
        expectKey: single.length === 1 && counts.size === 2 ? single[0] : 'invalid',
      },
      answer: { svg: svg(itemMarkup(odd, ANSWER_BOX)), key: itemKey(odd) },
      hint: (t) =>
        tier === 'hard'
          ? `Three pictures on Tile ${t} are twins. Which one looks like it is in a mirror?`
          : tier === 'medium'
            ? `Three pictures on Tile ${t} face the same way. Which one turned?`
            : `Three pictures on Tile ${t} are twins. Which one is different?`,
    };
  });
  return rng.shuffle(rows);
}

const BUILDERS = { match: buildMatch, rotate: buildRotate, shadow: buildShadow, count: buildCount, missing: buildMissing, odd: buildOdd };

// ---------------------------------------------------------------------------
// Deck assembly & verification
// ---------------------------------------------------------------------------

const deckCache = new Map();

/**
 * Deterministically generate deck `n` (1..190).
 * Returns { number, tier, kind, kindLabel, kindIcon, spoken, signature,
 *           prompts: [{ tile, svg, expectKey, hint }],
 *           answers: [{ slot, svg, key }],
 *           solution: number[] }  // solution[tile - 1] = answer slot index
 */
export function generateDeck(n) {
  const number = clampDeck(n);
  if (deckCache.has(number)) return deckCache.get(number);
  const tier = tierForDeck(number);
  const kind = kindForDeck(number);
  const rng = createRng(hashString(`${SLUG}:v1:deck:${number}`));
  const rows = BUILDERS[kind](rng, tier).slice(0, TILE_COUNT);
  const order = rng.shuffle([...Array(TILE_COUNT).keys()]); // order[slot] = prompt index
  const solution = new Array(TILE_COUNT);
  order.forEach((pi, slot) => {
    solution[pi] = slot;
  });
  const prompts = rows.map((row, i) => ({
    tile: i + 1,
    svg: row.prompt.svg,
    expectKey: row.prompt.expectKey,
    hint: row.hint(i + 1),
  }));
  const answers = order.map((pi, slot) => ({ slot, svg: rows[pi].answer.svg, key: rows[pi].answer.key }));
  const signature = `luk:${number}:${hashString(answers.map((a) => a.key).join('|')).toString(16)}`;
  const deck = Object.freeze({
    number,
    tier,
    kind,
    kindLabel: KIND_META[kind].label,
    kindIcon: KIND_META[kind].icon,
    spoken: SPOKEN[kind][tier],
    signature,
    prompts,
    answers,
    solution,
  });
  deckCache.set(number, deck);
  return deck;
}

/** True when every prompt has exactly one matching answer and the solution is a permutation. */
export function verifyDeck(deck) {
  if (!deck || deck.prompts?.length !== TILE_COUNT || deck.answers?.length !== TILE_COUNT) return false;
  if (deck.solution?.length !== TILE_COUNT || new Set(deck.solution).size !== TILE_COUNT) return false;
  if (deck.solution.some((s) => !Number.isInteger(s) || s < 0 || s >= TILE_COUNT)) return false;
  const keys = deck.answers.map((a) => a.key);
  if (new Set(keys).size !== TILE_COUNT) return false;
  if (new Set(deck.answers.map((a) => a.svg)).size !== TILE_COUNT) return false;
  for (let i = 0; i < TILE_COUNT; i += 1) {
    const p = deck.prompts[i];
    if (p.tile !== i + 1 || typeof p.svg !== 'string' || !p.svg.startsWith('<svg')) return false;
    const matches = deck.answers.filter((a) => a.key === p.expectKey);
    if (matches.length !== 1 || matches[0].slot !== deck.solution[i]) return false;
  }
  return true;
}

/**
 * Evaluate placements. `placements` maps tile number -> answer slot (or null).
 * Returns { correct: number[], wrong: number[], empty: number[], slotState: ('ok'|'bad'|'empty')[] }.
 */
export function evaluatePlacements(deck, placements) {
  const correct = [];
  const wrong = [];
  const empty = [];
  const slotState = new Array(TILE_COUNT).fill('empty');
  for (let t = 1; t <= TILE_COUNT; t += 1) {
    const slot = placements?.[t];
    if (slot === null || slot === undefined || slot < 0) {
      empty.push(t);
      continue;
    }
    if (deck.solution[t - 1] === slot) {
      correct.push(t);
      slotState[slot] = 'ok';
    } else {
      wrong.push(t);
      slotState[slot] = 'bad';
    }
  }
  return { correct, wrong, empty, slotState };
}

/** Deterministic Socratic hint for a tile (never reveals the answer slot). */
export function socraticHint(deck, tile) {
  const p = deck.prompts[clampTile(tile) - 1];
  return p ? p.hint : deck.spoken;
}

export function clampTile(t) {
  const v = Math.round(Number(t));
  if (!Number.isFinite(v)) return 1;
  return Math.max(1, Math.min(TILE_COUNT, v));
}
