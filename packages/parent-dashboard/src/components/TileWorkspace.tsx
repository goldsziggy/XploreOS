import React, { useEffect, useState } from 'react';
import { GuideSpriteAvatar } from './GuideSpriteAvatar';
import {
  AGE_THEMES,
  PROFILE_AVATARS,
  THEME_TOKENS,
  type AgeTheme,
  type DeviceControlsState,
  type DeviceTlsInfo,
  type GamepadsState,
  type GatewayTileId,
  type GrokbotSessionStatus,
  type ThermalTelemetry,
} from '@xploreos/shared';
import {
  ArrowLeft,
  Bluetooth,
  Gamepad2,
  History,
  Monitor,
  Moon,
  Pin,
  Plus,
  RefreshCw,
  Sun,
  Terminal,
  UserPlus,
} from 'lucide-react';
import { createDashboardChild, disconnectGamepad,
  fetchGamepads,
  forgetGamepad,
  pairGamepad,
  scanGamepads,
  toggleGamepadBluetooth,
  type AdminOverview,
  type DashboardChild,
} from '../api';
import type { AppearancePreference, ResolvedTheme } from '../hooks/useColorScheme';
import { GATEWAY_TILE_META, type LiveTileSummary } from '../utils/gateway-tiles';
import { CertTrustHelp } from './CertTrustHelp';
import { ChildThemeCard } from './ChildThemeCard';
import { CurriculumStore } from './CurriculumStore';
import { DeskCloudSyncCard } from './DeskCloudSyncCard';
import { DeviceControlsStrip } from './DeviceControlsStrip';
import { EmuBrowserSelector } from './EmuBrowserSelector';
import { GrokbotSessionPanel } from './GrokbotAuthModal';
import { GrokbotBotsPanel } from './GrokbotBotsPanel';
import { GrokbotCard } from './GrokbotCard';
import {
  GrokbotOnboardingWizard,
  isWizardSessionAuthenticated,
} from './GrokbotOnboardingWizard';
import { HomeschoolPanels } from './HomeschoolPanels';
import { MailQuarantineCard } from './MailQuarantineCard';
import { MasterOverrideBar } from './MasterOverrideBar';
import { ParentTerminalWindow } from './ParentTerminalWindow';
import { PiggyBankCard, QuestSenderCard, type ToastSender } from './PiggyBankCard';
import { SideloadAppsCard } from './SideloadAppsCard';
import { SkillPackManager } from './SkillPackManager';
import { SystemAccessPanel } from './SystemAccessPanel';
import { TailscaleCard } from './TailscaleCard';
import { ThermalControlPanel } from './ThermalControlPanel';
import { TileIcon } from './TileIcon';
import { TypingSkillsCard } from './TypingSkillsCard';
import { WeeklySchedulePacing } from './WeeklySchedulePacing';
import { WorksheetIngestTab } from './WorksheetIngestTab';
import { WorksheetReviewSection } from './WorksheetReviewCard';

