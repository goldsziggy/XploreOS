import { sdk } from '../_sdk/xploreos-sdk.js';
import {
  FACT_KEYS,
  KEY_PIN_COUNT,
  LESSON_COUNT,
  RODS,
  SLUG,
  checkSlot,
  generateKey,
  generateLesson,
  keyHint,
  lessonHint,
  minimalRods,
  parseKeyId,
  rodFor,
  rowScale,
  sumRods,
  topTotal,
  bottomKnown,
  verifyKey,
} from './generator.js';

const MILESTONE_COINS = 15;
const SAVE_KEY = 'progress';
const VB = { w: 440, top: 42, gap: 44, leftPin: 150, rightPin: 290 };
const rowY = (i) => VB.top + i * VB.gap;

const $ = (id) => document.getElementById(id);
const els = {
  tabs: Array.from(document.querySelectorAll('[data-tab]')),
  progressPill: $('progressPill'),
  coinPill: $('coinPill'),
  keysView: $('keysView'),
  barsView: $('barsView'),
  addPicker: $('addPicker'),
  subPicker: $('subPicker'),
  keyTitle: $('keyTitle'),
  keyStatus: $('keyStatus'),
  keySub: $('keySub'),
  undoStringBtn: $('undoStringBtn'),
  unwrapBtn: $('unwrapBtn'),
  resetKeyBtn: $('resetKeyBtn'),
  flipBtn: $('flipBtn'),
  flipInner: $('flipInner'),
  frontSvg: $('frontSvg'),
  backSvg: $('backSvg'),
  lessonTitle: $('lessonTitle'),
  lessonFocus: $('lessonFocus'),
  lessonStatus: $('lessonStatus'),
  lessonStrip: $('lessonStrip'),
  equation: $('equation'),
  problemDots: $('problemDots'),
  readEqBtn: $('readEqBtn'),
  mat: $('mat'),
  rodTray: $('rodTray'),
  undoRodBtn: $('undoRodBtn'),
  clearRodsBtn: $('clearRodsBtn'),
  checkBtn: $('checkBtn'),
  nextBtn: $('nextBtn'),
  mcpTag: $('mcpTag'),
  cpMode: $('cpMode'),
  hintText: $('hintText'),
  nudgeBtn: $('nudgeBtn'),
  talkBtn: $('talkBtn'),
  talkText: $('talkText'),
  wave: $('wave'),
  feedback: $('feedback'),
};

const COPILOT = {
  nudgeLabel: '✦ Nudge Me',
  talkLabel: 'Hold Right Cmd to Talk',
  offlineBadge: 'Local Coach',
  liveBadge: 'Compass MCP · Live',
};

const keyCache = new Map();
const lessonCache = new Map();

function getKey(id) {
  if (!keyCache.has(id)) {
    const parsed = parseKeyId(id) || { op: '+', n: 1 };
    keyCache.set(id, generateKey(parsed.op, parsed.n));
  }
  return keyCache.get(id);
}

function getLesson(n) {
  if (!lessonCache.has(n)) lessonCache.set(n, generateLesson(n));
  return lessonCache.get(n);
}

const state = {
  ctx: null,
  tab: 'keys',
  // Fact keys
  keyId: 'add-1',
  key: null,
  links: [],
  linkOrder: [],
  flipped: false,
  firstCheck: null,
  keyFinished: false,
  keyHints: 0,
  keyStartMs: 0,
  pulseRows: [],
  // Integer bars
  lessonNo: 1,
  lesson: null,
  problemIndex: 0,
  rods: [],
  solved: [],
  mistakes: [],
  hints: [],
  problemStartMs: 0,
  lessonFinished: false,
  ghost: null,
  pulseRods: [],
  // Shared
  progress: { keysClean: [], keysDone: [], lessonsDone: [] },
  lastCommand: null,
  seenCommands: new Set(),
  mcpLive: false,
  busy: false,
  talking: false,
  talkStartedAt: 0,
  talkPointerHandled: false,
  drag: null,
  suppressClick: false,
};

let pulseTimer = 0;

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function mcp() {
  return sdk.mcp ?? (typeof window !== 'undefined' ? window.XploreOS?.mcp : null) ?? null;
}

function say(text) {
  if (state.ctx?.readAloud && text) void sdk.speak(text);
}

function setFeedback(text, kind = '') {
  els.feedback.textContent = text;
  els.feedback.className = `xg-banner${kind ? ` ${kind}` : ''}`;
}

function setHint(text) {
  els.hintText.textContent = text;
}

/* ======================================================================== */
/* Shared chrome                                                            */
/* ======================================================================== */

function renderTopbar() {
  const p = state.progress;
  els.progressPill.textContent = `Clean Keys ${p.keysClean.length}/${FACT_KEYS.length} · Lessons ${p.lessonsDone.length}/${LESSON_COUNT}`;
  els.coinPill.textContent = `🪙 ${state.ctx?.coins ?? 0}`;
  for (const btn of els.tabs) {
    const on = btn.dataset.tab === state.tab;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-selected', String(on));
  }
  els.keysView.hidden = state.tab !== 'keys';
  els.barsView.hidden = state.tab !== 'bars';
}

function renderMcpTag() {
  const tag = state.lastCommand?.displayTag;
  els.mcpTag.textContent = tag ? String(tag) : '[mcp: ready]';
  els.mcpTag.classList.toggle('is-idle', !tag);
}

function setCopilotMode(live) {
  state.mcpLive = Boolean(live);
  if (!els.cpMode) return;
  els.cpMode.textContent = state.mcpLive ? COPILOT.liveBadge : COPILOT.offlineBadge;
  els.cpMode.classList.toggle('is-live', state.mcpLive);
}

function renderAll() {
  renderTopbar();
  renderMcpTag();
  if (state.tab === 'keys') renderKeys();
  else renderBars();
}

function setTab(tab, { silent = false } = {}) {
  if (tab !== 'keys' && tab !== 'bars') return;
  if (state.tab === tab) return;
  state.tab = tab;
  if (!silent) sdk.sfx('window-snap');
  setFeedback(
    tab === 'keys'
      ? 'Wrap each string from its problem pin to the answer pin, top to bottom. Then flip the key!'
      : 'Lay rods on the bottom bar until it is exactly as long as the top bar.'
  );
  setHint(tab === 'keys' ? keyHint(state.key, state.links, { flipped: state.flipped }) : lessonHint(currentProblem(), state.rods));
  renderAll();
  saveProgress();
  pushState();
}

async function saveProgress() {
  try {
    await sdk.save(SAVE_KEY, {
      version: 1,
      tab: state.tab,
      keyId: state.keyId,
      lessonNo: state.lessonNo,
      keysClean: state.progress.keysClean,
      keysDone: state.progress.keysDone,
      lessonsDone: state.progress.lessonsDone,
    });
  } catch {
    // offline save is best-effort
  }
}

async function awardMilestone(label) {
  const fn = sdk.awardMilestone ?? sdk.completeMilestone;
  if (typeof fn !== 'function') return false;
  try {
    await fn.call(sdk, SLUG, MILESTONE_COINS, label);
    state.ctx.coins = (state.ctx?.coins ?? 0) + MILESTONE_COINS;
    return true;
  } catch {
    return false;
  }
}

