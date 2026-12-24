import { sdk } from '/games/_sdk/xploreos-sdk.js';
import { DifficultyDirector, mountModeBar } from '/games/_sdk/procedural-director.js';
import {
  computeSoftmax,
  generateRound,
  simulateAutoWeave,
  steeringCandidatesFor,
  verifyRound,
} from './generator.js';
import { renderScene } from './src/scene-svg.js';
import { renderProbabilityMeter, renderTokenTrack } from './src/render-board.js';

const SLUG = 'token-loom';
const MILESTONE_STREAK = 5;

const dom = {
  modeBar: document.getElementById('modeBar'),
  missionText: document.getElementById('missionText'),
  missionSub: document.getElementById('missionSub'),
  speakBtn: document.getElementById('speakBtn'),
  nextBtn: document.getElementById('nextBtn'),
  trackLabel: document.getElementById('trackLabel'),
  trackDomainPill: document.getElementById('trackDomainPill'),
  tokenTrack: document.getElementById('tokenTrack'),
  meterTitle: document.getElementById('meterTitle'),
  lockPill: document.getElementById('lockPill'),
  meterGrid: document.getElementById('meterGrid'),
  anchorBank: document.getElementById('anchorBank'),
  anchorBankGrid: document.getElementById('anchorBankGrid'),
  sceneStatusPill: document.getElementById('sceneStatusPill'),
  targetSpecRow: document.getElementById('targetSpecRow'),
  sceneStage: document.getElementById('sceneStage'),
  sceneCaption: document.getElementById('sceneCaption'),
  tempSlider: document.getElementById('tempSlider'),
  tempReadout: document.getElementById('tempReadout'),
  sweetSpotLabel: document.getElementById('sweetSpotLabel'),
  repeatShieldBtn: document.getElementById('repeatShieldBtn'),
  autoWeaveBtn: document.getElementById('autoWeaveBtn'),
};

const state = {
  ctx: null,
  director: null,
  modeBarApi: null,
  round: null,
  temperature: 0.5,
  repeatShield: false,
  activeMeaningKey: 'A',
  chosenWord: null,
  chosenBand: null,
  chosenAnchors: [],
  simResult: null,
  solved: false,
  hadMistake: false,
  roundStartedAt: 0,
  solvedCount: 0,
  sessionCoins: 0,
  attemptsBatch: [],
};

function tempZoneLabel(t) {
  if (t <= 0.35) return 'Calm';
  if (t <= 0.75) return 'Balanced';
  if (t <= 1.05) return 'Playful';
  return 'Wild';
}

function activeCandidates() {
  const r = state.round;
  if (!r) return [];
  if (r.mode === 'homograph') return r.candidatesByMeaning[state.activeMeaningKey] || [];
  if (r.mode === 'steering') return steeringCandidatesFor(r, state.chosenAnchors);
  return r.candidates || [];
}

function currentSoftmax() {
  const r = state.round;
  if (!r) return [];
  const recentWords = r.mode === 'steering'
    ? [r.loopWord]
    : (r.promptTokens || []).map((t) => t.text);
  return computeSoftmax(activeCandidates(), state.temperature, {
    repeatShield: state.repeatShield,
    recentWords,
  });
}

function updateStatsHud() {
  if (!state.modeBarApi || !state.director) return;
  state.modeBarApi.setStatHtml(
    `<span class="xg-pill ok">Solved ${state.solvedCount}</span>` +
    `<span class="xg-pill">Streak ${state.director.streak}</span>` +
    `<span class="xg-pill warn">🪙 +${state.sessionCoins}</span>`
  );
}

function startNewRound() {
  const r = state.director.nextRound(generateRound, verifyRound);
  state.round = r;
  state.temperature = r.initialTemp ?? 0.5;
  state.repeatShield = Boolean(r.initialRepeatShield);
  state.activeMeaningKey = r.startMeaningKey || 'A';
  state.chosenWord = null;
  state.chosenBand = null;
  state.chosenAnchors = [];
  state.simResult = null;
  state.solved = false;
  state.hadMistake = false;
  state.roundStartedAt = Date.now();

  dom.tempSlider.value = String(state.temperature);
  dom.nextBtn.style.display = 'none';
  renderAll();

  if (state.ctx?.readAloud) void sdk.speak(r.missionPrompt);
}

