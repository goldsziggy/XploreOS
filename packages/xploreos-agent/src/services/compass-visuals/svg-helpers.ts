/**
 * Shared Daylight Ivory SVG palette, strict custom-SVG sanitizer, and
 * reading / literacy / clock / fraction / custom-art renderers for Compass visuals.
 */
import type { CompassVisualDirective } from './parser.js';

export const PALETTE = {
  IVORY: '#FAF7F0',
  CARD: '#F3EDE0',
  BORDER: '#DFD6BE',
  INK: '#18181B',
  MUTED: '#52525B',
  COBALT: '#1D4ED8',
  COBALT_SOFT: '#DCE9FE',
  CRIMSON: '#DC2626',
  CRIMSON_SOFT: '#FEE2E2',
  AMBER: '#D97706',
  AMBER_SOFT: '#FEF3C7',
  EMERALD: '#059669',
  EMERALD_SOFT: '#D1FAE5',
} as const;

const FORBIDDEN_SVG_TAGS = [
  'script', 'iframe', 'object', 'embed', 'foreignObject', 'applet', 'style',
  'link', 'meta', 'base', 'audio', 'video', 'canvas', 'animate', 'animateTransform',
  'animateMotion', 'set', 'handler', 'listener', 'use', 'image', 'feImage', 'a',
  'form', 'input', 'button', 'textarea',
];

const FALLBACK_STAR_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 180"><rect x="12" y="12" width="216" height="156" rx="18" fill="#FFFFFF" stroke="#18181B" stroke-width="3"/><polygon points="120,34 134,74 176,74 142,98 154,138 120,114 86,138 98,98 64,74 106,74" fill="#FEF3C7" stroke="#18181B" stroke-width="3" stroke-linejoin="round"/></svg>';

export function esc(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, Number.isFinite(n) ? n : lo));
}

export function sanitizeCompassSvg(rawMarkup: string): string {
  let out = String(rawMarkup ?? '')
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<!--[\s\S]*?-->/gi, '')
    .replace(/<!\[CDATA\[[\s\S]*?\]\]>/gi, '')
    .trim();

  const match = /<svg\b[\s\S]*?<\/svg>/i.exec(out);
  if (!match) return FALLBACK_STAR_SVG;
  out = match[0];

  let prev = '';
  for (let pass = 0; pass < 6 && out !== prev; pass += 1) {
    prev = out;
    for (const tag of FORBIDDEN_SVG_TAGS) {
      out = out
        .replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`, 'gi'), '')
        .replace(new RegExp(`<\\/?${tag}\\b[^>]*\\/?>`, 'gi'), '');
    }
  }

  out = out.replace(/<([a-zA-Z][a-zA-Z0-9:_-]*)([^>]*)>/g, (_m, tag: string, attrsRaw: string) => {
    let attrs = attrsRaw
      .replace(/\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/\s+(?:xlink:)?(?:href|src|action|formaction|poster)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    attrs = attrs.replace(
      /\s+([a-zA-Z_:][a-zA-Z0-9:._-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g,
      (full, name: string, dq?: string, sq?: string, uq?: string) => {
        const val = dq ?? sq ?? uq ?? '';
        if (tag.toLowerCase() === 'svg' && name.toLowerCase() === 'xmlns' && val.trim() === 'http://www.w3.org/2000/svg') {
          return ' xmlns="http://www.w3.org/2000/svg"';
        }
        if (/(?:javascript:|vbscript:|data:|https?:\/\/|\/\/|@import|expression\s*\()/i.test(val)) {
          return '';
        }
        return full;
      }
    );
    return `<${tag}${attrs}>`;
  });

  if (!/<svg\b[^>]*\bxmlns=/i.test(out)) {
    out = out.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  if (!/^<svg\b[\s\S]*<\/svg>$/i.test(out) || out.length > 48 * 1024) return FALLBACK_STAR_SVG;
  if (!/<(?:path|circle|ellipse|rect|polygon|polyline|line|g|text)\b/i.test(out)) return FALLBACK_STAR_SVG;
  return out;
}

export function wrapCardSvg(width: number, height: number, title: string, caption: string, inner: string): string {
  const { IVORY, CARD, BORDER, INK, MUTED, COBALT } = PALETTE;
  const safeTitle = esc(title.slice(0, 68));
  const safeCaption = esc(caption.slice(0, 110));
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect x="0" y="0" width="${width}" height="${height}" rx="16" fill="${IVORY}"/>`,
    `<rect x="8" y="8" width="${width - 16}" height="${height - 16}" rx="12" fill="${IVORY}" stroke="${BORDER}" stroke-width="2"/>`,
    `<rect x="8" y="8" width="${width - 16}" height="44" rx="12" fill="${CARD}"/>`,
    `<rect x="8" y="38" width="${width - 16}" height="14" fill="${CARD}"/>`,
    `<line x1="8" y1="52" x2="${width - 8}" y2="52" stroke="${BORDER}" stroke-width="1.5"/>`,
    `<circle cx="28" cy="30" r="7" fill="${COBALT}"/>`,
    `<text x="44" y="36" font-family="DejaVu Sans, Arial, sans-serif" font-size="18" font-weight="bold" fill="${INK}">${safeTitle}</text>`,
    inner,
    safeCaption
      ? `<text x="${width / 2}" y="${height - 20}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="13.5" font-weight="bold" fill="${MUTED}">${safeCaption}</text>`
      : '',
    '</svg>',
  ].join('\n');
}

