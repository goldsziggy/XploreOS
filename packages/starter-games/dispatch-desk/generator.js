/**
 * Signal & Dispatch Desk — Pure Procedural Generator & Constructive Verifier.
 * Zero DOM access; importable in both browser ES modules and Node.js test suites.
 */

import { createRng } from '../_sdk/procedural-director.js';

export const COLS = ['A', 'B', 'C', 'D', 'E', 'F'];
export const GRID_SIZE = 6;

export const LANDMARKS = [
  { id: 'pine-mill', name: 'Pine Mill', glyph: '⚙️', short: 'Mill' },
  { id: 'creek-bridge', name: 'Creek Bridge', glyph: '🌉', short: 'Bridge' },
  { id: 'lantern-hill', name: 'Lantern Hill', glyph: '🏮', short: 'Hill' },
  { id: 'watchtower', name: 'Watchtower', glyph: '🗼', short: 'Tower' },
  { id: 'berry-hollow', name: 'Berry Hollow', glyph: '🫐', short: 'Hollow' },
  { id: 'stone-arch', name: 'Stone Arch', glyph: '🪨', short: 'Arch' },
  { id: 'old-oak', name: 'Old Oak', glyph: '🌳', short: 'Oak' },
  { id: 'cedar-dock', name: 'Cedar Dock', glyph: '⚓', short: 'Dock' },
  { id: 'moss-cave', name: 'Moss Cave', glyph: '⛰️', short: 'Cave' },
  { id: 'signal-ridge', name: 'Signal Ridge', glyph: '📡', short: 'Ridge' },
  { id: 'maple-barn', name: 'Maple Barn', glyph: '🏚️', short: 'Barn' },
  { id: 'copper-well', name: 'Copper Well', glyph: '🪣', short: 'Well' },
  { id: 'fox-den', name: 'Fox Den', glyph: '🦊', short: 'Den' },
  { id: 'birch-ford', name: 'Birch Ford', glyph: '💧', short: 'Ford' },
  { id: 'windmill', name: 'Windmill', glyph: '🌀', short: 'Windmill' },
  { id: 'acorn-gate', name: 'Acorn Gate', glyph: '🚪', short: 'Gate' },
];

const SCOUTS = [
  'Scout Maya', 'Ranger Leo', 'Captain Wren', 'Hiker Nora',
  'Scout Sam', 'Trail Guide Eli', 'Courier Pip', 'Ranger Clara',
];

const WITNESS_PAIRS = [
  ['Lookout Ben', 'Ferryman Tess'],
  ['Ranger Owen', 'Baker Iris'],
  ['Guide Hugo', 'Spotter Ada'],
  ['Keeper Milo', 'Scout Ruby'],
  ['Pilot Theo', 'Forester Eve'],
];

const ITEMS = [
  'brass bell', 'map tube', 'signal flag', 'tin compass', 'warm loaf',
  'rope coil', 'oak whistle', 'blue kite', 'field notebook', 'cedar key',
];

const GRAMMAR_BANK = {
  noun: [
    'lantern', 'compass', 'whistle', 'satchel', 'feather',
    'acorn', 'bucket', 'paddle', 'blanket', 'pebble',
    'basket', 'ribbon', 'parcel', 'helmet', 'journal',
  ],
  verb: [
    'climbed', 'dashed', 'carried', 'crossed', 'spotted',
    'waved', 'marched', 'guarded', 'sketched', 'rowed',
    'planted', 'tossed', 'signaled', 'whistled', 'drifted',
  ],
  adjective: [
    'bright', 'copper', 'wooden', 'silver', 'mossy',
    'tall', 'swift', 'sturdy', 'golden', 'quiet',
    'hollow', 'steep', 'clever', 'crimson', 'narrow',
  ],
};

const DIR_DELTAS = {
  N: { dc: 0, dr: -1, word: 'North' },
  S: { dc: 0, dr: 1, word: 'South' },
  E: { dc: 1, dr: 0, word: 'East' },
  W: { dc: -1, dr: 0, word: 'West' },
};

export function coordLabel(col, row) {
  return `${COLS[col]}${row + 1}`;
}

export function parseCoord(label) {
  if (typeof label !== 'string' || label.length < 2) return null;
  const col = COLS.indexOf(label[0].toUpperCase());
  const row = Number(label.slice(1)) - 1;
  if (col < 0 || col >= GRID_SIZE || !Number.isInteger(row) || row < 0 || row >= GRID_SIZE) {
    return null;
  }
  return { col, row };
}

export function manhattanDist(a, b) {
  return Math.abs(a.col - b.col) + Math.abs(a.row - b.row);
}

