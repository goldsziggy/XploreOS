import { sdk } from '/games/_sdk/xploreos-sdk.js';
import { applyTheme, bindGuideStages, chips, cycleMs, esc, guideHtml, guideStageHtml, keyboardHtml, loadGuide, presentGuideLine, setGuideListener, setGuidePose, shellHtml } from '/games/_sdk/ui.js';
import { fillTemplate, lineFor, lineSpec } from '/games/_sdk/guide-pack.js';
import { generateGrainItems, grainLevelsForGrade, tenFrameCells } from '/games/greenhollow/math.js';
import { phonicsItems } from '/games/greenhollow/phonics.js';
import { STICKER_BOOK, emptyPlacements } from '/games/greenhollow/stickers.js';

const PLACES = [
  { id: 'verse', label: 'Lantern Hill', subject: 'Bible and memory', game: 'Verse Climb', x: 94, y: 95 },
  { id: 'tower', label: 'Compass Tower', subject: 'Logic and maps', game: 'Map Runner', x: 336, y: 94, soon: true },
  { id: 'tree', label: 'Sound Treehouse', subject: 'Reading', game: 'Sound Swing', x: 573, y: 97 },
  { id: 'mill', label: 'Millstone Math', subject: 'Math', game: 'Grain Sacks', x: 90, y: 293 },
  { id: 'cottage', label: 'Postcard Cottage', subject: 'Writing', game: 'Postcard Builder', x: 334, y: 290, soon: true },
  { id: 'lab', label: 'Creek Lab', subject: 'Science', game: 'Float or Sink', x: 590, y: 295, soon: true },
  { id: 'nook', label: 'Story Nook', subject: 'Reading', game: 'Read-Along', x: 85, y: 455, soon: true },
  { id: 'barn', label: 'Keyboard Barn', subject: 'Typing', game: 'Key Garden and Word Wagon', x: 333, y: 457 },
  { id: 'wagon', label: 'Sticker Wagon', subject: 'Rewards', game: 'Sticker Book', x: 590, y: 461 },
];

const GUIDES = ['tumble', 'wren', 'juniper', 'bramble', 'pebble'];
const app = document.getElementById('app');
const params = new URLSearchParams(location.search);
const state = {
  ctx: null,
  guide: null,
  screen: params.get('screen') || 'hub',
  place: 'verse',
  trail: { mill: false, tree: false, verse: false, barn: false },
  items: [],
  index: 0,
  attempts: [],
  wrong: null,
  levelName: '',
  skill: '',
  roundStarted: 0,
  result: null,
  stickers: emptyPlacements(),
  armed: null,
  page: 'math',
  lanternStep: 0,
  verse: null,
  blank: '',
  order: [],
  pickedOrder: [],
  typed: '',
};

function basePose() {
  if (state.screen === 'mill' || state.screen === 'tree' || state.screen === 'lantern') return 'think';
  return 'idle';
}

function say(text, line) {
  if (state.ctx?.readAloud === false || !text) return Promise.resolve();
  const pose = line?.pose || (line?.bucket === 'cheer' ? 'cheer' : line?.bucket === 'think' ? 'think' : 'talk');
  return presentGuideLine(state.guide, { id: line?.id || '', text, pose, restore: basePose() });
}

function gradeFor(subject) {
  const grade = state.ctx?.gradeBySubject?.[subject];
  return grade === '1' || grade === '2' ? grade : 'K';
}

function focusLine() {
  const place = PLACES.find((item) => item.id === state.place);
  if (!place || !state.guide) return '';
  if (gradeFor('math') === 'K' && state.place === 'mill') return 'Count to 20 and make 10.';
  return state.guide.pack.lines.places[state.place] || '';
}

function valleySvg() {
  const places = PLACES.map((place) => {
    const on = place.id === state.place;
    const width = place.label.length * 9 + 28;
    return `<g class="place" data-place="${place.id}" transform="translate(${place.x},${place.y})" tabindex="0" role="button" aria-label="${esc(place.label)}" opacity="${place.soon ? 0.7 : 1}">
      ${on ? '<ellipse rx="70" ry="50" cy="-6" fill="rgba(246,196,83,.28)" stroke="#9C6B1F" stroke-width="3" stroke-dasharray="8 6"/>' : ''}
      <image href="/games/greenhollow/art/landmarks/landmark-${place.id}.png" x="-60" y="-90" width="120" height="120"/>
      <rect x="${-width / 2}" y="28" width="${width}" height="30" rx="15" fill="${on ? '#E6B85C' : '#FFFDF6'}" stroke="#9C6B1F" stroke-width="2"/>
      <text x="0" y="48" text-anchor="middle" font-size="16" font-weight="800" fill="#4A2B0B">${esc(place.label)}</text>
    </g>`;
  }).join('');
  return `<div class="valley-wrap"><svg class="valley" viewBox="0 0 690 578" role="img" aria-label="Greenhollow Valley">
    <image href="/games/greenhollow/art/hub-map.jpg" x="0" y="0" width="690" height="578"/>
    ${places}
  </svg>${walkerHtml()}</div>`;
}

