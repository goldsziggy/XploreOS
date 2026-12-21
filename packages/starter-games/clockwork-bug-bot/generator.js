/**
 * Sir Clanks-a-Lot's Clockwork Quest — Pure Procedural Time & BFS-Verified Grid Generator (v0.5)
 * Zero DOM / browser globals: directly importable by Node.js tests and browser UI.
 */

import { createRng } from '../_sdk/procedural-director.js';

export const DIRS = [
  { cmd: 'U', arrow: '⬆️', dx: 0, dy: -1, axis: 'V' },
  { cmd: 'R', arrow: '➡️', dx: 1, dy: 0, axis: 'H' },
  { cmd: 'D', arrow: '⬇️', dx: 0, dy: 1, axis: 'V' },
  { cmd: 'L', arrow: '⬅️', dx: -1, dy: 0, axis: 'H' },
];

export function formatClock(hour, minute) {
  const h = ((hour - 1 + 120) % 12) + 1;
  const m = ((minute % 60) + 60) % 60;
  return `${h}:${String(m).padStart(2, '0')}`;
}

export function addMinutesToClock(hour, minute, deltaMinutes) {
  const totalStart = ((hour % 12) * 60 + minute + 720) % 720;
  const totalEnd = (totalStart + deltaMinutes + 7200) % 720;
  const endHour = Math.floor(totalEnd / 60) || 12;
  const endMinute = totalEnd % 60;
  return { hour: endHour, minute: endMinute };
}

function keyOf(x, y) {
  return `${x},${y}`;
}

function resolveRng(rng, roundNumber) {
  if (rng && typeof rng.int === 'function' && typeof rng.pick === 'function') return rng;
  return createRng(`clockwork-fallback:${roundNumber ?? 1}:${Date.now()}`);
}

const SCRATCH_MUD = new Uint8Array(81);
const SCRATCH_BRIDGE = new Uint8Array(81);
const SCRATCH_VISITED = new Uint8Array(324);
const SCRATCH_PARENT = new Int32Array(324);
const SCRATCH_CMD = new Uint8Array(324);
const SCRATCH_QUEUE = new Int32Array(324);
const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];
const DAXIS = [2, 1, 2, 1];
const CMD_CH = ['U', 'R', 'D', 'L'];

/**
 * State-space BFS solver over (x, y, hasKey, bridgeFlipped).
 * Zero per-call typed-array allocation -> consistently < 0.05ms per call.
 * Returns shortest command sequence array (e.g. ['R','R','D',...]) or null if unsolvable.
 */