export function wordCount(text) {
  return String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

export function formatClock(totalMinutes) {
  const wrapped = ((Math.trunc(totalMinutes) % (12 * 60)) + 12 * 60) % (12 * 60);
  const h = Math.floor(wrapped / 60) || 12;
  const m = wrapped % 60;
  return `${h}:${String(m).padStart(2, '0')}`;
}

function generateCreekPath(rng) {
  // Generates a gentle procedural river polyline across the 6x6 map (normalized 0..6 coords)
  const vertical = rng.chance(0.5);
  const pts = [];
  if (vertical) {
    let x = rng.int(1, 4) + 0.5;
    for (let y = 0; y <= 6; y += 1) {
      pts.push([Number(x.toFixed(2)), y]);
      x = Math.max(0.4, Math.min(5.6, x + (rng.next() - 0.5) * 1.1));
    }
  } else {
    let y = rng.int(1, 4) + 0.5;
    for (let x = 0; x <= 6; x += 1) {
      pts.push([x, Number(y.toFixed(2))]);
      y = Math.max(0.4, Math.min(5.6, y + (rng.next() - 0.5) * 1.1));
    }
  }
  return pts;
}

function placeLandmarks(rng, count, fixedPlacements = []) {
  const usedCoords = new Set();
  const usedIds = new Set();
  const placed = [];

  for (const fx of fixedPlacements) {
    const key = coordLabel(fx.col, fx.row);
    usedCoords.add(key);
    usedIds.add(fx.landmark.id);
    placed.push({
      ...fx.landmark,
      col: fx.col,
      row: fx.row,
      coord: key,
    });
  }

  const remainingLandmarks = rng.shuffle(LANDMARKS.filter((lm) => !usedIds.has(lm.id)));
  const allCells = [];
  for (let r = 0; r < GRID_SIZE; r += 1) {
    for (let c = 0; c < GRID_SIZE; c += 1) {
      const k = coordLabel(c, r);
      if (!usedCoords.has(k)) allCells.push({ col: c, row: r, coord: k });
    }
  }
  const shuffledCells = rng.shuffle(allCells);

  while (placed.length < count && remainingLandmarks.length > 0 && shuffledCells.length > 0) {
    const lm = remainingLandmarks.pop();
    const cell = shuffledCells.pop();
    placed.push({
      ...lm,
      col: cell.col,
      row: cell.row,
      coord: cell.coord,
    });
  }

  return placed;
}

/**
 * Evaluates a geometric/spatial witness predicate on a placed landmark.
 */
export function evalWitnessPredicate(pred, lm, landmarksById) {
  if (!pred || !lm) return false;
  switch (pred.type) {
    case 'inRow':
      return lm.row === pred.row;
    case 'inCol':
      return lm.col === pred.col;
    case 'rowBand':
      return lm.row >= pred.minRow && lm.row <= pred.maxRow;
    case 'colBand':
      return lm.col >= pred.minCol && lm.col <= pred.maxCol;
    case 'northOf': {
      const ref = landmarksById.get(pred.refId);
      return Boolean(ref && lm.row < ref.row);
    }
    case 'southOf': {
      const ref = landmarksById.get(pred.refId);
      return Boolean(ref && lm.row > ref.row);
    }
    case 'eastOf': {
      const ref = landmarksById.get(pred.refId);
      return Boolean(ref && lm.col > ref.col);
    }
    case 'westOf': {
      const ref = landmarksById.get(pred.refId);
      return Boolean(ref && lm.col < ref.col);
    }
    case 'exactDist': {
      const ref = landmarksById.get(pred.refId);
      return Boolean(ref && lm.id !== ref.id && manhattanDist(lm, ref) === pred.dist);
    }
    default:
      return false;
  }
}

function buildCoreRound(rng, mastery) {
  const landmarks = placeLandmarks(rng, 6);
  const target = rng.pick(landmarks);
  const scout = rng.pick(SCOUTS);
  const pos = rng.pick(['noun', 'verb', 'adjective']);
  const targetWord = rng.pick(GRAMMAR_BANK[pos]);
  const helperAdj = rng.pick(GRAMMAR_BANK.adjective.filter((w) => w !== targetWord));
  const helperNoun = rng.pick(GRAMMAR_BANK.noun.filter((w) => w !== targetWord));
  const helperVerb = rng.pick(GRAMMAR_BANK.verb.filter((w) => w !== targetWord));
  const times = ['at sunrise', 'after lunch', 'before dusk', 'in bright sun', 'at noon'];
  const when = rng.pick(times);

  let sentences;
  const colHint = mastery < 0.35 ? ` in Column ${COLS[target.col]}` : '';
  if (pos === 'noun') {
    sentences = [
      `${scout} carried a ${helperAdj} ${targetWord} to ${target.name} ${when}.`,
      `The field radio beeped softly from ${target.name}${colHint}.`,
      `Tap the word type for "${targetWord}", then click ${target.name} on the map!`,
    ];
  } else if (pos === 'verb') {
    sentences = [
      `${scout} ${targetWord} past the creek trail toward ${target.name} ${when}.`,
      `A signal ribbon waved brightly beside ${target.name}${colHint}.`,
      `Patch the action word "${targetWord}", then click ${target.name} on the map!`,
    ];
  } else {
    sentences = [
      `${scout} found a ${targetWord} ${helperNoun} resting near ${target.name} ${when}.`,
      `Everyone ${helperVerb} quickly when the signal lamp lit up ${target.name}${colHint}.`,
      `Pick the word type for "${targetWord}", then click ${target.name} on the map!`,
    ];
  }

  const passage = sentences.join(' ');
  return {
    tier: 'core',
    title: `Field Dispatch: ${target.name}`,
    map: {
      landmarks,
      creek: generateCreekPath(rng),
    },
    sentences,
    passage,
    grammar: {
      word: targetWord,
      pos,
      options: ['noun', 'verb', 'adjective'],
    },
    targetCoord: target.coord,
    targetLandmark: target,
    spokenPrompt: passage,
    signature: `core|t:${target.coord}|lm:${target.id}|w:${targetWord}:${pos}`,
  };
}

function buildMediumRound(rng, mastery) {
  // Build a non-overlapping 2-leg cardinal route: Start -> Mid -> End
  const legPairs = [
    ['E', 'S'], ['E', 'N'], ['W', 'S'], ['W', 'N'],
    ['N', 'E'], ['N', 'W'], ['S', 'E'], ['S', 'W'],
  ];

  let route = null;
  for (let tries = 0; tries < 40; tries += 1) {
    const [d1, d2] = rng.pick(legPairs);
    const s1 = rng.int(1, mastery >= 0.5 ? 3 : 2);
    const s2 = rng.int(1, mastery >= 0.4 ? 3 : 2);
    const sc = rng.int(0, GRID_SIZE - 1);
    const sr = rng.int(0, GRID_SIZE - 1);
    const mc = sc + DIR_DELTAS[d1].dc * s1;
    const mr = sr + DIR_DELTAS[d1].dr * s1;
    const ec = mc + DIR_DELTAS[d2].dc * s2;
    const er = mr + DIR_DELTAS[d2].dr * s2;
    if (mc < 0 || mc >= GRID_SIZE || mr < 0 || mr >= GRID_SIZE) continue;
    if (ec < 0 || ec >= GRID_SIZE || er < 0 || er >= GRID_SIZE) continue;

    // Build exact cell-by-cell path
    const cells = [{ col: sc, row: sr, coord: coordLabel(sc, sr) }];
    const seen = new Set([cells[0].coord]);
    let ok = true;
    let cc = sc;
    let cr = sr;
    for (let k = 0; k < s1; k += 1) {
      cc += DIR_DELTAS[d1].dc;
      cr += DIR_DELTAS[d1].dr;
      const cl = coordLabel(cc, cr);
      if (seen.has(cl)) { ok = false; break; }
      seen.add(cl);
      cells.push({ col: cc, row: cr, coord: cl });
    }
    const midIdx = cells.length - 1;
    for (let k = 0; k < s2 && ok; k += 1) {
      cc += DIR_DELTAS[d2].dc;
      cr += DIR_DELTAS[d2].dr;
      const cl = coordLabel(cc, cr);
      if (seen.has(cl)) { ok = false; break; }
      seen.add(cl);
      cells.push({ col: cc, row: cr, coord: cl });
    }
    if (!ok) continue;
    route = {
      start: cells[0],
      mid: cells[midIdx],
      end: cells[cells.length - 1],
      legs: [
        { dir: d1, steps: s1, dirWord: DIR_DELTAS[d1].word },
        { dir: d2, steps: s2, dirWord: DIR_DELTAS[d2].word },
      ],
      path: cells.map((c) => c.coord),
    };
    break;
  }

  // Deterministic safe fallback if random sampling missed
  if (!route) {
    route = {
      start: { col: 1, row: 1, coord: 'B2' },
      mid: { col: 3, row: 1, coord: 'D2' },
      end: { col: 3, row: 3, coord: 'D4' },
      legs: [
        { dir: 'E', steps: 2, dirWord: 'East' },
        { dir: 'S', steps: 2, dirWord: 'South' },
      ],
      path: ['B2', 'C2', 'D2', 'D3', 'D4'],
    };
  }

  const pickedThree = rng.sample(LANDMARKS, 3);
  const [startLm, midLm, endLm] = pickedThree;
  const landmarks = placeLandmarks(rng, 7, [
    { landmark: startLm, col: route.start.col, row: route.start.row },
    { landmark: midLm, col: route.mid.col, row: route.mid.row },
    { landmark: endLm, col: route.end.col, row: route.end.row },
  ]);

  const scout = rng.pick(SCOUTS);
  const item = rng.pick(ITEMS);
  const adj = rng.pick(GRAMMAR_BANK.adjective);
  const leg1 = route.legs[0];
  const leg2 = route.legs[1];
  const sq1 = leg1.steps === 1 ? '1 square' : `${leg1.steps} squares`;
  const sq2 = leg2.steps === 1 ? '1 square' : `${leg2.steps} squares`;

  // Carefully crafted 60..100 word procedural mystery!
  const weather = rng.pick([
    'Morning mist drifted over the pines as the valley radio crackled to life.',
    'Crisp wind swept across the hills when the morning signal bell rang twice.',
    'Bright sunshine lit the valley trails just as the early dispatch whistle blew.',
    'Cool autumn clouds floated overhead while the watch station flashed an urgent lamp.',
  ]);
  const s1Text = `First, ${scout} packed a ${adj} ${item} at ${startLm.name} (${route.start.coord}) and checked the brass compass carefully.`;
  const s2Text = `Next, ${scout} hiked ${sq1} ${leg1.dirWord} along the winding trail to ${midLm.name} to trade notes and spot the hidden trail marker.`;
  const s3Text = `Finally, ${scout} marched ${sq2} ${leg2.dirWord} to ${endLm.name}, locked the ${item} inside the supply box, and sent the safe-arrival flare skyward.`;

  const sentences = [weather, s1Text, s2Text, s3Text];
  const passage = sentences.join(' ');

  const strips = [
    { id: 0, label: `Packed the ${adj} ${item} at ${startLm.name} (${route.start.coord}).` },
    { id: 1, label: `Hiked ${sq1} ${leg1.dirWord} to ${midLm.name} to spot the trail marker.` },
    { id: 2, label: `Marched ${sq2} ${leg2.dirWord} to ${endLm.name} and sent the safe flare.` },
  ];

  const nonIdentityPerms = [
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0],
    [1, 0, 2],
    [0, 2, 1],
  ];
  const scrambledOrder = rng.pick(nonIdentityPerms);

  return {
    tier: 'medium',
    title: `Trail Mystery: ${startLm.name} → ${endLm.name}`,
    map: {
      landmarks,
      creek: generateCreekPath(rng),
    },
    sentences,
    passage,
    wordCount: wordCount(passage),
    sequence: {
      strips,
      scrambledOrder,
      correctOrder: [0, 1, 2],
    },
    route: {
      startCoord: route.start.coord,
      midCoord: route.mid.coord,
      endCoord: route.end.coord,
      startLandmark: startLm,
      midLandmark: midLm,
      endLandmark: endLm,
      legs: route.legs,
      expectedPath: route.path,
    },
    spokenPrompt: passage,
    signature: `medium|s:${route.start.coord}|l1:${leg1.dir}${leg1.steps}|l2:${leg2.dir}${leg2.steps}|lm:${startLm.id}:${endLm.id}`,
  };
}

