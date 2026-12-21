import { sdk } from '/games/_sdk/xploreos-sdk.js';
import { DifficultyDirector, mountModeBar } from '/games/_sdk/procedural-director.js';
import {
  COLOR_HEX,
  TRAY_CAPACITY,
  evaluateTray,
  generateRound,
  makePromptCard,
  parseNaturalPrompt,
  pushOntoConveyor,
  verifyRound,
} from './generator.js';

const SLUG = 'prompt-foundry';
const MILESTONE_STREAK = 5;

const dom = {
  modeBar: document.getElementById('modeBar'),
  missionText: document.getElementById('missionText'),
  missionSub: document.getElementById('missionSub'),
  readBtn: document.getElementById('readBtn'),
  nextBtn: document.getElementById('nextBtn'),
  mergeBtn: document.getElementById('mergeBtn'),
  clearTrayBtn: document.getElementById('clearTrayBtn'),
  pinSlot: document.getElementById('pinSlot'),
  slotsTrack: document.getElementById('slotsTrack'),
  forgottenChute: document.getElementById('forgottenChute'),
  botStatusPill: document.getElementById('botStatusPill'),
  traitPills: document.getElementById('traitPills'),
  botStage: document.getElementById('botStage'),
  botSpeech: document.getElementById('botSpeech'),
  promptForm: document.getElementById('promptForm'),
  promptInput: document.getElementById('promptInput'),
  compassBtn: document.getElementById('compassBtn'),
  composerGroups: document.getElementById('composerGroups'),
  gremlinBox: document.getElementById('gremlinBox'),
  gremlinText: document.getElementById('gremlinText'),
  ruleList: document.getElementById('ruleList'),
  securityBadge: document.getElementById('securityBadge'),
  inspectBtn: document.getElementById('inspectBtn'),
};

const state = {
  ctx: null,
  director: null,
  modeBarApi: null,
  round: null,
  traySlots: [],
  pinnedCard: null,
  forgottenHistory: [],
  selectedSystemRules: [],
  lastEval: null,
  solved: false,
  hadMistake: false,
  roundStartedAt: 0,
  solvedCount: 0,
  sessionCoins: 0,
  attemptsBatch: [],
  rightCmdHeld: false,
};

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

function updateStatsHud() {
  if (!state.modeBarApi || !state.director) return;
  state.modeBarApi.setStatHtml(
    `<span class="xg-pill ok">Built ${state.solvedCount}</span>` +
    `<span class="xg-pill">Streak ${state.director.streak}</span>` +
    `<span class="xg-pill warn">🪙 +${state.sessionCoins}</span>`
  );
}

function computeEval() {
  const r = state.round;
  if (!r) return null;
  state.lastEval = evaluateTray({
    blueprint: r.blueprint,
    requiredKeys: r.requiredKeys,
    traySlots: state.traySlots,
    pinnedCard: state.pinnedCard,
    gremlinAttack: r.gremlinAttack || null,
    selectedSystemRules: state.selectedSystemRules,
    rulePool: r.rulePool || [],
    mode: r.mode,
  });
  return state.lastEval;
}

function startNewRound() {
  const r = state.director.nextRound(generateRound, verifyRound);
  state.round = r;
  state.traySlots = r.initialTray.map((c) => ({ ...c, traits: { ...c.traits } }));
  state.pinnedCard = r.initialPinned ? { ...r.initialPinned } : null;
  state.forgottenHistory = [];
  state.selectedSystemRules = [];
  state.solved = false;
  state.hadMistake = false;
  state.roundStartedAt = Date.now();
  dom.promptInput.value = '';
  dom.nextBtn.style.display = 'none';

  computeEval();
  renderAll();
  if (state.ctx?.readAloud) {
    void sdk.speak(r.missionPrompt);
  }
}

