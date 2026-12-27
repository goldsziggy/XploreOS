import React from 'react';
import {
  type AdminEducationCenterState,
} from '@xploreos/shared';
import {
  Bookmark,
  Check,
  CheckCircle2,
  Coins,
  FileText,
  Plus,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  AGENT_HTTP,
} from '../../utils/api';
import {
  HomeschoolParent,
} from '../HomeschoolParent';
import { educationParentFetch, tonePillStyle } from './helpers';
import { ParentClassroomCoachCard } from './ParentClassroomCoachCard';

import { useParentMode } from './ParentModeContext';

export const EducationTodayPanel: React.FC = () => {
  const {
    token,
    setPivotTab,
    error,
    setError,
    setStatusNote,
    worksheets,
    homeschoolReview,
    todayChecklist,
    reviewCursor,
    setReviewCursor,
    postApprovalState,
    setPostApprovalState,
    setLabSeedDetail,
    todayBusy,
    showHomeschoolEditor,
    setShowHomeschoolEditor,
    eduState,
    setEduState,
    eduBusy,
    setEduBusy,
    child,
    save,
    detailById,
    pendingWorksheetAttempts,
    activeDeskWorksheets,
    handleApproveWorksheetAttempt,
    handleGuidedFollowUp,
    handleApproveHomeschoolWork,
    activePendingAttempt,
  } = useParentMode();

  if (!child) return null;

  return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {/* Guided Post-Approval Inline Follow-Up (Mock 31 center) */}
                  {postApprovalState ? (
                    <div
                      data-testid="pm-today-followup-card"
                      className="pm-subcard"
                      style={{
                        borderColor: '#10B981',
                        boxShadow: '0 0 0 1px rgba(16, 185, 129, 0.35)',
                        alignItems: 'center',
                        textAlign: 'center',
                        padding: 20,
                        gap: 12,
                      }}
                    >
                      <span
                        style={{
                          ...tonePillStyle('ok'),
                          padding: '4px 12px',
                          borderRadius: 999,
                          fontSize: 12,
                          fontWeight: 750,
                        }}
                      >
                        ✓ Approved · +{postApprovalState.coins} Coins Sent
                      </span>
                      <div style={{ fontSize: 18, fontWeight: 800, lineHeight: 1.3 }}>
                        {postApprovalState.missedSummary
                          ? `Coins Sent! ${child.displayName} missed ${postApprovalState.missedSummary}.`
                          : `Coins Sent! Great work on ${postApprovalState.title}.`}
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        Queue a quick follow-up for tomorrow?
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', maxWidth: 380 }}>
                        <button
                          type="button"
                          data-testid="pm-followup-reinforce"
                          disabled={todayBusy !== null}
                          className="xploreos-pill-btn xploreos-pill-green"
                          style={{ justifyContent: 'center', fontWeight: 700 }}
                          onClick={() => void handleGuidedFollowUp(postApprovalState.missedSummary ? 'easier' : 'same_challenge')}
                        >
                          <Zap size={15} />
                          {todayBusy === 'followup:easier' || todayBusy === 'followup:same_challenge'
                            ? 'Generating…'
                            : 'Reinforce Missed'}
                        </button>
                        <button
                          type="button"
                          data-testid="pm-followup-levelup"
                          disabled={todayBusy !== null}
                          className="xploreos-pill-btn"
                          style={{ justifyContent: 'center', fontWeight: 700 }}
                          onClick={() => void handleGuidedFollowUp('harder')}
                        >
                          {todayBusy === 'followup:harder' ? 'Generating…' : 'Level Up'}
                        </button>
                        <button
                          type="button"
                          data-testid="pm-followup-skip"
                          className="xploreos-pill-btn"
                          style={{ justifyContent: 'center', opacity: 0.8 }}
                          onClick={() => {
                            setPostApprovalState(null);
                            setReviewCursor((c) => c + 1);
                          }}
                        >
                          Skip · Next Item
                        </button>
                      </div>
                    </div>
                  ) : activePendingAttempt ? (
                    /* Focused Needs Review Walkthrough Card (Mock 31 left) */
                    <div data-testid="pm-today-needs-review" className="pm-subcard" style={{ gap: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <span className="pm-section-kicker">
                          Needs Review · {Math.min(reviewCursor + 1, pendingWorksheetAttempts.length)} of {pendingWorksheetAttempts.length}
                        </span>
                        <span
                          className="pm-tabular"
                          style={{
                            ...tonePillStyle('neutral'),
                            padding: '3px 10px',
                            borderRadius: 999,
                            fontSize: 12,
                            fontWeight: 700,
                          }}
                        >
                          {activePendingAttempt.correctCount}/{activePendingAttempt.autoGradableCount || activePendingAttempt.fieldResults.length} Correct · {activePendingAttempt.totalHintCount} Hints
                        </span>
                      </div>

                      <div style={{ fontSize: 16, fontWeight: 750 }}>
                        {detailById.get(activePendingAttempt.worksheetId)?.worksheet.title ??
                          activePendingAttempt.worksheetTitle ??
                          'Submitted Worksheet'}
                      </div>

                      <div className="pm-ivory-sheet" style={{ maxHeight: 240 }}>
                        <img
                          src={`${AGENT_HTTP}/api/kid/parent/worksheets/${encodeURIComponent(activePendingAttempt.worksheetId)}/page/0.png?token=${encodeURIComponent(token)}`}
                          alt="Submitted worksheet preview"
                          style={{ width: '100%', maxHeight: 220, objectFit: 'contain', display: 'block' }}
                          onError={(ev) => {
                            (ev.currentTarget as HTMLImageElement).style.display = 'none';
                          }}
                        />
                        {activePendingAttempt.missedPromptsSummary.length > 0 ? (
                          <div
                            style={{
                              padding: '8px 12px',
                              background: 'rgba(245, 158, 11, 0.18)',
                              color: '#92400E',
                              fontSize: 12.5,
                              fontWeight: 750,
                            }}
                          >
                            ⚠ Missed: {activePendingAttempt.missedPromptsSummary.join(', ')}
                          </div>
                        ) : null}
                      </div>

                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          data-testid={`pm-ws-approve-${activePendingAttempt.worksheetId}`}
                          disabled={todayBusy !== null}
                          className="xploreos-pill-btn xploreos-pill-green"
                          style={{ flex: 1, justifyContent: 'center', fontWeight: 750, minHeight: 44 }}
                          onClick={() =>
                            void handleApproveWorksheetAttempt(
                              activePendingAttempt,
                              detailById.get(activePendingAttempt.worksheetId)?.worksheet.rewardCoins ??
                                activePendingAttempt.rewardCoins ??
                                15
                            )
                          }
                        >
                          <Coins size={15} />
                          {todayBusy === `approve:${activePendingAttempt.worksheetId}`
                            ? 'Approving…'
                            : `Approve & Grant +${
                                detailById.get(activePendingAttempt.worksheetId)?.worksheet.rewardCoins ??
                                activePendingAttempt.rewardCoins ??
                                15
                              } Coins`}
                        </button>
                        {pendingWorksheetAttempts.length > 1 ? (
                          <button
                            type="button"
                            className="xploreos-pill-btn"
                            onClick={() => setReviewCursor((c) => (c + 1) % pendingWorksheetAttempts.length)}
                          >
                            Next →
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ) : homeschoolReview.length > 0 ? (
                    <div data-testid="pm-today-needs-review" className="pm-subcard" style={{ gap: 10 }}>
                      <div className="pm-section-kicker">Needs Review · {homeschoolReview.length} Turn-In{homeschoolReview.length === 1 ? '' : 's'}</div>
                      {homeschoolReview.slice(0, 1).map((work) => (
                        <div key={work.id} style={{ display: 'grid', gap: 10 }}>
                          <div style={{ fontSize: 15.5, fontWeight: 750 }}>{work.title}</div>
                          {work.bodyText ? (
                            <div
                              style={{
                                padding: 12,
                                borderRadius: 10,
                                background: 'var(--xplore-surface-input, #171E2B)',
                                fontSize: 13,
                                whiteSpace: 'pre-wrap',
                                maxHeight: 160,
                                overflowY: 'auto',
                              }}
                            >
                              {work.bodyText}
                            </div>
                          ) : null}
                          <button
                            type="button"
                            className="xploreos-pill-btn xploreos-pill-green"
                            style={{ justifyContent: 'center', fontWeight: 750 }}
                            disabled={todayBusy !== null}
                            onClick={() => void handleApproveHomeschoolWork(work)}
                          >
                            <Check size={15} />
                            Approve &amp; Grant +15 Coins
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div data-testid="pm-today-needs-review" className="pm-subcard" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <CheckCircle2 size={20} color="#10B981" />
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 700 }}>All Turn-Ins Reviewed</div>
                          <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                            No worksheets or stories waiting for approval right now.
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="xploreos-pill-btn xploreos-pill-green"
                        onClick={() => setPivotTab('worksheet_lab')}
                      >
                        <Sparkles size={14} />
                        Open Worksheet Lab
                      </button>
                    </div>
                  )}

                  {/* Kid Self-Practice with Compass Feed (Mock 36 Left) */}
                  <div data-testid="pm-kid-practice-feed" className="pm-subcard" style={{ gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <span className="pm-section-kicker">Kid Self-Practice with Compass</span>
                      <span
                        style={{
                          ...tonePillStyle('warn'),
                          padding: '2px 9px',
                          borderRadius: 999,
                          fontSize: 11.5,
                          fontWeight: 750,
                        }}
                      >
                        ★ {eduState?.practiceQuota?.bonusEarnedCount ?? 0}/
                        {eduState?.practiceQuota?.dailyBonusMaxCount ?? 2} Bonus Today
                      </span>
                    </div>
                    {!eduState?.recentPracticeFeed || eduState.recentPracticeFeed.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        Self-practice sheets {child.displayName} generates with Compass will appear here.
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gap: 8 }}>
                        {eduState.recentPracticeFeed.slice(0, 4).map((item) => (
                          <div
                            key={item.id}
                            style={{
                              padding: '10px 12px',
                              borderRadius: 12,
                              background: 'var(--xplore-surface-input, #171E2B)',
                              border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                              display: 'grid',
                              gap: 8,
                            }}
                          >
                            <div style={{ fontSize: 13.5, fontWeight: 750 }}>
                              {child.displayName} generated: {item.title}
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                              ★{' '}
                              {typeof item.correctCount === 'number' && typeof item.totalCount === 'number'
                                ? `${item.correctCount}/${item.totalCount} Correct`
                                : 'In Progress'}{' '}
                              · +{item.bonusCoinsGranted} Bonus Coins ({item.dailyBonusIndex ?? 0}/
                              {item.dailyBonusMax ?? 2} Today)
                            </div>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="xploreos-pill-btn"
                                style={{ fontSize: 12, minHeight: 38 }}
                                onClick={() => {
                                  const match = worksheets.find((w) => w.worksheet.id === item.worksheetId);
                                  if (match) setLabSeedDetail(match);
                                  setPivotTab('worksheet_lab');
                                }}
                              >
                                <FileText size={13} />
                                Inspect PDF
                              </button>
                              <button
                                type="button"
                                data-testid={`pm-save-practice-${item.worksheetId}`}
                                disabled={Boolean(item.savedToShelf) || eduBusy !== null}
                                className={`xploreos-pill-btn ${item.savedToShelf ? 'xploreos-pill-green' : ''}`}
                                style={{ fontSize: 12, minHeight: 38 }}
                                onClick={() => {
                                  setEduBusy(`save:${item.worksheetId}`);
                                  void educationParentFetch<{ state?: AdminEducationCenterState }>(
                                    token,
                                    `/${encodeURIComponent(child.id)}/practice-ledger/${encodeURIComponent(item.worksheetId)}/save-to-shelf`,
                                    'POST',
                                    {}
                                  )
                                    .then((res) => {
                                      if (res.ok && res.data?.state) {
                                        setEduState(res.data.state);
                                        setStatusNote(`Saved "${item.title}" to Practice Shelf.`);
                                      } else {
                                        setError(res.error ?? 'Could not save to shelf.');
                                      }
                                    })
                                    .finally(() => setEduBusy(null));
                                }}
                              >
                                <Bookmark size={13} />
                                {item.savedToShelf ? '✓ Saved to Shelf' : 'Save to Shelf'}
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Active Desk Queue (Mock 31 bottom) */}
                  <div data-testid="pm-today-desk-queue" className="pm-subcard" style={{ gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <span className="pm-section-kicker">
                        Active Desk Queue ·{' '}
                        {todayChecklist.filter((c) => c.done || c.completed || c.status === 'done').length} of{' '}
                        {Math.max(todayChecklist.length, activeDeskWorksheets.length)} Done
                      </span>
                      <button
                        type="button"
                        className="xploreos-pill-btn"
                        style={{ minHeight: 30, padding: '3px 10px', fontSize: 12 }}
                        onClick={() => setShowHomeschoolEditor((v) => !v)}
                      >
                        {showHomeschoolEditor ? 'Hide Checklist Editor' : 'Edit Schedule'}
                      </button>
                    </div>

                    {activeDeskWorksheets.length === 0 && todayChecklist.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        No tasks assigned to Today yet.
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gap: 8 }}>
                        {activeDeskWorksheets.map((item, idx) => {
                          const ws = item.worksheet;
                          const totalBoxes = ws.fields.length;
                          const filledBoxes = ws.fields.filter(
                            (f) => (ws.savedValues?.[f.id] ?? '').trim().length > 0
                          ).length;
                          const pct = totalBoxes > 0 ? Math.round((filledBoxes / totalBoxes) * 100) : 0;
                          return (
                            <div
                              key={ws.id}
                              style={{
                                padding: '10px 12px',
                                borderRadius: 11,
                                background: 'var(--xplore-surface-input, #171E2B)',
                                border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                                display: 'grid',
                                gap: 6,
                              }}
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                                <span style={{ fontSize: 13.5, fontWeight: 700 }}>
                                  {idx + 1}. {ws.title}
                                </span>
                                <span
                                  data-testid={`pm-desk-box-live-${ws.id}`}
                                  className="pm-tabular"
                                  style={{
                                    ...tonePillStyle(filledBoxes > 0 ? 'ok' : 'neutral'),
                                    fontSize: 11.5,
                                    fontWeight: 750,
                                    padding: '2px 9px',
                                    borderRadius: 999,
                                  }}
                                >
                                  Box {filledBoxes}/{totalBoxes} Live
                                </span>
                              </div>
                              <div className="pm-progress-track">
                                <div className="pm-progress-fill" style={{ width: `${pct}%` }} />
                              </div>
                            </div>
                          );
                        })}

                        {todayChecklist.map((row, idx) => {
                          const isDone = Boolean(row.done || row.completed || row.status === 'done');
                          return (
                            <div
                              key={row.id || `${row.title}-${idx}`}
                              style={{
                                padding: '9px 12px',
                                borderRadius: 11,
                                background: 'var(--xplore-surface-input, #171E2B)',
                                border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 8,
                              }}
                            >
                              <span style={{ fontSize: 13.5, fontWeight: 650 }}>
                                {activeDeskWorksheets.length + idx + 1}. {row.title}
                              </span>
                              <span
                                style={{
                                  fontSize: 12,
                                  fontWeight: 700,
                                  color: isDone ? '#10B981' : 'var(--xplore-text-muted, #9CA3AF)',
                                }}
                              >
                                {isDone ? '✓ Done' : `+${row.coins ?? 10}c`}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <button
                      type="button"
                      data-testid="pm-add-to-today-btn"
                      className="xploreos-pill-btn"
                      style={{
                        width: '100%',
                        justifyContent: 'center',
                        borderStyle: 'dashed',
                      }}
                      onClick={() => setPivotTab('worksheet_lab')}
                    >
                      <Plus size={14} />
                      Add to Today
                    </button>

                    {showHomeschoolEditor ? (
                      <div style={{ paddingTop: 10, borderTop: '1px solid var(--xplore-border-hairline, rgba(255,255,255,0.1))' }}>
                        <HomeschoolParent token={token} childId={child.id} />
                      </div>
                    ) : null}
                  </div>

                  {/* Compass Classroom Co-Teacher: Live Status, Whispers, Schedule & Homeroom Brief */}
                  <ParentClassroomCoachCard
                    token={token}
                    profileId={child.id}
                    childName={child.displayName}
                    onStatus={(msg) => setStatusNote(msg)}
                    onError={(msg) => setError(msg)}
                  />
                </div>
  );
};
