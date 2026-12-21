import { sdk } from '../_sdk/xploreos-sdk.js';
import { DifficultyDirector, mountModeBar } from '../_sdk/procedural-director.js';
import {
  DECK_COUNT,
  SLUG,
  TILE_COUNT,
  TIER_RANGES,
  clampDeck,
  clampTile,
  evaluatePlacements,
  firstDeckOfTier,
  generateDeck,
  socraticHint,
  tierForDeck,
} from './generator.js';

const els = {
  topbar: document.getElementById('topbar'),
  prevDeckBtn: document.getElementById('prevDeckBtn'),
  nextDeckBtn: document.getElementById('nextDeckBtn'),
  deckTitle: document.getElementById('deckTitle'),
  deckSub: document.getElementById('deckSub'),
  kindPill: document.getElementById('kindPill'),
  placedPill: document.getElementById('placedPill'),
  clearedPill: document.getElementById('clearedPill'),
  readBtn: document.getElementById('readBtn'),
  resetBtn: document.getElementById('resetBtn'),
  statusPill: document.getElementById('statusPill'),
  promptGrid: document.getElementById('promptGrid'),
  answerTray: document.getElementById('answerTray'),
  flipBtn: document.getElementById('flipBtn'),
  flipper: document.getElementById('flipper'),
  caseFront: document.getElementById('caseFront'),
  caseBack: document.getElementById('caseBack'),
  boardBadge: document.getElementById('boardBadge'),
  mcpTag: document.getElementById('mcpTag'),
  copilotBadge: document.getElementById('copilotBadge'),
  hintText: document.getElementById('hintText'),
  nudgeBtn: document.getElementById('nudgeBtn'),
  wave: document.getElementById('wave'),
  talkLabel: document.getElementById('talkLabel'),
  talkText: document.getElementById('talkText'),
};

const COPILOT = {
  nudgeLabel: '✦ Nudge Me',
  talkLabel: 'Hold Right Cmd to Talk',
  offlineBadge: 'Local Coach',
  liveBadge: 'Compass MCP · Live',
};

const TIER_NAMES = { core: 'Core', medium: 'Medium', hard: 'Hard' };

const state = {
  ctx: null,
  director: null,
  modeBar: null,
  deckNumber: 1,
  deck: null,
  placements: {}, // tile (1..12) -> slot (0..11)
  selectedTile: 1,
  flipped: false,
  completedDecks: new Set(),
  deckSolved: false,
  deckAwarded: false,
  hadMistake: false,
  hintsUsed: 0,
  deckStartMs: 0,
  pulsedTiles: new Set(),
  checkedMismatches: new Set(),
  pulseTimer: 0,
  mcpLive: false,
  nudgeBusy: false,
  talking: false,
  talkStartedAt: 0,
  talkPointerHandled: false,
  dragTile: null,
};

