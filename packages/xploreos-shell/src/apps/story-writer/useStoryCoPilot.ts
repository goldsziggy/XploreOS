import { useCallback, useEffect, useRef, useState } from 'react';
import type { CanvasMcpCommand, DictationState } from '@xploreos/shared';
import { startDictation, stopDictation } from '../../utils/api';
import { askKidMcpCoPilot, postKidCanvasState } from '../../utils/curriculum-api';
import { uiSfx } from '../../utils/sound-fx';
import {
  FALLBACK_WORD_BANK,
  extractMarginSeed,
  type AttachedIllustration,
  type MarginSeedCardData,
} from './MarginSeedRail';

export function splitStorySentences(text: string): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];
  const matches = cleaned.match(/[^.!?\n]+[.!?]*\s*/g);
  if (!matches) return [cleaned];
  return matches.map((s) => s.trim()).filter(Boolean);
}

export function useStoryCoPilot(opts: {
  title: string;
  body: string;
  wordCount: number;
  sentenceCount: number;
  saveFolder: string;
  droppedImages: AttachedIllustration[];
  mcpCommand: CanvasMcpCommand | null;
  focused: boolean;
  dictation?: DictationState;
  bodyTextareaRef: React.RefObject<HTMLTextAreaElement | null>;
  onDictationTranscript?: (text: string, transcriptId?: string, preferredTarget?: HTMLElement | null) => void;
  onNotify?: (msg: string) => void;
}) {
  const {
    title,
    body,
    wordCount,
    sentenceCount,
    saveFolder,
    droppedImages,
    mcpCommand,
    focused,
    dictation,
    bodyTextareaRef,
    onDictationTranscript,
    onNotify,
  } = opts;

  const [isTalking, setIsTalking] = useState(false);
  const [marginSeed, setMarginSeed] = useState<MarginSeedCardData | null>(null);
  const [marginExpanded, setMarginExpanded] = useState(true);
  const [seedBusy, setSeedBusy] = useState(false);
  const seenMcpCommandIdRef = useRef<string | null>(null);
  const seedAttemptRef = useRef(0);
  const talkStartedAtRef = useRef(0);

  const stopWriterDictation = useCallback(async () => {
    if (!isTalking) return;
    setIsTalking(false);
    const res = await stopDictation();
    if (res.ok && res.text?.trim() && onDictationTranscript) {
      onDictationTranscript(res.text.trim(), res.transcriptId, bodyTextareaRef.current);
    }
  }, [bodyTextareaRef, isTalking, onDictationTranscript]);

  const startWriterDictation = useCallback(async () => {
    if (isTalking) {
      void stopWriterDictation();
      return;
    }
    talkStartedAtRef.current = Date.now();
    setIsTalking(true);
    const res = await startDictation();
    if (!res.ok || res.offline) {
      setIsTalking(false);
      onNotify?.('Local dictation unavailable — hold Right ⌘ or type.');
    }
  }, [isTalking, onNotify, stopWriterDictation]);

  useEffect(() => {
    if (isTalking && dictation && (dictation.status === 'idle' || dictation.status === 'injected' || dictation.status === 'error')) {
      setIsTalking(false);
    }
  }, [dictation, isTalking]);

  const writerListeningActive = isTalking || (focused && dictation?.status === 'listening');

  useEffect(() => {
    const id = window.setTimeout(() => {
      void postKidCanvasState({
        appSlug: 'story-writer',
        appTitle: 'Story Writer',
        prompt: title.trim() || 'Untitled Story',
        state: {
          title: title.trim() || 'Untitled Story',
          body: body.slice(0, 4000),
          draftText: body.slice(0, 4000),
          wordCount,
          sentenceCount,
          folder: saveFolder,
          illustrations: droppedImages.map((img) => img.name),
        },
        updatedAt: new Date().toISOString(),
      });
    }, 700);
    return () => window.clearTimeout(id);
  }, [title, body, wordCount, sentenceCount, saveFolder, droppedImages]);

  useEffect(() => {
    if (!mcpCommand) return;
    if (mcpCommand.commandId && mcpCommand.commandId === seenMcpCommandIdRef.current) return;
    if (mcpCommand.toolName !== 'writer.insert_margin_seed') return;
    seenMcpCommandIdRef.current = mcpCommand.commandId;
    setMarginSeed(extractMarginSeed(mcpCommand));
    setMarginExpanded(true);
    uiSfx.windowSnap();
  }, [mcpCommand]);

  const handleRequestMarginSeed = useCallback(async () => {
    if (seedBusy) return;
    uiSfx.clickThunk();
    setSeedBusy(true);
    const attempt = seedAttemptRef.current + 1;
    seedAttemptRef.current = attempt;
    try {
      const res = await askKidMcpCoPilot({
        appSlug: 'story-writer',
        prompt: 'Give me a fresh story seed idea and spelling helper words',
        nudge: true,
        hintAttemptCount: attempt,
        state: {
          title: title.trim() || 'Untitled Story',
          body: body.slice(0, 4000),
          draftText: body.slice(0, 4000),
          wordCount,
        },
      });
      if (res.ok && res.command) {
        seenMcpCommandIdRef.current = res.command.commandId;
        setMarginSeed(extractMarginSeed(res.command));
        setMarginExpanded(true);
        uiSfx.windowSnap();
      } else {
        setMarginSeed({
          commandId: `local-seed-${Date.now()}`,
          question: res.spokenHint || 'What surprising sound or sight could your character notice next?',
          wordBank: FALLBACK_WORD_BANK,
          displayTag: '[mcp: writer.insert_margin_seed()]',
        });
        setMarginExpanded(true);
      }
    } finally {
      setSeedBusy(false);
    }
  }, [body, seedBusy, title, wordCount]);

  return {
    isTalking,
    writerListeningActive,
    talkStartedAtRef,
    startWriterDictation,
    stopWriterDictation,
    marginSeed,
    setMarginSeed,
    marginExpanded,
    setMarginExpanded,
    seedBusy,
    handleRequestMarginSeed,
  };
}