export function solveGridBFS(grid) {
  if (!grid || !Number.isInteger(grid.size) || grid.size < 4 || grid.size > 9) return null;
  const { size, start, goal, mud = [], key = null, door = null, bridges = [], crank = null } = grid;
  const inBounds = (p) => p && Number.isInteger(p.x) && Number.isInteger(p.y) && p.x >= 0 && p.x < size && p.y >= 0 && p.y < size;
  if (!inBounds(start) || !inBounds(goal)) return null;

  const cellCount = size * size;
  SCRATCH_MUD.fill(0, 0, cellCount);
  for (let i = 0; i < mud.length; i += 1) {
    const p = mud[i];
    if (!inBounds(p)) return null;
    SCRATCH_MUD[p.y * size + p.x] = 1;
  }
  const startCell = start.y * size + start.x;
  const goalCell = goal.y * size + goal.x;
  if (SCRATCH_MUD[startCell] || SCRATCH_MUD[goalCell]) return null;

  // 0 = none, 1 = H, 2 = V
  SCRATCH_BRIDGE.fill(0, 0, cellCount);
  for (let i = 0; i < bridges.length; i += 1) {
    const b = bridges[i];
    if (!inBounds(b) || (b.axis !== 'H' && b.axis !== 'V')) return null;
    SCRATCH_BRIDGE[b.y * size + b.x] = b.axis === 'H' ? 1 : 2;
  }

  const keyCell = key && inBounds(key) ? key.y * size + key.x : -1;
  const doorCell = door && inBounds(door) ? door.y * size + door.x : -1;
  const crankCell = crank && inBounds(crank) ? crank.y * size + crank.x : -1;

  const initKey = keyCell !== -1 ? (startCell === keyCell ? 1 : 0) : 1;
  const totalStates = cellCount * 4;
  SCRATCH_VISITED.fill(0, 0, totalStates);

  const startState = (startCell << 2) | (initKey << 1);
  SCRATCH_VISITED[startState] = 1;
  SCRATCH_PARENT[startState] = -1;
  SCRATCH_QUEUE[0] = startState;
  let head = 0;
  let tail = 1;
  let goalState = -1;

  while (head < tail) {
    const cur = SCRATCH_QUEUE[head++];
    const bf = cur & 1;
    const hk = (cur >> 1) & 1;
    const cell = cur >> 2;

    if (cell === goalCell) {
      goalState = cur;
      break;
    }

    const x = cell % size;
    const y = (cell - x) / size;
    const rawCurB = SCRATCH_BRIDGE[cell];
    const curBridgeAxis = rawCurB ? (bf ? (rawCurB === 1 ? 2 : 1) : rawCurB) : 0;

    for (let di = 0; di < 4; di += 1) {
      const axis = DAXIS[di];
      if (curBridgeAxis && axis !== curBridgeAxis) continue;
      const nx = x + DX[di];
      const ny = y + DY[di];
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const nCell = ny * size + nx;
      if (SCRATCH_MUD[nCell]) continue;
      if (doorCell !== -1 && nCell === doorCell && hk === 0) continue;

      const rawNextB = SCRATCH_BRIDGE[nCell];
      if (rawNextB) {
        const nextAxis = bf ? (rawNextB === 1 ? 2 : 1) : rawNextB;
        if (axis !== nextAxis) continue;
      }

      const nextHk = hk || (nCell === keyCell ? 1 : 0);
      const nextBf = nCell === crankCell ? (bf ^ 1) : bf;
      const nextState = (nCell << 2) | (nextHk << 1) | nextBf;
      if (!SCRATCH_VISITED[nextState]) {
        SCRATCH_VISITED[nextState] = 1;
        SCRATCH_PARENT[nextState] = cur;
        SCRATCH_CMD[nextState] = di;
        SCRATCH_QUEUE[tail++] = nextState;
      }
    }
  }

  if (goalState === -1) return null;
  const path = [];
  let s = goalState;
  while (s !== startState) {
    path.push(CMD_CH[SCRATCH_CMD[s]]);
    s = SCRATCH_PARENT[s];
  }
  path.reverse();
  return path;
}

/**
 * Compresses a command array like ['R','R','R','D','D'] into loop tokens:
 * [{ type: 'repeat', count: 3, seq: ['R'] }, { type: 'repeat', count: 2, seq: ['D'] }]
 */
export function compressToLoopBlocks(cmds) {
  const blocks = [];
  let i = 0;
  while (i < cmds.length) {
    // Check 2-step repeating pattern first (e.g., R,D,R,D)
    if (i + 3 < cmds.length && cmds[i] === cmds[i + 2] && cmds[i + 1] === cmds[i + 3] && cmds[i] !== cmds[i + 1]) {
      const a = cmds[i];
      const b = cmds[i + 1];
      let reps = 2;
      while (i + (reps + 1) * 2 <= cmds.length && cmds[i + reps * 2] === a && cmds[i + reps * 2 + 1] === b) {
        reps += 1;
      }
      blocks.push({ type: 'repeat', count: reps, seq: [a, b] });
      i += reps * 2;
      continue;
    }
    // Check 1-step repeating run (e.g., R,R,R)
    let run = 1;
    while (i + run < cmds.length && cmds[i + run] === cmds[i]) run += 1;
    if (run >= 2) {
      blocks.push({ type: 'repeat', count: run, seq: [cmds[i]] });
    } else {
      blocks.push({ type: 'step', cmd: cmds[i] });
    }
    i += run;
  }
  return blocks;
}

const ELAPSED_SCENARIOS = [
  'Wind-up parade begins',
  'Acorn bakery oven dings',
  'Clockwork train departs',
  'Gear-polishing alarm rings',
  'Skybridge opens for Sir Clanks',
  'Tea kettle whistles in the tower',
];

