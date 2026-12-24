import React from 'react';
import type { BotProvisionMode, GrokbotRemoteAgent } from '@xploreos/shared';
import { AlertTriangle, ArrowLeft, ArrowRight, Bot, Plus, RefreshCw } from 'lucide-react';
import {
  AVATAR_COLOR_HEX,
  COMPASS_BOT_PRESET_NAMES,
  resolveAvatarColor,
  resolveAvatarShape,
} from './wizard-logic';

export interface Step3BotSelectProps {
  provisionMode: BotProvisionMode;
  createBotName: string;
  selectedExistingBotId: string;
  aliasAsCompass: boolean;
  backupOriginal: boolean;
  visibleBots: GrokbotRemoteAgent[];
  botsLoading: boolean;
  botsLoaded: boolean;
  botsError: string | null;
  connected: boolean;
  step3Ready: boolean;
  onSelectCreateMode: () => void;
  onChangeCreateBotName: (name: string) => void;
  onSelectExistingBot: (botId: string, botName: string) => void;
  onToggleAliasAsCompass: (checked: boolean) => void;
  onToggleBackupOriginal: (checked: boolean) => void;
  onRefreshBots: () => void;
  onBack: () => void;
  onContinue: () => void;
}

export const Step3BotSelect: React.FC<Step3BotSelectProps> = ({
  provisionMode,
  createBotName,
  selectedExistingBotId,
  aliasAsCompass,
  backupOriginal,
  visibleBots,
  botsLoading,
  botsLoaded,
  botsError,
  connected,
  step3Ready,
  onSelectCreateMode,
  onChangeCreateBotName,
  onSelectExistingBot,
  onToggleAliasAsCompass,
  onToggleBackupOriginal,
  onRefreshBots,
  onBack,
  onContinue,
}) => (
  <div className="stack-col" data-testid="wizard-step-3">
    {/* Option A: Primary boxed Create New "Compass" Bot */}
    <div
      className={`gw-wizard-create-box ${provisionMode === 'create' ? 'selected' : ''}`}
      data-testid="wizard-create-bot-box"
      onClick={onSelectCreateMode}
    >
      <div className="sub-panel-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <span className="gw-tile-icon accent-emerald" aria-hidden="true">
            <Plus size={16} />
          </span>
          <div>
            <div className="sub-panel-title">+ Create New &ldquo;Compass&rdquo; Bot</div>
            <div className="gw-wizard-check-sub">
              Recommended — creates a clean, dedicated kid-safe bot with zero personal connectors
            </div>
          </div>
        </div>
        <span className={`pill-badge ${provisionMode === 'create' ? 'pill-emerald' : 'pill-slate'}`}>
          {provisionMode === 'create' ? 'Selected ✓' : 'Choose'}
        </span>
      </div>

      <label className="field-label" onClick={(e) => e.stopPropagation()}>
        Bot Name
        <input
          type="text"
          className="field-input"
          data-testid="wizard-bot-name-input"
          value={createBotName}
          maxLength={64}
          placeholder="Compass"
          onFocus={onSelectCreateMode}
          onChange={(e) => onChangeCreateBotName(e.target.value)}
        />
      </label>

      <div className="gw-wizard-preset-chips" role="group" aria-label="Bot name presets">
        {COMPASS_BOT_PRESET_NAMES.map((preset) => {
          const isPicked =
            provisionMode === 'create' &&
            createBotName.trim().toLowerCase() === preset.toLowerCase();
          return (
            <button
              key={preset}
              type="button"
              className={`gw-wizard-preset-chip ${isPicked ? 'active' : ''}`}
              data-testid={`wizard-preset-${preset.toLowerCase()}`}
              onClick={(ev) => {
                ev.stopPropagation();
                onChangeCreateBotName(preset);
              }}
            >
              {preset}
            </button>
          );
        })}
      </div>
    </div>

    {/* Option B: Discovered Existing Bots */}
    <div className="sub-panel">
      <div className="sub-panel-header">
        <div>
          <div className="sub-panel-title">
            <Bot size={15} /> Or Reuse an Existing GrokBot ({visibleBots.length})
          </div>
          <div className="gw-wizard-check-sub">
            Pick a bot already on your account — we back up its config before injecting XploreOS
            rules
          </div>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm gw-wizard-btn"
          data-testid="wizard-refresh-bots-btn"
          disabled={!connected || botsLoading}
          onClick={onRefreshBots}
        >
          <RefreshCw size={14} className={botsLoading ? 'spin' : ''} />
          Refresh
        </button>
      </div>

      {botsError && (
        <div className="alert-banner alert-amber" role="alert">
          <AlertTriangle size={15} style={{ flexShrink: 0 }} />
          <span>{botsError}</span>
        </div>
      )}

      {botsLoading && !botsLoaded ? (
        <div className="empty-state">
          <RefreshCw size={15} className="spin" /> Discovering your GrokBots…
        </div>
      ) : visibleBots.length === 0 ? (
        <div className="empty-state" data-testid="wizard-zero-bots-card">
          No existing bots discovered on this account yet — the new{' '}
          <strong>{createBotName.trim() || 'Compass'}</strong> bot above will be created
          automatically on Step 4.
        </div>
      ) : (
        <>
          <div className="gw-wizard-bot-grid" data-testid="wizard-discovered-bots-list">
            {visibleBots.map((bot) => {
              const isSelected =
                provisionMode === 'reuse' && selectedExistingBotId === bot.agentId;
              const bgHex = AVATAR_COLOR_HEX[resolveAvatarColor(bot.avatarColor)];
              const shape = resolveAvatarShape(bot.avatarShape);
              return (
                <button
                  key={bot.agentId}
                  type="button"
                  className={`gw-wizard-bot-card ${isSelected ? 'selected' : ''}`}
                  data-testid={`wizard-discovered-bot-${bot.agentId}`}
                  onClick={() => onSelectExistingBot(bot.agentId, bot.name)}
                >
                  <div className="gw-wizard-bot-left">
                    <span
                      className="gw-wizard-bot-avatar"
                      style={{ backgroundColor: bgHex }}
                      title={shape}
                      aria-hidden="true"
                    >
                      <Bot size={18} />
                    </span>
                    <div className="gw-wizard-bot-meta">
                      <span className="gw-wizard-bot-name">{bot.name}</span>
                      <span className="gw-wizard-bot-title">
                        {bot.title || bot.description.slice(0, 56) || 'Existing GrokBot'}
                      </span>
                    </div>
                  </div>
                  <span className={`pill-badge ${isSelected ? 'pill-emerald' : 'pill-slate'}`}>
                    {isSelected ? 'Reuse ✓' : 'Select'}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="gw-wizard-reuse-toggles">
            <label className="gw-wizard-toggle-box">
              <input
                type="checkbox"
                data-testid="wizard-toggle-alias"
                checked={aliasAsCompass}
                onChange={(e) => onToggleAliasAsCompass(e.target.checked)}
              />
              <span>Alias as &ldquo;Compass&rdquo; on Kid Desktop</span>
            </label>

            <label className="gw-wizard-toggle-box">
              <input
                type="checkbox"
                data-testid="wizard-toggle-backup"
                checked={backupOriginal}
                onChange={(e) => onToggleBackupOriginal(e.target.checked)}
              />
              <span>Backup original bot config before injecting</span>
            </label>
          </div>
        </>
      )}
    </div>

    <div className="gw-wizard-footer">
      <button type="button" className="btn btn-ghost gw-wizard-btn" onClick={onBack}>
        <ArrowLeft size={14} /> Back
      </button>
      <button
        type="button"
        className="btn btn-emerald gw-wizard-btn"
        data-testid="wizard-step3-continue"
        disabled={!step3Ready}
        onClick={onContinue}
      >
        Continue to Skill Pack <ArrowRight size={14} />
      </button>
    </div>
  </div>
);
