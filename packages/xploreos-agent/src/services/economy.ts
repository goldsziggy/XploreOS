import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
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
  private activePidsBySlug = new Map<string, number>();
  private freeExploreMode = false;
  private swayWatcherActive = false;

  recordHidActivity(): void {
    this.lastInputEventMs = Date.now();
  }

  private signalProcessGroup(pid: number, signal: 'SIGSTOP' | 'SIGCONT', label: string): boolean {
    if (process.platform === 'linux' && pid > 1) {
      try {
        process.kill(-pid, signal);
        return true;
      } catch {
        try {
          process.kill(pid, signal);
          return true;
        } catch (err) {
          console.warn(`[xploreos-economy] ${signal} skipped for ${label} (pid=${pid}):`, err);
          return false;
        }
      }
    }
    console.log(`[xploreos-economy] Safe dev-mode ${signal} for ${label} (pid=${pid})`);
    return true;
  }

  setFreeExploreMode(enabled: boolean): void {
    this.freeExploreMode = Boolean(enabled);
    if (this.freeExploreMode && this.activePlay?.frozen) {
      this.signalProcessGroup(this.activePlay.pid, 'SIGCONT', this.activePlay.appSlug);
      this.activePlay.frozen = false;
      const extended = Math.max(Date.now() + 60 * 60_000, this.activePlay.expiresAtMs);
      this.activePlay.expiresAtMs = extended;
      this.unlockedUntilMs.set(this.activePlay.appSlug, extended);
    }
  }

  isFreeExploreMode(): boolean {
    return this.freeExploreMode;
  }

  isAppUnlocked(slug: string): boolean {
    if (this.freeExploreMode) return true;
    const expires = this.unlockedUntilMs.get(slug);
    if (expires && expires > Date.now()) return true;
    if (expires) this.unlockedUntilMs.delete(slug);
    return false;
  }

  setActivePlayPid(slug: string, pid: number): boolean {
    if (!slug || !Number.isInteger(pid) || pid < 0) return false;
    if (pid > 0) {
      this.activePidsBySlug.set(slug, pid);
    } else {
      this.activePidsBySlug.delete(slug);
    }
    if (this.activePlay && this.activePlay.appSlug === slug) {
      this.activePlay.pid = pid;
      return true;
    }
    return false;
  }

  startPlaySession(
    appSlug: string,
    appTitle: string,
    unlockCostCoins: number,
    durationMinutes = 15,
    pid = 0
  ): ActivePlaySession {
    const resolvedPid = pid > 0 ? pid : this.activePidsBySlug.get(appSlug) ?? 0;
    if (resolvedPid > 0) {
      this.activePidsBySlug.set(appSlug, resolvedPid);
    }
    const expiresAtMs = Date.now() + Math.max(1, durationMinutes) * 60_000;
    this.activePlay = {
      appSlug,
      appTitle,
      pid: resolvedPid,
      expiresAtMs,
      unlockCostCoins,
      frozen: false,
    };
    this.unlockedUntilMs.set(appSlug, expiresAtMs);
    return this.activePlay;
  }

  unlockAppWithoutCharge(slug: string, durationMinutes = 30): { slug: string; expiresAtMs: number } {
    const expiresAtMs = Date.now() + Math.max(1, durationMinutes) * 60_000;
    const prev = this.unlockedUntilMs.get(slug) ?? 0;
    const finalExpiry = Math.max(prev, expiresAtMs);
    this.unlockedUntilMs.set(slug, finalExpiry);

    if (this.activePlay && this.activePlay.appSlug === slug) {
      if (this.activePlay.frozen) {
        this.signalProcessGroup(this.activePlay.pid, 'SIGCONT', this.activePlay.appSlug);
        this.activePlay.frozen = false;
      }
      this.activePlay.expiresAtMs = Math.max(this.activePlay.expiresAtMs, finalExpiry);
    }
    return { slug, expiresAtMs: finalExpiry };
  }

  unlockAllApps(slugs: string[], durationMinutes = 60): string[] {
    for (const slug of slugs) {
      if (slug) this.unlockAppWithoutCharge(slug, durationMinutes);
    }
    if (this.activePlay?.frozen) {
      this.resumePlaySession(durationMinutes);
    }
    return this.getUnlockedSlugs();
  }

  getActivePlaySession(): ActivePlaySession | null {
    return this.activePlay;
  }

  getUnlockedSlugs(): string[] {
    const now = Date.now();
    const active: string[] = [];
    for (const [slug, expires] of this.unlockedUntilMs.entries()) {
      if (
        this.freeExploreMode ||
        expires > now ||
        (this.activePlay?.appSlug === slug && this.activePlay.frozen)
      ) {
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
    if (
      !this.freeExploreMode &&
      this.activePlay &&
      !this.activePlay.frozen &&
      Date.now() >= this.activePlay.expiresAtMs
    ) {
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
        pid: this.activePidsBySlug.get(fallbackSlug) ?? 0,
        expiresAtMs: Date.now(),
        unlockCostCoins: 20,
        frozen: false,
      };
    } else if (this.activePlay.pid <= 0) {
      const knownPid = this.activePidsBySlug.get(this.activePlay.appSlug);
      if (knownPid && knownPid > 0) {
        this.activePlay.pid = knownPid;
      }
    }

    if (!this.activePlay.frozen) {
      this.signalProcessGroup(this.activePlay.pid, 'SIGSTOP', this.activePlay.appSlug);
      this.activePlay.frozen = true;
    }

    return this.activePlay;
  }

  resumePlaySession(bonusMinutes = 15): ActivePlaySession | null {
    if (!this.activePlay) return null;

    if (this.activePlay.frozen) {
      this.signalProcessGroup(this.activePlay.pid, 'SIGCONT', this.activePlay.appSlug);
    }

    const extraMs = Math.max(1, bonusMinutes) * 60_000;
    this.activePlay.frozen = false;
    this.activePlay.expiresAtMs = Math.max(Date.now(), this.activePlay.expiresAtMs) + extraMs;
    this.unlockedUntilMs.set(this.activePlay.appSlug, this.activePlay.expiresAtMs);
    return this.activePlay;
  }

  clearFrozenSession(): ActivePlaySession | null {
    if (!this.activePlay) return null;
    const previous = { ...this.activePlay };
    if (this.activePlay.frozen) {
      this.signalProcessGroup(this.activePlay.pid, 'SIGCONT', this.activePlay.appSlug);
    }
    this.activePlay = null;
    return previous;
  }

  getFrozenSession(): ActivePlaySession | null {
    return this.activePlay?.frozen ? this.activePlay : null;
  }

  startSwayIpcWatcher(): void {
    if (this.swayWatcherActive) return;
    this.swayWatcherActive = true;
    if (process.platform !== 'linux' || !process.env.SWAYSOCK) {
      // In v0.3, SwayIpcService owns dynamic multi-UID Sway IPC discovery.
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

  speakOfflineTts(text: string): boolean {
    const trimmed = text.trim().slice(0, 500);
    if (!trimmed) return false;
    if (process.platform === 'linux') {
      if (!existsSync('/usr/bin/piper-tts-say')) {
        return false;
      }
      execFile('/usr/bin/piper-tts-say', [trimmed], (err) => {
        if (err) {
          console.warn('[xploreos-tts] piper-tts-say failed:', err.message);
        }
      });
      return true;
    }
    console.log(`[xploreos-tts] (dev) "${trimmed}"`);
    return false;
  }
}
