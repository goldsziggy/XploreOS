import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DeskFileEntry, MailContact, SanitizedMailCard } from '@xploreos/shared';
import {
  AGENT_HTTP,
  agentFetch,
  fetchDeskFiles,
  fetchKidMail,
  postTts,
  resolveLoopbackUrl,
  stopBrowserTts,
  turnInWork,
} from '../utils/api';
import { uiSfx } from '../utils/sound-fx';

const EMOJI_STICKERS = ['🌟', '❤️', '🦕', '🚀', '🎨', '🎉', '🍪', '🌈'];

function splitSentences(text: string): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];
  const matches = cleaned.match(/[^.!?\n]+[.!?]*\s*/g);
  if (!matches) return [cleaned];
  return matches.map((s) => s.trim()).filter(Boolean);
}

export interface ClubhouseMailProps {
  refreshNonce: number;
  onUnreadCountChange: (count: number) => void;
  onCoinsUpdated: (newBalance: number, delta: number, note?: string) => void;
  onNotify: (msg: string) => void;
}

export const ClubhouseMail: React.FC<ClubhouseMailProps> = ({
  refreshNonce,
  onUnreadCountChange,
  onCoinsUpdated,
  onNotify,
}) => {
  const [contacts, setContacts] = useState<MailContact[]>([]);
  const [messages, setMessages] = useState<SanitizedMailCard[]>([]);
  const [selectedContactId, setSelectedContactId] = useState<string>('');
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [isOffline, setIsOffline] = useState<boolean>(false);

  // Sentence-highlighted Read Aloud state
  const [activeSentenceIdx, setActiveSentenceIdx] = useState<number | null>(null);
  const readAbortRef = useRef<{ cancelled: boolean; timer: number | null }>({ cancelled: false, timer: null });

  // Composer state
  const [draftBody, setDraftBody] = useState<string>('');
  const [sending, setSending] = useState<boolean>(false);
  const [composerFeedback, setComposerFeedback] = useState<{ kind: 'success' | 'review' | 'info'; text: string } | null>(
    null
  );

  // Add Art picker popover
  const [showArtPicker, setShowArtPicker] = useState<boolean>(false);
  const [artFiles, setArtFiles] = useState<DeskFileEntry[]>([]);
  const [selectedArt, setSelectedArt] = useState<DeskFileEntry | null>(null);

  // 30-second Hold-to-Talk Voice Recorder
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordSecondsLeft, setRecordSecondsLeft] = useState<number>(30);
  const [recordedAudio, setRecordedAudio] = useState<{ base64: string; mime: string; durationSec: number } | null>(
    null
  );
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordStartedAtRef = useRef<number>(0);

  const loadMail = useCallback(async () => {
    const data = await fetchKidMail();
    setContacts(data.contacts);
    setMessages(data.messages);
    setIsOffline(Boolean(data.offline));
    setSelectedContactId((prev) => {
      if (prev && data.contacts.some((c) => c.id === prev)) return prev;
      return data.contacts[0]?.id ?? '';
    });
    setLoading(false);
  }, []);

  useEffect(() => {
    loadMail();
  }, [loadMail, refreshNonce]);

  const stopReading = useCallback(() => {
    readAbortRef.current.cancelled = true;
    if (readAbortRef.current.timer !== null) {
      window.clearTimeout(readAbortRef.current.timer);
      readAbortRef.current.timer = null;
    }
    stopBrowserTts();
    setActiveSentenceIdx(null);
  }, []);

  useEffect(() => {
    return () => {
      stopReading();
      if (recordTimerRef.current !== null) window.clearInterval(recordTimerRef.current);
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [stopReading]);

  const displayContacts = useMemo(() => {
    const knownIds = new Set(contacts.map((c) => c.id));
    const knownNames = new Set(contacts.map((c) => c.displayName.toLowerCase()));
    const hasUnmatched = messages.some(
      (m) => !(m.contactId && knownIds.has(m.contactId)) && !knownNames.has(m.senderName.toLowerCase())
    );
    if (!hasUnmatched) return contacts;
    const virtualCard: MailContact = {
      id: '__clubhouse_extra__',
      displayName: 'Clubhouse',
      emailAddress: 'family@xploreos.local',
      avatarUrl: '/assets/icon-clubhouse-mail.png',
      alwaysReviewInbound: false,
      alwaysReviewOutbound: false,
      maxOutboundPerHour: 3,
    };
    return [...contacts, virtualCard];
  }, [contacts, messages]);

  const selectedContact = useMemo(
    () => displayContacts.find((c) => c.id === selectedContactId) ?? displayContacts[0] ?? null,
    [displayContacts, selectedContactId]
  );

  const isVirtualInbox = selectedContact?.id === '__clubhouse_extra__';

  const contactMessages = useMemo(() => {
    if (!selectedContact) return [];
    if (selectedContact.id === '__clubhouse_extra__') {
      const knownIds = new Set(contacts.map((c) => c.id));
      const knownNames = new Set(contacts.map((c) => c.displayName.toLowerCase()));
      return messages
        .filter((m) => !(m.contactId && knownIds.has(m.contactId)) && !knownNames.has(m.senderName.toLowerCase()))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    return messages
      .filter(
        (m) =>
          m.contactId === selectedContact.id ||
          m.senderName.toLowerCase() === selectedContact.displayName.toLowerCase()
      )
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [messages, selectedContact, contacts]);

  const activeMessage = useMemo(() => {
    if (contactMessages.length === 0) return null;
    const match = contactMessages.find((m) => m.id === selectedMessageId);
    return match ?? contactMessages[0];
  }, [contactMessages, selectedMessageId]);

  // Keep Dock unread badge synced cleanly outside any setState updater
  useEffect(() => {
    if (loading) return;
    const unread = messages.filter((m) => m.direction === 'inbound' && !m.readByKid).length;
    onUnreadCountChange(unread);
  }, [messages, loading, onUnreadCountChange]);

  // Mark active unread inbound postcard read automatically
  useEffect(() => {
    if (!activeMessage || activeMessage.direction !== 'inbound' || activeMessage.readByKid) return;
    const msgId = activeMessage.id;
    setMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, readByKid: true } : m)));
    agentFetch(`${AGENT_HTTP}/api/kid/mail/${encodeURIComponent(msgId)}/read`, { method: 'POST' }).catch(() => {});
  }, [activeMessage]);

  const unreadByContact = useMemo(() => {
    const map: Record<string, number> = {};
    const knownIds = new Set(contacts.map((c) => c.id));
    const nameToId = new Map(contacts.map((c) => [c.displayName.toLowerCase(), c.id]));
    for (const m of messages) {
      if (m.direction === 'inbound' && !m.readByKid) {
        const matchedId =
          m.contactId && knownIds.has(m.contactId)
            ? m.contactId
            : (nameToId.get(m.senderName.toLowerCase()) ?? '__clubhouse_extra__');
        map[matchedId] = (map[matchedId] ?? 0) + 1;
      }
    }
    return map;
  }, [messages, contacts]);

  const activeSentences = useMemo(
    () => (activeMessage ? splitSentences(activeMessage.bodySanitizedPlain) : []),
    [activeMessage]
  );

  const handleReadToMe = () => {
    if (!activeMessage || activeSentences.length === 0) return;
    uiSfx.clickThunk();
    if (activeSentenceIdx !== null) {
      stopReading();
      return;
    }

    const fullText = `${activeMessage.subjectPlain}. ${activeMessage.bodySanitizedPlain}`;
    postTts(fullText);

    const token = { cancelled: false, timer: null as number | null };
    readAbortRef.current = token;

    const speakIndex = (idx: number) => {
      if (token.cancelled || idx >= activeSentences.length) {
        setActiveSentenceIdx(null);
        return;
      }
      setActiveSentenceIdx(idx);
      const sentence = activeSentences[idx];
      const estimatedMs = Math.max(1400, Math.min(5500, sentence.split(/\s+/).length * 380));

      let advanced = false;
      const advance = () => {
        if (advanced || token.cancelled) return;
        advanced = true;
        if (token.timer !== null) {
          window.clearTimeout(token.timer);
          token.timer = null;
        }
        speakIndex(idx + 1);
      };

      // Safety timer ensures sentence-by-sentence highlight advances even in headless Chromium without speech voices
      token.timer = window.setTimeout(advance, estimatedMs + 600);

      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
          const utt = new SpeechSynthesisUtterance(sentence);
          utt.rate = 0.92;
          utt.pitch = 1.08;
          utt.onend = () => {
            window.setTimeout(advance, 180);
          };
          utt.onerror = () => {
            window.setTimeout(advance, Math.min(estimatedMs, 1500));
          };
          window.speechSynthesis.speak(utt);
        } catch {
          // fallback timer handles progression
        }
      }
    };

    speakIndex(0);
  };

  const handleClaimReward = async (msg: SanitizedMailCard) => {
    if (msg.rewardCoins <= 0 || msg.rewardClaimed) return;
    uiSfx.coinMintFanfare();
    try {
      const res = await agentFetch(`${AGENT_HTTP}/api/kid/mail/${encodeURIComponent(msg.id)}/claim`, {
        method: 'POST',
      });
      if (res.ok) {
        const json = await res.json();
        setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, rewardClaimed: true } : m)));
        if (typeof json.balance === 'number') {
          onCoinsUpdated(json.balance, msg.rewardCoins, `Quest reward from ${msg.senderName}!`);
        }
        onNotify(`🪙 +${msg.rewardCoins} Magic Coins claimed from ${msg.senderName}'s Quest!`);
        return;
      }
    } catch {
      // offline fallback
    }
    setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, rewardClaimed: true } : m)));
    onNotify(`🪙 +${msg.rewardCoins} Magic Coins claimed!`);
  };

  const openArtPicker = async () => {
    uiSfx.clickThunk();
    const next = !showArtPicker;
    setShowArtPicker(next);
    if (next) {
      const { files } = await fetchDeskFiles('My Art');
      setArtFiles(files.filter((f) => f.extension === '.PNG'));
    }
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
  }, []);

  const startRecording = async () => {
    if (isRecording) {
      stopRecording();
      return;
    }
    uiSfx.clickThunk();
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setComposerFeedback({
        kind: 'info',
        text: '🎤 Microphone not available on this computer — you can still send stickers & art!',
      });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/ogg;codecs=opus')
          ? 'audio/ogg;codecs=opus'
          : 'audio/webm';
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
        mediaStreamRef.current = null;
        const durationSec = Math.max(1, Math.min(30, Math.round((Date.now() - recordStartedAtRef.current) / 1000)));
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = String(reader.result ?? '');
          const base64 = result.includes(',') ? result.split(',')[1] : result;
          if (base64) {
            setRecordedAudio({ base64, mime: mimeType, durationSec });
            setComposerFeedback({
              kind: 'info',
              text: `🎙️ Recorded ${durationSec}s voice note! Tap SEND POSTCARD when ready.`,
            });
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
      setIsRecording(false);
      setComposerFeedback({
        kind: 'info',
        text: '🎤 No microphone found — you can still send words, emoji stickers, and drawings!',
      });
    }
  };

  const handleSendPostcard = async () => {
    if (!selectedContact) return;
    if (!draftBody.trim() && !selectedArt && !recordedAudio) {
      uiSfx.lockedRattle();
      setComposerFeedback({
        kind: 'info',
        text: '✏️ Write a message, tap a sticker, or attach art before sending!',
      });
      return;
    }
    uiSfx.clickThunk();
    setSending(true);
    setComposerFeedback(null);

    const payload = {
      contactId: selectedContact.id,
      subject: `Postcard to ${selectedContact.displayName}`,
      bodyText: draftBody.trim() || (selectedArt ? `Look at my drawing ${selectedArt.name}!` : 'Voice postcard!'),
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
        if (held) {
          setComposerFeedback({
            kind: 'review',
            text: `🛡️ Postcard held for Parent review! ${json.reason ?? `Mom or Dad can approve your postcard to ${selectedContact.displayName}!`}`,
          });
          onNotify(`🛡️ Postcard to ${selectedContact.displayName} is waiting for Parent approval!`);
        } else {
          uiSfx.coinMintFanfare();
          setComposerFeedback({
            kind: 'success',
            text: `📮 Postcard flying off to ${selectedContact.displayName}!`,
          });
          onNotify(`📮 Sent postcard to ${selectedContact.displayName}!`);
        }
        await loadMail();
      } else {
        setComposerFeedback({
          kind: 'review',
          text: json.error ?? 'Could not send postcard right now — ask a Parent to check Clubhouse Mail.',
        });
      }
    } catch {
      // Offline preview fallback
      const localCard: SanitizedMailCard = {
        id: `local-${Date.now()}`,
        direction: 'outbound',
        status: 'sent',
        contactId: selectedContact.id,
        senderName: 'Me',
        avatarUrl: selectedContact.avatarUrl,
        subjectPlain: payload.subject,
        bodySanitizedPlain: payload.bodyText,
        attachments: selectedArt?.previewImageUrl
          ? [{ type: 'image', filename: selectedArt.name, localUrl: selectedArt.previewImageUrl }]
          : [],
        rewardCoins: 0,
        rewardClaimed: false,
        readByKid: true,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [localCard, ...prev]);
      setDraftBody('');
      setSelectedArt(null);
      setRecordedAudio(null);
      setComposerFeedback({
        kind: 'success',
        text: `📮 Saved offline postcard for ${selectedContact.displayName}!`,
      });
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
        gap: 10,
        padding: 12,
        background: 'linear-gradient(180deg, #FBF2DC 0%, #F4E2BA 100%)',
        color: '#4A2B0B',
        border: '3px dashed #CFA04B',
        borderRadius: 14,
        boxSizing: 'border-box',
      }}
    >
      {/* Top Ribbon */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div
          style={{
            margin: '0 auto',
            padding: '4px 24px',
            borderRadius: 999,
            background: 'linear-gradient(180deg, #FFF7DF 0%, #F0CB74 100%)',
            border: '3px solid #C8963E',
            fontWeight: 900,
            fontSize: 'var(--xplore-type-label)',
            letterSpacing: 1,
            color: '#5A3410',
            boxShadow: '0 4px 10px rgba(74, 43, 11, 0.16)',
          }}
        >
          ✉️ CLUBHOUSE MAIL
        </div>
        {isOffline && (
          <span style={{ fontSize: 'var(--xplore-type-label)', fontWeight: 800, color: '#8A5D20' }}>Offline preview</span>
        )}
      </div>

      {/* Main Two-Column Clubhouse Layout */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 12 }}>
        {/* Left Column: Gold-Framed Portrait Cards (ZERO free-text To: field!) */}
        <aside
          aria-label="Approved Family Contacts"
          style={{
            width: 196,
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            overflowY: 'auto',
            padding: '2px 4px',
          }}
        >
          {loading ? (
            <div style={{ fontWeight: 800, fontSize: 'var(--xplore-type-label)', color: '#7D511B' }}>Loading family...</div>
          ) : (
            displayContacts.map((contact) => {
              const isSelected = selectedContact?.id === contact.id;
              const unread = unreadByContact[contact.id] ?? 0;
              return (
                <button
                  key={contact.id}
                  data-testid={`mail-contact-${contact.id}`}
                  className={`xploreos-contact-card ${isSelected ? 'selected' : ''}`}
                  onMouseEnter={() => uiSfx.hoverPop()}
                  onClick={() => {
                    uiSfx.clickThunk();
                    stopReading();
                    setSelectedContactId(contact.id);
                    setSelectedMessageId(null);
                    setComposerFeedback(null);
                  }}
                >
                  <img
                    src={resolveLoopbackUrl(contact.avatarUrl)}
                    alt={contact.displayName}
                    style={{
                      width: 50,
                      height: 50,
                      borderRadius: '50%',
                      objectFit: 'cover',
                      border: '3px solid #D5A243',
                      background: '#FFFDF7',
                      flexShrink: 0,
                    }}
                  />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontWeight: 900,
                        fontSize: 'var(--xplore-type-label)',
                        color: '#4A2B0B',
                        letterSpacing: 0.4,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {contact.displayName.toUpperCase()}
                    </div>
                    <div style={{ fontSize: 'var(--xplore-type-label)', fontWeight: 800, color: '#8A5D20' }}>Family VIP ⭐</div>
                  </div>
                  {unread > 0 && (
                    <span
                      style={{
                        position: 'absolute',
                        top: -6,
                        right: -6,
                        minWidth: 22,
                        height: 22,
                        padding: '0 5px',
                        borderRadius: 999,
                        background: '#EF4444',
                        color: '#fff',
                        border: '2px solid #FFFDF6',
                        fontSize: 'var(--xplore-type-label)',
                        fontWeight: 900,
                        display: 'grid',
                        placeItems: 'center',
                      }}
                    >
                      {unread}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </aside>

        {/* Right Panel: Postcard Reader + Multimodal Postcard Composer */}
        <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {/* Top: Postcard Reader */}
          <section
            style={{
              flex: 1,
              minHeight: 165,
              background: '#FFFDF6',
              border: '3px dashed #C8963E',
              borderRadius: 16,
              padding: '12px 14px',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              overflowY: 'auto',
              position: 'relative',
            }}
          >
            {/* Decorative Owl Stamp matching Mock 05 */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                top: 10,
                right: 12,
                width: 44,
                height: 52,
                background: '#EEF6FF',
                border: '2px dashed #93B5D9',
                borderRadius: 6,
                display: 'grid',
                placeItems: 'center',
                fontSize: 24,
                pointerEvents: 'none',
              }}
            >
              🦉
            </div>

            {/* Postcard thread selector pills when contact has >1 message */}
            {contactMessages.length > 1 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', paddingRight: 52 }}>
                {contactMessages.map((m, idx) => {
                  const isCurrent = activeMessage?.id === m.id;
                  return (
                    <button
                      key={m.id}
                      className="xploreos-menu-item"
                      onMouseEnter={() => uiSfx.hoverPop()}
                      onClick={() => {
                        uiSfx.clickThunk();
                        stopReading();
                        setSelectedMessageId(m.id);
                      }}
                      style={{
                        fontSize: 'var(--xplore-type-label)',
                        padding: '3px 9px',
                        border: isCurrent ? '2px solid #C8963E' : '1px solid #DFC285',
                        background: isCurrent ? '#FFE8A3' : '#FAF2DC',
                      }}
                    >
                      {m.direction === 'outbound' ? '📤 ' : !m.readByKid ? '🔴 ' : '💌 '}
                      {m.subjectPlain || `Postcard #${contactMessages.length - idx}`}
                      {m.rewardCoins > 0 && !m.rewardClaimed ? ` (+${m.rewardCoins}🪙)` : ''}
                    </button>
                  );
                })}
              </div>
            )}

            {activeMessage ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingRight: 52 }}>
                  <img
                    src={resolveLoopbackUrl(activeMessage.avatarUrl || selectedContact?.avatarUrl)}
                    alt={activeMessage.senderName}
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: '50%',
                      objectFit: 'cover',
                      border: '2px solid #C8963E',
                    }}
                  />
                  <div>
                    <div style={{ fontWeight: 900, fontSize: 'var(--xplore-type-label)', color: '#5A3410' }}>
                      {activeMessage.direction === 'outbound'
                        ? `SENT TO: ${(selectedContact?.displayName ?? activeMessage.senderName).toUpperCase()}`
                        : `FROM: ${activeMessage.senderName.toUpperCase()}`}
                    </div>
                    <div style={{ fontWeight: 800, fontSize: 'var(--xplore-type-label)', color: '#8A5D20' }}>
                      {activeMessage.subjectPlain}
                    </div>
                  </div>
                </div>

                {/* Body split into sentences with warm yellow #FEF08A highlight while reading */}
                <div
                  data-testid="postcard-body"
                  style={{
                    display: 'flex',
                    gap: 14,
                    alignItems: 'flex-start',
                    flexWrap: 'wrap',
                  }}
                >
                  <div
                    style={{
                      flex: 1,
                      minWidth: 200,
                      fontSize: 'var(--xplore-type-label)',
                      lineHeight: 1.6,
                      fontWeight: 700,
                      color: '#341E09',
                    }}
                  >
                    {activeSentences.map((sentence, idx) => {
                      const highlighted = activeSentenceIdx === idx;
                      return (
                        <span
                          key={idx}
                          data-highlighted={highlighted ? 'true' : 'false'}
                          style={{
                            background: highlighted ? '#FEF08A' : 'transparent',
                            borderRadius: 6,
                            padding: highlighted ? '2px 5px' : '0 2px',
                            marginRight: 4,
                            transition: 'background 160ms ease',
                          }}
                        >
                          {sentence}
                        </span>
                      );
                    })}
                  </div>

                  {/* Inline CDR .webp images & .ogg audio attachments */}
                  {activeMessage.attachments.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 210 }}>
                      {activeMessage.attachments.map((att, idx) =>
                        att.type === 'image' ? (
                          <div
                            key={idx}
                            style={{
                              background: '#FFFFFF',
                              border: '2px solid #D5B87A',
                              borderRadius: 10,
                              padding: 6,
                              boxShadow: '0 4px 10px rgba(59, 36, 12, 0.16)',
                              transform: 'rotate(1.5deg)',
                            }}
                          >
                            <img
                              src={resolveLoopbackUrl(att.localUrl)}
                              alt={att.filename}
                              style={{ width: 148, maxHeight: 112, objectFit: 'cover', borderRadius: 6, display: 'block' }}
                            />
                            <div style={{ fontSize: 'var(--xplore-type-label)', fontWeight: 900, color: '#6E4615', marginTop: 4 }}>
                              📎 {att.filename}
                            </div>
                          </div>
                        ) : (
                          <div
                            key={idx}
                            style={{
                              background: '#FEF7DF',
                              border: '2px solid #C8963E',
                              borderRadius: 12,
                              padding: '6px 8px',
                            }}
                          >
                            <div style={{ fontSize: 'var(--xplore-type-label)', fontWeight: 900, marginBottom: 4 }}>
                              🎙️ Voice Note ({att.filename})
                            </div>
                            <audio controls src={resolveLoopbackUrl(att.localUrl)} style={{ width: 185, height: 32 }} />
                          </div>
                        )
                      )}
                    </div>
                  )}
                </div>

                {/* Quest Reward Bounty Row */}
                {activeMessage.rewardCoins > 0 && (
                  <div style={{ marginTop: 4 }}>
                    {!activeMessage.rewardClaimed ? (
                      <button
                        data-testid="claim-quest-reward-btn"
                        className="xploreos-pill-btn xploreos-quest-glow"
                        onMouseEnter={() => uiSfx.hoverPop()}
                        onClick={() => handleClaimReward(activeMessage)}
                        style={{
                          background: 'linear-gradient(180deg, #FFE878 0%, #F2B22C 100%)',
                          borderColor: '#B5740A',
                          color: '#4A2604',
                          fontSize: 'var(--xplore-type-label)',
                          padding: '7px 16px',
                        }}
                      >
                        🪙 +{activeMessage.rewardCoins} Coins — Claim Quest Reward!
                      </button>
                    ) : (
                      <span
                        style={{
                          display: 'inline-block',
                          background: '#DCFCE7',
                          border: '2px solid #22C55E',
                          color: '#166534',
                          borderRadius: 999,
                          padding: '3px 12px',
                          fontSize: 'var(--xplore-type-label)',
                          fontWeight: 900,
                        }}
                      >
                        ✅ +{activeMessage.rewardCoins} Quest Coins Claimed!
                      </span>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div style={{ margin: 'auto', textAlign: 'center', color: '#7D511B' }}>
                <div style={{ fontSize: 34 }}>💌</div>
                <div style={{ fontWeight: 900, fontSize: 'var(--xplore-type-label)' }}>
                  No postcards from {selectedContact?.displayName ?? 'family'} yet!
                </div>
                <div style={{ fontSize: 'var(--xplore-type-label)' }}>Send them a fun postcard below!</div>
              </div>
            )}
          </section>

          {/* Bottom: Multimodal Postcard Composer */}
          <section
            style={{
              background: '#FDF7E7',
              border: '3px solid #D1A451',
              borderRadius: 16,
              padding: '10px 12px',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              position: 'relative',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ fontWeight: 900, fontSize: 'var(--xplore-type-label)', color: '#6E4615' }}>
                ✉️ REPLY TO {(selectedContact?.displayName ?? 'FAMILY').toUpperCase()}
              </span>
              {/* Giant 1-click emoji sticker bar */}
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {EMOJI_STICKERS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    className="xploreos-menu-item"
                    onMouseEnter={() => uiSfx.hoverPop()}
                    onClick={() => {
                      uiSfx.clickThunk();
                      setDraftBody((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${emoji} `);
                    }}
                    style={{
                      fontSize: 'var(--xplore-type-label)',
                      padding: '2px 6px',
                      background: '#FFFDF7',
                      border: '1px solid #DFC285',
                    }}
                    title={`Add ${emoji} sticker`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              value={draftBody}
              onChange={(e) => setDraftBody(e.target.value)}
              placeholder={`Write a happy postcard to ${selectedContact?.displayName ?? 'Grandma'}...`}
              rows={2}
              className="xploreos-story-input"
              style={{
                width: '100%',
                boxSizing: 'border-box',
                borderRadius: 12,
                border: '2px solid #D5B87A',
                background: '#FFFDF9',
                padding: '8px 12px',
                fontSize: 'var(--xplore-type-label)',
                fontWeight: 700,
                color: '#341E09',
                fontFamily: 'inherit',
                outline: 'none',
                resize: 'none',
              }}
            />

            {/* Attached Art / Voice Note Preview Chips */}
            {(selectedArt || recordedAudio) && (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                {selectedArt && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      background: '#FFF2CC',
                      border: '2px solid #D5A243',
                      borderRadius: 10,
                      padding: '3px 8px',
                      fontSize: 'var(--xplore-type-label)',
                      fontWeight: 800,
                    }}
                  >
                    <img
                      src={resolveLoopbackUrl(selectedArt.previewImageUrl)}
                      alt={selectedArt.name}
                      style={{ width: 24, height: 24, borderRadius: 4, objectFit: 'cover' }}
                    />
                    <span>🎨 {selectedArt.name}</span>
                    <button
                      type="button"
                      onClick={() => setSelectedArt(null)}
                      style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontWeight: 900 }}
                    >
                      ✕
                    </button>
                  </div>
                )}
                {recordedAudio && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      background: '#E0F2FE',
                      border: '2px solid #38BDF8',
                      borderRadius: 10,
                      padding: '3px 8px',
                      fontSize: 'var(--xplore-type-label)',
                      fontWeight: 800,
                    }}
                  >
                    <span>🎙️ Voice Note ({recordedAudio.durationSec}s)</span>
                    <button
                      type="button"
                      onClick={() => setRecordedAudio(null)}
                      style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontWeight: 900 }}
                    >
                      ✕
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Art Picker Popover */}
            {showArtPicker && (
              <div
                style={{
                  position: 'absolute',
                  bottom: 62,
                  left: 12,
                  right: 12,
                  background: '#FFFDF6',
                  border: '3px solid #C8963E',
                  borderRadius: 16,
                  padding: 12,
                  boxShadow: '0 14px 30px rgba(45, 25, 5, 0.3)',
                  zIndex: 25,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <span style={{ fontWeight: 900, fontSize: 'var(--xplore-type-label)' }}>🎨 Pick a Drawing from My Art/</span>
                  <button
                    className="xploreos-menu-item"
                    onClick={() => setShowArtPicker(false)}
                    style={{ fontSize: 'var(--xplore-type-label)' }}
                  >
                    ✕ Close
                  </button>
                </div>
                {artFiles.length === 0 ? (
                  <div style={{ fontSize: 'var(--xplore-type-label)', fontWeight: 700, color: '#7D511B' }}>No drawings in My Art/ yet!</div>
                ) : (
                  <div style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 4 }}>
                    {artFiles.map((art) => (
                      <button
                        key={art.name}
                        className="xploreos-finder-card"
                        onMouseEnter={() => uiSfx.hoverPop()}
                        onClick={() => {
                          uiSfx.clickThunk();
                          setSelectedArt(art);
                          setShowArtPicker(false);
                        }}
                        style={{ minWidth: 96, padding: 6 }}
                      >
                        <img
                          src={resolveLoopbackUrl(art.previewImageUrl)}
                          alt={art.name}
                          style={{ width: 72, height: 56, objectFit: 'cover', borderRadius: 8, border: '2px solid #D5A243' }}
                        />
                        <span style={{ fontSize: 'var(--xplore-type-label)', fontWeight: 900 }}>{art.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Friendly Composer Feedback */}
            {composerFeedback && (
              <div
                style={{
                  fontSize: 'var(--xplore-type-label)',
                  fontWeight: 800,
                  padding: '6px 10px',
                  borderRadius: 10,
                  background:
                    composerFeedback.kind === 'success'
                      ? '#DCFCE7'
                      : composerFeedback.kind === 'review'
                        ? '#FEF3C7'
                        : '#E0F2FE',
                  border:
                    composerFeedback.kind === 'success'
                      ? '2px solid #22C55E'
                      : composerFeedback.kind === 'review'
                        ? '2px solid #F59E0B'
                        : '2px solid #38BDF8',
                  color: '#3B220A',
                }}
              >
                {composerFeedback.text}
              </div>
            )}

            {/* Action Buttons Row matching Mock 05 */}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                className="xploreos-pill-btn xploreos-pill-blue"
                disabled={!activeMessage}
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={handleReadToMe}
              >
                {activeSentenceIdx !== null ? '⏹️ STOP READING' : '🔊 READ TO ME'}
              </button>

              <button
                type="button"
                className="xploreos-pill-btn xploreos-pill-orange"
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={openArtPicker}
              >
                🎨 ADD ART
              </button>

              <button
                type="button"
                className={`xploreos-pill-btn ${isRecording ? 'xploreos-pill-danger' : ''}`}
                onMouseEnter={() => uiSfx.hoverPop()}
                onPointerDown={() => {
                  if (!isRecording) startRecording();
                }}
                onPointerUp={() => {
                  // Stop on release only if user held button down > 450ms; quick tap acts as start/stop toggle!
                  if (isRecording && Date.now() - recordStartedAtRef.current > 450) {
                    stopRecording();
                  }
                }}
                onClick={() => {
                  if (isRecording && Date.now() - recordStartedAtRef.current <= 450) {
                    // Quick tap started recording; next tap stops it
                    return;
                  }
                }}
                title="Hold to record a 30-second voice note (or tap to start/stop)"
              >
                {isRecording ? `⏹️ RECORDING (${recordSecondsLeft}s)` : '🎙️ HOLD TO TALK'}
              </button>

              <button
                type="button"
                data-testid="postcard-turn-in-btn"
                className="xploreos-pill-btn"
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={() => {
                  uiSfx.clickThunk();
                  const text = draftBody.trim();
                  if (!text) {
                    onNotify('Write the postcard, then turn it in.');
                    return;
                  }
                  void turnInWork({
                    tool: 'postcard',
                    title: selectedContact ? `Postcard to ${selectedContact.displayName}` : 'Postcard',
                    subject: 'writing',
                    bodyText: text,
                  }).then((result) => onNotify(result.ok ? '📬 Postcard turned in for a grown-up.' : result.error ?? 'Could not turn that in'));
                }}
              >
                📬 TURN IN
              </button>
              <button
                type="button"
                className="xploreos-pill-btn xploreos-pill-green"
                disabled={sending || !selectedContact || isVirtualInbox}
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={handleSendPostcard}
                style={{ marginLeft: 'auto' }}
                title={isVirtualInbox ? 'Pick Grandma, Dad, or Mom on the left to send a reply' : undefined}
              >
                {sending ? '📮 SENDING...' : '📮 SEND POSTCARD'}
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
