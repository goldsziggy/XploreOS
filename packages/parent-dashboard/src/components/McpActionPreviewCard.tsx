import React, { useSyncExternalStore } from 'react';
import type { ScheduleMutationDiff } from '@xploreos/shared';
import { ArrowRight, Check, Mic, X, Zap } from 'lucide-react';
import {
  getStagedProposal,
  normalizeMcpCall,
  subscribeStagedProposal,
  WEEKDAY_LABELS,
  WEEKDAY_ORDER,
  type StagedProposalState,
} from '../utils/curriculum-api';

/** Subscribe to the globally staged `ScheduleMutationDiff` (PDF import, Auto-Balance, CommandPill). */
export function useStagedMcpProposal(): StagedProposalState {
  return useSyncExternalStore(subscribeStagedProposal, getStagedProposal, getStagedProposal);
}

interface McpActionPreviewCardProps {
  proposal: ScheduleMutationDiff;
  childName?: string;
  busy?: boolean;
  error?: string | null;
  connected?: boolean;
  variant?: 'dock' | 'inline';
  onApply: () => void;
  onCancel: () => void;
}

function formatAffectedWeeks(rawWeeks: number[]): string {
  const sorted = Array.from(new Set(rawWeeks.filter((w) => Number.isFinite(w)))).sort((a, b) => a - b);
  if (sorted.length === 0) return '';
  if (sorted.length === 1) return `Week ${sorted[0]}`;
  const ranges: string[] = [];
  let start = sorted[0];
  let end = sorted[0];
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i] === end + 1) {
      end = sorted[i];
    } else {
      ranges.push(start === end ? `${start}` : `${start}–${end}`);
      start = sorted[i];
      end = sorted[i];
    }
  }
  ranges.push(start === end ? `${start}` : `${start}–${end}`);
  if (sorted.length <= 6) return `Weeks ${ranges.join(', ')}`;
  if (ranges.length <= 3) return `${sorted.length} weeks (${ranges.join(', ')})`;
  return `${sorted.length} weeks affected`;
}

