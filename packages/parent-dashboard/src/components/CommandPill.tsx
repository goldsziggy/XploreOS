import React, { useMemo, useRef, useState } from 'react';
import type { GatewayTileId, WorksheetAdminDetail } from '@xploreos/shared';
import { ArrowRight, Check, Mic, Search, Sparkles, X, Zap } from 'lucide-react';
import { publishEducationCenterState } from '../api';
import {
  formatVisualModelLabel,
  getJumpSuggestions,
  parseGatewayCommand,
  type CommandContext,
  type CurriculumCommandResult,
  type EducationCurationCommandResult,
  type ParsedCommandAction,
  type WorksheetFollowupCommandResult,
  type WorksheetGenerateCommandResult,
} from '../utils/command-parser';
import {
  applyCurriculumProposal,
  cancelCurriculumProposal,
  proposeCurriculumMcp,
  publishCurriculumPlan,
  setStagedProposal,
} from '../utils/curriculum-api';
import {
  formatChallengeTierMeta,
  runWorksheetFollowupCommand,
  runWorksheetGenerateCommand,
} from '../utils/worksheets-api';
import { McpActionPreviewCard, useStagedMcpProposal } from './McpActionPreviewCard';

interface CommandPillProps {
  inputRef: React.RefObject<HTMLInputElement>;
  context: CommandContext;
  connected: boolean;
  onApplyAction: (action: ParsedCommandAction) => Promise<void>;
  onNavigate: (tileId: GatewayTileId, tab?: string, openGrokbotAuth?: boolean) => void;
  onOpenWorksheetBlueprint?: (detail: WorksheetAdminDetail, childName?: string) => void;
  onFastTrackWorksheet?: (detail: WorksheetAdminDetail, childName?: string) => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results?: ArrayLike<ArrayLike<{ transcript?: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

type SpeechCtor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  const ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return typeof ctor === 'function' ? (ctor as SpeechCtor) : null;
}

export const CommandPill: React.FC<CommandPillProps> = ({
  inputRef,
  context,
  connected,
  onApplyAction,
  onNavigate,
  onOpenWorksheetBlueprint,
  onFastTrackWorksheet,
}) => {
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [applying, setApplying] = useState(false);
  const [listening, setListening] = useState(false);
  const [stageError, setStageError] = useState<string | null>(null);
  const [proposalBusy, setProposalBusy] = useState(false);
  const [proposalError, setProposalError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const staged = useStagedMcpProposal();

  const speechSupported = useMemo(() => getSpeechRecognitionCtor() !== null, []);
  const parsed = useMemo(() => parseGatewayCommand(query, context), [query, context]);
  const suggestions = useMemo(
    () =>
      parsed?.kind === 'mutation' ||
      parsed?.kind === 'curriculum' ||
      parsed?.kind === 'education_curation' ||
      parsed?.kind === 'worksheet_followup' ||
      parsed?.kind === 'worksheet_generate'
        ? []
        : getJumpSuggestions(query),
    [parsed, query]
  );

  const reset = () => {
    setQuery('');
    setFocused(false);
    setStageError(null);
    inputRef.current?.blur();
  };

  const stageCurriculum = async (cmd: CurriculumCommandResult) => {
    const profileId = cmd.profileId ?? context.activeChildId;
    if (!profileId) {
      setStageError('Select an explorer profile first.');
      return;
    }
    setApplying(true);
    setStageError(null);
    try {
      const res = await proposeCurriculumMcp({
        profileId,
        commandText: cmd.commandText,
        toolName: cmd.toolName,
        args: cmd.args,
      });
      if (!res.proposal) throw new Error('Grokbot could not stage that change');
      setProposalError(null);
      setStagedProposal(res.proposal, 'command');
      reset();
    } catch (err) {
      setStageError(err instanceof Error ? err.message : 'Could not stage MCP preview');
    } finally {
      setApplying(false);
    }
  };

  const stageEducationCuration = async (cmd: EducationCurationCommandResult) => {
    const profileId = cmd.profileId ?? context.activeChildId;
    if (!profileId) {
      setStageError('Select an explorer profile first.');
      return;
    }
    setApplying(true);
    setStageError(null);
    try {
      const res = await proposeCurriculumMcp({
        profileId,
        commandText: cmd.commandText,
        toolName: cmd.toolName,
        args: { commandText: cmd.commandText },
      });
      if (!res.proposal) throw new Error('Compass could not stage that curation diff');
      setProposalError(null);
      setStagedProposal(res.proposal, 'command');
      reset();
    } catch (err) {
      setStageError(err instanceof Error ? err.message : 'Could not stage MCP curation diff');
    } finally {
      setApplying(false);
    }
  };

  const handleApplyProposal = async () => {
    const proposal = staged.proposal;
    if (!proposal) return;
    setProposalBusy(true);
    setProposalError(null);
    try {
      const res = await applyCurriculumProposal(proposal.proposalId);
      publishCurriculumPlan(proposal.profileId, res.plan);
      publishEducationCenterState(proposal.profileId, null);
      setStagedProposal(null);
    } catch (err) {
      setProposalError(err instanceof Error ? err.message : 'Could not apply changes');
    } finally {
      setProposalBusy(false);
    }
  };

  const handleCancelProposal = async () => {
    const proposal = staged.proposal;
    if (!proposal) return;
    setProposalBusy(true);
    try {
      await cancelCurriculumProposal(proposal.proposalId);
    } catch {
      // Proposal may already be expired server-side; clear locally regardless.
    } finally {
      setProposalBusy(false);
      setProposalError(null);
      setStagedProposal(null);
    }
  };

  const runWorksheetFollowup = async (cmd: WorksheetFollowupCommandResult) => {
    const profileId = cmd.profileId ?? context.activeChildId;
    if (!profileId) {
      setStageError('Select an explorer profile first.');
      return;
    }
    setApplying(true);
    setStageError(null);
    try {
      const detail = await runWorksheetFollowupCommand({
        profileId,
        mode: cmd.mode,
        parentNote: cmd.parentNote,
        commandText: cmd.commandText,
      });
      if (onFastTrackWorksheet) {
        onFastTrackWorksheet(detail, cmd.childName);
      } else if (onOpenWorksheetBlueprint) {
        onOpenWorksheetBlueprint(detail, cmd.childName);
      } else {
        onNavigate('today-school', 'worksheet_lab');
      }
      reset();
    } catch (err) {
      setStageError(err instanceof Error ? err.message : 'Could not generate worksheet blueprint');
    } finally {
      setApplying(false);
    }
  };

  const runWorksheetGenerate = async (cmd: WorksheetGenerateCommandResult) => {
    const childId = cmd.childId ?? context.activeChildId;
    if (!childId) {
      setStageError('Select an explorer profile first.');
      return;
    }
    setApplying(true);
    setStageError(null);
    try {
      const detail = await runWorksheetGenerateCommand({
        childId,
        prompt: cmd.prompt,
        length: cmd.length,
        visualModel: cmd.visualModel,
      });
      if (onFastTrackWorksheet) {
        onFastTrackWorksheet(detail, cmd.childName);
      } else if (onOpenWorksheetBlueprint) {
        onOpenWorksheetBlueprint(detail, cmd.childName);
      } else {
        onNavigate('today-school', 'worksheet_lab');
      }
      reset();
    } catch (err) {
      setStageError(err instanceof Error ? err.message : 'Could not compile worksheet preview');
    } finally {
      setApplying(false);
    }
  };

  const handleApply = async () => {
    if (!parsed) return;
    if (parsed.kind === 'navigate') {
      onNavigate(parsed.tileId, parsed.tab, parsed.openGrokbotAuth);
      reset();
      return;
    }
    if (parsed.kind === 'curriculum') {
      await stageCurriculum(parsed);
      return;
    }
    if (parsed.kind === 'education_curation') {
      await stageEducationCuration(parsed);
      return;
    }
    if (parsed.kind === 'worksheet_followup') {
      await runWorksheetFollowup(parsed);
      return;
    }
    if (parsed.kind === 'worksheet_generate') {
      await runWorksheetGenerate(parsed);
      return;
    }
    setApplying(true);
    try {
      await onApplyAction(parsed.action);
      reset();
    } finally {
      setApplying(false);
    }
  };

  const handleMicToggle = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    try {
      const rec = new Ctor();
      rec.lang = 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setQuery(transcript);
          setFocused(true);
          inputRef.current?.focus();
        }
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const showOverlay = focused && query.trim().length > 0 && (parsed !== null || suggestions.length > 0);
  const stagedChildName = staged.proposal
    ? context.children.find((c) => c.id === staged.proposal?.profileId)?.displayName ??
      context.activeChildName
    : undefined;

  return (
    <div className="gw-command-dock" aria-label="Command and quick jump bar">
      <div className="gw-command-inner">
        {staged.proposal && !showOverlay && (
          <McpActionPreviewCard
            variant="dock"
            proposal={staged.proposal}
            childName={stagedChildName}
            busy={proposalBusy}
            error={proposalError}
            connected={connected}
            onApply={() => void handleApplyProposal()}
            onCancel={() => void handleCancelProposal()}
          />
        )}

        {showOverlay && parsed?.kind === 'worksheet_generate' && (
          <div
            className="gw-diff-card"
            data-testid="command-worksheet-generate-card"
            role="region"
            aria-live="polite"
          >
            <div className="gw-diff-head">
              <span className="gw-diff-title">{parsed.title}</span>
              <span className="pill-badge pill-emerald">
                <Zap size={11} /> Fast-Track · {parsed.length}Q · {formatVisualModelLabel(parsed.visualModel)}
              </span>
            </div>
            <div className="gw-suggestion-sub cur-command-sub">{parsed.subtitle}</div>
            <code className="cur-mcp-call cur-command-call">
              <span className="cur-mcp-plus">+</span> mcp: {parsed.mcpPreview}
            </code>
            {stageError && (
              <div className="alert-banner alert-crimson cur-command-error" role="alert">
                <span>{stageError}</span>
              </div>
            )}
            <div className="gw-diff-actions">
              <button type="button" className="btn btn-ghost btn-xs" onClick={reset} disabled={applying}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-emerald btn-xs"
                data-testid="command-fast-track-worksheet-btn"
                disabled={!connected || applying}
                onMouseDown={(ev) => ev.preventDefault()}
                onClick={() => void handleApply()}
              >
                <Zap size={13} />
                {applying ? 'Compiling Preview…' : 'Fast-Track to Lab'}
              </button>
            </div>
          </div>
        )}
        {showOverlay && parsed?.kind === 'worksheet_followup' && (() => {
          const tier = formatChallengeTierMeta(parsed.mode);
          return (
            <div className="gw-diff-card" data-testid="command-worksheet-card" role="region" aria-live="polite">
              <div className="gw-diff-head">
                <span className="gw-diff-title">{parsed.title}</span>
                <span className={`pill-badge pill-${tier.tone}`}>
                  <Sparkles size={11} /> {tier.badge}
                </span>
              </div>
              <div className="gw-suggestion-sub cur-command-sub">{parsed.subtitle}</div>
              <code className="cur-mcp-call cur-command-call">
                <span className="cur-mcp-plus">+</span> mcp: {parsed.mcpPreview}
              </code>
              {stageError && (
                <div className="alert-banner alert-crimson cur-command-error" role="alert">
                  <span>{stageError}</span>
                </div>
              )}
              <div className="gw-diff-actions">
                <button type="button" className="btn btn-ghost btn-xs" onClick={reset} disabled={applying}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-emerald btn-xs"
                  data-testid="command-generate-worksheet-btn"
                  disabled={!connected || applying}
                  onMouseDown={(ev) => ev.preventDefault()}
                  onClick={() => void handleApply()}
                >
                  <Sparkles size={13} />
                  {applying ? 'Generating Blueprint…' : 'Generate Blueprint'}
                </button>
              </div>
            </div>
          );
        })()}
        {showOverlay && parsed?.kind === 'education_curation' && (
          <div
            className="gw-diff-card"
            data-testid="command-education-curation-card"
            role="region"
            aria-live="polite"
          >
            <div className="gw-diff-head">
              <span className="gw-diff-title">{parsed.title}</span>
              <span className="pill-badge pill-emerald">
                <Sparkles size={11} /> Compass MCP
              </span>
            </div>
            <div className="gw-suggestion-sub cur-command-sub">{parsed.subtitle}</div>
            <code className="cur-mcp-call cur-command-call">
              <span className="cur-mcp-plus">+</span> mcp: {parsed.mcpPreview}
            </code>
            {stageError && (
              <div className="alert-banner alert-crimson cur-command-error" role="alert">
                <span>{stageError}</span>
              </div>
            )}
            <div className="gw-diff-actions">
              <button type="button" className="btn btn-ghost btn-xs" onClick={reset} disabled={applying}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-emerald btn-xs"
                data-testid="command-stage-curation-btn"
                disabled={!connected || applying}
                onMouseDown={(ev) => ev.preventDefault()}
                onClick={() => void handleApply()}
              >
                <Sparkles size={13} />
                {applying ? 'Staging Diff…' : 'Preview MCP Diff'}
              </button>
            </div>
          </div>
        )}
        {showOverlay && parsed?.kind === 'curriculum' && (
          <div className="gw-diff-card" data-testid="command-mcp-card" role="region" aria-live="polite">
            <div className="gw-diff-head">
              <span className="gw-diff-title">{parsed.title}</span>
              <span className="pill-badge pill-slate">
                <Sparkles size={11} /> MCP
              </span>
            </div>
            <div className="gw-suggestion-sub cur-command-sub">{parsed.subtitle}</div>
            <code className="cur-mcp-call cur-command-call">
              <span className="cur-mcp-plus">+</span> mcp: {parsed.mcpPreview}
            </code>
            {stageError && (
              <div className="alert-banner alert-crimson cur-command-error" role="alert">
                <span>{stageError}</span>
              </div>
            )}
            <div className="gw-diff-actions">
              <button type="button" className="btn btn-ghost btn-xs" onClick={reset} disabled={applying}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-emerald btn-xs"
                data-testid="command-stage-mcp-btn"
                disabled={!connected || applying}
                onMouseDown={(ev) => ev.preventDefault()}
                onClick={() => void handleApply()}
              >
                <Sparkles size={13} />
                {applying ? 'Staging…' : 'Preview Changes'}
              </button>
            </div>
          </div>
        )}
        {showOverlay && parsed?.kind === 'mutation' && (
          <div className="gw-diff-card" data-testid="command-diff-card" role="region" aria-live="polite">
            <div className="gw-diff-head">
              <span className="gw-diff-title">{parsed.title}</span>
              <span className="pill-badge pill-slate">
                <Sparkles size={11} /> Review Diff
              </span>
            </div>

            <div className="gw-diff-row">
              <span className="gw-diff-field">{parsed.diff.field}:</span>
              <span className="gw-diff-before">{parsed.diff.before}</span>
              <ArrowRight size={13} className="muted-icon" />
              <span className="gw-diff-after">{parsed.diff.after}</span>
            </div>

            <div className="gw-diff-actions">
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={reset}
                disabled={applying}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-emerald btn-xs"
                data-testid="command-apply-btn"
                disabled={!connected || applying}
                onClick={() => void handleApply()}
              >
                <Check size={13} />
                {applying ? 'Applying…' : 'Apply'}
              </button>
            </div>
          </div>
        )}

        {showOverlay && parsed?.kind === 'navigate' && (
          <div className="gw-suggestions-card" data-testid="command-nav-card">
            <button
              type="button"
              className="gw-suggestion-item"
              onClick={() => void handleApply()}
            >
              <div>
                <div className="gw-suggestion-label">{parsed.title}</div>
                <div className="gw-suggestion-sub">{parsed.subtitle}</div>
              </div>
              <ArrowRight size={15} className="muted-icon" />
            </button>
          </div>
        )}

        {showOverlay && parsed === null && suggestions.length > 0 && (
          <div className="gw-suggestions-card" data-testid="command-suggestions">
            {suggestions.map((item) => (
              <button
                key={item.id}
                type="button"
                className="gw-suggestion-item"
                onMouseDown={(ev) => ev.preventDefault()}
                onClick={() => {
                  onNavigate(item.tileId, item.tab, item.openGrokbotAuth);
                  reset();
                }}
              >
                <div>
                  <div className="gw-suggestion-label">{item.label}</div>
                  <div className="gw-suggestion-sub">{item.subtitle}</div>
                </div>
                <ArrowRight size={14} className="muted-icon" />
              </button>
            ))}
          </div>
        )}

        <form
          className="gw-command-bar"
          data-mcp-callout="gateway-command-pill"
          onSubmit={(ev) => {
            ev.preventDefault();
            if (parsed) {
              void handleApply();
              return;
            }
            if (suggestions[0]) {
              onNavigate(
                suggestions[0].tileId,
                suggestions[0].tab,
                suggestions[0].openGrokbotAuth
              );
              reset();
            }
          }}
        >
          <Search size={16} className="muted-icon" />
          <input
            ref={inputRef}
            id="gw-command-input"
            name="gatewayCommand"
            type="text"
            className="gw-command-input"
            data-testid="command-pill-input"
            aria-label="Ask or command XploreOS"
            placeholder="Ask or command XploreOS..."
            value={query}
            onFocus={() => setFocused(true)}
            onBlur={() => {
              window.setTimeout(() => setFocused(false), 160);
            }}
            onChange={(ev) => {
              setQuery(ev.target.value);
              setFocused(true);
            }}
            onKeyDown={(ev) => {
              if (ev.key === 'Escape') {
                reset();
              }
            }}
          />

          {query && (
            <button
              type="button"
              className="gw-command-action-btn"
              aria-label="Clear command"
              onClick={() => setQuery('')}
            >
              <X size={16} />
            </button>
          )}

          {speechSupported && (
            <button
              type="button"
              className={`gw-command-action-btn ${listening ? 'listening' : ''}`}
              aria-label={listening ? 'Stop voice command' : 'Voice command'}
              title="Voice command"
              onClick={handleMicToggle}
            >
              <Mic size={16} />
            </button>
          )}

          <span className="gw-kbd" aria-hidden="true">
            ⌘K
          </span>
        </form>
      </div>
    </div>
  );
};
