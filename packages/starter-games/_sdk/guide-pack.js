export const GUIDE_IDS = ['tumble', 'wren', 'juniper', 'bramble', 'pebble'];

export const GUIDE_ANIMATIONS = ['idle', 'talk', 'wave', 'cheer', 'think', 'walk'];

const SOURCE_CELL = 512;
const FEET_Y = 480;

export function countVoiceLines(lines) {
  return voiceLineIds(lines).length;
}

export function voiceLineIds(lines) {
  const ids = [];
  if (!lines || typeof lines !== 'object') return ids;
  for (const [bucket, value] of Object.entries(lines)) {
    if (Array.isArray(value)) {
      value.forEach((text, index) => {
        if (typeof text === 'string' && text.trim()) {
          ids.push({ id: `${bucket}-${pad(index)}`, bucket, index, template: text });
        }
      });
      continue;
    }
    if (bucket === 'places' && value && typeof value === 'object') {
      for (const [key, text] of Object.entries(value)) {
        if (typeof text === 'string' && text.trim()) ids.push({ id: `places-${key}`, bucket, key, template: text });
      }
      continue;
    }
    if (bucket === 'subjects' && value && typeof value === 'object') {
      for (const [subject, list] of Object.entries(value)) {
        if (!Array.isArray(list)) continue;
        list.forEach((text, index) => {
          if (typeof text === 'string' && text.trim()) {
            ids.push({ id: `subjects-${subject}-${pad(index)}`, bucket, subject, index, template: text });
          }
        });
      }
    }
  }
  return ids;
}

export function fillTemplate(text, vars) {
  return String(text ?? '').replace(/\{(name|place|note)\}/g, (token, key) => {
    const value = vars && vars[key] != null ? String(vars[key]).trim() : '';
    return value || token;
  });
}

/**
 * Play the recorded clip unless this line was filled in with different words
 * than the clip speaks. greet-00 and comingSoon-00 are recorded as generic
 * lines ("Hi there", "That place"). An unsubstituted template still plays
 * that generic clip. A missing file uses speech synthesis.
 */
export function chooseVoice(entry, renderedText) {
  const rendered = String(renderedText ?? '');
  if (!entry || !entry.file) return { mode: 'tts', reason: 'missing' };
  const template = typeof entry.template === 'string' ? entry.template : rendered;
  const spoken = typeof entry.spoken === 'string' ? entry.spoken : template;
  const hasSlot = /\{(name|place|note)\}/.test(template);
  if (!hasSlot || rendered === template || rendered === spoken) {
    return { mode: 'clip', file: entry.file, duration: Number(entry.duration) || 0 };
  }
  return { mode: 'tts', reason: 'substituted' };
}

export function voiceEntry(manifest, id) {
  if (!manifest || !id) return null;
  const table = manifest.lines && typeof manifest.lines === 'object' && !Array.isArray(manifest.lines) ? manifest.lines : manifest;
  const entry = table[id];
  if (!entry) return null;
  if (typeof entry === 'string') return { file: entry, template: '', spoken: '', duration: 0 };
  const template = typeof entry.template === 'string' ? entry.template : (typeof entry.text === 'string' ? entry.text : '');
  const spoken = typeof entry.spoken === 'string' ? entry.spoken : (typeof entry.text === 'string' ? entry.text : template);
  return {
    file: entry.file,
    template,
    spoken,
    duration: Number(entry.duration ?? entry.duration_s) || 0,
  };
}

function pad(index) {
  return String(Math.max(0, index | 0)).padStart(2, '0');
}

function rectOf(frame, hash) {
  if (!frame) return null;
  if (typeof frame === 'string') {
    const record = hash ? hash[frame] : null;
    if (!record) return null;
    const box = record.frame || record;
    const rotated = Boolean(record.rotated);
    const sw = Number(box.w);
    const sh = Number(box.h);
    const w = Number(rotated ? box.h : box.w);
    const h = Number(rotated ? box.w : box.h);
    if (!(w > 0) || !(h > 0)) return null;
    return { x: Number(box.x) || 0, y: Number(box.y) || 0, w, h, sw, sh, rotated, name: frame };
  }
  if (typeof frame === 'object') {
    const box = frame.frame || frame;
    const w = Number(box.w);
    const h = Number(box.h);
    if (!(w > 0) || !(h > 0)) return null;
    return { x: Number(box.x) || 0, y: Number(box.y) || 0, w, h, sw: w, sh: h, rotated: Boolean(frame.rotated), name: '' };
  }
  return null;
}

function fraction(value, cell, sourceFallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  if (n > 0 && n <= 1) return n;
  const denom = n > cell && sourceFallback ? sourceFallback : cell || sourceFallback || SOURCE_CELL;
  return denom > 0 ? n / denom : null;
}