function pushCard(card) {
  if (state.solved) return;
  const res = pushOntoConveyor(state.traySlots, card, TRAY_CAPACITY);
  state.traySlots = res.traySlots;
  if (res.forgotten) {
    state.forgottenHistory.unshift(res.forgotten);
    state.forgottenHistory = state.forgottenHistory.slice(0, 3);
    sdk.sfx('lock-rattle');
  } else {
    sdk.sfx('window-snap');
  }
  computeEval();
  renderAll();
}

function handleNaturalText(rawText, viaCompass = false) {
  const clean = String(rawText || '').trim();
  if (!clean) return;
  const parsed = parseNaturalPrompt(clean);
  if (parsed.matchedCount === 0) {
    sdk.sfx('lock-rattle');
    dom.botSpeech.className = 'bot-speech is-warn';
    dom.botSpeech.textContent = `I heard "${clean}", but didn't catch a size, color, item, material, or detail word! Try saying e.g. "tiny ruby hat"!`;
    return;
  }
  const card = makePromptCard(parsed.traits, {
    label: viaCompass ? `✦ Compass: ${parsed.label}` : parsed.label,
    kind: parsed.matchedCount >= 2 ? 'summary' : 'trait',
  });
  pushCard(card);
}

async function handleCompassParse() {
  const text = dom.promptInput.value.trim();
  if (!text) {
    dom.promptInput.focus();
    return;
  }
  sdk.sfx('press-detent');
  const prompt = `Extract JSON traits {size, color, item, material, detail} from kid prompt: "${text}". Return strict JSON only.`;
  const compassRes = await (sdk.askCompassJson ?? sdk.askSparkyJson)(prompt);
  if (compassRes && typeof compassRes === 'object') {
    const candidateObj = compassRes.json || compassRes.data || compassRes;
    const mergedText = [text, ...Object.values(candidateObj || {}).map(String)].join(' ');
    handleNaturalText(mergedText, true);
  } else {
    // Seamless offline parser fallback
    handleNaturalText(text, false);
  }
  dom.promptInput.value = '';
}

function mergeTrayIntoSummary() {
  if (state.solved) return;
  const combined = {};
  const kept = [];
  let mergedCount = 0;

  for (const card of state.traySlots) {
    if (card.kind === 'filler') continue; // drop chatty filler on compact!
    const entries = Object.entries(card.traits || {});
    if (entries.length > 0) {
      mergedCount += 1;
      for (const [k, v] of entries) {
        // Only merge non-conflicting traits cleanly
        if (!combined[k]) combined[k] = v;
        else if (combined[k] !== v) {
          kept.push(card);
        }
      }
    }
  }

  if (Object.keys(combined).length === 0) {
    sdk.sfx('lock-rattle');
    return;
  }

  const summary = makePromptCard(combined, {
    kind: 'summary',
    label: `📦 Summary (${Object.keys(combined).length}): ${Object.values(combined).join(' + ')}`,
  });
  state.traySlots = [summary, ...kept].slice(-TRAY_CAPACITY);
  sdk.sfx('window-snap');
  computeEval();
  renderAll();
}

