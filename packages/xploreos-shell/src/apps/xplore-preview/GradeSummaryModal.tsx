import React, { useEffect, useRef } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import type { WorksheetFieldSpec } from '@xploreos/shared';
import { Sparkles, X } from 'lucide-react';
import type { WorksheetPracticeResult } from '../../utils/api';
import { uiSfx } from '../../utils/sound-fx';
import type { ScaffoldCardData } from './types';

export const PreviewScaffoldCard: React.FC<{
  scaffoldCard: ScaffoldCardData;
  onDismiss: () => void;
}> = ({ scaffoldCard, onDismiss }) => (
  <div className="xpv-scaffold-card" data-testid="preview-scaffold-card">
    <div className="xpv-scaffold-header">
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        <Sparkles size={14} color="#F59E0B" />
        {scaffoldCard.title}
      </span>
      <button
        type="button"
        className="xpv-btn is-icon"
        style={{ minHeight: 24, minWidth: 24, padding: 2 }}
        aria-label="Close helper"
        onClick={onDismiss}
      >
        <X size={13} />
      </button>
    </div>
    <div style={{ fontSize: 13, lineHeight: 1.4 }}>{scaffoldCard.caption}</div>

    {scaffoldCard.kind === 'ten_frame' && (
      <div className="xpv-tenframe-row">
        {(() => {
          const first = scaffoldCard.firstCount ?? 8;
          const second = scaffoldCard.secondCount ?? 7;
          const bridge = Math.min(second, Math.max(0, 10 - first));
          const leftover = Math.max(0, second - bridge);
          return (
            <>
              <div className="xpv-tenframe-grid" aria-label="First ten frame">
                {Array.from({ length: 10 }, (_, i) => (
                  <div key={i} className="xpv-tenframe-cell">
                    {i < first ? (
                      <span className="xpv-tenframe-dot first" />
                    ) : i < first + bridge ? (
                      <span className="xpv-tenframe-dot bridge" />
                    ) : null}
                  </div>
                ))}
              </div>
              <div className="xpv-tenframe-grid" aria-label="Second ten frame">
                {Array.from({ length: 10 }, (_, i) => (
                  <div key={i} className="xpv-tenframe-cell">
                    {i < leftover ? <span className="xpv-tenframe-dot leftover" /> : null}
                  </div>
                ))}
              </div>
            </>
          );
        })()}
      </div>
    )}

    {scaffoldCard.kind === 'number_line' && scaffoldCard.hops && (
      <svg
        width="100%"
        height="62"
        viewBox="0 0 420 62"
        style={{ background: '#FAF7F0', borderRadius: 8, border: '1px solid rgba(24,24,27,0.16)' }}
        aria-label="Number line bridge helper"
      >
        <line x1="24" y1="44" x2="396" y2="44" stroke="#334155" strokeWidth="2" />
        <circle cx="48" cy="44" r="4" fill="#0284C7" />
        <text x="48" y="57" textAnchor="middle" fontSize="11" fontWeight="700" fill="#18181B">
          {scaffoldCard.start ?? 0}
        </text>
        {scaffoldCard.hops.map((hop, idx) => {
          const x0 = idx === 0 ? 48 : 220;
          const x1 = idx === 0 ? (scaffoldCard.hops!.length > 1 ? 220 : 350) : 350;
          const mx = (x0 + x1) / 2;
          return (
            <g key={idx}>
              <path
                d={`M ${x0} 42 Q ${mx} 8 ${x1} 42`}
                fill="none"
                stroke={idx === 0 ? '#0284C7' : '#F59E0B'}
                strokeWidth="2"
                strokeDasharray="4 3"
              />
              <text x={mx} y="16" textAnchor="middle" fontSize="11" fontWeight="700" fill="#0F172A">
                {hop.label}
              </text>
              <circle cx={x1} cy="44" r="4" fill="#10B981" />
            </g>
          );
        })}
        <text x="350" y="57" textAnchor="middle" fontSize="11" fontWeight="700" fill="#047857">
          ?
        </text>
      </svg>
    )}
  </div>
);

const PageThumbnail: React.FC<{
  pdfDoc: PDFDocumentProxy;
  pageIndex: number;
  active: boolean;
  filledCount: number;
  totalCount: number;
  onSelect: (pageIdx: number) => void;
}> = React.memo(({ pdfDoc, pageIndex, active, filledCount, totalCount, onSelect }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    return () => {
      const canvas = canvasRef.current;
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let task: RenderTask | null = null;
    void (async () => {
      let page: Awaited<ReturnType<PDFDocumentProxy['getPage']>> | null = null;
      try {
        page = await pdfDoc.getPage(pageIndex + 1);
        if (cancelled) return;
        const canvas = canvasRef.current;
        if (!canvas) return;
        const baseVp = page.getViewport({ scale: 1 });
        const scale = 100 / Math.max(1, baseVp.width);
        const vp = page.getViewport({ scale });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(vp.width * dpr);
        canvas.height = Math.floor(vp.height * dpr);
        canvas.style.width = `${Math.round(vp.width)}px`;
        canvas.style.height = `${Math.round(vp.height)}px`;
        task = page.render({
          canvas,
          viewport: vp,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
          background: '#FAF7F0',
        });
        await task.promise;
      } catch {
        // Ignore cancelled thumbnail renders
      } finally {
        try {
          page?.cleanup();
        } catch {}
      }
    })();
    return () => {
      cancelled = true;
      try {
        task?.cancel();
      } catch {
        // ignore
      }
    };
  }, [pdfDoc, pageIndex]);

  const allDone = totalCount > 0 && filledCount >= totalCount;

  return (
    <button
      type="button"
      data-testid={`preview-thumb-page-${pageIndex + 1}`}
      className={`xpv-thumb-item ${active ? 'is-active' : ''}`}
      onClick={() => {
        uiSfx.clickThunk();
        onSelect(pageIndex);
      }}
    >
      <div className="xpv-thumb-frame">
        <canvas ref={canvasRef} />
      </div>
      <div className="xpv-thumb-meta">
        <span>Page {pageIndex + 1}</span>
        {totalCount > 0 && (
          <span className={`xpv-thumb-pip ${allDone ? 'is-done' : ''}`}>
            {filledCount}/{totalCount} filled
          </span>
        )}
      </div>
    </button>
  );
});
PageThumbnail.displayName = 'PageThumbnail';