function buildClockChallenge(rng, tier, mastery) {
  if (tier === 'core') {
    const hour = rng.int(1, 12);
    const minute = rng.chance(mastery < 0.3 ? 0.35 : 0.55) ? 30 : 0;
    const initHour = ((hour + rng.int(2, 9) - 1) % 12) + 1;
    const initMinute = minute === 0 ? 30 : 0;
    const label = formatClock(hour, minute);
    return {
      mode: 'direct',
      minuteStep: 30,
      targetHour: hour,
      targetMinute: minute,
      initialHour: initHour,
      initialMinute: initMinute,
      prompt: `Wind the Clock Tower to ${label} to wake up Sir Clanks-a-Lot!`,
      spoken: `Set the clock tower to ${hour} ${minute === 0 ? "o'clock" : 'thirty'} to wind up my springs!`,
      badge: minute === 0 ? 'Hour O’Clock' : 'Half-Hour :30',
      clockSig: `${hour}:${minute}`,
    };
  }

  if (tier === 'medium') {
    const hour = rng.int(1, 12);
    const quarterOnly = mastery < 0.35;
    const minutePool = quarterOnly
      ? [0, 15, 30, 45]
      : [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];
    const minute = rng.pick(minutePool);
    const initHour = ((hour + rng.int(2, 8) - 1) % 12) + 1;
    const initMinute = rng.pick([0, 15, 30, 45].filter((m) => m !== minute));
    const label = formatClock(hour, minute);
    return {
      mode: 'direct',
      minuteStep: 5,
      targetHour: hour,
      targetMinute: minute,
      initialHour: initHour,
      initialMinute: initMinute,
      prompt: `Set the Clock Tower precisely to ${label}!`,
      spoken: `Set the clock to ${hour} ${minute === 0 ? "o'clock" : minute < 10 ? `oh ${minute}` : minute}!`,
      badge: minute % 15 === 0 ? 'Quarter-Hour' : '5-Minute Precision',
      clockSig: `${hour}:${minute}`,
    };
  }

  // Extended Hard: elapsed time word problem
  const startHour = rng.int(1, 12);
  const startMinute = rng.pick([0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]);
  const isAfter = rng.chance(0.75);
  const deltaPool = mastery < 0.4 ? [15, 20, 25, 30, 35] : [15, 20, 25, 30, 35, 40, 45, 50, 55, 65, 75];
  const deltaAbs = rng.pick(deltaPool);
  const deltaMinutes = isAfter ? deltaAbs : -deltaAbs;
  const end = addMinutesToClock(startHour, startMinute, deltaMinutes);
  const scenario = rng.pick(ELAPSED_SCENARIOS);
  const startStr = formatClock(startHour, startMinute);
  const dirWord = isAfter ? 'after' : 'before';

  return {
    mode: 'elapsed',
    minuteStep: 5,
    startHour,
    startMinute,
    deltaMinutes,
    targetHour: end.hour,
    targetMinute: end.minute,
    initialHour: startHour,
    initialMinute: startMinute,
    prompt: `${scenario} ${deltaAbs} minutes ${dirWord} ${startStr}. Set the clock!`,
    spoken: `Elapsed time quest! What time is ${deltaAbs} minutes ${dirWord} ${startHour} ${startMinute === 0 ? "o'clock" : startMinute < 10 ? `oh ${startMinute}` : startMinute}?`,
    badge: `Elapsed Time (${isAfter ? '+' : '−'}${deltaAbs} min)`,
    clockSig: `el:${startHour}:${startMinute}:${deltaMinutes}`,
  };
}

function buildCoreGrid(rng, mastery) {
  const size = 5;
  const start = { x: rng.int(0, 1), y: rng.int(0, 4) };
  // Target Manhattan distance 4..6
  const wantDist = mastery < 0.45 ? 4 : rng.int(4, 6);
  const candidates = [];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dist = Math.abs(x - start.x) + Math.abs(y - start.y);
      if (dist === wantDist) candidates.push({ x, y });
    }
  }
  const goal = rng.pick(candidates) || { x: 4, y: 0 };

  const mudCount = rng.int(4, 6);
  const forbidden = new Set([keyOf(start.x, start.y), keyOf(goal.x, goal.y)]);
  const cells = [];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (!forbidden.has(keyOf(x, y))) cells.push({ x, y });
    }
  }

  for (let tries = 0; tries < 24; tries += 1) {
    const mud = rng.shuffle(cells).slice(0, mudCount);
    const grid = { size, start, goal, mud, key: null, door: null, bridges: [], crank: null };
    const path = solveGridBFS(grid);
    if (path && path.length >= 4 && path.length <= 8) {
      return { grid, shortestPath: path };
    }
  }

  const fallbackGrid = { size, start: { x: 0, y: 0 }, goal: { x: 2, y: 2 }, mud: [{ x: 1, y: 0 }, { x: 0, y: 2 }], key: null, door: null, bridges: [], crank: null };
  return { grid: fallbackGrid, shortestPath: solveGridBFS(fallbackGrid) };
}