async function reportRound(itemId, attempts) {
  const payload = { game: SLUG, roundId: `${SLUG}-${itemId}-${Date.now()}`, attempts };
  sdk.queue(payload);
  try {
    const res = await sdk.report(payload);
    if (typeof res?.balance === 'number') state.ctx.coins = res.balance;
    else if (res?.awarded) state.ctx.coins = (state.ctx?.coins ?? 0) + res.awarded;
  } catch {
    // keep playing offline
  }
}

/* ======================================================================== */
/* Tab 1 — String-Wrap Fact Keys                                            */
/* ======================================================================== */

function activeRow() {
  if (!state.key) return -1;
  return state.key.problems.findIndex((_, i) => !Number.isInteger(state.links[i]));
}

function stringPath(x1, y1, x2, y2) {
  const mx = (x1 + x2) / 2;
  return `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;
}

function keyShell(back) {
  const parts = [
    `<rect class="wu-key-body" x="20" y="8" width="400" height="464" rx="26"/>`,
    `<rect class="wu-key-groove" x="40" y="20" width="360" height="440" rx="18"/>`,
  ];
  for (let i = 0; i < KEY_PIN_COUNT; i += 1) {
    const y = rowY(i);
    parts.push(`<circle class="wu-notch" cx="20" cy="${y}" r="8"/><circle class="wu-notch" cx="420" cy="${y}" r="8"/>`);
  }
  if (back) {
    parts.push(`<text class="wu-row-num" x="220" y="466" text-anchor="middle">${esc(state.key.label)} · BACK</text>`);
  }
  return parts;
}

function loadKey(id, { announce = true } = {}) {
  const parsed = parseKeyId(id);
  if (!parsed) return;
  state.keyId = id;
  state.key = getKey(id);
  state.links = Array(KEY_PIN_COUNT).fill(null);
  state.linkOrder = [];
  state.flipped = false;
  state.firstCheck = null;
  state.keyFinished = false;
  state.keyHints = 0;
  state.keyStartMs = Date.now();
  state.pulseRows = [];
  setHint(keyHint(state.key, state.links));
  if (announce) {
    setFeedback(`${state.key.title}: wrap pin 1 first, then go down the key in order.`);
    say(`${state.key.title}. Start with pin 1: ${state.key.problems[0].spoken}.`);
  }
  renderAll();
  pushState();
}

function renderPicker() {
  const btn = (k) => {
    const cls = ['wu-key-btn'];
    if (k.id === state.keyId) cls.push('is-current');
    if (state.progress.keysClean.includes(k.id)) cls.push('is-clean');
    else if (state.progress.keysDone.includes(k.id)) cls.push('is-done');
    return `<button type="button" class="${cls.join(' ')}" data-key="${k.id}" aria-pressed="${k.id === state.keyId}" title="${k.op === '+' ? 'Addition' : 'Subtraction'} key ${esc(k.label)}">${esc(k.label)}</button>`;
  };
  els.addPicker.innerHTML = FACT_KEYS.filter((k) => k.op === '+').map(btn).join('');
  els.subPicker.innerHTML = FACT_KEYS.filter((k) => k.op === '-').map(btn).join('');
}

function renderFront() {
  const key = state.key;
  const active = state.keyFinished ? -1 : activeRow();
  const used = new Set(state.links.filter(Number.isInteger));
  const parts = keyShell(false);

  key.problems.forEach((_, i) => {
    const slot = state.links[i];
    if (!Number.isInteger(slot)) return;
    parts.push(`<path class="wu-string" d="${stringPath(VB.leftPin, rowY(i), VB.rightPin, rowY(slot))}"/>`);
  });
  parts.push(`<path id="dragLine" class="wu-string is-drag" d=""/>`);

  key.problems.forEach((p, i) => {
    const y = rowY(i);
    const linked = Number.isInteger(state.links[i]);
    const isActive = i === active;
    const pulse = state.pulseRows.includes(i);
    const cls = ['wu-pin-g', 'wu-left'];
    if (isActive) cls.push('is-active');
    if (linked) cls.push('is-linked');
    if (pulse) cls.push('is-pulse');
    parts.push(`<text class="wu-prob-text${linked ? ' is-done' : ''}" x="128" y="${y + 7}" text-anchor="end">${esc(p.text)}</text>`);
    parts.push(
      `<g class="${cls.join(' ')}" data-row="${i}" role="button" tabindex="-1" aria-label="Problem pin ${i + 1}: ${esc(p.spoken)}${linked ? ', wrapped' : ''}">` +
        `<circle class="wu-hit" cx="${VB.leftPin}" cy="${y}" r="20"/>` +
        (isActive || pulse ? `<circle class="wu-ring" cx="${VB.leftPin}" cy="${y}" r="15"/>` : '') +
        `<circle class="wu-pin" cx="${VB.leftPin}" cy="${y}" r="9"/></g>`
    );
  });

  key.answers.forEach((a, s) => {
    const y = rowY(s);
    const isUsed = used.has(s);
    const focusable = !isUsed && !state.keyFinished && active >= 0;
    parts.push(`<text class="wu-ans-text${isUsed ? ' is-used' : ''}" x="312" y="${y + 7}" text-anchor="start">${esc(a.value)}</text>`);
    parts.push(
      `<g class="wu-pin-g wu-right${isUsed ? ' is-used' : ''}" data-slot="${s}" role="button" tabindex="${focusable ? 0 : -1}" aria-label="Answer pin ${esc(a.value)}${isUsed ? ', already wrapped' : ''}">` +
        `<circle class="wu-hit" cx="${VB.rightPin}" cy="${y}" r="20"/>` +
        `<circle class="wu-pin" cx="${VB.rightPin}" cy="${y}" r="9"/></g>`
    );
  });

  els.frontSvg.innerHTML = parts.join('');
}

function renderBack() {
  const key = state.key;
  const v = verifyKey(key, state.links);
  const probX = VB.w - VB.leftPin; // mirrored: problem pins appear on the right from behind
  const ansX = VB.w - VB.rightPin;
  const parts = keyShell(true);

  if (v.complete) {
    key.problems.forEach((_, i) => {
      const d = stringPath(probX, rowY(i), ansX, rowY(key.solution[i]));
      parts.push(`<path class="wu-track-hi" d="${d}"/><path class="wu-track-lo" d="${d}"/>`);
    });
  }
  key.problems.forEach((_, i) => {
    const slot = state.links[i];
    if (!Number.isInteger(slot)) return;
    const cls = v.complete ? (v.results[i].ok ? 'ok' : 'bad') : 'is-pending';
    parts.push(`<path class="wu-string ${cls}" d="${stringPath(probX, rowY(i), ansX, rowY(slot))}"/>`);
  });
  for (let i = 0; i < KEY_PIN_COUNT; i += 1) {
    const y = rowY(i);
    const bad = v.complete && !v.results[i].ok;
    parts.push(`<circle class="wu-pin" cx="${probX}" cy="${y}" r="7"${bad ? ' style="stroke:var(--xg-warn);stroke-width:3.5"' : ''}/>`);
    parts.push(`<circle class="wu-pin" cx="${ansX}" cy="${y}" r="7"/>`);
    parts.push(`<text class="wu-row-num" x="${probX + 22}" y="${y + 4}">${i + 1}</text>`);
  }
  if (!v.complete) {
    parts.push(`<rect class="wu-back-note-box" x="70" y="206" width="300" height="68" rx="14"/>`);
    parts.push(`<text class="wu-back-note" x="220" y="235" text-anchor="middle">Wrap all 10 strings,</text>`);
    parts.push(`<text class="wu-back-note" x="220" y="257" text-anchor="middle">then flip to see the raised tracks.</text>`);
  }
  els.backSvg.innerHTML = parts.join('');
}

function renderKeys() {
  if (!state.key) return;
  const v = verifyKey(state.key, state.links);
  renderPicker();
  renderFront();
  renderBack();
  els.flipInner.classList.toggle('is-flipped', state.flipped);
  els.flipInner.querySelector('.wu-front')?.setAttribute('aria-hidden', String(state.flipped));
  els.flipInner.querySelector('.wu-back')?.setAttribute('aria-hidden', String(!state.flipped));
  els.keyTitle.textContent = state.key.title;

  if (state.flipped && v.complete) {
    els.keyStatus.className = `xg-pill ${v.clean ? 'ok' : 'warn'}`;
    els.keyStatus.textContent = v.clean ? '✓ All strings in their tracks' : `${v.wrongCount} string${v.wrongCount === 1 ? '' : 's'} crossed`;
  } else if (v.complete) {
    els.keyStatus.className = 'xg-pill ok';
    els.keyStatus.textContent = 'All 10 wrapped — flip it!';
  } else {
    els.keyStatus.className = 'xg-pill';
    els.keyStatus.textContent = `String ${v.linkedCount + 1} of ${KEY_PIN_COUNT}`;
  }
  els.keySub.textContent = state.flipped
    ? 'Back of the key: green strings sit in their raised tracks, amber strings cross them.'
    : "Tap the answer for the glowing pin — or drag a string across from it.";

  els.unwrapBtn.hidden = !(state.flipped && v.complete && !v.clean);
  els.undoStringBtn.disabled = state.linkOrder.length === 0 || state.keyFinished;
  els.flipBtn.textContent = state.flipped ? '⟲ Flip to Front (F)' : '⟲ Flip Key (F)';
  els.flipBtn.className = `xg-btn xg-btn-sm ${v.complete && !state.flipped ? 'xg-btn-ok' : 'xg-btn-primary'}`;
}

function linkRow(row, slot) {
  if (state.keyFinished || !state.key) return;
  const active = activeRow();
  if (row !== active) return;
  if (state.links.includes(slot)) {
    sdk.sfx('lock-rattle');
    setFeedback('That answer pin already has a string. Pick another one!', 'warn');
    return;
  }
  if (state.flipped) state.flipped = false;
  state.links[row] = slot;
  state.linkOrder.push(row);
  sdk.sfx('window-snap');
  const next = activeRow();
  if (next < 0) {
    setFeedback('All 10 strings wrapped! Flip the key (F) to check the raised tracks on the back.', 'ok');
    say('All strings wrapped! Flip the key to check.');
  } else {
    setFeedback(`String ${row + 1} wrapped. Next: pin ${next + 1}, ${state.key.problems[next].text}.`);
  }
  setHint(keyHint(state.key, state.links));
  renderKeys();
  pushState();
}

function undoString() {
  if (state.keyFinished || state.linkOrder.length === 0) return;
  const row = state.linkOrder.pop();
  state.links[row] = null;
  state.flipped = false;
  sdk.sfx('press-detent');
  setFeedback(`Unwrapped pin ${row + 1}.`);
  setHint(keyHint(state.key, state.links));
  renderKeys();
  pushState();
}

function unwrapAmber() {
  const v = verifyKey(state.key, state.links);
  if (!v.complete || v.clean) return;
  for (const r of v.results) {
    if (!r.ok) {
      state.links[r.index] = null;
      state.linkOrder = state.linkOrder.filter((x) => x !== r.index);
    }
  }
  state.flipped = false;
  sdk.sfx('press-detent');
  setFeedback(`Unwrapped ${v.wrongCount} amber string${v.wrongCount === 1 ? '' : 's'}. Re-wrap them and flip again!`, 'warn');
  setHint(keyHint(state.key, state.links));
  renderKeys();
  pushState();
}

function resetKey() {
  sdk.sfx('press-detent');
  loadKey(state.keyId, { announce: false });
  setFeedback('Fresh key! Start at pin 1.');
}

function toggleFlip(force) {
  if (!state.key) return;
  const next = typeof force === 'boolean' ? force : !state.flipped;
  if (next === state.flipped) return;
  state.flipped = next;
  sdk.sfx('theme-switch');
  renderKeys();
  if (state.flipped) evaluateKey();
  pushState();
}

function evaluateKey() {
  const v = verifyKey(state.key, state.links);
  if (!v.complete) {
    setFeedback(`Only ${v.linkedCount} of ${KEY_PIN_COUNT} strings so far — the tracks rise when every string is wrapped.`);
    return;
  }
  if (!state.firstCheck) state.firstCheck = v.results.map((r) => r.ok);
  if (v.clean) {
    void finishKey();
    return;
  }
  sdk.sfx('lock-rattle');
  setFeedback(`${v.correctCount} strings sit in their tracks, ${v.wrongCount} cross. Tap Unwrap Amber and try those again.`, 'warn');
  setHint(keyHint(state.key, state.links, { flipped: true }));
  say(`${v.wrongCount} strings cross the tracks. Let's fix them.`);
}

