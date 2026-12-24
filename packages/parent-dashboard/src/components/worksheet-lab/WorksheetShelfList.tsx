import React from 'react';
import type { WorksheetAdminDetail, WorksheetDeliveryTarget } from '@xploreos/shared';
import {
  Bookmark,
  CalendarClock,
  Check,
  ChevronLeft,
  Coins,
  Copy,
  Eye,
  Printer,
  Star,
} from 'lucide-react';
import type { DashboardChild } from '../../api';
import { worksheetPrintPdfUrl } from '../../utils/worksheets-api';
import { formatRelativeDate } from './constants';

export interface WorksheetShelfListProps {
  activeDetail: WorksheetAdminDetail | null;
  childName: string;
  siblings: DashboardChild[];
  savedList: WorksheetAdminDetail[];
  connected: boolean;
  delivering: string | null;
  printingCups: 'sheet' | 'key' | null;
  cloneTargets: Record<string, string>;
  cloningId: string | null;
  onBack: () => void;
  onDeliver: (targetDetail: WorksheetAdminDetail, delivery: WorksheetDeliveryTarget) => Promise<void>;
  onSendToCupsPrinter: (targetDetail: WorksheetAdminDetail, includeKey: boolean) => Promise<void>;
  onChangeCloneTarget: (worksheetId: string, siblingId: string) => void;
  onCloneForSibling: (ws: WorksheetAdminDetail['worksheet']) => Promise<void>;
  onViewPdf: (item: WorksheetAdminDetail) => void;
}