function buildMediumGrid(rng) {
  const size = 6;
  for (let tries = 0; tries < 40; tries += 1) {
    const start = { x: rng.int(0, 1), y: rng.int(0, size - 1) };
    const goal = { x: size - 1, y: rng.int(0, size - 1) };
    // Place door directly adjacent to goal so unlocking is meaningful, or on a choke point
    const doorCandidates = [
      { x: goal.x - 1, y: goal.y },
      { x: goal.x, y: goal.y > 0 ? goal.y - 1 : goal.y + 1 },
    ];
    const door = rng.pick(doorCandidates);
    const taken = new Set([keyOf(start.x, start.y), keyOf(goal.x, goal.y), keyOf(door.x, door.y)]);

    const free = [];
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        if (!taken.has(keyOf(x, y))) free.push({ x, y });
      }
    }
    const shuffled = rng.shuffle(free);
    const key = shuffled[0];
    const bridgePos = shuffled[1];
    const useCrank = rng.chance(0.5);
    const crank = useCrank ? shuffled[2] : null;
    const bridge = { x: bridgePos.x, y: bridgePos.y, axis: rng.chance(0.5) ? 'H' : 'V' };

    const mudStartIdx = useCrank ? 3 : 2;
    const mud = shuffled.slice(mudStartIdx, mudStartIdx + rng.int(6, 9));

    // Also seal off other direct neighbor of goal with mud when safe so door truly guards goal!
    const otherGoalNeighbor = doorCandidates.find((c) => c.x !== door.x || c.y !== door.y);
    const specialSet = new Set([keyOf(start.x, start.y), keyOf(key.x, key.y), keyOf(bridge.x, bridge.y), ...(crank ? [keyOf(crank.x, crank.y)] : [])]);
    if (otherGoalNeighbor && !specialSet.has(keyOf(otherGoalNeighbor.x, otherGoalNeighbor.y))) {
      if (!mud.some((m) => m.x === otherGoalNeighbor.x && m.y === otherGoalNeighbor.y)) {
        mud.push(otherGoalNeighbor);
      }
    }

    const grid = { size, start, goal, mud, key, door, bridges: [bridge], crank };
    const path = solveGridBFS(grid);
    if (path && path.length >= 6 && path.length <= 16) {
      return { grid, shortestPath: path };
    }
  }

  const fallback = {
    size: 6,
    start: { x: 0, y: 0 },
    goal: { x: 5, y: 5 },
    key: { x: 1, y: 4 },
    door: { x: 4, y: 5 },
    bridges: [{ x: 3, y: 4, axis: 'H' }],
    crank: null,
    mud: [{ x: 5, y: 4 }, { x: 2, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 2 }],
  };
  return { grid: fallback, shortestPath: solveGridBFS(fallback) };
}

function buildHardGrid(rng) {
  const size = 7;
  // Construct a structured corridor/staircase layout that rewards REPEAT N blocks + key-door + bridge!
  for (let tries = 0; tries < 40; tries += 1) {
    const topStart = rng.chance(0.5);
    const start = { x: rng.int(0, 1), y: topStart ? rng.int(0, 1) : rng.int(5, 6) };
    const goal = { x: size - 1, y: topStart ? rng.int(5, 6) : rng.int(0, 1) };
    const door = { x: goal.x - 1, y: goal.y };
    const key = { x: rng.int(2, 4), y: start.y };
    if (keyOf(key.x, key.y) === keyOf(start.x, start.y)) key.x = Math.min(5, start.x + 3);

    const bridge = { x: key.x, y: Math.floor((start.y + goal.y) / 2), axis: 'V' };
    const taken = new Set([
      keyOf(start.x, start.y),
      keyOf(goal.x, goal.y),
      keyOf(door.x, door.y),
      keyOf(key.x, key.y),
      keyOf(bridge.x, bridge.y),
    ]);

    // Guard the vertical neighbor of goal so the door is required
    const guardY = goal.y === 6 ? 5 : goal.y === 0 ? 1 : goal.y - 1;
    const mud = [];
    if (!taken.has(keyOf(goal.x, guardY))) {
      mud.push({ x: goal.x, y: guardY });
      taken.add(keyOf(goal.x, guardY));
    }

    const free = [];
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        if (!taken.has(keyOf(x, y))) free.push({ x, y });
      }
    }
    const extraMud = rng.shuffle(free).slice(0, rng.int(8, 12));
    const grid = {
      size,
      start,
      goal,
      key,
      door,
      bridges: [bridge],
      crank: null,
      mud: [...mud, ...extraMud],
    };
    const path = solveGridBFS(grid);
    if (path && path.length >= 8 && path.length <= 18) {
      const blocks = compressToLoopBlocks(path);
      const hasRepeat = blocks.some((b) => b.type === 'repeat');
      if (hasRepeat) {
        return { grid, shortestPath: path, compactBlocks: blocks };
      }
    }
  }

  const fallback = {
    size: 7,
    start: { x: 0, y: 0 },
    goal: { x: 6, y: 6 },
    key: { x: 3, y: 0 },
    door: { x: 5, y: 6 },
    bridges: [{ x: 3, y: 3, axis: 'V' }],
    crank: null,
    mud: [{ x: 6, y: 5 }, { x: 1, y: 2 }, { x: 2, y: 2 }, { x: 4, y: 2 }, { x: 2, y: 4 }, { x: 4, y: 4 }],
  };
  const path = solveGridBFS(fallback);
  return { grid: fallback, shortestPath: path, compactBlocks: compressToLoopBlocks(path) };
}

