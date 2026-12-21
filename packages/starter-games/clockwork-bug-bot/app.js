import { sdk } from '/games/_sdk/xploreos-sdk.js';
import { DifficultyDirector, mountModeBar } from '/games/_sdk/procedural-director.js';
import { generateRound, verifyRound, formatClock, DIRS } from '/games/clockwork-bug-bot/generator.js';
import { mountBugLab } from './bug-lab.js';

const APP_SLUG = 'clockwork-bug-bot';

const DIR_BY_CMD = Object.fromEntries(DIRS.map((d) => [d.cmd, d]));
const QUESTS_PER_MILESTONE = 2;

const topBarEl = document.getElementById('topBar');
const phaseBadgeEl = document.getElementById('phaseBadge');
const clockBadgeEl = document.getElementById('clockBadge');
const botBubbleEl = document.getElementById('botBubble');
const clockSvgEl = document.getElementById('clockSvg');
const clockTicksEl = document.getElementById('clockTicks');
const hourHandEl = document.getElementById('hourHand');
const minHandEl = document.getElementById('minHand');
const digitalHintEl = document.getElementById('digitalHint');
const clockControlsEl = document.getElementById('clockControls');
const hearClockBtn = document.getElementById('hearClockBtn');
const gridEl = document.getElementById('gridBoard');
const gridMetaEl = document.getElementById('gridMeta');
const queueBarEl = document.getElementById('queueBar');
const loopPanelEl = document.getElementById('loopPanel');
const loopCountSel = document.getElementById('loopCount');
const loopDraftEl = document.getElementById('loopDraft');
const loopAddBtn = document.getElementById('loopAddBtn');
const loopClearBtn = document.getElementById('loopClearBtn');
const marchBtn = document.getElementById('marchBtn');
const clearQueueBtn = document.getElementById('clearQueueBtn');
const undoQueueBtn = document.getElementById('undoQueueBtn');
const statusBannerEl = document.getElementById('statusBanner');
const classicViewEl = document.getElementById('classicView');
const bugLabViewEl = document.getElementById('bugLabView');
const modeToggleEl = document.getElementById('modeToggle');
const modeHintEl = document.getElementById('modeHint');

let gameMode = 'classic'; // 'classic' | 'buglab'
let bugLab = null;

let ctx = null;
let director = null;
let modeBar = null;
let round = null;

let curHour = 12;
let curMin = 0;
let clockUnlocked = false;
let draggingHand = null; // 'minute' | 'hour' | null

let bot = { x: 0, y: 0, hasKey: false, bridgeFlipped: false, splatted: false };
let program = []; // [{ type:'step', cmd:'R' } | { type:'repeat', count:3, seq:['R','D'] }]
let recordingLoop = false;
let loopDraft = [];
let running = false;
let hadMistake = false;
let questAttempts = [];
let completedQuests = 0;
let roundStartedAt = Date.now();

function buildClockFaceTicks() {
  let html = '';
  for (let i = 0; i < 60; i += 1) {
    const angle = ((i * 6 - 90) * Math.PI) / 180;
    const isHour = i % 5 === 0;
    const r1 = isHour ? 74 : 81;
    const r2 = 88;
    const x1 = 100 + r1 * Math.cos(angle);
    const y1 = 100 + r1 * Math.sin(angle);
    const x2 = 100 + r2 * Math.cos(angle);
    const y2 = 100 + r2 * Math.sin(angle);
    html += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="currentColor" stroke-opacity="${isHour ? '0.85' : '0.32'}" stroke-width="${isHour ? '3' : '1.4'}" stroke-linecap="round"/>`;
  }
  for (let h = 1; h <= 12; h += 1) {
    const angle = ((h * 30 - 90) * Math.PI) / 180;
    const x = 100 + 60 * Math.cos(angle);
    const y = 100 + 60 * Math.sin(angle) + 5;
    html += `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" font-size="14" font-weight="800" fill="currentColor">${h}</text>`;
  }
  clockTicksEl.innerHTML = html;
}

