/**
 * Quartermaster's Galley — Pure Procedural Generator & Constructive Verifier.
 * Zero DOM access; importable in both browser ES modules and Node.js test suites.
 *
 * Units system for exact integer fraction math:
 *   LCM(2, 3, 4, 6, 8) = 24 units per 1 whole crate.
 *   1/2 = 12, 1/3 = 8, 1/4 = 6, 1/6 = 4, 1/8 = 3.
 */

import { createRng } from '../_sdk/procedural-director.js';

export const UNIT_BASE = 24;
export const TILE_DENOMS = [2, 3, 4, 6, 8];
export const DENOM_TO_UNITS = { 2: 12, 3: 8, 4: 6, 6: 4, 8: 3 };

export const COINS = [
  { cents: 1, id: 'penny', name: 'Penny', label: '1¢', kind: 'coin', pipCount: 1 },
  { cents: 5, id: 'nickel', name: 'Nickel', label: '5¢', kind: 'coin', pipCount: 5 },
  { cents: 10, id: 'dime', name: 'Dime', label: '10¢', kind: 'coin', pipCount: 10 },
  { cents: 25, id: 'quarter', name: 'Quarter', label: '25¢', kind: 'coin', pipCount: 25 },
  { cents: 100, id: 'dollar', name: 'Dollar Bill', label: '$1', kind: 'bill', pipCount: 100 },
];

const PROVISIONS = [
  { id: 'oats', name: 'Honey Oats', icon: '🥣' },
  { id: 'biscuits', name: 'Sea Biscuits', icon: '🍪' },
  { id: 'apples', name: 'Orchard Apples', icon: '🍎' },
  { id: 'cheese', name: 'Cheddar Wheel', icon: '🧀' },
  { id: 'berries', name: 'Trail Berries', icon: '🫐' },
  { id: 'bread', name: 'Galley Loaf', icon: '🍞' },
  { id: 'pretzels', name: 'Salt Pretzels', icon: '🥨' },
  { id: 'pears', name: 'Spiced Pears', icon: '🍐' },
  { id: 'cocoa', name: 'Cocoa Packs', icon: '☕' },
  { id: 'carrots', name: 'Crisp Carrots', icon: '🥕' },
  { id: 'honey', name: 'Clover Honey', icon: '🍯' },
  { id: 'raisins', name: 'Sun Raisins', icon: '🍇' },
];

const RECEIPT_ITEMS = [
  'Apple Tart', 'Warm Cocoa', 'Hardtack Tin', 'Oat Bar', 'Berry Jam',
  'Cheese Wedge', 'Honey Biscuit', 'Trail Mix', 'Pear Slice', 'Ginger Snap',
  'Cider Cup', 'Raisin Roll', 'Pretzel Knot', 'Corn Muffin', 'Maple Cookie',
];