export function generateRound(opts = {}) {
  const tier = opts.tier === 'medium' || opts.tier === 'hard' ? opts.tier : 'core';
  const mastery = Number.isFinite(opts.mastery) ? Math.max(0, Math.min(1, opts.mastery)) : 0.25;
  const rng = resolveRng(opts.rng, opts.roundNumber);

  const clock = buildClockChallenge(rng, tier, mastery);
  const built = tier === 'core' ? buildCoreGrid(rng, mastery) : tier === 'medium' ? buildMediumGrid(rng) : buildHardGrid(rng);
  const { grid, shortestPath } = built;
  const compactBlocks = built.compactBlocks || compressToLoopBlocks(shortestPath);

  const mudSig = grid.mud
    .map((m) => `${m.x}.${m.y}`)
    .sort()
    .join('-');
  const signature = `${tier}:${clock.clockSig}:g${grid.size}:${grid.start.x}.${grid.start.y}>${grid.goal.x}.${grid.goal.y}:${mudSig}`;

  return {
    tier,
    skillId: tier === 'hard' ? 'math.time.elapsed' : tier === 'medium' ? 'math.time.5min' : 'math.time.halfhour',
    logicSkillId: tier === 'hard' ? 'logic.loops.repeat' : tier === 'medium' ? 'logic.path.subgoal' : 'logic.path.sequence',
    signature,
    clock,
    grid,
    shortestPath,
    shortestSteps: shortestPath.length,
    compactBlocks,
    allowLoops: tier === 'hard',
  };
}

export function verifyRound(round) {
  if (!round || typeof round !== 'object') return false;
  if (typeof round.signature !== 'string' || round.signature.length < 8) return false;
  const { clock, grid } = round;
  if (!clock || !grid) return false;

  // Verify clock bounds & semantics
  if (!Number.isInteger(clock.targetHour) || clock.targetHour < 1 || clock.targetHour > 12) return false;
  if (!Number.isInteger(clock.targetMinute) || clock.targetMinute < 0 || clock.targetMinute >= 60) return false;
  if (round.tier === 'core' && clock.targetMinute !== 0 && clock.targetMinute !== 30) return false;
  if (clock.targetMinute % 5 !== 0) return false;

  if (clock.mode === 'elapsed') {
    if (!Number.isInteger(clock.startHour) || !Number.isInteger(clock.startMinute) || !Number.isInteger(clock.deltaMinutes)) {
      return false;
    }
    const expected = addMinutesToClock(clock.startHour, clock.startMinute, clock.deltaMinutes);
    if (expected.hour !== clock.targetHour || expected.minute !== clock.targetMinute) return false;
  }

  // Verify grid dimensions per tier
  const expectedSize = round.tier === 'core' ? 5 : round.tier === 'medium' ? 6 : 7;
  if (grid.size !== expectedSize) return false;

  // Constructive BFS reachability check (< 0.3ms)
  const verifiedPath = solveGridBFS(grid);
  if (!Array.isArray(verifiedPath) || verifiedPath.length < 3) return false;
  if (round.shortestSteps !== verifiedPath.length) return false;

  return true;
}

/* ============================================================================
 * Paper-Code & Bug Lab (v0.7) — deterministic seeded debugging puzzles.
 * A tiny grid + a visual arrow program with EXACTLY ONE buggy step. The child
 * spots the wrong step, swaps it from the palette and runs the bot to the goal.
 * Pure functions only (no DOM) so Node tests can import them directly.
 * ========================================================================== */

