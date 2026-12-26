import { sdk } from '../_sdk/xploreos-sdk.js';
import { DifficultyDirector, mountModeBar } from '../_sdk/procedural-director.js';
import { POD_ATTRS, POD_ATTR_KEYS, generateRound, verifyRound } from './generator.js';
import { THEME_PALETTES, drawBlueprintBackdrop } from './src/canvas-primitives.js';
import { drawGearsScene, drawLeverScene, drawRampScene } from './src/canvas-core-scenes.js';
import { drawAirlockScene, drawMediumChainScene } from './src/canvas-advanced-scenes.js';
import { renderRail } from './src/rail-hud.js';
import { createSimulationController } from './src/simulation.js';

const SLUG = 'torque-contraptions';
const MILESTONE_EVERY = 3;

const els = {
  topbar: document.getElementById('topbar'),
  stageTitle: document.getElementById('stageTitle'),
  parBadge: document.getElementById('parBadge'),
  readBtn: document.getElementById('readBtn'),
  hintBtn: document.getElementById('hintBtn'),
  canvas: document.getElementById('benchCanvas'),
  promptStrip: document.getElementById('promptStrip'),
  runBtn: document.getElementById('runBtn'),
  railControls: document.getElementById('railControls'),
  feedbackBanner: document.getElementById('feedbackBanner'),
  nextBtn: document.getElementById('nextBtn'),
};

const ctx2d = els.canvas.getContext('2d');

const state = {
  ctx: null,
  visualTheme: 'xplore',
  director: null,
  modeBar: null,
  round: null,
  angleDeg: 25,
  fulcrum: 4,
  selectedZ2: 12,
  selectedBridgeId: 'rubber',
  coilPower: 1,
  testPod: { material: 'metal', weight: 'light', shape: 'sphere', color: 'cyan', stripe: 'plain' },
  ruleDraft: { op: 'AND', c0Neg: false, c0Choice: 'material:metal', c1Neg: false, c1Choice: 'weight:light' },
  telemetry: [],
  runToken: 0,
  simRunning: false,
  simStart: 0,
  simDuration: 1.5,
  simData: null,
  circuitActive: false,
  circuitBlockedAtGap: false,
  craneLiftProgress: 0,
  ghost: null,
  roundSolved: false,
  parEarned: false,
  parStarsTotal: 0,
  hadMistake: false,
  hintsUsed: 0,
  roundStartMs: 0,
  solvedCount: 0,
  streak: 0,
  lastFrameTs: 0,
  animTime: 0,
};

function setFeedback(text, kind = '') {
  els.feedbackBanner.textContent = text;
  els.feedbackBanner.className = `xg-banner tc-feedback${kind ? ` ${kind}` : ''}`;
}

function updateStatsBar() {
  if (!state.modeBar) return;
  const coins = state.ctx?.coins ?? 0;
  state.modeBar.setStatHtml(
    `<span class="xg-pill ok">★ ${state.parStarsTotal}</span><span class="xg-pill warn">🔥 ${state.streak}</span><span class="xg-pill ok">🪙 ${coins}</span>`
  );
}

function renderRailUi() {
  renderRail(els, state);
}

const simCtrl = createSimulationController({
  slug: SLUG,
  milestoneEvery: MILESTONE_EVERY,
  state,
  setFeedback,
  renderRailUi,
  updateStatsBar,
});

let rafId = 0;
let hostPaused = false;
let lastDrawTs = 0;
let dirtyFrame = true;

function markDirtyAndEnsureLoop() {
  dirtyFrame = true;
  ensureRenderLoop();
}

function stopRenderLoop() {
  if (!rafId) return;
  cancelAnimationFrame(rafId);
  rafId = 0;
}

function ensureRenderLoop() {
  if (hostPaused || document.hidden) {
    stopRenderLoop();
    return;
  }
  if (rafId) return;
  state.lastFrameTs = 0;
  rafId = requestAnimationFrame(renderCanvas);
}