async function finishKey() {
  if (state.keyFinished) return;
  state.keyFinished = true;
  const clean = state.firstCheck.every(Boolean);
  const key = state.key;
  const ms = Math.max(500, Date.now() - state.keyStartMs);
  const attempts = key.problems.map((p, i) => ({
    skillId: `math.facts.${key.op === '+' ? 'add' : 'sub'}.${key.n}`,
    itemId: `${key.id}:${p.text}`,
    correct: true,
    firstTry: Boolean(state.firstCheck[i]),
    hints: i === 0 ? state.keyHints : 0,
    ms: Math.round(ms / KEY_PIN_COUNT),
    at: Date.now(),
  }));
  sdk.sfx('coin-chime');
  renderKeys();
  await reportRound(key.id, attempts);

  if (!state.progress.keysDone.includes(key.id)) state.progress.keysDone.push(key.id);
  let msg = clean ? `Clean key! Every string sat in its track on the first flip.` : `Key fixed! All strings are in their tracks now.`;
  if (clean && !state.progress.keysClean.includes(key.id)) {
    state.progress.keysClean.push(key.id);
    const awarded = await awardMilestone(`Clean Fact Key ${key.label}`);
    if (awarded) msg = `★ +${MILESTONE_COINS} Coins! ${msg}`;
  }
  const nextKey = FACT_KEYS.find((k) => !state.progress.keysClean.includes(k.id) && k.id !== key.id);
  setFeedback(`${msg}${nextKey ? ` Try key ${nextKey.label} next!` : ''}`, 'ok');
  setHint(keyHint(state.key, state.links, { flipped: true }));
  say(clean ? 'Clean key! Every string is in its track.' : 'All fixed! Great checking.');
  await saveProgress();
  renderAll();
  pushState();
}

