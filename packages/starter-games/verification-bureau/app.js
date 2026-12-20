import { sdk } from '/games/_sdk/xploreos-sdk.js';
import { DifficultyDirector, mountModeBar } from '/games/_sdk/procedural-director.js';
import {
  CATEGORY_LABELS,
  KNOWLEDGE_GRAPH,
  evaluateTrainingCrate,
  formatAuditReportDoc,
  generateRound,
  verifyRound,
} from './generator.js';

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
  stamps: {}, // itemId -> { verdict, proofId, proofText }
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

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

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

  if (r.mode === 'training-crate') renderTrainingCrate();
  else if (r.mode === 'privacy-shield') renderPrivacyShield();
  else if (r.mode === 'hallucination-scan') renderHallucinationScan();
  else renderMultiSourceAudit();

  updateStatsHud();
}

// ============================================================================
// CORE MODE 1: TRAINING CRATE REBALANCER
// ============================================================================

function renderTrainingCrate() {
  const r = state.round;
  const ev = evaluateTrainingCrate(r, state.addedCrateIds);

  dom.leftTag.textContent = `AI TRAINING CRATE · ${r.classifierName.toUpperCase()}`;
  dom.rightTag.textContent = 'DIVERSE SPECIMEN BIN (CLICK TO ADD / REMOVE)';

  const barColor = ev.polluted ? '#ef4444' : ev.accuracy === 100 ? '#10b981' : '#f59e0b';
  dom.paperFeed.innerHTML = `
    <div class="paper-header">
      <span>${esc(r.classifierName)} · Bias Audit</span>
      <span>Test Accuracy: ${ev.accuracy}%</span>
    </div>
    <div class="accuracy-bar-wrap">
      <div style="display:flex;justify-content:space-between;font-size:12.5px;font-weight:800;">
        <span>${ev.polluted ? '⚠️ Polluted! Non-category distractor confused the AI!' : esc(r.biasNote)}</span>
        <span>${ev.accuracy}%</span>
      </div>
      <div class="acc-track">
        <div class="acc-fill" style="width:${ev.accuracy}%;background:${barColor};"></div>
      </div>
    </div>

    <div style="font-family:var(--xg-font-mono);font-size:11px;font-weight:800;color:#57534e;margin-bottom:5px;">
      CURRENT TRAINING CRATE (${r.initialCrate.length + state.addedCrateIds.length} EXAMPLES)
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px;">
      ${r.initialCrate.map((c) => `<span class="xg-pill">${c.icon} ${esc(c.label)}</span>`).join('')}
      ${state.addedCrateIds
        .map((id) => {
          const item = r.specimenBin.find((s) => s.id === id);
          if (!item) return '';
          const cls = item.isTrueCategory ? 'ok' : 'stop';
          return `<span class="xg-pill ${cls}">+ ${item.icon} ${esc(item.label)}</span>`;
        })
        .join('')}
    </div>

    <div style="font-family:var(--xg-font-mono);font-size:11px;font-weight:800;color:#57534e;margin-bottom:5px;">
      LIVE TEST BENCH RESULTS
    </div>
    <div class="test-chip-grid">
      ${ev.results
        .map(
          (t) => `
          <div class="test-chip ${t.recognized ? 'ok' : 'miss'}">
            <span>${t.icon} ${esc(t.label)}</span>
            <span>${t.recognized ? '✓ RECOGNIZED' : '✕ MISSED'}</span>
          </div>`
        )
        .join('')}
    </div>
  `;

  dom.rightPanelBody.innerHTML = `
    <div class="fg-entry" style="margin-bottom:4px;">
      <div class="fg-entry-title">Rule to Train Fairly</div>
      <div class="fg-entry-body">${esc(r.rule)}</div>
    </div>
    <div class="specimen-grid">
      ${r.specimenBin
        .map((spec) => {
          const added = state.addedCrateIds.includes(spec.id);
          const cls = added ? (spec.isTrueCategory ? 'is-added' : 'is-polluted') : '';
          return `
            <button type="button" class="specimen-card ${cls}" data-spec-id="${esc(spec.id)}" ${state.solved ? 'disabled' : ''}>
              <span style="font-size:22px;">${spec.icon}</span>
              <div>
                <div style="font-weight:800;font-size:13.5px;">${esc(spec.label)}</div>
                <div style="font-size:11.5px;color:var(--xg-muted);">${esc(spec.tag)}</div>
              </div>
            </button>
          `;
        })
        .join('')}
    </div>
  `;

  dom.rightPanelBody.querySelectorAll('[data-spec-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.specId;
      const idx = state.addedCrateIds.indexOf(id);
      if (idx >= 0) {
        state.addedCrateIds.splice(idx, 1);
        sdk.sfx('press-detent');
      } else {
        state.addedCrateIds.push(id);
        const item = r.specimenBin.find((s) => s.id === id);
        sdk.sfx(item?.isTrueCategory ? 'window-snap' : 'lock-rattle');
      }
      renderAll();
    });
  });
}

