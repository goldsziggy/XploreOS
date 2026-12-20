import { sdk } from '../_sdk/xploreos-sdk.js';
import { DifficultyDirector, mountModeBar } from '../_sdk/procedural-director.js';
import {
  COINS,
  DENOM_TO_UNITS,
  TILE_DENOMS,
  UNIT_BASE,
  formatCents,
  formatFraction,
  generateRound,
  solveExactCoinsDP,
  solveFractionTray,
  verifyRound,
} from './generator.js';

const SLUG = 'supply-galley';
const MILESTONE_EVERY = 3;

const els = {
  topbar: document.getElementById('topbar'),
  orderIcon: document.getElementById('orderIcon'),
  orderSummary: document.getElementById('orderSummary'),
  readOrderBtn: document.getElementById('readOrderBtn'),
  hintBtn: document.getElementById('hintBtn'),
  fracTargetPill: document.getElementById('fracTargetPill'),
  fracPrompt: document.getElementById('fracPrompt'),
  cratesWrap: document.getElementById('cratesWrap'),
  fracCurrentReadout: document.getElementById('fracCurrentReadout'),
  fracConstraintMeta: document.getElementById('fracConstraintMeta'),
  tileRack: document.getElementById('tileRack'),
  undoTileBtn: document.getElementById('undoTileBtn'),
  clearTilesBtn: document.getElementById('clearTilesBtn'),
  fracStatusPill: document.getElementById('fracStatusPill'),
  regTargetPill: document.getElementById('regTargetPill'),
  receiptBox: document.getElementById('receiptBox'),
  coinTray: document.getElementById('coinTray'),
  chuteRow: document.getElementById('chuteRow'),
  pipStrip: document.getElementById('pipStrip'),
  undoCoinBtn: document.getElementById('undoCoinBtn'),
  clearCoinsBtn: document.getElementById('clearCoinsBtn'),
  regStatusPill: document.getElementById('regStatusPill'),
  feedbackBanner: document.getElementById('feedbackBanner'),
  checkBtn: document.getElementById('checkBtn'),
  nextBtn: document.getElementById('nextBtn'),
};

const state = {
  ctx: null,
  director: null,
  modeBar: null,
  round: null,
  placedTiles: [], // array of denominators e.g. [4, 4]
  placedCoins: [], // array of cents e.g. [25, 10]
  roundSolved: false,
  hadMistake: false,
  hintsUsed: 0,
  roundStartMs: 0,
  solvedCount: 0,
  sessionCoins: 0,
  streak: 0,
  attempts: [],
};

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function placedUnits() {
  return state.placedTiles.reduce((sum, d) => sum + (DENOM_TO_UNITS[d] || 0), 0);
}

function placedCents() {
  return state.placedCoins.reduce((sum, c) => sum + c, 0);
}

function isFractionExact() {
  if (!state.round) return false;
  const f = state.round.fraction;
  return placedUnits() === f.targetUnits && state.placedTiles.length >= (f.minTiles || 1);
}

function isRegisterExact() {
  if (!state.round) return false;
  const r = state.round.register;
  if (placedCents() !== r.targetCents) return false;
  if (r.exactCoinCount != null && state.placedCoins.length !== r.exactCoinCount) return false;
  return true;
}

function updateStatsBar() {
  if (!state.modeBar) return;
  const coins = state.ctx?.coins ?? 0;
  state.modeBar.setStatHtml(
    `<span class="xg-pill warn">🔥 ${state.streak}</span><span class="xg-pill ok">🪙 ${coins}</span>`
  );
}

function setFeedback(text, kind = '') {
  els.feedbackBanner.textContent = text;
  els.feedbackBanner.className = `xg-banner sg-feedback${kind ? ` ${kind}` : ''}`;
}

