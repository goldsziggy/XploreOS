import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { WorksheetDocument, WorksheetFieldSpec } from '@xploreos/shared';
import { CompassCoPilotBar } from '../components/CompassCoPilotBar';
import { stopAllSpeech } from '../utils/api';
import { uiSfx } from '../utils/sound-fx';
import '../styles/xplore-preview.css';
import {
  APP_SLUG,
  isHelpQuestion,
  parseSpokenNumber,
  type ActiveWorksheetInfo,
  type InteractionMode,
  type PreviewDictationEvent,
  type PreviewMenuCommand,
  type PulseTone,
  type ScaffoldCardData,
  type XplorePreviewProps,
  type XplorePreviewTarget,
  type ZoomSetting,
} from './xplore-preview/types';
import { WorksheetToolbar } from './xplore-preview/WorksheetToolbar';
import { GradeSummaryModal, PageThumbnailRail } from './xplore-preview/GradeSummaryModal';
import { PdfCanvasViewer } from './xplore-preview/PdfCanvasViewer';
import { findNextWorksheetField, usePreviewDocumentLoader } from './xplore-preview/pdfLoader';
import { useWorksheetPersistence } from './xplore-preview/useWorksheetPersistence';
import { usePreviewCoPilot } from './xplore-preview/usePreviewCoPilot';

export { isHelpQuestion, parseSpokenNumber };
export type {
  ActiveWorksheetInfo,
  PreviewDictationEvent,
  PreviewMenuCommand,
  XplorePreviewProps,
  XplorePreviewTarget,
};

