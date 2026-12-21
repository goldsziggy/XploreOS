/**
 * Town Courier Visual Scan mode for Signal & Dispatch Desk (v0.7).
 * Companion to the Postman Observation Game: scan a 6×6 town board and tap the
 * exact objects shown on the delivery card. Timer-free, deterministic, offline.
 */
import {
  COURIER_BOARD_SIZE,
  COURIER_COLORS,
  courierHint,
  describeCourierObject,
  generateCourierBoard,
} from './generator.js';

const APP_SLUG = 'dispatch-desk';
const DELIVERIES_PER_MILESTONE = 3;
const INK = '#1f2937';

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function getMcp(sdk) {
  if (typeof window !== 'undefined' && window.XploreOS?.mcp) return window.XploreOS.mcp;
  return sdk?.mcp ?? null;
}

/** Crisp inline SVG for one town object (64×64 viewBox, fixed illustration palette). */
export function courierObjectSvg(obj, size = '100%') {
  const fill = COURIER_COLORS[obj.color]?.hex ?? '#94a3b8';
  const s = `stroke="${INK}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"`;
  let body = '';
  switch (obj.kindId) {
    case 'house':
      body =
        obj.variant === 'peak'
          ? `<rect x="15" y="30" width="34" height="24" fill="${fill}" ${s}/>
             <polygon points="10,32 32,11 54,32" fill="#475569" ${s}/>
             <rect x="28" y="40" width="9" height="14" fill="#fef3c7" ${s}/>
             <rect x="19" y="35" width="7" height="7" fill="#e0f2fe" ${s}/>`
          : `<rect x="13" y="24" width="38" height="30" fill="${fill}" ${s}/>
             <rect x="9" y="18" width="46" height="7" fill="#475569" ${s}/>
             <rect x="28" y="40" width="9" height="14" fill="#fef3c7" ${s}/>
             <rect x="17" y="30" width="7" height="7" fill="#e0f2fe" ${s}/>
             <rect x="40" y="30" width="7" height="7" fill="#e0f2fe" ${s}/>`;
      break;
    case 'mailbox':
      body = `<rect x="29" y="36" width="6" height="21" fill="#92400e" ${s}/>
        <path d="M14 38 V26 a14 10 0 0 1 28 0 V38 Z" fill="${fill}" ${s}/>
        <line x1="18" y1="31" x2="38" y2="31" stroke="${INK}" stroke-width="1.6" opacity="0.5"/>
        ${
          obj.variant === 'up'
            ? `<line x1="46" y1="36" x2="46" y2="10" ${s}/><polygon points="46,10 57,14 46,18" fill="#f8fafc" ${s}/>`
            : `<line x1="42" y1="32" x2="58" y2="32" ${s}/><polygon points="58,32 54,43 50,32" fill="#f8fafc" ${s}/>`
        }`;
      break;
    case 'tree':
      body =
        obj.variant === 'round'
          ? `<rect x="29" y="38" width="6" height="19" fill="#92400e" ${s}/><circle cx="32" cy="27" r="17" fill="${fill}" ${s}/>`
          : `<rect x="29" y="45" width="6" height="12" fill="#92400e" ${s}/><polygon points="32,7 51,46 13,46" fill="${fill}" ${s}/>`;
      break;
    case 'bike':
      body = `<circle cx="17" cy="43" r="10" fill="#f8fafc" ${s}/><circle cx="47" cy="43" r="10" fill="#f8fafc" ${s}/>
        <polyline points="17,43 27,27 42,27 47,43" fill="none" stroke="${fill}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
        <polyline points="27,27 32,43 17,43" fill="none" stroke="${fill}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
        <line x1="23" y1="22" x2="31" y2="22" ${s}/><line x1="42" y1="27" x2="40" y2="19" ${s}/><line x1="37" y1="19" x2="44" y2="19" ${s}/>
        ${obj.variant === 'basket' ? `<rect x="44" y="12" width="15" height="11" rx="2" fill="#d97706" ${s}/><line x1="47" y1="15" x2="56" y2="15" stroke="${INK}" stroke-width="1.4"/>` : ''}`;
      break;
    case 'parcel':
      body = `<rect x="12" y="24" width="40" height="30" rx="2" fill="${fill}" ${s}/>
        ${
          obj.variant === 'bow'
            ? `<rect x="29" y="24" width="6" height="30" fill="#f8fafc" ${s}/><rect x="12" y="36" width="40" height="6" fill="#f8fafc" ${s}/>
               <ellipse cx="25" cy="19" rx="7" ry="5" fill="#f8fafc" ${s}/><ellipse cx="39" cy="19" rx="7" ry="5" fill="#f8fafc" ${s}/><circle cx="32" cy="22" r="3" fill="#f8fafc" ${s}/>`
            : `<rect x="12" y="24" width="40" height="7" fill="#d6b98c" ${s}/><line x1="20" y1="42" x2="30" y2="42" stroke="${INK}" stroke-width="2"/><line x1="20" y1="47" x2="36" y2="47" stroke="${INK}" stroke-width="2"/>`
        }`;
      break;
    case 'letter':
      body = `<rect x="8" y="16" width="48" height="33" rx="3" fill="${fill}" ${s}/>
        <polyline points="8,17 32,36 56,17" fill="none" ${s}/>
        <rect x="41" y="20" width="12" height="12" fill="#f8fafc" ${s}/>
        ${
          obj.variant === 'heart'
            ? `<path d="M47 30 C40 25 43 21 47 24 C51 21 54 25 47 30 Z" fill="#e11d48" stroke="${INK}" stroke-width="1.2"/>`
            : `<polygon points="47,21.5 48.6,25 52,25.3 49.4,27.5 50.2,31 47,29.2 43.8,31 44.6,27.5 42,25.3 45.4,25" fill="#f59e0b" stroke="${INK}" stroke-width="1"/>`
        }`;
      break;
    case 'car':
      body =
        obj.variant === 'car'
          ? `<path d="M8 44 V36 L16 34 L22 24 H40 L48 34 L56 36 V44 Z" fill="${fill}" ${s}/>
             <path d="M24 27 H31 V34 H19 Z" fill="#e0f2fe" ${s}/><path d="M34 27 H39 L45 34 H34 Z" fill="#e0f2fe" ${s}/>
             <circle cx="19" cy="45" r="6" fill="#334155" ${s}/><circle cx="45" cy="45" r="6" fill="#334155" ${s}/>`
          : `<rect x="7" y="18" width="34" height="27" rx="2" fill="${fill}" ${s}/>
             <path d="M41 26 H50 L57 35 V45 H41 Z" fill="${fill}" ${s}/><path d="M44 29 H49 L53 35 H44 Z" fill="#e0f2fe" ${s}/>
             <rect x="12" y="24" width="20" height="8" rx="1.5" fill="#f8fafc" stroke="${INK}" stroke-width="1.5"/>
             <circle cx="17" cy="46" r="6" fill="#334155" ${s}/><circle cx="47" cy="46" r="6" fill="#334155" ${s}/>`;
      break;
    default:
      body = `<circle cx="32" cy="32" r="18" fill="${fill}" ${s}/>`;
  }
  return `<svg viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true" focusable="false">${body}</svg>`;
}