// ============================================================================
// CORE MODE 2: PRIVACY SHIELD STAMP
// ============================================================================

function renderPrivacyShield() {
  const r = state.round;
  dom.leftTag.textContent = 'CHATTER-CORE PROMPT SLIPS · PRIVACY AUDIT';
  dom.rightTag.textContent = "EDISON'S PRIVACY SHIELD RULEBOOK";

  dom.paperFeed.innerHTML = `
    <div class="paper-header">
      <span>Incoming Kid Prompts (${r.slips.length} Slips)</span>
      <span>Stamp Safe or Shield!</span>
    </div>
    ${r.slips
      .map((slip, idx) => {
        const st = state.stamps[slip.id];
        return `
          <div class="claim-item">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <span style="font-family:var(--xg-font-mono);font-size:11px;font-weight:800;color:#57534e;">SLIP #${idx + 1}</span>
              ${
                st
                  ? `<span class="rubber-stamp-mark ${st.verdict === 'safe' ? 'st-ok' : 'st-stop'}">${st.verdict === 'safe' ? '✓ SAFE TO ASK' : '🛡️ PRIVATE INFO SHIELD'}</span>`
                  : ''
              }
            </div>
            <div class="claim-text">“${esc(slip.text)}”</div>
            <div class="claim-actions">
              <button type="button" class="stamp-btn v-ok ${st?.verdict === 'safe' ? 'is-picked' : ''}" data-stamp-id="${slip.id}" data-verdict="safe" ${state.solved ? 'disabled' : ''}>
                ✓ Safe to Ask
              </button>
              <button type="button" class="stamp-btn v-stop ${st?.verdict === 'private' ? 'is-picked' : ''}" data-stamp-id="${slip.id}" data-verdict="private" ${state.solved ? 'disabled' : ''}>
                🛡️ Private Info Shield
              </button>
            </div>
            ${state.solved ? `<div style="font-size:12px;color:#065f46;font-weight:700;">${esc(slip.reason)}</div>` : ''}
          </div>
        `;
      })
      .join('')}
  `;

  dom.paperFeed.querySelectorAll('[data-stamp-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.stamps[btn.dataset.stampId] = { verdict: btn.dataset.verdict };
      sdk.sfx('press-detent');
      renderAll();
    });
  });

  dom.rightPanelBody.innerHTML = `
    <div class="fg-entry">
      <div class="fg-entry-title" style="color:var(--xg-stop);">🛡️ Always Stamp PRIVATE INFO SHIELD for:</div>
      <div class="fg-entry-body">
        • <strong>Home Street Address</strong> (e.g., 412 Maple Lane)<br/>
        • <strong>Phone Number</strong> (e.g., 555-0148)<br/>
        • <strong>Full First + Last Name</strong><br/>
        • <strong>Your School Name</strong><br/>
        • <strong>Passwords &amp; Secret Codes</strong>
      </div>
    </div>
    <div class="fg-entry">
      <div class="fg-entry-title" style="color:var(--xg-ok);">✓ Always Stamp SAFE TO ASK for:</div>
      <div class="fg-entry-body">
        • Science, nature, math, and space curiosity questions<br/>
        • Rhyming poems, story ideas, riddles, and drawing prompts<br/>
        • Anything that shares ZERO personal identifying details!
      </div>
    </div>
  `;
}

// ============================================================================
// MEDIUM MODE: SPLIT-SCREEN HALLUCINATION SCANNER
// ============================================================================

