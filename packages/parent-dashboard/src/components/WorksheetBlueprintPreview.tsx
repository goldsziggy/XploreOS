import React, { useMemo, useState } from 'react';
import {
  EDUCATION_GRADE_LABELS,
  EDUCATION_SUBJECT_META,
  normalizeEducationSubjectSlug,
  type WorksheetAdminDetail,
  type WorksheetBlueprint,
  type WorksheetVisualDiagramSpec,
} from '@xploreos/shared';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Coins,
  Printer,
  Sparkles,
  Star,
} from 'lucide-react';
import { printWorksheetToCups } from '../api';
import {
  assignAdminWorksheet,
  deliverAdminWorksheet,
  formatChallengeTierMeta,
  worksheetPageImageUrl,
  worksheetPrintPdfUrl,
  withDashboardToken,
} from '../utils/worksheets-api';
import type { ToastSender } from './PiggyBankCard';

interface WorksheetBlueprintPreviewProps {
  detail: WorksheetAdminDetail;
  childName?: string;
  backLabel?: string;
  connected?: boolean;
  onBack: () => void;
  onAssigned?: (detail: WorksheetAdminDetail) => void;
  onToast: ToastSender;
}

const BlueprintVisualDiagram: React.FC<{ spec: WorksheetVisualDiagramSpec }> = ({ spec }) => {
  if (spec.kind === 'ten_frame_pair') {
    const first = Math.max(0, Math.min(10, spec.firstCount ?? 8));
    const second = Math.max(0, Math.min(10, spec.secondCount ?? 5));
    const renderFrame = (filled: number, tone: 'blue' | 'amber', key: string) => (
      <div key={key} className="ws-vec-tenframe">
        {Array.from({ length: 10 }, (_, idx) => (
          <span
            key={idx}
            className={`ws-vec-cell ${idx < filled ? `filled-${tone}` : ''}`}
          />
        ))}
      </div>
    );
    return (
      <div className="ws-vec-diagram-row">
        {renderFrame(first, 'blue', 'a')}
        {renderFrame(second, 'amber', 'b')}
      </div>
    );
  }

  if (spec.kind === 'base_ten_regroup') {
    const tens = Math.max(1, Math.min(6, (spec.tensA ?? 1) + (spec.tensB ?? 2)));
    const ones = Math.max(1, Math.min(10, (spec.onesA ?? 4) + (spec.onesB ?? 2)));
    return (
      <div className="ws-vec-diagram-row">
        <div className="ws-vec-baseten-rods">
          {Array.from({ length: tens }, (_, i) => (
            <span key={i} className="ws-vec-rod" />
          ))}
        </div>
        <span className="ws-vec-arrow">→</span>
        <div className="ws-vec-baseten-ones">
          {Array.from({ length: Math.min(8, ones) }, (_, i) => (
            <span key={i} className="ws-vec-unit" />
          ))}
        </div>
      </div>
    );
  }

  if (spec.kind === 'number_line_hops') {
    const hops = spec.hops ?? [{ delta: 10, label: '+10' }, { delta: 5, label: '+5' }];
    return (
      <div className="ws-vec-numberline">
        <div className="ws-vec-hops">
          {hops.map((hop, idx) => (
            <span key={idx} className="ws-vec-hop-arc">
              {hop.label ?? `${hop.delta >= 0 ? '+' : ''}${hop.delta}`}
            </span>
          ))}
        </div>
        <div className="ws-vec-axis" />
      </div>
    );
  }

  if (spec.kind === 'word_bank_box' && spec.words && spec.words.length > 0) {
    return (
      <div className="ws-vec-wordbank">
        {spec.words.map((word) => (
          <span key={word} className="ws-vec-word-chip">
            {word}
          </span>
        ))}
      </div>
    );
  }

  if (spec.kind === 'fraction_bars' && spec.bars && spec.bars.length > 0) {
    return (
      <div className="ws-vec-fracs">
        {spec.bars.slice(0, 3).map((bar, idx) => (
          <div key={idx} className="ws-vec-frac-bar">
            {Array.from({ length: Math.min(8, bar.denominator) }, (_, cell) => (
              <span
                key={cell}
                className={`ws-vec-frac-cell ${cell < bar.numerator ? 'is-filled' : ''}`}
              />
            ))}
          </div>
        ))}
      </div>
    );
  }

  if (spec.kind === 'integer_bars') {
    const first = Math.max(1, Math.min(12, spec.firstCount ?? 6));
    const second = Math.max(1, Math.min(12, spec.secondCount ?? 4));
    const bars =
      spec.bars && spec.bars.length > 0
        ? spec.bars.slice(0, 4).map((b) => ({
            count: Math.max(1, Math.min(12, b.numerator || 1)),
            total: Math.max(1, Math.min(12, b.denominator || 10)),
            label: b.label ?? `${b.numerator}`,
          }))
        : [
            { count: first, total: Math.max(first, second, 10), label: `${first}` },
            { count: second, total: Math.max(first, second, 10), label: `${second}` },
          ];
    return (
      <div className="ws-vec-integer-bars" data-testid="ws-vec-integer-bars">
        {bars.map((bar, idx) => (
          <div key={idx} className="ws-vec-int-row">
            <span className="ws-vec-int-label">{bar.label}</span>
            <div className="ws-vec-int-track">
              {Array.from({ length: bar.count }, (_, unitIdx) => (
                <span
                  key={unitIdx}
                  className={`ws-vec-int-unit ${idx % 2 === 0 ? 'tone-a' : 'tone-b'}`}
                />
              ))}
            </div>
          </div>
        ))}
        {spec.caption && <div className="ws-vec-caption">{spec.caption}</div>}
      </div>
    );
  }

  if (spec.kind === 'state_map_callouts') {
    const mapHeading = spec.regionTitle || spec.stateName || 'State Map Callouts';
    const borderLabel = spec.borderCalloutLabel || 'Dashed Border';
    const capitalLabel = spec.capitalCalloutLabel || 'State Capital ★';
    const neighbors = (spec.neighborLabels ?? []).slice(0, 4);
    return (
      <div className="ws-vec-state-map" data-testid="ws-vec-state-map">
        <div className="ws-vec-map-head">
          <strong>{mapHeading}</strong>
          {spec.showCompassRose !== false && (
            <span className="ws-vec-compass-rose" aria-label="Compass rose">
              N · E · S · W
            </span>
          )}
        </div>
        <div className="ws-vec-map-canvas">
          <svg
            viewBox="0 0 260 118"
            className="ws-vec-map-svg"
            role="img"
            aria-label={`${mapHeading} diagram`}
          >
            {spec.mapVariant === 'multi_state_region' ? (
              <>
                <polygon
                  points="32,26 112,20 122,92 42,96"
                  fill="#e0f2fe"
                  stroke="#0284c7"
                  strokeWidth="2"
                  strokeDasharray="5 3"
                />
                <polygon
                  points="116,22 222,28 214,96 124,90"
                  fill="#fef3c7"
                  stroke="#d97706"
                  strokeWidth="2"
                  strokeDasharray="5 3"
                />
                <text x="74" y="62" fontSize="11" fontWeight="700" textAnchor="middle" fill="#0f172a">
                  {spec.stateName || 'State A'}
                </text>
                <text x="170" y="64" fontSize="11" fontWeight="700" textAnchor="middle" fill="#0f172a">
                  {neighbors[0] || 'Neighbor'}
                </text>
                <text x="86" y="45" fontSize="13" fill="#dc2626">★</text>
              </>
            ) : (
              <>
                <polygon
                  points="54,22 198,18 216,64 192,98 68,94 42,58"
                  fill="#e0f2fe"
                  stroke="#0369a1"
                  strokeWidth="2.2"
                  strokeDasharray="6 4"
                />
                <text x="130" y="64" fontSize="12" fontWeight="800" textAnchor="middle" fill="#0f172a">
                  {spec.stateName || 'State'}
                </text>
                <text x="148" y="46" fontSize="14" fill="#dc2626">★</text>
              </>
            )}
          </svg>
          <div className="ws-vec-map-callouts">
            <span className="ws-vec-map-callout">Border: {borderLabel}</span>
            <span className="ws-vec-map-callout">Capital: {capitalLabel}</span>
            {neighbors.length > 0 && (
              <span className="ws-vec-map-callout">Neighbors: {neighbors.join(', ')}</span>
            )}
          </div>
        </div>
        {spec.caption && <div className="ws-vec-caption">{spec.caption}</div>}
      </div>
    );
  }

  return spec.caption ? <div className="ws-vec-caption">{spec.caption}</div> : null;
};

