import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { CanvasMcpCommand, VisualTheme } from '@xploreos/shared';
import { COMPASS_COPILOT_CONTRACT, resolveVisualTheme } from '@xploreos/shared';
import { Mic, Volume2 } from 'lucide-react';
import { useCapabilities } from '../context/TransportContext';
import { uiSfx } from '../utils/sound-fx';
import { XploreLogo } from './XploreLogo';

// ============================================================
// Compass Co-Pilot Bar — unified 3-zone boxed MCP footer contract
// - Left zone: 44px `✦ Nudge Me` tactile squircle button with Compass ring emblem
//   + monospace `[mcp: ...]` status pill + `Compass MCP · Live` / `Local Coach` badge.
// - Center zone: bounded Socratic hint card (min-height 44px) + 2-column Socratic prompt chips.
// - Right zone: 44px interactive `Hold Right Cmd to Talk` waveform <button>
//   (never steals focus; falls back cleanly to `onNudge()` if voice hooks omitted)
//   plus optional Read Aloud / secondary action controls.
// - Tracks per-problem `hintAttemptCount` (incremented on repeated nudges, reset on `problemKey` change).
// - Flat, opaque surfaces only: zero backdrop-filter (60fps i915 budget).
// ============================================================

export interface CompassCoPilotBarProps {
  appSlug: string;
  appTitle: string;
  visualTheme: VisualTheme;
  displayName?: string;
  mcpLive?: boolean;
  lastCommand?: CanvasMcpCommand | null;
  hintText?: string | null;
  nudgeLabel?: string;
  talkLabel?: string;
  busy?: boolean;
  isListening?: boolean;
  /** Changing `problemKey` (or `appSlug`) resets the per-problem `hintAttemptCount` back to 0. */
  problemKey?: string | number;
  /** Optional 2-column Socratic prompt chips rendered cleanly in the center zone. */
  promptChips?: ReadonlyArray<string>;
  /** Invoked when a Socratic prompt chip is tapped. Falls back to `onNudge(nextAttempt)` if omitted. */
  onSelectPromptChip?: (prompt: string, hintAttemptCount: number) => void;
  /** Invoked on Nudge tap with the incremented per-problem `hintAttemptCount` (1, 2, 3...). */
  onNudge: (hintAttemptCount?: number) => void;
  onStartTalk?: () => void;
  onStopTalk?: () => void;
  onReadAloud?: () => void;
  secondaryAction?: {
    label: string;
    onClick: () => void;
    disabled?: boolean;
    tone?: 'emerald' | 'amber' | 'orange' | 'neutral';
  };
}

interface BarPalette {
  surface: string;
  border: string;
  borderWidth: number;
  shadow: string;
  hintSurface: string;
  hintBorder: string;
  chipSurface: string;
  chipText: string;
  chipBorder: string;
  text: string;
  muted: string;
  tagText: string;
  tagSurface: string;
  tagBorder: string;
  live: string;
  liveSurface: string;
  offline: string;
  offlineSurface: string;
  nudgeSurface: string;
  nudgeText: string;
  nudgeBorder: string;
  talkSurface: string;
  talkText: string;
  talkBorder: string;
  hoverBorder: string;
  waveA: string;
  waveB: string;
  radius: number;
  fontFamily: string;
  tones: Record<'emerald' | 'amber' | 'orange' | 'neutral', { bg: string; fg: string; border: string }>;
}

const MONO = "'JetBrains Mono', 'SFMono-Regular', ui-monospace, Menlo, Consolas, monospace";
const MIN_BTN_H = COMPASS_COPILOT_CONTRACT.minButtonHeightPx;
const DEFAULT_PROMPT_CHIPS: ReadonlyArray<string> = ['Smaller step?', 'Check my thinking'];

