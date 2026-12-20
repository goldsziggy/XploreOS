/**
 * Custard Pie Patrol! — Pure Procedural Wave & Modifier Director (v0.5)
 * Zero DOM / browser globals: directly importable by Node.js tests and browser UI.
 */

import { createRng } from '../_sdk/procedural-director.js';

export const ARENA_W = 800;
export const ARENA_H = 440;
export const PADDLE_Y = 376;
export const BASKET_X = 716;
export const BASKET_Y = 236;

const WAVE_NAMES = {
  core: [
    'Vanilla Breeze',
    'Sunny Custard Toss',
    'Bouncy Bakery Warmup',
    'Whipped Cream Waltz',
    'Berry Tart Drift',
    'Giggle Pie Parade',
  ],
  medium: [
    'Crosswind Juggle',
    'Golden Glaze Rush',
    'Gusty Kitchen Chaos',
    'Double-Arc Diner',
    'Zephyr Pie Express',
    'Caramel Whirlwind',
  ],
  hard: [
    'Anvil Storm Split',
    'Supersonic Soufflé',
    'Twin-Crust Tempest',
    'Turbo Combo Gauntlet',
    'Iron Skillet Blitz',
    'Hyper Custard Cyclone',
  ],
};

function resolveRng(rng, roundNumber) {
  if (rng && typeof rng.int === 'function' && typeof rng.pick === 'function') return rng;
  return createRng(`piepatrol-fallback:${roundNumber ?? 1}:${Date.now()}`);
}

/**
 * Simulates a spawned item's initial trajectory under gravity + wind until reaching PADDLE_Y.
 * Returns { frames, landX } or null if out of bounds.
 */
export function simulateFirstDrop(spawn, gravity, windForce) {
  let x = spawn.x;
  let y = spawn.y;
  let vx = spawn.vx;
  let vy = spawn.vy;
  const g = spawn.kind === 'anvil' ? gravity * 1.38 : gravity;
  const wf = spawn.kind === 'anvil' ? windForce * 0.25 : windForce;

  for (let f = 1; f <= 320; f += 1) {
    vx += wf;
    vy += g;
    x += vx;
    y += vy;
    if (y >= PADDLE_Y) {
      return { frames: f, landX: x };
    }
  }
  return null;
}

function makeReachableSpawn(rng, { delayFrames, kind, multiplier, gravity, windForce, tier }) {
  const isHazard = kind === 'bug' || kind === 'anvil';
  const y = rng.int(16, 48);
  const vy = kind === 'anvil' ? rng.int(0, 12) / 10 : -rng.int(6, 22) / 10;

  // Pick a guaranteed catchable landing X on the left/center arena so the first bounce heads toward the right basket!
  const targetLandX = isHazard
    ? rng.int(90, ARENA_W - 190)
    : rng.int(110, ARENA_W - 250);

  // Estimate frames to reach PADDLE_Y: solve 0.5*g*t^2 + vy*t + (y - PADDLE_Y) = 0
  const g = kind === 'anvil' ? gravity * 1.38 : gravity;
  const wf = kind === 'anvil' ? windForce * 0.25 : windForce;
  const dy = PADDLE_Y - y;
  const disc = vy * vy + 2 * g * dy;
  const estT = Math.max(28, (-vy + Math.sqrt(Math.max(1, disc))) / g);

  const startX = isHazard
    ? targetLandX - rng.int(-30, 30)
    : rng.int(42, Math.min(340, Math.max(60, targetLandX - 50)));

  // Solve x(t) = startX + vx*t + 0.5*wf*t^2 = targetLandX
  const rawVx = (targetLandX - startX - 0.5 * wf * estT * estT) / estT;
  const vx = Number(Math.max(0.4, Math.min(tier === 'hard' ? 4.4 : 3.4, rawVx)).toFixed(3));

  const emojiMap = {
    pie: '🥧',
    golden2: '🥇',
    golden3: '👑',
    split: '🎂',
    bug: '🪲',
    anvil: '⚓',
  };

  return {
    delayFrames,
    x: Math.round(startX),
    y,
    vx,
    vy: Number(vy.toFixed(2)),
    kind,
    emoji: emojiMap[kind] || '🥧',
    multiplier: multiplier || 1,
    isHazard,
    splitsOnApex: kind === 'split',
    targetBounces: tier === 'hard' && !isHazard ? 2 : 1,
  };
}

