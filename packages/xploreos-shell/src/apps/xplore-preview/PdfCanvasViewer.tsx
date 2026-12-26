import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import type { WorksheetDocument, WorksheetFieldSpec } from '@xploreos/shared';
import { FileText, FolderOpen, Mic } from 'lucide-react';
import { uiSfx } from '../../utils/sound-fx';
import { ScratchInkLayer } from './ScratchInkLayer';
import { PreviewScaffoldCard } from './GradeSummaryModal';
import type { InteractionMode, PulseTone, ScaffoldCardData } from './types';

export interface PdfCanvasViewerProps {
  stageRef: React.RefObject<HTMLDivElement>;
  scratchCanvasRef: React.RefObject<HTMLCanvasElement>;
  fieldElRefs: React.MutableRefObject<Map<string, HTMLElement>>;
  scratchRef: React.MutableRefObject<Record<string, string>>;
  pdfDoc: PDFDocumentProxy | null;
  worksheetId?: string;
  loading: boolean;
  loadError: string | null;
  availableWorksheets: WorksheetDocument[];
  onSelectWorksheet: (ws: WorksheetDocument) => void;
  onOpenFinder?: (folder?: 'School' | 'My Stories') => void;
  currentPage: number;
  effectiveScale: number;
  basePageSize: { width: number; height: number };
  onBasePageSizeChange: (dims: { width: number; height: number }) => void;
  mode: InteractionMode;
  scratchTool: 'pencil' | 'eraser';
  onCommitScratchStroke: (page: number, prevSnapshot: string | null, nextDataUrl: string) => void;
  pageFields: WorksheetFieldSpec[];
  values: Record<string, string>;
  focusedFieldId: string | null;
  pulsingField: { fieldId: string; tone: PulseTone; nonce: number } | null;
  isListening: boolean;
  ageFontBoost: number;
  onFocusField: (fieldId: string) => void;
  onUpdateFieldValue: (fieldId: string, nextVal: string) => void;
  onFieldKeyDown: (e: React.KeyboardEvent, field: WorksheetFieldSpec) => void;
  scaffoldCard: ScaffoldCardData | null;
  onDismissScaffold: () => void;
}