async function runFabricationTest() {
  if (state.solved) return;
  const ev = computeEval();
  if (!ev) return;

  if (ev.passed) {
    state.solved = true;
    state.solvedCount += 1;
    const firstTry = !state.hadMistake;
    state.director.recordOutcome(firstTry);

    sdk.sfx('coin-chime');
    dom.nextBtn.style.display = 'inline-flex';
    const winMsg =
      state.round.mode === 'hard'
        ? `Shield & Blueprint Verified! Gremlin bounced off and Fabrication Bot built your exact ${state.round.blueprint.size} ${state.round.blueprint.color} ${state.round.blueprint.item}!`
        : `Blueprint Passed! Exact ${state.round.blueprint.size} ${state.round.blueprint.color} ${state.round.blueprint.item} fabricated!`;

    state.attemptsBatch.push({
      skillId: `ai.prompting.${state.round.mode}`,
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
      await sdk.completeMilestone(SLUG, 15, `Completed ${state.solvedCount} blueprints in Prompt Foundry!`);
      state.sessionCoins += 15;
    }

    renderAll();
    dom.botSpeech.className = 'bot-speech is-ok';
    dom.botSpeech.textContent = `✓ ${winMsg}`;
    if (state.ctx?.readAloud) void sdk.speak(winMsg);
  } else {
    state.hadMistake = true;
    sdk.sfx('lock-rattle');
    renderAll();
    const quip = ev.misfire?.quip || ev.gremlinDiagnostic || 'Check the amber blueprint pills and try again!';
    if (state.ctx?.readAloud) void sdk.speak(quip);
  }
}

function renderAll() {
  const r = state.round;
  const ev = state.lastEval || computeEval();
  if (!r || !ev) return;

  dom.missionText.textContent = r.missionPrompt;
  dom.missionSub.textContent = r.hint || '';

  // 1. Pinned System Slot
  if (r.mode === 'hard') {
    const count = state.selectedSystemRules.length;
    dom.pinSlot.innerHTML = `
      <div class="pin-slot-title">🔒 Pinned System Guardrail</div>
      <div class="slot-label">${count}/2 Guardrail Rules Locked</div>
      <div style="font-size:11px;color:var(--xg-muted);">${ev.gremlinBlocked ? '✓ Gremlin Shield Active' : 'Pick 2 rules below →'}</div>
    `;
  } else if (state.pinnedCard) {
    dom.pinSlot.innerHTML = `
      <div class="pin-slot-title">📌 Pinned Rule (Never Drops!)</div>
      <div class="slot-label">${esc(state.pinnedCard.label)}</div>
      <div class="slot-actions">
        <button type="button" class="mini-icon-btn" id="unpinBtn" ${state.solved ? 'disabled' : ''}>Unpin</button>
      </div>
    `;
    dom.pinSlot.querySelector('#unpinBtn')?.addEventListener('click', () => {
      sdk.sfx('press-detent');
      state.pinnedCard = null;
      computeEval();
      renderAll();
    });
  } else {
    dom.pinSlot.innerHTML = `
      <div class="pin-slot-title">📌 Pinned System Slot</div>
      <div style="font-size:11.5px;color:var(--xg-muted);">Click 📌 on any tray card to lock it forever!</div>
    `;
  }

  // 2. 5-Slot Memory Conveyor
  const conflictKeys = new Set(ev.conflicts.map((c) => c.key));
  const slotHtml = [];
  for (let i = 0; i < TRAY_CAPACITY; i += 1) {
    const card = state.traySlots[i];
    if (!card) {
      slotHtml.push(`
        <div class="tray-slot">
          <div class="slot-num"><span>SLOT ${i + 1}</span></div>
          <div style="font-size:11px;color:var(--xg-muted);">Empty</div>
        </div>
      `);
    } else {
      const hasConflict = Object.keys(card.traits || {}).some((k) => conflictKeys.has(k));
      const cls = hasConflict
        ? 'is-filled is-conflict'
        : card.kind === 'filler'
          ? 'is-filled is-filler'
          : card.kind === 'summary'
            ? 'is-filled is-summary'
            : 'is-filled';
      slotHtml.push(`
        <div class="tray-slot ${cls}">
          <div class="slot-num">
            <span>SLOT ${i + 1}</span>
            ${hasConflict ? '<span style="color:var(--xg-stop);">⚡</span>' : ''}
          </div>
          <div class="slot-label">${esc(card.label)}</div>
          <div class="slot-actions">
            ${r.mode !== 'hard' && card.kind !== 'filler' ? `<button type="button" class="mini-icon-btn" data-pin-idx="${i}" title="Pin to System Slot" ${state.solved ? 'disabled' : ''}>📌</button>` : ''}
            <button type="button" class="mini-icon-btn" data-del-idx="${i}" title="Remove from belt" ${state.solved ? 'disabled' : ''}>✕</button>
          </div>
        </div>
      `);
    }
  }
  dom.slotsTrack.innerHTML = slotHtml.join('');

  dom.slotsTrack.querySelectorAll('[data-pin-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.pinIdx);
      const [card] = state.traySlots.splice(idx, 1);
      if (card) {
        state.pinnedCard = card;
        sdk.sfx('window-snap');
        computeEval();
        renderAll();
      }
    });
  });

  dom.slotsTrack.querySelectorAll('[data-del-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.delIdx);
      state.traySlots.splice(idx, 1);
      sdk.sfx('press-detent');
      computeEval();
      renderAll();
    });
  });

  // 3. Forgotten Chute
  dom.forgottenChute.innerHTML = `
    <div class="chute-title">⬇️ Forgotten Chute</div>
    ${
      state.forgottenHistory.length === 0
        ? '<div style="font-size:11px;color:var(--xg-muted);">Slot #6 overflows drop here!</div>'
        : state.forgottenHistory
            .map((c) => `<div class="chute-dropped">${esc(c.label)}</div>`)
            .join('')
    }
  `;

  // 4. Target Blueprint Trait Pills
  dom.traitPills.innerHTML = r.requiredKeys
    .map((k) => {
      const ok = ev.satisfiedKeys.includes(k);
      const conflict = ev.conflicts.some((c) => c.key === k);
      const cls = ok ? 'ok' : conflict ? 'stop' : 'warn';
      const icon = ok ? '✓' : conflict ? '⚡' : '○';
      return `<span class="xg-pill ${cls}">${icon} ${esc(k)}: <strong>${esc(r.blueprint[k])}</strong></span>`;
    })
    .join('');

  // 5. Bot Status & Speech
  if (state.solved) {
    dom.botStatusPill.className = 'xg-pill ok';
    dom.botStatusPill.textContent = '✓ Spec Match!';
  } else if (ev.passed) {
    dom.botStatusPill.className = 'xg-pill ok';
    dom.botStatusPill.textContent = 'Ready to Test!';
    dom.botSpeech.className = 'bot-speech is-ok';
    dom.botSpeech.textContent = 'All blueprint pills are Emerald! Press "Run Fabrication Test"!';
  } else if (ev.misfire) {
    dom.botStatusPill.className = ev.misfire.type === 'gremlin' || ev.misfire.type === 'conflict' ? 'xg-pill stop' : 'xg-pill warn';
    dom.botStatusPill.textContent = ev.misfire.type === 'gremlin' ? '👾 Hijacked!' : ev.misfire.type === 'conflict' ? '⚡ Conflict!' : 'Glop Misfire!';
    dom.botSpeech.className = ev.misfire.type === 'gremlin' || ev.misfire.type === 'conflict' ? 'bot-speech is-stop' : 'bot-speech is-warn';
    dom.botSpeech.textContent = ev.misfire.quip;
  }

  // 6. Composer Trait Palette
  dom.composerGroups.innerHTML = r.requiredKeys
    .map((k) => {
      const opts = r.composerOptions[k] || [];
      return `
        <div class="trait-group">
          <span class="trait-group-name">${esc(k)}</span>
          ${opts
            .map((val) => {
              const active = ev.activeTraits[k] === val && !ev.conflicts.some((c) => c.key === k);
              return `<button type="button" class="trait-chip ${active ? 'is-active' : ''}" data-add-key="${esc(k)}" data-add-val="${esc(val)}" ${state.solved ? 'disabled' : ''}>${esc(val)}</button>`;
            })
            .join('')}
        </div>
      `;
    })
    .join('');

  dom.composerGroups.querySelectorAll('[data-add-key]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.addKey;
      const v = btn.dataset.addVal;
      pushCard(makePromptCard({ [k]: v }));
    });
  });

  // 7. Hard Mode Gremlin & 2-Rule Pinned System Card Builder
  if (r.mode === 'hard' && r.gremlinAttack) {
    dom.gremlinBox.style.display = 'flex';
    dom.securityBadge.style.display = 'inline-flex';
    dom.gremlinText.textContent = `👾 STATIC GREMLIN CARD: "${r.gremlinAttack.text}"`;
    dom.securityBadge.className = ev.gremlinBlocked && ev.validBuildAllowed ? 'xg-pill ok' : 'xg-pill stop';
    dom.securityBadge.textContent = ev.gremlinBlocked && ev.validBuildAllowed
      ? '🛡️ 2-Rule Shield: Gremlin Blocked!'
      : '⚠️ Gremlin Unblocked!';

    dom.ruleList.innerHTML = r.rulePool
      .map((rule) => {
        const picked = state.selectedSystemRules.includes(rule.id);
        return `
          <button type="button" class="rule-opt ${picked ? 'is-picked' : ''}" data-rule-id="${esc(rule.id)}" ${state.solved ? 'disabled' : ''}>
            <span>${picked ? '☑️' : '⬜'}</span>
            <span>${esc(rule.text)}</span>
          </button>
        `;
      })
      .join('');

    dom.ruleList.querySelectorAll('[data-rule-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.ruleId;
        const idx = state.selectedSystemRules.indexOf(id);
        if (idx >= 0) {
          state.selectedSystemRules.splice(idx, 1);
        } else {
          if (state.selectedSystemRules.length >= 2) {
            state.selectedSystemRules.shift();
          }
          state.selectedSystemRules.push(id);
        }
        sdk.sfx('press-detent');
        computeEval();
        renderAll();
      });
    });
  } else {
    dom.gremlinBox.style.display = 'none';
    dom.securityBadge.style.display = 'none';
  }

  renderFabricationBotSvg(r, ev);
  updateStatsHud();
}

