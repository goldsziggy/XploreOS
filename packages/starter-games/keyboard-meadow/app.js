import { sdk } from '/games/_sdk/xploreos-sdk.js';
import { matchMacShortcut, classifyMacTextKey, computeMacTextEdit } from '/games/_sdk/shortcuts.js';
import { DifficultyDirector, mountModeBar } from '/games/_sdk/procedural-director.js';
import {
  applyTheme,
  bindGuideStages,
  cycleMs,
  esc,
  guideHtml,
  keyboardHtml,
  loadGuide,
  presentGuideLine,
  setGuideListener,
  setGuidePose,
  stars,
} from '/games/_sdk/ui.js';
import { fillTemplate, lineSpec } from '/games/_sdk/guide-pack.js';
import { generateRound, verifyRound } from '/games/keyboard-meadow/generator.js';

const ART = '/games/keyboard-meadow/art';
const CUES = {
  a: { word: 'apple', file: 'cue-a.png' }, b: { word: 'bus', file: 'cue-b.png' }, c: { word: 'cat', file: 'cue-c.png' },
  d: { word: 'dog', file: 'cue-d.png' }, e: { word: 'egg', file: 'cue-e.png' }, f: { word: 'fish', file: 'cue-f.png' },
  g: { word: 'grapes', file: 'cue-g.png' }, h: { word: 'house', file: 'cue-h.png' }, i: { word: 'ice', file: 'cue-i.png' },
  j: { word: 'juice', file: 'cue-j.png' }, k: { word: 'kite', file: 'cue-k.png' }, l: { word: 'lion', file: 'cue-l.png' },
  m: { word: 'moon', file: 'cue-m.png' }, n: { word: 'nest', file: 'cue-n.png' }, o: { word: 'octopus', file: 'cue-o.png' },
  p: { word: 'pig', file: 'cue-p.png' }, q: { word: 'queen', file: 'cue-q.png' }, r: { word: 'rainbow', file: 'cue-r.png' },
  s: { word: 'sun', file: 'cue-s.png' }, t: { word: 'tree', file: 'cue-t.png' }, u: { word: 'umbrella', file: 'cue-u.png' },
  v: { word: 'violin', file: 'cue-v.png' }, w: { word: 'wave', file: 'cue-w.png' }, x: { word: 'box', file: 'cue-x.png' },
  y: { word: 'yo-yo', file: 'cue-y.png' }, z: { word: 'zebra', file: 'cue-z.png' },
  ',': { word: 'comma', file: 'cue-comma.png' }, '.': { word: 'period', file: 'cue-period.png' },
  ' ': { word: 'space', file: '' },
};

const topBarEl = document.getElementById('topBar');
const app = document.getElementById('app');
const params = new URLSearchParams(location.search);

const state = {
  ctx: null,
  guide: null,
  director: null,
  modeBar: null,
  screen: params.get('screen') === 'shortcuts' ? 'dojo' : params.get('screen') || 'home',
  round: null,
  weakStats: {}, // { ch: { hits, total } }
  // Key Garden
  targets: [],
  index: 0,
  wrong: '',
  errors: 0,
  // Word Wagon
  wagonWords: [],
  wordIndex: 0,
  charIndex: 0,
  verseMode: false,
  versePhase: 'copy',
  // Mac Key Dojo
  dojoList: [],
  dojoIdx: 0,
  dojoDoneIds: new Set(),
  dojoClipboard: '',
  dojoFeedback: 'Focus the editor below and try the highlighted shortcut!',
  dojoTone: '',
  dojoUndoHistory: [],
  // Common round reporting
  attempts: [],
  roundStarted: 0,
  lastResult: null,
};

function cueImg(file) {
  return `<img src="${ART}/cues/${file}" alt="" />`;
}

