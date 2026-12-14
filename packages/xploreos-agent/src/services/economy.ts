import { execFile } from 'node:child_process';

export interface ActivePlaySession {
  appSlug: string;
  appTitle: string;
  pid: number;
  expiresAtMs: number;
  unlockCostCoins: number;
  frozen: boolean;
}

export class EarnedPlayEngine {
  private lastInputEventMs = Date.now();
  private activeLearnMinutes = new Map<string, number>();
  private activePlay: ActivePlaySession | null = null;

  recordHidActivity(): void { this.lastInputEventMs = Date.now(); }

  tickMinute(
    focusedApp: { slug: string; economyTier: 'learn' | 'create' | 'play'; earnCoinsPer15Min: number } | null,
    onMintCoins: (delta: number, slug: string, note: string) => void,
    onPlayExpired: (session: ActivePlaySession) => void
  ): void {
    const hadRecentInput = Date.now() - this.lastInputEventMs <= 60_000;
    if (focusedApp?.economyTier === 'learn' && hadRecentInput && focusedApp.earnCoinsPer15Min > 0) {
      const accrued = (this.activeLearnMinutes.get(focusedApp.slug) ?? 0) + 1;
      if (accrued >= 15) {
        this.activeLearnMinutes.set(focusedApp.slug, 0);
        onMintCoins(focusedApp.earnCoinsPer15Min, focusedApp.slug, '15 active learning minutes');
      } else {
        this.activeLearnMinutes.set(focusedApp.slug, accrued);
      }
    }
    if (this.activePlay && !this.activePlay.frozen && Date.now() >= this.activePlay.expiresAtMs) {
      this.freezePlaySession();
      onPlayExpired(this.activePlay);
    }
  }

  freezePlaySession(): void {
    if (!this.activePlay || this.activePlay.frozen) return;
    try { process.kill(-this.activePlay.pid, 'SIGSTOP'); } catch { process.kill(this.activePlay.pid, 'SIGSTOP'); }
    this.activePlay.frozen = true;
  }

  getFrozenSession(): ActivePlaySession | null { return this.activePlay?.frozen ? this.activePlay : null; }

  evaluateStoryForAuthorBonus(plainText: string): { qualified: boolean; wordCount: number } {
    const tokens = plainText.trim().split(/\s+/).map((w) => w.replace(/[^a-zA-Z']/g, '').toLowerCase()).filter((w) => w.length >= 2 && !/^(.)\1{3,}$/.test(w));
    const uniqueWords = new Set(tokens);
    const sentences = plainText.split(/[.!?\n]+/).filter((s) => s.trim().split(/\s+/).length >= 3);
    return { qualified: sentences.length >= 2 && uniqueWords.size >= 8, wordCount: tokens.length };
  }

  speakOfflineTts(text: string): void { execFile('/usr/bin/piper-tts-say', [text], () => {}); }
}
