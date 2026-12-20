import { sdk } from '/games/_sdk/xploreos-sdk.js';
import { DifficultyDirector, mountModeBar } from '/games/_sdk/procedural-director.js';
import { generateRound, verifyRound } from '/games/lunchbox-lab/generator.js';

const SHIFT_LENGTH = 3;

const topBarEl = document.getElementById('topBar');
const mascotBtn = document.getElementById('mascotBtn');
const bubbleEl = document.getElementById('bubbleText');
const orderBadgeEl = document.getElementById('orderBadge');
const equationEl = document.getElementById('equationDisplay');
const hintBoxEl = document.getElementById('hintBox');
const platesWrapEl = document.getElementById('platesWrap');
const pantryGridEl = document.getElementById('pantryGrid');
const undoBtn = document.getElementById('undoBtn');
const clearBtn = document.getElementById('clearBtn');
const serveBtn = document.getElementById('serveBtn');
const hearBtn = document.getElementById('hearBtn');
const statusBannerEl = document.getElementById('statusBanner');

let ctx = null;
let director = null;
let modeBar = null;
let round = null;
let tray = [];
let shiftOrders = 0;
let totalSolved = 0;
let hadWrongTry = false;
let roundStartedAt = Date.now();
let shiftAttempts = [];
let busy = false;

function trayTotal() {
  return tray.reduce((sum, item) => sum + item.val, 0);
}

function updateStats() {
  if (!modeBar) return;
  const coins = ctx?.coins ?? 0;
  modeBar.setStatHtml(
    `<span class="xg-pill">Shift ${shiftOrders}/${SHIFT_LENGTH}</span>` +
      `<span class="xg-pill ok">🔥 ${director.streak}</span>` +
      `<span class="xg-pill warn">🪙 ${coins}</span>`
  );
}

function setBanner(text, tone = '') {
  statusBannerEl.textContent = text;
  statusBannerEl.className = `xg-banner ${tone}`.trim();
}

function buildStackHtml(items, removable) {
  const shown = items.slice(-14);
  const hiddenCount = Math.max(0, items.length - shown.length);
  const slices = shown
    .map((item, idx) => {
      const realIdx = idx + hiddenCount;
      const tilt = ((realIdx % 3) - 1) * 1.4;
      if (removable) {
        return `<button type="button" class="ll-slice" data-remove="${realIdx}" style="--slice-color:${item.color};--slice-tilt:${tilt}deg" title="Tap to remove ${item.short}">
          <span class="ll-slice-emoji">${item.emoji}</span>
          <span class="ll-slice-name">${item.short}</span>
          <span class="ll-slice-val">+${item.val}</span>
        </button>`;
      }
      return `<div class="ll-slice is-static" style="--slice-color:${item.color};--slice-tilt:${tilt}deg">
        <span class="ll-slice-emoji">${item.emoji}</span>
        <span class="ll-slice-name">${item.short}</span>
        <span class="ll-slice-val">+${item.val}</span>
      </div>`;
    })
    .join('');

  const overflowNote = hiddenCount > 0 ? `<div class="ll-overflow">+${hiddenCount} more below</div>` : '';
  return `<div class="ll-bun ll-bun-top"></div><div class="ll-slices">${slices}${overflowNote}</div><div class="ll-bun ll-bun-bot"></div>`;
}

