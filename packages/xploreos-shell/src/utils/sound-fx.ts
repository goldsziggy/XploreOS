export type AvionicsSfxCue =
  | 'hover-tick'
  | 'press-detent'
  | 'window-snap'
  | 'dictation-start'
  | 'dictation-stop'
  | 'coin-chime'
  | 'locked-rattle';

const OGG_PATHS: Partial<Record<AvionicsSfxCue, string>> = {
  'hover-tick': '/assets/sfx/hover-tick.ogg',
  'press-detent': '/assets/sfx/press-detent.ogg',
  'window-snap': '/assets/sfx/window-snap.ogg',
  'dictation-start': '/assets/sfx/dictation-start.ogg',
  'dictation-stop': '/assets/sfx/dictation-stop.ogg',
  'coin-chime': '/assets/sfx/coin-chime.ogg',
};

const IDLE_SUSPEND_MS = 2500;

class AvionicsSoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private volumePercent = 65;
  private buffers = new Map<AvionicsSfxCue, AudioBuffer | null>();
  private attemptedPreload = false;
  private idleSuspendTimer: ReturnType<typeof setTimeout> | null = null;

  setAudioState(state: { muted?: boolean; volumePercent?: number }): void {
    if (typeof state.muted === 'boolean') this.muted = state.muted;
    if (typeof state.volumePercent === 'number' && Number.isFinite(state.volumePercent)) {
      this.volumePercent = Math.max(0, Math.min(100, Math.round(state.volumePercent)));
    }
    if (this.gainScale() <= 0) {
      this.clearIdleSuspendTimer();
      if (this.ctx && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      }
    }
  }

  private clearIdleSuspendTimer(): void {
    if (this.idleSuspendTimer !== null) {
      clearTimeout(this.idleSuspendTimer);
      this.idleSuspendTimer = null;
    }
  }

  private scheduleIdleSuspend(): void {
    this.clearIdleSuspendTimer();
    this.idleSuspendTimer = setTimeout(() => {
      this.idleSuspendTimer = null;
      if (this.ctx && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      }
    }, IDLE_SUSPEND_MS);
  }

  private gainScale(): number {
    if (this.muted || this.volumePercent <= 0) return 0;
    return Math.max(0.05, Math.min(1, this.volumePercent / 100));
  }

  private ensure(resume = true): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.gainScale() <= 0) return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (resume && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.attemptedPreload) {
      this.attemptedPreload = true;
      void this.preloadOggs();
    }
    return this.ctx;
  }

  private async preloadOggs(): Promise<void> {
    const c = this.ctx;
    if (!c || typeof fetch === 'undefined') return;
    // Never eagerly resume AudioContext during preload — decodeAudioData works while suspended
    // and AudioContext is only resumed when an actual cue plays.
    const entries = Object.entries(OGG_PATHS) as Array<[AvionicsSfxCue, string]>;
    await Promise.all(
      entries.map(async ([cue, url]) => {
        try {
          const res = await fetch(url, { method: 'GET' });
          if (!res.ok) {
            this.buffers.set(cue, null);
            return;
          }
          const ct = res.headers.get('content-type') ?? '';
          if (ct.includes('text/html')) {
            this.buffers.set(cue, null);
            return;
          }
          const arr = await res.arrayBuffer();
          const decoded = await c.decodeAudioData(arr.slice(0));
          this.buffers.set(cue, decoded);
        } catch {
          this.buffers.set(cue, null);
        }
      })
    );
  }

  private playBuffer(cue: AvionicsSfxCue, relativeGain = 0.5): boolean {
    const scale = this.gainScale();
    if (scale <= 0) return true; // Muted: treat as handled silently
    const buf = this.buffers.get(cue);
    if (!buf) {
      if (!this.attemptedPreload) {
        this.ensure(false);
      }
      return false;
    }
    const c = this.ensure(true);
    if (!c) return false;
    try {
      const src = c.createBufferSource();
      const gain = c.createGain();
      src.buffer = buf;
      gain.gain.setValueAtTime(Math.min(1, relativeGain * scale), c.currentTime);
      src.connect(gain);
      gain.connect(c.destination);
      src.start();
      this.scheduleIdleSuspend();
      return true;
    } catch {
      return false;
    }
  }

  private tone(
    startHz: number,
    endHz: number,
    durationSec: number,
    type: OscillatorType,
    volume: number,
    delaySec = 0
  ): void {
    const scale = this.gainScale();
    if (scale <= 0) return;
    const c = this.ensure(true);
    if (!c) return;
    const start = c.currentTime + delaySec;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startHz, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endHz), start + durationSec);
    const peak = Math.max(0.002, volume * scale);
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(peak, start + Math.min(0.008, durationSec * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0008, start + durationSec);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(start);
    osc.stop(start + durationSec + 0.01);
    this.scheduleIdleSuspend();
  }

  hoverPop(): void {
    if (this.playBuffer('hover-tick', 0.24)) return;
    this.tone(740, 880, 0.028, 'sine', 0.022);
  }

  clickThunk(): void {
    if (this.playBuffer('press-detent', 0.42)) return;
    this.tone(320, 175, 0.048, 'triangle', 0.07);
  }

  windowSnap(): void {
    if (this.playBuffer('window-snap', 0.45)) return;
    this.tone(240, 420, 0.055, 'sine', 0.055);
    this.tone(420, 560, 0.045, 'sine', 0.04, 0.045);
  }

  dictationStart(): void {
    if (this.playBuffer('dictation-start', 0.48)) return;
    this.tone(440, 660, 0.07, 'sine', 0.065);
    this.tone(660, 880, 0.08, 'sine', 0.055, 0.065);
  }

  dictationStop(): void {
    if (this.playBuffer('dictation-stop', 0.48)) return;
    this.tone(660, 440, 0.08, 'sine', 0.06);
  }

  lockedRattle(): void {
    this.tone(185, 130, 0.085, 'triangle', 0.075);
    this.tone(160, 115, 0.085, 'triangle', 0.065, 0.095);
  }

  coinMintFanfare(): void {
    if (this.playBuffer('coin-chime', 0.55)) return;
    this.tone(587.33, 587.33, 0.09, 'sine', 0.085, 0);
    this.tone(880, 880, 0.09, 'sine', 0.085, 0.085);
    this.tone(1174.66, 1318.5, 0.2, 'sine', 0.095, 0.17);
  }
}

export const uiSfx = new AvionicsSoundEngine();