const COPILOT_BAR_CSS = `
.compass-copilot-bar {
  container-type: inline-size;
}
.compass-copilot-grid {
  display: grid;
  grid-template-columns: auto minmax(180px, 1fr) auto;
  align-items: stretch;
  gap: 10px;
}
.compass-copilot-left {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 6px;
  min-width: 0;
  max-width: 268px;
}
.compass-copilot-center {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 6px;
  min-width: 0;
}
.compass-copilot-chips {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}
.compass-copilot-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  min-width: 0;
}
.compass-copilot-right {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 6px;
  min-width: 0;
}
.compass-copilot-talk-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.compass-copilot-btn {
  transition: transform 90ms ease, border-color 110ms ease, background 110ms ease;
}
.compass-copilot-btn:hover:not(:disabled) {
  border-color: var(--compass-cp-hover-border, currentColor) !important;
}
.compass-copilot-btn:active:not(:disabled) {
  transform: scale(0.97);
}
@container (max-width: 720px) {
  .compass-copilot-grid {
    grid-template-columns: 1fr;
    gap: 8px;
  }
  .compass-copilot-left {
    max-width: none;
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
  }
}
@media (max-width: 860px) {
  .compass-copilot-grid {
    grid-template-columns: 1fr;
  }
  .compass-copilot-left {
    max-width: none;
  }
}
`;