function computeWeakKeyMap() {
  const map = {};
  for (const [k, rec] of Object.entries(state.weakStats)) {
    if (rec && rec.total >= 2) {
      const acc = rec.hits / rec.total;
      if (acc < 0.9) map[k] = Number(acc.toFixed(2));
    }
  }
  return map;
}

function topWeakKeysList() {
  return Object.entries(computeWeakKeyMap())
    .sort((a, b) => a[1] - b[1])
    .slice(0, 5)
    .map(([k]) => k.toUpperCase());
}

function trackKeyAccuracy(expected, hit) {
  const ch = String(expected || '').toLowerCase();
  if (ch.length !== 1 || ch === ' ') return;
  const cur = state.weakStats[ch] || { hits: 0, total: 0 };
  cur.total += 1;
  if (hit) cur.hits += 1;
  state.weakStats[ch] = cur;
}

function updateStatsBar() {
  if (!state.modeBar) return;
  const coins = state.ctx?.coins ?? 0;
  const weak = topWeakKeysList();
  const weakBadge = weak.length
    ? `<span class="xg-pill warn" title="Adaptive generator prioritizes these keys">Focus: ${esc(weak.join(' '))}</span>`
    : `<span class="xg-pill ok">All Keys Strong</span>`;
  state.modeBar.setStatHtml(`${weakBadge}<span class="xg-pill warn">🪙 ${coins}</span>`);
}

function basePose() {
  if (state.screen === 'garden' || state.screen === 'wagon' || state.screen === 'dojo') return 'think';
  if (state.screen === 'result') return 'cheer';
  return 'idle';
}

function say(text, line) {
  if (state.ctx?.readAloud === false || !text) return Promise.resolve();
  const pose = line?.pose || (line?.bucket === 'cheer' ? 'cheer' : 'talk');
  return presentGuideLine(state.guide, { id: line?.id || '', text, pose, restore: basePose() });
}

function nextAdaptiveRound() {
  const weakKeys = computeWeakKeyMap();
  state.round = state.director.nextRound(
    (opts) => generateRound({ ...opts, weakKeys }),
    verifyRound
  );
  return state.round;
}

function startGarden() {
  const r = nextAdaptiveRound();
  state.screen = 'garden';
  state.targets = [...r.gardenKeys];
  state.index = 0;
  state.wrong = '';
  state.errors = 0;
  state.attempts = [];
  state.roundStarted = Date.now();
  setGuidePose('think');
  paint();
  const first = state.targets[0];
  const cue = CUES[first];
  if (cue) void say(`${first}. ${cue.word}.`);
}

function startWagon(useVerse = false) {
  const r = nextAdaptiveRound();
  state.screen = 'wagon';
  state.verseMode = useVerse && Boolean(state.ctx?.verses?.[0]);
  state.wagonWords = state.verseMode ? [state.ctx.verses[0].text] : [...r.wagonItems];
  state.wordIndex = 0;
  state.charIndex = 0;
  state.versePhase = 'copy';
  state.wrong = '';
  state.errors = 0;
  state.attempts = [];
  state.roundStarted = Date.now();
  setGuidePose('think');
  paint();
  if (state.wagonWords[0]) void say(state.wagonWords[0]);
}

function startDojo() {
  const r = nextAdaptiveRound();
  state.screen = 'dojo';
  state.dojoList = r.dojoChallenges.map((c) => ({ ...c }));
  state.dojoIdx = 0;
  state.dojoDoneIds = new Set();
  state.dojoClipboard = '';
  state.dojoUndoHistory = [];
  state.dojoFeedback = 'Click inside the sandbox editor below and perform the shortcut!';
  state.dojoTone = '';
  state.attempts = [];
  state.roundStarted = Date.now();
  setGuidePose('think');
  paint();
  setupDojoEditor();
  const cur = state.dojoList[0];
  if (cur) void say(cur.prompt);
}

function currentWord() {
  return state.wagonWords[state.wordIndex] || '';
}

function expectedChar() {
  return currentWord()[state.charIndex] || '';
}

