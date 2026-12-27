import { AGENT_HTTP, agentFetch } from './core';

let activeAudioEl: HTMLAudioElement | null = null;
let activeAudioUrl: string | null = null;
let activeFetchCtrl: AbortController | null = null;

export function stopGrokVoicePlayback(): void {
  if (activeFetchCtrl) {
    try {
      activeFetchCtrl.abort();
    } catch {
      // ignore
    }
    activeFetchCtrl = null;
  }
  if (activeAudioEl) {
    try {
      activeAudioEl.pause();
      activeAudioEl.src = '';
    } catch {
      // ignore
    }
    activeAudioEl = null;
  }
  if (activeAudioUrl && typeof URL !== 'undefined') {
    try {
      URL.revokeObjectURL(activeAudioUrl);
    } catch {
      // ignore
    }
    activeAudioUrl = null;
  }
}

/**
 * Attempts to synthesize and play live xAI Grok Voice audio via the daemon's
 * `/api/kid/tts/synthesize` proxy. Returns `true` when Grok Voice audio played
 * cleanly, or `false` (HTTP 204 / offline / unconfigured) so `speech.ts` falls
 * back immediately to offline Piper or browser speechSynthesis with zero overlap.
 */
export async function tryPlayGrokVoiceAudio(opts: {
  text: string;
  volume: number;
  voiceId?: string;
  isStillCurrent: () => boolean;
  onStart?: () => void;
}): Promise<boolean> {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return false;
  stopGrokVoicePlayback();

  const ctrl = new AbortController();
  activeFetchCtrl = ctrl;
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/tts/synthesize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: opts.text, ...(opts.voiceId ? { voiceId: opts.voiceId } : {}) }),
      signal: ctrl.signal,
    });
    if (activeFetchCtrl === ctrl) activeFetchCtrl = null;
    if (!opts.isStillCurrent()) return true;
    if (res.status === 204 || !res.ok) return false;

    const ct = res.headers.get('content-type') ?? '';
    if (!ct.includes('audio') && !ct.includes('octet-stream')) return false;

    const blob = await res.blob();
    if (!opts.isStillCurrent()) return true;
    if (blob.size < 64) return false;

    const objUrl = URL.createObjectURL(blob);
    activeAudioUrl = objUrl;
    const audio = new Audio(objUrl);
    audio.volume = Math.max(0, Math.min(1, opts.volume));
    activeAudioEl = audio;

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        if (activeAudioEl === audio) stopGrokVoicePlayback();
        resolve();
      };
      audio.onplay = () => {
        if (opts.isStillCurrent()) opts.onStart?.();
      };
      audio.onended = done;
      audio.onerror = () => {
        if (settled) return;
        settled = true;
        if (activeAudioEl === audio) stopGrokVoicePlayback();
        reject(new Error('Grok Voice audio playback failed'));
      };
      void audio.play().catch((err) => {
        if (settled) return;
        settled = true;
        if (activeAudioEl === audio) stopGrokVoicePlayback();
        reject(err);
      });
    });

    return true;
  } catch {
    if (activeFetchCtrl === ctrl) activeFetchCtrl = null;
    return false;
  }
}