const PALETTES: Record<VisualTheme, BarPalette> = {
  xplore: {
    surface: 'rgba(14, 20, 30, 0.72)',
    border: 'rgba(56, 189, 248, 0.24)',
    borderWidth: 1,
    shadow: '0 6px 18px rgba(2, 6, 23, 0.42)',
    hintSurface: 'rgba(20, 29, 43, 0.74)',
    hintBorder: 'rgba(56, 189, 248, 0.3)',
    chipSurface: 'rgba(18, 26, 39, 0.68)',
    chipText: '#dbeafe',
    chipBorder: 'rgba(56, 189, 248, 0.28)',
    text: '#f3f4f6',
    muted: '#94a3b8',
    tagText: '#fdba74',
    tagSurface: 'rgba(249, 115, 22, 0.14)',
    tagBorder: 'rgba(249, 115, 22, 0.4)',
    live: '#34d399',
    liveSurface: 'rgba(16, 185, 129, 0.16)',
    offline: '#cbd5e1',
    offlineSurface: 'rgba(100, 116, 139, 0.22)',
    nudgeSurface: 'rgba(56, 189, 248, 0.16)',
    nudgeText: '#7dd3fc',
    nudgeBorder: 'rgba(56, 189, 248, 0.48)',
    talkSurface: 'rgba(16, 23, 35, 0.78)',
    talkText: '#e2e8f0',
    talkBorder: 'rgba(56, 189, 248, 0.3)',
    hoverBorder: '#38bdf8',
    waveA: '#38bdf8',
    waveB: '#f97316',
    radius: 12,
    fontFamily: 'inherit',
    tones: {
      emerald: { bg: '#059669', fg: '#ecfdf5', border: '#10b981' },
      amber: { bg: '#c2410c', fg: '#fff7ed', border: '#f97316' },
      orange: { bg: '#ea580c', fg: '#fff7ed', border: '#fb923c' },
      neutral: { bg: '#1e293b', fg: '#e2e8f0', border: 'rgba(56, 189, 248, 0.32)' },
    },
  },
  obsidian: {
    surface: '#1b2230',
    border: 'rgba(148, 163, 184, 0.22)',
    borderWidth: 1,
    shadow: '0 6px 18px rgba(2, 6, 23, 0.45)',
    hintSurface: '#232c3c',
    hintBorder: 'rgba(148, 163, 184, 0.28)',
    chipSurface: '#171e2b',
    chipText: '#cbd5e1',
    chipBorder: 'rgba(148, 163, 184, 0.26)',
    text: '#e5ecf5',
    muted: '#94a3b8',
    tagText: '#fbbf24',
    tagSurface: 'rgba(251, 191, 36, 0.08)',
    tagBorder: 'rgba(251, 191, 36, 0.32)',
    live: '#34d399',
    liveSurface: 'rgba(16, 185, 129, 0.14)',
    offline: '#cbd5e1',
    offlineSurface: 'rgba(100, 116, 139, 0.22)',
    nudgeSurface: 'rgba(45, 212, 191, 0.14)',
    nudgeText: '#5eead4',
    nudgeBorder: 'rgba(45, 212, 191, 0.48)',
    talkSurface: '#151b26',
    talkText: '#e2e8f0',
    talkBorder: 'rgba(148, 163, 184, 0.28)',
    hoverBorder: '#38bdf8',
    waveA: '#22d3ee',
    waveB: '#f59e0b',
    radius: 12,
    fontFamily: 'inherit',
    tones: {
      emerald: { bg: '#059669', fg: '#ecfdf5', border: '#10b981' },
      amber: { bg: '#b45309', fg: '#fffbeb', border: '#f59e0b' },
      orange: { bg: '#ea580c', fg: '#fff7ed', border: '#fb923c' },
      neutral: { bg: '#334155', fg: '#e2e8f0', border: '#475569' },
    },
  },
  toybox: {
    surface: '#ffffff',
    border: '#1f2937',
    borderWidth: 2,
    shadow: '3px 3px 0 #1f2937',
    hintSurface: '#fff7cc',
    hintBorder: '#1f2937',
    chipSurface: '#e0f2fe',
    chipText: '#0f172a',
    chipBorder: '#1f2937',
    text: '#111827',
    muted: '#4b5563',
    tagText: '#0f766e',
    tagSurface: '#ccfbf1',
    tagBorder: '#1f2937',
    live: '#15803d',
    liveSurface: '#bbf7d0',
    offline: '#334155',
    offlineSurface: '#e2e8f0',
    nudgeSurface: '#bfdbfe',
    nudgeText: '#1e3a8a',
    nudgeBorder: '#1f2937',
    talkSurface: '#fde68a',
    talkText: '#111827',
    talkBorder: '#1f2937',
    hoverBorder: '#0284c7',
    waveA: '#3b82f6',
    waveB: '#f97316',
    radius: 14,
    fontFamily: 'inherit',
    tones: {
      emerald: { bg: '#86efac', fg: '#14532d', border: '#1f2937' },
      amber: { bg: '#fde047', fg: '#422006', border: '#1f2937' },
      orange: { bg: '#fb923c', fg: '#431407', border: '#1f2937' },
      neutral: { bg: '#e5e7eb', fg: '#111827', border: '#1f2937' },
    },
  },
  fieldcraft: {
    surface: '#f6efe1',
    border: '#cdbb98',
    borderWidth: 1,
    shadow: '0 2px 0 rgba(120, 92, 52, 0.18)',
    hintSurface: '#fffaf0',
    hintBorder: '#d9c7a3',
    chipSurface: '#ebe3d3',
    chipText: '#3b2f22',
    chipBorder: '#cdbb98',
    text: '#3b2f22',
    muted: '#6b5c47',
    tagText: '#9a5b0b',
    tagSurface: '#fff4d6',
    tagBorder: '#e2b866',
    live: '#2f6b4f',
    liveSurface: '#dcebdc',
    offline: '#5b5346',
    offlineSurface: '#ebe3d3',
    nudgeSurface: '#e3efe6',
    nudgeText: '#285c45',
    nudgeBorder: '#8fb59c',
    talkSurface: '#c98a2c',
    talkText: '#fffaf0',
    talkBorder: '#a86e1d',
    hoverBorder: '#2d7a53',
    waveA: '#fff1cf',
    waveB: '#ffe2a8',
    radius: 12,
    fontFamily: 'inherit',
    tones: {
      emerald: { bg: '#2f6b4f', fg: '#f3fbf5', border: '#24563f' },
      amber: { bg: '#c98a2c', fg: '#fffaf0', border: '#a86e1d' },
      orange: { bg: '#c2561b', fg: '#fff7ed', border: '#9a4313' },
      neutral: { bg: '#e8dfcc', fg: '#3b2f22', border: '#cdbb98' },
    },
  },
  maker: {
    surface: '#f4f1ea',
    border: '#c4c9d2',
    borderWidth: 1,
    shadow: '0 4px 12px rgba(24, 27, 32, 0.12)',
    hintSurface: '#ffffff',
    hintBorder: '#d6d0c4',
    chipSurface: '#e8ebf1',
    chipText: '#181b20',
    chipBorder: '#c4c9d2',
    text: '#181b20',
    muted: '#5b6270',
    tagText: '#c2410c',
    tagSurface: '#fff7ed',
    tagBorder: '#fdba74',
    live: '#15803d',
    liveSurface: '#dcfce7',
    offline: '#57534e',
    offlineSurface: '#e7e5e4',
    nudgeSurface: '#fff7ed',
    nudgeText: '#c2410c',
    nudgeBorder: '#fb923c',
    talkSurface: '#e5e8ee',
    talkText: '#181b20',
    talkBorder: '#8d95a5',
    hoverBorder: '#ff5a1f',
    waveA: '#ea580c',
    waveB: '#f59e0b',
    radius: 12,
    fontFamily: 'inherit',
    tones: {
      emerald: { bg: '#15803d', fg: '#f0fdf4', border: '#166534' },
      amber: { bg: '#d97706', fg: '#fffbeb', border: '#b45309' },
      orange: { bg: '#ea580c', fg: '#fff7ed', border: '#c2410c' },
      neutral: { bg: '#e7e5e4', fg: '#292524', border: '#d6d3d1' },
    },
  },
};

