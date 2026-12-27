import React, { useEffect, useState } from 'react';
import type { VisualTheme } from '@xploreos/shared';
import { Clock, Flag, Globe, Moon, Pause, Play, RotateCcw, Sun, Timer } from 'lucide-react';
import {
  FAMILY_WORLD_CLOCKS,
  formatStopwatchMs,
  formatTimerClock,
  getStudyTimerState,
  pauseStudyTimer,
  resetStudyTimer,
  setStudyTimerLabel,
  startStudyTimer,
  subscribeStudyTimer,
  type StudyTimerState,
} from '../utils/study-timer';
import { uiSfx } from '../utils/sound-fx';

export interface XploreClockProps {
  visualTheme: VisualTheme;
}

type ClockTab = 'timer' | 'stopwatch' | 'world';
const PRESETS = [5, 10, 15, 20, 30] as const;

function readZoneClock(timeZone: string, now: Date): { timeText: string; dayText: string; isDay: boolean } {
  try {
    const timeText = new Intl.DateTimeFormat([], {
      timeZone,
      hour: 'numeric',
      minute: '2-digit',
    }).format(now);
    const dayText = new Intl.DateTimeFormat([], {
      timeZone,
      weekday: 'short',
    }).format(now);
    const hour24 = Number(
      new Intl.DateTimeFormat('en-US', { timeZone, hour: '2-digit', hour12: false }).format(now)
    );
    return { timeText, dayText, isDay: hour24 >= 6 && hour24 < 19 };
  } catch {
    return { timeText: now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), dayText: '', isDay: true };
  }
}

