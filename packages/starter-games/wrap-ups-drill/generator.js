/**
 * Wrap-Ups Drill — pure deterministic generators (browser + Node).
 *
 *  1. String-Wrap Fact Keys: 20 keys (+1..+10, −1..−10). Each key has 10 notched
 *     problem pins (left) and 10 shuffled notched answer pins (right). Fully
 *     deterministic per (op, n) via `createRng`.
 *  2. Integer Bar Workbench: 30 lessons of colour-coded rod problems laid out on a
 *     place-value mat (top bar = known length, bottom bar = parts + one `?` slot).
 */

import { createRng } from '../_sdk/procedural-director.js';

export const SLUG = 'wrap-ups-drill';
export const KEY_PIN_COUNT = 10;
export const LESSON_COUNT = 30;
export const PROBLEMS_PER_LESSON = 6;
export const MINUS = '\u2212';

/* ------------------------------------------------------------------------ */
/* Rods                                                                      */
/* ------------------------------------------------------------------------ */

export const RODS = [
  { value: 1, name: 'Green', color: '#22c55e', ink: '#052e16' },
  { value: 2, name: 'Orange', color: '#fb923c', ink: '#431407' },
  { value: 3, name: 'Pink', color: '#f472b6', ink: '#500724' },
  { value: 4, name: 'Yellow', color: '#facc15', ink: '#422006' },
  { value: 5, name: 'Sky', color: '#7dd3fc', ink: '#082f49' },
  { value: 6, name: 'Violet', color: '#a78bfa', ink: '#2e1065' },
  { value: 7, name: 'White', color: '#e2e8f0', ink: '#0f172a' },
  { value: 8, name: 'Brown', color: '#a16207', ink: '#fefce8' },
  { value: 9, name: 'Teal', color: '#14b8a6', ink: '#042f2e' },
  { value: 10, name: 'Blue', color: '#2563eb', ink: '#eff6ff' },
];

export function rodFor(value) {
  return RODS[Number(value) - 1] ?? null;
}

/** Fewest rods that make `value` (tens first, then one unit rod). */
export function minimalRods(value) {
  const v = Math.max(0, Math.floor(Number(value) || 0));
  const out = [];
  for (let i = 0; i < Math.floor(v / 10); i += 1) out.push(10);
  if (v % 10) out.push(v % 10);
  return out;
}

export function minimalRodCount(value) {
  return minimalRods(value).length;
}

export function sumRods(rods) {
  return (rods || []).reduce((s, r) => s + (Number(r) || 0), 0);
}

/* ------------------------------------------------------------------------ */
/* String-Wrap Fact Keys                                                     */
/* ------------------------------------------------------------------------ */

export function keyId(op, n) {
  return `${op === '-' ? 'sub' : 'add'}-${n}`;
}

export function keyLabel(op, n) {
  return `${op === '-' ? MINUS : '+'}${n}`;
}

export function parseKeyId(id) {
  const m = /^(add|sub)-(\d+)$/.exec(String(id || ''));
  if (!m) return null;
  const n = Number(m[2]);
  if (!(n >= 1 && n <= 10)) return null;
  return { op: m[1] === 'sub' ? '-' : '+', n };
}

export const FACT_KEYS = [];
for (const op of ['+', '-']) {
  for (let n = 1; n <= 10; n += 1) {
    FACT_KEYS.push({ op, n, id: keyId(op, n), label: keyLabel(op, n) });
  }
}

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

