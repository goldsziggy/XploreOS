import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_VISUAL_THEME,
  type DeskFileEntry,
  type DictationState,
  type GrokbotKidState,
  type GrokbotMessage,
  type VisualTheme,
} from '@xploreos/shared';
import { BookOpen, ImagePlus, Mic, Send, Square, Volume2, X } from 'lucide-react';
import { XploreLogo } from '../components/XploreLogo';
import {
  FALLBACK_GROKBOT_STATE,
  fetchDeskFiles,
  fetchGrokbotState,
  interruptGrokbotRun,
  resolveLoopbackUrl,
  sendGrokbotMessage,
  speakText,
  startDictation,
  stopAllSpeech,
  stopDictation,
} from '../utils/api';
import { uiSfx } from '../utils/sound-fx';

function splitSentences(text: string): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];
  const matches = cleaned.match(/[^.!?\n]+[.!?]*\s*/g);
  if (!matches) return [cleaned];
  return matches.map((s) => s.trim()).filter(Boolean);
}

function deriveStoryTitle(text: string, displayName: string): string {
  const lower = text.toLowerCase();
  if (lower.includes('dino') || lower.includes('t-rex') || lower.includes('fossil')) return 'THE DINO ADVENTURE';
  if (lower.includes('space') || lower.includes('moon') || lower.includes('planet')) return 'THE STAR VOYAGE';
  if (lower.includes('leaf') || lower.includes('leaves') || lower.includes('autumn') || lower.includes('tree')) {
    return 'THE AUTUMN FOREST';
  }
  if (lower.includes('ocean') || lower.includes('whale')) return 'THE OCEAN DISCOVERY';
  return `${displayName.toUpperCase()}'S IDEA`;
}

function generateOfflineReply(userText: string, artName?: string): { reply: string; suggestedReplies: string[] } {
  const lower = userText.toLowerCase();
  if (artName) {
    return {
      reply: `I really like your drawing ${artName}! The shapes and colors look full of imagination. What is happening in this scene?`,
      suggestedReplies: ['Turn this into a story', 'Give me a drawing idea', 'Ask me a riddle'],
    };
  }
  if (/\bchlorophyll\b/i.test(lower)) {
    return {
      reply:
        'Chlorophyll is like tiny green solar panels inside every leaf! It catches sunlight and helps the tree turn water and air into sweet food so the tree can grow tall and strong.',
      suggestedReplies: ['Why do leaves fall? 🍂', 'How do trees sleep? 🌲', 'How do roots drink water? 💧'],
    };
  }
  if (/leaves?\s+fall/i.test(lower)) {
    return {
      reply:
        'Trees drop their leaves in autumn to save water and protect their branches from heavy winter snow! A tiny cork-like layer grows at the stem so each leaf lets go gently.',
      suggestedReplies: ['How do trees sleep? 🌲', 'What is chlorophyll? 🌿', 'Ask me a riddle'],
    };
  }
  if (/trees?\s+sleep/i.test(lower)) {
    return {
      reply:
        'Trees take a cozy winter rest called dormancy! They slow down their sap, tuck tiny new leaf buds inside waterproof scales, and wait until warm spring sunlight wakes them back up.',
      suggestedReplies: ['What is chlorophyll? 🌿', 'Why do leaves fall? 🍂', 'How do clouds float? ☁️'],
    };
  }
  if (lower.includes('leaf') || lower.includes('leaves') || lower.includes('autumn')) {
    return {
      reply:
        'In autumn, trees stop making green chlorophyll because the days get shorter and cooler. As the green fades, beautiful yellow, orange, and red colors that were hidden inside the leaves finally show through!',
      suggestedReplies: ['What is chlorophyll? 🌿', 'Why do leaves fall? 🍂', 'How do trees sleep? 🌲'],
    };
  }
  if (lower.includes('dino')) {
    return {
      reply:
        'Stegosaurus had a brain about the size of a walnut, yet its back plates may have helped it stay warm in the morning sun!',
      suggestedReplies: ['Which dino was tallest?', 'What did Triceratops eat?', 'Start a dino story'],
    };
  }
  if (lower.includes('math') || lower.includes('riddle') || lower.includes('puzzle')) {
    return {
      reply:
        'Here is a quick puzzle: Four owls each collected 3 smooth river stones. How many stones do they have altogether?',
      suggestedReplies: ['Is it 12 stones?', 'Give me a hint', 'Another riddle!'],
    };
  }
  return {
    reply:
      'Great question! Every big discovery starts with wondering how things work. Would you like to explore nature, science, math puzzles, or start a new story?',
    suggestedReplies: ['Why do leaves change color in autumn?', 'How do clouds float?', 'Give me a math riddle'],
  };
}

function renderSanitizedSentence(sentence: string): React.ReactNode {
  const parts = sentence.split(/(\[link hidden by Parent\]|\[mcp:\s*[^\]]+\])/gi);
  if (parts.length === 1) return sentence;
  return parts.map((part, idx) => {
    if (/^\[link hidden by Parent\]$/i.test(part)) {
      return (
        <span
          key={idx}
          data-testid="cdr-hidden-link-pill"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            background: 'rgba(245, 158, 11, 0.16)',
            border: '1px solid var(--xplore-semantic-warn)',
            color: 'var(--xplore-semantic-warn)',
            borderRadius: 999,
            padding: '1px 8px',
            margin: '0 3px',
            fontSize: 12,
            fontWeight: 600,
          }}
        >
          link hidden by Parent
        </span>
      );
    }
    if (/^\[mcp:\s*[^\]]+\]$/i.test(part)) {
      return (
        <code
          key={idx}
          data-testid="compass-mcp-tool-pill"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            background: 'rgba(56, 189, 248, 0.14)',
            border: '1px solid var(--xplore-accent-cyan)',
            color: 'var(--xplore-accent-cyan)',
            fontFamily: "var(--xplore-font-mono, 'JetBrains Mono', ui-monospace, monospace)",
            borderRadius: 6,
            padding: '1px 7px',
            margin: '0 3px',
            fontSize: 11.5,
            fontWeight: 700,
            verticalAlign: 'baseline',
          }}
        >
          {part}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

