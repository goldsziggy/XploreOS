/**
 * Frankie's Lunchbox Lab — Pure Procedural Math Round Generator (v0.5)
 * Zero DOM / browser globals: directly importable by Node.js tests and browser UI.
 */

import { createRng } from '../_sdk/procedural-director.js';

export const SNACKS = [
  { id: 'pickle', emoji: '🥒', name: 'Giggle Pickle', short: 'Pickle', val: 1, color: '#22c55e' },
  { id: 'cheese', emoji: '🧀', name: 'Cheddar Slab', short: 'Cheese', val: 2, color: '#f59e0b' },
  { id: 'tomato', emoji: '🍅', name: 'Boing Tomato', short: 'Tomato', val: 3, color: '#ef4444' },
  { id: 'patty', emoji: '🥪', name: 'Mega Patty', short: 'Patty', val: 5, color: '#b45309' },
  { id: 'stack10', emoji: '🍔', name: 'Ten-Tower', short: '10-Stack', val: 10, color: '#38bdf8' },
  { id: 'crate20', emoji: '🍱', name: 'Bento Box', short: '20-Box', val: 20, color: '#a855f7' },
];

const CORE_PANTRY = SNACKS.slice(0, 4); // 1, 2, 3, 5
const MEDIUM_PANTRY = SNACKS.slice(0, 5); // 1, 2, 3, 5, 10
const HARD_PANTRY = SNACKS.slice(0, 6); // 1, 2, 3, 5, 10, 20

const CUSTOMERS = [
  { name: 'Frankie', emoji: '🐶' },
  { name: 'Captain Crunch', emoji: '🦊' },
  { name: 'Chef Barnaby', emoji: '🐻' },
  { name: 'Pip the Penguin', emoji: '🐧' },
  { name: 'Mochi the Cat', emoji: '🐱' },
  { name: 'Waffles the Frog', emoji: '🐸' },
];

const DISH_ADJECTIVES = [
  'Wobbly',
  'Supersonic',
  'Crunchy',
  'Turbo',
  'Giggly',
  'Sky-High',
  'Mighty',
  'Cosmic',
];

export function decomposeIntoSnacks(amount, pantry) {
  const sorted = [...pantry].sort((a, b) => b.val - a.val);
  const stack = [];
  let rem = Math.max(0, Math.floor(amount));
  for (const item of sorted) {
    while (rem >= item.val) {
      stack.push(item);
      rem -= item.val;
    }
  }
  return stack;
}

function resolveRng(rng, roundNumber) {
  if (rng && typeof rng.int === 'function' && typeof rng.pick === 'function') return rng;
  return createRng(`lunchbox-fallback:${roundNumber ?? 1}:${Date.now()}`);
}

function generateCore(rng, mastery) {
  const isSub = rng.chance(0.45);
  const maxTotal = mastery < 0.35 ? 12 : mastery < 0.7 ? 16 : 20;
  const customer = rng.pick(CUSTOMERS);
  const adj = rng.pick(DISH_ADJECTIVES);

  if (!isSub) {
    const a = rng.int(1, Math.max(3, maxTotal - 2));
    const b = rng.int(1, Math.min(12, maxTotal - a));
    const target = a + b;
    const eq = `${a} + ${b} = ?`;
    return {
      tier: 'core',
      kind: 'add',
      skillId: 'math.add.within20',
      signature: `core:add:${a}:${b}`,
      customer,
      dishTitle: `${adj} Stack`,
      a,
      b,
      target,
      startTotal: 0,
      startStack: [],
      refTotal: null,
      refStack: [],
      equation: eq,
      prompt: `Stack ${a} + ${b} snack points on the plate!`,
      spoken: `${customer.name} ordered ${a} plus ${b} snack points! Stack the sandwich blocks to match.`,
      pantry: CORE_PANTRY,
      hintText: `Start with ${a}, then count on ${b} more to reach the order.`,
    };
  }

  const a = rng.int(Math.max(4, Math.floor(maxTotal * 0.4)), maxTotal);
  const b = rng.int(1, a - 1);
  const target = a - b;
  const startStack = decomposeIntoSnacks(a, CORE_PANTRY);
  const eq = `${a} − ${b} = ?`;
  return {
    tier: 'core',
    kind: 'sub',
    skillId: 'math.sub.within20',
    signature: `core:sub:${a}:${b}`,
    customer,
    dishTitle: `${adj} Trim`,
    a,
    b,
    target,
    startTotal: a,
    startStack,
    refTotal: null,
    refStack: [],
    equation: eq,
    prompt: `Plate has ${a}! Remove ${b} snack points so ${a} − ${b} stay!`,
    spoken: `${customer.name} has ${a} on the plate, and wants ${b} taken away! What is ${a} minus ${b}?`,
    pantry: CORE_PANTRY,
    hintText: `Start at ${a} and take away ${b}. Tap slices on the plate to pop them off!`,
  };
}