/* ======================================================================== */
/* Tab 2 — Integer Bar Workbench                                            */
/* ======================================================================== */

function currentProblem() {
  return state.lesson?.problems[state.problemIndex] ?? null;
}

function loadLesson(n, { announce = true } = {}) {
  const num = Math.min(LESSON_COUNT, Math.max(1, Math.round(Number(n) || 1)));
  state.lessonNo = num;
  state.lesson = getLesson(num);
  state.problemIndex = 0;
  state.solved = state.lesson.problems.map(() => false);
  state.mistakes = state.lesson.problems.map(() => 0);
  state.hints = state.lesson.problems.map(() => 0);
  state.lessonFinished = false;
  startProblem();
  if (announce) {
    setFeedback(`Lesson ${num}: ${state.lesson.title}. ${state.lesson.focus}`);
    say(`Lesson ${num}. ${state.lesson.title}. ${currentProblem().spoken}`);
  }
  renderAll();
  pushState();
}

function startProblem() {
  state.rods = [];
  state.ghost = null;
  state.problemStartMs = Date.now();
  setHint(lessonHint(currentProblem(), state.rods));
}

function renderLessonStrip() {
  const done = state.progress.lessonsDone;
  els.lessonStrip.innerHTML = Array.from({ length: LESSON_COUNT }, (_, i) => {
    const n = i + 1;
    const cls = ['wu-lesson-chip'];
    if (n === state.lessonNo) cls.push('is-current');
    else if (done.includes(n)) cls.push('is-done');
    return `<button type="button" class="${cls.join(' ')}" data-lesson="${n}" title="Lesson ${n}: ${esc(getLesson(n).title)}" aria-pressed="${n === state.lessonNo}">${n}</button>`;
  }).join('');
  const cur = els.lessonStrip.querySelector('.is-current');
  if (cur && typeof cur.scrollIntoView === 'function') cur.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function rodSpan(v, leftU, pct, { removeIdx = null, locked = false } = {}) {
  const c = rodFor(v);
  const style = `left:${pct(leftU)};width:${pct(v)};--rod:${c.color};--rod-ink:${c.ink};--v:${v}`;
  if (removeIdx !== null) {
    return `<button type="button" class="wu-rod" data-remove="${removeIdx}" style="${style}" title="Take back the ${c.name.toLowerCase()} ${v}-rod" aria-label="Placed ${v} rod, tap to take back">${v}</button>`;
  }
  return `<div class="wu-rod${locked ? ' is-locked' : ''}" style="${style}" aria-label="${v} rod">${v}</div>`;
}

function lockedTerm(t, cursor, pct, out) {
  if (t === 0) {
    out.push(`<span class="wu-zero" style="left:${pct(cursor)}">+0</span>`);
    return cursor;
  }
  let c = cursor;
  for (const piece of minimalRods(t)) {
    out.push(rodSpan(piece, c, pct, { locked: true }));
    c += piece;
  }
  return c;
}

function renderMat() {
  const p = currentProblem();
  const solved = state.solved[state.problemIndex];
  const s = checkSlot(p, state.rods);
  const known = bottomKnown(p);
  const top = topTotal(p);
  const ghostSum = state.ghost && !solved ? sumRods(state.ghost) : 0;
  const scale = Math.max(rowScale(p), Math.ceil((known + s.sum + ghostSum) / 10) * 10);
  const pct = (u) => `${((u / scale) * 100).toFixed(3)}%`;
  const hasTen = scale === 20;

  const scaleMarks = [];
  for (let u = 0; u <= scale; u += scale > 10 ? 5 : 1) scaleMarks.push(`<span style="left:${pct(u)}">${u}</span>`);
  if (hasTen) {
    scaleMarks.push(`<span class="wu-band" style="left:calc(${pct(1)} + 2px)">TENS</span>`);
    scaleMarks.push(`<span class="wu-band" style="left:calc(${pct(11)} + 2px)">UNITS</span>`);
  }

  const topParts = [];
  if (p.topStyle === 'outline') {
    topParts.push(`<div class="wu-outline" style="width:${pct(top)}">${top}</div>`);
  } else {
    let c = 0;
    for (const t of p.top) c = lockedTerm(t, c, pct, topParts);
  }

  const bottomParts = [];
  let c = 0;
  for (const t of p.bottom) {
    if (t !== '?') {
      c = lockedTerm(t, c, pct, bottomParts);
      continue;
    }
    const slotLen = Math.max(s.sum + ghostSum, s.sum === 0 ? 1.4 : s.sum);
    const slotCls = ['wu-slot'];
    if (solved || s.ok) slotCls.push('is-ok');
    else if (s.over) slotCls.push('is-over');
    bottomParts.push(`<div class="${slotCls.join(' ')}" style="left:${pct(c)};width:${pct(slotLen)}">${s.sum === 0 && !ghostSum ? '?' : ''}</div>`);
    let rc = c;
    state.rods.forEach((v, idx) => {
      bottomParts.push(rodSpan(v, rc, pct, { removeIdx: solved ? null : idx }));
      rc += v;
    });
    if (state.ghost && !solved) {
      for (const g of state.ghost) {
        const gc = rodFor(g);
        bottomParts.push(`<div class="wu-ghost" data-ghost="${g}" style="left:${pct(rc)};width:${pct(g)};--rod:${gc.color};--v:${g}" title="Ghost rod hint — try matching this length" aria-hidden="true"></div>`);
        rc += g;
      }
    }
    c += slotLen;
  }

  const trackStyle = `--scale:${scale}`;
  els.mat.innerHTML = `
    <div class="wu-scale">${scaleMarks.join('')}</div>
    <div class="wu-row-label">${p.topStyle === 'outline' ? 'Target length' : 'Top bar'}</div>
    <div class="wu-track${hasTen ? ' has-ten' : ''}" style="${trackStyle}">${topParts.join('')}</div>
    <div class="wu-row-label">Your bar</div>
    <div class="wu-track${hasTen ? ' has-ten' : ''}" id="dropTrack" style="${trackStyle}">${bottomParts.join('')}</div>
    <div class="wu-goal" style="left:calc(18px + (100% - 36px) * ${(top / scale).toFixed(4)})"></div>
  `;
}

function renderEquation() {
  const p = currentProblem();
  const solved = state.solved[state.problemIndex];
  const html = esc(p.text).replace('?', solved ? `<span class="wu-q ok">${p.answer}</span>` : '<span class="wu-q">?</span>');
  els.equation.innerHTML = p.kind === 'build' && solved ? `Build ${p.answer} <span class="wu-q ok">✓</span>` : html;
  els.problemDots.innerHTML = state.lesson.problems
    .map((_, i) => `<span class="wu-dot${state.solved[i] ? ' is-solved' : ''}${i === state.problemIndex ? ' is-current' : ''}" title="Problem ${i + 1}"></span>`)
    .join('');
}

function renderTray() {
  const solved = state.solved[state.problemIndex];
  els.rodTray.innerHTML = RODS.map(
    (r) =>
      `<button type="button" class="wu-tray-rod${state.pulseRods.includes(r.value) ? ' is-pulse' : ''}" data-rod="${r.value}" style="--v:${r.value};--rod:${r.color};--rod-ink:${r.ink}" title="${r.name} ${r.value}-rod" aria-label="${r.name} ${r.value} rod" ${solved ? 'disabled' : ''}>${r.value}</button>`
  ).join('');
}

function renderBars() {
  if (!state.lesson) return;
  const solvedCount = state.solved.filter(Boolean).length;
  const solved = state.solved[state.problemIndex];
  renderLessonStrip();
  els.lessonTitle.textContent = `Lesson ${state.lessonNo} · ${state.lesson.title}`;
  els.lessonFocus.textContent = state.lesson.focus;
  els.lessonStatus.className = `xg-pill${state.lessonFinished ? ' ok' : ''}`;
  els.lessonStatus.textContent = state.lessonFinished
    ? '✓ Lesson complete'
    : `Problem ${state.problemIndex + 1} of ${state.lesson.problems.length} · ${solvedCount} solved`;
  renderEquation();
  renderMat();
  renderTray();
  els.checkBtn.hidden = solved;
  els.nextBtn.hidden = !solved;
  els.nextBtn.textContent = state.lessonFinished ? (state.lessonNo < LESSON_COUNT ? 'Next Lesson →' : 'Back to Lesson 1 →') : 'Next Problem →';
  els.undoRodBtn.disabled = solved || state.rods.length === 0;
  els.clearRodsBtn.disabled = solved || state.rods.length === 0;
  const s = checkSlot(currentProblem(), state.rods);
  els.checkBtn.className = `xg-btn ${s.ok ? 'xg-btn-ok' : 'xg-btn-primary'}`;
}

function addRod(v) {
  const p = currentProblem();
  if (!p || state.solved[state.problemIndex]) return;
  const value = Number(v);
  if (!rodFor(value)) return;
  if (sumRods(state.rods) + value > 20 || state.rods.length >= 12) {
    sdk.sfx('lock-rattle');
    setFeedback('The bar is full — take a rod back first.', 'warn');
    return;
  }
  state.rods.push(value);
  sdk.sfx('window-snap');
  const s = checkSlot(p, state.rods);
  if (s.over) setFeedback('Whoa — your bar runs past the top bar. Tap a rod to take it back.', 'warn');
  else if (s.lengthOk) setFeedback(s.needsTrade ? 'Same length! Can you trade for fewer rods?' : 'The ends line up! Press Check (Enter).', s.needsTrade ? 'warn' : 'ok');
  else setFeedback(`Your bar: ${bottomKnown(p) + s.sum} long. Top bar: ${topTotal(p)} long.`);
  renderBars();
  pushState();
}

function removeRod(idx) {
  if (state.solved[state.problemIndex]) return;
  if (idx < 0 || idx >= state.rods.length) return;
  state.rods.splice(idx, 1);
  sdk.sfx('press-detent');
  renderBars();
  pushState();
}

function clearRods() {
  if (state.solved[state.problemIndex] || state.rods.length === 0) return;
  state.rods = [];
  sdk.sfx('press-detent');
  renderBars();
  pushState();
}

function undoRod() {
  if (state.rods.length === 0) return;
  removeRod(state.rods.length - 1);
}

async function checkProblem() {
  const p = currentProblem();
  const pi = state.problemIndex;
  if (!p || state.solved[pi]) return;
  const s = checkSlot(p, state.rods);
  if (!s.ok) {
    state.mistakes[pi] += 1;
    sdk.sfx('lock-rattle');
    const hint = lessonHint(p, state.rods);
    setFeedback(s.count === 0 ? 'Put some rods on your bar first!' : hint, 'warn');
    setHint(hint);
    pushState();
    return;
  }
  state.solved[pi] = true;
  state.ghost = null;
  sdk.sfx('coin-chime');
  const firstTry = state.mistakes[pi] === 0;
  const allDone = state.solved.every(Boolean);
  setFeedback(
    `${firstTry ? 'First try! ' : ''}${p.kind === 'build' ? `That's ${p.answer}!` : `${p.text.replace('?', String(p.answer))}`}${allDone ? '' : ' Tap Next Problem.'}`,
    'ok'
  );
  say(firstTry ? 'Spot on!' : 'You got it!');
  renderBars();
  pushState();
  if (allDone) await finishLesson();
}

async function finishLesson() {
  if (state.lessonFinished) return;
  state.lessonFinished = true;
  const lesson = state.lesson;
  const attempts = lesson.problems.map((p, i) => ({
    skillId: `math.bars.${p.kind}`,
    itemId: p.id,
    correct: true,
    firstTry: state.mistakes[i] === 0,
    hints: state.hints[i],
    ms: Math.max(400, Date.now() - state.problemStartMs),
    at: Date.now(),
  }));
  await reportRound(`lesson-${lesson.number}`, attempts);
  let msg = `Lesson ${lesson.number} complete — ${lesson.title}!`;
  if (!state.progress.lessonsDone.includes(lesson.number)) {
    state.progress.lessonsDone.push(lesson.number);
    const awarded = await awardMilestone(`Integer Bars Lesson ${lesson.number}`);
    if (awarded) msg = `★ +${MILESTONE_COINS} Coins! ${msg}`;
  }
  setFeedback(msg, 'ok');
  say(`Lesson ${lesson.number} complete!`);
  await saveProgress();
  renderAll();
  pushState();
}

function nextStep() {
  if (state.lessonFinished) {
    sdk.sfx('press-detent');
    loadLesson(state.lessonNo < LESSON_COUNT ? state.lessonNo + 1 : 1);
    void saveProgress();
    return;
  }
  const n = state.lesson.problems.length;
  for (let step = 1; step <= n; step += 1) {
    const idx = (state.problemIndex + step) % n;
    if (!state.solved[idx]) {
      state.problemIndex = idx;
      break;
    }
  }
  sdk.sfx('press-detent');
  startProblem();
  setFeedback(currentProblem().kind === 'build' ? 'Build the length of the dashed outline.' : 'Make your bar exactly as long as the top bar.');
  say(currentProblem().spoken);
  renderBars();
  pushState();
}

/* ======================================================================== */
/* MCP co-pilot                                                             */
/* ======================================================================== */

function getState() {
  const base = { appSlug: SLUG, tab: state.tab, at: Date.now() };
  if (state.tab === 'keys' && state.key) {
    const v = verifyKey(state.key, state.links);
    const row = activeRow();
    return {
      ...base,
      mode: 'string-wrap-fact-keys',
      keyId: state.key.id,
      keyLabel: state.key.label,
      op: state.key.op,
      n: state.key.n,
      activePin: row >= 0 ? row + 1 : null,
      activeProblem: row >= 0 ? state.key.problems[row].text : null,
      wrapped: v.linkedCount,
      total: KEY_PIN_COUNT,
      flipped: state.flipped,
      checked: Boolean(state.firstCheck),
      crossedPins: state.flipped && v.complete ? v.results.filter((r) => !r.ok).map((r) => r.index + 1) : [],
      finished: state.keyFinished,
      cleanKeys: state.progress.keysClean.length,
      hintAttemptCount: state.keyHints,
    };
  }
  const p = currentProblem();
  if (!p) return base;
  const s = checkSlot(p, state.rods);
  return {
    ...base,
    mode: 'integer-bar-workbench',
    lesson: state.lessonNo,
    lessonTitle: state.lesson.title,
    problemNumber: state.problemIndex + 1,
    problemCount: state.lesson.problems.length,
    equation: p.text,
    kind: p.kind,
    topBar: p.top,
    bottomBar: p.bottom,
    placedRods: [...state.rods],
    placedLength: s.sum,
    targetLength: p.answer,
    lengthMatches: s.lengthOk,
    needsTrade: s.needsTrade,
    solved: Boolean(state.solved[state.problemIndex]),
    mistakes: state.mistakes[state.problemIndex] ?? 0,
    ghostRod: state.ghost ? sumRods(state.ghost) : null,
    lessonsDone: state.progress.lessonsDone.length,
    hintAttemptCount: state.hints[state.problemIndex] ?? 0,
  };
}

function pushState() {
  try {
    mcp()?.pushState?.(getState());
  } catch {
    // standalone preview
  }
}

function localHint() {
  return state.tab === 'keys'
    ? keyHint(state.key, state.links, { flipped: state.flipped })
    : lessonHint(currentProblem(), state.rods);
}

function collectNumbers(value, out = []) {
  if (typeof value === 'number' && Number.isFinite(value)) out.push(value);
  else if (typeof value === 'string') {
    for (const m of value.match(/-?\d+(?:\.\d+)?/g) || []) out.push(Number(m));
  } else if (Array.isArray(value)) value.forEach((v) => collectNumbers(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => collectNumbers(v, out));
  return out;
}

function tagNumbers(cmd) {
  const tag = String(cmd?.displayTag || '');
  const inside = /\(([^)]*)\)/.exec(tag);
  return collectNumbers(inside ? inside[1] : '');
}

function pickNumber(cmd, keys) {
  const args = cmd?.args && typeof cmd.args === 'object' ? cmd.args : {};
  for (const k of keys) {
    const n = Number(args[k]);
    if (args[k] !== undefined && args[k] !== null && args[k] !== '' && Number.isFinite(n)) return n;
  }
  const fromArgs = collectNumbers(args);
  if (fromArgs.length) return fromArgs[0];
  const fromTag = tagNumbers(cmd);
  return fromTag.length ? fromTag[0] : null;
}

function pickNumberList(cmd, keys) {
  const args = cmd?.args && typeof cmd.args === 'object' ? cmd.args : {};
  for (const k of keys) {
    if (args[k] !== undefined) {
      const list = collectNumbers(args[k]);
      if (list.length) return list;
    }
  }
  const fromArgs = collectNumbers(args);
  return fromArgs.length ? fromArgs : tagNumbers(cmd);
}

function commandHintText(cmd) {
  const a = cmd?.args && typeof cmd.args === 'object' ? cmd.args : {};
  for (const v of [a.hint, a.question, a.followUpQuestion, cmd?.followUpQuestion, cmd?.spokenHint, a.text, a.prompt]) {
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return '';
}

function setPulse(kind, list) {
  window.clearTimeout(pulseTimer);
  if (kind === 'rows') state.pulseRows = list;
  else state.pulseRods = list;
  renderAll();
  pulseTimer = window.setTimeout(() => {
    state.pulseRows = [];
    state.pulseRods = [];
    renderAll();
  }, 3400);
}

function applyCommand(cmd) {
  if (!cmd || typeof cmd !== 'object') return;
  const id = cmd.commandId ? String(cmd.commandId) : '';
  if (id) {
    if (state.seenCommands.has(id)) return;
    state.seenCommands.add(id);
  }
  state.lastCommand = cmd;
  const tool = String(cmd.toolName || '').toLowerCase();
  const isLocal = !id || id.startsWith('local-');
  setCopilotMode(!isLocal);

  if (tool.includes('ghost')) {
    const raw = pickNumber(cmd, ['value', 'rod', 'length', 'missing', 'n', 'size']);
    const v = raw === null ? null : Math.round(Math.abs(raw));
    if (v && v >= 1 && v <= 20) {
      if (state.tab !== 'bars') setTab('bars', { silent: true });
      if (!state.solved[state.problemIndex]) state.ghost = minimalRods(v);
    }
  } else if (tool.includes('flip')) {
    if (state.tab !== 'keys') setTab('keys', { silent: true });
    toggleFlip(true);
  } else if (/(select|open|set|load)_?key/.test(tool)) {
    const a = cmd.args || {};
    const n = Math.round(pickNumber(cmd, ['n', 'number', 'key', 'value']) ?? NaN);
    const opRaw = String(a.op ?? a.operation ?? cmd.displayTag ?? '');
    const op = /sub|minus|-|\u2212/.test(opRaw) && !/add|plus/.test(String(a.op ?? '')) ? '-' : '+';
    if (n >= 1 && n <= 10) {
      if (state.tab !== 'keys') setTab('keys', { silent: true });
      loadKey(`${op === '-' ? 'sub' : 'add'}-${n}`, { announce: false });
    }
  } else if (tool.includes('lesson')) {
    const n = Math.round(pickNumber(cmd, ['lesson', 'number', 'n', 'value']) ?? NaN);
    if (n >= 1 && n <= LESSON_COUNT) {
      if (state.tab !== 'bars') setTab('bars', { silent: true });
      loadLesson(n, { announce: false });
    }
  } else if (tool.includes('pulse') || tool.includes('highlight')) {
    const list = pickNumberList(cmd, ['pins', 'rows', 'rods', 'tiles', 'values', 'value']).map((x) => Math.round(x));
    if (tool.includes('rod') || tool.startsWith('mathbars')) setPulse('rods', list.filter((x) => x >= 1 && x <= 10));
    else setPulse('rows', list.filter((x) => x >= 1 && x <= KEY_PIN_COUNT).map((x) => x - 1));
  }

  const text = isLocal ? localHint() : commandHintText(cmd) || localHint();
  setHint(text);
  renderAll();
  pushState();
}

async function nudge({ nudge: isNudge = true, prompt } = {}) {
  if (state.busy) return;
  state.busy = true;
  els.nudgeBtn.disabled = true;
  els.nudgeBtn.textContent = '✦ Thinking…';
  els.wave?.classList.add('is-busy');
  sdk.sfx('press-detent');
  if (state.tab === 'keys') state.keyHints += 1;
  else if (state.hints.length) state.hints[state.problemIndex] += 1;
  const attemptCount =
    state.tab === 'keys' ? state.keyHints : state.hints[state.problemIndex] ?? 1;

  let cmd = null;
  try {
    const res = await mcp()?.askCoPilot?.({
      nudge: isNudge,
      prompt,
      hintAttemptCount: attemptCount,
      state: getState(),
    });
    cmd = res && typeof res === 'object' ? (res.command && typeof res.command === 'object' ? res.command : res) : null;
  } catch {
    cmd = null;
  }

  if (cmd && (cmd.toolName || cmd.displayTag || cmd.spokenHint)) {
    const live = Boolean(cmd.commandId) && !String(cmd.commandId).startsWith('local-');
    setCopilotMode(live);
    if (cmd.commandId && state.seenCommands.has(String(cmd.commandId))) {
      // Already applied via registerApp's onCommand dispatch.
      if (!live) {
        const text = localHint();
        setHint(text);
        void sdk.speak(text);
      }
    } else {
      applyCommand(cmd);
      if (!live) void sdk.speak(els.hintText.textContent || localHint());
    }
  } else {
    // Fully offline / no bridge: deterministic Local Coach Socratic hint + TTS.
    setCopilotMode(false);
    const text = localHint();
    setHint(text);
    void sdk.speak(text);
  }

  state.busy = false;
  els.nudgeBtn.disabled = false;
  els.nudgeBtn.textContent = COPILOT.nudgeLabel;
  if (!state.talking) els.wave?.classList.remove('is-busy');
}

function setTalkingUi(active) {
  state.talking = Boolean(active);
  els.talkBtn?.setAttribute('aria-pressed', String(state.talking));
  els.wave?.classList.toggle('is-busy', state.talking || state.busy);
  if (els.talkText) {
    els.talkText.textContent = state.talking ? 'Listening…' : COPILOT.talkLabel;
  }
}

function handleVoiceInput(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return false;
  const lower = text.toLowerCase();
  if (/\bflip\b/.test(lower) && state.tab === 'keys') {
    toggleFlip();
    return true;
  }
  if (/\bcheck\b/.test(lower) && state.tab === 'bars') {
    void checkProblem();
    return true;
  }
  if (/\bundo\b/.test(lower)) {
    if (state.tab === 'keys') undoString();
    else undoRod();
    return true;
  }
  if (/\bnext\b/.test(lower) && state.tab === 'bars' && state.solved[state.problemIndex]) {
    nextStep();
    return true;
  }
  void nudge({ nudge: false, prompt: text });
  return true;
}

async function startTalk() {
  if (state.talking) return;
  state.talkStartedAt = Date.now();
  setTalkingUi(true);
  sdk.sfx('dictation-start');
  let started = null;
  try {
    started = await sdk.startDictation?.();
  } catch {
    started = null;
  }
  if (!started?.ok) {
    setTalkingUi(false);
    setCopilotMode(false);
    void nudge({ nudge: true });
  }
}

async function stopTalk() {
  if (!state.talking) return;
  setTalkingUi(false);
  sdk.sfx('dictation-stop');
  let res = null;
  try {
    res = await sdk.stopDictation?.();
  } catch {
    res = null;
  }
  if (res?.text && res.text.trim()) {
    handleVoiceInput(res.text);
  } else {
    void nudge({ nudge: true });
  }
}

/* ======================================================================== */
/* Input wiring                                                             */
/* ======================================================================== */

function svgPoint(svg, clientX, clientY) {
  const ctm = svg.getScreenCTM();
  if (!ctm) return { x: 0, y: 0 };
  const pt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
  return { x: pt.x, y: pt.y };
}

els.tabs.forEach((btn) => btn.addEventListener('click', () => setTab(btn.dataset.tab)));

function onPickKey(e) {
  const btn = e.target.closest('[data-key]');
  if (!btn) return;
  sdk.sfx('press-detent');
  loadKey(btn.dataset.key);
  void saveProgress();
}
els.addPicker.addEventListener('click', onPickKey);
els.subPicker.addEventListener('click', onPickKey);

els.frontSvg.addEventListener('pointerdown', (e) => {
  const left = e.target.closest('.wu-left.is-active');
  if (!left) return;
  e.preventDefault();
  state.drag = { type: 'pin', row: Number(left.dataset.row), moved: false, sx: e.clientX, sy: e.clientY };
  try {
    els.frontSvg.setPointerCapture(e.pointerId);
  } catch {}
});

els.frontSvg.addEventListener('pointermove', (e) => {
  const d = state.drag;
  if (!d || d.type !== 'pin') return;
  if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 5) return;
  d.moved = true;
  const pt = svgPoint(els.frontSvg, e.clientX, e.clientY);
  const line = els.frontSvg.querySelector('#dragLine');
  if (line) line.setAttribute('d', stringPath(VB.leftPin, rowY(d.row), pt.x, pt.y));
});

function endPinDrag(e) {
  const d = state.drag;
  if (!d || d.type !== 'pin') return;
  state.drag = null;
  try {
    els.frontSvg.releasePointerCapture(e.pointerId);
  } catch {}
  const line = els.frontSvg.querySelector('#dragLine');
  if (line) line.setAttribute('d', '');
  if (!d.moved) return;
  state.suppressClick = true;
  window.setTimeout(() => {
    state.suppressClick = false;
  }, 0);
  const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-slot]');
  if (hit) linkRow(d.row, Number(hit.dataset.slot));
  else {
    const pt = svgPoint(els.frontSvg, e.clientX, e.clientY);
    // Forgiving drop: nearest answer pin when released near the right column.
    if (Math.abs(pt.x - VB.rightPin) < 46) {
      const slot = Math.round((pt.y - VB.top) / VB.gap);
      if (slot >= 0 && slot < KEY_PIN_COUNT) linkRow(d.row, slot);
    }
  }
}
els.frontSvg.addEventListener('pointerup', endPinDrag);
els.frontSvg.addEventListener('pointercancel', (e) => {
  state.drag = null;
  const line = els.frontSvg.querySelector('#dragLine');
  if (line) line.setAttribute('d', '');
  try {
    els.frontSvg.releasePointerCapture(e.pointerId);
  } catch {}
});

