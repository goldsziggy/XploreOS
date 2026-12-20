import React from 'react';
import type { DictationState } from '@xploreos/shared';
import { Mic, AlertCircle, Check } from 'lucide-react';

const BAR_WEIGHTS = [0.42, 0.72, 1.0, 0.84, 0.58, 0.92, 0.66, 0.45];

export const DictationHud: React.FC<{
  dictation: DictationState;
}> = React.memo(({ dictation }) => {
  if (dictation.status === 'idle') return null;

  const isListening = dictation.status === 'listening';
  const isTranscribing = dictation.status === 'transcribing';
  const isError = dictation.status === 'error';
  const isInjected = dictation.status === 'injected';

  const level = Math.max(0.14, Math.min(1, dictation.level || (isListening ? 0.35 : 0.2)));

  const statusText = isListening
    ? dictation.partialText?.trim() || 'Listening...'
    : isTranscribing
      ? 'Transcribing...'
      : isError
        ? dictation.error || 'Dictation unavailable'
        : dictation.lastTranscript?.trim() || 'Inserted';

  return (
    <div
      data-testid="dictation-waveform-hud"
      className="xploreos-dictation-hud"
      role="status"
      aria-live="polite"
      tabIndex={-1}
      style={{
        borderColor: isError
          ? 'rgba(239, 68, 68, 0.55)'
          : isInjected
            ? 'rgba(16, 185, 129, 0.55)'
            : isTranscribing
              ? 'rgba(245, 158, 11, 0.55)'
              : 'rgba(56, 189, 248, 0.55)',
      }}
    >
      {/* Live Waveform Bars */}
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
        {isError ? (
          <AlertCircle size={18} color="#EF4444" />
        ) : isInjected ? (
          <Check size={18} color="#10B981" />
        ) : (
          BAR_WEIGHTS.map((weight, idx) => {
            const scale = isListening
              ? Math.max(0.22, Math.min(1, level * weight + 0.14))
              : isTranscribing
                ? 0.38 + (idx % 3) * 0.16
                : 0.25;
            return (
              <span
                key={idx}
                style={{
                  width: 3,
                  height: 20,
                  borderRadius: 999,
                  background: idx < 4 ? '#38BDF8' : '#F59E0B',
                  transform: `scaleY(${scale.toFixed(2)})`,
                  transition: 'transform 85ms ease',
                }}
              />
            );
          })
        )}
      </div>

      <span
        style={{
          fontSize: 13.5,
          fontWeight: 600,
          color: isError ? '#FCA5A5' : '#F3F4F6',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {statusText}
      </span>

      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          padding: '2px 7px',
          borderRadius: 6,
          background: 'rgba(255, 255, 255, 0.08)',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          fontSize: 11,
          fontWeight: 600,
          color: '#9CA3AF',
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
    </div>
  );
});

DictationHud.displayName = 'DictationHud';