function recordAttempt(skillId, itemId, correct, key, expected) {
  state.attempts.push({
    skillId,
    itemId,
    correct,
    firstTry: correct && !state.wrong,
    hints: state.wrong ? 1 : 0,
    ms: Math.max(150, Date.now() - (state.attempts.length ? state.attempts[state.attempts.length - 1].at : state.roundStarted)),
    at: Date.now(),
    extra: { key, expected },
  });
}

async function finishRound(stageId) {
  const accuracy = state.attempts.length
    ? state.attempts.filter((a) => a.correct && a.firstTry).length / state.attempts.length
    : 1;
  state.director.recordOutcome(accuracy >= 0.85);
  await sdk.save('weak-keys', state.weakStats);

  const payload = {
    game: 'keyboard-meadow',
    roundId: `km-${stageId}-${Date.now()}`,
    stageId,
    attempts: state.attempts,
  };
  sdk.queue(payload);
  const result = await sdk.report(payload);
  state.lastResult = result;
  if (typeof result?.balance === 'number') state.ctx.coins = result.balance;
  else if (!result?.mashed && result?.awarded) state.ctx.coins = (state.ctx.coins ?? 0) + result.awarded;

  sdk.sfx('coin-chime');
  state.screen = 'result';
  setGuidePose('cheer');
  updateStatsBar();
  paint();
  const cheer = state.guide ? lineSpec(state.guide.pack, 'cheer', 0) : null;
  await say(cheer?.template || 'Nice steady fingers!', { id: cheer?.id || '', bucket: 'cheer', pose: 'cheer' });
}

function onGardenKey(key) {
  const target = state.targets[state.index];
  if (!target) return;
  const hit = key.toLowerCase() === target.toLowerCase();
  trackKeyAccuracy(target, hit);
  recordAttempt(`typing.key.letter.${target}`, target, hit, key, target);

  if (hit) {
    sdk.sfx('press-detent');
    state.wrong = '';
    state.index += 1;
    const cue = CUES[target];
    if (cue) void say(`${target}. ${cue.word}.`);
    if (state.index >= state.targets.length) {
      void finishRound(`K-${state.director.tier}`);
      return;
    }
  } else {
    sdk.sfx('lock-rattle');
    state.errors += 1;
    state.wrong = key;
  }
  updateStatsBar();
  paint();
}

function onWagonKey(key) {
  const expected = expectedChar();
  if (!expected) return;
  const caseSensitive = state.director.tier === 'hard' || state.verseMode;
  const want = caseSensitive ? expected : expected.toLowerCase();
  const got = caseSensitive && key.length === 1 ? key : key.toLowerCase();
  const hit = got === want;

  trackKeyAccuracy(expected, hit);
  const skill = state.verseMode ? 'typing.copy.verse' : state.director.tier === 'hard' ? 'typing.sentence' : 'typing.word.cvc';
  recordAttempt(skill, `${currentWord()}:${state.charIndex}`, hit, key, expected);

  if (!hit) {
    sdk.sfx('lock-rattle');
    state.errors += 1;
    state.wrong = key;
    paint();
    return;
  }

  sdk.sfx('press-detent');
  state.wrong = '';
  state.charIndex += 1;
  if (state.charIndex < currentWord().length) {
    paint();
    return;
  }

  state.wordIndex += 1;
  state.charIndex = 0;
  if (state.wordIndex < state.wagonWords.length) {
    sdk.sfx('window-snap');
    paint();
    void say(currentWord());
    return;
  }

  if (state.verseMode && state.versePhase === 'copy') {
    state.versePhase = 'memory';
    state.wordIndex = 0;
    state.charIndex = 0;
    state.wrong = '';
    paint();
    void say('Now from memory. The words are hidden.');
    return;
  }

  void finishRound(`W-${state.director.tier}`);
}

