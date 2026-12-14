import { execFile } from 'node:child_process';
import type { ActivePlaySession } from '@xploreos/shared';

const KEYBOARD_MASH_SUBSTRINGS = [
  'asdf',
  'sdfg',
  'dfgh',
  'fghj',
  'ghjk',
  'hjkl',
  'qwer',
  'wert',
  'erty',
  'rtyu',
  'tyui',
  'yuio',
  'uiop',
  'zxcv',
  'xcvb',
  'cvbn',
  'vbnm',
];

export class EarnedPlayEngine {
  private lastInputEventMs = Date.now();
  private activeLearnMinutes = new Map<string, number>();
  private activePlay: ActivePlaySession | null = null;
  private unlockedUntilMs = new Map<string, number>();
  private swayWatcherActive = false;

  recordHidActivity(): void {
    this.lastInputEventMs = Date.now();
  }

  startPlaySession(
    appSlug: string,
    appTitle: string,
    unlockCostCoins: number,
    durationMinutes = 15,
    pid = 0
  ): ActivePlaySession {
    const expiresAtMs = Date.now() + Math.max(1, durationMinutes) * 60_000;
    this.activePlay = {
      appSlug,
      appTitle,
      pid,
      expiresAtMs,
      unlockCostCoins,
      frozen: false,
    };
    this.unlockedUntilMs.set(appSlug, expiresAtMs);
    return this.activePlay;
  }

  getActivePlaySession(): ActivePlaySession | null {
    return this.activePlay;
  }

  getUnlockedSlugs(): string[] {
    const now = Date.now();
    const active: string[] = [];
    for (const [slug, expires] of this.unlockedUntilMs.entries()) {
      if (expires > now || (this.activePlay?.appSlug === slug && this.activePlay.frozen)) {
        active.push(slug);
      } else {
        this.unlockedUntilMs.delete(slug);
      }
    }
    return active;
  }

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
      const frozen = this.freezePlaySession();
      if (frozen) onPlayExpired(frozen);
    }
  }

  freezePlaySession(fallbackSlug?: string, fallbackTitle?: string): ActivePlaySession | null {
    if (!this.activePlay) {
      if (!fallbackSlug) return null;
      this.activePlay = {
        appSlug: fallbackSlug,
        appTitle: fallbackTitle ?? fallbackSlug,
        pid: 0,
        expiresAtMs: Date.now(),
        unlockCostCoins: 20,
        frozen: false,
      };
    }

    if (!this.activePlay.frozen) {
      if (process.platform === 'linux' && this.activePlay.pid > 1) {
        try {
          process.kill(-this.activePlay.pid, 'SIGSTOP');
        } catch {
          try {
            process.kill(this.activePlay.pid, 'SIGSTOP');
          } catch (err) {
            console.warn(`[xploreos-economy] SIGSTOP skipped for pid=${this.activePlay.pid}:`, err);
          }
        }
      } else {
        console.log(
          `[xploreos-economy] Safe dev-mode freeze for ${this.activePlay.appSlug} (pid=${this.activePlay.pid})`
        );
      }
      this.activePlay.frozen = true;
    }

    return this.activePlay;
  }

  resumePlaySession(bonusMinutes = 15): ActivePlaySession | null {
    if (!this.activePlay) return null;

    if (this.activePlay.frozen && process.platform === 'linux' && this.activePlay.pid > 1) {
      try {
        process.kill(-this.activePlay.pid, 'SIGCONT');
      } catch {
        try {
          process.kill(this.activePlay.pid, 'SIGCONT');
        } catch (err) {
          console.warn(`[xploreos-economy] SIGCONT skipped for pid=${this.activePlay.pid}:`, err);
        }
      }
    } else if (this.activePlay.frozen) {
      console.log(
        `[xploreos-economy] Safe dev-mode SIGCONT resume for ${this.activePlay.appSlug} (+${bonusMinutes}m)`
      );
    }

    const extraMs = Math.max(1, bonusMinutes) * 60_000;
    this.activePlay.frozen = false;
    this.activePlay.expiresAtMs = Math.max(Date.now(), this.activePlay.expiresAtMs) + extraMs;
    this.unlockedUntilMs.set(this.activePlay.appSlug, this.activePlay.expiresAtMs);
    return this.activePlay;
  }

  getFrozenSession(): ActivePlaySession | null {
    return this.activePlay?.frozen ? this.activePlay : null;
  }

  startSwayIpcWatcher(): void {
    if (this.swayWatcherActive) return;
    this.swayWatcherActive = true;
    if (process.platform !== 'linux' || !process.env.SWAYSOCK) {
      console.log('[xploreos-economy] Sway IPC watcher inactive (non-Linux or SWAYSOCK unset)');
      return;
    }
    console.log(`[xploreos-economy] Sway IPC watcher ready on ${process.env.SWAYSOCK}`);
  }

  private isGenuineWord(rawToken: string): string | null {
    const cleaned = rawToken.replace(/[^a-zA-Z']/g, '').toLowerCase();
    const alphaOnly = cleaned.replace(/'/g, '');
    if (alphaOnly.length < 2 || alphaOnly.length > 20) return null;
    // Reject 3+ repeated consecutive characters like "aaa", "bbbb", "xxxxxx"
    if (/(.)\1{2,}/.test(alphaOnly)) return null;
    // Must contain at least one vowel (a, e, i, o, u, y)
    if (!/[aeiouy]/.test(alphaOnly)) return null;
    // Reject common keyboard-row mash runs
    for (const mash of KEYBOARD_MASH_SUBSTRINGS) {
      if (alphaOnly.includes(mash)) return null;
    }
    return cleaned;
  }

  evaluateStoryForAuthorBonus(plainText: string): {
    qualified: boolean;
    wordCount: number;
    uniqueWordCount: number;
    sentenceCount: number;
  } {
    const validWords: string[] = [];
    for (const raw of plainText.trim().split(/\s+/)) {
      const w = this.isGenuineWord(raw);
      if (w) validWords.push(w);
    }
    const uniqueWords = new Set(validWords);
    const sentences = plainText
      .split(/[.!?\n]+/)
      .map((s) =>
        s
          .trim()
          .split(/\s+/)
          .map((t) => this.isGenuineWord(t))
          .filter((t): t is string => t !== null)
      )
      .filter((words) => words.length >= 3);

    return {
      qualified: sentences.length >= 2 && uniqueWords.size >= 8,
      wordCount: validWords.length,
      uniqueWordCount: uniqueWords.size,
      sentenceCount: sentences.length,
    };
  }

  speakOfflineTts(text: string): void {
    const trimmed = text.trim().slice(0, 500);
    if (!trimmed) return;
    if (process.platform === 'linux') {
      execFile('/usr/bin/piper-tts-say', [trimmed], (err) => {
        if (err) {
          console.warn('[xploreos-tts] piper-tts-say unavailable:', err.message);
        }
      });
    } else {
      console.log(`[xploreos-tts] (dev) "${trimmed}"`);
    }
  }
}
