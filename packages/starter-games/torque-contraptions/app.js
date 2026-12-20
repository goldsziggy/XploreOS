import { sdk } from '../_sdk/xploreos-sdk.js';
import { DifficultyDirector, mountModeBar } from '../_sdk/procedural-director.js';
import {
  CANVAS_H,
  CANVAS_W,
  FLOOR_Y,
  POD_ATTRS,
  POD_ATTR_KEYS,
  RAMP_ANGLES,
  checkRuleEquivalence,
  evaluateAirlockRule,
  formatRuleLabel,
  generateRound,
  simulateGears,
  simulateLever,
  simulateRamp,
  verifyRound,
} from './generator.js';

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

const THEME_PALETTES = {
  obsidian: { bg: '#0c1320', grid: 'rgba(56,189,248,0.08)', ink: '#f3f4f6', muted: '#94a3b8', floor: '#1e293b', metal: '#64748b' },
  toybox: { bg: '#f8fbff', grid: 'rgba(30,41,59,0.08)', ink: '#0f172a', muted: '#475569', floor: '#cbd5e1', metal: '#475569' },
  fieldcraft: { bg: '#f5f1e6', grid: 'rgba(28,42,36,0.08)', ink: '#1c2420', muted: '#526058', floor: '#d6cebc', metal: '#3e5248' },
  maker: { bg: '#eceef2', grid: 'rgba(24,27,32,0.09)', ink: '#181b20', muted: '#5b6270', floor: '#cbd2dc', metal: '#374151' },
};