els.frontSvg.addEventListener('click', (e) => {
  if (state.suppressClick) return;
  const left = e.target.closest('.wu-left.is-active');
  if (left && state.key) {
    const p = state.key.problems[Number(left.dataset.row)];
    if (p) void sdk.speak(p.spoken);
    return;
  }
  const right = e.target.closest('[data-slot]');
  if (!right || right.classList.contains('is-used')) return;
  const row = activeRow();
  if (row >= 0) linkRow(row, Number(right.dataset.slot));
});

els.frontSvg.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const right = e.target.closest?.('[data-slot]');
  if (!right) return;
  e.preventDefault();
  e.stopPropagation();
  const row = activeRow();
  if (row >= 0 && !right.classList.contains('is-used')) linkRow(row, Number(right.dataset.slot));
});

els.undoStringBtn.addEventListener('click', undoString);
els.unwrapBtn.addEventListener('click', unwrapAmber);
els.resetKeyBtn.addEventListener('click', resetKey);
els.flipBtn.addEventListener('click', () => toggleFlip());

els.lessonStrip.addEventListener('click', (e) => {
  const chip = e.target.closest('[data-lesson]');
  if (!chip) return;
  sdk.sfx('press-detent');
  loadLesson(Number(chip.dataset.lesson));
  void saveProgress();
});

