/**
 * Torque & Trail Contraptions — Right Instrument Control Rail & HUD Helpers
 */

import { POD_ATTRS, POD_ATTR_KEYS, RAMP_ANGLES, simulateLever } from './physics.js';

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function currentMediumCost(state) {
  if (state.round?.tier !== 'medium') return 0;
  const part = state.round.stage2.bridgeChoices.find((b) => b.id === state.selectedBridgeId);
  return (part?.cost || 0) + state.coilPower;
}

export function buildDraftRule(ruleDraft) {
  const [attr0, val0] = String(ruleDraft.c0Choice || 'material:metal').split(':');
  const [attr1, val1] = String(ruleDraft.c1Choice || 'weight:light').split(':');
  return {
    op: ruleDraft.op,
    clauses: [
      { attr: attr0, value: val0, negated: Boolean(ruleDraft.c0Neg) },
      { attr: attr1, value: val1, negated: Boolean(ruleDraft.c1Neg) },
    ],
  };
}

export function renderRail(els, state) {
  const round = state.round;
  if (!round) return;

  els.stageTitle.textContent = `⚙️ ${round.title}`;
  els.promptStrip.textContent = round.prompt;
  els.nextBtn.style.display = state.roundSolved ? '' : 'none';

  if (round.tier === 'medium') {
    const cost = currentMediumCost(state);
    const par = round.stage2.parBudget;
    els.parBadge.style.display = '';
    els.parBadge.className = `xg-pill ${cost <= par ? 'ok' : 'warn'}`;
    els.parBadge.textContent = `★ Parts: ${cost} / Par ${par}`;
  } else {
    els.parBadge.style.display = 'none';
  }

  els.runBtn.textContent =
    round.tier === 'hard'
      ? state.simRunning ? '● SCANNING POD...' : '▶ FIRE TEST POD (Space)'
      : state.simRunning ? '● RUNNING...' : '▶ RUN (Space)';
  els.runBtn.disabled = state.simRunning;

  if (round.tier === 'core' && round.machine === 'ramp') {
    const pills = RAMP_ANGLES.map(
      (a) => `<button type="button" class="tc-mini-pill${state.angleDeg === a ? ' is-active' : ''}" data-set-angle="${a}">${a}°</button>`
    ).join('');
    els.railControls.innerHTML = `
      <div class="tc-section">
        <div class="tc-sec-head"><span>Ramp Angle</span><span>15° – 55°</span></div>
        <div class="tc-stepper">
          <button type="button" class="xg-btn xg-btn-sm" id="angleDownBtn">−5°</button>
          <div class="tc-readout">${state.angleDeg}°</div>
          <button type="button" class="xg-btn xg-btn-sm" id="angleUpBtn">+5°</button>
        </div>
        <div class="tc-angle-pills">${pills}</div>
      </div>
      <div class="tc-section">
        <div class="tc-sec-head"><span>Blueprint Telemetry</span><span>Target x=${round.ramp.padX}</span></div>
        <div style="font-size:13px;font-weight:700;color:var(--xg-muted);">
          Steeper angle = faster marble = farther jump.<br/>
          Watch the <strong style="color:var(--xg-warn)">Amber ghost arc</strong> after each run!
        </div>
      </div>
    `;
    return;
  }

  if (round.tier === 'core' && round.machine === 'lever') {
    const lv = round.lever;
    const sim = simulateLever({ w1: lv.w1, x1: lv.x1, w2: lv.w2, x2: lv.x2, fulcrum: state.fulcrum });
    const pegBtns = [];
    for (let f = lv.x1 + 1; f <= lv.x2 - 1; f += 1) {
      pegBtns.push(`<button type="button" class="tc-mini-pill${state.fulcrum === f ? ' is-active' : ''}" data-set-fulcrum="${f}">Peg ${f + 1}</button>`);
    }
    els.railControls.innerHTML = `
      <div class="tc-section">
        <div class="tc-sec-head"><span>Fulcrum Position</span><span>Peg ${state.fulcrum + 1}</span></div>
        <div class="tc-stepper">
          <button type="button" class="xg-btn xg-btn-sm" id="fulcLeftBtn">◀</button>
          <div class="tc-readout">Peg ${state.fulcrum + 1}</div>
          <button type="button" class="xg-btn xg-btn-sm" id="fulcRightBtn">▶</button>
        </div>
        <div class="tc-angle-pills">${pegBtns.join('')}</div>
      </div>
      <div class="tc-section">
        <div class="tc-sec-head"><span>Torque Equation</span><span>W₁×d₁ = W₂×d₂</span></div>
        <div style="font-family:var(--xg-font-mono);font-size:13.5px;font-weight:800;display:flex;flex-direction:column;gap:4px;">
          <span>Left: ${lv.w1} kg × ${sim.d1} pegs = <strong style="color:var(--xg-accent)">${sim.leftTorque}</strong></span>
          <span>Right: ${lv.w2} kg × ${sim.d2} pegs = <strong style="color:var(--xg-warn)">${sim.rightTorque}</strong></span>
        </div>
      </div>
    `;
    return;
  }

  if (round.tier === 'core' && round.machine === 'gears') {
    const gr = round.gears;
    const gearBtns = gr.choices
      .map(
        (z2) => `
          <button type="button" class="tc-part-btn${state.selectedZ2 === z2 ? ' is-active' : ''}" data-set-gear="${z2}">
            <span>⚙️ ${z2}-Tooth Gear</span>
            <small>Ratio ${gr.z1} : ${z2}</small>
          </button>`
      )
      .join('');
    els.railControls.innerHTML = `
      <div class="tc-section">
        <div class="tc-sec-head"><span>Output Gear (Z₂)</span><span>Target ${gr.targetRpm} RPM</span></div>
        <div class="tc-chip-grid">${gearBtns}</div>
      </div>
      <div class="tc-section">
        <div class="tc-sec-head"><span>Gear Ratio Formula</span><span>Drive ${gr.driveRpm} RPM</span></div>
        <div style="font-family:var(--xg-font-mono);font-size:13px;font-weight:800;">
          Output RPM = ${gr.driveRpm} × (${gr.z1} ÷ Z₂)<br/>
          <span style="color:var(--xg-muted);font-weight:700;">Smaller Z₂ spins faster · Larger Z₂ spins slower!</span>
        </div>
      </div>
    `;
    return;
  }

  if (round.tier === 'medium') {
    const s2 = round.stage2;
    const bridgeBtns = s2.bridgeChoices
      .map(
        (part) => `
          <button type="button" class="tc-part-btn${state.selectedBridgeId === part.id ? ' is-active' : ''}" data-set-bridge="${part.id}">
            <span>${esc(part.name)}</span>
            <small>Cost: ${part.cost} pt</small>
          </button>`
      )
      .join('');
    els.railControls.innerHTML = `
      <div class="tc-section">
        <div class="tc-sec-head"><span>1. Ramp → Contact Switch</span><span>${state.angleDeg}°</span></div>
        <div class="tc-stepper">
          <button type="button" class="xg-btn xg-btn-sm" id="angleDownBtn">−5°</button>
          <div class="tc-readout">${state.angleDeg}°</div>
          <button type="button" class="xg-btn xg-btn-sm" id="angleUpBtn">+5°</button>
        </div>
      </div>
      <div class="tc-section">
        <div class="tc-sec-head"><span>2. Circuit Gap Bridge</span><span>Pick Conductor!</span></div>
        <div class="tc-chip-grid">${bridgeBtns}</div>
      </div>
      <div class="tc-section">
        <div class="tc-sec-head"><span>3. Crane Coil</span><span>${s2.heavyCrate ? 'Heavy Crate' : 'Standard Crate'}</span></div>
        <div class="tc-chip-grid">
          <button type="button" class="tc-part-btn${state.coilPower === 1 ? ' is-active' : ''}" data-set-coil="1">
            <span>⚡ Standard</span>
            <small>Cost: 1 pt</small>
          </button>
          <button type="button" class="tc-part-btn${state.coilPower === 2 ? ' is-active' : ''}" data-set-coil="2">
            <span>⚡⚡ Turbo</span>
            <small>Cost: 2 pts</small>
          </button>
        </div>
      </div>
    `;
    return;
  }

  const attrRows = POD_ATTR_KEYS.map((key) => {
    const [v0, v1] = POD_ATTRS[key];
    return `
      <div class="tc-attr-row">
        <span style="color:var(--xg-muted);text-transform:capitalize;">${key}</span>
        <button type="button" class="tc-toggle-btn${state.testPod[key] === v0 ? ' is-active' : ''}" data-pod-attr="${key}" data-pod-val="${v0}">${v0}</button>
        <button type="button" class="tc-toggle-btn${state.testPod[key] === v1 ? ' is-active' : ''}" data-pod-attr="${key}" data-pod-val="${v1}">${v1}</button>
      </div>`;
  }).join('');

  const allChoiceOpts = POD_ATTR_KEYS.flatMap((k) =>
    POD_ATTRS[k].map((v) => ({ key: `${k}:${v}`, label: `${v} (${k})` }))
  );
  const optHtml = (selected) =>
    allChoiceOpts.map((o) => `<option value="${o.key}" ${o.key === selected ? 'selected' : ''}>${esc(o.label)}</option>`).join('');

  const fmtTel = (list, cls, sym) =>
    list.slice(-5).map((t) => `<div class="tc-tel-item ${cls}">${sym} ${t.pod.color} ${t.pod.weight} ${t.pod.material} ${t.pod.shape}${t.pod.stripe === 'striped' ? ' ▤' : ''}</div>`).join('');

  els.railControls.innerHTML = `
    <div class="tc-section">
      <div class="tc-sec-head"><span>1. Configure Test Pod</span><button type="button" class="tc-mini-pill" id="randPodBtn">🎲 Random</button></div>
      ${attrRows}
    </div>
    <div class="tc-section">
      <div class="tc-sec-head"><span>2. Snap Boolean Rule Tag</span><span>AND / OR / NOT</span></div>
      <div class="tc-rule-builder">
        <div class="tc-rule-row">
          <button type="button" class="tc-toggle-btn${state.ruleDraft.c0Neg ? ' is-active' : ''}" id="toggleC0Neg">${state.ruleDraft.c0Neg ? 'NOT' : 'IS'}</button>
          <select class="tc-select" id="selC0">${optHtml(state.ruleDraft.c0Choice)}</select>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px;">
          <button type="button" class="tc-toggle-btn${state.ruleDraft.op === 'AND' ? ' is-active' : ''}" data-rule-op="AND">AND</button>
          <button type="button" class="tc-toggle-btn${state.ruleDraft.op === 'OR' ? ' is-active' : ''}" data-rule-op="OR">OR</button>
        </div>
        <div class="tc-rule-row">
          <button type="button" class="tc-toggle-btn${state.ruleDraft.c1Neg ? ' is-active' : ''}" id="toggleC1Neg">${state.ruleDraft.c1Neg ? 'NOT' : 'IS'}</button>
          <select class="tc-select" id="selC1">${optHtml(state.ruleDraft.c1Choice)}</select>
        </div>
        <button type="button" class="xg-btn xg-btn-sm xg-btn-ok" id="unlockAirlockBtn" ${state.roundSolved ? 'disabled' : ''}>🔓 Snap Rule &amp; Unlock Airlock</button>
      </div>
    </div>
    <div class="tc-section">
      <div class="tc-sec-head"><span>Telemetry (${state.telemetry.length} tests)</span><span>PASS · REJECT</span></div>
      <div class="tc-telemetry-cols">
        <div class="tc-tel-col">${fmtTel(state.telemetry.filter((t) => t.pass), 'is-pass', '✓') || '<span style="color:var(--xg-muted)">No PASS yet</span>'}</div>
        <div class="tc-tel-col">${fmtTel(state.telemetry.filter((t) => !t.pass), 'is-reject', '✕') || '<span style="color:var(--xg-muted)">No REJECT yet</span>'}</div>
      </div>
    </div>
  `;
}
