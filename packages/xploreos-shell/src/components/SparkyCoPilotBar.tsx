import React, { useMemo } from 'react';
import type { CanvasMcpCommand, VisualTheme } from '@xploreos/shared';
import { resolveVisualTheme } from '@xploreos/shared';
import { Mic, Sparkles, Volume2 } from 'lucide-react';
import { uiSfx } from '../utils/sound-fx';

// ============================================================
// Sparky Co-Pilot Bar — window-embedded MCP tutor strip (Mocks 22 / 23 / 24 / 18)
// - Monospace `[mcp: tool(args)]` tag pill, 1–2 sentence Socratic hint,
//   `✦ Nudge Me`, `Hold Right Cmd to Talk` waveform pill (never steals focus),
//   and `Sparky MCP · Live` vs `Offline Tutor` indicator.
// - Flat, opaque surfaces only: no blur filters (60fps i915 budget).
// - Type scales from root `--xplore-type-*` vars so little / explorers /
//   adventurers age tiers stay legible.
// ============================================================

export interface SparkyCoPilotBarProps {
  appSlug: string;
  appTitle: string;
  visualTheme: VisualTheme;
  mcpLive?: boolean;
  lastCommand?: CanvasMcpCommand | null;
  hintText?: string | null;
  nudgeLabel?: string;
  talkLabel?: string;
  busy?: boolean;
  isListening?: boolean;
  onNudge: () => void;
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
  waveA: string;
  waveB: string;
  radius: number;
  fontFamily: string;
  tones: Record<'emerald' | 'amber' | 'orange' | 'neutral', { bg: string; fg: string; border: string }>;
}

const MONO = "'JetBrains Mono', 'SFMono-Regular', ui-monospace, Menlo, Consolas, monospace";