function renderPlates() {
  const sum = trayTotal();
  const isCompare = round.kind === 'balance' || round.kind === 'inequality';
  const isMissing = round.kind === 'missing-addend';
  const wobbleClass =
    sum > round.target
      ? 'is-wobble-hard'
      : tray.length >= 6
        ? 'is-wobble-soft'
        : '';

  if (isCompare) {
    const diffNow = sum - round.refTotal;
    const cmpSymbol = diffNow === 0 ? '=' : diffNow > 0 ? '>' : '<';
    const diffLabel =
      diffNow === 0
        ? 'Balanced!'
        : diffNow > 0
          ? `Your Stack is +${diffNow} higher`
          : `Your Stack is ${Math.abs(diffNow)} lower`;

    const refFirst = round.kind === 'balance';
    const refPlate = `
      <div class="ll-plate-col">
        <div class="ll-plate-header">
          <span>${round.refLabel}</span>
          <strong class="ll-plate-num">${round.kind === 'balance' ? '?' : round.refTotal}</strong>
        </div>
        <div class="ll-stack-stage">${buildStackHtml(round.refStack, false)}</div>
        <div class="ll-platter"></div>
      </div>`;
    const userPlate = `
      <div class="ll-plate-col is-active-plate">
        <div class="ll-plate-header">
          <span>${round.kind === 'balance' ? 'Stack B (Yours)' : 'Stack A (Yours)'}</span>
          <strong class="ll-plate-num" data-testid="tray-total">${sum}</strong>
        </div>
        <div class="ll-stack-stage ${wobbleClass}">${buildStackHtml(tray, true)}</div>
        <div class="ll-platter is-primary"></div>
      </div>`;

    const leftHtml = refFirst ? refPlate : userPlate;
    const rightHtml = refFirst ? userPlate : refPlate;
    const midSymbol = refFirst
      ? round.refTotal === sum
        ? '='
        : round.refTotal > sum
          ? '>'
          : '<'
      : cmpSymbol;

    platesWrapEl.className = 'll-plates-grid is-dual';
    platesWrapEl.innerHTML = `${leftHtml}
      <div class="ll-compare-hub">
        <div class="ll-compare-sign">${midSymbol}</div>
        <div class="ll-compare-note">${round.kind === 'balance' ? (sum === round.refTotal ? 'Exact Match!' : 'Keep Stacking') : diffLabel}</div>
      </div>
      ${rightHtml}`;
    return;
  }

  if (isMissing) {
    platesWrapEl.className = 'll-plates-grid is-dual';
    platesWrapEl.innerHTML = `
      <div class="ll-plate-col">
        <div class="ll-plate-header">
          <span>${round.refLabel}</span>
          <strong class="ll-plate-num">${round.a}</strong>
        </div>
        <div class="ll-stack-stage">${buildStackHtml(round.refStack, false)}</div>
        <div class="ll-platter"></div>
      </div>
      <div class="ll-compare-hub">
        <div class="ll-compare-sign">+</div>
        <div class="ll-compare-note">${round.a} + ${sum} = <strong>${round.a + sum}</strong></div>
        <div class="ll-goal-chip">Goal: ${round.total}</div>
      </div>
      <div class="ll-plate-col is-active-plate">
        <div class="ll-plate-header">
          <span>Missing Piece (?)</span>
          <strong class="ll-plate-num" data-testid="tray-total">${sum}</strong>
        </div>
        <div class="ll-stack-stage ${wobbleClass}">${buildStackHtml(tray, true)}</div>
        <div class="ll-platter is-primary"></div>
      </div>`;
    return;
  }

  platesWrapEl.className = 'll-plates-grid is-single';
  platesWrapEl.innerHTML = `
    <div class="ll-plate-col is-active-plate">
      <div class="ll-plate-header">
        <span>Your Sandwich Plate</span>
        <strong class="ll-plate-num" data-testid="tray-total">${sum}</strong>
      </div>
      <div class="ll-stack-stage ${wobbleClass}">${buildStackHtml(tray, true)}</div>
      <div class="ll-platter is-primary"></div>
    </div>`;
}

function renderPantry() {
  pantryGridEl.innerHTML = round.pantry
    .map(
      (snack, idx) => `
      <button type="button" class="xg-btn ll-snack-btn" data-snack="${snack.id}" style="--snack-accent:${snack.color}">
        <span class="ll-snack-key">${idx + 1}</span>
        <span class="ll-snack-emoji">${snack.emoji}</span>
        <span class="ll-snack-name">${snack.name}</span>
        <span class="ll-snack-val">+${snack.val}</span>
      </button>`
    )
    .join('');
}

