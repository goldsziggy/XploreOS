import React, { useRef } from 'react';
import {
  EDUCATION_GRADE_LABELS,
  EDUCATION_SUBJECT_META,
  normalizeEducationSubjectSlug,
  type AdminEducationCenterState,
  type WorksheetAdminDetail,
  type WorksheetDeliveryTarget,
  type WorksheetRefineQuickChip,
} from '@xploreos/shared';
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Coins,
  Compass,
  Mic,
  Printer,
  Send,
  SlidersHorizontal,
  Sparkles,
  Star,
} from 'lucide-react';
import { withDashboardToken, worksheetPageImageUrl } from '../../utils/worksheets-api';
import type { ToastSender } from '../PiggyBankCard';
import type { ScopedWorksheetTarget } from '../SubjectCompassRulesEditor';
import { WorksheetFieldConfirm } from '../WorksheetFieldConfirm';

export interface WorksheetPreviewStageProps {
  activeDetail: WorksheetAdminDetail;
  childName: string;
  connected: boolean;
  educationState?: AdminEducationCenterState | null;
  scopedTarget?: ScopedWorksheetTarget | null;
  activePage: number;
  previewNonce: number;
  imgError: boolean;
  showBoxAdjuster: boolean;
  isFastTrack: boolean;
  tweakPrompt: string;
  refining: boolean;
  delivering: string | null;
  printingCups: 'sheet' | 'key' | null;
  speechSupported: boolean;
  listeningForTweak: boolean;
  onBackToStep1: () => void;
  onGoToStep3: () => void;
  onPageChange: (page: number) => void;
  onImgError: () => void;
  onSetShowBoxAdjuster: (open: boolean) => void;
  onBoxUpdated: (updated: WorksheetAdminDetail) => void;
  onBoxAssigned: (updated: WorksheetAdminDetail) => void;
  onTweakPromptChange: (value: string) => void;
  onToggleVoiceTweak: () => void;
  onRefine: (opts: { tweakPrompt?: string; quickChip?: WorksheetRefineQuickChip }) => Promise<void>;
  onDeliver: (targetDetail: WorksheetAdminDetail, delivery: WorksheetDeliveryTarget) => Promise<void>;
  onSendToCupsPrinter: (targetDetail: WorksheetAdminDetail, includeKey: boolean) => Promise<void>;
  onToast: ToastSender;
}

