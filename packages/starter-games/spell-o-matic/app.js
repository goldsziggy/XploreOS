import { sdk } from '/games/_sdk/xploreos-sdk.js';
import { DifficultyDirector, mountModeBar } from '/games/_sdk/procedural-director.js';
import { generateRound, verifyRound, TOTAL_WORD_COUNT } from '/games/spell-o-matic/generator.js';

const BATCH_SIZE = 5;

const topBarEl = document.getElementById('topBar');
const hootBtn = document.getElementById('hootBtn');
const bubbleEl = document.getElementById('hootBubble');
const badgeEl = document.getElementById('categoryBadge');
const transformEl = document.getElementById('transformBanner');
const contraptionEl = document.getElementById('contraptionBox');
const chuteEl = document.getElementById('chuteEmoji');
const fxLayerEl = document.getElementById('misfireFx');
const wordSlotsEl = document.getElementById('wordSlots');
const choicesEl = document.getElementById('letterChoices');
const hearBtn = document.getElementById('hearBtn');
const statusEl = document.getElementById('statusBanner');

let ctx = null;
let director = null;
let modeBar = null;
let round = null;
let batchDone = 0;
let totalSolved = 0;
let hadWrongTry = false;
let roundStartedAt = Date.now();
let batchAttempts = [];
let busy = false;

function updateStats() {
  if (!modeBar) return;
  const coins = ctx?.coins ?? 0;
  modeBar.setStatHtml(
    `<span class="xg-pill">Invention ${batchDone}/${BATCH_SIZE}</span>` +
      `<span class="xg-pill ok">🔥 ${director.streak}</span>` +
      `<span class="xg-pill warn">🪙 ${coins}</span>`
  );
}

function triggerMisfire(opt) {
  contraptionEl.classList.remove('fx-sproing', 'fx-smoke', 'fx-splat', 'fx-bubble-burst', 'fx-confetti-pop');
  void contraptionEl.offsetWidth;
  contraptionEl.classList.add(`fx-${opt.misfireAnim}`);

  const bursts = {
    sproing: ['💥', '⚡', '🔧'],
    smoke: ['💨', '☁️', '⚙️'],
    splat: ['💦', '🟢', '💫'],
    'bubble-burst': ['🫧', '✨', '🫧'],
    'confetti-pop': ['🎉', '🎺', '✨'],
  };
  const icons = bursts[opt.misfireAnim] || ['💨', '⚙️', '💥'];
  fxLayerEl.innerHTML = icons
    .map((ic, i) => `<span class="sm-particle p-${i}">${ic}</span>`)
    .join('');
}

function renderSlots(fillToken = '?', stateClass = '') {
  const parts = [];
  for (const ch of round.prefix) {
    parts.push(`<div class="sm-slot">${ch}</div>`);
  }
  parts.push(
    `<div class="sm-slot is-target ${stateClass}" id="targetSlot" style="--chunk-len:${Math.max(1, round.answer.length)}">${fillToken}</div>`
  );
  for (const ch of round.suffix) {
    parts.push(`<div class="sm-slot">${ch}</div>`);
  }
  wordSlotsEl.innerHTML = parts.join('');
}

function loadNextRound(speakNow = true) {
  busy = false;
  hadWrongTry = false;
  roundStartedAt = Date.now();
  round = director.nextRound(generateRound, verifyRound);

  contraptionEl.classList.remove('fx-sproing', 'fx-smoke', 'fx-splat', 'fx-bubble-burst', 'fx-confetti-pop', 'is-success');
  fxLayerEl.innerHTML = '';
  badgeEl.textContent = `${round.badge} · ${TOTAL_WORD_COUNT}-Word Bank`;
  chuteEl.textContent = round.emoji;
  bubbleEl.textContent = round.clue;
  statusEl.textContent = 'Pick the missing letter or sound chunk (or press keys 1–4)!';
  statusEl.className = 'xg-banner';

  if (round.baseWord && round.baseWord !== round.word) {
    transformEl.hidden = false;
    transformEl.innerHTML = `<span class="sm-base-word">${round.baseWord}</span> <span class="sm-arrow">➜</span> <span class="sm-magic-tag">Magic-E Morph!</span>`;
  } else {
    transformEl.hidden = true;
    transformEl.innerHTML = '';
  }

  renderSlots('?', '');

  choicesEl.innerHTML = round.options
    .map(
      (opt, idx) => `
      <button type="button" class="xg-btn sm-choice-btn" data-opt="${idx}">
        <span class="sm-key-hint">${idx + 1}</span>
        <span class="sm-token">${opt.token}</span>
      </button>`
    )
    .join('');

  updateStats();
  if (speakNow && ctx?.readAloud !== false) {
    void sdk.speak(round.spoken);
  }
}

