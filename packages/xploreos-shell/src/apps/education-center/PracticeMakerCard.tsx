import React from 'react';
import type { AllowedSkillChip, SubjectCompassCuration, VisualTheme } from '@xploreos/shared';
import { Compass, FileText, Gamepad2, Loader2, Mic, Sparkles, Star, Wrench, X, Zap } from 'lucide-react';
import { XploreLogo } from '../../components/XploreLogo';
import { uiSfx } from '../../utils/sound-fx';
import { QUICK_TWIST_THEMES, type PracticeFormatOption } from './types';

export interface PracticeMakerCardProps {
  practiceSectionRef: React.RefObject<HTMLElement>;
  twistInputRef: React.RefObject<HTMLInputElement>;
  visualTheme: VisualTheme;
  aiDisplayName: string;
  aiLive: boolean;
  practiceAllowed: boolean;
  skillChips: AllowedSkillChip[];
  selectedSkillSlug: string;
  onSelectSkill: (slug: string) => void;
  hasMissedSkills: boolean;
  funTwist: string;
  onChangeFunTwist: (val: string) => void;
  onToggleTwistPreset: (prompt: string) => void;
  isListening: boolean;
  localTalking: boolean;
  talkStartedAtRef: React.MutableRefObject<number>;
  onStartTwistVoice: () => void;
  onStopTwistVoice: () => void;
  formatChoice: PracticeFormatOption;
  onSelectFormat: (fmt: PracticeFormatOption) => void;
  selectedCuration: SubjectCompassCuration | null;
  generating: boolean;
  ctaLabel: string;
  onGeneratePractice: () => void;
}

