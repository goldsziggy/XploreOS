import { sdk } from '../_sdk/xploreos-sdk.js';
import { DifficultyDirector, mountModeBar } from '../_sdk/procedural-director.js';
import {
  COLS,
  GRID_SIZE,
  coordLabel,
  evalWitnessPredicate,
  generateRound,
  manhattanDist,
  parseCoord,
  verifyRound,
} from './generator.js';
import { mountTownCourier } from './town-courier.js';

const SLUG = 'dispatch-desk';
const MILESTONE_EVERY = 3;

const els = {
  topbar: document.getElementById('topbar'),
  sheetTitle: document.getElementById('sheetTitle'),
  readAloudBtn: document.getElementById('readAloudBtn'),
  hintBtn: document.getElementById('hintBtn'),
  leftBody: document.getElementById('leftBody'),
  colLabels: document.getElementById('colLabels'),
  rowLabels: document.getElementById('rowLabels'),
  mapSvg: document.getElementById('mapSvg'),
  mapGrid: document.getElementById('mapGrid'),
  mapFooter: document.getElementById('mapFooter'),
  feedbackBanner: document.getElementById('feedbackBanner'),
  checkBtn: document.getElementById('checkBtn'),
  nextBtn: document.getElementById('nextBtn'),
  modeToggle: document.getElementById('modeToggle'),
  modeHint: document.getElementById('modeHint'),
  classicSplit: document.getElementById('classicSplit'),
  classicFooter: document.getElementById('classicFooter'),
  courierView: document.getElementById('courierView'),
};

const state = {
  ctx: null,
  director: null,
  modeBar: null,
  round: null,
  gameMode: 'classic', // 'classic' | 'courier'
  courier: null,
  // Core state
  pickedGrammar: null,
  selectedCoord: null,
  // Medium state
  stripOrder: [0, 1, 2],
  routePath: [],
  // Hard state
  pickedEta: null,
  evidenceText: '',
  evidenceSaved: false,
  dictatingInline: false,
  // Shared progression
  roundSolved: false,
  hadMistake: false,
  hintsUsed: 0,
  roundStartMs: 0,
  solvedCount: 0,
  streak: 0,
  // Read-aloud amber word sweep
  speakToken: 0,
  sweepTimer: 0,
};

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function setFeedback(text, kind = '') {
  els.feedbackBanner.textContent = text;
  els.feedbackBanner.className = `xg-banner dd-feedback${kind ? ` ${kind}` : ''}`;
}

function updateStatsBar() {
  if (!state.modeBar) return;
  const coins = state.ctx?.coins ?? 0;
  state.modeBar.setStatHtml(
    `<span class="xg-pill warn">🔥 ${state.streak}</span><span class="xg-pill ok">🪙 ${coins}</span>`
  );
}

function stopReadSweep() {
  state.speakToken += 1;
  if (state.sweepTimer) {
    window.clearInterval(state.sweepTimer);
    state.sweepTimer = 0;
  }
  document.querySelectorAll('.dd-word.is-spoken').forEach((el) => el.classList.remove('is-spoken'));
  els.readAloudBtn.textContent = '🔊 Read Aloud';
}

function tokenizeWordsHtml(text, highlightWord = '', startIndex = 0) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const cleanTarget = String(highlightWord || '').toLowerCase();
  let idx = startIndex;
  const html = words
    .map((raw) => {
      const stripped = raw.replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g, '').toLowerCase();
      const isTarget = cleanTarget && stripped === cleanTarget;
      const wIdx = idx;
      idx += 1;
      return `<span class="dd-word${isTarget ? ' is-target-word' : ''}" data-word-idx="${wIdx}">${esc(raw)}</span>`;
    })
    .join(' ');
  return { html, nextIndex: idx };
}

async function readAloudWithSweep(text) {
  stopReadSweep();
  const token = state.speakToken;
  const wordEls = [...els.leftBody.querySelectorAll('.dd-word')];
  els.readAloudBtn.textContent = '🔊 Reading...';

  if (wordEls.length > 0) {
    let cursor = 0;
    const msPerWord = Math.max(220, Math.min(420, Math.round((text.length * 56) / Math.max(1, wordEls.length))));
    const mark = (i) => {
      wordEls.forEach((el, k) => el.classList.toggle('is-spoken', k === i));
    };
    mark(0);
    state.sweepTimer = window.setInterval(() => {
      if (token !== state.speakToken) return;
      cursor += 1;
      if (cursor < wordEls.length) {
        mark(cursor);
      } else {
        window.clearInterval(state.sweepTimer);
        state.sweepTimer = 0;
      }
    }, msPerWord);
  }

  await sdk.speak(text);
  if (token === state.speakToken) {
    stopReadSweep();
  }
}

function appendEvidenceText(raw) {
  const clean = String(raw || '').trim();
  if (!clean) return;
  const sep = state.evidenceText && !/\s$/.test(state.evidenceText) ? ' ' : '';
  state.evidenceText = `${state.evidenceText}${sep}${clean}`;
  const ta = document.getElementById('evidenceLogInput');
  if (ta) {
    ta.value = state.evidenceText;
    ta.focus();
  }
  setFeedback(`🎤 Added dictated note to Field Evidence Log!`, 'ok');
}

