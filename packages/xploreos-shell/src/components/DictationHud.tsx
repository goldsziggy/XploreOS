import React, { useState, useSyncExternalStore } from 'react';
import type { DictationState } from '@xploreos/shared';
import { AlertCircle, AlertTriangle, Check, Copy, Mic, Sparkles, X } from 'lucide-react';

const BAR_WEIGHTS = [0.42, 0.72, 1.0, 0.84, 0.58, 0.92, 0.66, 0.45];

let liveDictationLevel: number | null = null;
const levelListeners = new Set<() => void>();

export function publishDictationLevel(level: number | null): void {
  const normalized = typeof level === 'number' && Number.isFinite(level) ? level : null;
  if (liveDictationLevel === normalized) return;
  liveDictationLevel = normalized;
  levelListeners.forEach((cb) => cb());
}

function subscribeDictationLevel(cb: () => void): () => void {
  levelListeners.add(cb);
  return () => {
    levelListeners.delete(cb);
  };
}

function getDictationLevelSnapshot(): number | null {
  return liveDictationLevel;
}

export interface DictationHudProps {
  dictation: DictationState;
  /** Dynamic companion display name (defaults to "Compass"). */
  aiDisplayName?: string;
  /** Non-null when speech was recognized with no open/focused editable input (empty desktop fallback). */
  uninsertedTranscript?: string | null;
  onInsertUninsertedToCompass?: (text: string) => void;
  /** @deprecated Use onInsertUninsertedToCompass. */
  onInsertUninsertedToSparky?: (text: string) => void;
  onDismissUninserted?: () => void;
}