function renderPips(coin) {
  if (!coin) {
    els.pipStrip.innerHTML = '<span>Hover any coin to see counting pips</span>';
    return;
  }
  if (coin.cents === 100) {
    els.pipStrip.innerHTML = `
      <span>${esc(coin.name)} = 100¢</span>
      <span class="sg-pips">
        <span class="sg-pip-quarter">25¢</span>
        <span class="sg-pip-quarter">25¢</span>
        <span class="sg-pip-quarter">25¢</span>
        <span class="sg-pip-quarter">25¢</span>
      </span>
    `;
    return;
  }
  const pips = Array.from({ length: coin.pipCount }, () => '<i class="sg-pip"></i>').join('');
  els.pipStrip.innerHTML = `
    <span>${esc(coin.name)} = ${coin.cents}¢</span>
    <span class="sg-pips" aria-label="${coin.pipCount} counting pips">${pips}</span>
  `;
}

function renderCrates() {
  const f = state.round.fraction;
  const crates = f.crates || 1;
  const units = placedUnits();
  const capacity = crates * UNIT_BASE;
  const match = isFractionExact();

  // Split placed tiles across crates visually (overflow into crate 2 when crates === 2)
  const crateHtml = [];
  let cursor = 0;
  const segmentsByCrate = Array.from({ length: crates }, () => []);
  for (let idx = 0; idx < state.placedTiles.length; idx += 1) {
    const denom = state.placedTiles[idx];
    let rem = DENOM_TO_UNITS[denom];
    while (rem > 0 && cursor < capacity) {
      const crateIdx = Math.floor(cursor / UNIT_BASE);
      const room = UNIT_BASE - (cursor % UNIT_BASE);
      const take = Math.min(rem, room);
      segmentsByCrate[crateIdx].push({
        tileIndex: idx,
        denom,
        units: take,
        showLabel: take >= 3,
      });
      cursor += take;
      rem -= take;
    }
  }

  for (let c = 0; c < crates; c += 1) {
    const crateStart = c * UNIT_BASE;
    const crateEnd = (c + 1) * UNIT_BASE;
    const targetInThisCrate = f.targetUnits > crateStart && f.targetUnits <= crateEnd;
    const targetPct = targetInThisCrate ? ((f.targetUnits - crateStart) / UNIT_BASE) * 100 : null;
    const showGuide = state.round.tier === 'core';
    const ticks = Array.from({ length: 8 }, () => '<span class="sg-crate-tick"></span>').join('');
    const segs = segmentsByCrate[c]
      .map((seg) => {
        const w = (seg.units / UNIT_BASE) * 100;
        return `<button type="button" class="sg-slice" data-denom="${seg.denom}" data-remove-tile="${seg.tileIndex}" style="width:${w.toFixed(3)}%" title="Click to remove 1/${seg.denom}">${seg.showLabel ? `1/${seg.denom}` : ''}</button>`;
      })
      .join('');

    crateHtml.push(`
      <div class="sg-crate-shell${match ? ' is-match' : ''}${units > f.targetUnits ? ' is-over' : ''}" aria-label="Galley Crate ${c + 1}">
        <div class="sg-crate-ticks">${ticks}</div>
        ${showGuide && targetPct !== null ? `<div class="sg-crate-target-line" style="left:min(calc(100% - 3px), ${targetPct}%)"></div><span class="sg-crate-target-tag">Goal ${esc(f.targetLabel)}</span>` : ''}
        ${segs}
      </div>
    `);
  }

  els.cratesWrap.innerHTML = crateHtml.join('');

  const curLabel = units === 0 ? '0' : formatFraction(units, UNIT_BASE);
  els.fracCurrentReadout.textContent = `Packed: ${curLabel} (${units}/${UNIT_BASE} units)`;

  if (f.lockedDenoms.length > 0) {
    els.fracConstraintMeta.textContent = `Out of stock: ${f.lockedDenoms.map((d) => `1/${d}`).join(', ')}`;
  } else {
    els.fracConstraintMeta.textContent = crates === 2 ? '2-whole crate capacity' : '1-whole crate capacity';
  }

  if (match) {
    els.fracStatusPill.className = 'xg-pill ok';
    els.fracStatusPill.textContent = '✓ Exact pack!';
  } else if (units > f.targetUnits) {
    els.fracStatusPill.className = 'xg-pill stop';
    els.fracStatusPill.textContent = 'Too full — tap a slice';
  } else {
    els.fracStatusPill.className = 'xg-pill';
    els.fracStatusPill.textContent = `${state.placedTiles.length} slice${state.placedTiles.length === 1 ? '' : 's'} packed`;
  }
}