function renderLeftPanel() {
  const round = state.round;
  if (!round) return;
  els.sheetTitle.textContent = `📄 ${round.title}`;

  if (round.tier === 'core') {
    const { html } = tokenizeWordsHtml(round.passage, round.grammar.word, 0);
    const keycaps = [
      { id: 'noun', title: 'Noun', sub: 'Person · Place · Thing' },
      { id: 'verb', title: 'Verb', sub: 'Action Word' },
      { id: 'adjective', title: 'Adjective', sub: 'Describing Word' },
    ]
      .map((k) => {
        const picked = state.pickedGrammar === k.id;
        const solvedOk = state.roundSolved && k.id === round.grammar.pos;
        return `
          <button type="button" class="dd-keycap${picked ? ' is-picked' : ''}${solvedOk ? ' is-correct' : ''}" data-grammar="${k.id}" ${state.roundSolved ? 'disabled' : ''}>
            <span>${k.title}</span>
            <small>${k.sub}</small>
          </button>
        `;
      })
      .join('');

    els.leftBody.innerHTML = `
      <article class="xg-paper dd-paper" aria-label="Dispatch Message">
        <div class="dd-paper-header">
          <span>Dispatch #${state.director.roundNumber}</span>
          <span>Core Signal Sheet</span>
        </div>
        <div>${html}</div>
      </article>
      <div style="display:flex;flex-direction:column;gap:6px;">
        <div style="display:flex;align-items:center;justify-content:space-between;font-size:13.5px;font-weight:800;">
          <span>1. Patch Signal Word: <span class="xg-pill warn">"${esc(round.grammar.word)}"</span></span>
          <span class="xg-pill ${state.pickedGrammar ? 'ok' : ''}">${state.pickedGrammar ? `Picked: ${state.pickedGrammar}` : 'Pick keycap'}</span>
        </div>
        <div class="dd-keycap-row">${keycaps}</div>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;padding:8px 10px;border-radius:10px;background:var(--xg-surface-2);border:1px solid var(--xg-border);font-size:13.5px;font-weight:700;">
        <span>2. Pin Target Coordinate on Map</span>
        <span class="xg-pill ${state.selectedCoord ? 'ok' : ''}">${state.selectedCoord ? `Pinned: ${state.selectedCoord}` : 'Click a square'}</span>
      </div>
    `;
    return;
  }

  if (round.tier === 'medium') {
    const { html } = tokenizeWordsHtml(round.passage, '', 0);
    const seqOk =
      state.stripOrder[0] === 0 && state.stripOrder[1] === 1 && state.stripOrder[2] === 2;
    const stripsHtml = state.stripOrder
      .map((stripId, posIdx) => {
        const strip = round.sequence.strips.find((s) => s.id === stripId);
        return `
          <div class="dd-strip${state.roundSolved && seqOk ? ' is-ordered-ok' : ''}" draggable="${!state.roundSolved}" data-strip-pos="${posIdx}">
            <span class="dd-strip-num">${posIdx + 1}</span>
            <span class="dd-strip-text">${esc(strip?.label || '')}</span>
            <div class="dd-strip-arrows">
              <button type="button" class="dd-arrow-btn" data-move-strip="${posIdx}" data-delta="-1" ${posIdx === 0 || state.roundSolved ? 'disabled' : ''} aria-label="Move up">↑</button>
              <button type="button" class="dd-arrow-btn" data-move-strip="${posIdx}" data-delta="1" ${posIdx === 2 || state.roundSolved ? 'disabled' : ''} aria-label="Move down">↓</button>
            </div>
          </div>
        `;
      })
      .join('');

    els.leftBody.innerHTML = `
      <article class="xg-paper dd-paper" aria-label="Field Mystery">
        <div class="dd-paper-header">
          <span>Field Mystery #${state.director.roundNumber}</span>
          <span>${round.wordCount} words</span>
        </div>
        <div>${html}</div>
      </article>
      <div style="display:flex;flex-direction:column;gap:6px;">
        <div style="display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:800;">
          <span>1. Order the 3 Story Events (1 → 2 → 3)</span>
          <span class="xg-pill">Use ↑ ↓ or drag</span>
        </div>
        <div class="dd-seq-list" id="seqList">${stripsHtml}</div>
      </div>
    `;
    return;
  }

  // Extended Hard: Dual-Witness cards + Distance/ETA key + Dictation Evidence Log
  const tokA = tokenizeWordsHtml(round.witnessCards[0].report, '', 0);
  const tokB = tokenizeWordsHtml(round.witnessCards[1].report, '', tokA.nextIndex);
  const etaBtns = round.eta.choices
    .map(
      (choice) => `
        <button type="button" class="dd-eta-btn${state.pickedEta === choice ? ' is-picked' : ''}" data-eta="${esc(choice)}" ${state.roundSolved ? 'disabled' : ''}>
          ${esc(choice)}
        </button>
      `
    )
    .join('');

  els.leftBody.innerHTML = `
    <div class="dd-witness-grid">
      <article class="xg-paper dd-paper dd-witness-card" aria-label="Witness A">
        <div class="dd-paper-header">
          <span>Witness A</span>
          <span>${esc(round.witnessCards[0].witness)}</span>
        </div>
        <div>${tokA.html}</div>
      </article>
      <article class="xg-paper dd-paper dd-witness-card" aria-label="Witness B">
        <div class="dd-paper-header">
          <span>Witness B</span>
          <span>${esc(round.witnessCards[1].witness)}</span>
        </div>
        <div>${tokB.html}</div>
      </article>
    </div>

    <div class="dd-eta-box">
      <div class="dd-eta-head">
        <span>⏱️ Map Key: 1 square = ${round.eta.minutesPerSquare} min</span>
        <span class="xg-pill warn">Depart ${esc(round.originLandmark.name)} (${round.originCoord}) @ ${esc(round.eta.departLabel)}</span>
      </div>
      <div style="font-size:12.5px;color:var(--xg-muted);font-weight:700;">
        Pin the cross-checked landmark on the map, count grid squares from ${esc(round.originLandmark.name)}, and select the exact ETA:
      </div>
      <div class="dd-eta-choices">${etaBtns}</div>
    </div>

    <div class="dd-evidence-box">
      <div class="dd-evidence-bar">
        <span>📝 Field Evidence Log (Type or Hold Right ⌘)</span>
        <div style="display:flex;gap:5px;">
          <button type="button" class="xg-btn xg-btn-sm${state.dictatingInline ? ' is-listening xg-dictate-btn' : ''}" id="inlineDictateBtn">
            ${state.dictatingInline ? '● Listening...' : '🎤 Dictate'}
          </button>
          <button type="button" class="xg-btn xg-btn-sm xg-btn-ok" id="saveStoryBtn">
            ${state.evidenceSaved ? '✓ Saved!' : '💾 Save to My Stories'}
          </button>
        </div>
      </div>
      <textarea id="evidenceLogInput" class="xg-textarea dd-evidence-input" placeholder="Record how Witness A and Witness B pinpointed the landmark...">${esc(state.evidenceText)}</textarea>
    </div>
  `;
}

