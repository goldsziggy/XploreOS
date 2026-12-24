import { sdk } from '/games/_sdk/xploreos-sdk.js';
import { DifficultyDirector, mountModeBar } from '/games/_sdk/procedural-director.js';
import {
  evaluateTrainingCrate,
  formatAuditReportDoc,
  generateRound,
  verifyRound,
} from './generator.js';
import { renderPrivacyShield, renderTrainingCrate } from './src/render-core.js';
import { renderHallucinationScan, renderMultiSourceAudit } from './src/render-audit.js';

const SLUG = 'verification-bureau';
const MILESTONE_STREAK = 5;

const dom = {
  modeBar: document.getElementById('modeBar'),
  missionTitle: document.getElementById('missionTitle'),
  missionSub: document.getElementById('missionSub'),
  readBtn: document.getElementById('readBtn'),
  exportBtn: document.getElementById('exportBtn'),
  nextBtn: document.getElementById('nextBtn'),
  leftTag: document.getElementById('leftTag'),
  caseStatusPill: document.getElementById('caseStatusPill'),
  paperFeed: document.getElementById('paperFeed'),
  feedbackLine: document.getElementById('feedbackLine'),
  submitAuditBtn: document.getElementById('submitAuditBtn'),
  rightTag: document.getElementById('rightTag'),
  proofTargetPill: document.getElementById('proofTargetPill'),
  guideFilterRow: document.getElementById('guideFilterRow'),
  guideSearch: document.getElementById('guideSearch'),
  rightPanelBody: document.getElementById('rightPanelBody'),
};

const state = {
  ctx: null,
  director: null,
  modeBarApi: null,
  telemetry: null,
  round: null,
  addedCrateIds: [],
  stamps: {},
  awaitingProofForId: null,
  searchQuery: '',
  solved: false,
  exported: false,
  hadMistake: false,
  roundStartedAt: 0,
  solvedCount: 0,
  sessionCoins: 0,
  attemptsBatch: [],
};

function updateStatsHud() {
  if (!state.modeBarApi || !state.director) return;
  state.modeBarApi.setStatHtml(
    `<span class="xg-pill ok">Audits ${state.solvedCount}</span>` +
    `<span class="xg-pill">Streak ${state.director.streak}</span>` +
    `<span class="xg-pill warn">🪙 +${state.sessionCoins}</span>`
  );
}

async function refreshTelemetry() {
  const t = await sdk.getTelemetry();
  if (t && typeof t === 'object') {
    state.telemetry = t;
  }
}

async function startNewRound() {
  if (state.director.tier === 'hard') {
    await refreshTelemetry();
  }
  const r = state.director.nextRound(
    (opts) => generateRound({ ...opts, telemetry: state.telemetry }),
    verifyRound
  );
  state.round = r;
  state.addedCrateIds = [];
  state.stamps = {};
  state.awaitingProofForId = null;
  state.searchQuery = '';
  state.solved = false;
  state.exported = false;
  state.hadMistake = false;
  state.roundStartedAt = Date.now();
  dom.guideSearch.value = '';
  dom.nextBtn.style.display = 'none';
  dom.exportBtn.style.display = 'none';
  dom.exportBtn.disabled = false;
  dom.exportBtn.textContent = '📁 Export to Desk/School';
  dom.feedbackLine.textContent = 'Inspect carefully, apply stamps, then certify the case!';
  dom.caseStatusPill.className = 'xg-pill';
  dom.caseStatusPill.textContent = 'In Audit';

  renderAll();
  if (state.ctx?.readAloud) {
    void sdk.speak(r.missionPrompt);
  }
}

function renderAll() {
  const r = state.round;
  if (!r) return;

  dom.missionTitle.textContent = r.missionPrompt;
  dom.missionSub.textContent =
    r.mode === 'training-crate'
      ? `Classifier Rule: ${r.rule}`
      : r.mode === 'privacy-shield'
        ? 'Never send home address, phone number, full name, school name, or passwords to a chatbot!'
        : r.mode === 'hallucination-scan'
          ? 'Smooth AI sentences can still be false — cross-check every claim with Edison’s Field Guide!'
          : `Live Hardware: ${r.hardwareLabel} · Cross-check Source Table A + Live Telemetry Table B!`;

  dom.guideFilterRow.style.display = r.mode === 'hallucination-scan' ? 'flex' : 'none';
  dom.submitAuditBtn.disabled = state.solved;

  if (state.awaitingProofForId) {
    dom.proofTargetPill.style.display = 'inline-flex';
    dom.proofTargetPill.className = 'xg-pill warn';
    dom.proofTargetPill.textContent = '📎 Click matching Proof Card →';
  } else {
    dom.proofTargetPill.style.display = 'none';
  }

  if (r.mode === 'training-crate') renderTrainingCrate(dom, state, renderAll);
  else if (r.mode === 'privacy-shield') renderPrivacyShield(dom, state, renderAll);
  else if (r.mode === 'hallucination-scan') renderHallucinationScan(dom, state, renderAll);
  else renderMultiSourceAudit(dom, state, renderAll);

  updateStatsHud();
}