export function generateRound(opts = {}) {
  const tier = opts.tier === 'medium' || opts.tier === 'hard' ? opts.tier : 'core';
  const mastery = Number.isFinite(opts.mastery) ? Math.max(0, Math.min(1, opts.mastery)) : 0.25;
  const roundNumber = Math.max(1, Number(opts.roundNumber) || 1);
  const rng = resolveRng(opts.rng, roundNumber);

  const waveName = rng.pick(WAVE_NAMES[tier]);

  let paddleWidth;
  let gravity;
  let windForce;
  let bounceVy;
  let spawnCount;
  let baseSpacing;

  if (tier === 'core') {
    paddleWidth = Math.round(178 - mastery * 14);
    gravity = Number((0.135 + mastery * 0.02).toFixed(3));
    windForce = 0;
    bounceVy = -9.1;
    spawnCount = rng.int(5, 7);
    baseSpacing = rng.int(84, 108);
  } else if (tier === 'medium') {
    paddleWidth = Math.round(146 - mastery * 14);
    gravity = Number((0.155 + mastery * 0.025).toFixed(3));
    const windSign = rng.chance(0.5) ? 1 : -1;
    const windMag = rng.int(12, 34) / 1000;
    windForce = Number((windSign * windMag).toFixed(4));
    bounceVy = -9.6;
    spawnCount = rng.int(7, 10);
    baseSpacing = rng.int(58, 78);
  } else {
    paddleWidth = Math.round(124 - mastery * 14);
    gravity = Number((0.175 + mastery * 0.03).toFixed(3));
    const windSign = rng.chance(0.5) ? 1 : -1;
    const windMag = rng.int(18, 44) / 1000;
    windForce = Number((windSign * windMag).toFixed(4));
    bounceVy = -10.2;
    spawnCount = rng.int(9, 13);
    baseSpacing = rng.int(44, 62);
  }

  // Construct typed item list guaranteeing tier modifiers are genuinely present
  const kinds = [];
  if (tier === 'core') {
    for (let i = 0; i < spawnCount; i += 1) {
      if (i === Math.floor(spawnCount / 2) && rng.chance(0.65)) kinds.push({ kind: 'golden2', mult: 2 });
      else if (i > 1 && rng.chance(0.18)) kinds.push({ kind: 'bug', mult: 0 });
      else kinds.push({ kind: 'pie', mult: 1 });
    }
    if (!kinds.some((k) => k.kind === 'pie')) kinds[0] = { kind: 'pie', mult: 1 };
  } else if (tier === 'medium') {
    // Guarantee at least one golden multiplier pie & multi-arc cadence
    kinds.push({ kind: 'pie', mult: 1 });
    kinds.push({ kind: rng.chance(0.55) ? 'golden2' : 'golden3', mult: rng.chance(0.55) ? 2 : 3 });
    for (let i = 2; i < spawnCount; i += 1) {
      const r = rng.next();
      if (r < 0.22) kinds.push({ kind: 'bug', mult: 0 });
      else if (r < 0.42) kinds.push({ kind: r < 0.32 ? 'golden2' : 'golden3', mult: r < 0.32 ? 2 : 3 });
      else kinds.push({ kind: 'pie', mult: 1 });
    }
  } else {
    // Extended Hard: guarantee split-trajectory pie, decoy anvil, and golden multiplier
    kinds.push({ kind: 'split', mult: 2 });
    kinds.push({ kind: 'anvil', mult: 0 });
    kinds.push({ kind: 'golden3', mult: 3 });
    for (let i = 3; i < spawnCount; i += 1) {
      const r = rng.next();
      if (r < 0.24) kinds.push({ kind: 'anvil', mult: 0 });
      else if (r < 0.36) kinds.push({ kind: 'bug', mult: 0 });
      else if (r < 0.6) kinds.push({ kind: 'split', mult: 2 });
      else if (r < 0.78) kinds.push({ kind: 'golden3', mult: 3 });
      else kinds.push({ kind: 'pie', mult: 1 });
    }
  }

  const orderedKinds = rng.shuffle(kinds);
  let cursor = 18;
  const spawns = orderedKinds.map((entry, idx) => {
    const jitter = idx === 0 ? 0 : rng.int(-8, 14);
    const delayFrames = idx === 0 ? 18 : Math.max(cursor + 28, cursor + baseSpacing + jitter);
    cursor = delayFrames;
    return makeReachableSpawn(rng, {
      delayFrames,
      kind: entry.kind,
      multiplier: entry.mult,
      gravity,
      windForce,
      tier,
    });
  });

  const catchableCount = spawns.filter((s) => !s.isHazard).length;
  const goalDeliveries = Math.max(2, Math.ceil(catchableCount * 0.6));

  const windKnots = Math.round(Math.abs(windForce) * 1000);
  const windLabel =
    windKnots === 0
      ? 'Calm (0 kt)'
      : `${windForce > 0 ? 'East Gust →' : '← West Gust'} (${windKnots} kt)`;

  const spawnCode = spawns.map((s) => `${s.kind[0]}${s.x}@${s.delayFrames}`).join('.');
  const signature = `${tier}:w${Math.round(windForce * 1000)}:p${paddleWidth}:${spawnCode}`;

  return {
    tier,
    waveName,
    signature,
    paddleWidth,
    gravity,
    windForce,
    windLabel,
    windShiftInterval: tier === 'core' ? 0 : tier === 'medium' ? 320 : 210,
    bounceVy,
    goalDeliveries,
    spawns,
  };
}

