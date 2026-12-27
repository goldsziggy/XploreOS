import { chooseVoice, fillTemplate, lineSpec, resolveGuideVisual, voiceEntry } from '/games/_sdk/guide-pack.js';
import { outputGain, speak } from '/games/_sdk/xploreos-sdk.js';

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

const guideCache = new Map();
const stages = new Set();
let stageLoop = 0;
let activeClip = null;
let poseName = 'idle';
let poseFlip = false;
let speechGen = 0;

function reducedMotion() {
  return document.body?.dataset?.reduceMotion === '1';
}

function loadImage(url) {
  return new Promise((resolve) => {
    if (!url) {
      resolve(null);
      return;
    }
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

export async function loadGuide(guideId, animation) {
  const id = guideId || 'tumble';
  const cached = guideCache.get(id);
  if (cached) {
    cached.visual = resolveGuideVisual(cached.pack, cached.atlas, cached.sheetOk, animation || poseName || 'idle');
    return cached;
  }
  const base = `/games/guides/${id}`;
  const pack = await fetch(`${base}/guide.json`).then((res) => res.json());
  let atlas = null;
  try {
    atlas = await fetch(`${base}/${pack.sprites?.atlas || 'atlas.json'}`).then((res) => (res.ok ? res.json() : null));
  } catch {
    atlas = null;
  }
  let voices = null;
  const manifestPath = pack.voices?.manifest;
  if (manifestPath) {
    try {
      const res = await fetch(`${base}/${manifestPath}`);
      voices = res.ok ? await res.json() : null;
    } catch {
      voices = null;
    }
  }
  const sheetUrl = pack.sprites?.sheet ? `${base}/${pack.sprites.sheet}` : '';
  const sheetImage = await loadImage(sheetUrl);
  const portraitUrl = `${base}/${pack.portrait || 'portrait.jpg'}`;
  const portraitImage = await loadImage(portraitUrl);
  const sheetOk = Boolean(sheetImage);
  const guide = {
    id,
    pack,
    atlas,
    voices,
    sheetOk,
    sheetImage,
    portraitImage,
    listenerName: '',
    placeLabel: '',
    visual: resolveGuideVisual(pack, atlas, sheetOk, animation || 'idle'),
    src: portraitUrl,
    base: base,
  };
  guideCache.set(id, guide);
  return guide;
}

export function setGuideListener(guide, name) {
  if (guide) guide.listenerName = name || '';
}

export function guidePose() {
  return { name: poseName, flip: poseFlip };
}

export function setGuidePose(name, flip) {
  poseName = name || 'idle';
  poseFlip = Boolean(flip);
  for (const el of stages) {
    if (!el.isConnected || el.dataset.lock === '1' || el.dataset.own === '1') continue;
    el.dataset.anim = poseName;
    el.dataset.flip = poseFlip ? '1' : '0';
    el._started = performance.now();
  }
}

export function guideStageHtml(guide, anim, size, flags) {
  if (!guide) return '';
  const px = Number(size) > 0 ? Number(size) : 112;
  const name = anim || poseName || 'idle';
  const own = flags?.own ? ' data-own="1"' : '';
  return `<div class="guide-stage" data-guide-stage data-guide-id="${esc(guide.id)}" data-anim="${esc(name)}" data-flip="0"${own} style="width:${px}px;height:${px}px" role="img" aria-label="${esc(guide.pack.name)} the ${esc(guide.pack.creature)}"></div>`;
}

export function guideHtml(guide, bucket, index, place) {
  if (!guide) return '';
  const spec = lineSpec(guide.pack, bucket, index || 0, place);
  const text = fillTemplate(spec.template, { name: guide.listenerName, place: guide.placeLabel });
  return `<div class="guide-row">
    ${guideStageHtml(guide, poseName, 112)}
    <div class="bubble" data-guide-line data-line-id="${esc(spec.id)}">${esc(text)}</div>
  </div>`;
}

function ensureCanvas(el) {
  let canvas = el.querySelector('canvas');
  if (!canvas) {
    canvas = document.createElement('canvas');
    el.appendChild(canvas);
  }
  const width = Math.max(1, el.clientWidth || 112);
  const height = Math.max(1, el.clientHeight || 112);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  return canvas;
}

let stagePaused = false;

function drawStage(el, now) {
  const guide = el._guide;
  if (!guide) return;
  const canvas = ensureCanvas(el);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const anim = el.dataset.anim || 'idle';
  const flip = el.dataset.flip === '1' ? '1' : '0';
  const visual = resolveGuideVisual(guide.pack, guide.atlas, guide.sheetOk, anim);
  let index = 0;
  if (visual.mode === 'sheet' && guide.sheetImage && visual.frames.length > 1 && !reducedMotion()) {
    const frameMs = 1000 / Math.max(1, visual.fps || 8);
    const elapsed = Math.max(0, now - (el._started || now));
    index = Math.floor(elapsed / frameMs);
    index = visual.loop === false ? Math.min(visual.frames.length - 1, index) : index % visual.frames.length;
  }
  const renderKey = `${visual.mode}:${anim}:${index}:${flip}:${canvas.width}x${canvas.height}`;
  if (el._lastRenderKey === renderKey) return;
  el._lastRenderKey = renderKey;

  ctx.imageSmoothingEnabled = true;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  if (flip === '1') {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }
  if (visual.mode === 'sheet' && guide.sheetImage) {
    const frame = visual.frames[index];
    const scale = Math.min(canvas.width / frame.w, canvas.height / frame.h);
    const dw = frame.w * scale;
    const dh = frame.h * scale;
    const feet = (visual.anchor?.y ?? 480 / 512) * dh;
    const dx = (canvas.width - dw) / 2;
    const dy = canvas.height - feet;
    const sw = frame.sw || frame.w;
    const sh = frame.sh || frame.h;
    if (frame.rotated) {
      ctx.translate(dx + dw / 2, dy + dh / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.drawImage(guide.sheetImage, frame.x, frame.y, sw, sh, -dh / 2, -dw / 2, dh, dw);
    } else {
      ctx.drawImage(guide.sheetImage, frame.x, frame.y, sw, sh, dx, dy, dw, dh);
    }
  } else if (guide.portraitImage) {
    const image = guide.portraitImage;
    const scale = Math.max(canvas.width / image.width, canvas.height / image.height);
    const dw = image.width * scale;
    const dh = image.height * scale;
    ctx.drawImage(image, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
  }
  ctx.restore();
}

function stopStageLoop() {
  if (!stageLoop) return;
  cancelAnimationFrame(stageLoop);
  stageLoop = 0;
}

function startStageLoop() {
  if (stageLoop || stagePaused || (typeof document !== 'undefined' && document.hidden) || stages.size === 0) {
    return;
  }
  const tick = (now) => {
    if (stagePaused || (typeof document !== 'undefined' && document.hidden)) {
      stageLoop = 0;
      return;
    }
    stageLoop = requestAnimationFrame(tick);
    for (const el of stages) {
      if (!el.isConnected) {
        stages.delete(el);
        continue;
      }
      drawStage(el, now);
    }
    if (stages.size === 0) {
      stopStageLoop();
    }
  };
  stageLoop = requestAnimationFrame(tick);
}

if (typeof window !== 'undefined') {
  window.addEventListener('xploreos:pause', (ev) => {
    stagePaused = Boolean(ev?.detail?.paused);
    if (stagePaused) {
      stopStageLoop();
    } else if (stages.size > 0) {
      startStageLoop();
    }
  });
}
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopStageLoop();
    } else if (!stagePaused && stages.size > 0) {
      startStageLoop();
    }
  });
}

export function bindGuideStages(root) {
  const scope = root || document;
  scope.querySelectorAll('[data-guide-stage]').forEach((el) => {
    const guide = guideCache.get(el.dataset.guideId);
    if (!guide) return;
    el._guide = guide;
    if (!el._started) el._started = performance.now();
    stages.add(el);
    drawStage(el, performance.now());
  });
  startStageLoop();
}

function stopClip() {
  if (!activeClip) return;
  activeClip.pause();
  activeClip.src = '';
  activeClip = null;
}

function playClip(url) {
  stopClip();
  const gain = outputGain();
  if (!(gain > 0)) return Promise.resolve(false);
  return new Promise((resolve) => {
    const audio = new Audio(url);
    activeClip = audio;
    audio.volume = gain;
    const finish = (ok) => {
      if (activeClip === audio) activeClip = null;
      resolve(ok);
    };
    audio.addEventListener('ended', () => finish(true));
    audio.addEventListener('error', () => finish(false));
    audio.play().then(() => {}, () => finish(false));
  });
}

export function cycleMs(guide, name) {
  if (reducedMotion()) return 0;
  const visual = resolveGuideVisual(guide?.pack, guide?.atlas, guide?.sheetOk, name);
  if (!visual.frames.length || !visual.fps) return reducedMotion() ? 0 : 600;
  return Math.round((visual.frames.length / visual.fps) * 1000);
}

/**
 * Speak one guide line. Recorded clips play when the words match the file.
 * Templated lines whose filled-in text differs, and missing files, use the
 * shell speech path. The stage holds `pose` until the sound finishes.
 */
export async function presentGuideLine(guide, options) {
  const opts = options || {};
  const text = String(opts.text || '');
  const pose = opts.pose || 'talk';
  const restore = opts.restore || 'idle';
  const gen = ++speechGen;
  if (!text || !(outputGain() > 0)) {
    if (!opts.holdPose) setGuidePose(restore, opts.flip);
    return;
  }
  setGuidePose(pose, opts.flip);
  const specId = opts.id || '';
  const entry = voiceEntry(guide?.voices, specId);
  const choice = chooseVoice(entry, text);
  if (choice.mode === 'clip' && guide?.base) {
    const file = String(choice.file).replace(/^\//, '');
    const url = file.startsWith('voices/') ? `${guide.base}/${file}` : `${guide.base}/voices/${file}`;
    const played = await playClip(url);
    if (!played && outputGain() > 0) await speak(text);
  } else {
    await speak(text);
  }
  if (gen !== speechGen || opts.holdPose) return;
  setGuidePose(restore, opts.flip);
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
