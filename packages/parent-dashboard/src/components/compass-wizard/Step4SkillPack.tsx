import React from 'react';
import {
  COMPASS_DEFAULT_ALIAS,
  type BotProvisionMode,
  type SkillPackManifest,
  type SkillPackModuleSpec,
} from '@xploreos/shared';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  FileCode2,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';

export interface Step4SkillPackProps {
  skillManifest: SkillPackManifest;
  skillPackLoading: boolean;
  provisionMode: BotProvisionMode;
  createBotName: string;
  selectedExistingBotId: string;
  selectedExistingBotName: string;
  aliasAsCompass: boolean;
  backupOriginal: boolean;
  enabledModules: string[];
  enabledSet: Set<string>;
  expandedModules: Record<string, boolean>;
  familyRules: string[];
  newRuleText: string;
  connected: boolean;
  provisionBusy: boolean;
  onToggleModule: (moduleId: string) => void;
  onToggleExpandModule: (moduleId: string) => void;
  onChangeNewRuleText: (value: string) => void;
  onAddFamilyRule: (ev?: React.FormEvent) => void;
  onRemoveFamilyRule: (index: number) => void;
  onBack: () => void;
  onInjectSkillPack: () => void;
}

export const Step4SkillPack: React.FC<Step4SkillPackProps> = ({
  skillManifest,
  skillPackLoading,
  provisionMode,
  createBotName,
  selectedExistingBotId,
  selectedExistingBotName,
  aliasAsCompass,
  backupOriginal,
  enabledModules,
  enabledSet,
  expandedModules,
  familyRules,
  newRuleText,
  connected,
  provisionBusy,
  onToggleModule,
  onToggleExpandModule,
  onChangeNewRuleText,
  onAddFamilyRule,
  onRemoveFamilyRule,
  onBack,
  onInjectSkillPack,
}) => (
  <div className="stack-col" data-testid="wizard-step-4">
    <div className="sub-panel-header">
      <div>
        <div className="sub-panel-title">
          <Layers size={15} /> {skillManifest.id} v{skillManifest.version} ({enabledModules.length}/
          {skillManifest.modules.length} modules)
        </div>
        <div className="gw-wizard-check-sub">
          Target:{' '}
          <strong>
            {provisionMode === 'create'
              ? `Create "${createBotName.trim() || COMPASS_DEFAULT_ALIAS}"`
              : `Reuse "${selectedExistingBotName || selectedExistingBotId}"${
                  aliasAsCompass ? ' (Aliased as Compass)' : ''
                }`}
          </strong>
          {provisionMode === 'reuse' && backupOriginal ? ' · Original config backed up' : ''}
        </div>
      </div>
      {skillPackLoading && (
        <span className="pill-badge pill-slate">
          <RefreshCw size={11} className="spin" /> Loading…
        </span>
      )}
    </div>

    {/* 6-Module Curated Checklist */}
    <div className="spm-module-grid" data-testid="wizard-skill-modules">
      {skillManifest.modules.map((mod: SkillPackModuleSpec) => {
        const isLocked = Boolean(mod.locked || mod.id === '00-core-identity-and-rails');
        const isChecked = isLocked || enabledSet.has(mod.id);
        const isExpanded = Boolean(expandedModules[mod.id]);
        return (
          <div
            key={mod.id}
            className={`spm-module-card ${isChecked ? 'is-enabled' : 'is-disabled'} ${
              isLocked ? 'is-locked' : ''
            }`}
            data-testid={`wizard-module-${mod.id}`}
          >
            <div className="spm-module-top">
              <label className="spm-module-check-label">
                <input
                  type="checkbox"
                  checked={isChecked}
                  disabled={isLocked}
                  aria-label={mod.title}
                  onChange={() => onToggleModule(mod.id)}
                />
                <div className="spm-module-title-wrap">
                  <span className="spm-module-title">{mod.title}</span>
                  <span className="mono-muted">{mod.filename}</span>
                </div>
              </label>

              <div className="spm-module-badges">
                <span
                  className={`pill-badge ${
                    mod.plane === 'mcp:parent_store' ? 'pill-amber' : 'pill-blue'
                  }`}
                >
                  {mod.plane}
                </span>
                {isLocked ? (
                  <span className="pill-badge pill-emerald">
                    <Lock size={11} /> Locked ON
                  </span>
                ) : (
                  <span className={`pill-badge ${isChecked ? 'pill-emerald' : 'pill-slate'}`}>
                    {isChecked ? 'ON' : 'OFF'}
                  </span>
                )}
              </div>
            </div>

            {mod.summary && <p className="spm-module-summary">{mod.summary}</p>}

            <div className="spm-module-foot">
              <button
                type="button"
                className="btn btn-ghost btn-xs spm-expand-btn"
                aria-expanded={isExpanded}
                onClick={() => onToggleExpandModule(mod.id)}
              >
                <FileCode2 size={12} />
                {isExpanded ? 'Hide Rules' : 'Inspect Markdown Rules'}
                {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </button>
            </div>

            {isExpanded && (
              <pre className="spm-markdown-drawer">
                {mod.markdown?.trim() || `# ${mod.title}\n\n${mod.summary}`}
              </pre>
            )}
          </div>
        );
      })}
    </div>

    {/* + Add Family Rule */}
    <div className="sub-panel">
      <div className="sub-panel-header">
        <span className="sub-panel-title">
          <Plus size={14} /> Custom Family Rules (Optional)
        </span>
      </div>
      <form className="spm-rule-form" onSubmit={onAddFamilyRule}>
        <input
          type="text"
          className="field-input"
          data-testid="wizard-family-rule-input"
          value={newRuleText}
          onChange={(e) => onChangeNewRuleText(e.target.value)}
          placeholder="e.g. Encourage sounding out words before hinting…"
          maxLength={220}
          aria-label="Add Family Rule"
        />
        <button
          type="submit"
          className="btn btn-secondary btn-sm gw-wizard-btn"
          data-testid="wizard-add-family-rule-btn"
          disabled={!newRuleText.trim()}
        >
          <Plus size={14} /> Add Family Rule
        </button>
      </form>

      {familyRules.length > 0 && (
        <div className="spm-rules-pills" data-testid="wizard-family-rules-list">
          {familyRules.map((rule, idx) => (
            <span key={`${rule}-${idx}`} className="spm-rule-pill">
              <span>{rule}</span>
              <button
                type="button"
                className="spm-rule-remove"
                aria-label={`Remove rule: ${rule}`}
                onClick={() => onRemoveFamilyRule(idx)}
              >
                <X size={13} />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>

    <div className="gw-wizard-footer">
      <button
        type="button"
        className="btn btn-ghost gw-wizard-btn"
        disabled={provisionBusy}
        onClick={onBack}
      >
        <ArrowLeft size={14} /> Back
      </button>
      <button
        type="button"
        className="btn btn-emerald gw-wizard-btn"
        data-testid="wizard-inject-skill-pack-btn"
        disabled={!connected || provisionBusy}
        onClick={onInjectSkillPack}
      >
        <Sparkles size={15} className={provisionBusy ? 'spin' : ''} />
        {provisionBusy
          ? 'Injecting Skill Pack & Connecting MCP…'
          : 'Inject Skill Pack & Connect MCP'}
      </button>
    </div>
  </div>
);