function updateStats() {
  if (!modeBar) return;
  const coins = ctx?.coins ?? 0;
  modeBar.setStatHtml(
    `<span class="xg-pill">Quests ${completedQuests}</span>` +
      `<span class="xg-pill ok">🔥 ${director.streak}</span>` +
      `<span class="xg-pill warn">🪙 ${coins}</span>`
  );
}

function setBanner(text, tone = '') {
  statusBannerEl.textContent = text;
  statusBannerEl.className = `xg-banner ${tone}`.trim();
}

function renderClock() {
  const hAngle = ((curHour % 12) + curMin / 60) * 30 - 90;
  const mAngle = (curMin / 60) * 360 - 90;
  hourHandEl.setAttribute('x2', (100 + 42 * Math.cos((hAngle * Math.PI) / 180)).toFixed(1));
  hourHandEl.setAttribute('y2', (100 + 42 * Math.sin((hAngle * Math.PI) / 180)).toFixed(1));
  minHandEl.setAttribute('x2', (100 + 68 * Math.cos((mAngle * Math.PI) / 180)).toFixed(1));
  minHandEl.setAttribute('y2', (100 + 68 * Math.sin((mAngle * Math.PI) / 180)).toFixed(1));
  digitalHintEl.textContent = `Clock: ${formatClock(curHour, curMin)}`;
}

function renderClockButtons() {
  const step = round.clock.minuteStep;
  clockControlsEl.innerHTML =
    step === 30
      ? `
        <button type="button" class="xg-btn xg-btn-sm" data-clock="h-1">🕐 −1 Hr</button>
        <button type="button" class="xg-btn xg-btn-sm" data-clock="h+1">🕐 +1 Hr</button>
        <button type="button" class="xg-btn xg-btn-sm" data-clock="m+30">🕧 +30 Min</button>
        <button type="button" class="xg-btn xg-btn-sm xg-btn-ok" data-clock="ring" data-testid="ring-bell-btn">🔔 Ring Bell!</button>
      `
      : `
        <button type="button" class="xg-btn xg-btn-sm" data-clock="h-1">−1 Hr</button>
        <button type="button" class="xg-btn xg-btn-sm" data-clock="h+1">+1 Hr</button>
        <button type="button" class="xg-btn xg-btn-sm" data-clock="m-5">−5 Min</button>
        <button type="button" class="xg-btn xg-btn-sm" data-clock="m+5">+5 Min</button>
        <button type="button" class="xg-btn xg-btn-sm" data-clock="m+15">+15 Min</button>
        <button type="button" class="xg-btn xg-btn-sm xg-btn-ok" data-clock="ring" data-testid="ring-bell-btn">🔔 Ring Bell!</button>
      `;
}

function resetBotToStart() {
  const { start, key } = round.grid;
  bot = {
    x: start.x,
    y: start.y,
    hasKey: !key || (start.x === key.x && start.y === key.y),
    bridgeFlipped: false,
    splatted: false,
  };
}

