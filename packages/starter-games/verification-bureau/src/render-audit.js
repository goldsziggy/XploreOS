/**
 * Edison's Verification Bureau — Medium & Hard Audit Renderers
 * Hallucination Scanner + Multi-Source / Live Telemetry Auditing.
 */

import { sdk } from '/games/_sdk/xploreos-sdk.js';
import { CATEGORY_LABELS, KNOWLEDGE_GRAPH } from '../generator.js';
import { esc } from './render-core.js';

export function renderHallucinationScan(dom, state, renderAll) {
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
    .map((card) => `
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
      `)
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

export function renderMultiSourceAudit(dom, state, renderAll) {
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