function renderTileRack() {
  const f = state.round.fraction;
  els.tileRack.innerHTML = TILE_DENOMS.map((denom) => {
    const locked = (f.lockedDenoms || []).includes(denom);
    return `
      <button type="button" class="sg-tile-btn${locked ? ' is-locked' : ''}" data-add-denom="${denom}" data-denom="${denom}" ${locked || state.roundSolved ? 'disabled' : ''}>
        <span>1/${denom}</span>
        <span class="sg-tile-bar-track"><span class="sg-tile-bar-fill"></span></span>
        ${locked ? '<span class="sg-lock-tag">🔒 OUT</span>' : '<span style="font-size:11px;color:var(--xg-muted)">Snap</span>'}
      </button>
    `;
  }).join('');
}

function renderReceipt() {
  const r = state.round.register;
  const rows = (r.items || [])
    .map(
      (it) =>
        `<div class="sg-receipt-row"><span>${esc(it.name)}</span><span>${formatCents(it.cents)}</span></div>`
    )
    .join('');

  let footerRow = '';
  if (r.mode === 'make-change') {
    footerRow = `
      <div class="sg-receipt-row is-total"><span>Bill Total</span><span>${formatCents(r.billTotalCents)}</span></div>
      <div class="sg-receipt-row"><span>Customer Paid</span><span>$1.00</span></div>
      <div class="sg-receipt-row is-total"><span>Count Back Change</span><span>?</span></div>
    `;
  } else if (r.mode === 'receipt-sum') {
    footerRow = `<div class="sg-receipt-row is-total"><span>Receipt Total</span><span>?</span></div>`;
  } else if (r.mode === 'jammed-chute') {
    const jammedNames = r.lockedCoins.map((c) => formatCents(c)).join(', ');
    footerRow = r.paidCents
      ? `<div class="sg-receipt-row"><span>Paid $1.00 — Change Due</span><strong>${formatCents(r.targetCents)}</strong></div>
         <div class="sg-receipt-row is-total"><span>🔒 ${esc(jammedNames)} JAMMED</span><span>EXACTLY ${r.exactCoinCount} coins</span></div>`
      : `<div class="sg-receipt-row is-total"><span>🔒 ${esc(jammedNames)} JAMMED</span><span>EXACTLY ${r.exactCoinCount} coins</span></div>`;
  } else {
    footerRow = `<div class="sg-receipt-row is-total"><span>Exact Amount Due</span><span>${formatCents(r.targetCents)}</span></div>`;
  }

  els.receiptBox.innerHTML = rows + footerRow;
}

function renderCoinTray() {
  const r = state.round.register;
  const sum = placedCents();
  const count = state.placedCoins.length;
  const match = isRegisterExact();

  els.coinTray.classList.toggle('is-match', match);
  if (count === 0) {
    els.coinTray.innerHTML = '<span class="sg-tray-empty">Tap coins below to build the amount</span>';
  } else {
    els.coinTray.innerHTML = state.placedCoins
      .map(
        (cents, idx) =>
          `<button type="button" class="sg-dropped-coin c-${cents}" data-remove-coin="${idx}" title="Click to remove ${formatCents(cents)}">${cents === 100 ? '$1' : `${cents}¢`}</button>`
      )
      .join('');
  }

  const countBadge = r.exactCoinCount != null ? ` • ${count}/${r.exactCoinCount} coins` : ` • ${count} coin${count === 1 ? '' : 's'}`;
  els.regTargetPill.textContent = `Tray: ${formatCents(sum)}${countBadge}`;
  els.regTargetPill.className = `xg-pill${match ? ' ok' : ''}`;

  if (match) {
    els.regStatusPill.className = 'xg-pill ok';
    els.regStatusPill.textContent = '✓ Register ready!';
  } else if (sum > r.targetCents && r.mode !== 'receipt-sum' && r.mode !== 'make-change') {
    els.regStatusPill.className = 'xg-pill stop';
    els.regStatusPill.textContent = 'Over target — tap a coin';
  } else if (r.exactCoinCount != null && count > r.exactCoinCount) {
    els.regStatusPill.className = 'xg-pill warn';
    els.regStatusPill.textContent = `Too many coins (${count}/${r.exactCoinCount})`;
  } else {
    els.regStatusPill.className = 'xg-pill';
    els.regStatusPill.textContent = r.exactCoinCount != null ? `Need ${r.exactCoinCount} coins` : 'Building total';
  }
}

