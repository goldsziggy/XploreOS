/**
 * XploreOS v0.5 Offline Game SDK.
 * Games communicate with the shell over postMessage; the shell bridges to
 * xploreos-agent with the signed-in child. Opening a game standalone yields
 * a rich demo context with `?visualTheme=...&theme=...&grade=...`.
 */

import { installMacKeymap } from './shortcuts.js';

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

// Per-theme ElevenLabs .ogg low-latency Web Audio SFX cache
const sfxCache = new Map();
let sfxAudioCtx = null;

function ensureAudioCtx() {
  if (typeof window === 'undefined') return null;
  if (!sfxAudioCtx) {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (Ctor) sfxAudioCtx = new Ctor();
  }
  if (sfxAudioCtx && sfxAudioCtx.state === 'suspended') {
    sfxAudioCtx.resume().catch(() => {});
  }
  return sfxAudioCtx;
}

function playFallbackBeep(cue, gain) {
  const ctx = ensureAudioCtx();
  if (!ctx || !(gain > 0)) return;
  try {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const now = ctx.currentTime;
    const freqMap = {
      'hover-tick': [520, 560, 0.035],
      'press-detent': [340, 440, 0.07],
      'window-snap': [420, 620, 0.12],
      'coin-chime': [660, 990, 0.24],
      'dictation-start': [480, 720, 0.12],
      'dictation-stop': [620, 400, 0.12],
      'lock-rattle': [210, 140, 0.16],
      'theme-switch': [440, 660, 0.24],
    };
    const [f1, f2, dur] = freqMap[cue] || [420, 520, 0.08];
    osc.type = cue === 'lock-rattle' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(f1, now);
    osc.frequency.exponentialRampToValueAtTime(f2, now + dur);
    g.gain.setValueAtTime(Math.min(0.14, gain * 0.12), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur);
  } catch {
    // ignore audio fallback error
  }
}