export const XploreClock: React.FC<XploreClockProps> = React.memo(() => {
  const [tab, setTab] = useState<ClockTab>('timer');
  const [timer, setTimer] = useState<StudyTimerState>(() => getStudyTimerState());
  const [customMin, setCustomMin] = useState<string>('12');

  // Stopwatch state
  const [swRunning, setSwRunning] = useState(false);
  const [swElapsedMs, setSwElapsedMs] = useState(0);
  const [swStartedAtMs, setSwStartedAtMs] = useState(0);
  const [laps, setLaps] = useState<number[]>([]);

  // World clocks tick
  const [now, setNow] = useState(() => new Date());

  useEffect(() => subscribeStudyTimer(setTimer), []);

  useEffect(() => {
    if (!swRunning) return;
    const id = window.setInterval(() => {
      setSwElapsedMs(Date.now() - swStartedAtMs);
    }, 100);
    return () => window.clearInterval(id);
  }, [swRunning, swStartedAtMs]);

  useEffect(() => {
    if (tab !== 'world') return;
    setNow(new Date());
    const id = window.setInterval(() => setNow(new Date()), 10_000);
    return () => window.clearInterval(id);
  }, [tab]);

  const progress = timer.durationSec > 0 ? Math.max(0, Math.min(1, timer.remainingSec / timer.durationSec)) : 0;
  const ringR = 76;
  const ringC = 2 * Math.PI * ringR;

  return (
    <div
      data-testid="xplore-clock"
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        padding: 16,
        color: 'var(--xplore-text-primary)',
      }}
    >
      {/* 3-Tab Header */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
        {([
          { id: 'timer', label: 'Study Timer', icon: <Timer size={14} /> },
          { id: 'stopwatch', label: 'Stopwatch', icon: <Clock size={14} /> },
          { id: 'world', label: 'World Clocks', icon: <Globe size={14} /> },
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            data-testid={`clock-tab-${t.id}`}
            aria-pressed={tab === t.id}
            className={`xploreos-pill-btn ${tab === t.id ? 'xploreos-pill-blue' : ''}`}
            onClick={() => {
              uiSfx.clickThunk();
              setTab(t.id);
            }}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* 1. Study Timer */}
      {tab === 'timer' && (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14 }}>
          <input
            type="text"
            aria-label="Study timer label"
            value={timer.label}
            onChange={(e) => setStudyTimerLabel(e.target.value)}
            placeholder="What are we working on?"
            style={{
              width: 240,
              textAlign: 'center',
              padding: '6px 12px',
              borderRadius: 999,
              border: '1px solid var(--xplore-border-hairline)',
              background: 'var(--xplore-surface-tile)',
              color: 'var(--xplore-text-primary)',
              fontSize: 13,
              fontWeight: 600,
            }}
          />

          <div style={{ position: 'relative', width: 184, height: 184, display: 'grid', placeItems: 'center' }}>
            <svg width="184" height="184" viewBox="0 0 184 184" aria-hidden="true">
              <circle cx="92" cy="92" r={ringR} fill="none" stroke="var(--xplore-border-hairline)" strokeWidth="10" />
              <circle
                cx="92"
                cy="92"
                r={ringR}
                fill="none"
                stroke={timer.running ? 'var(--xplore-accent-cyan)' : 'var(--xplore-semantic-ok)'}
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={`${ringC * progress} ${ringC}`}
                transform="rotate(-90 92 92)"
                style={{ transition: 'stroke-dasharray 320ms linear' }}
              />
            </svg>
            <div style={{ position: 'absolute', textAlign: 'center' }}>
              <div
                data-testid="study-timer-readout"
                style={{ fontSize: 34, fontWeight: 800, fontFamily: 'var(--xplore-font-mono)', letterSpacing: '-0.02em' }}
              >
                {formatTimerClock(timer.remainingSec)}
              </div>
              <div style={{ fontSize: 11, color: 'var(--xplore-text-muted)', maxWidth: 118, textAlign: 'center' }}>
                {timer.running ? 'In Menu Bar' : 'Ready'}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
            {PRESETS.map((m) => (
              <button
                key={m}
                type="button"
                data-testid={`clock-preset-${m}`}
                className="xploreos-pill-btn"
                style={{ padding: '5px 10px', fontSize: 12 }}
                onClick={() => {
                  uiSfx.clickThunk();
                  resetStudyTimer(m);
                }}
              >
                {m}m
              </button>
            ))}
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <input
                type="number"
                min={1}
                max={120}
                aria-label="Custom minutes"
                value={customMin}
                onChange={(e) => setCustomMin(e.target.value)}
                style={{
                  width: 52,
                  padding: '5px 6px',
                  borderRadius: 8,
                  border: '1px solid var(--xplore-border-hairline)',
                  background: 'var(--xplore-surface-tile)',
                  color: 'var(--xplore-text-primary)',
                  fontSize: 12,
                  textAlign: 'center',
                }}
              />
              <button
                type="button"
                className="xploreos-pill-btn"
                style={{ padding: '5px 8px', fontSize: 12 }}
                onClick={() => {
                  const n = Number.parseInt(customMin, 10);
                  if (Number.isFinite(n) && n >= 1) {
                    uiSfx.clickThunk();
                    resetStudyTimer(n);
                  }
                }}
              >
                Set
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              data-testid="clock-start-pause-btn"
              className={`xploreos-pill-btn ${timer.running ? 'xploreos-pill-amber' : 'xploreos-pill-green'}`}
              style={{ padding: '8px 20px', fontSize: 14 }}
              onClick={() => {
                uiSfx.clickThunk();
                if (timer.running) pauseStudyTimer();
                else startStudyTimer();
              }}
            >
              {timer.running ? <Pause size={15} /> : <Play size={15} />}
              <span>{timer.running ? 'Pause' : 'Start Timer'}</span>
            </button>
            <button
              type="button"
              className="xploreos-pill-btn"
              style={{ padding: '8px 14px', fontSize: 13 }}
              onClick={() => {
                uiSfx.clickThunk();
                resetStudyTimer();
              }}
            >
              <RotateCcw size={14} /> Reset
            </button>
          </div>
        </div>
      )}

      {/* 2. Stopwatch */}
      {tab === 'stopwatch' && (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, paddingTop: 12 }}>
          <div
            data-testid="stopwatch-readout"
            style={{ fontSize: 44, fontWeight: 800, fontFamily: 'var(--xplore-font-mono)', letterSpacing: '-0.02em' }}
          >
            {formatStopwatchMs(swElapsedMs)}
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              className={`xploreos-pill-btn ${swRunning ? 'xploreos-pill-amber' : 'xploreos-pill-green'}`}
              style={{ padding: '8px 18px', fontSize: 13.5 }}
              onClick={() => {
                uiSfx.clickThunk();
                if (swRunning) {
                  setSwRunning(false);
                } else {
                  setSwStartedAtMs(Date.now() - swElapsedMs);
                  setSwRunning(true);
                }
              }}
            >
              {swRunning ? <Pause size={15} /> : <Play size={15} />}
              <span>{swRunning ? 'Pause' : 'Start'}</span>
            </button>
            <button
              type="button"
              disabled={!swRunning}
              className="xploreos-pill-btn xploreos-pill-blue"
              style={{ padding: '8px 14px', fontSize: 13 }}
              onClick={() => {
                uiSfx.clickThunk();
                setLaps((prev) => [swElapsedMs, ...prev].slice(0, 12));
              }}
            >
              <Flag size={14} /> Lap
            </button>
            <button
              type="button"
              className="xploreos-pill-btn"
              style={{ padding: '8px 14px', fontSize: 13 }}
              onClick={() => {
                uiSfx.clickThunk();
                setSwRunning(false);
                setSwElapsedMs(0);
                setLaps([]);
              }}
            >
              <RotateCcw size={14} /> Reset
            </button>
          </div>
          <div style={{ width: '100%', maxWidth: 340, flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {laps.map((ms, idx) => (
              <div
                key={`${idx}-${ms}`}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '7px 12px',
                  borderRadius: 10,
                  background: 'var(--xplore-surface-tile)',
                  border: '1px solid var(--xplore-border-hairline)',
                  fontSize: 13,
                  fontFamily: 'var(--xplore-font-mono)',
                }}
              >
                <span style={{ color: 'var(--xplore-text-muted)' }}>Lap {laps.length - idx}</span>
                <strong>{formatStopwatchMs(ms)}</strong>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. Family World Clocks */}
      {tab === 'world' && (
        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {FAMILY_WORLD_CLOCKS.map((city) => {
            const info = readZoneClock(city.timeZone, now);
            return (
              <div
                key={city.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '12px 14px',
                  borderRadius: 12,
                  background: 'var(--xplore-surface-tile)',
                  border: '1px solid var(--xplore-border-hairline)',
                }}
              >
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                  {info.isDay ? (
                    <Sun size={16} color="var(--xplore-semantic-warn)" />
                  ) : (
                    <Moon size={16} color="var(--xplore-accent-cyan)" />
                  )}
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>{city.label}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted)' }}>{info.dayText} · {city.timeZone.replace('_', ' ')}</div>
                  </div>
                </div>
                <div style={{ fontSize: 18, fontWeight: 700, fontFamily: 'var(--xplore-font-mono)' }}>
                  {info.timeText}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});

XploreClock.displayName = 'XploreClock';