export function normalizeAtlas(atlas) {
  const empty = { image: '', animations: {}, anchor: { x: 0.5, y: FEET_Y / SOURCE_CELL }, size: null };
  if (!atlas || typeof atlas !== 'object') return empty;
  const hash = atlas.frames && !Array.isArray(atlas.frames) && typeof atlas.frames === 'object' ? atlas.frames : null;
  const animations = {};
  for (const [name, anim] of Object.entries(atlas.animations || {})) {
    const frames = [];
    for (const frame of anim && Array.isArray(anim.frames) ? anim.frames : []) {
      const rect = rectOf(frame, hash);
      if (rect) frames.push(rect);
    }
    animations[name] = {
      fps: Number(anim && anim.fps) > 0 ? Number(anim.fps) : 8,
      loop: !anim || anim.loop !== false,
      frames,
    };
  }
  const sample = Object.values(animations).find((anim) => anim.frames.length > 0)?.frames[0];
  const cellW = sample ? sample.w : SOURCE_CELL;
  const cellH = sample ? sample.h : SOURCE_CELL;
  const meta = atlas.meta || {};
  const anchor = meta.anchor || {};
  const x = fraction(anchor.x, cellW, SOURCE_CELL);
  const y = fraction(anchor.y, cellH, SOURCE_CELL);
  return {
    image: (meta.image || atlas.image || ''),
    animations,
    anchor: {
      x: x == null ? 0.5 : Math.min(1, Math.max(0, x)),
      y: y == null ? FEET_Y / SOURCE_CELL : Math.min(1, Math.max(0, y)),
    },
    size: meta.size && meta.size.w > 0 && meta.size.h > 0 ? { w: Number(meta.size.w), h: Number(meta.size.h) } : null,
  };
}

/** Names in a TexturePacker hash that the animation list cannot resolve, or rects outside the sheet. */
export function atlasFrameProblems(atlas) {
  const problems = [];
  if (!atlas || typeof atlas !== 'object') return ['atlas missing'];
  const hash = atlas.frames && !Array.isArray(atlas.frames) && typeof atlas.frames === 'object' ? atlas.frames : null;
  const size = atlas.meta && atlas.meta.size ? atlas.meta.size : null;
  for (const name of GUIDE_ANIMATIONS) {
    const anim = atlas.animations ? atlas.animations[name] : null;
    if (!anim || !Array.isArray(anim.frames) || anim.frames.length < 1) {
      problems.push(`${name} missing`);
      continue;
    }
    anim.frames.forEach((frame, index) => {
      if (typeof frame === 'string') {
        if (!hash || !hash[frame]) {
          problems.push(`${name}[${index}] missing ${frame}`);
          return;
        }
        const box = hash[frame].frame || hash[frame];
        if (!(box.w > 0) || !(box.h > 0)) problems.push(`${name}[${index}] empty ${frame}`);
        if (size && (box.x < 0 || box.y < 0 || box.x + box.w > size.w + 0.01 || box.y + box.h > size.h + 0.01)) {
          problems.push(`${name}[${index}] outside sheet`);
        }
        return;
      }
      if (!frame || !(frame.w > 0) || !(frame.h > 0)) problems.push(`${name}[${index}] bad rect`);
    });
  }
  return problems;
}

/**
 * Pick a drawable pose. A missing sprite sheet, or an animation with no frames,
 * falls back to the static portrait. Named animations stay in the result so the
 * caller can swap in a sheet later without changing the game.
 */
export function resolveGuideVisual(pack, atlas, sheetOk, animation) {
  const name = GUIDE_ANIMATIONS.includes(animation) ? animation : 'idle';
  const normal = normalizeAtlas(atlas);
  const anim = normal.animations[name];
  const frames = anim ? anim.frames : [];
  if (sheetOk && frames.length > 0) {
    return {
      mode: 'sheet',
      animation: name,
      fps: anim.fps,
      loop: anim.loop,
      frames,
      anchor: normal.anchor,
      image: pack && pack.sprites ? pack.sprites.sheet : 'sheet.png',
    };
  }
  return {
    mode: 'portrait',
    animation: name,
    fps: 0,
    loop: false,
    frames: [],
    anchor: normal.anchor,
    image: pack && pack.portrait ? pack.portrait : 'portrait.jpg',
  };
}

export function lineFor(pack, bucket, index) {
  const lines = pack && pack.lines ? pack.lines : {};
  const list = Array.isArray(lines[bucket]) ? lines[bucket] : [];
  if (list.length === 0) return pack && pack.catchphrase ? pack.catchphrase : '';
  return list[Math.abs(index) % list.length];
}

export function lineSpec(pack, bucket, index, placeKey) {
  const lines = pack && pack.lines ? pack.lines : {};
  if (placeKey && lines.places && typeof lines.places[placeKey] === 'string') {
    return { id: `places-${placeKey}`, bucket: 'places', template: lines.places[placeKey] };
  }
  if (bucket === 'subjects' && lines.subjects && typeof lines.subjects === 'object') {
    const subjects = Object.keys(lines.subjects);
    const subject = subjects[Math.abs(index || 0) % Math.max(1, subjects.length)] || '';
    const list = Array.isArray(lines.subjects[subject]) ? lines.subjects[subject] : [];
    const text = list.length ? list[Math.abs(index || 0) % list.length] : lineFor(pack, bucket, index);
    const at = list.length ? Math.abs(index || 0) % list.length : 0;
    return { id: subject ? `subjects-${subject}-${pad(at)}` : '', bucket: 'subjects', template: text };
  }
  const list = Array.isArray(lines[bucket]) ? lines[bucket] : [];
  if (list.length === 0) return { id: '', bucket, template: lineFor(pack, bucket, index) };
  const at = Math.abs(index || 0) % list.length;
  return { id: `${bucket}-${pad(at)}`, bucket, template: list[at] };
}