export const XplorePreview: React.FC<XplorePreviewProps> = React.memo(
  ({
    theme,
    visualTheme,
    aiDisplayName = 'Compass',
    target,
    focused,
    refreshNonce = 0,
    menuCommand = null,
    dictation,
    dictationEvent = null,
    mcpCommand = null,
    mcpLive = false,
    onTitleChange,
    onActiveWorksheetChange,
    onOpenFinder,
    onOpenEducationCenter,
    onWorksheetUpdated,
    onCoinsUpdated,
    onClose,
    onNotify,
  }) => {
    const [worksheet, setWorksheet] = useState<WorksheetDocument | null>(null);
    const [docFilename, setDocFilename] = useState('');
    const [currentPage, setCurrentPage] = useState(0);
    const [pageCount, setPageCount] = useState(1);
    const [showThumbnails, setShowThumbnails] = useState(true);
    const [zoomSetting, setZoomSetting] = useState<ZoomSetting>('fit');
    const [stageWidth, setStageWidth] = useState(680);
    const [basePageSize, setBasePageSize] = useState({ width: 612, height: 792 });
    const [mode, setMode] = useState<InteractionMode>('fill');
    const [scratchTool, setScratchTool] = useState<'pencil' | 'eraser'>('pencil');

    const [extractedFields, setExtractedFields] = useState<WorksheetFieldSpec[]>([]);
    const [values, setValues] = useState<Record<string, string>>({});
    const [scratchByPage, setScratchByPage] = useState<Record<string, string>>({});
    const [focusedFieldId, setFocusedFieldId] = useState<string | null>(null);
    const [pulsingField, setPulsingField] = useState<{ fieldId: string; tone: PulseTone; nonce: number } | null>(null);
    const [scaffoldCard, setScaffoldCard] = useState<ScaffoldCardData | null>(null);
    const [toastMsg, setToastMsg] = useState<string | null>(null);

    const stageRef = useRef<HTMLDivElement | null>(null);
    const scratchCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const fieldElRefs = useRef<Map<string, HTMLElement>>(new Map());
    const toastTimerRef = useRef<number | null>(null);
    const openedAtRef = useRef(Date.now());
    const dirtyRef = useRef(false);
    const valuesRef = useRef(values);
    valuesRef.current = values;
    const scratchRef = useRef(scratchByPage);
    scratchRef.current = scratchByPage;
    const worksheetRef = useRef(worksheet);
    worksheetRef.current = worksheet;
    const focusedFieldIdRef = useRef(focusedFieldId);
    focusedFieldIdRef.current = focusedFieldId;
    const lastMenuNonceRef = useRef(0);

    const allFields = useMemo(() => {
      const list = worksheet?.fields && worksheet.fields.length > 0 ? worksheet.fields : extractedFields;
      return [...list].sort((a, b) => a.page - b.page || a.tabOrder - b.tabOrder || a.index - b.index);
    }, [worksheet?.fields, extractedFields]);
    const allFieldsRef = useRef(allFields);
    allFieldsRef.current = allFields;

    const pageFields = useMemo(() => allFields.filter((f) => f.page === currentPage), [allFields, currentPage]);
    const focusedField = useMemo(() => allFields.find((f) => f.id === focusedFieldId) ?? null, [allFields, focusedFieldId]);
    const filledCount = useMemo(
      () => allFields.filter((f) => (values[f.id] ?? '').trim().length > 0).length,
      [allFields, values]
    );
    const wordBank = useMemo(() => (worksheet?.wordBank ?? []).map((w) => w.trim()).filter(Boolean), [worksheet?.wordBank]);
    const usedWordCounts = useMemo(() => {
      const counts = new Map<string, number>();
      for (const field of allFields) {
        const val = (values[field.id] ?? '').trim().toLowerCase();
        if (val) counts.set(val, (counts.get(val) ?? 0) + 1);
      }
      return counts;
    }, [allFields, values]);

    const showLocalToast = useCallback((msg: string, ms = 2400) => {
      setToastMsg(msg);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => setToastMsg(null), ms);
    }, []);

    const persistence = useWorksheetPersistence({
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
      pulsingFieldId: pulsingField?.fieldId ?? null,
      setPulsingField,
      focusedFieldIdRef,
      openedAtRef,
      dirtyRef,
      showLocalToast,
      onWorksheetUpdated,
      onCoinsUpdated,
      onNotify,
    });

    const docLoader = usePreviewDocumentLoader({
      target,
      refreshNonce,
      clearTimers: persistence.clearTimers,
      onLoaded: ({ loadedDoc, worksheet: ws, filename, extractedFields: acro }) => {
        setPageCount(loadedDoc.numPages);
        setCurrentPage(0);
        setDocFilename(filename);
        setWorksheet(ws);
        setValues(ws?.savedValues ? { ...ws.savedValues } : {});
        setScratchByPage(ws?.scratchworkDataUrls ? { ...ws.scratchworkDataUrls } : {});
        persistence.setSubmittedBadge(ws?.status === 'submitted' || ws?.status === 'approved');
        persistence.setPracticeScorecard(null);
        persistence.setUndoStack([]);
        setPulsingField(null);
        setScaffoldCard(null);
        setFocusedFieldId(null);
        setExtractedFields(acro);
        openedAtRef.current = Date.now();
        dirtyRef.current = false;
      },
    });

    useEffect(() => {
      return () => {
        stopAllSpeech();
        if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      };
    }, []);

    useEffect(() => {
      const base =
        docFilename ||
        (worksheet?.deskRelativePath ? worksheet.deskRelativePath.split('/').pop() : '') ||
        worksheet?.title ||
        '';
      const suffix =
        worksheet?.origin === 'kid_practice'
          ? ' (Kid Practice)'
          : worksheet?.origin === 'subject_shelf'
            ? ' (Practice Shelf)'
            : '';
      onTitleChange?.(base ? `${base} — XplorePreview${suffix}` : `XplorePreview${suffix}`);
    }, [docFilename, worksheet?.deskRelativePath, worksheet?.origin, worksheet?.title, onTitleChange]);

    useEffect(() => {
      onActiveWorksheetChange?.({
        id: worksheet?.id ?? null,
        title: worksheet?.title ?? (docFilename || null),
        filled: filledCount,
        total: allFields.length,
      });
    }, [worksheet?.id, worksheet?.title, docFilename, filledCount, allFields.length, onActiveWorksheetChange]);

    useEffect(() => () => onActiveWorksheetChange?.({ id: null, title: null, filled: 0, total: 0 }), [onActiveWorksheetChange]);

    useEffect(() => {
      const el = stageRef.current;
      if (!el || typeof ResizeObserver === 'undefined') return;
      const ro = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const w = Math.floor(entry.contentRect.width);
          if (w > 120) setStageWidth(w);
        }
      });
      ro.observe(el);
      return () => ro.disconnect();
    }, []);

    const effectiveScale = useMemo(() => {
      if (zoomSetting === 'fit') {
        const avail = Math.max(320, stageWidth - 48);
        return Math.max(0.55, Math.min(1.65, avail / Math.max(1, basePageSize.width)));
      }
      return zoomSetting;
    }, [zoomSetting, stageWidth, basePageSize.width]);

    const focusAndScrollField = useCallback(
      (field: WorksheetFieldSpec) => {
        if (field.page !== currentPage) setCurrentPage(field.page);
        window.setTimeout(() => {
          const el = fieldElRefs.current.get(field.id);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
            if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLButtonElement) {
              el.focus();
            }
          }
        }, field.page !== currentPage ? 160 : 20);
      },
      [currentPage]
    );

    const copilot = usePreviewCoPilot({
      aiDisplayName,
      focused,
      pdfDoc: docLoader.pdfDoc,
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
      updateFieldValue: persistence.updateFieldValue,
      setPulsingField,
      setScaffoldCard,
      showLocalToast,
      onNotify,
    });

    const handleWordBankChipClick = useCallback(
      (word: string) => {
        const textFields = allFields.filter((f) => f.kind === 'text_line');
        const targetField =
          (focusedField && focusedField.kind === 'text_line' ? focusedField : null) ??
          pageFields.find((f) => f.kind === 'text_line' && !(valuesRef.current[f.id] ?? '').trim()) ??
          textFields.find((f) => !(valuesRef.current[f.id] ?? '').trim()) ??
          focusedField ??
          textFields[0] ??
          allFields[0] ??
          null;

        uiSfx.clickThunk();
        if (!targetField) return;
        if (mode !== 'fill') setMode('fill');
        persistence.updateFieldValue(targetField.id, targetField.maxLength ? word.slice(0, targetField.maxLength) : word);
        const nextEmpty = textFields.find((f) => f.id !== targetField.id && !(valuesRef.current[f.id] ?? '').trim()) ?? null;
        const focusTarget = nextEmpty ?? targetField;
        setFocusedFieldId(focusTarget.id);
        focusAndScrollField(focusTarget);
      },
      [allFields, focusAndScrollField, focusedField, mode, pageFields, persistence]
    );

    const stepZoom = useCallback(
      (delta: number) => {
        uiSfx.clickThunk();
        const cur = zoomSetting === 'fit' ? effectiveScale : zoomSetting;
        setZoomSetting(Math.max(0.5, Math.min(2.0, Math.round((cur + delta) * 20) / 20)));
      },
      [effectiveScale, zoomSetting]
    );

    useEffect(() => {
      if (!menuCommand || menuCommand.nonce === lastMenuNonceRef.current) return;
      lastMenuNonceRef.current = menuCommand.nonce;
      switch (menuCommand.action) {
        case 'save': void persistence.persistSave(); break;
        case 'print': void persistence.handlePrintWorksheet(); break;
        case 'turn-in': void persistence.handleTurnIn(); break;
        case 'close': onClose?.(); break;
        case 'undo': persistence.handleUndo(); break;
        case 'zoom-in': stepZoom(0.15); break;
        case 'zoom-out': stepZoom(-0.15); break;
        case 'zoom-fit': setZoomSetting('fit'); break;
        case 'zoom-100': setZoomSetting(1); break;
        case 'toggle-thumbnails': setShowThumbnails((v) => !v); break;
        case 'mode-fill': setMode('fill'); break;
        case 'mode-pencil': setMode('pencil'); break;
        case 'mode-hand': setMode('hand'); break;
        case 'clear-scratch': persistence.handleClearScratch(); break;
        case 'read-aloud': copilot.handleReadAloud(); break;
        case 'nudge': void copilot.handleNudge(1); break;
      }
    }, [copilot, menuCommand, onClose, persistence, stepZoom]);

    useEffect(() => {
      if (!focused) return;
      const onKeyDown = (e: KeyboardEvent) => {
        if ((e.metaKey || e.ctrlKey) && !e.altKey) {
          const key = e.key.toLowerCase();
          if (key === 's') { e.preventDefault(); void persistence.persistSave(); }
          else if (key === 'z' && !e.shiftKey) {
            const targetEl = e.target as HTMLElement | null;
            if (!targetEl || targetEl.closest('[data-testid="xplore-preview"]')) { e.preventDefault(); persistence.handleUndo(); }
          } else if (key === '=' || key === '+') { e.preventDefault(); stepZoom(0.15); }
          else if (key === '-') { e.preventDefault(); stepZoom(-0.15); }
          else if (key === '0') { e.preventDefault(); setZoomSetting('fit'); }
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }, [focused, persistence, stepZoom]);

    const handleFieldKeyDown = useCallback(
      (e: React.KeyboardEvent, field: WorksheetFieldSpec) => {
        const move = (dir: 'next' | 'prev' | 'up' | 'down' | 'left' | 'right') => {
          const next = findNextWorksheetField(allFields, pageFields, field, dir);
          if (next) focusAndScrollField(next);
        };
        if (e.key === 'Tab') { e.preventDefault(); move(e.shiftKey ? 'prev' : 'next'); return; }
        if (e.key === 'Enter' && field.kind !== 'multiline_notes') { e.preventDefault(); move('next'); return; }
        if (e.key === 'ArrowUp') { e.preventDefault(); move('up'); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); move('down'); }
        else if ((field.kind === 'number_box' || field.kind === 'carry_box') && e.key === 'ArrowLeft') {
          if (((e.currentTarget as HTMLInputElement).selectionStart ?? 0) === 0) { e.preventDefault(); move('left'); }
        } else if ((field.kind === 'number_box' || field.kind === 'carry_box') && e.key === 'ArrowRight') {
          const input = e.currentTarget as HTMLInputElement;
          if ((input.selectionEnd ?? 0) === input.value.length) { e.preventDefault(); move('right'); }
        }
      },
      [allFields, focusAndScrollField, pageFields]
    );

    const ageFontBoost = theme === 'little' ? 1.12 : theme === 'adventurers' ? 0.96 : 1.0;
    const isMathWorksheet = (worksheet?.subject ?? 'math').toLowerCase() === 'math';

    return (
      <div className="xpv-root" data-testid="xplore-preview" data-visual-theme={visualTheme} data-age-theme={theme}>
        <WorksheetToolbar
          showThumbnails={showThumbnails}
          onToggleThumbnails={() => setShowThumbnails((v) => !v)}
          currentPage={currentPage}
          pageCount={pageCount}
          onPrevPage={() => setCurrentPage((p) => Math.max(0, p - 1))}
          onNextPage={() => setCurrentPage((p) => Math.min(pageCount - 1, p + 1))}
          zoomSetting={zoomSetting}
          zoomDisplayPct={Math.round(effectiveScale * 100)}
          onStepZoom={stepZoom}
          onSelectZoom={setZoomSetting}
          mode={mode}
          onSelectMode={setMode}
          readingAloud={copilot.readingAloud}
          onReadAloud={copilot.handleReadAloud}
          saving={persistence.saving}
          onSave={() => void persistence.persistSave()}
          printing={persistence.printing}
          onPrint={() => void persistence.handlePrintWorksheet()}
          hasWorksheet={Boolean(worksheet)}
          isKidPractice={worksheet?.origin === 'kid_practice'}
          isSubjectShelf={worksheet?.origin === 'subject_shelf'}
          submitting={persistence.submitting}
          submittedBadge={persistence.submittedBadge}
          rewardCoins={worksheet?.rewardCoins ?? 15}
          onTurnIn={() => void persistence.handleTurnIn()}
          scratchTool={scratchTool}
          onSelectScratchTool={setScratchTool}
          canUndo={persistence.undoStack.length > 0}
          onUndo={persistence.handleUndo}
          onClearScratch={persistence.handleClearScratch}
          wordBank={wordBank}
          usedWordCounts={usedWordCounts}
          onWordBankChipClick={handleWordBankChipClick}
        />

        <div className="xpv-body">
          <GradeSummaryModal
            toastMsg={toastMsg}
            practiceScorecard={persistence.practiceScorecard}
            onCloseScorecard={() => persistence.setPracticeScorecard(null)}
            onOpenEducationCenter={onOpenEducationCenter}
          />

          {showThumbnails && docLoader.pdfDoc && (
            <PageThumbnailRail
              pdfDoc={docLoader.pdfDoc}
              pageCount={pageCount}
              currentPage={currentPage}
              allFields={allFields}
              values={values}
              onSelectPage={setCurrentPage}
            />
          )}

          <PdfCanvasViewer
            stageRef={stageRef}
            scratchCanvasRef={scratchCanvasRef}
            fieldElRefs={fieldElRefs}
            scratchRef={scratchRef}
            pdfDoc={docLoader.pdfDoc}
            worksheetId={worksheet?.id}
            loading={docLoader.loading}
            loadError={docLoader.loadError}
            availableWorksheets={docLoader.availableWorksheets}
            onSelectWorksheet={(ws) => void docLoader.loadTargetDocument({ worksheetId: ws.id, title: ws.title, nonce: Date.now() })}
            onOpenFinder={onOpenFinder}
            currentPage={currentPage}
            effectiveScale={effectiveScale}
            basePageSize={basePageSize}
            onBasePageSizeChange={setBasePageSize}
            mode={mode}
            scratchTool={scratchTool}
            onCommitScratchStroke={persistence.handleCommitScratchStroke}
            pageFields={pageFields}
            values={values}
            focusedFieldId={focusedFieldId}
            pulsingField={pulsingField}
            isListening={copilot.isListening}
            ageFontBoost={ageFontBoost}
            onFocusField={setFocusedFieldId}
            onUpdateFieldValue={persistence.updateFieldValue}
            onFieldKeyDown={handleFieldKeyDown}
            scaffoldCard={scaffoldCard}
            onDismissScaffold={() => setScaffoldCard(null)}
          />
        </div>

        <footer className="xpv-footer">
          <CompassCoPilotBar
            appSlug={APP_SLUG}
            appTitle={worksheet?.title || docFilename || 'XplorePreview'}
            visualTheme={visualTheme}
            displayName={aiDisplayName}
            mcpLive={mcpLive}
            lastCommand={copilot.lastCommand}
            hintText={copilot.hintText}
            busy={copilot.copilotBusy}
            isListening={copilot.isListening}
            problemKey={focusedField?.id ?? `${worksheet?.id ?? 'doc'}-${currentPage}`}
            promptChips={isMathWorksheet ? ['Show ten-frame', 'Smaller step?'] : ['Read this problem', 'Smaller step?']}
            onNudge={(attempt) => void copilot.handleNudge(attempt ?? 1)}
            onSelectPromptChip={(chip, attempt) => {
              if (chip === 'Read this problem') {
                copilot.handleReadAloud();
                return;
              }
              void copilot.handleNudge(attempt, chip);
            }}
            onStartTalk={() => void copilot.handleStartTalk()}
            onStopTalk={() => void copilot.handleStopTalk()}
            onReadAloud={copilot.handleReadAloud}
          />
        </footer>
      </div>
    );
  }
);

XplorePreview.displayName = 'XplorePreview';