const DEFAULT_FALLBACK_STATE: GrokbotKidState = {
  ...FALLBACK_GROKBOT_STATE,
  messages: [
    {
      id: 'welcome-q-1',
      role: 'kid',
      textSanitized: 'Why do leaves change color in autumn?',
      attachments: [],
      suggestedReplies: [],
      status: 'complete',
      coinsAwarded: 0,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'welcome-a-1',
      role: 'bot',
      textSanitized:
        'In autumn, trees stop making green chlorophyll because the days get shorter and cooler. As the green fades, beautiful yellow, orange, and red colors that were hidden inside the leaves finally show through!',
      attachments: [],
      suggestedReplies: ['What is chlorophyll? 🌿', 'Why do leaves fall? 🍂', 'How do trees sleep? 🌲'],
      status: 'complete',
      coinsAwarded: 0,
      createdAt: new Date().toISOString(),
    },
  ],
  suggestedReplies: ['What is chlorophyll? 🌿', 'Why do leaves fall? 🍂', 'How do trees sleep? 🌲'],
};

export interface GrokbotStreamUpdate {
  messageId: string;
  chunk: string;
  fullText: string;
  done: boolean;
  nonce: number;
}

export interface GrokbotPalProps {
  visualTheme?: VisualTheme;
  displayNameOverride?: string;
  refreshNonce: number;
  celebrationNonce?: number;
  focused?: boolean;
  artRefreshNonce?: number;
  streamUpdate?: GrokbotStreamUpdate | null;
  dictation?: DictationState;
  onDictationTranscript?: (text: string, transcriptId?: string, preferredTarget?: HTMLElement | null) => void;
  onBuddyInfoChange?: (info: { enabled: boolean; displayName: string; avatarUrl: string; bedtimeLocked: boolean }) => void;
  onCoinsUpdated?: (newBalance: number, delta: number, note?: string) => void;
  onSendToStoryWriter: (draftText: string, suggestedTitle: string) => void;
  onNotify: (msg: string) => void;
}

const TOYBOX_CHIP_BG = ['#7DD3FC', '#FDA4AF', '#86EFAC'] as const;