export function generateKey(op, n) {
  if (op !== '+' && op !== '-') throw new Error(`Unknown key op: ${op}`);
  const num = Number(n);
  if (!Number.isInteger(num) || num < 1 || num > 10) throw new Error(`Key number out of range: ${n}`);
  const id = keyId(op, num);
  const rng = createRng(`${SLUG}:key:${id}`);
  const operands = rng.shuffle(range(1, KEY_PIN_COUNT));
  const problems = operands.map((x, index) =>
    op === '+'
      ? { index, a: x, b: num, answer: x + num, text: `${x} +${num}`, spoken: `${x} plus ${num}` }
      : { index, a: x + num, b: num, answer: x, text: `${x + num} ${MINUS}${num}`, spoken: `${x + num} minus ${num}` }
  );

  // Answer column: a derangement so no answer sits straight across from its problem.
  let order = rng.shuffle(range(0, KEY_PIN_COUNT - 1));
  for (let attempt = 0; attempt < 96 && order.some((pi, slot) => pi === slot); attempt += 1) {
    order = rng.shuffle(range(0, KEY_PIN_COUNT - 1));
  }
  const answers = order.map((pi, slot) => ({ slot, value: problems[pi].answer }));
  const solution = problems.map((p) => answers.findIndex((a) => a.value === p.answer));

  return {
    id,
    op,
    n: num,
    label: keyLabel(op, num),
    title: op === '+' ? `Addition Key +${num}` : `Subtraction Key ${MINUS}${num}`,
    problems,
    answers,
    solution,
    signature: `${id}:${operands.join('.')}|${order.join('.')}`,
  };
}

export function generateAllKeys() {
  return FACT_KEYS.map((k) => generateKey(k.op, k.n));
}

/** links[i] = answer slot index the child wrapped problem pin i to (or null). */
export function verifyKey(key, links) {
  const results = key.problems.map((p, index) => {
    const slot = Number.isInteger(links?.[index]) ? links[index] : null;
    return { index, slot, linked: slot !== null, ok: slot !== null && slot === key.solution[index] };
  });
  const linkedCount = results.filter((r) => r.linked).length;
  const correctCount = results.filter((r) => r.ok).length;
  const wrongCount = linkedCount - correctCount;
  const complete = linkedCount === key.problems.length;
  return { results, linkedCount, correctCount, wrongCount, complete, clean: complete && wrongCount === 0 };
}

export function validateKey(key) {
  const errors = [];
  if (!key || key.problems.length !== KEY_PIN_COUNT) errors.push('pin count');
  const answerValues = key.problems.map((p) => p.answer);
  if (new Set(answerValues).size !== KEY_PIN_COUNT) errors.push('duplicate answers');
  const slotValues = key.answers.map((a) => a.value).sort((x, y) => x - y);
  if (slotValues.join(',') !== [...answerValues].sort((x, y) => x - y).join(',')) errors.push('answer column mismatch');
  if (new Set(key.solution).size !== KEY_PIN_COUNT || key.solution.some((s) => s < 0)) errors.push('solution not a bijection');
  key.problems.forEach((p, i) => {
    const expect = key.op === '+' ? p.a + p.b : p.a - p.b;
    if (expect !== p.answer) errors.push(`bad math at pin ${i + 1}`);
    if (p.answer < 0 || p.answer > 20) errors.push(`answer out of range at pin ${i + 1}`);
    if (key.answers[key.solution[i]]?.value !== p.answer) errors.push(`solution slot wrong at pin ${i + 1}`);
  });
  if (!verifyKey(key, key.solution).clean) errors.push('solution does not verify');
  return { ok: errors.length === 0, errors };
}

export function keyHint(key, links, { flipped = false } = {}) {
  const next = key.problems.findIndex((_, i) => !Number.isInteger(links?.[i]));
  if (next >= 0) {
    const p = key.problems[next];
    return key.op === '+'
      ? `Pin ${next + 1} asks ${p.a} + ${p.b}. Start at ${p.a} and count up ${p.b} — which answer pin do you land on?`
      : `Pin ${next + 1} asks ${p.a} ${MINUS} ${p.b}. Start at ${p.a} and count back ${p.b} — where do you land?`;
  }
  if (!flipped) return 'All 10 strings are wrapped! Flip the key (F) — does every string sit in its raised track?';
  const v = verifyKey(key, links);
  const wrong = v.results.find((r) => !r.ok);
  if (wrong) {
    const p = key.problems[wrong.index];
    return `Look at pin ${wrong.index + 1}: ${p.text}. Count it again slowly — does your string land on that number?`;
  }
  return 'Every string sits in its track. Which key will you wrap next?';
}

/* ------------------------------------------------------------------------ */
/* Integer Bar Workbench — 30 lessons                                        */
/* ------------------------------------------------------------------------ */

function knownTotal(row) {
  return row.reduce((s, t) => s + (typeof t === 'number' ? t : 0), 0);
}