async function pickOption(idx) {
  if (busy || !round) return;
  const opt = round.options[idx];
  if (!opt) return;

  batchAttempts.push({
    skillId: round.skillId,
    itemId: round.signature,
    correct: opt.correct,
    firstTry: opt.correct && !hadWrongTry,
    hints: hadWrongTry ? 1 : 0,
    ms: Math.max(200, Date.now() - roundStartedAt),
    at: Date.now(),
    extra: { key: opt.token, expected: round.answer },
  });

  if (!opt.correct) {
    hadWrongTry = true;
    sdk.sfx('lock-rattle');
    renderSlots(opt.token, 'is-wrong');
    chuteEl.textContent = opt.gagEmoji;
    bubbleEl.textContent = opt.gagText;
    statusEl.textContent = `Contraption misfire! Try another piece to spell ${round.word.length}-letter invention!`;
    statusEl.className = 'xg-banner stop';
    triggerMisfire(opt);
    if (ctx?.readAloud !== false) void sdk.speak(opt.gagText);
    return;
  }

  busy = true;
  batchDone += 1;
  totalSolved += 1;
  director.recordOutcome(!hadWrongTry);
  sdk.sfx('coin-chime');

  contraptionEl.classList.add('is-success');
  renderSlots(opt.token, 'is-correct');
  chuteEl.textContent = round.emoji;
  const winLine = `BINGO-BONGO! ${round.word}! The Spell-O-Matic works!`;
  bubbleEl.textContent = winLine;
  statusEl.textContent = `Built "${round.word}"!`;
  statusEl.className = 'xg-banner ok';
  updateStats();

  if (batchDone >= BATCH_SIZE) {
    const payload = {
      game: 'spell-o-matic',
      roundId: `spell-${Date.now()}`,
      attempts: batchAttempts,
    };
    sdk.queue(payload);
    const rep = await sdk.report(payload);
    if (typeof rep?.balance === 'number') ctx.coins = rep.balance;
    else if (rep?.awarded) ctx.coins = (ctx.coins ?? 0) + rep.awarded;
    await sdk.completeMilestone('spell-o-matic', 15, `Word Invention Batch #${Math.ceil(totalSolved / BATCH_SIZE)}!`);
    batchDone = 0;
    batchAttempts = [];
    statusEl.textContent = '🏆 +15 Magic Coins minted! Loading fresh blueprints!';
    updateStats();
    if (ctx?.readAloud !== false) void sdk.speak(`Hooray! ${round.word.toLowerCase()}! You earned fifteen coins!`);
    window.setTimeout(() => {
      sdk.sfx('window-snap');
      loadNextRound(true);
    }, 1900);
    return;
  }

  if (ctx?.readAloud !== false) void sdk.speak(`Awesome! ${round.word.toLowerCase()}!`);
  window.setTimeout(() => {
    sdk.sfx('window-snap');
    loadNextRound(true);
  }, 1350);
}

choicesEl.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-opt]');
  if (btn) void pickOption(Number(btn.dataset.opt));
});

choicesEl.addEventListener(
  'pointerenter',
  (e) => {
    if (e.target.closest?.('.sm-choice-btn')) sdk.sfx('hover-tick');
  },
  true
);

hearBtn.addEventListener('click', () => {
  sdk.sfx('press-detent');
  if (round) void sdk.speak(round.spoken);
});

hootBtn.addEventListener('click', () => {
  sdk.sfx('press-detent');
  const gags = [
    'HOO-HOO! Careful, last Tuesday that lever turned my feathers into spaghetti!',
    'HOO-HOO! Keep those brass gears oiled with super phonics!',
    'WHOA-HOO! Silent E is my favorite magic wand in the lab!',
  ];
  const msg = gags[Math.floor(Math.random() * gags.length)];
  bubbleEl.textContent = msg;
  if (ctx?.readAloud !== false) void sdk.speak(msg);
});

window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (!round || busy) return;
  if (e.key >= '1' && e.key <= '4') {
    const idx = Number(e.key) - 1;
    if (idx < round.options.length) {
      e.preventDefault();
      void pickOption(idx);
    }
  } else if (e.key === ' ') {
    e.preventDefault();
    sdk.sfx('press-detent');
    void sdk.speak(round.spoken);
  }
});

async function boot() {
  ctx = await sdk.ready();
  director = new DifficultyDirector({ slug: 'spell-o-matic', sdk });
  await director.hydrate(ctx, 'reading');

  modeBar = mountModeBar(topBarEl, director, {
    title: "🦉 Professor Hoot's Spell-O-Matic",
    onTierChange: () => {
      sdk.sfx('window-snap');
      loadNextRound(true);
    },
  });

  loadNextRound(true);
}

void boot();