export interface RenderedCompassVisual {
  svg: string;
  width: number;
  height: number;
  title: string;
  isArt: boolean;
}

export function renderLiteracyAndExtraVisualSvg(d: CompassVisualDirective, W = 720): RenderedCompassVisual {
  const { CARD, BORDER, INK, MUTED, COBALT, COBALT_SOFT, CRIMSON, CRIMSON_SOFT, AMBER, AMBER_SOFT, EMERALD, EMERALD_SOFT } = PALETTE;

  if (d.kind === 'syllable_word_sum') {
    const sums = (d.wordSums && d.wordSums.length > 0 ? d.wordSums : [{ parts: ['a', 'rach', 'nids'] }]).slice(0, 3);
    const H = 140 + sums.length * 76;
    const palette = [COBALT_SOFT, EMERALD_SOFT, AMBER_SOFT, CRIMSON_SOFT];
    const strokes = [COBALT, EMERALD, AMBER, CRIMSON];
    const parts: string[] = [];

    sums.forEach((ws, rowIdx) => {
      const ry = 82 + rowIdx * 76;
      const chunks = ws.parts.slice(0, 6);
      const widths = chunks.map((p) => Math.max(76, p.length * 16 + 34));
      const totalW = widths.reduce((acc, w) => acc + w, 0) + Math.max(0, chunks.length - 1) * 26;
      let cx = Math.round((W - totalW) / 2);

      chunks.forEach((chunk, idx) => {
        const bw = widths[idx];
        const fill = palette[idx % palette.length];
        const st = strokes[idx % strokes.length];
        parts.push(`<rect x="${cx}" y="${ry}" width="${bw}" height="42" rx="10" fill="${fill}" stroke="${st}" stroke-width="2.2"/>`);
        parts.push(`<text x="${cx + bw / 2}" y="${ry + 27}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="20" font-weight="bold" fill="${INK}">${esc(chunk)}</text>`);
        parts.push(`<circle cx="${cx + bw / 2}" cy="${ry + 56}" r="5" fill="${st}"/>`);
        cx += bw;
        if (idx < chunks.length - 1) {
          parts.push(`<text x="${cx + 13}" y="${ry + 27}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="20" font-weight="bold" fill="${MUTED}">·</text>`);
          cx += 26;
        }
      });
    });

    const title = d.title || 'Clap the Syllables';
    const caption = d.caption || 'Say each colored chunk slowly and clap on every dot!';
    return { svg: wrapCardSvg(W, H, title, caption, parts.join('\n')), width: W, height: H, title, isArt: false };
  }

  if (d.kind === 'elkonin_sound_boxes') {
    const words = (d.elkoninWords && d.elkoninWords.length > 0
      ? d.elkoninWords
      : [{ label: 'ship', boxCount: 3, filledSounds: ['sh', 'i', 'p'] }]).slice(0, 3);
    const H = 136 + words.length * 74;
    const parts: string[] = [];
    words.forEach((w, rIdx) => {
      const ry = 82 + rIdx * 72;
      const cnt = clamp(w.boxCount, 2, 8);
      const bw = 54;
      const totalW = cnt * bw + (cnt - 1) * 8;
      const sx = Math.round((W - totalW) / 2);
      const hearts = new Set(w.heartIndices ?? []);
      parts.push(`<text x="${sx - 16}" y="${ry + 28}" text-anchor="end" font-family="DejaVu Sans, Arial, sans-serif" font-size="16" font-weight="bold" fill="${INK}">${esc(w.label)}</text>`);
      for (let i = 0; i < cnt; i += 1) {
        const bx = sx + i * (bw + 8);
        const isHeart = hearts.has(i);
        parts.push(`<rect x="${bx}" y="${ry}" width="${bw}" height="44" rx="8" fill="${isHeart ? CRIMSON_SOFT : '#FFFFFF'}" stroke="${isHeart ? CRIMSON : INK}" stroke-width="2"/>`);
        const snd = w.filledSounds?.[i];
        if (snd) {
          parts.push(`<text x="${bx + bw / 2}" y="${ry + 29}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="18" font-weight="bold" fill="${isHeart ? CRIMSON : COBALT}">${esc(snd)}</text>`);
        }
      }
    });
    const title = d.title || 'Sound Boxes';
    const caption = d.caption || 'Tap one box for each sound you hear!';
    return { svg: wrapCardSvg(W, H, title, caption, parts.join('\n')), width: W, height: H, title, isArt: false };
  }

  if (d.kind === 'fraction_bars') {
    const bars = (d.bars && d.bars.length > 0 ? d.bars : [{ numerator: 1, denominator: 2, label: '1/2' }, { numerator: 2, denominator: 4, label: '2/4' }]).slice(0, 4);
    const H = 130 + bars.length * 46;
    const barX = 110;
    const barW = W - 150;
    const parts: string[] = [];
    bars.forEach((b, idx) => {
      const denom = clamp(Math.floor(b.denominator), 1, 12);
      const numer = clamp(Math.floor(b.numerator), 0, denom);
      const ry = 76 + idx * 46;
      parts.push(`<text x="48" y="${ry + 22}" font-family="DejaVu Sans, Arial, sans-serif" font-size="16" font-weight="bold" fill="${INK}">${esc(b.label || `${numer}/${denom}`)}</text>`);
      const sw = barW / denom;
      for (let s = 0; s < denom; s += 1) {
        parts.push(`<rect x="${barX + s * sw}" y="${ry}" width="${sw}" height="32" fill="${s < numer ? COBALT_SOFT : '#FFFFFF'}" stroke="${INK}" stroke-width="1.5"/>`);
      }
    });
    const title = d.title || 'Fraction Bars';
    const caption = d.caption || 'Compare the shaded pieces side by side!';
    return { svg: wrapCardSvg(W, H, title, caption, parts.join('\n')), width: W, height: H, title, isArt: false };
  }

  if (d.kind === 'analog_clock') {
    const H = 290;
    const cx = W / 2;
    const cy = 162;
    const r = 82;
    const hour = ((Math.floor(d.hour ?? 3) % 12) + 12) % 12;
    const minute = clamp(Math.floor(d.minute ?? 15), 0, 59);
    const parts: string[] = [
      `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#FFFFFF" stroke="${INK}" stroke-width="3"/>`,
    ];
    for (let i = 1; i <= 12; i += 1) {
      const ang = (Math.PI / 2) - (i * Math.PI) / 6;
      const tx = cx + Math.cos(ang) * (r * 0.78);
      const ty = cy - Math.sin(ang) * (r * 0.78) + 5;
      parts.push(`<text x="${tx}" y="${ty}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="15" font-weight="bold" fill="${INK}">${i}</text>`);
    }
    const minAng = (Math.PI / 2) - (minute / 60) * 2 * Math.PI;
    const hrAng = (Math.PI / 2) - ((hour + minute / 60) / 12) * 2 * Math.PI;
    parts.push(`<line x1="${cx}" y1="${cy}" x2="${cx + Math.cos(minAng) * (r * 0.68)}" y2="${cy - Math.sin(minAng) * (r * 0.68)}" stroke="${COBALT}" stroke-width="3.5" stroke-linecap="round"/>`);
    parts.push(`<line x1="${cx}" y1="${cy}" x2="${cx + Math.cos(hrAng) * (r * 0.45)}" y2="${cy - Math.sin(hrAng) * (r * 0.45)}" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>`);
    parts.push(`<circle cx="${cx}" cy="${cy}" r="5" fill="${INK}"/>`);
    const title = d.title || 'Clock Explorer';
    const caption = d.caption || 'Check the short hour hand first, then count by 5s to the blue minute hand!';
    return { svg: wrapCardSvg(W, H, title, caption, parts.join('\n')), width: W, height: H, title, isArt: false };
  }

  if (d.kind === 'balance_scale_equation') {
    const H = 250;
    const cx = W / 2;
    const left = esc(d.balanceLeft || '9 + 8');
    const right = esc(d.balanceRight || '10 + [ ? ]');
    const inner = [
      `<polygon points="${cx},158 ${cx - 28},202 ${cx + 28},202" fill="${CARD}" stroke="${INK}" stroke-width="2.4"/>`,
      `<line x1="${cx - 220}" y1="158" x2="${cx + 220}" y2="158" stroke="${INK}" stroke-width="4"/>`,
      `<circle cx="${cx}" cy="158" r="18" fill="${AMBER_SOFT}" stroke="${AMBER}" stroke-width="2.2"/>`,
      `<text x="${cx}" y="165" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="22" font-weight="bold" fill="${INK}">=</text>`,
      `<rect x="${cx - 250}" y="106" width="180" height="44" rx="10" fill="${COBALT_SOFT}" stroke="${COBALT}" stroke-width="2.2"/>`,
      `<text x="${cx - 160}" y="135" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="20" font-weight="bold" fill="${INK}">${left}</text>`,
      `<rect x="${cx + 70}" y="106" width="180" height="44" rx="10" fill="${EMERALD_SOFT}" stroke="${EMERALD}" stroke-width="2.2"/>`,
      `<text x="${cx + 160}" y="135" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="20" font-weight="bold" fill="${INK}">${right}</text>`,
    ].join('\n');
    const title = d.title || 'Balance Scale';
    const caption = d.caption || 'Both sides weigh the exact same — what number keeps the scale level?';
    return { svg: wrapCardSvg(W, H, title, caption, inner), width: W, height: H, title, isArt: false };
  }

  // `custom_svg` — sanitized vector drawing or coloring sheet!
  const safeInner = sanitizeCompassSvg(d.svgMarkup || '');
  const isColoring = d.style === 'coloring';
  const title = d.title || (isColoring ? 'Compass Coloring Sheet' : 'Compass Drawing');
  const caption = d.caption || (isColoring ? 'Saved to My Art — open in Paint or print to color!' : 'Saved to My Art!');
  const vbMatch = /viewBox\s*=\s*["']([^"']+)["']/i.exec(safeInner);
  const viewBox = vbMatch ? vbMatch[1] : '0 0 320 220';
  const innerContent = safeInner.replace(/^<svg\b[^>]*>/i, '').replace(/<\/svg>$/i, '');
  const H = 400;
  const framed = [
    `<rect x="32" y="66" width="${W - 64}" height="284" rx="12" fill="#FFFFFF" stroke="${BORDER}" stroke-width="1.8"/>`,
    `<svg x="48" y="76" width="${W - 96}" height="264" viewBox="${esc(viewBox)}" preserveAspectRatio="xMidYMid meet">`,
    innerContent,
    '</svg>',
  ].join('\n');
  return { svg: wrapCardSvg(W, H, title, caption, framed), width: W, height: H, title, isArt: true };
}