els.mat.addEventListener('click', (e) => {
  const rod = e.target.closest('[data-remove]');
  if (rod) removeRod(Number(rod.dataset.remove));
});

// Rod tray: click (keyboard) or pointer drag onto the mat.
els.rodTray.addEventListener('click', (e) => {
  if (e.detail !== 0) return; // pointer clicks are handled by pointerup below
  const btn = e.target.closest('[data-rod]');
  if (btn && !btn.disabled) addRod(Number(btn.dataset.rod));
});

els.rodTray.addEventListener('pointerdown', (e) => {
  const btn = e.target.closest('[data-rod]');
  if (!btn || btn.disabled || e.button > 0) return;
  e.preventDefault();
  state.drag = { type: 'rod', value: Number(btn.dataset.rod), sx: e.clientX, sy: e.clientY, moved: false, ghostEl: null, btn };
  try {
    btn.setPointerCapture(e.pointerId);
  } catch {}
});

function overMat(x, y) {
  const r = els.mat.getBoundingClientRect();
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}

els.rodTray.addEventListener('pointermove', (e) => {
  const d = state.drag;
  if (!d || d.type !== 'rod') return;
  if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 6) return;
  if (!d.moved) {
    d.moved = true;
    const c = rodFor(d.value);
    const el = document.createElement('div');
    el.className = 'wu-drag-rod';
    el.style.setProperty('--rod', c.color);
    el.style.setProperty('--rod-ink', c.ink);
    el.style.width = `${d.btn.getBoundingClientRect().width}px`;
    el.textContent = String(d.value);
    document.body.appendChild(el);
    d.ghostEl = el;
  }
  d.ghostEl.style.left = `${e.clientX - 18}px`;
  d.ghostEl.style.top = `${e.clientY - 18}px`;
  els.mat.classList.toggle('is-drop', overMat(e.clientX, e.clientY));
});