export function verifyRound(round) {
  if (!round || typeof round !== 'object') return false;
  if (typeof round.signature !== 'string' || round.signature.length < 8) return false;
  if (!Array.isArray(round.spawns) || round.spawns.length < 4) return false;
  if (!Number.isFinite(round.gravity) || round.gravity <= 0.05 || round.gravity > 0.35) return false;
  if (!Number.isFinite(round.paddleWidth) || round.paddleWidth < 100 || round.paddleWidth > 210) return false;
  if (!Number.isFinite(round.windForce) || Math.abs(round.windForce) > 0.08) return false;

  if (round.tier === 'core') {
    if (round.paddleWidth < 160 || round.windForce !== 0) return false;
    if (round.spawns.some((s) => s.kind === 'anvil' || s.kind === 'split')) return false;
  } else if (round.tier === 'medium') {
    if (round.paddleWidth < 126 || Math.abs(round.windForce) < 0.01) return false;
    if (!round.spawns.some((s) => s.multiplier >= 2)) return false;
  } else if (round.tier === 'hard') {
    if (!round.spawns.some((s) => s.kind === 'anvil')) return false;
    if (!round.spawns.some((s) => s.kind === 'split')) return false;
  } else {
    return false;
  }

  let catchable = 0;
  let lastDelay = -1;
  for (const sp of round.spawns) {
    if (!sp || !Number.isFinite(sp.delayFrames) || sp.delayFrames < lastDelay) return false;
    lastDelay = sp.delayFrames;
    const sim = simulateFirstDrop(sp, round.gravity, round.windForce);
    if (!sim || sim.frames < 18) return false;
    if (!sp.isHazard) {
      catchable += 1;
      // Constructive catchability check: every pie lands comfortably inside reachable arena!
      if (sim.landX < 30 || sim.landX > ARENA_W - 110) return false;
    }
  }

  return catchable >= 3 && round.goalDeliveries >= 2 && round.goalDeliveries <= catchable;
}