function renderChutes() {
  const r = state.round.register;
  els.chuteRow.innerHTML = COINS.map((coin) => {
    const locked = (r.lockedCoins || []).includes(coin.cents);
    return `
      <button type="button" class="sg-chute-btn${locked ? ' is-jammed' : ''}" data-add-coin="${coin.cents}" ${locked || state.roundSolved ? 'disabled' : ''}>
        <span class="sg-coin-disc c-${coin.cents}">${esc(coin.label)}</span>
        <span class="sg-coin-name">${locked ? '🔒 JAMMED' : esc(coin.name)}</span>
      </button>
    `;
  }).join('');
}

function renderAll() {
  const round = state.round;
  if (!round) return;
  els.orderIcon.textContent = round.provision.icon;
  els.orderSummary.textContent =
    round.tier === 'hard'
      ? `Order #${state.director.roundNumber}: ${round.fraction.recipeFactor} of ${round.fraction.recipeBase} ${round.provision.name} + Jammed Register`
      : `Order #${state.director.roundNumber}: ${round.provision.name} — Pack Crate & Ring Up Coins`;

  els.fracTargetPill.textContent =
    round.tier === 'hard' ? `${round.fraction.recipeFactor} of ${round.fraction.recipeBase}` : `Goal: ${round.fraction.targetLabel}`;
  els.fracTargetPill.className = `xg-pill${isFractionExact() ? ' ok' : ' warn'}`;
  els.fracPrompt.textContent = round.fraction.prompt;

  renderCrates();
  renderTileRack();
  renderReceipt();
  renderCoinTray();
  renderChutes();

  const bothReady = isFractionExact() && isRegisterExact();
  els.checkBtn.className = `xg-btn ${bothReady ? 'xg-btn-ok' : 'xg-btn-primary'}`;
  els.checkBtn.style.display = state.roundSolved ? 'none' : '';
  els.nextBtn.style.display = state.roundSolved ? '' : 'none';
  updateStatsBar();
}

function loadNextRound() {
  state.round = state.director.nextRound(generateRound, verifyRound);
  state.placedTiles = [];
  state.placedCoins = [];
  state.roundSolved = false;
  state.hadMistake = false;
  state.hintsUsed = 0;
  state.roundStartMs = Date.now();
  setFeedback('Pack the exact fraction on the left, then place the exact coins on the right!');
  renderPips(null);
  renderAll();
  if (state.ctx?.readAloud) {
    void sdk.speak(state.round.spokenPrompt);
  }
}