function buildCandidatePredicates(target, landmarks) {
  const preds = [];
  preds.push({
    family: 'row',
    type: 'inRow',
    row: target.row,
    text: `I spotted the signal directly along Row ${target.row + 1}.`,
  });
  preds.push({
    family: 'col',
    type: 'inCol',
    col: target.col,
    text: `I tracked fresh bootprints straight down Column ${COLS[target.col]}.`,
  });

  if (target.row > 0) {
    preds.push({
      family: 'rowBand',
      type: 'rowBand',
      minRow: Math.max(0, target.row - 1),
      maxRow: target.row,
      text: `The lantern glow stayed inside Rows ${Math.max(1, target.row)}–${target.row + 1}.`,
    });
  }
  if (target.row < GRID_SIZE - 1) {
    preds.push({
      family: 'rowBand',
      type: 'rowBand',
      minRow: target.row,
      maxRow: Math.min(GRID_SIZE - 1, target.row + 1),
      text: `The flare appeared between Rows ${target.row + 1} and ${Math.min(GRID_SIZE, target.row + 2)}.`,
    });
  }
  if (target.col > 0) {
    preds.push({
      family: 'colBand',
      type: 'colBand',
      minCol: Math.max(0, target.col - 1),
      maxCol: target.col,
      text: `Our scout saw smoke in Columns ${COLS[Math.max(0, target.col - 1)]}–${COLS[target.col]}.`,
    });
  }
  if (target.col < GRID_SIZE - 1) {
    preds.push({
      family: 'colBand',
      type: 'colBand',
      minCol: target.col,
      maxCol: Math.min(GRID_SIZE - 1, target.col + 1),
      text: `My binoculars swept Columns ${COLS[target.col]}–${COLS[Math.min(GRID_SIZE - 1, target.col + 1)]} and caught it!`,
    });
  }

  for (const ref of landmarks) {
    if (ref.id === target.id) continue;
    if (target.row < ref.row) {
      preds.push({
        family: 'ns',
        type: 'northOf',
        refId: ref.id,
        text: `The courier was strictly North of ${ref.name} (${ref.coord}).`,
      });
    } else if (target.row > ref.row) {
      preds.push({
        family: 'ns',
        type: 'southOf',
        refId: ref.id,
        text: `The courier was strictly South of ${ref.name} (${ref.coord}).`,
      });
    }
    if (target.col > ref.col) {
      preds.push({
        family: 'ew',
        type: 'eastOf',
        refId: ref.id,
        text: `I heard the brass bell strictly East of ${ref.name} (${ref.coord}).`,
      });
    } else if (target.col < ref.col) {
      preds.push({
        family: 'ew',
        type: 'westOf',
        refId: ref.id,
        text: `I heard the brass bell strictly West of ${ref.name} (${ref.coord}).`,
      });
    }
    const d = manhattanDist(target, ref);
    if (d >= 2 && d <= 6) {
      preds.push({
        family: 'dist',
        type: 'exactDist',
        refId: ref.id,
        dist: d,
        text: `The mystery stop is exactly ${d} grid squares away from ${ref.name} (${ref.coord}).`,
      });
    }
  }
  return preds;
}

