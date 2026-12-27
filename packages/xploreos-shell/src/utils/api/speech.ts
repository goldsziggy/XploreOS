import { AGENT_HTTP, agentFetch } from './core';
import { stopGrokVoicePlayback, tryPlayGrokVoiceAudio } from './grok-voice-player';

// ============================================================
// Unified Single-Channel TTS Controller (Zero Double/Triple Speech)
// ============================================================

interface SpeechAudioState {
  muted: boolean;
  volumePercent: number;
  mode: 'linux' | 'mock';
}

let speechAudioState: SpeechAudioState = {
  muted: false,
  volumePercent: 65,
  mode: 'mock',
};

let activeSpeechToken = 0;
let activeSpeechTimers: number[] = [];
let activeWordTimers: number[] = [];
let activeFallbackDoneTimer: number | null = null;

export function setSpeechAudioState(next: Partial<SpeechAudioState>): void {
  speechAudioState = {
    ...speechAudioState,
    ...next,
  };
}

function clearWordTimers(): void {
  for (const id of activeWordTimers) {
    window.clearTimeout(id);
  }
  activeWordTimers = [];
}

function clearFallbackDoneTimer(): void {
  if (activeFallbackDoneTimer !== null) {
    window.clearTimeout(activeFallbackDoneTimer);
    activeFallbackDoneTimer = null;
  }
}

function clearSpeechTimers(): void {
  clearWordTimers();
  clearFallbackDoneTimer();
  for (const id of activeSpeechTimers) {
    window.clearTimeout(id);
  }
  activeSpeechTimers = [];
}

export function stopAllSpeech(): void {
  activeSpeechToken += 1;
  clearSpeechTimers();
  stopGrokVoicePlayback();
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore speech synthesis errors
    }
  }
}

export interface SpeakTextOptions {
  /** Called with 0-based word index as words are spoken */
  onWord?: (wordIndex: number) => void;
  /** Called with 0-based sentence index when `sentences` are provided */
  sentences?: string[];
  onSentence?: (sentenceIndex: number) => void;
  /** Called when playback completes or is superseded */
  onEnd?: () => void;
  /** Override gain (0..1); defaults to deviceControls volume */
  volume?: number;
}

/**
 * Single-channel speech controller:
 * - On Linux appliance (`mode === 'linux'`), dispatches ONLY to `POST /api/kid/tts` (piper-tts / ElevenLabs)
 *   and drives highlight progression cleanly without firing `window.speechSynthesis`.
 * - In local browser/mock mode, speaks ONLY via `window.speechSynthesis` (never calling `postTts` simultaneously).
 * - Always cancels prior speech first so overlapping voices never happen.
 */
