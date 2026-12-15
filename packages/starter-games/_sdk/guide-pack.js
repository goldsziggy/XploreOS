export const GUIDE_IDS = ['tumble', 'wren', 'juniper', 'bramble', 'pebble'];

export const GUIDE_ANIMATIONS = ['idle', 'talk', 'wave', 'cheer', 'think', 'walk'];

export function countVoiceLines(lines) {
  let count = 0;
  const walk = (value) => {
    if (typeof value === 'string') {
      if (value.trim()) count += 1;
      return;
    }
    if (Array.isArray(value)) {
      value.forEach(walk);
      return;
    }
    if (value && typeof value === 'object') Object.values(value).forEach(walk);
  };
  walk(lines);
  return count;
}

/**
 * Pick a drawable pose. A missing sprite sheet, or an animation with no frames,
 * falls back to the static portrait. Named animations stay in the result so the
 * caller can swap in a sheet later without changing the game.
 */
export function resolveGuideVisual(pack, atlas, sheetOk, animation) {
  const name = GUIDE_ANIMATIONS.includes(animation) ? animation : 'idle';
  const anim = atlas && atlas.animations ? atlas.animations[name] : null;
  const frames = anim && Array.isArray(anim.frames) ? anim.frames.filter((frame) => frame && frame.w > 0 && frame.h > 0) : [];
  if (sheetOk && frames.length > 0) {
    return {
      mode: 'sheet',
      animation: name,
      fps: Number(anim.fps) > 0 ? Number(anim.fps) : 8,
      loop: anim.loop !== false,
      frames,
      image: pack && pack.sprites ? pack.sprites.sheet : 'sprites.png',
    };
  }
  return {
    mode: 'portrait',
    animation: name,
    fps: 0,
    loop: false,
    frames: [],
    image: pack && pack.portrait ? pack.portrait : 'portrait.jpg',
  };
}

export function lineFor(pack, bucket, index) {
  const lines = pack && pack.lines ? pack.lines : {};
  const list = Array.isArray(lines[bucket]) ? lines[bucket] : [];
  if (list.length === 0) return pack && pack.catchphrase ? pack.catchphrase : '';
  return list[Math.abs(index) % list.length];
}
