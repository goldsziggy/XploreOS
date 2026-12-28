import React from 'react';
import type { EducationAssignedItem, WorksheetDocument } from '@xploreos/shared';
import { CheckCircle2, ClipboardList, FileText, Loader2, Play, Sparkles } from 'lucide-react';
import { resolveLoopbackUrl } from '../../utils/api';
import { uiSfx } from '../../utils/sound-fx';

const WorksheetThumbArt: React.FC = () => (
  <svg width="44" height="52" viewBox="0 0 44 52" fill="none" aria-hidden="true">
    <rect x="2" y="2" width="40" height="48" rx="4" fill="#FAF7F0" stroke="#CBD5E1" strokeWidth="1.5" />
    <rect x="7" y="8" width="22" height="4" rx="2" fill="#334155" />
    <rect x="7" y="16" width="14" height="5" rx="1.5" fill="#E0F2FE" stroke="#38BDF8" strokeWidth="1" />
    <rect x="24" y="16" width="12" height="5" rx="1.5" fill="#FEF3C7" stroke="#F59E0B" strokeWidth="1" />
    <rect x="7" y="26" width="30" height="3" rx="1.5" fill="#94A3B8" />
    <rect x="7" y="33" width="18" height="5" rx="1.5" fill="#DCFCE7" stroke="#10B981" strokeWidth="1" />
    <rect x="7" y="42" width="26" height="3" rx="1.5" fill="#CBD5E1" />
  </svg>
);

const InteractiveAppThumbArt: React.FC = () => (
  <svg width="48" height="48" viewBox="0 0 48 48" fill="none" aria-hidden="true">
    <circle cx="13" cy="13" r="5" fill="#38BDF8" />
    <rect x="21" y="8" width="9" height="9" rx="2" fill="#10B981" />
    <path d="M38 8L43 17H33L38 8Z" fill="#F59E0B" />
    <rect x="8" y="21" width="9" height="9" rx="2" fill="#F43F5E" />
    <path d="M25.5 21L30 25.5L25.5 30L21 25.5L25.5 21Z" fill="#A855F7" />
    <circle cx="38" cy="25.5" r="4.5" fill="#06B6D4" />
    <path d="M13 33L18 42H8L13 33Z" fill="#22C55E" />
    <rect x="21" y="34" width="9" height="8" rx="2" fill="#F97316" />
    <circle cx="38" cy="38" r="4.5" fill="#6366F1" />
  </svg>
);

function formatKidShelfTitle(raw: string): string {
  const clean = String(raw ?? '').trim();
  if (!clean) return 'Practice Worksheet';
  const colonIdx = clean.indexOf(':');
  if (colonIdx > 0 && colonIdx <= 28) {
    const prefix = clean.slice(0, colonIdx).replace(/\b[a-z]/g, (c) => c.toUpperCase());
    return `${prefix}${clean.slice(colonIdx)}`;
  }
  return clean;
}

function formatKidShelfSub(ws: WorksheetDocument): string {
  const skill = (ws.skillTag ?? '').replace(/[_-]+/g, ' ').trim();
  if (skill && !/^im-|oer/i.test(skill)) {
    const titled = skill.replace(/\b[a-z]/g, (c) => c.toUpperCase());
    return `${titled} · Fillable Practice`;
  }
  const attr = (ws.oerAttribution ?? '').trim();
  if (attr && !/OER Spine|CC BY/i.test(attr)) {
    return attr;
  }
  return 'Fillable Practice Sheet';
}

export interface SchoolworkShelfProps {
  loading: boolean;
  subjectKidLabel: string;
  aiDisplayName: string;
  practiceAllowed: boolean;
  assignedItems: EducationAssignedItem[];
  shelfItems: WorksheetDocument[];
  failedThumbs: Record<string, boolean>;
  onMarkThumbFailed: (id: string) => void;
  onOpenWorksheet: (worksheet: WorksheetDocument) => void;
  onOpenWorksheetById: (worksheetId: string, title?: string) => void;
  onLaunchApp: (launchTarget: string, title?: string, enrollmentId?: string) => void;
}