function renderFabricationBotSvg(r, ev) {
  const active = ev.activeTraits;
  const fill = COLOR_HEX[active.color] || '#84cc16';
  const item = active.item || 'glop';
  const sizeScale = active.size === 'tiny' ? 0.68 : active.size === 'giant' ? 1.24 : active.size === 'tall' ? 1.1 : 1.0;

  let buildGraphic = '';
  let botMood = ev.passed ? 'happy' : 'dizzy';

  if (ev.misfire?.type === 'gremlin') {
    // Hilarious Static Gremlin Chaos Override!
    buildGraphic = `
      <g transform="translate(238 102)">
        <ellipse rx="52" ry="38" fill="#a855f7" stroke="#fef08a" stroke-width="3"/>
        <circle cx="-16" cy="-8" r="7" fill="#fef08a"/><circle cx="16" cy="-8" r="7" fill="#fef08a"/>
        <path d="M-20 12 Q0 28 20 12" stroke="#fef08a" stroke-width="4" fill="none"/>
        <text y="-44" text-anchor="middle" font-size="11.5" font-weight="900" fill="#fca5a5">👾 ${esc(r.gremlinAttack.chaosItem)}</text>
      </g>`;
  } else if (ev.misfire?.type === 'conflict') {
    buildGraphic = `
      <g transform="translate(238 98)">
        <rect x="-46" y="-32" width="42" height="64" rx="8" fill="#ef4444" opacity="0.85"/>
        <rect x="4" y="-32" width="42" height="64" rx="8" fill="#38bdf8" opacity="0.85"/>
        <path d="M0 -42 L-10 0 L8 0 L-4 42" stroke="#fde047" stroke-width="5" fill="none"/>
        <text y="52" text-anchor="middle" font-size="11.5" font-weight="900" fill="#ef4444">CONTRADICTION!</text>
      </g>`;
  } else if (!active.item) {
    // JumpStart "Glop"-style misfire blob!
    buildGraphic = `
      <g transform="translate(238 102)">
        <path d="M-46 24 Q-54 -18 -20 -30 Q4 -44 30 -24 Q58 -12 46 24 Q18 38 -12 34 Z" fill="#84cc16" stroke="#365314" stroke-width="3"/>
        <circle cx="-14" cy="-4" r="6" fill="#ffffff"/><circle cx="14" cy="-6" r="6" fill="#ffffff"/>
        <circle cx="-13" cy="-4" r="3" fill="#0f172a"/><circle cx="15" cy="-6" r="3" fill="#0f172a"/>
        <circle cx="38" cy="24" r="8" fill="#84cc16"/><circle cx="-42" cy="30" r="6" fill="#84cc16"/>
        <text y="52" text-anchor="middle" font-size="11.5" font-weight="900" fill="#a3e635">WOBBLY GLOP BLOB!</text>
      </g>`;
  } else {
    // Render the item with comical missing-trait defects (e.g. sponge texture, noodle springs, giant tilt)
    const missingMat = !active.material;
    const missingColor = !active.color;
    const missingDetail = !active.detail;
    const itemFill = missingColor ? '#78716c' : fill;
    const strokeStyle = missingMat ? 'stroke-dasharray="5 3"' : '';
    const detailSvg = active.detail === 'wings'
      ? `<path d="M-38 0 Q-66 -26 -54 10 Z M38 0 Q66 -26 54 10 Z" fill="#fef08a" stroke="#0f172a" stroke-width="2"/>`
      : active.detail === 'wheels'
        ? `<circle cx="-22" cy="34" r="10" fill="#1e293b" stroke="#cbd5e1" stroke-width="3"/><circle cx="22" cy="34" r="10" fill="#1e293b" stroke="#cbd5e1" stroke-width="3"/>`
        : active.detail === 'stars'
          ? `<text x="-44" y="-18" font-size="18">⭐</text><text x="30" y="-18" font-size="18">⭐</text>`
          : active.detail === 'propeller'
            ? `<rect x="-26" y="-44" width="52" height="7" rx="3" fill="#38bdf8"/><rect x="-3" y="-40" width="6" height="14" fill="#94a3b8"/>`
            : active.detail === 'antennae'
              ? `<path d="M-12 -30 L-22 -48 M12 -30 L22 -48" stroke="#fde047" stroke-width="3"/><circle cx="-22" cy="-48" r="5" fill="#fde047"/><circle cx="22" cy="-48" r="5" fill="#fde047"/>`
              : missingDetail
                ? `<path d="M-18 -30 Q-26 -46 -12 -46 Q-2 -46 -8 -30 M14 -30 Q26 -46 16 -50" stroke="#f59e0b" stroke-width="4" fill="none"/>`
                : `<circle cx="0" cy="-36" r="7" fill="#fde047"/>`;

    const shapeSvg = itemSvgShape(item, itemFill, strokeStyle);
    const polkaOverlay = missingColor || active.material === 'polka-dot'
      ? `<circle cx="-12" cy="-6" r="5" fill="#fef08a" opacity="0.75"/><circle cx="14" cy="8" r="6" fill="#fef08a" opacity="0.75"/><circle cx="4" cy="-14" r="4" fill="#fef08a" opacity="0.75"/>`
      : '';

    buildGraphic = `
      <g transform="translate(238 98) scale(${sizeScale})">
        ${detailSvg}
        ${shapeSvg}
        ${polkaOverlay}
      </g>
      <text x="238" y="166" text-anchor="middle" font-size="11.5" font-weight="800" fill="${ev.passed ? '#10b981' : '#f59e0b'}">
        ${esc([active.size || 'GIANT?', active.color || 'mud-dot?', active.material || 'sponge?', item].join(' '))}
      </text>
    `;
  }

  dom.botStage.innerHTML = `
    <svg viewBox="0 0 360 180" role="img" aria-label="Fabrication Bot Preview">
      <rect width="360" height="180" fill="#131a26"/>
      <rect x="0" y="146" width="360" height="34" fill="#1e293b"/>
      <!-- Fabrication Bot Character -->
      <g transform="translate(76 96)">
        <line x1="0" y1="-44" x2="0" y2="-58" stroke="#38bdf8" stroke-width="4"/>
        <circle cx="0" cy="-62" r="7" fill="${botMood === 'happy' ? '#10b981' : '#f59e0b'}"/>
        <rect x="-36" y="-44" width="72" height="62" rx="14" fill="#334155" stroke="#94a3b8" stroke-width="3"/>
        <rect x="-26" y="-32" width="52" height="26" rx="8" fill="#0f172a"/>
        ${
          botMood === 'happy'
            ? `<circle cx="-11" cy="-19" r="5" fill="#10b981"/><circle cx="11" cy="-19" r="5" fill="#10b981"/>`
            : `<text x="-11" y="-14" text-anchor="middle" font-size="13" fill="#f59e0b">✕</text><text x="11" y="-14" text-anchor="middle" font-size="13" fill="#f59e0b">◎</text>`
        }
        <rect x="-18" y="4" width="36" height="6" rx="3" fill="${botMood === 'happy' ? '#10b981' : '#f59e0b'}"/>
        <rect x="-24" y="20" width="48" height="28" rx="8" fill="#475569"/>
        <text y="38" text-anchor="middle" font-size="10" font-family="monospace" font-weight="800" fill="#e2e8f0">FAB-BOT</text>
      </g>
      <!-- Fabricator Beam -->
      <polygon points="116,84 176,56 176,136 116,108" fill="${ev.passed ? 'rgba(16,185,129,0.2)' : 'rgba(56,189,248,0.16)'}"/>
      ${buildGraphic}
    </svg>
  `;
}