export const McpActionPreviewCard: React.FC<McpActionPreviewCardProps> = ({
  proposal,
  childName,
  busy = false,
  error,
  connected = true,
  variant = 'inline',
  onApply,
  onCancel,
}) => {
  const before = proposal.weekdayLoadBefore;
  const after = proposal.weekdayLoadAfter;
  const beforeTotal = WEEKDAY_ORDER.reduce((sum, d) => sum + (before?.[d] ?? 0), 0);
  const afterTotal = WEEKDAY_ORDER.reduce((sum, d) => sum + (after?.[d] ?? 0), 0);
  const loadChanged = WEEKDAY_ORDER.some((d) => (before?.[d] ?? 0) !== (after?.[d] ?? 0));
  const pending = proposal.status === 'pending';
  const weeks = proposal.affectedWeeks ?? [];
  const courses = proposal.coursesAffected ?? [];
  const target = childName?.trim() || 'your explorer';
  const rawDiffLines = proposal.details?.diffLines;
  const diffLines = Array.isArray(rawDiffLines)
    ? rawDiffLines.map((line) => String(line)).filter(Boolean)
    : [];
  const isEducationCuration =
    proposal.actionKind === 'education_curation' || diffLines.length > 0;
  const triggeredQuote =
    typeof proposal.details?.commandText === 'string' && proposal.details.commandText.trim()
      ? proposal.details.commandText.trim()
      : proposal.summary;

  if (isEducationCuration) {
    return (
      <section
        className={`cur-mcp-card edu-mcp-diff-sheet ${variant === 'dock' ? 'is-dock' : ''}`}
        data-testid="mcp-diff-card"
        role="region"
        aria-live="polite"
        aria-label="Compass MCP action preview"
      >
        <div className="edu-mcp-handle" aria-hidden="true" />
        <div className="cur-mcp-head edu-mcp-head">
          <span className="cur-mcp-kicker">
            <img
              src="/assets/branding/xploreos-compass-ring.svg"
              alt=""
              width={16}
              height={16}
              aria-hidden="true"
              className="cur-mcp-compass-icon"
            />
            <span aria-hidden="true">🧭</span>
            COMPASS MCP ACTION PREVIEW
          </span>
          <span className="edu-mcp-live-dot" aria-label="Ready to apply" />
        </div>

        <div className="edu-mcp-trigger-quote" data-testid="mcp-diff-quote">
          <Mic size={14} className="edu-mcp-trigger-icon" />
          <span>Triggered by: &ldquo;{triggeredQuote}&rdquo;</span>
        </div>

        <div className="edu-mcp-diff-block" data-testid="mcp-diff-lines">
          {diffLines.length > 0 ? (
            diffLines.map((line, idx) => (
              <div key={`${line}-${idx}`} className="edu-mcp-diff-line">
                {line}
              </div>
            ))
          ) : (
            <div className="edu-mcp-diff-line">[+] {proposal.summary}</div>
          )}
        </div>

        {error && (
          <div className="alert-banner alert-crimson" role="alert">
            <span>{error}</span>
          </div>
        )}

        <div className="cur-mcp-actions edu-mcp-actions-pair">
          <button
            type="button"
            className="ts09-tactile-btn ts09-btn-emerald edu-mcp-apply-btn"
            data-testid="mcp-apply-changes-btn"
            disabled={!pending || busy || !connected}
            onClick={onApply}
          >
            <Check size={15} />
            <span>{busy ? 'Applying…' : 'Apply Changes'}</span>
          </button>
          <button
            type="button"
            className="ts09-tactile-btn ts09-btn-surface edu-mcp-cancel-btn"
            data-testid="mcp-cancel-btn"
            disabled={busy}
            onClick={onCancel}
          >
            <X size={15} />
            <span>Cancel</span>
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      className={`cur-mcp-card ${variant === 'dock' ? 'is-dock' : ''}`}
      data-testid="mcp-action-preview-card"
      role="region"
      aria-live="polite"
      aria-label="Compass MCP action preview"
    >
      <div className="cur-mcp-head">
        <span className="cur-mcp-kicker">
          <img
            src="/assets/branding/xploreos-compass-ring.svg"
            alt=""
            width={16}
            height={16}
            aria-hidden="true"
            className="cur-mcp-compass-icon"
          />
          <span aria-hidden="true">🧭</span>
          COMPASS MCP ACTION PREVIEW
        </span>
        <span className={`pill-badge ${pending ? 'pill-amber' : 'pill-slate'}`}>
          {pending ? 'Staged · Not Applied' : proposal.status}
        </span>
      </div>

      <p className="cur-mcp-summary">{proposal.summary}</p>

      {proposal.mcpCalls.length > 0 && (
        <div className="cur-mcp-calls">
          {proposal.mcpCalls.map((call, idx) => (
            <code key={`${call}-${idx}`} className="cur-mcp-call">
              <span className="cur-mcp-plus">+</span> mcp: {normalizeMcpCall(call)}
            </code>
          ))}
        </div>
      )}

      {(weeks.length > 0 || courses.length > 0) && (
        <div className="cur-mcp-meta">
          {weeks.length > 0 && (
            <span className="pill-badge pill-amber">{formatAffectedWeeks(weeks)}</span>
          )}
          {courses.length > 0 && (
            <span className="pill-badge pill-slate">
              {courses.length} course{courses.length === 1 ? '' : 's'}
            </span>
          )}
        </div>
      )}

      <div className="cur-mcp-load" aria-label="Weekday task load before and after">
        <div className="cur-mcp-load-head">
          <span>Weekday load</span>
          <span className="cur-mono">
            {beforeTotal} <ArrowRight size={11} /> {afterTotal} tasks
          </span>
        </div>
        <div className="cur-mcp-load-grid">
          {WEEKDAY_ORDER.map((day) => {
            const b = before?.[day] ?? 0;
            const a = after?.[day] ?? 0;
            const changed = a !== b;
            return (
              <div key={day} className={`cur-mcp-day ${changed ? 'changed' : ''}`}>
                <span className="cur-mcp-day-label">{WEEKDAY_LABELS[day]}</span>
                <span className="cur-mcp-day-values">
                  {changed && <span className="cur-mcp-before">{b}</span>}
                  <span className="cur-mcp-after">{a}</span>
                </span>
              </div>
            );
          })}
        </div>
        {!loadChanged && <div className="cur-mcp-note">Daily load unchanged</div>}
      </div>

      <div className="cur-mcp-ready">
        <Zap size={13} />
        <span>Ready to push to {target}’s XploreOS desktop</span>
      </div>

      {error && (
        <div className="alert-banner alert-crimson" role="alert">
          <span>{error}</span>
        </div>
      )}

      <div className="cur-mcp-actions">
        <button
          type="button"
          className="btn btn-emerald cur-mcp-apply"
          data-testid="mcp-apply-changes-btn"
          disabled={!pending || busy || !connected}
          onClick={onApply}
        >
          <Check size={14} />
          {busy ? 'Applying…' : 'Apply Changes'}
        </button>
        <button
          type="button"
          className="btn btn-secondary cur-mcp-cancel"
          data-testid="mcp-cancel-btn"
          disabled={busy}
          onClick={onCancel}
        >
          <X size={14} />
          Cancel
        </button>
      </div>
    </section>
  );
};