function getMcp() {
  return (typeof window !== 'undefined' && window.XploreOS?.mcp) || sdk?.mcp || null;
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function slotToTileMap() {
  const map = new Array(TILE_COUNT).fill(null);
  for (let t = 1; t <= TILE_COUNT; t += 1) {
    const slot = state.placements[t];
    if (Number.isInteger(slot) && slot >= 0 && slot < TILE_COUNT) {
      map[slot] = t;
    }
  }
  return map;
}

function placedCount() {
  let n = 0;
  for (let t = 1; t <= TILE_COUNT; t += 1) {
    if (Number.isInteger(state.placements[t])) n += 1;
  }
  return n;
}

function firstUnplacedTile(afterTile = 0) {
  for (let offset = 1; offset <= TILE_COUNT; offset += 1) {
    const t = ((afterTile - 1 + offset) % TILE_COUNT) + 1;
    if (!Number.isInteger(state.placements[t])) return t;
  }
  return null;
}

function mandalaSvg(kind, variant = 0) {
  if (kind === 'bad') {
    return `
      <svg class="luk-mandala" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
        <path d="M8 24 V8 H24 M76 8 H92 V24 M92 76 V92 H76 M24 92 H8 V76" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="50" cy="50" r="34" fill="none" stroke="currentColor" stroke-width="3" stroke-opacity="0.7"/>
        <polygon points="50,18 82,50 50,82 18,50" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="2.5"/>
        <polygon points="50,18 82,50 50,50" fill="currentColor" fill-opacity="0.72"/>
        <polygon points="50,82 18,50 50,50" fill="currentColor" fill-opacity="0.72"/>
      </svg>`;
  }
  if (kind === 'empty') {
    return `
      <svg class="luk-mandala" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
        <rect x="14" y="14" width="72" height="72" rx="8" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="6 5" stroke-opacity="0.5"/>
        <circle cx="50" cy="50" r="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-opacity="0.45"/>
      </svg>`;
  }
  const rot = (variant % 3) * 15;
  return `
    <svg class="luk-mandala" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <g transform="rotate(${rot} 50 50)" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
        <rect x="12" y="12" width="76" height="76" rx="8" stroke-width="2.2" stroke-opacity="0.75"/>
        <circle cx="50" cy="50" r="34" stroke-width="2.2"/>
        <rect x="26" y="26" width="48" height="48" stroke-width="2"/>
        <rect x="26" y="26" width="48" height="48" transform="rotate(45 50 50)" stroke-width="2"/>
        <polygon points="50,16 60,40 84,50 60,60 50,84 40,60 16,50 40,40" fill="currentColor" fill-opacity="0.18" stroke-width="1.8"/>
        <circle cx="50" cy="50" r="10" stroke-width="2"/>
        <circle cx="50" cy="50" r="3.5" fill="currentColor"/>
      </g>
    </svg>`;
}

function buildWaveform() {
  const heights = [30, 52, 82, 46, 68, 92, 54, 78, 42, 64, 86, 36];
  els.wave.innerHTML = heights
    .map((h, i) => {
      const warm = i >= 6 ? ' class="is-warm"' : '';
      return `<span${warm} style="height:${h}%"></span>`;
    })
    .join('');
}

function setCopilotBadge(live) {
  state.mcpLive = Boolean(live);
  if (!els.copilotBadge) return;
  els.copilotBadge.textContent = state.mcpLive ? COPILOT.liveBadge : COPILOT.offlineBadge;
  els.copilotBadge.classList.toggle('is-live', state.mcpLive);
}

// ---------------------------------------------------------------------------
// State & Persistence
// ---------------------------------------------------------------------------

function buildMcpState() {
  if (!state.deck) return {};
  const ev = evaluatePlacements(state.deck, state.placements);
  return {
    deckNumber: state.deck.number,
    totalDecks: DECK_COUNT,
    tier: state.deck.tier,
    kind: state.deck.kind,
    kindLabel: state.deck.kindLabel,
    selectedTile: state.selectedTile,
    placedCount: placedCount(),
    totalTiles: TILE_COUNT,
    flipped: state.flipped,
    correctCount: ev.correct.length,
    mismatchedTiles: ev.wrong,
    emptyTiles: ev.empty,
    completedCount: state.completedDecks.size,
    deckSolved: state.deckSolved,
    hintAttemptCount: state.hintsUsed,
  };
}

function pushMcpState() {
  const mcp = getMcp();
  if (mcp && typeof mcp.pushState === 'function') {
    mcp.pushState(buildMcpState(), { appTitle: 'Symmetry Deck 12' });
  }
}

async function saveProgress() {
  if (!state.deck) return;
  try {
    await sdk.save('progress', {
      currentDeck: state.deck.number,
      completedDecks: [...state.completedDecks].sort((a, b) => a - b),
      draftDeck: state.deck.number,
      draftPlacements: state.deckSolved ? {} : { ...state.placements },
    });
  } catch {
    // ignore storage quota errors
  }
}

function syncDirectorTier() {
  if (!state.director || !state.deck) return;
  if (state.director.tier !== state.deck.tier) {
    state.director.setTier(state.deck.tier);
    state.modeBar?.sync();
  }
}

function updateStatsBar() {
  if (!state.modeBar) return;
  const coins = state.ctx?.coins ?? 0;
  const cleared = state.completedDecks.size;
  state.modeBar.setStatHtml(
    `<span class="xg-pill ok">✓ ${cleared}/${DECK_COUNT}</span><span class="xg-pill warn">🪙 ${coins}</span>`
  );
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function renderDeckHeader() {
  const d = state.deck;
  const doneBefore = state.completedDecks.has(d.number);
  const placed = placedCount();
  const [lo, hi] = TIER_RANGES[d.tier];

  els.deckTitle.textContent = `Symmetry Deck 12 — Challenge #${d.number} of ${DECK_COUNT}`;
  els.deckSub.textContent = `${TIER_NAMES[d.tier]} Tier (Decks ${lo}–${hi}) · ${d.kindLabel}${doneBefore ? ' · ★ Cleared' : ''}`;
  els.kindPill.textContent = `${d.kindIcon} ${d.kindLabel}`;
  els.placedPill.textContent = `${placed}/${TILE_COUNT} placed`;
  els.placedPill.className = `xg-pill${placed === TILE_COUNT ? ' ok' : ''}`;
  els.clearedPill.textContent = `${state.completedDecks.size}/${DECK_COUNT} cleared`;

  els.prevDeckBtn.disabled = d.number <= 1;
  els.nextDeckBtn.disabled = d.number >= DECK_COUNT;
  els.nextDeckBtn.className = `xg-btn xg-btn-sm luk-nav-btn${state.deckSolved && d.number < DECK_COUNT ? ' xg-btn-ok' : ''}`;
}

function renderPromptGrid() {
  const d = state.deck;
  els.promptGrid.innerHTML = d.prompts
    .map((p) => {
      const placed = Number.isInteger(state.placements[p.tile]);
      const selected = state.selectedTile === p.tile;
      const pulsing = state.pulsedTiles.has(p.tile);
      const checked = state.checkedMismatches.has(p.tile);
      const cls = [
        'luk-tile',
        selected ? 'is-selected' : '',
        placed ? 'is-placed' : '',
        pulsing ? 'is-pulse' : '',
        checked && !pulsing ? 'is-check' : '',
      ]
        .filter(Boolean)
        .join(' ');
      return `
        <button
          type="button"
          class="${cls}"
          data-tile="${p.tile}"
          draggable="true"
          aria-pressed="${selected ? 'true' : 'false'}"
          aria-label="Tile ${p.tile}${placed ? ', placed in tray' : ''}"
        >
          <span class="luk-num">${p.tile}</span>
          ${p.svg}
        </button>`;
    })
    .join('');
}

function renderAnswerTray() {
  const d = state.deck;
  const bySlot = slotToTileMap();
  els.answerTray.innerHTML = d.answers
    .map((ans) => {
      const occupant = bySlot[ans.slot];
      const pulsing = occupant !== null && state.pulsedTiles.has(occupant);
      const checked = occupant !== null && state.checkedMismatches.has(occupant);
      const cls = [
        'luk-slot',
        occupant !== null ? 'has-tile' : '',
        pulsing ? 'is-pulse' : '',
        checked ? 'is-check' : '',
      ]
        .filter(Boolean)
        .join(' ');
      const label = occupant !== null ? `Tray slot ${ans.slot + 1}, holds tile ${occupant}` : `Tray slot ${ans.slot + 1}, empty`;
      return `
        <button type="button" class="${cls}" data-slot="${ans.slot}" aria-label="${label}">
          ${ans.svg}
          <span class="luk-chip">${occupant !== null ? occupant : ''}</span>
        </button>`;
    })
    .join('');
}

function renderVerificationCase() {
  const d = state.deck;
  const bySlot = slotToTileMap();
  const ev = evaluatePlacements(d, state.placements);

  els.flipBtn.setAttribute('aria-checked', state.flipped ? 'true' : 'false');
  els.flipper.classList.toggle('is-flipped', state.flipped);

  // Front view: 4x3 physical tile sockets showing placed tile numbers
  const sockets = bySlot
    .map((tile, slot) => {
      const has = tile !== null;
      const pulsing = has && state.pulsedTiles.has(tile);
      const checked = has && state.checkedMismatches.has(tile);
      const cls = [
        'luk-socket',
        has ? 'has-tile' : '',
        pulsing ? 'is-pulse' : '',
        checked ? 'is-check' : '',
      ]
        .filter(Boolean)
        .join(' ');
      return `
        <button type="button" class="${cls}" data-front-slot="${slot}" aria-label="${has ? `Socket ${slot + 1}: Tile ${tile}` : `Socket ${slot + 1}: empty`}">
          ${has ? tile : '·'}
        </button>`;
    })
    .join('');

  const frontCaption =
    placedCount() === TILE_COUNT
      ? 'All 12 tiles placed — click Flip Case (F) to reveal the mandala!'
      : `${placedCount()} of ${TILE_COUNT} tiles in case · Flip anytime to check`;

  els.caseFront.innerHTML = `${sockets}<div class="luk-case-caption">${esc(frontCaption)}</div>`;

  // Back view: 3D tilted geometric mandala verification board
  els.caseBack.innerHTML = bySlot
    .map((tile, slot) => {
      const st = ev.slotState[slot];
      const pulsing = tile !== null && state.pulsedTiles.has(tile);
      const cls = [
        'luk-cell',
        st === 'ok' ? 'is-ok' : st === 'bad' ? 'is-bad' : '',
        pulsing ? 'is-pulse' : '',
      ]
        .filter(Boolean)
        .join(' ');
      const motif = st === 'ok' ? 'ok' : st === 'bad' ? 'bad' : 'empty';
      return `<div class="${cls}" data-back-slot="${slot}" aria-label="Cell ${slot + 1}: ${st === 'ok' ? 'matched' : st === 'bad' ? 'try again' : 'empty'}">${mandalaSvg(motif, d.number + slot)}</div>`;
    })
    .join('');

  if (ev.correct.length === TILE_COUNT) {
    els.boardBadge.className = 'xg-pill ok luk-board-badge';
    els.boardBadge.textContent = '★ 12/12 Perfect Symmetry! +15 Coins';
  } else if (ev.wrong.length > 0) {
    els.boardBadge.className = 'xg-pill warn luk-board-badge';
    els.boardBadge.textContent = `${ev.correct.length}/12 Emerald · ${ev.wrong.length} Amber to check`;
  } else {
    els.boardBadge.className = 'xg-pill luk-board-badge';
    els.boardBadge.textContent = `${ev.correct.length}/${TILE_COUNT} Emerald · ${ev.empty.length} open`;
  }
}

function renderStatusPill() {
  const placed = placedCount();
  if (state.deckSolved) {
    els.statusPill.className = 'xg-pill ok';
    els.statusPill.textContent = '★ Deck Solved!';
  } else if (state.selectedTile) {
    els.statusPill.className = 'xg-pill';
    els.statusPill.textContent = `Tile #${state.selectedTile} picked → tap match`;
  } else if (placed === TILE_COUNT) {
    els.statusPill.className = 'xg-pill warn';
    els.statusPill.textContent = 'Ready · Press F to flip';
  } else {
    els.statusPill.className = 'xg-pill';
    els.statusPill.textContent = 'Pick a numbered tile';
  }
}

function renderAll() {
  if (!state.deck) return;
  renderDeckHeader();
  renderPromptGrid();
  renderAnswerTray();
  renderVerificationCase();
  renderStatusPill();
  updateStatsBar();
}

// ---------------------------------------------------------------------------
// Game Actions
// ---------------------------------------------------------------------------

function clearTransientHighlights() {
  state.pulsedTiles.clear();
  state.checkedMismatches.clear();
  if (state.pulseTimer) {
    window.clearTimeout(state.pulseTimer);
    state.pulseTimer = 0;
  }
}

function triggerPulse(tiles, { keepChecked = false } = {}) {
  if (state.pulseTimer) window.clearTimeout(state.pulseTimer);
  if (!keepChecked) state.checkedMismatches.clear();
  state.pulsedTiles = new Set(tiles);
  // Clear first then re-add on next frame if re-pulsing identical tiles
  renderPromptGrid();
  renderAnswerTray();
  renderVerificationCase();
  state.pulseTimer = window.setTimeout(() => {
    state.pulsedTiles.clear();
    state.pulseTimer = 0;
    renderPromptGrid();
    renderAnswerTray();
    renderVerificationCase();
  }, 4600);
}

function loadDeck(deckNumber, { restoreDraft = null, speakIntro = false } = {}) {
  clearTransientHighlights();
  state.deckNumber = clampDeck(deckNumber);
  state.deck = generateDeck(state.deckNumber);
  state.placements = {};
  if (restoreDraft && typeof restoreDraft === 'object') {
    const usedSlots = new Set();
    for (let t = 1; t <= TILE_COUNT; t += 1) {
      const s = restoreDraft[t];
      if (Number.isInteger(s) && s >= 0 && s < TILE_COUNT && !usedSlots.has(s)) {
        state.placements[t] = s;
        usedSlots.add(s);
      }
    }
  }
  state.selectedTile = firstUnplacedTile(0);
  state.flipped = false;
  state.deckSolved = false;
  state.deckAwarded = false;
  state.hadMistake = false;
  state.hintsUsed = 0;
  getMcp()?.resetHintAttempts?.();
  state.deckStartMs = Date.now();

  els.mcpTag.textContent = '[mcp: ready]';
  els.mcpTag.classList.remove('is-active');
  els.hintText.textContent = state.deck.spoken;

  syncDirectorTier();
  renderAll();
  void saveProgress();
  pushMcpState();

  if (speakIntro || state.ctx?.readAloud) {
    void sdk.speak(`Deck ${state.deck.number}. ${state.deck.spoken}`);
  }
}

async function handleSolvedDeck() {
  if (state.deckAwarded || !state.deck) return;
  state.deckSolved = true;
  state.deckAwarded = true;
  clearTransientHighlights();

  const firstTry = !state.hadMistake;
  state.director?.recordOutcome(firstTry);
  state.completedDecks.add(state.deck.number);
  void saveProgress();

  sdk.sfx('coin-chime');
  els.hintText.textContent = `★ Symmetry Deck ${state.deck.number} complete! Every mandala glows Emerald! +15 Coins!`;

  if (!state.flipped) {
    window.setTimeout(() => {
      state.flipped = true;
      renderAll();
      pushMcpState();
    }, 200);
  } else {
    renderAll();
  }

  const attempt = {
    skillId: `logic.luk.${state.deck.tier}.${state.deck.kind}`,
    itemId: state.deck.signature,
    correct: true,
    firstTry,
    hints: state.hintsUsed,
    ms: Math.max(500, Date.now() - state.deckStartMs),
    at: Date.now(),
  };
  const round = {
    game: SLUG,
    roundId: `${SLUG}-d${state.deck.number}-${Date.now()}`,
    attempts: [attempt],
  };
  sdk.queue(round);

  const reportRes = await sdk.report(round);
  const awardFn = sdk.awardMilestone ?? sdk.completeMilestone;
  const awardRes = typeof awardFn === 'function' ? await awardFn(SLUG, 15, `Symmetry Deck ${state.deck.number}`) : null;

  if (typeof awardRes?.balance === 'number') {
    state.ctx.coins = awardRes.balance;
  } else if (typeof reportRes?.balance === 'number') {
    state.ctx.coins = reportRes.balance + 15;
  } else if (state.ctx) {
    state.ctx.coins = (state.ctx.coins ?? 0) + 15 + (reportRes?.awarded || 0);
  }

  renderAll();
  pushMcpState();
  void sdk.speak(`Symmetry Deck ${state.deck.number} complete! Perfect twelve out of twelve! Plus fifteen coins!`);
}

function placeTileInSlot(tile, slot) {
  if (!state.deck || state.deckSolved) return;
  const t = clampTile(tile);
  if (!Number.isInteger(slot) || slot < 0 || slot >= TILE_COUNT) return;

  const bySlot = slotToTileMap();
  const prevSlotOfTile = Number.isInteger(state.placements[t]) ? state.placements[t] : null;
  const occupant = bySlot[slot];

  if (occupant === t) {
    // Tapping the same slot removes it so child can easily rethink
    delete state.placements[t];
    state.selectedTile = t;
    sdk.sfx('press-detent');
  } else {
    if (occupant !== null) {
      if (prevSlotOfTile !== null) {
        state.placements[occupant] = prevSlotOfTile;
      } else {
        delete state.placements[occupant];
      }
    }
    state.placements[t] = slot;
    state.pulsedTiles.delete(t);
    state.checkedMismatches.delete(t);
    state.selectedTile = firstUnplacedTile(t);
    sdk.sfx('window-snap');
  }

  const ev = evaluatePlacements(state.deck, state.placements);
  if (ev.correct.length === TILE_COUNT) {
    void handleSolvedDeck();
    return;
  }
  if (placedCount() === TILE_COUNT && ev.wrong.length > 0 && state.flipped) {
    state.hadMistake = true;
  }

  renderAll();
  void saveProgress();
  pushMcpState();
}

function toggleFlip(forceValue) {
  if (!state.deck) return;
  const next = typeof forceValue === 'boolean' ? forceValue : !state.flipped;
  state.flipped = next;
  sdk.sfx('press-detent');

  const ev = evaluatePlacements(state.deck, state.placements);
  if (next) {
    if (ev.correct.length === TILE_COUNT) {
      void handleSolvedDeck();
      return;
    }
    if (ev.wrong.length > 0) {
      state.hadMistake = true;
      sdk.sfx('lock-rattle');
      els.hintText.textContent = `${ev.correct.length} Emerald matched, ${ev.wrong.length} Amber to check. Flip back or tap Nudge Me for a clue!`;
    }
  }

  renderAll();
  pushMcpState();
}

function resetDeck() {
  if (!state.deck) return;
  clearTransientHighlights();
  state.placements = {};
  state.selectedTile = 1;
  state.flipped = false;
  state.deckSolved = false;
  state.deckAwarded = false;
  sdk.sfx('press-detent');
  els.hintText.textContent = state.deck.spoken;
  renderAll();
  void saveProgress();
  pushMcpState();
}

function pickTierDeck(tier) {
  const [lo, hi] = TIER_RANGES[tier] || TIER_RANGES.core;
  for (let n = lo; n <= hi; n += 1) {
    if (!state.completedDecks.has(n)) return n;
  }
  return firstDeckOfTier(tier);
}

// ---------------------------------------------------------------------------
// Compass MCP Co-Pilot Handling
// ---------------------------------------------------------------------------

function extractTileNumbers(command) {
  const found = [];
  const pushNum = (v) => {
    const n = Number(v);
    if (Number.isInteger(n) && n >= 1 && n <= TILE_COUNT && !found.includes(n)) {
      found.push(n);
    }
  };

  const args = command?.args;
  if (args && typeof args === 'object') {
    if (Array.isArray(args.tiles)) {
      args.tiles.forEach(pushNum);
    }
    if (!found.length) {
      for (const val of Object.values(args)) {
        if (Array.isArray(val)) val.forEach(pushNum);
      }
    }
    if (!found.length) {
      for (const [k, val] of Object.entries(args)) {
        if (typeof val === 'number' || (typeof val === 'string' && /^\d+$/.test(val.trim()))) {
          if (/tile|index|num|slot|id/i.test(k)) pushNum(val);
        }
      }
    }
  }

  if (!found.length && typeof command?.displayTag === 'string') {
    const paren = command.displayTag.match(/\(([^)]+)\)/);
    const src = paren ? paren[1] : command.displayTag;
    const nums = src.match(/\d+/g) || [];
    nums.forEach(pushNum);
  }

  return found;
}

function buildLocalFallbackCommand() {
  const ev = evaluatePlacements(state.deck, state.placements);
  if (ev.wrong.length > 0) {
    const tiles = ev.wrong.slice(0, 2);
    return {
      commandId: `local-${SLUG}-${Date.now().toString(36)}`,
      appSlug: SLUG,
      toolName: 'luk.pulse_tiles',
      args: { tiles },
      spokenHint: socraticHint(state.deck, tiles[0]),
      displayTag: `[mcp: luk.pulse_tiles(${tiles.join(', ')})]`,
      createdAt: new Date().toISOString(),
    };
  }
  if (ev.empty.length > 0) {
    const tile = ev.empty[0];
    return {
      commandId: `local-${SLUG}-${Date.now().toString(36)}`,
      appSlug: SLUG,
      toolName: 'luk.pulse_tiles',
      args: { tiles: [tile] },
      spokenHint: socraticHint(state.deck, tile),
      displayTag: `[mcp: luk.pulse_tiles(${tile})]`,
      createdAt: new Date().toISOString(),
    };
  }
  return {
    commandId: `local-${SLUG}-${Date.now().toString(36)}`,
    appSlug: SLUG,
    toolName: 'luk.inspect_mismatches',
    args: { tiles: [] },
    spokenHint: 'All twelve tiles match! Flip the case to reveal your mandala!',
    displayTag: '[mcp: luk.inspect_mismatches()]',
    createdAt: new Date().toISOString(),
  };
}

function applyMcpCommand(command) {
  if (!command || typeof command !== 'object' || !state.deck) return;
  const toolName = String(command.toolName || '');
  const isLocal = !command.commandId || String(command.commandId).startsWith('local-');
  setCopilotBadge(!isLocal);

  const ev = evaluatePlacements(state.deck, state.placements);
  const explicitTiles = extractTileNumbers(command);

  if (toolName === 'luk.pulse_tiles') {
    const targets = explicitTiles.length
      ? explicitTiles
      : ev.wrong.length
        ? ev.wrong.slice(0, 2)
        : ev.empty.slice(0, 1);

    const tag =
      !isLocal && command.displayTag
        ? command.displayTag
        : targets.length
          ? `[mcp: luk.pulse_tiles(${targets.join(', ')})]`
          : command.displayTag || '[mcp: luk.pulse_tiles()]';

    const hint =
      !isLocal && command.spokenHint
        ? command.spokenHint
        : targets.length
          ? socraticHint(state.deck, targets[0])
          : command.spokenHint || state.deck.spoken;

    els.mcpTag.textContent = tag;
    els.mcpTag.classList.add('is-active');
    els.hintText.textContent = hint;
    if (targets.length) {
      triggerPulse(targets);
      sdk.sfx('hover-tick');
    }
    return;
  }

  if (toolName === 'luk.inspect_mismatches') {
    const mismatches = ev.wrong.length ? ev.wrong : explicitTiles;
    state.checkedMismatches = new Set(ev.wrong);
    const pulseTargets = mismatches.length ? mismatches.slice(0, 3) : ev.empty.slice(0, 1);

    const tag =
      !isLocal && command.displayTag
        ? command.displayTag
        : ev.wrong.length
          ? `[mcp: luk.inspect_mismatches(${ev.wrong.join(', ')})]`
          : pulseTargets.length
            ? `[mcp: luk.pulse_tiles(${pulseTargets.join(', ')})]`
            : command.displayTag || '[mcp: luk.inspect_mismatches()]';

    let hint;
    if (!isLocal && command.spokenHint) {
      hint = command.spokenHint;
    } else if (ev.wrong.length > 0) {
      hint = socraticHint(state.deck, ev.wrong[0]);
    } else if (ev.empty.length > 0) {
      hint = socraticHint(state.deck, ev.empty[0]);
    } else {
      hint = 'All 12 tiles match! Press Flip Case (F) to see your Emerald mandala!';
    }

    els.mcpTag.textContent = tag;
    els.mcpTag.classList.add('is-active');
    els.hintText.textContent = hint;
    if (pulseTargets.length) {
      triggerPulse(pulseTargets, { keepChecked: true });
      sdk.sfx('hover-tick');
    } else {
      renderAll();
    }
    return;
  }

  // Generic / unknown toolName fallback
  els.mcpTag.textContent = command.displayTag || (toolName ? `[mcp: ${toolName}()]` : '[mcp: hint]');
  els.mcpTag.classList.add('is-active');
  if (command.spokenHint) {
    els.hintText.textContent = command.spokenHint;
  }
  if (explicitTiles.length) {
    triggerPulse(explicitTiles);
  }
}

async function askCoPilot({ nudge = true, prompt } = {}) {
  if (!state.deck || state.nudgeBusy) return;
  state.nudgeBusy = true;
  state.hintsUsed += 1;
  els.nudgeBtn.setAttribute('aria-busy', 'true');
  els.nudgeBtn.disabled = true;
  els.wave.classList.add('is-busy');
  sdk.sfx('press-detent');

  try {
    const mcp = getMcp();
    let res = null;
    if (mcp && typeof mcp.askCoPilot === 'function') {
      res = await mcp.askCoPilot({
        nudge,
        prompt,
        hintAttemptCount: state.hintsUsed,
        state: buildMcpState(),
      });
    }
    if (!res) {
      // Offline / no MCP bridge fallback: deterministic Local Coach Socratic hint + TTS
      setCopilotBadge(false);
      const localCmd = buildLocalFallbackCommand();
      applyMcpCommand(localCmd);
      if (localCmd.spokenHint) {
        void sdk.speak(localCmd.spokenHint);
      }
    } else if (!res.commandId || String(res.commandId).startsWith('local-')) {
      setCopilotBadge(false);
      const text = els.hintText.textContent?.trim();
      if (text) void sdk.speak(text);
    }
    // Note: when mcp.askCoPilot returns a live command, sdk.mcp already dispatched onCommand & spokenHint.
  } finally {
    state.nudgeBusy = false;
    els.nudgeBtn.setAttribute('aria-busy', 'false');
    els.nudgeBtn.disabled = false;
    els.wave.classList.remove('is-busy');
  }
}

// ---------------------------------------------------------------------------
// Event Wiring
// ---------------------------------------------------------------------------

els.promptGrid.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-tile]');
  if (!btn || state.deckSolved) return;
  const tile = Number(btn.dataset.tile);
  if (!Number.isInteger(tile)) return;

  if (Number.isInteger(state.placements[tile])) {
    // Lift already-placed tile back out so it can be placed elsewhere
    delete state.placements[tile];
    state.selectedTile = tile;
    sdk.sfx('press-detent');
    renderAll();
    void saveProgress();
    pushMcpState();
    return;
  }

  state.selectedTile = state.selectedTile === tile ? null : tile;
  sdk.sfx('press-detent');
  renderAll();
});