function setupDojoEditor() {
  const editor = document.getElementById('dojoEditor');
  const cur = state.dojoList[state.dojoIdx];
  if (!editor || !cur) return;
  editor.value = cur.initialText;
  if (cur.seedClipboard) state.dojoClipboard = cur.seedClipboard;
  state.dojoUndoHistory = cur.undoTargetText ? [cur.undoTargetText] : [];
  editor.focus();
  try {
    editor.setSelectionRange(cur.initialStart, cur.initialEnd);
  } catch {}
  syncDojoCaretReadout(editor);
}

function syncDojoCaretReadout(editor) {
  const readout = document.getElementById('dojoCaret');
  if (!readout || !editor) return;
  const s = editor.selectionStart ?? 0;
  const e = editor.selectionEnd ?? 0;
  const sel = e > s ? ` · Selected: "${editor.value.slice(s, e)}"` : '';
  readout.textContent = `Caret: col ${s}${sel}`;
}

function completeDojoStep(cur) {
  state.dojoDoneIds.add(cur.id);
  recordAttempt('typing.short.mac-dojo', cur.id, true, cur.action, cur.action);
  sdk.sfx('coin-chime');
  state.dojoFeedback = `Nice! ${cur.shortcut} (${cur.label}) verified!`;
  state.dojoTone = 'ok';

  if (state.dojoIdx + 1 >= state.dojoList.length) {
    void finishRound('S4-dojo');
    return;
  }

  state.dojoIdx += 1;
  paint();
  window.setTimeout(() => {
    setupDojoEditor();
    const next = state.dojoList[state.dojoIdx];
    if (next) void say(next.prompt);
  }, 50);
}

function handleDojoKeydown(event) {
  const editor = document.getElementById('dojoEditor');
  const cur = state.dojoList[state.dojoIdx];
  if (!editor || !cur) return;

  const shortcut = matchMacShortcut(event) || classifyMacTextKey(event, true);
  if (!shortcut) return;

  // Handle Copy / Paste / Undo / Save cleanly inside sandbox even offline/headless
  if (shortcut === 'copy') {
    const selected = editor.value.slice(editor.selectionStart ?? 0, editor.selectionEnd ?? 0);
    if (selected) {
      state.dojoClipboard = selected;
      event.preventDefault();
      if (navigator.clipboard?.writeText) void navigator.clipboard.writeText(selected).catch(() => {});
      sdk.sfx('press-detent');
      if (cur.action === 'copy' && (!cur.expectedCopy || selected === cur.expectedCopy)) {
        completeDojoStep(cur);
      }
      return;
    }
  }

  if (shortcut === 'paste') {
    const clip = state.dojoClipboard || cur.seedClipboard || '';
    if (clip) {
      event.preventDefault();
      const s = editor.selectionStart ?? editor.value.length;
      const e = editor.selectionEnd ?? editor.value.length;
      state.dojoUndoHistory.push(editor.value);
      editor.value = editor.value.slice(0, s) + clip + editor.value.slice(e);
      const nextPos = s + clip.length;
      try { editor.setSelectionRange(nextPos, nextPos); } catch {}
      syncDojoCaretReadout(editor);
      sdk.sfx('press-detent');
      if (cur.action === 'paste' && (!cur.expectedContains || editor.value.includes(cur.expectedContains))) {
        completeDojoStep(cur);
      }
      return;
    }
  }

  if (shortcut === 'undo') {
    event.preventDefault();
    if (state.dojoUndoHistory.length > 0) {
      editor.value = state.dojoUndoHistory.pop();
      try { editor.setSelectionRange(editor.value.length, editor.value.length); } catch {}
      syncDojoCaretReadout(editor);
    }
    sdk.sfx('press-detent');
    if (cur.action === 'undo' && (!cur.expectedText || editor.value === cur.expectedText)) {
      completeDojoStep(cur);
    }
    return;
  }

  if (shortcut === 'save') {
    event.preventDefault();
    sdk.sfx('window-snap');
    if (cur.action === 'save') {
      completeDojoStep(cur);
    } else {
      state.dojoFeedback = `Saved! Now try ${cur.shortcut} for "${cur.label}".`;
      state.dojoTone = 'warn';
      const banner = document.getElementById('dojoFeedback');
      if (banner) {
        banner.textContent = state.dojoFeedback;
        banner.className = 'xg-banner warn';
      }
    }
    return;
  }

  // Navigation & line-deletion chords: compute deterministic result with computeMacTextEdit
  if (['line-start', 'line-end', 'word-left', 'word-right', 'delete-line-start'].includes(shortcut)) {
    event.preventDefault();
    const res = computeMacTextEdit(
      editor.value,
      editor.selectionStart ?? 0,
      editor.selectionEnd ?? 0,
      shortcut,
      editor.selectionDirection || 'forward'
    );
    if (res) {
      if (res.mutated) {
        state.dojoUndoHistory.push(editor.value);
        editor.value = res.value;
      }
      try { editor.setSelectionRange(res.start, res.end, res.direction); } catch {}
      syncDojoCaretReadout(editor);
      sdk.sfx('press-detent');

      if (cur.action === shortcut) {
        const caretOk = cur.expectedCaret === undefined || res.start === cur.expectedCaret;
        const textOk = cur.expectedText === undefined || editor.value === cur.expectedText;
        if (caretOk && textOk) {
          completeDojoStep(cur);
          return;
        }
      }
    }
  }
}

