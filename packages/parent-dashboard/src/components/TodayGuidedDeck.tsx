import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  ActiveWorksheetProgressEvent,
  AdminEducationCenterState,
  TodaySchoolSegment,
  WorksheetAdminDetail,
  WorksheetAttemptSummary,
} from '@xploreos/shared';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eye,
  ExternalLink,
  Maximize2,
  Minimize2,
  Plus,
  RefreshCw,
  Sparkles,
  Star,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { apiRequest, saveKidPracticeToShelf } from '../api';
import {
  approveAdminWorksheet,
  deliverAdminWorksheet,
  fetchAdminWorksheetDetail,
  fetchAdminWorksheets,
  formatWorksheetFilename,
  generateAdminWorksheetFollowup,
  withDashboardToken,
  worksheetPageImageUrl,
} from '../utils/worksheets-api';
import { KidSelfPracticeFeedCard } from './KidSelfPracticeFeedCard';
import { ClassroomLiveCoachCard } from './ClassroomLiveCoachCard';
import type { ToastSender } from './PiggyBankCard';

interface HomeschoolWorkRow {
  id: string;
  profileId: string;
  title: string;
  subject: string;
  tool: string;
  bodyText: string | null;
  filename: string | null;
  folder: string | null;
  status: string;
  day: string;
  coinsAwarded: number;
}

interface HomeschoolOfflineItem {
  id: string;
  title: string;
  subject: string;
}

type ReviewDeckEntry =
  | {
      kind: 'worksheet';
      key: string;
      detail: WorksheetAdminDetail;
      attempt: WorksheetAttemptSummary | null;
    }
  | {
      kind: 'homeschool_work';
      key: string;
      work: HomeschoolWorkRow;
    }
  | {
      kind: 'homeschool_offline';
      key: string;
      offline: HomeschoolOfflineItem;
    };

interface PostApprovalState {
  worksheetId: string;
  attemptId?: string;
  title: string;
  rewardCoins: number;
  correctCount: number;
  totalCount: number;
  missedList: string[];
  queuedFollowup?: WorksheetAdminDetail | null;
}

