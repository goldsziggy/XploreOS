import React, { useEffect, useMemo, useState } from 'react';
import {
  COMPASS_QUICK_RULES_META,
  COMPASS_QUICK_RULE_IDS,
  EDUCATION_GRADE_LABELS,
  EDUCATION_SUBJECT_META,
  type CompassQuickRuleId,
  type CompassSamplePreviewResult,
  type EducationGradeBand,
  type EducationSubjectSlug,
  type SubjectCompassCuration,
} from '@xploreos/shared';
import { Check, ChevronDown, Compass, FlaskConical, Save, Sparkles } from 'lucide-react';
import { previewCompassSample, updateAdminSubjectCuration } from '../api';
import type { ToastSender } from './PiggyBankCard';

export interface ScopedWorksheetTarget {
  gradeBand: EducationGradeBand;
  subject: EducationSubjectSlug;
  quickRules: CompassQuickRuleId[];
  compassInstructions: string;
}

export interface SubjectCompassRulesEditorProps {
  childId: string;
  childName: string;
  curation: SubjectCompassCuration;
  connected: boolean;
  onUpdated: (next: SubjectCompassCuration) => void;
  onGenerateSheet: (target: ScopedWorksheetTarget) => void;
  onToast: ToastSender;
}

export const SubjectCompassRulesEditor: React.FC<SubjectCompassRulesEditorProps> = ({
  childId,
  childName,
  curation,
  connected,
  onUpdated,
  onGenerateSheet,
  onToast,
}) => {
  const [enabled, setEnabled] = useState(curation.enabled);
  const [allowKidPractice, setAllowKidPractice] = useState(curation.allowKidPractice);
  const [quickRules, setQuickRules] = useState<CompassQuickRuleId[]>(curation.quickRules);
  const [instructions, setInstructions] = useState(curation.compassInstructions);
  const [saving, setSaving] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [samplePreview, setSamplePreview] = useState<CompassSamplePreviewResult | null>(null);

  useEffect(() => {
    setEnabled(curation.enabled);
    setAllowKidPractice(curation.allowKidPractice);
    setQuickRules(curation.quickRules);
    setInstructions(curation.compassInstructions);
    setSamplePreview(null);
  }, [
    curation.gradeBand,
    curation.subject,
    curation.enabled,
    curation.allowKidPractice,
    curation.compassInstructions,
    curation.updatedAt,
  ]);

  const gradeLabel = EDUCATION_GRADE_LABELS[curation.gradeBand] ?? `Grade ${curation.gradeBand}`;
  const subjectMeta = EDUCATION_SUBJECT_META[curation.subject];

  // Prioritize subject-matched quick rules first while keeping all 9 quick rules accessible
  const orderedRuleIds = useMemo(() => {
    const primary: CompassQuickRuleId[] = [];
    const secondary: CompassQuickRuleId[] = [];
    for (const id of COMPASS_QUICK_RULE_IDS) {
      const meta = COMPASS_QUICK_RULES_META[id];
      if (meta.subjects.includes(curation.subject)) {
        primary.push(id);
      } else {
        secondary.push(id);
      }
    }
    return [...primary, ...secondary];
  }, [curation.subject]);

  const persistPatch = async (patch: {
    enabled?: boolean;
    allowKidPractice?: boolean;
    quickRules?: CompassQuickRuleId[];
    compassInstructions?: string;
  }, successMsg?: string) => {
    if (!childId) return;
    setSaving(true);
    try {
      const res = await updateAdminSubjectCuration(
        childId,
        curation.gradeBand,
        curation.subject,
        patch
      );
      onUpdated(res.curation);
      if (successMsg) {
        onToast('success', successMsg);
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not save Compass rules');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = async () => {
    const next = !enabled;
    setEnabled(next);
    await persistPatch(
      { enabled: next },
      `${gradeLabel} · ${subjectMeta.label} ${next ? 'enabled' : 'turned off'} for ${childName}.`
    );
  };

  const handleToggleKidPractice = async () => {
    const next = !allowKidPractice;
    setAllowKidPractice(next);
    await persistPatch(
      { allowKidPractice: next },
      `Kid Self-Practice ${next ? 'allowed' : 'paused'} for ${gradeLabel} ${subjectMeta.label}.`
    );
  };

  const handleToggleQuickRule = (ruleId: CompassQuickRuleId) => {
    setQuickRules((prev) =>
      prev.includes(ruleId) ? prev.filter((id) => id !== ruleId) : [...prev, ruleId]
    );
  };

  const handleSaveRules = async () => {
    await persistPatch(
      {
        enabled,
        allowKidPractice,
        quickRules,
        compassInstructions: instructions.trim(),
      },
      `Saved ${gradeLabel} · ${subjectMeta.label} Compass rules (${quickRules.length} active).`
    );
  };

  const handlePreviewSample = async () => {
    if (!childId) return;
    setPreviewBusy(true);
    try {
      const preview = await previewCompassSample(childId, {
        gradeBand: curation.gradeBand,
        subject: curation.subject,
        quickRules,
        compassInstructions: instructions.trim(),
      });
      setSamplePreview(preview);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not preview Compass sample');
    } finally {
      setPreviewBusy(false);
    }
  };

  return (
    <section
      className="edu-rules-drawer"
      data-testid="subject-compass-rules-editor"
      aria-label={`${gradeLabel} ${subjectMeta.label} Compass Instructions`}
    >
      <div className="edu-rules-drawer-head">
        <div className="edu-rules-drawer-title">
          <ChevronDown size={16} />
          <span>
            {gradeLabel} · {subjectMeta.label} — Compass Instructions
          </span>
        </div>
        <span className="edu-rules-count-pill">
          {quickRules.length} {quickRules.length === 1 ? 'Rule' : 'Rules'}
        </span>
      </div>

      {/* Subject Enabled & Allow Kid Self-Practice Toggles */}
      <div className="edu-rules-toggles">
        <div className="ts09-toggle-row edu-toggle-row">
          <div className="edu-toggle-copy">
            <span className="ts09-toggle-label">Subject Enabled</span>
            <span className="edu-toggle-sub">Visible on {childName}&apos;s Education Center</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label={`Enable ${gradeLabel} ${subjectMeta.label}`}
            className={`ts09-switch ${enabled ? 'is-on' : ''}`}
            data-testid="subject-enabled-toggle"
            disabled={!connected || saving}
            onClick={() => void handleToggleEnabled()}
          >
            <span className="ts09-switch-thumb" />
          </button>
        </div>

        <div className="ts09-toggle-row edu-toggle-row">
          <div className="edu-toggle-copy">
            <span className="ts09-toggle-label">Allow Kid Self-Practice</span>
            <span className="edu-toggle-sub">
              Let {childName} generate practice sheets with Compass
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={allowKidPractice}
            aria-label={`Allow Kid Self-Practice for ${gradeLabel} ${subjectMeta.label}`}
            className={`ts09-switch ${allowKidPractice ? 'is-on' : ''}`}
            data-testid="allow-kid-practice-toggle"
            disabled={!connected || saving}
            onClick={() => void handleToggleKidPractice()}
          >
            <span className="ts09-switch-thumb" />
          </button>
        </div>
      </div>

      {/* 1-Tap Pedagogical Quick-Rule Chips (Mock 35 Left) */}
      <div className="edu-quick-rules-block">
        <span className="ts09-kicker">PEDAGOGICAL QUICK RULES</span>
        <div className="edu-quick-rules-wrap">
          {orderedRuleIds.map((ruleId) => {
            const meta = COMPASS_QUICK_RULES_META[ruleId];
            const isSelected = quickRules.includes(ruleId);
            const isSubjectMatch = meta.subjects.includes(curation.subject);
            return (
              <button
                key={ruleId}
                type="button"
                aria-pressed={isSelected}
                className={`edu-quick-rule-chip ${isSelected ? 'is-active' : ''} ${
                  isSubjectMatch ? 'is-recommended' : ''
                }`}
                data-testid={`quick-rule-${ruleId}`}
                title={meta.directive}
                onClick={() => handleToggleQuickRule(ruleId)}
              >
                {isSelected && <Check size={13} strokeWidth={2.8} />}
                <span>{meta.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Custom Note to Compass */}
      <div className="edu-note-block">
        <div className="edu-note-head">
          <label htmlFor="edu-compass-note-input" className="ts09-kicker">
            CUSTOM NOTE TO COMPASS
          </label>
          <span className="ts09-mono-muted">{instructions.length}/600</span>
        </div>
        <textarea
          id="edu-compass-note-input"
          className="edu-compass-textarea"
          data-testid="compass-instructions-input"
          rows={3}
          maxLength={600}
          value={instructions}
          placeholder="Use Math-U-See integer bars. Focus on bridging-10 sums and train or dino stories."
          onChange={(ev) => setInstructions(ev.target.value)}
        />
        <button
          type="button"
          className="ts09-tactile-btn ts09-btn-surface edu-save-rules-btn"
          data-testid="save-subject-rules-btn"
          disabled={!connected || saving}
          onClick={() => void handleSaveRules()}
        >
          <Save size={15} />
          <span>{saving ? 'Saving Rules…' : 'Save Compass Rules'}</span>
        </button>
      </div>

      {/* Live Sample Preview Result Card */}
      {samplePreview && (
        <div
          className="edu-sample-preview-card"
          data-testid="compass-sample-preview-result"
          role="region"
          aria-live="polite"
        >
          <div className="edu-sample-preview-head">
            <span className="edu-sample-preview-kicker">
              <Sparkles size={13} /> COMPASS SAMPLE PREVIEW
            </span>
            <span className="edu-sample-mode-pill">
              {samplePreview.mode === 'live' ? 'Live AI' : 'Deterministic Preview'}
            </span>
          </div>
          <p className="edu-sample-prompt">{samplePreview.promptText}</p>
          {samplePreview.visualModelLabel && (
            <div className="edu-sample-visual">Visual: {samplePreview.visualModelLabel}</div>
          )}
          {samplePreview.socraticHintRung1 && (
            <div className="edu-sample-hint">
              <strong>Rung-1 Socratic Hint:</strong> {samplePreview.socraticHintRung1}
            </div>
          )}
          {samplePreview.appliedRulesSummary.length > 0 && (
            <div className="edu-sample-applied-rules">
              {samplePreview.appliedRulesSummary.map((rule) => (
                <span key={rule} className="edu-sample-rule-tag">
                  ✓ {rule}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Bottom Action Pair (Mock 35 Left: Preview Sample | Generate Sheet) */}
      <div className="edu-rules-footer-pair">
        <button
          type="button"
          className="ts09-tactile-btn ts09-btn-surface"
          data-testid="preview-sample-btn"
          disabled={!connected || previewBusy}
          onClick={() => void handlePreviewSample()}
        >
          <FlaskConical size={16} />
          <span>{previewBusy ? 'Previewing…' : 'Preview Sample'}</span>
        </button>

        <button
          type="button"
          className="ts09-tactile-btn ts09-btn-emerald"
          data-testid="generate-scoped-sheet-btn"
          onClick={() =>
            onGenerateSheet({
              gradeBand: curation.gradeBand,
              subject: curation.subject,
              quickRules,
              compassInstructions: instructions.trim(),
            })
          }
        >
          <Compass size={16} />
          <span>Generate Sheet</span>
        </button>
      </div>
    </section>
  );
};