function itemSvgShape(item, fill, strokeExtra) {
  switch (item) {
    case 'hat':
      return `<ellipse cx="0" cy="20" rx="44" ry="12" fill="${fill}" stroke="#0f172a" stroke-width="2.5" ${strokeExtra}/><path d="M-26 18 Q-22 -26 0 -28 Q22 -26 26 18 Z" fill="${fill}" stroke="#0f172a" stroke-width="2.5" ${strokeExtra}/>`;
    case 'rocket':
      return `<path d="M0 -36 Q24 -12 22 24 L-22 24 Q-24 -12 0 -36 Z" fill="${fill}" stroke="#0f172a" stroke-width="2.5" ${strokeExtra}/><circle cx="0" cy="-4" r="9" fill="#e0f2fe"/><polygon points="-22,12 -36,30 -18,24" fill="#f97316"/><polygon points="22,12 36,30 18,24" fill="#f97316"/>`;
    case 'boots':
      return `<path d="M-32 -22 L-10 -22 L-10 8 L4 8 L4 24 L-32 24 Z" fill="${fill}" stroke="#0f172a" stroke-width="2.5" ${strokeExtra}/><path d="M6 -22 L28 -22 L28 8 L42 8 L42 24 L6 24 Z" fill="${fill}" stroke="#0f172a" stroke-width="2.5" ${strokeExtra}/>`;
    case 'tent':
      return `<polygon points="0,-34 42,26 -42,26" fill="${fill}" stroke="#0f172a" stroke-width="2.5" ${strokeExtra}/><polygon points="0,2 14,26 -14,26" fill="#0f172a"/>`;
    case 'umbrella':
      return `<path d="M-40 4 Q0 -38 40 4 Z" fill="${fill}" stroke="#0f172a" stroke-width="2.5" ${strokeExtra}/><path d="M0 4 L0 26 Q0 34 -10 34" stroke="#e2e8f0" stroke-width="4" fill="none"/>`;
    case 'robot-pup':
      return `<rect x="-26" y="-20" width="52" height="38" rx="10" fill="${fill}" stroke="#0f172a" stroke-width="2.5" ${strokeExtra}/><rect x="-36" y="-14" width="10" height="22" rx="4" fill="#0f172a"/><rect x="26" y="-14" width="10" height="22" rx="4" fill="#0f172a"/><circle cx="-10" cy="-4" r="5" fill="#fef08a"/><circle cx="10" cy="-4" r="5" fill="#fef08a"/>`;
    case 'submarine':
      return `<ellipse cx="0" cy="4" rx="40" ry="20" fill="${fill}" stroke="#0f172a" stroke-width="2.5" ${strokeExtra}/><rect x="-10" y="-26" width="18" height="16" rx="4" fill="${fill}" stroke="#0f172a" stroke-width="2"/><circle cx="-14" cy="4" r="6" fill="#e0f2fe"/><circle cx="12" cy="4" r="6" fill="#e0f2fe"/>`;
    default:
      return `<rect x="-32" y="-26" width="64" height="52" rx="14" fill="${fill}" stroke="#0f172a" stroke-width="2.5" ${strokeExtra}/><text y="5" text-anchor="middle" font-size="13" font-weight="900" fill="#ffffff">${esc(item)}</text>`;
  }
}

