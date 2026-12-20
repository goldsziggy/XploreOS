import React, { useEffect, useState } from 'react';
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
  Sparkles,
  Sun,
  UserPlus,
} from 'lucide-react';
import {
  createDashboardChild,
  disconnectGamepad,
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
import { DeviceControlsStrip } from './DeviceControlsStrip';
import { GrokbotSessionPanel } from './GrokbotAuthModal';
import { GrokbotCard } from './GrokbotCard';
import { HomeschoolPanels } from './HomeschoolPanels';
import { MailQuarantineCard } from './MailQuarantineCard';
import { MasterOverrideBar } from './MasterOverrideBar';
import { PiggyBankCard, QuestSenderCard, type ToastSender } from './PiggyBankCard';
import { SideloadAppsCard } from './SideloadAppsCard';
import { SystemAccessPanel } from './SystemAccessPanel';
import { TailscaleCard } from './TailscaleCard';
import { ThermalControlPanel } from './ThermalControlPanel';
import { TileIcon } from './TileIcon';
import { TypingSkillsCard } from './TypingSkillsCard';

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
  onTogglePin: (id: GatewayTileId) => void;
  onSelectChild: (id: string) => void;
  onControlsUpdated: (next: DeviceControlsState) => void;
  onThermalUpdated: (next: ThermalTelemetry) => void;
  onGrokbotSessionUpdated: (next: GrokbotSessionStatus) => void;
  onOpenGrokbotAuthModal: () => void;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

const STARTER_PROMPT_INSPECT = [
  {
    emoji: '🦕',
    title: 'Dinosaur Fact Explorer',
    prompt: 'Tell me 3 fun facts about Triceratops and ask me a riddle!',
  },
  {
    emoji: '🚀',
    title: 'Space Mission Math',
    prompt: 'Give me a 2-step rocket fuel math puzzle for my grade.',
  },
  {
    emoji: '📖',
    title: 'Story Starter Helper',
    prompt: 'Help me brainstorm 3 silly characters for a Story Writer adventure.',
  },
  {
    emoji: '🔬',
    title: 'Backyard Science',
    prompt: 'Why do rainbows appear after rain? Explain like I am a junior scientist.',
  },
];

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
            <img src={av.url} alt="" width={36} height={36} />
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
  const freeExploreMode = Boolean(
    overview.overrides?.freeExploreMode ?? overview.policies.freeExploreMode
  );
  const bedtimeOverrideUntilMs =
    overview.overrides?.bedtimeOverrideUntilMs ?? overview.policies.bedtimeOverrideUntilMs ?? 0;
  const screenTime = activeChild?.screenTime;
  const adminPort = overview.deviceStatus.adminPort ?? 8443;

  const recentFollowups = Array.from(
    new Set(
      overview.grokbot.recentMessages
        .flatMap((m) => m.suggestedReplies ?? [])
        .filter(Boolean)
    )
  ).slice(0, 8);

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

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className={`gw-tile-status tone-${summary.pillTone}`}>{summary.statusText}</span>
            <button
              type="button"
              className={`gw-tile-pin-btn ${pinned ? 'pinned' : ''}`}
              style={{ opacity: 1 }}
              aria-label={pinned ? `Unpin ${meta.title}` : `Pin ${meta.title}`}
              aria-pressed={pinned}
              onClick={() => onTogglePin(tileId)}
            >
              <Pin size={13} />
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
        {tileId === 'today-school' && activeTab === 'review' && (
          <HomeschoolPanels
            profileId={selectedChildId}
            apps={overview.apps}
            section="review"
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
          <HomeschoolPanels
            profileId={selectedChildId}
            apps={overview.apps}
            section="records"
            onToast={onToast}
          />
        )}

        {/* 4. ASK SPARKY */}
        {tileId === 'ask-sparky' && activeTab === 'grokbot-auth' && (
          <GrokbotSessionPanel
            session={overview.grokbotSession}
            connected={connected}
            onSessionUpdated={onGrokbotSessionUpdated}
            onOpenAuthModal={onOpenGrokbotAuthModal}
            onRefresh={onRefresh}
            onToast={onToast}
          />
        )}

        {tileId === 'ask-sparky' && activeTab === 'transcript' && (
          <GrokbotCard
            grokbot={overview.grokbot}
            connected={connected}
            mode="full"
            section="transcript"
            activeChild={activeChild}
            lastUpdated={lastUpdated}
            onRefresh={onRefresh}
            onToast={onToast}
          />
        )}

        {tileId === 'ask-sparky' && activeTab === 'guardrails' && (
          <GrokbotCard
            grokbot={overview.grokbot}
            connected={connected}
            mode="full"
            section="guardrails"
            activeChild={activeChild}
            lastUpdated={lastUpdated}
            onRefresh={onRefresh}
            onToast={onToast}
          />
        )}

        {tileId === 'ask-sparky' && activeTab === 'prompts' && (
          <section className="panel-card" aria-label="Sparky Starter Prompts">
            <div className="panel-head">
              <div className="panel-title-group">
                <Sparkles size={17} className="panel-icon" />
                <div>
                  <h2 className="panel-title">Starter Prompts &amp; Quick Inspect</h2>
                  <p className="panel-subtitle">
                    Kid-safe prompt cards shown inside Ask {overview.grokbot.config.displayName}
                  </p>
                </div>
              </div>
              <div className="panel-head-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  onClick={() => onSelectTab('transcript')}
                >
                  Open Transcript
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  onClick={() => onSelectTab('guardrails')}
                >
                  Guardrails
                </button>
              </div>
            </div>

            <div className="field-grid">
              {STARTER_PROMPT_INSPECT.map((item) => (
                <div key={item.title} className="sub-panel">
                  <div className="row-primary-text">
                    {item.emoji} {item.title}
                  </div>
                  <div className="row-secondary-text">{item.prompt}</div>
                </div>
              ))}
            </div>

            {recentFollowups.length > 0 && (
              <div className="sub-panel">
                <div className="inset-metric-label">RECENT FOLLOW-UP CHIPS</div>
                <div className="sparky-followup-row" style={{ marginTop: 4 }}>
                  {recentFollowups.map((chip) => (
                    <span key={chip} className="sparky-followup-chip">
                      {chip}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>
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

        {/* 8. MAC & TAILSCALE */}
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