interface TileWorkspaceProps {
  tileId: GatewayTileId;
  activeTab: string;
  summary: LiveTileSummary;
  pinned: boolean;
  overview: AdminOverview;
  activeChild?: DashboardChild;
  selectedChildId: string;
  childrenList: DashboardChild[];
  connected: boolean;
  lastUpdated: Date | null;
  tls?: DeviceTlsInfo;
  appearance: AppearancePreference;
  resolvedTheme: ResolvedTheme;
  onSelectAppearance: (next: AppearancePreference) => void;
  onBack: () => void;
  onSelectTab: (tabId: string) => void;
  onNavigateTo?: (tileId: GatewayTileId, tab?: string | null) => void;
  onOnboardingSkipChanged?: (skipped: boolean) => void;
  onTogglePin: (id: GatewayTileId) => void;
  onSelectChild: (id: string) => void;
  onControlsUpdated: (next: DeviceControlsState) => void;
  onThermalUpdated: (next: ThermalTelemetry) => void;
  onGrokbotSessionUpdated: (next: GrokbotSessionStatus) => void;
  onOpenGrokbotAuthModal: () => void;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

const GamepadsMiniPanel: React.FC<{ connected: boolean; onToast: ToastSender }> = ({
  connected,
  onToast,
}) => {
  const [state, setState] = useState<GamepadsState | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = async () => {
    setBusy(true);
    try {
      const next = await fetchGamepads();
      if (next) setState(next);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (connected) void reload();
  }, [connected]);

  return (
    <section className="panel-card" aria-label="Bluetooth and USB Gamepads">
      <div className="panel-head">
        <div className="panel-title-group">
          <Gamepad2 size={17} className="panel-icon" />
          <div>
            <h2 className="panel-title">USB &amp; Bluetooth Gamepads</h2>
            <p className="panel-subtitle">
              Pair 8BitDo, Switch Pro, Xbox or PlayStation controllers for retro games
            </p>
          </div>
        </div>
        <div className="panel-head-actions">
          {state && (
            <span className={`pill-badge ${state.connectedCount > 0 ? 'pill-emerald' : 'pill-slate'}`}>
              {state.connectedCount} connected
            </span>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-xs"
            disabled={!connected || busy}
            onClick={() =>
              void (async () => {
                setBusy(true);
                try {
                  const res = await toggleGamepadBluetooth(!(state?.bluetoothPowered ?? false));
                  if (res.gamepads) setState(res.gamepads);
                  else await reload();
                } catch (err) {
                  onToast('error', err instanceof Error ? err.message : 'Bluetooth toggle failed');
                } finally {
                  setBusy(false);
                }
              })()
            }
          >
            <Bluetooth size={12} />
            {state?.bluetoothPowered ? 'Bluetooth On' : 'Turn On Bluetooth'}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            disabled={!connected || busy}
            onClick={() =>
              void (async () => {
                setBusy(true);
                try {
                  const res = await scanGamepads();
                  if (res.gamepads) setState(res.gamepads);
                  onToast('info', 'Scanning for nearby Bluetooth controllers…');
                } catch (err) {
                  onToast('error', err instanceof Error ? err.message : 'Scan failed');
                } finally {
                  setBusy(false);
                }
              })()
            }
          >
            <RefreshCw size={12} className={busy || state?.scanning ? 'spin' : ''} />
            Scan
          </button>
        </div>
      </div>

      {!state ? (
        <div className="empty-state">Loading gamepad status…</div>
      ) : (
        <div className="stack-col">
          {state.controllers.length === 0 ? (
            <div className="empty-state">
              No controllers paired yet. Plug in a USB gamepad or click Scan to pair over Bluetooth.
            </div>
          ) : (
            <div className="compact-list">
              {state.controllers.map((pad) => (
                <div key={pad.id} className="compact-list-row">
                  <div>
                    <div className="row-primary-text">{pad.name}</div>
                    <div className="row-secondary-text">
                      {pad.connection.toUpperCase()} · {pad.connected ? 'Connected' : 'Paired'}
                      {pad.batteryPercent !== null ? ` · ${pad.batteryPercent}%` : ''}
                    </div>
                  </div>
                  {pad.connection === 'bluetooth' && (
                    <div className="panel-head-actions">
                      {pad.connected && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-xs"
                          onClick={() =>
                            void disconnectGamepad(pad.id)
                              .then((res) => {
                                if (res.gamepads) setState(res.gamepads);
                              })
                              .catch((err: unknown) =>
                                onToast('error', err instanceof Error ? err.message : 'Disconnect failed')
                              )
                          }
                        >
                          Disconnect
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-crimson-ghost btn-xs"
                        onClick={() =>
                          void forgetGamepad(pad.id)
                            .then((res) => {
                              if (res.gamepads) setState(res.gamepads);
                            })
                            .catch((err: unknown) =>
                              onToast('error', err instanceof Error ? err.message : 'Forget failed')
                            )
                        }
                      >
                        Forget
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {state.discovered.length > 0 && (
            <div className="sub-panel">
              <div className="inset-metric-label">NEARBY CONTROLLERS</div>
              <div className="compact-list">
                {state.discovered.map((pad) => (
                  <div key={pad.id} className="compact-list-row">
                    <div>
                      <div className="row-primary-text">{pad.name}</div>
                      <div className="mono-muted">{pad.id}</div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-emerald btn-xs"
                      onClick={() =>
                        void pairGamepad(pad.id)
                          .then((res) => {
                            if (res.gamepads) setState(res.gamepads);
                            onToast('success', `Paired ${pad.name}.`);
                          })
                          .catch((err: unknown) =>
                            onToast('error', err instanceof Error ? err.message : 'Pairing failed')
                          )
                      }
                    >
                      Pair
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

const AddExplorerMiniCard: React.FC<{
  onCreated: (childId?: string) => void;
  onToast: ToastSender;
}> = ({ onCreated, onToast }) => {
  const [name, setName] = useState('');
  const [ageTheme, setAgeTheme] = useState<AgeTheme>('explorers');
  const [avatarUrl, setAvatarUrl] = useState<string>(PROFILE_AVATARS[0]?.url ?? '');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!name.trim()) {
      onToast('error', 'Enter a name for the new explorer.');
      return;
    }
    setBusy(true);
    try {
      const res = await createDashboardChild({
        displayName: name.trim(),
        theme: ageTheme,
        avatarUrl,
      });
      setName('');
      onToast('success', `Added explorer profile "${name.trim()}".`);
      onCreated(res.child?.id);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not create explorer profile');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="panel-card" onSubmit={handleSubmit}>
      <div className="panel-head">
        <div className="panel-title-group">
          <UserPlus size={17} className="panel-icon" />
          <div>
            <h2 className="panel-title">Add Sibling Explorer</h2>
            <p className="panel-subtitle">
              Create an independent profile with its own Piggy Bank, desk theme and checklist
            </p>
          </div>
        </div>
      </div>

      <div className="field-grid">
        <label className="field-label">
          Explorer Name
          <input
            type="text"
            className="field-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Maya"
            maxLength={32}
          />
        </label>
        <label className="field-label">
          Age Tier
          <select
            className="field-select"
            value={ageTheme}
            onChange={(e) => setAgeTheme(e.target.value as AgeTheme)}
          >
            {AGE_THEMES.map((t) => (
              <option key={t} value={t}>
                {THEME_TOKENS[t].label} (Ages {THEME_TOKENS[t].ages})
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="avatar-choice-grid">
        {PROFILE_AVATARS.map((av) => (
          <button
            key={av.id}
            type="button"
            className={`avatar-choice ${avatarUrl === av.url ? 'selected' : ''}`}
            onClick={() => setAvatarUrl(av.url)}
            title={av.label}
          >
            <GuideSpriteAvatar
              guideId={av.guideId}
              size={38}
              radius={10}
              animation={avatarUrl === av.url ? 'cheer' : 'idle'}
              waveOnHover
            />
          </button>
        ))}
      </div>

      <button type="submit" className="btn btn-emerald btn-sm" disabled={busy || !name.trim()}>
        <Plus size={14} />
        {busy ? 'Creating…' : 'Add Explorer'}
      </button>
    </form>
  );
};

export const TileWorkspace: React.FC<TileWorkspaceProps> = ({
  tileId,
  activeTab,
  summary,
  pinned,
  overview,
  activeChild,
  selectedChildId,
  childrenList,
  connected,
  lastUpdated,
  tls,
  appearance,
  resolvedTheme,
  onSelectAppearance,
  onBack,
  onSelectTab,
  onNavigateTo,
  onOnboardingSkipChanged,
  onTogglePin,
  onSelectChild,
  onControlsUpdated,
  onThermalUpdated,
  onGrokbotSessionUpdated,
  onOpenGrokbotAuthModal,
  onRefresh,
  onToast,
}) => {
  const meta = GATEWAY_TILE_META[tileId];
  const [wizardForceRun, setWizardForceRun] = useState(false);
  const freeExploreMode = Boolean(
    overview.overrides?.freeExploreMode ?? overview.policies.freeExploreMode
  );
  const bedtimeOverrideUntilMs =
    overview.overrides?.bedtimeOverrideUntilMs ?? overview.policies.bedtimeOverrideUntilMs ?? 0;
  const screenTime = activeChild?.screenTime;
  const adminPort = overview.deviceStatus.adminPort ?? 8443;

  return (
    <section
      className="gw-workspace"
      aria-label={`${meta.title} Workspace`}
      data-testid={`tile-workspace-${tileId}`}
    >
      {/* Sticky Level 2 Header + Scrollable Metro Pivot Bar */}
      <div className="gw-workspace-sticky">
        <div className="gw-workspace-head">
          <button
            type="button"
            className="gw-back-btn"
            data-testid="workspace-back-btn"
            onClick={onBack}
          >
            <ArrowLeft size={15} />
            <span>Gateway</span>
          </button>

          <div className="gw-workspace-title-group">
            <span className={`gw-tile-icon accent-${meta.accent}`} style={{ width: 28, height: 28 }}>
              <TileIcon id={tileId} size={15} />
            </span>
            <h1 className="gw-workspace-title">{meta.title}</h1>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            <span className={`gw-tile-status tone-${summary.pillTone}`}>{summary.statusText}</span>
            <button
              type="button"
              className={`gw-tile-pin-btn ${pinned ? 'pinned' : ''}`}
              style={{ opacity: 1 }}
              aria-label={pinned ? `Unpin ${meta.title}` : `Pin ${meta.title}`}
              aria-pressed={pinned}
              onClick={() => onTogglePin(tileId)}
            >
              <Pin size={14} />
            </button>
          </div>
        </div>

        <div className="gw-pivot-bar" role="tablist" aria-label={`${meta.title} sections`}>
          {meta.pivots.map((pivot) => {
            const isActive = activeTab === pivot.id;
            return (
              <button
                key={pivot.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                data-testid={`pivot-tab-${pivot.id}`}
                className={`gw-pivot-tab ${isActive ? 'active' : ''}`}
                onClick={() => onSelectTab(pivot.id)}
              >
                {pivot.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Level 2 Active Pivot Content */}
      <div className="gw-workspace-body">
        {/* 1. SCREEN TIME */}
        {tileId === 'screen-time' && activeTab === 'overrides' && (
          <MasterOverrideBar
            profileId={selectedChildId}
            childName={activeChild?.displayName}
            apps={overview.apps}
            overrides={overview.overrides}
            freeExploreMode={freeExploreMode}
            bedtimeOverrideUntilMs={bedtimeOverrideUntilMs}
            bedtimeActive={screenTime?.bedtimeActive}
            timeUp={screenTime?.timeUp}
            frozenAppTitle={overview.frozenSession?.frozen ? overview.frozenSession.appTitle : null}
            connected={connected}
            onRefresh={onRefresh}
            onToast={onToast}
          />
        )}

        {tileId === 'screen-time' && activeTab === 'limits' && (
          <ChildThemeCard
            apps={overview.apps}
            childrenProfiles={childrenList}
            selectedId={selectedChildId}
            section="limits"
            onSelect={onSelectChild}
            onChanged={() => void onRefresh()}
            onToast={onToast}
          />
        )}

        {tileId === 'screen-time' && activeTab === 'schedule' && (
          <SystemAccessPanel
            dictation={overview.dictation}
            systemTelemetry={overview.systemTelemetry}
            windows={overview.windows}
            policies={overview.policies}
            initialLogs={overview.systemLogs}
            connected={connected}
            section="schedule"
            onRefresh={onRefresh}
            onToast={onToast}
          />
        )}

        {/* 2. PIGGY BANK */}
        {tileId === 'piggy-bank' && activeTab === 'grant' && (
          <PiggyBankCard
            profileId={selectedChildId}
            childName={activeChild?.displayName}
            balance={overview.balance}
            piggyBank={overview.piggyBank}
            ledger={overview.ledger}
            frozenSession={overview.frozenSession}
            onRefresh={onRefresh}
            onToast={onToast}
          />
        )}

        {tileId === 'piggy-bank' && activeTab === 'quests' && (
          <QuestSenderCard
            profileId={selectedChildId}
            childName={activeChild?.displayName}
            onRefresh={onRefresh}
            onToast={onToast}
          />
        )}

        {tileId === 'piggy-bank' && activeTab === 'ledger' && (
          <section className="panel-card" aria-label="Coin Ledger History">
            <div className="panel-head">
              <div className="panel-title-group">
                <History size={17} className="panel-icon" />
                <div>
                  <h2 className="panel-title">Recent Coin Ledger</h2>
                  <p className="panel-subtitle">
                    Earned milestones, bonuses and game unlocks for {activeChild?.displayName ?? 'Explorer'}
                  </p>
                </div>
              </div>
              <span className="pill-badge pill-amber">{overview.balance} coins</span>
            </div>
            {overview.ledger.length === 0 ? (
              <div className="empty-state">No ledger transactions yet.</div>
            ) : (
              <div className="compact-list">
                {overview.ledger.map((entry) => (
                  <div key={entry.id} className="compact-list-row">
                    <span
                      className={`mono-value ${entry.delta >= 0 ? 'text-emerald' : 'text-crimson'}`}
                      style={{ fontWeight: 700, minWidth: 42 }}
                    >
                      {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="row-primary-text">{entry.note || entry.reasonType}</div>
                      <div className="row-secondary-text">
                        {entry.reasonType}
                        {entry.appSlug ? ` · ${entry.appSlug}` : ''}
                      </div>
                    </div>
                    <span className="mono-muted">
                      {new Date(entry.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* 3. TODAY & SCHOOL */}
        {tileId === 'today-school' && activeTab === 'store' && (
          <CurriculumStore
            key={`store-${selectedChildId}`}
            profileId={selectedChildId}
            childName={activeChild?.displayName}
            connected={connected}
            onToast={onToast}
            onOpenPacing={() => onSelectTab('pacing')}
          />
        )}

        {tileId === 'today-school' && activeTab === 'pacing' && (
          <WeeklySchedulePacing
            key={`pacing-${selectedChildId}`}
            profileId={selectedChildId}
            childName={activeChild?.displayName}
            connected={connected}
            onToast={onToast}
            onOpenStore={() => onSelectTab('store')}
          />
        )}

        {tileId === 'today-school' && activeTab === 'review' && (
          <div className="stack-col">
            <WorksheetReviewSection
              key={`ws-review-${selectedChildId}`}
              profileId={selectedChildId}
              childName={activeChild?.displayName}
              connected={connected}
              onRefresh={onRefresh}
              onToast={onToast}
            />
            <HomeschoolPanels
              profileId={selectedChildId}
              apps={overview.apps}
              section="review"
              onToast={onToast}
            />
          </div>
        )}

        {tileId === 'today-school' && activeTab === 'worksheets' && (
          <WorksheetIngestTab
            key={`ws-ingest-${selectedChildId}`}
            profileId={selectedChildId}
            childName={activeChild?.displayName}
            connected={connected}
            onRefresh={onRefresh}
            onToast={onToast}
          />
        )}

        {tileId === 'today-school' && activeTab === 'checklist' && (
          <HomeschoolPanels
            profileId={selectedChildId}
            apps={overview.apps}
            section="checklist"
            onToast={onToast}
          />
        )}

        {tileId === 'today-school' && activeTab === 'typing' && (
          <TypingSkillsCard profileId={selectedChildId} onToast={onToast} />
        )}

        {tileId === 'today-school' && activeTab === 'records' && (
          <div className="stack-col">
            <HomeschoolPanels
              profileId={selectedChildId}
              apps={overview.apps}
              section="records"
              onToast={onToast}
            />
            <DeskCloudSyncCard connected={connected} onToast={onToast} />
          </div>
        )}

        {/* 4. ASK COMPASS */}
        {(tileId === 'ask-compass' || tileId === 'ask-sparky') &&
          (activeTab === 'setup' || activeTab === 'grokbot-auth') && (
          <div className="stack-col">
            <GrokbotOnboardingWizard
              key={`wizard-${wizardForceRun ? 'rerun' : 'active'}`}
              session={overview.grokbotSession}
              grokbot={overview.grokbot}
              activeChild={activeChild}
              selectedChildId={selectedChildId}
              connected={connected}
              onSessionUpdated={onGrokbotSessionUpdated}
              onOpenAuthModal={onOpenGrokbotAuthModal}
              onOpenTerminalTab={() => onSelectTab('terminal')}
              onSkipOffline={() => {
                onOnboardingSkipChanged?.(true);
                onBack();
              }}
              onComplete={() => {
                onOnboardingSkipChanged?.(false);
                setWizardForceRun(false);
                onToast('success', 'Ask Compass is ready in quiet background mode.');
                onBack();
              }}
              onRefresh={onRefresh}
              onToast={onToast}
            />
            {overview.grokbotSession && isWizardSessionAuthenticated(overview.grokbotSession) && (
              <details className="emub-advanced-details" data-testid="grokbot-session-advanced">
                <summary className="emub-advanced-summary">
                  <span>Advanced Session Controls &amp; Re-run Setup</span>
                  <span className="emub-advanced-hint">Manual restart, sign-out reset, or re-run onboarding</span>
                </summary>
                <div className="emub-advanced-body stack-col">
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '4px 4px 8px' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      data-testid="rerun-setup-wizard-btn"
                      onClick={() => setWizardForceRun((v) => !v)}
                    >
                      Re-run Setup Wizard
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onSelectTab('terminal')}
                    >
                      <Terminal size={14} />
                      Open CLI Terminal
                    </button>
                  </div>
                  <GrokbotSessionPanel
                    session={overview.grokbotSession}
                    connected={connected}
                    onSessionUpdated={onGrokbotSessionUpdated}
                    onOpenAuthModal={onOpenGrokbotAuthModal}
                    onRefresh={onRefresh}
                    onToast={onToast}
                  />
                </div>
              </details>
            )}
          </div>
        )}

        {(tileId === 'ask-compass' || tileId === 'ask-sparky') &&
          (activeTab === 'skill-packs' || activeTab === 'bots') && (
          <div className="stack-col">
            <SkillPackManager
              connected={connected}
              initialConfig={overview.aiConfig}
              onRefresh={onRefresh}
              onToast={onToast}
            />
            <details className="emub-advanced-details" data-testid="compass-bots-roster-details">
              <summary className="emub-advanced-summary">
                <span>GrokBot Roster &amp; Per-Child Assignment (gbot)</span>
                <span className="emub-advanced-hint">
                  Inspect, switch, or create additional GrokBot companions &amp; shared skills
                </span>
              </summary>
              <div className="emub-advanced-body stack-col">
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '4px 4px 8px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    data-testid="bots-rerun-wizard-btn"
                    style={{ minHeight: 40 }}
                    onClick={() => onSelectTab('setup')}
                  >
                    Re-run 5-Step Setup Wizard
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    data-testid="bots-open-terminal-btn"
                    style={{ minHeight: 40 }}
                    onClick={() => onSelectTab('terminal')}
                  >
                    <Terminal size={14} />
                    Open CLI Terminal
                  </button>
                </div>
                <GrokbotBotsPanel
                  grokbot={overview.grokbot}
                  grokbotSession={overview.grokbotSession}
                  activeChild={activeChild}
                  selectedChildId={selectedChildId}
                  connected={connected}
                  onOpenTab={onSelectTab}
                  onRefresh={onRefresh}
                  onToast={onToast}
                />
              </div>
            </details>
          </div>
        )}

        {(tileId === 'ask-compass' || tileId === 'ask-sparky') && activeTab === 'terminal' && (
          <ParentTerminalWindow
            initialMode="gbot"
            onBackToWizard={() => onSelectTab('setup')}
            onToast={onToast}
          />
        )}

        {(tileId === 'ask-compass' || tileId === 'ask-sparky') && activeTab === 'transcript' && (
          <GrokbotCard
            grokbot={overview.grokbot}
            connected={connected}
            mode="full"
            section="transcript"
            activeChild={activeChild}
            mcpAudit={overview.mcpAudit}
            lastUpdated={lastUpdated}
            onRefresh={onRefresh}
            onToast={onToast}
          />
        )}

        {(tileId === 'ask-compass' || tileId === 'ask-sparky') && activeTab === 'guardrails' && (
          <GrokbotCard
            grokbot={overview.grokbot}
            connected={connected}
            mode="full"
            section="guardrails"
            activeChild={activeChild}
            lastUpdated={lastUpdated}
            onManageBots={() => onSelectTab('skill-packs')}
            onRefresh={onRefresh}
            onToast={onToast}
          />
        )}

        {/* 5. GAMES */}
        {tileId === 'games' && activeTab === 'catalog' && (
          <SideloadAppsCard
            apps={overview.apps}
            compact={false}
            section="catalog"
            unlockedSlugs={overview.overrides?.unlockedSlugs ?? overview.piggyBank.unlockedSlugs}
            freeExploreMode={freeExploreMode}
            windows={overview.windows}
            onRefresh={onRefresh}
            onToast={onToast}
          />
        )}

        {tileId === 'games' && activeTab === 'emu-url' && (
          <div className="stack-col">
            <EmuBrowserSelector
              connected={connected}
              apps={overview.apps}
              onRefresh={onRefresh}
              onToast={onToast}
            />
            <details className="emub-advanced-details" data-testid="emub-advanced-manual">
              <summary className="emub-advanced-summary">
                <span>Advanced: Manual URL or Retro .ISO</span>
                <span className="emub-advanced-hint">Custom WebApp allowlist or DOSBox / Wine98 / ScummVM ISO</span>
              </summary>
              <div className="emub-advanced-body">
                <SideloadAppsCard
                  apps={overview.apps}
                  compact={false}
                  section="emu-url"
                  unlockedSlugs={overview.overrides?.unlockedSlugs ?? overview.piggyBank.unlockedSlugs}
                  freeExploreMode={freeExploreMode}
                  windows={overview.windows}
                  onRefresh={onRefresh}
                  onToast={onToast}
                />
              </div>
            </details>
          </div>
        )}

        {tileId === 'games' && activeTab === 'zip-upload' && (
          <SideloadAppsCard
            apps={overview.apps}
            compact={false}
            section="zip-upload"
            unlockedSlugs={overview.overrides?.unlockedSlugs ?? overview.piggyBank.unlockedSlugs}
            freeExploreMode={freeExploreMode}
            windows={overview.windows}
            onRefresh={onRefresh}
            onToast={onToast}
          />
        )}

        {/* 6. CLUBHOUSE MAIL */}
        {tileId === 'clubhouse-mail' && activeTab === 'quarantine' && (
          <MailQuarantineCard
            quarantine={overview.quarantine}
            contacts={overview.contacts}
            recentDeliveredMail={overview.recentDeliveredMail}
            childrenProfiles={childrenList}
            compact={false}
            section="quarantine"
            onRefresh={onRefresh}
            onToast={onToast}
          />
        )}

        {tileId === 'clubhouse-mail' && activeTab === 'contacts' && (
          <MailQuarantineCard
            quarantine={overview.quarantine}
            contacts={overview.contacts}
            recentDeliveredMail={overview.recentDeliveredMail}
            childrenProfiles={childrenList}
            compact={false}
            section="contacts"
            onRefresh={onRefresh}
            onToast={onToast}
          />
        )}

        {/* 7. THEME & KEYS */}
        {tileId === 'theme-keys' && activeTab === 'appearance' && (
          <>
            <section className="panel-card" aria-label="Gateway Appearance">
              <div className="panel-head">
                <div className="panel-title-group">
                  {resolvedTheme === 'dark' ? (
                    <Moon size={17} className="panel-icon" />
                  ) : (
                    <Sun size={17} className="panel-icon" />
                  )}
                  <div>
                    <h2 className="panel-title">Parent Gateway Appearance</h2>
                    <p className="panel-subtitle">
                      Automatically follows device Light &amp; Dark Mode or pin a preference
                    </p>
                  </div>
                </div>
                <span className="pill-badge pill-slate">
                  {resolvedTheme === 'dark' ? 'Codex Obsidian' : 'Airy Daylight'}
                </span>
              </div>

              <div className="segmented-tabs" role="radiogroup" aria-label="Gateway Color Scheme">
                {(
                  [
                    { id: 'system', label: 'System', icon: <Monitor size={13} /> },
                    { id: 'light', label: 'Light', icon: <Sun size={13} /> },
                    { id: 'dark', label: 'Dark', icon: <Moon size={13} /> },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={appearance === opt.id}
                    className={`seg-tab-btn ${appearance === opt.id ? 'active' : ''}`}
                    onClick={() => onSelectAppearance(opt.id)}
                  >
                    {opt.icon}
                    {opt.label}
                  </button>
                ))}
              </div>
            </section>

            <ChildThemeCard
              apps={overview.apps}
              childrenProfiles={childrenList}
              selectedId={selectedChildId}
              section="appearance"
              onSelect={onSelectChild}
              onChanged={() => void onRefresh()}
              onToast={onToast}
            />
          </>
        )}

        {tileId === 'theme-keys' && activeTab === 'profile' && (
          <>
            <ChildThemeCard
              apps={overview.apps}
              childrenProfiles={childrenList}
              selectedId={selectedChildId}
              section="profile"
              onSelect={onSelectChild}
              onChanged={() => void onRefresh()}
              onToast={onToast}
            />
            <AddExplorerMiniCard
              onCreated={(newId) => {
                if (newId) onSelectChild(newId);
                else void onRefresh();
              }}
              onToast={onToast}
            />
          </>
        )}

        {tileId === 'theme-keys' && activeTab === 'input' && (
          <>
            <SystemAccessPanel
              dictation={overview.dictation}
              systemTelemetry={overview.systemTelemetry}
              windows={overview.windows}
              policies={overview.policies}
              initialLogs={overview.systemLogs}
              connected={connected}
              section="input"
              onRefresh={onRefresh}
              onToast={onToast}
            />
            <GamepadsMiniPanel connected={connected} onToast={onToast} />
          </>
        )}

        {/* 8. DEVICE & TAILSCALE */}
        {tileId === 'mac-tailscale' && activeTab === 'hardware' && (
          <>
            <ThermalControlPanel
              thermal={overview.thermal ?? overview.systemTelemetry?.thermal}
              systemTelemetry={overview.systemTelemetry}
              connected={connected}
              onThermalUpdated={onThermalUpdated}
              onRefresh={onRefresh}
              onToast={onToast}
            />
            <DeviceControlsStrip
              deviceControls={overview.deviceControls}
              policyMaxVolumePercent={overview.policies.maxVolumePercent}
              connected={connected}
              onControlsUpdated={onControlsUpdated}
              onRefresh={onRefresh}
              onToast={onToast}
            />
            <SystemAccessPanel
              dictation={overview.dictation}
              systemTelemetry={overview.systemTelemetry}
              windows={overview.windows}
              policies={overview.policies}
              initialLogs={overview.systemLogs}
              connected={connected}
              section="telemetry"
              onRefresh={onRefresh}
              onToast={onToast}
            />
          </>
        )}

        {tileId === 'mac-tailscale' && activeTab === 'tailscale' && (
          <TailscaleCard
            tailscale={overview.tailscale}
            tls={tls}
            lanIp={overview.deviceControls?.lanIp ?? overview.systemTelemetry?.lanIp ?? null}
            adminPort={adminPort}
            connected={connected}
            onRefresh={onRefresh}
            onToast={onToast}
          />
        )}

        {tileId === 'mac-tailscale' && activeTab === 'logs' && (
          <>
            <section className="panel-card" aria-label="Parent CLI Terminal Shortcut">
              <div className="panel-head">
                <div className="panel-title-group">
                  <Terminal size={17} className="panel-icon" />
                  <div>
                    <h2 className="panel-title">Parent CLI Terminal</h2>
                    <p className="panel-subtitle">
                      Open the live authenticated <code className="mono-inline">gbot</code> &amp; admin shell over <code className="mono-inline">:8443</code>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-blue btn-sm"
                  data-testid="logs-open-terminal-btn"
                  style={{ minHeight: 42 }}
                  onClick={() => onNavigateTo?.('ask-compass', 'terminal')}
                >
                  <Terminal size={14} />
                  Open CLI Terminal
                </button>
              </div>
            </section>
            <SystemAccessPanel
              dictation={overview.dictation}
              systemTelemetry={overview.systemTelemetry}
              windows={overview.windows}
              policies={overview.policies}
              initialLogs={overview.systemLogs}
              connected={connected}
              section="logs"
              onRefresh={onRefresh}
              onToast={onToast}
            />
            <CertTrustHelp tls={tls} compact />
          </>
        )}
      </div>
    </section>
  );
};
