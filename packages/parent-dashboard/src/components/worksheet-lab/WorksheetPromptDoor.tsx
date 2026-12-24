import React from 'react';
import type {
  WorksheetLengthChoice,
  WorksheetSmartSpark,
  WorksheetVisualScaffoldChoice,
} from '@xploreos/shared';
import { Mic, Zap } from 'lucide-react';
import { LENGTH_CHOICES, VISUAL_MODEL_CHIPS } from './constants';

export interface WorksheetPromptDoorProps {
  sparks: WorksheetSmartSpark[];
  selectedSparkId?: string;
  prompt: string;
  length: WorksheetLengthChoice;
  visualModel: WorksheetVisualScaffoldChoice;
  compiling: boolean;
  connected: boolean;
  speechSupported: boolean;
  listeningForPrompt: boolean;
  onSelectSpark: (spark: WorksheetSmartSpark) => void;
  onQuickFallbackSpark: (
    promptText: string,
    lengthChoice: WorksheetLengthChoice,
    model: WorksheetVisualScaffoldChoice
  ) => void;
  onPromptChange: (value: string) => void;
  onLengthChange: (value: WorksheetLengthChoice) => void;
  onVisualModelChange: (value: WorksheetVisualScaffoldChoice) => void;
  onToggleVoicePrompt: () => void;
  onSubmit: (ev: React.FormEvent) => void;
}

export const WorksheetPromptDoor: React.FC<WorksheetPromptDoorProps> = ({
  sparks,
  selectedSparkId,
  prompt,
  length,
  visualModel,
  compiling,
  connected,
  speechSupported,
  listeningForPrompt,
  onSelectSpark,
  onQuickFallbackSpark,
  onPromptChange,
  onLengthChange,
  onVisualModelChange,
  onToggleVoicePrompt,
  onSubmit,
}) => (
  <form
    className="ts09-generate-form"
    data-testid="wl-generate-form"
    onSubmit={onSubmit}
  >
    {/* Smart Sparks (1-Tap) */}
    <div className="ts09-form-block">
      <div className="ts09-field-heading">Smart Sparks (1-Tap)</div>
      <div className="ts09-sparks-wrap" data-testid="wl-smart-sparks">
        {sparks.length > 0 ? (
          sparks.map((spark) => (
            <button
              key={spark.id}
              type="button"
              className={`ts09-spark-pill ${selectedSparkId === spark.id ? 'is-active' : ''}`}
              data-testid={`wl-spark-${spark.id}`}
              onClick={() => onSelectSpark(spark)}
            >
              {spark.category === 'missed_items' && (
                <Zap size={12} className="ts09-spark-zap" />
              )}
              <span>
                {spark.category === 'missed_items'
                  ? spark.label.replace(/^⚡\s*/, '')
                  : spark.label}
              </span>
            </button>
          ))
        ) : (
          <>
            <button
              type="button"
              className="ts09-spark-pill"
              onClick={() =>
                onQuickFallbackSpark(
                  'Dinosaur bridging-ten addition word problems with ten-frames',
                  10,
                  'ten_frame'
                )
              }
            >
              <Zap size={12} className="ts09-spark-zap" />
              <span>Bridging-ten sums</span>
            </button>
            <button
              type="button"
              className="ts09-spark-pill"
              onClick={() =>
                onQuickFallbackSpark(
                  'Number line hopping practice with 2-digit addition',
                  10,
                  'number_line'
                )
              }
            >
              <span>Number line hops</span>
            </button>
            <button
              type="button"
              className="ts09-spark-pill"
              onClick={() =>
                onQuickFallbackSpark(
                  'Grade 1 phonics & spelling word bank fill-in practice',
                  10,
                  'word_bank'
                )
              }
            >
              <span>Phonics word bank</span>
            </button>
          </>
        )}
      </div>
    </div>

    {/* Describe what to generate */}
    <div className="ts09-form-block">
      <label htmlFor="wl-prompt-input" className="ts09-field-heading">
        Describe what to generate:
      </label>
      <div className="ts09-textarea-wrap">
        <textarea
          id="wl-prompt-input"
          className="ts09-prompt-textarea"
          data-testid="wl-prompt-textarea"
          rows={3}
          placeholder="Dinosaur word problems with ten-frames, no subtraction"
          value={prompt}
          onChange={(ev) => onPromptChange(ev.target.value)}
        />
        {speechSupported && (
          <button
            type="button"
            className={`ts09-textarea-mic-btn ${listeningForPrompt ? 'is-listening' : ''}`}
            data-testid="wl-prompt-mic-btn"
            aria-label={
              listeningForPrompt ? 'Stop voice dictation' : 'Dictate worksheet prompt'
            }
            onClick={onToggleVoicePrompt}
          >
            <Mic size={18} />
          </button>
        )}
      </div>
    </div>

    {/* Length Selector (5 | 10 | 15) */}
    <div className="ts09-form-block">
      <div className="ts09-field-heading">Length</div>
      <div className="ts09-pills-row" role="radiogroup" aria-label="Worksheet question count">
        {LENGTH_CHOICES.map((count) => (
          <button
            key={count}
            type="button"
            role="radio"
            aria-checked={length === count}
            className={`ts09-choice-pill ${length === count ? 'is-selected' : ''}`}
            data-testid={`wl-length-${count}`}
            onClick={() => onLengthChange(count)}
          >
            {count}
          </button>
        ))}
      </div>
    </div>

    {/* Visual Models Chips */}
    <div className="ts09-form-block">
      <div className="ts09-field-heading">Visual Models</div>
      <div className="ts09-pills-row" role="radiogroup" aria-label="Visual scaffold model">
        {VISUAL_MODEL_CHIPS.map((chip) => (
          <button
            key={chip.id}
            type="button"
            role="radio"
            aria-checked={visualModel === chip.id}
            className={`ts09-choice-pill ${visualModel === chip.id ? 'is-selected' : ''}`}
            data-testid={`wl-visual-${chip.id}`}
            onClick={() => onVisualModelChange(chip.id)}
          >
            {chip.label}
          </button>
        ))}
      </div>
    </div>

    {/* Primary Emerald Compile Preview Button */}
    <button
      type="submit"
      className="ts09-tactile-btn ts09-btn-emerald ts09-cta-lg"
      data-testid="wl-compile-preview-btn"
      data-mcp-callout="worksheet-lab-compile"
      disabled={!connected || compiling || !prompt.trim()}
    >
      <Zap size={17} />
      <span>{compiling ? 'Compiling Preview…' : 'Compile Preview'}</span>
    </button>
  </form>
);
