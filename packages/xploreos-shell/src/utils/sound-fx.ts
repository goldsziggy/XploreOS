import { DEFAULT_VISUAL_THEME, resolveVisualTheme, type VisualTheme } from '@xploreos/shared';

export type SfxCue =
  | 'hover-tick'
  | 'press-detent'
  | 'window-snap'
  | 'coin-chime'
  | 'dictation-start'
  | 'dictation-stop'
  | 'lock-rattle'
  | 'theme-switch';

export type PackagingSfxCue =
  | 'box-flap-open'
  | 'jewel-case-open'
  | 'manual-page-turn'
  | 'cart-insert-clunk';

export type AvionicsSfxCue = SfxCue;

export const PACKAGING_SFX_CUES: ReadonlyArray<PackagingSfxCue> = [
  'box-flap-open',
  'jewel-case-open',
  'manual-page-turn',
  'cart-insert-clunk',
];

export function packagingSfxUrlFor(cue: PackagingSfxCue): string {
  return `/assets/sfx/packaging/${cue}.ogg`;
}

export const THEME_SFX_CUES: ReadonlyArray<SfxCue> = [
  'hover-tick',
  'press-detent',
  'window-snap',
  'coin-chime',
  'dictation-start',
  'dictation-stop',
  'lock-rattle',
  'theme-switch',
];

const IDLE_SUSPEND_MS = 2500;
const HOVER_COOLDOWN_MS = 45;

type SfxBankId = Exclude<VisualTheme, 'xplore'>;

function resolveBankId(theme: VisualTheme): SfxBankId {
  const resolved = resolveVisualTheme(theme);
  return resolved === 'xplore' ? 'obsidian' : resolved;
}

export function sfxUrlFor(theme: VisualTheme, cue: SfxCue): string {
  return `/assets/sfx/${resolveBankId(theme)}/${cue}.ogg`;
}

function attachNodeCleanup(node: AudioScheduledSourceNode, gain: GainNode): void {
  node.onended = () => {
    try {
      node.disconnect();
      gain.disconnect();
    } catch {}
  };
}

class MultiThemeSoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private volumePercent = 65;
  private activeTheme: VisualTheme = DEFAULT_VISUAL_THEME;
  private banks = new Map<SfxBankId, Map<SfxCue, AudioBuffer | null>>();
  private loadingBanks = new Set<SfxBankId>();
  private packagingBank = new Map<PackagingSfxCue, AudioBuffer | null>();
  private loadingPackaging = false;
  private idleSuspendTimer: ReturnType<typeof setTimeout> | null = null;
  private lastHoverAt = 0;

  getVisualTheme(): VisualTheme {
    return this.activeTheme;
  }

  setVisualTheme(theme: VisualTheme): void {
    const next = resolveVisualTheme(theme);
    this.activeTheme = next;
    // Lazy-load the newly selected theme bank if we already have an AudioContext
    if (this.ctx) {
      void this.preloadTheme(next);
    }
  }

  preloadTheme(theme: VisualTheme = this.activeTheme): void {
    const bankId = resolveBankId(theme);
    if (this.loadingBanks.has(bankId)) return;
    const existing = this.banks.get(bankId);
    if (existing && existing.size >= THEME_SFX_CUES.length) return;
    const c = this.ensure(false);
    if (!c) return;
    void this.fetchAndDecodeBank(c, bankId);
  }

  preloadPackaging(): void {
    if (this.loadingPackaging || this.packagingBank.size >= PACKAGING_SFX_CUES.length) return;
    const c = this.ensure(false);
    if (!c) return;
    void this.fetchAndDecodePackaging(c);
  }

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

  private ensure(resume = false): AudioContext | null {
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
    } else if (!resume && this.ctx.state === 'running') {
      this.scheduleIdleSuspend();
    }
    const activeBank = resolveBankId(this.activeTheme);
    if (!this.banks.has(activeBank) && !this.loadingBanks.has(activeBank)) {
      void this.fetchAndDecodeBank(this.ctx, activeBank);
    }
    return this.ctx;
  }

  private async fetchAndDecodeBank(c: AudioContext, bankId: SfxBankId): Promise<void> {
    if (typeof fetch === 'undefined') return;
    if (this.loadingBanks.has(bankId)) return;
    this.loadingBanks.add(bankId);
    const bank = this.banks.get(bankId) ?? new Map<SfxCue, AudioBuffer | null>();
    this.banks.set(bankId, bank);

    // Never leave AudioContext running after preload (0.00% idle PipeWire CPU).
    await Promise.all(
      THEME_SFX_CUES.map(async (cue) => {
        if (bank.has(cue)) return;
        const url = sfxUrlFor(bankId, cue);
        try {
          const res = await fetch(url, { method: 'GET' });
          if (!res.ok) {
            bank.set(cue, null);
            return;
          }
          const ct = res.headers.get('content-type') ?? '';
          if (ct.includes('text/html')) {
            bank.set(cue, null);
            return;
          }
          const arr = await res.arrayBuffer();
          const decoded = await c.decodeAudioData(arr.slice(0));
          bank.set(cue, decoded);
        } catch {
          bank.set(cue, null);
        }
      })
    );
    this.loadingBanks.delete(bankId);
    this.scheduleIdleSuspend();
  }

  private async fetchAndDecodePackaging(c: AudioContext): Promise<void> {
    if (typeof fetch === 'undefined' || this.loadingPackaging) return;
    this.loadingPackaging = true;
    await Promise.all(
      PACKAGING_SFX_CUES.map(async (cue) => {
        if (this.packagingBank.has(cue)) return;
        try {
          const res = await fetch(packagingSfxUrlFor(cue), { method: 'GET' });
          if (!res.ok) {
            this.packagingBank.set(cue, null);
            return;
          }
          const ct = res.headers.get('content-type') ?? '';
          if (ct.includes('text/html')) {
            this.packagingBank.set(cue, null);
            return;
          }
          const arr = await res.arrayBuffer();
          const decoded = await c.decodeAudioData(arr.slice(0));
          this.packagingBank.set(cue, decoded);
        } catch {
          this.packagingBank.set(cue, null);
        }
      })
    );
    this.loadingPackaging = false;
    this.scheduleIdleSuspend();
  }

  private playPackagingBuffer(cue: PackagingSfxCue, relativeGain = 0.56): boolean {
    const scale = this.gainScale();
    if (scale <= 0) return true;
    const buf = this.packagingBank.get(cue);
    if (!buf) {
      if (!this.loadingPackaging && !this.packagingBank.has(cue)) {
        const c = this.ensure(false);
        if (c) void this.fetchAndDecodePackaging(c);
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
      attachNodeCleanup(src, gain);
      src.start();
      this.scheduleIdleSuspend();
      return true;
    } catch {
      return false;
    }
  }

  private playBuffer(
    cue: SfxCue,
    relativeGain = 0.5,
    opts?: { theme?: VisualTheme; microVariance?: boolean }
  ): boolean {
    const scale = this.gainScale();
    if (scale <= 0) return true; // Muted: handled silently
    const bankId = resolveBankId(opts?.theme ?? this.activeTheme);
    const bank = this.banks.get(bankId);
    const buf = bank?.get(cue);
    if (!buf) {
      if (!this.loadingBanks.has(bankId) && (!bank || !bank.has(cue))) {
        const c = this.ensure(false);
        if (c) void this.fetchAndDecodeBank(c, bankId);
      }
      return false;
    }
    const c = this.ensure(true);
    if (!c) return false;
    try {
      const src = c.createBufferSource();
      const gain = c.createGain();
      src.buffer = buf;
      if (opts?.microVariance) {
        // Subtle +/-2% pitch and +/-4% gain micro-variance keeps rapid tactile clicks organic
        const rateJitter = 1 + (Math.random() * 0.04 - 0.02);
        src.playbackRate.setValueAtTime(rateJitter, c.currentTime);
        const gainJitter = 1 + (Math.random() * 0.08 - 0.04);
        gain.gain.setValueAtTime(Math.min(1, relativeGain * scale * gainJitter), c.currentTime);
      } else {
        gain.gain.setValueAtTime(Math.min(1, relativeGain * scale), c.currentTime);
      }
      src.connect(gain);
      gain.connect(c.destination);
      attachNodeCleanup(src, gain);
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
    attachNodeCleanup(osc, gain);
    osc.start(start);
    osc.stop(start + durationSec + 0.01);
    this.scheduleIdleSuspend();
  }

  hoverPop(): void {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this.lastHoverAt < HOVER_COOLDOWN_MS) return;
    this.lastHoverAt = now;

    if (this.playBuffer('hover-tick', 0.28, { microVariance: true })) return;
    switch (this.activeTheme) {
      case 'toybox':
        this.tone(580, 720, 0.026, 'triangle', 0.032);
        break;
      case 'fieldcraft':
        this.tone(420, 480, 0.024, 'sine', 0.022);
        break;
      case 'maker':
        this.tone(1180, 960, 0.018, 'square', 0.016);
        break;
      default:
        this.tone(740, 880, 0.028, 'sine', 0.022);
    }
  }

  clickThunk(): void {
    if (this.playBuffer('press-detent', 0.46, { microVariance: true })) return;
    switch (this.activeTheme) {
      case 'toybox':
        this.tone(520, 390, 0.048, 'triangle', 0.075);
        break;
      case 'fieldcraft':
        this.tone(360, 220, 0.045, 'sine', 0.06);
        break;
      case 'maker':
        this.tone(860, 260, 0.032, 'square', 0.045);
        break;
      default:
        this.tone(320, 175, 0.048, 'triangle', 0.07);
    }
  }

  windowSnap(): void {
    if (this.playBuffer('window-snap', 0.48)) return;
    switch (this.activeTheme) {
      case 'toybox':
        this.tone(380, 620, 0.05, 'triangle', 0.06);
        this.tone(620, 780, 0.04, 'triangle', 0.05, 0.042);
        break;
      case 'fieldcraft':
        this.tone(200, 145, 0.075, 'sine', 0.065);
        break;
      case 'maker':
        this.tone(620, 980, 0.035, 'triangle', 0.055);
        break;
      default:
        this.tone(240, 420, 0.055, 'sine', 0.055);
        this.tone(420, 560, 0.045, 'sine', 0.04, 0.045);
    }
  }

  dictationStart(): void {
    if (this.playBuffer('dictation-start', 0.52)) return;
    switch (this.activeTheme) {
      case 'toybox':
        this.tone(523.25, 523.25, 0.06, 'triangle', 0.07, 0);
        this.tone(698.46, 698.46, 0.075, 'triangle', 0.07, 0.065);
        break;
      case 'fieldcraft':
        this.tone(392, 440, 0.07, 'sine', 0.06, 0);
        this.tone(523.25, 587.33, 0.08, 'sine', 0.055, 0.07);
        break;
      case 'maker':
        this.tone(920, 320, 0.02, 'square', 0.035, 0);
        this.tone(1046.5, 1046.5, 0.065, 'sine', 0.065, 0.025);
        break;
      default:
        this.tone(440, 660, 0.07, 'sine', 0.065);
        this.tone(660, 880, 0.08, 'sine', 0.055, 0.065);
    }
  }

  dictationStop(): void {
    if (this.playBuffer('dictation-stop', 0.52)) return;
    switch (this.activeTheme) {
      case 'toybox':
        this.tone(698.46, 523.25, 0.085, 'triangle', 0.065);
        break;
      case 'fieldcraft':
        this.tone(523.25, 392, 0.09, 'sine', 0.06);
        break;
      case 'maker':
        this.tone(760, 280, 0.02, 'square', 0.035, 0);
        this.tone(523.25, 523.25, 0.065, 'sine', 0.06, 0.025);
        break;
      default:
        this.tone(660, 440, 0.08, 'sine', 0.06);
    }
  }

  lockedRattle(): void {
    if (this.playBuffer('lock-rattle', 0.5)) return;
    this.tone(185, 130, 0.085, 'triangle', 0.075);
    this.tone(160, 115, 0.085, 'triangle', 0.065, 0.095);
  }

  coinMintFanfare(): void {
    if (this.playBuffer('coin-chime', 0.58)) return;
    switch (this.activeTheme) {
      case 'toybox':
        this.tone(523.25, 523.25, 0.07, 'triangle', 0.08, 0);
        this.tone(659.25, 659.25, 0.07, 'triangle', 0.08, 0.07);
        this.tone(783.99, 1046.5, 0.16, 'sine', 0.09, 0.14);
        break;
      case 'fieldcraft':
        this.tone(440, 440, 0.11, 'sine', 0.075, 0);
        this.tone(659.25, 659.25, 0.18, 'sine', 0.08, 0.09);
        break;
      case 'maker':
        this.tone(587.33, 587.33, 0.055, 'square', 0.045, 0);
        this.tone(880, 880, 0.055, 'square', 0.045, 0.06);
        this.tone(1174.66, 1174.66, 0.12, 'triangle', 0.07, 0.12);
        break;
      default:
        this.tone(587.33, 587.33, 0.09, 'sine', 0.085, 0);
        this.tone(880, 880, 0.09, 'sine', 0.085, 0.085);
        this.tone(1174.66, 1318.5, 0.2, 'sine', 0.095, 0.17);
    }
  }

  themeSwitch(theme?: VisualTheme): void {
    const target = resolveVisualTheme(theme ?? this.activeTheme);
    this.activeTheme = target;
    if (this.playBuffer('theme-switch', 0.58, { theme: target })) return;

    // If bank wasn't decoded yet, fetch it now and play theme-matched synth motif immediately
    const bankId = resolveBankId(target);
    const c = this.ensure(true);
    if (c && !this.loadingBanks.has(bankId)) {
      void this.fetchAndDecodeBank(c, bankId);
    }
    switch (target) {
      case 'toybox':
        this.tone(523.25, 523.25, 0.07, 'triangle', 0.08, 0);
        this.tone(659.25, 659.25, 0.07, 'triangle', 0.08, 0.07);
        this.tone(1046.5, 1046.5, 0.16, 'sine', 0.085, 0.14);
        break;
      case 'fieldcraft':
        this.tone(392, 392, 0.11, 'sine', 0.075, 0);
        this.tone(493.88, 493.88, 0.11, 'sine', 0.075, 0.085);
        this.tone(587.33, 587.33, 0.2, 'sine', 0.08, 0.17);
        break;
      case 'maker':
        this.tone(440, 440, 0.055, 'triangle', 0.065, 0);
        this.tone(659.25, 659.25, 0.055, 'triangle', 0.065, 0.06);
        this.tone(880, 880, 0.14, 'sine', 0.075, 0.12);
        break;
      default:
        this.tone(293.66, 293.66, 0.14, 'sine', 0.07, 0);
        this.tone(440, 440, 0.18, 'sine', 0.075, 0.07);
        this.tone(659.25, 659.25, 0.24, 'sine', 0.07, 0.14);
    }
  }

  boxFlapOpen(): void {
    if (this.playPackagingBuffer('box-flap-open', 0.6)) return;
    this.tone(210, 320, 0.075, 'triangle', 0.055);
    this.tone(360, 260, 0.06, 'sine', 0.04, 0.06);
  }

  jewelCaseOpen(): void {
    if (this.playPackagingBuffer('jewel-case-open', 0.58)) return;
    this.tone(880, 1320, 0.032, 'triangle', 0.05);
    this.tone(540, 420, 0.065, 'sine', 0.04, 0.035);
  }

  manualPageTurn(): void {
    if (this.playPackagingBuffer('manual-page-turn', 0.55)) return;
    this.tone(310, 520, 0.055, 'sine', 0.035);
  }

  cartInsertClunk(): void {
    if (this.playPackagingBuffer('cart-insert-clunk', 0.66)) return;
    this.tone(175, 92, 0.09, 'triangle', 0.09);
    this.tone(420, 260, 0.045, 'square', 0.045, 0.06);
  }
}

export const uiSfx = new MultiThemeSoundEngine();
