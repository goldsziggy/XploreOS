/**
 * Keyboard Meadow — Pure Procedural Adaptive Typing & Mac Key Dojo Generator (v0.5)
 * Dynamically weights letter drills, words, phrases, and sentences toward `weakKeys`.
 * Zero DOM / browser globals: directly importable by Node.js tests and browser UI.
 */

import { createRng } from '../_sdk/procedural-director.js';

const CORE_KEYS = ['a', 's', 'd', 'f', 'j', 'k', 'l', 'e', 'i', 'o', 't', 'n', 'r', 'p', 'm'];
const MEDIUM_KEYS = ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p', 'a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'z', 'x', 'c', 'v', 'b', 'n', 'm'];
const HARD_KEYS = [...MEDIUM_KEYS, ',', '.'];

const CORE_WORDS = [
  'cat', 'sun', 'pig', 'hop', 'red', 'bus', 'log', 'jam', 'fox', 'web',
  'map', 'hat', 'bed', 'dog', 'cup', 'bug', 'rug', 'fan', 'pan', 'van',
  'net', 'pet', 'jet', 'wet', 'fin', 'pin', 'win', 'zip', 'dip', 'lip',
  'pot', 'dot', 'hot', 'box', 'top', 'mop', 'pop', 'nut', 'hut', 'cub',
  'tub', 'mud', 'bud', 'gem', 'hen', 'pen', 'ten', 'den', 'tag', 'bag',
  'wag', 'ram', 'ham', 'bat', 'mat', 'rat', 'cap', 'tap', 'nap', 'kit',
  'sit', 'fit', 'mix', 'fix', 'six', 'rod', 'pod', 'nod', 'job', 'cob',
  'run', 'fun', 'bun', 'gum', 'hum', 'sum', 'pup', 'sub', 'leg', 'peg',
];

const ADJECTIVES = [
  'swift', 'bright', 'warm', 'green', 'calm', 'brave', 'happy', 'clever',
  'fuzzy', 'golden', 'quiet', 'sunny', 'quick', 'gentle', 'sparkly', 'cozy',
  'bouncy', 'jolly', 'crisp', 'misty', 'rusty', 'velvet', 'zippy', 'plucky',
];

const NOUNS = [
  'frog', 'ship', 'kite', 'fox', 'owl', 'bear', 'duck', 'whale',
  'train', 'wagon', 'clock', 'cloud', 'acorn', 'river', 'planet', 'garden',
  'lantern', 'compass', 'badger', 'rabbit', 'turtle', 'robot', 'castle', 'meadow',
];

const VERBS = [
  'jumps', 'glides', 'zooms', 'sails', 'hops', 'climbs', 'sketches', 'builds',
  'watches', 'gathers', 'paints', 'explores', 'guides', 'carries', 'follows', 'lights',
];

const PLACES = [
  'over mossy logs',
  'past sunny hills',
  'near quiet creeks',
  'by wooden bridges',
  'across tall grass',
  'along winding trails',
  'under starry skies',
  'into cozy barns',
  'around shiny gears',
  'toward silver pines',
  'above drifting clouds',
  'beside bright lanterns',
];