export const BUGLAB_COMMANDS = {
  U: { cmd: 'U', glyph: '↑', label: 'Up', kind: 'move', dir: 0 },
  R: { cmd: 'R', glyph: '→', label: 'Right', kind: 'move', dir: 1 },
  D: { cmd: 'D', glyph: '↓', label: 'Down', kind: 'move', dir: 2 },
  L: { cmd: 'L', glyph: '←', label: 'Left', kind: 'move', dir: 3 },
  F: { cmd: 'F', glyph: '▲', label: 'Forward', kind: 'forward' },
  TL: { cmd: 'TL', glyph: '↺', label: 'Turn Left', kind: 'turn', turn: -1 },
  TR: { cmd: 'TR', glyph: '↻', label: 'Turn Right', kind: 'turn', turn: 1 },
};

export const BUGLAB_SPECS = {
  core: { size: 4, minMoves: 3, maxMoves: 4, minLen: 3, maxLen: 4, rocks: [2, 3], relative: false },
  medium: { size: 5, minMoves: 5, maxMoves: 6, minLen: 5, maxLen: 6, rocks: [4, 6], relative: false },
  hard: { size: 5, minMoves: 3, maxMoves: 5, minLen: 5, maxLen: 8, rocks: [4, 6], relative: true },
};

const HEADING_WORDS = ['up', 'right', 'down', 'left'];

function normalizeBugTier(tier) {
  return tier === 'medium' || tier === 'hard' ? tier : 'core';
}

export function buglabPalette(tier) {
  return BUGLAB_SPECS[normalizeBugTier(tier)].relative ? ['F', 'TL', 'TR'] : ['U', 'R', 'D', 'L'];
}

/**
 * Executes a Bug Lab program step by step.
 * Returns { ok, crashed, crashReason, crashStep, final, trace } where trace[0] is
 * the start pose and trace[i + 1] is the pose after step i.
 */
export function runBugLabProgram(puzzle, program) {
  const { size, start, goal } = puzzle;
  const rockSet = new Set((puzzle.rocks || []).map((r) => keyOf(r.x, r.y)));
  let x = start.x;
  let y = start.y;
  let h = Number.isInteger(puzzle.startHeading) ? puzzle.startHeading : 1;
  const trace = [{ x, y, heading: h, step: -1 }];
  for (let i = 0; i < program.length; i += 1) {
    const def = BUGLAB_COMMANDS[program[i]];
    if (!def) {
      return { ok: false, crashed: true, crashReason: 'unknown', crashStep: i, final: { x, y, heading: h }, trace };
    }
    if (def.kind === 'turn') {
      h = (h + def.turn + 4) % 4;
      trace.push({ x, y, heading: h, step: i });
      continue;
    }
    const dir = def.kind === 'move' ? def.dir : h;
    if (def.kind === 'move') h = dir;
    const nx = x + DX[dir];
    const ny = y + DY[dir];
    if (nx < 0 || ny < 0 || nx >= size || ny >= size) {
      return { ok: false, crashed: true, crashReason: 'wall', crashStep: i, final: { x, y, heading: h }, trace };
    }
    if (rockSet.has(keyOf(nx, ny))) {
      return { ok: false, crashed: true, crashReason: 'rock', crashStep: i, final: { x, y, heading: h }, trace };
    }
    x = nx;
    y = ny;
    trace.push({ x, y, heading: h, step: i });
  }
  const ok = x === goal.x && y === goal.y;
  return { ok, crashed: false, crashReason: null, crashStep: -1, final: { x, y, heading: h }, trace };
}

function encodeRelative(dirs, startHeading) {
  const out = [];
  let h = startHeading;
  for (const d of dirs) {
    const diff = (d - h + 4) % 4;
    if (diff === 2) return null;
    if (diff === 1) out.push('TR');
    else if (diff === 3) out.push('TL');
    out.push('F');
    h = d;
  }
  return out;
}

/** Lists every single-step swap that makes `program` succeed. */
export function findBugLabFixes(puzzle, program) {
  const palette = puzzle.palette || buglabPalette(puzzle.tier);
  const fixes = [];
  for (let j = 0; j < program.length; j += 1) {
    for (const c of palette) {
      if (c === program[j]) continue;
      const trial = program.slice();
      trial[j] = c;
      if (runBugLabProgram(puzzle, trial).ok) fixes.push({ index: j, cmd: c });
    }
  }
  return fixes;
}