function renderHint(forceShow = false) {
  if (!forceShow && !hadWrongTry) {
    hintBoxEl.hidden = true;
    return;
  }
  hintBoxEl.hidden = false;
  let visual = '';
  if (round.tier === 'core' && round.target <= 20) {
    const filled = Math.min(20, round.target);
    const cells = Array.from({ length: 20 }, (_, i) => `<span class="ll-tf-cell ${i < filled ? 'is-on' : ''}"></span>`).join('');
    visual = `<div class="ll-tenframe" aria-hidden="true">${cells}</div>`;
  }
  hintBoxEl.innerHTML = `<div class="ll-hint-title">Chef Tip</div><div>${round.hintText}</div>${visual}`;
}

function loadNextRound(speakNow = true) {
  busy = false;
  hadWrongTry = false;
  roundStartedAt = Date.now();
  round = director.nextRound(generateRound, verifyRound);
  tray = [...round.startStack];

  mascotBtn.textContent = round.customer.emoji;
  mascotBtn.setAttribute('aria-label', `Tickle ${round.customer.name}`);
  orderBadgeEl.textContent = `${round.customer.name}'s ${round.dishTitle}`;
  equationEl.textContent = round.equation;
  bubbleEl.textContent = round.prompt;
  setBanner('Tap snacks to stack, or tap a slice on the plate to remove it.', '');

  renderPantry();
  renderPlates();
  renderHint(false);
  updateStats();

  if (speakNow && ctx?.readAloud !== false) {
    void sdk.speak(round.spoken);
  }
}

function addSnackById(id) {
  if (busy || !round) return;
  const snack = round.pantry.find((s) => s.id === id);
  if (!snack) return;
  tray.push(snack);
  sdk.sfx('press-detent');
  renderPlates();

  const sum = trayTotal();
  if (sum > round.target + 12) {
    mascotBtn.textContent = '🙈';
    setBanner('Whoa! Towering sky-high! Tap any slice on the plate to take some off.', 'warn');
  }
}

async function handleServe() {
  if (busy || !round) return;
  const sum = trayTotal();
  const ok = sum === round.target;

  shiftAttempts.push({
    skillId: round.skillId,
    itemId: round.signature,
    correct: ok,
    firstTry: ok && !hadWrongTry,
    hints: hadWrongTry ? 1 : 0,
    ms: Math.max(250, Date.now() - roundStartedAt),
    at: Date.now(),
  });

  if (!ok) {
    hadWrongTry = true;
    sdk.sfx('lock-rattle');
    mascotBtn.textContent = sum < round.target ? '🥺' : '🤯';
    const deltaMsg =
      round.kind === 'missing-addend'
        ? `${round.a} + ${sum} makes ${round.a + sum}, not ${round.total}!`
        : sum < round.target
          ? `Plate has ${sum} — that tummy needs more snacks!`
          : `Whoa! ${sum} is too tall — pop off a few slices!`;
    bubbleEl.textContent = deltaMsg;
    setBanner(deltaMsg, 'warn');
    renderHint(true);
    if (ctx?.readAloud !== false) void sdk.speak(deltaMsg);
    return;
  }

  busy = true;
  totalSolved += 1;
  shiftOrders += 1;
  director.recordOutcome(!hadWrongTry);
  sdk.sfx('coin-chime');
  mascotBtn.textContent = '😋';

  const solvedText =
    round.kind === 'missing-addend'
      ? `Yum! ${round.a} + ${round.target} = ${round.total}!`
      : round.kind === 'inequality'
        ? `Perfect platter! Stack A (${round.target}) is ${round.diff} ${round.cmp === '>' ? 'more' : 'less'} than Stack B (${round.refTotal})!`
        : `CHOMP! Exact order: ${round.target}!`;
  bubbleEl.textContent = solvedText;
  setBanner(solvedText, 'ok');
  updateStats();

  if (shiftOrders >= SHIFT_LENGTH) {
    const roundPayload = {
      game: 'lunchbox-lab',
      roundId: `lunchbox-${Date.now()}`,
      attempts: shiftAttempts,
    };
    sdk.queue(roundPayload);
    const rep = await sdk.report(roundPayload);
    if (typeof rep?.balance === 'number') ctx.coins = rep.balance;
    else if (rep?.awarded) ctx.coins = (ctx.coins ?? 0) + rep.awarded;
    await sdk.completeMilestone('lunchbox-lab', 15, `Lunch Shift #${Math.ceil(totalSolved / SHIFT_LENGTH)} Complete!`);
    shiftOrders = 0;
    shiftAttempts = [];
    setBanner('🏆 Lunch Shift Complete! +15 Magic Coins earned! Ready for fresh orders!', 'ok');
    updateStats();
    if (ctx?.readAloud !== false) void sdk.speak(`Amazing chef! ${solvedText} You earned fifteen coins!`);
    window.setTimeout(() => {
      sdk.sfx('window-snap');
      loadNextRound(true);
    }, 2000);
    return;
  }

  if (ctx?.readAloud !== false) void sdk.speak(solvedText);
  window.setTimeout(() => {
    sdk.sfx('window-snap');
    loadNextRound(true);
  }, 1500);
}