export const PracticeMakerCard: React.FC<PracticeMakerCardProps> = ({
  practiceSectionRef,
  twistInputRef,
  visualTheme,
  aiDisplayName,
  aiLive,
  practiceAllowed,
  skillChips,
  selectedSkillSlug,
  onSelectSkill,
  hasMissedSkills,
  funTwist,
  onChangeFunTwist,
  onToggleTwistPreset,
  isListening,
  localTalking,
  talkStartedAtRef,
  onStartTwistVoice,
  onStopTwistVoice,
  formatChoice,
  onSelectFormat,
  selectedCuration,
  generating,
  ctaLabel,
  onGeneratePractice,
}) => {
  return (
    <section
      ref={practiceSectionRef}
      className="edu-deck"
      data-testid="edu-practice-builder"
      aria-label={`Practice with ${aiDisplayName}`}
    >
      <div className="edu-deck-header">
        <div className="edu-deck-title-group">
          <XploreLogo variant="compass" visualTheme={visualTheme} size={18} alt="" />
          <h2 className="edu-deck-title">Practice With {aiDisplayName}</h2>
          <span className="edu-deck-subtitle">(Build Your Own Practice)</span>
        </div>
        {!aiLive && (
          <span className="edu-offline-pill" data-testid="edu-offline-practice-pill">
            <Wrench size={12} />
            Local Practice Maker (Offline)
          </span>
        )}
      </div>

      {!practiceAllowed ? (
        <p className="edu-practice-disabled-note" data-testid="edu-practice-disabled-note">
          Self-practice for this subject is currently turned off by your parent.
        </p>
      ) : (
        <>
          {/* 1. PICK A SKILL */}
          <div className="edu-step">
            <div className="edu-step-label">1. Pick a Skill</div>
            <div className="edu-chip-row" role="radiogroup" aria-label="Pick a Skill">
              {skillChips.map((chip) => {
                const active = selectedSkillSlug === chip.slug;
                return (
                  <button
                    key={chip.slug}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    data-testid={`edu-skill-chip-${chip.slug}`}
                    className={`edu-chip ${active ? 'is-active' : ''}`}
                    onMouseEnter={() => uiSfx.hoverPop()}
                    onClick={() => {
                      uiSfx.clickThunk();
                      onSelectSkill(chip.slug);
                    }}
                  >
                    <span>{chip.label}</span>
                    {active && <Star size={13} fill="currentColor" className="edu-grade-star" />}
                  </button>
                );
              })}

              {hasMissedSkills && (
                <button
                  type="button"
                  role="radio"
                  aria-checked={selectedSkillSlug === 'tricky_misses'}
                  data-testid="edu-skill-chip-tricky_misses"
                  className={`edu-chip is-tricky ${selectedSkillSlug === 'tricky_misses' ? 'is-active' : ''}`}
                  onMouseEnter={() => uiSfx.hoverPop()}
                  onClick={() => {
                    uiSfx.clickThunk();
                    onSelectSkill('tricky_misses');
                  }}
                >
                  <Zap size={13} fill="currentColor" />
                  <span>Tricky Ones I Missed</span>
                </button>
              )}
            </div>
          </div>

          {/* 2. ADD A FUN TWIST */}
          <div className="edu-step">
            <div className="edu-step-label">2. Add a Fun Twist</div>
            <div className="edu-twist-controls">
              {QUICK_TWIST_THEMES.map((preset) => {
                const isSelected = funTwist.trim().toLowerCase() === preset.prompt.toLowerCase();
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`edu-twist-preset-${preset.id}`}
                    className={`edu-chip ${isSelected ? 'is-active' : ''}`}
                    onMouseEnter={() => uiSfx.hoverPop()}
                    onClick={() => {
                      uiSfx.clickThunk();
                      onToggleTwistPreset(preset.prompt);
                    }}
                  >
                    <span>{preset.label}</span>
                    {preset.emoji && <span aria-hidden="true">{preset.emoji}</span>}
                  </button>
                );
              })}

              <div className="edu-twist-input-wrap">
                <input
                  ref={twistInputRef}
                  type="text"
                  data-testid="edu-twist-input"
                  className="edu-twist-input"
                  maxLength={120}
                  value={funTwist}
                  placeholder="Or type a twist (e.g. Space dinos sharing snacks)..."
                  aria-label="Fun twist theme"
                  onChange={(e) => onChangeFunTwist(e.target.value)}
                />
                {funTwist && (
                  <button
                    type="button"
                    className="edu-twist-clear"
                    aria-label="Clear twist"
                    onClick={() => {
                      uiSfx.clickThunk();
                      onChangeFunTwist('');
                    }}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              <button
                type="button"
                data-testid="edu-speak-twist-btn"
                className={`edu-speak-btn ${isListening ? 'is-listening' : ''}`}
                title="Hold Right Cmd or hold this button to speak a fun twist"
                onPointerDown={(e) => {
                  e.preventDefault();
                  if (localTalking) {
                    onStopTwistVoice();
                  } else {
                    onStartTwistVoice();
                  }
                }}
                onPointerUp={() => {
                  if (localTalking && Date.now() - talkStartedAtRef.current > 260) {
                    onStopTwistVoice();
                  }
                }}
                onPointerCancel={() => {
                  if (localTalking) onStopTwistVoice();
                }}
              >
                <Mic size={14} />
                <span>
                  {isListening
                    ? 'Listening… Speak Twist'
                    : funTwist.trim()
                      ? `Right Cmd: ${funTwist.trim().slice(0, 26)}${funTwist.trim().length > 26 ? '…' : ''}`
                      : 'Hold Right Cmd: Speak Twist'}
                </span>
                {isListening && (
                  <span className="edu-wave-bars" aria-hidden="true">
                    <span className="edu-wave-bar" />
                    <span className="edu-wave-bar" />
                    <span className="edu-wave-bar" />
                    <span className="edu-wave-bar" />
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* 3. FORMAT */}
          <div className="edu-step">
            <div className="edu-step-label">3. Format</div>
            <div className="edu-chip-row" role="radiogroup" aria-label="Practice Format">
              <button
                type="button"
                role="radio"
                aria-checked={formatChoice === '5pdf'}
                data-testid="edu-format-5pdf"
                className={`edu-chip ${formatChoice === '5pdf' ? 'is-active' : ''}`}
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={() => {
                  uiSfx.clickThunk();
                  onSelectFormat('5pdf');
                }}
              >
                <FileText size={14} />
                <span>5-Q Worksheet PDF</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={formatChoice === '10pdf'}
                data-testid="edu-format-10pdf"
                className={`edu-chip ${formatChoice === '10pdf' ? 'is-active' : ''}`}
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={() => {
                  uiSfx.clickThunk();
                  onSelectFormat('10pdf');
                }}
              >
                <FileText size={14} />
                <span>10-Q PDF</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={formatChoice === 'drill'}
                data-testid="edu-format-drill"
                className={`edu-chip ${formatChoice === 'drill' ? 'is-active' : ''}`}
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={() => {
                  uiSfx.clickThunk();
                  onSelectFormat('drill');
                }}
              >
                <Gamepad2 size={14} />
                <span>Interactive Drill</span>
              </button>
            </div>
          </div>

          {/* PRIMARY PRACTICE CTA */}
          <div className="edu-practice-footer">
            {selectedCuration && selectedCuration.quickRules.length > 0 && (
              <span className="edu-practice-rules-note">
                <Sparkles size={13} color="var(--edu-accent)" />
                <span>
                  {selectedCuration.rigorTier === 'honors' ? 'Honors Focus' : 'Core Focus'} ·{' '}
                  {selectedCuration.quickRules.length} parent guide{' '}
                  {selectedCuration.quickRules.length === 1 ? 'rule' : 'rules'} active
                </span>
              </span>
            )}

            <button
              type="button"
              data-testid="edu-generate-practice-btn"
              data-mcp-callout="edu-generate-practice"
              className="edu-generate-btn"
              disabled={generating}
              onMouseEnter={() => uiSfx.hoverPop()}
              onClick={onGeneratePractice}
            >
              {generating ? (
                <Loader2 size={16} className="edu-spinner" />
              ) : !aiLive ? (
                <Wrench size={16} />
              ) : (
                <Compass size={16} />
              )}
              <span>{ctaLabel}</span>
            </button>
          </div>
        </>
      )}
    </section>
  );
};
