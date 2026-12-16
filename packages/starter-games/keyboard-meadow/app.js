import { sdk } from '/games/_sdk/xploreos-sdk.js';
import { matchMacShortcut } from '/games/_sdk/shortcuts.js';
import { applyTheme, bindGuideStages, chips, cycleMs, esc, guideHtml, keyboardHtml, loadGuide, presentGuideLine, setGuideListener, setGuidePose, shellHtml, stars } from '/games/_sdk/ui.js';
import { fillTemplate, lineSpec } from '/games/_sdk/guide-pack.js';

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

function cueImg(file) {
  return `<img src="${ART}/cues/${file}" alt="" />`;
}

const STAGES = {
  K0: { title: 'Find the letter', keys: ['s', 'a', 't', 'p', 'i', 'n', 'm', 'd'], count: 8 },
  K1: { title: 'Home row', keys: ['a', 's', 'd', 'f', 'j', 'k', 'l'], count: 8 },
  K2: { title: 'Top row', keys: ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p', 'a', 's', 'd', 'f'], count: 8 },
  K3: { title: 'Bottom row', keys: ['z', 'x', 'c', 'v', 'b', 'n', 'm', ',', '.'], count: 8 },
  K4: { title: 'Space and fix', keys: [' ', 'enter', 'delete'], count: 6, special: true },
  W1: { title: 'Short words', words: { K: ['cat', 'sun', 'pig', 'hop', 'red', 'bus', 'log', 'jam', 'fox', 'web'], '1': ['cat', 'sun', 'pig', 'map', 'hat', 'bed', 'fox', 'web'] } },
  W2: { title: 'Blends and sight words', words: { K: ['jump', 'frog', 'stop', 'the', 'said'], '1': ['jump', 'frog', 'flag', 'the', 'said', 'because'] } },
  W3: { title: 'Patterns', words: { K: ['ship', 'chat', 'then', 'see', 'rain'], '1': ['ship', 'sheep', 'chain', 'cake', 'stone'] } },
  W4: { title: 'Sentences', lines: ['The cat can hop.', 'A red fox sat.', 'The pig is in the sun.'] },
  W5: { title: 'Memory verse' },
};

const app = document.getElementById('app');
const params = new URLSearchParams(location.search);
const state = {
  ctx: null,
  guide: null,
  screen: params.get('screen') || 'home',
  stage: 'K0',
  targets: [],
  index: 0,
  errors: 0,
  wrong: '',
  roundStarted: 0,
  attempts: [],
  wagonWords: [],
  wordIndex: 0,
  charIndex: 0,
  versePhase: 'copy',
  shortcutStep: 0,
  shortcutMarks: { copy: false, paste: false, undo: false, save: false, tab: false, arrows: 0 },
  starX: 0,
  starY: 0,
  result: null,
  plants: 0,
};

function grade() {
  return state.ctx?.gradeBySubject?.typing === '1' || state.ctx?.gradeBySubject?.typing === '2' ? '1' : 'K';
}

function basePose() {
  if (state.screen === 'garden' || state.screen === 'wagon' || state.screen === 'shortcuts') return 'think';
  if (state.screen === 'result') return 'cheer';
  return 'idle';
}

function say(text, line) {
  if (state.ctx?.readAloud === false || !text) return Promise.resolve();
  const pose = line?.pose || (line?.bucket === 'cheer' ? 'cheer' : 'talk');
  return presentGuideLine(state.guide, { id: line?.id || '', text, pose, restore: basePose() });
}

function freshGarden() {
  const spec = STAGES[state.stage] || STAGES.K0;
  const keys = spec.keys || ['s', 'a', 't'];
  const weak = new Set(state.result?.weakKeys || []);
  const pool = [];
  keys.forEach((key) => {
    pool.push(key);
    if (weak.has(key)) pool.push(key);
  });
  state.targets = Array.from({ length: spec.count || 8 }, (_, index) => pool[index % pool.length]);
  state.index = 0;
  state.errors = 0;
  state.wrong = '';
  state.plants = 0;
  state.attempts = [];
  state.roundStarted = Date.now();
}

function freshWagon() {
  const spec = STAGES[state.stage];
  if (state.stage === 'W5') {
    const verse = state.ctx?.verses?.[0];
    state.wagonWords = verse ? [verse.text] : [];
  } else if (state.stage === 'W4') {
    state.wagonWords = spec.lines;
  } else {
    state.wagonWords = (spec.words?.[grade()] || spec.words?.K || []).slice(0, 10);
  }
  state.wordIndex = 0;
  state.charIndex = 0;
  state.errors = 0;
  state.wrong = '';
  state.attempts = [];
  state.versePhase = 'copy';
  state.roundStarted = Date.now();
}

function currentWord() {
  return state.wagonWords[state.wordIndex] || '';
}

function expectedChar() {
  const word = currentWord();
  return word[state.charIndex] || '';
}

function record(skillId, itemId, correct, key, expected) {
  state.attempts.push({
    skillId,
    itemId,
    correct,
    firstTry: correct && !state.wrong,
    hints: state.wrong ? 1 : 0,
    ms: Math.max(160, Date.now() - ((state.attempts.length ? state.attempts[state.attempts.length - 1].at : state.roundStarted))),
    at: Date.now(),
    extra: { key, expected },
  });
}

async function finishRound(stageId) {
  const round = {
    game: 'keyboard-meadow',
    roundId: `km-${stageId}-${Date.now()}`,
    stageId,
    attempts: state.attempts,
  };
  sdk.queue(round);
  const result = await sdk.report(round);
  state.result = result;
  if (typeof result?.balance === 'number') state.ctx.coins = result.balance;
  else if (!result?.mashed && result?.awarded) state.ctx.coins += result.awarded;
  await sdk.save('meadow', { stage: state.stage, at: Date.now() });
  state.screen = 'result';
  setGuidePose('cheer');
  paint();
  const cheer = state.guide ? lineSpec(state.guide.pack, 'cheer', 0) : null;
  await say(cheer?.template || state.guide?.pack.catchphrase || 'Nice work.', { id: cheer?.id || '', bucket: 'cheer', pose: 'cheer' });
}

function onGardenKey(key) {
  const target = state.targets[state.index];
  const spec = STAGES[state.stage];
  if (spec?.special) {
    onSpecial(key);
    return;
  }
  const hit = key.toLowerCase() === target;
  record(`typing.key.letter.${target}`, target, hit, key, target);
  if (hit) {
    state.plants += 1;
    state.wrong = '';
    state.index += 1;
    const cue = CUES[target];
    if (cue) say(`${target}. ${cue.word}.`);
    if (state.index >= state.targets.length) {
      void finishRound(state.stage);
      return;
    }
  } else {
    state.errors += 1;
    state.wrong = key;
  }
  paint();
}

function onSpecial(key) {
  const target = state.targets[state.index];
  const hit = key === target || (target === ' ' && key === ' ');
  record('typing.key.control', target, hit, key, target);
  if (hit) {
    state.wrong = '';
    state.index += 1;
    if (state.index >= state.targets.length) {
      void finishRound('K4');
      return;
    }
  } else {
    state.errors += 1;
    state.wrong = key;
  }
  paint();
}

function onWagonKey(key) {
  const expected = expectedChar();
  if (!expected) return;
  const want = state.stage === 'W4' || state.stage === 'W5' ? expected : expected.toLowerCase();
  const got = key.length === 1 && (state.stage === 'W4' || state.stage === 'W5') ? key : key.toLowerCase();
  const hit = got === want;
  const skill = state.stage === 'W5' ? 'typing.copy.verse' : state.stage === 'W4' ? 'typing.sentence' : 'typing.word.cvc';
  record(skill, `${currentWord()}:${state.charIndex}`, hit, key, expected);
  if (!hit) {
    state.errors += 1;
    state.wrong = key;
    paint();
    return;
  }
  state.wrong = '';
  state.charIndex += 1;
  if (state.charIndex < currentWord().length) {
    paint();
    return;
  }
  state.wordIndex += 1;
  state.charIndex = 0;
  if (state.wordIndex < state.wagonWords.length) {
    paint();
    return;
  }
  if (state.stage === 'W5' && state.versePhase === 'copy') {
    state.versePhase = 'memory';
    state.wordIndex = 0;
    state.charIndex = 0;
    state.wrong = '';
    paint();
    say('Now from memory. The words are hidden.');
    return;
  }
  void finishRound(state.stage);
}

function onShortcut(name) {
  if (state.screen !== 'shortcuts') return;
  const marks = state.shortcutMarks;
  if (name === 'tab') marks.tab = true;
  if (name.startsWith('arrow')) marks.arrows += 1;
  if (name === 'copy') marks.copy = true;
  if (name === 'paste' && marks.copy) marks.paste = true;
  if (name === 'undo') marks.undo = true;
  if (name === 'save') marks.save = true;
  if (name === 'arrow-right') state.starX = Math.min(2, state.starX + 1);
  if (name === 'arrow-left') state.starX = Math.max(0, state.starX - 1);
  if (name === 'arrow-down') state.starY = Math.min(2, state.starY + 1);
  if (name === 'arrow-up') state.starY = Math.max(0, state.starY - 1);
  const done = [
    ['typing.short.edit', 'tab', marks.tab],
    ['typing.short.arrows', 'arrows', marks.arrows >= 3],
    ['typing.short.copy', 'copy', marks.copy && marks.paste],
    ['typing.short.undo', 'undo', marks.undo && marks.save],
  ];
  state.attempts = done.filter((row) => row[2]).map((row) => ({
    skillId: row[0],
    itemId: row[1],
    correct: true,
    firstTry: true,
    hints: 0,
    ms: 400,
    at: Date.now(),
    extra: { key: row[1] },
  }));
  if (done.every((row) => row[2])) {
    void finishRound('S4');
    return;
  }
  paint();
}

function paintHome() {
  return `<div class="stage"><section class="panel play">
    <h2>Keyboard Meadow</h2>
    <p>Accuracy first. Nothing here is a race, and nothing is a fail.</p>
    <div class="row-actions">
      <button class="go" data-go="garden" type="button">Key Garden</button>
      <button class="go" data-go="wagon" type="button">Word Wagon</button>
      <button class="go" data-go="shortcuts" type="button">Mac shortcuts</button>
    </div>
    <p class="optional-read">Stage ${esc(state.stage)}. ${esc(state.ctx?.showWpm === 'off' ? 'Speed stays hidden.' : 'Speed is a personal best only.')}</p>
  </section><aside class="panel side">${guideHtml(state.guide, 'greet', 0, 'barn')}</aside></div>`;
}

function paintGarden() {
  const target = state.targets[state.index] || 's';
  const cue = CUES[target] || { word: 'letter', file: '' };
  const special = STAGES[state.stage]?.special;
  const prompt = special
    ? target === ' ' ? 'Press the space bar.' : target === 'enter' ? 'Press return.' : 'Press delete.'
    : cue.word;
  const picture = special ? cueImg('cue-keyboard.png') : cue.file ? cueImg(cue.file) : '␣';
  const pots = state.targets.map((_, index) => {
    const pot = index < state.index ? 'pot-bloom' : index === state.index ? 'pot-sprout' : 'pot-empty';
    const cls = index < state.index ? 'on' : index === state.index ? 'now' : '';
    return `<img class="pip ${cls}" src="${ART}/${pot}.png" alt="" />`;
  }).join('');
  return `<div class="stage"><section class="panel play garden" id="board" tabindex="0">
    <div class="chips"><span class="chip strong">${esc(STAGES[state.stage]?.title || 'Key Garden')}</span><span class="dots">${pots}</span></div>
    <div class="word-row"><div class="picture-cue" aria-hidden="true">${picture}</div>
      <div class="letter-cue" aria-label="${esc(prompt)}">${special ? esc(target === ' ' ? 'space' : target) : esc(target)}</div></div>
    <p>${esc(prompt)}</p>
    ${keyboardHtml(target === ' ' ? ' ' : target, state.wrong)}
    <div class="guide-row">${guideHtml(state.guide, state.wrong ? 'mistake' : 'hint', state.index)}</div>
  </section></div>`;
}

function paintWagon() {
  const word = currentWord();
  const hidden = state.stage === 'W5' && state.versePhase === 'memory';
  if (!word) {
    return `<div class="stage"><section class="panel play wagon"><h2>No family verse yet</h2>
      <p>A grown-up can type one. Nothing is stored in the game ahead of time.</p>
      <button class="go" data-go="home" type="button">Back to the Barn</button>
    </section><aside class="panel side">${guideHtml(state.guide, 'hint', 2, 'verse')}</aside></div>`;
  }
  const tiles = [...word].map((ch, index) => {
    const cls = index < state.charIndex ? 'tile done' : index === state.charIndex ? 'tile now' : 'tile';
    const show = hidden && index >= state.charIndex ? '' : ch === ' ' ? '␣' : ch;
    return `<div class="${cls}" aria-label="${esc(ch)}">${esc(show)}</div>`;
  }).join('');
  const speed = state.ctx?.showWpm === 'live' ? `<span class="chip">Speed on</span>` : '';
  const shift = Math.min(state.charIndex, 6);
  return `<div class="stage"><section class="panel play wagon" id="board" tabindex="0">
    <div class="chips"><span class="chip strong">${esc(STAGES[state.stage]?.title || 'Word Wagon')}</span>${speed}</div>
    <img class="wagon-sprite" alt="" src="${ART}/wagon.png" style="--wagon-x:${shift}" />
    <div class="word-row"><button class="go hear" type="button" id="hear" aria-label="Hear the word"><img src="${ART}/prop-hand-bell.png" alt="" />Hear it</button>${tiles}</div>
    ${keyboardHtml(expectedChar(), state.wrong)}
    ${guideHtml(state.guide, state.wrong ? 'mistake' : 'hint', state.wordIndex)}
  </section></div>`;
}

function paintShortcuts() {
  const marks = state.shortcutMarks;
  const items = [
    ['Tab', marks.tab],
    ['Arrows', marks.arrows >= 3],
    ['Command C then V', marks.copy && marks.paste],
    ['Command Z and Command S', marks.undo && marks.save],
  ];
  return `<div class="stage"><section class="panel play" id="board" tabindex="0">
    <h2>Mac shortcuts</h2>
    <p>Command is the Meta key. Press the real keys. Tab, arrows, Command C, V, Z, and S.</p>
    <div class="trail">${items.map(([label, on]) => `<div><span class="check ${on ? 'on' : ''}">${on ? '✓' : ''}</span><span>${esc(label)}</span></div>`).join('')}</div>
    <p aria-label="Star map">Star is at column ${state.starX + 1}, row ${state.starY + 1}. Move it with the arrow keys.</p>
    ${keyboardHtml('', '')}
    ${guideHtml(state.guide, 'subjects', 2)}
  </section></div>`;
}

function paintResult() {
  const result = state.result || {};
  const starCount = result.stars || 1;
  const coins = result.awarded || 0;
  const note = result.mashed ? 'This round rests. Coins wait for a steadier try.' : `+${coins} coins`;
  return `<div class="stage"><section class="panel play"><div class="card">
    <h2>${state.screen === 'result' ? 'Round complete' : ''}</h2>
    <div class="stars" aria-label="${starCount} stars">${stars(starCount)}</div>
    <p>${esc(result.stage?.nextStep || 'Keep going.')}</p>
    <p>${esc(result.stage?.gate || '')}</p>
    <p>${esc(note)}</p>
    <p>${result.weakKeys?.length ? `Tricky keys: ${esc(result.weakKeys.join(', '))}` : 'No tricky keys this round.'}</p>
    <div class="row-actions">
      <button class="go" data-go="again" type="button">Another round</button>
      <button class="go" data-go="home" type="button">Back to the Barn</button>
    </div>
  </div></section></div>`;
}

function paint() {
  const body = state.screen === 'garden'
    ? paintGarden()
    : state.screen === 'wagon'
      ? paintWagon()
      : state.screen === 'shortcuts'
        ? paintShortcuts()
        : state.screen === 'result'
          ? paintResult()
          : paintHome();
  const title = state.screen === 'wagon' ? 'Keyboard Barn: Word Wagon' : state.screen === 'garden' ? 'Keyboard Barn: Key Garden' : 'Keyboard Meadow';
  app.innerHTML = shellHtml(title, chips(state.ctx), body);
  bindGuideStages(app);
  const board = document.getElementById('board');
  board?.focus();
}

function begin(screen) {
  state.screen = screen;
  if (screen === 'garden') {
    const order = ['K0', 'K1', 'K2', 'K3', 'K4'];
    const start = state.ctx?.stageStart || 'K0';
    state.stage = order.includes(start) ? start : order.includes(params.get('stage')) ? params.get('stage') : 'K0';
    if (params.get('stage') && order.includes(params.get('stage'))) state.stage = params.get('stage');
    freshGarden();
  } else if (screen === 'wagon') {
    const order = ['W1', 'W2', 'W3', 'W4', 'W5'];
    const start = params.get('stage') || (order.includes(state.ctx?.stageStart) ? state.ctx.stageStart : 'W1');
    state.stage = order.includes(start) ? start : 'W1';
    freshWagon();
  } else if (screen === 'shortcuts') {
    state.shortcutMarks = { copy: false, paste: false, undo: false, save: false, tab: false, arrows: 0 };
    state.starX = 0;
    state.starY = 0;
    state.roundStarted = Date.now();
    state.attempts = [];
  }
  setGuidePose(screen === 'garden' || screen === 'wagon' || screen === 'shortcuts' ? 'think' : 'idle');
  paint();
  if (screen === 'garden') {
    const target = state.targets[0];
    const cue = CUES[target];
    if (cue) say(`${target}. ${cue.word}.`);
  }
}

app.addEventListener('click', (event) => {
  const go = event.target.closest('[data-go]');
  if (go) {
    const next = go.dataset.go;
    if (next === 'again') begin(state.stage.startsWith('W') ? 'wagon' : state.stage.startsWith('S') ? 'shortcuts' : 'garden');
    else if (next === 'home') {
      state.screen = 'home';
      paint();
    } else begin(next);
    return;
  }
  if (event.target.closest('#hear')) {
    const word = state.stage === 'W5' && state.versePhase === 'memory' ? 'From memory' : currentWord();
    say(word);
    return;
  }
  const keyBtn = event.target.closest('[data-key]');
  if (!keyBtn) return;
  const key = keyBtn.dataset.key;
  if (state.screen === 'garden') onGardenKey(key === 'meta' ? 'meta' : key);
  else if (state.screen === 'wagon') onWagonKey(key);
  else if (state.screen === 'shortcuts') {
    const shortcut = key === 'Tab' ? 'tab' : key.startsWith('Arrow') ? (key === 'ArrowLeft' ? 'arrow-left' : key === 'ArrowRight' ? 'arrow-right' : key === 'ArrowUp' ? 'arrow-up' : 'arrow-down') : null;
    if (shortcut) onShortcut(shortcut);
  }
});

window.addEventListener('keydown', (event) => {
  if (state.screen !== 'garden' && state.screen !== 'wagon' && state.screen !== 'shortcuts') return;
  const shortcut = matchMacShortcut(event);
  if (shortcut && state.screen === 'shortcuts') {
    event.preventDefault();
    onShortcut(shortcut);
    return;
  }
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
});

async function boot() {
  const ctx = await sdk.ready();
  state.ctx = ctx;
  applyTheme(ctx);
  state.guide = await loadGuide(ctx.guideId, 'wave');
  setGuideListener(state.guide, ctx.displayName);
  const saved = await sdk.load('meadow');
  if (saved && saved.stage) state.stage = saved.stage;
  if (state.screen === 'garden' || state.screen === 'wagon' || state.screen === 'shortcuts') begin(state.screen);
  else {
    setGuidePose('wave');
    paint();
    await new Promise((resolve) => window.setTimeout(resolve, cycleMs(state.guide, 'wave')));
    const greet = lineSpec(state.guide.pack, 'greet', 0);
    await say(fillTemplate(greet.template, { name: ctx.displayName || '', place: 'Keyboard Barn' }), { id: greet.id, bucket: 'greet' });
  }
}

void boot();