els.promptGrid.addEventListener('dragstart', (e) => {
  const btn = e.target.closest('[data-tile]');
  if (!btn || state.deckSolved) return;
  const tile = Number(btn.dataset.tile);
  state.dragTile = tile;
  state.selectedTile = tile;
  e.dataTransfer?.setData('text/plain', String(tile));
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
});

els.promptGrid.addEventListener('dragend', () => {
  state.dragTile = null;
  els.answerTray.querySelectorAll('.is-drop').forEach((el) => el.classList.remove('is-drop'));
});

els.answerTray.addEventListener('click', (e) => {
  const slotEl = e.target.closest('[data-slot]');
  if (!slotEl || state.deckSolved) return;
  const slot = Number(slotEl.dataset.slot);
  if (!Number.isInteger(slot)) return;

  if (state.selectedTile !== null) {
    placeTileInSlot(state.selectedTile, slot);
    return;
  }

  const occupant = slotToTileMap()[slot];
  if (occupant !== null) {
    delete state.placements[occupant];
    state.selectedTile = occupant;
    sdk.sfx('press-detent');
    renderAll();
    void saveProgress();
    pushMcpState();
  }
});

els.answerTray.addEventListener('dragover', (e) => {
  const slotEl = e.target.closest('[data-slot]');
  if (!slotEl || state.deckSolved) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
  els.answerTray.querySelectorAll('.is-drop').forEach((el) => {
    if (el !== slotEl) el.classList.remove('is-drop');
  });
  slotEl.classList.add('is-drop');
});