function paintHome() {
  const weak = topWeakKeysList();
  const hasVerse = Boolean(state.ctx?.verses?.[0]);
  const tierRaw = state.director?.tier || 'core';
  const tierLabel = tierRaw[0].toUpperCase() + tierRaw.slice(1);
  const dojoTotal = state.round?.dojoChallenges?.length || state.dojoList.length || 4;
  const dojoDone = state.dojoDoneIds.size;
  const gardenPillClass = weak.length ? 'warn' : 'ok';
  const gardenPillLabel = weak.length ? `Focus · ${weak.length} keys` : 'Ready';
  const dojoPillClass = dojoDone >= dojoTotal && dojoTotal > 0 ? 'ok' : 'warn';
  const dojoPillLabel = dojoDone > 0 ? `${dojoDone}/${dojoTotal} Belts` : `${dojoTotal} Belts`;
  return `<div class="stage">
    <section class="panel play km-home-panel">
      <div class="km-hero-head">
        <h2>Keyboard Meadow</h2>
        <span class="xg-pill">${esc(state.round?.stageLabel || 'Adaptive Typing')}</span>
      </div>
      <p>Accuracy first — every round adapts to your fingers! Explore Key Garden, Word Wagon, or master real Mac shortcuts in Mac Key Dojo.</p>
      <div class="km-mode-grid">
        <button class="xg-btn km-mode-card km-mode-garden" data-go="garden" type="button">
          <div class="km-mode-top">
            <span class="km-mode-icon" aria-hidden="true">🌱</span>
            <span class="xg-pill ${gardenPillClass} km-mode-pill">${esc(gardenPillLabel)}</span>
          </div>
          <div class="km-mode-copy">
            <strong>Key Garden</strong>
            <small>Adaptive letter sprouts weighted toward tricky keys</small>
          </div>
        </button>
        <button class="xg-btn km-mode-card km-mode-wagon" data-go="wagon" type="button">
          <div class="km-mode-top">
            <span class="km-mode-icon" aria-hidden="true">🧺</span>
            <span class="xg-pill ok km-mode-pill">${esc(tierLabel)} · Ready</span>
          </div>
          <div class="km-mode-copy">
            <strong>Word Wagon</strong>
            <small>Endless words, phrases &amp; sentences</small>
          </div>
        </button>
        <button class="xg-btn km-mode-card km-mode-dojo" data-go="dojo" type="button" data-testid="mac-dojo-btn">
          <div class="km-mode-top">
            <span class="km-mode-icon" aria-hidden="true">⌘</span>
            <span class="xg-pill ${dojoPillClass} km-mode-pill">${esc(dojoPillLabel)}</span>
          </div>
          <div class="km-mode-copy">
            <strong>Mac Key Dojo</strong>
            <small>Live sandbox for ⌘←, ⌘→, ⌥←, ⌥→, ⌘⌫, ⌘C/V/Z/S</small>
          </div>
        </button>
      </div>
      ${hasVerse ? `<div class="row-actions" style="margin-top:10px;"><button class="xg-btn xg-btn-sm" data-go="verse" type="button">🏮 Practice Family Memory Verse</button></div>` : ''}
      <div class="xg-banner" style="margin-top:auto;">
        ${weak.length ? `Adaptive focus keys: ${esc(weak.join(', '))}` : 'Tip: Switch Core / Medium / Extended Hard in the top bar anytime!'}
      </div>
    </section>
    <aside class="panel side">${guideHtml(state.guide, 'greet', 0, 'barn')}</aside>
  </div>`;
}

