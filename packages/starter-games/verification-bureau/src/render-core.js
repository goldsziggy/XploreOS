/**
 * Edison's Verification Bureau — Core Mode Renderers (Training Crate & Privacy Shield)
 */

import { sdk } from '/games/_sdk/xploreos-sdk.js';
import { evaluateTrainingCrate } from '../generator.js';

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

export function renderTrainingCrate(dom, state, renderAll) {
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

export function renderPrivacyShield(dom, state, renderAll) {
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