els.answerTray.addEventListener('dragleave', (e) => {
  const slotEl = e.target.closest('[data-slot]');
  if (slotEl) slotEl.classList.remove('is-drop');
});

els.answerTray.addEventListener('drop', (e) => {
  const slotEl = e.target.closest('[data-slot]');
  if (!slotEl || state.deckSolved) return;
  e.preventDefault();
  slotEl.classList.remove('is-drop');
  const slot = Number(slotEl.dataset.slot);
  const raw = e.dataTransfer?.getData('text/plain');
  const tile = state.dragTile ?? (raw ? Number(raw) : null);
  state.dragTile = null;
  if (Number.isInteger(tile) && tile >= 1 && tile <= TILE_COUNT) {
    placeTileInSlot(tile, slot);
  }
});

els.caseFront.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-front-slot]');
  if (!btn || state.deckSolved) return;
  const slot = Number(btn.dataset.frontSlot);
  const occupant = slotToTileMap()[slot];
  if (occupant !== null) {
    delete state.placements[occupant];
    state.selectedTile = occupant;
    sdk.sfx('press-detent');
    renderAll();
    void saveProgress();
    pushMcpState();
  } else if (state.selectedTile !== null) {
    placeTileInSlot(state.selectedTile, slot);
  }
});

els.prevDeckBtn.addEventListener('click', () => {
  if (state.deckNumber <= 1) return;
  sdk.sfx('press-detent');
  loadDeck(state.deckNumber - 1);
});