function spokenOf(text) {
  return text
    .replace(/\?/g, 'what')
    .replace(new RegExp(MINUS, 'g'), 'minus')
    .replace(/\+/g, 'plus')
    .replace(/=/g, 'equals');
}

function problem(text, top, bottom, extra = {}) {
  return {
    text,
    spoken: spokenOf(text),
    top,
    bottom,
    answer: knownTotal(top) - knownTotal(bottom),
    minimalRods: false,
    topStyle: 'rods',
    kind: 'add',
    ...extra,
  };
}

const P = {
  build: (N, minimal) =>
    problem(`Build ${N}`, [N], ['?'], { kind: 'build', topStyle: 'outline', minimalRods: Boolean(minimal), spoken: `Build ${N}` }),
  add: (a, b, minimal = false) => problem(`${a} + ${b} = ?`, [a, b], ['?'], { kind: 'add', minimalRods: Boolean(minimal) }),
  addZero: (a) => problem(`${a} + 0 = ?`, [a, 0], ['?'], { kind: 'add' }),
  missing: (a, c) => problem(`${a} + ? = ${c}`, [c], [a, '?'], { kind: 'missing' }),
  sub: (c, b) => problem(`${c} ${MINUS} ${b} = ?`, [c], [b, '?'], { kind: 'sub' }),
  teenUnits: (N) => problem(`${N} = 10 + ?`, [N], [10, '?'], { kind: 'place' }),
  teenTens: (N) => problem(`${N} = ? + ${N - 10}`, [N], ['?', N - 10], { kind: 'place' }),
  regroup: (a, b) => problem(`${a} + ${b} = 10 + ?`, [a, b], [10, '?'], { kind: 'regroup' }),
};

const either = (r, a, b) => (r.chance(0.5) ? a : b);

const G = {
  build10: (r) => P.build(r.int(1, 10), false),
  buildTeen: (r) => P.build(r.int(11, 20), true),
  teen: (r) => either(r, P.teenUnits(r.int(11, 19)), P.teenTens(r.int(11, 19))),
  zero: (r) => P.addZero(r.int(1, 10)),
  plus1: (r) => { const a = r.int(1, 9); return either(r, P.add(a, 1), P.add(1, a)); },
  unknown: (r) => { const c = r.int(3, 10); return P.missing(r.int(1, c - 1), c); },
  plus2: (r) => { const a = r.int(1, 8); return either(r, P.add(a, 2), P.add(2, a)); },
  plus9: (r) => P.add(9, r.int(1, 9)),
  plus10: (r) => P.add(10, r.int(1, 10)),
  make10: (r) => P.missing(r.int(1, 9), 10),
  doubles: (r) => { const a = r.int(1, 10); return P.add(a, a); },
  doublesPlus1: (r) => { const a = r.int(1, 9); return P.add(a, a + 1); },
  plus8: (r) => P.add(8, r.int(1, 9)),
  plus7: (r) => P.add(7, r.int(1, 9)),
  extras: (r) => { const [a, b] = r.pick([[3, 5], [5, 3], [3, 6], [6, 3], [4, 3], [3, 4], [5, 4], [4, 5], [6, 4], [4, 6], [5, 6], [6, 5]]); return P.add(a, b); },
  missing18: (r) => { const c = r.int(11, 18); return P.missing(r.int(c - 9, 9), c); },
  minus1: (r) => P.sub(r.int(2, 11), 1),
  minus2: (r) => P.sub(r.int(3, 12), 2),
  minus10: (r) => P.sub(10 + r.int(1, 10), 10),
  minus9: (r) => P.sub(r.int(10, 18), 9),
  back10: (r) => P.sub(10, r.int(1, 9)),
  subDoubles: (r) => { const a = r.int(1, 10); return P.sub(a * 2, a); },
  minus8: (r) => P.sub(r.int(9, 17), 8),
  minus7: (r) => P.sub(r.int(8, 16), 7),
  family: (r) => {
    const c = r.int(5, 18);
    const b = r.int(Math.max(1, c - 9), Math.min(9, c - 1));
    return either(r, P.sub(c, b), P.missing(b, c));
  },
  makeTen: (r) => { const a = r.int(2, 9); return P.regroup(a, r.int(11 - a, 9)); },
  trade: (r) => { const a = r.int(2, 9); return P.add(a, r.int(11 - a, 9), true); },
  to20: (r) => {
    if (r.chance(0.5)) { const u = r.int(1, 9); return P.add(10 + u, r.int(1, 10 - u), true); }
    const a = r.int(3, 9);
    return P.add(a, r.int(11 - a, 9), true);
  },
};

