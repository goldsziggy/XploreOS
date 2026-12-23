import React, { useState } from 'react';
import {
  EDUCATION_GRADE_LABELS,
  EDUCATION_SUBJECT_META,
  type KidPracticeLedgerItem,
  type KidPracticeQuotaStatus,
} from '@xploreos/shared';
import { Bookmark, Check, Compass, FileSearch, Star } from 'lucide-react';
import { formatWorksheetFilename } from '../utils/worksheets-api';

export interface KidSelfPracticeFeedCardProps {
  childName: string;
  items: KidPracticeLedgerItem[];
  quota?: KidPracticeQuotaStatus | null;
  connected: boolean;
  onInspectPdf: (worksheetId: string) => void | Promise<void>;
  onSaveToShelf: (worksheetId: string) => void | Promise<void>;
}

export const KidSelfPracticeFeedCard: React.FC<KidSelfPracticeFeedCardProps> = ({
  childName,
  items,
  quota,
  connected,
  onInspectPdf,
  onSaveToShelf,
}) => {
  const [savingId, setSavingId] = useState<string | null>(null);
  const [inspectingId, setInspectingId] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({});

  const bonusEarned = quota?.bonusEarnedCount ?? 0;
  const bonusMax = quota?.dailyBonusMaxCount ?? 2;

  const handleSave = async (worksheetId: string) => {
    setSavingId(worksheetId);
    try {
      await onSaveToShelf(worksheetId);
      setSavedIds((prev) => ({ ...prev, [worksheetId]: true }));
    } finally {
      setSavingId(null);
    }
  };

  const handleInspect = async (worksheetId: string) => {
    setInspectingId(worksheetId);
    try {
      await onInspectPdf(worksheetId);
    } finally {
      setInspectingId(null);
    }
  };

  return (
    <article
      className="ts09-card edu-practice-feed-card"
      data-testid="kid-practice-feed-card"
      aria-label="Kid Self-Practice with Compass"
    >
      <div className="ts09-kicker-row">
        <span className="ts09-kicker">KID SELF-PRACTICE WITH COMPASS</span>
        <span className="edu-quota-pill" data-testid="kid-practice-quota-pill">
          <Star size={12} fill="currentColor" />
          <span>
            {bonusEarned}/{bonusMax} Bonus Today
          </span>
        </span>
      </div>

      {items.length === 0 ? (
        <div className="edu-practice-empty">
          <Compass size={18} className="edu-practice-empty-icon" />
          <p className="edu-practice-empty-text">
            When {childName} generates a self-practice sheet with Compass, their score and bonus
            coins appear here for instant review or pinning.
          </p>
        </div>
      ) : (
        <div className="edu-practice-list">
          {items.map((item) => {
            const filename = formatWorksheetFilename(item.title);
            const isSaved = Boolean(item.savedToShelf || savedIds[item.worksheetId]);
            const hasScore =
              typeof item.correctCount === 'number' &&
              typeof item.totalCount === 'number' &&
              item.totalCount > 0;
            const bonusIdx = item.dailyBonusIndex ?? bonusEarned;
            const bonusLimit = item.dailyBonusMax ?? bonusMax;
            const subjectLabel = EDUCATION_SUBJECT_META[item.subject]?.shortLabel ?? item.subject;
            const gradeLabel = EDUCATION_GRADE_LABELS[item.gradeBand] ?? `Grade ${item.gradeBand}`;

            return (
              <div
                key={item.id}
                className="edu-practice-item"
                data-testid={`kid-practice-item-${item.worksheetId}`}
              >
                <div className="edu-practice-item-head">
                  <h3 className="edu-practice-item-title">
                    {childName} generated: {filename}
                  </h3>
                  <span className="edu-practice-item-tag">
                    {gradeLabel} · {subjectLabel}
                  </span>
                </div>

                <div className="edu-practice-item-meta">
                  <Star size={14} className="edu-practice-star" fill="currentColor" />
                  <span>
                    {hasScore ? `${item.correctCount}/${item.totalCount} Correct` : 'In Progress'}
                    {item.bonusCoinsGranted > 0
                      ? ` · +${item.bonusCoinsGranted} Bonus Coins (${bonusIdx}/${bonusLimit} Today)`
                      : ` · Self-Practice (${bonusIdx}/${bonusLimit} Bonus Today)`}
                  </span>
                </div>

                <div className="edu-practice-actions">
                  <button
                    type="button"
                    className="ts09-tactile-btn edu-practice-inspect-btn"
                    data-testid={`inspect-practice-pdf-${item.worksheetId}`}
                    disabled={!connected || inspectingId === item.worksheetId}
                    onClick={() => void handleInspect(item.worksheetId)}
                  >
                    <FileSearch size={15} />
                    <span>
                      {inspectingId === item.worksheetId ? 'Opening…' : 'Inspect PDF'}
                    </span>
                  </button>

                  <button
                    type="button"
                    className={`ts09-tactile-btn ${
                      isSaved ? 'edu-practice-saved-btn' : 'ts09-btn-surface'
                    }`}
                    data-testid="save-practice-to-shelf-btn"
                    data-worksheet-id={item.worksheetId}
                    disabled={!connected || isSaved || savingId === item.worksheetId}
                    onClick={() => void handleSave(item.worksheetId)}
                  >
                    {isSaved ? <Check size={15} strokeWidth={2.6} /> : <Bookmark size={15} />}
                    <span>
                      {savingId === item.worksheetId
                        ? 'Saving…'
                        : isSaved
                          ? 'Saved to Shelf'
                          : 'Save to Shelf'}
                    </span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
};