els.nextDeckBtn.addEventListener('click', () => {
  if (state.deckNumber >= DECK_COUNT) return;
  sdk.sfx('press-detent');
  loadDeck(state.deckNumber + 1);
});

els.flipBtn.addEventListener('click', () => toggleFlip());
els.resetBtn.addEventListener('click', () => resetDeck());
els.readBtn.addEventListener('click', () => {
  if (!state.deck) return;
  sdk.sfx('press-detent');
  void sdk.speak(`Deck ${state.deck.number}. ${state.deck.spoken}`);
});
els.nudgeBtn.addEventListener('click', () => void askCoPilot({ nudge: true }));

function setTalkingUi(active) {
  state.talking = Boolean(active);
  els.wave?.classList.toggle('is-busy', state.talking);
  els.talkLabel?.setAttribute('aria-pressed', String(state.talking));
  if (els.talkText) {
    els.talkText.textContent = state.talking ? 'Listening…' : COPILOT.talkLabel;
  }
}

async function startTalk() {
  if (state.talking) return;
  state.talkStartedAt = Date.now();
  setTalkingUi(true);
  sdk.sfx('dictation-start');
  let started = null;
  try {
    started = await sdk.startDictation?.();
  } catch {
    started = null;
  }
  if (!started?.ok) {
    setTalkingUi(false);
    setCopilotBadge(false);
    void askCoPilot({ nudge: true });
  }
}

