import React, { useMemo, useRef, useState } from 'react';
import type { GatewayTileId } from '@xploreos/shared';
import { ArrowRight, Check, Mic, Search, Sparkles, X } from 'lucide-react';
import {
  getJumpSuggestions,
  parseGatewayCommand,
  type CommandContext,
  type ParsedCommandAction,
} from '../utils/command-parser';

interface CommandPillProps {
  inputRef: React.RefObject<HTMLInputElement>;
  context: CommandContext;
  connected: boolean;
  onApplyAction: (action: ParsedCommandAction) => Promise<void>;
  onNavigate: (tileId: GatewayTileId, tab?: string, openGrokbotAuth?: boolean) => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results?: ArrayLike<ArrayLike<{ transcript?: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

type SpeechCtor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  const ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return typeof ctor === 'function' ? (ctor as SpeechCtor) : null;
}

export const CommandPill: React.FC<CommandPillProps> = ({
  inputRef,
  context,
  connected,
  onApplyAction,
  onNavigate,
}) => {
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [applying, setApplying] = useState(false);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const speechSupported = useMemo(() => getSpeechRecognitionCtor() !== null, []);
  const parsed = useMemo(() => parseGatewayCommand(query, context), [query, context]);
  const suggestions = useMemo(
    () => (parsed?.kind === 'mutation' ? [] : getJumpSuggestions(query)),
    [parsed, query]
  );

  const reset = () => {
    setQuery('');
    setFocused(false);
    inputRef.current?.blur();
  };

  const handleApply = async () => {
    if (!parsed) return;
    if (parsed.kind === 'navigate') {
      onNavigate(parsed.tileId, parsed.tab, parsed.openGrokbotAuth);
      reset();
      return;
    }
    setApplying(true);
    try {
      await onApplyAction(parsed.action);
      reset();
    } finally {
      setApplying(false);
    }
  };

  const handleMicToggle = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    try {
      const rec = new Ctor();
      rec.lang = 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setQuery(transcript);
          setFocused(true);
          inputRef.current?.focus();
        }
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const showOverlay = focused && query.trim().length > 0 && (parsed !== null || suggestions.length > 0);

  return (
    <div className="gw-command-dock" aria-label="Command and quick jump bar">
      <div className="gw-command-inner">
        {showOverlay && parsed?.kind === 'mutation' && (
          <div className="gw-diff-card" data-testid="command-diff-card" role="region" aria-live="polite">
            <div className="gw-diff-head">
              <span className="gw-diff-title">{parsed.title}</span>
              <span className="pill-badge pill-slate">
                <Sparkles size={11} /> Review Diff
              </span>
            </div>

            <div className="gw-diff-row">
              <span className="gw-diff-field">{parsed.diff.field}:</span>
              <span className="gw-diff-before">{parsed.diff.before}</span>
              <ArrowRight size={13} className="muted-icon" />
              <span className="gw-diff-after">{parsed.diff.after}</span>
            </div>

            <div className="gw-diff-actions">
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={reset}
                disabled={applying}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-emerald btn-xs"
                data-testid="command-apply-btn"
                disabled={!connected || applying}
                onClick={() => void handleApply()}
              >
                <Check size={13} />
                {applying ? 'Applying…' : 'Apply'}
              </button>
            </div>
          </div>
        )}

        {showOverlay && parsed?.kind === 'navigate' && (
          <div className="gw-suggestions-card" data-testid="command-nav-card">
            <button
              type="button"
              className="gw-suggestion-item"
              onClick={() => void handleApply()}
            >
              <div>
                <div className="gw-suggestion-label">{parsed.title}</div>
                <div className="gw-suggestion-sub">{parsed.subtitle}</div>
              </div>
              <ArrowRight size={15} className="muted-icon" />
            </button>
          </div>
        )}

        {showOverlay && parsed === null && suggestions.length > 0 && (
          <div className="gw-suggestions-card" data-testid="command-suggestions">
            {suggestions.map((item) => (
              <button
                key={item.id}
                type="button"
                className="gw-suggestion-item"
                onMouseDown={(ev) => ev.preventDefault()}
                onClick={() => {
                  onNavigate(item.tileId, item.tab, item.openGrokbotAuth);
                  reset();
                }}
              >
                <div>
                  <div className="gw-suggestion-label">{item.label}</div>
                  <div className="gw-suggestion-sub">{item.subtitle}</div>
                </div>
                <ArrowRight size={14} className="muted-icon" />
              </button>
            ))}
          </div>
        )}

        <form
          className="gw-command-bar"
          onSubmit={(ev) => {
            ev.preventDefault();
            if (parsed) {
              void handleApply();
              return;
            }
            if (suggestions[0]) {
              onNavigate(
                suggestions[0].tileId,
                suggestions[0].tab,
                suggestions[0].openGrokbotAuth
              );
              reset();
            }
          }}
        >
          <Search size={16} className="muted-icon" />
          <input
            ref={inputRef}
            id="gw-command-input"
            name="gatewayCommand"
            type="text"
            className="gw-command-input"
            data-testid="command-pill-input"
            aria-label="Ask or command XploreOS"
            placeholder="Ask or command XploreOS..."
            value={query}
            onFocus={() => setFocused(true)}
            onBlur={() => {
              window.setTimeout(() => setFocused(false), 160);
            }}
            onChange={(ev) => {
              setQuery(ev.target.value);
              setFocused(true);
            }}
            onKeyDown={(ev) => {
              if (ev.key === 'Escape') {
                reset();
              }
            }}
          />

          {query && (
            <button
              type="button"
              className="gw-command-action-btn"
              aria-label="Clear command"
              onClick={() => setQuery('')}
            >
              <X size={15} />
            </button>
          )}

          {speechSupported && (
            <button
              type="button"
              className={`gw-command-action-btn ${listening ? 'listening' : ''}`}
              aria-label={listening ? 'Stop voice command' : 'Voice command'}
              title="Voice command"
              onClick={handleMicToggle}
            >
              <Mic size={15} />
            </button>
          )}

          <span className="gw-kbd" aria-hidden="true">
            ⌘K
          </span>
        </form>
      </div>
    </div>
  );
};
