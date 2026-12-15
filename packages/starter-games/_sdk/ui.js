import { lineFor, resolveGuideVisual } from '/games/_sdk/guide-pack.js';

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

export function applyTheme(ctx) {
  const theme = ctx?.theme || 'explorers';
  document.body.dataset.theme = theme;
  document.body.dataset.reduceMotion = ctx?.reducedMotion ? '1' : '0';
  const tokens = ctx?.tokens;
  if (!tokens?.color) return;
  const root = document.documentElement;
  root.style.setProperty('--bg', tokens.color.bg);
  root.style.setProperty('--bg-accent', tokens.color.bgAccent);
  root.style.setProperty('--parchment', tokens.color.parchment);
  root.style.setProperty('--ink', tokens.color.ink);
  root.style.setProperty('--muted', tokens.color.inkMuted);
  root.style.setProperty('--gold', tokens.color.gold);
  root.style.setProperty('--gold-deep', tokens.color.goldDeep);
  root.style.setProperty('--good', tokens.color.accent);
  root.style.setProperty('--bad', tokens.color.danger);
  root.style.setProperty('--label', `${tokens.minLabelPx}px`);
  if (theme === 'little') root.style.setProperty('--key', '72px');
  if (theme === 'explorers') root.style.setProperty('--key', '58px');
  if (theme === 'adventurers') root.style.setProperty('--key', '48px');
}

const KEY_ROWS = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm', ',', '.'],
];

export function keyboardHtml(target, wrong) {
  const wanted = String(target || '').toLowerCase();
  const missed = String(wrong || '').toLowerCase();
  const rows = KEY_ROWS.map((row, index) => {
    const keys = row.map((key) => {
      const cls = ['key', key === wanted ? 'glow' : '', key === missed ? 'wrong' : ''].filter(Boolean).join(' ');
      const bump = key === 'f' || key === 'j' ? '<i class="bump"></i>' : '';
      return `<button type="button" class="${cls}" data-key="${key}" aria-label="${key}">${esc(key)}${bump}</button>`;
    }).join('');
    return `<div class="keyrow" style="margin-left:${index * 16}px">${keys}</div>`;
  }).join('');
  const spaceCls = wanted === ' ' ? 'key space glow' : 'key space';
  return `<div class="keyboard" aria-label="Standard US keyboard">
    ${rows}
    <div class="mods">
      <button type="button" class="key mod" data-key="control">control</button>
      <button type="button" class="key mod" data-key="option">option</button>
      <button type="button" class="key mod" data-key="meta">command</button>
      <button type="button" class="${spaceCls}" data-key=" ">space</button>
      <button type="button" class="key mod ${wanted === 'delete' ? 'glow' : ''}" data-key="delete">delete</button>
      <button type="button" class="key mod ${wanted === 'enter' ? 'glow' : ''}" data-key="enter">return</button>
    </div>
    <div class="mods">
      <button type="button" class="key mod" data-key="ArrowLeft" aria-label="Left arrow">←</button>
      <button type="button" class="key mod" data-key="ArrowDown" aria-label="Down arrow">↓</button>
      <button type="button" class="key mod" data-key="ArrowUp" aria-label="Up arrow">↑</button>
      <button type="button" class="key mod" data-key="ArrowRight" aria-label="Right arrow">→</button>
      <button type="button" class="key mod ${wanted === 'tab' ? 'glow' : ''}" data-key="Tab">tab</button>
    </div>
  </div>`;
}

export async function loadGuide(guideId, animation) {
  const id = guideId || 'tumble';
  const base = `/games/guides/${id}`;
  const pack = await fetch(`${base}/guide.json`).then((res) => res.json());
  let atlas = null;
  try {
    atlas = await fetch(`${base}/atlas.json`).then((res) => res.json());
  } catch {
    atlas = null;
  }
  const sheetOk = await new Promise((resolve) => {
    if (!atlas || !pack.sprites?.sheet) {
      resolve(false);
      return;
    }
    const image = new Image();
    image.onload = () => resolve(true);
    image.onerror = () => resolve(false);
    image.src = `${base}/${pack.sprites.sheet}`;
  });
  return {
    id,
    pack,
    atlas,
    sheetOk,
    visual: resolveGuideVisual(pack, atlas, sheetOk, animation || 'wave'),
    src: `${base}/${pack.portrait}`,
  };
}

export function guideHtml(guide, bucket, index, place) {
  if (!guide) return '';
  const placeLine = place && guide.pack.lines.places ? guide.pack.lines.places[place] : '';
  const text = placeLine || lineFor(guide.pack, bucket, index || 0);
  const spoken = guide.pack.themes;
  void spoken;
  return `<div class="guide-row">
    <img class="guide-portrait" src="${esc(guide.src)}" alt="${esc(guide.pack.name)} the ${esc(guide.pack.creature)}" />
    <div class="bubble" data-guide-line>${esc(text)}</div>
  </div>`;
}

export function shellHtml(title, chips, body) {
  return `<div class="frame">
    <header class="titlebar">
      <span class="lights" aria-hidden="true"><i></i><i></i><i></i></span>
      <h1>${esc(title)}</h1>
      <span class="chips">${chips}</span>
    </header>
    ${body}
  </div>`;
}

export function chips(ctx) {
  const coins = ctx?.coins ?? 0;
  const minutes = ctx?.minutesLeft ?? 0;
  return `<span class="chip"><span aria-hidden="true">●</span> ${coins}</span><span class="chip">${minutes} min left</span>`;
}

export function stars(count) {
  return '★★★'.split('').map((star, index) => (index < count ? '★' : '☆')).join('');
}