function renderGrid() {
  const { size, goal, mud, key, door, bridges, crank } = round.grid;
  const mudSet = new Set(mud.map((p) => `${p.x},${p.y}`));
  const bridgeMap = new Map(bridges.map((b) => [`${b.x},${b.y}`, b.axis]));

  gridEl.style.gridTemplateColumns = `repeat(${size}, minmax(0, 1fr))`;
  const cells = [];

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const k = `${x},${y}`;
      const isBot = bot.x === x && bot.y === y;
      const isGoal = goal.x === x && goal.y === y;
      const isMud = mudSet.has(k);
      const isKey = key && !bot.hasKey && key.x === x && key.y === y;
      const isDoor = door && door.x === x && door.y === y;
      const isCrank = crank && crank.x === x && crank.y === y;
      const bridgeAxisRaw = bridgeMap.get(k);
      const bridgeAxis = bridgeAxisRaw ? (bot.bridgeFlipped ? (bridgeAxisRaw === 'H' ? 'V' : 'H') : bridgeAxisRaw) : null;

      let cls = 'cb-cell';
      let content = '';
      if (isMud) {
        cls += ' is-mud';
        content = '💩';
      } else if (isDoor) {
        cls += bot.hasKey ? ' is-door-open' : ' is-door-locked';
        content = bot.hasKey ? '🔓' : '🚪';
      } else if (bridgeAxis) {
        cls += ` is-bridge is-bridge-${bridgeAxis.toLowerCase()}`;
        content = bridgeAxis === 'H' ? '═' : '║';
      } else if (isCrank) {
        cls += ' is-crank';
        content = '⚙️';
      } else if (isKey) {
        cls += ' is-key';
        content = '🔑';
      } else if (isGoal) {
        cls += ' is-goal';
        content = '🌰';
      }

      if (isBot) {
        cls += ' is-bot';
        content = bot.splatted ? '😵‍💫' : '🪲';
      }

      cells.push(`<div class="${cls}" title="${k}">${content}</div>`);
    }
  }
  gridEl.innerHTML = cells.join('');

  const legend = [`${size}×${size} Grid`, `Best: ${round.shortestSteps} steps`];
  if (key) legend.push(bot.hasKey ? '🔑 Key Collected!' : '🔑 Grab Key → Unlock 🚪');
  if (bridges.length) legend.push('═ / ║ Bridge (cross aligned)');
  if (crank) legend.push('⚙️ Crank flips bridges');
  gridMetaEl.textContent = legend.join(' · ');
}

function expandProgram() {
  const flat = [];
  for (const item of program) {
    if (item.type === 'step') flat.push(item.cmd);
    else if (item.type === 'repeat') {
      for (let r = 0; r < item.count; r += 1) {
        for (const c of item.seq) flat.push(c);
      }
    }
  }
  return flat;
}

function renderQueue() {
  if (program.length === 0) {
    queueBarEl.innerHTML = '<span class="cb-queue-empty">Add arrow commands below to program Sir Clanks!</span>';
  } else {
    queueBarEl.innerHTML = program
      .map((item, idx) => {
        if (item.type === 'step') {
          return `<span class="cb-q-chip" data-idx="${idx}">${DIR_BY_CMD[item.cmd].arrow}</span>`;
        }
        const arrows = item.seq.map((c) => DIR_BY_CMD[c].arrow).join('');
        return `<span class="cb-q-chip is-loop" data-idx="${idx}">REPEAT ${item.count}× [${arrows}]</span>`;
      })
      .join('');
  }

  loopPanelEl.hidden = !round.allowLoops;
  if (round.allowLoops) {
    loopDraftEl.textContent = loopDraft.length
      ? loopDraft.map((c) => DIR_BY_CMD[c].arrow).join(' ')
      : 'Tap arrows while recording loop';
    loopAddBtn.disabled = loopDraft.length === 0;
  }
}

function loadNextRound(speakNow = true) {
  running = false;
  clockUnlocked = false;
  hadMistake = false;
  program = [];
  loopDraft = [];
  recordingLoop = false;
  roundStartedAt = Date.now();

  round = director.nextRound(generateRound, verifyRound);
  curHour = round.clock.initialHour;
  curMin = round.clock.initialMinute;
  resetBotToStart();

  phaseBadgeEl.textContent = 'Step 1: Set the Clock Tower!';
  phaseBadgeEl.className = 'xg-pill warn';
  clockBadgeEl.textContent = round.clock.badge;
  botBubbleEl.textContent = round.clock.prompt;
  setBanner('Drag the clock hands or tap the step buttons, then click Ring Bell!', '');

  renderClockButtons();
  renderClock();
  renderGrid();
  renderQueue();
  updateStats();

  if (speakNow && ctx?.readAloud !== false) {
    void sdk.speak(round.clock.spoken);
  }
}

