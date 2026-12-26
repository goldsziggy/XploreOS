import { useCallback, useEffect, useRef, useState } from 'react';
import type { WorksheetDocument, WorksheetFieldSpec } from '@xploreos/shared';
import {
  AGENT_HTTP,
  agentFetch,
  fetchKidPrinterStatus,
  printKidWorksheet,
  submitWorksheet,
  type WorksheetPracticeResult,
} from '../../utils/api';
import { uiSfx } from '../../utils/sound-fx';
import type { PulseTone, UndoEntry } from './types';

const MAX_UNDO_SNAPSHOTS = 8;

export function useWorksheetPersistence(opts: {
  worksheet: WorksheetDocument | null;
  setWorksheet: React.Dispatch<React.SetStateAction<WorksheetDocument | null>>;
  worksheetRef: React.MutableRefObject<WorksheetDocument | null>;
  allFieldsRef: React.MutableRefObject<WorksheetFieldSpec[]>;
  valuesRef: React.MutableRefObject<Record<string, string>>;
  setValues: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  scratchRef: React.MutableRefObject<Record<string, string>>;
  setScratchByPage: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  scratchCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  currentPage: number;
  pulsingFieldId: string | null;
  setPulsingField: React.Dispatch<React.SetStateAction<{ fieldId: string; tone: PulseTone; nonce: number } | null>>;
  focusedFieldIdRef: React.MutableRefObject<string | null>;
  openedAtRef: React.MutableRefObject<number>;
  dirtyRef: React.MutableRefObject<boolean>;
  showLocalToast: (msg: string, ms?: number) => void;
  onWorksheetUpdated?: () => void;
  onCoinsUpdated?: (newBalance: number, delta: number, note?: string) => void;
  onNotify: (msg: string) => void;
}) {
  const {
    worksheet,
    setWorksheet,
    worksheetRef,
    allFieldsRef,
    valuesRef,
    setValues,
    scratchRef,
    setScratchByPage,
    scratchCanvasRef,
    currentPage,
    pulsingFieldId,
    setPulsingField,
    focusedFieldIdRef,
    openedAtRef,
    dirtyRef,
    showLocalToast,
    onWorksheetUpdated,
    onCoinsUpdated,
    onNotify,
  } = opts;

  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);

  const [saving, setSaving] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedBadge, setSubmittedBadge] = useState(false);
  const [practiceScorecard, setPracticeScorecard] = useState<WorksheetPracticeResult | null>(null);
  const autosaveTimerRef = useRef<number | null>(null);
  const progressTimerRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    if (progressTimerRef.current !== null) {
      window.clearTimeout(progressTimerRef.current);
      progressTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearTimers(), [clearTimers]);

  useEffect(() => {
    return () => {
      if (progressTimerRef.current !== null) {
        window.clearTimeout(progressTimerRef.current);
        progressTimerRef.current = null;
      }
    };
  }, [worksheet?.id]);

  const emitWorksheetProgress = useCallback(
    (overrideValues?: Record<string, string>, overrideActiveFieldId?: string | null) => {
      const ws = worksheetRef.current;
      if (!ws) return;
      const fields = allFieldsRef.current;
      const vals = overrideValues ?? valuesRef.current;
      const filledFieldCount = fields.filter((f) => (vals[f.id] ?? '').trim().length > 0).length;
      const activeId = overrideActiveFieldId !== undefined ? overrideActiveFieldId : focusedFieldIdRef.current;
      const activeField = activeId ? fields.find((f) => f.id === activeId) : null;
      try {
        void agentFetch(`${AGENT_HTTP}/api/kid/worksheets/${encodeURIComponent(ws.id)}/progress`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filledFieldCount,
            totalFieldCount: fields.length,
            ...(activeField ? { activeFieldIndex: activeField.index } : {}),
          }),
        }).catch(() => {});
      } catch {
        // ignore
      }
    },
    [allFieldsRef, focusedFieldIdRef, valuesRef, worksheetRef]
  );

  const scheduleProgressEmit = useCallback(
    (overrideValues?: Record<string, string>, overrideActiveFieldId?: string | null) => {
      if (!worksheetRef.current) return;
      if (progressTimerRef.current !== null) window.clearTimeout(progressTimerRef.current);
      progressTimerRef.current = window.setTimeout(() => {
        progressTimerRef.current = null;
        emitWorksheetProgress(overrideValues, overrideActiveFieldId);
      }, 350);
    },
    [emitWorksheetProgress, worksheetRef]
  );

  const persistSave = useCallback(
    async (optsArg?: { silent?: boolean }) => {
      const ws = worksheetRef.current;
      if (!ws) {
        if (!optsArg?.silent) {
          uiSfx.clickThunk();
          showLocalToast('Saved locally in session');
        }
        return true;
      }
      if (progressTimerRef.current !== null) {
        window.clearTimeout(progressTimerRef.current);
        progressTimerRef.current = null;
      }
      emitWorksheetProgress();
      setSaving(true);
      try {
        const res = await agentFetch(`${AGENT_HTTP}/api/kid/worksheets/${encodeURIComponent(ws.id)}/save`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ savedValues: valuesRef.current, scratchworkDataUrls: scratchRef.current }),
        });
        if (res.ok) {
          const json = (await res.json()) as { worksheet?: WorksheetDocument };
          if (json.worksheet) setWorksheet(json.worksheet);
          dirtyRef.current = false;
          if (!optsArg?.silent) {
            uiSfx.clickThunk();
            showLocalToast('Saved worksheet');
          }
          return true;
        }
      } catch {
        // Offline graceful message
      } finally {
        setSaving(false);
      }
      if (!optsArg?.silent) showLocalToast('Saved on device — syncs when online');
      return false;
    },
    [dirtyRef, emitWorksheetProgress, scratchRef, setWorksheet, showLocalToast, valuesRef, worksheetRef]
  );

  const scheduleAutosave = useCallback(() => {
    dirtyRef.current = true;
    if (autosaveTimerRef.current !== null) window.clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = window.setTimeout(() => {
      autosaveTimerRef.current = null;
      void persistSave({ silent: true });
    }, 1500);
  }, [dirtyRef, persistSave]);

  const handleTurnIn = useCallback(async () => {
    const ws = worksheetRef.current;
    if (!ws || submitting) {
      if (!ws) onNotify('Open an assigned worksheet from Today, Education Center, or School to turn it in.');
      return;
    }
    const isPracticeOrigin = ws.origin === 'kid_practice' || ws.origin === 'subject_shelf';
    setSubmitting(true);
    clearTimers();
    const elapsedSeconds = Math.max(1, Math.round((Date.now() - openedAtRef.current) / 1000));
    try {
      const json = await submitWorksheet(ws.id, {
        savedValues: valuesRef.current,
        scratchworkDataUrls: scratchRef.current,
        elapsedSeconds,
      });
      if (json.ok) {
        if (json.worksheet) setWorksheet(json.worksheet);
        setSubmittedBadge(true);
        dirtyRef.current = false;

        if (ws.origin === 'kid_practice' || json.practiceResult) {
          const totalCount = json.practiceResult?.totalCount ?? Math.max(1, allFieldsRef.current.length);
          const filledNow = allFieldsRef.current.filter((f) => (valuesRef.current[f.id] ?? '').trim().length > 0).length;
          const correctCount = json.practiceResult?.correctCount ?? filledNow;
          const scorePct = json.practiceResult?.scorePct ?? Math.round((correctCount / Math.max(1, totalCount)) * 100);
          const bonusCoinsGranted = json.practiceResult?.bonusCoinsGranted ?? (ws.rewardCoins > 0 ? ws.rewardCoins : 0);
          const balance = json.practiceResult?.balance ?? json.balance;
          const practiceQuota = json.practiceResult?.practiceQuota ?? {
            dateKey: new Date().toISOString().slice(0, 10),
            bonusEarnedCount: bonusCoinsGranted > 0 ? 1 : 2,
            dailyBonusMaxCount: 2,
            bonusCoinsPerSheet: 5,
            remainingBonusSheets: bonusCoinsGranted > 0 ? 1 : 0,
          };
          setPracticeScorecard({ correctCount, totalCount, scorePct, bonusCoinsGranted, balance, practiceQuota });
          if (bonusCoinsGranted > 0) {
            uiSfx.coinMintFanfare();
            showLocalToast(`Practice complete! +${bonusCoinsGranted} Bonus Coins`, 3400);
            if (typeof balance === 'number') onCoinsUpdated?.(balance, bonusCoinsGranted, `${ws.title} Practice`);
          } else {
            uiSfx.windowSnap();
            showLocalToast(`Practice complete! ${correctCount}/${totalCount} Correct`, 3200);
          }
          onWorksheetUpdated?.();
          return;
        }

        if (isPracticeOrigin) {
          uiSfx.windowSnap();
          showLocalToast('Practice sheet finished! Nice work!', 3000);
          onNotify(`Finished ${ws.title}!`);
          onWorksheetUpdated?.();
          return;
        }

        uiSfx.coinMintFanfare();
        const reward = json.rewardCoins ?? ws.rewardCoins ?? 15;
        showLocalToast(`Turned in! +${reward} Coins on review`, 3400);
        onNotify(`Turned in ${ws.title} — staged for parent review (+${reward} Coins)!`);
        if (typeof json.balance === 'number') onCoinsUpdated?.(json.balance, reward, ws.title);
        onWorksheetUpdated?.();
        return;
      }
    } catch {
      // Offline fallback
    } finally {
      setSubmitting(false);
    }
    uiSfx.lockedRattle();
    onNotify('Could not finish right now — your answers are saved safely!');
  }, [allFieldsRef, clearTimers, dirtyRef, onCoinsUpdated, onNotify, onWorksheetUpdated, openedAtRef, scratchRef, setWorksheet, showLocalToast, submitting, valuesRef, worksheetRef]);

  const handlePrintWorksheet = useCallback(async () => {
    uiSfx.clickThunk();
    const ws = worksheetRef.current;
    if (ws) {
      setPrinting(true);
      try {
        if (dirtyRef.current) await persistSave({ silent: true });
        const status = await fetchKidPrinterStatus();
        if (status.ready) {
          const res = await printKidWorksheet(ws.id);
          if (res.ok) {
            const msg = `Sent to ${res.printer || status.defaultPrinter || 'printer'}!`;
            showLocalToast(msg, 3000);
            onNotify(msg);
            return;
          }
        }
      } finally {
        setPrinting(false);
      }
    }
    document.querySelectorAll('.xploreos-window[data-print-focus="true"]').forEach((el) => {
      el.removeAttribute('data-print-focus');
    });
    document
      .querySelector('.xploreos-window[data-window-id="xplore-preview"]')
      ?.setAttribute('data-print-focus', 'true');
    window.print();
  }, [dirtyRef, onNotify, persistSave, showLocalToast, worksheetRef]);

  const updateFieldValue = useCallback(
    (fieldId: string, nextVal: string, recordUndo = true) => {
      const oldVal = valuesRef.current[fieldId] ?? '';
      const nextValues = oldVal === nextVal ? valuesRef.current : { ...valuesRef.current, [fieldId]: nextVal };
      setValues((prev) => {
        const prevVal = prev[fieldId] ?? '';
        if (prevVal === nextVal) return prev;
        if (recordUndo) {
          setUndoStack((u) => [...u.slice(-(MAX_UNDO_SNAPSHOTS - 1)), { kind: 'field', fieldId, prevValue: prevVal }]);
        }
        return { ...prev, [fieldId]: nextVal };
      });
      if (pulsingFieldId === fieldId) setPulsingField(null);
      scheduleAutosave();
      scheduleProgressEmit(nextValues, fieldId);
    },
    [pulsingFieldId, scheduleAutosave, scheduleProgressEmit, setPulsingField, setValues, valuesRef]
  );

  const handleUndo = useCallback(() => {
    uiSfx.clickThunk();
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      if (last.kind === 'field') {
        const nextValues = { ...valuesRef.current, [last.fieldId]: last.prevValue };
        setValues((curr) => ({ ...curr, [last.fieldId]: last.prevValue }));
        scheduleAutosave();
        scheduleProgressEmit(nextValues, last.fieldId);
      } else {
        setScratchByPage((curr) => {
          const next = { ...curr };
          if (last.prevDataUrl) next[String(last.page)] = last.prevDataUrl;
          else delete next[String(last.page)];
          return next;
        });
        if (last.page === currentPage && scratchCanvasRef.current) {
          const canvas = scratchCanvasRef.current;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            if (last.prevDataUrl) {
              const img = new Image();
              img.onload = () => ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
              img.src = last.prevDataUrl;
            }
          }
        }
        scheduleAutosave();
      }
      return prev.slice(0, -1);
    });
  }, [currentPage, scheduleAutosave, scheduleProgressEmit, scratchCanvasRef, setScratchByPage, setValues, valuesRef]);

  const handleCommitScratchStroke = useCallback(
    (page: number, prevSnapshot: string | null, nextDataUrl: string) => {
      setUndoStack((u) => [...u.slice(-(MAX_UNDO_SNAPSHOTS - 1)), { kind: 'scratch', page, prevDataUrl: prevSnapshot }]);
      setScratchByPage((prev) => ({ ...prev, [String(page)]: nextDataUrl }));
      scheduleAutosave();
    },
    [scheduleAutosave, setScratchByPage]
  );

  const handleClearScratch = useCallback(() => {
    const canvas = scratchCanvasRef.current;
    if (!canvas) return;
    uiSfx.clickThunk();
    const prevUrl = scratchRef.current[String(currentPage)] ?? null;
    canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    setUndoStack((u) => [...u.slice(-(MAX_UNDO_SNAPSHOTS - 1)), { kind: 'scratch', page: currentPage, prevDataUrl: prevUrl }]);
    setScratchByPage((prev) => {
      const next = { ...prev };
      delete next[String(currentPage)];
      return next;
    });
    scheduleAutosave();
    showLocalToast('Cleared scratchwork on this page');
  }, [currentPage, scheduleAutosave, scratchCanvasRef, scratchRef, setScratchByPage, showLocalToast]);

  return {
    saving,
    printing,
    submitting,
    submittedBadge,
    setSubmittedBadge,
    practiceScorecard,
    setPracticeScorecard,
    undoStack,
    setUndoStack,
    clearTimers,
    persistSave,
    handleTurnIn,
    handlePrintWorksheet,
    updateFieldValue,
    handleUndo,
    handleCommitScratchStroke,
    handleClearScratch,
  };
}