function renderMap() {
  const round = state.round;
  if (!round) return;

  els.colLabels.innerHTML = COLS.map((c) => `<span>${c}</span>`).join('');
  els.rowLabels.innerHTML = Array.from({ length: GRID_SIZE }, (_, i) => `<span>${i + 1}</span>`).join('');

  const byCoord = new Map(round.map.landmarks.map((lm) => [lm.coord, lm]));
  const startCoord = round.tier === 'medium' ? round.route.startCoord : round.tier === 'hard' ? round.originCoord : null;
  const routeSet = new Set(round.tier === 'medium' ? state.routePath : []);

  const cellsHtml = [];
  for (let r = 0; r < GRID_SIZE; r += 1) {
    for (let c = 0; c < GRID_SIZE; c += 1) {
      const coord = coordLabel(c, r);
      const lm = byCoord.get(coord);
      const isStart = coord === startCoord;
      const isRoute = routeSet.has(coord);
      const isSelected =
        (round.tier === 'core' || round.tier === 'hard') && state.selectedCoord === coord;
      const isSolvedCell =
        state.roundSolved &&
        ((round.tier === 'core' && coord === round.targetCoord) ||
          (round.tier === 'hard' && coord === round.targetCoord) ||
          (round.tier === 'medium' && coord === round.route.endCoord));

      const cls = [
        'dd-cell',
        isStart ? 'is-start' : '',
        isRoute ? 'is-in-route' : '',
        isSelected ? 'is-selected' : '',
        isSolvedCell ? 'is-solved' : '',
      ]
        .filter(Boolean)
        .join(' ');

      let badge = '';
      if (round.tier === 'medium' && isStart) badge = '<span class="dd-pin-badge">START</span>';
      else if (round.tier === 'hard' && isStart) badge = '<span class="dd-pin-badge">DEPART</span>';
      else if (round.tier === 'medium' && isRoute) {
        const stepNum = state.routePath.indexOf(coord);
        if (stepNum > 0) badge = `<span class="dd-pin-badge" style="background:var(--xg-accent);color:var(--xg-accent-ink)">${stepNum}</span>`;
      } else if (isSelected) {
        badge = '<span class="dd-pin-badge" style="background:var(--xg-warn);color:#0f172a">PIN</span>';
      }

      cellsHtml.push(`
        <button type="button" class="${cls}" data-coord="${coord}" aria-label="${coord}${lm ? ` ${lm.name}` : ''}">
          <span class="dd-cell-coord">${coord}</span>
          ${lm ? `<span class="dd-lm-glyph">${lm.glyph}</span><span class="dd-lm-name">${esc(lm.short)}</span>` : ''}
          ${badge}
        </button>
      `);
    }
  }
  els.mapGrid.innerHTML = cellsHtml.join('');

  // Render SVG layer: procedural creek + animated route line
  const creekPts = (round.map.creek || [])
    .map(([x, y]) => `${(x * 100).toFixed(1)},${(y * 100).toFixed(1)}`)
    .join(' ');

  let routeSvg = '';
  if (round.tier === 'medium' && state.routePath.length >= 2) {
    const pts = state.routePath
      .map((cl) => {
        const p = parseCoord(cl);
        return `${p.col * 100 + 50},${p.row * 100 + 50}`;
      })
      .join(' ');
    routeSvg = `
      <polyline points="${pts}" fill="none" stroke="rgba(56,189,248,0.28)" stroke-width="14" stroke-linecap="round" stroke-linejoin="round" />
      <polyline class="dd-route-line" points="${pts}" fill="none" stroke="#38bdf8" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" />
    `;
  } else if (round.tier === 'hard' && state.selectedCoord) {
    const a = parseCoord(round.originCoord);
    const b = parseCoord(state.selectedCoord);
    if (a && b) {
      // L-shaped Manhattan trail guide from Origin to selected intersection
      const x1 = a.col * 100 + 50;
      const y1 = a.row * 100 + 50;
      const x2 = b.col * 100 + 50;
      const y2 = b.row * 100 + 50;
      routeSvg = `
        <polyline class="dd-route-line" points="${x1},${y1} ${x2},${y1} ${x2},${y2}" fill="none" stroke="#f59e0b" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" />
      `;
    }
  }

  els.mapSvg.innerHTML = `
    <polyline points="${creekPts}" fill="none" stroke="rgba(56, 189, 248, 0.22)" stroke-width="18" stroke-linecap="round" stroke-linejoin="round" />
    ${routeSvg}
  `;

  // Map Footer Controls
  if (round.tier === 'medium') {
    const headCoord = state.routePath[state.routePath.length - 1] || round.route.startCoord;
    els.mapFooter.innerHTML = `
      <div class="dd-dir-pad" aria-label="Cardinal step controls">
        <button type="button" class="xg-btn xg-btn-sm" data-step-dir="N" ${state.roundSolved ? 'disabled' : ''}>⬆ N</button>
        <button type="button" class="xg-btn xg-btn-sm" data-step-dir="S" ${state.roundSolved ? 'disabled' : ''}>⬇ S</button>
        <button type="button" class="xg-btn xg-btn-sm" data-step-dir="W" ${state.roundSolved ? 'disabled' : ''}>⬅ W</button>
        <button type="button" class="xg-btn xg-btn-sm" data-step-dir="E" ${state.roundSolved ? 'disabled' : ''}>➡ E</button>
      </div>
      <div style="display:flex;align-items:center;gap:6px;">
        <span class="xg-pill">${state.routePath.length - 1} steps • at ${headCoord}</span>
        <button type="button" class="xg-btn xg-btn-sm" id="undoStepBtn" ${state.routePath.length <= 1 || state.roundSolved ? 'disabled' : ''}>↶ Undo</button>
        <button type="button" class="xg-btn xg-btn-sm" id="resetRouteBtn" ${state.routePath.length <= 1 || state.roundSolved ? 'disabled' : ''}>Reset</button>
      </div>
    `;
  } else if (round.tier === 'hard') {
    const selLm = state.selectedCoord ? byCoord.get(state.selectedCoord) : null;
    const dist =
      state.selectedCoord && parseCoord(state.selectedCoord)
        ? manhattanDist(parseCoord(round.originCoord), parseCoord(state.selectedCoord))
        : null;
    els.mapFooter.innerHTML = `
      <span class="xg-pill">${selLm ? `Pinned: ${selLm.name} (${selLm.coord})` : 'Tap the unique cross-checked landmark'}</span>
      <span class="xg-pill ${dist !== null ? 'warn' : ''}">${dist !== null ? `Trail: ${dist} squares from ${round.originCoord}` : '1 square = 10 min'}</span>
    `;
  } else {
    const selLm = state.selectedCoord ? byCoord.get(state.selectedCoord) : null;
    els.mapFooter.innerHTML = `
      <span class="xg-pill">${selLm ? `Selected: ${selLm.name} (${selLm.coord})` : state.selectedCoord ? `Selected: ${state.selectedCoord}` : 'Tap the landmark square from the dispatch'}</span>
      <span class="xg-pill">6 landmarks placed</span>
    `;
  }
}