export function gcd(a, b) {
  let x = Math.abs(Math.trunc(a));
  let y = Math.abs(Math.trunc(b));
  while (y) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

export function simplifyFraction(num, den) {
  const g = gcd(num, den);
  return { num: num / g, den: den / g };
}

export function formatFraction(num, den) {
  const s = simplifyFraction(num, den);
  if (s.num === 0) return '0';
  if (s.den === 1) return `${s.num} whole`;
  if (s.num > s.den) {
    const wholes = Math.floor(s.num / s.den);
    const rem = s.num % s.den;
    return `${wholes} ${rem}/${s.den}`;
  }
  return `${s.num}/${s.den}`;
}

export function formatCents(cents) {
  const v = Math.round(Number(cents) || 0);
  if (v >= 100) {
    const dollars = Math.floor(v / 100);
    const rem = v % 100;
    return `$${dollars}.${String(rem).padStart(2, '0')}`;
  }
  return `${v}¢`;
}

/**
 * Constructive exact integer DP solver for the fractional provision tray.
 * Returns an array of denominators (e.g. [4, 4]) summing to `targetUnits`, or null.
 */
export function solveFractionTray(targetUnits, allowedDenoms = TILE_DENOMS, minTiles = 1, maxTiles = 16) {
  const target = Math.trunc(targetUnits);
  if (!Number.isFinite(target) || target <= 0 || target > UNIT_BASE * 2) return null;
  const usable = allowedDenoms.filter((d) => DENOM_TO_UNITS[d] > 0);
  if (usable.length === 0) return null;

  // dp[k][u] = denom used to reach units u using exactly k tiles
  const dp = Array.from({ length: maxTiles + 1 }, () => new Int16Array(target + 1).fill(-1));
  dp[0][0] = 0;

  for (let k = 1; k <= maxTiles; k += 1) {
    for (let u = 1; u <= target; u += 1) {
      for (let i = 0; i < usable.length; i += 1) {
        const d = usable[i];
        const du = DENOM_TO_UNITS[d];
        if (u >= du && dp[k - 1][u - du] !== -1) {
          dp[k][u] = d;
          break;
        }
      }
    }
    if (k >= minTiles && dp[k][target] !== -1) {
      const sol = [];
      let rem = target;
      for (let step = k; step > 0; step -= 1) {
        const d = dp[step][rem];
        if (d <= 0) return null;
        sol.push(d);
        rem -= DENOM_TO_UNITS[d];
      }
      return rem === 0 ? sol : null;
    }
  }
  return null;
}

/**
 * Constructive exact dynamic-programming solver for US coins/bills.
 * When `exactCount` is an integer, finds a multiset of EXACTLY `exactCount`
 * coins from `allowedCents` summing to `targetCents`, or returns null.
 * When `exactCount` is null, finds a minimum-coin solution.
 */
export function solveExactCoinsDP(targetCents, allowedCents = [1, 5, 10, 25, 100], exactCount = null) {
  const target = Math.trunc(targetCents);
  if (!Number.isFinite(target) || target <= 0 || target > 250) return null;
  const coins = [...new Set(allowedCents.filter((c) => Number.isInteger(c) && c > 0))].sort((a, b) => b - a);
  if (coins.length === 0) return null;

  if (exactCount === null || exactCount === undefined) {
    const INF = 1e9;
    const minC = new Int32Array(target + 1).fill(INF);
    const prevCoin = new Int16Array(target + 1).fill(-1);
    minC[0] = 0;
    for (let amt = 1; amt <= target; amt += 1) {
      for (let i = 0; i < coins.length; i += 1) {
        const c = coins[i];
        if (amt >= c && minC[amt - c] + 1 < minC[amt]) {
          minC[amt] = minC[amt - c] + 1;
          prevCoin[amt] = c;
        }
      }
    }
    if (minC[target] >= INF) return null;
    const sol = [];
    let cur = target;
    while (cur > 0) {
      const c = prevCoin[cur];
      if (c <= 0) return null;
      sol.push(c);
      cur -= c;
    }
    return sol;
  }

  const K = Math.trunc(exactCount);
  if (!Number.isInteger(K) || K <= 0 || K > 20) return null;
  // dp[k][amt] = coin chosen at step k to arrive at amt, or -1
  const dp = Array.from({ length: K + 1 }, () => new Int16Array(target + 1).fill(-1));
  dp[0][0] = 0;
  for (let k = 1; k <= K; k += 1) {
    const prev = dp[k - 1];
    const curr = dp[k];
    for (let i = 0; i < coins.length; i += 1) {
      const c = coins[i];
      for (let amt = c; amt <= target; amt += 1) {
        if (curr[amt] === -1 && prev[amt - c] !== -1) {
          curr[amt] = c;
        }
      }
    }
  }
  if (dp[K][target] === -1) return null;
  const sol = [];
  let rem = target;
  for (let k = K; k > 0; k -= 1) {
    const c = dp[k][rem];
    if (c <= 0) return null;
    sol.push(c);
    rem -= c;
  }
  return rem === 0 ? sol.sort((a, b) => b - a) : null;
}

/**
 * Finds all feasible exact coin counts in [minK..maxK] for a jammed-chute puzzle.
 */
function feasibleCoinCounts(targetCents, allowedCents, minK = 3, maxK = 11) {
  const target = Math.trunc(targetCents);
  const coins = [...new Set(allowedCents.filter((c) => c > 0 && c <= target))];
  const dp = Array.from({ length: maxK + 1 }, () => new Uint8Array(target + 1));
  dp[0][0] = 1;
  const counts = [];
  for (let k = 1; k <= maxK; k += 1) {
    const prev = dp[k - 1];
    const curr = dp[k];
    for (let i = 0; i < coins.length; i += 1) {
      const c = coins[i];
      for (let amt = c; amt <= target; amt += 1) {
        if (prev[amt - c]) curr[amt] = 1;
      }
    }
    if (k >= minK && curr[target]) counts.push(k);
  }
  return counts;
}

const CORE_FRACTIONS_EARLY = [
  { num: 1, den: 2, units: 12 },
  { num: 1, den: 4, units: 6 },
  { num: 3, den: 4, units: 18 },
  { num: 1, den: 1, units: 24 },
  { num: 2, den: 4, units: 12 },
  { num: 1, den: 3, units: 8 },
  { num: 2, den: 3, units: 16 },
];

const CORE_FRACTIONS_ALL = [
  ...CORE_FRACTIONS_EARLY,
  { num: 1, den: 6, units: 4 },
  { num: 5, den: 6, units: 20 },
  { num: 1, den: 8, units: 3 },
  { num: 3, den: 8, units: 9 },
  { num: 5, den: 8, units: 15 },
  { num: 7, den: 8, units: 21 },
];

const MEDIUM_EQUIV_SWAPS = [
  { label: '1/2', num: 1, den: 2, units: 12, locked: [2], crates: 1, hint: 'Two 1/4 slices (or three 1/6, or four 1/8) equal 1/2!' },
  { label: '1/2', num: 1, den: 2, units: 12, locked: [2, 4], crates: 1, hint: 'Try 1/6 or 1/8 slices to build 1/2!' },
  { label: '1/2', num: 1, den: 2, units: 12, locked: [2, 8], crates: 1, hint: 'Two 1/4 or three 1/6 slices make 1/2!' },
  { label: '1/3', num: 1, den: 3, units: 8, locked: [3], crates: 1, hint: 'Two 1/6 slices make 1/3!' },
  { label: '2/3', num: 2, den: 3, units: 16, locked: [3], crates: 1, hint: 'Four 1/6 slices (or 1/2 + 1/6) make 2/3!' },
  { label: '1/4', num: 1, den: 4, units: 6, locked: [4], crates: 1, hint: 'Two 1/8 slices make 1/4!' },
  { label: '3/4', num: 3, den: 4, units: 18, locked: [4], crates: 1, hint: 'Use 1/2 + two 1/8 slices (or six 1/8 slices)!' },
  { label: '3/4', num: 3, den: 4, units: 18, locked: [2], crates: 1, hint: 'Three 1/4 slices make 3/4!' },
  { label: '5/6', num: 5, den: 6, units: 20, locked: [3], crates: 1, hint: 'Use 1/2 + two 1/6 slices (or five 1/6 slices)!' },
  { label: '5/8', num: 5, den: 8, units: 15, locked: [2], crates: 1, hint: 'Two 1/4 slices + one 1/8 slice equal 5/8!' },
  { label: '7/8', num: 7, den: 8, units: 21, locked: [2], crates: 1, hint: 'Three 1/4 slices + one 1/8 slice equal 7/8!' },
  { label: '1 whole', num: 1, den: 1, units: 24, locked: [2], crates: 1, hint: 'Four 1/4 slices or three 1/3 slices fill 1 whole!' },
  { label: '1 whole', num: 1, den: 1, units: 24, locked: [2, 4], crates: 1, hint: 'Three 1/3 slices or six 1/6 slices fill 1 whole!' },
  { label: '1 1/4', num: 5, den: 4, units: 30, locked: [4], crates: 2, hint: 'Pack 1 whole plus two 1/8 slices!' },
  { label: '1 1/2', num: 3, den: 2, units: 36, locked: [2], crates: 2, hint: 'Six 1/4 slices make 1 1/2 crates!' },
  { label: '1 1/3', num: 4, den: 3, units: 32, locked: [3], crates: 2, hint: 'Pack 1 whole plus two 1/6 slices!' },
];

const HARD_RECIPES = [
  { op: 'double', baseLabel: '3/8', factorText: 'DOUBLE (× 2)', targetNum: 3, targetDen: 4, units: 18, crates: 1, locked: [], hint: '2 × 3/8 = 6/8 = 3/4 crate.' },
  { op: 'double', baseLabel: '1/4', factorText: 'DOUBLE (× 2)', targetNum: 1, targetDen: 2, units: 12, crates: 1, locked: [2], hint: '2 × 1/4 = 1/2 — build it without the 1/2 tile!' },
  { op: 'double', baseLabel: '1/3', factorText: 'DOUBLE (× 2)', targetNum: 2, targetDen: 3, units: 16, crates: 1, locked: [], hint: '2 × 1/3 = 2/3 crate.' },
  { op: 'double', baseLabel: '2/3', factorText: 'DOUBLE (× 2)', targetNum: 4, targetDen: 3, units: 32, crates: 2, locked: [], hint: '2 × 2/3 = 4/3 = 1 1/3 crates.' },
  { op: 'double', baseLabel: '3/4', factorText: 'DOUBLE (× 2)', targetNum: 3, targetDen: 2, units: 36, crates: 2, locked: [], hint: '2 × 3/4 = 6/4 = 1 1/2 crates.' },
  { op: 'double', baseLabel: '5/8', factorText: 'DOUBLE (× 2)', targetNum: 5, targetDen: 4, units: 30, crates: 2, locked: [], hint: '2 × 5/8 = 10/8 = 1 1/4 crates.' },
  { op: 'double', baseLabel: '7/8', factorText: 'DOUBLE (× 2)', targetNum: 7, targetDen: 4, units: 42, crates: 2, locked: [], hint: '2 × 7/8 = 14/8 = 1 3/4 crates.' },
  { op: 'double', baseLabel: '5/6', factorText: 'DOUBLE (× 2)', targetNum: 5, targetDen: 3, units: 40, crates: 2, locked: [], hint: '2 × 5/6 = 10/6 = 1 2/3 crates.' },
  { op: 'double', baseLabel: '1/6', factorText: 'DOUBLE (× 2)', targetNum: 1, targetDen: 3, units: 8, crates: 1, locked: [3], hint: '2 × 1/6 = 1/3 (use 1/6 tiles!).' },
  { op: 'double', baseLabel: '3/6', factorText: 'DOUBLE (× 2)', targetNum: 1, targetDen: 1, units: 24, crates: 1, locked: [2], hint: '2 × 3/6 = 1 whole crate!' },
  { op: 'half', baseLabel: '2/3', factorText: 'HALF (÷ 2)', targetNum: 1, targetDen: 3, units: 8, crates: 1, locked: [], hint: 'Half of 2/3 is 1/3 crate.' },
  { op: 'half', baseLabel: '3/4', factorText: 'HALF (÷ 2)', targetNum: 3, targetDen: 8, units: 9, crates: 1, locked: [], hint: 'Half of 3/4 (= 6/8) is 3/8 crate.' },
  { op: 'half', baseLabel: '1/2', factorText: 'HALF (÷ 2)', targetNum: 1, targetDen: 4, units: 6, crates: 1, locked: [4], hint: 'Half of 1/2 is 1/4 = two 1/8 slices!' },
  { op: 'half', baseLabel: '1/3', factorText: 'HALF (÷ 2)', targetNum: 1, targetDen: 6, units: 4, crates: 1, locked: [], hint: 'Half of 1/3 is 1/6 crate.' },
  { op: 'half', baseLabel: '1/4', factorText: 'HALF (÷ 2)', targetNum: 1, targetDen: 8, units: 3, crates: 1, locked: [], hint: 'Half of 1/4 is 1/8 crate.' },
  { op: 'half', baseLabel: '4/6', factorText: 'HALF (÷ 2)', targetNum: 1, targetDen: 3, units: 8, crates: 1, locked: [], hint: 'Half of 4/6 is 2/6 = 1/3 crate.' },
  { op: 'half', baseLabel: '6/8', factorText: 'HALF (÷ 2)', targetNum: 3, targetDen: 8, units: 9, crates: 1, locked: [], hint: 'Half of 6/8 is 3/8 crate.' },
  { op: 'half', baseLabel: '1 1/2', factorText: 'HALF (÷ 2)', targetNum: 3, targetDen: 4, units: 18, crates: 1, locked: [], hint: 'Half of 1 1/2 (= 6/4) is 3/4 crate.' },
  { op: 'half', baseLabel: '1 1/3', factorText: 'HALF (÷ 2)', targetNum: 2, targetDen: 3, units: 16, crates: 1, locked: [], hint: 'Half of 1 1/3 (= 4/3) is 2/3 crate.' },
  { op: 'triple', baseLabel: '1/4', factorText: 'TRIPLE (× 3)', targetNum: 3, targetDen: 4, units: 18, crates: 1, locked: [], hint: '3 × 1/4 = 3/4 crate.' },
  { op: 'triple', baseLabel: '1/6', factorText: 'TRIPLE (× 3)', targetNum: 1, targetDen: 2, units: 12, crates: 1, locked: [2], hint: '3 × 1/6 = 3/6 = 1/2 crate!' },
  { op: 'triple', baseLabel: '3/8', factorText: 'TRIPLE (× 3)', targetNum: 9, targetDen: 8, units: 27, crates: 2, locked: [], hint: '3 × 3/8 = 9/8 = 1 1/8 crates.' },
  { op: 'triple', baseLabel: '1/2', factorText: 'TRIPLE (× 3)', targetNum: 3, targetDen: 2, units: 36, crates: 2, locked: [], hint: '3 × 1/2 = 1 1/2 crates.' },
  { op: 'triple', baseLabel: '5/8', factorText: 'TRIPLE (× 3)', targetNum: 15, targetDen: 8, units: 45, crates: 2, locked: [], hint: '3 × 5/8 = 15/8 = 1 7/8 crates.' },
];

function buildCoreRound(rng, mastery, provision) {
  const fracPool = mastery < 0.35 ? CORE_FRACTIONS_EARLY : CORE_FRACTIONS_ALL;
  const frac = rng.pick(fracPool);
  const maxCents = mastery < 0.35 ? 35 : 50;
  const targetCents = rng.int(6, maxCents);
  const allowedDenoms = [...TILE_DENOMS];
  const allowedCoins = [1, 5, 10, 25];

  const fractionTask = {
    mode: 'visual',
    prompt: `Pack ${frac.num === frac.den ? '1 whole' : `${frac.num}/${frac.den}`} crate of ${provision.name}.`,
    targetLabel: frac.num === frac.den ? '1 whole' : `${frac.num}/${frac.den}`,
    targetUnits: frac.units,
    crates: 1,
    allowedDenoms,
    lockedDenoms: [],
    minTiles: 1,
    hint: `Each 1/${frac.den} tile is ${Math.round(100 / frac.den)}% of a crate. Fill the meter to ${frac.num === frac.den ? '1 whole' : `${frac.num}/${frac.den}`}!`,
  };

  const registerTask = {
    mode: 'exact-total',
    prompt: `Ring up ${formatCents(targetCents)} using exact coins.`,
    items: [{ name: provision.name, cents: targetCents }],
    paidCents: null,
    targetCents,
    allowedCoins,
    lockedCoins: [100],
    exactCoinCount: null,
    showPips: true,
    hint: `Hover any coin to see its counting pips! Build ${formatCents(targetCents)}.`,
  };

  return {
    tier: 'core',
    provision,
    fraction: fractionTask,
    register: registerTask,
    spokenPrompt: `Quartermaster order! Pack ${fractionTask.targetLabel} of ${provision.name}, and put ${targetCents} cents in the cash register.`,
    signature: `core|f:${frac.num}/${frac.den}|c:${targetCents}`,
  };
}

function buildMediumRound(rng, mastery, provision) {
  const swap = rng.pick(MEDIUM_EQUIV_SWAPS);
  const allowedDenoms = TILE_DENOMS.filter((d) => !swap.locked.includes(d));
  const lockedLabel = swap.locked.map((d) => `1/${d}`).join(' & ');

  const fractionTask = {
    mode: 'equivalent-swap',
    prompt: `Pack ${swap.label} of ${provision.name} — ${lockedLabel} bin is empty!`,
    targetLabel: swap.label,
    targetUnits: swap.units,
    crates: swap.crates,
    allowedDenoms,
    lockedDenoms: [...swap.locked],
    minTiles: 2,
    hint: swap.hint,
  };

  const isChangeMode = rng.chance(0.5);
  let registerTask;
  let regSig;

  if (isChangeMode) {
    const numItems = mastery >= 0.45 && rng.chance(0.45) ? 2 : 1;
    const itemNames = rng.sample(RECEIPT_ITEMS, numItems);
    let items;
    let totalBill;
    if (numItems === 1) {
      totalBill = rng.int(12, 92);
      items = [{ name: itemNames[0], cents: totalBill }];
    } else {
      const p1 = rng.int(12, 52);
      const p2 = rng.int(11, Math.min(44, 93 - p1));
      totalBill = p1 + p2;
      items = [
        { name: itemNames[0], cents: p1 },
        { name: itemNames[1], cents: p2 },
      ];
    }
    const targetCents = 100 - totalBill;
    registerTask = {
      mode: 'make-change',
      prompt: `Customer paid $1.00 for ${formatCents(totalBill)}. Count back exact change!`,
      items,
      paidCents: 100,
      billTotalCents: totalBill,
      targetCents,
      allowedCoins: [1, 5, 10, 25],
      lockedCoins: [100],
      exactCoinCount: null,
      showPips: true,
      hint: `Count up from ${formatCents(totalBill)} to $1.00 (100¢). That leaves ${formatCents(targetCents)}.`,
    };
    regSig = `chg:${totalBill}->${targetCents}`;
  } else {
    const itemCount = mastery >= 0.35 && rng.chance(0.5) ? 3 : 2;
    const itemNames = rng.sample(RECEIPT_ITEMS, itemCount);
    const items = [];
    let sum = 0;
    if (itemCount === 2) {
      const p1 = rng.int(14, 58);
      const p2 = rng.int(12, Math.min(54, 100 - p1));
      items.push({ name: itemNames[0], cents: p1 }, { name: itemNames[1], cents: p2 });
      sum = p1 + p2;
    } else {
      const p1 = rng.int(10, 36);
      const p2 = rng.int(10, 34);
      const p3 = rng.int(8, Math.min(30, 100 - p1 - p2));
      items.push(
        { name: itemNames[0], cents: p1 },
        { name: itemNames[1], cents: p2 },
        { name: itemNames[2], cents: p3 }
      );
      sum = p1 + p2 + p3;
    }
    registerTask = {
      mode: 'receipt-sum',
      prompt: `Add up the ${itemCount}-item receipt and ring up the exact total!`,
      items,
      paidCents: null,
      billTotalCents: sum,
      targetCents: sum,
      allowedCoins: [1, 5, 10, 25, 100],
      lockedCoins: [],
      exactCoinCount: null,
      showPips: true,
      hint: `Add ${items.map((it) => formatCents(it.cents)).join(' + ')} = ${formatCents(sum)}.`,
    };
    regSig = `rcp:${items.map((it) => it.cents).join('+')}`;
  }

  return {
    tier: 'medium',
    provision,
    fraction: fractionTask,
    register: registerTask,
    spokenPrompt: `${fractionTask.prompt} Then ${registerTask.prompt}`,
    signature: `medium|f:${swap.units}|lk:${swap.locked.join(',')}|r:${regSig}`,
  };
}

function buildHardRound(rng, mastery, provision) {
  const recipe = rng.pick(HARD_RECIPES);
  const allowedDenoms = TILE_DENOMS.filter((d) => !recipe.locked.includes(d));
  const lockedStr = recipe.locked.length
    ? ` (${recipe.locked.map((d) => `1/${d}`).join(', ')} bin out!)`
    : '';

  const fractionTask = {
    mode: `recipe-${recipe.op}`,
    recipeBase: recipe.baseLabel,
    recipeFactor: recipe.factorText,
    prompt: `Galley Recipe: ${recipe.baseLabel} of ${provision.name} — ${recipe.factorText}${lockedStr}`,
    targetLabel: `${recipe.factorText} of ${recipe.baseLabel}`,
    solvedLabel: formatFraction(recipe.targetNum, recipe.targetDen),
    targetUnits: recipe.units,
    crates: recipe.crates,
    allowedDenoms,
    lockedDenoms: [...recipe.locked],
    minTiles: recipe.locked.length ? 2 : 1,
    hint: recipe.hint,
  };

  // Build JumpStart 2nd Grade-style Jammed Coin Chute + Exact Coin Count puzzle
  const allCoinVals = [1, 5, 10, 25, 100];
  const useChange = rng.chance(0.32);
  let targetCents;
  let paidCents = null;
  let billTotalCents = null;
  let jammed;

  if (useChange) {
    billTotalCents = rng.int(18, 72);
    paidCents = 100;
    targetCents = 100 - billTotalCents; // 28..82
    jammed = rng.pick(targetCents >= 30 ? [25, 10, 5] : [10, 5]);
  } else {
    const highTotal = mastery >= 0.5 && rng.chance(0.3);
    if (highTotal) {
      targetCents = rng.int(105, 145);
      jammed = rng.pick([100, 25, 10]);
    } else {
      targetCents = rng.int(26, 95);
      jammed = rng.pick(targetCents >= 35 ? [25, 10, 5] : [10, 5]);
    }
  }

  const lockedCoins = [jammed];
  if (targetCents < 100 && !lockedCoins.includes(100)) {
    // Keep $1 chute visually locked when irrelevant only if we want, OR leave $1 open (it's > target so never helps).
    // Leaving only the jammed chute locked makes the jammed indicator super clear!
  }
  const allowedCoins = allCoinVals.filter((c) => !lockedCoins.includes(c));
  const counts = feasibleCoinCounts(targetCents, allowedCoins, 3, 11);

  // Pick a compelling exact coin count (not trivially huge if smaller exists)
  let exactCoinCount;
  if (counts.length > 0) {
    const preferred = counts.filter((k) => k >= 4 && k <= 9);
    exactCoinCount = rng.pick(preferred.length > 0 ? preferred : counts);
  } else {
    // Fallback: adjust target cleanly to multiple of 5 with 25¢ jammed
    targetCents = rng.int(7, 16) * 5;
    lockedCoins.length = 0;
    lockedCoins.push(25);
    const fbAllowed = [1, 5, 10, 100];
    const fbCounts = feasibleCoinCounts(targetCents, fbAllowed, 4, 10);
    exactCoinCount = rng.pick(fbCounts);
    paidCents = null;
    billTotalCents = null;
  }

  const finalAllowed = allCoinVals.filter((c) => !lockedCoins.includes(c));
  const jammedLabel = formatCents(lockedCoins[0]);
  const regPrompt = paidCents
    ? `Change from $1.00 for ${formatCents(billTotalCents)} (${formatCents(targetCents)}) in EXACTLY ${exactCoinCount} coins — ${jammedLabel} JAMMED!`
    : `Make ${formatCents(targetCents)} using EXACTLY ${exactCoinCount} coins — ${jammedLabel} chute JAMMED!`;

  const registerTask = {
    mode: 'jammed-chute',
    prompt: regPrompt,
    items: paidCents
      ? [{ name: `${provision.name} Bill`, cents: billTotalCents }]
      : [{ name: `${provision.name} Order`, cents: targetCents }],
    paidCents,
    billTotalCents: billTotalCents ?? targetCents,
    targetCents,
    allowedCoins: finalAllowed,
    lockedCoins,
    exactCoinCount,
    showPips: false,
    hint: `Skip ${jammedLabel}! Try larger unlocked coins first, then adjust to hit exactly ${exactCoinCount} coins.`,
  };

  return {
    tier: 'hard',
    provision,
    fraction: fractionTask,
    register: registerTask,
    spokenPrompt: `Hard order! ${recipe.factorText} of ${recipe.baseLabel} ${provision.name}. And ${regPrompt}`,
    signature: `hard|r:${recipe.op}:${recipe.baseLabel}:${recipe.locked.join(',')}|c:${targetCents}|j:${lockedCoins[0]}|k:${exactCoinCount}|ch:${paidCents ? 1 : 0}`,
  };
}

export function generateRound({ rng, tier = 'core', mastery = 0.25, roundNumber = 1 } = {}) {
  const r = rng || createRng(`supply-galley:${tier}:${roundNumber}`);
  const provision = r.pick(PROVISIONS);
  if (tier === 'medium') return buildMediumRound(r, mastery, provision);
  if (tier === 'hard') return buildHardRound(r, mastery, provision);
  return buildCoreRound(r, mastery, provision);
}

/**
 * Constructive solver/verifier (< 1ms).
 * Returns true ONLY if both the fractional tray puzzle AND the coin register puzzle
 * have verified constructive solutions matching all constraints.
 */
export function verifyRound(round) {
  if (!round || typeof round !== 'object') return false;
  const { fraction, register } = round;
  if (!fraction || !register || !round.signature) return false;

  // 1. Verify fraction tray constructively
  const maxUnits = (fraction.crates || 1) * UNIT_BASE;
  if (fraction.targetUnits <= 0 || fraction.targetUnits > maxUnits) return false;
  const fracSol = solveFractionTray(
    fraction.targetUnits,
    fraction.allowedDenoms,
    fraction.minTiles || 1,
    16
  );
  if (!fracSol) return false;
  const fracSum = fracSol.reduce((acc, d) => acc + (DENOM_TO_UNITS[d] || 0), 0);
  if (fracSum !== fraction.targetUnits) return false;
  if (fracSol.some((d) => (fraction.lockedDenoms || []).includes(d))) return false;
  if (fracSol.length < (fraction.minTiles || 1)) return false;

  // 2. Verify receipt / change arithmetic
  if (register.mode === 'receipt-sum') {
    const sum = (register.items || []).reduce((acc, it) => acc + it.cents, 0);
    if (sum !== register.targetCents || sum <= 0 || sum > 100) return false;
  } else if (register.mode === 'make-change') {
    const sum = (register.items || []).reduce((acc, it) => acc + it.cents, 0);
    if (register.paidCents !== 100 || 100 - sum !== register.targetCents) return false;
  } else if (register.mode === 'jammed-chute') {
    if (!Array.isArray(register.lockedCoins) || register.lockedCoins.length === 0) return false;
    if (!Number.isInteger(register.exactCoinCount) || register.exactCoinCount < 2) return false;
    if (register.paidCents === 100 && 100 - register.billTotalCents !== register.targetCents) return false;
  }

  // 3. Constructively solve coin register via exact DP
  const coinSol = solveExactCoinsDP(
    register.targetCents,
    register.allowedCoins,
    register.exactCoinCount ?? null
  );
  if (!coinSol) return false;
  const coinSum = coinSol.reduce((acc, c) => acc + c, 0);
  if (coinSum !== register.targetCents) return false;
  if (coinSol.some((c) => (register.lockedCoins || []).includes(c))) return false;
  if (register.exactCoinCount != null && coinSol.length !== register.exactCoinCount) return false;

  return true;
}