async function stopTalk() {
  if (!state.talking) return;
  setTalkingUi(false);
  sdk.sfx('dictation-stop');
  let res = null;
  try {
    res = await sdk.stopDictation?.();
  } catch {
    res = null;
  }
  if (res?.text && res.text.trim()) {
    handleVoiceInput(res.text);
  } else {
    void askCoPilot({ nudge: true });
  }
}

if (els.talkLabel) {
  els.talkLabel.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    state.talkPointerHandled = true;
    if (state.talking) {
      void stopTalk();
      return;
    }
    void startTalk();
  });
  els.talkLabel.addEventListener('pointerup', () => {
    if (state.talking && Date.now() - state.talkStartedAt > 260) void stopTalk();
  });
  els.talkLabel.addEventListener('pointerleave', () => {
    if (state.talking && Date.now() - state.talkStartedAt > 260) void stopTalk();
  });
  els.talkLabel.addEventListener('pointercancel', () => {
    if (state.talking) void stopTalk();
  });
  els.talkLabel.addEventListener('click', () => {
    if (state.talkPointerHandled) {
      state.talkPointerHandled = false;
      return;
    }
    if (state.talking) void stopTalk();
    else void startTalk();
  });
}

function handleVoiceInput(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return false;
  const lower = text.toLowerCase();
  if (/\bflip\b/.test(lower)) {
    toggleFlip();
    return true;
  }
  if (/\bnext\s+deck\b/.test(lower) && state.deckNumber < DECK_COUNT) {
    loadDeck(state.deckNumber + 1);
    return true;
  }
  if (/\b(prev|previous|back)\s+deck\b/.test(lower) && state.deckNumber > 1) {
    loadDeck(state.deckNumber - 1);
    return true;
  }
  if (/\breset\b/.test(lower)) {
    resetDeck();
    return true;
  }
  void askCoPilot({ nudge: false, prompt: text });
  return true;
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'MetaRight') {
    if (!e.repeat && !state.talking) {
      e.preventDefault();
      void startTalk();
    }
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;

  if (e.key === 'f' || e.key === 'F') {
    e.preventDefault();
    toggleFlip();
    return;
  }
  if (e.key === '[') {
    if (state.deckNumber > 1) {
      e.preventDefault();
      sdk.sfx('press-detent');
      loadDeck(state.deckNumber - 1);
    }
    return;
  }
  if (e.key === ']') {
    if (state.deckNumber < DECK_COUNT) {
      e.preventDefault();
      sdk.sfx('press-detent');
      loadDeck(state.deckNumber + 1);
    }
    return;
  }
  if (e.key === 'Escape') {
    if (state.flipped) {
      e.preventDefault();
      toggleFlip(false);
    } else if (state.selectedTile !== null) {
      state.selectedTile = null;
      renderAll();
    }
    return;
  }

  const keyToTile = {
    '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6,
    '7': 7, '8': 8, '9': 9, '0': 10, '-': 11, '=': 12,
  };
  if (keyToTile[e.key] && !state.deckSolved) {
    e.preventDefault();
    state.selectedTile = keyToTile[e.key];
    sdk.sfx('press-detent');
    renderAll();
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'MetaRight' && state.talking) {
    e.preventDefault();
    void stopTalk();
  }
});