function endRodDrag(e, cancelled) {
  const d = state.drag;
  if (!d || d.type !== 'rod') return;
  state.drag = null;
  try {
    d.btn.releasePointerCapture(e.pointerId);
  } catch {}
  d.ghostEl?.remove();
  els.mat.classList.remove('is-drop');
  if (cancelled) return;
  if (!d.moved) addRod(d.value);
  else if (overMat(e.clientX, e.clientY)) addRod(d.value);
}
els.rodTray.addEventListener('pointerup', (e) => endRodDrag(e, false));
els.rodTray.addEventListener('pointercancel', (e) => endRodDrag(e, true));

els.undoRodBtn.addEventListener('click', undoRod);
els.clearRodsBtn.addEventListener('click', clearRods);
els.checkBtn.addEventListener('click', () => void checkProblem());
els.nextBtn.addEventListener('click', nextStep);
els.readEqBtn.addEventListener('click', () => {
  const p = currentProblem();
  if (p) void sdk.speak(p.spoken);
});
els.nudgeBtn.addEventListener('click', () => void nudge({ nudge: true }));

if (els.talkBtn) {
  els.talkBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    state.talkPointerHandled = true;
    if (state.talking) {
      void stopTalk();
      return;
    }
    void startTalk();
  });
  els.talkBtn.addEventListener('pointerup', () => {
    if (state.talking && Date.now() - state.talkStartedAt > 260) void stopTalk();
  });
  els.talkBtn.addEventListener('pointerleave', () => {
    if (state.talking && Date.now() - state.talkStartedAt > 260) void stopTalk();
  });
  els.talkBtn.addEventListener('pointercancel', () => {
    if (state.talking) void stopTalk();
  });
  els.talkBtn.addEventListener('click', () => {
    if (state.talkPointerHandled) {
      state.talkPointerHandled = false;
      return;
    }
    if (state.talking) void stopTalk();
    else void startTalk();
  });
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'MetaRight') {
    if (!e.repeat && !state.talking) {
      e.preventDefault();
      void startTalk();
    }
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  if (e.key === 'f' || e.key === 'F') {
    if (state.tab === 'keys') {
      e.preventDefault();
      toggleFlip();
    }
    return;
  }
  if (e.key === 'Backspace') {
    e.preventDefault();
    if (state.tab === 'keys') undoString();
    else undoRod();
    return;
  }
  if (e.key === 'Enter') {
    if (document.activeElement?.tagName === 'BUTTON' || document.activeElement?.closest?.('[data-slot]')) return;
    if (state.tab === 'bars') {
      e.preventDefault();
      if (state.solved[state.problemIndex]) nextStep();
      else void checkProblem();
    } else if (activeRow() < 0 && !state.flipped) {
      e.preventDefault();
      toggleFlip(true);
    }
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'MetaRight' && state.talking) {
    e.preventDefault();
    void stopTalk();
  }
});