function checkClock() {
  if (running) return;
  const ok = curHour === round.clock.targetHour && curMin === round.clock.targetMinute;
  questAttempts.push({
    skillId: round.skillId,
    itemId: `${round.signature}:clock`,
    correct: ok,
    firstTry: ok && !hadMistake,
    hints: hadMistake ? 1 : 0,
    ms: Math.max(250, Date.now() - roundStartedAt),
    at: Date.now(),
  });

  if (ok) {
    clockUnlocked = true;
    sdk.sfx('coin-chime');
    phaseBadgeEl.textContent = 'Step 2: Program Sir Clanks to the Golden Acorn! 🌰';
    phaseBadgeEl.className = 'xg-pill ok';
    const msg = `DING-DONG ${formatClock(curHour, curMin)}! Springs wound! Guide me to the Golden Acorn!`;
    botBubbleEl.textContent = msg;
    setBanner(
      round.allowLoops
        ? 'Clock unlocked! Use arrows or REPEAT N loop blocks, then press March!'
        : 'Clock unlocked! Queue arrows to steer around obstacles, then press March!',
      'ok'
    );
    if (ctx?.readAloud !== false) void sdk.speak(msg);
  } else {
    hadMistake = true;
    sdk.sfx('lock-rattle');
    const msg = `SPROING! Clock shows ${formatClock(curHour, curMin)}. Re-check the target time and ring again!`;
    botBubbleEl.textContent = msg;
    setBanner(msg, 'warn');
    if (ctx?.readAloud !== false) void sdk.speak(msg);
  }
}

function pushCommand(cmd) {
  if (running) return;
  if (!clockUnlocked) {
    sdk.sfx('lock-rattle');
    botBubbleEl.textContent = 'Ring the Clock Tower bell on the left first to wind up my clockwork springs!';
    setBanner('Unlock Step 1 (Clock Tower) before programming arrows!', 'warn');
    return;
  }
  sdk.sfx('press-detent');
  if (recordingLoop && round.allowLoops) {
    if (loopDraft.length < 4) loopDraft.push(cmd);
    renderQueue();
    return;
  }
  if (expandProgram().length < 24) {
    program.push({ type: 'step', cmd });
    renderQueue();
  }
}