function generateMedium(rng, mastery) {
  const customer = rng.pick(CUSTOMERS);
  const adj = rng.pick(DISH_ADJECTIVES);
  const roll = rng.next();

  // 1. Missing addend: a + ? = total
  if (roll < 0.34) {
    const maxSum = mastery < 0.4 ? 20 : 30;
    const a = rng.int(3, Math.floor(maxSum * 0.65));
    const missing = rng.int(2, maxSum - a);
    const total = a + missing;
    return {
      tier: 'medium',
      kind: 'missing-addend',
      skillId: 'math.missing.addend',
      signature: `medium:miss:${a}:${total}`,
      customer,
      dishTitle: `${adj} Mystery Fill`,
      a,
      b: missing,
      total,
      target: missing,
      startTotal: 0,
      startStack: [],
      refTotal: a,
      refStack: decomposeIntoSnacks(a, MEDIUM_PANTRY),
      refLabel: `Base Tray (${a})`,
      equation: `${a} + ? = ${total}`,
      prompt: `Tray already has ${a}. Add ? more to hit ${total}!`,
      spoken: `Mystery order! ${a} plus how many more makes ${total}? Build the missing piece on your plate!`,
      pantry: MEDIUM_PANTRY,
      hintText: `Count up from ${a} to ${total}. How many more snack points do you need?`,
    };
  }

  // 2. Three-ingredient sum: a + b + c = ?
  if (roll < 0.67) {
    const cap = mastery < 0.45 ? 9 : 14;
    const a = rng.int(2, cap);
    const b = rng.int(2, cap);
    const c = rng.int(1, Math.min(cap, 38 - a - b));
    const target = a + b + c;
    return {
      tier: 'medium',
      kind: 'three-sum',
      skillId: 'math.add.three',
      signature: `medium:sum3:${a}:${b}:${c}`,
      customer,
      dishTitle: `${adj} Triple Decker`,
      a,
      b,
      c,
      target,
      startTotal: 0,
      startStack: [],
      refTotal: null,
      refStack: [],
      equation: `${a} + ${b} + ${c} = ?`,
      prompt: `Triple order! Build ${a} + ${b} + ${c} on the plate!`,
      spoken: `Triple decker order! Add ${a}, plus ${b}, plus ${c}!`,
      pantry: MEDIUM_PANTRY,
      hintText: `Try adding two numbers that are easy first, like ${a} + ${b} = ${a + b}, then add ${c}.`,
    };
  }

  // 3. Balance two stacks: Stack A == Stack B
  const leftA = rng.int(4, mastery < 0.5 ? 12 : 18);
  const leftB = rng.int(3, mastery < 0.5 ? 12 : 18);
  const leftTotal = leftA + leftB;
  const rightStart = rng.chance(0.55) ? rng.int(1, Math.max(2, leftTotal - 3)) : 0;
  return {
    tier: 'medium',
    kind: 'balance',
    skillId: 'math.balance.stacks',
    signature: `medium:bal:${leftA}:${leftB}:${rightStart}`,
    customer,
    dishTitle: `${adj} Balance Twin`,
    leftA,
    leftB,
    target: leftTotal,
    startTotal: rightStart,
    startStack: decomposeIntoSnacks(rightStart, MEDIUM_PANTRY),
    refTotal: leftTotal,
    refStack: decomposeIntoSnacks(leftTotal, MEDIUM_PANTRY),
    refLabel: `Stack A (${leftA} + ${leftB})`,
    equation: `Stack A (${leftA} + ${leftB}) = Stack B`,
    prompt: `Make Stack B equal to Stack A (${leftA} + ${leftB})!`,
    spoken: `Balance the lunch trays! Stack A has ${leftA} plus ${leftB}. Make Stack B match it exactly!`,
    pantry: MEDIUM_PANTRY,
    hintText: `First find Stack A: ${leftA} + ${leftB}. Then build Stack B up to the exact same total.`,
  };
}

