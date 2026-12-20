import { TYPING_STAGES, type TypingStageId, type WpmMode } from '@xploreos/shared';

export type MasteryLevel = 0 | 1 | 2 | 3 | 4;

export interface AttemptPoint {
  correct: boolean;
  firstTry: boolean;
  hinted: boolean;
  at: number;
}

export interface StairState {
  step: number;
  correctStreak: number;
  missStreak: number;
  itemMisses: number;
}

export interface KeyStat {
  key: string;
  attempts: number;
  errors: number;
  medianMs: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function dayKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function median(values: number[]): number {
  const nums = values.filter((n) => Number.isFinite(n));
  if (nums.length === 0) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/** A hinted or repaired answer counts half. A miss counts zero. */
export function attemptCredit(point: AttemptPoint): number {
  if (!point.correct) return 0;
  if (point.hinted || !point.firstTry) return 0.5;
  return 1;
}

export function masteryLevel(history: AttemptPoint[]): MasteryLevel {
  if (history.length === 0) return 0;
  const credit = (rows: AttemptPoint[]) =>
    rows.reduce((sum, row) => sum + attemptCredit(row), 0) / rows.length;
  const last12 = history.slice(-12);
  const days = new Set(last12.map((row) => dayKey(row.at)));
  if (last12.length >= 12 && credit(last12) >= 0.9 && days.size >= 3) return 4;
  const last10 = history.slice(-10);
  if (last10.length >= 10 && credit(last10) >= 0.85) return 3;
  if (history.length >= 4) return 2;
  return 1;
}

/** A miss on a solid or mastered skill drops one level and is reviewed sooner. */
export function nextMastery(previous: MasteryLevel, history: AttemptPoint[], missed: boolean): MasteryLevel {
  const computed = masteryLevel(history);
  if (missed && previous >= 3) return (Math.max(1, previous - 1) as MasteryLevel);
  return computed;
}

export function reviewDueAt(level: MasteryLevel, lastSeenMs: number, missed: boolean): number {
  if (missed) return lastSeenMs + (level >= 3 ? DAY_MS : 0);
  if (level >= 4) return lastSeenMs + 14 * DAY_MS;
  if (level >= 3) return lastSeenMs + 3 * DAY_MS;
  return lastSeenMs;
}

export function applyStair(
  state: StairState,
  firstTryCorrect: boolean
): { state: StairState; hint: boolean; showAnswer: boolean; offerEasier: boolean } {
  if (firstTryCorrect) {
    const correctStreak = state.correctStreak + 1;
    const raised = correctStreak >= 3;
    return {
      state: {
        step: state.step + (raised ? 1 : 0),
        correctStreak: raised ? 0 : correctStreak,
        missStreak: 0,
        itemMisses: 0,
      },
      hint: false,
      showAnswer: false,
      offerEasier: false,
    };
  }
  const missStreak = state.missStreak + 1;
  const itemMisses = state.itemMisses + 1;
  const showAnswer = itemMisses >= 3;
  return {
    state: {
      step: missStreak >= 2 ? Math.max(0, state.step - 1) : state.step,
      correctStreak: 0,
      missStreak,
      itemMisses: showAnswer ? 0 : itemMisses,
    },
    hint: missStreak >= 2,
    showAnswer,
    offerEasier: missStreak >= 3,
  };
}

export function isWeakKey(stat: KeyStat, childMedianMs: number): boolean {
  if (stat.attempts < 4) return false;
  const rate = stat.errors / stat.attempts;
  const slow = childMedianMs > 0 && stat.medianMs > childMedianMs * 2;
  return rate > 0.15 || slow;
}

/** Weak keys are offered twice as often as the others in the set. */
export function weightKeys(keys: string[], weak: Set<string>): string[] {
  const pool: string[] = [];
  for (const key of keys) {
    pool.push(key);
    if (weak.has(key)) pool.push(key);
  }
  return pool;
}

export function mixRound(count: number, current: string[], review: string[], stretch: string[]): string[] {
  const take = (source: string[], n: number, salt: number) => {
    const out: string[] = [];
    if (source.length === 0 || n <= 0) return out;
    for (let i = 0; i < n; i += 1) out.push(source[(i + salt) % source.length]);
    return out;
  };
  const nCurrent = Math.round(count * 0.6);
  const nReview = Math.round(count * 0.25);
  const nStretch = Math.max(0, count - nCurrent - nReview);
  return [...take(current, nCurrent, 0), ...take(review, nReview, 1), ...take(stretch, nStretch, 2)];
}

export function starsForAccuracy(firstTryAccuracy: number): 1 | 2 | 3 {
  if (firstTryAccuracy >= 0.95) return 3;
  if (firstTryAccuracy >= 0.85) return 2;
  return 1;
}

export function stageGate(rounds: Array<{ accuracy: number; day: string }>): {
  passed: boolean;
  qualifyingDays: string[];
} {
  const days = [...new Set(rounds.filter((round) => round.accuracy >= 0.9).map((round) => round.day))];
  return { passed: days.length >= 2, qualifyingDays: days };
}

export function isTypingStage(value: string): value is TypingStageId {
  return (TYPING_STAGES as readonly string[]).includes(value);
}

export function currentStage(start: string, passed: Iterable<string>): TypingStageId {
  const passedSet = new Set(passed);
  const startIdx = Math.max(0, TYPING_STAGES.indexOf(isTypingStage(start) ? start : 'K0'));
  for (let i = startIdx; i < TYPING_STAGES.length; i += 1) {
    if (!passedSet.has(TYPING_STAGES[i])) return TYPING_STAGES[i];
  }
  return TYPING_STAGES[TYPING_STAGES.length - 1];
}

const NEXT_STEP: Record<TypingStageId, string> = {
  K0: 'Find the letters. Pictures and sounds will help.',
  K1: 'Home row is next. Feel the bumps on F and J.',
  K2: 'The top row is next, with home-row letters mixed in.',
  K3: 'The bottom row is next.',
  K4: 'Space, Shift, Return, and Delete are next.',
  W1: 'Ready for words.',
  W2: 'Ready for blends and sight words.',
  W3: 'Ready for patterns.',
  W4: 'Ready for sentences.',
  W5: 'Ready to copy a family verse, then say it from memory.',
  S1: 'Ready for Tab, Return, and Delete.',
  S2: 'Ready for the arrow keys.',
  S3: 'Ready for Copy and Paste.',
  S4: 'Ready for Undo and Save.',
  S5: 'Ready for the shortcuts this machine already uses.',
};

export function nextStepText(stage: TypingStageId): string {
  return NEXT_STEP[stage];
}

export function speedVisible(showWpm: WpmMode, stagePassed: boolean): 'hidden' | 'best' | 'live' {
  if (showWpm === 'off') return 'hidden';
  if (showWpm === 'live') return 'live';
  return stagePassed ? 'best' : 'hidden';
}

export interface RoundAwardInput {
  accuracy: number;
  medianMs: number;
  stars: 1 | 2 | 3;
  stagePassed: boolean;
  threeStarAlreadyPaid: boolean;
  skillLevelsPassed: number;
}

export interface RoundAward {
  mashed: boolean;
  coins: number;
  parts: Array<{ label: string; coins: number }>;
}

/** The server decides coins. A mashed round (under 60% or implausibly fast) pays nothing. */
export function coinsForRound(input: RoundAwardInput): RoundAward {
  if (input.accuracy < 0.6 || input.medianMs < 150) {
    return { mashed: true, coins: 0, parts: [] };
  }
  const parts: Array<{ label: string; coins: number }> = [];
  if (input.stars >= 1) parts.push({ label: 'Round complete', coins: 5 });
  if (input.stars === 3 && !input.threeStarAlreadyPaid) parts.push({ label: '3-star bonus', coins: 3 });
  if (input.stagePassed) parts.push({ label: 'Stage passed', coins: 10 });
  const levels = Math.max(0, Math.floor(input.skillLevelsPassed));
  if (levels > 0) parts.push({ label: 'Skill level passed', coins: 10 * levels });
  let remaining = 25;
  const paid: Array<{ label: string; coins: number }> = [];
  for (const part of parts) {
    const give = Math.min(part.coins, remaining);
    if (give <= 0) break;
    paid.push({ label: part.label, coins: give });
    remaining -= give;
  }
  return {
    mashed: false,
    coins: paid.reduce((sum, part) => sum + part.coins, 0),
    parts: paid,
  };
}

export function clampMilestoneRequest(requested: number, earnedInHour: number, maxPerHour: number): {
  awarded: number;
  rateLimited: boolean;
} {
  const clamped = Math.min(25, Math.max(1, Math.floor(Number.isFinite(requested) ? requested : 1)));
  const remaining = Math.max(0, maxPerHour - Math.max(0, earnedInHour));
  const awarded = Math.min(clamped, remaining);
  return { awarded, rateLimited: awarded === 0 };
}

export function offerEasierFromBatch(attempts: Array<{ correct: boolean; firstTry: boolean }>): boolean {
  let misses = 0;
  for (const attempt of attempts) {
    if (attempt.correct && attempt.firstTry) misses = 0;
    else {
      misses += 1;
      if (misses >= 3) return true;
    }
  }
  return false;
}

export function subjectOfSkill(skillId: string): string {
  const subject = skillId.split('.')[0] ?? '';
  return subject || 'typing';
}

export const ROLLUP_DAYS = 90;

export function rollupCutoff(nowMs: number): number {
  return nowMs - ROLLUP_DAYS * DAY_MS;
}
