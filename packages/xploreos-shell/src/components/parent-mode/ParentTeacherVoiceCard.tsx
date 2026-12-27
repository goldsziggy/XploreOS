import React, { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_GROK_VOICE_CONFIG,
  GROK_VOICE_PRESETS,
  getActiveTransport,
  type GrokVoiceConfig,
  type GrokVoiceConfigPatch,
  type GrokVoiceId,
  type GrokVoiceProvider,
} from '@xploreos/shared';
import { Check, KeyRound, Play, Trash2, Volume2 } from 'lucide-react';
import { parentJson } from '../../utils/api';

export interface ParentTeacherVoiceCardProps {
  token: string;
  onStatus: (msg: string) => void;
  onError: (msg: string | null) => void;
}

export const ParentTeacherVoiceCard: React.FC<ParentTeacherVoiceCardProps> = ({
  token,
  onStatus,
  onError,
}) => {
  const [voice, setVoice] = useState<GrokVoiceConfig>({ ...DEFAULT_GROK_VOICE_CONFIG });
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [savedNote, setSavedNote] = useState<string | null>(null);

  const flashSaved = useCallback((msg: string) => {
    setSavedNote(msg);
    onStatus(msg);
  }, [onStatus]);

  useEffect(() => {
    if (!savedNote) return;
    const id = window.setTimeout(() => setSavedNote(null), 4000);
    return () => window.clearTimeout(id);
  }, [savedNote]);

  const loadVoice = useCallback(async () => {
    try {
      const res = await getActiveTransport().request<{ ok?: boolean; voice?: GrokVoiceConfig }>(
        '/api/kid/parent/voice/config',
        { token, headers: token ? { 'x-parent-token': token } : undefined }
      );
      if (res.voice) setVoice(res.voice);
    } catch {
      // Keep safe defaults visible so card is always accessible
    }
  }, [token]);

  useEffect(() => {
    void loadVoice();
  }, [loadVoice]);

  const applyPatch = async (patch: GrokVoiceConfigPatch, confirmMsg: string) => {
    setBusy(true);
    onError(null);
    try {
      const res = await parentJson(token, '/api/kid/parent/voice/config', 'PUT', patch);
      if (!res.ok) {
        onError(res.error ?? 'Could not save Teacher Voice settings.');
        return;
      }
      if (res.json.voice && typeof res.json.voice === 'object') {
        setVoice(res.json.voice as GrokVoiceConfig);
      }
      flashSaved(confirmMsg);
    } finally {
      setBusy(false);
    }
  };

  const handleTestVoice = async () => {
    if (testing) return;
    setTesting(true);
    onError(null);
    try {
      const res = await parentJson(token, '/api/kid/parent/voice/test', 'POST', {
        voiceId: voice.voiceId,
      }, 20_000);
      if (!res.ok) {
        onError(res.error ?? 'Voice test failed.');
        return;
      }
      if (res.json.voice && typeof res.json.voice === 'object') {
        setVoice(res.json.voice as GrokVoiceConfig);
      }
      const audioB64 = typeof res.json.audioBase64 === 'string' ? res.json.audioBase64 : null;
      const liveGrok = Boolean(res.json.liveGrokAudio && audioB64);
      if (liveGrok && audioB64 && typeof Audio !== 'undefined') {
        const ct = typeof res.json.contentType === 'string' ? res.json.contentType : 'audio/mpeg';
        const audio = new Audio(`data:${ct};base64,${audioB64}`);
        void audio.play().catch(() => {});
        flashSaved(`Playing live Grok Voice (${voice.voiceId.toUpperCase()})`);
      } else {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          window.speechSynthesis.cancel();
          window.speechSynthesis.speak(
            new SpeechSynthesisUtterance(
              'Welcome to Compass Classroom! Local offline teacher voice is ready.'
            )
          );
        }
        const reason = typeof res.json.fallbackReason === 'string' ? res.json.fallbackReason : 'Using local device voice.';
        flashSaved(reason);
      }
    } finally {
      setTesting(false);
    }
  };

  const engineLabel =
    voice.activeEngine === 'grok_tts'
      ? `Grok Voice Live (${voice.voiceId.toUpperCase()})`
      : voice.activeEngine === 'offline_piper'
        ? 'Offline Piper TTS'
        : 'Local Device Voice';

  return (
    <div data-testid="pm-teacher-voice-card" className="pm-subcard" style={{ gap: 11 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div className="pm-section-kicker" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Volume2 size={14} color="#38BDF8" />
          Teacher Voice · Grok Voice TTS
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {savedNote && (
            <span
              data-testid="pm-voice-saved-pill"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '2px 8px',
                borderRadius: 999,
                background: 'rgba(16, 185, 129, 0.16)',
                border: '1px solid rgba(16, 185, 129, 0.45)',
                color: '#10B981',
                fontSize: 11.5,
                fontWeight: 700,
              }}
            >
              <Check size={11} /> {savedNote}
            </span>
          )}
          <button
            type="button"
            data-testid="pm-voice-test-btn"
            className="xploreos-pill-btn xploreos-pill-blue"
            style={{ padding: '5px 10px', fontSize: 12 }}
            disabled={testing}
            onClick={() => void handleTestVoice()}
          >
            <Play size={12} />
            <span>{testing ? 'Testing…' : 'Test Voice'}</span>
          </button>
        </div>
      </div>

      <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
        Active engine: <strong style={{ color: 'var(--xplore-text-primary, #F3F4F6)' }}>{engineLabel}</strong> — built-in xAI Grok Voice (<code>/v1/tts</code>) with instant offline fallback.
      </div>

      {/* Persona Selector */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }} role="group" aria-label="Grok voice personas">
        {GROK_VOICE_PRESETS.map((preset) => {
          const active = voice.voiceId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              data-testid={`pm-voice-preset-${preset.id}`}
              className={`xploreos-pill-btn ${active ? 'xploreos-pill-blue' : ''}`}
              style={{ padding: '5px 10px', fontSize: 12 }}
              disabled={busy}
              onClick={() =>
                void applyPatch(
                  { voiceId: preset.id as GrokVoiceId },
                  `Voice set to ${preset.label}`
                )
              }
            >
              {preset.label} · {preset.role}
            </button>
          );
        })}
      </div>

      {/* Provider Mode + Auto-Speak */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {(['auto', 'grok_tts', 'offline_local'] as GrokVoiceProvider[]).map((mode) => (
            <button
              key={mode}
              type="button"
              className={`xploreos-pill-btn ${voice.provider === mode ? 'xploreos-pill-green' : ''}`}
              style={{ padding: '4px 10px', fontSize: 12 }}
              disabled={busy}
              onClick={() => void applyPatch({ provider: mode }, `Voice mode: ${mode}`)}
            >
              {mode === 'auto' ? 'Auto' : mode === 'grok_tts' ? 'Prefer Grok Voice' : 'Offline Only'}
            </button>
          ))}
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={voice.autoSpeakTeacher}
          data-testid="pm-voice-autospeak-btn"
          className={`xploreos-pill-btn ${voice.autoSpeakTeacher ? 'xploreos-pill-green' : ''}`}
          style={{ padding: '4px 10px', fontSize: 12 }}
          disabled={busy}
          onClick={() =>
            void applyPatch(
              { autoSpeakTeacher: !voice.autoSpeakTeacher },
              `Auto-speak ${!voice.autoSpeakTeacher ? 'ON' : 'OFF'}`
            )
          }
        >
          Auto-Speak: {voice.autoSpeakTeacher ? 'ON' : 'OFF'}
        </button>
      </div>

      {/* Server-side xAI API Key */}
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        <KeyRound size={14} color="var(--xplore-text-muted, #9CA3AF)" />
        <input
          type="password"
          className="pm-input"
          data-testid="pm-voice-api-key-input"
          style={{ flex: 1, minWidth: 180, fontSize: 12.5 }}
          value={apiKeyDraft}
          onChange={(e) => setApiKeyDraft(e.target.value)}
          placeholder={
            voice.hasApiKey
              ? 'xAI Grok Voice key saved (enter new key to replace)'
              : 'Optional xAI API key for live Grok Voice TTS…'
          }
        />
        <button
          type="button"
          className="xploreos-pill-btn xploreos-pill-blue"
          data-testid="pm-voice-save-key-btn"
          style={{ padding: '6px 11px', fontSize: 12 }}
          disabled={busy || !apiKeyDraft.trim()}
          onClick={() => {
            const key = apiKeyDraft.trim();
            setApiKeyDraft('');
            void applyPatch({ apiKey: key }, 'Saved xAI Grok Voice key');
          }}
        >
          Save Key
        </button>
        {voice.hasApiKey && (
          <button
            type="button"
            className="xploreos-pill-btn xploreos-pill-danger"
            style={{ padding: '6px 9px', fontSize: 12 }}
            disabled={busy}
            aria-label="Clear saved xAI API key"
            onClick={() => void applyPatch({ clearApiKey: true }, 'Cleared xAI Voice key')}
          >
            <Trash2 size={12} />
          </button>
        )}
      </div>
    </div>
  );
};