function tryBuildBugLab(rng, tier, spec) {
  const { size } = spec;
  const start = { x: rng.int(0, size - 1), y: rng.int(0, size - 1) };
  const moves = rng.int(spec.minMoves, spec.maxMoves);
  const visited = new Set([keyOf(start.x, start.y)]);
  const path = [{ ...start }];
  const dirs = [];
  let cx = start.x;
  let cy = start.y;
  for (let m = 0; m < moves; m += 1) {
    const options = [0, 1, 2, 3].filter((d) => {
      const nx = cx + DX[d];
      const ny = cy + DY[d];
      return nx >= 0 && ny >= 0 && nx < size && ny < size && !visited.has(keyOf(nx, ny));
    });
    if (options.length === 0) return null;
    // Bias toward straight runs so programs read like real paper-code cards.
    const prev = dirs[dirs.length - 1];
    const d = prev !== undefined && options.includes(prev) && rng.chance(0.45) ? prev : rng.pick(options);
    cx += DX[d];
    cy += DY[d];
    visited.add(keyOf(cx, cy));
    path.push({ x: cx, y: cy });
    dirs.push(d);
  }

  let startHeading = null;
  let correct;
  if (spec.relative) {
    const first = dirs[0];
    startHeading = rng.chance(0.5) ? first : (first + (rng.chance(0.5) ? 1 : 3)) % 4;
    correct = encodeRelative(dirs, startHeading);
    if (!correct) return null;
  } else {
    correct = dirs.map((d) => ['U', 'R', 'D', 'L'][d]);
  }
  if (correct.length < spec.minLen || correct.length > spec.maxLen) return null;

  const goal = path[path.length - 1];
  const adjacent = [];
  const others = [];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const k = keyOf(x, y);
      if (visited.has(k)) continue;
      const touches = path.some((p) => Math.abs(p.x - x) + Math.abs(p.y - y) === 1);
      (touches ? adjacent : others).push({ x, y });
    }
  }
  const rockCount = rng.int(spec.rocks[0], spec.rocks[1]);
  const rocks = [...rng.shuffle(adjacent), ...rng.shuffle(others)].slice(0, rockCount);

  const palette = buglabPalette(tier);
  const base = { tier, size, start, startHeading, goal, rocks, relative: spec.relative, palette };
  if (!runBugLabProgram(base, correct).ok) return null;

  const indices = rng.shuffle(correct.map((_, i) => i));
  for (const bugIndex of indices) {
    for (const alt of rng.shuffle(palette)) {
      if (alt === correct[bugIndex]) continue;
      const buggy = correct.slice();
      buggy[bugIndex] = alt;
      if (runBugLabProgram(base, buggy).ok) continue;
      const fixes = findBugLabFixes(base, buggy);
      if (fixes.length === 1 && fixes[0].index === bugIndex && fixes[0].cmd === correct[bugIndex]) {
        return { ...base, correctProgram: correct, program: buggy, bugIndex, fixCommand: correct[bugIndex] };
      }
    }
  }
  return null;
}

const BUGLAB_FALLBACKS = {
  core: {
    size: 4, start: { x: 0, y: 3 }, startHeading: null, goal: { x: 2, y: 2 },
    rocks: [{ x: 1, y: 2 }, { x: 0, y: 2 }], correctProgram: ['R', 'R', 'U'], program: ['R', 'U', 'U'], bugIndex: 1,
  },
  medium: {
    size: 5, start: { x: 0, y: 4 }, startHeading: null, goal: { x: 3, y: 1 },
    rocks: [{ x: 1, y: 3 }, { x: 0, y: 3 }, { x: 2, y: 2 }, { x: 4, y: 3 }],
    correctProgram: ['R', 'R', 'R', 'U', 'U', 'U'], program: ['R', 'R', 'R', 'U', 'L', 'U'], bugIndex: 4,
  },
  hard: {
    size: 5, start: { x: 0, y: 4 }, startHeading: 1, goal: { x: 2, y: 2 },
    rocks: [{ x: 0, y: 3 }, { x: 1, y: 3 }, { x: 3, y: 3 }, { x: 3, y: 4 }],
    correctProgram: ['F', 'F', 'TL', 'F', 'F'], program: ['F', 'F', 'TR', 'F', 'F'], bugIndex: 2,
  },
};