export const MAC_DOJO_DRILLS = [
  {
    id: 'line-start',
    action: 'line-start',
    shortcut: '⌘ + ←',
    label: 'Jump to Line Start',
    prompt: 'Press Command + Left Arrow (⌘ + ←) to zip the cursor to the start of the line!',
    initialText: 'Tumble carries the glowing lantern',
    initialStart: 34,
    initialEnd: 34,
    expectedCaret: 0,
    tiers: ['core', 'medium', 'hard'],
  },
  {
    id: 'line-end',
    action: 'line-end',
    shortcut: '⌘ + →',
    label: 'Jump to Line End',
    prompt: 'Press Command + Right Arrow (⌘ + →) to zip the cursor to the end of the line!',
    initialText: 'Wren sketches a valley trail map',
    initialStart: 0,
    initialEnd: 0,
    expectedCaret: 32,
    tiers: ['core', 'medium', 'hard'],
  },
  {
    id: 'word-left',
    action: 'word-left',
    shortcut: '⌥ + ←',
    label: 'Hop Left One Word',
    prompt: 'Press Option + Left Arrow (⌥ + ←) to hop backward across one whole word!',
    initialText: 'Juniper climbs the tall oak',
    initialStart: 27,
    initialEnd: 27,
    expectedCaret: 24,
    tiers: ['core', 'medium', 'hard'],
  },
  {
    id: 'word-right',
    action: 'word-right',
    shortcut: '⌥ + →',
    label: 'Hop Right One Word',
    prompt: 'Press Option + Right Arrow (⌥ + →) to hop forward across one whole word!',
    initialText: 'Pebble sails past sunny reeds',
    initialStart: 0,
    initialEnd: 0,
    expectedCaret: 6,
    tiers: ['core', 'medium', 'hard'],
  },
  {
    id: 'delete-line-start',
    action: 'delete-line-start',
    shortcut: '⌘ + Delete',
    label: 'Clear to Line Start',
    prompt: 'Cursor is right after "OOPS ". Press Command + Delete (⌘ + ⌫) to wipe back to line start!',
    initialText: 'OOPS Bright stars shine tonight.',
    initialStart: 5,
    initialEnd: 5,
    expectedText: 'Bright stars shine tonight.',
    tiers: ['medium', 'hard'],
  },
  {
    id: 'copy',
    action: 'copy',
    shortcut: '⌘ + C',
    label: 'Copy Selected Word',
    prompt: '"meadow" is highlighted! Press Command + C (⌘ + C) to copy it!',
    initialText: 'Greenhollow meadow trail',
    initialStart: 12,
    initialEnd: 18,
    expectedCopy: 'meadow',
    tiers: ['core', 'medium', 'hard'],
  },
  {
    id: 'paste',
    action: 'paste',
    shortcut: '⌘ + V',
    label: 'Paste Copied Word',
    prompt: 'Now press Command + V (⌘ + V) to paste "meadow" at the end of the line!',
    initialText: 'Walk into the ',
    initialStart: 14,
    initialEnd: 14,
    seedClipboard: 'meadow',
    expectedContains: 'meadow',
    tiers: ['core', 'medium', 'hard'],
  },
  {
    id: 'undo',
    action: 'undo',
    shortcut: '⌘ + Z',
    label: 'Undo Mistake',
    prompt: 'Oops, someone typed extra letters! Press Command + Z (⌘ + Z) to undo!',
    initialText: 'Bramble baked warm breadZZZZ',
    undoTargetText: 'Bramble baked warm bread',
    initialStart: 28,
    initialEnd: 28,
    expectedText: 'Bramble baked warm bread',
    tiers: ['core', 'medium', 'hard'],
  },
  {
    id: 'save',
    action: 'save',
    shortcut: '⌘ + S',
    label: 'Save Story Draft',
    prompt: 'Press Command + S (⌘ + S) to safely save your explorer journal!',
    initialText: 'My Greenhollow field log is complete!',
    initialStart: 37,
    initialEnd: 37,
    tiers: ['core', 'medium', 'hard'],
  },
];

function resolveRng(rng, roundNumber) {
  if (rng && typeof rng.int === 'function' && typeof rng.pick === 'function') return rng;
  return createRng(`km-fallback:${roundNumber ?? 1}:${Date.now()}`);
}

/**
 * Normalizes `weakKeys` from either an Array<string> or Record<string, number> (lower accuracy = higher weight).
 */
export function normalizeWeakKeyWeights(weakKeys) {
  const weights = new Map();
  if (Array.isArray(weakKeys)) {
    for (const k of weakKeys) {
      const ch = String(k || '').toLowerCase();
      if (ch.length === 1) weights.set(ch, 3);
    }
  } else if (weakKeys && typeof weakKeys === 'object') {
    for (const [k, acc] of Object.entries(weakKeys)) {
      const ch = String(k || '').toLowerCase();
      const num = Number(acc);
      if (ch.length === 1 && Number.isFinite(num) && num < 0.92) {
        weights.set(ch, Math.max(1.5, Math.min(5, (1 - num) * 6)));
      }
    }
  }
  return weights;
}

function scoreTextForWeakKeys(text, weakMap) {
  if (weakMap.size === 0) return 1;
  let score = 1;
  for (const ch of text.toLowerCase()) {
    if (weakMap.has(ch)) score += weakMap.get(ch);
  }
  return score;
}

function weightedPickUnique(rng, candidates, weakMap, count) {
  const pool = [...new Set(candidates)];
  const chosen = [];
  while (chosen.length < count && pool.length > 0) {
    let totalW = 0;
    const weights = pool.map((item) => {
      const w = scoreTextForWeakKeys(item, weakMap);
      totalW += w;
      return w;
    });
    let r = rng.next() * totalW;
    let pickIdx = 0;
    for (let i = 0; i < weights.length; i += 1) {
      r -= weights[i];
      if (r <= 0) {
        pickIdx = i;
        break;
      }
    }
    chosen.push(pool[pickIdx]);
    pool.splice(pickIdx, 1);
  }
  return chosen;
}

