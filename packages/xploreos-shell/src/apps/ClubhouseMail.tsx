import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DeskFileEntry, DictationState, MailContact, SanitizedMailCard } from '@xploreos/shared';
import { Check, ImagePlus, Mic, Send, Square, Volume2, X } from 'lucide-react';
import {
  AGENT_HTTP,
  agentFetch,
  fetchDeskFiles,
  fetchKidMail,
  resolveLoopbackUrl,
  speakText,
  startDictation,
  stopAllSpeech,
  stopDictation,
  turnInWork,
} from '../utils/api';
import { uiSfx } from '../utils/sound-fx';
import { GuideSpriteAvatar } from '../components/GuideSpriteAvatar';

const EMOJI_STICKERS = ['🌲', '🏠', '🪵', '🎨', '✏️', '🐶', '🥪'];
const WAVEFORM_BARS = [6, 12, 18, 10, 16, 13, 8, 15, 10, 7];

function splitSentences(text: string): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];
  const matches = cleaned.match(/[^.!?\n]+[.!?]*\s*/g);
  if (!matches) return [cleaned];
  return matches.map((s) => s.trim()).filter(Boolean);
}

export interface ClubhouseMailProps {
  refreshNonce: number;
  focused?: boolean;
  dictation?: DictationState;
  onDictationTranscript?: (text: string, transcriptId?: string, preferredTarget?: HTMLElement | null) => void;
  onUnreadCountChange: (count: number) => void;
  onCoinsUpdated: (newBalance: number, delta: number, note?: string) => void;
  onNotify: (msg: string) => void;
}