function renderCanvas(ts) {
  rafId = 0;
  if (hostPaused || document.hidden) return;
  const activeAnim = Boolean(state.simRunning || state.circuitActive);
  // Throttle ambient idle scenes to ~15fps while keeping full 60fps during simulation/active circuit
  if (!activeAnim && !dirtyFrame && lastDrawTs && ts - lastDrawTs < 66) {
    rafId = requestAnimationFrame(renderCanvas);
    return;
  }
  dirtyFrame = false;
  lastDrawTs = ts;

  const dt = Math.min(0.05, (ts - (state.lastFrameTs || ts)) / 1000);
  state.lastFrameTs = ts;
  state.animTime += dt;

  const pal = THEME_PALETTES[state.visualTheme] || THEME_PALETTES.obsidian;
  drawBlueprintBackdrop(ctx2d, pal);

  const elapsed = state.simRunning ? (performance.now() - state.simStart) / 1000 : 0;
  if (state.round) {
    if (state.round.tier === 'core') {
      if (state.round.machine === 'ramp') drawRampScene(ctx2d, state, pal, state.animTime, elapsed);
      else if (state.round.machine === 'lever') drawLeverScene(ctx2d, state, pal, state.animTime, elapsed);
      else drawGearsScene(ctx2d, state, pal, state.animTime, elapsed);
    } else if (state.round.tier === 'medium') {
      drawMediumChainScene(ctx2d, state, pal, state.animTime, elapsed);
    } else {
      drawAirlockScene(ctx2d, state, pal, state.animTime, elapsed);
    }
  }

  if (state.simRunning && elapsed >= state.simDuration) {
    simCtrl.finishSimulation();
  }
  rafId = requestAnimationFrame(renderCanvas);
}

function loadNextRound() {
  state.runToken += 1;
  state.round = state.director.nextRound(generateRound, verifyRound);
  state.simRunning = false;
  state.simData = null;
  state.circuitActive = false;
  state.circuitBlockedAtGap = false;
  state.ghost = null;
  state.telemetry = [];
  state.roundSolved = false;
  state.parEarned = false;
  state.hadMistake = false;
  state.hintsUsed = 0;
  state.roundStartMs = Date.now();

  if (state.round.tier === 'core') {
    if (state.round.machine === 'ramp') state.angleDeg = state.round.ramp.startAngle;
    else if (state.round.machine === 'lever') state.fulcrum = state.round.lever.startFulcrum;
    else state.selectedZ2 = state.round.gears.startZ2;
  } else if (state.round.tier === 'medium') {
    state.angleDeg = state.round.stage1.startAngle;
    state.selectedBridgeId = state.round.stage2.startBridgeId;
    state.coilPower = state.round.stage2.startCoil;
  } else {
    state.testPod = { ...state.round.airlock.defaultPod };
    state.ruleDraft = { op: 'AND', c0Neg: false, c0Choice: 'material:metal', c1Neg: false, c1Choice: 'weight:light' };
  }

  setFeedback('Tune your controls on the right, then press RUN (Space) to test!');
  renderRailUi();
  updateStatsBar();
  markDirtyAndEnsureLoop();
  if (state.ctx?.readAloud) void sdk.speak(state.round.spokenPrompt);
}

els.runBtn.addEventListener('click', simCtrl.triggerRun);
els.readBtn.addEventListener('click', () => {
  if (!state.round) return;
  sdk.sfx('press-detent');
  void sdk.speak(state.round.spokenPrompt);
});
els.hintBtn.addEventListener('click', simCtrl.handleHint);
els.nextBtn.addEventListener('click', () => {
  sdk.sfx('press-detent');
  loadNextRound();
});