function buildHardRound(rng) {
  let chosen = null;

  for (let tries = 0; tries < 30; tries += 1) {
    const landmarks = placeLandmarks(rng, 8);
    const byId = new Map(landmarks.map((lm) => [lm.id, lm]));
    const shuffled = rng.shuffle(landmarks);

    for (const target of shuffled) {
      const originCandidates = landmarks.filter((lm) => {
        if (lm.id === target.id) return false;
        const d = manhattanDist(lm, target);
        return d >= 2 && d <= 8;
      });
      if (originCandidates.length === 0) continue;
      const origin = rng.pick(originCandidates);

      const preds = rng.shuffle(buildCandidatePredicates(target, landmarks));
      const goodPreds = preds.filter((p) => {
        const hits = landmarks.filter((lm) => evalWitnessPredicate(p, lm, byId));
        return hits.length >= 2 && hits.length <= 5;
      });

      for (let i = 0; i < goodPreds.length && !chosen; i += 1) {
        for (let j = i + 1; j < goodPreds.length && !chosen; j += 1) {
          const pA = goodPreds[i];
          const pB = goodPreds[j];
          if (pA.family === pB.family) continue;
          const both = landmarks.filter(
            (lm) => evalWitnessPredicate(pA, lm, byId) && evalWitnessPredicate(pB, lm, byId)
          );
          if (both.length === 1 && both[0].id === target.id) {
            chosen = { landmarks, target, origin, predA: pA, predB: pB };
          }
        }
      }
      if (chosen) break;
    }
    if (chosen) break;
  }

  // Deterministic guaranteed-unique fallback
  if (!chosen) {
    const lms = rng.sample(LANDMARKS, 8);
    const fixedCoords = [
      [1, 1], [4, 1], [1, 4], [4, 4],
      [2, 2], [5, 2], [2, 5], [0, 3],
    ];
    const landmarks = lms.map((lm, idx) => ({
      ...lm,
      col: fixedCoords[idx][0],
      row: fixedCoords[idx][1],
      coord: coordLabel(fixedCoords[idx][0], fixedCoords[idx][1]),
    }));
    const target = landmarks[0]; // B2
    const origin = landmarks[3]; // E5
    chosen = {
      landmarks,
      target,
      origin,
      predA: { family: 'row', type: 'inRow', row: 1, text: 'I spotted the signal directly along Row 2.' },
      predB: { family: 'col', type: 'inCol', col: 1, text: 'I tracked fresh bootprints straight down Column B.' },
    };
  }

  const { landmarks, target, origin, predA, predB } = chosen;
  const [wNameA, wNameB] = rng.pick(WITNESS_PAIRS);
  const item = rng.pick(ITEMS);
  const dist = manhattanDist(origin, target);
  const travelMinutes = dist * 10;

  const startHour = rng.pick([8, 9, 10, 11, 1, 2, 3]);
  const startMin = rng.pick([0, 10, 20, 30, 40, 50]);
  const startTotalMin = startHour * 60 + startMin;
  const departLabel = formatClock(startTotalMin);
  const correctEta = formatClock(startTotalMin + travelMinutes);

  const offsets = rng.shuffle([-20, -10, 10, 20, 30]);
  const choiceSet = new Set([correctEta]);
  for (const off of offsets) {
    if (choiceSet.size >= 4) break;
    const alt = formatClock(startTotalMin + travelMinutes + off);
    choiceSet.add(alt);
  }
  const etaChoices = rng.shuffle([...choiceSet]);

  const witnessCards = [
    {
      witness: wNameA,
      badge: 'Witness A',
      predicate: predA,
      report: `${wNameA} reports: "The courier carrying the ${item} passed by. ${predA.text}"`,
    },
    {
      witness: wNameB,
      badge: 'Witness B',
      predicate: predB,
      report: `${wNameB} confirms: "${predB.text} Cross-check our bearings to pinpoint the landmark!"`,
    },
  ];

  const dispatchBrief = `Courier left ${origin.name} (${origin.coord}) at ${departLabel}. Map scale: 1 grid square = 10 min. Cross-check Witness A & B to find the hidden landmark, compute the ETA, and log your evidence!`;
  const sentences = [witnessCards[0].report, witnessCards[1].report, dispatchBrief];
  const passage = sentences.join(' ');

  return {
    tier: 'hard',
    title: `Dual-Witness Intersect & ETA`,
    map: {
      landmarks,
      creek: generateCreekPath(rng),
    },
    sentences,
    passage,
    witnessCards,
    originLandmark: origin,
    originCoord: origin.coord,
    targetLandmark: target,
    targetCoord: target.coord,
    eta: {
      minutesPerSquare: 10,
      distanceSquares: dist,
      travelMinutes,
      departLabel,
      correctEta,
      choices: etaChoices,
    },
    spokenPrompt: passage,
    signature: `hard|o:${origin.coord}|t:${target.coord}|a:${predA.type}:${predA.row ?? predA.col ?? predA.refId ?? ''}|b:${predB.type}:${predB.row ?? predB.col ?? predB.refId ?? ''}|d:${departLabel}`,
  };
}