function generateHard(rng, mastery) {
  const customer = rng.pick(CUSTOMERS);
  const adj = rng.pick(DISH_ADJECTIVES);
  const roll = rng.next();

  // 1. 2-digit mental addition with regrouping (ones sum >= 10, total <= 100)
  if (roll < 0.35) {
    const aOnes = rng.int(2, 9);
    const bOnes = rng.int(Math.max(10 - aOnes, 1), 9);
    const maxTensSum = mastery < 0.5 ? 7 : 8;
    const aTens = rng.int(1, maxTensSum - 1);
    const bTens = rng.int(1, maxTensSum - aTens);
    const a = aTens * 10 + aOnes;
    const b = bTens * 10 + bOnes;
    const target = a + b;
    return {
      tier: 'hard',
      kind: 'regroup-add',
      skillId: 'math.add.regroup100',
      signature: `hard:radd:${a}:${b}`,
      customer,
      dishTitle: `${adj} Carry-Over Feast`,
      a,
      b,
      target,
      startTotal: 0,
      startStack: [],
      refTotal: null,
      refStack: [],
      equation: `${a} + ${b} = ?`,
      prompt: `Regroup & stack ${a} + ${b} on Frankie's platter!`,
      spoken: `Chef challenge! Use mental regrouping to stack ${a} plus ${b}!`,
      pantry: HARD_PANTRY,
      hintText: `Add the tens (${aTens * 10} + ${bTens * 10} = ${(aTens + bTens) * 10}) and the ones (${aOnes} + ${bOnes} = ${aOnes + bOnes}), then combine!`,
    };
  }

  // 2. 2-digit mental subtraction with regrouping (aOnes < bOnes)
  if (roll < 0.7) {
    const aOnes = rng.int(0, 7);
    const bOnes = rng.int(aOnes + 1, 9);
    const aTens = rng.int(3, mastery < 0.5 ? 7 : 9);
    const bTens = rng.int(1, aTens - 2);
    const a = aTens * 10 + aOnes;
    const b = bTens * 10 + bOnes;
    const target = a - b;
    return {
      tier: 'hard',
      kind: 'regroup-sub',
      skillId: 'math.sub.regroup100',
      signature: `hard:rsub:${a}:${b}`,
      customer,
      dishTitle: `${adj} Borrow Burger`,
      a,
      b,
      target,
      startTotal: 0,
      startStack: [],
      refTotal: null,
      refStack: [],
      equation: `${a} − ${b} = ?`,
      prompt: `Regroup & build the answer to ${a} − ${b}!`,
      spoken: `Subtraction challenge! What is ${a} minus ${b}? Build the exact snack total!`,
      pantry: HARD_PANTRY,
      hintText: `Subtract ${bTens * 10} from ${a} first to get ${a - bTens * 10}, then subtract ${bOnes} more!`,
    };
  }

  // 3. Inequality order: Stack A > Stack B by D (or < by D)
  const cmp = rng.chance(0.65) ? '>' : '<';
  const diff = rng.int(6, mastery < 0.5 ? 18 : 28);
  let refTotal;
  let target;
  if (cmp === '>') {
    refTotal = rng.int(14, 96 - diff);
    target = refTotal + diff;
  } else {
    refTotal = rng.int(diff + 12, 92);
    target = refTotal - diff;
  }
  const startA = rng.chance(0.45) ? rng.int(5, Math.min(25, Math.max(6, target - 5))) : 0;
  const word = cmp === '>' ? 'MORE than' : 'LESS than';
  return {
    tier: 'hard',
    kind: 'inequality',
    skillId: 'math.compare.difference',
    signature: `hard:ineq:${cmp}:${refTotal}:${diff}:${startA}`,
    customer,
    dishTitle: `${adj} Inequality Platter`,
    cmp,
    diff,
    target,
    startTotal: startA,
    startStack: decomposeIntoSnacks(startA, HARD_PANTRY),
    refTotal,
    refStack: decomposeIntoSnacks(refTotal, HARD_PANTRY),
    refLabel: `Stack B (${refTotal})`,
    equation: `Stack A ${cmp} Stack B (${refTotal}) by ${diff}`,
    prompt: `Make Stack A ${diff} ${word} Stack B (${refTotal})!`,
    spoken: `VIP order! Stack B has ${refTotal}. Build Stack A so it has ${diff} ${word} Stack B!`,
    pantry: HARD_PANTRY,
    hintText:
      cmp === '>'
        ? `Stack A needs to be bigger: compute ${refTotal} + ${diff}.`
        : `Stack A needs to be smaller: compute ${refTotal} − ${diff}.`,
  };
}

