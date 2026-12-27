import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DeskFileEntry, GrokbotKidState, GrokbotMessage, GrokbotThread } from '@xploreos/shared';
import {
  createGrokbotThread,
  deleteGrokbotThread,
  fetchDeskFiles,
  fetchGrokbotState,
  interruptGrokbotRun,
  sendGrokbotMessage,
  speakText,
  startDictation,
  stopAllSpeech,
  stopDictation,
} from '../../utils/api';
import { uiSfx } from '../../utils/sound-fx';
import { subscribeCompassStream, type CompassStreamUpdate } from '../../utils/compass-stream-bus';
import {
  DEFAULT_FALLBACK_STATE,
  DEFAULT_FALLBACK_THREAD_ID,
  deriveStoryTitle,
  generateOfflineReply,
  splitSentences,
  type GrokbotPalProps,
  type QaBlock,
} from './types';

export function useCompassChat({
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
}: Pick<
  GrokbotPalProps,
  | 'displayNameOverride'
  | 'refreshNonce'
  | 'artRefreshNonce'
  | 'streamUpdate'
  | 'dictation'
  | 'onDictationTranscript'
  | 'onBuddyInfoChange'
  | 'onCoinsUpdated'
  | 'onSendToStoryWriter'
  | 'onNotify'
>) {
  const [state, setState] = useState<GrokbotKidState>(DEFAULT_FALLBACK_STATE);
  const [loading, setLoading] = useState(true);
  const [isOffline, setIsOffline] = useState(false);
  const [showThreadsSidebar, setShowThreadsSidebar] = useState(true);
  const [threadBusy, setThreadBusy] = useState(false);
  const threadBusyRef = useRef(false);
  const stateSeqRef = useRef(0);
  const activeThreadIdRef = useRef<string | undefined>(DEFAULT_FALLBACK_STATE.activeThreadId);
  const offlineMessagesByThreadRef = useRef<Record<string, GrokbotMessage[]>>({
    [DEFAULT_FALLBACK_THREAD_ID]: DEFAULT_FALLBACK_STATE.messages,
  });

  const [draftText, setDraftText] = useState('');
  const [sending, setSending] = useState(false);
  const [composerHint, setComposerHint] = useState<string | null>(null);
  const [showArtPicker, setShowArtPicker] = useState(false);
  const [artFiles, setArtFiles] = useState<DeskFileEntry[]>([]);
  const [selectedArt, setSelectedArt] = useState<DeskFileEntry | null>(null);

  const [isTalking, setIsTalking] = useState(false);
  const talkStartedAtRef = useRef<number>(0);

  const [readingMsgId, setReadingMsgId] = useState<string | null>(null);
  const [activeSentenceIdx, setActiveSentenceIdx] = useState<number | null>(null);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const applyServerState = useCallback((next: GrokbotKidState) => {
    activeThreadIdRef.current = next.activeThreadId;
    setState(next);
  }, []);

  const loadState = useCallback(async (requestedThreadId?: string) => {
    const seq = ++stateSeqRef.current;
    const targetTid = requestedThreadId ?? activeThreadIdRef.current;
    const res = await fetchGrokbotState(targetTid === DEFAULT_FALLBACK_THREAD_ID ? undefined : targetTid);
    if (seq !== stateSeqRef.current) return;
    if (res.offline) {
      setIsOffline(true);
      setLoading(false);
      return;
    }
    applyServerState(res.state);
    setIsOffline(false);
    setLoading(false);
  }, [applyServerState]);

  useEffect(() => {
    if (threadBusyRef.current) return;
    void loadState();
  }, [loadState, refreshNonce]);

  const applyStreamUpdate = useCallback((update: CompassStreamUpdate) => {
    setState((prev) => {
      if (update.threadId && prev.activeThreadId && update.threadId !== prev.activeThreadId) return prev;
      const idx = prev.messages.findIndex((m) => m.id === update.messageId);
      const nextMessages = [...prev.messages];
      if (idx >= 0) {
        nextMessages[idx] = {
          ...nextMessages[idx],
          textSanitized: update.fullText,
          status: update.done ? 'complete' : 'streaming',
        };
      } else {
        nextMessages.push({
          id: update.messageId,
          threadId: update.threadId ?? prev.activeThreadId,
          role: 'bot',
          textSanitized: update.fullText,
          attachments: [],
          suggestedReplies: [],
          status: update.done ? 'complete' : 'streaming',
          coinsAwarded: 0,
          createdAt: new Date().toISOString(),
        });
      }
      return { ...prev, isThinking: !update.done, messages: nextMessages };
    });
    if (update.done) setSending(false);
  }, []);

  useEffect(() => {
    return subscribeCompassStream(applyStreamUpdate);
  }, [applyStreamUpdate]);

  useEffect(() => {
    if (!streamUpdate) return;
    applyStreamUpdate(streamUpdate);
  }, [applyStreamUpdate, streamUpdate]);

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

  const lastMessageTextLen = state.messages[state.messages.length - 1]?.textSanitized.length ?? 0;
  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [state.messages.length, lastMessageTextLen, state.isThinking]);

  const stopReading = useCallback(() => {
    stopAllSpeech();
    setReadingMsgId(null);
    setActiveSentenceIdx(null);
  }, []);

  useEffect(() => () => stopReading(), [stopReading]);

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

  const threads: GrokbotThread[] = useMemo(() => {
    if (Array.isArray(state.threads) && state.threads.length > 0) return state.threads;
    const fallbackId = state.activeThreadId || DEFAULT_FALLBACK_THREAD_ID;
    return [
      {
        id: fallbackId,
        title: 'General Chat',
        preview: state.messages[state.messages.length - 1]?.textSanitized?.slice(0, 64) ?? '',
        messageCount: state.messages.length,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ];
  }, [state.activeThreadId, state.messages, state.threads]);

  const activeThreadId = state.activeThreadId || threads[0]?.id || DEFAULT_FALLBACK_THREAD_ID;
  const activeThread = useMemo(() => threads.find((t) => t.id === activeThreadId) ?? threads[0], [activeThreadId, threads]);

  const handleCreateThread = useCallback(async () => {
    if (threadBusy || isThinkingNow) return;
    uiSfx.clickThunk();
    setComposerHint(null);
    if (isOffline) {
      const newId = `offline-${Date.now()}`;
      const nowIso = new Date().toISOString();
      const created: GrokbotThread = { id: newId, title: 'New Chat', preview: '', messageCount: 0, createdAt: nowIso, updatedAt: nowIso };
      offlineMessagesByThreadRef.current[newId] = [];
      activeThreadIdRef.current = newId;
      setState((prev) => ({ ...prev, activeThreadId: newId, threads: [created, ...(prev.threads ?? threads)], messages: [], suggestedReplies: [] }));
      inputRef.current?.focus();
      return;
    }
    threadBusyRef.current = true;
    setThreadBusy(true);
    const seq = ++stateSeqRef.current;
    const res = await createGrokbotThread();
    threadBusyRef.current = false;
    setThreadBusy(false);
    if (seq !== stateSeqRef.current) return;
    if (res.ok && res.state) {
      applyServerState(res.state);
      inputRef.current?.focus();
    } else if (res.error) setComposerHint(res.error);
  }, [applyServerState, isOffline, isThinkingNow, threadBusy, threads]);

  const handleSelectThread = useCallback(
    async (threadId: string) => {
      if (threadBusy || threadId === activeThreadId) return;
      uiSfx.clickThunk();
      stopReading();
      setComposerHint(null);
      if (isOffline) {
        const msgs = offlineMessagesByThreadRef.current[threadId] ?? [];
        activeThreadIdRef.current = threadId;
        setState((prev) => ({ ...prev, activeThreadId: threadId, messages: msgs, suggestedReplies: msgs.length > 0 ? prev.suggestedReplies : [] }));
        return;
      }
      threadBusyRef.current = true;
      setThreadBusy(true);
      await loadState(threadId);
      threadBusyRef.current = false;
      setThreadBusy(false);
    },
    [activeThreadId, isOffline, loadState, stopReading, threadBusy]
  );

  const handleDeleteThread = useCallback(
    async (threadId: string) => {
      if (threadBusy || isThinkingNow) return;
      uiSfx.clickThunk();
      stopReading();
      if (isOffline) {
        delete offlineMessagesByThreadRef.current[threadId];
        const remaining = threads.filter((t) => t.id !== threadId);
        if (remaining.length === 0) {
          const freshId = `offline-${Date.now()}`;
          const nowIso = new Date().toISOString();
          const fresh: GrokbotThread = { id: freshId, title: 'General Chat', preview: '', messageCount: 0, createdAt: nowIso, updatedAt: nowIso };
          offlineMessagesByThreadRef.current[freshId] = [];
          activeThreadIdRef.current = freshId;
          setState((prev) => ({ ...prev, activeThreadId: freshId, threads: [fresh], messages: [], suggestedReplies: [] }));
        } else {
          const nextId = remaining[0].id;
          activeThreadIdRef.current = nextId;
          setState((prev) => ({ ...prev, activeThreadId: nextId, threads: remaining, messages: offlineMessagesByThreadRef.current[nextId] ?? [] }));
        }
        return;
      }
      threadBusyRef.current = true;
      setThreadBusy(true);
      const seq = ++stateSeqRef.current;
      const res = await deleteGrokbotThread(threadId);
      threadBusyRef.current = false;
      setThreadBusy(false);
      if (seq !== stateSeqRef.current) return;
      if (res.ok && res.state) applyServerState(res.state);
      else if (res.error) setComposerHint(res.error);
    },
    [applyServerState, isOffline, isThinkingNow, stopReading, threadBusy, threads]
  );

  const handleSend = useCallback(
    async (overrideText?: string, overrideArt?: DeskFileEntry | null) => {
      if (isNapping || isHourlyLimitReached || isThinkingNow) return;
      const artToSend = overrideArt !== undefined ? overrideArt : selectedArt;
      const rawText = (overrideText !== undefined ? overrideText : draftText).trim();
      const textToSend = rawText || (artToSend ? `Look at my drawing ${artToSend.name}!` : '');
      if (!textToSend) return;

      const targetThreadId = activeThreadId;
      setComposerHint(null);
      setShowArtPicker(false);
      setSending(true);
      if (overrideText === undefined) setDraftText('');
      setSelectedArt(null);

      const optimisticKid: GrokbotMessage = {
        id: `local-kid-${Date.now()}`,
        threadId: targetThreadId,
        role: 'kid',
        textSanitized: textToSend,
        attachments: artToSend?.previewImageUrl ? [{ type: 'image', filename: artToSend.name, localUrl: artToSend.previewImageUrl }] : [],
        suggestedReplies: [],
        status: 'sent',
        coinsAwarded: 0,
        createdAt: new Date().toISOString(),
      };
      setState((prev) => ({ ...prev, isThinking: true, messages: [...prev.messages, optimisticKid] }));

      const res = await sendGrokbotMessage({
        text: textToSend,
        artUrl: artToSend?.previewImageUrl,
        artName: artToSend?.name,
        threadId: targetThreadId === DEFAULT_FALLBACK_THREAD_ID ? undefined : targetThreadId,
      });

      if (res.offline) {
        window.setTimeout(() => {
          const mock = generateOfflineReply(textToSend, artToSend?.name);
          const botMsg: GrokbotMessage = {
            id: `local-bot-${Date.now()}`,
            threadId: targetThreadId,
            role: 'bot',
            textSanitized: mock.reply,
            attachments: [],
            suggestedReplies: mock.suggestedReplies,
            status: 'complete',
            coinsAwarded: 0,
            createdAt: new Date().toISOString(),
          };
          setState((prev) => {
            const nextMsgs = [...prev.messages, botMsg];
            offlineMessagesByThreadRef.current[targetThreadId] = nextMsgs;
            const nextThreads = (prev.threads ?? threads).map((t) =>
              t.id === targetThreadId
                ? { ...t, title: t.title === 'New Chat' ? textToSend.slice(0, 32) : t.title, preview: mock.reply.slice(0, 64), messageCount: nextMsgs.length, updatedAt: new Date().toISOString() }
                : t
            );
            return { ...prev, isThinking: false, remainingThisHour: Math.max(0, prev.remainingThisHour - 1), threads: nextThreads, messages: nextMsgs, suggestedReplies: mock.suggestedReplies };
          });
          setSending(false);
        }, 320);
        return;
      }

      if (!res.ok) {
        uiSfx.lockedRattle();
        setComposerHint(res.error ?? `${displayName} needs a quick moment — try again soon.`);
        if (res.state) applyServerState(res.state);
        else await loadState(targetThreadId);
        setSending(false);
        return;
      }

      if (typeof res.coinsAwarded === 'number' && res.coinsAwarded > 0) {
        uiSfx.coinMintFanfare();
        if (typeof res.balance === 'number') onCoinsUpdated?.(res.balance, res.coinsAwarded, `${displayName} Curiosity Bonus`);
        onNotify(`+${res.coinsAwarded} Coins · Curiosity Bonus`);
      }

      if (res.state) applyServerState(res.state);
      else await loadState(targetThreadId);
      setSending(false);
    },
    [activeThreadId, applyServerState, displayName, draftText, isHourlyLimitReached, isNapping, isThinkingNow, loadState, onCoinsUpdated, onNotify, selectedArt, threads]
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
      if (readingMsgId === msg.id) { stopReading(); return; }
      const sentences = splitSentences(msg.textSanitized);
      if (sentences.length === 0) return;
      const cleanSentences = sentences.map((s) => s.replace(/\[link hidden by Parent\]/gi, 'link hidden by parent'));
      setReadingMsgId(msg.id);
      void speakText(cleanSentences.join(' '), {
        sentences: cleanSentences,
        onSentence: (idx) => setActiveSentenceIdx(idx),
        onEnd: () => { setReadingMsgId(null); setActiveSentenceIdx(null); },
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

  const stopHoldToTalk = useCallback(async () => {
    if (!isTalking) return;
    setIsTalking(false);
    const res = await stopDictation();
    if (res.ok && res.text?.trim()) {
      if (onDictationTranscript) onDictationTranscript(res.text.trim(), res.transcriptId, inputRef.current);
      else {
        setDraftText((prev) => (prev.trim() ? `${prev.trim()} ${res.text!.trim()}` : res.text!.trim()));
        inputRef.current?.focus();
      }
    }
  }, [isTalking, onDictationTranscript]);

  const startHoldToTalk = useCallback(async () => {
    if (isNapping || isHourlyLimitReached || isThinkingNow) return;
    if (isTalking) { void stopHoldToTalk(); return; }
    talkStartedAtRef.current = Date.now();
    setIsTalking(true);
    setComposerHint(null);
    const started = await startDictation();
    if (started.ok && !started.offline) return;
    setIsTalking(false);
    setComposerHint('Local dictation service is offline — type your question or try again.');
  }, [isHourlyLimitReached, isNapping, isTalking, isThinkingNow, stopHoldToTalk]);

  useEffect(() => {
    if (isTalking && dictation && (dictation.status === 'idle' || dictation.status === 'injected' || dictation.status === 'error')) {
      setIsTalking(false);
    }
  }, [dictation, isTalking]);

  const qaBlocks = useMemo<QaBlock[]>(() => {
    const blocks: QaBlock[] = [];
    for (const msg of state.messages) {
      if (msg.id.startsWith('mcp-audit-') || msg.id.startsWith('edu-audit-') || /^\s*\[mcp:/i.test(msg.textSanitized ?? '')) continue;
      if (msg.role === 'kid') blocks.push({ question: msg });
      else {
        const last = blocks[blocks.length - 1];
        if (last && !last.answer) last.answer = msg;
        else blocks.push({ answer: msg });
      }
    }
    return blocks;
  }, [state.messages]);

  return {
    state,
    loading,
    isOffline,
    showThreadsSidebar,
    setShowThreadsSidebar,
    threadBusy,
    draftText,
    setDraftText,
    composerHint,
    showArtPicker,
    setShowArtPicker,
    artFiles,
    selectedArt,
    setSelectedArt,
    isTalking,
    listeningActive: isTalking || dictation?.status === 'listening',
    talkStartedAtRef,
    readingMsgId,
    activeSentenceIdx,
    scrollEndRef,
    inputRef,
    displayName,
    isThinkingNow,
    isNapping,
    isHourlyLimitReached,
    suggestedReplies,
    threads,
    activeThreadId,
    activeThread,
    qaBlocks,
    handleCreateThread,
    handleSelectThread,
    handleDeleteThread,
    handleSend,
    handleInterrupt,
    handleReadMessage,
    handleUseInStory,
    startHoldToTalk,
    stopHoldToTalk,
  };
}