function renderAll() {
  renderLeftPanel();
  renderMap();
  els.checkBtn.style.display = state.roundSolved ? 'none' : '';
  els.nextBtn.style.display = state.roundSolved ? '' : 'none';
  updateStatsBar();
}

function stepRoute(dir) {
  if (state.roundSolved || state.round?.tier !== 'medium') return;
  const deltas = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
  const [dc, dr] = deltas[dir] || [0, 0];
  const cur = parseCoord(state.routePath[state.routePath.length - 1]);
  if (!cur) return;
  const nc = cur.col + dc;
  const nr = cur.row + dr;
  if (nc < 0 || nc >= GRID_SIZE || nr < 0 || nr >= GRID_SIZE) {
    sdk.sfx('lock-rattle');
    return;
  }
  const nextCoord = coordLabel(nc, nr);
  // Stepping back onto the immediately preceding square acts as undo!
  if (state.routePath.length >= 2 && state.routePath[state.routePath.length - 2] === nextCoord) {
    state.routePath.pop();
    sdk.sfx('press-detent');
    renderMap();
    return;
  }
  if (state.routePath.includes(nextCoord)) {
    sdk.sfx('lock-rattle');
    setFeedback('Trail already crossed that square — try another direction or Undo!', 'warn');
    return;
  }
  state.routePath.push(nextCoord);
  sdk.sfx('window-snap');
  renderMap();
}