function finalizeBugLab(p, tier, roundIndex, seed) {
  const rockSig = p.rocks.map((r) => `${r.x}.${r.y}`).sort().join('-');
  return {
    kind: 'buglab',
    tier,
    roundIndex,
    seed: String(seed),
    size: p.size,
    start: { ...p.start },
    startHeading: p.startHeading,
    goal: { ...p.goal },
    rocks: p.rocks.map((r) => ({ x: r.x, y: r.y })),
    relative: BUGLAB_SPECS[tier].relative,
    palette: buglabPalette(tier),
    correctProgram: p.correctProgram.slice(),
    program: p.program.slice(),
    bugIndex: p.bugIndex,
    fixCommand: p.correctProgram[p.bugIndex],
    skillId: tier === 'hard' ? 'logic.debug.turtle' : tier === 'medium' ? 'logic.debug.sequence' : 'logic.debug.single_step',
    signature: `buglab:${tier}:${p.start.x}.${p.start.y}>${p.goal.x}.${p.goal.y}:${p.program.join('')}:b${p.bugIndex}:${rockSig}`,
  };
}

/**
 * Deterministic: identical (tier, roundIndex, seed) => identical puzzle.
 */
export function generateBugLabPuzzle(opts = {}) {
  const tier = normalizeBugTier(opts.tier);
  const roundIndex = Number.isInteger(opts.roundIndex) && opts.roundIndex >= 0 ? opts.roundIndex : 0;
  const seed = opts.seed ?? 'paper-code';
  const spec = BUGLAB_SPECS[tier];
  const rng = createRng(`buglab:${seed}:${tier}:${roundIndex}`);
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const built = tryBuildBugLab(rng, tier, spec);
    if (!built) continue;
    const puzzle = finalizeBugLab(built, tier, roundIndex, seed);
    if (verifyBugLabPuzzle(puzzle)) return puzzle;
  }
  return finalizeBugLab(BUGLAB_FALLBACKS[tier], tier, roundIndex, seed);
}

/**
 * Constructive check: correct program reaches the goal, the shown program differs
 * in exactly one step (bugIndex) and fails, and swapping that step fixes it.
 */
export function verifyBugLabPuzzle(p) {
  if (!p || p.kind !== 'buglab') return false;
  const tier = normalizeBugTier(p.tier);
  if (p.size !== BUGLAB_SPECS[tier].size) return false;
  const inB = (c) => c && Number.isInteger(c.x) && Number.isInteger(c.y) && c.x >= 0 && c.y >= 0 && c.x < p.size && c.y < p.size;
  if (!inB(p.start) || !inB(p.goal)) return false;
  if (p.start.x === p.goal.x && p.start.y === p.goal.y) return false;
  if (!Array.isArray(p.rocks) || !p.rocks.every(inB)) return false;
  if (p.rocks.some((r) => (r.x === p.start.x && r.y === p.start.y) || (r.x === p.goal.x && r.y === p.goal.y))) return false;
  if (!Array.isArray(p.program) || !Array.isArray(p.correctProgram)) return false;
  if (p.program.length !== p.correctProgram.length || p.program.length < 3) return false;
  const palette = buglabPalette(tier);
  if (![...p.program, ...p.correctProgram].every((c) => palette.includes(c))) return false;
  const diffs = p.program.reduce((acc, c, i) => (c !== p.correctProgram[i] ? [...acc, i] : acc), []);
  if (diffs.length !== 1 || diffs[0] !== p.bugIndex) return false;
  if (!runBugLabProgram(p, p.correctProgram).ok) return false;
  if (runBugLabProgram(p, p.program).ok) return false;
  return true;
}

/** Deterministic, spoiler-light Socratic hint ladder (level 0..2). */
export function buglabHint(p, level = 0) {
  const n = p.program.length;
  const stepNo = p.bugIndex + 1;
  if (level <= 0) {
    return p.relative
      ? 'Pretend you are the bot. Point to each card and turn your body the same way. Where do you stop heading toward the acorn?'
      : 'Put your finger on the bot and follow each arrow, one square at a time. Where does it first leave the safe path to the acorn?';
  }
  if (level === 1) {
    const lo = Math.max(1, stepNo - 1);
    const hi = Math.min(n, stepNo + 1);
    return `Look closely at steps ${lo} to ${hi}. Does every one of them move the bot closer to the acorn without bumping anything?`;
  }
  const facing = p.relative && Number.isInteger(p.startHeading) ? ` The bot starts facing ${HEADING_WORDS[p.startHeading]}.` : '';
  return `Step ${stepNo} looks a little buggy. Which card would keep the bot on a safe path there?${facing}`;
}