export const PdfCanvasViewer: React.FC<PdfCanvasViewerProps> = ({
  stageRef,
  scratchCanvasRef,
  fieldElRefs,
  scratchRef,
  pdfDoc,
  worksheetId,
  loading,
  loadError,
  availableWorksheets,
  onSelectWorksheet,
  onOpenFinder,
  currentPage,
  effectiveScale,
  basePageSize,
  onBasePageSizeChange,
  mode,
  scratchTool,
  onCommitScratchStroke,
  pageFields,
  values,
  focusedFieldId,
  pulsingField,
  isListening,
  ageFontBoost,
  onFocusField,
  onUpdateFieldValue,
  onFieldKeyDown,
  scaffoldCard,
  onDismissScaffold,
}) => {
  const pdfCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);
  const [pageDims, setPageDims] = useState<{ width: number; height: number }>({ width: 612, height: 792 });
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const panStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);

  useEffect(() => {
    return () => {
      try {
        renderTaskRef.current?.cancel();
      } catch {
        // ignore
      }
      renderTaskRef.current = null;
      const canvas = pdfCanvasRef.current;
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
    };
  }, []);

  useEffect(() => {
    if (!pdfDoc) return;
    let cancelled = false;
    void (async () => {
      let page: pdfjsLib.PDFPageProxy | null = null;
      try {
        page = await pdfDoc.getPage(currentPage + 1);
        if (cancelled) return;
        const baseVp = page.getViewport({ scale: 1 });
        if (Math.abs(baseVp.width - basePageSize.width) > 1 || Math.abs(baseVp.height - basePageSize.height) > 1) {
          onBasePageSizeChange({ width: baseVp.width, height: baseVp.height });
        }

        const vp = page.getViewport({ scale: effectiveScale });
        const cssW = Math.round(vp.width);
        const cssH = Math.round(vp.height);
        setPageDims({ width: cssW, height: cssH });

        const canvas = pdfCanvasRef.current;
        if (!canvas) return;

        if (renderTaskRef.current) {
          try {
            renderTaskRef.current.cancel();
          } catch {
            // ignore
          }
          renderTaskRef.current = null;
        }

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(vp.width * dpr);
        canvas.height = Math.floor(vp.height * dpr);
        canvas.style.width = `${cssW}px`;
        canvas.style.height = `${cssH}px`;

        const task = page.render({
          canvas,
          viewport: vp,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
          annotationMode: pdfjsLib.AnnotationMode.ENABLE_FORMS,
          background: '#FAF7F0',
        });
        renderTaskRef.current = task;
        await task.promise;
        if (renderTaskRef.current === task) renderTaskRef.current = null;
      } catch {
        // Cancelled render task on rapid zoom/page switch
      } finally {
        try {
          page?.cleanup();
        } catch {}
      }
    })();
    return () => {
      cancelled = true;
      try {
        renderTaskRef.current?.cancel();
      } catch {
        // ignore
      }
      renderTaskRef.current = null;
    };
  }, [pdfDoc, currentPage, effectiveScale, basePageSize.width, basePageSize.height, onBasePageSizeChange]);

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (mode !== 'hand' || e.button !== 0 || !stageRef.current) return;
    setIsPanning(true);
    panStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: stageRef.current.scrollLeft,
      scrollTop: stageRef.current.scrollTop,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = panStateRef.current;
    if (!p || p.pointerId !== e.pointerId || !stageRef.current) return;
    stageRef.current.scrollLeft = p.scrollLeft - (e.clientX - p.startX);
    stageRef.current.scrollTop = p.scrollTop - (e.clientY - p.startY);
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!panStateRef.current || panStateRef.current.pointerId !== e.pointerId) return;
    panStateRef.current = null;
    setIsPanning(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  return (
    <div
      ref={stageRef}
      className={`xpv-stage ${mode === 'hand' ? 'is-hand' : ''} ${isPanning ? 'is-panning' : ''}`}
      onPointerDown={handleStagePointerDown}
      onPointerMove={handleStagePointerMove}
      onPointerUp={handleStagePointerUp}
      onPointerCancel={handleStagePointerUp}
    >
      {loading ? (
        <div className="xpv-state-card" data-testid="preview-loading">
          <FileText size={32} />
          <div style={{ fontWeight: 700, fontSize: 15 }}>Opening PDF…</div>
          <div style={{ fontSize: 13, opacity: 0.78 }}>Preparing crisp vector pages and answer boxes.</div>
        </div>
      ) : loadError ? (
        <div className="xpv-state-card" data-testid="preview-error">
          <FileText size={32} />
          <div style={{ fontWeight: 700, fontSize: 15 }}>{loadError}</div>
          {onOpenFinder && (
            <button
              type="button"
              className="xpv-btn is-active"
              onClick={() => {
                uiSfx.clickThunk();
                onOpenFinder('School');
              }}
            >
              <FolderOpen size={15} /> Open School Folder in Finder
            </button>
          )}
        </div>
      ) : !pdfDoc ? (
        <div className="xpv-state-card" data-testid="preview-empty">
          <FileText size={34} />
          <div style={{ fontWeight: 700, fontSize: 16 }}>XplorePreview</div>
          <div style={{ fontSize: 13, opacity: 0.8 }}>
            Open any assigned worksheet from Today or double-click a PDF in Finder.
          </div>
          {availableWorksheets.length > 0 && (
            <div className="xpv-ws-list">
              {availableWorksheets.map((ws) => (
                <button
                  key={ws.id}
                  type="button"
                  className="xpv-ws-item"
                  onClick={() => {
                    uiSfx.clickThunk();
                    onSelectWorksheet(ws);
                  }}
                >
                  <span>
                    <strong>{ws.title}</strong>
                    <div style={{ fontSize: 11.5, opacity: 0.75 }}>{ws.subject}</div>
                  </span>
                  <span style={{ fontSize: 12, fontWeight: 700, color: '#10b981' }}>
                    +{ws.rewardCoins} Coins
                  </span>
                </button>
              ))}
            </div>
          )}
          {onOpenFinder && (
            <button
              type="button"
              className="xpv-btn is-active"
              onClick={() => {
                uiSfx.clickThunk();
                onOpenFinder('School');
              }}
            >
              <FolderOpen size={15} /> Browse School PDFs in Finder
            </button>
          )}
        </div>
      ) : (
        <>
          <div
            className="xpv-paper-sheet"
            data-testid="preview-paper-sheet"
            style={{ width: pageDims.width, height: pageDims.height }}
          >
            <canvas ref={pdfCanvasRef} className="xpv-pdf-canvas" data-testid="preview-pdf-canvas" />

            <ScratchInkLayer
              canvasRef={scratchCanvasRef}
              mode={mode}
              scratchTool={scratchTool}
              currentPage={currentPage}
              basePageSize={basePageSize}
              worksheetId={worksheetId}
              scratchRef={scratchRef}
              onCommitStroke={onCommitScratchStroke}
            />

            <div className="xpv-fields-layer" data-testid="preview-fields-layer">
              {pageFields.map((field) => {
                const val = values[field.id] ?? '';
                const isFocused = focusedFieldId === field.id;
                const isPulsing = pulsingField?.fieldId === field.id;
                const pulseClass = isPulsing ? `is-pulsing-${pulsingField.tone}` : '';

                if (field.kind === 'choice_bubble') {
                  const opts =
                    field.choiceOptions && field.choiceOptions.length > 0
                      ? field.choiceOptions
                      : [{ value: 'checked', label: field.promptSummary || 'Select', rectPct: field.rectPct }];
                  return (
                    <React.Fragment key={field.id}>
                      {opts.map((opt, optIdx) => {
                        const selected = val === opt.value;
                        const cx = (opt.rectPct.x + opt.rectPct.w / 2) * 100;
                        const cy = (opt.rectPct.y + opt.rectPct.h / 2) * 100;
                        return (
                          <button
                            key={`${field.id}-${opt.value}-${optIdx}`}
                            ref={(el) => {
                              if (optIdx === 0) {
                                if (el) fieldElRefs.current.set(field.id, el);
                                else fieldElRefs.current.delete(field.id);
                              }
                            }}
                            type="button"
                            role={opts.length > 1 ? 'radio' : 'checkbox'}
                            aria-checked={selected}
                            aria-label={opt.label || `Choice ${opt.value}`}
                            data-testid={`preview-choice-${field.id}-${opt.value}`}
                            className={`xpv-choice-btn ${selected ? 'is-selected' : ''} ${pulseClass}`}
                            style={{ left: `${cx}%`, top: `${cy}%` }}
                            onFocus={() => onFocusField(field.id)}
                            onClick={() => {
                              uiSfx.clickThunk();
                              onFocusField(field.id);
                              const next = opts.length === 1 && selected ? '' : opt.value;
                              onUpdateFieldValue(field.id, next);
                            }}
                            onKeyDown={(e) => onFieldKeyDown(e, field)}
                          >
                            <span className="xpv-choice-dot" />
                          </button>
                        );
                      })}
                    </React.Fragment>
                  );
                }

                const boxH = Math.max(20, field.rectPct.h * pageDims.height);
                const computedFontPx =
                  field.kind === 'carry_box'
                    ? Math.max(11, Math.min(16, Math.round(boxH * 0.62 * ageFontBoost)))
                    : field.kind === 'number_box'
                      ? Math.max(14, Math.min(26, Math.round(boxH * 0.64 * ageFontBoost)))
                      : Math.max(13, Math.min(20, Math.round(boxH * 0.56 * ageFontBoost)));

                const flipPillLeft = field.rectPct.x + field.rectPct.w > 0.66;

                return (
                  <div
                    key={field.id}
                    className="xpv-field-wrap"
                    style={{
                      left: `${field.rectPct.x * 100}%`,
                      top: `${field.rectPct.y * 100}%`,
                      width: `${field.rectPct.w * 100}%`,
                      height: `${field.rectPct.h * 100}%`,
                    }}
                  >
                    {field.kind === 'multiline_notes' ? (
                      <textarea
                        ref={(el) => {
                          if (el) fieldElRefs.current.set(field.id, el);
                          else fieldElRefs.current.delete(field.id);
                        }}
                        data-testid={`preview-field-${field.id}`}
                        data-field-index={field.index}
                        aria-label={field.promptSummary || `Box ${field.index}`}
                        className={`xpv-input kind-multiline_notes ${pulseClass}`}
                        style={{ fontSize: Math.max(13, Math.min(18, Math.round(14 * ageFontBoost))) }}
                        value={val}
                        maxLength={field.maxLength}
                        onFocus={() => onFocusField(field.id)}
                        onChange={(e) => onUpdateFieldValue(field.id, e.target.value)}
                        onKeyDown={(e) => onFieldKeyDown(e, field)}
                      />
                    ) : (
                      <input
                        ref={(el) => {
                          if (el) fieldElRefs.current.set(field.id, el);
                          else fieldElRefs.current.delete(field.id);
                        }}
                        type="text"
                        inputMode={field.kind === 'number_box' || field.kind === 'carry_box' ? 'numeric' : 'text'}
                        data-testid={`preview-field-${field.id}`}
                        data-field-index={field.index}
                        aria-label={field.promptSummary || `Box ${field.index}`}
                        className={`xpv-input kind-${field.kind} ${pulseClass}`}
                        style={{ fontSize: computedFontPx }}
                        value={val}
                        maxLength={field.maxLength}
                        onFocus={() => onFocusField(field.id)}
                        onChange={(e) => onUpdateFieldValue(field.id, e.target.value)}
                        onKeyDown={(e) => onFieldKeyDown(e, field)}
                      />
                    )}

                    {isFocused && isListening && (
                      <div
                        data-testid="preview-listening-pill"
                        className={`xpv-listening-pill ${flipPillLeft ? 'flip-left' : ''}`}
                        role="status"
                        aria-live="polite"
                      >
                        <Mic size={13} />
                        <span>Right Cmd · Listening</span>
                        <span className="xpv-wave-bars" aria-hidden="true">
                          <span className="xpv-wave-bar" />
                          <span className="xpv-wave-bar" />
                          <span className="xpv-wave-bar" />
                          <span className="xpv-wave-bar" />
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {scaffoldCard && <PreviewScaffoldCard scaffoldCard={scaffoldCard} onDismiss={onDismissScaffold} />}
        </>
      )}
    </div>
  );
};