export interface TodayGuidedDeckProps {
  profileId: string;
  childName: string;
  connected: boolean;
  liveWorksheetProgress?: Record<string, ActiveWorksheetProgressEvent>;
  educationState?: AdminEducationCenterState | null;
  onEducationStateChange?: (next: AdminEducationCenterState) => void;
  onSelectSegment: (segment: TodaySchoolSegment) => void;
  onOpenWorksheetInLab?: (detail: WorksheetAdminDetail) => void;
  onPendingReviewCountChange?: (count: number) => void;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

function summarizeMissed(list: string[]): string {
  if (list.length === 0) return '';
  if (list.length === 1) return list[0];
  if (list.length === 2) return `${list[0]} and ${list[1]}`;
  return `${list.slice(0, 2).join(', ')} (+${list.length - 2} more)`;
}

function summarizeMissedPill(list: string[]): string {
  if (list.length === 0) return '';
  if (list.length <= 3) return list.join(', ');
  return `${list.slice(0, 2).join(', ')} +${list.length - 2}`;
}

export const TodayGuidedDeck: React.FC<TodayGuidedDeckProps> = ({
  profileId,
  childName,
  connected,
  liveWorksheetProgress,
  educationState,
  onEducationStateChange,
  onSelectSegment,
  onOpenWorksheetInLab,
  onPendingReviewCountChange,
  onRefresh,
  onToast,
}) => {
  const [worksheets, setWorksheets] = useState<WorksheetAdminDetail[]>([]);
  const [attempts, setAttempts] = useState<WorksheetAttemptSummary[]>([]);
  const [submissions, setSubmissions] = useState<HomeschoolWorkRow[]>([]);
  const [offlineItems, setOfflineItems] = useState<HomeschoolOfflineItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [deckIndex, setDeckIndex] = useState(0);
  const [expandedDetail, setExpandedDetail] = useState(false);
  const [showFullPage, setShowFullPage] = useState(false);
  const [pageImgError, setPageImgError] = useState(false);
  const [workPreview, setWorkPreview] = useState<{
    id: string;
    title: string;
    body: string;
    image: string | null;
  } | null>(null);

  const [approving, setApproving] = useState(false);
  const [postApproval, setPostApproval] = useState<PostApprovalState | null>(null);
  const [followupBusy, setFollowupBusy] = useState<'reinforce' | 'levelup' | null>(null);
  const [movingId, setMovingId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!profileId) return;
    setLoading(true);
    try {
      const [wsRes, reviewRes] = await Promise.all([
        fetchAdminWorksheets(profileId).catch(() => ({ worksheets: [], attempts: [] })),
        apiRequest<{
          submissions?: HomeschoolWorkRow[];
          offline?: HomeschoolOfflineItem[];
        }>(`/api/admin/homeschool/review?profileId=${encodeURIComponent(profileId)}`).catch(() => ({
          submissions: [],
          offline: [],
        })),
      ]);
      setWorksheets(wsRes.worksheets);
      setAttempts(wsRes.attempts);
      setSubmissions(Array.isArray(reviewRes.submissions) ? reviewRes.submissions : []);
      setOfflineItems(Array.isArray(reviewRes.offline) ? reviewRes.offline : []);
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useEffect(() => {
    setDeckIndex(0);
    setPostApproval(null);
    setExpandedDetail(false);
    setShowFullPage(false);
    setWorkPreview(null);
    void loadAll();
  }, [loadAll]);

  // Build unified pending review deck (submitted worksheets + homeschool submissions + offline tasks)
  const pendingDeck = useMemo<ReviewDeckEntry[]>(() => {
    const attemptByWorksheet = new Map<string, WorksheetAttemptSummary>();
    for (const att of attempts) {
      if (!attemptByWorksheet.has(att.worksheetId)) {
        attemptByWorksheet.set(att.worksheetId, att);
      }
    }

    const entries: ReviewDeckEntry[] = [];
    const seenWsIds = new Set<string>();

    for (const detail of worksheets) {
      const ws = detail.worksheet;
      const att = detail.latestAttempt ?? attemptByWorksheet.get(ws.id) ?? null;
      const isSubmittedPending = ws.status === 'submitted' && !att?.approvedAt;
      if (isSubmittedPending && !seenWsIds.has(ws.id)) {
        seenWsIds.add(ws.id);
        entries.push({
          kind: 'worksheet',
          key: `ws:${ws.id}`,
          detail,
          attempt: att,
        });
      }
    }

    for (const work of submissions) {
      entries.push({
        kind: 'homeschool_work',
        key: `work:${work.id}`,
        work,
      });
    }

    for (const off of offlineItems) {
      entries.push({
        kind: 'homeschool_offline',
        key: `off:${off.id}`,
        offline: off,
      });
    }

    return entries;
  }, [worksheets, attempts, submissions, offlineItems]);

  useEffect(() => {
    onPendingReviewCountChange?.(pendingDeck.length);
  }, [pendingDeck.length, onPendingReviewCountChange]);

  useEffect(() => {
    if (deckIndex >= pendingDeck.length && pendingDeck.length > 0) {
      setDeckIndex(pendingDeck.length - 1);
    } else if (pendingDeck.length === 0) {
      setDeckIndex(0);
    }
  }, [deckIndex, pendingDeck.length]);

  const currentEntry = pendingDeck[deckIndex] ?? null;

  // Active Desk Queue items for Today & Tomorrow
  const todayQueueItems = useMemo(() => {
    return worksheets.filter((d) =>
      d.worksheet.status === 'assigned' ||
      d.worksheet.status === 'in_progress' ||
      d.worksheet.status === 'submitted' ||
      d.worksheet.status === 'approved'
    );
  }, [worksheets]);

  const tomorrowQueueItems = useMemo(() => {
    return worksheets.filter((d) => d.worksheet.status === 'queued_tomorrow');
  }, [worksheets]);

  const todayDoneCount = useMemo(
    () =>
      todayQueueItems.filter(
        (d) => d.worksheet.status === 'submitted' || d.worksheet.status === 'approved'
      ).length,
    [todayQueueItems]
  );

  const handleApproveWorksheet = async (
    detail: WorksheetAdminDetail,
    attempt: WorksheetAttemptSummary | null
  ) => {
    const ws = detail.worksheet;
    const rewardCoins = ws.rewardCoins ?? attempt?.rewardCoins ?? 15;
    setApproving(true);
    try {
      const res = await approveAdminWorksheet(ws.id, {
        attemptId: attempt?.attemptId,
        coins: rewardCoins,
      });

      const missedFromAttempt =
        attempt?.missedPromptsSummary && attempt.missedPromptsSummary.length > 0
          ? attempt.missedPromptsSummary
          : (attempt?.fieldResults ?? [])
              .filter((r) => r.status === 'missed' || r.status === 'blank')
              .map((r) => r.promptSummary.replace(/\s*=\s*$/, '').trim())
              .filter(Boolean);

      const totalCount =
        attempt?.autoGradableCount || attempt?.fieldResults.length || ws.fields.length || 0;
      const correctCount = attempt?.correctCount ?? totalCount;

      setWorksheets((prev) =>
        prev.map((item) => (item.worksheet.id === res.detail.worksheet.id ? res.detail : item))
      );

      setPostApproval({
        worksheetId: ws.id,
        attemptId: attempt?.attemptId,
        title: ws.title,
        rewardCoins,
        correctCount,
        totalCount,
        missedList: missedFromAttempt,
        queuedFollowup: null,
      });

      onToast('success', `Approved "${ws.title}" · +${rewardCoins} Coins sent to ${childName}!`);
      void onRefresh();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not approve worksheet');
    } finally {
      setApproving(false);
    }
  };

  const handleQueueFollowup = async (kind: 'reinforce' | 'levelup') => {
    if (!postApproval) return;
    setFollowupBusy(kind);
    try {
      const mode = kind === 'reinforce' ? 'same_challenge' : 'harder';
      const parentNote =
        kind === 'reinforce' && postApproval.missedList.length > 0
          ? `Reinforce missed items: ${postApproval.missedList.join(', ')}`
          : kind === 'levelup'
            ? `Level up from ${postApproval.title}`
            : undefined;

      const created = await generateAdminWorksheetFollowup(postApproval.worksheetId, {
        attemptId: postApproval.attemptId,
        mode,
        parentNote,
      });

      const delivered = await deliverAdminWorksheet(created.worksheet.id, {
        childId: profileId,
        delivery: 'queue_tomorrow',
        rewardCoins: created.worksheet.rewardCoins ?? postApproval.rewardCoins ?? 15,
      });

      setWorksheets((prev) => [
        delivered.detail,
        ...prev.filter((item) => item.worksheet.id !== delivered.detail.worksheet.id),
      ]);

      setPostApproval((prev) => (prev ? { ...prev, queuedFollowup: delivered.detail } : null));
      onToast(
        'success',
        `Queued "${delivered.detail.worksheet.title}" for tomorrow!`
      );
      void onRefresh();
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'Could not queue follow-up worksheet'
      );
    } finally {
      setFollowupBusy(null);
    }
  };

  const handleAdvanceNext = () => {
    setPostApproval(null);
    setExpandedDetail(false);
    setShowFullPage(false);
    setPageImgError(false);
    setWorkPreview(null);
    if (pendingDeck.length > 1) {
      setDeckIndex((idx) => (idx + 1) % pendingDeck.length);
    } else {
      setDeckIndex(0);
    }
  };

  const handleApproveHomeschoolWork = async (work: HomeschoolWorkRow) => {
    setApproving(true);
    try {
      await apiRequest(`/api/admin/homeschool/work/${encodeURIComponent(work.id)}/approve`, {
        method: 'POST',
        body: JSON.stringify({ stickerId: 'star' }),
      });
      setSubmissions((prev) => prev.filter((item) => item.id !== work.id));
      setWorkPreview(null);
      onToast('success', `Approved "${work.title}"!`);
      void onRefresh();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not approve submission');
    } finally {
      setApproving(false);
    }
  };

  const handleConfirmOffline = async (off: HomeschoolOfflineItem) => {
    setApproving(true);
    try {
      await apiRequest(`/api/admin/homeschool/items/${encodeURIComponent(off.id)}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ stickerId: 'star' }),
      });
      setOfflineItems((prev) => prev.filter((item) => item.id !== off.id));
      onToast('success', `Confirmed "${off.title}"!`);
      void onRefresh();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not confirm task');
    } finally {
      setApproving(false);
    }
  };

  const handleInlineQuickFollowup = async (
    detail: WorksheetAdminDetail,
    attempt: WorksheetAttemptSummary | null,
    missedList: string[],
    kind: 'reinforce' | 'levelup'
  ) => {
    const ws = detail.worksheet;
    setFollowupBusy(kind);
    try {
      const mode = kind === 'reinforce' ? 'same_challenge' : 'harder';
      const parentNote =
        kind === 'reinforce' && missedList.length > 0
          ? `Reinforce missed items: ${missedList.join(', ')}`
          : kind === 'levelup'
            ? `Level up from ${ws.title}`
            : undefined;
      const created = await generateAdminWorksheetFollowup(ws.id, {
        attemptId: attempt?.attemptId,
        mode,
        parentNote,
      });
      setWorksheets((prev) => [
        created,
        ...prev.filter((item) => item.worksheet.id !== created.worksheet.id),
      ]);
      onToast(
        'success',
        kind === 'reinforce'
          ? `Built Reinforce follow-up "${created.worksheet.title}" — opening preview.`
          : `Built Level Up follow-up "${created.worksheet.title}" — opening preview.`
      );
      if (onOpenWorksheetInLab) {
        onOpenWorksheetInLab(created);
      }
      void onRefresh();
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'Could not build follow-up worksheet'
      );
    } finally {
      setFollowupBusy(null);
    }
  };

  const handleInspectPracticePdf = async (worksheetId: string) => {
    try {
      const detail = await fetchAdminWorksheetDetail(worksheetId);
      if (onOpenWorksheetInLab) {
        onOpenWorksheetInLab(detail);
      } else {
        onSelectSegment('worksheet_lab');
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not open practice PDF');
    }
  };

  const handleSavePracticeToShelf = async (worksheetId: string) => {
    if (!profileId) return;
    try {
      const res = await saveKidPracticeToShelf(profileId, worksheetId);
      if (res.state && onEducationStateChange) {
        onEducationStateChange(res.state);
      }
      onToast('success', `Saved practice sheet to ${childName}'s Practice Shelf!`);
      void onRefresh();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not save to shelf');
    }
  };

  const handleMoveToToday = async (detail: WorksheetAdminDetail) => {
    const ws = detail.worksheet;
    setMovingId(ws.id);
    try {
      const res = await deliverAdminWorksheet(ws.id, {
        childId: profileId,
        delivery: 'assign_today',
        rewardCoins: ws.rewardCoins ?? 15,
      });
      setWorksheets((prev) =>
        prev.map((item) => (item.worksheet.id === res.detail.worksheet.id ? res.detail : item))
      );
      onToast('success', `Moved "${ws.title}" to Today's desk!`);
      void onRefresh();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not move worksheet to today');
    } finally {
      setMovingId(null);
    }
  };

  const handleInspectWork = async (work: HomeschoolWorkRow) => {
    if (workPreview?.id === work.id) {
      setWorkPreview(null);
      return;
    }
    try {
      const data = await apiRequest<{ work: HomeschoolWorkRow; imageDataUrl: string | null }>(
        `/api/admin/homeschool/work/${encodeURIComponent(work.id)}`
      );
      setWorkPreview({
        id: work.id,
        title: data.work.title,
        body: data.work.bodyText ?? '',
        image: data.imageDataUrl,
      });
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not load work preview');
    }
  };

  return (
    <div className="ts09-today-stack" data-testid="today-guided-deck">
      {/* =====================================================================
          TOP: NEEDS REVIEW · 1 of N WALKTHROUGH DECK (Mock 31 Left & Center)
         ===================================================================== */}
      {postApproval ? (
        <article
          className="ts09-card ts09-post-approval-card"
          data-testid="today-post-approval-card"
          aria-live="polite"
        >
          <div className="ts09-post-approval-pill" data-testid="today-approved-pill">
            <Check size={14} strokeWidth={2.6} />
            <span>Approved · +{postApproval.rewardCoins} Coins Sent</span>
          </div>

          <h2 className="ts09-post-approval-headline" data-testid="today-post-approval-headline">
            {postApproval.missedList.length > 0
              ? `Coins Sent! ${childName} missed ${summarizeMissed(postApproval.missedList)}.`
              : `Coins Sent! ${childName} nailed ${postApproval.correctCount}/${postApproval.totalCount}!`}
          </h2>
          <p className="ts09-post-approval-sub">
            {postApproval.missedList.length > 0
              ? 'Queue a quick follow-up for tomorrow?'
              : 'Ready to level up tomorrow?'}
          </p>

          {postApproval.queuedFollowup ? (
            <div className="ts09-queued-confirm" data-testid="today-followup-queued-banner">
              <div className="ts09-queued-confirm-text">
                <CheckCircle2 size={16} />
                <span>
                  Queued <strong>{postApproval.queuedFollowup.worksheet.title}</strong> for tomorrow.
                </span>
              </div>
              <div className="ts09-queued-confirm-actions">
                {onOpenWorksheetInLab && (
                  <button
                    type="button"
                    className="ts09-tactile-btn ts09-btn-surface"
                    data-testid="today-open-queued-in-lab-btn"
                    onClick={() => {
                      const target = postApproval.queuedFollowup;
                      setPostApproval(null);
                      if (target) onOpenWorksheetInLab(target);
                    }}
                  >
                    <ExternalLink size={15} />
                    <span>Open in Worksheet Lab</span>
                  </button>
                )}
                <button
                  type="button"
                  className="ts09-tactile-btn ts09-btn-emerald"
                  data-testid="today-followup-done-btn"
                  onClick={handleAdvanceNext}
                >
                  <span>{pendingDeck.length > 0 ? 'Next Item' : 'Done'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="ts09-post-approval-actions">
              <button
                type="button"
                className="ts09-tactile-btn ts09-btn-emerald"
                data-testid="today-followup-reinforce-btn"
                disabled={!connected || followupBusy !== null}
                onClick={() => void handleQueueFollowup('reinforce')}
              >
                <Zap size={16} />
                <span>
                  {followupBusy === 'reinforce' ? 'Queueing Follow-Up…' : 'Reinforce Missed'}
                </span>
              </button>

              <button
                type="button"
                className="ts09-tactile-btn ts09-btn-surface"
                data-testid="today-followup-levelup-btn"
                disabled={!connected || followupBusy !== null}
                onClick={() => void handleQueueFollowup('levelup')}
              >
                <TrendingUp size={16} />
                <span>{followupBusy === 'levelup' ? 'Queueing Level Up…' : 'Level Up'}</span>
              </button>

              <button
                type="button"
                className="ts09-tactile-btn ts09-btn-outline"
                data-testid="today-followup-skip-btn"
                disabled={followupBusy !== null}
                onClick={handleAdvanceNext}
              >
                <span>Skip · Next Item</span>
              </button>
            </div>
          )}
        </article>
      ) : loading && pendingDeck.length === 0 ? (
        <article className="ts09-card ts09-review-deck-card" data-testid="today-needs-review-deck">
          <div className="ts09-kicker-row">
            <span className="ts09-kicker">NEEDS REVIEW</span>
          </div>
          <div className="ts09-empty-muted">Checking {childName}&apos;s desk…</div>
        </article>
      ) : !currentEntry ? (
        <article className="ts09-card ts09-caught-up-card" data-testid="today-all-caught-up">
          <div className="ts09-caught-up-badge">
            <CheckCircle2 size={18} />
            <span>All Caught Up</span>
          </div>
          <p className="ts09-caught-up-sub">
            No submitted worksheets or school work waiting for {childName} right now.
          </p>
        </article>
      ) : currentEntry.kind === 'worksheet' ? (
        (() => {
          const { detail, attempt } = currentEntry;
          const ws = detail.worksheet;
          const filename = formatWorksheetFilename(ws.title, ws.deskRelativePath);
          const rewardCoins = ws.rewardCoins ?? attempt?.rewardCoins ?? 15;
          const totalAuto =
            attempt?.autoGradableCount || attempt?.fieldResults.length || ws.fields.length || 0;
          const correctCount = attempt?.correctCount ?? 0;
          const hintCount = attempt?.totalHintCount ?? 0;
          const missedList =
            attempt?.missedPromptsSummary && attempt.missedPromptsSummary.length > 0
              ? attempt.missedPromptsSummary
              : (attempt?.fieldResults ?? [])
                  .filter((r) => r.status === 'missed' || r.status === 'blank')
                  .map((r) => r.promptSummary.replace(/\s*=\s*$/, '').trim())
                  .filter(Boolean);
          const previewPageSrc = (() => {
            const fromAttempt = attempt?.previewPageUrls?.[0];
            if (fromAttempt && fromAttempt.trim()) return withDashboardToken(fromAttempt);
            const fromWs = ws.previewPageUrls?.[0];
            if (fromWs && fromWs.trim()) return withDashboardToken(fromWs);
            return worksheetPageImageUrl(ws.id, 0);
          })();
          const firstScratch = Object.values(
            attempt?.scratchworkDataUrls ?? ws.scratchworkDataUrls ?? {}
          ).find((v) => typeof v === 'string' && v.trim().length > 0);

          return (
            <article
              className="ts09-card ts09-review-deck-card"
              data-testid="today-needs-review-deck"
            >
              <div className="ts09-kicker-row">
                <span className="ts09-kicker" data-testid="today-review-counter">
                  NEEDS REVIEW · {deckIndex + 1} of {pendingDeck.length}
                </span>
                <div className="ts09-deck-nav-pills">
                  {pendingDeck.length > 1 && (
                    <>
                      <button
                        type="button"
                        className="ts09-icon-pill-btn"
                        aria-label="Previous review item"
                        onClick={() => {
                          setDeckIndex((i) => (i - 1 + pendingDeck.length) % pendingDeck.length);
                          setExpandedDetail(false);
                          setShowFullPage(false);
                        }}
                      >
                        <ChevronLeft size={16} />
                      </button>
                      <button
                        type="button"
                        className="ts09-icon-pill-btn"
                        aria-label="Next review item"
                        onClick={() => {
                          setDeckIndex((i) => (i + 1) % pendingDeck.length);
                          setExpandedDetail(false);
                          setShowFullPage(false);
                        }}
                      >
                        <ChevronRight size={16} />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="ts09-icon-pill-btn"
                    aria-label="Refresh review queue"
                    onClick={() => void loadAll()}
                  >
                    <RefreshCw size={14} className={loading ? 'spin' : ''} />
                  </button>
                </div>
              </div>

              <h2 className="ts09-review-filename" data-testid="today-review-filename">
                {filename}
              </h2>

              <div className="ts09-review-badges-row">
                <span className="ts09-score-badge" data-testid="today-review-score-badge">
                  {correctCount}/{totalAuto} Correct · {hintCount}{' '}
                  {hintCount === 1 ? 'Hint' : 'Hints'}
                </span>
                <button
                  type="button"
                  className="ts09-subtle-chip-btn"
                  data-testid="today-review-toggle-page-btn"
                  onClick={() => {
                    setShowFullPage((v) => !v);
                    setPageImgError(false);
                  }}
                >
                  {showFullPage ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                  <span>{showFullPage ? 'Compact' : 'Full Page'}</span>
                </button>
                <button
                  type="button"
                  className="ts09-subtle-chip-btn"
                  data-testid="today-review-expand-details-btn"
                  onClick={() => setExpandedDetail((v) => !v)}
                >
                  {expandedDetail ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  <span>{expandedDetail ? 'Hide Details' : 'Details'}</span>
                </button>
              </div>

              {/* Daylight Ivory Filled Worksheet Thumbnail (Mock 31 Left) */}
              <div className="ts09-ivory-thumb-wrap" data-testid="today-review-ivory-thumb">
                <div className={`ts09-ivory-paper ${showFullPage ? 'is-full' : ''}`}>
                  {showFullPage && !pageImgError ? (
                    <div className="ts09-ivory-img-stage">
                      <img
                        src={previewPageSrc}
                        alt={`${ws.title} filled preview`}
                        className="ts09-ivory-img"
                        onError={() => setPageImgError(true)}
                      />
                      {ws.fields
                        .filter((f) => f.page === 0)
                        .map((f) => {
                          const res = attempt?.fieldResults.find((r) => r.fieldId === f.id);
                          const val = res?.submittedValue ?? attempt?.savedValues[f.id] ?? ws.savedValues[f.id] ?? '';
                          const st = res?.status ?? 'correct';
                          return (
                            <span
                              key={f.id}
                              className={`ts09-ivory-overlay-val status-${st}`}
                              style={{
                                left: `${f.rectPct.x * 100}%`,
                                top: `${f.rectPct.y * 100}%`,
                                width: `${f.rectPct.w * 100}%`,
                                height: `${f.rectPct.h * 100}%`,
                              }}
                            >
                              {val || '—'}
                            </span>
                          );
                        })}
                    </div>
                  ) : (
                    <div className="ts09-ivory-compact-sheet">
                      <div className="ts09-ivory-compact-title">{ws.title}</div>
                      <div className="ts09-ivory-compact-rows">
                        {attempt && attempt.fieldResults.length > 0 ? (
                          attempt.fieldResults.slice(0, 6).map((item) => {
                            const isMissed = item.status === 'missed' || item.status === 'blank';
                            return (
                              <div
                                key={item.fieldId}
                                className={`ts09-ivory-row status-${item.status}`}
                              >
                                <span className="ts09-ivory-prompt">
                                  {item.index}. {item.promptSummary || `Box #${item.index}`}
                                </span>
                                <span className="ts09-ivory-box">
                                  {item.submittedValue || '—'}
                                </span>
                                {item.status === 'correct' ? (
                                  <span className="ts09-ivory-check" aria-label="Correct">
                                    ✓
                                  </span>
                                ) : isMissed ? (
                                  <span className="ts09-ivory-miss" aria-label="Missed">
                                    !
                                  </span>
                                ) : null}
                              </div>
                            );
                          })
                        ) : (
                          ws.fields.slice(0, 6).map((f) => (
                            <div key={f.id} className="ts09-ivory-row">
                              <span className="ts09-ivory-prompt">
                                {f.index}. {f.promptSummary || `Box #${f.index}`}
                              </span>
                              <span className="ts09-ivory-box">
                                {ws.savedValues[f.id] || '—'}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}

                  {/* Floating Amber Missed Pill (Mock 31 Left) */}
                  {missedList.length > 0 && (
                    <div
                      className="ts09-missed-float-pill"
                      data-testid="today-review-missed-pill"
                    >
                      <AlertTriangle size={13} />
                      <span>Missed: {summarizeMissedPill(missedList)}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Expandable Item-by-Item Detail Review */}
              {expandedDetail && (
                <div className="ts09-review-detail-drawer" data-testid="today-review-detail-drawer">
                  {attempt && attempt.fieldResults.length > 0 ? (
                    <div className="ts09-detail-grid">
                      {attempt.fieldResults.map((r) => (
                        <div key={r.fieldId} className={`ts09-detail-row status-${r.status}`}>
                          <span className="ts09-detail-prompt">
                            #{r.index} {r.promptSummary || 'Field'}
                          </span>
                          <span className="ts09-detail-ans">
                            <strong>{r.submittedValue || 'Blank'}</strong>
                            {r.status !== 'correct' && r.expectedAnswers[0] && (
                              <small> (Key: {r.expectedAnswers[0]})</small>
                            )}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="ts09-empty-muted">
                      {ws.fields.length} fields submitted · ready for approval.
                    </div>
                  )}
                  {firstScratch && (
                    <div className="ts09-scratch-box">
                      <span className="ts09-kicker">SCRATCHWORK</span>
                      <img src={firstScratch} alt="Kid scratchwork" className="ts09-scratch-img" />
                    </div>
                  )}
                </div>
              )}

              {/* Full-Width Emerald CTA: ★ Approve & Grant +15 Coins */}
              <button
                type="button"
                className="ts09-tactile-btn ts09-btn-emerald ts09-approve-cta"
                data-testid="today-approve-grant-btn"
                disabled={!connected || approving}
                onClick={() => void handleApproveWorksheet(detail, attempt)}
              >
                <Star size={17} fill="currentColor" />
                <span>
                  {approving
                    ? 'Approving & Sending Coins…'
                    : `Approve & Grant +${rewardCoins} Coins`}
                </span>
              </button>

              {/* Inline 1-Tap Reinforce & Level Up Chips (Mock 36 Left) */}
              <div className="edu-review-followup-chips">
                <button
                  type="button"
                  className="edu-review-chip edu-review-chip-amber"
                  data-testid="today-inline-reinforce-chip"
                  data-mcp-callout="worksheet-adaptive-followup"
                  disabled={!connected || followupBusy !== null}
                  onClick={() =>
                    void handleInlineQuickFollowup(detail, attempt, missedList, 'reinforce')
                  }
                >
                  <Sparkles size={14} />
                  <span>
                    {followupBusy === 'reinforce'
                      ? 'Building…'
                      : missedList.length > 0
                        ? `Reinforce ${missedList[0]}`
                        : 'Reinforce'}
                  </span>
                </button>
                <button
                  type="button"
                  className="edu-review-chip edu-review-chip-blue"
                  data-testid="today-inline-levelup-chip"
                  data-mcp-callout="worksheet-adaptive-followup"
                  disabled={!connected || followupBusy !== null}
                  onClick={() =>
                    void handleInlineQuickFollowup(detail, attempt, missedList, 'levelup')
                  }
                >
                  <TrendingUp size={14} />
                  <span>{followupBusy === 'levelup' ? 'Building…' : 'Level Up'}</span>
                </button>
              </div>
            </article>
          );
        })()
      ) : currentEntry.kind === 'homeschool_work' ? (
        <article className="ts09-card ts09-review-deck-card" data-testid="today-needs-review-deck">
          <div className="ts09-kicker-row">
            <span className="ts09-kicker" data-testid="today-review-counter">
              NEEDS REVIEW · {deckIndex + 1} of {pendingDeck.length}
            </span>
          </div>
          <h2 className="ts09-review-filename">{currentEntry.work.title}</h2>
          <div className="ts09-review-badges-row">
            <span className="ts09-score-badge">
              {currentEntry.work.subject} · {currentEntry.work.tool}
            </span>
            <button
              type="button"
              className="ts09-subtle-chip-btn"
              onClick={() => void handleInspectWork(currentEntry.work)}
            >
              <Eye size={13} />
              <span>{workPreview?.id === currentEntry.work.id ? 'Hide Work' : 'View Work'}</span>
            </button>
          </div>
          {workPreview?.id === currentEntry.work.id && (
            <div className="ts09-ivory-thumb-wrap">
              <div className="ts09-ivory-paper">
                <div className="ts09-ivory-compact-sheet">
                  {workPreview.image && (
                    <img
                      src={workPreview.image}
                      alt={workPreview.title}
                      className="ts09-ivory-img"
                    />
                  )}
                  {workPreview.body && <pre className="ts09-work-pre">{workPreview.body}</pre>}
                </div>
              </div>
            </div>
          )}
          <div className="ts09-post-approval-actions">
            <button
              type="button"
              className="ts09-tactile-btn ts09-btn-emerald"
              data-testid="today-approve-work-btn"
              disabled={!connected || approving}
              onClick={() => void handleApproveHomeschoolWork(currentEntry.work)}
            >
              <Star size={17} fill="currentColor" />
              <span>{approving ? 'Approving…' : 'Approve & Grant Coins'}</span>
            </button>
            {pendingDeck.length > 1 && (
              <button
                type="button"
                className="ts09-tactile-btn ts09-btn-outline"
                onClick={handleAdvanceNext}
              >
                <span>Skip · Next Item</span>
              </button>
            )}
          </div>
        </article>
      ) : (
        <article className="ts09-card ts09-review-deck-card" data-testid="today-needs-review-deck">
          <div className="ts09-kicker-row">
            <span className="ts09-kicker" data-testid="today-review-counter">
              NEEDS REVIEW · {deckIndex + 1} of {pendingDeck.length}
            </span>
          </div>
          <h2 className="ts09-review-filename">{currentEntry.offline.title}</h2>
          <div className="ts09-review-badges-row">
            <span className="ts09-score-badge">
              {currentEntry.offline.subject} · {childName} marked done
            </span>
          </div>
          <div className="ts09-post-approval-actions">
            <button
              type="button"
              className="ts09-tactile-btn ts09-btn-emerald"
              data-testid="today-confirm-offline-btn"
              disabled={!connected || approving}
              onClick={() => void handleConfirmOffline(currentEntry.offline)}
            >
              <Check size={17} />
              <span>{approving ? 'Confirming…' : 'Confirm Completed'}</span>
            </button>
            {pendingDeck.length > 1 && (
              <button
                type="button"
                className="ts09-tactile-btn ts09-btn-outline"
                onClick={handleAdvanceNext}
              >
                <span>Skip · Next Item</span>
              </button>
            )}
          </div>
        </article>
      )}

      {/* =====================================================================
          MIDDLE: KID SELF-PRACTICE WITH COMPASS (Mock 36 Left)
         ===================================================================== */}
      <KidSelfPracticeFeedCard
        childName={childName}
        items={educationState?.recentPracticeFeed ?? []}
        quota={educationState?.practiceQuota}
        connected={connected}
        onInspectPdf={handleInspectPracticePdf}
        onSaveToShelf={handleSavePracticeToShelf}
      />

      {/* =====================================================================
          BOTTOM: ACTIVE DESK QUEUE · X of Y Done (Mock 31 Left & Center)
         ===================================================================== */}
      <article className="ts09-card ts09-queue-card" data-testid="today-active-desk-queue">
        <div className="ts09-kicker-row">
          <span className="ts09-kicker" data-testid="today-queue-summary">
            ACTIVE DESK QUEUE · {todayDoneCount} of {todayQueueItems.length} Done
          </span>
        </div>

        {todayQueueItems.length === 0 && tomorrowQueueItems.length === 0 ? (
          <div className="ts09-empty-muted">
            Nothing assigned to {childName}&apos;s desk yet today.
          </div>
        ) : (
          <div className="ts09-queue-list">
            {todayQueueItems.map((detail, idx) => {
              const ws = detail.worksheet;
              const live = liveWorksheetProgress?.[ws.id];
              const savedFilledCount = Object.values(ws.savedValues ?? {}).filter(
                (v) => typeof v === 'string' && v.trim().length > 0
              ).length;
              const filled = live ? live.filledFieldCount : savedFilledCount;
              const total = live ? live.totalFieldCount : ws.fields.length;
              const pct = total > 0 ? Math.min(100, Math.round((filled / total) * 100)) : 0;
              const isDone = ws.status === 'approved';
              const isSubmitted = ws.status === 'submitted';

              return (
                <div
                  key={ws.id}
                  className={`ts09-queue-row ${isDone ? 'is-done' : ''}`}
                  data-testid={`today-queue-item-${ws.id}`}
                >
                  <div className="ts09-queue-row-top">
                    <span className="ts09-queue-title">
                      {idx + 1}. {ws.title}
                    </span>

                    {isDone ? (
                      <span className="ts09-queue-status is-done">
                        <Check size={13} strokeWidth={2.6} /> Done
                      </span>
                    ) : isSubmitted ? (
                      <span className="ts09-queue-status is-review">Waiting Review</span>
                    ) : (
                      <span
                        className={`ts09-queue-status is-live ${live ? 'has-ws-live' : ''}`}
                        data-testid={`today-queue-live-${ws.id}`}
                      >
                        <span className="ts09-live-dot" aria-hidden="true" />
                        Box {filled}/{total} Live
                      </span>
                    )}
                  </div>

                  {!isDone && !isSubmitted && (
                    <div className="ts09-progress-track" aria-hidden="true">
                      <div className="ts09-progress-fill" style={{ width: `${Math.max(4, pct)}%` }} />
                    </div>
                  )}
                </div>
              );
            })}

            {tomorrowQueueItems.map((detail) => {
              const ws = detail.worksheet;
              return (
                <div
                  key={ws.id}
                  className="ts09-queue-row is-tomorrow"
                  data-testid={`today-tomorrow-item-${ws.id}`}
                >
                  <div className="ts09-queue-row-top">
                    <div className="ts09-queue-tomorrow-info">
                      <span className="ts09-tomorrow-tag">
                        <CalendarClock size={12} /> Tomorrow
                      </span>
                      <span className="ts09-queue-title">{ws.title}</span>
                    </div>
                    <button
                      type="button"
                      className="ts09-move-today-pill"
                      data-testid={`today-move-to-today-${ws.id}`}
                      disabled={!connected || movingId === ws.id}
                      onClick={() => void handleMoveToToday(detail)}
                    >
                      {movingId === ws.id ? 'Moving…' : 'Move to Today'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <button
          type="button"
          className="ts09-dashed-add-btn"
          data-testid="today-add-to-today-btn"
          onClick={() => onSelectSegment('worksheet_lab')}
        >
          <Plus size={16} />
          <span>Add to Today</span>
        </button>
      </article>

      {/* Compass Classroom Live Co-Teacher, Whisper & Homeroom Brief */}
      <ClassroomLiveCoachCard
        profileId={profileId}
        childName={childName}
        connected={connected}
        onToast={onToast}
      />
    </div>
  );
};