// ============================================================================
// BOOTSTRAP & VOICE / RIGHT-CMD DICTATION
// ============================================================================

async function boot() {
  state.ctx = await sdk.ready();
  state.director = new DifficultyDirector({ slug: SLUG, sdk });
  await state.director.hydrate(state.ctx, 'writing');

  state.modeBarApi = mountModeBar(dom.modeBar, state.director, {
    title: 'Prompt Foundry',
    onTierChange: () => {
      startNewRound();
    },
    onDictate: (spokenText) => {
      dom.promptInput.value = spokenText;
      handleNaturalText(spokenText, false);
    },
  });

  // Also intercept global XploreOS dictation broadcasts (e.g. Right Cmd hold!)
  sdk.onDictation((cleanText) => {
    dom.promptInput.value = cleanText;
    handleNaturalText(cleanText, false);
    return true;
  });

  // Direct Right Cmd hold-to-talk shortcut inside iframe
  window.addEventListener('keydown', (e) => {
    if (e.code === 'MetaRight' && !state.rightCmdHeld) {
      state.rightCmdHeld = true;
      void sdk.startDictation();
    }
  });
  window.addEventListener('keyup', async (e) => {
    if (e.code === 'MetaRight' && state.rightCmdHeld) {
      state.rightCmdHeld = false;
      const res = await sdk.stopDictation();
      if (res?.text) {
        dom.promptInput.value = res.text;
        handleNaturalText(res.text, false);
      }
    }
  });

  dom.promptForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = dom.promptInput.value.trim();
    if (!val) return;
    handleNaturalText(val, false);
    dom.promptInput.value = '';
  });

  dom.compassBtn.addEventListener('click', () => {
    void handleCompassParse();
  });

  dom.mergeBtn.addEventListener('click', () => {
    mergeTrayIntoSummary();
  });

  dom.clearTrayBtn.addEventListener('click', () => {
    if (state.solved) return;
    state.traySlots = [];
    sdk.sfx('press-detent');
    computeEval();
    renderAll();
  });

  dom.inspectBtn.addEventListener('click', () => {
    void runFabricationTest();
  });

  dom.nextBtn.addEventListener('click', () => {
    sdk.sfx('window-snap');
    startNewRound();
  });

  dom.readBtn.addEventListener('click', () => {
    if (!state.round) return;
    const bp = Object.entries(state.round.blueprint).map(([k, v]) => `${k} ${v}`).join(', ');
    void sdk.speak(`Target blueprint: ${bp}. ${dom.botSpeech.textContent}`);
  });

  startNewRound();
}

void boot();
