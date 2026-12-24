import { sdk } from '../_sdk/xploreos-sdk.js';
import { FACT_KEYS, LESSON_COUNT, SLUG, keyHint, lessonHint } from './generator.js';
import { COPILOT, MILESTONE_COINS, SAVE_KEY, createInitialState, currentProblem, mcp } from './src/state.js';
import { createKeysController } from './src/keys-board.js';
import { createBarsController } from './src/bars-board.js';
import { createCopilotController } from './src/copilot-mcp.js';
import { bindInputs } from './src/input.js';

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

const state = createInitialState();

const say = (text) => {
  if (state.ctx?.readAloud && text) void sdk.speak(text);
};
const setFeedback = (text, kind = '') => {
  els.feedback.textContent = text;
  els.feedback.className = `xg-banner${kind ? ` ${kind}` : ''}`;
};
const setHint = (text) => {
  els.hintText.textContent = text;
};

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

let keys = null;
let bars = null;

function renderAll() {
  renderTopbar();
  renderMcpTag();
  if (state.tab === 'keys') keys.renderKeys();
  else bars.renderBars();
}

const copilot = createCopilotController({
  els,
  state,
  setHint,
  setCopilotMode,
  renderAll,
  setTab: (...args) => setTab(...args),
  getKeys: () => keys,
  getBars: () => bars,
});

function setTab(tab, { silent = false } = {}) {
  if ((tab !== 'keys' && tab !== 'bars') || state.tab === tab) return;
  state.tab = tab;
  if (!silent) sdk.sfx('window-snap');
  setFeedback(
    tab === 'keys'
      ? 'Wrap each string from its problem pin to the answer pin, top to bottom. Then flip the key!'
      : 'Lay rods on the bottom bar until it is exactly as long as the top bar.'
  );
  setHint(tab === 'keys' ? keyHint(state.key, state.links, { flipped: state.flipped }) : lessonHint(currentProblem(state), state.rods));
  renderAll();
  void saveProgress();
  copilot.pushState();
}

const sharedDeps = {
  els,
  state,
  say,
  setFeedback,
  setHint,
  renderAll,
  saveProgress,
  awardMilestone,
  reportRound,
  pushState: copilot.pushState,
};
keys = createKeysController(sharedDeps);
bars = createBarsController(sharedDeps);
bindInputs({ els, state, setTab, saveProgress, keys, bars, copilot });

async function boot() {
  state.ctx = await sdk.ready();
  if (state.ctx?.reducedMotion) document.documentElement.dataset.motion = 'reduce';

  let saved = null;
  try { saved = await sdk.load(SAVE_KEY); } catch { saved = null; }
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

  keys.loadKey(state.keyId, { announce: false });
  bars.loadLesson(state.lessonNo, { announce: false });
  setHint(copilot.localHint());
  setFeedback(
    state.tab === 'keys'
      ? 'Pick a fact key and wrap the strings in order — then flip it to check!'
      : 'Lay rods on the bottom bar until it is exactly as long as the top bar.'
  );

  try {
    mcp()?.registerApp?.(SLUG, { appTitle: 'Wrap-Ups Drill', getState: copilot.getState, onCommand: (cmd) => copilot.applyCommand(cmd) });
  } catch {
    // standalone preview without MCP bridge
  }
  sdk.onDictation?.((text) => copilot.handleVoiceInput(text));
  sdk.onThemeChange(() => renderAll());
  renderAll();
  copilot.pushState();
}

void boot();
