/**
 * XploreOS v0.5 Offline Game SDK.
 * Games communicate with the shell over postMessage; the shell bridges to
 * xploreos-agent with the signed-in child. Opening a game standalone yields
 * a rich demo context with `?visualTheme=...&theme=...&grade=...`.
 */

import { installMacKeymap } from './shortcuts.js';
import { applyAudioSettings, createAudioBridge, outputGain, speak, suspendAudioCtx } from './src/audio-tts.js';
import {
  demoContext,
  getConnectedGamepads,
  insertIntoFocusedIframeInput,
  installGameGamepadBridge,
} from './src/demo-standalone.js';
import { createEconomyBridge } from './src/economy-bridge.js';
import { createMcpCanvasBridge } from './src/mcp-canvas-bridge.js';
import { applyThemeToDocument, buildVisualThemeTokens, resolveVisualTheme } from './src/theme-tokens.js';

export { applyAudioSettings, outputGain, speak };

export function installSdk() {
  let seq = 1;
  const nextSeq = () => seq++;
  const waiters = new Map();
  const themeListeners = new Set();
  const dictationListeners = new Set();
  const macKeyListeners = new Set();
  const pauseListeners = new Set();
  const pendingState = { job: null };
  let currentTheme = 'explorers';
  let currentVisualTheme = 'xplore';
  let macKeyboardMode = true;
  let hostPaused = false;
  const alone = typeof window !== 'undefined' ? window.parent === window : true;

  if (typeof document !== 'undefined') {
    installMacKeymap(document, () => macKeyboardMode);
  }

  function gameSlug() {
    if (typeof location === 'undefined') return 'greenhollow';
    const match = location.pathname.match(/\/games\/([a-z0-9-]+)(?:\/|$)/i);
    return match ? match[1].toLowerCase() : 'greenhollow';
  }

  function ask(type, extra, timeoutMs = 4500) {
    if (alone) return Promise.resolve(null);
    const requestId = `sdk-${nextSeq()}`;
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

  const audio = createAudioBridge({ alone, nextSeq, waiters, getVisualTheme: () => currentVisualTheme });
  const economy = createEconomyBridge({ alone, ask, nextSeq, gameSlug, pendingState });
  const mcpBridge = createMcpCanvasBridge({ alone, ask, gameSlug, speakLine: audio.speakLine });

  function notifyTheme(update) {
    if (update.theme) currentTheme = update.theme;
    if (update.visualTheme) currentVisualTheme = resolveVisualTheme(update.visualTheme);
    applyThemeToDocument(update);
    for (const listener of themeListeners) {
      try {
        listener(update);
      } catch {}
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
        const job = pendingState.job;
        pendingState.job = null;
        const finish = (result) => {
          window.parent.postMessage({ type: 'XPLOREOS_FLUSHED', requestId: data.requestId, result }, '*');
        };
        if (!job) finish(null);
        else economy.report(job.round, true).then(finish);
        return;
      }
      if (data.type === 'XPLOREOS_PAUSE') {
        const nextPaused = Boolean(data.paused);
        if (nextPaused !== hostPaused) {
          hostPaused = nextPaused;
          if (hostPaused) {
            suspendAudioCtx();
          }
          for (const fn of pauseListeners) {
            try { fn(hostPaused); } catch {}
          }
          if (typeof CustomEvent === 'function') {
            window.dispatchEvent(new CustomEvent('xploreos:pause', { detail: { paused: hostPaused } }));
          }
        }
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
        if (!consumed) insertIntoFocusedIframeInput(clean);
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
        const waiter = data.requestId ? waiters.get(data.requestId) : null;
        if (waiter) {
          waiters.delete(data.requestId);
          waiter(data.command);
        }
        mcpBridge.mcpDispatchCommand(data.command);
        return;
      }
      if (data.type === 'XPLOREOS_MCP_REQUEST_STATE') {
        mcpBridge.mcpRespondState(data.requestId);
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

  async function ready() {
    const raw = alone ? demoContext() : (await ask('XPLOREOS_READY', {})) || demoContext();
    const theme = raw?.theme === 'little' || raw?.theme === 'adventurers' ? raw.theme : 'explorers';
    const visualTheme = resolveVisualTheme(raw?.visualTheme);
    const tokens = raw?.tokens ?? buildVisualThemeTokens(theme, visualTheme);
    macKeyboardMode = raw?.macKeyboardMode !== false;
    const context = { ...raw, theme, visualTheme, macKeyboardMode, tokens };
    currentTheme = theme;
    currentVisualTheme = visualTheme;
    applyAudioSettings(context.audio);
    applyThemeToDocument({ visualTheme, theme, tokens });
    return context;
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) suspendAudioCtx();
    });
  }

  installGameGamepadBridge();

  const api = {
    mcp: mcpBridge.mcp,
    ready,
    ...economy,
    speak: audio.speakLine,
    sfx: audio.sfx,
    onDictation(listener) {
      if (typeof listener !== 'function') return () => {};
      dictationListeners.add(listener);
      return () => dictationListeners.delete(listener);
    },
    askSparkyJson: economy.askCompassJson,
    outputGain,
    onThemeChange(listener) {
      if (typeof listener !== 'function') return () => {};
      themeListeners.add(listener);
      return () => themeListeners.delete(listener);
    },
    onMacKeymapChange(listener) {
      if (typeof listener !== 'function') return () => {};
      macKeyListeners.add(listener);
      return () => macKeyListeners.delete(listener);
    },
    onPauseChange(listener) {
      if (typeof listener !== 'function') return () => {};
      pauseListeners.add(listener);
      return () => pauseListeners.delete(listener);
    },
    isPaused: () => hostPaused,
    isMacKeyboardMode: () => macKeyboardMode,
    getConnectedGamepads,
    gameSlug,
  };
  if (typeof window !== 'undefined') {
    window.XploreOS = api;
  }
  return api;
}

export const sdk = installSdk();
