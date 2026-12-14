import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  DeskFileEntry,
  GrokbotKidState,
  GrokbotMessage,
  GrokbotStarterPrompt,
} from '@xploreos/shared';
import {
  DEFAULT_GROKBOT_STARTERS,
  FALLBACK_GROKBOT_STATE,
  fetchDeskFiles,
  fetchGrokbotState,
  interruptGrokbotRun,
  postTts,
  resolveLoopbackUrl,
  sendGrokbotMessage,
  stopBrowserTts,
} from '../utils/api';
import { uiSfx } from '../utils/sound-fx';

interface BrowserSpeechRecognitionAlternative {
  transcript: string;
}

interface BrowserSpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: BrowserSpeechRecognitionAlternative;
}

interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: BrowserSpeechRecognitionResult;
  };
}

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type BrowserSpeechRecognitionCtor = new () => BrowserSpeechRecognition;

function getSpeechRecognitionCtor(): BrowserSpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: BrowserSpeechRecognitionCtor;
    webkitSpeechRecognition?: BrowserSpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function splitSentences(text: string): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];
  const matches = cleaned.match(/[^.!?\n]+[.!?]*\s*/g);
  if (!matches) return [cleaned];
  return matches.map((s) => s.trim()).filter(Boolean);
}

function formatBuddyHeading(displayName: string): string {
  const clean = (displayName || 'Sparky').trim();
  if (/ai\s*buddy/i.test(clean)) return clean.toUpperCase();
  return `${clean.toUpperCase()} AI BUDDY`;
}

function deriveStoryTitle(text: string, displayName: string): string {
  const lower = text.toLowerCase();
  if (lower.includes('dino') || lower.includes('t-rex') || lower.includes('fossil')) {
    return 'THE DINO ADVENTURE';
  }
  if (lower.includes('space') || lower.includes('rocket') || lower.includes('moon') || lower.includes('planet')) {
    return 'THE SPACE MISSION';
  }
  if (lower.includes('dragon') || lower.includes('castle') || lower.includes('magic')) {
    return 'THE MAGIC QUEST';
  }
  if (lower.includes('ocean') || lower.includes('whale') || lower.includes('pirate')) {
    return 'THE OCEAN VOYAGE';
  }
  if (lower.includes('math') || lower.includes('riddle') || lower.includes('puzzle')) {
    return 'THE RIDDLE QUEST';
  }
  return `${displayName.toUpperCase()}'S STORY IDEA`;
}

function generateOfflineSparkyReply(userText: string, artName?: string): {
  reply: string;
  suggestedReplies: string[];
} {
  const lower = userText.toLowerCase();
  if (artName) {
    return {
      reply: `Whoa, I love your drawing ${artName}! The colors and shapes look like the start of a grand storybook adventure. What is your favorite part of what you drew?`,
      suggestedReplies: [
        'Make a story about my art!',
        'What superpower should it have?',
        'Give me another drawing idea!',
      ],
    };
  }
  if (lower.includes('http://') || lower.includes('https://') || lower.includes('link')) {
    return {
      reply:
        'Good question, Explorer! I checked my space notebook [link hidden by Parent] and kept the fun facts right here for you: Saturn has shiny icy rings that sparkle like stardust!',
      suggestedReplies: ['Tell me more about Saturn!', 'Help me start a space story!', 'Give me a fun math puzzle!'],
    };
  }
  if (lower.includes('dino')) {
    return {
      reply:
        'Roar-some mystery! Why did the Triceratops bring a flashlight to the forest? Because it wanted to spot glowing fireflies with its three shiny horns! Want a dino story starter next?',
      suggestedReplies: ['Yes, give me a dino story!', 'Tell me another dino fact!', 'Give me a fun math puzzle!'],
    };
  }
  if (lower.includes('space') || lower.includes('moon') || lower.includes('rocket')) {
    return {
      reply:
        '3... 2... 1... Blast off! Fun space fact: on the Moon, your footprints stay for millions of years because there is no wind to blow the moon dust away! Imagine finding a friendly moon bunny hopping beside your rocket!',
      suggestedReplies: ['What happens next on the Moon?', 'Tell me about Mars!', 'Give me a fun math puzzle!'],
    };
  }
  if (lower.includes('math') || lower.includes('riddle') || lower.includes('puzzle')) {
    return {
      reply:
        'Here is a silly animal math riddle! Four playful penguins each found 2 shiny pebbles on the ice. How many shiny pebbles do the penguins have altogether?',
      suggestedReplies: ['Is the answer 8 pebbles?', 'Give me a hint!', 'Tell me a silly dino joke!'],
    };
  }
  if (lower.includes('story')) {
    return {
      reply:
        'Once upon a starry morning, a brave explorer discovered a tiny golden compass tucked inside a treehouse. Whenever the compass spun, it pointed toward a giggling cloud dragon carrying a basket of rainbow pancakes! What should happen next?',
      suggestedReplies: ['The dragon shares pancakes!', 'Where does the compass point next?', 'Give me a fun math puzzle!'],
    };
  }
  return {
    reply:
      'What a super curious question, Explorer! Every big scientist and storyteller starts by wondering "what if?" Tell me what adventure you want to explore next — rockets, dinosaurs, riddles, or a brand-new story!',
    suggestedReplies: [
      'Help me start a space story!',
      'Tell me a silly dino joke!',
      'Give me a fun math puzzle!',
    ],
  };
}