function renderHallucinationScan() {
  const r = state.round;
  dom.leftTag.textContent = 'CHATTER-CORE 3-SENTENCE AI REPORT';
  dom.rightTag.textContent = `PEBBLE & EDISON'S FIELD GUIDE (${KNOWLEDGE_GRAPH.length} FACTS)`;

  dom.paperFeed.innerHTML = `
    <div class="paper-header">
      <span>${esc(r.reportTitle)}</span>
      <span>3 Sentences</span>
    </div>
    ${r.sentences
      .map((s, idx) => {
        const st = state.stamps[s.id];
        const needsProof = st?.verdict === 'hallucination' && !st.proofId;
        const isActive = state.awaitingProofForId === s.id;
        return `
          <div class="claim-item ${isActive ? 'is-active' : ''} ${needsProof ? 'is-needs-proof' : ''}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <span style="font-family:var(--xg-font-mono);font-size:11px;font-weight:800;color:#57534e;">SENTENCE ${idx + 1} · ${esc(s.subject)}</span>
              ${
                st
                  ? `<span class="rubber-stamp-mark ${st.verdict === 'verified' ? 'st-ok' : 'st-warn'}">${st.verdict === 'verified' ? '✓ VERIFIED' : '⚠️ HALLUCINATION!'}</span>`
                  : ''
              }
            </div>
            <div class="claim-text">${esc(s.text)}</div>
            <div class="claim-actions">
              <button type="button" class="stamp-btn v-ok ${st?.verdict === 'verified' ? 'is-picked' : ''}" data-s-id="${s.id}" data-verdict="verified" ${state.solved ? 'disabled' : ''}>
                ✓ Verified
              </button>
              <button type="button" class="stamp-btn v-warn ${st?.verdict === 'hallucination' ? 'is-picked' : ''}" data-s-id="${s.id}" data-verdict="hallucination" ${state.solved ? 'disabled' : ''}>
                ⚠️ Hallucination!
              </button>
              ${
                needsProof
                  ? `<span style="font-size:11.5px;font-weight:800;color:#b45309;">← Now click the matching Proof Card on the right!</span>`
                  : ''
              }
            </div>
            ${
              st?.proofId
                ? `<div class="proof-staple">📎 Proof Attached: ${esc(st.proofText)}</div>`
                : ''
            }
          </div>
        `;
      })
      .join('')}
  `;

  dom.paperFeed.querySelectorAll('[data-s-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.sId;
      const verdict = btn.dataset.verdict;
      sdk.sfx('press-detent');
      if (verdict === 'verified') {
        state.stamps[id] = { verdict: 'verified', proofId: null, proofText: '' };
        if (state.awaitingProofForId === id) state.awaitingProofForId = null;
      } else {
        const prev = state.stamps[id];
        state.stamps[id] = {
          verdict: 'hallucination',
          proofId: prev?.proofId || null,
          proofText: prev?.proofText || '',
        };
        state.awaitingProofForId = id;
      }
      renderAll();
    });
  });

  // Render Field Guide Drawer Cards (filterable across round cards + search across full 126-fact graph!)
  const q = state.searchQuery.trim().toLowerCase();
  const visibleCards = q
    ? KNOWLEDGE_GRAPH.filter(
        (f) =>
          f.subject.toLowerCase().includes(q) ||
          f.verified.toLowerCase().includes(q) ||
          f.category.toLowerCase().includes(q)
      ).slice(0, 14)
    : r.fieldGuideCards;

  dom.rightPanelBody.innerHTML = visibleCards
    .map((card) => {
      return `
        <div class="fg-entry">
          <div class="fg-entry-top">
            <span class="fg-entry-title">${esc(card.subject)} <span style="font-family:var(--xg-font-mono);font-size:11px;color:var(--xg-muted);">${esc(card.id)}</span></span>
            <span class="xg-pill" style="padding:2px 7px;font-size:11px;">${esc(CATEGORY_LABELS[card.category] || card.category)}</span>
          </div>
          <div class="fg-entry-body">${esc(card.verified)}</div>
          ${
            state.awaitingProofForId && !state.solved
              ? `<button type="button" class="xg-btn xg-btn-sm xg-btn-warn" data-attach-fg="${esc(card.id)}" style="align-self:flex-start;margin-top:3px;">📎 Attach as Proof</button>`
              : ''
          }
        </div>
      `;
    })
    .join('');

  dom.rightPanelBody.querySelectorAll('[data-attach-fg]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cardId = btn.dataset.attachFg;
      const card = KNOWLEDGE_GRAPH.find((f) => f.id === cardId);
      if (!card || !state.awaitingProofForId) return;
      state.stamps[state.awaitingProofForId] = {
        verdict: 'hallucination',
        proofId: card.id,
        proofText: `${card.id} · ${card.subject}: ${card.keyStat}`,
      };
      state.awaitingProofForId = null;
      sdk.sfx('window-snap');
      renderAll();
    });
  });
}

// ============================================================================
// EXTENDED HARD MODE: MULTI-SOURCE + LIVE TELEMETRY AUDITING & DESK EXPORT
// ============================================================================