export interface PageThumbnailRailProps {
  pdfDoc: PDFDocumentProxy;
  pageCount: number;
  currentPage: number;
  allFields: WorksheetFieldSpec[];
  values: Record<string, string>;
  onSelectPage: (pageIdx: number) => void;
}

export const PageThumbnailRail: React.FC<PageThumbnailRailProps> = ({
  pdfDoc,
  pageCount,
  currentPage,
  allFields,
  values,
  onSelectPage,
}) => {
  return (
    <aside className="xpv-thumb-rail" aria-label="Page Thumbnails" data-testid="preview-thumbnail-rail">
      {Array.from({ length: pageCount }, (_, pIdx) => {
        const pFields = allFields.filter((f) => f.page === pIdx);
        const pFilled = pFields.filter((f) => (values[f.id] ?? '').trim().length > 0).length;
        return (
          <PageThumbnail
            key={pIdx}
            pdfDoc={pdfDoc}
            pageIndex={pIdx}
            active={currentPage === pIdx}
            filledCount={pFilled}
            totalCount={pFields.length}
            onSelect={onSelectPage}
          />
        );
      })}
    </aside>
  );
};

export interface GradeSummaryModalProps {
  toastMsg: string | null;
  practiceScorecard: WorksheetPracticeResult | null;
  onCloseScorecard: () => void;
  onOpenEducationCenter?: (opts?: { focusPractice?: boolean; refresh?: boolean }) => void;
}

export const GradeSummaryModal: React.FC<GradeSummaryModalProps> = ({
  toastMsg,
  practiceScorecard,
  onCloseScorecard,
  onOpenEducationCenter,
}) => {
  return (
    <>
      {toastMsg && (
        <div className="xpv-toast" role="status" data-testid="preview-toast">
          <Sparkles size={14} />
          <span>{toastMsg}</span>
        </div>
      )}

      {practiceScorecard && (
        <div
          className="xpv-scorecard-backdrop"
          data-testid="preview-practice-scorecard"
          role="dialog"
          aria-modal="true"
          aria-label="Practice Complete Scorecard"
        >
          <div className="xpv-scorecard-modal">
            <button
              type="button"
              className="xpv-scorecard-close"
              aria-label="Close scorecard"
              onClick={() => {
                uiSfx.clickThunk();
                onCloseScorecard();
              }}
            >
              <X size={15} />
            </button>

            <div className="xpv-scorecard-badge">
              <Sparkles size={22} />
            </div>

            <h3 className="xpv-scorecard-heading" data-testid="preview-scorecard-score">
              {practiceScorecard.correctCount}/{practiceScorecard.totalCount} Correct!
            </h3>
            <div className="xpv-scorecard-pct">{practiceScorecard.scorePct}% Score</div>

            <div
              className={`xpv-scorecard-reward ${practiceScorecard.bonusCoinsGranted > 0 ? 'has-coins' : ''}`}
              data-testid="preview-scorecard-coins"
            >
              {practiceScorecard.bonusCoinsGranted > 0
                ? `+${practiceScorecard.bonusCoinsGranted} Bonus Coins added to Piggy Bank!`
                : `Great practice! (${practiceScorecard.practiceQuota.dailyBonusMaxCount}/${practiceScorecard.practiceQuota.dailyBonusMaxCount} daily bonus already earned today)`}
            </div>

            <div className="xpv-scorecard-actions">
              <button
                type="button"
                data-testid="preview-scorecard-make-another"
                className="xpv-btn is-practice-finish"
                onClick={() => {
                  uiSfx.clickThunk();
                  onCloseScorecard();
                  onOpenEducationCenter?.({ focusPractice: true, refresh: true });
                }}
              >
                <Sparkles size={14} />
                <span>Make Another Practice</span>
              </button>
              <button
                type="button"
                data-testid="preview-scorecard-back-edu"
                className="xpv-btn"
                onClick={() => {
                  uiSfx.clickThunk();
                  onCloseScorecard();
                  onOpenEducationCenter?.({ focusPractice: false, refresh: true });
                }}
              >
                <span>Back to Education Center</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