export const WorksheetPreviewStage: React.FC<WorksheetPreviewStageProps> = ({
  activeDetail,
  childName,
  connected,
  educationState,
  scopedTarget,
  activePage,
  previewNonce,
  imgError,
  showBoxAdjuster,
  isFastTrack,
  tweakPrompt,
  refining,
  delivering,
  printingCups,
  speechSupported,
  listeningForTweak,
  onBackToStep1,
  onGoToStep3,
  onPageChange,
  onImgError,
  onSetShowBoxAdjuster,
  onBoxUpdated,
  onBoxAssigned,
  onTweakPromptChange,
  onToggleVoiceTweak,
  onRefine,
  onDeliver,
  onSendToCupsPrinter,
  onToast,
}) => {
  const tweakInputRef = useRef<HTMLInputElement | null>(null);
  const ws = activeDetail.worksheet;
  const rewardCoins = ws.rewardCoins ?? 15;
  const pageImgSrc = (() => {
    const custom = ws.previewPageUrls?.[activePage];
    if (custom && custom.trim()) {
      const sep = custom.includes('?') ? '&' : '?';
      return withDashboardToken(`${custom}${sep}v=${previewNonce}`);
    }
    return worksheetPageImageUrl(ws.id, activePage, previewNonce);
  })();
  const pageFields = ws.fields.filter((f) => f.page === activePage);

  if (showBoxAdjuster) {
    return (
      <section className="ts09-lab-root" data-testid="wl-step-2-adjust">
        <WorksheetFieldConfirm
          detail={activeDetail}
          backLabel="Back to Preview"
          connected={connected}
          onBack={() => onSetShowBoxAdjuster(false)}
          onUpdated={onBoxUpdated}
          onAssigned={onBoxAssigned}
          onToast={onToast}
        />
      </section>
    );
  }

  const subjectSlug = normalizeEducationSubjectSlug(ws.subject);
  const gradeLabel = EDUCATION_GRADE_LABELS[ws.gradeBand] ?? `Grade ${ws.gradeBand}`;
  const subjLabel = EDUCATION_SUBJECT_META[subjectSlug]?.label ?? ws.subject;
  const matchingCuration = educationState?.curationsByGrade?.[ws.gradeBand]?.find(
    (c) => c.subject === subjectSlug
  );
  const rulesCount =
    ws.appliedCompassRulesSummary?.length ??
    activeDetail.blueprint?.appliedCompassRulesSummary?.length ??
    matchingCuration?.quickRules.length ??
    scopedTarget?.quickRules.length ??
    0;

  return (
    <section
      className="ts09-lab-root ts09-lab-step2"
      data-testid="wl-step-2"
      aria-label="Worksheet Lab Step 2: Preview and Tweak"
    >
      <div className="ts09-step-header">
        <button
          type="button"
          className="ts09-back-circle-btn"
          data-testid="wl-step2-back-btn"
          aria-label="Back to Step 1"
          onClick={onBackToStep1}
        >
          <ChevronLeft size={18} />
        </button>
        <div className="ts09-step-header-center">
          <h2 className="ts09-step-title">Worksheet Lab</h2>
          <p className="ts09-step-subtitle">Step 2 of 3: Preview &amp; Tweak</p>
        </div>
        <span className="ts09-child-mini-pill">
          <span className="ts09-live-dot" aria-hidden="true" />
          {childName}
        </span>
      </div>

      {/* Centered Emerald Compass Rules + Fillable Boxes Badges (Mock 35 Right) */}
      <div className="ts09-preview-badge-wrap edu-preview-badges-stack">
        <span className="edu-compass-rules-applied-badge" data-testid="wl-compass-rules-badge">
          <Sparkles size={13} />
          <span>
            {gradeLabel} · {subjLabel} · {rulesCount} Compass{' '}
            {rulesCount === 1 ? 'Rule' : 'Rules'} Applied
          </span>
        </span>
        <span className="ts09-preview-emerald-badge" data-testid="wl-preview-badge">
          <Check size={14} strokeWidth={2.6} />
          <span>
            {ws.fields.length} Fillable {ws.fields.length === 1 ? 'Box' : 'Boxes'} · Key Stored
          </span>
        </span>
      </div>

      <div className="ts09-step2-grid">
        {/* Daylight Ivory Preview Frame */}
        <div className="ts09-ivory-stage-card" data-testid="wl-ivory-preview">
          <div className={`ts09-ivory-stage ${refining ? 'is-busy' : ''}`}>
            {!imgError ? (
              <img
                key={`${ws.id}-${activePage}-${previewNonce}`}
                src={pageImgSrc}
                alt={`${ws.title} preview page ${activePage + 1}`}
                className="ts09-ivory-img"
                onError={onImgError}
              />
            ) : (
              <div className="ts09-ivory-fallback">
                <div className="ts09-ivory-fallback-title">{ws.title}</div>
                <div className="ts09-ivory-fallback-sub">
                  {ws.subject} · Grade {ws.gradeBand} · {ws.fields.length} items
                </div>
                <div className="ts09-ivory-fallback-items">
                  {ws.fields.slice(0, 8).map((f) => (
                    <div key={f.id} className="ts09-ivory-fallback-row">
                      <span>
                        {f.index}. {f.promptSummary || `Question ${f.index}`}
                      </span>
                      <span className="ts09-ivory-cyan-box" />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Subtle Glowing Cyan AcroForm Overlays */}
            {!imgError &&
              pageFields.map((field) => (
                <span
                  key={field.id}
                  className="ts09-cyan-overlay-box"
                  style={{
                    left: `${field.rectPct.x * 100}%`,
                    top: `${field.rectPct.y * 100}%`,
                    width: `${field.rectPct.w * 100}%`,
                    height: `${field.rectPct.h * 100}%`,
                  }}
                  title={field.promptSummary || `Field #${field.index}`}
                />
              ))}

            {refining && (
              <div className="ts09-refining-scrim" role="status" aria-live="polite">
                <Sparkles size={18} />
                <span>Recompiling preview…</span>
              </div>
            )}
          </div>

          {ws.pageCount > 1 && (
            <div className="ts09-page-nav">
              <button
                type="button"
                className="ts09-subtle-chip-btn"
                disabled={activePage <= 0}
                onClick={() => onPageChange(Math.max(0, activePage - 1))}
              >
                <ChevronLeft size={14} /> Prev
              </button>
              <span className="ts09-page-label">
                Page {activePage + 1} of {ws.pageCount}
              </span>
              <button
                type="button"
                className="ts09-subtle-chip-btn"
                disabled={activePage >= ws.pageCount - 1}
                onClick={() => onPageChange(Math.min(ws.pageCount - 1, activePage + 1))}
              >
                Next <ChevronRight size={14} />
              </button>
            </div>
          )}

          <div className="ts09-preview-tools-row">
            <button
              type="button"
              className="ts09-chip-btn"
              data-testid="wl-toggle-adjust-boxes-btn"
              onClick={() => onSetShowBoxAdjuster(true)}
            >
              <SlidersHorizontal size={14} />
              <span>Adjust / + Add Box</span>
            </button>

            {ws.sourceType !== 'grokbot_generated' && (
              <button
                type="button"
                className="ts09-chip-btn ts09-chip-compass"
                data-testid="wl-remake-vector-btn"
                disabled={!connected || refining}
                onClick={() => void onRefine({ quickChip: 'remake_vector' })}
              >
                <Compass size={14} />
                <span>Remake as Crisp Compass PDF</span>
              </button>
            )}
          </div>
        </div>

        {/* Right/Bottom Tweak & Action Column */}
        <div className="ts09-step2-controls">
          {/* Conversational Tweak Bar (Mock 30 Center) */}
          <form
            className="ts09-tweak-bar"
            data-testid="wl-tweak-form"
            onSubmit={(ev) => {
              ev.preventDefault();
              if (!tweakPrompt.trim()) return;
              void onRefine({ tweakPrompt: tweakPrompt.trim() });
            }}
          >
            <input
              ref={tweakInputRef}
              type="text"
              className="ts09-tweak-input"
              data-testid="wl-tweak-input"
              placeholder="Swap #4 — no subtraction yet"
              value={tweakPrompt}
              disabled={!connected || refining}
              onChange={(ev) => onTweakPromptChange(ev.target.value)}
            />
            {speechSupported && (
              <button
                type="button"
                className={`ts09-inline-mic-btn ${listeningForTweak ? 'is-listening' : ''}`}
                data-testid="wl-tweak-mic-btn"
                aria-label="Dictate tweak"
                onClick={onToggleVoiceTweak}
              >
                <Mic size={16} />
              </button>
            )}
            <button
              type="submit"
              className="ts09-tweak-send-btn"
              data-testid="wl-tweak-submit-btn"
              aria-label="Apply tweak"
              disabled={!connected || refining || !tweakPrompt.trim()}
            >
              <Send size={15} />
            </button>
          </form>

          {/* Quick Tweak Chips (Mock 29 Right & Mock 30 Center) */}
          <div className="ts09-quick-chips-row">
            <button
              type="button"
              className="ts09-chip-btn"
              data-testid="wl-chip-easier"
              disabled={!connected || refining}
              onClick={() => void onRefine({ quickChip: 'easier' })}
            >
              Easier
            </button>
            <button
              type="button"
              className="ts09-chip-btn"
              data-testid="wl-chip-harder"
              disabled={!connected || refining}
              onClick={() => void onRefine({ quickChip: 'harder' })}
            >
              Harder
            </button>
            <button
              type="button"
              className="ts09-chip-btn"
              data-testid="wl-chip-visual"
              disabled={!connected || refining}
              onClick={() => void onRefine({ quickChip: 'add_visual_svg' })}
            >
              + Visual SVG
            </button>
            {isFastTrack && (
              <button
                type="button"
                className="ts09-chip-btn"
                data-testid="wl-chip-focus-tweak"
                onClick={() => tweakInputRef.current?.focus()}
              >
                Tweak…
              </button>
            )}
          </div>

          {/* Footer CTA: Assign to Today + Pin to Practice Shelf + Print PDF + Key (Mock 35 Right) */}
          <div className="ts09-step2-footer">
            <div className="edu-deliver-pair-row">
              <button
                type="button"
                className="ts09-tactile-btn ts09-btn-emerald ts09-cta-lg"
                data-testid="deliver-assign-today-btn"
                disabled={!connected || refining || delivering !== null}
                onClick={() => void onDeliver(activeDetail, 'assign_today')}
              >
                <Coins size={17} />
                <span>
                  {delivering === `${ws.id}:assign_today`
                    ? 'Assigning…'
                    : `Assign to Today · +${rewardCoins} Coins`}
                </span>
              </button>

              <button
                type="button"
                className="ts09-tactile-btn ts09-btn-surface ts09-cta-lg"
                data-testid="deliver-pin-shelf-btn"
                disabled={!connected || refining || delivering !== null}
                onClick={() => void onDeliver(activeDetail, 'pin_practice_shelf')}
              >
                <Star size={16} />
                <span>
                  {delivering === `${ws.id}:pin_practice_shelf`
                    ? 'Pinning…'
                    : 'Pin to Practice Shelf'}
                </span>
              </button>
            </div>

            <div className="edu-deliver-secondary-row">
              <button
                type="button"
                className="ts09-tactile-btn ts09-btn-surface"
                data-testid="send-to-cups-printer-btn"
                disabled={!connected || refining || printingCups !== null}
                onClick={() => void onSendToCupsPrinter(activeDetail, false)}
              >
                <Printer size={16} />
                <span>
                  {printingCups === 'sheet' ? 'Sending to Printer…' : 'Send to Printer'}
                </span>
              </button>
              <button
                type="button"
                className="ts09-tactile-btn ts09-btn-outline"
                data-testid="send-to-cups-printer-key-btn"
                disabled={!connected || refining || printingCups !== null}
                onClick={() => void onSendToCupsPrinter(activeDetail, true)}
              >
                <Printer size={16} />
                <span>{printingCups === 'key' ? 'Sending + Key…' : 'Send + Key'}</span>
              </button>
            </div>

            <div className="edu-deliver-secondary-row">
              <button
                type="button"
                className="ts09-tactile-btn ts09-btn-outline"
                data-testid="deliver-print-pdf-btn"
                disabled={!connected || refining || delivering !== null}
                onClick={() => void onDeliver(activeDetail, 'print_only')}
              >
                <Printer size={16} />
                <span>Print PDF + Key</span>
              </button>
              <button
                type="button"
                className="ts09-tactile-btn ts09-btn-surface"
                data-testid="wl-next-deliver-btn"
                disabled={refining}
                onClick={onGoToStep3}
              >
                <span>More Delivery &amp; Shelf</span>
                <ArrowRight size={16} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