const state = {
  ctx: null,
  visualTheme: 'obsidian',
  director: null,
  modeBar: null,
  round: null,
  // Player control settings
  angleDeg: 25,
  fulcrum: 4,
  selectedZ2: 12,
  selectedBridgeId: 'rubber',
  coilPower: 1,
  // Hard airlock controls
  testPod: { material: 'metal', weight: 'light', shape: 'sphere', color: 'cyan', stripe: 'plain' },
  ruleDraft: {
    op: 'AND',
    c0Neg: false,
    c0Choice: 'material:metal',
    c1Neg: false,
    c1Choice: 'weight:light',
  },
  telemetry: [], // { pod, pass }
  // 60fps simulation animation state
  runToken: 0,
  simRunning: false,
  simStart: 0,
  simDuration: 1.5,
  simData: null,
  circuitActive: false,
  circuitBlockedAtGap: false,
  craneLiftProgress: 0,
  // Amber last-run ghost
  ghost: null,
  // Progression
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

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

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

function currentMediumCost() {
  if (state.round?.tier !== 'medium') return 0;
  const part = state.round.stage2.bridgeChoices.find((b) => b.id === state.selectedBridgeId);
  return (part?.cost || 0) + state.coilPower;
}

function parseRuleChoice(val) {
  const [attr, value] = String(val || 'material:metal').split(':');
  return { attr, value };
}

function buildDraftRule() {
  const p0 = parseRuleChoice(state.ruleDraft.c0Choice);
  const p1 = parseRuleChoice(state.ruleDraft.c1Choice);
  return {
    op: state.ruleDraft.op,
    clauses: [
      { attr: p0.attr, value: p0.value, negated: Boolean(state.ruleDraft.c0Neg) },
      { attr: p1.attr, value: p1.value, negated: Boolean(state.ruleDraft.c1Neg) },
    ],
  };
}

function renderRail() {
  const round = state.round;
  if (!round) return;

  els.stageTitle.textContent = `⚙️ ${round.title}`;
  els.promptStrip.textContent = round.prompt;
  els.nextBtn.style.display = state.roundSolved ? '' : 'none';

  if (round.tier === 'medium') {
    const cost = currentMediumCost();
    const par = round.stage2.parBudget;
    els.parBadge.style.display = '';
    els.parBadge.className = `xg-pill ${cost <= par ? 'ok' : 'warn'}`;
    els.parBadge.textContent = `★ Parts: ${cost} / Par ${par}`;
  } else {
    els.parBadge.style.display = 'none';
  }

  els.runBtn.textContent =
    round.tier === 'hard'
      ? state.simRunning
        ? '● SCANNING POD...'
        : '▶ FIRE TEST POD (Space)'
      : state.simRunning
        ? '● RUNNING...'
        : '▶ RUN (Space)';
  els.runBtn.disabled = state.simRunning;

  if (round.tier === 'core' && round.machine === 'ramp') {
    const pills = RAMP_ANGLES.map(
      (a) =>
        `<button type="button" class="tc-mini-pill${state.angleDeg === a ? ' is-active' : ''}" data-set-angle="${a}">${a}°</button>`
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
      pegBtns.push(
        `<button type="button" class="tc-mini-pill${state.fulcrum === f ? ' is-active' : ''}" data-set-fulcrum="${f}">Peg ${f + 1}</button>`
      );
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
          </button>
        `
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
          </button>
        `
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

  // Extended Hard: Mystery Logic Airlock
  const attrRows = POD_ATTR_KEYS.map((key) => {
    const [v0, v1] = POD_ATTRS[key];
    return `
      <div class="tc-attr-row">
        <span style="color:var(--xg-muted);text-transform:capitalize;">${key}</span>
        <button type="button" class="tc-toggle-btn${state.testPod[key] === v0 ? ' is-active' : ''}" data-pod-attr="${key}" data-pod-val="${v0}">${v0}</button>
        <button type="button" class="tc-toggle-btn${state.testPod[key] === v1 ? ' is-active' : ''}" data-pod-attr="${key}" data-pod-val="${v1}">${v1}</button>
      </div>
    `;
  }).join('');

  const allChoiceOpts = POD_ATTR_KEYS.flatMap((k) =>
    POD_ATTRS[k].map((v) => ({ key: `${k}:${v}`, label: `${v} (${k})` }))
  );
  const optHtml = (selected) =>
    allChoiceOpts
      .map((o) => `<option value="${o.key}" ${o.key === selected ? 'selected' : ''}>${esc(o.label)}</option>`)
      .join('');

  const passItems = state.telemetry
    .filter((t) => t.pass)
    .slice(-5)
    .map(
      (t) =>
        `<div class="tc-tel-item is-pass">✓ ${t.pod.color} ${t.pod.weight} ${t.pod.material} ${t.pod.shape}${t.pod.stripe === 'striped' ? ' ▤' : ''}</div>`
    )
    .join('');

  const rejItems = state.telemetry
    .filter((t) => !t.pass)
    .slice(-5)
    .map(
      (t) =>
        `<div class="tc-tel-item is-reject">✕ ${t.pod.color} ${t.pod.weight} ${t.pod.material} ${t.pod.shape}${t.pod.stripe === 'striped' ? ' ▤' : ''}</div>`
    )
    .join('');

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
        <div class="tc-tel-col">${passItems || '<span style="color:var(--xg-muted)">No PASS yet</span>'}</div>
        <div class="tc-tel-col">${rejItems || '<span style="color:var(--xg-muted)">No REJECT yet</span>'}</div>
      </div>
    </div>
  `;
}

// ======================= 60fps Canvas Drawing Helpers =======================

function drawWireWithPulses(ctx, points, active, blockedIndex = -1, t = 0) {
  if (points.length < 2) return;
  // Base conduit
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = active ? '#0284c7' : 'rgba(148,163,184,0.42)';
  ctx.lineWidth = active ? 5 : 4;
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i][0], points[i][1]);
  ctx.stroke();

  if (active) {
    // Cyan live wire current pulses!
    const segLengths = [];
    let total = 0;
    const limitIdx = blockedIndex > 0 ? Math.min(blockedIndex, points.length - 1) : points.length - 1;
    for (let i = 0; i < limitIdx; i += 1) {
      const dx = points[i + 1][0] - points[i][0];
      const dy = points[i + 1][1] - points[i][1];
      const len = Math.hypot(dx, dy);
      segLengths.push(len);
      total += len;
    }
    const spacing = 36;
    const speed = 130;
    const offset = (t * speed) % spacing;

    for (let d = offset; d < total; d += spacing) {
      let acc = 0;
      for (let i = 0; i < segLengths.length; i += 1) {
        if (d <= acc + segLengths[i]) {
          const frac = (d - acc) / Math.max(1, segLengths[i]);
          const px = points[i][0] + (points[i + 1][0] - points[i][0]) * frac;
          const py = points[i][1] + (points[i + 1][1] - points[i][1]) * frac;
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.arc(px, py, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#e0f2fe';
          ctx.beginPath();
          ctx.arc(px, py, 2, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        acc += segLengths[i];
      }
    }
  }
  ctx.restore();
}

function drawGear(ctx, cx, cy, radius, teeth, angle, fill, stroke) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  const outer = radius + 7;
  const inner = radius - 2;
  ctx.beginPath();
  for (let i = 0; i < teeth; i += 1) {
    const a0 = (i / teeth) * Math.PI * 2;
    const a1 = ((i + 0.22) / teeth) * Math.PI * 2;
    const a2 = ((i + 0.5) / teeth) * Math.PI * 2;
    const a3 = ((i + 0.72) / teeth) * Math.PI * 2;
    if (i === 0) ctx.moveTo(Math.cos(a0) * inner, Math.sin(a0) * inner);
    else ctx.lineTo(Math.cos(a0) * inner, Math.sin(a0) * inner);
    ctx.lineTo(Math.cos(a1) * outer, Math.sin(a1) * outer);
    ctx.lineTo(Math.cos(a2) * outer, Math.sin(a2) * outer);
    ctx.lineTo(Math.cos(a3) * inner, Math.sin(a3) * inner);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = stroke;
  ctx.stroke();

  // Spokes + hub
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.2, 0, Math.PI * 2);
  ctx.fillStyle = '#e2e8f0';
  ctx.fill();
  ctx.restore();
}

function drawPayloadPod(ctx, x, y, pod, radius = 24, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);

  const bodyFill =
    pod.color === 'cyan'
      ? pod.material === 'metal'
        ? '#0284c7'
        : '#0891b2'
      : pod.material === 'metal'
        ? '#d97706'
        : '#b45309';
  const rimStroke = pod.material === 'metal' ? '#e2e8f0' : '#451a03';

  // Shape outline + clip
  ctx.beginPath();
  if (pod.shape === 'sphere') {
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
  } else {
    const r = radius - 2;
    ctx.roundRect(-r, -r, r * 2, r * 2, 6);
  }
  ctx.fillStyle = bodyFill;
  ctx.fill();

  // Material detail inside clip
  ctx.save();
  ctx.clip();
  if (pod.material === 'wood') {
    ctx.strokeStyle = 'rgba(69, 26, 3, 0.42)';
    ctx.lineWidth = 2;
    for (let gy = -radius; gy <= radius; gy += 7) {
      ctx.beginPath();
      ctx.moveTo(-radius, gy);
      ctx.lineTo(radius, gy + 2);
      ctx.stroke();
    }
  } else {
    // Metallic diagonal sheen
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.moveTo(-radius, -radius);
    ctx.lineTo(0, -radius);
    ctx.lineTo(-radius, 0);
    ctx.closePath();
    ctx.fill();
  }

  // Striped pattern band!
  if (pod.stripe === 'striped') {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    for (let sx = -radius * 1.5; sx <= radius * 1.5; sx += 13) {
      ctx.beginPath();
      ctx.moveTo(sx, -radius);
      ctx.lineTo(sx + radius, radius);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Outer stroke (thick dark riveted band if HEAVY, slim outline if LIGHT)
  ctx.beginPath();
  if (pod.shape === 'sphere') ctx.arc(0, 0, radius, 0, Math.PI * 2);
  else {
    const r = radius - 2;
    ctx.roundRect(-r, -r, r * 2, r * 2, 6);
  }
  ctx.lineWidth = pod.weight === 'heavy' ? 5 : 2;
  ctx.strokeStyle = pod.weight === 'heavy' ? '#1e293b' : rimStroke;
  ctx.stroke();

  // Weight badge tag
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.roundRect(-14, -8, 28, 16, 4);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 10px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(pod.weight === 'heavy' ? 'HVY' : 'LGT', 0, 0);

  ctx.restore();
}

function drawBlueprintBackdrop(ctx, pal) {
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // Blueprint grid
  ctx.strokeStyle = pal.grid;
  ctx.lineWidth = 1;
  for (let x = 0; x <= CANVAS_W; x += 24) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, CANVAS_H);
    ctx.stroke();
  }
  for (let y = 0; y <= CANVAS_H; y += 24) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(CANVAS_W, y);
    ctx.stroke();
  }

  // Floor bench
  ctx.fillStyle = pal.floor;
  ctx.fillRect(0, FLOOR_Y, CANVAS_W, CANVAS_H - FLOOR_Y);
  ctx.strokeStyle = 'rgba(148,163,184,0.38)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, FLOOR_Y);
  ctx.lineTo(CANVAS_W, FLOOR_Y);
  ctx.stroke();
}

function sampleTrajectory(points, elapsed) {
  if (!points || points.length === 0) return { x: 0, y: 0 };
  if (elapsed <= points[0].t) return points[0];
  const last = points[points.length - 1];
  if (elapsed >= last.t) return last;
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    if (elapsed >= a.t && elapsed <= b.t) {
      const f = (elapsed - a.t) / Math.max(0.0001, b.t - a.t);
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    }
  }
  return last;
}

function drawRampScene(ctx, pal, t, elapsed) {
  const rp = state.round.ramp;
  const preview = simulateRamp({
    angleDeg: state.angleDeg,
    rampLength: rp.rampLength,
    shelfHeight: rp.shelfHeight,
    launchX: rp.launchX,
  });

  // Wire from target pad to Victory Beacon
  drawWireWithPulses(
    ctx,
    [
      [rp.padX, FLOOR_Y + 8],
      [rp.padX, FLOOR_Y + 24],
      [CANVAS_W - 44, FLOOR_Y + 24],
      [CANVAS_W - 44, 62],
    ],
    state.circuitActive,
    -1,
    t
  );

  // Victory beacon lamp
  ctx.fillStyle = state.circuitActive ? '#10b981' : '#334155';
  ctx.beginPath();
  ctx.arc(CANVAS_W - 44, 52, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = state.circuitActive ? '#a7f3d0' : '#64748b';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Support column under launch shelf
  ctx.fillStyle = pal.metal;
  ctx.fillRect(rp.launchX - 18, preview.launchY, 36, rp.shelfHeight);
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 2;
  ctx.strokeRect(rp.launchX - 18, preview.launchY, 36, rp.shelfHeight);

  // Target Landing Pad
  const padLeft = rp.padX - rp.padWidth / 2;
  ctx.fillStyle = state.circuitActive ? '#10b981' : '#059669';
  ctx.fillRect(padLeft, FLOOR_Y - 10, rp.padWidth, 12);
  ctx.strokeStyle = '#a7f3d0';
  ctx.lineWidth = 2;
  ctx.strokeRect(padLeft, FLOOR_Y - 10, rp.padWidth, 12);
  ctx.fillStyle = pal.ink;
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('TARGET', rp.padX, FLOOR_Y + 18);

  // Amber Last-Run Trajectory Ghost!
  if (state.ghost?.type === 'ramp' && state.ghost.points?.length > 1) {
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(state.ghost.points[0].x, state.ghost.points[0].y);
    for (let i = 1; i < state.ghost.points.length; i += 1) {
      ctx.lineTo(state.ghost.points[i].x, state.ghost.points[i].y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(state.ghost.landX, FLOOR_Y - 9, 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 10px monospace';
    ctx.fillText(`LAST ${state.ghost.angleDeg}°`, state.ghost.landX, FLOOR_Y - 22);
    ctx.restore();
  }

  // Ramp Beam
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(preview.startX, preview.startY);
  ctx.lineTo(preview.launchX, preview.launchY);
  ctx.stroke();

  // Angle arc label
  ctx.fillStyle = pal.ink;
  ctx.font = 'bold 13px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`${state.angleDeg}°`, preview.launchX - 58, preview.launchY - 8);

  // Brass Marble
  const marblePos =
    state.simRunning && state.simData?.points
      ? sampleTrajectory(state.simData.points, elapsed)
      : state.roundSolved && state.simData?.points
        ? state.simData.points[state.simData.points.length - 1]
        : { x: preview.startX, y: preview.startY };

  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.arc(marblePos.x, marblePos.y - 10, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawLeverScene(ctx, pal, t, elapsed) {
  const lv = state.round.lever;
  const sim = simulateLever({ w1: lv.w1, x1: lv.x1, w2: lv.w2, x2: lv.x2, fulcrum: state.fulcrum });
  const beamLeftX = 96;
  const pegStep = 56;
  const fulcrumX = beamLeftX + state.fulcrum * pegStep;
  const fulcrumY = FLOOR_Y - 58;

  // Circuit wire from balance latch to beacon
  drawWireWithPulses(
    ctx,
    [
      [fulcrumX, fulcrumY + 42],
      [fulcrumX, FLOOR_Y + 22],
      [CANVAS_W - 44, FLOOR_Y + 22],
      [CANVAS_W - 44, 62],
    ],
    state.circuitActive,
    -1,
    t
  );
  ctx.fillStyle = state.circuitActive ? '#10b981' : '#334155';
  ctx.beginPath();
  ctx.arc(CANVAS_W - 44, 52, 16, 0, Math.PI * 2);
  ctx.fill();

  // Animate beam tilt smoothly on RUN
  let curAngle = 0;
  if (state.simRunning) {
    const f = Math.min(1, elapsed / 0.7);
    const ease = 1 - Math.pow(1 - f, 3);
    curAngle = sim.tipAngle * ease;
  } else if (state.roundSolved) {
    curAngle = 0;
  } else {
    curAngle = 0;
  }

  // Amber Last-Run Ghost Beam!
  if (state.ghost?.type === 'lever') {
    const gx = beamLeftX + state.ghost.fulcrum * pegStep;
    ctx.save();
    ctx.translate(gx, fulcrumY);
    ctx.rotate(state.ghost.tipAngle);
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-state.ghost.fulcrum * pegStep - 12, 0);
    ctx.lineTo((lv.pegs - 1 - state.ghost.fulcrum) * pegStep + 12, 0);
    ctx.stroke();
    ctx.restore();
  }

  // Fulcrum wedge
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.moveTo(fulcrumX, fulcrumY + 6);
  ctx.lineTo(fulcrumX - 24, FLOOR_Y);
  ctx.lineTo(fulcrumX + 24, FLOOR_Y);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Pivoting Beam + Pegs + Weights
  ctx.save();
  ctx.translate(fulcrumX, fulcrumY);
  ctx.rotate(curAngle);

  const leftEdge = -state.fulcrum * pegStep - 20;
  const totalLen = (lv.pegs - 1) * pegStep + 40;
  ctx.fillStyle = state.circuitActive ? '#10b981' : '#38bdf8';
  ctx.beginPath();
  ctx.roundRect(leftEdge, -8, totalLen, 16, 6);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.stroke();

  for (let p = 0; p < lv.pegs; p += 1) {
    const px = (p - state.fulcrum) * pegStep;
    ctx.fillStyle = p === state.fulcrum ? '#f59e0b' : '#0f172a';
    ctx.beginPath();
    ctx.arc(px, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pal.ink;
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(p + 1), px, 22);
  }

  // Left crate (W1) & Right crate (W2)
  const drawWeight = (pegIdx, w, fill) => {
    const wx = (pegIdx - state.fulcrum) * pegStep;
    const size = 28 + w * 2.2;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(wx - size / 2, -8 - size, size, size, 6);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 13px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${w}kg`, wx, -8 - size / 2);
  };

  drawWeight(lv.x1, lv.w1, '#2563eb');
  drawWeight(lv.x2, lv.w2, '#ea580c');
  ctx.restore();
}

function drawGearsScene(ctx, pal, t, elapsed) {
  const gr = state.round.gears;
  const sim = simulateGears({ z1: gr.z1, driveRpm: gr.driveRpm, z2: state.selectedZ2, targetRpm: gr.targetRpm });

  const r1 = 22 + gr.z1 * 1.6;
  const r2 = 22 + state.selectedZ2 * 1.6;
  const cx1 = 165;
  const cy1 = 172;
  const cx2 = cx1 + r1 + r2 + 6;
  const cy2 = cy1;

  // Spinning speed
  const spinFactor = state.simRunning || state.roundSolved ? 1 : 0.15;
  const rot1 = t * (gr.driveRpm / 22) * spinFactor;
  const rot2 = -rot1 * (gr.z1 / state.selectedZ2);

  // Wire to Victory Beacon
  const padX = 485;
  drawWireWithPulses(
    ctx,
    [
      [padX, FLOOR_Y + 8],
      [padX, FLOOR_Y + 24],
      [CANVAS_W - 44, FLOOR_Y + 24],
      [CANVAS_W - 44, 62],
    ],
    state.circuitActive,
    -1,
    t
  );
  ctx.fillStyle = state.circuitActive ? '#10b981' : '#334155';
  ctx.beginPath();
  ctx.arc(CANVAS_W - 44, 52, 16, 0, Math.PI * 2);
  ctx.fill();

  // Meshing brass gears
  drawGear(ctx, cx1, cy1, r1, Math.min(20, gr.z1), rot1, '#f59e0b', '#78350f');
  drawGear(ctx, cx2, cy2, r2, Math.min(22, state.selectedZ2), rot2, '#38bdf8', '#0c4a6e');

  ctx.fillStyle = pal.ink;
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`DRIVE Z₁=${gr.z1}`, cx1, cy1 + r1 + 22);
  ctx.fillText(`${gr.driveRpm} RPM`, cx1, cy1 + r1 + 37);
  ctx.fillText(`OUT Z₂=${state.selectedZ2}`, cx2, cy2 + r2 + 22);
  ctx.fillText(`${sim.outputRpm} RPM`, cx2, cy2 + r2 + 37);

  // Target Pad
  ctx.fillStyle = state.circuitActive ? '#10b981' : '#059669';
  ctx.fillRect(padX - 32, FLOOR_Y - 10, 64, 12);
  ctx.fillStyle = pal.ink;
  ctx.fillText(`TARGET (${gr.targetRpm} RPM)`, padX, FLOOR_Y + 18);

  // Amber Ghost Drop
  if (state.ghost?.type === 'gears') {
    const gx = padX + state.ghost.offsetPx;
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 3;
    ctx.strokeRect(gx - 18, FLOOR_Y - 46, 36, 36);
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 10px monospace';
    ctx.fillText(`LAST ${state.ghost.z2}T`, gx, FLOOR_Y - 52);
    ctx.restore();
  }

  // Crane winch rail & crate sliding smoothly during RUN
  const progress = state.simRunning ? Math.min(1, elapsed / 1.1) : state.roundSolved ? 1 : 0;
  const crateX = padX + sim.offsetPx * progress;
  const crateY = 92 + (FLOOR_Y - 46 - 92) * progress;

  ctx.strokeStyle = pal.muted;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx2, cy2 - r2);
  ctx.lineTo(crateX, 74);
  ctx.lineTo(crateX, crateY);
  ctx.stroke();

  ctx.fillStyle = state.circuitActive ? '#10b981' : '#ea580c';
  ctx.beginPath();
  ctx.roundRect(crateX - 18, crateY, 36, 36, 5);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawMediumChainScene(ctx, pal, t, elapsed) {
  const s1 = state.round.stage1;
  const s2 = state.round.stage2;
  const part = s2.bridgeChoices.find((b) => b.id === state.selectedBridgeId) || s2.bridgeChoices[0];
  const preview = simulateRamp({
    angleDeg: state.angleDeg,
    rampLength: s1.rampLength,
    shelfHeight: s1.shelfHeight,
    launchX: s1.launchX,
  });

  const switchX = s1.switchX;
  const gapLeft = 398;
  const gapRight = 474;
  const craneX = 524;
  const binX = 586;

  // Circuit wires: Contact Switch -> Gap Bridge (upper rail) -> Electromagnet Crane
  const wirePre = [
    [switchX, FLOOR_Y - 4],
    [switchX, FLOOR_Y + 20],
    [gapLeft - 10, FLOOR_Y + 20],
    [gapLeft - 10, 175],
    [gapLeft, 175],
  ];
  const wirePost = [
    [gapRight, 175],
    [craneX, 175],
    [craneX, 78],
  ];

  const switchClosed = state.simData?.switchHit && (state.roundSolved || elapsed >= (state.simData.rampTotalTime || 0.9));
  drawWireWithPulses(ctx, wirePre, Boolean(switchClosed), -1, t);
  drawWireWithPulses(ctx, wirePost, Boolean(state.circuitActive), -1, t);

  // Gap Bridge Slot
  ctx.fillStyle = part.color;
  ctx.beginPath();
  ctx.roundRect(gapLeft, 165, gapRight - gapLeft, 20, 5);
  ctx.fill();
  ctx.strokeStyle = state.circuitActive ? '#38bdf8' : state.circuitBlockedAtGap ? '#ef4444' : pal.ink;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = pal.ink;
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(part.name, (gapLeft + gapRight) / 2, 156);

  // Insulator spark fizzle if blocked!
  if (state.circuitBlockedAtGap) {
    ctx.fillStyle = '#ef4444';
    ctx.font = 'bold 11px monospace';
    ctx.fillText('✕ INSULATOR BLOCK', (gapLeft + gapRight) / 2, 200);
  }

  // Ramp support & beam
  ctx.fillStyle = pal.metal;
  ctx.fillRect(s1.launchX - 14, preview.launchY, 28, s1.shelfHeight);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(preview.startX, preview.startY);
  ctx.lineTo(preview.launchX, preview.launchY);
  ctx.stroke();

  // Contact Switch pad
  ctx.fillStyle = switchClosed ? '#38bdf8' : '#f59e0b';
  ctx.fillRect(switchX - s1.switchWidth / 2, FLOOR_Y - 12, s1.switchWidth, 12);
  ctx.fillStyle = pal.ink;
  ctx.font = 'bold 10px monospace';
  ctx.fillText('SWITCH', switchX, FLOOR_Y + 14);

  // Amber Last-Run Ghost Arc
  if (state.ghost?.type === 'medium' && state.ghost.points?.length > 1) {
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(state.ghost.points[0].x, state.ghost.points[0].y);
    for (let i = 1; i < state.ghost.points.length; i += 1) {
      ctx.lineTo(state.ghost.points[i].x, state.ghost.points[i].y);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Marble
  const marblePos =
    state.simRunning && state.simData?.points
      ? sampleTrajectory(state.simData.points, elapsed)
      : { x: preview.startX, y: preview.startY };
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.arc(marblePos.x, marblePos.y - 9, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Electromagnet Crane + Cargo Crate + Emerald Bin
  let lift = 0;
  if (state.circuitActive) {
    const afterSwitch = Math.max(0, elapsed - (state.simData?.rampTotalTime || 0.8));
    lift = state.roundSolved ? 1 : Math.min(1, afterSwitch / 0.85);
  }
  const magnetX = craneX + (binX - craneX) * Math.max(0, (lift - 0.45) / 0.55);
  const magnetY = 92;

  // Overhead rail
  ctx.strokeStyle = pal.metal;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(craneX - 24, 68);
  ctx.lineTo(binX + 36, 68);
  ctx.stroke();

  // Electromagnet head
  ctx.fillStyle = state.circuitActive ? '#38bdf8' : '#475569';
  ctx.beginPath();
  ctx.roundRect(magnetX - 24, magnetY, 48, 22, 6);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Cyan magnetic field rings when energized
  if (state.circuitActive) {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    const pulse = (t * 2.5) % 1;
    ctx.beginPath();
    ctx.arc(magnetX, magnetY + 26, 12 + pulse * 18, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();
  }

  // Delivery Bin
  ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
  ctx.fillRect(binX - 28, FLOOR_Y - 46, 56, 46);
  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = 3;
  ctx.strokeRect(binX - 28, FLOOR_Y - 46, 56, 46);
  ctx.fillStyle = '#10b981';
  ctx.font = 'bold 10px monospace';
  ctx.fillText('CARGO BIN', binX, FLOOR_Y + 14);

  // Steel Crate lifted into bin when energized + sufficient coil power!
  const enoughPower = state.coilPower >= s2.requiredCoil;
  let crateX = craneX;
  let crateY = FLOOR_Y - 38;
  if (state.circuitActive && enoughPower) {
    if (lift < 0.45) {
      crateY = FLOOR_Y - 38 - (lift / 0.45) * 145;
    } else if (lift < 0.85) {
      crateX = magnetX;
      crateY = FLOOR_Y - 183;
    } else {
      crateX = binX;
      crateY = FLOOR_Y - 183 + ((lift - 0.85) / 0.15) * 145;
    }
  } else if (state.circuitActive && !enoughPower) {
    // Wiggles slightly — needs Turbo coil!
    crateY = FLOOR_Y - 38 - Math.abs(Math.sin(t * 14)) * 8;
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 11px monospace';
    ctx.fillText('NEEDS TURBO COIL!', craneX, FLOOR_Y - 52);
  }

  ctx.fillStyle = s2.heavyCrate ? '#475569' : '#64748b';
  ctx.beginPath();
  ctx.roundRect(crateX - 19, crateY, 38, 38, 5);
  ctx.fill();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 10px monospace';
  ctx.fillText(s2.heavyCrate ? 'HEAVY' : 'CARGO', crateX, crateY + 22);
}

function drawAirlockScene(ctx, pal, t, elapsed) {
  const scannerX = 305;
  const trackY = 195;

  // Live cyan logic circuit conduits feeding the Airlock Chamber
  drawWireWithPulses(
    ctx,
    [
      [50, 56],
      [scannerX, 56],
      [scannerX, 118],
    ],
    true,
    -1,
    t * (state.simRunning ? 2.2 : 0.9)
  );
  drawWireWithPulses(
    ctx,
    [
      [scannerX, 272],
      [scannerX, 344],
      [560, 344],
    ],
    state.roundSolved || Boolean(state.simData?.pass),
    -1,
    t * 1.4
  );

  // Conveyor rail & split exit chutes (Top-Right PASS Vault, Bottom-Right REJECT Chute)
  ctx.strokeStyle = pal.metal;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(48, trackY + 28);
  ctx.lineTo(scannerX, trackY + 28);
  ctx.stroke();

  // PASS Vault chute
  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(scannerX + 52, trackY - 12);
  ctx.lineTo(575, 115);
  ctx.stroke();
  ctx.fillStyle = '#10b981';
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('✓ VAULT (PASS)', 552, 92);

  // REJECT chute
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(scannerX + 52, trackY + 28);
  ctx.lineTo(575, 290);
  ctx.stroke();
  ctx.fillStyle = '#ef4444';
  ctx.fillText('✕ REJECT CHUTE', 552, 312);

  // Amber Last-Run Ghost Path!
  if (state.ghost?.type === 'airlock') {
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(105, trackY);
    ctx.lineTo(scannerX, trackY);
    ctx.lineTo(520, state.ghost.pass ? 128 : 272);
    ctx.stroke();
    drawPayloadPod(ctx, 520, state.ghost.pass ? 128 : 272, state.ghost.pod, 18, 0.45);
    ctx.restore();
  }

  // Logic Airlock Chamber Housing
  ctx.fillStyle = state.roundSolved ? 'rgba(16,185,129,0.22)' : 'rgba(56,189,248,0.12)';
  ctx.beginPath();
  ctx.roundRect(scannerX - 52, 118, 104, 154, 12);
  ctx.fill();
  ctx.strokeStyle = state.roundSolved ? '#10b981' : '#38bdf8';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Scanning laser beam inside airlock
  const scanY = 135 + ((Math.sin(t * 6) + 1) / 2) * 118;
  ctx.strokeStyle = state.simRunning ? '#38bdf8' : 'rgba(56,189,248,0.35)';
  ctx.lineWidth = state.simRunning ? 3 : 1.5;
  ctx.beginPath();
  ctx.moveTo(scannerX - 42, scanY);
  ctx.lineTo(scannerX + 42, scanY);
  ctx.stroke();

  // Gate Label Badge
  ctx.fillStyle = pal.ink;
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(
    state.roundSolved ? `UNLOCKED: ${formatRuleLabel(state.round.airlock.hiddenRule)}` : 'MYSTERY LOGIC GATE',
    scannerX,
    106
  );

  // Active Pod position
  let podX = 108;
  let podY = trackY;
  let podToDraw = state.testPod;
  if (state.simRunning && state.simData?.pod) {
    podToDraw = state.simData.pod;
    const f = Math.min(1, elapsed / state.simDuration);
    if (f < 0.4) {
      const p = f / 0.4;
      podX = 108 + (scannerX - 108) * p;
      podY = trackY;
    } else if (f < 0.65) {
      podX = scannerX;
      podY = trackY;
    } else {
      const p = (f - 0.65) / 0.35;
      podX = scannerX + (530 - scannerX) * p;
      podY = trackY + ((state.simData.pass ? 128 : 272) - trackY) * p;
    }
  }
  drawPayloadPod(ctx, podX, podY, podToDraw, 25, 1);
}

function renderCanvas(ts) {
  const dt = Math.min(0.05, (ts - (state.lastFrameTs || ts)) / 1000);
  state.lastFrameTs = ts;
  state.animTime += dt;

  const pal = THEME_PALETTES[state.visualTheme] || THEME_PALETTES.obsidian;
  drawBlueprintBackdrop(ctx2d, pal);

  const elapsed = state.simRunning ? (performance.now() - state.simStart) / 1000 : 0;

  if (state.round) {
    if (state.round.tier === 'core') {
      if (state.round.machine === 'ramp') drawRampScene(ctx2d, pal, state.animTime, elapsed);
      else if (state.round.machine === 'lever') drawLeverScene(ctx2d, pal, state.animTime, elapsed);
      else drawGearsScene(ctx2d, pal, state.animTime, elapsed);
    } else if (state.round.tier === 'medium') {
      drawMediumChainScene(ctx2d, pal, state.animTime, elapsed);
    } else {
      drawAirlockScene(ctx2d, pal, state.animTime, elapsed);
    }
  }

  if (state.simRunning && elapsed >= state.simDuration) {
    finishSimulation();
  }

  requestAnimationFrame(renderCanvas);
}

// ======================= Simulation & Scoring Flow =======================

async function awardVictory(message, earnedParStar = false) {
  state.roundSolved = true;
  const firstTry = !state.hadMistake;
  state.director.recordOutcome(firstTry);
  state.solvedCount += 1;
  state.streak = firstTry ? state.streak + 1 : 1;
  if (earnedParStar) {
    state.parEarned = true;
    state.parStarsTotal += 1;
  }

  sdk.sfx('coin-chime');
  const attempt = {
    skillId: `science.contraptions.${state.round.tier}`,
    itemId: state.round.signature,
    correct: true,
    firstTry,
    hints: state.hintsUsed,
    ms: Math.max(300, Date.now() - state.roundStartMs),
    at: Date.now(),
  };
  const payload = { game: SLUG, roundId: `${SLUG}-${Date.now()}`, attempts: [attempt] };
  sdk.queue(payload);
  const res = await sdk.report(payload);
  if (typeof res?.balance === 'number') state.ctx.coins = res.balance;
  else if (res?.awarded) state.ctx.coins = (state.ctx.coins ?? 0) + res.awarded;

  let fullMsg = message;
  if (state.solvedCount % MILESTONE_EVERY === 0) {
    await sdk.completeMilestone(SLUG, 15, `Master Engineer ${state.solvedCount}-Contraption Streak!`);
    state.ctx.coins = (state.ctx.coins ?? 0) + 15;
    fullMsg = `★ ENGINEER MILESTONE! +15 Coins added! ${message}`;
  }
  setFeedback(fullMsg, 'ok');
  renderRail();
  updateStatsBar();
  void sdk.speak(
    state.solvedCount % MILESTONE_EVERY === 0
      ? 'Master engineer milestone! Fifteen coins earned!'
      : 'Contraption complete! Brilliant engineering!'
  );
}

function finishSimulation() {
  state.simRunning = false;
  const round = state.round;
  if (!round) return;

  if (round.tier === 'core' && round.machine === 'ramp') {
    const sim = state.simData;
    const hit = Math.abs(sim.landX - round.ramp.padX) <= round.ramp.padWidth / 2;
    if (hit) {
      state.circuitActive = true;
      void awardVictory(`Bullseye! ${state.angleDeg}° launched cleanly onto target pad x=${round.ramp.padX}!`);
    } else {
      state.hadMistake = true;
      state.streak = 0;
      state.ghost = { type: 'ramp', points: sim.points, landX: sim.landX, angleDeg: state.angleDeg };
      sdk.sfx('lock-rattle');
      const dir = sim.landX < round.ramp.padX ? 'short — raise the angle!' : 'overshot — lower the angle!';
      setFeedback(`Landed at x=${Math.round(sim.landX)} (${dir}) Follow the Amber ghost arc!`, 'warn');
      renderRail();
      updateStatsBar();
    }
    return;
  }

  if (round.tier === 'core' && round.machine === 'lever') {
    const sim = state.simData;
    if (sim.balanced) {
      state.circuitActive = true;
      void awardVictory(`Perfect equilibrium! ${round.lever.w1} × ${sim.d1} = ${round.lever.w2} × ${sim.d2} = ${sim.leftTorque} N·m!`);
    } else {
      state.hadMistake = true;
      state.streak = 0;
      state.ghost = { type: 'lever', fulcrum: state.fulcrum, tipAngle: sim.tipAngle };
      sdk.sfx('lock-rattle');
      const side = sim.leftTorque > sim.rightTorque ? 'Left side is heavier — slide fulcrum LEFT!' : 'Right side is heavier — slide fulcrum RIGHT!';
      setFeedback(`Unbalanced (${sim.leftTorque} vs ${sim.rightTorque}). ${side}`, 'warn');
      renderRail();
      updateStatsBar();
    }
    return;
  }

  if (round.tier === 'core' && round.machine === 'gears') {
    const sim = state.simData;
    if (sim.exact) {
      state.circuitActive = true;
      void awardVictory(`Smooth mesh! ${round.gears.z1}T → ${state.selectedZ2}T hit exactly ${round.gears.targetRpm} RPM!`);
    } else {
      state.hadMistake = true;
      state.streak = 0;
      state.ghost = { type: 'gears', z2: state.selectedZ2, offsetPx: sim.offsetPx };
      sdk.sfx('lock-rattle');
      const tip = sim.outputRpm > round.gears.targetRpm ? 'Too fast! Pick a LARGER gear (more teeth).' : 'Too slow! Pick a SMALLER gear (fewer teeth).';
      setFeedback(`Output was ${sim.outputRpm} RPM (needed ${round.gears.targetRpm} RPM). ${tip}`, 'warn');
      renderRail();
      updateStatsBar();
    }
    return;
  }

  if (round.tier === 'medium') {
    const { switchHit, points, landX } = state.simData;
    const part = round.stage2.bridgeChoices.find((b) => b.id === state.selectedBridgeId);
    const enoughPower = state.coilPower >= round.stage2.requiredCoil;
    if (!switchHit) {
      state.hadMistake = true;
      state.streak = 0;
      state.ghost = { type: 'medium', points, landX };
      sdk.sfx('lock-rattle');
      const tip = landX < round.stage1.switchX ? 'Raise the ramp angle to hit the Contact Switch!' : 'Lower the ramp angle to hit the Contact Switch!';
      setFeedback(`Marble missed the Contact Switch! ${tip}`, 'warn');
      renderRail();
      updateStatsBar();
      return;
    }
    if (!part?.conductive) {
      state.hadMistake = true;
      state.streak = 0;
      state.circuitBlockedAtGap = true;
      sdk.sfx('lock-rattle');
      setFeedback(`Switch closed, but ${part.name} is an INSULATOR — electricity cannot cross! Pick a metal conductor!`, 'warn');
      renderRail();
      updateStatsBar();
      return;
    }
    if (!enoughPower) {
      state.hadMistake = true;
      state.streak = 0;
      sdk.sfx('lock-rattle');
      setFeedback(`Circuit energized with ${part.name}, but the Heavy Crate needs the ⚡⚡ Turbo Coil!`, 'warn');
      renderRail();
      updateStatsBar();
      return;
    }

    const cost = currentMediumCost();
    const parHit = cost <= round.stage2.parBudget;
    const parText = parHit
      ? ` ★ EMERALD PAR STAR earned (${cost}/${round.stage2.parBudget} pts)!`
      : ` Solved using ${cost} pts (Par is ${round.stage2.parBudget} pts — try a cheaper conductor next time!).`;
    void awardVictory(`Chain complete! ${part.name} closed the circuit and hoisted the cargo!${parText}`, parHit);
    return;
  }

  if (round.tier === 'hard') {
    const { pod, pass } = state.simData;
    state.telemetry.push({ pod: { ...pod }, pass });
    state.ghost = { type: 'airlock', pod: { ...pod }, pass };
    sdk.sfx(pass ? 'window-snap' : 'lock-rattle');
    setFeedback(
      `Test #${state.telemetry.length}: ${pod.color} ${pod.weight} ${pod.material} ${pod.shape} (${pod.stripe}) → ${pass ? 'PASS ✓' : 'REJECT ✕'}!`,
      pass ? 'ok' : 'warn'
    );
    renderRail();
  }
}

function triggerRun() {
  if (state.simRunning || !state.round) return;
  if (state.roundSolved && state.round.tier !== 'hard') return;

  sdk.sfx('press-detent');
  state.runToken += 1;
  const myRun = state.runToken;
  state.circuitActive = false;
  state.circuitBlockedAtGap = false;
  state.simStart = performance.now();
  state.simRunning = true;

  const round = state.round;
  if (round.tier === 'core' && round.machine === 'ramp') {
    const sim = simulateRamp({
      angleDeg: state.angleDeg,
      rampLength: round.ramp.rampLength,
      shelfHeight: round.ramp.shelfHeight,
      launchX: round.ramp.launchX,
    });
    state.simData = sim;
    state.simDuration = Math.max(0.7, sim.totalTime);
  } else if (round.tier === 'core' && round.machine === 'lever') {
    state.simData = simulateLever({
      w1: round.lever.w1,
      x1: round.lever.x1,
      w2: round.lever.w2,
      x2: round.lever.x2,
      fulcrum: state.fulcrum,
    });
    state.simDuration = 0.85;
  } else if (round.tier === 'core' && round.machine === 'gears') {
    state.simData = simulateGears({
      z1: round.gears.z1,
      driveRpm: round.gears.driveRpm,
      z2: state.selectedZ2,
      targetRpm: round.gears.targetRpm,
    });
    state.simDuration = 1.15;
  } else if (round.tier === 'medium') {
    const sim = simulateRamp({
      angleDeg: state.angleDeg,
      rampLength: round.stage1.rampLength,
      shelfHeight: round.stage1.shelfHeight,
      launchX: round.stage1.launchX,
    });
    const switchHit = Math.abs(sim.landX - round.stage1.switchX) <= round.stage1.switchWidth / 2;
    const part = round.stage2.bridgeChoices.find((b) => b.id === state.selectedBridgeId);
    state.simData = { ...sim, switchHit, rampTotalTime: sim.totalTime };
    if (switchHit && part?.conductive) {
      window.setTimeout(() => {
        if (state.runToken === myRun) {
          state.circuitActive = true;
          sdk.sfx('window-snap');
        }
      }, Math.round(sim.totalTime * 1000));
      state.simDuration = sim.totalTime + 0.95;
    } else if (switchHit && !part?.conductive) {
      window.setTimeout(() => {
        if (state.runToken === myRun) state.circuitBlockedAtGap = true;
      }, Math.round(sim.totalTime * 1000));
      state.simDuration = sim.totalTime + 0.35;
    } else {
      state.simDuration = sim.totalTime;
    }
  } else if (round.tier === 'hard') {
    const pod = { ...state.testPod };
    const pass = evaluateAirlockRule(round.airlock.hiddenRule, pod);
    state.simData = { pod, pass };
    state.simDuration = 1.05;
  }

  renderRail();
}

function handleUnlockAirlock() {
  if (state.roundSolved || state.round?.tier !== 'hard') return;
  const playerRule = buildDraftRule();
  const [c0, c1] = playerRule.clauses;
  if (c0.attr === c1.attr) {
    sdk.sfx('lock-rattle');
    setFeedback('Pick TWO different attributes in your rule tag (for example, material and weight)!', 'warn');
    return;
  }

  const check = checkRuleEquivalence(playerRule, state.round.airlock.hiddenRule);
  if (check.equivalent) {
    void awardVictory(
      `Airlock UNLOCKED! Your rule (${formatRuleLabel(playerRule)}) matches all 32 pods!`,
      state.telemetry.length <= 5
    );
    return;
  }

  state.hadMistake = true;
  state.streak = 0;
  sdk.sfx('lock-rattle');
  const cx = check.counterexample;
  setFeedback(
    `Not quite! Test a ${cx.color} ${cx.weight} ${cx.material} ${cx.shape} (${cx.stripe}) pod — your rule says ${check.playerSays ? 'PASS' : 'REJECT'}, but the Airlock says ${check.airlockSays ? 'PASS' : 'REJECT'}!`,
    'warn'
  );
  updateStatsBar();
}

function handleHint() {
  if (!state.round || state.roundSolved) return;
  state.hintsUsed += 1;
  sdk.sfx('press-detent');
  const r = state.round;
  if (r.tier === 'core') {
    if (r.machine === 'ramp') {
      setFeedback(`💡 Hint: Try aiming near ${r.ramp.targetAngle}° — remember steeper angles launch farther!`, 'warn');
    } else if (r.machine === 'lever') {
      const side = r.lever.w1 > r.lever.w2 ? 'closer to the heavier left crate' : 'closer to the heavier right crate';
      setFeedback(`💡 Hint: Slide the fulcrum ${side} so W₁ × d₁ equals W₂ × d₂!`, 'warn');
    } else {
      setFeedback(`💡 Hint: Multiply ${r.gears.driveRpm} × ${r.gears.z1} = ${r.gears.driveRpm * r.gears.z1}, then divide by ${r.gears.targetRpm}!`, 'warn');
    }
  } else if (r.tier === 'medium') {
    setFeedback(
      `💡 Hint: Metals (Copper, Steel, Brass, Gold) conduct electricity; Rubber, Wood, Glass, and Plastic insulate! Try angle near ${r.stage1.targetAngle}°.`,
      'warn'
    );
  } else {
    const cl0 = r.airlock.hiddenRule.clauses[0];
    setFeedback(
      `💡 Logic Hint: Look closely at the "${cl0.attr}" attribute — and notice the gate uses "${r.airlock.hiddenRule.op}"! Change ONE attribute at a time when testing pods!`,
      'warn'
    );
  }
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
    state.ruleDraft = {
      op: 'AND',
      c0Neg: false,
      c0Choice: 'material:metal',
      c1Neg: false,
      c1Choice: 'weight:light',
    };
  }

  setFeedback('Tune your controls on the right, then press RUN (Space) to test!');
  renderRail();
  updateStatsBar();
  if (state.ctx?.readAloud) {
    void sdk.speak(state.round.spokenPrompt);
  }
}

// Event Listeners
els.runBtn.addEventListener('click', triggerRun);
els.readBtn.addEventListener('click', () => {
  if (!state.round) return;
  sdk.sfx('press-detent');
  void sdk.speak(state.round.spokenPrompt);
});
els.hintBtn.addEventListener('click', handleHint);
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
    renderRail();
    return;
  }
  if (target.id === 'angleUpBtn') {
    state.angleDeg = Math.min(55, state.angleDeg + 5);
    sdk.sfx('hover-tick');
    renderRail();
    return;
  }
  if (target.dataset.setAngle) {
    state.angleDeg = Number(target.dataset.setAngle);
    sdk.sfx('press-detent');
    renderRail();
    return;
  }
  if (target.id === 'fulcLeftBtn' && state.round?.lever) {
    state.fulcrum = Math.max(state.round.lever.x1 + 1, state.fulcrum - 1);
    sdk.sfx('hover-tick');
    renderRail();
    return;
  }
  if (target.id === 'fulcRightBtn' && state.round?.lever) {
    state.fulcrum = Math.min(state.round.lever.x2 - 1, state.fulcrum + 1);
    sdk.sfx('hover-tick');
    renderRail();
    return;
  }
  if (target.dataset.setFulcrum) {
    state.fulcrum = Number(target.dataset.setFulcrum);
    sdk.sfx('press-detent');
    renderRail();
    return;
  }
  if (target.dataset.setGear) {
    state.selectedZ2 = Number(target.dataset.setGear);
    sdk.sfx('window-snap');
    renderRail();
    return;
  }
  if (target.dataset.setBridge) {
    state.selectedBridgeId = target.dataset.setBridge;
    state.circuitBlockedAtGap = false;
    sdk.sfx('window-snap');
    renderRail();
    return;
  }
  if (target.dataset.setCoil) {
    state.coilPower = Number(target.dataset.setCoil);
    sdk.sfx('press-detent');
    renderRail();
    return;
  }
  if (target.dataset.podAttr && target.dataset.podVal) {
    state.testPod[target.dataset.podAttr] = target.dataset.podVal;
    sdk.sfx('hover-tick');
    renderRail();
    return;
  }
  if (target.id === 'randPodBtn') {
    for (const k of POD_ATTR_KEYS) {
      state.testPod[k] = POD_ATTRS[k][Math.random() < 0.5 ? 0 : 1];
    }
    sdk.sfx('press-detent');
    renderRail();
    return;
  }
  if (target.id === 'toggleC0Neg') {
    state.ruleDraft.c0Neg = !state.ruleDraft.c0Neg;
    sdk.sfx('press-detent');
    renderRail();
    return;
  }
  if (target.id === 'toggleC1Neg') {
    state.ruleDraft.c1Neg = !state.ruleDraft.c1Neg;
    sdk.sfx('press-detent');
    renderRail();
    return;
  }
  if (target.dataset.ruleOp) {
    state.ruleDraft.op = target.dataset.ruleOp;
    sdk.sfx('press-detent');
    renderRail();
    return;
  }
  if (target.id === 'unlockAirlockBtn') {
    handleUnlockAirlock();
  }
});