const ADD_REVIEW = [G.plus1, G.unknown, G.plus2, G.plus9, G.plus10, G.make10, G.doubles, G.doublesPlus1, G.plus8, G.plus7, G.extras, G.missing18];
const ALPHA_REVIEW = [G.teen, G.make10, G.missing18, G.minus9, G.back10, G.family, G.makeTen, G.trade, G.to20];

export const LESSON_PLAN = [
  { title: 'Build Numbers 1–10', focus: 'Match one rod to each number.', gen: G.build10 },
  { title: 'Place Value: Tens & Units', focus: 'Build teens with a blue 10-bar plus units.', gen: G.buildTeen },
  { title: 'Teen Numbers', focus: '14 = 10 + 4 — tens and units side by side.', gen: G.teen },
  { title: 'Adding Zero', focus: 'Adding zero keeps the bar the same length.', gen: G.zero },
  { title: 'Adding One', focus: 'Plus one is the very next number.', gen: G.plus1 },
  { title: 'Solve for the Unknown', focus: 'Find the rod that fills the gap.', gen: G.unknown },
  { title: 'Adding Two', focus: 'Skip ahead two.', gen: G.plus2 },
  { title: 'Adding Nine', focus: 'Nine is one less than ten.', gen: G.plus9 },
  { title: 'Adding Ten', focus: 'A blue 10-bar plus units makes a teen.', gen: G.plus10 },
  { title: 'Making 10', focus: 'Which rod finishes the 10-bar?', gen: G.make10 },
  { title: 'Doubles', focus: 'Two rods the same colour.', gen: G.doubles },
  { title: 'Doubles Plus One', focus: 'A double, then one more.', gen: G.doublesPlus1 },
  { title: 'Adding Eight', focus: 'Eight is two less than ten.', gen: G.plus8 },
  { title: 'Adding Seven', focus: 'Seven is three less than ten.', gen: G.plus7 },
  { title: 'Extra Facts', focus: 'The tricky middle facts.', gen: G.extras },
  { title: 'Missing Addend to 18', focus: 'Fill the gap past ten.', gen: G.missing18 },
  { title: 'Addition Review', focus: 'Mix of every addition family.', gen: (r) => r.pick(ADD_REVIEW)(r) },
  { title: 'Subtraction: Minus One', focus: 'Take away one — the number before.', gen: G.minus1 },
  { title: 'Subtraction: Minus Two', focus: 'Count back two.', gen: G.minus2 },
  { title: 'Subtraction: Minus Ten', focus: 'Remove the blue 10-bar.', gen: G.minus10 },
  { title: 'Subtraction: Minus Nine', focus: 'Take away nine.', gen: G.minus9 },
  { title: 'Subtraction: Back to 10', focus: 'What is left of the 10-bar?', gen: G.back10 },
  { title: 'Subtraction: Doubles', focus: 'Half of a double.', gen: G.subDoubles },
  { title: 'Subtraction: Minus Eight', focus: 'Take away eight.', gen: G.minus8 },
  { title: 'Subtraction: Minus Seven', focus: 'Take away seven.', gen: G.minus7 },
  { title: 'Fact Families', focus: 'Adding and taking away are partners.', gen: G.family },
  { title: 'Regrouping: Make a 10', focus: '8 + 5 = 10 + 3 — fill a 10-bar first.', gen: G.makeTen },
  { title: 'Regrouping: Trade for a 10-Bar', focus: 'Use one blue 10-bar and one unit rod.', gen: G.trade },
  { title: 'Regrouping to 20', focus: 'Trade up to two 10-bars.', gen: G.to20 },
  { title: 'Alpha Review Challenge', focus: 'Everything from the whole book.', gen: (r) => r.pick(ALPHA_REVIEW)(r) },
];