// Event delegation
pantryGridEl.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-snack]');
  if (btn) addSnackById(btn.dataset.snack);
});

pantryGridEl.addEventListener(
  'pointerenter',
  (e) => {
    if (e.target.closest?.('.ll-snack-btn')) sdk.sfx('hover-tick');
  },
  true
);

platesWrapEl.addEventListener('click', (e) => {
  if (busy) return;
  const slice = e.target.closest('[data-remove]');
  if (!slice) return;
  const idx = Number(slice.dataset.remove);
  if (Number.isInteger(idx) && idx >= 0 && idx < tray.length) {
    tray.splice(idx, 1);
    sdk.sfx('press-detent');
    renderPlates();
  }
});

undoBtn.addEventListener('click', () => {
  if (busy || tray.length === 0) return;
  tray.pop();
  sdk.sfx('press-detent');
  renderPlates();
});

clearBtn.addEventListener('click', () => {
  if (busy) return;
  tray = round.kind === 'sub' ? [...round.startStack] : [];
  sdk.sfx('window-snap');
  renderPlates();
  setBanner(round.kind === 'sub' ? 'Reset plate to starting stack!' : 'Plate cleared!', '');
});

serveBtn.addEventListener('click', () => void handleServe());

hearBtn.addEventListener('click', () => {
  sdk.sfx('press-detent');
  if (round) void sdk.speak(round.spoken);
});

mascotBtn.addEventListener('click', () => {
  sdk.sfx('press-detent');
  mascotBtn.textContent = '🤪';
  const msg = `Hehe! ${round?.customer?.name || 'Frankie'} says watch the chef hat!`;
  bubbleEl.textContent = msg;
  if (ctx?.readAloud !== false) void sdk.speak(msg);
});

window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (!round || busy) return;
  if (e.key >= '1' && e.key <= '6') {
    const idx = Number(e.key) - 1;
    if (round.pantry[idx]) {
      e.preventDefault();
      addSnackById(round.pantry[idx].id);
    }
  } else if (e.key === 'Backspace') {
    e.preventDefault();
    if (tray.length > 0) {
      tray.pop();
      sdk.sfx('press-detent');
      renderPlates();
    }
  } else if (e.key === 'Enter') {
    e.preventDefault();
    void handleServe();
  }
});

async function boot() {
  ctx = await sdk.ready();
  director = new DifficultyDirector({ slug: 'lunchbox-lab', sdk });
  await director.hydrate(ctx, 'math');

  modeBar = mountModeBar(topBarEl, director, {
    title: "🐶 Frankie's Lunchbox Lab",
    onTierChange: () => {
      sdk.sfx('window-snap');
      loadNextRound(true);
    },
  });

  loadNextRound(true);
}

void boot();