function validateAudit(r) {
  if (r.mode === 'training-crate') {
    const ev = evaluateTrainingCrate(r, state.addedCrateIds);
    if (ev.passed) return { passed: true, errorMsg: '' };
    if (ev.polluted) {
      return { passed: false, errorMsg: 'Remove the non-category distractor(s) from the crate so accuracy hits 100%!' };
    }
    return { passed: false, errorMsg: `Accuracy is ${ev.accuracy}% — add all ${ev.neededCount} missing diverse examples!` };
  }
  if (r.mode === 'privacy-shield') {
    const missing = r.slips.filter((s) => !state.stamps[s.id]?.verdict);
    const wrong = r.slips.filter((s) => state.stamps[s.id]?.verdict !== s.expectedVerdict);
    if (missing.length > 0) return { passed: false, errorMsg: `Stamp all ${r.slips.length} prompt slips before certifying!` };
    if (wrong.length > 0) {
      return { passed: false, errorMsg: `Check Slip #${r.slips.indexOf(wrong[0]) + 1} again — look closely for personal details!` };
    }
    return { passed: true, errorMsg: '' };
  }
  if (r.mode === 'hallucination-scan') {
    for (let i = 0; i < r.sentences.length; i += 1) {
      const s = r.sentences[i];
      const st = state.stamps[s.id];
      if (!st?.verdict) return { passed: false, errorMsg: `Stamp Sentence ${i + 1} before certifying!` };
      if (st.verdict !== s.expectedVerdict) {
        return { passed: false, errorMsg: `Re-check Sentence ${i + 1} (${s.subject}) against Edison’s Field Guide!` };
      }
      if (s.expectedVerdict === 'hallucination' && st.proofId !== s.proofCardId) {
        state.awaitingProofForId = s.id;
        return { passed: false, errorMsg: `Attach the matching "${s.subject}" Field Guide proof card to Sentence ${i + 1}!` };
      }
    }
    return { passed: true, errorMsg: '' };
  }
  for (let i = 0; i < r.claims.length; i += 1) {
    const c = r.claims[i];
    const st = state.stamps[c.id];
    if (!st?.verdict) return { passed: false, errorMsg: `Stamp Claim #${i + 1} before certifying!` };
    if (st.verdict !== c.expectedVerdict) {
      return { passed: false, errorMsg: `Re-check Claim #${i + 1}: Is it a Verified Fact, an Opinion, or a subtle numeric/unit Hallucination?` };
    }
    if (c.expectedVerdict === 'hallucination' && st.proofId !== c.proofRowId) {
      state.awaitingProofForId = c.id;
      return { passed: false, errorMsg: `Attach the matching proof row from Table A or Table B to Claim #${i + 1}!` };
    }
  }
  return { passed: true, errorMsg: '' };
}

async function submitAudit() {
  const r = state.round;
  if (!r || state.solved) return;

  const { passed, errorMsg } = validateAudit(r);
  if (!passed) {
    state.hadMistake = true;
    sdk.sfx('lock-rattle');
    dom.caseStatusPill.className = 'xg-pill warn';
    dom.caseStatusPill.textContent = 'Needs Fix';
    dom.feedbackLine.textContent = errorMsg;
    renderAll();
    if (state.ctx?.readAloud) void sdk.speak(errorMsg);
    return;
  }

  state.solved = true;
  state.solvedCount += 1;
  const firstTry = !state.hadMistake;
  state.director.recordOutcome(firstTry);

  sdk.sfx('coin-chime');
  dom.caseStatusPill.className = 'xg-pill ok';
  dom.caseStatusPill.textContent = '✓ Case Certified!';
  dom.feedbackLine.textContent = 'Certified! Every stamp and source check passed inspection!';
  dom.nextBtn.style.display = 'inline-flex';
  if (r.mode === 'multi-source-audit' || r.mode === 'hallucination-scan') {
    dom.exportBtn.style.display = 'inline-flex';
  }

  state.attemptsBatch.push({
    skillId: `ai.verification.${r.mode}`,
    itemId: r.signature,
    correct: true,
    firstTry,
    hints: 0,
    ms: Math.max(500, Date.now() - state.roundStartedAt),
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
    await sdk.completeMilestone(SLUG, 15, `Certified ${state.solvedCount} audits in Edison's Verification Bureau!`);
    state.sessionCoins += 15;
  }

  renderAll();
  if (state.ctx?.readAloud) {
    void sdk.speak('Case certified! Awesome detective work!');
  }
}

async function handleExportToDesk() {
  if (!state.round || state.exported) return;
  const content = formatAuditReportDoc(state.round, state.stamps);
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `Verification-Audit-${stamp}-${state.solvedCount}.doc`;
  const res = await sdk.exportDeskFile({ folder: 'School', filename, content });
  if (res?.ok) {
    state.exported = true;
    sdk.sfx('coin-chime');
    dom.exportBtn.textContent = '✓ Saved to Desk/School!';
    dom.exportBtn.disabled = true;
    dom.feedbackLine.textContent = `Saved certified report to Desk/School/${res.savedName || filename}!`;
  } else {
    sdk.sfx('lock-rattle');
    dom.feedbackLine.textContent = 'Could not export report right now — try again in XploreOS Desk.';
  }
}

async function boot() {
  state.ctx = await sdk.ready();
  state.director = new DifficultyDirector({ slug: SLUG, sdk });
  await state.director.hydrate(state.ctx, 'science');
  await refreshTelemetry();

  state.modeBarApi = mountModeBar(dom.modeBar, state.director, {
    title: "Edison's Verification Bureau",
    onTierChange: () => {
      void startNewRound();
    },
  });

  dom.submitAuditBtn.addEventListener('click', () => { void submitAudit(); });
  dom.nextBtn.addEventListener('click', () => {
    sdk.sfx('window-snap');
    void startNewRound();
  });
  dom.exportBtn.addEventListener('click', () => { void handleExportToDesk(); });
  dom.readBtn.addEventListener('click', () => {
    if (state.round) void sdk.speak(state.round.missionPrompt);
  });
  dom.guideSearch.addEventListener('input', () => {
    state.searchQuery = dom.guideSearch.value;
    if (state.round?.mode === 'hallucination-scan') {
      renderHallucinationScan(dom, state, renderAll);
    }
  });

  await startNewRound();
}

void boot();
