import { sdk } from '/games/_sdk/xploreos-sdk.js';
import { DifficultyDirector, mountModeBar } from '/games/_sdk/procedural-director.js';
import {
  applyTheme,
  bindGuideStages,
  cycleMs,
  esc,
  guideHtml,
  guideStageHtml,
  keyboardHtml,
  loadGuide,
  presentGuideLine,
  setGuideListener,
  setGuidePose,
} from '/games/_sdk/ui.js';
import { fillTemplate, lineSpec } from '/games/_sdk/guide-pack.js';
import { generateGrainItems, grainLevelsForGrade, tenFrameCells } from '/games/greenhollow/math.js';
import { phonicsItems } from '/games/greenhollow/phonics.js';
import { STICKER_BOOK, emptyPlacements } from '/games/greenhollow/stickers.js';
import { ALL_VALLEY_PLACES, generateRound, verifyRound } from '/games/greenhollow/generator.js';

const GUIDES = ['tumble', 'wren', 'juniper', 'bramble', 'pebble'];
const MAP_W = 840;
const MAP_H = 560;

const topBarEl = document.getElementById('topBar');
const app = document.getElementById('app');
const params = new URLSearchParams(location.search);

const state = {
  ctx: null,
  guide: null,
  director: null,
  modeBar: null,
  screen: params.get('screen') || 'hub',
  place: 'mill',
  questBoard: null,
  completedBeacons: {},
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
  order: [],
  pickedOrder: [],
  typed: '',
  allGuides: null,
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

function activeBeaconIds() {
  return new Set((state.questBoard?.beacons || []).map((b) => b.stationId));
}

function updateStatsBar() {
  if (!state.modeBar) return;
  const beacons = state.questBoard?.beacons || [];
  const doneCount = beacons.filter((b) => state.completedBeacons[b.stationId]).length;
  const coins = state.ctx?.coins ?? 0;
  state.modeBar.setStatHtml(
    `<span class="xg-pill ok">Beacons ${doneCount}/${beacons.length}</span>` +
      `<span class="xg-pill">12 Stations</span>` +
      `<span class="xg-pill warn">🪙 ${coins}</span>`
  );
}

function focusLine(place) {
  if (!place || !state.guide) return '';
  const beacon = (state.questBoard?.beacons || []).find((b) => b.stationId === place.id);
  if (beacon) return `Daily Quest Beacon: ${beacon.missionGoal}! (+${beacon.coinReward} coins)`;
  const guideMap = state.guide.pack.lines.places || {};
  if (place.id === 'mill' && gradeFor('math') === 'K') return 'Count to 20 and make 10.';
  if (guideMap[place.id]) return guideMap[place.id];
  return `Visit ${place.label} for fresh ${place.subject} adventures!`;
}

function walkerTop(place) {
  return ((place.y + 18) / MAP_H) * 100;
}

function walkerHtml() {
  if (!state.guide) return '';
  const place = ALL_VALLEY_PLACES.find((p) => p.id === state.place) || ALL_VALLEY_PLACES[0];
  const left = (place.x / MAP_W) * 100;
  return `<div class="map-walker" data-walker style="left:${left}%;top:${walkerTop(place)}%">${guideStageHtml(
    state.guide,
    basePose() === 'think' ? 'idle' : basePose(),
    104
  )}</div>`;
}

function valleySvg() {
  const beaconSet = activeBeaconIds();
  const nodes = ALL_VALLEY_PLACES.map((place) => {
    const on = place.id === state.place;
    const isBeacon = beaconSet.has(place.id);
    const done = Boolean(state.completedBeacons[place.id] || state.trail[place.id]);
    const labelW = Math.max(96, Math.min(156, place.label.length * 7.6 + 22));
    const art = place.landmarkImg
      ? `<image href="/games/greenhollow/art/landmarks/${place.landmarkImg}" x="-42" y="-58" width="84" height="84"/>`
      : `<circle cx="0" cy="-16" r="32" fill="var(--xg-surface)" stroke="${isBeacon ? 'var(--xg-warn)' : 'var(--xg-border-strong)'}" stroke-width="3"/>
         <text x="0" y="-4" text-anchor="middle" font-size="30">${place.emoji}</text>`;

    return `<g class="gh-place ${on ? 'is-selected' : ''} ${isBeacon ? 'is-beacon' : ''}" data-place="${place.id}" transform="translate(${place.x},${place.y})" tabindex="0" role="button" aria-label="${esc(place.label)}">
      ${isBeacon ? '<circle cx="0" cy="-16" r="46" class="gh-beacon-ring"/>' : ''}
      ${on ? '<ellipse rx="56" ry="38" cy="-14" class="gh-select-ring"/>' : ''}
      ${art}
      ${isBeacon ? `<g transform="translate(28,-46)"><circle r="13" fill="var(--xg-warn)" stroke="#0f172a" stroke-width="2"/><text x="0" y="5" text-anchor="middle" font-size="13" font-weight="900" fill="#0f172a">${done ? '✓' : '★'}</text></g>` : ''}
      <rect x="${-labelW / 2}" y="22" width="${labelW}" height="24" rx="12" class="gh-label-pill ${on ? 'is-on' : ''}"/>
      <text x="0" y="38" text-anchor="middle" font-size="12" font-weight="800" class="gh-label-text ${on ? 'is-on' : ''}">${esc(place.label)}</text>
    </g>`;
  }).join('');

  return `<div class="valley-wrap gh-valley-wrap">
    <svg class="valley gh-valley-svg" viewBox="0 0 ${MAP_W} ${MAP_H}" role="img" aria-label="Greenhollow Valley 12-Game Hub">
      <image href="/games/greenhollow/art/hub-map.jpg" x="0" y="0" width="${MAP_W}" height="${MAP_H}" preserveAspectRatio="xMidYMid slice" opacity="0.88"/>
      <rect x="0" y="0" width="${MAP_W}" height="${MAP_H}" class="gh-map-tint"/>
      <path d="M 92 92 L 748 92 L 748 282 L 92 282 L 92 468 L 748 468" fill="none" stroke="rgba(255,255,255,0.38)" stroke-width="6" stroke-dasharray="10 10" stroke-linecap="round"/>
      ${nodes}
    </svg>
    ${walkerHtml()}
  </div>`;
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
  const ms = Math.min(1150, Math.max(320, Math.hypot(to.x - from.x, to.y - from.y) * 1.8));
  walker.style.transitionDuration = `${ms}ms`;
  walker.style.left = `${(to.x / MAP_W) * 100}%`;
  walker.style.top = `${walkerTop(to)}%`;
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function dailyQuestsHtml() {
  const board = state.questBoard;
  if (!board) return '';
  const rows = board.beacons
    .map((b) => {
      const done = Boolean(state.completedBeacons[b.stationId]);
      return `<button type="button" class="gh-beacon-card ${done ? 'is-done' : ''}" data-beacon-station="${b.stationId}">
        <span class="gh-beacon-ico">${b.emoji}</span>
        <span class="gh-beacon-body">
          <strong>${esc(b.label)} ${done ? '✓' : '★'}</strong>
          <small>${esc(b.missionGoal)}</small>
        </span>
        <span class="xg-pill warn">+${b.coinReward}</span>
      </button>`;
    })
    .join('');

  return `<div class="gh-quest-box">
    <div class="gh-quest-head">
      <div>
        <strong>✨ ${esc(board.questTheme)}</strong>
        <div class="gh-weather">${esc(board.weather)}</div>
      </div>
      <button type="button" class="xg-btn xg-btn-sm" id="rollQuestsBtn" title="Generate fresh daily quest beacons">🎲 New</button>
    </div>
    <div class="gh-beacon-list">${rows}</div>
  </div>`;
}

function paintHub() {
  const place = ALL_VALLEY_PLACES.find((item) => item.id === state.place) || ALL_VALLEY_PLACES[0];
  const isExternal = place.slug !== 'greenhollow';
  const side = `<aside class="panel side gh-side">
    ${guideHtml(state.guide, 'greet', 0, state.place)}
    <div class="gh-selected-card">
      <div class="gh-sel-head">
        <span>${place.emoji} <strong>${esc(place.label)}</strong></span>
        <span class="xg-pill">${esc(place.subject)}</span>
      </div>
      <p class="gh-sel-desc">${esc(focusLine(place))}</p>
      <div class="gh-sel-actions">
        <button class="xg-btn xg-btn-ok" type="button" data-go="${place.id}" data-testid="enter-station-btn">
          ${isExternal ? `🚀 Launch ${esc(place.label)}` : `✨ Enter ${esc(place.label)}`}
        </button>
        <button class="xg-btn xg-btn-sm" type="button" data-go="guides">🦊 Guide</button>
      </div>
    </div>
    ${dailyQuestsHtml()}
  </aside>`;

  const map = `<section class="panel play gh-map-panel">${valleySvg()}</section>`;
  return `<div class="stage gh-stage">${map}${side}</div>`;
}

function paintGuides() {
  const cards = GUIDES.map((id) => {
    const selected = id === state.guide?.id ? 'selected' : '';
    const loaded = state.allGuides?.[id];
    const face = loaded
      ? guideStageHtml(loaded, id === state.guide?.id ? 'wave' : 'idle', 112, { own: true })
      : `<img src="/games/guides/${id}/portrait.jpg" alt="" />`;
    return `<button class="portrait-pick ${selected}" type="button" data-guide="${id}">
      ${face}
      <span>${esc(id[0].toUpperCase() + id.slice(1))}</span>
    </button>`;
  }).join('');
  return `<div class="stage"><section class="panel play">
    <div class="gh-subhead">
      <h2>Choose Your Valley Guide</h2>
      <button class="xg-btn xg-btn-sm" type="button" data-go="hub">← Back to Valley</button>
    </div>
    <div class="grid-places">${cards}</div>
  </section><aside class="panel side">${guideHtml(state.guide, 'greet', 2)}</aside></div>`;
}

function objects(picture, count) {
  return Array.from({ length: Math.min(count, 20) }, () => picture).join('');
}

function paintMill() {
  const item = state.items[state.index];
  if (!item) return '<p>The mill is resting.</p>';
  const frame = state.wrong
    ? `<div class="tenframe" aria-label="Ten frame">${tenFrameCells(Math.min(10, item.answer))
        .map((on) => `<i class="${on ? 'on' : ''}"></i>`)
        .join('')}</div>`
    : '';
  const shown =
    item.kind === 'count' || item.kind === 'bond'
      ? `<div class="picture-cue" aria-label="${item.count}">${objects(item.picture, item.count)}</div>`
      : `<div class="letter-cue">${esc(item.prompt)}</div>`;
  const choices = item.choices
    .map((choice) => `<button class="xg-btn choice" type="button" data-answer="${choice}">${choice}</button>`)
    .join('');
  return `<div class="stage"><section class="panel play">
    <div class="gh-subhead">
      <button class="xg-btn xg-btn-sm" type="button" data-go="hub">← Valley</button>
      <span class="xg-pill ok">Grain Sacks · ${state.index + 1} / ${state.items.length}</span>
      <button class="xg-btn xg-btn-sm xg-btn-primary" type="button" id="hear">🔊 Hear It</button>
    </div>
    ${shown}
    <p style="text-align:center;font-weight:700;">${esc(item.spoken)}</p>
    ${frame}
    <div class="choices">${choices}</div>
    ${guideHtml(state.guide, state.wrong ? 'mistake' : 'hint', state.index, 'mill')}
  </section></div>`;
}

function paintTree() {
  const item = state.items[state.index];
  if (!item) return '<p>The treehouse is quiet.</p>';
  const choices = item.choices
    .map(
      (choice) =>
        `<button class="xg-btn choice picture" type="button" data-choice="${esc(choice.id)}" aria-label="${esc(choice.id)}">${choice.picture}<span class="optional-read">${esc(choice.label)}</span></button>`
    )
    .join('');
  return `<div class="stage"><section class="panel play">
    <div class="gh-subhead">
      <button class="xg-btn xg-btn-sm" type="button" data-go="hub">← Valley</button>
      <span class="xg-pill ok">Sound Treehouse · ${state.index + 1} / ${state.items.length}</span>
      <button class="xg-btn xg-btn-sm xg-btn-primary" type="button" id="hear">🔊 Hear Sound</button>
    </div>
    <div class="choices" style="margin:24px 0;">${choices}</div>
    ${guideHtml(state.guide, state.wrong ? 'mistake' : 'hint', 0, 'tree')}
  </section></div>`;
}

function paintLantern() {
  const verse = state.verse;
  if (!verse) {
    return `<div class="stage"><section class="panel play">
      <div class="gh-subhead">
        <h2>Lantern Hill</h2>
        <button class="xg-btn xg-btn-sm" type="button" data-go="hub">← Valley</button>
      </div>
      <p>A grown-up can type a family verse in Parent Mode. Lantern Hill does not ship with pre-loaded verses.</p>
      ${guideHtml(state.guide, 'hint', 0, 'verse')}
    </section></div>`;
  }
  const step = state.lanternStep;
  let body = '';
  if (step === 0) body = `<p>${esc(verse.text)}</p><button class="xg-btn xg-btn-primary" type="button" data-step="heard">I heard it</button>`;
  if (step === 1) {
    const words = verse.text.split(/\s+/);
    const missing = words[Math.min(1, words.length - 1)];
    const shown = words.map((word, index) => (index === 1 ? '____' : word)).join(' ');
    const options = [missing, 'and', 'the'].filter((word, index, list) => list.indexOf(word) === index);
    body = `<p>${esc(shown)}</p><div class="choices">${options
      .map((word) => `<button class="xg-btn choice" type="button" data-blank="${esc(word)}">${esc(word)}</button>`)
      .join('')}</div>`;
  }
  if (step === 2) {
    const chunks = verse.text
      .split(/[,.]/)
      .map((part) => part.trim())
      .filter(Boolean)
      .slice(0, 3);
    state.order = state.order.length ? state.order : chunks;
    body = `<p>Tap the phrases in order.</p><div class="choices">${state.order
      .filter((part) => !state.pickedOrder.includes(part))
      .map((part) => `<button class="xg-btn choice" type="button" data-phrase="${esc(part)}">${esc(part)}</button>`)
      .join('')}</div><p>${esc(state.pickedOrder.join(' · '))}</p>`;
  }
  if (step === 3) {
    body = `<p>Type it from memory.</p><div class="letter-cue" aria-label="Typed so far">${esc(state.typed || '…')}</div>${keyboardHtml('', '')}`;
  }
  if (step === 4) {
    body = `<p>Say it to a grown-up. They can mark it in Parent Mode.</p><button class="xg-btn xg-btn-ok" type="button" data-step="recital">I said it</button>`;
  }
  const names = ['Listen', 'Fill the blank', 'Order the phrases', 'Type from memory', 'Say it to a grown-up'];
  return `<div class="stage"><section class="panel play">
    <div class="gh-subhead">
      <button class="xg-btn xg-btn-sm" type="button" data-go="hub">← Valley</button>
      <span class="xg-pill ok">${esc(names[step])} · ${esc(verse.reference)}</span>
      <button class="xg-btn xg-btn-sm xg-btn-primary" type="button" id="hear">🔊 Hear It</button>
    </div>
    <p class="optional-read">${esc(verse.translationLabel)}</p>
    ${body}
    ${guideHtml(state.guide, 'hint', step, 'verse')}
  </section></div>`;
}

function paintStickers() {
  const pages = Object.keys(STICKER_BOOK)
    .map(
      (page) =>
        `<button class="xg-btn xg-btn-sm ${page === state.page ? 'xg-btn-primary' : ''}" type="button" data-page="${page}">${esc(page)}</button>`
    )
    .join('');
  const earned = new Set(state.ctx?.earnedStickers || []);
  const stickers = STICKER_BOOK[state.page]
    .map((sticker) => {
      const have = earned.has(sticker.id);
      return `<button class="xg-btn choice picture" type="button" data-sticker="${esc(sticker.id)}" ${have ? '' : 'disabled'} aria-label="${esc(sticker.name)}">${sticker.picture}<span class="optional-read">${esc(sticker.name)}</span></button>`;
    })
    .join('');
  const slots = (state.stickers[state.page] || [])
    .map((id, index) => {
      const sticker = STICKER_BOOK[state.page].find((item) => item.id === id);
      return `<button class="slot ${state.armed ? 'armed' : ''}" type="button" data-slot="${index}" aria-label="Sticker spot ${index + 1}">${sticker ? sticker.picture : ''}</button>`;
    })
    .join('');
  return `<div class="stage"><section class="panel play">
    <div class="gh-subhead">
      <h2>Sticker Wagon</h2>
      <button class="xg-btn xg-btn-sm" type="button" data-go="hub">← Valley</button>
    </div>
    <p>Stickers are earned by learning. Tap an unlocked sticker, then tap a spot.</p>
    <div class="row-actions">${pages}</div>
    <div class="choices" style="margin:12px 0;">${stickers}</div>
    <div class="slots">${slots}</div>
  </section><aside class="panel side">${guideHtml(state.guide, 'cheer', 1, 'wagon')}</aside></div>`;
}

function paint() {
  const body =
    state.screen === 'guides'
      ? paintGuides()
      : state.screen === 'mill'
        ? paintMill()
        : state.screen === 'tree'
          ? paintTree()
          : state.screen === 'lantern'
            ? paintLantern()
            : state.screen === 'stickers'
              ? paintStickers()
              : paintHub();
  app.innerHTML = body;
  bindGuideStages(app);
  updateStatsBar();
}

function startMill() {
  const levels = grainLevelsForGrade(gradeFor('math'));
  const levelIdx = state.director.tier === 'hard' ? Math.min(3, levels.length - 1) : state.director.tier === 'medium' ? Math.min(2, levels.length - 1) : 0;
  const level = levels[levelIdx];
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
  void say(state.items[0]?.spoken || 'How many?');
}

function startTree() {
  const g = state.director.tier === 'core' ? gradeFor('reading') : '1';
  const all = phonicsItems(g);
  state.items = all.slice(0, 8);
  state.index = 0;
  state.wrong = null;
  state.attempts = [];
  state.roundStarted = Date.now();
  state.screen = 'tree';
  setGuidePose('think');
  paint();
  void say(state.items[0]?.spoken || 'Listen.');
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
  if (state.verse) void say(state.verse.text);
  else void say('A grown-up can type a verse for you.');
}

async function enterStation(placeId) {
  const place = ALL_VALLEY_PLACES.find((p) => p.id === placeId);
  if (!place) return;
  sdk.sfx('window-snap');

  if (place.slug !== 'greenhollow') {
    state.completedBeacons[place.id] = true;
    await sdk.save('daily-beacons-done', state.completedBeacons);
    sdk.launch(place.slug);
    return;
  }

  if (place.action === 'mill') startMill();
  else if (place.action === 'tree') startTree();
  else if (place.action === 'verse') startLantern();
  else if (place.action === 'wagon') {
    state.screen = 'stickers';
    paint();
  }
}

async function finish(skill, game) {
  const round = { game, roundId: `${game}-${Date.now()}`, attempts: state.attempts };
  sdk.queue(round);
  const result = await sdk.report(round);
  state.result = result;
  if (typeof result?.balance === 'number') state.ctx.coins = result.balance;
  else if (result?.awarded) state.ctx.coins = (state.ctx.coins ?? 0) + result.awarded;
  if (result?.stickers?.length) {
    state.ctx.earnedStickers = [...new Set([...(state.ctx.earnedStickers || []), ...result.stickers])];
  }
  state.trail[state.place] = true;
  state.completedBeacons[state.place] = true;
  await sdk.save('trail', state.trail);
  await sdk.save('daily-beacons-done', state.completedBeacons);

  const accuracy = state.attempts.length
    ? state.attempts.filter((a) => a.correct && a.firstTry).length / state.attempts.length
    : 1;
  state.director.recordOutcome(accuracy >= 0.85);
  sdk.sfx('coin-chime');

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

async function rollFreshDailyQuests() {
  state.questBoard = state.director.nextRound(generateRound, verifyRound);
  state.completedBeacons = {};
  await sdk.save('daily-quest-board', state.questBoard);
  await sdk.save('daily-beacons-done', state.completedBeacons);
  sdk.sfx('window-snap');
  paint();
}

app.addEventListener('click', async (event) => {
  if (event.target.closest('#rollQuestsBtn')) {
    await rollFreshDailyQuests();
    return;
  }

  const beaconCard = event.target.closest('[data-beacon-station]');
  if (beaconCard && state.screen === 'hub') {
    const nextId = beaconCard.dataset.beaconStation;
    const from = ALL_VALLEY_PLACES.find((p) => p.id === state.place);
    const to = ALL_VALLEY_PLACES.find((p) => p.id === nextId);
    sdk.sfx('press-detent');
    if (from && to && from.id !== to.id) await walkBetween(from, to);
    state.place = nextId;
    paint();
    await enterStation(nextId);
    return;
  }

  const placeHit = event.target.closest('[data-place]');
  if (placeHit && state.screen === 'hub') {
    const nextId = placeHit.dataset.place;
    const from = ALL_VALLEY_PLACES.find((item) => item.id === state.place);
    const place = ALL_VALLEY_PLACES.find((item) => item.id === nextId);
    sdk.sfx('press-detent');
    if (from && place && from.id !== place.id) await walkBetween(from, place);
    state.place = nextId;
    setGuidePose('idle');
    paint();
    if (place) {
      await say(focusLine(place));
    }
    return;
  }

  const guidePick = event.target.closest('[data-guide]');
  if (guidePick) {
    const id = guidePick.dataset.guide;
    sdk.sfx('press-detent');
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
      sdk.sfx('window-snap');
      state.screen = id === 'stickers' ? 'stickers' : id;
      state.place = id === 'stickers' ? 'wagon' : state.place;
      if (id === 'guides') {
        state.allGuides = {};
        await Promise.all(
          GUIDES.map(async (guideId) => {
            state.allGuides[guideId] = await loadGuide(guideId, guideId === state.guide?.id ? 'wave' : 'idle');
          })
        );
        setGuidePose('wave');
      } else {
        setGuidePose(basePose());
      }
      paint();
      return;
    }
    await enterStation(id);
    return;
  }

  if (event.target.id === 'hear') {
    sdk.sfx('press-detent');
    const item = state.items[state.index];
    void say(state.screen === 'lantern' ? state.verse?.text || '' : item?.spoken || '');
    return;
  }

  const answer = event.target.closest('[data-answer]');
  if (answer && state.screen === 'mill') {
    const item = state.items[state.index];
    const correct = Number(answer.dataset.answer) === item.answer;
    if (!correct) {
      sdk.sfx('lock-rattle');
      state.wrong = true;
      pushAttempt(item.skill, item.id, false);
      paint();
      void say('Look at the ten frame.');
      return;
    }
    sdk.sfx('press-detent');
    pushAttempt(item.skill, item.id, true);
    state.wrong = null;
    state.index += 1;
    if (state.index >= state.items.length) {
      await finish(item.skill, 'greenhollow');
      return;
    }
    paint();
    void say(state.items[state.index].spoken);
    return;
  }

  const choice = event.target.closest('[data-choice]');
  if (choice && state.screen === 'tree') {
    const item = state.items[state.index];
    const correct = choice.dataset.choice === item.answer;
    pushAttempt(item.skill, item.id, correct);
    if (!correct) {
      sdk.sfx('lock-rattle');
      state.wrong = true;
      paint();
      void say(item.spoken);
      return;
    }
    sdk.sfx('press-detent');
    state.wrong = null;
    state.index += 1;
    if (state.index >= state.items.length) {
      await finish(item.skill, 'greenhollow');
      return;
    }
    paint();
    void say(state.items[state.index].spoken);
    return;
  }

  if (event.target.dataset.step === 'heard') {
    sdk.sfx('press-detent');
    state.attempts.push({
      skillId: 'bible.listen',
      itemId: state.verse.id,
      correct: true,
      firstTry: true,
      hints: 0,
      ms: 400,
      at: Date.now(),
    });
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
      sdk.sfx('lock-rattle');
      void say('Listen once more.');
      return;
    }
    sdk.sfx('press-detent');
    state.lanternStep = 2;
    paint();
    return;
  }

  const phrase = event.target.closest('[data-phrase]');
  if (phrase && state.verse) {
    sdk.sfx('press-detent');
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
    sdk.sfx('press-detent');
    const key = keyBtn.dataset.key;
    if (key === 'delete') state.typed = state.typed.slice(0, -1);
    else if (key === ' ') state.typed += ' ';
    else if (key.length === 1) state.typed += key;
    else if (key === 'enter') {
      const correct = state.typed.trim().toLowerCase() === state.verse.text.trim().toLowerCase();
      pushAttempt('typing.copy.verse', state.verse.id, correct);
      state.lanternStep = correct ? 4 : 3;
      if (!correct) void say('Look again, then try the words.');
    }
    paint();
    return;
  }

  const sticker = event.target.closest('[data-sticker]');
  if (sticker) {
    sdk.sfx('press-detent');
    state.armed = sticker.dataset.sticker;
    paint();
    return;
  }

  const slot = event.target.closest('[data-slot]');
  if (slot && state.armed) {
    sdk.sfx('coin-chime');
    state.stickers[state.page][Number(slot.dataset.slot)] = state.armed;
    state.armed = null;
    await sdk.save('stickers', state.stickers);
    paint();
  }

  const page = event.target.closest('[data-page]');
  if (page) {
    sdk.sfx('press-detent');
    state.page = page.dataset.page;
    state.armed = null;
    paint();
  }
});

window.addEventListener('keydown', (event) => {
  if (state.screen === 'hub' && (event.key === 'Enter' || event.key === ' ')) {
    const activeEl = document.activeElement;
    if (activeEl && activeEl.tagName === 'BUTTON') return;
    event.preventDefault();
    void enterStation(state.place);
  }
});

async function boot() {
  state.ctx = await sdk.ready();
  applyTheme(state.ctx);
  sdk.onThemeChange((update) => applyTheme({ ...state.ctx, ...update }));

  state.director = new DifficultyDirector({ slug: 'greenhollow', sdk });
  await state.director.hydrate(state.ctx, 'math');

  state.guide = await loadGuide(state.ctx.guideId, 'wave');
  setGuideListener(state.guide, state.ctx.displayName);

  const savedTrail = await sdk.load('trail');
  if (savedTrail) state.trail = { ...state.trail, ...savedTrail };
  const savedStickers = await sdk.load('stickers');
  if (savedStickers) state.stickers = savedStickers;
  const savedDone = await sdk.load('daily-beacons-done');
  if (savedDone && typeof savedDone === 'object') state.completedBeacons = savedDone;

  // Generate fresh daily quest beacons across ALL 12 games!
  state.questBoard = state.director.nextRound(generateRound, verifyRound);

  state.modeBar = mountModeBar(topBarEl, state.director, {
    title: '🌲 Greenhollow Valley',
    onTierChange: () => {
      void rollFreshDailyQuests();
    },
  });

  if (state.screen === 'mill') startMill();
  else if (state.screen === 'tree') startTree();
  else if (state.screen === 'lantern') startLantern();
  else if (state.screen === 'stickers') paint();
  else if (state.screen === 'guides') {
    state.allGuides = {};
    await Promise.all(
      GUIDES.map(async (guideId) => {
        state.allGuides[guideId] = await loadGuide(guideId, guideId === state.guide?.id ? 'wave' : 'idle');
      })
    );
    setGuidePose('wave');
    paint();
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