function loadNextRound(speakNow = true) {
  stopReadSweep();
  state.round = state.director.nextRound(generateRound, verifyRound);
  state.pickedGrammar = null;
  state.selectedCoord = null;
  state.stripOrder = state.round.tier === 'medium' ? [...state.round.sequence.scrambledOrder] : [0, 1, 2];
  state.routePath = state.round.tier === 'medium' ? [state.round.route.startCoord] : [];
  state.pickedEta = null;
  state.evidenceText = '';
  state.evidenceSaved = false;
  state.dictatingInline = false;
  state.roundSolved = false;
  state.hadMistake = false;
  state.hintsUsed = 0;
  state.roundStartMs = Date.now();

  if (state.round.tier === 'core') {
    setFeedback('Patch the glowing signal word (Noun / Verb / Adjective), then click the landmark on the map!');
  } else if (state.round.tier === 'medium') {
    setFeedback('Put the 3 story events in order (1 → 2 → 3), then plot the N/S/E/W route on the map!');
  } else {
    setFeedback('Cross-check Witness A & Witness B, pin the intersection landmark, compute the ETA, and log your evidence!');
  }

  renderAll();
  if (speakNow && state.ctx?.readAloud) {
    void readAloudWithSweep(state.round.spokenPrompt);
  }
}