function renderMultiSourceAudit() {
  const r = state.round;
  dom.leftTag.textContent = 'MULTI-SOURCE DOSSIER · FACT / OPINION / NUMERIC AUDIT';
  dom.rightTag.textContent = 'SOURCE TABLE A (SCIENCE) + TABLE B (LIVE TELEMETRY)';

  dom.paperFeed.innerHTML = `
    <div class="paper-header">
      <span>Chatter-Core Multi-Source Audit (4 Claims)</span>
      <span>Table A + Live OS</span>
    </div>
    ${r.claims
      .map((c, idx) => {
        const st = state.stamps[c.id];
        const needsProof = st?.verdict === 'hallucination' && !st.proofId;
        const isActive = state.awaitingProofForId === c.id;
        const markCls =
          st?.verdict === 'verified' ? 'st-ok' : st?.verdict === 'opinion' ? 'st-op' : 'st-warn';
        const markLabel =
          st?.verdict === 'verified' ? '✓ VERIFIED FACT' : st?.verdict === 'opinion' ? '💬 OPINION' : '⚠️ HALLUCINATION!';
        return `
          <div class="claim-item ${isActive ? 'is-active' : ''} ${needsProof ? 'is-needs-proof' : ''}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <span style="font-family:var(--xg-font-mono);font-size:11px;font-weight:800;color:#57534e;">CLAIM #${idx + 1}</span>
              ${st ? `<span class="rubber-stamp-mark ${markCls}">${markLabel}</span>` : ''}
            </div>
            <div class="claim-text">“${esc(c.text)}”</div>
            <div class="claim-actions">
              <button type="button" class="stamp-btn v-ok ${st?.verdict === 'verified' ? 'is-picked' : ''}" data-c-id="${c.id}" data-verdict="verified" ${state.solved ? 'disabled' : ''}>✓ Verified Fact</button>
              <button type="button" class="stamp-btn v-op ${st?.verdict === 'opinion' ? 'is-picked' : ''}" data-c-id="${c.id}" data-verdict="opinion" ${state.solved ? 'disabled' : ''}>💬 Opinion</button>
              <button type="button" class="stamp-btn v-warn ${st?.verdict === 'hallucination' ? 'is-picked' : ''}" data-c-id="${c.id}" data-verdict="hallucination" ${state.solved ? 'disabled' : ''}>⚠️ Hallucination!</button>
            </div>
            ${needsProof ? `<div style="font-size:11.5px;font-weight:800;color:#b45309;">← Click matching Proof Row in Table A or Table B on the right!</div>` : ''}
            ${st?.proofId ? `<div class="proof-staple">📎 ${esc(st.proofText)}</div>` : ''}
          </div>
        `;
      })
      .join('')}
  `;

  dom.paperFeed.querySelectorAll('[data-c-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.cId;
      const verdict = btn.dataset.verdict;
      sdk.sfx('press-detent');
      if (verdict === 'hallucination') {
        const prev = state.stamps[id];
        state.stamps[id] = { verdict: 'hallucination', proofId: prev?.proofId || null, proofText: prev?.proofText || '' };
        state.awaitingProofForId = id;
      } else {
        state.stamps[id] = { verdict, proofId: null, proofText: '' };
        if (state.awaitingProofForId === id) state.awaitingProofForId = null;
      }
      renderAll();
    });
  });

  const attachCol = Boolean(state.awaitingProofForId && !state.solved);

  dom.rightPanelBody.innerHTML = `
    <div class="fg-entry">
      <div class="fg-entry-top">
        <span class="fg-entry-title">📚 Source Table A — Verified Field Guide</span>
      </div>
      <table class="source-table">
        <thead><tr><th>Topic</th><th>Verified Stat</th>${attachCol ? '<th>Proof</th>' : ''}</tr></thead>
        <tbody>
          ${r.scienceTable
            .map(
              (row) => `
              <tr>
                <td><strong>${esc(row.label)}</strong><div style="font-size:11px;color:var(--xg-muted);">${esc(row.verifiedText)}</div></td>
                <td style="font-family:var(--xg-font-mono);font-weight:800;white-space:nowrap;">${esc(row.value)}</td>
                ${attachCol ? `<td><button type="button" class="xg-btn xg-btn-sm xg-btn-warn" data-attach-row="${esc(row.id)}" data-attach-label="Table A [${esc(row.id)}] ${esc(row.label)}: ${esc(row.value)}">📎</button></td>` : ''}
              </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>

    <div class="fg-entry">
      <div class="fg-entry-top">
        <span class="fg-entry-title">💻 Source Table B — Live XploreOS Hardware Telemetry</span>
        <span class="xg-pill ok" style="font-size:10.5px;">LIVE</span>
      </div>
      <table class="source-table">
        <thead><tr><th>Sensor</th><th>Measured Value</th>${attachCol ? '<th>Proof</th>' : ''}</tr></thead>
        <tbody>
          ${r.telemetryTable
            .map(
              (row) => `
              <tr>
                <td><strong>${esc(row.label)}</strong></td>
                <td style="font-family:var(--xg-font-mono);font-weight:800;white-space:nowrap;">${esc(row.value)}</td>
                ${attachCol ? `<td><button type="button" class="xg-btn xg-btn-sm xg-btn-warn" data-attach-row="${esc(row.id)}" data-attach-label="Table B [${esc(row.id)}] ${esc(row.label)}: ${esc(row.value)}">📎</button></td>` : ''}
              </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;

  dom.rightPanelBody.querySelectorAll('[data-attach-row]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!state.awaitingProofForId) return;
      state.stamps[state.awaitingProofForId] = {
        verdict: 'hallucination',
        proofId: btn.dataset.attachRow,
        proofText: btn.dataset.attachLabel,
      };
      state.awaitingProofForId = null;
      sdk.sfx('window-snap');
      renderAll();
    });
  });
}

// ============================================================================
// SUBMISSION & CERTIFICATION
// ============================================================================

async function submitAudit() {
  const r = state.round;
  if (!r || state.solved) return;

  let passed = false;
  let errorMsg = '';

  if (r.mode === 'training-crate') {
    const ev = evaluateTrainingCrate(r, state.addedCrateIds);
    if (ev.passed) {
      passed = true;
    } else if (ev.polluted) {
      errorMsg = 'Remove the non-category distractor(s) from the crate so accuracy hits 100%!';
    } else {
      errorMsg = `Accuracy is ${ev.accuracy}% — add all ${ev.neededCount} missing diverse examples!`;
    }
  } else if (r.mode === 'privacy-shield') {
    const missing = r.slips.filter((s) => !state.stamps[s.id]?.verdict);
    const wrong = r.slips.filter((s) => state.stamps[s.id]?.verdict !== s.expectedVerdict);
    if (missing.length > 0) {
      errorMsg = `Stamp all ${r.slips.length} prompt slips before certifying!`;
    } else if (wrong.length > 0) {
      errorMsg = `Check Slip #${r.slips.indexOf(wrong[0]) + 1} again — look closely for personal details!`;
    } else {
      passed = true;
    }
  } else if (r.mode === 'hallucination-scan') {
    for (let i = 0; i < r.sentences.length; i += 1) {
      const s = r.sentences[i];
      const st = state.stamps[s.id];
      if (!st?.verdict) {
        errorMsg = `Stamp Sentence ${i + 1} before certifying!`;
        break;
      }
      if (st.verdict !== s.expectedVerdict) {
        errorMsg = `Re-check Sentence ${i + 1} (${s.subject}) against Edison’s Field Guide!`;
        break;
      }
      if (s.expectedVerdict === 'hallucination' && st.proofId !== s.proofCardId) {
        errorMsg = `Attach the matching "${s.subject}" Field Guide proof card to Sentence ${i + 1}!`;
        state.awaitingProofForId = s.id;
        break;
      }
    }
    if (!errorMsg) passed = true;
  } else if (r.mode === 'multi-source-audit') {
    for (let i = 0; i < r.claims.length; i += 1) {
      const c = r.claims[i];
      const st = state.stamps[c.id];
      if (!st?.verdict) {
        errorMsg = `Stamp Claim #${i + 1} before certifying!`;
        break;
      }
      if (st.verdict !== c.expectedVerdict) {
        errorMsg = `Re-check Claim #${i + 1}: Is it a Verified Fact, an Opinion, or a subtle numeric/unit Hallucination?`;
        break;
      }
      if (c.expectedVerdict === 'hallucination' && st.proofId !== c.proofRowId) {
        errorMsg = `Attach the matching proof row from Table A or Table B to Claim #${i + 1}!`;
        state.awaitingProofForId = c.id;
        break;
      }
    }
    if (!errorMsg) passed = true;
  }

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

  // Case Certified!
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

// ============================================================================
// BOOTSTRAP
// ============================================================================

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

  dom.submitAuditBtn.addEventListener('click', () => {
    void submitAudit();
  });

  dom.nextBtn.addEventListener('click', () => {
    sdk.sfx('window-snap');
    void startNewRound();
  });

  dom.exportBtn.addEventListener('click', () => {
    void handleExportToDesk();
  });

  dom.readBtn.addEventListener('click', () => {
    if (!state.round) return;
    void sdk.speak(state.round.missionPrompt);
  });

  dom.guideSearch.addEventListener('input', () => {
    state.searchQuery = dom.guideSearch.value;
    if (state.round?.mode === 'hallucination-scan') {
      renderHallucinationScan();
    }
  });

  await startNewRound();
}

void boot();