function buildGardenKeys(rng, tier, mastery, weakMap) {
  const basePool = tier === 'core' ? CORE_KEYS : tier === 'medium' ? MEDIUM_KEYS : HARD_KEYS;
  const targetLen = tier === 'core' ? 8 : tier === 'medium' ? 10 : 12;
  const weightedBag = [];
  for (const ch of basePool) {
    weightedBag.push(ch);
    const boost = weakMap.get(ch) || 0;
    if (boost > 0) {
      const copies = Math.min(3, Math.ceil(boost));
      for (let i = 0; i < copies; i += 1) weightedBag.push(ch);
    }
  }

  const keys = [];
  let prev = '';
  for (let i = 0; i < targetLen; i += 1) {
    let pick = rng.pick(weightedBag);
    if (pick === prev) pick = rng.pick(basePool.filter((k) => k !== prev));
    keys.push(pick);
    prev = pick;
  }
  void mastery;
  return keys;
}

function buildWagonItems(rng, tier, mastery, weakMap) {
  if (tier === 'core') {
    const count = mastery < 0.5 ? 5 : 6;
    return weightedPickUnique(rng, CORE_WORDS, weakMap, count);
  }

  if (tier === 'medium') {
    const candidates = [];
    for (let i = 0; i < 36; i += 1) {
      candidates.push(`${rng.pick(ADJECTIVES)} ${rng.pick(NOUNS)}`);
    }
    return weightedPickUnique(rng, candidates, weakMap, 4);
  }

  // Extended Hard: full capitalized punctuated sentences
  const sentences = [];
  for (let i = 0; i < 30; i += 1) {
    const adj = rng.pick(ADJECTIVES);
    const noun = rng.pick(NOUNS);
    const verb = rng.pick(VERBS);
    const place = rng.pick(PLACES);
    const lead = rng.chance(0.5) ? 'The' : 'A';
    sentences.push(`${lead} ${adj} ${noun} ${verb} ${place}.`);
  }
  return weightedPickUnique(rng, sentences, weakMap, mastery >= 0.6 ? 3 : 2);
}

export function generateRound(opts = {}) {
  const tier = opts.tier === 'medium' || opts.tier === 'hard' ? opts.tier : 'core';
  const mastery = Number.isFinite(opts.mastery) ? Math.max(0, Math.min(1, opts.mastery)) : 0.25;
  const rng = resolveRng(opts.rng, opts.roundNumber);
  const weakMap = normalizeWeakKeyWeights(opts.weakKeys);

  const gardenKeys = buildGardenKeys(rng, tier, mastery, weakMap);
  const wagonItems = buildWagonItems(rng, tier, mastery, weakMap);
  const dojoChallenges = MAC_DOJO_DRILLS.filter((d) => d.tiers.includes(tier)).map((d) => ({ ...d }));

  const weakKeyList = [...weakMap.keys()];
  const signature = `${tier}:g=${gardenKeys.join('')}:w=${wagonItems.join('|')}`;

  return {
    tier,
    signature,
    gardenKeys,
    wagonItems,
    dojoChallenges,
    weakKeysTargeted: weakKeyList,
    stageLabel:
      tier === 'core'
        ? 'Core · Home Row & Short Words'
        : tier === 'medium'
          ? 'Medium · Full Keyboard & Phrases'
          : 'Extended Hard · Sentences & Shortcut Dojo',
  };
}

export function verifyRound(round) {
  if (!round || typeof round !== 'object') return false;
  if (typeof round.signature !== 'string' || round.signature.length < 10) return false;
  if (!Array.isArray(round.gardenKeys) || round.gardenKeys.length < 6) return false;
  if (!Array.isArray(round.wagonItems) || round.wagonItems.length < 2) return false;
  if (!Array.isArray(round.dojoChallenges) || round.dojoChallenges.length < 4) return false;

  for (const k of round.gardenKeys) {
    if (typeof k !== 'string' || k.length !== 1) return false;
  }

  for (const item of round.wagonItems) {
    if (typeof item !== 'string' || item.trim().length < 2) return false;
    if (round.tier === 'hard') {
      if (!/^[A-Z].*\.$/.test(item)) return false;
    }
  }

  for (const ch of round.dojoChallenges) {
    if (!ch || !ch.id || !ch.action || typeof ch.initialText !== 'string') return false;
    if (!Number.isInteger(ch.initialStart) || !Number.isInteger(ch.initialEnd)) return false;
    if (ch.initialStart < 0 || ch.initialEnd < ch.initialStart || ch.initialEnd > ch.initialText.length) {
      return false;
    }
  }

  return true;
}