function paintGarden() {
  const target = state.targets[state.index] || 's';
  const cue = CUES[target] || { word: 'letter', file: '' };
  const picture = cue.file ? cueImg(cue.file) : '⌨️';
  const pots = state.targets
    .map((_, idx) => {
      const pot = idx < state.index ? 'pot-bloom' : idx === state.index ? 'pot-sprout' : 'pot-empty';
      const cls = idx < state.index ? 'on' : idx === state.index ? 'now' : '';
      return `<img class="pip ${cls}" src="${ART}/${pot}.png" alt="" />`;
    })
    .join('');
  return `<div class="stage"><section class="panel play garden" id="board" tabindex="0">
    <div class="km-subbar">
      <button class="xg-btn xg-btn-sm" data-go="home" type="button">← Barn</button>
      <span class="xg-pill">Key Garden · ${state.index + 1}/${state.targets.length}</span>
      <span class="dots">${pots}</span>
    </div>
    <div class="word-row">
      <div class="picture-cue" aria-hidden="true">${picture}</div>
      <div class="letter-cue" aria-label="${esc(cue.word)}">${esc(target)}</div>
    </div>
    <p class="km-cue-caption">${esc(cue.word)}</p>
    ${keyboardHtml(target, state.wrong)}
    <div class="guide-row">${guideHtml(state.guide, state.wrong ? 'mistake' : 'hint', state.index)}</div>
  </section></div>`;
}

function paintWagon() {
  const word = currentWord();
  const hidden = state.verseMode && state.versePhase === 'memory';
  const tiles = [...word]
    .map((ch, idx) => {
      const cls = idx < state.charIndex ? 'tile done' : idx === state.charIndex ? 'tile now' : 'tile';
      const show = hidden && idx >= state.charIndex ? '' : ch === ' ' ? '␣' : ch;
      return `<div class="${cls}" aria-label="${esc(ch)}">${esc(show)}</div>`;
    })
    .join('');
  const shift = Math.min(state.charIndex, 6);
  const compactClass = word.length > 16 ? 'is-sentence' : '';
  return `<div class="stage"><section class="panel play wagon" id="board" tabindex="0">
    <div class="km-subbar">
      <button class="xg-btn xg-btn-sm" data-go="home" type="button">← Barn</button>
      <span class="xg-pill">Word Wagon · ${state.wordIndex + 1}/${state.wagonWords.length}</span>
      <button class="xg-btn xg-btn-sm xg-btn-primary" type="button" id="hear">🔊 Hear It</button>
    </div>
    <img class="wagon-sprite" alt="" src="${ART}/wagon.png" style="--wagon-x:${shift}" />
    <div class="word-row ${compactClass}">${tiles}</div>
    ${keyboardHtml(expectedChar(), state.wrong)}
    ${guideHtml(state.guide, state.wrong ? 'mistake' : 'hint', state.wordIndex)}
  </section></div>`;
}

