/**
 * Offline game SDK. Games post messages to the shell. The shell calls the agent
 * with the signed-in child. A page opened on its own gets a demo context so the
 * art can be reviewed without the agent.
 */

const DEMO_VERSES_FLAG = 'demoVerse';
const VALID_VISUAL_THEMES = ['obsidian', 'toybox', 'fieldcraft', 'maker'];

const VISUAL_THEME_TOKENS = {
  obsidian: {
    color: {
      bg: '#0E1117',
      bgAccent: '#121720',
      parchment: '#FAF7F0',
      ink: '#F3F4F6',
      inkMuted: '#9CA3AF',
      gold: '#F59E0B',
      goldDeep: '#B45309',
      dock: '#141922',
      accent: '#38BDF8',
      danger: '#EF4444',
    },
    palette: {
      canvas: '#0E1117',
      chrome: '#141922',
      titlebar: '#1C2330',
      window: '#121720',
      accent: '#38BDF8',
      border: 'rgba(255, 255, 255, 0.14)',
    },
  },
  toybox: {
    color: {
      bg: '#EEF6FF',
      bgAccent: '#FFFFFF',
      parchment: '#FFFDF7',
      ink: '#0F172A',
      inkMuted: '#475569',
      gold: '#EA580C',
      goldDeep: '#C2410C',
      dock: '#FFFFFF',
      accent: '#FB923C',
      danger: '#E11D48',
    },
    palette: {
      canvas: '#EEF6FF',
      chrome: '#FFFFFF',
      titlebar: '#FEF08A',
      window: '#FFFFFF',
      accent: '#FB923C',
      border: '#1E293B',
    },
  },
  fieldcraft: {
    color: {
      bg: '#E8E2D5',
      bgAccent: '#F7F4EC',
      parchment: '#FBF9F3',
      ink: '#1C2420',
      inkMuted: '#57635B',
      gold: '#C87D20',
      goldDeep: '#92400E',
      dock: '#1C2A24',
      accent: '#2D7A53',
      danger: '#B9382C',
    },
    palette: {
      canvas: '#E8E2D5',
      chrome: '#1C2A24',
      titlebar: '#1C2A24',
      window: '#F7F4EC',
      accent: '#2D7A53',
      border: 'rgba(28, 42, 36, 0.22)',
    },
  },
  maker: {
    color: {
      bg: '#D8DCE3',
      bgAccent: '#F2F3F5',
      parchment: '#FFFFFF',
      ink: '#181B20',
      inkMuted: '#5B6270',
      gold: '#FF5A1F',
      goldDeep: '#C2410C',
      dock: '#202328',
      accent: '#FF5A1F',
      danger: '#DC2626',
    },
    palette: {
      canvas: '#D8DCE3',
      chrome: '#202328',
      titlebar: '#E2E5EC',
      window: '#F2F3F5',
      accent: '#FF5A1F',
      border: '#C4C9D2',
    },
  },
};

function resolveVisualTheme(value) {
  return typeof value === 'string' && VALID_VISUAL_THEMES.includes(value) ? value : 'obsidian';
}

function buildVisualThemeTokens(ageTheme, visualTheme) {
  const vt = resolveVisualTheme(visualTheme);
  const base = VISUAL_THEME_TOKENS[vt];
  const minLabelPx = ageTheme === 'little' ? 20 : ageTheme === 'adventurers' ? 14 : 18;
  return {
    visualTheme: vt,
    minLabelPx,
    color: { ...base.color },
    palette: { ...base.palette },
  };
}

function applyThemeToDocument(payload) {
  if (typeof document === 'undefined') return;
  const visualTheme = resolveVisualTheme(payload?.visualTheme);
  const root = document.documentElement;
  if (root) {
    root.dataset.visualTheme = visualTheme;
    if (payload?.theme) root.dataset.theme = payload.theme;
  }
  if (document.body) {
    document.body.dataset.visualTheme = visualTheme;
    if (payload?.theme) document.body.dataset.theme = payload.theme;
  }
  const tokens = payload?.tokens;
  if (!tokens || typeof tokens !== 'object' || !root) return;
  for (const [key, value] of Object.entries(tokens)) {
    if (key.startsWith('--') && typeof value === 'string') {
      root.style.setProperty(key, value);
    }
  }
  if (tokens.color && typeof tokens.color === 'object') {
    const c = tokens.color;
    if (c.bg) root.style.setProperty('--bg', c.bg);
    if (c.bgAccent) root.style.setProperty('--bg-accent', c.bgAccent);
    if (c.parchment) root.style.setProperty('--parchment', c.parchment);
    if (c.ink) root.style.setProperty('--ink', c.ink);
    if (c.inkMuted) root.style.setProperty('--muted', c.inkMuted);
    if (c.gold) root.style.setProperty('--gold', c.gold);
    if (c.goldDeep) root.style.setProperty('--gold-deep', c.goldDeep);
    if (c.accent) root.style.setProperty('--good', c.accent);
    if (c.danger) root.style.setProperty('--bad', c.danger);
  }
  if (tokens.palette && typeof tokens.palette === 'object') {
    const p = tokens.palette;
    if (p.canvas) root.style.setProperty('--xplore-canvas-bg', p.canvas);
    if (p.chrome) root.style.setProperty('--xplore-surface-chrome', p.chrome);
    if (p.titlebar) root.style.setProperty('--xplore-surface-titlebar', p.titlebar);
    if (p.window) root.style.setProperty('--xplore-surface-window', p.window);
    if (p.accent) root.style.setProperty('--xplore-accent', p.accent);
    if (p.border) root.style.setProperty('--xplore-border-hairline', p.border);
  }
  if (Number.isFinite(Number(tokens.minLabelPx))) {
    root.style.setProperty('--label', `${Number(tokens.minLabelPx)}px`);
  }
}

