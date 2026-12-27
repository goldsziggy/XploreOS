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

export function setSpeakImpl(fn) {
  speakImpl = typeof fn === 'function' ? fn : () => Promise.resolve();
}

// Per-theme ElevenLabs .ogg low-latency Web Audio SFX cache
const sfxCache = new Map();
let sfxAudioCtx = null;
let sfxIdleTimer = null;
const SFX_IDLE_SUSPEND_MS = 2500;

export function suspendAudioCtx() {
  if (sfxIdleTimer) {
    clearTimeout(sfxIdleTimer);
    sfxIdleTimer = null;
  }
  if (sfxAudioCtx && sfxAudioCtx.state === 'running') {
    sfxAudioCtx.suspend().catch(() => {});
  }
}

function scheduleAudioIdleSuspend() {
  if (typeof window === 'undefined') return;
  if (sfxIdleTimer) clearTimeout(sfxIdleTimer);
  sfxIdleTimer = window.setTimeout(() => {
    sfxIdleTimer = null;
    if (sfxAudioCtx && sfxAudioCtx.state === 'running') {
      sfxAudioCtx.suspend().catch(() => {});
    }
  }, SFX_IDLE_SUSPEND_MS);
}

function ensureAudioCtx() {
  if (typeof window === 'undefined') return null;
  if (!sfxAudioCtx) {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (Ctor) sfxAudioCtx = new Ctor();
  }
  if (sfxAudioCtx && sfxAudioCtx.state === 'suspended') {
    sfxAudioCtx.resume().catch(() => {});
  }
  scheduleAudioIdleSuspend();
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

export function createAudioBridge({ alone, nextSeq, waiters, getVisualTheme }) {
  function sfx(cue = 'press-detent') {
    const gain = outputGain();
    if (!(gain > 0)) return;
    const ctx = ensureAudioCtx();
    const rawTheme = getVisualTheme();
    const bankTheme = rawTheme === 'xplore' ? 'obsidian' : rawTheme;
    const url = `/assets/sfx/${bankTheme}/${cue}.ogg`;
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
      const requestId = `speak-${nextSeq()}`;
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

  setSpeakImpl(speakLine);
  return { sfx, speakLine };
}
