/**
 * Paper-Code & Bug Lab mode for Sir Clanks-a-Lot (v0.7).
 * Companion to Play Smart Coding Skill Builders / Smart Start Beginning Coding.
 * Additive mode: mounted alongside the classic Clockwork Quest without touching it.
 */
import {
  BUGLAB_COMMANDS,
  buglabHint,
  generateBugLabPuzzle,
  runBugLabProgram,
} from './generator.js';

const APP_SLUG = 'clockwork-bug-bot';
const FIXES_PER_MILESTONE = 2;
const STEP_MS = 420;
const HEADING_ROT = [0, 90, 180, 270];

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function getMcp(sdk) {
  if (typeof window !== 'undefined' && window.XploreOS?.mcp) return window.XploreOS.mcp;
  return sdk?.mcp ?? null;
}

/** Pulls a step number out of loosely-specified MCP args / displayTag. Returns 0-based index or null. */
export function extractStepIndex(cmd, programLength) {
  const args = cmd && typeof cmd.args === 'object' && cmd.args ? cmd.args : {};
  let idx = null;
  for (const [k, v] of Object.entries(args)) {
    const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v) : NaN;
    if (!Number.isFinite(n)) continue;
    // `index`/`idx` keys are 0-based; anything else (step, stepNumber, n...) is a 1-based kid-facing number.
    idx = /index|idx/i.test(k) ? Math.round(n) : Math.round(n) - 1;
    break;
  }
  if (idx === null && typeof cmd?.displayTag === 'string') {
    const m = cmd.displayTag.match(/\((\s*\d+)/) || cmd.displayTag.match(/(\d+)/);
    if (m) idx = Number(m[1]) - 1;
  }
  if (idx === null || !Number.isFinite(idx)) return null;
  return Math.max(0, Math.min(programLength - 1, idx));
}