window.addEventListener('blur', () => {
  if (state.talking) void stopTalk();
});

/* ======================================================================== */
/* Boot                                                                     */
/* ======================================================================== */

async function boot() {
  state.ctx = await sdk.ready();
  if (state.ctx?.reducedMotion) document.documentElement.dataset.motion = 'reduce';

  let saved = null;
  try {
    saved = await sdk.load(SAVE_KEY);
  } catch {
    saved = null;
  }
  if (saved && typeof saved === 'object') {
    const ids = new Set(FACT_KEYS.map((k) => k.id));
    const lessonOk = (n) => Number.isInteger(n) && n >= 1 && n <= LESSON_COUNT;
    state.progress.keysClean = Array.isArray(saved.keysClean) ? saved.keysClean.filter((x) => ids.has(x)) : [];
    state.progress.keysDone = Array.isArray(saved.keysDone) ? saved.keysDone.filter((x) => ids.has(x)) : [];
    state.progress.lessonsDone = Array.isArray(saved.lessonsDone) ? saved.lessonsDone.filter(lessonOk) : [];
    if (ids.has(saved.keyId)) state.keyId = saved.keyId;
    if (lessonOk(saved.lessonNo)) state.lessonNo = saved.lessonNo;
    if (saved.tab === 'bars') state.tab = 'bars';
  }
  const params = new URLSearchParams(location.search);
  if (params.get('tab') === 'bars' || params.get('tab') === 'keys') state.tab = params.get('tab');

  loadKey(state.keyId, { announce: false });
  loadLesson(state.lessonNo, { announce: false });
  setHint(localHint());
  setFeedback(
    state.tab === 'keys'
      ? 'Pick a fact key and wrap the strings in order — then flip it to check!'
      : 'Lay rods on the bottom bar until it is exactly as long as the top bar.'
  );

  try {
    mcp()?.registerApp?.(SLUG, { appTitle: 'Wrap-Ups Drill', getState, onCommand: (cmd) => applyCommand(cmd) });
  } catch {
    // standalone preview without MCP bridge
  }
  sdk.onDictation?.((text) => handleVoiceInput(text));
  sdk.onThemeChange(() => renderAll());
  renderAll();
  pushState();
}

void boot();