async function runBot() {
  if (running) return;
  if (!clockUnlocked) {
    sdk.sfx('lock-rattle');
    setBanner('Set the clock and press Ring Bell first!', 'warn');
    return;
  }
  const steps = expandProgram();
  if (steps.length === 0) {
    sdk.sfx('lock-rattle');
    setBanner('Queue some arrow steps before marching!', 'warn');
    return;
  }

  running = true;
  resetBotToStart();
  renderGrid();

  const { size, goal, mud, key, door, bridges, crank } = round.grid;
  const mudSet = new Set(mud.map((p) => `${p.x},${p.y}`));
  const bridgeMap = new Map(bridges.map((b) => [`${b.x},${b.y}`, b.axis]));

  const failRun = (reason) => {
    bot.splatted = true;
    hadMistake = true;
    sdk.sfx('lock-rattle');
    renderGrid();
    botBubbleEl.textContent = reason;
    setBanner(reason, 'stop');
    questAttempts.push({
      skillId: round.logicSkillId,
      itemId: `${round.signature}:grid`,
      correct: false,
      firstTry: false,
      hints: 1,
      ms: Math.max(300, Date.now() - roundStartedAt),
      at: Date.now(),
    });
    running = false;
  };

  for (const cmd of steps) {
    await new Promise((r) => window.setTimeout(r, 280));
    const d = DIR_BY_CMD[cmd];
    if (!d) continue;

    // Check exit orientation if standing on a bridge
    const curBridge = bridgeMap.get(`${bot.x},${bot.y}`);
    if (curBridge) {
      const axis = bot.bridgeFlipped ? (curBridge === 'H' ? 'V' : 'H') : curBridge;
      if (d.axis !== axis) {
        failRun('CLANK! Can only step off a bridge along its planks!');
        return;
      }
    }

    const nx = bot.x + d.dx;
    const ny = bot.y + d.dy;
    if (nx < 0 || ny < 0 || nx >= size || ny >= size) {
      failRun('BONK! Sir Clanks bumped the garden wall! Edit your steps and try again.');
      return;
    }

    const nk = `${nx},${ny}`;
    if (mudSet.has(nk)) {
      bot.x = nx;
      bot.y = ny;
      failRun('SPLAT-BOING! Mud on my shiny windshield! Steer around the puddles!');
      return;
    }
    if (door && door.x === nx && door.y === ny && !bot.hasKey) {
      failRun('CLANG! That door is locked! Grab the golden 🔑 key first!');
      return;
    }
    const nextBridge = bridgeMap.get(nk);
    if (nextBridge) {
      const axis = bot.bridgeFlipped ? (nextBridge === 'H' ? 'V' : 'H') : nextBridge;
      if (d.axis !== axis) {
        failRun('SPLASH! That rotating bridge is turned the other way! Line up with the planks or hit ⚙️!');
        return;
      }
    }

    bot.x = nx;
    bot.y = ny;
    sdk.sfx('press-detent');

    if (key && !bot.hasKey && key.x === nx && key.y === ny) {
      bot.hasKey = true;
      sdk.sfx('window-snap');
      setBanner('🔑 Brass Key collected! The locked door is now open!', 'ok');
    }
    if (crank && crank.x === nx && crank.y === ny) {
      bot.bridgeFlipped = !bot.bridgeFlipped;
      sdk.sfx('window-snap');
      setBanner('⚙️ Gear Crank turned! Bridges rotated 90 degrees!', 'ok');
    }

    renderGrid();

    if (goal.x === nx && goal.y === ny) {
      questAttempts.push({
        skillId: round.logicSkillId,
        itemId: `${round.signature}:grid`,
        correct: true,
        firstTry: !hadMistake,
        hints: hadMistake ? 1 : 0,
        ms: Math.max(300, Date.now() - roundStartedAt),
        at: Date.now(),
      });

      completedQuests += 1;
      director.recordOutcome(!hadMistake);
      sdk.sfx('coin-chime');
      const usedLoop = program.some((p) => p.type === 'repeat');
      const winText = usedLoop
        ? `HUZZAH! Golden Acorn reached in ${steps.length} steps using a REPEAT loop!`
        : `HUZZAH! Golden Acorn captured in ${steps.length} steps!`;
      botBubbleEl.textContent = winText;
      setBanner(winText, 'ok');
      updateStats();

      if (completedQuests % QUESTS_PER_MILESTONE === 0) {
        const payload = {
          game: 'clockwork-bug-bot',
          roundId: `clockwork-${Date.now()}`,
          attempts: questAttempts,
        };
        sdk.queue(payload);
        const rep = await sdk.report(payload);
        if (typeof rep?.balance === 'number') ctx.coins = rep.balance;
        else if (rep?.awarded) ctx.coins = (ctx.coins ?? 0) + rep.awarded;
        await sdk.completeMilestone('clockwork-bug-bot', 15, 'Clockwork Navigator!');
        questAttempts = [];
        setBanner('🏆 Quest Milestone! +15 Magic Coins earned! Generating next maze...', 'ok');
        updateStats();
        if (ctx?.readAloud !== false) void sdk.speak('Huzzah! Golden acorn captured! Fifteen magic coins earned!');
      } else if (ctx?.readAloud !== false) {
        void sdk.speak('Huzzah! Golden acorn captured!');
      }

      window.setTimeout(() => {
        if (gameMode === 'classic') sdk.sfx('window-snap');
        loadNextRound(gameMode === 'classic');
      }, 1900);
      return;
    }
  }

  running = false;
  sdk.sfx('lock-rattle');
  botBubbleEl.textContent = 'Almost there! Add a few more arrows so Sir Clanks reaches the Golden Acorn!';
  setBanner('Ran out of commands before reaching 🌰! Add steps or Reset.', 'warn');
}