export function mountBugLab({ sdk, rootEl, getTier, getCtx, onCoinsChanged }) {
  rootEl.innerHTML = `
    <section class="xg-card bl-card">
      <div class="cb-panel-head">
        <strong>🧪 Bug Lab Board</strong>
        <span class="cb-grid-meta" data-bl="meta"></span>
      </div>
      <div class="bl-board-wrap"><div class="bl-grid" data-bl="grid" data-testid="buglab-grid"></div></div>
      <div class="bl-legend">🪲 Sir Clanks · 🌰 Golden Acorn · 🪨 Rock</div>
    </section>
    <section class="xg-card bl-card">
      <div class="cb-panel-head">
        <strong>📄 Paper-Code Program</strong>
        <span class="bl-mcp-pill" data-bl="mcpPill" hidden></span>
      </div>
      <div class="cb-bubble" data-bl="bubble">One step in this program is buggy. Can you find it?</div>
      <ol class="bl-program" data-bl="program" aria-label="Program steps" data-testid="buglab-program"></ol>
      <div class="bl-palette-row">
        <span class="bl-palette-label" data-bl="paletteLabel">Swap with:</span>
        <div class="bl-palette" data-bl="palette"></div>
      </div>
      <div class="bl-actions">
        <button type="button" class="xg-btn xg-btn-sm" data-bl-act="nudge" data-testid="buglab-nudge">✦ Nudge Me</button>
        <button type="button" class="xg-btn xg-btn-sm" data-bl-act="hear">🔊 Hear</button>
        <button type="button" class="xg-btn xg-btn-sm" data-bl-act="reset">↩️ Reset Program</button>
        <button type="button" class="xg-btn xg-btn-sm xg-btn-ok" data-bl-act="run" data-testid="buglab-run">▶️ Run</button>
      </div>
      <div class="xg-banner" data-bl="banner">Tap the step you think is wrong, then pick a new card.</div>
    </section>
  `;

  const q = (name) => rootEl.querySelector(`[data-bl="${name}"]`);
  const gridEl = q('grid');
  const metaEl = q('meta');
  const programEl = q('program');
  const paletteEl = q('palette');
  const paletteLabelEl = q('paletteLabel');
  const bubbleEl = q('bubble');
  const bannerEl = q('banner');
  const mcpPillEl = q('mcpPill');

  let active = false;
  let roundIndex = 0;
  let puzzle = null;
  let program = [];
  let selected = null;
  let highlighted = null;
  let pose = null;
  let trail = new Set();
  let crashStep = -1;
  let runningStep = -1;
  let running = false;
  let solved = false;
  let swaps = 0;
  let runs = 0;
  let hadMistake = false;
  let hintLevel = 0;
  let startedAt = Date.now();
  let fixes = 0;
  let attempts = [];
  let lastCommand = null;
  const seenCommandIds = new Set();

  const tierKey = () => `buglab-round-${getTier()}`;

  function setBanner(text, tone = '') {
    bannerEl.textContent = text;
    bannerEl.className = `xg-banner ${tone}`.trim();
  }

  function startPose() {
    return { x: puzzle.start.x, y: puzzle.start.y, heading: Number.isInteger(puzzle.startHeading) ? puzzle.startHeading : 1 };
  }

  function getState() {
    if (!puzzle) return { appSlug: APP_SLUG, mode: 'buglab', ready: false };
    return {
      appSlug: APP_SLUG,
      mode: 'buglab',
      tier: puzzle.tier,
      roundIndex,
      gridSize: puzzle.size,
      start: puzzle.start,
      goal: puzzle.goal,
      rocks: puzzle.rocks,
      startHeading: puzzle.relative ? ['up', 'right', 'down', 'left'][puzzle.startHeading] : null,
      program: program.map((c, i) => ({ step: i + 1, cmd: c, glyph: BUGLAB_COMMANDS[c].glyph, label: BUGLAB_COMMANDS[c].label })),
      palette: puzzle.palette,
      selectedStep: selected === null ? null : selected + 1,
      highlightedStep: highlighted === null ? null : highlighted + 1,
      // Tutor-only: lets the co-pilot aim `buglab.step_highlight` without the child seeing the answer.
      buggyStepNumber: puzzle.bugIndex + 1,
      swaps,
      runs,
      hintLevel,
      solved,
      lastRunCrashStep: crashStep >= 0 ? crashStep + 1 : null,
    };
  }

  function pushState() {
    if (!active) return;
    try {
      getMcp(sdk)?.pushState?.(getState());
    } catch {
      // standalone preview / older SDK
    }
  }

  function renderGrid() {
    if (!puzzle) return;
    const { size, goal, rocks } = puzzle;
    const rockSet = new Set(rocks.map((r) => `${r.x},${r.y}`));
    gridEl.style.gridTemplateColumns = `repeat(${size}, minmax(0, 1fr))`;
    const cells = [];
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const k = `${x},${y}`;
        const isBot = pose.x === x && pose.y === y;
        let cls = 'bl-cell';
        let content = '';
        if (rockSet.has(k)) {
          cls += ' is-rock';
          content = '🪨';
        } else if (goal.x === x && goal.y === y) {
          cls += ' is-goal';
          content = '🌰';
        }
        if (trail.has(k)) cls += ' is-trail';
        if (isBot) {
          cls += crashStep >= 0 ? ' is-bot is-crash' : ' is-bot';
          const arrow = puzzle.relative
            ? `<span class="bl-heading" style="transform: rotate(${HEADING_ROT[pose.heading]}deg)">▲</span>`
            : '';
          content = `<span class="bl-bot">${crashStep >= 0 ? '😵‍💫' : '🪲'}</span>${arrow}`;
        }
        cells.push(`<div class="${cls}" title="${k}">${content}</div>`);
      }
    }
    gridEl.innerHTML = cells.join('');
    const facing = puzzle.relative ? ` · Starts facing ${['up', 'right', 'down', 'left'][puzzle.startHeading]}` : '';
    metaEl.textContent = `${size}×${size} · Puzzle ${roundIndex + 1}${facing}`;
  }

  function renderProgram() {
    if (!puzzle) return;
    programEl.innerHTML = program
      .map((c, i) => {
        const def = BUGLAB_COMMANDS[c];
        const cls = [
          'bl-step',
          selected === i ? 'is-selected' : '',
          highlighted === i ? 'is-highlighted' : '',
          runningStep === i ? 'is-running' : '',
          crashStep === i ? 'is-crash' : '',
          c !== puzzle.program[i] ? 'is-edited' : '',
          solved ? 'is-solved' : '',
        ]
          .filter(Boolean)
          .join(' ');
        return `<li><button type="button" class="${cls}" data-step="${i}" aria-label="Step ${i + 1}: ${esc(def.label)}" ${running || solved ? 'disabled' : ''}>
          <span class="bl-step-num">${i + 1}</span><span class="bl-step-glyph">${def.glyph}</span>
        </button></li>`;
      })
      .join('');
    paletteEl.innerHTML = puzzle.palette
      .map((c) => {
        const def = BUGLAB_COMMANDS[c];
        return `<button type="button" class="xg-btn bl-pal-btn" data-cmd="${c}" title="${esc(def.label)}" aria-label="${esc(def.label)}" ${selected === null || running || solved ? 'disabled' : ''}>${def.glyph}<small>${esc(def.label)}</small></button>`;
      })
      .join('');
    paletteLabelEl.textContent = selected === null ? 'Pick a step first:' : `Swap step ${selected + 1} with:`;
  }

  function renderMcpPill() {
    if (lastCommand?.displayTag) {
      mcpPillEl.hidden = false;
      mcpPillEl.textContent = lastCommand.displayTag;
    } else {
      mcpPillEl.hidden = true;
    }
  }

  function renderAll() {
    renderGrid();
    renderProgram();
    renderMcpPill();
  }

  function loadPuzzle(index) {
    roundIndex = Math.max(0, index | 0);
    puzzle = generateBugLabPuzzle({ tier: getTier(), roundIndex });
    program = puzzle.program.slice();
    selected = null;
    highlighted = null;
    crashStep = -1;
    runningStep = -1;
    running = false;
    solved = false;
    swaps = 0;
    runs = 0;
    hadMistake = false;
    hintLevel = 0;
    startedAt = Date.now();
    pose = startPose();
    trail = new Set([`${pose.x},${pose.y}`]);
    bubbleEl.textContent = puzzle.relative
      ? 'BZZT! One card in my turn-and-go program is buggy. ▲ goes forward, ↺ and ↻ turn me. Which card is wrong?'
      : 'BZZT! One arrow in my program is buggy. Can you find the wrong step and fix it?';
    setBanner('Tap the step you think is wrong, then pick a new card. Press Run to test!');
    renderAll();
    pushState();
    void sdk.save?.(tierKey(), roundIndex)?.catch?.(() => {});
  }

  async function loadSavedOrFirst() {
    let saved = null;
    try {
      saved = await sdk.load?.(tierKey());
    } catch {
      saved = null;
    }
    loadPuzzle(Number.isInteger(saved) ? saved : 0);
  }

  function selectStep(i) {
    if (running || solved) return;
    selected = selected === i ? null : i;
    crashStep = -1;
    sdk.sfx('press-detent');
    renderProgram();
    pushState();
  }

  function swapSelected(cmd) {
    if (running || solved || selected === null) return;
    if (program[selected] === cmd) {
      selected = null;
      renderProgram();
      return;
    }
    program[selected] = cmd;
    swaps += 1;
    sdk.sfx('window-snap');
    setBanner(`Step ${selected + 1} is now ${BUGLAB_COMMANDS[cmd].label}. Press Run to test it!`);
    selected = null;
    crashStep = -1;
    pose = startPose();
    trail = new Set([`${pose.x},${pose.y}`]);
    renderAll();
    pushState();
  }

  function resetProgram() {
    if (running || solved) return;
    program = puzzle.program.slice();
    selected = null;
    crashStep = -1;
    pose = startPose();
    trail = new Set([`${pose.x},${pose.y}`]);
    sdk.sfx('window-snap');
    setBanner('Program reset to the original paper-code. Find the one buggy step!');
    renderAll();
    pushState();
  }

  async function finishSolved() {
    solved = true;
    fixes += 1;
    const clean = !hadMistake && swaps === 1;
    attempts.push({
      skillId: puzzle.skillId,
      itemId: puzzle.signature,
      correct: true,
      firstTry: clean,
      hints: hintLevel,
      ms: Math.max(300, Date.now() - startedAt),
      at: Date.now(),
    });
    sdk.sfx('coin-chime');
    const msg = clean ? 'HUZZAH! You found the bug on the first try and I reached the Golden Acorn!' : 'HUZZAH! Bug squashed! I reached the Golden Acorn!';
    bubbleEl.textContent = msg;
    setBanner(msg, 'ok');
    renderAll();
    pushState();
    const ctx = getCtx();
    if (fixes % FIXES_PER_MILESTONE === 0) {
      const payload = { game: APP_SLUG, roundId: `buglab-${Date.now()}`, attempts };
      sdk.queue(payload);
      const rep = await sdk.report(payload);
      if (ctx) {
        if (typeof rep?.balance === 'number') ctx.coins = rep.balance;
        else if (rep?.awarded) ctx.coins = (ctx.coins ?? 0) + rep.awarded;
      }
      await sdk.completeMilestone(APP_SLUG, 15, 'Bug Lab Debugger!');
      attempts = [];
      setBanner('🏆 Bug Lab Milestone! +15 Magic Coins! Loading the next puzzle...', 'ok');
      onCoinsChanged?.();
      if (ctx?.readAloud !== false) void sdk.speak('Huzzah! Bug squashed! Fifteen magic coins earned!');
    } else if (ctx?.readAloud !== false) {
      void sdk.speak('Huzzah! Bug squashed!');
    }
    window.setTimeout(() => {
      if (!active) return;
      sdk.sfx('window-snap');
      loadPuzzle(roundIndex + 1);
    }, 2100);
  }

  async function runProgram() {
    if (running || solved || !puzzle) return;
    running = true;
    runs += 1;
    selected = null;
    crashStep = -1;
    pose = startPose();
    trail = new Set([`${pose.x},${pose.y}`]);
    const result = runBugLabProgram(puzzle, program);
    renderAll();

    // Animate the trace one card at a time.
    for (let t = 1; t < result.trace.length; t += 1) {
      await new Promise((r) => window.setTimeout(r, STEP_MS));
      if (!active) {
        running = false;
        return;
      }
      const p = result.trace[t];
      runningStep = p.step;
      pose = { x: p.x, y: p.y, heading: p.heading };
      trail.add(`${p.x},${p.y}`);
      sdk.sfx('press-detent');
      renderAll();
    }

    if (result.crashed) {
      await new Promise((r) => window.setTimeout(r, STEP_MS));
      runningStep = -1;
      crashStep = result.crashStep;
      running = false;
      hadMistake = true;
      sdk.sfx('lock-rattle');
      const why = result.crashReason === 'rock' ? 'BONK! I bumped into a rock' : 'CLANK! I bumped the garden wall';
      const msg = `${why} on step ${result.crashStep + 1}. Was that step the buggy one, or an earlier one?`;
      bubbleEl.textContent = msg;
      setBanner(msg, 'stop');
      renderAll();
      pushState();
      return;
    }

    runningStep = -1;
    running = false;
    if (result.ok) {
      await finishSolved();
      return;
    }
    hadMistake = true;
    sdk.sfx('lock-rattle');
    const msg = 'Hmm, I finished my program but I am not on the Golden Acorn. Which step sent me the wrong way?';
    bubbleEl.textContent = msg;
    setBanner(msg, 'warn');
    renderAll();
    pushState();
  }

  function highlightStep(index) {
    if (!puzzle || index === null) return;
    highlighted = index;
    renderProgram();
    pushState();
  }

  function applyCommand(cmd, { speakHint = false } = {}) {
    if (!cmd || typeof cmd !== 'object') return;
    if (cmd.commandId && seenCommandIds.has(cmd.commandId)) return;
    if (cmd.commandId) seenCommandIds.add(cmd.commandId);
    lastCommand = cmd;
    const tool = String(cmd.toolName || '');
    if (/step_highlight|highlight/i.test(tool) && puzzle) {
      const idx = extractStepIndex(cmd, program.length);
      highlightStep(idx);
    }
    if (cmd.spokenHint) {
      bubbleEl.textContent = `✦ ${cmd.spokenHint}`;
      if (speakHint) void sdk.speak(cmd.spokenHint);
    }
    renderMcpPill();
  }

  async function nudge() {
    if (!puzzle) return;
    sdk.sfx('press-detent');
    hintLevel += 1;
    const state = getState();
    let cmd = null;
    try {
      cmd = (await getMcp(sdk)?.askCoPilot?.({ nudge: true, state })) ?? null;
    } catch {
      cmd = null;
    }
    const level = Math.min(2, hintLevel - 1);
    const hint = buglabHint(puzzle, level);
    const isCmd = cmd && typeof cmd === 'object' && Boolean(cmd.spokenHint || cmd.toolName);
    if (isCmd) {
      // The SDK normally dispatches the reply through onCommand (and speaks it once); this is a no-op then.
      applyCommand(cmd, { speakHint: true });
      const noStepArg = extractStepIndex(cmd, program.length) === null;
      if (noStepArg && (String(cmd.commandId || '').startsWith('local-') || !cmd.args || Object.keys(cmd.args).length === 0)) {
        // Generic / offline tutor replies carry `args: {}` — add our deterministic hint ladder visually (no double speech).
        setBanner(`✦ ${hint}`, 'warn');
        if (level === 2) highlightStep(puzzle.bugIndex);
      }
      pushState();
      return;
    }
    bubbleEl.textContent = `✦ ${hint}`;
    if (level === 2) highlightStep(puzzle.bugIndex);
    void sdk.speak(hint);
    pushState();
  }

  rootEl.addEventListener('click', (e) => {
    const stepBtn = e.target.closest('[data-step]');
    if (stepBtn && !stepBtn.disabled) {
      selectStep(Number(stepBtn.dataset.step));
      return;
    }
    const palBtn = e.target.closest('[data-cmd]');
    if (palBtn && !palBtn.disabled) {
      swapSelected(palBtn.dataset.cmd);
      return;
    }
    const act = e.target.closest('[data-bl-act]')?.dataset.blAct;
    if (act === 'run') void runProgram();
    else if (act === 'reset') resetProgram();
    else if (act === 'nudge') void nudge();
    else if (act === 'hear') {
      sdk.sfx('press-detent');
      void sdk.speak(bubbleEl.textContent.replace(/^✦\s*/, ''));
    }
  });

  function onKey(e) {
    if (!active || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      void runProgram();
    } else if (/^[1-9]$/.test(e.key) && puzzle && Number(e.key) <= program.length) {
      e.preventDefault();
      selectStep(Number(e.key) - 1);
    }
  }
  window.addEventListener('keydown', onKey);

  return {
    get active() {
      return active;
    },
    async activate() {
      active = true;
      if (!puzzle || puzzle.tier !== getTier()) await loadSavedOrFirst();
      else {
        renderAll();
        pushState();
      }
    },
    deactivate() {
      active = false;
      running = false;
    },
    async onTierChange() {
      if (active) await loadSavedOrFirst();
      else puzzle = null;
    },
    getState,
    applyCommand,
  };
}