export const SchoolworkShelf: React.FC<SchoolworkShelfProps> = ({
  loading,
  subjectKidLabel,
  aiDisplayName,
  practiceAllowed,
  assignedItems,
  shelfItems,
  failedThumbs,
  onMarkThumbFailed,
  onOpenWorksheet,
  onOpenWorksheetById,
  onLaunchApp,
}) => {
  return (
    <section className="edu-deck" aria-label="Assigned Schoolwork">
      <div className="edu-deck-header">
        <div className="edu-deck-title-group">
          <ClipboardList size={16} color="var(--edu-accent)" />
          <h2 className="edu-deck-title">Assigned To Me</h2>
          <span className="edu-deck-subtitle">(Official Schoolwork)</span>
        </div>
        {loading && (
          <span className="edu-offline-pill">
            <Loader2 size={12} className="edu-spinner" />
            Syncing…
          </span>
        )}
      </div>

      <div className="edu-assigned-grid" data-testid="edu-assigned-list">
        {assignedItems.length === 0 ? (
          <div className="edu-empty-assigned">
            <CheckCircle2 size={20} color="var(--edu-ok)" style={{ flexShrink: 0 }} />
            <div>
              <strong>All caught up in {subjectKidLabel}!</strong>
              <div style={{ fontSize: 12.5, opacity: 0.8 }}>
                {practiceAllowed
                  ? `Try a sheet from the Practice Shelf or build your own practice with ${aiDisplayName} below.`
                  : 'Great job finishing your official schoolwork.'}
              </div>
            </div>
          </div>
        ) : (
          assignedItems.map((item) => {
            const isWorksheet = item.kind === 'worksheet';
            const isDone = item.status === 'done' || item.status === 'approved' || item.status === 'submitted';
            const isInProgress = item.status === 'in_progress';
            const coins = item.rewardCoins || 15;
            const subtitle =
              item.subtitle ||
              (isWorksheet
                ? item.itemCount
                  ? `Fillable PDF · ${item.itemCount} Problems`
                  : 'Fillable PDF Worksheet'
                : 'Interactive App · 1 Activity');

            return (
              <article
                key={item.id}
                className="edu-assign-card"
                data-testid={`edu-assigned-card-${item.id}`}
              >
                <div className="edu-assign-top">
                  <div className="edu-assign-copy">
                    <div className="edu-assign-title">{item.title}</div>
                    <div className="edu-assign-meta">{subtitle}</div>
                    {isDone && (
                      <span className="edu-assign-status">
                        <CheckCircle2 size={11} />
                        {item.status === 'submitted' ? 'Turned In' : 'Done'}
                      </span>
                    )}
                    {isInProgress && (
                      <span className="edu-assign-status is-progress">In Progress</span>
                    )}
                  </div>
                  <div className={`edu-assign-thumb ${isWorksheet ? '' : 'is-app'}`}>
                    {item.previewPageUrl && !failedThumbs[item.id] ? (
                      <img
                        src={resolveLoopbackUrl(item.previewPageUrl)}
                        alt=""
                        loading="lazy"
                        onError={() => onMarkThumbFailed(item.id)}
                      />
                    ) : isWorksheet ? (
                      <WorksheetThumbArt />
                    ) : (
                      <InteractiveAppThumbArt />
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  className="edu-assign-cta"
                  data-testid={`edu-assigned-cta-${item.id}`}
                  onMouseEnter={() => uiSfx.hoverPop()}
                  onClick={() => {
                    uiSfx.clickThunk();
                    if (isWorksheet) {
                      onOpenWorksheetById(item.worksheetId || item.id, item.title);
                    } else {
                      onLaunchApp(item.launchTarget || item.id, item.title, item.enrollmentId);
                    }
                  }}
                >
                  {isWorksheet ? <FileText size={14} /> : <Play size={14} fill="currentColor" />}
                  <span>{isWorksheet ? 'Open in Preview' : 'Launch'}</span>
                  {!isDone && coins > 0 && (
                    <>
                      <span>·</span>
                      <span className="edu-coin-text">+{coins} Coins</span>
                    </>
                  )}
                  {isDone && <span>· Review ✓</span>}
                </button>
              </article>
            );
          })
        )}
      </div>

      {/* Subject Practice Shelf (pinned by parent or seeded OER starter sheets, deduplicated by title) */}
      {shelfItems.length > 0 && (
        <div className="edu-shelf-block">
          <div className="edu-shelf-heading">
            <Sparkles size={13} color="var(--edu-accent)" />
            <span>Subject Practice Shelf</span>
          </div>
          <div className="edu-shelf-grid" data-testid="edu-shelf-list">
            {Array.from(
              new Map(
                shelfItems.map((ws) => [formatKidShelfTitle(ws.title).toLowerCase(), ws])
              ).values()
            ).map((ws) => (
              <div key={ws.id} className="edu-shelf-card" data-testid={`edu-shelf-card-${ws.id}`}>
                <div className="edu-shelf-info">
                  <span className="edu-shelf-title">{formatKidShelfTitle(ws.title)}</span>
                  <span className="edu-shelf-sub">{formatKidShelfSub(ws)}</span>
                </div>
                <button
                  type="button"
                  className="edu-shelf-btn"
                  data-testid={`edu-shelf-open-${ws.id}`}
                  onMouseEnter={() => uiSfx.hoverPop()}
                  onClick={() => {
                    uiSfx.clickThunk();
                    onOpenWorksheet(ws);
                  }}
                >
                  <FileText size={13} />
                  <span>Open in Preview</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