function paintDojo() {
  const cur = state.dojoList[state.dojoIdx] || state.dojoList[0];
  const checklist = state.dojoList
    .map((step, i) => {
      const done = state.dojoDoneIds.has(step.id);
      const active = i === state.dojoIdx;
      return `<div class="km-dojo-item ${done ? 'is-done' : ''} ${active ? 'is-active' : ''}">
        <span class="check ${done ? 'on' : ''}">${done ? '✓' : i + 1}</span>
        <span class="km-kbd">${esc(step.shortcut)}</span>
        <span>${esc(step.label)}</span>
      </div>`;
    })
    .join('');

  return `<div class="stage">
    <section class="panel play km-dojo-main">
      <div class="km-subbar">
        <button class="xg-btn xg-btn-sm" data-go="home" type="button">← Barn</button>
        <span class="xg-pill ok">Shortcut Key Dojo · Belt ${state.dojoIdx + 1}/${state.dojoList.length}</span>
        <button class="xg-btn xg-btn-sm" id="resetDojoStep" type="button">🔄 Reset Editor</button>
      </div>
      <div class="km-dojo-mission">
        <span class="km-kbd km-kbd-lg">${esc(cur.shortcut)}</span>
        <div>
          <strong>${esc(cur.label)}</strong>
          <div>${esc(cur.prompt)}</div>
        </div>
      </div>
      <label class="km-editor-label" for="dojoEditor">
        <span>Live Shortcut Sandbox Editor</span>
        <span id="dojoCaret" class="xg-pill">Caret: col 0</span>
      </label>
      <textarea id="dojoEditor" class="xg-paper km-dojo-editor" rows="3" spellcheck="false" data-testid="dojo-editor"></textarea>
      <div id="dojoFeedback" class="xg-banner ${esc(state.dojoTone)}">${esc(state.dojoFeedback)}</div>
      <div class="km-dojo-tip">Tip: On standard PC keyboards, Ctrl also works as a fallback for ⌘; on this device use Command (⌘) & Option (⌥)!</div>
    </section>
    <aside class="panel side">
      <strong>Dojo Belt Checklist</strong>
      <div class="km-dojo-list">${checklist}</div>
      ${guideHtml(state.guide, 'subjects', 2)}
    </aside>
  </div>`;
}

function paintResult() {
  const result = state.lastResult || {};
  const starCount = result.stars || 2;
  const coins = result.awarded || 0;
  const weak = topWeakKeysList();
  return `<div class="stage"><section class="panel play" style="display:grid;place-items:center;">
    <div class="card">
      <h2>Round Complete!</h2>
      <div class="stars" aria-label="${starCount} stars">${stars(starCount)}</div>
      <p>${result.mashed ? 'Steady fingers win coins — try another calm round!' : `+${coins} magic coins earned!`}</p>
      <p>${weak.length ? `Next round will gently boost practice for: ${esc(weak.join(', '))}` : 'Awesome accuracy across all keys!'}</p>
      <div class="row-actions">
        <button class="xg-btn xg-btn-primary" data-go="garden" type="button">🌱 Key Garden</button>
        <button class="xg-btn xg-btn-ok" data-go="wagon" type="button">🧺 Word Wagon</button>
        <button class="xg-btn xg-btn-warn" data-go="dojo" type="button">⌘ Mac Key Dojo</button>
        <button class="xg-btn" data-go="home" type="button">Barn Home</button>
      </div>
    </div>
  </section></div>`;
}

function paint() {
  const body =
    state.screen === 'garden'
      ? paintGarden()
      : state.screen === 'wagon'
        ? paintWagon()
        : state.screen === 'dojo'
          ? paintDojo()
          : state.screen === 'result'
            ? paintResult()
            : paintHome();
  app.innerHTML = body;
  bindGuideStages(app);
  if (state.screen === 'garden' || state.screen === 'wagon') {
    document.getElementById('board')?.focus();
  }
}