els.railControls.addEventListener('click', (e) => {
  if (state.simRunning) return;
  const target = e.target.closest('button');
  if (!target) return;

  if (target.id === 'angleDownBtn') {
    state.angleDeg = Math.max(15, state.angleDeg - 5);
    sdk.sfx('hover-tick');
  } else if (target.id === 'angleUpBtn') {
    state.angleDeg = Math.min(55, state.angleDeg + 5);
    sdk.sfx('hover-tick');
  } else if (target.dataset.setAngle) {
    state.angleDeg = Number(target.dataset.setAngle);
    sdk.sfx('press-detent');
  } else if (target.id === 'fulcLeftBtn' && state.round?.lever) {
    state.fulcrum = Math.max(state.round.lever.x1 + 1, state.fulcrum - 1);
    sdk.sfx('hover-tick');
  } else if (target.id === 'fulcRightBtn' && state.round?.lever) {
    state.fulcrum = Math.min(state.round.lever.x2 - 1, state.fulcrum + 1);
    sdk.sfx('hover-tick');
  } else if (target.dataset.setFulcrum) {
    state.fulcrum = Number(target.dataset.setFulcrum);
    sdk.sfx('press-detent');
  } else if (target.dataset.setGear) {
    state.selectedZ2 = Number(target.dataset.setGear);
    sdk.sfx('window-snap');
  } else if (target.dataset.setBridge) {
    state.selectedBridgeId = target.dataset.setBridge;
    state.circuitBlockedAtGap = false;
    sdk.sfx('window-snap');
  } else if (target.dataset.setCoil) {
    state.coilPower = Number(target.dataset.setCoil);
    sdk.sfx('press-detent');
  } else if (target.dataset.podAttr && target.dataset.podVal) {
    state.testPod[target.dataset.podAttr] = target.dataset.podVal;
    sdk.sfx('hover-tick');
  } else if (target.id === 'randPodBtn') {
    for (const k of POD_ATTR_KEYS) state.testPod[k] = POD_ATTRS[k][Math.random() < 0.5 ? 0 : 1];
    sdk.sfx('press-detent');
  } else if (target.id === 'toggleC0Neg') {
    state.ruleDraft.c0Neg = !state.ruleDraft.c0Neg;
    sdk.sfx('press-detent');
  } else if (target.id === 'toggleC1Neg') {
    state.ruleDraft.c1Neg = !state.ruleDraft.c1Neg;
    sdk.sfx('press-detent');
  } else if (target.dataset.ruleOp) {
    state.ruleDraft.op = target.dataset.ruleOp;
    sdk.sfx('press-detent');
  } else if (target.id === 'unlockAirlockBtn') {
    simCtrl.handleUnlockAirlock();
    return;
  } else {
    return;
  }
  renderRailUi();
  markDirtyAndEnsureLoop();
});

els.railControls.addEventListener('change', (e) => {
  if (e.target.id === 'selC0') state.ruleDraft.c0Choice = e.target.value;
  if (e.target.id === 'selC1') state.ruleDraft.c1Choice = e.target.value;
  markDirtyAndEnsureLoop();
});

window.addEventListener('keydown', (e) => {
  if (document.activeElement?.tagName === 'SELECT' || document.activeElement?.tagName === 'INPUT') return;
  if (e.code === 'Space' && !e.metaKey && !e.ctrlKey && !e.altKey) {
    e.preventDefault();
    if (state.roundSolved && state.round?.tier !== 'hard') {
      sdk.sfx('press-detent');
      loadNextRound();
    } else {
      simCtrl.triggerRun();
    }
  } else if (e.key === 'Enter' && state.roundSolved) {
    e.preventDefault();
    sdk.sfx('press-detent');
    loadNextRound();
  }
});

async function boot() {
  state.ctx = await sdk.ready();
  state.visualTheme = state.ctx?.visualTheme || 'xplore';
  state.director = new DifficultyDirector({ slug: SLUG, sdk });
  await state.director.hydrate(state.ctx, 'science');

  state.modeBar = mountModeBar(els.topbar, state.director, {
    title: 'Torque & Trail Contraptions',
    onTierChange: () => loadNextRound(),
  });

  sdk.onThemeChange((update) => {
    if (update?.visualTheme) {
      state.visualTheme = update.visualTheme;
      markDirtyAndEnsureLoop();
    }
  });
  sdk.onPauseChange((isPaused) => {
    hostPaused = Boolean(isPaused);
    if (hostPaused) {
      stopRenderLoop();
    } else {
      markDirtyAndEnsureLoop();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopRenderLoop();
    } else {
      markDirtyAndEnsureLoop();
    }
  });

  loadNextRound();
  ensureRenderLoop();
}

void boot();