async function handleCheck() {
  if (state.roundSolved || !state.round) return;
  const f = state.round.fraction;
  const r = state.round.register;
  const fracOk = isFractionExact();
  const regOk = isRegisterExact();

  if (fracOk && regOk) {
    state.roundSolved = true;
    const firstTry = !state.hadMistake;
    state.director.recordOutcome(firstTry);
    state.solvedCount += 1;
    state.streak = firstTry ? state.streak + 1 : 1;

    sdk.sfx('coin-chime');
    const attempt = {
      skillId: `math.galley.${state.round.tier}`,
      itemId: state.round.signature,
      correct: true,
      firstTry,
      hints: state.hintsUsed,
      ms: Math.max(300, Date.now() - state.roundStartMs),
      at: Date.now(),
    };
    state.attempts.push(attempt);
    const payload = {
      game: SLUG,
      roundId: `${SLUG}-${Date.now()}`,
      attempts: [attempt],
    };
    sdk.queue(payload);
    const reportRes = await sdk.report(payload);
    if (typeof reportRes?.balance === 'number') {
      state.ctx.coins = reportRes.balance;
    } else if (reportRes?.awarded) {
      state.ctx.coins = (state.ctx.coins ?? 0) + reportRes.awarded;
    }

    let msg = `Order dispatched! ${f.solvedLabel || f.targetLabel} packed and ${formatCents(r.targetCents)} exact!`;
    if (state.solvedCount % MILESTONE_EVERY === 0) {
      await sdk.completeMilestone(SLUG, 15, `Quartermaster ${state.solvedCount}-Order Streak!`);
      state.ctx.coins = (state.ctx.coins ?? 0) + 15;
      msg = `★ STREAK MILESTONE! +15 Coins added! ${msg}`;
    }
    setFeedback(msg, 'ok');
    renderAll();
    void sdk.speak(state.solvedCount % MILESTONE_EVERY === 0 ? 'Awesome streak! You earned 15 coins!' : 'Order dispatched! Spot on!');
    return;
  }

  state.hadMistake = true;
  state.streak = 0;
  sdk.sfx('lock-rattle');
  state.director.recordOutcome(false);

  const curUnits = placedUnits();
  const curCents = placedCents();
  const parts = [];

  if (!fracOk) {
    if (curUnits === f.targetUnits && state.placedTiles.length < (f.minTiles || 1)) {
      parts.push('Tray needs smaller equivalent slices (not one single tile).');
    } else if (curUnits < f.targetUnits) {
      parts.push('Provision tray needs a little more to reach the target fraction.');
    } else {
      parts.push('Provision tray is over-packed — tap a slice to remove it.');
    }
  } else {
    parts.push('Provision tray is spot on!');
  }

  if (!regOk) {
    if (curCents !== r.targetCents) {
      const diff = r.targetCents - curCents;
      if (r.mode === 'receipt-sum' || r.mode === 'make-change') {
        parts.push(
          diff > 0
            ? `Register is short (${formatCents(curCents)} so far) — double-check your receipt math.`
            : `Register is too high (${formatCents(curCents)}) — remove a coin.`
        );
      } else {
        parts.push(`Register has ${formatCents(curCents)} — you need ${formatCents(r.targetCents)}.`);
      }
    } else if (r.exactCoinCount != null && state.placedCoins.length !== r.exactCoinCount) {
      parts.push(
        `Amount (${formatCents(curCents)}) is right, but you used ${state.placedCoins.length} coins instead of EXACTLY ${r.exactCoinCount}!`
      );
    }
  } else {
    parts.push('Cash register is exact!');
  }

  setFeedback(parts.join(' '), 'warn');
  updateStatsBar();
}

function handleHint() {
  if (!state.round || state.roundSolved) return;
  state.hintsUsed += 1;
  sdk.sfx('press-detent');
  if (!isFractionExact()) {
    const sol = solveFractionTray(
      state.round.fraction.targetUnits,
      state.round.fraction.allowedDenoms,
      state.round.fraction.minTiles || 1
    );
    const sample = sol ? ` Example: ${sol.slice(0, 2).map((d) => `1/${d}`).join(' + ')}...` : '';
    setFeedback(`💡 Tray Hint: ${state.round.fraction.hint}${sample}`, 'warn');
  } else if (!isRegisterExact()) {
    const sol = solveExactCoinsDP(
      state.round.register.targetCents,
      state.round.register.allowedCoins,
      state.round.register.exactCoinCount ?? null
    );
    const firstCoin = sol?.[0] ? ` Try starting with a ${formatCents(sol[0])}.` : '';
    setFeedback(`💡 Register Hint: ${state.round.register.hint}${firstCoin}`, 'warn');
  } else {
    setFeedback('Both sides are exact! Press Dispatch Order (Enter) to send it!', 'ok');
  }
}