function insertIntoFocusedIframeInput(rawText) {
  if (typeof document === 'undefined') return false;
  const text = String(rawText || '').trim();
  if (!text) return false;
  let target = document.activeElement;
  const isEditable = (el) =>
    el &&
    ((el instanceof HTMLTextAreaElement && !el.disabled && !el.readOnly) ||
      (el instanceof HTMLInputElement && !el.disabled && !el.readOnly && !['button', 'checkbox', 'radio', 'range', 'hidden'].includes(el.type)));
  if (!isEditable(target)) {
    target = document.querySelector('textarea:not([disabled]), input[type="text"]:not([disabled]), input:not([type]):not([disabled])');
  }
  if (!isEditable(target)) return false;
  target.focus();
  const s = target.selectionStart ?? target.value.length;
  const e = target.selectionEnd ?? target.value.length;
  const before = target.value.slice(0, s);
  const after = target.value.slice(e);
  const lead = before.length > 0 && !/\s$/.test(before) && !/^[.,!?;:]/.test(text) ? ' ' : '';
  const inserted = `${lead}${text}`;
  const proto = target instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (setter) setter.call(target, before + inserted + after);
  else target.value = before + inserted + after;
  const caret = before.length + inserted.length;
  try {
    target.setSelectionRange(caret, caret);
  } catch {}
  try {
    target.dispatchEvent(new InputEvent('input', { bubbles: true, data: inserted, inputType: 'insertText' }));
  } catch {
    target.dispatchEvent(new Event('input', { bubbles: true }));
  }
  target.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

function demoContext() {
  const params = new URLSearchParams(location.search);
  const theme = params.get('theme') === 'little' || params.get('theme') === 'adventurers' ? params.get('theme') : 'explorers';
  const visualTheme = resolveVisualTheme(params.get('visualTheme'));
  const grade = params.get('grade') === '1' || params.get('grade') === '2' ? params.get('grade') : '1';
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
    macKeyboardMode: params.get('macKeys') !== '0',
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
  const dictationListeners = new Set();
  const macKeyListeners = new Set();
  let pending = null;
  let currentTheme = 'explorers';
  let currentVisualTheme = 'obsidian';
  let macKeyboardMode = true;
  const alone = typeof window !== 'undefined' ? window.parent === window : true;

  if (typeof document !== 'undefined') {
    installMacKeymap(document, () => macKeyboardMode);
  }

  function notifyTheme(update) {
    if (update.theme) currentTheme = update.theme;
    if (update.visualTheme) currentVisualTheme = resolveVisualTheme(update.visualTheme);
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

  if (typeof window !== 'undefined') {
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
      if (data.type === 'XPLOREOS_MAC_KEYMAP') {
        macKeyboardMode = Boolean(data.enabled);
        for (const fn of macKeyListeners) {
          try { fn(macKeyboardMode); } catch {}
        }
        return;
      }
      if (data.type === 'XPLOREOS_DICTATION_TEXT' && typeof data.text === 'string' && data.text.trim()) {
        const clean = data.text.trim();
        let consumed = false;
        for (const fn of dictationListeners) {
          try {
            if (fn(clean, data.transcriptId) === true) consumed = true;
          } catch {}
        }
        if (!consumed) {
          insertIntoFocusedIframeInput(clean);
        }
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
      if (data.type === 'XPLOREOS_MCP_COMMAND' && data.command && typeof data.command === 'object') {
        const command = data.command;
        const waiter = data.requestId ? waiters.get(data.requestId) : null;
        if (waiter) {
          waiters.delete(data.requestId);
          waiter(command);
        }
        mcpDispatchCommand(command);
        return;
      }
      if (data.type === 'XPLOREOS_MCP_REQUEST_STATE') {
        mcpRespondState(data.requestId);
        return;
      }
      const resolve = data.requestId ? waiters.get(data.requestId) : null;
      if (!resolve) return;
      waiters.delete(data.requestId);
      if (data.type === 'XPLOREOS_CONTEXT') resolve(data.context);
      else if (data.type === 'XPLOREOS_SPOKEN') resolve();
      else resolve(data.result ?? data);
    });
  }

  function ask(type, extra, timeoutMs = 4500) {
    if (alone) return Promise.resolve(null);
    const requestId = `sdk-${seq++}`;
    return new Promise((resolve) => {
      waiters.set(requestId, resolve);
      window.parent.postMessage({ type, requestId, ...extra }, '*');
      window.setTimeout(() => {
        if (!waiters.has(requestId)) return;
        waiters.delete(requestId);
        resolve(null);
      }, timeoutMs);
    });
  }

  async function ready() {
    const raw = alone ? demoContext() : (await ask('XPLOREOS_READY', {})) || demoContext();
    const theme = raw?.theme === 'little' || raw?.theme === 'adventurers' ? raw.theme : 'explorers';
    const visualTheme = resolveVisualTheme(raw?.visualTheme);
    const tokens = raw?.tokens ?? buildVisualThemeTokens(theme, visualTheme);
    macKeyboardMode = raw?.macKeyboardMode !== false;
    const context = {
      ...raw,
      theme,
      visualTheme,
      macKeyboardMode,
      tokens,
    };
    currentTheme = theme;
    currentVisualTheme = visualTheme;
    applyAudioSettings(context.audio);
    applyThemeToDocument({ visualTheme, theme, tokens });
    return context;
  }

  function onThemeChange(listener) {
    if (typeof listener !== 'function') return () => {};
    themeListeners.add(listener);
    return () => themeListeners.delete(listener);
  }

  function onDictation(listener) {
    if (typeof listener !== 'function') return () => {};
    dictationListeners.add(listener);
    return () => dictationListeners.delete(listener);
  }

  function onMacKeymapChange(listener) {
    if (typeof listener !== 'function') return () => {};
    macKeyListeners.add(listener);
    return () => macKeyListeners.delete(listener);
  }

  function isMacKeyboardMode() {
    return macKeyboardMode;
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
    if (typeof location === 'undefined') return 'greenhollow';
    const match = location.pathname.match(/\/games\/([a-z0-9-]+)(?:\/|$)/i);
    return match ? match[1].toLowerCase() : 'greenhollow';
  }

  async function save(key, value) {
    const slug = gameSlug();
    if (alone) {
      try {
        localStorage.setItem(`xplore-save:${slug}:${key}`, JSON.stringify(value));
      } catch {
        sessionStorage.setItem(`xplore-save:${slug}:${key}`, JSON.stringify(value));
      }
      return;
    }
    await ask('XPLOREOS_SAVE', { key, value, game: slug });
  }

  async function load(key) {
    const slug = gameSlug();
    if (alone) {
      try {
        const raw = localStorage.getItem(`xplore-save:${slug}:${key}`) ?? sessionStorage.getItem(`xplore-save:${slug}:${key}`);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    }
    const result = await ask('XPLOREOS_LOAD', { key, game: slug });
    return result ? result.value : null;
  }

  function sfx(cue = 'press-detent') {
    const gain = outputGain();
    if (!(gain > 0)) return;
    const ctx = ensureAudioCtx();
    const url = `/assets/sfx/${currentVisualTheme}/${cue}.ogg`;
    if (!ctx) return;

    const playBuf = (buffer) => {
      try {
        const src = ctx.createBufferSource();
        const g = ctx.createGain();
        src.buffer = buffer;
        if (cue === 'hover-tick' || cue === 'press-detent') {
          src.playbackRate.value = 0.98 + Math.random() * 0.04;
        }
        g.gain.value = Math.min(1, gain * 0.85);
        src.connect(g);
        g.connect(ctx.destination);
        src.start();
      } catch {
        playFallbackBeep(cue, gain);
      }
    };

    const cached = sfxCache.get(url);
    if (cached && cached !== 'loading') {
      playBuf(cached);
      return;
    }
    if (cached === 'loading') {
      playFallbackBeep(cue, gain);
      return;
    }
    sfxCache.set(url, 'loading');
    fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error('missing'))))
      .then((ab) => ctx.decodeAudioData(ab))
      .then((decoded) => {
        sfxCache.set(url, decoded);
        playBuf(decoded);
      })
      .catch(() => {
        sfxCache.delete(url);
        playFallbackBeep(cue, gain);
      });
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

  async function startDictation() {
    if (alone) return { ok: false, offline: true };
    return (await ask('XPLOREOS_DICTATE_START', {})) || { ok: false };
  }

  async function stopDictation() {
    if (alone) return { ok: false, text: '', offline: true };
    return (await ask('XPLOREOS_DICTATE_STOP', {}, 12000)) || { ok: false, text: '' };
  }

  /**
   * One-shot helper: starts local Moonshine STT for up to `durationMs` (or until stopped)
   * and resolves with the recognized text.
   */
  async function dictate(durationMs = 4500) {
    const started = await startDictation();
    if (!started?.ok) return '';
    await new Promise((r) => window.setTimeout(r, Math.max(800, durationMs)));
    const stopped = await stopDictation();
    return String(stopped?.text || '').trim();
  }

  async function exportDeskFile({ folder = 'My Stories', filename, content }) {
    if (alone) return { ok: true, savedName: filename || 'export.doc', demo: true };
    return (await ask('XPLOREOS_EXPORT_FILE', { folder, filename, content })) || { ok: false };
  }

  async function getTelemetry() {
    if (alone) {
      return {
        hardwareModel: 'XploreOS Device (Retina 13")',
        cpuModel: 'Intel Core i5-5257U @ 2.70GHz',
        cpuLoadPercent: 4,
        memoryUsedMb: 1620,
        memoryTotalMb: 16384,
        storageUsedGb: 11.4,
        storageTotalGb: 251,
        fanRpm: 1300,
        cpuTempC: 46,
        batteryPercent: 84,
        displayWidth: 2560,
        displayHeight: 1600,
      };
    }
    return (await ask('XPLOREOS_TELEMETRY', {})) || null;
  }

  async function askCompassJson(prompt) {
    if (alone) return null;
    return await ask('XPLOREOS_ASK_SPARKY_JSON', { prompt }, 12000);
  }

  function launch(slug) {
    if (alone) {
      location.href = `/games/${encodeURIComponent(slug)}/index.html`;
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
    return ask('XPLOREOS_MILESTONE', { slug: slug || gameSlug(), coins, label });
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', () => {
      if (!pending || alone) return;
      window.parent.postMessage({ type: 'XPLOREOS_REPORT', requestId: `flush-${seq++}`, round: pending.round }, '*');
      pending = null;
    });
  }

  // Zero-idle-CPU Universal Gamepad -> Keyboard Bridge for USB & Bluetooth (8BitDo / Xbox / Switch / PS)
  // Only runs rAF while >= 1 controller is connected, mapping D-Pad/Stick/A/B/Start seamlessly for all 12 games.
  function installGameGamepadBridge() {
    if (typeof window === 'undefined' || typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return;
    }
    let rafId = null;
    const heldKeys = new Set();
    const prevBtns = new Map();
    const DEADZONE = 0.48;

    const setKeyHeld = (key, code, down) => {
      const was = heldKeys.has(key);
      if (down && !was) {
        heldKeys.add(key);
        window.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true }));
      } else if (!down && was) {
        heldKeys.delete(key);
        window.dispatchEvent(new KeyboardEvent('keyup', { key, code, bubbles: true, cancelable: true }));
      }
    };

    const pulseKey = (key, code) => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true }));
      window.dispatchEvent(new KeyboardEvent('keyup', { key, code, bubbles: true, cancelable: true }));
    };

    const tick = () => {
      const pads = navigator.getGamepads();
      let any = false;
      let up = false;
      let down = false;
      let left = false;
      let right = false;

      for (let i = 0; i < pads.length; i += 1) {
        const p = pads[i];
        if (!p || !p.connected) {
          prevBtns.delete(i);
          continue;
        }
        any = true;
        const btns = p.buttons.map((b) => Boolean(b && (b.pressed || b.value > 0.5)));
        const prev = prevBtns.get(i) || [];
        prevBtns.set(i, btns);

        const axX = p.axes[0] || 0;
        const axY = p.axes[1] || 0;
        if (btns[12] || axY < -DEADZONE) up = true;
        if (btns[13] || axY > DEADZONE) down = true;
        if (btns[14] || axX < -DEADZONE) left = true;
        if (btns[15] || axX > DEADZONE) right = true;

        if (btns[0] && !prev[0]) {
          pulseKey(' ', 'Space');
          pulseKey('Enter', 'Enter');
        }
        if (btns[1] && !prev[1]) pulseKey('Backspace', 'Backspace');
        if (btns[9] && !prev[9]) pulseKey('Enter', 'Enter');
      }

      setKeyHeld('ArrowUp', 'ArrowUp', up);
      setKeyHeld('ArrowDown', 'ArrowDown', down);
      setKeyHeld('ArrowLeft', 'ArrowLeft', left);
      setKeyHeld('ArrowRight', 'ArrowRight', right);

      if (any) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = null;
      }
    };

    const sync = () => {
      const pads = navigator.getGamepads();
      let connected = false;
      for (let i = 0; i < pads.length; i += 1) {
        if (pads[i] && pads[i].connected) {
          connected = true;
          break;
        }
      }
      if (connected && rafId === null) rafId = window.requestAnimationFrame(tick);
    };

    window.addEventListener('gamepadconnected', sync);
    window.addEventListener('gamepaddisconnected', sync);
    sync();
  }

  installGameGamepadBridge();

  function getConnectedGamepads() {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return [];
    return Array.from(navigator.getGamepads())
      .filter((p) => Boolean(p && p.connected))
      .map((p) => ({ index: p.index, id: p.id, mapping: p.mapping }));
  }

  // ============================================================
  // XploreOS.mcp — Compass Co-Pilot canvas bridge (mcp:kid_tutor plane)
  // Games register a state getter + command handler; the shell relays
  // Socratic CanvasMcpCommands (e.g. luk.pulse_tiles, mathbars.ghost_rod,
  // buglab.trace_execution, compass.set_bearing) and snapshots.
  // Compass never mints coins or reveals answers — Socratic hints only.
  // ============================================================
  const SUPPORTED_MCP_COMMANDS = [
    'os.get_active_context',
    'os.get_checklist_progress',
    'os.focus_or_suggest_app',
    'voice.speak_hint',
    'parent.stage_kid_request',
    'writer.read_draft',
    'writer.insert_margin_seed',
    'planet.generate_svg_stamp',
    'planet.query_lore',
    'memory.get_typing_weak_keys',
    'canvas.get_state',
    'luk.inspect_mismatches',
    'luk.pulse_tiles',
    'phonogram.place_tiles',
    'phonogram.highlight_chunks',
    'mathbars.ghost_rod',
    'buglab.trace_execution',
    'buglab.step_highlight',
    'timeline.focus_era',
    'narration.evaluate_retelling',
    'school.stage_submission',
    'scrunchmap.start_hunt',
    'compass.set_bearing',
  ];
  const mcpRegistration = { appSlug: '', appTitle: '', getState: null, onCommand: null };
  const mcpCommandListeners = new Set();
  const mcpSeenCommandIds = [];
  let mcpLastState = {};
  let mcpLastMeta = {};
  let mcpPushTimer = 0;
  let mcpHintAttemptCount = 0;

  function mcpAppSlug() {
    return mcpRegistration.appSlug || gameSlug();
  }

  function mcpBuildSnapshot(state, meta) {
    const m = meta && typeof meta === 'object' ? meta : {};
    const mergedState = state && typeof state === 'object' ? { ...state } : {};
    if (mergedState.hintAttemptCount === undefined && mcpHintAttemptCount > 0) {
      mergedState.hintAttemptCount = mcpHintAttemptCount;
    }
    const snapshot = {
      appSlug: mcpAppSlug(),
      appTitle: String(m.appTitle || mcpRegistration.appTitle || (typeof document !== 'undefined' && document.title) || mcpAppSlug()),
      state: mergedState,
      updatedAt: new Date().toISOString(),
    };
    if (m.enrollmentId !== undefined) snapshot.enrollmentId = m.enrollmentId;
    if (typeof m.unitNumber === 'number' && m.unitNumber >= 0) snapshot.unitNumber = Math.floor(m.unitNumber);
    if (typeof m.prompt === 'string') snapshot.prompt = m.prompt;
    return snapshot;
  }

  function mcpCurrentState() {
    if (typeof mcpRegistration.getState === 'function') {
      try {
        const s = mcpRegistration.getState();
        if (s && typeof s === 'object') return s;
      } catch {}
    }
    return mcpLastState;
  }

  function mcpDispatchCommand(command) {
    if (!command || typeof command !== 'object') return;
    const tool = String(command.toolName || '');
    const isGlobalOsTool = tool.startsWith('voice.') || tool.startsWith('os.') || tool.startsWith('parent.');
    if (!isGlobalOsTool && command.appSlug && command.appSlug !== mcpAppSlug()) return;
    if (command.commandId) {
      if (mcpSeenCommandIds.includes(command.commandId)) return;
      mcpSeenCommandIds.push(command.commandId);
      if (mcpSeenCommandIds.length > 40) mcpSeenCommandIds.shift();
    }
    if (typeof mcpRegistration.onCommand === 'function') {
      try {
        mcpRegistration.onCommand(command);
      } catch {}
    }
    for (const listener of mcpCommandListeners) {
      try {
        listener(command);
      } catch {}
    }
    if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('xploreos:mcp-command', { detail: command }));
    }
    const spoken =
      tool === 'voice.speak_hint' && typeof command.args?.text === 'string' && command.args.text.trim()
        ? command.args.text.trim()
        : typeof command.spokenHint === 'string'
          ? command.spokenHint.trim()
          : '';
    if (spoken) {
      // Single-channel speech: routed via the shell's unified TTS controller.
      void speakLine(spoken);
    }
  }

  function mcpRespondState(requestId) {
    const snapshot = mcpBuildSnapshot(mcpCurrentState(), mcpLastMeta);
    if (alone || typeof window === 'undefined') return snapshot;
    window.parent.postMessage({ type: 'XPLOREOS_MCP_STATE', requestId, snapshot }, '*');
    return snapshot;
  }

  function mcpRegisterApp(appSlug, handlers) {
    const h = handlers && typeof handlers === 'object' ? handlers : {};
    mcpRegistration.appSlug = String(appSlug || gameSlug());
    mcpRegistration.appTitle = typeof h.appTitle === 'string' ? h.appTitle : mcpRegistration.appTitle;
    mcpRegistration.getState = typeof h.getState === 'function' ? h.getState : null;
    mcpRegistration.onCommand = typeof h.onCommand === 'function' ? h.onCommand : null;
    return () => {
      if (mcpRegistration.appSlug !== String(appSlug || gameSlug())) return;
      mcpRegistration.getState = null;
      mcpRegistration.onCommand = null;
    };
  }

  function mcpOnCommand(listener) {
    if (typeof listener !== 'function') return () => {};
    mcpCommandListeners.add(listener);
    return () => mcpCommandListeners.delete(listener);
  }

  function mcpResetHintAttempts() {
    mcpHintAttemptCount = 0;
  }

  function mcpPushState(state, meta) {
    if (state && typeof state === 'object') mcpLastState = state;
    if (meta && typeof meta === 'object') mcpLastMeta = { ...mcpLastMeta, ...meta };
    if (typeof window === 'undefined') return;
    if (mcpPushTimer) window.clearTimeout(mcpPushTimer);
    mcpPushTimer = window.setTimeout(() => {
      mcpPushTimer = 0;
      const snapshot = mcpBuildSnapshot(mcpLastState, mcpLastMeta);
      if (alone) {
        // Standalone demo mode: keep the latest snapshot locally for debugging.
        window.__xploreosMcpLastSnapshot = snapshot;
        return;
      }
      window.parent.postMessage({ type: 'XPLOREOS_MCP_STATE', snapshot }, '*');
    }, 250);
  }

  const MCP_LOCAL_HINTS = {
    'luk-logic-deck': [
      'luk.inspect_mismatches',
      [
        'Pick one pulsing tile and check its corners — which way does the small edge point?',
        'Compare that tile side by side with a matched neighbor — does it mirror or turn one quarter-step?',
        'Try one tiny choice: does the pointed edge match the top half or the bottom half of the tray card?',
      ],
    ],
    'wrap-ups-drill': [
      'mathbars.ghost_rod',
      [
        'Start with the bigger number — how many hops up to reach the next ten?',
        'Compare the open gap with the ghost rod length — which colored rod matches that span?',
        'Pick one small test: try one medium rod next to the outline, or combine two smaller rods?',
      ],
    ],
    'clockwork-bug-bot': [
      'buglab.trace_execution',
      [
        'Walk the bot one step at a time — where does it first leave the path?',
        'Pause right before the bump — which way is the bot facing before that step runs?',
        'At the highlighted block, should we test turning LEFT or turning RIGHT first?',
      ],
    ],
    'scrunchmap-caller': [
      'compass.set_bearing',
      [
        'Place your finger on the sea first — which coastline do you meet along the compass bearing?',
        'Check the compass rose bearing again — trace halfway across and name one mountain or river nearby!',
        'Should your finger slide slightly North or South of the landmark you just spotted?',
      ],
    ],
    'dispatch-desk': [
      'canvas.get_state',
      [
        'Look closely at the clues — which detail did you notice first?',
        'Compare two neighboring clues — what single feature do they share?',
        'Check the first highlighted clue or try a Core warm-up round?',
      ],
    ],
  };

  function mcpLocalCommand(appSlug, hintAttemptCount = 1) {
    const rung = hintAttemptCount <= 1 ? 1 : hintAttemptCount === 2 ? 2 : 3;
    const preset = MCP_LOCAL_HINTS[appSlug] || [
      'canvas.get_state',
      [
        'Tell me what you tried so far — what is the very first clue you notice?',
        'Try a tiny parallel example first — what changes when you test one piece?',
        'Pick one small next step to test, or switch to a Medium warm-up?',
      ],
    ];
    const spokenHint = Array.isArray(preset[1]) ? preset[1][rung - 1] : preset[1];
    return {
      commandId: `local-${appSlug}-${Date.now().toString(36)}`,
      appSlug,
      toolName: preset[0],
      args: { socraticRung: rung },
      spokenHint,
      displayTag: `[mcp: ${preset[0]}]`,
      createdAt: new Date().toISOString(),
    };
  }

  async function mcpAskCoPilot(opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const appSlug = mcpAppSlug();
    const baseState = o.state && typeof o.state === 'object' ? { ...o.state } : { ...mcpCurrentState() };
    const explicitAttempt =
      typeof o.hintAttemptCount === 'number' && Number.isFinite(o.hintAttemptCount)
        ? Math.max(1, Math.floor(o.hintAttemptCount))
        : typeof baseState.hintAttemptCount === 'number' && Number.isFinite(baseState.hintAttemptCount)
          ? Math.max(1, Math.floor(baseState.hintAttemptCount))
          : typeof baseState.hintsUsed === 'number' && Number.isFinite(baseState.hintsUsed) && baseState.hintsUsed > 0
            ? Math.floor(baseState.hintsUsed)
            : null;
    if (explicitAttempt !== null) {
      mcpHintAttemptCount = explicitAttempt;
    } else if (o.nudge !== false) {
      mcpHintAttemptCount += 1;
    }
    const attemptCount = Math.max(1, mcpHintAttemptCount || 1);
    const state = { ...baseState, hintAttemptCount: attemptCount };

    if (alone) {
      const command = mcpLocalCommand(appSlug, attemptCount);
      mcpDispatchCommand(command);
      return command;
    }
    const command = await ask(
      'XPLOREOS_MCP_ASK',
      {
        appSlug,
        prompt: typeof o.prompt === 'string' ? o.prompt : undefined,
        nudge: Boolean(o.nudge),
        hintAttemptCount: attemptCount,
        state,
      },
      15000
    );
    if (command && typeof command === 'object' && command.toolName) return command;
    const fallback = mcpLocalCommand(appSlug, attemptCount);
    mcpDispatchCommand(fallback);
    return fallback;
  }

  const mcp = {
    supportedCommands: SUPPORTED_MCP_COMMANDS,
    registerApp: mcpRegisterApp,
    onCommand: mcpOnCommand,
    resetHintAttempts: mcpResetHintAttempts,
    pushState: mcpPushState,
    askCoPilot: mcpAskCoPilot,
    getSnapshot: () => mcpBuildSnapshot(mcpCurrentState(), mcpLastMeta),
  };

  const api = {
    mcp,
    ready,
    report,
    queue,
    save,
    load,
    speak: speakLine,
    sfx,
    dictate,
    startDictation,
    stopDictation,
    onDictation,
    exportDeskFile,
    getTelemetry,
    askCompassJson,
    askSparkyJson: askCompassJson,
    launch,
    setGuide,
    requestRecital,
    completeMilestone,
    outputGain,
    onThemeChange,
    onMacKeymapChange,
    isMacKeyboardMode,
    getConnectedGamepads,
    gameSlug,
  };
  if (typeof window !== 'undefined') {
    window.XploreOS = api;
  }
  return api;
}

export const sdk = installSdk();