async function handleCheck() {
  if (state.roundSolved || !state.round) return;
  const round = state.round;
  let solved = false;
  let feedback = '';

  if (round.tier === 'core') {
    const gramOk = state.pickedGrammar === round.grammar.pos;
    const coordOk = state.selectedCoord === round.targetCoord;
    if (gramOk && coordOk) {
      solved = true;
      feedback = `Signal patched! "${round.grammar.word}" is a ${round.grammar.pos}, and ${round.targetLandmark.name} is at ${round.targetCoord}!`;
    } else {
      const msgs = [];
      if (!gramOk) {
        msgs.push(
          state.pickedGrammar
            ? `"${round.grammar.word}" is not a ${state.pickedGrammar} — re-read the sentence carefully!`
            : `Pick Noun, Verb, or Adjective for "${round.grammar.word}".`
        );
      } else {
        msgs.push(`Word patch is right!`);
      }
      if (!coordOk) {
        msgs.push(`Look for ${round.targetLandmark.name} on the A1–F6 grid.`);
      } else {
        msgs.push(`Map coordinate ${round.targetCoord} is spot on!`);
      }
      feedback = msgs.join(' ');
    }
  } else if (round.tier === 'medium') {
    const seqOk = state.stripOrder[0] === 0 && state.stripOrder[1] === 1 && state.stripOrder[2] === 2;
    const routeOk = state.routePath.join(',') === round.route.expectedPath.join(',');
    if (seqOk && routeOk) {
      solved = true;
      feedback = `Dispatch routed! Events sequenced 1 → 2 → 3 and trail plotted cleanly to ${round.route.endLandmark.name} (${round.route.endCoord})!`;
    } else {
      const msgs = [];
      if (!seqOk) msgs.push('Check the 3 event strips — trace First, Next, and Finally in the story.');
      else msgs.push('Event sequence is spot on!');
      if (!routeOk) {
        const leg1 = round.route.legs[0];
        const leg2 = round.route.legs[1];
        msgs.push(
          `Route should go ${leg1.steps} ${leg1.dirWord} to ${round.route.midLandmark.name}, then ${leg2.steps} ${leg2.dirWord} to ${round.route.endLandmark.name}.`
        );
      } else {
        msgs.push('Map route is exact!');
      }
      feedback = msgs.join(' ');
    }
  } else if (round.tier === 'hard') {
    const coordOk = state.selectedCoord === round.targetCoord;
    const etaOk = state.pickedEta === round.eta.correctEta;
    if (coordOk && etaOk) {
      solved = true;
      feedback = `Case cracked! Both witnesses cross at ${round.targetLandmark.name} (${round.targetCoord}) — ${round.eta.distanceSquares} squares = ${round.eta.travelMinutes} min, ETA ${round.eta.correctEta}!`;
    } else {
      const msgs = [];
      if (!coordOk) {
        msgs.push('Pin the ONE landmark that matches BOTH Witness A and Witness B.');
      } else {
        msgs.push(`Intersection ${round.targetLandmark.name} (${round.targetCoord}) is exact!`);
      }
      if (!etaOk) {
        msgs.push(
          state.pickedEta
            ? `Check the clock! ${round.eta.distanceSquares} squares × 10 min = ${round.eta.travelMinutes} min after ${round.eta.departLabel}.`
            : `Select the arrival ETA after adding 10 min per square to ${round.eta.departLabel}.`
        );
      } else {
        msgs.push(`ETA ${round.eta.correctEta} is right!`);
      }
      feedback = msgs.join(' ');
    }
  }

  if (solved) {
    state.roundSolved = true;
    const firstTry = !state.hadMistake;
    state.director.recordOutcome(firstTry);
    state.solvedCount += 1;
    state.streak = firstTry ? state.streak + 1 : 1;
    sdk.sfx('coin-chime');

    const attempt = {
      skillId: `reading.dispatch.${round.tier}`,
      itemId: round.signature,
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

    if (state.solvedCount % MILESTONE_EVERY === 0) {
      await sdk.completeMilestone(SLUG, 15, `Chief Dispatcher ${state.solvedCount}-Case Streak!`);
      state.ctx.coins = (state.ctx.coins ?? 0) + 15;
      feedback = `★ DISPATCH MILESTONE! +15 Coins added! ${feedback}`;
    }

    setFeedback(feedback, 'ok');
    renderAll();
    void sdk.speak(
      state.solvedCount % MILESTONE_EVERY === 0
        ? 'Chief Dispatcher milestone! Fifteen coins earned!'
        : 'Dispatch verified! Great detective work!'
    );
    return;
  }

  state.hadMistake = true;
  state.streak = 0;
  sdk.sfx('lock-rattle');
  state.director.recordOutcome(false);
  setFeedback(feedback, 'warn');
  updateStatsBar();
}

function handleHint() {
  if (!state.round || state.roundSolved) return;
  state.hintsUsed += 1;
  sdk.sfx('press-detent');
  const round = state.round;
  if (round.tier === 'core') {
    if (state.pickedGrammar !== round.grammar.pos) {
      const tip =
        round.grammar.pos === 'noun'
          ? 'names a thing you can hold or see'
          : round.grammar.pos === 'verb'
            ? 'tells what the scout DID (an action)'
            : 'describes how something looks or feels';
      setFeedback(`💡 Hint: "${round.grammar.word}" ${tip}!`, 'warn');
    } else {
      setFeedback(`💡 Map Hint: Look in Column ${round.targetCoord[0]} for ${round.targetLandmark.name}!`, 'warn');
    }
  } else if (round.tier === 'medium') {
    const leg1 = round.route.legs[0];
    setFeedback(
      `💡 Hint: Start at ${round.route.startLandmark.name} (${round.route.startCoord}), then go ${leg1.steps} square${leg1.steps > 1 ? 's' : ''} ${leg1.dirWord} to ${round.route.midLandmark.name} (${round.route.midCoord}).`,
      'warn'
    );
  } else {
    const byId = new Map(round.map.landmarks.map((lm) => [lm.id, lm]));
    const hitsA = round.map.landmarks.filter((lm) => evalWitnessPredicate(round.witnessCards[0].predicate, lm, byId));
    setFeedback(
      `💡 Clue Check: Witness A fits ${hitsA.map((l) => `${l.name} (${l.coord})`).join(', ')}. Now check which ONE also fits Witness B!`,
      'warn'
    );
  }
}

async function handleSaveStory() {
  const round = state.round;
  if (!round || round.tier !== 'hard') return;
  const note = state.evidenceText.trim() || `Cross-checked Witness A & B to locate ${state.selectedCoord || 'the mystery landmark'}.`;
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `dispatch-report-${stamp}-${state.director.roundNumber}.txt`;
  const content = [
    `SIGNAL & DISPATCH DESK — FIELD EVIDENCE REPORT`,
    `Date: ${stamp}`,
    `Origin: ${round.originLandmark.name} (${round.originCoord}) at ${round.eta.departLabel}`,
    `Witness A: ${round.witnessCards[0].report}`,
    `Witness B: ${round.witnessCards[1].report}`,
    `Pinned Landmark: ${state.selectedCoord || '(in progress)'}`,
    `Calculated ETA: ${state.pickedEta || '(in progress)'}`,
    ``,
    `My Field Evidence Notes:`,
    note,
  ].join('\n');

  sdk.sfx('window-snap');
  const res = await sdk.exportDeskFile({ folder: 'My Stories', filename, content });
  if (res?.ok) {
    state.evidenceSaved = true;
    setFeedback(`💾 Saved "${res.savedName || filename}" to Desk / My Stories!`, 'ok');
    renderLeftPanel();
  } else {
    setFeedback('Could not export evidence log right now.', 'warn');
  }
}

// Left panel interactions
let dragFromPos = null;
els.leftBody.addEventListener('click', async (e) => {
  const gramBtn = e.target.closest('[data-grammar]');
  if (gramBtn && !gramBtn.disabled) {
    state.pickedGrammar = gramBtn.dataset.grammar;
    sdk.sfx('press-detent');
    renderLeftPanel();
    return;
  }

  const moveBtn = e.target.closest('[data-move-strip]');
  if (moveBtn && !moveBtn.disabled) {
    const pos = Number(moveBtn.dataset.moveStrip);
    const delta = Number(moveBtn.dataset.delta);
    const next = pos + delta;
    if (next >= 0 && next < state.stripOrder.length) {
      [state.stripOrder[pos], state.stripOrder[next]] = [state.stripOrder[next], state.stripOrder[pos]];
      sdk.sfx('window-snap');
      renderLeftPanel();
    }
    return;
  }

  const etaBtn = e.target.closest('[data-eta]');
  if (etaBtn && !etaBtn.disabled) {
    state.pickedEta = etaBtn.dataset.eta;
    sdk.sfx('press-detent');
    renderLeftPanel();
    return;
  }

  if (e.target.closest('#saveStoryBtn')) {
    await handleSaveStory();
    return;
  }

  if (e.target.closest('#inlineDictateBtn')) {
    if (!state.dictatingInline) {
      state.dictatingInline = true;
      sdk.sfx('dictation-start');
      renderLeftPanel();
      const started = await sdk.startDictation();
      if (!started?.ok) {
        state.dictatingInline = false;
        renderLeftPanel();
        setFeedback('Offline dictation active inside XploreOS shell (or type directly into your Evidence Log!).', 'warn');
      }
    } else {
      state.dictatingInline = false;
      sdk.sfx('dictation-stop');
      const res = await sdk.stopDictation();
      if (res?.text) appendEvidenceText(res.text);
      renderLeftPanel();
    }
  }
});

els.leftBody.addEventListener('input', (e) => {
  if (e.target?.id === 'evidenceLogInput') {
    state.evidenceText = e.target.value;
    state.evidenceSaved = false;
  }
});

els.leftBody.addEventListener('dragstart', (e) => {
  const strip = e.target.closest('[data-strip-pos]');
  if (!strip) return;
  dragFromPos = Number(strip.dataset.stripPos);
  e.dataTransfer.effectAllowed = 'move';
});

els.leftBody.addEventListener('dragover', (e) => {
  if (e.target.closest('[data-strip-pos]')) {
    e.preventDefault();
  }
});

els.leftBody.addEventListener('drop', (e) => {
  const strip = e.target.closest('[data-strip-pos]');
  if (!strip || dragFromPos === null || state.roundSolved) return;
  e.preventDefault();
  const toPos = Number(strip.dataset.stripPos);
  if (toPos !== dragFromPos) {
    const [moved] = state.stripOrder.splice(dragFromPos, 1);
    state.stripOrder.splice(toPos, 0, moved);
    sdk.sfx('window-snap');
    renderLeftPanel();
  }
  dragFromPos = null;
});

// Map interactions
els.mapGrid.addEventListener('click', (e) => {
  const cell = e.target.closest('[data-coord]');
  if (!cell || state.roundSolved || !state.round) return;
  const coord = cell.dataset.coord;

  if (state.round.tier === 'core' || state.round.tier === 'hard') {
    state.selectedCoord = coord;
    sdk.sfx('window-snap');
    renderAll();
    return;
  }

  // Medium: clicking an orthogonally adjacent square extends (or steps back along) the route!
  const head = parseCoord(state.routePath[state.routePath.length - 1]);
  const target = parseCoord(coord);
  if (!head || !target) return;
  const dc = target.col - head.col;
  const dr = target.row - head.row;
  if (Math.abs(dc) + Math.abs(dr) === 1) {
    const dir = dc === 1 ? 'E' : dc === -1 ? 'W' : dr === 1 ? 'S' : 'N';
    stepRoute(dir);
  } else {
    sdk.sfx('lock-rattle');
    setFeedback('Tap a neighboring N/S/E/W square (or use the compass buttons below the map) to extend the trail!', 'warn');
  }
});

els.mapFooter.addEventListener('click', (e) => {
  const stepBtn = e.target.closest('[data-step-dir]');
  if (stepBtn && !stepBtn.disabled) {
    stepRoute(stepBtn.dataset.stepDir);
    return;
  }
  if (e.target.closest('#undoStepBtn') && state.routePath.length > 1 && !state.roundSolved) {
    state.routePath.pop();
    sdk.sfx('press-detent');
    renderMap();
    return;
  }
  if (e.target.closest('#resetRouteBtn') && state.routePath.length > 1 && !state.roundSolved) {
    state.routePath = [state.round.route.startCoord];
    sdk.sfx('press-detent');
    renderMap();
  }
});

els.readAloudBtn.addEventListener('click', () => {
  if (!state.round) return;
  sdk.sfx('press-detent');
  void readAloudWithSweep(state.round.spokenPrompt);
});

els.hintBtn.addEventListener('click', handleHint);
els.checkBtn.addEventListener('click', () => void handleCheck());
els.nextBtn.addEventListener('click', () => {
  sdk.sfx('press-detent');
  loadNextRound();
});

window.addEventListener('keydown', (e) => {
  if (state.gameMode !== 'classic') return;
  if (document.activeElement?.tagName === 'TEXTAREA' || document.activeElement?.tagName === 'INPUT') {
    return;
  }
  if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.altKey) {
    if (document.activeElement?.tagName === 'BUTTON') return;
    e.preventDefault();
    if (state.roundSolved) {
      sdk.sfx('press-detent');
      loadNextRound();
    } else {
      void handleCheck();
    }
  } else if (state.round?.tier === 'medium' && !state.roundSolved) {
    if (e.key === 'ArrowUp') { e.preventDefault(); stepRoute('N'); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); stepRoute('S'); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); stepRoute('W'); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); stepRoute('E'); }
  }
});