window.addEventListener('blur', () => {
  if (state.talking) void stopTalk();
});

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

async function boot() {
  buildWaveform();
  state.ctx = await sdk.ready();

  state.director = new DifficultyDirector({ slug: SLUG, sdk });
  await state.director.hydrate(state.ctx, 'logic');

  let startDeck = firstDeckOfTier(state.director.tier);
  let draftPlacements = null;

  try {
    const saved = await sdk.load('progress');
    if (saved && typeof saved === 'object') {
      if (Array.isArray(saved.completedDecks)) {
        saved.completedDecks.forEach((n) => {
          const c = clampDeck(n);
          if (c >= 1 && c <= DECK_COUNT) state.completedDecks.add(c);
        });
      }
      if (Number.isFinite(Number(saved.currentDeck))) {
        startDeck = clampDeck(saved.currentDeck);
      }
      if (saved.draftDeck === startDeck && saved.draftPlacements && typeof saved.draftPlacements === 'object') {
        draftPlacements = saved.draftPlacements;
      }
    }
  } catch {
    // ignore load failure
  }

  // Optional URL override ?deck=28
  if (typeof window !== 'undefined' && window.location?.search) {
    const qs = new URLSearchParams(window.location.search);
    const qDeck = Number(qs.get('deck'));
    if (Number.isFinite(qDeck) && qDeck >= 1 && qDeck <= DECK_COUNT) {
      startDeck = clampDeck(qDeck);
      draftPlacements = null;
    }
  }

  state.director.setTier(tierForDeck(startDeck));
  state.modeBar = mountModeBar(els.topbar, state.director, {
    title: 'Symmetry Deck 12',
    onTierChange: (tier) => {
      loadDeck(pickTierDeck(tier));
    },
  });

  const mcp = getMcp();
  mcp?.registerApp(SLUG, {
    appTitle: 'Symmetry Deck 12',
    getState: buildMcpState,
    onCommand: applyMcpCommand,
  });

  sdk.onDictation((text) => handleVoiceInput(text));
  sdk.onThemeChange(() => {
    renderAll();
  });

  loadDeck(startDeck, { restoreDraft: draftPlacements });
}

void boot();
