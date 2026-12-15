/**
 * Offline game SDK. Games post messages to the shell. The shell calls the agent
 * with the signed-in child. A page opened on its own gets a demo context so the
 * art can be reviewed without the agent.
 */

const DEMO_VERSES_FLAG = 'demoVerse';

function demoContext() {
  const params = new URLSearchParams(location.search);
  const theme = params.get('theme') === 'little' || params.get('theme') === 'adventurers' ? params.get('theme') : 'explorers';
  const grade = params.get('grade') === '1' || params.get('grade') === '2' ? params.get('grade') : 'K';
  const grades = { math: grade, reading: grade, writing: grade, bible: grade, science: grade, logic: grade, typing: grade };
  const verses = params.get(DEMO_VERSES_FLAG) === '1'
    ? [{
        id: 'demo-practice',
        reference: 'Practice line',
        translationLabel: 'test data, not a family verse',
        text: 'Practice line. The sun is warm.',
        recitalStatus: 'none',
      }]
    : [];
  return {
    displayName: 'Explorer',
    theme,
    tokens: null,
    gradeBySubject: grades,
    readAloud: theme !== 'adventurers',
    reducedMotion: params.get('motion') === 'reduce',
    showWpm: params.get('wpm') === 'live' || params.get('wpm') === 'best' ? params.get('wpm') : 'off',
    guideId: ['tumble', 'wren', 'juniper', 'bramble', 'pebble'].includes(params.get('guide') || '') ? params.get('guide') : 'tumble',
    stageStart: params.get('stage') || 'K0',
    coins: 42,
    minutesLeft: 38,
    verses,
    earnedStickers: [],
    demo: true,
  };
}

export function installSdk() {
  let seq = 1;
  const waiters = new Map();
  let pending = null;
  const alone = window.parent === window;

  window.addEventListener('message', (event) => {
    const data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'XPLOREOS_FLUSH') {
      const job = pending;
      pending = null;
      const finish = (result) => {
        window.parent.postMessage({ type: 'XPLOREOS_FLUSHED', requestId: data.requestId, result }, '*');
      };
      if (!job) finish(null);
      else report(job.round, true).then(finish);
      return;
    }
    const resolve = data.requestId ? waiters.get(data.requestId) : null;
    if (!resolve) return;
    waiters.delete(data.requestId);
    if (data.type === 'XPLOREOS_CONTEXT') resolve(data.context);
    else resolve(data.result ?? data);
  });

  function ask(type, extra) {
    if (alone) return Promise.resolve(null);
    const requestId = `sdk-${seq++}`;
    return new Promise((resolve) => {
      waiters.set(requestId, resolve);
      window.parent.postMessage({ type, requestId, ...extra }, '*');
      window.setTimeout(() => {
        if (!waiters.has(requestId)) return;
        waiters.delete(requestId);
        resolve(null);
      }, 4000);
    });
  }

  async function ready() {
    if (alone) return demoContext();
    const context = await ask('XPLOREOS_READY', {});
    return context || demoContext();
  }

  async function report(round, fromFlush) {
    if (!fromFlush) pending = null;
    if (alone) {
      const attempts = Array.isArray(round.attempts) ? round.attempts : [];
      const hits = attempts.filter((item) => item.correct && item.firstTry).length;
      const accuracy = attempts.length ? hits / attempts.length : 0;
      const stars = accuracy >= 0.95 ? 3 : accuracy >= 0.85 ? 2 : 1;
      const mashed = accuracy < 0.6;
      return {
        ok: true,
        stars,
        mashed,
        awarded: mashed ? 0 : 5 + (stars === 3 ? 3 : 0),
        awards: mashed ? [] : [{ coins: 5, label: 'Round complete' }],
        levelUps: [],
        stickers: [],
        offerEasier: false,
        weakKeys: [],
        stage: { id: round.stageId || 'K0', passed: false, gate: '0 of 2 days at 90%', nextStep: 'Keep going.' },
        balance: null,
        demo: true,
      };
    }
    const result = await ask('XPLOREOS_REPORT', { round });
    return result || { ok: false, awards: [], levelUps: [], stickers: [], awarded: 0 };
  }

  function queue(round) {
    pending = { round };
  }

  function gameSlug() {
    const match = location.pathname.match(/\/(keyboard-meadow|greenhollow)(?:\/|$)/);
    return match ? match[1] : 'greenhollow';
  }

  async function save(key, value) {
    if (alone) {
      sessionStorage.setItem(`xplore-save:${key}`, JSON.stringify(value));
      return;
    }
    await ask('XPLOREOS_SAVE', { key, value, game: gameSlug() });
  }

  async function load(key) {
    if (alone) {
      const raw = sessionStorage.getItem(`xplore-save:${key}`);
      return raw ? JSON.parse(raw) : null;
    }
    const result = await ask('XPLOREOS_LOAD', { key, game: gameSlug() });
    return result ? result.value : null;
  }

  function speak(text) {
    const line = String(text || '');
    if (!line) return;
    if (!alone) window.parent.postMessage({ type: 'XPLOREOS_SPEAK', text: line }, '*');
    if ('speechSynthesis' in window) {
      try {
        const utter = new SpeechSynthesisUtterance(line);
        utter.rate = 0.92;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utter);
      } catch {
        /* local speech is optional */
      }
    }
  }

  function launch(slug) {
    if (alone) {
      if (slug === 'keyboard-meadow') location.href = '/games/keyboard-meadow/index.html';
      else if (slug === 'greenhollow') location.href = '/games/greenhollow/index.html';
      return;
    }
    window.parent.postMessage({ type: 'XPLOREOS_LAUNCH', slug }, '*');
  }

  async function setGuide(guideId) {
    if (alone) return { ok: true, guideId, demo: true };
    return ask('XPLOREOS_GUIDE', { guideId });
  }

  async function requestRecital(verseId) {
    if (alone) return { ok: true, demo: true, status: 'pending' };
    return ask('XPLOREOS_RECITAL', { verseId });
  }

  async function completeMilestone(slug, coins, label) {
    if (alone) return { ok: true, demo: true };
    return ask('XPLOREOS_MILESTONE', { slug, coins, label });
  }

  window.addEventListener('pagehide', () => {
    if (!pending || alone) return;
    window.parent.postMessage({ type: 'XPLOREOS_REPORT', requestId: `flush-${seq++}`, round: pending.round }, '*');
    pending = null;
  });

  const api = { ready, report, queue, save, load, speak, launch, setGuide, requestRecital, completeMilestone };
  window.XploreOS = api;
  return api;
}

export const sdk = installSdk();