function classicState() {
  return {
    appSlug: SLUG,
    mode: 'classic',
    tier: state.round?.tier ?? state.director?.tier ?? 'core',
    roundSolved: state.roundSolved,
    selectedCoord: state.selectedCoord,
    solvedCount: state.solvedCount,
    streak: state.streak,
  };
}

function getMcp() {
  return window.XploreOS?.mcp ?? sdk.mcp ?? null;
}

async function setGameMode(next, { persist = true } = {}) {
  const mode = next === 'courier' ? 'courier' : 'classic';
  if (mode === state.gameMode && (mode === 'classic' || state.courier?.active)) return;
  state.gameMode = mode;
  els.modeToggle.querySelectorAll('[data-mode]').forEach((btn) => {
    const on = btn.dataset.mode === mode;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  els.classicSplit.hidden = mode !== 'classic';
  els.classicFooter.hidden = mode !== 'classic';
  els.courierView.hidden = mode !== 'courier';
  if (mode === 'courier') {
    stopReadSweep();
    els.modeHint.textContent = 'Scan the 6×6 town board and tap every object on your delivery card!';
    await state.courier.activate();
  } else {
    state.courier?.deactivate();
    els.modeHint.textContent = 'Read the field dispatch and plot your answer on the A1–F6 map!';
    if (state.round && state.director && state.round.tier !== state.director.tier) {
      loadNextRound();
    }
    try {
      getMcp()?.pushState?.(classicState());
    } catch {
      // standalone preview
    }
  }
  if (persist) void sdk.save?.('game-mode', mode)?.catch?.(() => {});
}

els.modeToggle.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-mode]');
  if (!btn || btn.dataset.mode === state.gameMode) return;
  sdk.sfx('window-snap');
  void setGameMode(btn.dataset.mode);
});

