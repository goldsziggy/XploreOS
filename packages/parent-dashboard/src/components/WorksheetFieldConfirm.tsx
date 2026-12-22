import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  WorksheetAdminDetail,
  WorksheetAnswerKeyEntry,
  WorksheetFieldKind,
  WorksheetFieldSpec,
  WorksheetGradingMode,
} from '@xploreos/shared';
import {
  AlertTriangle,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Coins,
  Minus,
  Plus,
  Save,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  assignAdminWorksheet,
  updateAdminWorksheetFields,
  worksheetPageImageUrl,
  withDashboardToken,
} from '../utils/worksheets-api';
import type { ToastSender } from './PiggyBankCard';

interface WorksheetFieldConfirmProps {
  detail: WorksheetAdminDetail;
  backLabel?: string;
  connected?: boolean;
  onBack: () => void;
  onUpdated: (detail: WorksheetAdminDetail) => void;
  onAssigned?: (detail: WorksheetAdminDetail) => void;
  onToast: ToastSender;
}

const FIELD_KIND_LABELS: ReadonlyArray<{ kind: WorksheetFieldKind; label: string }> = [
  { kind: 'number_box', label: 'Number' },
  { kind: 'carry_box', label: 'Carry' },
  { kind: 'text_line', label: 'Text' },
  { kind: 'multiline_notes', label: 'Notes' },
  { kind: 'choice_bubble', label: 'Choice' },
];

function defaultGradingModeForKind(kind: WorksheetFieldKind): WorksheetGradingMode {
  if (kind === 'number_box' || kind === 'carry_box') return 'exact_number';
  if (kind === 'choice_bubble') return 'choice_id';
  if (kind === 'multiline_notes') return 'parent_rubric';
  return 'normalized_text';
}

function clamp01(n: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, n));
}

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

type DragState =
  | {
      kind: 'move';
      fieldId: string;
      startClientX: number;
      startClientY: number;
      originX: number;
      originY: number;
      w: number;
      h: number;
    }
  | {
      kind: 'resize';
      fieldId: string;
      startClientX: number;
      startClientY: number;
      originX: number;
      originY: number;
      originW: number;
      originH: number;
    };