// Pointer drag on SVG clock hands
function pointerAngleDeg(ev) {
  const rect = clockSvgEl.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const rad = Math.atan2(ev.clientY - cy, ev.clientX - cx);
  let deg = (rad * 180) / Math.PI + 90;
  if (deg < 0) deg += 360;
  return { deg, dist: Math.hypot(ev.clientX - cx, ev.clientY - cy) / (rect.width / 2) };
}

clockSvgEl.addEventListener('pointerdown', (e) => {
  if (running || !round) return;
  const { dist } = pointerAngleDeg(e);
  draggingHand = dist < 0.56 ? 'hour' : 'minute';
  clockSvgEl.setPointerCapture(e.pointerId);
  applyDrag(e);
});

function applyDrag(e) {
  if (!draggingHand || !round) return;
  const { deg } = pointerAngleDeg(e);
  if (draggingHand === 'hour') {
    const h = Math.round(deg / 30) % 12 || 12;
    if (h !== curHour) {
      curHour = h;
      sdk.sfx('hover-tick');
      renderClock();
    }
  } else {
    const step = round.clock.minuteStep;
    const rawMin = Math.round(deg / 6) % 60;
    const snapped = (Math.round(rawMin / step) * step) % 60;
    if (snapped !== curMin) {
      curMin = snapped;
      sdk.sfx('hover-tick');
      renderClock();
    }
  }
}

clockSvgEl.addEventListener('pointermove', (e) => {
  if (draggingHand) applyDrag(e);
});

clockSvgEl.addEventListener('pointerup', () => {
  draggingHand = null;
});
clockSvgEl.addEventListener('pointercancel', () => {
  draggingHand = null;
});

clockControlsEl.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-clock]');
  if (!btn || running || !round) return;
  const act = btn.dataset.clock;
  if (act === 'ring') {
    checkClock();
    return;
  }
  sdk.sfx('press-detent');
  if (act === 'h+1') curHour = (curHour % 12) + 1;
  else if (act === 'h-1') curHour = ((curHour + 10) % 12) + 1;
  else if (act === 'm+30') curMin = (curMin + 30) % 60;
  else if (act === 'm+5') curMin = (curMin + 5) % 60;
  else if (act === 'm-5') curMin = (curMin + 55) % 60;
  else if (act === 'm+15') curMin = (curMin + 15) % 60;
  renderClock();
});

hearClockBtn.addEventListener('click', () => {
  sdk.sfx('press-detent');
  if (round) void sdk.speak(round.clock.spoken);
});

document.getElementById('arrowPad').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-cmd]');
  if (btn) pushCommand(btn.dataset.cmd);
});

document.getElementById('loopToggleBtn').addEventListener('click', (e) => {
  recordingLoop = !recordingLoop;
  sdk.sfx('press-detent');
  e.currentTarget.classList.toggle('xg-btn-primary', recordingLoop);
  e.currentTarget.textContent = recordingLoop ? '● Recording Loop Steps...' : '🔁 Record REPEAT Block';
  renderQueue();
});

loopAddBtn.addEventListener('click', () => {
  if (loopDraft.length === 0) return;
  const count = Math.max(2, Math.min(6, Number(loopCountSel.value) || 2));
  program.push({ type: 'repeat', count, seq: [...loopDraft] });
  loopDraft = [];
  recordingLoop = false;
  const toggleBtn = document.getElementById('loopToggleBtn');
  toggleBtn.classList.remove('xg-btn-primary');
  toggleBtn.textContent = '🔁 Record REPEAT Block';
  sdk.sfx('window-snap');
  renderQueue();
});

loopClearBtn.addEventListener('click', () => {
  loopDraft = [];
  sdk.sfx('press-detent');
  renderQueue();
});

undoQueueBtn.addEventListener('click', () => {
  if (running || program.length === 0) return;
  program.pop();
  sdk.sfx('press-detent');
  renderQueue();
});