const PALETTES: Record<VisualTheme, BarPalette> = {
  obsidian: {
    surface: '#1b2230',
    border: 'rgba(148, 163, 184, 0.22)',
    borderWidth: 1,
    shadow: '0 6px 18px rgba(2, 6, 23, 0.45)',
    hintSurface: '#232c3c',
    hintBorder: 'rgba(148, 163, 184, 0.28)',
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
    nudgeBorder: 'rgba(45, 212, 191, 0.45)',
    talkSurface: '#151b26',
    talkText: '#cbd5e1',
    talkBorder: 'rgba(148, 163, 184, 0.24)',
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
    text: '#3b2f22',
    muted: '#7a6a52',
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
    waveA: '#fff1cf',
    waveB: '#ffe2a8',
    radius: 10,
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
    border: '#d6d0c4',
    borderWidth: 1,
    shadow: '0 4px 12px rgba(68, 54, 36, 0.12)',
    hintSurface: '#fdf3e3',
    hintBorder: '#efc99a',
    text: '#2b2620',
    muted: '#776d60',
    tagText: '#3f3a33',
    tagSurface: '#fbfaf7',
    tagBorder: '#cfc8ba',
    live: '#c2410c',
    liveSurface: '#ffedd5',
    offline: '#57534e',
    offlineSurface: '#e7e5e4',
    nudgeSurface: '#fff7ed',
    nudgeText: '#c2410c',
    nudgeBorder: '#fdba74',
    talkSurface: '#efebe3',
    talkText: '#3f3a33',
    talkBorder: '#cfc8ba',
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

/** Deterministic static waveform heights (no per-frame animation cost when idle). */
const WAVE_BARS = Array.from({ length: 36 }, (_, i) => {
  const v = Math.abs(Math.sin(i * 0.9) * 0.6 + Math.sin(i * 0.37) * 0.4);
  return 0.25 + v * 0.75;
});

const preventFocusSteal = (e: React.PointerEvent | React.MouseEvent) => {
  e.preventDefault();
};

export const SparkyCoPilotBar: React.FC<SparkyCoPilotBarProps> = React.memo(
  ({
    appSlug,
    appTitle,
    visualTheme,
    mcpLive = false,
    lastCommand = null,
    hintText = null,
    nudgeLabel = '✦ Nudge Me',
    talkLabel = 'Hold Right Cmd to Talk',
    busy = false,
    isListening = false,
    onNudge,
    onStartTalk,
    onStopTalk,
    onReadAloud,
    secondaryAction,
  }) => {
    const vt = resolveVisualTheme(visualTheme);
    const p = PALETTES[vt];
    const hint = (hintText ?? lastCommand?.spokenHint ?? '').trim();
    const displayTag = lastCommand?.displayTag?.trim() || '';
    const hasTalk = Boolean(onStartTalk || onStopTalk);

    const waveform = useMemo(
      () => (
        <span aria-hidden="true" style={{ display: 'inline-flex', alignItems: 'center', gap: 2, height: 18, flex: '1 1 auto', minWidth: 60, overflow: 'hidden' }}>
          {WAVE_BARS.map((h, i) => (
            <span
              key={i}
              className={isListening ? 'sparky-copilot-wave-live' : undefined}
              style={{
                width: 2,
                height: `${Math.round(h * (isListening ? 100 : 55))}%`,
                borderRadius: 1,
                background: i < WAVE_BARS.length / 2 ? p.waveA : p.waveB,
                opacity: isListening ? 1 : 0.7,
                transition: 'height 160ms ease',
                flex: '0 0 auto',
              }}
            />
          ))}
        </span>
      ),
      [isListening, p.waveA, p.waveB]
    );

    const pillBase: React.CSSProperties = {
      display: 'inline-flex',
      alignItems: 'center',
      gap: 6,
      borderRadius: 999,
      fontWeight: 600,
      fontSize: 'max(var(--xplore-label-min, 11px), 12px)',
      lineHeight: 1.2,
      whiteSpace: 'nowrap',
      cursor: 'pointer',
    };

    const tone = secondaryAction ? p.tones[secondaryAction.tone ?? 'emerald'] : null;

    return (
      <section
        className={`sparky-copilot-bar sparky-copilot-${vt}`}
        data-testid="sparky-copilot-bar"
        data-app-slug={appSlug}
        data-mcp-live={mcpLive ? 'true' : 'false'}
        aria-label={`Sparky Co-Pilot for ${appTitle}`}
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          padding: '10px 12px',
          background: p.surface,
          color: p.text,
          border: `${p.borderWidth}px solid ${p.border}`,
          borderRadius: p.radius,
          boxShadow: p.shadow,
          fontFamily: p.fontFamily,
          fontSize: 'var(--xplore-type-body, 13.5px)',
          contain: 'layout paint',
        }}
      >
        {/* Header row: [mcp: ...] tag + status indicator */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          {displayTag ? (
            <code
              data-testid="sparky-copilot-mcp-tag"
              title={displayTag}
              style={{
                fontFamily: MONO,
                fontSize: 12,
                color: p.tagText,
                background: p.tagSurface,
                border: `${p.borderWidth}px solid ${p.tagBorder}`,
                borderRadius: 6,
                padding: '2px 7px',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                minWidth: 0,
                maxWidth: '62%',
              }}
            >
              {displayTag}
            </code>
          ) : (
            <span style={{ fontSize: 12, color: p.muted, fontWeight: 600 }}>{appTitle}</span>
          )}
          <span style={{ flex: '1 1 auto' }} />
          <span
            data-testid="sparky-copilot-status"
            style={{
              ...pillBase,
              cursor: 'default',
              padding: '2px 8px',
              fontSize: 11.5,
              color: mcpLive ? p.live : p.offline,
              background: mcpLive ? p.liveSurface : p.offlineSurface,
            }}
          >
            <Sparkles size={12} aria-hidden="true" />
            {mcpLive ? 'Sparky MCP · Live' : 'Offline Tutor'}
          </span>
        </div>

        {/* Socratic hint */}
        <div
          role="status"
          aria-live="polite"
          data-testid="sparky-copilot-hint"
          style={{
            background: p.hintSurface,
            border: `${p.borderWidth}px solid ${p.hintBorder}`,
            borderRadius: Math.max(6, p.radius - 4),
            padding: '7px 10px',
            minHeight: 20,
            lineHeight: 1.4,
            color: hint ? p.text : p.muted,
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {busy ? 'Sparky is thinking…' : hint || 'Stuck? Tap Nudge Me and Sparky will ask a helpful question.'}
        </div>

        {/* Action row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            data-testid="sparky-copilot-nudge"
            disabled={busy}
            onPointerDown={preventFocusSteal}
            onMouseEnter={() => uiSfx.hoverPop()}
            onClick={() => {
              uiSfx.clickThunk();
              onNudge();
            }}
            style={{
              ...pillBase,
              padding: '6px 12px',
              color: p.nudgeText,
              background: p.nudgeSurface,
              border: `${p.borderWidth}px solid ${p.nudgeBorder}`,
              opacity: busy ? 0.6 : 1,
              cursor: busy ? 'progress' : 'pointer',
            }}
          >
            {nudgeLabel}
          </button>

          {hasTalk ? (
            <button
              type="button"
              data-testid="sparky-copilot-talk"
              aria-pressed={isListening}
              onPointerDown={(e) => {
                e.preventDefault();
                onStartTalk?.();
              }}
              onPointerUp={(e) => {
                e.preventDefault();
                onStopTalk?.();
              }}
              onPointerLeave={() => {
                if (isListening) onStopTalk?.();
              }}
              onKeyDown={(e) => {
                if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
                  e.preventDefault();
                  onStartTalk?.();
                }
              }}
              onKeyUp={(e) => {
                if (e.key === ' ' || e.key === 'Enter') {
                  e.preventDefault();
                  onStopTalk?.();
                }
              }}
              style={{
                ...pillBase,
                flex: '1 1 180px',
                minWidth: 0,
                padding: '6px 12px',
                color: p.talkText,
                background: p.talkSurface,
                border: `${p.borderWidth}px solid ${isListening ? p.live : p.talkBorder}`,
                touchAction: 'none',
              }}
            >
              <Mic size={14} aria-hidden="true" />
              <span style={{ flex: '0 0 auto' }}>{isListening ? 'Listening…' : talkLabel}</span>
              {waveform}
            </button>
          ) : (
            <span
              aria-hidden="true"
              style={{ ...pillBase, cursor: 'default', flex: '1 1 160px', padding: '6px 12px', color: p.muted, background: p.talkSurface, border: `${p.borderWidth}px solid ${p.talkBorder}` }}
            >
              <Mic size={14} />
              <span>{talkLabel}</span>
              {waveform}
            </span>
          )}

          {onReadAloud ? (
            <button
              type="button"
              data-testid="sparky-copilot-read-aloud"
              aria-label="Read the hint aloud"
              onPointerDown={preventFocusSteal}
              onClick={() => {
                uiSfx.clickThunk();
                onReadAloud();
              }}
              style={{
                ...pillBase,
                padding: '6px 9px',
                color: p.text,
                background: p.hintSurface,
                border: `${p.borderWidth}px solid ${p.hintBorder}`,
              }}
            >
              <Volume2 size={14} aria-hidden="true" />
            </button>
          ) : null}

          {secondaryAction && tone ? (
            <button
              type="button"
              data-testid="sparky-copilot-secondary"
              disabled={secondaryAction.disabled}
              onPointerDown={preventFocusSteal}
              onClick={() => {
                if (secondaryAction.disabled) return;
                uiSfx.clickThunk();
                secondaryAction.onClick();
              }}
              style={{
                ...pillBase,
                borderRadius: Math.max(8, p.radius - 2),
                padding: '7px 14px',
                color: tone.fg,
                background: tone.bg,
                border: `${p.borderWidth}px solid ${tone.border}`,
                boxShadow: vt === 'toybox' ? '2px 2px 0 #1f2937' : 'none',
                opacity: secondaryAction.disabled ? 0.55 : 1,
                cursor: secondaryAction.disabled ? 'not-allowed' : 'pointer',
                marginLeft: 'auto',
              }}
            >
              {secondaryAction.label}
            </button>
          ) : null}
        </div>
      </section>
    );
  }
);

SparkyCoPilotBar.displayName = 'SparkyCoPilotBar';
