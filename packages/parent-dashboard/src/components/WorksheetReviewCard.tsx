import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  CanonicalFollowUpMode,
  WorksheetAdminDetail,
  WorksheetAttemptSummary,
} from '@xploreos/shared';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Coins,
  Maximize2,
  Minimize2,
  Pencil,
  Sparkles,
} from 'lucide-react';
import {
  approveAdminWorksheet,
  fetchAdminWorksheets,
  formatWorksheetFilename,
  generateAdminWorksheetFollowup,
  inferNextSkillLabel,
  worksheetPageImageUrl,
  withDashboardToken,
} from '../utils/worksheets-api';
import type { ToastSender } from './PiggyBankCard';
import { WorksheetBlueprintPreview } from './WorksheetBlueprintPreview';

export interface WorksheetReviewCardProps {
  detail?: WorksheetAdminDetail | null;
  attempt: WorksheetAttemptSummary;
  childName?: string;
  connected?: boolean;
  onApproved?: (detail: WorksheetAdminDetail, balance: number) => void;
  onOpenBlueprint: (blueprintDetail: WorksheetAdminDetail) => void;
  onToast: ToastSender;
}

export const WorksheetReviewCard: React.FC<WorksheetReviewCardProps> = ({
  detail,
  attempt,
  childName = 'Explorer',
  connected = true,
  onApproved,
  onOpenBlueprint,
  onToast,
}) => {
  const ws = detail?.worksheet;
  const [expanded, setExpanded] = useState(false);
  const [showScratch, setShowScratch] = useState(false);
  const [pageImgError, setPageImgError] = useState(false);
  const [approving, setApproving] = useState(false);
  const [approvedLocal, setApprovedLocal] = useState(
    Boolean(attempt.approvedAt || ws?.status === 'approved')
  );
  const [generatingMode, setGeneratingMode] = useState<CanonicalFollowUpMode | null>(
    null
  );

  useEffect(() => {
    setApprovedLocal(Boolean(attempt.approvedAt || ws?.status === 'approved'));
  }, [attempt.approvedAt, ws?.status]);

  const title = ws?.title ?? attempt.worksheetTitle ?? 'Worksheet';
  const filename = formatWorksheetFilename(title, ws?.deskRelativePath ?? attempt.deskRelativePath);
  const rewardCoins = ws?.rewardCoins ?? attempt.rewardCoins ?? attempt.coinsAwarded ?? 15;
  const totalAuto = attempt.autoGradableCount || attempt.fieldResults.length || ws?.fields.length || 0;
  const correctCount = attempt.correctCount;
  const hintCount = attempt.totalHintCount;

  const missedSummaryList = useMemo(() => {
    if (attempt.missedPromptsSummary.length > 0) return attempt.missedPromptsSummary;
    return attempt.fieldResults
      .filter((r) => r.status === 'missed' || r.status === 'blank')
      .map((r) => r.promptSummary.replace(/\s*=\s*$/, '').trim())
      .filter(Boolean);
  }, [attempt.missedPromptsSummary, attempt.fieldResults]);

  const missedSummaryText = useMemo(() => {
    if (missedSummaryList.length === 0) return '';
    if (missedSummaryList.length === 1) return missedSummaryList[0];
    if (missedSummaryList.length === 2) return `${missedSummaryList[0]} & ${missedSummaryList[1]}`;
    return `${missedSummaryList.slice(0, 2).join(', ')} +${missedSummaryList.length - 2} more`;
  }, [missedSummaryList]);

  const reinforcePillLabel = useMemo(() => {
    if (missedSummaryList.length === 0) return 'Reinforce core skill';
    return `Reinforce ${missedSummaryList.slice(0, 2).join(' / ')}`;
  }, [missedSummaryList]);

  const nextSkillLabel = inferNextSkillLabel(
    ws?.skillTag ?? attempt.skillTag,
    ws?.subject ?? attempt.subject
  );

  const scorePct = totalAuto > 0 ? Math.round((correctCount / totalAuto) * 100) : 75;
  const recommendedMode: CanonicalFollowUpMode =
    scorePct < 60 ? 'easier' : scorePct < 85 ? 'same_challenge' : 'harder';

  const scratchUrls = attempt.scratchworkDataUrls ?? ws?.scratchworkDataUrls;
  const firstScratchUrl = useMemo(() => {
    if (!scratchUrls) return null;
    const vals = Object.values(scratchUrls).filter((u) => typeof u === 'string' && u.trim().length > 0);
    return vals[0] ?? null;
  }, [scratchUrls]);

  const previewPageUrl = useMemo(() => {
    const fromAttempt = attempt.previewPageUrls?.[0];
    if (fromAttempt && fromAttempt.trim()) return withDashboardToken(fromAttempt);
    const fromWs = ws?.previewPageUrls?.[0];
    if (fromWs && fromWs.trim()) return withDashboardToken(fromWs);
    return worksheetPageImageUrl(attempt.worksheetId, 0);
  }, [attempt.previewPageUrls, attempt.worksheetId, ws?.previewPageUrls]);

  const handleApprove = async () => {
    setApproving(true);
    try {
      const res = await approveAdminWorksheet(attempt.worksheetId, {
        attemptId: attempt.attemptId,
        coins: rewardCoins,
      });
      setApprovedLocal(true);
      onApproved?.(res.detail, res.balance);
      onToast(
        'success',
        `Approved "${title}" · Granted +${rewardCoins} Coins to ${childName}!`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not approve worksheet');
    } finally {
      setApproving(false);
    }
  };

  const handleGenerateFollowup = async (mode: CanonicalFollowUpMode) => {
    setGeneratingMode(mode);
    try {
      const created = await generateAdminWorksheetFollowup(attempt.worksheetId, {
        attemptId: attempt.attemptId,
        mode,
      });
      onOpenBlueprint(created);
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'Could not generate adaptive follow-up PDF'
      );
    } finally {
      setGeneratingMode(null);
    }
  };

  return (
    <article
      className="ws-review-card panel-card"
      data-testid={`worksheet-review-card-${attempt.worksheetId}`}
    >
      {/* Card Header: Red PDF badge + filename + telemetry pill */}
      <div className="ws-review-header">
        <div className="ws-review-file-row">
          <span className="ws-pdf-badge" aria-hidden="true">
            PDF
          </span>
          <span className="ws-review-filename">{filename}</span>
        </div>

        <div className="ws-review-score-pill" data-testid="ws-review-score-pill">
          <span className="ws-score-ok">
            {correctCount}/{totalAuto} Correct
          </span>
          <span className="ws-score-sep">·</span>
          <span className="ws-score-hints">
            {hintCount} Compass {hintCount === 1 ? 'Hint' : 'Hints'}
          </span>
        </div>
      </div>

      {/* Daylight Ivory (#FAF7F0) Filled Worksheet Preview Thumbnail (Mock 27 Left) */}
      <div className="ws-review-ivory-wrap">
        <div className="ws-review-ivory-controls">
          <button
            type="button"
            className="ws-ivory-ctrl-btn"
            data-testid="ws-review-expand-btn"
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            <span>{expanded ? 'Compact Grid' : 'Inspect Full Page'}</span>
          </button>

          {firstScratchUrl && (
            <button
              type="button"
              className={`ws-ivory-ctrl-btn ${showScratch ? 'is-active' : ''}`}
              data-testid="ws-review-scratch-toggle"
              onClick={() => setShowScratch((v) => !v)}
            >
              <Pencil size={13} />
              <span>{showScratch ? 'Hide Scratch Pencil' : 'Scratch Pencil'}</span>
            </button>
          )}
        </div>

        <div className={`ws-review-ivory-paper ${expanded ? 'is-expanded' : ''}`}>
          {expanded && !pageImgError ? (
            <div className="ws-review-page-overlay-stage">
              <img
                src={previewPageUrl}
                alt={`${title} filled submission`}
                className="ws-paper-img"
                onError={() => setPageImgError(true)}
              />
              {showScratch && firstScratchUrl && (
                <img
                  src={firstScratchUrl}
                  alt="Kid scratch pencil layer"
                  className="ws-scratch-layer-img"
                />
              )}
              {ws?.fields
                .filter((f) => f.page === 0)
                .map((field) => {
                  const res = attempt.fieldResults.find((r) => r.fieldId === field.id);
                  const val = res?.submittedValue ?? attempt.savedValues[field.id] ?? '';
                  const st = res?.status ?? 'correct';
                  return (
                    <div
                      key={field.id}
                      className={`ws-review-overlay-box status-${st}`}
                      style={{
                        left: `${field.rectPct.x * 100}%`,
                        top: `${field.rectPct.y * 100}%`,
                        width: `${field.rectPct.w * 100}%`,
                        height: `${field.rectPct.h * 100}%`,
                      }}
                    >
                      <span className="ws-review-overlay-val">{val || '—'}</span>
                    </div>
                  );
                })}
            </div>
          ) : (
            <div className="ws-review-summary-sheet">
              <div className="ws-review-sheet-title">{title.toUpperCase()}</div>
              {showScratch && firstScratchUrl && (
                <div className="ws-review-scratch-inline">
                  <div className="ws-review-scratch-label">Scratch Pencil Layer</div>
                  <img
                    src={firstScratchUrl}
                    alt="Kid scratch pencil work"
                    className="ws-review-scratch-thumb"
                  />
                </div>
              )}
              <div className="ws-review-answers-grid">
                {attempt.fieldResults.length > 0 ? (
                  attempt.fieldResults.slice(0, expanded ? 40 : 12).map((item) => {
                    const isMissed = item.status === 'missed' || item.status === 'blank';
                    const isRubric = item.status === 'needs_parent_review';
                    return (
                      <div
                        key={item.fieldId}
                        className={`ws-review-answer-item status-${item.status}`}
                      >
                        <span className="ws-answer-prompt">
                          {item.promptSummary || `#${item.index}`}
                        </span>
                        <span className="ws-answer-value">{item.submittedValue || '—'}</span>
                        {item.status === 'correct' && (
                          <span className="ws-mark-ok" aria-label="Correct">
                            ✓
                          </span>
                        )}
                        {isMissed && (
                          <span className="ws-mark-missed" aria-label="Missed">
                            <AlertTriangle size={11} /> missed
                          </span>
                        )}
                        {isRubric && (
                          <span className="ws-mark-review" aria-label="Needs parent review">
                            review
                          </span>
                        )}
                      </div>
                    );
                  })
                ) : (
                  <div className="ws-review-empty-fields">
                    Submitted worksheet ready for parent review.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Missed Summary Bar */}
      {missedSummaryText ? (
        <div className="ws-review-missed-bar" data-testid="ws-review-missed-summary">
          Missed: {missedSummaryText}
        </div>
      ) : (
        <div className="ws-review-perfect-bar">
          <CheckCircle2 size={14} /> All auto-graded items correct!
        </div>
      )}

      {/* Primary Emerald Approve · Grant +15 Coins Button */}
      <button
        type="button"
        className={`ws-primary-pill-btn ${
          approvedLocal ? 'ws-btn-emerald-approved' : 'ws-btn-emerald-solid'
        }`}
        data-testid="ws-review-approve-btn"
        disabled={!connected || approving || approvedLocal}
        onClick={() => void handleApprove()}
      >
        {approvedLocal ? <Check size={17} strokeWidth={2.5} /> : <Coins size={17} />}
        <span>
          {approvedLocal
            ? `Approved · +${rewardCoins} Coins`
            : approving
              ? 'Approving…'
              : `Approve · Grant +${rewardCoins} Coins`}
        </span>
      </button>

      {/* GROKBOT ADAPTIVE FOLLOW-UP PDF 3-Tier Squircle Grid */}
      <div className="ws-followup-block">
        <div className="ws-followup-kicker">
          <Sparkles size={13} />
          <span>GENERATE FOLLOW-UP PDF · 3 ADAPTIVE TIERS</span>
        </div>

        <div className="ws-followup-grid ws-followup-grid-3">
          {/* Tier 1: Easier */}
          <div
            className={`ws-followup-tile ws-followup-easier ${
              recommendedMode === 'easier' ? 'is-recommended is-rec-emerald' : ''
            }`}
            data-recommended={recommendedMode === 'easier' ? 'true' : 'false'}
          >
            <div className="ws-followup-tile-head">
              <div className="ws-followup-tile-title">Easier</div>
              {recommendedMode === 'easier' && (
                <span className="ws-followup-rec-badge ws-followup-rec-emerald">
                  Recommended
                </span>
              )}
            </div>
            <span className="ws-followup-pill ws-followup-pill-emerald">
              Easier · Scaffolded
            </span>
            <p className="ws-followup-desc">Visual hints &amp; stepped confidence practice</p>
            <button
              type="button"
              className="ws-followup-gen-btn ws-followup-gen-btn-emerald"
              data-testid="ws-followup-easier"
              disabled={!connected || generatingMode !== null}
              onClick={() => void handleGenerateFollowup('easier')}
            >
              {generatingMode === 'easier' ? 'Generating…' : 'Easier'}
            </button>
          </div>

          {/* Tier 2: More Like This */}
          <div
            className={`ws-followup-tile ws-followup-same ${
              recommendedMode === 'same_challenge' ? 'is-recommended is-rec-amber' : ''
            }`}
            data-recommended={recommendedMode === 'same_challenge' ? 'true' : 'false'}
          >
            <div className="ws-followup-tile-head">
              <div className="ws-followup-tile-title">More Like This</div>
              {recommendedMode === 'same_challenge' && (
                <span className="ws-followup-rec-badge ws-followup-rec-amber">
                  Recommended
                </span>
              )}
            </div>
            <span className="ws-followup-pill ws-followup-pill-amber">{reinforcePillLabel}</span>
            <p className="ws-followup-desc">Fresh twin practice on the same skill</p>
            <button
              type="button"
              className="ws-followup-gen-btn ws-followup-gen-btn-amber"
              data-testid="ws-followup-same"
              data-mcp-callout="worksheet-adaptive-followup"
              disabled={!connected || generatingMode !== null}
              onClick={() => void handleGenerateFollowup('same_challenge')}
            >
              {generatingMode === 'same_challenge' ? 'Generating…' : 'More Like This'}
            </button>
          </div>

          {/* Tier 3: Harder */}
          <div
            className={`ws-followup-tile ws-followup-next ${
              recommendedMode === 'harder' ? 'is-recommended is-rec-blue' : ''
            }`}
            data-recommended={recommendedMode === 'harder' ? 'true' : 'false'}
          >
            <div className="ws-followup-tile-head">
              <div className="ws-followup-tile-title">Harder</div>
              {recommendedMode === 'harder' && (
                <span className="ws-followup-rec-badge ws-followup-rec-blue">
                  Recommended
                </span>
              )}
            </div>
            <span className="ws-followup-pill ws-followup-pill-blue">
              Level Up · {nextSkillLabel}
            </span>
            <p className="ws-followup-desc">Step up to the next mastery tier</p>
            <button
              type="button"
              className="ws-followup-gen-btn ws-followup-gen-btn-blue"
              data-testid="ws-followup-harder"
              data-mcp-callout="worksheet-adaptive-followup"
              disabled={!connected || generatingMode !== null}
              onClick={() => void handleGenerateFollowup('harder')}
            >
              {generatingMode === 'harder' ? 'Generating…' : 'Harder'}
            </button>
          </div>
        </div>
      </div>
    </article>
  );
};

interface WorksheetReviewSectionProps {
  profileId: string;
  childName?: string;
  connected: boolean;
  onRefresh?: () => Promise<void>;
  onToast: ToastSender;
}

/**
 * Mounted inside `Today & School -> review` above existing Homeschool review cards.
 * Fetches submitted/approved worksheet attempts and renders `WorksheetReviewCard` +
 * inline `WorksheetBlueprintPreview` when a parent generates a follow-up PDF.
 */
export const WorksheetReviewSection: React.FC<WorksheetReviewSectionProps> = ({
  profileId,
  childName = 'Explorer',
  connected,
  onRefresh,
  onToast,
}) => {
  const [worksheets, setWorksheets] = useState<WorksheetAdminDetail[]>([]);
  const [attempts, setAttempts] = useState<WorksheetAttemptSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeBlueprint, setActiveBlueprint] = useState<WorksheetAdminDetail | null>(null);

  const loadData = useCallback(async () => {
    if (!profileId) return;
    setLoading(true);
    try {
      const res = await fetchAdminWorksheets(profileId);
      setWorksheets(res.worksheets);
      setAttempts(res.attempts);
    } catch {
      // Quietly degrade if endpoint is temporarily unreachable.
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useEffect(() => {
    setActiveBlueprint(null);
    void loadData();
  }, [loadData]);

  // Collect submitted/approved attempts (deduped by worksheetId, newest first)
  const reviewItems = useMemo(() => {
    const byWorksheetId = new Map<string, WorksheetAdminDetail>();
    for (const detail of worksheets) {
      byWorksheetId.set(detail.worksheet.id, detail);
    }

    const seen = new Set<string>();
    const list: Array<{ attempt: WorksheetAttemptSummary; detail?: WorksheetAdminDetail }> = [];

    for (const att of attempts) {
      if (seen.has(att.attemptId)) continue;
      seen.add(att.attemptId);
      list.push({ attempt: att, detail: byWorksheetId.get(att.worksheetId) });
    }

    for (const detail of worksheets) {
      if (
        detail.latestAttempt &&
        !seen.has(detail.latestAttempt.attemptId) &&
        (detail.worksheet.status === 'submitted' || detail.worksheet.status === 'approved')
      ) {
        seen.add(detail.latestAttempt.attemptId);
        list.push({ attempt: detail.latestAttempt, detail });
      }
    }

    return list;
  }, [worksheets, attempts]);

  if (activeBlueprint) {
    return (
      <WorksheetBlueprintPreview
        detail={activeBlueprint}
        childName={childName}
        backLabel="Back to Review"
        connected={connected}
        onBack={() => setActiveBlueprint(null)}
        onAssigned={() => {
          void loadData();
          void onRefresh?.();
        }}
        onToast={onToast}
      />
    );
  }

  if (loading && reviewItems.length === 0) {
    return null;
  }

  if (reviewItems.length === 0) {
    return null;
  }

  return (
    <div className="ws-review-section stack-col" data-testid="worksheet-review-section">
      <div className="ws-section-kicker">
        <CheckCircle2 size={14} />
        <span>REVIEW &amp; GRADING · FILLABLE WORKSHEETS</span>
      </div>
      {reviewItems.map(({ attempt, detail }) => (
        <WorksheetReviewCard
          key={attempt.attemptId}
          attempt={attempt}
          detail={detail}
          childName={childName}
          connected={connected}
          onApproved={(updatedDetail) => {
            setWorksheets((prev) =>
              prev.map((w) => (w.worksheet.id === updatedDetail.worksheet.id ? updatedDetail : w))
            );
            void onRefresh?.();
          }}
          onOpenBlueprint={(bp) => setActiveBlueprint(bp)}
          onToast={onToast}
        />
      ))}
    </div>
  );
};