clearQueueBtn.addEventListener('click', () => {
  if (running) return;
  program = [];
  loopDraft = [];
  resetBotToStart();
  sdk.sfx('window-snap');
  renderGrid();
  renderQueue();
});

marchBtn.addEventListener('click', () => void runBot());

window.addEventListener('keydown', (e) => {
  if (gameMode !== 'classic') return;
  if (e.metaKey || e.ctrlKey || e.altKey || running) return;
  if (e.key === 'ArrowUp') { e.preventDefault(); pushCommand('U'); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); pushCommand('R'); }
  else if (e.key === 'ArrowDown') { e.preventDefault(); pushCommand('D'); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); pushCommand('L'); }
  else if (e.key === 'Enter' && clockUnlocked) { e.preventDefault(); void runBot(); }
});

function classicState() {
  return {
    appSlug: APP_SLUG,
    mode: 'classic',
    tier: round?.tier ?? director?.tier ?? 'core',
    phase: clockUnlocked ? 'program' : 'clock',
    clock: formatClock(curHour, curMin),
    programSteps: expandProgram().length,
    completedQuests,
  };
}

function getMcp() {
  return window.XploreOS?.mcp ?? sdk.mcp ?? null;
}

async function setGameMode(next, { persist = true } = {}) {
  const mode = next === 'buglab' ? 'buglab' : 'classic';
  if (mode === gameMode && (mode === 'classic' || bugLab?.active)) return;
  if (running && mode === 'buglab') return;
  gameMode = mode;
  modeToggleEl.querySelectorAll('[data-mode]').forEach((btn) => {
    const on = btn.dataset.mode === mode;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  classicViewEl.hidden = mode !== 'classic';
  bugLabViewEl.hidden = mode !== 'buglab';
  if (mode === 'buglab') {
    modeHintEl.textContent = 'Find the ONE buggy step, swap it, then press Run!';
    await bugLab.activate();
  } else {
    bugLab?.deactivate();
    modeHintEl.textContent = 'Set the clock, then program Sir Clanks!';
    if (round && director && round.tier !== director.tier) loadNextRound(false);
    try {
      getMcp()?.pushState?.(classicState());
    } catch {
      // standalone preview
    }
  }
  if (persist) void sdk.save?.('game-mode', mode)?.catch?.(() => {});
}

modeToggleEl.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-mode]');
  if (!btn || btn.dataset.mode === gameMode) return;
  sdk.sfx('window-snap');
  void setGameMode(btn.dataset.mode);
});

async function boot() {
  buildClockFaceTicks();
  ctx = await sdk.ready();
  director = new DifficultyDirector({ slug: 'clockwork-bug-bot', sdk });
  await director.hydrate(ctx, 'logic');

  bugLab = mountBugLab({
    sdk,
    rootEl: bugLabViewEl,
    getTier: () => director.tier,
    getCtx: () => ctx,
    onCoinsChanged: () => updateStats(),
  });

  modeBar = mountModeBar(topBarEl, director, {
    title: "🪲 Sir Clanks-a-Lot's Clockwork Quest",
    onTierChange: () => {
      sdk.sfx('window-snap');
      if (gameMode === 'buglab') void bugLab.onTierChange();
      else loadNextRound(true);
    },
  });

  try {
    window.XploreOS?.mcp?.registerApp?.(APP_SLUG, {
      getState: () => (gameMode === 'buglab' ? bugLab.getState() : classicState()),
      onCommand: (cmd) => {
        const tool = String(cmd?.toolName || '');
        if (tool.startsWith('buglab.') && gameMode !== 'buglab') {
          void setGameMode('buglab').then(() => bugLab.applyCommand(cmd));
          return;
        }
        if (gameMode === 'buglab') bugLab.applyCommand(cmd);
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
  const startMode = qsMode === 'buglab' || qsMode === 'classic' ? qsMode : savedMode;

  loadNextRound(startMode !== 'buglab');
  if (startMode === 'buglab') await setGameMode('buglab', { persist: false });
}

void boot();