function renderAll() {
  const r = state.round;
  if (!r) return;

  dom.missionText.textContent = r.missionPrompt;
  dom.missionSub.textContent = r.masteryHint || '';
  dom.trackDomainPill.textContent = r.domainLabel;
  dom.trackLabel.textContent =
    r.mode === 'morphology'
      ? 'Sub-Word Morphology Track (Prefix + Root + Suffix)'
      : r.mode === 'homograph'
        ? 'Live Context-Shift Track (Click the Glowing Context Brick!)'
        : r.mode === 'steering'
          ? 'Anchor Token Track (Snap 3 Target Scene Anchors)'
          : 'Token Track (Word Bricks & Vocab IDs)';

  dom.tempReadout.textContent = `T = ${state.temperature.toFixed(2)} · ${tempZoneLabel(state.temperature)}`;
  if (r.mode === 'steering') {
    dom.sweetSpotLabel.textContent = `Target: ${r.tempWindow[0].toFixed(2)}–${r.tempWindow[1].toFixed(2)}`;
  } else if (r.tempGoalRange) {
    dom.sweetSpotLabel.textContent = `Goal: ${r.tempGoalRange[0].toFixed(1)}–${r.tempGoalRange[1].toFixed(2)}`;
  } else {
    dom.sweetSpotLabel.textContent = '0.6 Balanced';
  }

  dom.repeatShieldBtn.classList.toggle('is-on', state.repeatShield);
  dom.repeatShieldBtn.classList.toggle('is-risk', !state.repeatShield && r.mode === 'steering');
  dom.repeatShieldBtn.setAttribute('aria-pressed', state.repeatShield ? 'true' : 'false');
  dom.repeatShieldBtn.textContent = state.repeatShield
    ? '🛡️ Repeat Shield: ON'
    : r.mode === 'steering'
      ? '⚠️ Repeat Shield: OFF (Loop Risk!)'
      : '🛡️ Repeat Shield: OFF';

  renderTokenTrack(dom, state, renderAll);
  renderProbabilityMeter(dom, state, currentSoftmax(), handleCandidatePick, renderAll);
  renderScene(dom, state);
  updateStatsHud();
}

function handleCandidatePick(word, band, fromAutoWeave) {
  const r = state.round;
  if (!r || state.solved) return;

  state.chosenWord = word;
  state.chosenBand = band;

  let isCorrect = false;
  let feedback = '';

  if (r.mode === 'core') {
    if (r.goal === 'temp-weave') {
      const [lo, hi] = r.tempGoalRange;
      if (fromAutoWeave && state.temperature >= lo && state.temperature <= hi && word === r.targetWord) {
        isCorrect = true;
        feedback = `Awesome! Calm temperature (${state.temperature.toFixed(2)}) focused probability onto "${word}"!`;
      } else if (!fromAutoWeave) {
        feedback = `Try dialing Surprise to ${lo}–${hi} and pressing Auto-Weave to test the slider!`;
      } else {
        feedback = `Temperature is ${state.temperature.toFixed(2)} — slide it down between ${lo} and ${hi} and press Auto-Weave!`;
      }
    } else if (word === r.targetWord) {
      isCorrect = true;
      feedback =
        r.goal === 'pick-wildcard'
          ? `Haha! You found the funny Amber wildcard "${word}"! Wildcards have low probability unless Surprise is turned up.`
          : `Spot on! "${word}" is the Emerald top next-token prediction!`;
    } else {
      feedback =
        r.goal === 'pick-wildcard'
          ? `"${word}" is pretty likely — look for the Amber wildcard twist with the smallest bar!`
          : `"${word}" fits less strongly — check the tallest Emerald probability bar!`;
    }
  } else if (r.mode === 'homograph') {
    if (state.activeMeaningKey !== r.targetMeaningKey) {
      feedback = `First click the glowing context brick ("${r.meanings[state.activeMeaningKey].anchor}") to switch to ${r.meanings[r.targetMeaningKey].label}!`;
    } else if (word === r.targetWord) {
      isCorrect = true;
      feedback = `Context shifted! "${r.meanings[r.targetMeaningKey].anchor}" steered "${r.homographWord}" straight to "${word}"!`;
    } else {
      feedback = `Good context switch! Now pick the tallest Emerald word for ${r.meanings[r.targetMeaningKey].label}.`;
    }
  } else if (r.mode === 'morphology') {
    if (word === r.targetWord) {
      isCorrect = true;
      feedback = `Brick snapped! Sub-words combined into "${r.assembledWord}"!`;
    } else {
      feedback = `"${word}" changes the meaning — check the story clue for the right ${r.missingPart} brick!`;
    }
  }

  if (isCorrect) {
    void finishRoundSuccess(feedback);
  } else {
    state.hadMistake = true;
    sdk.sfx('lock-rattle');
    dom.sceneStatusPill.className = 'xg-pill warn';
    dom.sceneStatusPill.textContent = 'Try Again';
    dom.sceneCaption.textContent = feedback;
    renderTokenTrack(dom, state, renderAll);
    renderProbabilityMeter(dom, state, currentSoftmax(), handleCandidatePick, renderAll);
    renderScene(dom, state);
  }
}