export function generateRound({ rng, tier = 'core', mastery = 0.25, roundNumber = 1 } = {}) {
  const r = rng || createRng(`dispatch-desk:${tier}:${roundNumber}`);
  if (tier === 'medium') return buildMediumRound(r, mastery);
  if (tier === 'hard') return buildHardRound(r, mastery);
  return buildCoreRound(r, mastery);
}

/**
 * Constructive solver/verifier (< 1ms).
 * Provably validates map geometry, grammar tags, route replay, and dual-witness uniqueness.
 */
export function verifyRound(round) {
  if (!round || typeof round !== 'object' || !round.signature || !round.map) return false;
  const { landmarks } = round.map;
  if (!Array.isArray(landmarks) || landmarks.length < 5) return false;

  // Verify every landmark has unique valid coordinate
  const coordSet = new Set();
  const idSet = new Set();
  const byId = new Map();
  for (const lm of landmarks) {
    const parsed = parseCoord(lm.coord);
    if (!parsed || parsed.col !== lm.col || parsed.row !== lm.row) return false;
    if (coordSet.has(lm.coord) || idSet.has(lm.id)) return false;
    coordSet.add(lm.coord);
    idSet.add(lm.id);
    byId.set(lm.id, lm);
  }

  if (round.tier === 'core') {
    const target = landmarks.find((lm) => lm.coord === round.targetCoord);
    if (!target || target.id !== round.targetLandmark?.id) return false;
    if (!round.grammar || !['noun', 'verb', 'adjective'].includes(round.grammar.pos)) return false;
    if (!round.passage || !round.passage.toLowerCase().includes(round.grammar.word.toLowerCase())) return false;
    return true;
  }

  if (round.tier === 'medium') {
    const wc = wordCount(round.passage);
    if (wc < 55 || wc > 110) return false;
    // Check scrambled sequence is a non-identity permutation of [0, 1, 2]
    const sc = round.sequence?.scrambledOrder;
    if (!Array.isArray(sc) || sc.length !== 3) return false;
    const sorted = [...sc].sort((a, b) => a - b);
    if (sorted[0] !== 0 || sorted[1] !== 1 || sorted[2] !== 2) return false;
    if (sc[0] === 0 && sc[1] === 1 && sc[2] === 2) return false;

    // Constructively replay cardinal legs from startCoord
    const start = parseCoord(round.route?.startCoord);
    if (!start) return false;
    let c = start.col;
    let r = start.row;
    const replayed = [coordLabel(c, r)];
    const visited = new Set(replayed);
    for (const leg of round.route.legs || []) {
      const delta = DIR_DELTAS[leg.dir];
      if (!delta || !Number.isInteger(leg.steps) || leg.steps < 1) return false;
      for (let s = 0; s < leg.steps; s += 1) {
        c += delta.dc;
        r += delta.dr;
        if (c < 0 || c >= GRID_SIZE || r < 0 || r >= GRID_SIZE) return false;
        const cl = coordLabel(c, r);
        if (visited.has(cl)) return false;
        visited.add(cl);
        replayed.push(cl);
      }
    }
    if (replayed.join(',') !== (round.route.expectedPath || []).join(',')) return false;
    if (replayed[replayed.length - 1] !== round.route.endCoord) return false;
    if (!landmarks.some((lm) => lm.coord === round.route.startCoord)) return false;
    if (!landmarks.some((lm) => lm.coord === round.route.midCoord)) return false;
    if (!landmarks.some((lm) => lm.coord === round.route.endCoord)) return false;
    return true;
  }

  if (round.tier === 'hard') {
    if (!Array.isArray(round.witnessCards) || round.witnessCards.length !== 2) return false;
    const pA = round.witnessCards[0].predicate;
    const pB = round.witnessCards[1].predicate;
    const hitsA = landmarks.filter((lm) => evalWitnessPredicate(pA, lm, byId));
    const hitsB = landmarks.filter((lm) => evalWitnessPredicate(pB, lm, byId));
    const both = landmarks.filter(
      (lm) => evalWitnessPredicate(pA, lm, byId) && evalWitnessPredicate(pB, lm, byId)
    );
    // Strict deductive uniqueness check!
    if (hitsA.length < 2 || hitsB.length < 2) return false;
    if (both.length !== 1 || both[0].coord !== round.targetCoord) return false;

    const orig = parseCoord(round.originCoord);
    const targ = parseCoord(round.targetCoord);
    if (!orig || !targ || round.originCoord === round.targetCoord) return false;
    const dist = manhattanDist(orig, targ);
    if (dist !== round.eta?.distanceSquares) return false;
    if (dist * 10 !== round.eta?.travelMinutes) return false;
    const choices = round.eta?.choices || [];
    if (choices.length !== 4 || new Set(choices).size !== 4) return false;
    if (!choices.includes(round.eta.correctEta)) return false;
    return true;
  }

  return false;
}