function renderSanitizedSentence(sentence: string): React.ReactNode {
  const parts = sentence.split(/(\[link hidden by Parent\])/gi);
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
            background: 'linear-gradient(180deg, #FEF3C7 0%, #FDE68A 100%)',
            border: '2px solid #D97706',
            color: '#78350F',
            borderRadius: 999,
            padding: '1px 9px',
            margin: '0 3px',
            fontSize: 12,
            fontWeight: 900,
            verticalAlign: 'middle',
            boxShadow: '0 1px 0 #B45309',
          }}
        >
          🔒 link hidden by Parent
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export interface GrokbotPalProps {
  refreshNonce: number;
  celebrationNonce?: number;
  focused?: boolean;
  artRefreshNonce?: number;
  onBuddyInfoChange?: (info: { enabled: boolean; displayName: string; avatarUrl: string; bedtimeLocked: boolean }) => void;
  onCoinsUpdated?: (newBalance: number, delta: number, note?: string) => void;
  onSendToStoryWriter: (draftText: string, suggestedTitle: string) => void;
  onNotify: (msg: string) => void;
}

export const GrokbotPal: React.FC<GrokbotPalProps> = ({
  refreshNonce,
  celebrationNonce = 0,
  artRefreshNonce = 0,
  onBuddyInfoChange,
  onCoinsUpdated,
  onSendToStoryWriter,
  onNotify,
}) => {
  const [state, setState] = useState<GrokbotKidState>(FALLBACK_GROKBOT_STATE);
  const [loading, setLoading] = useState<boolean>(true);
  const [isOffline, setIsOffline] = useState<boolean>(false);

  // Composer & art attachment state
  const [draftText, setDraftText] = useState<string>('');
  const [sending, setSending] = useState<boolean>(false);
  const [composerHint, setComposerHint] = useState<string | null>(null);
  const [showArtPicker, setShowArtPicker] = useState<boolean>(false);
  const [artFiles, setArtFiles] = useState<DeskFileEntry[]>([]);
  const [selectedArt, setSelectedArt] = useState<DeskFileEntry | null>(null);

  // Voice-to-text (SpeechRecognition) state
  const [isListening, setIsListening] = useState<boolean>(false);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const micStartedAtRef = useRef<number>(0);
  const micStartedOnDownRef = useRef<boolean>(false);
  const draftBeforeVoiceRef = useRef<string>('');

  // Read-to-me sentence highlight state
  const [readingMsgId, setReadingMsgId] = useState<string | null>(null);
  const [activeSentenceIdx, setActiveSentenceIdx] = useState<number | null>(null);
  const readAbortRef = useRef<{ cancelled: boolean; timer: number | null }>({ cancelled: false, timer: null });

  // Celebration halo glow state
  const [isCelebrating, setIsCelebrating] = useState<boolean>(false);
  const celebrateTimerRef = useRef<number | null>(null);

  // Chat canvas auto-scroll ref
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const triggerCelebrationGlow = useCallback(() => {
    setIsCelebrating(true);
    if (celebrateTimerRef.current !== null) window.clearTimeout(celebrateTimerRef.current);
    celebrateTimerRef.current = window.setTimeout(() => {
      setIsCelebrating(false);
      celebrateTimerRef.current = null;
    }, 3400);
  }, []);

  const loadState = useCallback(async () => {
    const res = await fetchGrokbotState();
    setState(res.state);
    setIsOffline(res.offline);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState, refreshNonce]);

  // Sync buddy identity & enabled status cleanly outside render/setState
  useEffect(() => {
    if (loading) return;
    onBuddyInfoChange?.({
      enabled: state.enabled,
      displayName: state.displayName,
      avatarUrl: state.avatarUrl,
      bedtimeLocked: state.bedtimeLocked,
    });
  }, [loading, state.enabled, state.displayName, state.avatarUrl, state.bedtimeLocked, onBuddyInfoChange]);

  // Trigger celebration halo glow when App notifies of coin award via WS
  useEffect(() => {
    if (celebrationNonce > 0) {
      triggerCelebrationGlow();
    }
  }, [celebrationNonce, triggerCelebrationGlow]);

  // Gentle resilience polling while backend reports isThinking === true
  useEffect(() => {
    if (!state.isThinking || isOffline) return;
    const pollId = window.setInterval(() => {
      loadState();
    }, 1100);
    return () => window.clearInterval(pollId);
  }, [state.isThinking, isOffline, loadState]);

  // Refresh art gallery when My Art updates while picker is open
  useEffect(() => {
    if (!showArtPicker) return;
    fetchDeskFiles('My Art').then(({ files }) => {
      setArtFiles(files.filter((f) => f.extension === '.PNG'));
    });
  }, [artRefreshNonce, showArtPicker]);

  // Auto-scroll to latest message or thinking indicator
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [state.messages.length, state.isThinking, sending]);

  const stopReading = useCallback(() => {
    readAbortRef.current.cancelled = true;
    if (readAbortRef.current.timer !== null) {
      window.clearTimeout(readAbortRef.current.timer);
      readAbortRef.current = { cancelled: true, timer: null };
    }
    stopBrowserTts();
    setReadingMsgId(null);
    setActiveSentenceIdx(null);
  }, []);

  const stopVoiceInput = useCallback(() => {
    const rec = recognitionRef.current;
    if (rec) {
      try {
        rec.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
  }, []);

  // Clean unmount teardown
  useEffect(() => {
    return () => {
      stopReading();
      stopVoiceInput();
      if (celebrateTimerRef.current !== null) window.clearTimeout(celebrateTimerRef.current);
    };
  }, [stopReading, stopVoiceInput]);

  const displayName = state.displayName || 'Sparky';
  const buddyAvatarSrc = resolveLoopbackUrl(state.avatarUrl || '/assets/avatar-grokbot-pal.jpg');
  const isThinkingNow = state.isThinking || sending;
  const isNapping = !state.enabled || state.bedtimeLocked;
  const isHourlyLimitReached = !isNapping && state.remainingThisHour <= 0;

  // Ensure all 5 iconic Adventure Starter Cards are available (including Show My Art)
  const starterCards: GrokbotStarterPrompt[] = useMemo(() => {
    const base = state.starterPrompts.length > 0 ? [...state.starterPrompts] : [...DEFAULT_GROKBOT_STARTERS];
    const hasArtCard = base.some((c) => c.id === 'show-my-art' || /art/i.test(c.title));
    if (!hasArtCard) {
      const artStarter = DEFAULT_GROKBOT_STARTERS.find((s) => s.id === 'show-my-art');
      if (artStarter) base.push(artStarter);
    }
    return base.slice(0, 5);
  }, [state.starterPrompts]);

  // Active suggested replies: top-level state first, else latest bot message's chips
  const suggestedReplies = useMemo(() => {
    if (state.suggestedReplies.length > 0) return state.suggestedReplies;
    for (let i = state.messages.length - 1; i >= 0; i--) {
      const m = state.messages[i];
      if (m.role === 'bot' && m.suggestedReplies.length > 0) return m.suggestedReplies;
    }
    return [];
  }, [state.suggestedReplies, state.messages]);

  const openArtPicker = useCallback(async () => {
    uiSfx.clickThunk();
    const next = !showArtPicker;
    setShowArtPicker(next);
    if (next) {
      const { files } = await fetchDeskFiles('My Art');
      setArtFiles(files.filter((f) => f.extension === '.PNG'));
    }
  }, [showArtPicker]);

  const handleSend = useCallback(
    async (overrideText?: string, overrideArt?: DeskFileEntry | null) => {
      if (isNapping || isHourlyLimitReached || isThinkingNow) return;
      const artToSend = overrideArt !== undefined ? overrideArt : selectedArt;
      const rawText = (overrideText !== undefined ? overrideText : draftText).trim();
      const textToSend =
        rawText || (artToSend ? `Look at my drawing ${artToSend.name}! What adventure do you see?` : '');

      if (!textToSend) {
        uiSfx.lockedRattle();
        setComposerHint(`✏️ Type a fun question for ${displayName}, or tap a glowing star chip!`);
        return;
      }

      stopVoiceInput();
      setComposerHint(null);
      setShowArtPicker(false);
      setSending(true);
      if (overrideText === undefined) setDraftText('');
      setSelectedArt(null);

      // Optimistic kid bubble for instant joyful responsiveness
      const optimisticId = `local-kid-${Date.now()}`;
      const optimisticKidMsg: GrokbotMessage = {
        id: optimisticId,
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
        messages: [...prev.messages, optimisticKidMsg],
      }));

      const res = await sendGrokbotMessage({
        text: textToSend,
        artUrl: artToSend?.previewImageUrl,
        artName: artToSend?.name,
      });

      if (res.offline) {
        // Offline standalone preview fallback
        window.setTimeout(() => {
          const mock = generateOfflineSparkyReply(textToSend, artToSend?.name);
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
        }, 420);
        return;
      }

      if (!res.ok) {
        uiSfx.lockedRattle();
        setComposerHint(res.error ?? `${displayName} needs a tiny breather — try again in a moment!`);
        if (res.state) {
          setState(res.state);
        } else {
          await loadState();
        }
        setSending(false);
        return;
      }

      if (typeof res.coinsAwarded === 'number' && res.coinsAwarded > 0) {
        triggerCelebrationGlow();
        uiSfx.coinMintFanfare();
        if (typeof res.balance === 'number') {
          onCoinsUpdated?.(res.balance, res.coinsAwarded, `${displayName} Curiosity Bonus!`);
        }
        onNotify(`✨ +${res.coinsAwarded} Magic Coins! Great curious question for ${displayName}!`);
      }

      if (res.state) {
        setState(res.state);
      } else {
        await loadState();
      }
      setSending(false);
    },
    [
      isNapping,
      isHourlyLimitReached,
      isThinkingNow,
      selectedArt,
      draftText,
      displayName,
      stopVoiceInput,
      loadState,
      triggerCelebrationGlow,
      onCoinsUpdated,
      onNotify,
    ]
  );

  const handleInterrupt = useCallback(async () => {
    uiSfx.clickThunk();
    const res = await interruptGrokbotRun();
    setSending(false);
    if (res.state) {
      setState(res.state);
    } else if (res.offline) {
      setState((prev) => ({ ...prev, isThinking: false }));
    } else {
      await loadState();
    }
    setComposerHint(`⏹️ Okay! ${displayName} paused — ask anything else whenever you're ready!`);
  }, [displayName, loadState]);

  const handleStarterClick = useCallback(
    async (card: GrokbotStarterPrompt) => {
      if (isNapping || isHourlyLimitReached || isThinkingNow) return;
      if (card.id === 'show-my-art' || /show my art/i.test(card.title)) {
        if (selectedArt) {
          uiSfx.clickThunk();
          await handleSend(`Look at my drawing ${selectedArt.name}! What story does it remind you of?`, selectedArt);
          return;
        }
        uiSfx.clickThunk();
        const { files } = await fetchDeskFiles('My Art');
        const pngs = files.filter((f) => f.extension === '.PNG');
        setArtFiles(pngs);
        if (pngs.length > 0) {
          setShowArtPicker(true);
          setComposerHint(`🎨 Pick one of your drawings below to show ${displayName}!`);
        } else {
          await handleSend(card.prompt);
        }
        return;
      }
      uiSfx.clickThunk();
      await handleSend(card.prompt);
    },
    [isNapping, isHourlyLimitReached, isThinkingNow, selectedArt, handleSend, displayName]
  );

  const handleReadMessage = useCallback(
    (msg: GrokbotMessage) => {
      uiSfx.clickThunk();
      if (readingMsgId === msg.id) {
        stopReading();
        return;
      }
      stopReading();

      const sentences = splitSentences(msg.textSanitized);
      if (sentences.length === 0) return;

      const spokenFull = msg.textSanitized.replace(/\[link hidden by Parent\]/gi, 'link hidden by parent');
      postTts(spokenFull);

      const token = { cancelled: false, timer: null as number | null };
      readAbortRef.current = token;
      setReadingMsgId(msg.id);

      const speakIndex = (idx: number) => {
        if (token.cancelled || idx >= sentences.length) {
          setReadingMsgId(null);
          setActiveSentenceIdx(null);
          return;
        }
        setActiveSentenceIdx(idx);
        const sentenceText = sentences[idx].replace(/\[link hidden by Parent\]/gi, 'link hidden by parent');
        const estimatedMs = Math.max(1300, Math.min(5200, sentenceText.split(/\s+/).length * 360));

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

        token.timer = window.setTimeout(advance, estimatedMs + 550);

        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          try {
            window.speechSynthesis.cancel();
            const utt = new SpeechSynthesisUtterance(sentenceText);
            utt.rate = 0.92;
            utt.pitch = 1.08;
            utt.onend = () => window.setTimeout(advance, 160);
            utt.onerror = () => window.setTimeout(advance, Math.min(estimatedMs, 1400));
            window.speechSynthesis.speak(utt);
          } catch {
            // safety timer advances cleanly
          }
        }
      };

      speakIndex(0);
    },
    [readingMsgId, stopReading]
  );

  const handleUseInStory = useCallback(
    (msg: GrokbotMessage) => {
      uiSfx.coinMintFanfare();
      const cleanedIdea = msg.textSanitized
        .replace(/\[link hidden by Parent\]/gi, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
      const suggestedTitle = deriveStoryTitle(cleanedIdea, displayName);
      const draftForWriter = `${cleanedIdea}\n\nAnd then `;
      onSendToStoryWriter(draftForWriter, suggestedTitle);
    },
    [displayName, onSendToStoryWriter]
  );

  const startVoiceInput = useCallback(() => {
    if (isNapping || isHourlyLimitReached || isThinkingNow) return;
    if (isListening) {
      uiSfx.clickThunk();
      stopVoiceInput();
      return;
    }
    uiSfx.clickThunk();
    const SpeechCtor = getSpeechRecognitionCtor();
    if (!SpeechCtor) {
      setComposerHint(`🎙️ Voice typing isn't turned on in this browser — you can type or tap a golden reply chip!`);
      return;
    }

    try {
      const rec = new SpeechCtor();
      rec.continuous = false;
      rec.interimResults = true;
      rec.lang = 'en-US';
      draftBeforeVoiceRef.current = draftText.trim();
      micStartedAtRef.current = Date.now();
      recognitionRef.current = rec;
      setIsListening(true);
      setComposerHint(`🎙️ Listening! Speak your question for ${displayName}...`);

      rec.onresult = (ev) => {
        let spoken = '';
        for (let i = 0; i < ev.results.length; i++) {
          spoken += ev.results[i]?.[0]?.transcript ?? '';
        }
        const prefix = draftBeforeVoiceRef.current;
        const combined = prefix ? `${prefix} ${spoken.trim()}` : spoken.trim();
        setDraftText(combined);
      };

      rec.onerror = () => {
        setIsListening(false);
        recognitionRef.current = null;
        setComposerHint(`🎙️ Couldn't hear a microphone — you can type or tap a golden reply chip!`);
      };

      rec.onend = () => {
        setIsListening(false);
        recognitionRef.current = null;
        setComposerHint(null);
      };

      rec.start();
    } catch {
      setIsListening(false);
      recognitionRef.current = null;
      setComposerHint(`🎙️ Voice typing isn't ready right now — you can type or tap a golden reply chip!`);
    }
  }, [isNapping, isHourlyLimitReached, isThinkingNow, isListening, stopVoiceInput, draftText, displayName]);

  const statusSubtitle = state.bedtimeLocked
    ? 'Bedtime stars are shining... 🌙'
    : !state.enabled
      ? 'Taking a cozy nap... 😴'
      : isThinkingNow
        ? 'Thinking up something awesome... ✨'
        : isHourlyLimitReached
          ? 'Recharging magic stars... ⏳'
          : 'Ready to explore! 🌟';

  return (
    <div
      data-testid="grokbot-pal"
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: 9,
        padding: 12,
        background: 'linear-gradient(180deg, #FDF5DE 0%, #F6E4B9 100%)',
        color: '#4A2B0B',
        border: '3px dashed #CFA04B',
        borderRadius: 14,
        boxSizing: 'border-box',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {/* 1. Storybook Observatory Header (Strictly 1 Parent-Pinned Buddy — Zero Switcher / Settings / URLs) */}
      <header
        data-testid="grokbot-header"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          padding: '10px 14px',
          borderRadius: 16,
          background: 'linear-gradient(135deg, #27345E 0%, #3A4B80 58%, #4F3E6E 100%)',
          border: '3px solid #D5A243',
          boxShadow: '0 6px 16px rgba(34, 24, 58, 0.24), inset 0 1px 0 rgba(255, 248, 214, 0.35)',
          color: '#FFFDF5',
          position: 'relative',
          flexShrink: 0,
        }}
      >
        {/* Circular Gold-Framed Portrait + Animated Starry Mood Halo */}
        <div
          data-testid="grokbot-mood-halo"
          className={`xploreos-buddy-halo ${isThinkingNow ? 'xploreos-buddy-thinking' : ''} ${isCelebrating ? 'celebrating' : ''}`}
          style={{ flexShrink: 0 }}
        >
          <img
            src={buddyAvatarSrc}
            alt={displayName}
            style={{
              width: 56,
              height: 56,
              borderRadius: '50%',
              objectFit: 'cover',
              border: '3px solid #FFFDF6',
              display: 'block',
              background: '#FFF7DF',
            }}
          />
        </div>

        {/* Single Parent-Pinned Buddy Name & Kid-Friendly Status Subtitle */}
        <div style={{ minWidth: 0, flex: 1 }}>
          <div
            data-testid="grokbot-buddy-name"
            style={{
              fontWeight: 900,
              fontSize: 19,
              letterSpacing: 0.7,
              color: '#FEF3C7',
              textShadow: '0 2px 4px rgba(15, 23, 42, 0.45)',
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              flexWrap: 'wrap',
            }}
          >
            <span>✨ {formatBuddyHeading(displayName)}</span>
          </div>
          <div
            data-testid="grokbot-status-subtitle"
            style={{
              fontSize: 13,
              fontWeight: 800,
              color: '#DBEAFE',
              marginTop: 2,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <span
              style={{
                width: 9,
                height: 9,
                borderRadius: '50%',
                background: isNapping ? '#F59E0B' : isThinkingNow ? '#38BDF8' : '#4ADE80',
                boxShadow: isNapping
                  ? '0 0 8px #F59E0B'
                  : isThinkingNow
                    ? '0 0 10px #38BDF8'
                    : '0 0 10px #4ADE80',
                display: 'inline-block',
                flexShrink: 0,
              }}
            />
            <span>{statusSubtitle}</span>
            {isOffline && (
              <span style={{ fontSize: 11, opacity: 0.8, marginLeft: 4 }}>(Preview)</span>
            )}
          </div>
        </div>

        {/* Remaining Questions Badge */}
        <div
          data-testid="grokbot-remaining-badge"
          style={{
            background:
              state.remainingThisHour <= 3
                ? 'linear-gradient(180deg, #FEF3C7 0%, #FCD34D 100%)'
                : 'linear-gradient(180deg, #FFF9DB 0%, #F6D273 100%)',
            color: '#4A2B0B',
            border: '2.5px solid #C8963E',
            borderRadius: 999,
            padding: '5px 13px',
            fontSize: 12,
            fontWeight: 900,
            whiteSpace: 'nowrap',
            flexShrink: 0,
            boxShadow: '0 3px 0 #9D6E21',
          }}
        >
          ⭐ {state.remainingThisHour} left this hour
        </div>
      </header>

      {/* 2. Adventure Starter Cards (Hero Strip) */}
      <div
        data-testid="grokbot-starter-strip"
        aria-label="Adventure Starters"
        style={{
          display: 'flex',
          gap: 8,
          overflowX: 'auto',
          padding: '2px 2px 5px 2px',
          flexShrink: 0,
        }}
      >
        {starterCards.map((card) => (
          <button
            key={card.id}
            type="button"
            data-testid={`grokbot-starter-${card.id}`}
            className="xploreos-starter-card"
            disabled={isNapping || isHourlyLimitReached || isThinkingNow}
            onMouseEnter={() => uiSfx.hoverPop()}
            onClick={() => handleStarterClick(card)}
            style={{ borderBottomColor: card.accent || '#D5A243' }}
          >
            <span style={{ fontSize: 17, lineHeight: 1 }}>{card.emoji}</span>
            <span>{card.title}</span>
          </button>
        ))}
      </div>

      {/* 3. Warm Storybook Chat Canvas */}
      <section
        data-testid="grokbot-chat-canvas"
        aria-label={`Chat with ${displayName}`}
        style={{
          flex: 1,
          minHeight: 120,
          overflowY: 'auto',
          background: 'linear-gradient(180deg, #FFFDF8 0%, #FDF8EA 100%)',
          border: '3px solid #D5B16A',
          borderRadius: 16,
          padding: '12px 14px',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          boxShadow: 'inset 0 2px 8px rgba(120, 78, 22, 0.08)',
        }}
      >
        {loading ? (
          <div style={{ margin: 'auto', fontWeight: 900, fontSize: 15, color: '#8A5D20' }}>
            ✨ Waking up {displayName}...
          </div>
        ) : (
          state.messages.map((msg) => {
            const isBot = msg.role === 'bot';
            const sentences = isBot ? splitSentences(msg.textSanitized) : [];
            const isReadingThis = readingMsgId === msg.id;

            return (
              <div
                key={msg.id}
                data-testid={`grokbot-msg-${msg.role}`}
                style={{
                  display: 'flex',
                  flexDirection: isBot ? 'row' : 'row-reverse',
                  alignItems: 'flex-end',
                  gap: 9,
                }}
              >
                {/* Mini Avatar */}
                {isBot ? (
                  <img
                    src={buddyAvatarSrc}
                    alt={displayName}
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: '50%',
                      objectFit: 'cover',
                      border: '2.5px solid #D5A243',
                      background: '#FFF7DF',
                      flexShrink: 0,
                      boxShadow: '0 2px 6px rgba(74, 43, 11, 0.18)',
                    }}
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: '50%',
                      background: 'linear-gradient(180deg, #60A5FA 0%, #2563EB 100%)',
                      border: '2.5px solid #1D4ED8',
                      color: '#fff',
                      fontSize: 16,
                      fontWeight: 900,
                      display: 'grid',
                      placeItems: 'center',
                      flexShrink: 0,
                      boxShadow: '0 2px 6px rgba(29, 78, 216, 0.25)',
                    }}
                  >
                    ⭐
                  </div>
                )}

                {/* Storybook Speech Bubble */}
                <div
                  style={{
                    maxWidth: '82%',
                    background: isBot
                      ? 'linear-gradient(180deg, #FFFDF9 0%, #FFF4D4 100%)'
                      : 'linear-gradient(180deg, #E6F5FF 0%, #C6E7FF 100%)',
                    border: isBot ? '2.5px solid #D5A243' : '2.5px solid #4CA7FF',
                    borderRadius: isBot ? '18px 18px 18px 6px' : '18px 18px 6px 18px',
                    padding: '10px 14px',
                    boxShadow: isBot
                      ? '0 4px 0 rgba(181, 129, 41, 0.28), 0 6px 14px rgba(74, 43, 11, 0.08)'
                      : '0 4px 0 rgba(37, 99, 235, 0.22), 0 6px 14px rgba(29, 78, 216, 0.08)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  {/* Bubble Label + Curiosity Coins Badge */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 900,
                        letterSpacing: 0.5,
                        color: isBot ? '#8A5D20' : '#1E40AF',
                      }}
                    >
                      {isBot ? `✨ ${displayName.toUpperCase()}` : '🌟 EXPLORER'}
                    </span>
                    {msg.coinsAwarded > 0 && (
                      <span
                        data-testid="grokbot-coins-badge"
                        style={{
                          background: 'linear-gradient(180deg, #FFE878 0%, #F2B22C 100%)',
                          border: '2px solid #B5740A',
                          color: '#4A2604',
                          borderRadius: 999,
                          padding: '1px 9px',
                          fontSize: 11,
                          fontWeight: 900,
                        }}
                      >
                        🪙 +{msg.coinsAwarded} Curiosity Coins!
                      </span>
                    )}
                  </div>

                  {/* Message Text (with sentence-level #FEF08A highlighting + amber CDR link pills) */}
                  <div
                    style={{
                      fontSize: 16,
                      lineHeight: 1.55,
                      fontWeight: 700,
                      color: isBot ? '#341E09' : '#122B52',
                      wordBreak: 'break-word',
                    }}
                  >
                    {isBot && sentences.length > 0
                      ? sentences.map((sentence, idx) => {
                          const highlighted = isReadingThis && activeSentenceIdx === idx;
                          return (
                            <span
                              key={idx}
                              data-highlighted={highlighted ? 'true' : 'false'}
                              style={{
                                background: highlighted ? '#FEF08A' : 'transparent',
                                borderRadius: 6,
                                padding: highlighted ? '2px 5px' : '0 1px',
                                marginRight: 4,
                                transition: 'background 150ms ease',
                              }}
                            >
                              {renderSanitizedSentence(sentence)}
                            </span>
                          );
                        })
                      : renderSanitizedSentence(msg.textSanitized)}
                  </div>

                  {/* Inline Gold-Framed .webp / My Art Picture Cards & Audio Attachments */}
                  {msg.attachments.length > 0 && (
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 2 }}>
                      {msg.attachments.map((att, idx) =>
                        att.type === 'image' ? (
                          <div
                            key={`${msg.id}-att-${idx}`}
                            style={{
                              background: '#FFFFFF',
                              border: '3px solid #D5A243',
                              borderRadius: 12,
                              padding: 6,
                              boxShadow: '0 4px 10px rgba(59, 36, 12, 0.16)',
                              maxWidth: 210,
                            }}
                          >
                            <img
                              src={resolveLoopbackUrl(att.localUrl)}
                              alt={att.caption || att.filename}
                              style={{
                                width: 176,
                                maxHeight: 128,
                                objectFit: 'cover',
                                borderRadius: 8,
                                display: 'block',
                              }}
                            />
                            <div
                              style={{
                                fontSize: 11,
                                fontWeight: 900,
                                color: '#6E4615',
                                marginTop: 4,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              🖼️ {att.caption || att.filename}
                            </div>
                          </div>
                        ) : (
                          <div
                            key={`${msg.id}-att-${idx}`}
                            style={{
                              background: '#FEF7DF',
                              border: '2px solid #C8963E',
                              borderRadius: 12,
                              padding: '6px 8px',
                            }}
                          >
                            <div style={{ fontSize: 11, fontWeight: 900, marginBottom: 4 }}>
                              🔊 {att.caption || att.filename}
                            </div>
                            <audio controls src={resolveLoopbackUrl(att.localUrl)} style={{ width: 190, height: 32 }} />
                          </div>
                        )
                      )}
                    </div>
                  )}

                  {/* Two Tactile Action Pills on Every Bot Reply: READ TO ME + USE IN STORY */}
                  {isBot && msg.status !== 'streaming' && (
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
                      <button
                        type="button"
                        data-testid="grokbot-read-btn"
                        className="xploreos-pill-btn xploreos-pill-blue"
                        onMouseEnter={() => uiSfx.hoverPop()}
                        onClick={() => handleReadMessage(msg)}
                        style={{ padding: '4px 11px', fontSize: 12 }}
                      >
                        {isReadingThis ? '⏹️ STOP READING' : '🔊 READ TO ME'}
                      </button>
                      <button
                        type="button"
                        data-testid="grokbot-use-story-btn"
                        className="xploreos-pill-btn"
                        onMouseEnter={() => uiSfx.hoverPop()}
                        onClick={() => handleUseInStory(msg)}
                        style={{ padding: '4px 11px', fontSize: 12 }}
                      >
                        📖 USE IN STORY
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}

        {/* Thinking Animated Bouncing Stars + Tactile STOP Button */}
        {isThinkingNow && (
          <div
            data-testid="grokbot-thinking-indicator"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <img
              src={buddyAvatarSrc}
              alt={displayName}
              style={{
                width: 36,
                height: 36,
                borderRadius: '50%',
                objectFit: 'cover',
                border: '2.5px solid #38BDF8',
                flexShrink: 0,
              }}
            />
            <div
              style={{
                background: 'linear-gradient(180deg, #FFFDF7 0%, #FEF3C7 100%)',
                border: '2.5px solid #D5A243',
                borderRadius: '18px 18px 18px 6px',
                padding: '9px 14px',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                boxShadow: '0 4px 12px rgba(74, 43, 11, 0.12)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 900, fontSize: 14, color: '#6E4615' }}>
                <span className="xploreos-buddy-star-bounce" style={{ animationDelay: '0ms', fontSize: 17 }}>
                  ✨
                </span>
                <span className="xploreos-buddy-star-bounce" style={{ animationDelay: '180ms', fontSize: 17 }}>
                  ⭐
                </span>
                <span className="xploreos-buddy-star-bounce" style={{ animationDelay: '360ms', fontSize: 17 }}>
                  🌟
                </span>
                <span style={{ marginLeft: 4 }}>{displayName} is thinking...</span>
              </div>
              <button
                type="button"
                data-testid="grokbot-stop-btn"
                className="xploreos-pill-btn xploreos-pill-danger"
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={handleInterrupt}
                style={{ padding: '4px 11px', fontSize: 12 }}
              >
                ⏹️ STOP
              </button>
            </div>
          </div>
        )}

        <div ref={chatEndRef} />
      </section>

      {/* 4. 1-Click Suggested Reply Chips */}
      {suggestedReplies.length > 0 && !isNapping && (
        <div
          data-testid="grokbot-suggested-replies"
          aria-label="Quick Reply Ideas"
          style={{
            display: 'flex',
            gap: 8,
            overflowX: 'auto',
            padding: '2px 2px 4px 2px',
            flexShrink: 0,
          }}
        >
          {suggestedReplies.map((chip, idx) => (
            <button
              key={`${chip}-${idx}`}
              type="button"
              data-testid={`grokbot-reply-chip-${idx}`}
              className={`xploreos-reply-chip ${idx % 2 === 1 ? 'teal' : ''}`}
              disabled={isThinkingNow || isHourlyLimitReached}
              onMouseEnter={() => uiSfx.hoverPop()}
              onClick={() => {
                uiSfx.clickThunk();
                handleSend(chip);
              }}
            >
              <span>{idx % 2 === 1 ? '🌟' : '✨'}</span>
              <span>{chip}</span>
            </button>
          ))}
        </div>
      )}

      {/* 5. Kid-Friendly Multimodal Composer */}
      <section
        style={{
          background: '#FDF7E7',
          border: '3px solid #D1A451',
          borderRadius: 16,
          padding: '9px 11px',
          display: 'flex',
          flexDirection: 'column',
          gap: 7,
          position: 'relative',
          flexShrink: 0,
        }}
      >
        {/* Cozy Hourly Limit Notice (no harsh red error box) */}
        {isHourlyLimitReached && (
          <div
            data-testid="grokbot-hourly-limit-notice"
            style={{
              background: 'linear-gradient(90deg, #FEF3C7 0%, #FDE68A 100%)',
              border: '2px solid #D97706',
              borderRadius: 12,
              padding: '7px 12px',
              fontSize: 13,
              fontWeight: 800,
              color: '#5B340B',
            }}
          >
            🌟 Woah, great curiosity! {displayName} answered all {state.maxMessagesPerHour} questions for this hour —
            try Story Writer or a Learn Game while {displayName} recharges!
          </div>
        )}

        {/* Friendly Composer Hint (Voice status / gentle prompt) */}
        {composerHint && !isHourlyLimitReached && (
          <div
            data-testid="grokbot-composer-hint"
            style={{
              background: '#E0F2FE',
              border: '2px solid #38BDF8',
              borderRadius: 10,
              padding: '5px 10px',
              fontSize: 12,
              fontWeight: 800,
              color: '#1E3A5F',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <span>{composerHint}</span>
            <button
              type="button"
              onClick={() => setComposerHint(null)}
              style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontWeight: 900, color: '#1E3A5F' }}
            >
              ✕
            </button>
          </div>
        )}

        {/* Attached My Art Preview Chip */}
        {selectedArt && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div
              data-testid="grokbot-selected-art-chip"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                background: '#FFF2CC',
                border: '2px solid #D5A243',
                borderRadius: 12,
                padding: '4px 10px',
                fontSize: 12,
                fontWeight: 900,
                color: '#4A2B0B',
              }}
            >
              <img
                src={resolveLoopbackUrl(selectedArt.previewImageUrl)}
                alt={selectedArt.name}
                style={{ width: 28, height: 28, borderRadius: 6, objectFit: 'cover', border: '1.5px solid #C8963E' }}
              />
              <span>🎨 {selectedArt.name}</span>
              <button
                type="button"
                aria-label="Remove attached drawing"
                onClick={() => {
                  uiSfx.clickThunk();
                  setSelectedArt(null);
                }}
                style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontWeight: 900, fontSize: 13 }}
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {/* Visual My Art Picker Popover */}
        {showArtPicker && (
          <div
            data-testid="grokbot-art-picker"
            className="xploreos-save-sheet"
            style={{
              position: 'absolute',
              bottom: 'calc(100% + 8px)',
              left: 0,
              right: 0,
              background: '#FFFDF6',
              border: '3px solid #C8963E',
              borderRadius: 16,
              padding: 12,
              boxShadow: '0 14px 30px rgba(45, 25, 5, 0.3)',
              zIndex: 25,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span style={{ fontWeight: 900, fontSize: 13, color: '#4A2B0B' }}>
                🎨 Pick a Drawing from My Art to Show {displayName}!
              </span>
              <button
                type="button"
                className="xploreos-menu-item"
                onClick={() => setShowArtPicker(false)}
                style={{ fontSize: 12 }}
              >
                ✕ Close
              </button>
            </div>
            {artFiles.length === 0 ? (
              <div style={{ fontSize: 12, fontWeight: 700, color: '#7D511B' }}>
                No drawings in My Art/ yet — paint something fun in My Art first!
              </div>
            ) : (
              <div style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 4 }}>
                {artFiles.map((art) => (
                  <button
                    key={art.name}
                    type="button"
                    data-testid={`grokbot-art-option-${art.name}`}
                    className="xploreos-finder-card"
                    onMouseEnter={() => uiSfx.hoverPop()}
                    onClick={() => {
                      uiSfx.clickThunk();
                      setSelectedArt(art);
                      setShowArtPicker(false);
                      setComposerHint(`🎨 Attached ${art.name}! Tap ✨ ASK! to share it with ${displayName}!`);
                      inputRef.current?.focus();
                    }}
                    style={{ minWidth: 96, padding: 6 }}
                  >
                    <img
                      src={resolveLoopbackUrl(art.previewImageUrl)}
                      alt={art.name}
                      style={{
                        width: 74,
                        height: 56,
                        objectFit: 'cover',
                        borderRadius: 8,
                        border: '2px solid #D5A243',
                      }}
                    />
                    <span style={{ fontSize: 11, fontWeight: 900, color: '#4A2B0B' }}>{art.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Composer Controls Row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'nowrap' }}>
          <button
            type="button"
            data-testid="grokbot-add-art-btn"
            className="xploreos-pill-btn xploreos-pill-orange"
            disabled={isNapping || isHourlyLimitReached || isThinkingNow}
            onMouseEnter={() => uiSfx.hoverPop()}
            onClick={openArtPicker}
            style={{ padding: '7px 11px', fontSize: 13, whiteSpace: 'nowrap', flexShrink: 0 }}
            title="Share a drawing from My Art"
          >
            🎨 ADD ART
          </button>

          <button
            type="button"
            data-testid="grokbot-mic-btn"
            className={`xploreos-pill-btn ${isListening ? 'xploreos-pill-danger xploreos-mic-listening' : ''}`}
            disabled={isNapping || isHourlyLimitReached || isThinkingNow}
            onMouseEnter={() => uiSfx.hoverPop()}
            onPointerDown={() => {
              if (!isListening) {
                micStartedOnDownRef.current = true;
                startVoiceInput();
              } else {
                micStartedOnDownRef.current = false;
              }
            }}
            onPointerUp={() => {
              if (isListening && micStartedOnDownRef.current && Date.now() - micStartedAtRef.current > 450) {
                micStartedOnDownRef.current = false;
                stopVoiceInput();
              }
            }}
            onClick={() => {
              if (micStartedOnDownRef.current) {
                micStartedOnDownRef.current = false;
                return;
              }
              if (isListening) {
                uiSfx.clickThunk();
                stopVoiceInput();
              } else {
                startVoiceInput();
              }
            }}
            style={{ padding: '7px 11px', fontSize: 13, whiteSpace: 'nowrap', flexShrink: 0 }}
            title="Hold to speak your question (or tap to start and stop)"
          >
            {isListening ? '🎙️ LISTENING...' : '🎙️ HOLD TO TALK'}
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
                handleSend();
              }
            }}
            placeholder={`Ask ${displayName} anything...`}
            className="xploreos-story-input"
            style={{
              flex: 1,
              minWidth: 120,
              borderRadius: 14,
              border: '2.5px solid #D5B87A',
              background: '#FFFDF9',
              padding: '9px 14px',
              fontSize: 15,
              fontWeight: 800,
              color: '#341E09',
              outline: 'none',
              fontFamily: 'inherit',
            }}
          />

          <button
            type="button"
            data-testid="grokbot-send-btn"
            className="xploreos-pill-btn xploreos-pill-green"
            disabled={isNapping || isHourlyLimitReached || isThinkingNow}
            onMouseEnter={() => uiSfx.hoverPop()}
            onClick={() => {
              uiSfx.clickThunk();
              handleSend();
            }}
            style={{ padding: '8px 16px', fontSize: 14, whiteSpace: 'nowrap', flexShrink: 0 }}
          >
            ✨ ASK!
          </button>
        </div>
      </section>

      {/* 6. Cozy Paused / Bedtime Overlay Card (Zero harsh red errors!) */}
      {isNapping && (
        <div
          data-testid="grokbot-nap-overlay"
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(39, 52, 94, 0.58)',
            backdropFilter: 'blur(5px)',
            display: 'grid',
            placeItems: 'center',
            padding: 20,
            zIndex: 35,
          }}
        >
          <div
            className="xploreos-save-sheet"
            style={{
              width: 440,
              maxWidth: '92%',
              background: 'linear-gradient(180deg, #FFFDF7 0%, #F9EAC3 100%)',
              border: '4px solid #D5A243',
              borderRadius: 24,
              padding: '24px 26px',
              textAlign: 'center',
              color: '#4A2B0B',
              boxShadow: '0 22px 50px rgba(24, 16, 40, 0.45)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <div style={{ position: 'relative' }}>
              <img
                src={buddyAvatarSrc}
                alt={displayName}
                style={{
                  width: 88,
                  height: 88,
                  borderRadius: '50%',
                  objectFit: 'cover',
                  border: '4px solid #D5A243',
                  boxShadow: '0 6px 18px rgba(74, 43, 11, 0.22)',
                }}
              />
              <span
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  top: -6,
                  right: -10,
                  fontSize: 28,
                }}
              >
                🌙
              </span>
            </div>
            <h2 style={{ margin: 0, fontSize: 22, fontWeight: 900 }}>
              ✨ {displayName} is taking a nap!
            </h2>
            <p style={{ margin: 0, fontSize: 15, fontWeight: 700, lineHeight: 1.5, color: '#6E4615' }}>
              {state.bedtimeLocked
                ? `The sleepy bedtime stars are out right now! Check back soon or ask a Parent!`
                : `Check back soon or ask a Parent! You can still write stories in Story Writer or explore My Desk.`}
            </p>
            <div
              style={{
                background: '#FEF3C7',
                border: '2px solid #E5A93B',
                borderRadius: 999,
                padding: '5px 14px',
                fontSize: 12,
                fontWeight: 900,
                color: '#78350F',
              }}
            >
              {state.bedtimeLocked ? '🌙 Bedtime Quiet Hours Active' : '😴 Paused Safely by Parent'}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