export function generateRound(opts = {}) {
  const tier = opts.tier === 'medium' || opts.tier === 'hard' ? opts.tier : 'core';
  const mastery = Number.isFinite(opts.mastery) ? Math.max(0, Math.min(1, opts.mastery)) : 0.25;
  const rng = resolveRng(opts.rng, opts.roundNumber);

  if (tier === 'core') return generateCore(rng, mastery);
  if (tier === 'medium') return generateMedium(rng, mastery);
  return generateHard(rng, mastery);
}

function canBuildAmount(target, pantry) {
  if (!Number.isInteger(target) || target < 0) return false;
  if (!Array.isArray(pantry) || pantry.length === 0) return false;
  const vals = pantry.map((p) => p?.val).filter((v) => Number.isInteger(v) && v > 0);
  if (vals.length !== pantry.length) return false;
  if (vals.includes(1)) return true;
  const dp = new Uint8Array(target + 1);
  dp[0] = 1;
  for (let i = 1; i <= target; i += 1) {
    for (const v of vals) {
      if (i >= v && dp[i - v]) {
        dp[i] = 1;
        break;
      }
    }
  }
  return dp[target] === 1;
}

export function verifyRound(round) {
  if (!round || typeof round !== 'object') return false;
  if (typeof round.signature !== 'string' || round.signature.length < 4) return false;
  if (typeof round.equation !== 'string' || !round.equation) return false;
  if (typeof round.spoken !== 'string' || !round.spoken) return false;
  if (!Number.isInteger(round.target) || round.target < 1 || round.target > 100) return false;
  if (!canBuildAmount(round.target, round.pantry)) return false;

  const startSum = Array.isArray(round.startStack)
    ? round.startStack.reduce((acc, item) => acc + (Number(item?.val) || 0), 0)
    : -1;
  if (startSum !== round.startTotal) return false;

  switch (round.kind) {
    case 'add':
      return (
        Number.isInteger(round.a) &&
        Number.isInteger(round.b) &&
        round.a >= 1 &&
        round.b >= 1 &&
        round.a + round.b === round.target &&
        round.target <= 20
      );
    case 'sub':
      return (
        Number.isInteger(round.a) &&
        Number.isInteger(round.b) &&
        round.a <= 20 &&
        round.b >= 1 &&
        round.a - round.b === round.target &&
        round.startTotal === round.a
      );
    case 'missing-addend':
      return (
        Number.isInteger(round.a) &&
        Number.isInteger(round.total) &&
        round.a >= 1 &&
        round.a + round.target === round.total &&
        round.refTotal === round.a
      );
    case 'three-sum':
      return (
        Number.isInteger(round.a) &&
        Number.isInteger(round.b) &&
        Number.isInteger(round.c) &&
        round.a + round.b + round.c === round.target
      );
    case 'balance':
      return (
        Number.isInteger(round.leftA) &&
        Number.isInteger(round.leftB) &&
        round.leftA + round.leftB === round.target &&
        round.refTotal === round.target &&
        round.startTotal < round.target
      );
    case 'regroup-add':
      return (
        Number.isInteger(round.a) &&
        Number.isInteger(round.b) &&
        round.a >= 10 &&
        round.b >= 10 &&
        round.a + round.b === round.target &&
        round.target <= 100 &&
        (round.a % 10) + (round.b % 10) >= 10
      );
    case 'regroup-sub':
      return (
        Number.isInteger(round.a) &&
        Number.isInteger(round.b) &&
        round.a >= 20 &&
        round.b >= 10 &&
        round.a - round.b === round.target &&
        round.a % 10 < round.b % 10
      );
    case 'inequality':
      if (round.cmp !== '>' && round.cmp !== '<') return false;
      if (!Number.isInteger(round.refTotal) || !Number.isInteger(round.diff) || round.diff < 2) return false;
      return round.cmp === '>'
        ? round.target - round.refTotal === round.diff
        : round.refTotal - round.target === round.diff;
    default:
      return false;
  }
}