/* ============================================================================
 * Town Courier Visual Scan (v0.7) — Postman Observation Game companion.
 * A 6×6 = 36-tile board of town objects (kind × color × variant). A delivery
 * card lists 1–3 exact objects; each target appears EXACTLY ONCE on the board,
 * surrounded by near-miss look-alikes. Fully deterministic per (seed, tier, roundIndex).
 * ========================================================================== */

export const COURIER_BOARD_SIZE = 6;

export const COURIER_COLORS = {
  red: { id: 'red', label: 'red', hex: '#ef4444' },
  blue: { id: 'blue', label: 'blue', hex: '#3b82f6' },
  green: { id: 'green', label: 'green', hex: '#22c55e' },
  yellow: { id: 'yellow', label: 'yellow', hex: '#facc15' },
  purple: { id: 'purple', label: 'purple', hex: '#a855f7' },
  orange: { id: 'orange', label: 'orange', hex: '#f97316' },
  pink: { id: 'pink', label: 'pink', hex: '#ec4899' },
};

export const COURIER_KINDS = [
  {
    id: 'house',
    colors: ['red', 'blue', 'yellow', 'green', 'purple'],
    variants: [
      { id: 'peak', noun: 'house', detail: 'with a pointy roof' },
      { id: 'flat', noun: 'house', detail: 'with a flat roof' },
    ],
  },
  {
    id: 'mailbox',
    colors: ['red', 'blue', 'green', 'yellow'],
    variants: [
      { id: 'up', noun: 'mailbox', detail: 'with its flag up' },
      { id: 'down', noun: 'mailbox', detail: 'with its flag down' },
    ],
  },
  {
    id: 'tree',
    colors: ['green', 'orange', 'pink'],
    variants: [
      { id: 'round', noun: 'tree', detail: 'with a round top' },
      { id: 'pine', noun: 'tree', detail: 'with a pointy top' },
    ],
  },
  {
    id: 'bike',
    colors: ['red', 'blue', 'purple', 'orange'],
    variants: [
      { id: 'basket', noun: 'bike', detail: 'with a basket' },
      { id: 'plain', noun: 'bike', detail: 'with no basket' },
    ],
  },
  {
    id: 'parcel',
    colors: ['yellow', 'orange', 'blue', 'pink'],
    variants: [
      { id: 'bow', noun: 'parcel', detail: 'with a bow' },
      { id: 'tape', noun: 'parcel', detail: 'with tape' },
    ],
  },
  {
    id: 'letter',
    colors: ['red', 'blue', 'green', 'purple'],
    variants: [
      { id: 'heart', noun: 'letter', detail: 'with a heart stamp' },
      { id: 'star', noun: 'letter', detail: 'with a star stamp' },
    ],
  },
  {
    id: 'car',
    colors: ['red', 'blue', 'yellow', 'green'],
    variants: [
      { id: 'car', noun: 'car', detail: '' },
      { id: 'van', noun: 'van', detail: '' },
    ],
  },
];