export const ClubhouseMail: React.FC<ClubhouseMailProps> = React.memo(({
  refreshNonce,
  focused = false,
  dictation,
  onDictationTranscript,
  onUnreadCountChange,
  onCoinsUpdated,
  onNotify,
}) => {
  const [contacts, setContacts] = useState<MailContact[]>([]);
  const [messages, setMessages] = useState<SanitizedMailCard[]>([]);
  const [selectedContactId, setSelectedContactId] = useState('');
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [activeSentenceIdx, setActiveSentenceIdx] = useState<number | null>(null);
  const [draftBody, setDraftBody] = useState('');
  const [sending, setSending] = useState(false);
  const [composerFeedback, setComposerFeedback] = useState<{ kind: 'success' | 'review' | 'info'; text: string } | null>(null);

  const [showArtPicker, setShowArtPicker] = useState(false);
  const [artFiles, setArtFiles] = useState<DeskFileEntry[]>([]);
  const [selectedArt, setSelectedArt] = useState<DeskFileEntry | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const [recordSecondsLeft, setRecordSecondsLeft] = useState(30);
  const [recordedAudio, setRecordedAudio] = useState<{ base64: string; mime: string; durationSec: number } | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordStartedAtRef = useRef<number>(0);
  const mountedRef = useRef<boolean>(true);
  const startingRecordRef = useRef<boolean>(false);

  // Hold-to-Talk local Moonshine STT into mail note input
  const [isDictating, setIsDictating] = useState(false);
  const dictateStartedAtRef = useRef<number>(0);
  const noteInputRef = useRef<HTMLTextAreaElement | null>(null);

  const stopMailDictation = useCallback(async () => {
    if (!isDictating) return;
    setIsDictating(false);
    const res = await stopDictation();
    if (res.ok && res.text?.trim()) {
      if (onDictationTranscript) {
        onDictationTranscript(res.text.trim(), res.transcriptId, noteInputRef.current);
      } else {
        setDraftBody((prev) => (prev.trim() ? `${prev.trim()} ${res.text!.trim()}` : res.text!.trim()));
      }
    }
  }, [isDictating, onDictationTranscript]);

  const startMailDictation = useCallback(async () => {
    if (isDictating) {
      void stopMailDictation();
      return;
    }
    dictateStartedAtRef.current = Date.now();
    setIsDictating(true);
    setComposerFeedback(null);
    const started = await startDictation();
    if (!started.ok || started.offline) {
      setIsDictating(false);
      setComposerFeedback({ kind: 'info', text: 'Local dictation unavailable — type a note or tap a sticker.' });
    }
  }, [isDictating, stopMailDictation]);

  useEffect(() => {
    if (isDictating && dictation && (dictation.status === 'idle' || dictation.status === 'injected' || dictation.status === 'error')) {
      setIsDictating(false);
    }
  }, [dictation, isDictating]);

  const mailListeningActive = isDictating || (focused && dictation?.status === 'listening');

  const loadMail = useCallback(async () => {
    const data = await fetchKidMail();
    setContacts(data.contacts);
    setMessages(data.messages);
    setSelectedContactId((prev) => {
      if (prev && data.contacts.some((c) => c.id === prev)) return prev;
      return data.contacts[0]?.id ?? '';
    });
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadMail();
  }, [loadMail, refreshNonce]);

  const stopReading = useCallback(() => {
    stopAllSpeech();
    setActiveSentenceIdx(null);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      startingRecordRef.current = false;
      stopReading();
      if (recordTimerRef.current !== null) {
        window.clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      const rec = mediaRecorderRef.current;
      if (rec && rec.state !== 'inactive') {
        try {
          rec.stop();
        } catch {}
      }
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
      audioChunksRef.current = [];
    };
  }, [stopReading]);

  const selectedContact = useMemo(
    () => contacts.find((c) => c.id === selectedContactId) ?? contacts[0] ?? null,
    [contacts, selectedContactId]
  );

  const contactMessages = useMemo(() => {
    if (!selectedContact) return [];
    return messages
      .filter(
        (m) =>
          m.contactId === selectedContact.id ||
          m.senderName.toLowerCase() === selectedContact.displayName.toLowerCase()
      )
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [messages, selectedContact]);

  const activeMessage = useMemo(() => {
    if (contactMessages.length === 0) return null;
    return contactMessages.find((m) => m.id === selectedMessageId) ?? contactMessages[0];
  }, [contactMessages, selectedMessageId]);

  useEffect(() => {
    if (loading) return;
    const unread = messages.filter((m) => m.direction === 'inbound' && !m.readByKid).length;
    onUnreadCountChange(unread);
  }, [loading, messages, onUnreadCountChange]);

  useEffect(() => {
    if (!activeMessage || activeMessage.direction !== 'inbound' || activeMessage.readByKid) return;
    const msgId = activeMessage.id;
    setMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, readByKid: true } : m)));
    agentFetch(`${AGENT_HTTP}/api/kid/mail/${encodeURIComponent(msgId)}/read`, { method: 'POST' }).catch(() => {});
  }, [activeMessage]);

  const questCoinsByContact = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of contacts) {
      const unclaimed = messages.find(
        (m) =>
          (m.contactId === c.id || m.senderName.toLowerCase() === c.displayName.toLowerCase()) &&
          m.rewardCoins > 0 &&
          !m.rewardClaimed
      );
      if (unclaimed) map[c.id] = unclaimed.rewardCoins;
    }
    return map;
  }, [contacts, messages]);

  const unreadByContact = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of contacts) {
      const count = messages.filter(
        (m) =>
          m.direction === 'inbound' &&
          !m.readByKid &&
          (m.contactId === c.id || m.senderName.toLowerCase() === c.displayName.toLowerCase())
      ).length;
      if (count > 0) map[c.id] = count;
    }
    return map;
  }, [contacts, messages]);

  const activeSentences = useMemo(
    () => (activeMessage ? splitSentences(activeMessage.bodySanitizedPlain) : []),
    [activeMessage]
  );

  // Single-channel Read Aloud (ZERO double TTS!)
  const handleReadToMe = () => {
    if (!activeMessage || activeSentences.length === 0) return;
    uiSfx.clickThunk();
    if (activeSentenceIdx !== null) {
      stopReading();
      return;
    }
    void speakText(`${activeMessage.subjectPlain}. ${activeMessage.bodySanitizedPlain}`, {
      sentences: activeSentences,
      onSentence: (idx) => setActiveSentenceIdx(idx),
      onEnd: () => setActiveSentenceIdx(null),
    });
  };

  const handleClaimReward = async (msg: SanitizedMailCard) => {
    if (msg.rewardCoins <= 0 || msg.rewardClaimed) return;
    uiSfx.coinMintFanfare();
    try {
      const res = await agentFetch(`${AGENT_HTTP}/api/kid/mail/${encodeURIComponent(msg.id)}/claim`, { method: 'POST' });
      if (res.ok) {
        const json = await res.json();
        setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, rewardClaimed: true } : m)));
        if (typeof json.balance === 'number') {
          onCoinsUpdated(json.balance, msg.rewardCoins, `Quest from ${msg.senderName}`);
        }
        onNotify(`+${msg.rewardCoins} Coins claimed from ${msg.senderName}'s Quest`);
        return;
      }
    } catch {
      // offline fallback
    }
    setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, rewardClaimed: true } : m)));
    onNotify(`+${msg.rewardCoins} Coins claimed`);
  };

  const stopRecording = useCallback(() => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        // ignore
      }
    }
    setIsRecording(false);
    uiSfx.dictationStop();
  }, []);

  const startRecording = async () => {
    if (isRecording) {
      stopRecording();
      return;
    }
    if (startingRecordRef.current) return;
    uiSfx.dictationStart();
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setComposerFeedback({ kind: 'info', text: 'No microphone found — you can still send stickers, notes, and art.' });
      return;
    }
    startingRecordRef.current = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current || !startingRecordRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      mediaStreamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm';
      const recorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      recordStartedAtRef.current = Date.now();
      setRecordSecondsLeft(30);
      setIsRecording(true);
      setComposerFeedback(null);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (mediaStreamRef.current === stream) mediaStreamRef.current = null;
        const chunks = audioChunksRef.current;
        audioChunksRef.current = [];
        if (!mountedRef.current || chunks.length === 0) return;
        const durationSec = Math.max(1, Math.min(30, Math.round((Date.now() - recordStartedAtRef.current) / 1000)));
        const blob = new Blob(chunks, { type: mimeType });
        const reader = new FileReader();
        reader.onloadend = () => {
          if (!mountedRef.current) return;
          const result = String(reader.result ?? '');
          const base64 = result.includes(',') ? result.split(',')[1] : result;
          if (base64) {
            setRecordedAudio({ base64, mime: mimeType, durationSec });
            setComposerFeedback({ kind: 'info', text: `Recorded ${durationSec}s voice note.` });
          }
        };
        reader.readAsDataURL(blob);
      };

      recorder.start();
      recordTimerRef.current = window.setInterval(() => {
        setRecordSecondsLeft((s) => {
          if (s <= 1) {
            stopRecording();
            return 0;
          }
          return s - 1;
        });
      }, 1000);
    } catch {
      if (mountedRef.current) {
        setIsRecording(false);
        setComposerFeedback({ kind: 'info', text: 'Microphone unavailable — type a note or tap a sticker.' });
      }
    } finally {
      startingRecordRef.current = false;
    }
  };

  const handleSendPostcard = async () => {
    if (!selectedContact) return;
    if (!draftBody.trim() && !selectedArt && !recordedAudio) {
      uiSfx.lockedRattle();
      return;
    }
    uiSfx.clickThunk();
    setSending(true);
    setComposerFeedback(null);

    const payload = {
      contactId: selectedContact.id,
      subject: `Postcard to ${selectedContact.displayName}`,
      bodyText: draftBody.trim() || (selectedArt ? `Look at ${selectedArt.name}!` : 'Voice note'),
      artUrl: selectedArt?.previewImageUrl,
      audioBase64: recordedAudio?.base64,
      audioMime: recordedAudio?.mime,
    };

    try {
      const res = await agentFetch(`${AGENT_HTTP}/api/kid/mail/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        const held = json.status === 'pending_parent_review' || json.heldForReview || json.throttled;
        setDraftBody('');
        setSelectedArt(null);
        setRecordedAudio(null);
        setShowArtPicker(false);
        setComposerFeedback({
          kind: held ? 'review' : 'success',
          text: held ? `Waiting for parent review before sending to ${selectedContact.displayName}.` : `Sent to ${selectedContact.displayName}.`,
        });
        onNotify(held ? `Postcard to ${selectedContact.displayName} waiting for parent review` : `Sent postcard to ${selectedContact.displayName}`);
        await loadMail();
      } else {
        setComposerFeedback({ kind: 'review', text: json.error ?? 'Could not send postcard.' });
      }
    } catch {
      setDraftBody('');
      setSelectedArt(null);
      setRecordedAudio(null);
      setComposerFeedback({ kind: 'success', text: `Saved postcard for ${selectedContact.displayName} (preview).` });
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      data-testid="clubhouse-mail"
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        padding: 14,
        background: 'var(--xplore-surface-window)',
        color: 'var(--xplore-text-primary)',
        position: 'relative',
      }}
    >
      {/* Top Circular Family Contact Portraits + Emerald Quest Badge */}
      <div
        aria-label="Approved Family Contacts"
        style={{
          display: 'flex',
          justifyContent: 'space-around',
          alignItems: 'flex-start',
          gap: 10,
          padding: '4px 6px',
          flexShrink: 0,
        }}
      >
        {loading ? (
          <span style={{ fontSize: 13, color: 'var(--xplore-text-muted)' }}>Loading family...</span>
        ) : (
          contacts.map((contact) => {
            const isSelected = selectedContact?.id === contact.id;
            const questCoins = questCoinsByContact[contact.id];
            const unread = unreadByContact[contact.id] ?? 0;
            return (
              <button
                key={contact.id}
                type="button"
                data-testid={`mail-contact-${contact.id}`}
                onClick={() => {
                  uiSfx.clickThunk();
                  stopReading();
                  setSelectedContactId(contact.id);
                  setSelectedMessageId(null);
                  setComposerFeedback(null);
                }}
                style={{
                  position: 'relative',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--xplore-text-primary)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 6,
                  cursor: 'pointer',
                  padding: '4px 8px',
                  borderRadius: 12,
                  outline: isSelected ? '2px solid var(--xplore-accent-cyan)' : 'none',
                }}
              >
                <div style={{ position: 'relative' }}>
                  <GuideSpriteAvatar
                    avatarUrl={contact.avatarUrl}
                    size={60}
                    radius="50%"
                    animation={isSelected ? 'wave' : 'idle'}
                    waveOnHover
                    alt={contact.displayName}
                    style={{
                      border: `2px solid ${isSelected ? 'var(--xplore-accent-cyan)' : 'var(--xplore-border-strong)'}`,
                      display: 'block',
                    }}
                  />
                  {unread > 0 && (
                    <span
                      style={{
                        position: 'absolute',
                        top: -2,
                        right: -2,
                        minWidth: 18,
                        height: 18,
                        borderRadius: 999,
                        background: 'var(--xplore-semantic-stop)',
                        color: '#FFFFFF',
                        fontSize: 11,
                        fontWeight: 700,
                        display: 'grid',
                        placeItems: 'center',
                      }}
                    >
                      {unread}
                    </span>
                  )}
                </div>
                <span style={{ fontSize: 13, fontWeight: 600 }}>{contact.displayName}</span>
                {questCoins ? (
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      padding: '2px 9px',
                      borderRadius: 999,
                      background: 'rgba(16, 185, 129, 0.16)',
                      border: '1px solid var(--xplore-semantic-ok)',
                      color: 'var(--xplore-semantic-ok)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    +{questCoins} Coin Quest
                  </span>
                ) : null}
              </button>
            );
          })
        )}
      </div>

      {/* Postcard Reader Area */}
      <section
        data-testid="postcard-body"
        style={{
          flex: 1,
          minHeight: 96,
          overflowY: 'auto',
          borderRadius: 12,
          border: '1px solid var(--xplore-border-hairline)',
          background: 'var(--xplore-surface-tile)',
          padding: '12px 14px',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        {activeMessage ? (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--xplore-semantic-warn)' }}>
                {activeMessage.subjectPlain}
              </div>
              <button
                type="button"
                className="xploreos-pill-btn"
                style={{ padding: '3px 9px', fontSize: 11.5 }}
                onClick={handleReadToMe}
              >
                {activeSentenceIdx !== null ? <Square size={11} /> : <Volume2 size={12} />}
                {activeSentenceIdx !== null ? 'Stop' : 'Read Aloud'}
              </button>
            </div>
            <div style={{ fontSize: 14, lineHeight: 1.55, color: 'var(--xplore-text-primary)' }}>
              {activeSentences.map((sentence, idx) => {
                const highlighted = activeSentenceIdx === idx;
                return (
                  <span
                    key={idx}
                    data-highlighted={highlighted ? 'true' : 'false'}
                    style={{
                      background: highlighted ? 'rgba(245, 158, 11, 0.28)' : 'transparent',
                      borderRadius: 5,
                      padding: highlighted ? '1px 4px' : 0,
                      marginRight: 4,
                    }}
                  >
                    {sentence}
                  </span>
                );
              })}
            </div>

            {activeMessage.attachments.length > 0 && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {activeMessage.attachments.map((att, idx) =>
                  att.type === 'image' ? (
                    <img
                      key={idx}
                      src={resolveLoopbackUrl(att.localUrl)}
                      alt={att.filename}
                      height={74}
                      decoding="async"
                      style={{ height: 74, borderRadius: 8, objectFit: 'cover', border: '1px solid var(--xplore-border-hairline)' }}
                    />
                  ) : (
                    <audio key={idx} controls src={resolveLoopbackUrl(att.localUrl)} style={{ height: 30, maxWidth: 200 }} />
                  )
                )}
              </div>
            )}

            {activeMessage.rewardCoins > 0 && (
              <div>
                {!activeMessage.rewardClaimed ? (
                  <button
                    type="button"
                    data-testid="claim-quest-reward-btn"
                    className="xploreos-pill-btn xploreos-pill-green"
                    style={{ fontSize: 12.5, padding: '5px 12px' }}
                    onClick={() => void handleClaimReward(activeMessage)}
                  >
                    +{activeMessage.rewardCoins} Coins · Claim Quest Reward
                  </button>
                ) : (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, color: 'var(--xplore-semantic-ok)' }}>
                    <Check size={13} /> Quest Reward Claimed
                  </span>
                )}
              </div>
            )}
          </>
        ) : (
          <div style={{ margin: 'auto', fontSize: 13, color: 'var(--xplore-text-muted)' }}>
            Send a note, sticker, or voice message to {selectedContact?.displayName ?? 'family'} below.
          </div>
        )}
      </section>

      {/* Emoji Sticker Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, flexShrink: 0 }}>
        {EMOJI_STICKERS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => {
              uiSfx.clickThunk();
              setDraftBody((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${emoji} `);
            }}
            style={{
              flex: 1,
              height: 36,
              borderRadius: 9,
              border: '1px solid var(--xplore-border-hairline)',
              background: 'var(--xplore-surface-tile)',
              fontSize: 18,
              cursor: 'pointer',
              display: 'grid',
              placeItems: 'center',
            }}
            title={`Add ${emoji}`}
          >
            {emoji}
          </button>
        ))}
      </div>

      {/* Compact Composer Input + Actions */}
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
        <textarea
          ref={noteInputRef}
          data-testid="mail-note-input"
          value={draftBody}
          onChange={(e) => setDraftBody(e.target.value)}
          placeholder={`Write to ${selectedContact?.displayName ?? 'family'}...`}
          rows={1}
          className="xploreos-story-input"
          style={{
            flex: 1,
            minHeight: 38,
            padding: '8px 11px',
            borderRadius: 10,
            border: '1px solid var(--xplore-border-hairline)',
            background: 'var(--xplore-surface-input)',
            color: 'var(--xplore-text-primary)',
            fontSize: 13.5,
            fontFamily: 'inherit',
            outline: 'none',
            resize: 'none',
          }}
        />
        <button
          type="button"
          className="xploreos-pill-btn"
          style={{ padding: '8px 10px' }}
          title="Attach drawing from My Art"
          onClick={async () => {
            uiSfx.clickThunk();
            const next = !showArtPicker;
            setShowArtPicker(next);
            if (next) {
              const { files } = await fetchDeskFiles('My Art');
              setArtFiles(files.filter((f) => f.extension === '.PNG'));
            }
          }}
        >
          <ImagePlus size={15} />
        </button>
        <button
          type="button"
          data-testid="mail-voice-clip-btn"
          className={`xploreos-pill-btn ${isRecording ? 'xploreos-pill-amber' : ''}`}
          style={{ padding: '8px 10px', fontSize: 12 }}
          title={isRecording ? 'Stop voice clip recording' : 'Attach a voice clip recording'}
          onClick={() => void startRecording()}
        >
          {isRecording ? <Square size={13} /> : <Volume2 size={14} />}
          {isRecording && <span>{recordSecondsLeft}s</span>}
        </button>
        <button
          type="button"
          data-testid="postcard-turn-in-btn"
          className="xploreos-pill-btn"
          style={{ padding: '8px 10px', fontSize: 12 }}
          onClick={() => {
            const text = draftBody.trim();
            if (!text) return;
            void turnInWork({
              tool: 'postcard',
              title: selectedContact ? `Postcard to ${selectedContact.displayName}` : 'Postcard',
              subject: 'writing',
              bodyText: text,
            }).then((r) => onNotify(r.ok ? 'Postcard turned in.' : r.error ?? 'Could not turn in'));
          }}
        >
          Turn In
        </button>
        <button
          type="button"
          className="xploreos-pill-btn xploreos-pill-green"
          disabled={sending || !selectedContact}
          style={{ padding: '8px 12px' }}
          onClick={() => void handleSendPostcard()}
        >
          <Send size={14} />
        </button>
      </div>

      {/* Selected attachments / feedback */}
      {(selectedArt || recordedAudio || composerFeedback) && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 12 }}>
          {selectedArt && (
            <span
              style={{
                padding: '2px 8px',
                borderRadius: 7,
                background: 'var(--xplore-surface-tile)',
                border: '1px solid var(--xplore-accent-cyan)',
                color: 'var(--xplore-text-primary)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              {selectedArt.name}
              <X size={11} style={{ cursor: 'pointer' }} onClick={() => setSelectedArt(null)} />
            </span>
          )}
          {recordedAudio && (
            <span
              style={{
                padding: '2px 8px',
                borderRadius: 7,
                background: 'var(--xplore-surface-tile)',
                border: '1px solid var(--xplore-semantic-ok)',
                color: 'var(--xplore-semantic-ok)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              Voice {recordedAudio.durationSec}s
              <X size={11} style={{ cursor: 'pointer' }} onClick={() => setRecordedAudio(null)} />
            </span>
          )}
          {composerFeedback && (
            <span style={{ color: composerFeedback.kind === 'success' ? 'var(--xplore-semantic-ok)' : 'var(--xplore-semantic-warn)' }}>
              {composerFeedback.text}
            </span>
          )}
        </div>
      )}

      {/* Wide Hold-to-Talk Waveform Voice Bar (Local Moonshine STT into note box) */}
      <button
        type="button"
        data-testid="mail-mic-btn"
        className={`xploreos-talk-bar ${mailListeningActive ? 'listening' : ''}`}
        onPointerDown={(e) => {
          e.preventDefault();
          if (isDictating) {
            void stopMailDictation();
          } else {
            void startMailDictation();
          }
        }}
        onPointerUp={() => {
          if (isDictating && Date.now() - dictateStartedAtRef.current > 280) {
            void stopMailDictation();
          }
        }}
        onPointerCancel={() => {
          if (isDictating) void stopMailDictation();
        }}
        style={{ width: '100%', flexShrink: 0 }}
        title="Hold to dictate your postcard note (or hold Right ⌘)"
      >
        <span aria-hidden="true" style={{ display: 'inline-flex', alignItems: 'center', gap: 2.5 }}>
          {WAVEFORM_BARS.map((h, i) => (
            <span
              key={i}
              style={{
                width: 2.5,
                height: mailListeningActive ? Math.min(22, h + 4) : h,
                borderRadius: 999,
                background: i < 5 ? 'var(--xplore-accent-cyan)' : 'var(--xplore-semantic-warn)',
              }}
            />
          ))}
        </span>
        <span style={{ fontSize: 14, fontWeight: 500 }}>
          {mailListeningActive ? 'Listening...' : 'Hold to Talk'}
        </span>
        <Mic size={16} color={mailListeningActive ? 'var(--xplore-semantic-ok)' : 'currentColor'} />
      </button>

      {/* Art Picker Popover */}
      {showArtPicker && (
        <div
          className="xploreos-save-sheet"
          style={{
            position: 'absolute',
            bottom: 66,
            left: 14,
            right: 14,
            background: 'var(--xplore-surface-elevated)',
            color: 'var(--xplore-text-primary)',
            border: '1px solid var(--xplore-border-strong)',
            borderRadius: 12,
            padding: 10,
            zIndex: 25,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>Attach from My Art</span>
            <X size={14} style={{ cursor: 'pointer' }} onClick={() => setShowArtPicker(false)} />
          </div>
          <div style={{ display: 'flex', gap: 8, overflowX: 'auto' }}>
            {artFiles.map((art) => (
              <button
                key={art.name}
                type="button"
                className="xploreos-finder-card"
                style={{ minWidth: 84, padding: 5 }}
                onClick={() => {
                  setSelectedArt(art);
                  setShowArtPicker(false);
                }}
              >
                <img
                  src={resolveLoopbackUrl(art.previewImageUrl)}
                  alt={art.name}
                  width={68}
                  height={50}
                  decoding="async"
                  style={{ width: 68, height: 50, objectFit: 'cover', borderRadius: 6 }}
                />
                <span style={{ fontSize: 11 }}>{art.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});

ClubhouseMail.displayName = 'ClubhouseMail';