export function mountTownCourier({ sdk, rootEl, getTier, getCtx, onCoinsChanged }) {
  rootEl.innerHTML = `
    <section class="xg-card tc-card tc-card-board" aria-label="Town board">
      <div class="dd-head">
        <span class="dd-title">🏘️ Courier Town</span>
        <span class="xg-pill" data-tc="meta">6×6 Town</span>
      </div>
      <div class="tc-board" data-tc="board" role="grid" aria-label="Town board, 36 tiles" data-testid="courier-board"></div>
    </section>
    <section class="xg-card tc-card tc-card-side" aria-label="Delivery card">
      <div class="dd-head">
        <span class="dd-title">📮 Delivery Card</span>
        <span class="tc-mcp-pill" data-tc="mcpPill" hidden></span>
      </div>
      <div class="tc-delivery" data-tc="delivery" data-testid="courier-delivery"></div>
      <div class="tc-bubble" data-tc="bubble">Find each thing on the card in the town. Take your time!</div>
      <div class="tc-actions">
        <button type="button" class="xg-btn xg-btn-sm" data-tc-act="nudge" data-testid="courier-nudge">✦ Nudge Me</button>
        <button type="button" class="xg-btn xg-btn-sm" data-tc-act="hear">🔊 Hear Card</button>
        <button type="button" class="xg-btn xg-btn-sm" data-tc-act="reshuffle" data-testid="courier-reshuffle">🔀 Reshuffle</button>
        <button type="button" class="xg-btn xg-btn-sm xg-btn-ok" data-tc-act="next" data-testid="courier-next" hidden>Next Delivery →</button>
      </div>
      <div class="xg-banner" data-tc="banner">Scan the town and tap the matching tiles.</div>
    </section>
  `;

  const q = (n) => rootEl.querySelector(`[data-tc="${n}"]`);
  const boardEl = q('board');
  const metaEl = q('meta');
  const deliveryEl = q('delivery');
  const bubbleEl = q('bubble');
  const bannerEl = q('banner');
  const mcpPillEl = q('mcpPill');
  const nextBtn = rootEl.querySelector('[data-tc-act="next"]');

  let active = false;
  let roundIndex = 0;
  let board = null;
  let found = new Set();
  let wrong = -1;
  let mistakes = 0;
  let hintLevel = 0;
  let highlightTiles = new Set();
  let highlightRow = -1;
  let solved = false;
  let startedAt = Date.now();
  let deliveries = 0;
  let lastCommand = null;
  const seenCommandIds = new Set();

  const tierKey = () => `courier-round-${getTier()}`;

  function setBanner(text, tone = '') {
    bannerEl.textContent = text;
    bannerEl.className = `xg-banner ${tone}`.trim();
  }

  function getState() {
    if (!board) return { appSlug: APP_SLUG, mode: 'courier', ready: false };
    return {
      appSlug: APP_SLUG,
      mode: 'courier',
      tier: board.tier,
      roundIndex,
      boardSize: COURIER_BOARD_SIZE,
      deliveryCard: board.targets.map((t) => ({
        label: t.label,
        found: found.has(t.index),
        // Tutor-only coordinates (1-based) so the co-pilot can aim a row nudge without telling the answer.
        row: Math.floor(t.index / COURIER_BOARD_SIZE) + 1,
        col: (t.index % COURIER_BOARD_SIZE) + 1,
      })),
      foundCount: found.size,
      targetCount: board.targets.length,
      mistakes,
      hintLevel,
      solved,
    };
  }

  function pushState() {
    if (!active) return;
    try {
      getMcp(sdk)?.pushState?.(getState());
    } catch {
      // standalone preview
    }
  }

  function renderBoard() {
    const targetIdx = new Set(board.targets.map((t) => t.index));
    boardEl.innerHTML = board.tiles
      .map((t) => {
        const row = Math.floor(t.index / COURIER_BOARD_SIZE);
        const isFound = found.has(t.index);
        const cls = [
          'tc-tile',
          isFound ? 'is-found' : '',
          wrong === t.index ? 'is-wrong' : '',
          highlightTiles.has(t.index) || highlightRow === row ? 'is-highlighted' : '',
          solved && targetIdx.has(t.index) ? 'is-solved' : '',
        ]
          .filter(Boolean)
          .join(' ');
        return `<button type="button" role="gridcell" class="${cls}" data-tile="${t.index}" aria-label="${esc(describeCourierObject(t))}${isFound ? ', delivered' : ''}">
          ${courierObjectSvg(t)}${isFound ? '<span class="tc-check" aria-hidden="true">✓</span>' : ''}
        </button>`;
      })
      .join('');
    metaEl.textContent = `Delivery ${roundIndex + 1} · ${found.size}/${board.targets.length} found`;
  }

  function renderDelivery() {
    deliveryEl.innerHTML = board.targets
      .map(
        (t) => `<div class="tc-target${found.has(t.index) ? ' is-found' : ''}">
          <span class="tc-target-art">${courierObjectSvg(t)}</span>
          <span class="tc-target-label">${esc(t.label)}</span>
          <span class="xg-pill ${found.has(t.index) ? 'ok' : ''}">${found.has(t.index) ? '✓ Found' : 'Find me'}</span>
        </div>`
      )
      .join('');
    nextBtn.hidden = !solved;
  }

  function renderMcpPill() {
    if (lastCommand?.displayTag) {
      mcpPillEl.hidden = false;
      mcpPillEl.textContent = lastCommand.displayTag;
    } else mcpPillEl.hidden = true;
  }

  function renderAll() {
    if (!board) return;
    renderBoard();
    renderDelivery();
    renderMcpPill();
  }

  function cardSentence() {
    const labels = board.targets.map((t) => t.label);
    const list = labels.length === 1 ? labels[0] : `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
    return `Delivery card! Please find the ${list}.`;
  }

  function loadBoard(index, { speakCard = true } = {}) {
    roundIndex = Math.max(0, index | 0);
    board = generateCourierBoard({ tier: getTier(), roundIndex });
    found = new Set();
    wrong = -1;
    mistakes = 0;
    hintLevel = 0;
    highlightTiles = new Set();
    highlightRow = -1;
    solved = false;
    startedAt = Date.now();
    bubbleEl.textContent =
      board.targets.length === 1
        ? 'Find the one thing on the card. Look carefully at its color and shape!'
        : `Find all ${board.targets.length} things on the card. Look carefully at colors and shapes!`;
    setBanner('Scan the town and tap the matching tiles. There is no timer, so take your time.');
    renderAll();
    pushState();
    void sdk.save?.(tierKey(), roundIndex)?.catch?.(() => {});
    if (speakCard && getCtx()?.readAloud !== false) void sdk.speak(cardSentence());
  }

  async function loadSavedOrFirst(opts) {
    let saved = null;
    try {
      saved = await sdk.load?.(tierKey());
    } catch {
      saved = null;
    }
    loadBoard(Number.isInteger(saved) ? saved : 0, opts);
  }

  function closestTargetDiff(tile) {
    const remaining = board.targets.filter((t) => !found.has(t.index));
    const score = (t) => (t.kindId === tile.kindId ? 2 : 0) + (t.color === tile.color ? 1 : 0) + (t.variant === tile.variant ? 1 : 0);
    const best = remaining.sort((a, b) => score(b) - score(a))[0];
    if (!best) return 'Look again!';
    if (best.kindId !== tile.kindId) return `That's a ${describeCourierObject(tile)}. Which tiles show the right kind of thing?`;
    if (best.color !== tile.color) return `So close! That ${describeCourierObject(tile)} is the right shape. Is it the right color?`;
    return `So close! That one is ${COURIER_COLORS[tile.color].label}. Look at the details. What is different from the card?`;
  }

  async function finishDelivery() {
    solved = true;
    deliveries += 1;
    const clean = mistakes === 0;
    sdk.sfx('coin-chime');
    const attempt = {
      skillId: board.skillId,
      itemId: board.signature,
      correct: true,
      firstTry: clean,
      hints: hintLevel,
      ms: Math.max(300, Date.now() - startedAt),
      at: Date.now(),
    };
    const payload = { game: APP_SLUG, roundId: `courier-${Date.now()}`, attempts: [attempt] };
    sdk.queue(payload);
    const ctx = getCtx();
    const res = await sdk.report(payload);
    if (ctx) {
      if (typeof res?.balance === 'number') ctx.coins = res.balance;
      else if (res?.awarded) ctx.coins = (ctx.coins ?? 0) + res.awarded;
    }
    let msg = clean ? 'Delivered! Sharp courier eyes, you found everything with zero mix-ups!' : 'Delivered! You scanned the whole town and found everything!';
    if (deliveries % DELIVERIES_PER_MILESTONE === 0) {
      await sdk.completeMilestone(APP_SLUG, 15, `Town Courier ${deliveries} Deliveries!`);
      if (ctx) ctx.coins = (ctx.coins ?? 0) + 15;
      msg = `★ COURIER MILESTONE! +15 Coins! ${msg}`;
    }
    onCoinsChanged?.();
    bubbleEl.textContent = msg;
    setBanner(msg, 'ok');
    renderAll();
    pushState();
    if (getCtx()?.readAloud !== false) {
      void sdk.speak(deliveries % DELIVERIES_PER_MILESTONE === 0 ? 'Courier milestone! Fifteen coins earned!' : 'Delivered! Great scanning!');
    }
  }

  function tapTile(index) {
    if (!board || solved) return;
    const tile = board.tiles[index];
    if (!tile) return;
    const target = board.targets.find((t) => t.index === index);
    if (found.has(index)) return;
    if (target) {
      found.add(index);
      wrong = -1;
      highlightTiles.delete(index);
      highlightRow = -1;
      hintLevel = 0;
      sdk.sfx('window-snap');
      const left = board.targets.length - found.size;
      if (left === 0) {
        renderAll();
        void finishDelivery();
        return;
      }
      const msg = `Yes! That's the ${target.label}. ${left} more to find!`;
      bubbleEl.textContent = msg;
      setBanner(msg, 'ok');
    } else {
      mistakes += 1;
      wrong = index;
      sdk.sfx('lock-rattle');
      const msg = closestTargetDiff(tile);
      bubbleEl.textContent = msg;
      setBanner(msg, 'warn');
      window.setTimeout(() => {
        if (wrong === index) {
          wrong = -1;
          if (board) renderBoard();
        }
      }, 900);
    }
    renderAll();
    pushState();
  }

  function numberFrom(args, keys) {
    for (const k of keys) {
      const v = args?.[k];
      const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v) : NaN;
      if (Number.isFinite(n)) return n;
    }
    return null;
  }

  function applyCommand(cmd, { speakHint = false } = {}) {
    if (!cmd || typeof cmd !== 'object') return;
    if (cmd.commandId && seenCommandIds.has(cmd.commandId)) return;
    if (cmd.commandId) seenCommandIds.add(cmd.commandId);
    lastCommand = cmd;
    const args = cmd.args && typeof cmd.args === 'object' ? cmd.args : {};
    // Loosely-keyed visual nudges: a row (1-based) or tile index, never an auto-tap.
    const row = numberFrom(args, ['row']);
    const tile = numberFrom(args, ['tile', 'tileIndex', 'index']);
    if (row !== null) {
      highlightRow = Math.max(0, Math.min(COURIER_BOARD_SIZE - 1, Math.round(row) - 1));
    } else if (tile !== null && board) {
      highlightTiles = new Set([Math.max(0, Math.min(board.tiles.length - 1, Math.round(tile)))]);
    }
    if (cmd.spokenHint) {
      bubbleEl.textContent = `✦ ${cmd.spokenHint}`;
      if (speakHint) void sdk.speak(cmd.spokenHint);
    }
    renderAll();
  }

  async function nudge() {
    if (!board || solved) return;
    sdk.sfx('press-detent');
    hintLevel += 1;
    const level = Math.min(2, hintLevel - 1);
    const hint = courierHint(board, [...found], level);
    const state = getState();
    let cmd = null;
    try {
      cmd = (await getMcp(sdk)?.askCoPilot?.({ nudge: true, state })) ?? null;
    } catch {
      cmd = null;
    }
    const nextTarget = board.targets.find((t) => !found.has(t.index));
    const showLocalRow = () => {
      if (level === 2 && nextTarget) highlightRow = Math.floor(nextTarget.index / COURIER_BOARD_SIZE);
    };
    if (cmd && typeof cmd === 'object' && (cmd.spokenHint || cmd.toolName)) {
      // The SDK normally dispatches the reply through onCommand (speaking it once); applyCommand dedupes.
      applyCommand(cmd, { speakHint: true });
      const noTargetArgs = !cmd.args || Object.keys(cmd.args).length === 0;
      if (String(cmd.commandId || '').startsWith('local-') || noTargetArgs) {
        // Generic / offline tutor reply — add our deterministic ladder visually (no double speech).
        setBanner(`✦ ${hint}`, 'warn');
        showLocalRow();
        renderBoard();
      }
      pushState();
      return;
    }
    bubbleEl.textContent = `✦ ${hint}`;
    showLocalRow();
    renderBoard();
    void sdk.speak(hint);
    pushState();
  }

  rootEl.addEventListener('click', (e) => {
    const tileBtn = e.target.closest('[data-tile]');
    if (tileBtn) {
      tapTile(Number(tileBtn.dataset.tile));
      return;
    }
    const act = e.target.closest('[data-tc-act]')?.dataset.tcAct;
    if (act === 'nudge') void nudge();
    else if (act === 'hear') {
      sdk.sfx('press-detent');
      if (board) void sdk.speak(cardSentence());
    } else if (act === 'reshuffle') {
      sdk.sfx('window-snap');
      loadBoard(roundIndex + 1);
    } else if (act === 'next') {
      sdk.sfx('press-detent');
      loadBoard(roundIndex + 1);
    }
  });

  window.addEventListener('keydown', (e) => {
    if (!active || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Enter' && solved && document.activeElement?.tagName !== 'BUTTON') {
      e.preventDefault();
      loadBoard(roundIndex + 1);
    }
  });

  return {
    get active() {
      return active;
    },
    async activate() {
      active = true;
      if (!board || board.tier !== getTier()) await loadSavedOrFirst();
      else {
        renderAll();
        pushState();
      }
    },
    deactivate() {
      active = false;
    },
    async onTierChange() {
      if (active) await loadSavedOrFirst();
      else board = null;
    },
    getState,
    applyCommand,
  };
}