const COURIER_KIND_BY_ID = new Map(COURIER_KINDS.map((k) => [k.id, k]));

export const COURIER_SPECS = {
  core: { targets: 1, nearMissPerTarget: 3, singleDiffRatio: 0.3 },
  medium: { targets: 2, nearMissPerTarget: 4, singleDiffRatio: 0.6 },
  hard: { targets: 3, nearMissPerTarget: 5, singleDiffRatio: 0.9 },
};

function normalizeCourierTier(tier) {
  return tier === 'medium' || tier === 'hard' ? tier : 'core';
}

export function courierComboKey(t) {
  return `${t.kindId}:${t.color}:${t.variant}`;
}

export function isValidCourierCombo(t) {
  const kind = COURIER_KIND_BY_ID.get(t?.kindId);
  return Boolean(kind && kind.colors.includes(t.color) && kind.variants.some((v) => v.id === t.variant));
}

/** Kid-friendly description, e.g. "blue house with a pointy roof" or "red van". */
export function describeCourierObject(t) {
  const kind = COURIER_KIND_BY_ID.get(t.kindId);
  const variant = kind?.variants.find((v) => v.id === t.variant);
  const color = COURIER_COLORS[t.color]?.label ?? t.color;
  const noun = variant?.noun ?? t.kindId;
  return `${color} ${noun}${variant?.detail ? ` ${variant.detail}` : ''}`;
}

function allCourierCombos() {
  const out = [];
  for (const k of COURIER_KINDS) {
    for (const c of k.colors) {
      for (const v of k.variants) out.push({ kindId: k.id, color: c, variant: v.id });
    }
  }
  return out;
}

const COURIER_ALL_COMBOS = allCourierCombos();

function nearMisses(target, singleOnly) {
  return COURIER_ALL_COMBOS.filter((c) => {
    if (c.kindId !== target.kindId) return false;
    const diffs = (c.color !== target.color ? 1 : 0) + (c.variant !== target.variant ? 1 : 0);
    return singleOnly ? diffs === 1 : diffs === 2;
  });
}