export const GrokbotPal: React.FC<GrokbotPalProps> = React.memo(({
  visualTheme = DEFAULT_VISUAL_THEME,
  displayNameOverride,
  refreshNonce,
  artRefreshNonce = 0,
  streamUpdate = null,
  dictation,
  onDictationTranscript,
  onBuddyInfoChange,
  onCoinsUpdated,
  onSendToStoryWriter,
  onNotify,
}) => {
  const [state, setState] = useState<GrokbotKidState>(DEFAULT_FALLBACK_STATE);
  const [loading, setLoading] = useState(true);
  const [isOffline, setIsOffline] = useState(false);

  const [draftText, setDraftText] = useState('');
  const [sending, setSending] = useState(false);
  const [composerHint, setComposerHint] = useState<string | null>(null);
  const [showArtPicker, setShowArtPicker] = useState(false);
  const [artFiles, setArtFiles] = useState<DeskFileEntry[]>([]);
  const [selectedArt, setSelectedArt] = useState<DeskFileEntry | null>(null);

  // Hold-to-Talk state (strictly routed through local xploreos-agent Moonshine STT daemon)
  const [isTalking, setIsTalking] = useState(false);
  const talkStartedAtRef = useRef<number>(0);

  // Single-channel Read Aloud state
  const [readingMsgId, setReadingMsgId] = useState<string | null>(null);
  const [activeSentenceIdx, setActiveSentenceIdx] = useState<number | null>(null);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const loadState = useCallback(async () => {
    const res = await fetchGrokbotState();
    setState(res.offline ? DEFAULT_FALLBACK_STATE : res.state);
    setIsOffline(res.offline);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadState();
  }, [loadState, refreshNonce]);

  // Apply live GROKBOT_STREAM_CHUNK progressive streaming updates!
  useEffect(() => {
    if (!streamUpdate) return;
    setState((prev) => {
      const idx = prev.messages.findIndex((m) => m.id === streamUpdate.messageId);
      const nextMessages = [...prev.messages];
      if (idx >= 0) {
        nextMessages[idx] = {
          ...nextMessages[idx],
          textSanitized: streamUpdate.fullText,
          status: streamUpdate.done ? 'complete' : 'streaming',
        };
      } else {
        nextMessages.push({
          id: streamUpdate.messageId,
          role: 'bot',
          textSanitized: streamUpdate.fullText,
          attachments: [],
          suggestedReplies: [],
          status: streamUpdate.done ? 'complete' : 'streaming',
          coinsAwarded: 0,
          createdAt: new Date().toISOString(),
        });
      }
      return {
        ...prev,
        isThinking: !streamUpdate.done,
        messages: nextMessages,
      };
    });
    if (streamUpdate.done) {
      setSending(false);
    }
  }, [streamUpdate]);

  const onBuddyInfoChangeRef = useRef(onBuddyInfoChange);
  onBuddyInfoChangeRef.current = onBuddyInfoChange;

  useEffect(() => {
    if (loading) return;
    onBuddyInfoChangeRef.current?.({
      enabled: state.enabled,
      displayName: state.displayName,
      avatarUrl: state.avatarUrl,
      bedtimeLocked: state.bedtimeLocked,
    });
  }, [loading, state.enabled, state.displayName, state.avatarUrl, state.bedtimeLocked]);

  useEffect(() => {
    if (!showArtPicker) return;
    void fetchDeskFiles('My Art').then(({ files }) => {
      setArtFiles(files.filter((f) => f.extension === '.PNG'));
    });
  }, [artRefreshNonce, showArtPicker]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [state.messages.length, streamUpdate?.fullText, state.isThinking]);

  const stopReading = useCallback(() => {
    stopAllSpeech();
    setReadingMsgId(null);
    setActiveSentenceIdx(null);
  }, []);

  useEffect(() => {
    return () => {
      stopReading();
    };
  }, [stopReading]);

  const displayName = displayNameOverride?.trim() || state.displayName || 'Compass';
  const isThinkingNow = state.isThinking || sending;
  const isNapping = !state.enabled || state.bedtimeLocked;
  const isHourlyLimitReached = !isNapping && state.remainingThisHour <= 0;

  const suggestedReplies = useMemo(() => {
    if (state.suggestedReplies.length > 0) return state.suggestedReplies;
    for (let i = state.messages.length - 1; i >= 0; i--) {
      const m = state.messages[i];
      if (m.role === 'bot' && m.suggestedReplies.length > 0) return m.suggestedReplies;
    }
    return [];
  }, [state.suggestedReplies, state.messages]);

  const handleSend = useCallback(
    async (overrideText?: string, overrideArt?: DeskFileEntry | null) => {
      if (isNapping || isHourlyLimitReached || isThinkingNow) return;
      const artToSend = overrideArt !== undefined ? overrideArt : selectedArt;
      const rawText = (overrideText !== undefined ? overrideText : draftText).trim();
      const textToSend = rawText || (artToSend ? `Look at my drawing ${artToSend.name}!` : '');
      if (!textToSend) return;

      setComposerHint(null);
      setShowArtPicker(false);
      setSending(true);
      if (overrideText === undefined) setDraftText('');
      setSelectedArt(null);

      const optimisticKid: GrokbotMessage = {
        id: `local-kid-${Date.now()}`,
        role: 'kid',
        textSanitized: textToSend,
        attachments: artToSend?.previewImageUrl
          ? [{ type: 'image', filename: artToSend.name, localUrl: artToSend.previewImageUrl }]
          : [],
        suggestedReplies: [],
        status: 'sent',
        coinsAwarded: 0,
        createdAt: new Date().toISOString(),
      };

      setState((prev) => ({
        ...prev,
        isThinking: true,
        messages: [...prev.messages, optimisticKid],
      }));

      const res = await sendGrokbotMessage({
        text: textToSend,
        artUrl: artToSend?.previewImageUrl,
        artName: artToSend?.name,
      });

      if (res.offline) {
        window.setTimeout(() => {
          const mock = generateOfflineReply(textToSend, artToSend?.name);
          const botMsg: GrokbotMessage = {
            id: `local-bot-${Date.now()}`,
            role: 'bot',
            textSanitized: mock.reply,
            attachments: [],
            suggestedReplies: mock.suggestedReplies,
            status: 'complete',
            coinsAwarded: 0,
            createdAt: new Date().toISOString(),
          };
          setState((prev) => ({
            ...prev,
            isThinking: false,
            remainingThisHour: Math.max(0, prev.remainingThisHour - 1),
            messages: [...prev.messages, botMsg],
            suggestedReplies: mock.suggestedReplies,
          }));
          setSending(false);
        }, 320);
        return;
      }

      if (!res.ok) {
        uiSfx.lockedRattle();
        setComposerHint(res.error ?? `${displayName} needs a quick moment — try again soon.`);
        if (res.state) setState(res.state);
        else await loadState();
        setSending(false);
        return;
      }

      if (typeof res.coinsAwarded === 'number' && res.coinsAwarded > 0) {
        uiSfx.coinMintFanfare();
        if (typeof res.balance === 'number') {
          onCoinsUpdated?.(res.balance, res.coinsAwarded, `${displayName} Curiosity Bonus`);
        }
        onNotify(`+${res.coinsAwarded} Coins · Curiosity Bonus`);
      }

      if (res.state) setState(res.state);
      else await loadState();
      setSending(false);
    },
    [displayName, draftText, isHourlyLimitReached, isNapping, isThinkingNow, loadState, onCoinsUpdated, onNotify, selectedArt]
  );

  const handleInterrupt = useCallback(async () => {
    uiSfx.clickThunk();
    const res = await interruptGrokbotRun();
    setSending(false);
    if (res.state) setState(res.state);
    else setState((prev) => ({ ...prev, isThinking: false }));
  }, []);

  const handleReadMessage = useCallback(
    (msg: GrokbotMessage) => {
      uiSfx.clickThunk();
      if (readingMsgId === msg.id) {
        stopReading();
        return;
      }
      const sentences = splitSentences(msg.textSanitized);
      if (sentences.length === 0) return;
      const cleanSentences = sentences.map((s) => s.replace(/\[link hidden by Parent\]/gi, 'link hidden by parent'));
      setReadingMsgId(msg.id);
      void speakText(cleanSentences.join(' '), {
        sentences: cleanSentences,
        onSentence: (idx) => setActiveSentenceIdx(idx),
        onEnd: () => {
          setReadingMsgId(null);
          setActiveSentenceIdx(null);
        },
      });
    },
    [readingMsgId, stopReading]
  );

  const handleUseInStory = useCallback(
    (msg: GrokbotMessage) => {
      uiSfx.clickThunk();
      const cleanedIdea = msg.textSanitized.replace(/\[link hidden by Parent\]/gi, '').replace(/\s{2,}/g, ' ').trim();
      onSendToStoryWriter(`${cleanedIdea}\n\nAnd then `, deriveStoryTitle(cleanedIdea, displayName));
    },
    [displayName, onSendToStoryWriter]
  );

  // Hold-to-Talk: strictly routed through local xploreos-agent Moonshine STT (/api/kid/dictation/start & stop)
  const stopHoldToTalk = useCallback(async () => {
    if (!isTalking) return;
    setIsTalking(false);

    const res = await stopDictation();
    if (res.ok && res.text?.trim()) {
      if (onDictationTranscript) {
        onDictationTranscript(res.text.trim(), res.transcriptId, inputRef.current);
      } else {
        setDraftText((prev) => (prev.trim() ? `${prev.trim()} ${res.text!.trim()}` : res.text!.trim()));
        inputRef.current?.focus();
      }
    }
  }, [isTalking, onDictationTranscript]);

  const startHoldToTalk = useCallback(async () => {
    if (isNapping || isHourlyLimitReached || isThinkingNow) return;
    if (isTalking) {
      void stopHoldToTalk();
      return;
    }
    talkStartedAtRef.current = Date.now();
    setIsTalking(true);
    setComposerHint(null);

    const started = await startDictation();
    if (started.ok && !started.offline) {
      return;
    }

    setIsTalking(false);
    setComposerHint('Local dictation service is offline — type your question or try again.');
  }, [isHourlyLimitReached, isNapping, isTalking, isThinkingNow, stopHoldToTalk]);

  // Keep local talking button state synced when external Right ⌘ or auto-stop ends listening
  useEffect(() => {
    if (isTalking && dictation && (dictation.status === 'idle' || dictation.status === 'injected' || dictation.status === 'error')) {
      setIsTalking(false);
    }
  }, [dictation, isTalking]);

  const listeningActive = isTalking || dictation?.status === 'listening';

  // Pair Q&A messages cleanly so the latest question appears as warm amber heading + crisp white body (Mock 14)
  const qaBlocks = useMemo(() => {
    const blocks: Array<{ question?: GrokbotMessage; answer?: GrokbotMessage }> = [];
    for (const msg of state.messages) {
      if (msg.role === 'kid') {
        blocks.push({ question: msg });
      } else {
        const last = blocks[blocks.length - 1];
        if (last && !last.answer) {
          last.answer = msg;
        } else {
          blocks.push({ answer: msg });
        }
      }
    }
    return blocks;
  }, [state.messages]);

  const isToybox = visualTheme === 'toybox';
  const isFieldcraft = visualTheme === 'fieldcraft';
  const isMaker = visualTheme === 'maker';
  const isObsidian = visualTheme === 'obsidian';

  const canSendNow = Boolean(draftText.trim() || selectedArt);

  const sentenceHighlightBg = isToybox
    ? 'rgba(254, 240, 138, 0.78)'
    : isFieldcraft
      ? 'rgba(200, 125, 32, 0.22)'
      : isMaker
        ? 'rgba(255, 90, 31, 0.18)'
        : 'rgba(245, 158, 11, 0.28)';

  const composerShellStyle: React.CSSProperties = isToybox
    ? {
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        minHeight: 50,
        padding: '6px 7px 6px 8px',
        borderRadius: 16,
        border: '2px solid #1E293B',
        boxShadow: '2px 3px 0 #1E293B',
        background: '#FFFFFF',
      }
    : isFieldcraft
      ? {
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          minHeight: 50,
          padding: '6px 7px 6px 8px',
          borderRadius: 16,
          border: '1.5px solid var(--xplore-border-strong)',
          background: 'var(--xplore-surface-input)',
        }
      : isMaker
        ? {
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            minHeight: 50,
            padding: '6px 7px 6px 8px',
            borderRadius: 15,
            border: '1px solid #C4C9D2',
            boxShadow: 'inset 0 1px 2px rgba(24, 27, 32, 0.06)',
            background: '#FFFFFF',
          }
        : {
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            minHeight: 50,
            padding: '6px 7px 6px 8px',
            borderRadius: 16,
            border: '1px solid var(--xplore-border-strong)',
            background: 'var(--xplore-surface-input)',
          };

  const micButtonStyle: React.CSSProperties = listeningActive
    ? {
        height: 36,
        padding: '0 11px',
        borderRadius: 999,
        border: isToybox
          ? '1.5px solid #1E293B'
          : isMaker
            ? '1px solid #FF5A1F'
            : isFieldcraft
              ? '1px solid #2D7A53'
              : '1px solid #10B981',
        background: isToybox
          ? '#86EFAC'
          : isMaker
            ? 'rgba(255, 90, 31, 0.14)'
            : isFieldcraft
              ? 'rgba(45, 122, 83, 0.16)'
              : 'rgba(16, 185, 129, 0.18)',
        color: isToybox
          ? '#0F172A'
          : isMaker
            ? '#C2410C'
            : isFieldcraft
              ? '#1C5B3A'
              : '#34D399',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        cursor: 'pointer',
        flexShrink: 0,
        userSelect: 'none',
        fontSize: 12.5,
        fontWeight: 700,
      }
    : {
        width: 36,
        height: 36,
        borderRadius: 10,
        border: isToybox ? '1.5px solid #CBD5E1' : '1px solid transparent',
        background: isToybox ? '#F8FAFC' : 'transparent',
        color: isToybox ? '#0F172A' : 'var(--xplore-text-secondary)',
        display: 'grid',
        placeItems: 'center',
        cursor: 'pointer',
        flexShrink: 0,
        userSelect: 'none',
      };

  const sendButtonStyle: React.CSSProperties = isThinkingNow
    ? {
        width: 36,
        height: 36,
        borderRadius: 10,
        border: isToybox ? '1.5px solid #1E293B' : '1px solid rgba(239, 68, 68, 0.5)',
        background: '#EF4444',
        color: '#FFFFFF',
        display: 'grid',
        placeItems: 'center',
        cursor: 'pointer',
        flexShrink: 0,
      }
    : isToybox
      ? {
          width: 36,
          height: 36,
          borderRadius: 10,
          border: '1.5px solid #1E293B',
          background: canSendNow ? '#0284C7' : '#E2E8F0',
          color: canSendNow ? '#FFFFFF' : '#64748B',
          display: 'grid',
          placeItems: 'center',
          cursor: canSendNow ? 'pointer' : 'default',
          flexShrink: 0,
        }
      : isMaker
        ? {
            width: 36,
            height: 36,
            borderRadius: 10,
            border: canSendNow ? '1px solid #C2410C' : '1px solid #C4C9D2',
            background: canSendNow ? '#FF5A1F' : '#E5E8EE',
            color: canSendNow ? '#FFFFFF' : '#5B6270',
            display: 'grid',
            placeItems: 'center',
            cursor: canSendNow ? 'pointer' : 'default',
            flexShrink: 0,
          }
        : isFieldcraft
          ? {
              width: 36,
              height: 36,
              borderRadius: 10,
              border: 'none',
              background: canSendNow ? '#2D7A53' : 'var(--xplore-surface-tile)',
              color: canSendNow ? '#FBF9F3' : 'var(--xplore-text-muted)',
              display: 'grid',
              placeItems: 'center',
              cursor: canSendNow ? 'pointer' : 'default',
              flexShrink: 0,
            }
          : {
              width: 36,
              height: 36,
              borderRadius: 10,
              border: 'none',
              background: canSendNow ? '#38BDF8' : 'var(--xplore-surface-tile)',
              color: canSendNow ? '#061523' : 'var(--xplore-text-muted)',
              display: 'grid',
              placeItems: 'center',
              cursor: canSendNow ? 'pointer' : 'default',
              flexShrink: 0,
            };

  const userBubbleStyle: React.CSSProperties = isToybox
    ? {
        margin: 0,
        padding: '10px 15px',
        borderRadius: '18px 18px 5px 18px',
        background: '#FEF08A',
        border: '2px solid #1E293B',
        boxShadow: '2px 2px 0 #1E293B',
        fontSize: 15,
        fontWeight: 600,
        lineHeight: 1.45,
        color: '#0F172A',
        wordBreak: 'break-word',
      }
    : isFieldcraft
      ? {
          margin: 0,
          padding: '10px 15px',
          borderRadius: '18px 18px 5px 18px',
          background: '#E8DFC8',
          border: '1px solid rgba(124, 74, 18, 0.22)',
          fontSize: 15,
          fontWeight: 500,
          lineHeight: 1.45,
          color: '#1C2420',
          wordBreak: 'break-word',
        }
      : isMaker
        ? {
            margin: 0,
            padding: '10px 15px',
            borderRadius: '18px 18px 5px 18px',
            background: '#EFF6FF',
            border: '1px solid #BFDBFE',
            fontSize: 15,
            fontWeight: 500,
            lineHeight: 1.45,
            color: '#181B20',
            wordBreak: 'break-word',
          }
        : {
            margin: 0,
            padding: '10px 15px',
            borderRadius: '18px 18px 5px 18px',
            background: '#1E293B',
            border: '1px solid rgba(56, 189, 248, 0.26)',
            fontSize: 15,
            fontWeight: 500,
            lineHeight: 1.45,
            color: '#F8FAFC',
            wordBreak: 'break-word',
          };

  return (
    <div
      data-testid="grokbot-pal"
      data-visual-theme={visualTheme}
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        padding: '14px 20px 16px',
        gap: 12,
        background: 'var(--xplore-surface-window)',
        color: 'var(--xplore-text-primary)',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {/* Compact Chat App Header */}
      <div
        data-testid="grokbot-mood-halo"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexShrink: 0,
          paddingBottom: 10,
          borderBottom: '1px solid var(--xplore-border-hairline)',
          opacity: isThinkingNow ? 0.9 : 1,
          transition: 'opacity 180ms ease',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <XploreLogo variant="compass" visualTheme={visualTheme} size={30} alt={displayName} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span
              data-testid="grokbot-companion-name"
              style={{
                fontSize: 15,
                fontWeight: 700,
                color: 'var(--xplore-text-primary)',
                letterSpacing: '-0.01em',
              }}
            >
              {displayName}
            </span>
            {!loading && !isOffline && !state.offlineFallbackActive && (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  color: 'var(--xplore-semantic-ok)',
                  background: 'rgba(16, 185, 129, 0.12)',
                  border: '1px solid rgba(16, 185, 129, 0.35)',
                  borderRadius: 999,
                  padding: '1px 8px',
                }}
              >
                {state.mode === 'live' ? 'Live' : 'Ready'}
              </span>
            )}
            {!loading && isOffline && (
              <span style={{ fontSize: 11, color: 'var(--xplore-text-muted)' }}>Offline Preview</span>
            )}
            {!loading && !isOffline && state.offlineFallbackActive && (
              <span
                data-testid="grokbot-offline-fallback-badge"
                title={state.syncWarning ?? 'Cloud bot unreachable; replying locally'}
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  color: 'var(--xplore-semantic-warn)',
                  background: 'rgba(245, 158, 11, 0.14)',
                  border: '1px solid var(--xplore-semantic-warn)',
                  borderRadius: 999,
                  padding: '2px 9px',
                }}
              >
                Offline Fallback · Not synced to Grok Bot
              </span>
            )}
          </div>
        </div>
        <span style={{ fontSize: 11.5, color: 'var(--xplore-text-muted)', flexShrink: 0 }}>
          Hold Right ⌘ to talk
        </span>
      </div>

      {/* Chat Thread Stream */}
      <section
        data-testid="grokbot-chat-canvas"
        aria-label={`Ask ${displayName}`}
        style={{
          flex: 1,
          minHeight: 110,
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          paddingTop: 4,
          paddingBottom: 6,
          paddingRight: 6,
        }}
      >
        {loading ? (
          <div style={{ margin: 'auto', color: 'var(--xplore-text-muted)', fontSize: 14 }}>Connecting to {displayName}...</div>
        ) : qaBlocks.length === 0 ? (
          <div
            data-testid="grokbot-welcome-empty"
            style={{
              margin: 'auto',
              textAlign: 'center',
              maxWidth: 420,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <XploreLogo variant="compass" visualTheme={visualTheme} size={56} alt={displayName} />
            <strong style={{ fontSize: 18, color: 'var(--xplore-text-primary)' }}>Hi! I&apos;m {displayName}.</strong>
            <span style={{ fontSize: 14, color: 'var(--xplore-text-muted)', lineHeight: 1.5 }}>
              Type a message below or hold the mic button to talk!
            </span>
          </div>
        ) : (
          qaBlocks.map((block, blockIdx) => {
            const answer = block.answer;
            const sentences = answer ? splitSentences(answer.textSanitized) : [];
            const isReadingThis = Boolean(answer && readingMsgId === answer.id);

            return (
              <div
                key={block.question?.id ?? answer?.id ?? blockIdx}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                {block.question && (
                  <div
                    data-testid="grokbot-msg-kid"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-end',
                      gap: 6,
                    }}
                  >
                    <div style={{ maxWidth: '80%' }}>
                      <p style={userBubbleStyle}>{block.question.textSanitized}</p>
                    </div>
                    {block.question.attachments.length > 0 && (
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        {block.question.attachments.map((att, i) => (
                          <img
                            key={i}
                            src={resolveLoopbackUrl(att.localUrl)}
                            alt={att.filename}
                            height={76}
                            decoding="async"
                            style={{
                              height: 76,
                              borderRadius: 10,
                              border: '1px solid var(--xplore-border-hairline)',
                              objectFit: 'cover',
                            }}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {answer && (
                  <div
                    data-testid="grokbot-msg-bot"
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                      maxWidth: '90%',
                    }}
                  >
                    <div style={{ flexShrink: 0, marginTop: 2 }}>
                      <XploreLogo variant="compass" visualTheme={visualTheme} size={24} alt="" />
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontSize: 15,
                          lineHeight: 1.6,
                          color: 'var(--xplore-text-primary)',
                          fontWeight: isToybox ? 500 : 400,
                          wordBreak: 'break-word',
                        }}
                      >
                        {sentences.length > 0
                          ? sentences.map((sentence, sIdx) => {
                              const highlighted = isReadingThis && activeSentenceIdx === sIdx;
                              return (
                                <span
                                  key={sIdx}
                                  data-highlighted={highlighted ? 'true' : 'false'}
                                  style={{
                                    background: highlighted ? sentenceHighlightBg : 'transparent',
                                    borderRadius: 5,
                                    padding: highlighted ? '1px 4px' : 0,
                                    marginRight: 4,
                                  }}
                                >
                                  {renderSanitizedSentence(sentence)}
                                </span>
                              );
                            })
                          : renderSanitizedSentence(answer.textSanitized)}
                      </div>

                      {answer.attachments && answer.attachments.length > 0 && (
                        <div
                          data-testid="grokbot-bot-attachments"
                          style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-start' }}
                        >
                          {answer.attachments.map((att, i) => {
                            if (att.type !== 'image') return null;
                            const src = resolveLoopbackUrl(att.localUrl);
                            const isSvg = /\.svg(\?|$)/i.test(att.filename) || src.startsWith('data:image/svg+xml') || /\.svg(\?|$)/i.test(src);
                            return (
                              <figure
                                key={`${att.filename}-${i}`}
                                data-testid="compass-stamp-card"
                                style={{
                                  margin: 0,
                                  padding: 8,
                                  borderRadius: 12,
                                  background: 'var(--xplore-surface-tile)',
                                  border: isToybox ? '2px solid #1E293B' : '1px solid var(--xplore-border-strong)',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  alignItems: 'center',
                                  gap: 5,
                                  maxWidth: 164,
                                }}
                              >
                                <img
                                  src={src}
                                  alt={att.caption || att.filename}
                                  decoding="async"
                                  draggable={false}
                                  style={{
                                    width: isSvg ? 96 : 136,
                                    height: isSvg ? 96 : 96,
                                    borderRadius: 8,
                                    objectFit: isSvg ? 'contain' : 'cover',
                                    display: 'block',
                                  }}
                                />
                                {(att.caption || att.filename) && (
                                  <figcaption
                                    style={{
                                      fontSize: 11,
                                      fontWeight: 600,
                                      color: 'var(--xplore-text-muted)',
                                      textAlign: 'center',
                                      maxWidth: 144,
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    {att.caption || att.filename}
                                  </figcaption>
                                )}
                              </figure>
                            );
                          })}
                        </div>
                      )}

                      {answer.status !== 'streaming' && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            data-testid="grokbot-read-btn"
                            className="xploreos-pill-btn"
                            style={{ padding: '4px 10px', fontSize: 12 }}
                            onClick={() => handleReadMessage(answer)}
                          >
                            {isReadingThis ? <Square size={12} /> : <Volume2 size={13} />}
                            {isReadingThis ? 'Stop' : 'Read Aloud'}
                          </button>
                          <button
                            type="button"
                            data-testid="grokbot-use-story-btn"
                            className="xploreos-pill-btn"
                            style={{ padding: '4px 10px', fontSize: 12 }}
                            onClick={() => handleUseInStory(answer)}
                          >
                            <BookOpen size={13} />
                            Send to Story Writer
                          </button>
                          {answer.coinsAwarded > 0 && (
                            <span
                              data-testid="grokbot-coins-badge"
                              style={{
                                fontSize: 11.5,
                                fontWeight: 600,
                                color: 'var(--xplore-semantic-ok)',
                                background: 'rgba(16, 185, 129, 0.14)',
                                border: '1px solid var(--xplore-semantic-ok)',
                                borderRadius: 999,
                                padding: '2px 9px',
                              }}
                            >
                              +{answer.coinsAwarded} Coins
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}

        {isThinkingNow && (
          <div
            data-testid="grokbot-thinking-indicator"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '6px 2px',
            }}
          >
            <XploreLogo variant="compass" visualTheme={visualTheme} size={24} alt="" />
            <span style={{ fontSize: 13.5, color: 'var(--xplore-text-muted)' }}>{displayName} is thinking...</span>
          </div>
        )}
        <div ref={scrollEndRef} />
      </section>

      {/* Theme-Matched Follow-Up Chips (Mocks 14, 18, 19, 20) */}
      {suggestedReplies.length > 0 && !isNapping && (
        <div
          data-testid="grokbot-suggested-replies"
          aria-label="Follow-up questions"
          style={{
            display: 'flex',
            gap: 8,
            overflowX: 'auto',
            paddingBottom: isToybox || isMaker ? 4 : 2,
            flexShrink: 0,
          }}
        >
          {suggestedReplies.map((chip, idx) => {
            const chipThemeStyle: React.CSSProperties | undefined = isToybox
              ? {
                  background: TOYBOX_CHIP_BG[idx % TOYBOX_CHIP_BG.length],
                  color: '#0F172A',
                  border: '2px solid #1E293B',
                  boxShadow: '2px 2px 0 #1E293B',
                  borderRadius: 12,
                  fontWeight: 700,
                }
              : isFieldcraft
                ? {
                    background: '#EBE5D7',
                    color: '#1C2420',
                    border: '1px solid rgba(28, 42, 36, 0.22)',
                    borderRadius: 9,
                    fontWeight: 500,
                  }
                : isMaker
                  ? {
                      background: '#FFFFFF',
                      color: '#1D4ED8',
                      border: '1px solid #C4C9D2',
                      boxShadow: '0 2px 0 #C4C9D2',
                      borderRadius: 10,
                      fontWeight: 500,
                    }
                  : undefined;

            return (
              <button
                key={`${chip}-${idx}`}
                type="button"
                data-testid={`grokbot-reply-chip-${idx}`}
                className="xploreos-reply-chip"
                style={chipThemeStyle}
                disabled={isThinkingNow || isHourlyLimitReached}
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={() => {
                  uiSfx.clickThunk();
                  void handleSend(chip);
                }}
              >
                {chip}
              </button>
            );
          })}
        </div>
      )}

      {/* Optional Selected Art Chip / Hint */}
      {(selectedArt || composerHint || isHourlyLimitReached) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', flexShrink: 0 }}>
          {selectedArt && (
            <span
              data-testid="grokbot-selected-art-chip"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '3px 9px',
                borderRadius: 8,
                background: 'var(--xplore-surface-tile)',
                border: '1px solid var(--xplore-accent-cyan)',
                fontSize: 12,
                color: 'var(--xplore-text-primary)',
              }}
            >
              {selectedArt.name}
              <button
                type="button"
                aria-label="Remove art"
                onClick={() => setSelectedArt(null)}
                style={{ border: 'none', background: 'transparent', color: 'var(--xplore-text-muted)', cursor: 'pointer', padding: 0 }}
              >
                <X size={12} />
              </button>
            </span>
          )}
          {composerHint && (
            <span data-testid="grokbot-composer-hint" style={{ fontSize: 12, color: 'var(--xplore-text-muted)' }}>
              {composerHint}
            </span>
          )}
          {isHourlyLimitReached && (
            <span data-testid="grokbot-hourly-limit-notice" style={{ fontSize: 12.5, color: 'var(--xplore-semantic-warn)' }}>
              {displayName} answered {state.maxMessagesPerHour} questions this hour — recharging soon.
            </span>
          )}
        </div>
      )}

      {/* Art Picker Popover */}
      {showArtPicker && (
        <div
          data-testid="grokbot-art-picker"
          className="xploreos-save-sheet"
          style={{
            position: 'absolute',
            bottom: 72,
            left: 24,
            right: 24,
            background: 'var(--xplore-surface-elevated)',
            color: 'var(--xplore-text-primary)',
            border: '1px solid var(--xplore-border-strong)',
            borderRadius: 14,
            padding: 12,
            boxShadow: isToybox ? '4px 4px 0 #1E293B' : '0 18px 42px rgba(0, 0, 0, 0.35)',
            zIndex: 25,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>Share a drawing from My Art</span>
            <button type="button" className="xploreos-menu-item" onClick={() => setShowArtPicker(false)}>
              <X size={14} />
            </button>
          </div>
          {artFiles.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted)' }}>No drawings in My Art yet.</div>
          ) : (
            <div style={{ display: 'flex', gap: 10, overflowX: 'auto' }}>
              {artFiles.map((art) => (
                <button
                  key={art.name}
                  type="button"
                  data-testid={`grokbot-art-option-${art.name}`}
                  className="xploreos-finder-card"
                  style={{ minWidth: 92, padding: 6 }}
                  onClick={() => {
                    uiSfx.clickThunk();
                    setSelectedArt(art);
                    setShowArtPicker(false);
                    inputRef.current?.focus();
                  }}
                >
                  <img
                    src={resolveLoopbackUrl(art.previewImageUrl)}
                    alt={art.name}
                    width={76}
                    height={54}
                    decoding="async"
                    style={{ width: 76, height: 54, borderRadius: 7, objectFit: 'cover' }}
                  />
                  <span style={{ fontSize: 11 }}>{art.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Full-Width Modern Chat Composer Bar with Compact Hold-to-Talk Mic Button */}
      <div style={{ width: '100%', flexShrink: 0 }}>
        <div
          data-testid="grokbot-composer"
          className="xploreos-chat-composer"
          style={composerShellStyle}
        >
          <button
            type="button"
            data-testid="grokbot-add-art-btn"
            className="xploreos-chat-icon-btn"
            aria-label="Attach art"
            title="Share a drawing from My Art"
            disabled={isNapping || isHourlyLimitReached || isThinkingNow}
            onClick={() => {
              uiSfx.clickThunk();
              setShowArtPicker((s) => !s);
            }}
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              border: 'none',
              background: 'transparent',
              color: 'var(--xplore-text-muted)',
              display: 'grid',
              placeItems: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <ImagePlus size={17} />
          </button>

          <input
            ref={inputRef}
            data-testid="grokbot-input"
            type="text"
            value={draftText}
            disabled={isNapping || isHourlyLimitReached || isThinkingNow}
            onChange={(e) => setDraftText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                uiSfx.clickThunk();
                void handleSend();
              }
            }}
            placeholder={`Message ${displayName}...`}
            className="xploreos-story-input"
            style={{
              flex: 1,
              minWidth: 0,
              width: '100%',
              border: 'none',
              background: 'transparent',
              color: 'var(--xplore-text-primary)',
              fontSize: 15,
              lineHeight: 1.4,
              padding: '4px 4px',
              outline: 'none',
              fontFamily: 'inherit',
            }}
          />

          <button
            type="button"
            data-testid="grokbot-mic-btn"
            className={`xploreos-chat-icon-btn ${listeningActive ? 'listening' : ''}`}
            aria-label={listeningActive ? 'Stop talking' : 'Hold to talk'}
            disabled={isNapping || isHourlyLimitReached || isThinkingNow}
            onPointerDown={(e) => {
              e.preventDefault();
              if (isTalking) {
                void stopHoldToTalk();
              } else {
                void startHoldToTalk();
              }
            }}
            onPointerUp={() => {
              if (isTalking && Date.now() - talkStartedAtRef.current > 280) {
                void stopHoldToTalk();
              }
            }}
            onPointerCancel={() => {
              if (isTalking) void stopHoldToTalk();
            }}
            style={micButtonStyle}
            title="Hold to talk (or hold Right ⌘)"
          >
            {listeningActive ? (
              <>
                <span
                  aria-hidden="true"
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: isMaker ? '#FF5A1F' : '#10B981',
                    flexShrink: 0,
                  }}
                />
                <Mic size={15} />
                <span>Listening...</span>
              </>
            ) : (
              <Mic size={17} />
            )}
          </button>

          {isThinkingNow ? (
            <button
              type="button"
              data-testid="grokbot-stop-btn"
              aria-label="Stop response"
              title="Stop response"
              onClick={handleInterrupt}
              style={sendButtonStyle}
            >
              <Square size={13} fill="currentColor" />
            </button>
          ) : (
            <button
              type="button"
              data-testid="grokbot-send-btn"
              aria-label="Send message"
              title="Send message"
              disabled={isNapping || isHourlyLimitReached || !canSendNow}
              onClick={() => {
                uiSfx.clickThunk();
                void handleSend();
              }}
              style={sendButtonStyle}
            >
              <Send size={15} />
            </button>
          )}
        </div>
      </div>

      {/* Calm Bedtime / Paused Curtain */}
      {isNapping && (
        <div
          data-testid="grokbot-nap-overlay"
          style={{
            position: 'absolute',
            inset: 0,
            background: isObsidian ? 'rgba(14, 17, 23, 0.94)' : 'rgba(248, 250, 252, 0.94)',
            display: 'grid',
            placeItems: 'center',
            padding: 24,
            zIndex: 35,
          }}
        >
          <div
            className="xploreos-cc-tile"
            style={{
              maxWidth: 380,
              padding: 24,
              alignItems: 'center',
              textAlign: 'center',
              gap: 12,
              background: 'var(--xplore-surface-elevated)',
              color: 'var(--xplore-text-primary)',
            }}
          >
            <XploreLogo variant="compass" visualTheme={visualTheme} size={56} alt={displayName} />
            <h3 style={{ margin: 0, fontSize: 18 }}>{displayName} is resting</h3>
            <p style={{ margin: 0, fontSize: 14, color: 'var(--xplore-text-muted)', lineHeight: 1.5 }}>
              {state.bedtimeLocked
                ? `Quiet bedtime hours are active. ${displayName} will be ready again in the morning.`
                : 'Paused by a Parent from the Parent Console.'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
});

GrokbotPal.displayName = 'GrokbotPal';

export const CompassPal = GrokbotPal;
export type CompassPalProps = GrokbotPalProps;