export const WorksheetShelfList: React.FC<WorksheetShelfListProps> = ({
  activeDetail,
  childName,
  siblings,
  savedList,
  connected,
  delivering,
  printingCups,
  cloneTargets,
  cloningId,
  onBack,
  onDeliver,
  onSendToCupsPrinter,
  onChangeCloneTarget,
  onCloneForSibling,
  onViewPdf,
}) => {
  const ws = activeDetail?.worksheet ?? null;
  const rewardCoins = ws?.rewardCoins ?? 15;

  return (
    <section
      className="ts09-lab-root ts09-lab-step3"
      data-testid="wl-step-3"
      aria-label="Worksheet Lab Step 3: Deliver and Saved Shelf"
    >
      <div className="ts09-step-header">
        <button
          type="button"
          className="ts09-back-circle-btn"
          data-testid="wl-step3-back-btn"
          aria-label={activeDetail ? 'Back to Preview' : 'Back to Describe'}
          onClick={onBack}
        >
          <ChevronLeft size={18} />
        </button>
        <div className="ts09-step-header-center">
          <h2 className="ts09-step-title">Worksheet Lab</h2>
          <p className="ts09-step-subtitle">Step 3 of 3: Deliver &amp; Saved Shelf</p>
        </div>
        <span className="ts09-child-mini-pill">
          <span className="ts09-live-dot" aria-hidden="true" />
          {childName}
        </span>
      </div>

      {/* DELIVERY OPTIONS (4 Full-Width >= 52px Tactile Squircle Buttons) */}
      {activeDetail && ws && (
        <div className="ts09-delivery-section" data-testid="wl-delivery-options">
          <div className="ts09-kicker-row">
            <span className="ts09-kicker">DELIVERY OPTIONS · {ws.title.toUpperCase()}</span>
          </div>

          <div className="ts09-delivery-stack">
            <button
              type="button"
              className="ts09-tactile-btn ts09-btn-emerald ts09-deliver-btn"
              data-testid="deliver-assign-today-btn"
              disabled={!connected || delivering !== null}
              onClick={() => void onDeliver(activeDetail, 'assign_today')}
            >
              <Coins size={18} />
              <span>
                {delivering === `${ws.id}:assign_today`
                  ? 'Assigning to Today…'
                  : `Assign to Today · +${rewardCoins} Coins`}
              </span>
            </button>

            <button
              type="button"
              className="ts09-tactile-btn ts09-btn-surface ts09-deliver-btn"
              data-testid="deliver-pin-shelf-btn"
              disabled={!connected || delivering !== null}
              onClick={() => void onDeliver(activeDetail, 'pin_practice_shelf')}
            >
              <Star size={18} />
              <span>
                {delivering === `${ws.id}:pin_practice_shelf`
                  ? 'Pinning to Practice Shelf…'
                  : 'Pin to Practice Shelf'}
              </span>
            </button>

            <button
              type="button"
              className="ts09-tactile-btn ts09-btn-surface ts09-deliver-btn"
              data-testid="wl-deliver-queue-tomorrow"
              disabled={!connected || delivering !== null}
              onClick={() => void onDeliver(activeDetail, 'queue_tomorrow')}
            >
              <CalendarClock size={18} />
              <span>
                {delivering === `${ws.id}:queue_tomorrow`
                  ? 'Queueing for Tomorrow…'
                  : 'Queue for Tomorrow'}
              </span>
            </button>

            <div className="edu-deliver-secondary-row">
              <button
                type="button"
                className="ts09-tactile-btn ts09-btn-surface ts09-deliver-btn"
                data-testid="send-to-cups-printer-btn"
                disabled={!connected || printingCups !== null}
                onClick={() => void onSendToCupsPrinter(activeDetail, false)}
              >
                <Printer size={18} />
                <span>
                  {printingCups === 'sheet' ? 'Sending to Printer…' : 'Send to Printer'}
                </span>
              </button>
              <button
                type="button"
                className="ts09-tactile-btn ts09-btn-outline ts09-deliver-btn"
                data-testid="send-to-cups-printer-key-btn"
                disabled={!connected || printingCups !== null}
                onClick={() => void onSendToCupsPrinter(activeDetail, true)}
              >
                <Printer size={18} />
                <span>{printingCups === 'key' ? 'Sending + Key…' : 'Send + Key'}</span>
              </button>
            </div>

            <button
              type="button"
              className="ts09-tactile-btn ts09-btn-surface ts09-deliver-btn"
              data-testid="wl-deliver-print"
              disabled={!connected || delivering !== null}
              onClick={() => void onDeliver(activeDetail, 'print_only')}
            >
              <Printer size={18} />
              <span>
                {delivering === `${ws.id}:print_only`
                  ? 'Preparing PDF + Key…'
                  : 'Print PDF + Key'}
              </span>
            </button>

            <button
              type="button"
              className="ts09-tactile-btn ts09-btn-surface ts09-deliver-btn"
              data-testid="wl-deliver-save-library"
              disabled={!connected || delivering !== null}
              onClick={() => void onDeliver(activeDetail, 'save_library')}
            >
              <Bookmark size={18} />
              <span>
                {delivering === `${ws.id}:save_library`
                  ? 'Saving to Library…'
                  : 'Save to Library Only'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* SAVED & RECENT SHELF (Mock 30 Right) */}
      <div className="ts09-shelf-section" data-testid="wl-saved-shelf">
        <div className="ts09-kicker-row">
          <span className="ts09-kicker">SAVED &amp; RECENT SHELF</span>
          <span className="ts09-shelf-count">{savedList.length}</span>
        </div>

        {savedList.length === 0 ? (
          <div className="ts09-card ts09-empty-muted">
            No saved worksheets yet for {childName}. Generate or snap one in Step 1.
          </div>
        ) : (
          <div className="ts09-shelf-list">
            {savedList.map((item) => {
              const rowWs = item.worksheet;
              const chosenSiblingId = cloneTargets[rowWs.id] || siblings[0]?.id || '';
              const chosenSibling = siblings.find((s) => s.id === chosenSiblingId);

              return (
                <article
                  key={rowWs.id}
                  className="ts09-card ts09-shelf-card"
                  data-testid={`wl-shelf-item-${rowWs.id}`}
                >
                  <div className="ts09-shelf-card-head">
                    <div className="ts09-shelf-card-info">
                      <h3 className="ts09-shelf-title">{rowWs.title}</h3>
                      <p className="ts09-shelf-meta">
                        Grade {rowWs.gradeBand} · {rowWs.fields.length} questions ·{' '}
                        {formatRelativeDate(rowWs.updatedAt)}
                      </p>
                    </div>
                  </div>

                  <div className="ts09-shelf-actions">
                    {siblings.length === 1 && chosenSibling && (
                      <button
                        type="button"
                        className="ts09-shelf-btn"
                        data-testid={`wl-shelf-clone-${rowWs.id}`}
                        disabled={!connected || cloningId === rowWs.id}
                        onClick={() => void onCloneForSibling(rowWs)}
                      >
                        <Copy size={14} />
                        <span>
                          {cloningId === rowWs.id
                            ? 'Cloning…'
                            : `Clone for ${chosenSibling.displayName}`}
                        </span>
                      </button>
                    )}

                    {siblings.length >= 2 && (
                      <div className="ts09-shelf-clone-group">
                        <select
                          aria-label={`Clone ${rowWs.title} for sibling`}
                          className="ts09-shelf-select"
                          value={chosenSiblingId}
                          onChange={(ev) => onChangeCloneTarget(rowWs.id, ev.target.value)}
                        >
                          {siblings.map((sib) => (
                            <option key={sib.id} value={sib.id}>
                              {sib.displayName}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="ts09-shelf-btn"
                          data-testid={`wl-shelf-clone-${rowWs.id}`}
                          disabled={!connected || cloningId === rowWs.id}
                          onClick={() => void onCloneForSibling(rowWs)}
                        >
                          <Copy size={14} />
                          <span>{cloningId === rowWs.id ? '…' : 'Clone'}</span>
                        </button>
                      </div>
                    )}

                    <a
                      href={worksheetPrintPdfUrl(rowWs.id, true)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ts09-shelf-btn"
                      data-testid={`wl-shelf-reprint-${rowWs.id}`}
                    >
                      <Printer size={14} />
                      <span>Reprint Key</span>
                    </a>

                    <button
                      type="button"
                      className="ts09-shelf-btn"
                      data-testid={`wl-shelf-assign-${rowWs.id}`}
                      disabled={!connected || delivering === `${rowWs.id}:assign_today`}
                      onClick={() => void onDeliver(item, 'assign_today')}
                    >
                      <Check size={14} />
                      <span>
                        {delivering === `${rowWs.id}:assign_today` ? 'Assigning…' : 'Assign'}
                      </span>
                    </button>

                    <button
                      type="button"
                      className="ts09-shelf-btn"
                      data-testid={`wl-shelf-view-${rowWs.id}`}
                      onClick={() => onViewPdf(item)}
                    >
                      <Eye size={14} />
                      <span>View PDF</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
