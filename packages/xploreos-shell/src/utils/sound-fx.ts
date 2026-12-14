class TactileSoundEngine {
  private ctx: AudioContext | null = null;
  private ensure(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) this.ctx = new AudioCtx();
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }
  private chirp(startHz: number, endHz: number, durationSec: number, type: OscillatorType, volume: number): void {
    const c = this.ensure();
    if (!c) return;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startHz, c.currentTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endHz), c.currentTime + durationSec);
    gain.gain.setValueAtTime(volume, c.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + durationSec);
    osc.connect(gain); gain.connect(c.destination);
    osc.start(); osc.stop(c.currentTime + durationSec);
  }
  hoverPop(): void { this.chirp(510, 650, 0.045, 'sine', 0.045); }
  clickThunk(): void { this.chirp(250, 135, 0.075, 'triangle', 0.13); }
  lockedRattle(): void {
    this.chirp(170, 95, 0.12, 'sawtooth', 0.12);
    setTimeout(() => this.chirp(150, 85, 0.12, 'sawtooth', 0.12), 110);
  }
  coinMintFanfare(): void {
    this.chirp(587, 587, 0.11, 'triangle', 0.15);
    setTimeout(() => this.chirp(784, 784, 0.11, 'triangle', 0.15), 100);
    setTimeout(() => this.chirp(1046, 1174, 0.26, 'triangle', 0.18), 200);
  }
}
export const uiSfx = new TactileSoundEngine();
