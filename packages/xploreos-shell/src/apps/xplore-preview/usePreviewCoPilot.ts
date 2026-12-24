import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { CanvasMcpCommand, DictationState, WorksheetDocument, WorksheetFieldSpec } from '@xploreos/shared';
import { speakText, startDictation, stopAllSpeech, stopDictation } from '../../utils/api';
import { askKidMcpCoPilot, postKidCanvasState } from '../../utils/curriculum-api';
import { uiSfx } from '../../utils/sound-fx';
import {
  APP_SLUG,
  buildLocalPreviewHint,
  buildScaffoldFromPrompt,
  isHelpQuestion,
  parseSpokenNumber,
  type PreviewDictationEvent,
  type PulseTone,
  type ScaffoldCardData,
} from './types';

export function usePreviewCoPilot(opts: {
  aiDisplayName: string;
  focused: boolean;
  pdfDoc: PDFDocumentProxy | null;
  worksheet: WorksheetDocument | null;
  worksheetRef: React.MutableRefObject<WorksheetDocument | null>;
  docFilename: string;
  currentPage: number;
  pageCount: number;
  allFields: WorksheetFieldSpec[];
  focusedField: WorksheetFieldSpec | null;
  focusedFieldId: string | null;
  values: Record<string, string>;
  valuesRef: React.MutableRefObject<Record<string, string>>;
  filledCount: number;
  dictation?: DictationState;
  dictationEvent: PreviewDictationEvent | null;
  mcpCommand: CanvasMcpCommand | null;
  focusAndScrollField: (field: WorksheetFieldSpec) => void;
  updateFieldValue: (fieldId: string, nextVal: string) => void;
  setPulsingField: React.Dispatch<React.SetStateAction<{ fieldId: string; tone: PulseTone; nonce: number } | null>>;
  setScaffoldCard: React.Dispatch<React.SetStateAction<ScaffoldCardData | null>>;
  showLocalToast: (msg: string, ms?: number) => void;
  onNotify: (msg: string) => void;
}) {
  const {
    aiDisplayName,
    focused,
    pdfDoc,
    worksheet,
    worksheetRef,
    docFilename,
    currentPage,
    pageCount,
    allFields,
    focusedField,
    focusedFieldId,
    values,
    valuesRef,
    filledCount,
    dictation,
    dictationEvent,
    mcpCommand,
    focusAndScrollField,
    updateFieldValue,
    setPulsingField,
    setScaffoldCard,
    showLocalToast,
    onNotify,
  } = opts;

  const [lastCommand, setLastCommand] = useState<CanvasMcpCommand | null>(null);
  const [hintText, setHintText] = useState('');
  const [copilotBusy, setCopilotBusy] = useState(false);
  const [localTalking, setLocalTalking] = useState(false);
  const [readingAloud, setReadingAloud] = useState(false);

  const appliedCommandIdsRef = useRef<Set<string>>(new Set());
  const lastDictationNonceRef = useRef(0);

  useEffect(() => {
    if (localTalking && dictation && (dictation.status === 'idle' || dictation.status === 'injected' || dictation.status === 'error')) {
      setLocalTalking(false);
    }
  }, [dictation, localTalking]);

  const isListening = localTalking || (focused && dictation?.status === 'listening');

  useEffect(() => {
    const win = window as unknown as {
      XploreOS?: { mcp?: { registerApp?: (cfg: { appSlug: string; getState: () => Record<string, unknown> }) => (() => void) | void } };
    };
    const unregister = win.XploreOS?.mcp?.registerApp?.({
      appSlug: APP_SLUG,
      getState: () => ({
        worksheetId: worksheetRef.current?.id ?? null,
        focusedFieldId,
        filledCount,
        totalCount: allFields.length,
      }),
    });
    return () => {
      if (typeof unregister === 'function') unregister();
    };
  }, [allFields.length, filledCount, focusedFieldId, worksheetRef]);

  const canvasStateSnapshot = useMemo(
    () => ({
      worksheetId: worksheet?.id ?? null,
      title: worksheet?.title ?? docFilename,
      subject: worksheet?.subject ?? 'math',
      skillTag: worksheet?.skillTag ?? '',
      currentPage,
      pageCount,
      focusedFieldId: focusedField?.id ?? null,
      fieldIndex: focusedField?.index ?? null,
      promptSummary: focusedField?.promptSummary ?? null,
      currentValue: focusedField ? values[focusedField.id] ?? '' : null,
      filledCount,
      totalCount: allFields.length,
      emptyFieldIndices: allFields.filter((f) => !(values[f.id] ?? '').trim()).map((f) => f.index),
    }),
    [worksheet, docFilename, currentPage, pageCount, focusedField, values, filledCount, allFields]
  );

  useEffect(() => {
    if (!pdfDoc && !worksheet) return;
    const timer = window.setTimeout(() => {
      void postKidCanvasState({
        appSlug: APP_SLUG,
        appTitle: worksheet?.title || docFilename || 'XplorePreview',
        prompt: focusedField?.promptSummary || worksheet?.title || '',
        state: canvasStateSnapshot,
        updatedAt: new Date().toISOString(),
      });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [canvasStateSnapshot, docFilename, focusedField?.promptSummary, pdfDoc, worksheet]);

  const handleReadAloud = useCallback(() => {
    uiSfx.clickThunk();
    if (readingAloud) {
      stopAllSpeech();
      setReadingAloud(false);
      return;
    }
    const speech =
      focusedField?.promptSummary?.trim() ||
      (worksheet ? `${worksheet.title}. Look at problem 1 and take your time.` : docFilename || 'PDF Document');
    setReadingAloud(true);
    void speakText(speech, { onEnd: () => setReadingAloud(false) });
  }, [docFilename, focusedField?.promptSummary, readingAloud, worksheet]);

  const applyMcpCommand = useCallback(
    (cmd: CanvasMcpCommand, speak: boolean) => {
      if (cmd.appSlug && cmd.appSlug !== APP_SLUG) return;
      if (appliedCommandIdsRef.current.has(cmd.commandId)) return;
      appliedCommandIdsRef.current.add(cmd.commandId);
      setLastCommand(cmd);
      if (cmd.spokenHint) setHintText(cmd.spokenHint);

      const args = (cmd.args ?? {}) as Record<string, unknown>;
      const targetId = typeof args.fieldId === 'string' ? args.fieldId : undefined;
      const targetIndex =
        typeof args.fieldIndex === 'number' ? args.fieldIndex : typeof args.box === 'number' ? args.box : undefined;

      const matchedField =
        (targetId ? allFields.find((f) => f.id === targetId) : null) ??
        (targetIndex ? allFields.find((f) => f.index === targetIndex) : null) ??
        focusedField ??
        allFields.find((f) => !(valuesRef.current[f.id] ?? '').trim()) ??
        allFields[0] ??
        null;

      if (cmd.toolName === 'pdf.pulse_field' && matchedField) {
        const rawColor = String(args.color ?? 'amber').toLowerCase();
        const tone: PulseTone =
          rawColor === 'cyan' ? 'cyan' : rawColor === 'emerald' || rawColor === 'green' ? 'emerald' : 'amber';
        setPulsingField({ fieldId: matchedField.id, tone, nonce: Date.now() });
        focusAndScrollField(matchedField);
        uiSfx.windowSnap();
      } else if (cmd.toolName === 'pdf.show_scaffold') {
        const prompt = matchedField?.promptSummary || worksheetRef.current?.title || '';
        setScaffoldCard(buildScaffoldFromPrompt(prompt, args));
        if (matchedField) setPulsingField({ fieldId: matchedField.id, tone: 'amber', nonce: Date.now() });
        uiSfx.windowSnap();
      }

      if (speak && cmd.spokenHint) void speakText(cmd.spokenHint);
    },
    [allFields, focusAndScrollField, focusedField, setPulsingField, setScaffoldCard, valuesRef, worksheetRef]
  );

  useEffect(() => {
    if (mcpCommand) applyMcpCommand(mcpCommand, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mcpCommand?.commandId]);

  const handleNudge = useCallback(
    async (attemptCount = 1, customPrompt?: string) => {
      setCopilotBusy(true);
      const targetField =
        focusedField ?? allFields.find((f) => !(valuesRef.current[f.id] ?? '').trim()) ?? allFields[0] ?? null;

      try {
        if (customPrompt?.toLowerCase().includes('ten-frame') || customPrompt?.toLowerCase().includes('number line')) {
          const prompt = targetField?.promptSummary || worksheetRef.current?.title || '';
          setScaffoldCard(
            buildScaffoldFromPrompt(prompt, {
              scaffoldType: customPrompt.toLowerCase().includes('number line') ? 'number_line' : 'ten_frame',
            })
          );
        }

        const res = await askKidMcpCoPilot({
          appSlug: APP_SLUG,
          nudge: true,
          prompt: customPrompt,
          hintAttemptCount: attemptCount,
          state: canvasStateSnapshot,
        });

        if (res.ok && res.command && res.command.toolName !== 'canvas.get_state') {
          applyMcpCommand(res.command, false);
          const spoken = res.spokenHint || res.command.spokenHint || '';
          if (spoken) {
            setHintText(spoken);
            void speakText(spoken);
          }
          return;
        }

        const local = buildLocalPreviewHint(targetField, attemptCount);
        applyMcpCommand(local.command, false);
        setHintText(local.spokenHint);
        void speakText(local.spokenHint);
      } finally {
        setCopilotBusy(false);
      }
    },
    [allFields, applyMcpCommand, canvasStateSnapshot, focusedField, setScaffoldCard, valuesRef, worksheetRef]
  );

  const handleDictatedText = useCallback(
    (rawText: string) => {
      const clean = rawText.trim();
      if (!clean) return;
      if (isHelpQuestion(clean)) {
        showLocalToast(`Asked ${aiDisplayName}: "${clean}"`);
        void handleNudge(1, clean);
        return;
      }
      const active = focusedField ?? (allFields.length === 1 ? allFields[0] : null);
      if (!active) {
        void handleNudge(1, clean);
        return;
      }
      if (active.kind === 'number_box' || active.kind === 'carry_box') {
        const parsed = parseSpokenNumber(clean);
        if (parsed !== null) {
          const clipped = active.maxLength ? parsed.slice(0, active.maxLength) : parsed;
          updateFieldValue(active.id, clipped);
          uiSfx.windowSnap();
          showLocalToast(`Box #${active.index} ← ${clipped}`, 1800);
        } else {
          void handleNudge(1, clean);
        }
        return;
      }
      if (active.kind === 'choice_bubble' && active.choiceOptions?.length) {
        const lower = clean.toLowerCase();
        const parsedNum = parseSpokenNumber(clean);
        const match = active.choiceOptions.find(
          (opt) =>
            opt.value.toLowerCase() === lower ||
            opt.label.toLowerCase().includes(lower) ||
            (parsedNum && (opt.value === parsedNum || opt.label.includes(parsedNum)))
        );
        if (match) {
          updateFieldValue(active.id, match.value);
          uiSfx.windowSnap();
          showLocalToast(`Selected ${match.label}`, 1800);
        } else {
          void handleNudge(1, clean);
        }
        return;
      }
      const prev = valuesRef.current[active.id] ?? '';
      const nextVal = prev ? `${prev.trimEnd()} ${clean}` : clean;
      updateFieldValue(active.id, active.maxLength ? nextVal.slice(0, active.maxLength) : nextVal);
      uiSfx.clickThunk();
    },
    [aiDisplayName, allFields, focusedField, handleNudge, showLocalToast, updateFieldValue, valuesRef]
  );

  useEffect(() => {
    if (!dictationEvent || dictationEvent.nonce === lastDictationNonceRef.current) return;
    lastDictationNonceRef.current = dictationEvent.nonce;
    handleDictatedText(dictationEvent.text);
  }, [dictationEvent, handleDictatedText]);

  const handleStartTalk = useCallback(async () => {
    if (localTalking) return;
    stopAllSpeech();
    setLocalTalking(true);
    uiSfx.dictationStart();
    const res = await startDictation();
    if (!res.ok || res.offline) {
      setLocalTalking(false);
      onNotify('Hold Right ⌘ to dictate answers or ask Compass.');
    }
  }, [localTalking, onNotify]);

  const handleStopTalk = useCallback(async () => {
    if (!localTalking) return;
    setLocalTalking(false);
    uiSfx.dictationStop();
    const res = await stopDictation();
    if (res.ok && res.text?.trim()) handleDictatedText(res.text.trim());
  }, [handleDictatedText, localTalking]);

  return {
    lastCommand,
    hintText,
    copilotBusy,
    isListening,
    readingAloud,
    handleReadAloud,
    handleNudge,
    handleStartTalk,
    handleStopTalk,
  };
}