async function boot() {
  state.ctx = await sdk.ready();
  state.director = new DifficultyDirector({ slug: SLUG, sdk });
  await state.director.hydrate(state.ctx, 'reading');

  state.courier = mountTownCourier({
    sdk,
    rootEl: els.courierView,
    getTier: () => state.director.tier,
    getCtx: () => state.ctx,
    onCoinsChanged: () => updateStatsBar(),
  });

  state.modeBar = mountModeBar(els.topbar, state.director, {
    title: 'Signal & Dispatch Desk',
    onTierChange: () => {
      if (state.gameMode === 'courier') void state.courier.onTierChange();
      else loadNextRound();
    },
    onDictate: (text) => {
      if (state.gameMode === 'classic') appendEvidenceText(text);
    },
  });

  sdk.onDictation((text) => {
    if (state.gameMode === 'classic' && state.round?.tier === 'hard') {
      appendEvidenceText(text);
      return true;
    }
    return false;
  });

  sdk.onThemeChange(() => {
    if (state.gameMode === 'classic') renderAll();
  });

  try {
    window.XploreOS?.mcp?.registerApp?.(SLUG, {
      getState: () => (state.gameMode === 'courier' ? state.courier.getState() : classicState()),
      onCommand: (cmd) => {
        const tool = String(cmd?.toolName || '');
        if (/courier|scan/i.test(tool) && state.gameMode !== 'courier') {
          void setGameMode('courier').then(() => state.courier.applyCommand(cmd));
          return;
        }
        if (state.gameMode === 'courier') {
          state.courier.applyCommand(cmd);
        } else if (cmd?.spokenHint) {
          setFeedback(`✦ ${cmd.spokenHint}`, 'warn');
        }
      },
    });
  } catch {
    // mcp bridge unavailable (standalone preview / older SDK)
  }

  const qsMode = new URLSearchParams(window.location.search).get('mode');
  let savedMode = null;
  try {
    savedMode = await sdk.load?.('game-mode');
  } catch {
    savedMode = null;
  }
  const startMode = qsMode === 'courier' || qsMode === 'classic' ? qsMode : savedMode;

  loadNextRound(startMode !== 'courier');
  if (startMode === 'courier') {
    await setGameMode('courier', { persist: false });
  }
}

void boot();