let audioSettings = { volumePercent: 100, muted: false, osApplied: false };
let speakImpl = () => Promise.resolve();

export function outputGain() {
  if (audioSettings.muted || !(Number(audioSettings.volumePercent) > 0)) return 0;
  if (audioSettings.osApplied) return 1;
  return Math.max(0, Math.min(1, Number(audioSettings.volumePercent) / 100));
}

export function applyAudioSettings(next) {
  if (!next || typeof next !== 'object') return;
  audioSettings = {
    volumePercent: Number.isFinite(Number(next.volumePercent)) ? Number(next.volumePercent) : audioSettings.volumePercent,
    muted: Boolean(next.muted) || Number(next.volumePercent) === 0,
    osApplied: Boolean(next.osApplied),
  };
  if (audioSettings.muted && typeof window !== 'undefined' && window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
}

export function speak(text) {
  return speakImpl(text);
}

function demoContext() {
  const params = new URLSearchParams(location.search);
  const theme = params.get('theme') === 'little' || params.get('theme') === 'adventurers' ? params.get('theme') : 'explorers';
  const visualTheme = resolveVisualTheme(params.get('visualTheme'));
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
    visualTheme,
    tokens: buildVisualThemeTokens(theme, visualTheme),
    gradeBySubject: grades,
    readAloud: theme !== 'adventurers',
    reducedMotion: params.get('motion') === 'reduce',
    audio: { volumePercent: 100, muted: false, osApplied: false },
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
  const themeListeners = new Set();
  let pending = null;
  let currentTheme = 'explorers';
  const alone = window.parent === window;

  function notifyTheme(update) {
    if (update.theme) currentTheme = update.theme;
    applyThemeToDocument(update);
    for (const listener of themeListeners) {
      try {
        listener(update);
      } catch {
        // Ignore individual listener errors
      }
    }
    if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('xploreos:theme', { detail: update }));
    }
  }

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
    if (data.type === 'XPLOREOS_AUDIO') {
      applyAudioSettings(data.audio);
      return;
    }
    if (data.type === 'XPLOREOS_THEME') {
      const visualTheme = resolveVisualTheme(data.visualTheme);
      const theme =
        data.theme === 'little' || data.theme === 'explorers' || data.theme === 'adventurers'
          ? data.theme
          : currentTheme;
      const tokens = data.tokens ?? buildVisualThemeTokens(theme, visualTheme);
      notifyTheme({ visualTheme, theme, tokens });
      return;
    }
    const resolve = data.requestId ? waiters.get(data.requestId) : null;
    if (!resolve) return;
    waiters.delete(data.requestId);
    if (data.type === 'XPLOREOS_CONTEXT') resolve(data.context);
    else if (data.type === 'XPLOREOS_SPOKEN') resolve();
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
    const raw = alone ? demoContext() : (await ask('XPLOREOS_READY', {})) || demoContext();
    const theme = raw?.theme === 'little' || raw?.theme === 'adventurers' ? raw.theme : 'explorers';
    const visualTheme = resolveVisualTheme(raw?.visualTheme);
    const tokens = raw?.tokens ?? buildVisualThemeTokens(theme, visualTheme);
    const context = {
      ...raw,
      theme,
      visualTheme,
      tokens,
    };
    currentTheme = theme;
    applyAudioSettings(context.audio);
    applyThemeToDocument({ visualTheme, theme, tokens });
    return context;
  }

  function onThemeChange(listener) {
    if (typeof listener !== 'function') return () => {};
    themeListeners.add(listener);
    return () => themeListeners.delete(listener);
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

  function speakLine(text) {
    const line = String(text || '');
    const gain = outputGain();
    if (!line || !(gain > 0)) return Promise.resolve();
    if (!alone) {
      const requestId = `speak-${seq++}`;
      const fallbackMs = Math.min(8000, 500 + line.length * 70);
      return new Promise((resolve) => {
        let settled = false;
        let timer = 0;
        const done = () => {
          if (settled) return;
          settled = true;
          waiters.delete(requestId);
          window.clearTimeout(timer);
          resolve();
        };
        waiters.set(requestId, done);
        timer = window.setTimeout(done, fallbackMs);
        window.parent.postMessage({ type: 'XPLOREOS_SPEAK', requestId, text: line }, '*');
      });
    }
    return new Promise((resolve) => {
      if (!('speechSynthesis' in window)) {
        window.setTimeout(resolve, Math.min(2500, 350 + line.length * 40));
        return;
      }
      try {
        const utter = new SpeechSynthesisUtterance(line);
        utter.rate = 0.92;
        utter.volume = gain;
        let settled = false;
        let timer = 0;
        const done = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          resolve();
        };
        timer = window.setTimeout(done, Math.min(8000, 500 + line.length * 70));
        utter.onend = done;
        utter.onerror = done;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utter);
      } catch {
        resolve();
      }
    });
  }
  speakImpl = speakLine;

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

  const api = {
    ready,
    report,
    queue,
    save,
    load,
    speak: speakLine,
    launch,
    setGuide,
    requestRecital,
    completeMilestone,
    outputGain,
    onThemeChange,
  };
  window.XploreOS = api;
  return api;
}

export const sdk = installSdk();
