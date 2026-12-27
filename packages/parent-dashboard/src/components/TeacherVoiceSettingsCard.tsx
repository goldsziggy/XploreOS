import React, { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_GROK_VOICE_CONFIG,
  GROK_VOICE_PRESETS,
  type GrokVoiceConfig,
  type GrokVoiceId,
  type GrokVoiceProvider,
} from '@xploreos/shared';
import { Check, KeyRound, Play, Trash2, Volume2 } from 'lucide-react';
import {
  fetchAdminVoiceConfig,
  testAdminGrokVoice,
  updateAdminVoiceConfig,
} from '../api/classroom';
import type { ToastSender } from './PiggyBankCard';

export interface TeacherVoiceSettingsCardProps {
  connected: boolean;
  onToast: ToastSender;
}

export const TeacherVoiceSettingsCard: React.FC<TeacherVoiceSettingsCardProps> = ({
  connected,
  onToast,
}) => {
  const [voice, setVoice] = useState<GrokVoiceConfig>({ ...DEFAULT_GROK_VOICE_CONFIG });
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [savedLabel, setSavedLabel] = useState<string | null>(null);

  useEffect(() => {
    if (!savedLabel) return;
    const id = window.setTimeout(() => setSavedLabel(null), 4000);
    return () => window.clearTimeout(id);
  }, [savedLabel]);

  const loadVoice = useCallback(async () => {
    try {
      const cfg = await fetchAdminVoiceConfig();
      if (cfg) setVoice(cfg);
    } catch {
      // Keep safe defaults visible so Teacher Voice card never disappears
    }
  }, []);

  useEffect(() => {
    void loadVoice();
  }, [loadVoice]);

  const applyPatch = async (patch: Parameters<typeof updateAdminVoiceConfig>[0], toastMsg: string) => {
    setBusy(true);
    try {
      const next = await updateAdminVoiceConfig(patch);
      setVoice(next);
      setSavedLabel('Saved');
      onToast('success', toastMsg);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save voice settings');
    } finally {
      setBusy(false);
    }
  };

  const handleTestVoice = async () => {
    setTesting(true);
    try {
      const res = await testAdminGrokVoice({ voiceId: voice.voiceId });
      setVoice(res.voice);
      if (res.liveGrokAudio && res.audioBase64 && typeof Audio !== 'undefined') {
        const audio = new Audio(`data:${res.contentType ?? 'audio/mpeg'};base64,${res.audioBase64}`);
        void audio.play().catch(() => {});
        setSavedLabel(`Playing ${res.voiceId.toUpperCase()}`);
        onToast('success', `Playing live Grok Voice (${res.voiceId.toUpperCase()}).`);
      } else {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          window.speechSynthesis.cancel();
          window.speechSynthesis.speak(
            new SpeechSynthesisUtterance(
              'Welcome to Compass Classroom! Local offline teacher voice is ready.'
            )
          );
        }
        setSavedLabel('Local Voice Ready');
        onToast('info', res.fallbackReason ?? 'Using local offline teacher voice.');
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Voice test failed');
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
    <section
      className="gw-v09-section"
      aria-label="Compass Classroom Grok Voice"
      data-testid="teacher-voice-settings-card"
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <h2 className="gw-v09-section-label" style={{ margin: 0 }}>TEACHER VOICE · GROK VOICE TTS</h2>
        {savedLabel && (
          <span
            className="pill-badge pill-emerald"
            data-testid="voice-saved-badge"
            style={{ fontSize: '0.68rem', padding: '2px 8px' }}
          >
            <Check size={11} /> {savedLabel}
          </span>
        )}
      </div>
      <div className="gw-v09-card" style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Volume2 size={16} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 13.5 }}>{engineLabel}</div>
              <div style={{ fontSize: 11.5, opacity: 0.72 }}>
                Built-in xAI Grok Voice (/v1/tts) with automatic offline fallback
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-xs btn-secondary"
            data-testid="voice-test-btn"
            disabled={!connected || testing}
            onClick={() => void handleTestVoice()}
          >
            <Play size={12} />
            <span>{testing ? 'Testing…' : 'Test Voice'}</span>
          </button>
        </div>

        {/* Persona Pills */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }} role="group" aria-label="Grok voice personas">
          {GROK_VOICE_PRESETS.map((preset) => {
            const active = voice.voiceId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`voice-preset-${preset.id}`}
                className={`btn btn-xs ${active ? 'btn-primary' : 'btn-ghost'}`}
                disabled={!connected || busy}
                onClick={() =>
                  void applyPatch(
                    { voiceId: preset.id as GrokVoiceId },
                    `Teacher voice switched to ${preset.label} (${preset.role}).`
                  )
                }
              >
                {preset.label} · {preset.role}
              </button>
            );
          })}
        </div>

        {/* Provider Mode & Auto-Speak */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(['auto', 'grok_tts', 'offline_local'] as GrokVoiceProvider[]).map((mode) => (
              <button
                key={mode}
                type="button"
                className={`btn btn-xs ${voice.provider === mode ? 'btn-primary' : 'btn-ghost'}`}
                disabled={!connected || busy}
                onClick={() => void applyPatch({ provider: mode }, `Voice routing set to ${mode}.`)}
              >
                {mode === 'auto' ? 'Auto' : mode === 'grok_tts' ? 'Prefer Grok Voice' : 'Offline Only'}
              </button>
            ))}
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={voice.autoSpeakTeacher}
            className={`btn btn-xs ${voice.autoSpeakTeacher ? 'btn-primary' : 'btn-ghost'}`}
            disabled={!connected || busy}
            onClick={() =>
              void applyPatch(
                { autoSpeakTeacher: !voice.autoSpeakTeacher },
                `Auto-speak teacher beats ${!voice.autoSpeakTeacher ? 'ON' : 'OFF'}.`
              )
            }
          >
            Auto-Speak: {voice.autoSpeakTeacher ? 'ON' : 'OFF'}
          </button>
        </div>

        {/* Server-Side xAI API Key (never exposed to Kid Plane) */}
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <KeyRound size={14} style={{ opacity: 0.7 }} />
          <input
            type="password"
            className="input-field"
            data-testid="voice-api-key-input"
            style={{ flex: 1, minWidth: 160, fontSize: 12.5, padding: '6px 9px' }}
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
            className="btn btn-xs btn-primary"
            data-testid="voice-save-key-btn"
            disabled={!connected || busy || !apiKeyDraft.trim()}
            onClick={() => {
              const key = apiKeyDraft.trim();
              setApiKeyDraft('');
              void applyPatch({ apiKey: key }, 'Saved xAI Grok Voice key securely on daemon.');
            }}
          >
            Save Key
          </button>
          {voice.hasApiKey && (
            <button
              type="button"
              className="btn btn-xs btn-ghost"
              disabled={!connected || busy}
              onClick={() => void applyPatch({ clearApiKey: true }, 'Cleared xAI Grok Voice key.')}
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>
      </div>
    </section>
  );
};