app.addEventListener('click', (event) => {
  const go = event.target.closest('[data-go]');
  if (go) {
    sdk.sfx('window-snap');
    const next = go.dataset.go;
    if (next === 'garden') startGarden();
    else if (next === 'wagon') startWagon(false);
    else if (next === 'verse') startWagon(true);
    else if (next === 'dojo') startDojo();
    else {
      state.screen = 'home';
      setGuidePose('idle');
      paint();
    }
    return;
  }
  if (event.target.closest('#hear')) {
    sdk.sfx('press-detent');
    const word = state.verseMode && state.versePhase === 'memory' ? 'From memory' : currentWord();
    void say(word);
    return;
  }
  if (event.target.closest('#resetDojoStep')) {
    sdk.sfx('window-snap');
    setupDojoEditor();
    return;
  }
  const keyBtn = event.target.closest('[data-key]');
  if (!keyBtn) return;
  const key = keyBtn.dataset.key;
  if (state.screen === 'garden') onGardenKey(key);
  else if (state.screen === 'wagon') onWagonKey(key);
});

app.addEventListener('keyup', (event) => {
  if (event.target?.id === 'dojoEditor') syncDojoCaretReadout(event.target);
});
app.addEventListener('click', (event) => {
  if (event.target?.id === 'dojoEditor') syncDojoCaretReadout(event.target);
});

window.addEventListener(
  'keydown',
  (event) => {
    if (state.screen === 'dojo') {
      if (document.activeElement?.id === 'dojoEditor') {
        handleDojoKeydown(event);
      }
      return;
    }
    if (state.screen !== 'garden' && state.screen !== 'wagon') return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    let key = '';
    if (event.key === 'Backspace') key = 'delete';
    else if (event.key === 'Enter') key = 'enter';
    else if (event.key === ' ') key = ' ';
    else if (event.key.length === 1) key = event.key;
    if (!key) return;
    event.preventDefault();
    if (state.screen === 'garden') onGardenKey(key);
    else if (state.screen === 'wagon') onWagonKey(key);
  },
  true
);

async function boot() {
  state.ctx = await sdk.ready();
  applyTheme(state.ctx);
  sdk.onThemeChange((update) => applyTheme({ ...state.ctx, ...update }));

  state.director = new DifficultyDirector({ slug: 'keyboard-meadow', sdk });
  await state.director.hydrate(state.ctx, 'typing');

  const savedWeak = await sdk.load('weak-keys');
  if (savedWeak && typeof savedWeak === 'object') state.weakStats = savedWeak;

  state.guide = await loadGuide(state.ctx.guideId, 'wave');
  setGuideListener(state.guide, state.ctx.displayName);

  state.modeBar = mountModeBar(topBarEl, state.director, {
    title: '⌨️ Keyboard Meadow',
    onTierChange: () => {
      sdk.sfx('window-snap');
      if (state.screen === 'garden') startGarden();
      else if (state.screen === 'wagon') startWagon(state.verseMode);
      else if (state.screen === 'dojo') startDojo();
      else {
        nextAdaptiveRound();
        paint();
      }
    },
  });

  nextAdaptiveRound();
  updateStatsBar();

  if (state.screen === 'garden') startGarden();
  else if (state.screen === 'wagon') startWagon(false);
  else if (state.screen === 'dojo') startDojo();
  else {
    setGuidePose('wave');
    paint();
    await new Promise((resolve) => window.setTimeout(resolve, cycleMs(state.guide, 'wave')));
    const greet = lineSpec(state.guide.pack, 'greet', 0);
    await say(fillTemplate(greet.template, { name: state.ctx.displayName || '', place: 'Keyboard Barn' }), {
      id: greet.id,
      bucket: 'greet',
    });
  }
}

void boot();