// Event delegation
els.tileRack.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-add-denom]');
  if (!btn || btn.disabled || state.roundSolved) return;
  const denom = Number(btn.dataset.addDenom);
  const addUnits = DENOM_TO_UNITS[denom] || 0;
  const cap = (state.round.fraction.crates || 1) * UNIT_BASE;
  if (placedUnits() + addUnits > cap) {
    sdk.sfx('lock-rattle');
    setFeedback('Crate is full! Tap a snapped slice to remove it first.', 'warn');
    return;
  }
  state.placedTiles.push(denom);
  sdk.sfx('window-snap');
  renderAll();
});

els.cratesWrap.addEventListener('click', (e) => {
  const slice = e.target.closest('[data-remove-tile]');
  if (!slice || state.roundSolved) return;
  const idx = Number(slice.dataset.removeTile);
  if (idx >= 0 && idx < state.placedTiles.length) {
    state.placedTiles.splice(idx, 1);
    sdk.sfx('press-detent');
    renderAll();
  }
});

els.chuteRow.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-add-coin]');
  if (!btn || btn.disabled || state.roundSolved) return;
  const cents = Number(btn.dataset.addCoin);
  if (state.placedCoins.length >= 24) {
    sdk.sfx('lock-rattle');
    setFeedback('Coin tray is full — swap small coins for bigger ones!', 'warn');
    return;
  }
  state.placedCoins.push(cents);
  sdk.sfx('press-detent');
  renderAll();
});

els.chuteRow.addEventListener('pointerover', (e) => {
  const btn = e.target.closest('[data-add-coin]');
  if (!btn) return;
  const cents = Number(btn.dataset.addCoin);
  const coin = COINS.find((c) => c.cents === cents);
  if (coin) renderPips(coin);
});

els.chuteRow.addEventListener('focusin', (e) => {
  const btn = e.target.closest('[data-add-coin]');
  if (!btn) return;
  const cents = Number(btn.dataset.addCoin);
  const coin = COINS.find((c) => c.cents === cents);
  if (coin) renderPips(coin);
});

els.coinTray.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-remove-coin]');
  if (!btn || state.roundSolved) return;
  const idx = Number(btn.dataset.removeCoin);
  if (idx >= 0 && idx < state.placedCoins.length) {
    state.placedCoins.splice(idx, 1);
    sdk.sfx('press-detent');
    renderAll();
  }
});

els.undoTileBtn.addEventListener('click', () => {
  if (state.roundSolved || state.placedTiles.length === 0) return;
  state.placedTiles.pop();
  sdk.sfx('press-detent');
  renderAll();
});

els.clearTilesBtn.addEventListener('click', () => {
  if (state.roundSolved || state.placedTiles.length === 0) return;
  state.placedTiles = [];
  sdk.sfx('press-detent');
  renderAll();
});

els.undoCoinBtn.addEventListener('click', () => {
  if (state.roundSolved || state.placedCoins.length === 0) return;
  state.placedCoins.pop();
  sdk.sfx('press-detent');
  renderAll();
});

els.clearCoinsBtn.addEventListener('click', () => {
  if (state.roundSolved || state.placedCoins.length === 0) return;
  state.placedCoins = [];
  sdk.sfx('press-detent');
  renderAll();
});

els.readOrderBtn.addEventListener('click', () => {
  if (!state.round) return;
  sdk.sfx('press-detent');
  void sdk.speak(state.round.spokenPrompt);
});

els.hintBtn.addEventListener('click', handleHint);
els.checkBtn.addEventListener('click', () => void handleCheck());
els.nextBtn.addEventListener('click', () => {
  sdk.sfx('press-detent');
  loadNextRound();
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.altKey) {
    if (document.activeElement?.tagName === 'BUTTON') return;
    e.preventDefault();
    if (state.roundSolved) {
      sdk.sfx('press-detent');
      loadNextRound();
    } else {
      void handleCheck();
    }
  }
});

async function boot() {
  state.ctx = await sdk.ready();
  state.director = new DifficultyDirector({ slug: SLUG, sdk });
  await state.director.hydrate(state.ctx, 'math');
  state.modeBar = mountModeBar(els.topbar, state.director, {
    title: "Quartermaster's Galley",
    onTierChange: () => loadNextRound(),
  });
  sdk.onThemeChange(() => {
    renderAll();
  });
  loadNextRound();
}

void boot();
