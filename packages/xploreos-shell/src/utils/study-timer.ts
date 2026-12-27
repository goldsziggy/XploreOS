export interface StudyTimerState {
  label: string;
  durationSec: number;
  remainingSec: number;
  running: boolean;
  completedCount: number;
  lastCompletedLabel: string | null;
}

type TimerListener = (state: StudyTimerState) => void;
type CompleteListener = (label: string, durationSec: number) => void;

const state: StudyTimerState = {
  label: 'Study Timer',
  durationSec: 15 * 60,
  remainingSec: 15 * 60,
  running: false,
  completedCount: 0,
  lastCompletedLabel: null,
};

let endAtMs = 0;
let intervalId: number | null = null;
const listeners = new Set<TimerListener>();
const completeListeners = new Set<CompleteListener>();

function snapshot(): StudyTimerState {
  return { ...state };
}

function emit() {
  const snap = snapshot();
  listeners.forEach((cb) => cb(snap));
}

function stopInterval() {
  if (intervalId !== null && typeof window !== 'undefined') {
    window.clearInterval(intervalId);
    intervalId = null;
  }
}

function tick() {
  if (!state.running) return;
  const rem = Math.max(0, Math.ceil((endAtMs - Date.now()) / 1000));
  if (rem !== state.remainingSec) {
    state.remainingSec = rem;
    if (rem === 0) {
      state.running = false;
      state.completedCount += 1;
      state.lastCompletedLabel = state.label;
      stopInterval();
      emit();
      completeListeners.forEach((cb) => cb(state.label, state.durationSec));
      return;
    }
    emit();
  }
}

export function getStudyTimerState(): StudyTimerState {
  return snapshot();
}

export function subscribeStudyTimer(listener: TimerListener): () => void {
  listeners.add(listener);
  listener(snapshot());
  return () => {
    listeners.delete(listener);
  };
}

export function onStudyTimerComplete(listener: CompleteListener): () => void {
  completeListeners.add(listener);
  return () => {
    completeListeners.delete(listener);
  };
}

export function startStudyTimer(minutes?: number, label?: string): void {
  if (typeof minutes === 'number' && Number.isFinite(minutes) && minutes > 0) {
    const secs = Math.max(10, Math.min(180 * 60, Math.round(minutes * 60)));
    state.durationSec = secs;
    state.remainingSec = secs;
  } else if (state.remainingSec <= 0) {
    state.remainingSec = state.durationSec;
  }
  if (typeof label === 'string' && label.trim()) {
    state.label = label.trim().slice(0, 40);
  }
  state.running = true;
  endAtMs = Date.now() + state.remainingSec * 1000;
  stopInterval();
  if (typeof window !== 'undefined') {
    intervalId = window.setInterval(tick, 500);
  }
  emit();
}

export function pauseStudyTimer(): void {
  if (!state.running) return;
  state.remainingSec = Math.max(0, Math.ceil((endAtMs - Date.now()) / 1000));
  state.running = false;
  stopInterval();
  emit();
}

export function resetStudyTimer(minutes?: number): void {
  stopInterval();
  state.running = false;
  if (typeof minutes === 'number' && Number.isFinite(minutes) && minutes > 0) {
    state.durationSec = Math.max(10, Math.min(180 * 60, Math.round(minutes * 60)));
  }
  state.remainingSec = state.durationSec;
  emit();
}

export function setStudyTimerLabel(label: string): void {
  state.label = label.slice(0, 40);
  emit();
}

export function formatTimerClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatStopwatchMs(elapsedMs: number): string {
  const clamped = Math.max(0, Math.floor(elapsedMs));
  const mins = Math.floor(clamped / 60_000);
  const secs = Math.floor((clamped % 60_000) / 1000);
  const tenths = Math.floor((clamped % 1000) / 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export interface WorldClockCity {
  id: string;
  label: string;
  timeZone: string;
}

export const FAMILY_WORLD_CLOCKS: ReadonlyArray<WorldClockCity> = [
  { id: 'nyc', label: 'New York', timeZone: 'America/New_York' },
  { id: 'chi', label: 'Chicago', timeZone: 'America/Chicago' },
  { id: 'lax', label: 'Los Angeles', timeZone: 'America/Los_Angeles' },
  { id: 'lon', label: 'London', timeZone: 'Europe/London' },
  { id: 'tok', label: 'Tokyo', timeZone: 'Asia/Tokyo' },
];