export function speakText(text: string, opts: SpeakTextOptions = {}): Promise<void> {
  const clean = text.trim();
  stopAllSpeech();
  if (!clean) {
    opts.onEnd?.();
    return Promise.resolve();
  }
  if (speechAudioState.muted || speechAudioState.volumePercent <= 0) {
    opts.onEnd?.();
    return Promise.resolve();
  }

  const token = activeSpeechToken;
  const words = clean.split(/\s+/).filter(Boolean);
  const sentences = opts.sentences && opts.sentences.length > 0 ? opts.sentences : null;

  const scheduleTimedProgression = (onComplete: () => void) => {
    if (sentences) {
      let elapsed = 0;
      sentences.forEach((sentence, idx) => {
        const wCount = Math.max(1, sentence.split(/\s+/).filter(Boolean).length);
        const dur = Math.max(1100, Math.min(4800, wCount * 330));
        const t = window.setTimeout(() => {
          if (token !== activeSpeechToken) return;
          opts.onSentence?.(idx);
        }, elapsed);
        activeSpeechTimers.push(t);
        elapsed += dur;
      });
      clearFallbackDoneTimer();
      activeFallbackDoneTimer = window.setTimeout(() => {
        activeFallbackDoneTimer = null;
        if (token !== activeSpeechToken) return;
        onComplete();
      }, elapsed + 220);
      return;
    }

    if (opts.onWord && words.length > 0) {
      words.forEach((_, idx) => {
        const t = window.setTimeout(() => {
          if (token !== activeSpeechToken) return;
          opts.onWord?.(idx);
        }, idx * 320);
        activeWordTimers.push(t);
      });
    }
    const totalMs = Math.max(900, Math.min(12000, words.length * 320 + 350));
    clearFallbackDoneTimer();
    activeFallbackDoneTimer = window.setTimeout(() => {
      activeFallbackDoneTimer = null;
      if (token !== activeSpeechToken) return;
      onComplete();
    }, totalMs);
  };

  const speakViaBrowser = (resolve: () => void) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      scheduleTimedProgression(() => {
        opts.onEnd?.();
        resolve();
      });
      return;
    }

    const gain = Math.max(
      0,
      Math.min(1, opts.volume ?? (speechAudioState.mode === 'linux' ? 1 : speechAudioState.volumePercent / 100))
    );
    if (gain <= 0) {
      opts.onEnd?.();
      resolve();
      return;
    }

    if (sentences) {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearSpeechTimers();
        if (token === activeSpeechToken) opts.onEnd?.();
        resolve();
      };

      const speakSentenceIdx = (idx: number) => {
        if (token !== activeSpeechToken || idx >= sentences.length) {
          finish();
          return;
        }
        opts.onSentence?.(idx);
        const line = sentences[idx];
        const estMs = Math.max(1200, Math.min(5200, line.split(/\s+/).filter(Boolean).length * 360));
        let advanced = false;
        const advance = () => {
          if (advanced || token !== activeSpeechToken) return;
          advanced = true;
          clearSpeechTimers();
          speakSentenceIdx(idx + 1);
        };
        activeSpeechTimers.push(window.setTimeout(advance, estMs + 600));
        try {
          window.speechSynthesis.cancel();
          const utt = new SpeechSynthesisUtterance(line);
          utt.rate = 0.94;
          utt.pitch = 1.04;
          utt.volume = gain;
          utt.onend = () => {
            activeSpeechTimers.push(window.setTimeout(advance, 120));
          };
          utt.onerror = () => {
            activeSpeechTimers.push(window.setTimeout(advance, Math.min(estMs, 1400)));
          };
          window.speechSynthesis.speak(utt);
        } catch {
          // Safety timer advances cleanly
        }
      };
      speakSentenceIdx(0);
      return;
    }

    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearSpeechTimers();
      if (token === activeSpeechToken) opts.onEnd?.();
      resolve();
    };

    // Fallback timers in case headless browser lacks speech voices/boundary events
    scheduleTimedProgression(finish);

    try {
      window.speechSynthesis.cancel();
      const utt = new SpeechSynthesisUtterance(clean);
      utt.rate = 0.94;
      utt.pitch = 1.04;
      utt.volume = gain;
      if (opts.onWord && words.length > 0) {
        utt.onboundary = (ev) => {
          if (token !== activeSpeechToken) return;
          if (ev.name === 'word') {
            clearWordTimers();
            const prefix = clean.slice(0, ev.charIndex);
            const wordIndex = prefix.trim() ? prefix.trim().split(/\s+/).length : 0;
            const clampedIdx = Math.min(words.length - 1, wordIndex);
            opts.onWord?.(clampedIdx);
            clearFallbackDoneTimer();
            const remainingMs = Math.max(1800, Math.min(15000, (words.length - clampedIdx) * 550 + 1200));
            activeFallbackDoneTimer = window.setTimeout(() => {
              activeFallbackDoneTimer = null;
              if (token !== activeSpeechToken) return;
              finish();
            }, remainingMs);
          }
        };
      }
      utt.onend = finish;
      utt.onerror = () => {
        // Keep fallback timer running if speechSynthesis fails immediately
      };
      window.speechSynthesis.speak(utt);
    } catch {
      // Fallback progression already scheduled
    }
  };

  return new Promise<void>((resolve) => {
    const gain = Math.max(
      0,
      Math.min(1, opts.volume ?? (speechAudioState.mode === 'linux' ? 1 : speechAudioState.volumePercent / 100))
    );

    const runLocalFallback = () => {
      if (token !== activeSpeechToken) {
        resolve();
        return;
      }
      if (speechAudioState.mode === 'linux') {
        void agentFetch(`${AGENT_HTTP}/api/kid/tts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: clean }),
        })
          .then(async (res) => {
            if (token !== activeSpeechToken) {
              resolve();
              return;
            }
            if (!res.ok) {
              speakViaBrowser(resolve);
              return;
            }
            const data = (await res.json().catch(() => ({}))) as { spoken?: boolean };
            if (token !== activeSpeechToken) {
              resolve();
              return;
            }
            if (data.spoken === false) {
              speakViaBrowser(resolve);
              return;
            }
            scheduleTimedProgression(() => {
              opts.onEnd?.();
              resolve();
            });
          })
          .catch(() => {
            if (token !== activeSpeechToken) {
              resolve();
              return;
            }
            speakViaBrowser(resolve);
          });
        return;
      }
      speakViaBrowser(resolve);
    };

    // Tier 1: Built-in xAI Grok Voice TTS proxy (falls back cleanly to Piper / Web Speech on HTTP 204 or offline)
    void tryPlayGrokVoiceAudio({
      text: clean,
      volume: gain,
      isStillCurrent: () => token === activeSpeechToken,
      onStart: () => {
        if (sentences || opts.onWord) {
          scheduleTimedProgression(() => {});
        }
      },
    }).then((played) => {
      if (token !== activeSpeechToken) {
        resolve();
        return;
      }
      if (played) {
        clearSpeechTimers();
        opts.onEnd?.();
        resolve();
        return;
      }
      runLocalFallback();
    });
  });
}

export async function postTts(text: string): Promise<void> {
  await speakText(text);
}

export function speakBrowserTts(text: string, volume?: number): void {
  void speakText(text, { volume });
}

export function stopBrowserTts(): void {
  stopAllSpeech();
}

/**
 * Checks whether a DOM node is a visible, enabled, editable text target.
 */
export function isEditableElement(el: Element | null | undefined): el is HTMLElement {
  if (!el || !(el instanceof HTMLElement) || !el.isConnected) return false;
  if (el.offsetParent === null && window.getComputedStyle(el).position !== 'fixed') return false;
  if (el instanceof HTMLTextAreaElement) {
    return !el.disabled && !el.readOnly;
  }
  if (el instanceof HTMLInputElement) {
    if (el.disabled || el.readOnly) return false;
    const nonTextTypes = new Set([
      'button',
      'checkbox',
      'color',
      'file',
      'hidden',
      'image',
      'radio',
      'range',
      'reset',
      'submit',
    ]);
    return !nonTextTypes.has((el.type || 'text').toLowerCase());
  }
  return Boolean(el.isContentEditable);
}

/**
 * Cleanly inserts dictated text at the active caret/selection of the focused
 * (or resolved fallback) <input>, <textarea>, or [contenteditable] element,
 * using the native prototype value setter and dispatching a genuine InputEvent
 * so React 18 controlled inputs update reliably across every app.
 */
export function insertTextIntoActiveElement(
  rawText: string,
  fallbackTarget?: HTMLElement | null
): boolean {
  const text = rawText.trim();
  if (!text || typeof document === 'undefined') return false;

  const activeEl = document.activeElement as HTMLElement | null;
  const target: HTMLElement | null = isEditableElement(activeEl)
    ? activeEl
    : isEditableElement(fallbackTarget)
      ? fallbackTarget
      : null;

  if (!target) return false;

  if (document.activeElement !== target) {
    try {
      target.focus({ preventScroll: false });
    } catch {
      target.focus();
    }
  }

  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
    if (target.disabled || target.readOnly) return false;
    const start = target.selectionStart ?? target.value.length;
    const end = target.selectionEnd ?? target.value.length;
    const before = target.value.slice(0, start);
    const after = target.value.slice(end);
    const needsLeadingSpace = before.length > 0 && !/\s$/.test(before) && !/^[.,!?;:]/.test(text);
    const needsTrailingSpace = after.length > 0 && !/^\s/.test(after);
    const inserted = `${needsLeadingSpace ? ' ' : ''}${text}${needsTrailingSpace ? ' ' : ''}`;
    const nextValue = `${before}${inserted}${after}`;

    const proto = target instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) {
      setter.call(target, nextValue);
    } else {
      target.value = nextValue;
    }

    const nextCaret = before.length + inserted.length;
    try {
      target.setSelectionRange(nextCaret, nextCaret);
    } catch {
      // Some input types don't support setSelectionRange
    }

    try {
      target.dispatchEvent(
        new InputEvent('input', {
          bubbles: true,
          cancelable: false,
          data: inserted,
          inputType: 'insertText',
        })
      );
    } catch {
      target.dispatchEvent(new Event('input', { bubbles: true }));
    }
    target.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  if (target.isContentEditable) {
    const sel = window.getSelection();
    if (sel) {
      let range: Range;
      if (sel.rangeCount > 0 && target.contains(sel.anchorNode)) {
        range = sel.getRangeAt(0);
      } else {
        range = document.createRange();
        range.selectNodeContents(target);
        range.collapse(false);
      }
      range.deleteContents();
      const node = document.createTextNode(`${text} `);
      range.insertNode(node);
      range.setStartAfter(node);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      try {
        target.dispatchEvent(
          new InputEvent('input', {
            bubbles: true,
            cancelable: false,
            data: `${text} `,
            inputType: 'insertText',
          })
        );
      } catch {
        target.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return true;
    }
  }

  return false;
}