els.railControls.addEventListener('change', (e) => {
  if (e.target.id === 'selC0') state.ruleDraft.c0Choice = e.target.value;
  if (e.target.id === 'selC1') state.ruleDraft.c1Choice = e.target.value;
});

window.addEventListener('keydown', (e) => {
  if (document.activeElement?.tagName === 'SELECT' || document.activeElement?.tagName === 'INPUT') return;
  if (e.code === 'Space' && !e.metaKey && !e.ctrlKey && !e.altKey) {
    e.preventDefault();
    if (state.roundSolved && state.round?.tier !== 'hard') {
      sdk.sfx('press-detent');
      loadNextRound();
    } else {
      triggerRun();
    }
  } else if (e.key === 'Enter' && state.roundSolved) {
    e.preventDefault();
    sdk.sfx('press-detent');
    loadNextRound();
  }
});

async function boot() {
  state.ctx = await sdk.ready();
  state.visualTheme = state.ctx?.visualTheme || 'obsidian';
  state.director = new DifficultyDirector({ slug: SLUG, sdk });
  await state.director.hydrate(state.ctx, 'science');

  state.modeBar = mountModeBar(els.topbar, state.director, {
    title: 'Torque & Trail Contraptions',
    onTierChange: () => loadNextRound(),
  });

  sdk.onThemeChange((update) => {
    if (update?.visualTheme) state.visualTheme = update.visualTheme;
  });

  loadNextRound();
  requestAnimationFrame(renderCanvas);
}

void boot();