export function generateCourierBoard(opts = {}) {
  const tier = normalizeCourierTier(opts.tier);
  const roundIndex = Number.isInteger(opts.roundIndex) && opts.roundIndex >= 0 ? opts.roundIndex : 0;
  const seed = opts.seed ?? 'town-courier';
  const spec = COURIER_SPECS[tier];
  const rng = createRng(`courier:${seed}:${tier}:${roundIndex}`);
  const total = COURIER_BOARD_SIZE * COURIER_BOARD_SIZE;

  // Targets: distinct kinds for core/medium; hard may reuse a kind (same kind, different look).
  const targets = [];
  const usedKinds = new Set();
  const usedKeys = new Set();
  let guard = 0;
  while (targets.length < spec.targets && guard < 200) {
    guard += 1;
    const t = rng.pick(COURIER_ALL_COMBOS);
    if (usedKeys.has(courierComboKey(t))) continue;
    if (tier !== 'hard' && usedKinds.has(t.kindId)) continue;
    targets.push({ ...t });
    usedKinds.add(t.kindId);
    usedKeys.add(courierComboKey(t));
  }

  const fill = [];
  for (const t of targets) {
    for (let i = 0; i < spec.nearMissPerTarget; i += 1) {
      const single = rng.chance(spec.singleDiffRatio);
      let pool = nearMisses(t, single).filter((c) => !usedKeys.has(courierComboKey(c)));
      if (pool.length === 0) pool = nearMisses(t, !single).filter((c) => !usedKeys.has(courierComboKey(c)));
      const pick = rng.pick(pool);
      if (pick) fill.push({ ...pick });
    }
  }
  const randomPool = COURIER_ALL_COMBOS.filter((c) => !usedKeys.has(courierComboKey(c)));
  while (fill.length < total - targets.length) fill.push({ ...rng.pick(randomPool) });

  const positions = rng.shuffle(Array.from({ length: total }, (_, i) => i));
  const tiles = new Array(total);
  targets.forEach((t, i) => {
    t.index = positions[i];
    tiles[t.index] = { kindId: t.kindId, color: t.color, variant: t.variant };
  });
  const rest = rng.shuffle(fill);
  let r = 0;
  for (let i = 0; i < total; i += 1) {
    if (!tiles[i]) tiles[i] = rest[r++];
  }
  tiles.forEach((t, i) => {
    t.index = i;
  });

  const board = {
    kind: 'courier',
    tier,
    roundIndex,
    seed: String(seed),
    size: COURIER_BOARD_SIZE,
    tiles,
    targets: targets.map((t) => ({ ...t, label: describeCourierObject(t) })),
    skillId: `observation.visual_scan.${tier}`,
    signature: `courier:${tier}:${roundIndex}:${targets.map((t) => `${courierComboKey(t)}@${t.index}`).join('|')}`,
  };
  return board;
}

export function verifyCourierBoard(board) {
  if (!board || board.kind !== 'courier') return false;
  const tier = normalizeCourierTier(board.tier);
  const total = COURIER_BOARD_SIZE * COURIER_BOARD_SIZE;
  if (!Array.isArray(board.tiles) || board.tiles.length !== total) return false;
  if (!board.tiles.every((t, i) => t && t.index === i && isValidCourierCombo(t))) return false;
  const targets = board.targets;
  if (!Array.isArray(targets) || targets.length !== COURIER_SPECS[tier].targets) return false;
  const keys = new Set();
  for (const t of targets) {
    const k = courierComboKey(t);
    if (keys.has(k)) return false;
    keys.add(k);
    const matches = board.tiles.filter((tile) => courierComboKey(tile) === k);
    if (matches.length !== 1 || matches[0].index !== t.index) return false;
  }
  return true;
}

/** Spoiler-light Socratic hint ladder for the next unfound target. */
export function courierHint(board, foundIndices = [], level = 0) {
  const found = new Set(foundIndices);
  const next = board.targets.find((t) => !found.has(t.index));
  if (!next) return 'You found everything on the card! Ready for the next delivery?';
  const kind = COURIER_KIND_BY_ID.get(next.kindId);
  const variant = kind?.variants.find((v) => v.id === next.variant);
  const row = Math.floor(next.index / COURIER_BOARD_SIZE) + 1;
  const col = (next.index % COURIER_BOARD_SIZE) + 1;
  if (level <= 0) {
    return `Let's find the ${describeCourierObject(next)}. First spot every ${variant?.noun ?? next.kindId}. Which ones are ${next.color}?`;
  }
  if (level === 1) {
    return `Scan slowly, row by row, left to right. Look for the ${next.color} ${variant?.noun ?? next.kindId}${variant?.detail ? ` ${variant.detail}` : ''}. Try the ${row <= 3 ? 'top' : 'bottom'} half of the town.`;
  }
  return `Peek at row ${row}, counting from the top. Which ${variant?.noun ?? next.kindId} there matches the card exactly?${col <= 3 ? ' Start on the left side.' : ' Start on the right side.'}`;
}