export function generateLesson(number) {
  const n = Number(number);
  if (!Number.isInteger(n) || n < 1 || n > LESSON_COUNT) throw new Error(`Lesson out of range: ${number}`);
  const plan = LESSON_PLAN[n - 1];
  const rng = createRng(`${SLUG}:lesson:${n}`);
  const seen = new Set();
  const problems = [];
  for (let draw = 0; draw < 400 && problems.length < PROBLEMS_PER_LESSON; draw += 1) {
    const p = plan.gen(rng);
    if (seen.has(p.text)) continue;
    seen.add(p.text);
    problems.push({ ...p, id: `L${n}-P${problems.length + 1}` });
  }
  return {
    number: n,
    title: plan.title,
    focus: plan.focus,
    problems,
    signature: `L${n}:${problems.map((p) => p.text).join('|')}`,
  };
}

export function generateAllLessons() {
  return Array.from({ length: LESSON_COUNT }, (_, i) => generateLesson(i + 1));
}

export function rowScale(problem) {
  return knownTotal(problem.top) > 10 ? 20 : 10;
}

export function topTotal(problem) {
  return knownTotal(problem.top);
}

export function bottomKnown(problem) {
  return knownTotal(problem.bottom);
}

export function checkSlot(problem, rods) {
  const sum = sumRods(rods);
  const count = (rods || []).length;
  const lengthOk = sum === problem.answer;
  const needsTrade = lengthOk && problem.minimalRods && count > minimalRodCount(problem.answer);
  return { sum, count, lengthOk, needsTrade, ok: lengthOk && !needsTrade, over: sum > problem.answer };
}

export function validateLesson(lesson) {
  const errors = [];
  if (lesson.problems.length !== PROBLEMS_PER_LESSON) errors.push(`expected ${PROBLEMS_PER_LESSON} problems, got ${lesson.problems.length}`);
  if (new Set(lesson.problems.map((p) => p.text)).size !== lesson.problems.length) errors.push('duplicate problems');
  for (const p of lesson.problems) {
    const unknownTop = p.top.filter((t) => t === '?').length;
    const unknownBottom = p.bottom.filter((t) => t === '?').length;
    if (unknownTop !== 0 || unknownBottom !== 1) errors.push(`${p.id}: unknown must be exactly one bottom slot`);
    const nums = [...p.top, ...p.bottom].filter((t) => t !== '?');
    if (nums.some((t) => !Number.isInteger(t) || t < 0 || t > 20)) errors.push(`${p.id}: bad term`);
    if (!Number.isInteger(p.answer) || p.answer < 1 || p.answer > 20) errors.push(`${p.id}: answer ${p.answer} out of range`);
    if (knownTotal(p.top) > 20) errors.push(`${p.id}: top bar too long`);
    if (knownTotal(p.bottom) + p.answer !== knownTotal(p.top)) errors.push(`${p.id}: bars unequal`);
    if (!checkSlot(p, minimalRods(p.answer)).ok) errors.push(`${p.id}: minimal solution fails`);
    if (!p.minimalRods && p.answer <= 10 && !checkSlot(p, [p.answer]).ok) errors.push(`${p.id}: single rod fails`);
  }
  return { ok: errors.length === 0, errors };
}

export function lessonHint(problem, rods) {
  const s = checkSlot(problem, rods);
  const top = knownTotal(problem.top);
  const known = knownTotal(problem.bottom);
  if (s.count === 0) {
    if (problem.kind === 'build') {
      return problem.minimalRods
        ? 'Look at the dashed outline. Could a blue 10-bar start it? What finishes the rest?'
        : 'Look at the dashed outline. Which rod do you think is just as long?';
    }
    if (problem.kind === 'add') {
      const [a, b] = problem.top;
      return `Lay rods on the bottom track until it is exactly as long as ${a} and ${b} together. Where does the top bar end?`;
    }
    return `The top bar is ${top} long and the bottom already has ${known}. Which rod fills the gap to the end?`;
  }
  if (s.over) return 'Your bottom bar runs past the top bar. Which rod could you swap for a shorter one?';
  if (!s.lengthOk) return `Your bottom bar is ${known + s.sum} long and the top is ${top}. Is the gap big or small? Which rod fits it?`;
  if (s.needsTrade) {
    return `Same length — nice! Can you trade those rods for a blue 10-bar${problem.answer % 10 ? ' and one smaller rod' : ''}?`;
  }
  return 'The bars match end to end! Press Check (Enter).';
}