/** Deterministic static waveform heights (zero idle animation CPU cost). */
const WAVE_BARS = Array.from({ length: 14 }, (_, i) => {
  const v = Math.abs(Math.sin(i * 1.05) * 0.6 + Math.sin(i * 0.43) * 0.4);
  return 0.28 + v * 0.72;
});

const preventFocusSteal = (e: React.PointerEvent | React.MouseEvent) => {
  e.preventDefault();
};

export const CompassCoPilotBar: React.FC<CompassCoPilotBarProps> = React.memo(
  ({
    appSlug,
    appTitle,
    visualTheme,
    displayName = 'Compass',
    mcpLive = false,
    lastCommand = null,
    hintText = null,
    nudgeLabel = COMPASS_COPILOT_CONTRACT.nudgeLabel,
    talkLabel = COMPASS_COPILOT_CONTRACT.talkLabel,
    busy = false,
    isListening = false,
    problemKey,
    promptChips = DEFAULT_PROMPT_CHIPS,
    onSelectPromptChip,
    onNudge,
    onStartTalk,
    onStopTalk,
    onReadAloud,
    secondaryAction,
  }) => {
    const capabilities = useCapabilities();
    const vt = resolveVisualTheme(visualTheme);
    const p = PALETTES[vt];
    const companionName = displayName.trim() || 'Compass';
    const hint = (hintText ?? lastCommand?.spokenHint ?? '').trim();
    const hasTalk = Boolean(onStartTalk || onStopTalk);

    const [hintAttemptCount, setHintAttemptCount] = useState<number>(0);
    const attemptRef = useRef<number>(0);

    // Reset per-problem nudge attempt count whenever the active problem or app changes
    useEffect(() => {
      attemptRef.current = 0;
      setHintAttemptCount(0);
    }, [appSlug, problemKey]);

    const triggerNudge = (chipPrompt?: string) => {
      const nextAttempt = attemptRef.current + 1;
      attemptRef.current = nextAttempt;
      setHintAttemptCount(nextAttempt);
      if (chipPrompt && onSelectPromptChip) {
        onSelectPromptChip(chipPrompt, nextAttempt);
      } else {
        onNudge(nextAttempt);
      }
    };

    const waveform = useMemo(
      () => (
        <span
          aria-hidden="true"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 2,
            height: 18,
            flex: '0 0 auto',
          }}
        >
          {WAVE_BARS.map((h, i) => (
            <span
              key={i}
              className={isListening ? 'compass-copilot-wave-live' : undefined}
              style={{
                width: 2,
                height: `${Math.round(h * (isListening ? 100 : 62))}%`,
                borderRadius: 1,
                background: i < WAVE_BARS.length / 2 ? p.waveA : p.waveB,
                opacity: isListening ? 1 : 0.78,
                transition: 'height 140ms ease',
                flex: '0 0 auto',
              }}
            />
          ))}
        </span>
      ),
      [isListening, p.waveA, p.waveB]
    );

    const boxBtnBase: React.CSSProperties = {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      minHeight: MIN_BTN_H,
      borderRadius: 12,
      fontWeight: 700,
      fontSize: 'max(var(--xplore-label-min, 12px), 13px)',
      lineHeight: 1.2,
      whiteSpace: 'nowrap',
      cursor: 'pointer',
      boxShadow: vt === 'toybox' ? '2px 2px 0 #1f2937' : 'none',
    };

    const tone = secondaryAction ? p.tones[secondaryAction.tone ?? 'emerald'] : null;
    const liveBadgeLabel = `${companionName} · Ready`;
    const visibleChips = promptChips.slice(0, 4);

    return (
      <section
        className={`compass-copilot-bar compass-copilot-${vt}`}
        data-testid="compass-copilot-bar"
        data-app-slug={appSlug}
        data-mcp-live={mcpLive ? 'true' : 'false'}
        data-hint-attempts={hintAttemptCount}
        aria-label={`${companionName} Co-Pilot for ${appTitle}`}
        style={
          {
            padding: '10px 12px',
            background: p.surface,
            color: p.text,
            border: `${p.borderWidth}px solid ${p.border}`,
            borderRadius: p.radius,
            boxShadow: p.shadow,
            fontFamily: p.fontFamily,
            fontSize: 'var(--xplore-type-body, 13.5px)',
            '--compass-cp-hover-border': p.hoverBorder,
          } as React.CSSProperties
        }
      >
        <style>{COPILOT_BAR_CSS}</style>
        <div className="compass-copilot-grid">
          {/* Left Zone: 44px Nudge Me box + Compass ring emblem + [mcp: ...] tag + Live/Local status */}
          <div className="compass-copilot-left">
            <button
              type="button"
              className="compass-copilot-btn"
              data-testid="compass-copilot-nudge"
              data-mcp-callout="copilot-nudge-me"
              disabled={busy}
              onPointerDown={preventFocusSteal}
              onMouseEnter={() => uiSfx.hoverPop()}
              onClick={() => {
                uiSfx.clickThunk();
                triggerNudge();
              }}
              style={{
                ...boxBtnBase,
                alignSelf: 'flex-start',
                padding: '8px 14px',
                color: p.nudgeText,
                background: p.nudgeSurface,
                border: `${p.borderWidth}px solid ${p.nudgeBorder}`,
                opacity: busy ? 0.6 : 1,
                cursor: busy ? 'progress' : 'pointer',
              }}
            >
              <XploreLogo variant="compass" size={22} alt="" />
              <span>{nudgeLabel}</span>
            </button>

            <div className="compass-copilot-meta">
              <span
                data-testid="compass-copilot-status"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  borderRadius: 999,
                  fontWeight: 700,
                  lineHeight: 1.2,
                  whiteSpace: 'nowrap',
                  padding: '2px 8px',
                  fontSize: 11.5,
                  color: mcpLive ? p.live : p.offline,
                  background: mcpLive ? p.liveSurface : p.offlineSurface,
                  border: `${p.borderWidth}px solid ${mcpLive ? p.live : p.border}`,
                }}
              >
                <span aria-hidden="true">✦</span>
                {mcpLive ? liveBadgeLabel : COMPASS_COPILOT_CONTRACT.offlineBadge}
              </span>
              {capabilities.isMockCompass && (
                <span
                  data-testid="demo-mock-mcp-badge"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    borderRadius: 999,
                    fontWeight: 700,
                    fontSize: 10.5,
                    letterSpacing: '0.03em',
                    padding: '2px 7px',
                    color: '#047857',
                    background: 'rgba(16, 185, 129, 0.14)',
                    border: '1px solid rgba(16, 185, 129, 0.4)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  DEMO MOCK · LIVE MCP
                </span>
              )}
            </div>
          </div>

          {/* Center Zone: Bounded Socratic hint card + 2-column Socratic prompt chips */}
          <div className="compass-copilot-center">
            <div
              role="status"
              aria-live="polite"
              data-testid="compass-copilot-hint"
              style={{
                display: 'flex',
                alignItems: 'center',
                minHeight: MIN_BTN_H,
                background: p.hintSurface,
                border: `${p.borderWidth}px solid ${p.hintBorder}`,
                borderRadius: 12,
                padding: '8px 12px',
                lineHeight: 1.38,
                color: hint ? p.text : p.muted,
                fontWeight: 600,
              }}
            >
              <span
                style={{
                  display: '-webkit-box',
                  WebkitLineClamp: 3,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                }}
              >
                {busy
                  ? `${companionName} is thinking…`
                  : hint || `Stuck? Tap Nudge Me and ${companionName} will help walk you through it.`}
              </span>
            </div>

            {visibleChips.length > 0 ? (
              <div className="compass-copilot-chips" role="group" aria-label="Socratic prompt chips">
                {visibleChips.map((chip, idx) => (
                  <button
                    key={`${chip}-${idx}`}
                    type="button"
                    className="compass-copilot-btn"
                    data-testid={`compass-copilot-chip-${idx}`}
                    disabled={busy}
                    onPointerDown={preventFocusSteal}
                    onMouseEnter={() => uiSfx.hoverPop()}
                    onClick={() => {
                      uiSfx.clickThunk();
                      triggerNudge(chip);
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: 30,
                      padding: '4px 10px',
                      borderRadius: 9,
                      fontSize: 12,
                      fontWeight: 700,
                      color: p.chipText,
                      background: p.chipSurface,
                      border: `${p.borderWidth}px solid ${p.chipBorder}`,
                      cursor: busy ? 'progress' : 'pointer',
                      opacity: busy ? 0.6 : 1,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {chip}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {/* Right Zone: Always-interactive 44px Hold Right Cmd to Talk button + optional actions */}
          <div className="compass-copilot-right">
            <div className="compass-copilot-talk-row">
              <button
                type="button"
                className="compass-copilot-btn"
                data-testid="compass-copilot-talk"
                data-mcp-callout="voice-right-cmd"
                aria-pressed={isListening}
                disabled={!hasTalk && busy}
                onMouseEnter={() => uiSfx.hoverPop()}
                onPointerDown={(e) => {
                  e.preventDefault();
                  if (hasTalk) {
                    uiSfx.clickThunk();
                    onStartTalk?.();
                  }
                }}
                onPointerUp={(e) => {
                  e.preventDefault();
                  if (hasTalk) {
                    onStopTalk?.();
                  }
                }}
                onPointerLeave={() => {
                  if (hasTalk && isListening) onStopTalk?.();
                }}
                onPointerCancel={() => {
                  if (hasTalk && isListening) onStopTalk?.();
                }}
                onClick={() => {
                  if (!hasTalk && !busy) {
                    uiSfx.clickThunk();
                    triggerNudge();
                  }
                }}
                onKeyDown={(e) => {
                  if (hasTalk && (e.key === ' ' || e.key === 'Enter') && !e.repeat) {
                    e.preventDefault();
                    uiSfx.clickThunk();
                    onStartTalk?.();
                  }
                }}
                onKeyUp={(e) => {
                  if (hasTalk && (e.key === ' ' || e.key === 'Enter')) {
                    e.preventDefault();
                    onStopTalk?.();
                  }
                }}
                style={{
                  ...boxBtnBase,
                  flex: '1 1 auto',
                  minWidth: 0,
                  padding: '8px 12px',
                  color: p.talkText,
                  background: p.talkSurface,
                  border: `${p.borderWidth}px solid ${isListening ? p.live : p.talkBorder}`,
                  touchAction: 'none',
                  userSelect: 'none',
                }}
              >
                <Mic size={15} aria-hidden="true" />
                <span style={{ flex: '0 0 auto' }}>{isListening ? 'Listening…' : talkLabel}</span>
                {waveform}
              </button>

              {onReadAloud ? (
                <button
                  type="button"
                  className="compass-copilot-btn"
                  data-testid="compass-copilot-read-aloud"
                  aria-label="Read the hint aloud"
                  onPointerDown={preventFocusSteal}
                  onMouseEnter={() => uiSfx.hoverPop()}
                  onClick={() => {
                    uiSfx.clickThunk();
                    onReadAloud();
                  }}
                  style={{
                    ...boxBtnBase,
                    minWidth: MIN_BTN_H,
                    padding: '8px 10px',
                    color: p.text,
                    background: p.hintSurface,
                    border: `${p.borderWidth}px solid ${p.hintBorder}`,
                    flex: '0 0 auto',
                  }}
                >
                  <Volume2 size={16} aria-hidden="true" />
                </button>
              ) : null}
            </div>

            {secondaryAction && tone ? (
              <button
                type="button"
                className="compass-copilot-btn"
                data-testid="compass-copilot-secondary"
                disabled={secondaryAction.disabled}
                onPointerDown={preventFocusSteal}
                onMouseEnter={() => {
                  if (!secondaryAction.disabled) uiSfx.hoverPop();
                }}
                onClick={() => {
                  if (secondaryAction.disabled) return;
                  uiSfx.clickThunk();
                  secondaryAction.onClick();
                }}
                style={{
                  ...boxBtnBase,
                  width: '100%',
                  padding: '8px 14px',
                  color: tone.fg,
                  background: tone.bg,
                  border: `${p.borderWidth}px solid ${tone.border}`,
                  opacity: secondaryAction.disabled ? 0.55 : 1,
                  cursor: secondaryAction.disabled ? 'not-allowed' : 'pointer',
                }}
              >
                {secondaryAction.label}
              </button>
            ) : null}
          </div>
        </div>
      </section>
    );
  }
);

CompassCoPilotBar.displayName = 'CompassCoPilotBar';