export const DictationHud: React.FC<DictationHudProps> = React.memo(({
  dictation,
  aiDisplayName = 'Compass',
  uninsertedTranscript = null,
  onInsertUninsertedToCompass,
  onInsertUninsertedToSparky,
  onDismissUninserted,
}) => {
  const externalLevel = useSyncExternalStore(
    subscribeDictationLevel,
    getDictationLevelSnapshot,
    () => null
  );
  const [copied, setCopied] = useState(false);
  const handleInsertToCompass = onInsertUninsertedToCompass ?? onInsertUninsertedToSparky;
  const companionName = aiDisplayName.trim() || 'Compass';

  const hasFallbackTranscript = Boolean(uninsertedTranscript?.trim()) && dictation.status === 'idle';
  if (dictation.status === 'idle' && !hasFallbackTranscript) return null;

  const isListening = dictation.status === 'listening';
  const isTranscribing = dictation.status === 'transcribing';
  const isError = dictation.status === 'error';
  const isInjected = dictation.status === 'injected';
  const isSilentWarning = (isListening && Boolean(dictation.silentWarning)) || (isError && Boolean(dictation.silentWarning));

  // True live mic-level meter — zero fake floor when audio is silent
  const effectiveLevel = externalLevel ?? dictation.level;
  const rawLevel = Math.max(0, Math.min(1, Number.isFinite(effectiveLevel) ? effectiveLevel : 0));

  const heardText = (
    (isInjected ? dictation.lastTranscript : null) ||
    uninsertedTranscript ||
    ''
  ).trim();

  const statusText = isListening
    ? isSilentWarning
      ? 'Mic silent — check volume'
      : dictation.partialText?.trim() || 'Listening...'
    : isTranscribing
      ? 'Transcribing...'
      : isError
        ? dictation.error || (isSilentWarning ? 'Mic silent — check volume' : 'Dictation unavailable')
        : heardText
          ? `\u2713 Heard: ${heardText}`
          : '\u2713 Heard';

  const statusClass = isError && !isSilentWarning
    ? 'is-error'
    : isSilentWarning
      ? 'is-warning'
      : isInjected || hasFallbackTranscript
        ? 'is-injected'
        : isTranscribing
          ? 'is-transcribing'
          : 'is-listening';

  const showFallbackActions = Boolean(uninsertedTranscript?.trim()) && (isInjected || hasFallbackTranscript);

  const handleCopy = () => {
    const txt = uninsertedTranscript?.trim();
    if (!txt) return;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(txt).catch(() => {});
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };

  return (
    <div
      data-testid="dictation-waveform-hud"
      data-mcp-callout="voice-right-cmd"
      data-dictation-status={dictation.status}
      data-silent-warning={isSilentWarning ? 'true' : 'false'}
      className={`xploreos-dictation-hud ${statusClass}${showFallbackActions ? ' has-actions' : ''}`}
      role="status"
      aria-live="polite"
      tabIndex={-1}
    >
      {/* True Live Mic-Level Meter / Status Icon */}
      <div
        aria-hidden="true"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 3,
          height: 22,
          flexShrink: 0,
        }}
      >
        {isSilentWarning ? (
          <AlertTriangle size={18} color="var(--xplore-semantic-warn)" />
        ) : isError ? (
          <AlertCircle size={18} color="var(--xplore-semantic-stop)" />
        ) : isInjected || hasFallbackTranscript ? (
          <Check size={18} color="var(--xplore-semantic-ok)" />
        ) : (
          BAR_WEIGHTS.map((weight, idx) => {
            const scale = isListening
              ? rawLevel <= 0.01
                ? 0.12
                : Math.max(0.16, Math.min(1, rawLevel * weight + 0.08))
              : isTranscribing
                ? 0.34 + (idx % 3) * 0.16
                : 0.16;
            return (
              <span
                key={idx}
                style={{
                  width: 3,
                  height: 20,
                  borderRadius: 999,
                  background: isTranscribing
                    ? 'var(--xplore-semantic-warn)'
                    : idx < 4
                      ? 'var(--xplore-accent-cyan)'
                      : 'var(--xplore-semantic-ok)',
                  opacity: isListening && rawLevel <= 0.01 ? 0.45 : 1,
                  transform: `scaleY(${scale.toFixed(2)})`,
                  transition: 'transform 85ms ease, opacity 120ms ease',
                }}
              />
            );
          })
        )}
      </div>

      <span
        data-testid="dictation-hud-text"
        style={{
          fontSize: 13.5,
          fontWeight: 600,
          color: isSilentWarning
            ? 'var(--xplore-semantic-warn)'
            : isError
              ? 'var(--xplore-semantic-stop)'
              : 'var(--xplore-text-primary)',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {statusText}
      </span>

      {showFallbackActions ? (
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            data-testid="dictation-hud-copy-btn"
            onPointerDown={(e) => e.preventDefault()}
            onClick={handleCopy}
            className="xploreos-pill-btn"
            style={{ padding: '3px 8px', fontSize: 11.5 }}
            title="Copy transcript"
          >
            <Copy size={11} />
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          {handleInsertToCompass && (
            <button
              type="button"
              data-testid="dictation-hud-insert-btn"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => handleInsertToCompass(uninsertedTranscript!)}
              className="xploreos-pill-btn xploreos-pill-green"
              style={{ padding: '3px 8px', fontSize: 11.5 }}
              title={`Open in Ask ${companionName}`}
            >
              <Sparkles size={11} />
              <span>Insert</span>
            </button>
          )}
          {onDismissUninserted && (
            <button
              type="button"
              aria-label="Dismiss transcript"
              onPointerDown={(e) => e.preventDefault()}
              onClick={onDismissUninserted}
              style={{
                border: 'none',
                background: 'transparent',
                color: 'var(--xplore-text-muted)',
                cursor: 'pointer',
                display: 'grid',
                placeItems: 'center',
                padding: 2,
              }}
            >
              <X size={13} />
            </button>
          )}
        </div>
      ) : (
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            padding: '2px 7px',
            borderRadius: 6,
            background: 'var(--xplore-surface-tile)',
            border: '1px solid var(--xplore-border-hairline)',
            fontSize: 11,
            fontWeight: 600,
            color: 'var(--xplore-text-muted)',
            flexShrink: 0,
          }}
        >
          <Mic size={11} />
          {dictation.hotkey === 'right_cmd'
            ? 'Right ⌘'
            : dictation.hotkey === 'right_alt'
              ? 'Right ⌥'
              : dictation.hotkey === 'f13'
                ? 'F13'
                : 'Voice'}
        </span>
      )}
    </div>
  );
});

DictationHud.displayName = 'DictationHud';