function walkerTop(place) {
  return ((place.y + 22) / 578) * 100;
}

function walkerHtml() {
  if (!state.guide) return '';
  const place = PLACES.find((item) => item.id === state.place) || PLACES[0];
  const left = (place.x / 690) * 100;
  return `<div class="map-walker" data-walker style="left:${left}%;top:${walkerTop(place)}%">${guideStageHtml(state.guide, basePose() === 'think' ? 'idle' : basePose(), 128)}</div>`;
}

function reduced() {
  return document.body.dataset.reduceMotion === '1';
}

function walkBetween(from, to) {
  const walker = document.querySelector('[data-walker]');
  const stage = walker?.querySelector('[data-guide-stage]');
  if (!walker || !stage || reduced()) return Promise.resolve();
  stage.dataset.lock = '1';
  stage.dataset.anim = 'walk';
  stage.dataset.flip = to.x < from.x ? '1' : '0';
  stage._started = performance.now();
  const ms = Math.min(1400, Math.max(380, Math.hypot(to.x - from.x, to.y - from.y) * 2.4));
  walker.style.transitionDuration = `${ms}ms`;
  walker.style.left = `${(to.x / 690) * 100}%`;
  walker.style.top = `${walkerTop(to)}%`;
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function trailHtml() {
  const rows = [
    ['mill', 'Millstone Math'],
    ['tree', 'Sound Treehouse'],
    ['verse', state.trail.verse ? 'Lantern Hill' : 'Lantern Hill, when a verse is ready'],
    ['barn', 'Keyboard Barn'],
  ];
  return `<div class="trail"><strong>Today's Trail</strong>${rows.map(([id, label]) => `<div><span class="check ${state.trail[id] ? 'on' : ''}">${state.trail[id] ? '✓' : ''}</span><span>${esc(label)}</span></div>`).join('')}</div>`;
}

function paintHub() {
  const place = PLACES.find((item) => item.id === state.place) || PLACES[0];
  const little = state.ctx?.theme === 'little';
  const side = `<aside class="panel side">
    ${guideHtml(state.guide, 'greet', 0, state.place)}
    ${little ? '' : trailHtml()}
    <div class="panel" style="box-shadow:none">
      <strong>${esc(place.label)}</strong>
      <div class="optional-read">${esc(place.subject)} · ${esc(place.game)}</div>
      <p>${esc(focusLine())}</p>
      <button class="go ${place.soon ? '' : 'good'}" type="button" data-go="${place.id}" ${place.soon ? 'disabled' : ''}>${place.soon ? 'Coming soon' : "Let's go!"}</button>
    </div>
    <button class="go" type="button" data-go="guides">Choose a guide</button>
  </aside>`;
  const map = `<section class="panel play">${little ? guideHtml(state.guide, 'greet', 1) : ''}${valleySvg()}</section>`;
  return `<div class="stage">${map}${side}</div>`;
}

function paintGuides() {
  const cards = GUIDES.map((id) => {
    const selected = id === state.guide?.id ? 'selected' : '';
    const loaded = state.allGuides?.[id];
    const face = loaded
      ? guideStageHtml(loaded, id === state.guide?.id ? 'wave' : 'idle', 120, { own: true })
      : `<img src="/games/guides/${id}/portrait.jpg" alt="" />`;
    return `<button class="portrait-pick ${selected}" type="button" data-guide="${id}">
      ${face}
      <span>${esc(id[0].toUpperCase() + id.slice(1))}</span>
    </button>`;
  }).join('');
  return `<div class="stage"><section class="panel play"><h2>Choose a guide</h2><div class="grid-places">${cards}</div>
    <button class="go" type="button" data-go="hub">Back to the valley</button></section>
    <aside class="panel side">${guideHtml(state.guide, 'greet', 2)}</aside></div>`;
}

function objects(picture, count) {
  return Array.from({ length: Math.min(count, 20) }, () => picture).join('');
}

function paintMill() {
  const item = state.items[state.index];
  if (!item) return '<p>The mill is resting.</p>';
  const frame = state.wrong ? `<div class="tenframe" aria-label="Ten frame">${tenFrameCells(Math.min(10, item.answer)).map((on) => `<i class="${on ? 'on' : ''}"></i>`).join('')}</div>` : '';
  const shown = item.kind === 'count' || item.kind === 'bond' ? `<div class="picture-cue" aria-label="${item.count}">${objects(item.picture, item.count)}</div>` : `<div class="letter-cue">${esc(item.prompt)}</div>`;
  const choices = item.choices.map((choice) => `<button class="choice" type="button" data-answer="${choice}">${choice}</button>`).join('');
  return `<div class="stage"><section class="panel play"><div class="chips"><span class="chip strong">Grain Sacks</span><span class="chip">${state.index + 1} / ${state.items.length}</span></div>
    ${shown}<p>${esc(item.spoken)}</p>${frame}<div class="choices">${choices}</div>
    <button class="go" type="button" id="hear">Hear it</button>
    ${guideHtml(state.guide, state.wrong ? 'mistake' : 'hint', state.index, 'mill')}
  </section></div>`;
}

function paintTree() {
  const item = state.items[state.index];
  if (!item) return '<p>The treehouse is quiet.</p>';
  const choices = item.choices.map((choice) => `<button class="choice picture" type="button" data-choice="${esc(choice.id)}" aria-label="${esc(choice.id)}">${choice.picture}<span class="optional-read">${esc(choice.label)}</span></button>`).join('');
  return `<div class="stage"><section class="panel play"><div class="chips"><span class="chip strong">Sound Swing</span></div>
    <button class="go" type="button" id="hear">Hear the sound</button>
    <div class="choices">${choices}</div>
    ${guideHtml(state.guide, state.wrong ? 'mistake' : 'hint', 0, 'tree')}
  </section></div>`;
}

function paintLantern() {
  const verse = state.verse;
  if (!verse) {
    return `<div class="stage"><section class="panel play"><h2>Lantern Hill</h2><p>A grown-up can type a verse for you. The hill does not come with any verses of its own.</p>
      <button class="go" type="button" data-go="hub">Back to the valley</button>${guideHtml(state.guide, 'hint', 0, 'verse')}</section></div>`;
  }
  const step = state.lanternStep;
  let body = '';
  if (step === 0) body = `<p>${esc(verse.text)}</p><button class="go" type="button" data-step="heard">I heard it</button>`;
  if (step === 1) {
    const words = verse.text.split(/\s+/);
    const missing = words[Math.min(1, words.length - 1)];
    const shown = words.map((word, index) => (index === 1 ? '____' : word)).join(' ');
    const options = [missing, 'and', 'the'].filter((word, index, list) => list.indexOf(word) === index);
    body = `<p>${esc(shown)}</p><div class="choices">${options.map((word) => `<button class="choice" type="button" data-blank="${esc(word)}">${esc(word)}</button>`).join('')}</div>`;
  }
  if (step === 2) {
    const chunks = verse.text.split(/[,.]/).map((part) => part.trim()).filter(Boolean).slice(0, 3);
    state.order = state.order.length ? state.order : chunks;
    body = `<p>Tap the phrases in order.</p><div class="choices">${state.order.filter((part) => !state.pickedOrder.includes(part)).map((part) => `<button class="choice" type="button" data-phrase="${esc(part)}">${esc(part)}</button>`).join('')}</div><p>${esc(state.pickedOrder.join(' · '))}</p>`;
  }
  if (step === 3) {
    body = `<p>Type it from memory.</p><div class="letter-cue" aria-label="Typed so far">${esc(state.typed || '…')}</div>${keyboardHtml('', '')}`;
  }
  if (step === 4) body = `<p>Say it to a grown-up. They can mark it in Parent Mode.</p><button class="go good" type="button" data-step="recital">I said it</button>`;
  const names = ['Listen', 'Fill the blank', 'Order the phrases', 'Type from memory', 'Say it to a grown-up'];
  return `<div class="stage"><section class="panel play"><div class="chips"><span class="chip strong">${esc(names[step])}</span><span class="chip">${esc(verse.reference)}</span></div>
    <p class="optional-read">${esc(verse.translationLabel)}</p>${body}
    <button class="go" type="button" id="hear">Hear it</button>
    ${guideHtml(state.guide, 'hint', step, 'verse')}
  </section></div>`;
}

function paintStickers() {
  const pages = Object.keys(STICKER_BOOK).map((page) => `<button class="go ${page === state.page ? 'strong' : ''}" type="button" data-page="${page}" style="background:${page === state.page ? 'var(--gold)' : '#fff'}">${esc(page)}</button>`).join('');
  const earned = new Set(state.ctx?.earnedStickers || []);
  const stickers = STICKER_BOOK[state.page].map((sticker) => {
    const have = earned.has(sticker.id);
    return `<button class="choice picture" type="button" data-sticker="${esc(sticker.id)}" ${have ? '' : 'disabled'} aria-label="${esc(sticker.name)}">${sticker.picture}<span class="optional-read">${esc(sticker.name)}</span></button>`;
  }).join('');
  const slots = (state.stickers[state.page] || []).map((id, index) => {
    const sticker = STICKER_BOOK[state.page].find((item) => item.id === id);
    return `<button class="slot ${state.armed ? 'armed' : ''}" type="button" data-slot="${index}" aria-label="Sticker spot ${index + 1}">${sticker ? sticker.picture : ''}</button>`;
  }).join('');
  return `<div class="stage"><section class="panel play"><h2>Sticker Wagon</h2><p>Stickers are earned by learning. Tap a sticker, then tap a spot. No dragging, and coins cannot buy them.</p>
    <div class="row-actions">${pages}</div><div class="choices">${stickers}</div><div class="slots">${slots}</div>
    <button class="go" type="button" data-go="hub">Back to the valley</button>
  </section><aside class="panel side">${guideHtml(state.guide, 'cheer', 1, 'wagon')}</aside></div>`;
}

function paint() {
  const body = state.screen === 'guides' ? paintGuides()
    : state.screen === 'mill' ? paintMill()
      : state.screen === 'tree' ? paintTree()
        : state.screen === 'lantern' ? paintLantern()
          : state.screen === 'stickers' ? paintStickers()
            : paintHub();
  app.innerHTML = shellHtml('Greenhollow Valley', chips(state.ctx), body);
  bindGuideStages(app);
}

function startMill() {
  const levels = grainLevelsForGrade(gradeFor('math'));
  const level = levels[0];
  state.items = generateGrainItems(level, 60).slice(0, 8);
  state.levelName = level.id;
  state.skill = level.skill;
  state.index = 0;
  state.wrong = null;
  state.attempts = [];
  state.roundStarted = Date.now();
  state.screen = 'mill';
  setGuidePose('think');
  paint();
  say(state.items[0]?.spoken || 'How many?');
}

function startTree() {
  const all = phonicsItems(gradeFor('reading'));
  state.items = all.slice(0, 8);
  state.index = 0;
  state.wrong = null;
  state.attempts = [];
  state.roundStarted = Date.now();
  state.screen = 'tree';
  setGuidePose('think');
  paint();
  say(state.items[0]?.spoken || 'Listen.');
}

function startLantern() {
  state.verse = state.ctx?.verses?.[0] || null;
  state.lanternStep = state.verse?.recitalStatus === 'try_again' ? 3 : 0;
  state.typed = '';
  state.pickedOrder = [];
  state.order = [];
  state.attempts = [];
  state.roundStarted = Date.now();
  state.screen = 'lantern';
  setGuidePose('think');
  paint();
  if (state.verse) say(state.verse.text);
  else say('A grown-up can type a verse for you.');
}

async function finish(skill, game) {
  const round = { game, roundId: `${game}-${Date.now()}`, attempts: state.attempts };
  sdk.queue(round);
  const result = await sdk.report(round);
  state.result = result;
  if (typeof result?.balance === 'number') state.ctx.coins = result.balance;
  else if (result?.awarded) state.ctx.coins += result.awarded;
  if (result?.stickers?.length) state.ctx.earnedStickers = [...new Set([...(state.ctx.earnedStickers || []), ...result.stickers])];
  state.trail[state.place] = true;
  await sdk.save('trail', state.trail);
  state.screen = 'hub';
  setGuidePose('cheer');
  paint();
  const cheer = lineSpec(state.guide.pack, 'cheer', 0);
  await say(cheer.template, { id: cheer.id, bucket: 'cheer', pose: 'cheer' });
  void skill;
}

function pushAttempt(skill, itemId, correct) {
  state.attempts.push({
    skillId: skill,
    itemId,
    correct,
    firstTry: correct && !state.wrong,
    hints: state.wrong ? 1 : 0,
    ms: Math.max(180, Date.now() - state.roundStarted),
    at: Date.now(),
  });
}

app.addEventListener('click', async (event) => {
  const placeHit = event.target.closest('[data-place]');
  if (placeHit && state.screen === 'hub') {
    const nextId = placeHit.dataset.place;
    const from = PLACES.find((item) => item.id === state.place);
    const place = PLACES.find((item) => item.id === nextId);
    if (from && place && from.id !== place.id) await walkBetween(from, place);
    state.place = nextId;
    setGuidePose('idle');
    paint();
    if (place?.soon) {
      const soon = lineSpec(state.guide.pack, 'comingSoon', 0);
      await say(fillTemplate(soon.template, { place: place.label }), { id: soon.id, bucket: 'comingSoon' });
    } else if (place) {
      const spec = lineSpec(state.guide.pack, 'places', 0, place.id);
      await say(fillTemplate(spec.template, { place: place.label }), { id: spec.id, bucket: 'places' });
    }
    return;
  }
  const guidePick = event.target.closest('[data-guide]');
  if (guidePick) {
    const id = guidePick.dataset.guide;
    await sdk.setGuide(id);
    state.ctx.guideId = id;
    state.guide = await loadGuide(id, 'wave');
    setGuideListener(state.guide, state.ctx.displayName);
    setGuidePose('wave');
    paint();
    await new Promise((resolve) => window.setTimeout(resolve, cycleMs(state.guide, 'wave')));
    await say(state.guide.pack.catchphrase, { pose: 'wave' });
    return;
  }
  const go = event.target.closest('[data-go]');
  if (go) {
    const id = go.dataset.go;
    if (id === 'hub' || id === 'guides' || id === 'stickers') {
      state.screen = id === 'stickers' ? 'stickers' : id;
      state.place = id === 'stickers' ? 'wagon' : state.place;
      if (id === 'guides') {
        state.allGuides = {};
        await Promise.all(GUIDES.map(async (guideId) => {
          state.allGuides[guideId] = await loadGuide(guideId, guideId === state.guide?.id ? 'wave' : 'idle');
        }));
        setGuidePose('wave');
      } else {
        setGuidePose(basePose());
      }
      paint();
      return;
    }
    if (id === 'mill') startMill();
    else if (id === 'tree') startTree();
    else if (id === 'verse') startLantern();
    else if (id === 'barn') sdk.launch('keyboard-meadow');
    else if (id === 'wagon') {
      state.screen = 'stickers';
      paint();
    }
    return;
  }
  if (event.target.id === 'hear') {
    const item = state.items[state.index];
    say(state.screen === 'lantern' ? state.verse?.text || '' : item?.spoken || '');
    return;
  }
  const answer = event.target.closest('[data-answer]');
  if (answer && state.screen === 'mill') {
    const item = state.items[state.index];
    const correct = Number(answer.dataset.answer) === item.answer;
    if (!correct) {
      state.wrong = true;
      pushAttempt(item.skill, item.id, false);
      paint();
      say('Look at the ten frame.');
      return;
    }
    pushAttempt(item.skill, item.id, true);
    state.wrong = null;
    state.index += 1;
    if (state.index >= state.items.length) {
      await finish(item.skill, 'greenhollow');
      return;
    }
    paint();
    say(state.items[state.index].spoken);
    return;
  }
  const choice = event.target.closest('[data-choice]');
  if (choice && state.screen === 'tree') {
    const item = state.items[state.index];
    const correct = choice.dataset.choice === item.answer;
    pushAttempt(item.skill, item.id, correct);
    if (!correct) {
      state.wrong = true;
      paint();
      say(item.spoken);
      return;
    }
    state.wrong = null;
    state.index += 1;
    if (state.index >= state.items.length) {
      await finish(item.skill, 'greenhollow');
      return;
    }
    paint();
    say(state.items[state.index].spoken);
    return;
  }
  if (event.target.dataset.step === 'heard') {
    state.attempts.push({ skillId: 'bible.listen', itemId: state.verse.id, correct: true, firstTry: true, hints: 0, ms: 400, at: Date.now() });
    state.lanternStep = 1;
    paint();
    return;
  }
  const blank = event.target.closest('[data-blank]');
  if (blank && state.verse) {
    const words = state.verse.text.split(/\s+/);
    const correct = blank.dataset.blank === words[Math.min(1, words.length - 1)];
    pushAttempt('bible.verse.short', `${state.verse.id}-blank`, correct);
    if (!correct) {
      say('Listen once more.');
      return;
    }
    state.lanternStep = 2;
    paint();
    return;
  }
  const phrase = event.target.closest('[data-phrase]');
  if (phrase && state.verse) {
    state.pickedOrder.push(phrase.dataset.phrase);
    if (state.pickedOrder.length >= state.order.length) {
      const correct = state.pickedOrder.join(' ') === state.order.join(' ');
      pushAttempt('bible.verse.short', `${state.verse.id}-order`, correct);
      state.lanternStep = 3;
    }
    paint();
    return;
  }
  if (event.target.dataset.step === 'recital' && state.verse) {
    pushAttempt('bible.verse.short', `${state.verse.id}-memory`, true);
    await sdk.requestRecital(state.verse.id);
    state.verse.recitalStatus = 'pending';
    await finish('bible.verse.short', 'greenhollow');
    return;
  }
  const keyBtn = event.target.closest('[data-key]');
  if (keyBtn && state.screen === 'lantern' && state.lanternStep === 3 && state.verse) {
    const key = keyBtn.dataset.key;
    if (key === 'delete') state.typed = state.typed.slice(0, -1);
    else if (key === ' ') state.typed += ' ';
    else if (key.length === 1) state.typed += key;
    else if (key === 'enter') {
      const correct = state.typed.trim().toLowerCase() === state.verse.text.trim().toLowerCase();
      pushAttempt('typing.copy.verse', state.verse.id, correct);
      state.lanternStep = correct ? 4 : 3;
      if (!correct) say('Look again, then try the words.');
    }
    paint();
    return;
  }
  const sticker = event.target.closest('[data-sticker]');
  if (sticker) {
    state.armed = sticker.dataset.sticker;
    paint();
    return;
  }
  const slot = event.target.closest('[data-slot]');
  if (slot && state.armed) {
    state.stickers[state.page][Number(slot.dataset.slot)] = state.armed;
    state.armed = null;
    await sdk.save('stickers', state.stickers);
    paint();
  }
  const page = event.target.closest('[data-page]');
  if (page) {
    state.page = page.dataset.page;
    state.armed = null;
    paint();
  }
});

window.addEventListener('keydown', (event) => {
  if (state.screen === 'hub' && (event.key === 'Enter' || event.key === ' ')) {
    const place = PLACES.find((item) => item.id === state.place);
    if (place && !place.soon) {
      event.preventDefault();
      app.querySelector(`[data-go="${place.id}"]`)?.click();
    }
  }
});

async function boot() {
  state.ctx = await sdk.ready();
  applyTheme(state.ctx);
  state.guide = await loadGuide(state.ctx.guideId, 'wave');
  setGuideListener(state.guide, state.ctx.displayName);
  const savedTrail = await sdk.load('trail');
  if (savedTrail) state.trail = { ...state.trail, ...savedTrail };
  const savedStickers = await sdk.load('stickers');
  if (savedStickers) state.stickers = savedStickers;
  if (state.screen === 'guides' || state.screen === 'mill' || state.screen === 'tree' || state.screen === 'lantern' || state.screen === 'stickers') {
    if (state.screen === 'mill') startMill();
    else if (state.screen === 'tree') startTree();
    else if (state.screen === 'lantern') startLantern();
    else {
      if (state.screen === 'guides') {
        state.allGuides = {};
        await Promise.all(GUIDES.map(async (guideId) => {
          state.allGuides[guideId] = await loadGuide(guideId, guideId === state.guide?.id ? 'wave' : 'idle');
        }));
        setGuidePose('wave');
      }
      paint();
    }
  } else {
    state.screen = 'hub';
    setGuidePose('wave');
    paint();
    await new Promise((resolve) => window.setTimeout(resolve, cycleMs(state.guide, 'wave')));
    const greet = lineSpec(state.guide.pack, 'greet', 0);
    await say(fillTemplate(greet.template, { name: state.ctx.displayName || '' }), { id: greet.id, bucket: 'greet' });
  }
}

void boot();