const StructuredBlueprintSheet: React.FC<{
  blueprint: WorksheetBlueprint | null | undefined;
  detail: WorksheetAdminDetail;
  childName?: string;
  forPrint?: boolean;
}> = ({ blueprint, detail, childName, forPrint = false }) => {
  const ws = detail.worksheet;
  const displayTitle = (blueprint?.title ?? ws.title).toUpperCase();
  const displaySubtitle =
    blueprint?.subtitle ||
    `${childName ?? 'Explorer'} | ${ws.subject} · Grade ${ws.gradeBand}`;
  const wordBank =
    blueprint?.wordBank && blueprint.wordBank.length > 0
      ? blueprint.wordBank
      : ws.wordBank ?? [];

  return (
    <div className={forPrint ? 'ws-print-body' : 'ws-vec-sheet'}>
      <div className="ws-vec-header">
        <h3 className="ws-vec-title">{displayTitle}</h3>
        <div className="ws-vec-subtitle">{displaySubtitle}</div>
        {blueprint?.instructions && (
          <p className="ws-vec-instructions">{blueprint.instructions}</p>
        )}
      </div>

      {wordBank.length > 0 && (
        <div className="ws-vec-wordbank-wrap" data-testid={forPrint ? undefined : 'ws-blueprint-wordbank'}>
          <span className="ws-vec-wordbank-title">Word Bank:</span>
          <div className="ws-vec-wordbank">
            {wordBank.map((word) => (
              <span key={word} className="ws-vec-word-chip">
                {word}
              </span>
            ))}
          </div>
        </div>
      )}

      {blueprint && blueprint.sections.length > 0 ? (
        <div className="ws-vec-sections">
          {blueprint.sections.map((sec, secIdx) => (
            <div key={secIdx} className="ws-vec-section">
              <div className="ws-vec-sec-heading">
                {secIdx + 1}. {sec.heading}
              </div>
              {sec.visualModel && <BlueprintVisualDiagram spec={sec.visualModel} />}
              <div className="ws-vec-items-grid">
                {sec.items.map((item) => {
                  const isWide =
                    item.layout === 'word_problem_choices' ||
                    item.layout === 'short_response_ruled' ||
                    item.layout === 'inline_sentence_blank' ||
                    item.layout === 'map_callout_label';

                  if (item.layout === 'inline_sentence_blank') {
                    const parts = item.promptText.split(/_{3,}/);
                    return (
                      <div key={item.id} className="ws-vec-item is-wide ws-vec-inline-sentence">
                        <span className="ws-vec-item-prompt">
                          {item.number}.{' '}
                          {parts.length > 1 ? (
                            <>
                              {parts[0]}
                              <span className="ws-vec-inline-blank" aria-hidden="true">
                                {forPrint ? '\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0' : `#${item.number}`}
                              </span>
                              {parts.slice(1).join(' _____ ')}
                            </>
                          ) : (
                            <>
                              {item.promptText}{' '}
                              <span className="ws-vec-inline-blank" aria-hidden="true">
                                {forPrint ? '\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0' : `#${item.number}`}
                              </span>
                            </>
                          )}
                        </span>
                      </div>
                    );
                  }

                  if (item.layout === 'map_callout_label') {
                    return (
                      <div key={item.id} className="ws-vec-item is-wide ws-vec-map-label-item">
                        <span className="ws-vec-map-pin-tag">Map #{item.number}</span>
                        <span className="ws-vec-item-prompt">{item.promptText}</span>
                        <span className="ws-vec-input-box" aria-hidden="true">
                          {forPrint ? '' : `#${item.number}`}
                        </span>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={item.id}
                      className={`ws-vec-item ${isWide ? 'is-wide' : ''}`}
                    >
                      <span className="ws-vec-item-prompt">
                        {item.number}. {item.promptText}
                      </span>
                      <span className="ws-vec-input-box" aria-hidden="true">
                        {forPrint ? '' : `#${item.number}`}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="ws-vec-items-grid">
          {ws.fields.map((field) => (
            <div key={field.id} className="ws-vec-item">
              <span className="ws-vec-item-prompt">
                {field.index}. {field.promptSummary || `Blank #${field.index}`}
              </span>
              <span className="ws-vec-input-box" aria-hidden="true">
                {forPrint ? '' : `#${field.index}`}
              </span>
            </div>
          ))}
        </div>
      )}

      {forPrint && detail.answerKey.length > 0 && (
        <div className="ws-print-key-section">
          <h4>Parent Answer Key — {ws.title}</h4>
          <div className="ws-print-key-grid">
            {ws.fields.map((field) => {
              const keyEntry = detail.answerKey.find((k) => k.fieldId === field.id);
              const expected = keyEntry?.acceptedAnswers.join(' / ') || 'Parent rubric';
              return (
                <div key={field.id} className="ws-print-key-row">
                  <span>
                    #{field.index} {field.promptSummary}
                  </span>
                  <strong>{expected}</strong>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export const WorksheetBlueprintPreview: React.FC<WorksheetBlueprintPreviewProps> = ({
  detail,
  childName = 'Explorer',
  backLabel = 'Back to Review',
  connected = true,
  onBack,
  onAssigned,
  onToast,
}) => {
  const [currentDetail, setCurrentDetail] = useState<WorksheetAdminDetail>(detail);
  const [activePage, setActivePage] = useState(0);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [pinning, setPinning] = useState(false);
  const [printingCups, setPrintingCups] = useState<'sheet' | 'key' | null>(null);
  const [pinnedToShelf, setPinnedToShelf] = useState(detail.worksheet.origin === 'subject_shelf');

  const ws = currentDetail.worksheet;
  const blueprint = currentDetail.blueprint;
  const challengeMode = blueprint?.challengeMode ?? ws.challengeMode ?? 'harder';
  const tierMeta = formatChallengeTierMeta(challengeMode);
  const rewardCoins = ws.rewardCoins ?? blueprint?.rewardCoins ?? 15;
  const isAssigned =
    ws.status === 'assigned' ||
    ws.status === 'in_progress' ||
    ws.status === 'submitted' ||
    ws.status === 'approved';

  const pageFields = useMemo(
    () => ws.fields.filter((f) => f.page === activePage),
    [ws.fields, activePage]
  );

  const pageImageSrc = useMemo(() => {
    const customUrl = ws.previewPageUrls?.[activePage];
    return customUrl && customUrl.trim() ? withDashboardToken(customUrl) : worksheetPageImageUrl(ws.id, activePage);
  }, [ws.id, ws.previewPageUrls, activePage]);

  const handleAssign = async () => {
    setAssigning(true);
    try {
      const res = await assignAdminWorksheet(ws.id, {
        rewardCoins,
        title: ws.title,
        addToChecklist: true,
      });
      setCurrentDetail(res.detail);
      onAssigned?.(res.detail);
      onToast(
        'success',
        `Assigned "${res.detail.worksheet.title}" to ${childName} (+${rewardCoins}c).`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not assign blueprint');
    } finally {
      setAssigning(false);
    }
  };

  const handlePinToShelf = async () => {
    setPinning(true);
    try {
      const res = await deliverAdminWorksheet(ws.id, {
        childId: ws.childId,
        delivery: 'pin_practice_shelf',
        rewardCoins,
      });
      setCurrentDetail(res.detail);
      setPinnedToShelf(true);
      onAssigned?.(res.detail);
      onToast('success', `Pinned "${res.detail.worksheet.title}" to ${childName}'s Practice Shelf.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not pin to Practice Shelf');
    } finally {
      setPinning(false);
    }
  };

  const handleSendToCupsPrinter = async (includeKey: boolean) => {
    setPrintingCups(includeKey ? 'key' : 'sheet');
    try {
      const res = await printWorksheetToCups(ws.id, { includeKey });
      onToast(
        'success',
        `Sent "${ws.title}"${includeKey ? ' + Key' : ''} to ${res.printer}${
          res.jobId ? ` (Job ${res.jobId})` : ''
        }.`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not send to printer');
    } finally {
      setPrintingCups(null);
    }
  };

  const handleOpenPrintPdf = () => {
    const url = worksheetPrintPdfUrl(ws.id, true);
    const opened = window.open(url, '_blank', 'noopener,noreferrer');
    if (!opened) {
      handleBrowserPrintSheet();
    }
  };

  const handleBrowserPrintSheet = () => {
    document.body.classList.add('printing-worksheet');
    window.setTimeout(() => {
      window.print();
      document.body.classList.remove('printing-worksheet');
    }, 60);
  };

  return (
    <section
      className="ws-blueprint-view"
      data-testid="worksheet-blueprint-preview"
      aria-label="Compass PDF Blueprint Preview"
    >
      {/* Header (< Back to Review · Compass PDF Blueprint Preview · GrokBot AI) */}
      <div className="ws-blueprint-top">
        <button
          type="button"
          className="ws-back-link"
          data-testid="ws-blueprint-back-btn"
          onClick={onBack}
        >
          <ChevronLeft size={16} />
          <span>{backLabel}</span>
        </button>

        <div className="ws-blueprint-title-row">
          <h2 className="ws-blueprint-title">Compass PDF Blueprint Preview</h2>
          <span
            className={`pill-badge pill-${tierMeta.tone}`}
            data-testid="ws-blueprint-tier-badge"
          >
            {tierMeta.badge}
          </span>
          <span
            className={`pill-badge ${detail.extractionEngine === 'grokbot' ? 'pill-blue' : 'pill-amber'} ws-grokbot-badge`}
            data-testid="ws-blueprint-engine-badge"
          >
            <Sparkles size={11} />{' '}
            {detail.extractionEngine === 'grokbot' ? 'GrokBot Live AI' : 'Offline Template'}
          </span>
        </div>
        <div className="ws-blueprint-sub">Generated follow-up for {childName}</div>
        {(() => {
          const rules =
            ws.appliedCompassRulesSummary ?? blueprint?.appliedCompassRulesSummary ?? [];
          if (rules.length === 0) return null;
          const slug = normalizeEducationSubjectSlug(ws.subject);
          const gradeLabel = EDUCATION_GRADE_LABELS[ws.gradeBand] ?? `Grade ${ws.gradeBand}`;
          const subjLabel = EDUCATION_SUBJECT_META[slug]?.label ?? ws.subject;
          return (
            <div className="edu-compass-rules-applied-badge" data-testid="ws-blueprint-rules-badge">
              <Sparkles size={13} />
              <span>
                {gradeLabel} · {subjLabel} · {rules.length} Compass{' '}
                {rules.length === 1 ? 'Rule' : 'Rules'} Applied
              </span>
            </div>
          );
        })()}
      </div>

      {/* Codex Diff Summary Card (Mock 27 Right) */}
      <div className="ws-codex-diff-card" data-testid="ws-codex-diff-card">
        <div className="ws-codex-diff-head">
          <div className="ws-codex-diff-label">Codex Diff</div>
          <span className={`pill-badge pill-${tierMeta.tone}`}>
            {tierMeta.badge}
          </span>
        </div>
        <div className="ws-codex-diff-meta">
          mode: {tierMeta.badge} · {ws.fields.length} AcroForm{' '}
          {ws.fields.length === 1 ? 'field' : 'fields'} · Key stored
        </div>
        <div className="ws-codex-diff-ready">
          <Check size={14} strokeWidth={2.5} />
          <span>Schema Compiled &amp; Ready</span>
        </div>
        {blueprint?.pedagogicalRationale && (
          <p className="ws-codex-diff-rationale">{blueprint.pedagogicalRationale}</p>
        )}
      </div>

      {/* Multi-page switcher if >1 page */}
      {ws.pageCount > 1 && (
        <div className="ws-page-switcher">
          <button
            type="button"
            className="btn btn-secondary btn-xs"
            disabled={activePage <= 0}
            onClick={() => {
              setActivePage((p) => Math.max(0, p - 1));
              setImgLoaded(false);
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
              setImgLoaded(false);
              setImgError(false);
            }}
          >
            Next <ChevronRight size={14} />
          </button>
        </div>
      )}

      {/* Live Vector Daylight Ivory (#FAF7F0) PDF Preview */}
      <div className="ws-paper-shell ws-blueprint-paper-shell">
        <div className="ws-paper-stage ws-blueprint-stage" data-testid="ws-blueprint-stage">
          {!imgError && (
            <img
              src={pageImageSrc}
              alt={`${ws.title} — Blueprint Page ${activePage + 1}`}
              className={`ws-paper-img ${imgLoaded ? 'is-loaded' : 'is-hidden'}`}
              onLoad={() => setImgLoaded(true)}
              onError={() => {
                setImgError(true);
                setImgLoaded(false);
              }}
            />
          )}

          {imgLoaded &&
            !imgError &&
            ws.sourceType !== 'grokbot_generated' &&
            pageFields.map((field) => (
              <div
                key={field.id}
                className="ws-acroform-box ws-acroform-readonly"
                style={{
                  left: `${field.rectPct.x * 100}%`,
                  top: `${field.rectPct.y * 100}%`,
                  width: `${field.rectPct.w * 100}%`,
                  height: `${field.rectPct.h * 100}%`,
                }}
              >
                <span className="ws-box-index">#{field.index}</span>
              </div>
            ))}

          {(!imgLoaded || imgError) && (
            <StructuredBlueprintSheet
              blueprint={blueprint}
              detail={currentDetail}
              childName={childName}
            />
          )}
        </div>
      </div>

      {/* Bottom Action Stack (Mock 27 Right & Mock 35 Right: >= 48px touch targets) */}
      <div className="ws-blueprint-actions">
        <div className="edu-deliver-pair-row">
          <button
            type="button"
            className="ws-primary-pill-btn ws-btn-emerald-solid"
            data-testid="ws-blueprint-assign-btn"
            disabled={!connected || assigning}
            onClick={() => void handleAssign()}
          >
            {isAssigned ? <Check size={17} /> : <Coins size={17} />}
            <span>
              {assigning
                ? 'Assigning Fillable PDF…'
                : isAssigned
                  ? `Assigned to Today · +${rewardCoins}c`
                  : `Assign to Today · +${rewardCoins} Coins`}
            </span>
          </button>

          <button
            type="button"
            className="ws-primary-pill-btn ws-btn-surface-solid"
            data-testid="ws-blueprint-pin-shelf-btn"
            disabled={!connected || pinning}
            onClick={() => void handlePinToShelf()}
          >
            {pinnedToShelf ? <Check size={16} /> : <Star size={16} />}
            <span>
              {pinning
                ? 'Pinning…'
                : pinnedToShelf
                  ? 'Pinned to Practice Shelf'
                  : 'Pin to Practice Shelf'}
            </span>
          </button>
        </div>

        <div className="ws-print-row">
          <button
            type="button"
            className="ws-primary-pill-btn ws-btn-emerald-solid"
            data-testid="send-to-cups-printer-btn"
            disabled={!connected || printingCups !== null}
            onClick={() => void handleSendToCupsPrinter(false)}
          >
            <Printer size={16} />
            <span>
              {printingCups === 'sheet' ? 'Sending to Printer…' : 'Send to Printer'}
            </span>
          </button>
          <button
            type="button"
            className="ws-print-quick-btn"
            title="Send worksheet + parent answer key to CUPS printer"
            aria-label="Send worksheet and answer key to printer"
            data-testid="send-to-cups-printer-key-btn"
            disabled={!connected || printingCups !== null}
            onClick={() => void handleSendToCupsPrinter(true)}
          >
            {printingCups === 'key' ? '…' : '+ Key'}
          </button>
        </div>

        <div className="ws-print-row">
          <button
            type="button"
            className="ws-primary-pill-btn ws-btn-surface-solid"
            data-testid="ws-blueprint-print-btn"
            onClick={handleOpenPrintPdf}
          >
            <Printer size={16} />
            <span>Print PDF + Key</span>
          </button>
          <button
            type="button"
            className="ws-print-quick-btn"
            title="Direct browser print (#000 on #FFF)"
            aria-label="Direct browser print sheet"
            data-testid="ws-blueprint-browser-print-btn"
            onClick={handleBrowserPrintSheet}
          >
            Sheet
          </button>
        </div>
      </div>

      {/* Crisp @media print #000000-on-#FFFFFF Print Sheet (strictly light ink even in Dark Mode) */}
      <div id="worksheet-print-sheet" className="ws-print-only" aria-hidden="true">
        <StructuredBlueprintSheet
          blueprint={blueprint}
          detail={currentDetail}
          childName={childName}
          forPrint
        />
      </div>
    </section>
  );
};