function handleAutoWeave() {
  const r = state.round;
  if (!r || state.solved) return;

  if (r.mode === 'steering') {
    const res = simulateAutoWeave(r, state.chosenAnchors, state.temperature, state.repeatShield);
    state.simResult = res;
    if (res.status === 'success') {
      void finishRoundSuccess(`${res.headline} ${res.reason}`);
    } else {
      state.hadMistake = true;
      sdk.sfx('lock-rattle');
      dom.sceneStatusPill.className = res.status === 'loop' || res.status === 'nonsense' ? 'xg-pill stop' : 'xg-pill warn';
      dom.sceneStatusPill.textContent = res.headline;
      dom.sceneCaption.textContent = res.reason;
      renderAll();
      if (state.ctx?.readAloud) void sdk.speak(res.reason);
    }
    return;
  }

  const dist = currentSoftmax();
  if (r.mode === 'core' && r.goal === 'temp-weave') {
    const [lo, hi] = r.tempGoalRange;
    if (state.temperature >= lo && state.temperature <= hi) {
      const top = [...dist].sort((a, b) => b.prob - a.prob)[0];
      handleCandidatePick(top.text, top.band, true);
      return;
    }
  }

  let roll = Math.random();
  let picked = dist[dist.length - 1];
  for (const item of dist) {
    roll -= item.prob;
    if (roll <= 0) {
      picked = item;
      break;
    }
  }
  sdk.sfx('window-snap');
  handleCandidatePick(picked.text, picked.band, true);
}

async function finishRoundSuccess(message) {
  state.solved = true;
  state.solvedCount += 1;
  const firstTry = !state.hadMistake;
  state.director.recordOutcome(firstTry);

  sdk.sfx('coin-chime');
  dom.sceneStatusPill.className = 'xg-pill ok';
  dom.sceneStatusPill.textContent = '✓ Woven!';
  dom.sceneCaption.textContent = message;
  dom.nextBtn.style.display = 'inline-flex';

  state.attemptsBatch.push({
    skillId: `ai.tokens.${state.round.mode}`,
    itemId: state.round.signature,
    correct: true,
    firstTry,
    hints: 0,
    ms: Math.max(400, Date.now() - state.roundStartedAt),
    at: Date.now(),
  });

  if (state.attemptsBatch.length >= 3) {
    const res = await sdk.report({
      game: SLUG,
      stageId: state.director.tier,
      attempts: state.attemptsBatch.splice(0),
    });
    if (res?.awarded > 0) state.sessionCoins += res.awarded;
  } else {
    sdk.queue({
      game: SLUG,
      stageId: state.director.tier,
      attempts: [...state.attemptsBatch],
    });
  }

  if (state.solvedCount > 0 && state.solvedCount % MILESTONE_STREAK === 0) {
    await sdk.completeMilestone(SLUG, 15, `Wove ${state.solvedCount} token rounds in Next-Word Loom!`);
    state.sessionCoins += 15;
  }

  renderAll();
  if (state.ctx?.readAloud) void sdk.speak(message);
}

async function boot() {
  state.ctx = await sdk.ready();
  state.director = new DifficultyDirector({ slug: SLUG, sdk });
  await state.director.hydrate(state.ctx, 'reading');

  state.modeBarApi = mountModeBar(dom.modeBar, state.director, {
    title: 'Next-Word Loom',
    onTierChange: () => { startNewRound(); },
  });

  dom.tempSlider.addEventListener('input', () => {
    state.temperature = Number(dom.tempSlider.value);
    state.simResult = null;
    renderProbabilityMeter(dom, state, currentSoftmax(), handleCandidatePick, renderAll);
    dom.tempReadout.textContent = `T = ${state.temperature.toFixed(2)} · ${tempZoneLabel(state.temperature)}`;
  });

  dom.repeatShieldBtn.addEventListener('click', () => {
    state.repeatShield = !state.repeatShield;
    state.simResult = null;
    sdk.sfx('press-detent');
    renderAll();
  });

  dom.autoWeaveBtn.addEventListener('click', () => { handleAutoWeave(); });
  dom.nextBtn.addEventListener('click', () => {
    sdk.sfx('window-snap');
    startNewRound();
  });

  dom.speakBtn.addEventListener('click', () => {
    const r = state.round;
    if (!r) return;
    const text = r.mode === 'morphology'
      ? `${r.introLine} ${state.solved ? r.assembledWord : ''}`
      : r.mode === 'steering'
        ? r.missionPrompt
        : `${r.promptTokens.map((t) => t.text).join(' ')} ${state.chosenWord || ''}`;
    void sdk.speak(text);
  });

  sdk.onThemeChange(() => { renderScene(dom, state); });
  startNewRound();
}

void boot();