export const WorksheetFieldConfirm: React.FC<WorksheetFieldConfirmProps> = ({
  detail,
  backLabel = 'Today & School',
  connected = true,
  onBack,
  onUpdated,
  onAssigned,
  onToast,
}) => {
  const ws = detail.worksheet;
  const [title, setTitle] = useState(ws.title);
  const [rewardCoins, setRewardCoins] = useState(ws.rewardCoins ?? 15);
  const [fields, setFields] = useState<WorksheetFieldSpec[]>(ws.fields);
  const [answerKey, setAnswerKey] = useState<WorksheetAnswerKeyEntry[]>(detail.answerKey ?? []);
  const [activePage, setActivePage] = useState(0);
  const [editMode, setEditMode] = useState(false);
  const [addOnTap, setAddOnTap] = useState(false);
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(ws.fields[0]?.id ?? null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [imgError, setImgError] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);

  useEffect(() => {
    setTitle(detail.worksheet.title);
    setRewardCoins(detail.worksheet.rewardCoins ?? 15);
    setFields(detail.worksheet.fields);
    setAnswerKey(detail.answerKey ?? []);
    setSelectedFieldId((prev) =>
      prev && detail.worksheet.fields.some((f) => f.id === prev)
        ? prev
        : detail.worksheet.fields[0]?.id ?? null
    );
    setDirty(false);
    setImgError(false);
  }, [detail.worksheet.id, detail.worksheet.updatedAt]);

  const pageFields = useMemo(
    () => fields.filter((f) => f.page === activePage),
    [fields, activePage]
  );

  const selectedField = useMemo(
    () => fields.find((f) => f.id === selectedFieldId) ?? null,
    [fields, selectedFieldId]
  );

  const selectedAnswerEntry = useMemo(
    () => answerKey.find((a) => a.fieldId === selectedFieldId) ?? null,
    [answerKey, selectedFieldId]
  );

  const answerCount = useMemo(
    () => answerKey.filter((entry) => entry.acceptedAnswers.some((a) => a.trim().length > 0)).length,
    [answerKey]
  );

  const pageImageSrc = useMemo(() => {
    const customUrl = ws.previewPageUrls?.[activePage];
    return customUrl && customUrl.trim() ? withDashboardToken(customUrl) : worksheetPageImageUrl(ws.id, activePage);
  }, [ws.id, ws.previewPageUrls, activePage]);

  const updateField = useCallback((fieldId: string, updater: (f: WorksheetFieldSpec) => WorksheetFieldSpec) => {
    setFields((prev) => prev.map((f) => (f.id === fieldId ? updater(f) : f)));
    setDirty(true);
  }, []);

  const updateSelectedAnswer = useCallback(
    (fieldId: string, rawCsv: string, kind: WorksheetFieldKind) => {
      const answers = rawCsv
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean);
      setAnswerKey((prev) => {
        const exists = prev.some((e) => e.fieldId === fieldId);
        if (exists) {
          return prev.map((e) =>
            e.fieldId === fieldId ? { ...e, acceptedAnswers: answers } : e
          );
        }
        return [
          ...prev,
          {
            fieldId,
            acceptedAnswers: answers,
            gradingMode: defaultGradingModeForKind(kind),
          },
        ];
      });
      setDirty(true);
    },
    []
  );

  const addBoxAtPct = useCallback(
    (centerX: number, centerY: number) => {
      const w = 0.14;
      const h = 0.055;
      const x = round4(clamp01(centerX - w / 2, 0.01, 1 - w - 0.01));
      const y = round4(clamp01(centerY - h / 2, 0.01, 1 - h - 0.01));
      const nextIndex = fields.length + 1;
      const id = `f${Date.now().toString(36)}_${nextIndex}`;
      const newField: WorksheetFieldSpec = {
        id,
        index: nextIndex,
        page: activePage,
        kind: 'number_box',
        rectPct: { x, y, w, h },
        promptSummary: `Problem ${nextIndex}`,
        maxLength: 6,
        tabOrder: nextIndex - 1,
      };
      setFields((prev) => [...prev, newField]);
      setAnswerKey((prev) => [
        ...prev,
        {
          fieldId: id,
          acceptedAnswers: [],
          gradingMode: 'exact_number',
        },
      ]);
      setSelectedFieldId(id);
      setDirty(true);
    },
    [activePage, fields.length]
  );

  const handleDeleteSelected = useCallback(() => {
    if (!selectedFieldId) return;
    setFields((prev) => {
      const remaining = prev
        .filter((f) => f.id !== selectedFieldId)
        .map((f, idx) => ({ ...f, index: idx + 1, tabOrder: idx }));
      setSelectedFieldId(remaining[0]?.id ?? null);
      return remaining;
    });
    setAnswerKey((prev) => prev.filter((a) => a.fieldId !== selectedFieldId));
    setDirty(true);
  }, [selectedFieldId]);

  const handleCanvasClick = (ev: React.MouseEvent<HTMLDivElement>) => {
    if (!editMode || !addOnTap) return;
    if ((ev.target as HTMLElement).closest('[data-ws-box="true"]')) return;
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const pctX = (ev.clientX - rect.left) / rect.width;
    const pctY = (ev.clientY - rect.top) / rect.height;
    addBoxAtPct(pctX, pctY);
  };

  const handleBoxPointerDown = (
    ev: React.PointerEvent<HTMLElement>,
    field: WorksheetFieldSpec,
    mode: 'move' | 'resize'
  ) => {
    ev.stopPropagation();
    setSelectedFieldId(field.id);
    if (!editMode) return;
    ev.currentTarget.setPointerCapture(ev.pointerId);
    if (mode === 'move') {
      dragRef.current = {
        kind: 'move',
        fieldId: field.id,
        startClientX: ev.clientX,
        startClientY: ev.clientY,
        originX: field.rectPct.x,
        originY: field.rectPct.y,
        w: field.rectPct.w,
        h: field.rectPct.h,
      };
    } else {
      dragRef.current = {
        kind: 'resize',
        fieldId: field.id,
        startClientX: ev.clientX,
        startClientY: ev.clientY,
        originX: field.rectPct.x,
        originY: field.rectPct.y,
        originW: field.rectPct.w,
        originH: field.rectPct.h,
      };
    }
  };

  const handleBoxPointerMove = (ev: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || !editMode) return;
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;

    const dx = (ev.clientX - drag.startClientX) / rect.width;
    const dy = (ev.clientY - drag.startClientY) / rect.height;

    if (drag.kind === 'move') {
      const nextX = round4(clamp01(drag.originX + dx, 0, Math.max(0, 1 - drag.w)));
      const nextY = round4(clamp01(drag.originY + dy, 0, Math.max(0, 1 - drag.h)));
      updateField(drag.fieldId, (f) => ({
        ...f,
        rectPct: { ...f.rectPct, x: nextX, y: nextY },
      }));
    } else {
      const nextW = round4(clamp01(drag.originW + dx, 0.04, Math.max(0.04, 1 - drag.originX)));
      const nextH = round4(clamp01(drag.originH + dy, 0.025, Math.max(0.025, 1 - drag.originY)));
      updateField(drag.fieldId, (f) => ({
        ...f,
        rectPct: { ...f.rectPct, w: nextW, h: nextH },
      }));
    }
  };

  const handleBoxPointerUp = (ev: React.PointerEvent<HTMLElement>) => {
    if (dragRef.current) {
      dragRef.current = null;
      try {
        ev.currentTarget.releasePointerCapture(ev.pointerId);
      } catch {
        // Pointer may already be released.
      }
    }
  };

  const persistFields = async (): Promise<WorksheetAdminDetail> => {
    setSaving(true);
    try {
      const updated = await updateAdminWorksheetFields(ws.id, {
        title: title.trim() || ws.title,
        rewardCoins,
        fields,
        answerKey,
      });
      setDirty(false);
      onUpdated(updated);
      return updated;
    } finally {
      setSaving(false);
    }
  };

  const handleSaveChanges = async () => {
    try {
      await persistFields();
      onToast('success', `Saved ${fields.length} fillable boxes & answer key.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not save box edits');
    }
  };

  const handleAssignToToday = async () => {
    setAssigning(true);
    try {
      if (dirty) {
        await persistFields();
      }
      const res = await assignAdminWorksheet(ws.id, {
        rewardCoins,
        title: title.trim() || ws.title,
        addToChecklist: true,
      });
      onUpdated(res.detail);
      onAssigned?.(res.detail);
      onToast(
        'success',
        `Assigned "${res.detail.worksheet.title}" to Today (+${rewardCoins} Coins).`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not assign worksheet');
    } finally {
      setAssigning(false);
    }
  };

  const isAlreadyAssigned =
    ws.status === 'assigned' || ws.status === 'in_progress' || ws.status === 'submitted' || ws.status === 'approved';

  const ocrEngine = detail.ocrEngineUsed;
  const nonEmptyWarnings = useMemo(
    () => (detail.warnings ?? []).map((w) => w.trim()).filter(Boolean),
    [detail.warnings]
  );
  const ocrEngineLabel =
    ocrEngine === 'tesseract_native'
      ? 'Tesseract OCR'
      : ocrEngine === 'tesseract_wasm'
        ? 'Tesseract WASM OCR'
        : ocrEngine === 'pdf_acroform'
          ? 'PDF AcroForm'
          : null;
  const isFallbackOcr =
    ocrEngine === 'fallback' || (!ocrEngine && detail.extractionEngine === 'offline_ocr');
  const statusSummarySuffix = ocrEngineLabel
    ? answerCount > 0
      ? `${ocrEngineLabel} + Compass Key Saved`
      : `${ocrEngineLabel} · Ready to Key`
    : answerCount > 0
      ? 'Answer Key Saved'
      : 'Ready to Key';
  const wordBank = ws.wordBank ?? detail.blueprint?.wordBank ?? [];

  return (
    <section
      className="ws-confirm-view"
      data-testid="worksheet-field-confirm"
      aria-label="Confirm Fillable PDF"
    >
      {/* Top Bar (< Today & School · Confirm Fillable PDF) */}
      <div className="ws-subview-header">
        <button
          type="button"
          className="ws-back-link"
          data-testid="ws-confirm-back-btn"
          onClick={onBack}
        >
          <ChevronLeft size={16} />
          <span>{backLabel}</span>
        </button>
        <h2 className="ws-subview-title">Confirm Fillable PDF</h2>
      </div>

      {/* Status Pill: ✓ N Fillable Fields · Tesseract OCR + Compass Key Saved */}
      <div className="ws-status-pill-row">
        <div
          className="ws-confirm-pill"
          data-testid="ws-confirm-summary-pill"
          data-ocr-engine={ocrEngine ?? detail.extractionEngine ?? 'unknown'}
        >
          <Check size={15} strokeWidth={2.5} />
          <span>
            {fields.length} Fillable {fields.length === 1 ? 'Field' : 'Fields'} · {statusSummarySuffix}
          </span>
        </div>
        {isFallbackOcr && (
          <span className="pill-badge pill-amber" data-testid="ws-offline-ocr-badge">
            Fallback OCR · Verify Boxes
          </span>
        )}
      </div>

      {nonEmptyWarnings.length > 0 && (
        <div className="alert-banner alert-amber" data-testid="ws-confirm-warning-banner">
          <AlertTriangle size={14} />
          <span>{nonEmptyWarnings[0]}</span>
        </div>
      )}

      {/* Editable Worksheet Title + Coin Reward Stepper */}
      <div className="ws-meta-bar">
        <label className="ws-title-field">
          <span className="ws-mini-label">Worksheet Title</span>
          <input
            type="text"
            className="field-input field-input-sm"
            data-testid="ws-confirm-title-input"
            value={title}
            maxLength={90}
            onChange={(ev) => {
              setTitle(ev.target.value);
              setDirty(true);
            }}
          />
        </label>

        <div className="ws-coin-stepper" aria-label="Reward coins">
          <span className="ws-mini-label">Reward</span>
          <div className="ws-coin-stepper-ctrl">
            <button
              type="button"
              className="ws-stepper-btn"
              aria-label="Decrease reward coins"
              disabled={rewardCoins <= 0}
              onClick={() => {
                setRewardCoins((c) => Math.max(0, c - 5));
                setDirty(true);
              }}
            >
              <Minus size={13} />
            </button>
            <span className="ws-coin-pill" data-testid="ws-confirm-coins-pill">
              <Coins size={13} /> +{rewardCoins} Coins
            </span>
            <button
              type="button"
              className="ws-stepper-btn"
              aria-label="Increase reward coins"
              disabled={rewardCoins >= 50}
              onClick={() => {
                setRewardCoins((c) => Math.min(50, c + 5));
                setDirty(true);
              }}
            >
              <Plus size={13} />
            </button>
          </div>
        </div>
      </div>

      {/* Multi-page switcher */}
      {ws.pageCount > 1 && (
        <div className="ws-page-switcher" role="navigation" aria-label="Worksheet pages">
          <button
            type="button"
            className="btn btn-secondary btn-xs"
            disabled={activePage <= 0}
            onClick={() => {
              setActivePage((p) => Math.max(0, p - 1));
              setImgError(false);
            }}
          >
            <ChevronLeft size={14} /> Prev
          </button>
          <span className="ws-page-indicator">
            Page {activePage + 1} of {ws.pageCount}
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-xs"
            disabled={activePage >= ws.pageCount - 1}
            onClick={() => {
              setActivePage((p) => Math.min(ws.pageCount - 1, p + 1));
              setImgError(false);
            }}
          >
            Next <ChevronRight size={14} />
          </button>
        </div>
      )}

      {/* Word Bank Detected Chip Row (above worksheet preview) */}
      {wordBank.length > 0 && (
        <div className="ws-wordbank-bar" data-testid="ws-confirm-wordbank">
          <span className="ws-wordbank-label">
            <BookOpen size={13} />
            <span>Word Bank Detected:</span>
          </span>
          <div className="ws-wordbank-chips">
            {wordBank.map((word) => (
              <span key={word} className="ws-wordbank-chip">
                {word}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Daylight Ivory (#FAF7F0) Worksheet Page with Glowing Cyan AcroForm Overlays */}
      <div className="ws-paper-shell">
        {editMode && (
          <div className="ws-edit-toolbar" data-testid="ws-box-edit-toolbar">
            <span className="ws-edit-hint">
              {addOnTap
                ? 'Tap anywhere on the page to place a new box.'
                : 'Drag any cyan box to move, or drag its corner to resize.'}
            </span>
            <div className="ws-edit-toolbar-actions">
              <button
                type="button"
                className={`btn btn-xs ${addOnTap ? 'btn-emerald' : 'btn-secondary'}`}
                data-testid="ws-tap-to-add-toggle"
                onClick={() => setAddOnTap((v) => !v)}
              >
                <Plus size={13} />
                {addOnTap ? 'Placing Box…' : 'Tap to Add'}
              </button>
              <button
                type="button"
                className="btn btn-emerald btn-xs"
                data-testid="ws-save-fields-btn"
                disabled={saving || !dirty || !connected}
                onClick={() => void handleSaveChanges()}
              >
                <Save size={13} />
                {saving ? 'Saving…' : 'Save Boxes'}
              </button>
            </div>
          </div>
        )}

        <div
          ref={stageRef}
          className={`ws-paper-stage ${editMode ? 'is-editing' : ''} ${addOnTap ? 'is-adding' : ''}`}
          data-testid="ws-paper-stage"
          onClick={handleCanvasClick}
        >
          {!imgError ? (
            <img
              src={pageImageSrc}
              alt={`${title} — Page ${activePage + 1}`}
              className="ws-paper-img"
              draggable={false}
              onError={() => setImgError(true)}
            />
          ) : (
            <div className="ws-paper-fallback">
              <div className="ws-paper-fallback-head">
                <span>Name: ____________</span>
                <span>Date: ________</span>
              </div>
              <div className="ws-paper-fallback-title">{title}</div>
              <div className="ws-paper-fallback-sub">
                {ws.subject} · Grade {ws.gradeBand} · Page {activePage + 1}
              </div>
            </div>
          )}

          {/* Glowing Cyan AcroForm Field Overlays */}
          {pageFields.map((field) => {
            const isSelected = field.id === selectedFieldId;
            const ansEntry = answerKey.find((a) => a.fieldId === field.id);
            const primaryAnswer = ansEntry?.acceptedAnswers[0];
            return (
              <div
                key={field.id}
                data-ws-box="true"
                data-testid={`ws-field-box-${field.index}`}
                role="button"
                tabIndex={0}
                aria-label={`Field ${field.index}${field.promptSummary ? `: ${field.promptSummary}` : ''}`}
                className={`ws-acroform-box ${isSelected ? 'is-selected' : ''} ${
                  editMode ? 'is-draggable' : ''
                }`}
                style={{
                  left: `${field.rectPct.x * 100}%`,
                  top: `${field.rectPct.y * 100}%`,
                  width: `${field.rectPct.w * 100}%`,
                  height: `${field.rectPct.h * 100}%`,
                }}
                onPointerDown={(ev) => handleBoxPointerDown(ev, field, 'move')}
                onPointerMove={handleBoxPointerMove}
                onPointerUp={handleBoxPointerUp}
                onClick={(ev) => {
                  ev.stopPropagation();
                  setSelectedFieldId(field.id);
                }}
                onKeyDown={(ev) => {
                  if (ev.key === 'Enter' || ev.key === ' ') {
                    ev.preventDefault();
                    setSelectedFieldId(field.id);
                  }
                }}
              >
                <span className="ws-box-index">#{field.index}</span>
                {primaryAnswer && !editMode && (
                  <span className="ws-box-key-preview">{primaryAnswer}</span>
                )}
                {editMode && isSelected && (
                  <span
                    className="ws-box-resize-handle"
                    title="Drag to resize box"
                    onPointerDown={(ev) => handleBoxPointerDown(ev, field, 'resize')}
                    onPointerMove={handleBoxPointerMove}
                    onPointerUp={handleBoxPointerUp}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Selected Field Inspector & Answer Key Editor (visible in Adjust mode or when inspecting) */}
      {editMode && selectedField && (
        <div className="ws-field-inspector panel-card" data-testid="ws-field-inspector">
          <div className="ws-inspector-head">
            <div className="ws-inspector-title">
              Field #{selectedField.index} · Page {selectedField.page + 1}
            </div>
            <button
              type="button"
              className="btn btn-crimson-ghost btn-xs"
              data-testid="ws-delete-field-btn"
              onClick={handleDeleteSelected}
            >
              <Trash2 size={13} /> Delete Box
            </button>
          </div>

          <div className="ws-kind-pills" role="group" aria-label="Field kind">
            {FIELD_KIND_LABELS.map((item) => (
              <button
                key={item.kind}
                type="button"
                className={`ws-kind-chip ${selectedField.kind === item.kind ? 'active' : ''}`}
                onClick={() => {
                  updateField(selectedField.id, (f) => ({ ...f, kind: item.kind }));
                  setAnswerKey((prev) =>
                    prev.map((a) =>
                      a.fieldId === selectedField.id
                        ? { ...a, gradingMode: defaultGradingModeForKind(item.kind) }
                        : a
                    )
                  );
                }}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="field-grid">
            <label className="field-label">
              Prompt Label
              <input
                type="text"
                className="field-input field-input-sm"
                value={selectedField.promptSummary}
                placeholder="e.g. 8 + 7 ="
                onChange={(ev) =>
                  updateField(selectedField.id, (f) => ({ ...f, promptSummary: ev.target.value }))
                }
              />
            </label>
            <label className="field-label">
              Answer Key (comma-separated)
              <input
                type="text"
                className="field-input field-input-sm"
                data-testid="ws-answer-key-input"
                value={selectedAnswerEntry?.acceptedAnswers.join(', ') ?? ''}
                placeholder="e.g. 15"
                onChange={(ev) =>
                  updateSelectedAnswer(selectedField.id, ev.target.value, selectedField.kind)
                }
              />
            </label>
          </div>
        </div>
      )}

      {/* 2-Column Tactile Bottom Action Grid (Mock 25 Right: >= 48px touch targets) */}
      <div className="ws-confirm-actions-grid">
        <button
          type="button"
          className="ws-action-squircle ws-action-emerald"
          data-testid="ws-assign-today-btn"
          disabled={!connected || assigning || saving}
          onClick={() => void handleAssignToToday()}
        >
          <span className="ws-action-emerald-badge" aria-hidden="true">
            <Coins size={16} />
          </span>
          <span className="ws-action-text">
            <strong>{assigning ? 'Assigning…' : isAlreadyAssigned ? 'Re-Assign to Today' : 'Assign to Today'}</strong>
            <small>· +{rewardCoins} Coins</small>
          </span>
        </button>

        <button
          type="button"
          className={`ws-action-squircle ws-action-surface ${editMode ? 'is-active' : ''}`}
          data-testid="ws-adjust-boxes-btn"
          onClick={() => {
            setEditMode((v) => !v);
            setAddOnTap(false);
          }}
        >
          {editMode ? <SlidersHorizontal size={17} /> : <Plus size={17} />}
          <span className="ws-action-text">
            <strong>{editMode ? 'Done Adjusting' : 'Adjust / + Add Box'}</strong>
            <small>{editMode ? (dirty ? 'Unsaved changes' : 'Boxes ready') : 'Move, resize & key'}</small>
          </span>
        </button>
      </div>
    </section>
  );
};
