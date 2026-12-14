import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  GrokbotCloudHardening,
  GrokbotConfig,
  GrokbotMessage,
  GrokbotRemoteAgent,
} from '@xploreos/shared';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  KeyRound,
  Lock,
  MessageSquareText,
  PauseCircle,
  PlayCircle,
  Radio,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Unlink,
  WifiOff,
} from 'lucide-react';
import {
  clearGrokbotTranscript,
  fetchParentGrokbotAgents,
  getGrokbotConfig,
  getGrokbotTranscript,
  updateGrokbotConfig,
  type GrokbotOverviewSummary,
} from '../api';
import type { ToastSender } from './PiggyBankCard';

interface GrokbotCardProps {
  grokbot: GrokbotOverviewSummary;
  connected: boolean;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

const HARDENING_ITEMS: Array<{
  key: keyof GrokbotCloudHardening;
  label: string;
  detail: string;
}> = [
  {
    key: 'noVaultPayments',
    label: 'Vault / 1Password / Stripe virtual cards disabled on this bot',
    detail: 'Prevents any payment card or password vault tool invocation.',
  },
  {
    key: 'noPersonalConnectors',
    label: 'Gmail / Calendar / Slack / X / iMessage connectors disabled',
    detail: 'Isolates parent inbox, calendar, and social accounts from this bot.',
  },
  {
    key: 'noLocalExec',
    label: 'Local-exec / computer-use disabled',
    detail: 'Blocks cloud-to-local shell execution and remote computer-use.',
  },
  {
    key: 'kidSafePrompt',
    label: 'Age 6–7 kid-safe system instructions configured',
    detail: 'Encourages gentle age-appropriate answers without external URLs.',
  },
];

function renderSanitizedText(text: string): React.ReactNode {
  const parts = text.split(/(\[link hidden by Parent\])/gi);
  return parts.map((part, idx) =>
    part.toLowerCase() === '[link hidden by parent]' ? (
      <span className="link-hidden-badge" key={idx}>
        [link hidden by Parent]
      </span>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

function formatMessageTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export const GrokbotCard: React.FC<GrokbotCardProps> = ({
  grokbot,
  connected,
  onRefresh,
  onToast,
}) => {
  const [config, setConfig] = useState<GrokbotConfig>(grokbot.config);
  const [avatarBroken, setAvatarBroken] = useState(false);

  // Instant kill switch & mode switch busy flags
  const [toggleBusy, setToggleBusy] = useState(false);
  const [modeBusy, setModeBusy] = useState(false);

  // Collapsible parent account credentials
  const [showCredentials, setShowCredentials] = useState(false);
  const [accessTokenInput, setAccessTokenInput] = useState('');
  const [refreshTokenInput, setRefreshTokenInput] = useState('');
  const [credBusy, setCredBusy] = useState(false);

  // Parent-only remote bot list (strictly 1 bot pinned)
  const [agents, setAgents] = useState<GrokbotRemoteAgent[]>([]);
  const [agentsLoaded, setAgentsLoaded] = useState(false);
  const [agentsBusy, setAgentsBusy] = useState(false);
  const [pinBusyId, setPinBusyId] = useState<string | null>(null);
  const autoFetchedAgentsRef = useRef(false);

  // Editable buddy settings (guarded by dirty flag against 4s polling overwrite)
  const [displayName, setDisplayName] = useState(grokbot.config.displayName);
  const [economyTier, setEconomyTier] = useState<'learn' | 'create'>(grokbot.config.economyTier);
  const [maxMessagesPerHour, setMaxMessagesPerHour] = useState(grokbot.config.maxMessagesPerHour);
  const [earnCoinsPerQuest, setEarnCoinsPerQuest] = useState(grokbot.config.earnCoinsPerQuest);
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [settingsBusy, setSettingsBusy] = useState(false);

  // Cloud-side hardening checklist busy state
  const [hardeningBusyKey, setHardeningBusyKey] = useState<keyof GrokbotCloudHardening | null>(
    null
  );

  // Live Transcript Audit Log
  const [transcript, setTranscript] = useState<GrokbotMessage[]>(grokbot.recentMessages);
  const [transcriptCount, setTranscriptCount] = useState<number>(grokbot.messageCount);
  const [transcriptBusy, setTranscriptBusy] = useState(false);
  const [clearBusy, setClearBusy] = useState(false);
  const initialSyncDoneRef = useRef(false);

  // Sync config & overview messages from 4s overview poll
  useEffect(() => {
    if (!toggleBusy && !modeBusy && !credBusy && !pinBusyId && !hardeningBusyKey) {
      setConfig(grokbot.config);
    }
    if (!settingsDirty) {
      setDisplayName(grokbot.config.displayName);
      setEconomyTier(grokbot.config.economyTier);
      setMaxMessagesPerHour(grokbot.config.maxMessagesPerHour);
      setEarnCoinsPerQuest(grokbot.config.earnCoinsPerQuest);
    }
  }, [
    grokbot.config,
    settingsDirty,
    toggleBusy,
    modeBusy,
    credBusy,
    pinBusyId,
    hardeningBusyKey,
  ]);

  useEffect(() => {
    setAvatarBroken(false);
  }, [config.avatarUrl]);

  const latestOverviewMsgId =
    grokbot.recentMessages.length > 0
      ? grokbot.recentMessages[grokbot.recentMessages.length - 1]?.id ?? ''
      : '';
  const lastLoadedMsgIdRef = useRef<string>('');

  const loadFullTranscript = useCallback(
    async (silent = true) => {
      setTranscriptBusy(true);
      try {
        const res = await getGrokbotTranscript();
        setTranscript(res.messages);
        setTranscriptCount(res.messageCount);
        lastLoadedMsgIdRef.current =
          res.messages.length > 0 ? res.messages[res.messages.length - 1]?.id ?? '' : '';
        if (!silent) {
          onToast('info', `Synced ${res.messageCount} transcript messages.`);
        }
      } catch (err) {
        if (!silent) {
          onToast('error', err instanceof Error ? err.message : 'Failed to load transcript');
        }
      } finally {
        setTranscriptBusy(false);
      }
    },
    [onToast]
  );

  useEffect(() => {
    setTranscriptCount(grokbot.messageCount);
    if (grokbot.messageCount === 0) {
      setTranscript([]);
      lastLoadedMsgIdRef.current = '';
      return;
    }
    if (grokbot.messageCount <= grokbot.recentMessages.length) {
      setTranscript(grokbot.recentMessages);
      lastLoadedMsgIdRef.current = latestOverviewMsgId;
      return;
    }
    if (connected && latestOverviewMsgId && latestOverviewMsgId !== lastLoadedMsgIdRef.current) {
      lastLoadedMsgIdRef.current = latestOverviewMsgId;
      void loadFullTranscript(true);
    }
  }, [
    connected,
    grokbot.recentMessages,
    grokbot.messageCount,
    latestOverviewMsgId,
    loadFullTranscript,
  ]);

  const handleLoadAgents = useCallback(
    async (silent = false) => {
      setAgentsBusy(true);
      try {
        const res = await fetchParentGrokbotAgents();
        setAgents(res.agents);
        setAgentsLoaded(true);
        if (res.error) {
          onToast('error', res.error);
        } else if (!silent) {
          const hiddenCount = Math.max(0, res.agents.length - (config.allowedAgentId ? 1 : 0));
          onToast(
            'success',
            `Loaded ${res.agents.length} Grok Bots (${res.mode === 'live' ? 'Connect-RPC' : 'Mock'}) — strictly 1 pinned, ${hiddenCount} hidden server-side.`
          );
        }
      } catch (err) {
        if (!silent) {
          onToast(
            'error',
            err instanceof Error ? err.message : 'Could not fetch parent Grok Bots'
          );
        }
      } finally {
        setAgentsBusy(false);
      }
    },
    [config.allowedAgentId, onToast]
  );

  // Initial sync once connected to :8443
  useEffect(() => {
    if (!connected) return;
    if (!initialSyncDoneRef.current) {
      initialSyncDoneRef.current = true;
      void (async () => {
        try {
          const freshConfig = await getGrokbotConfig();
          setConfig(freshConfig);
          if (!settingsDirty) {
            setDisplayName(freshConfig.displayName);
            setEconomyTier(freshConfig.economyTier);
            setMaxMessagesPerHour(freshConfig.maxMessagesPerHour);
            setEarnCoinsPerQuest(freshConfig.earnCoinsPerQuest);
          }
        } catch {
          // Overview poll will keep config populated
        }
      })();
      void loadFullTranscript(true);
    }
    if (!autoFetchedAgentsRef.current && (config.mode === 'mock' || config.hasCredentials)) {
      autoFetchedAgentsRef.current = true;
      void handleLoadAgents(true);
    }
  }, [connected, config.mode, config.hasCredentials, handleLoadAgents, loadFullTranscript, settingsDirty]);

  // Instant Kill Switch
  const handleToggleEnabled = async () => {
    const nextEnabled = !config.enabled;
    setToggleBusy(true);
    try {
      const res = await updateGrokbotConfig({ enabled: nextEnabled });
      setConfig(res.config);
      await onRefresh();
      onToast(
        nextEnabled ? 'success' : 'info',
        nextEnabled
          ? `${res.config.displayName} AI Buddy is now LIVE for your child.`
          : `${res.config.displayName} AI Buddy paused immediately (Kill Switch active).`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to toggle AI Buddy');
    } finally {
      setToggleBusy(false);
    }
  };

  // Live vs Mock Mode switch
  const handleSwitchMode = async (nextMode: 'live' | 'mock') => {
    if (nextMode === config.mode) return;
    setModeBusy(true);
    try {
      const res = await updateGrokbotConfig({ mode: nextMode });
      setConfig(res.config);
      if (nextMode === 'live' && !res.config.hasCredentials) {
        setShowCredentials(true);
      }
      await onRefresh();
      onToast(
        'info',
        nextMode === 'live'
          ? 'Switched to Live Connect-RPC (api2.cursor.sh). Store credentials & review Cloud Hardening.'
          : 'Switched to Local Mock Mode (offline demo).'
      );
      if (nextMode === 'mock' || res.config.hasCredentials) {
        void handleLoadAgents(true);
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to switch mode');
    } finally {
      setModeBusy(false);
    }
  };

  // Save / rotate parent account tokens (never echoed back)
  const handleSaveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    const access = accessTokenInput.trim();
    const refresh = refreshTokenInput.trim();
    if (!access && !refresh) {
      onToast('error', 'Enter an Access Token or Refresh Token to store.');
      return;
    }
    setCredBusy(true);
    try {
      const res = await updateGrokbotConfig({
        ...(access ? { accessToken: access } : {}),
        ...(refresh ? { refreshToken: refresh } : {}),
      });
      setConfig(res.config);
      setAccessTokenInput('');
      setRefreshTokenInput('');
      await onRefresh();
      onToast(
        'success',
        'Credentials saved root-only to /etc/xploreos/grokbot.env (never echoed back).'
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save credentials');
    } finally {
      setCredBusy(false);
    }
  };

  const handleDisconnectCredentials = async () => {
    setCredBusy(true);
    try {
      const res = await updateGrokbotConfig({ clearCredentials: true });
      setConfig(res.config);
      setAccessTokenInput('');
      setRefreshTokenInput('');
      await onRefresh();
      onToast('info', 'Parent Grok Bot tokens removed from server.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to disconnect credentials');
    } finally {
      setCredBusy(false);
    }
  };

  // Pin strictly ONE bot for child
  const handlePinAgent = async (agent: GrokbotRemoteAgent) => {
    setPinBusyId(agent.agentId);
    try {
      const res = await updateGrokbotConfig({ allowedAgentId: agent.agentId });
      setConfig(res.config);
      await onRefresh();
      onToast(
        'success',
        `Pinned "${agent.name}" as Child Buddy — all other bots are hidden & blocked server-side.`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to pin Grok Bot');
    } finally {
      setPinBusyId(null);
    }
  };

  // Save kid-friendly buddy settings
  const handleSaveBuddySettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = displayName.trim();
    if (!trimmedName) {
      onToast('error', 'Display Name is required.');
      return;
    }
    setSettingsBusy(true);
    try {
      const res = await updateGrokbotConfig({
        displayName: trimmedName,
        economyTier,
        maxMessagesPerHour: Math.max(1, Math.min(120, Math.round(maxMessagesPerHour))),
        earnCoinsPerQuest: Math.max(0, Math.min(50, Math.round(earnCoinsPerQuest))),
      });
      setConfig(res.config);
      setSettingsDirty(false);
      await onRefresh();
      onToast('success', `Saved Buddy Settings for ${res.config.displayName}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save buddy settings');
    } finally {
      setSettingsBusy(false);
    }
  };

  // Toggle individual cloud-side hardening checkbox
  const handleToggleHardening = async (key: keyof GrokbotCloudHardening) => {
    const prevChecklist = config.cloudHardeningChecklist;
    const nextChecklist: GrokbotCloudHardening = {
      ...prevChecklist,
      [key]: !prevChecklist[key],
    };
    setConfig((c) => ({ ...c, cloudHardeningChecklist: nextChecklist }));
    setHardeningBusyKey(key);
    try {
      const res = await updateGrokbotConfig({ cloudHardeningChecklist: nextChecklist });
      setConfig(res.config);
      await onRefresh();
      const count = HARDENING_ITEMS.filter((i) => res.config.cloudHardeningChecklist[i.key]).length;
      if (count === 4) {
        onToast('success', 'Cloud-Side Hardening Checklist Complete ✓');
      }
    } catch (err) {
      setConfig((c) => ({ ...c, cloudHardeningChecklist: prevChecklist }));
      onToast('error', err instanceof Error ? err.message : 'Failed to update hardening checklist');
    } finally {
      setHardeningBusyKey(null);
    }
  };

  // Clear transcript history
  const handleClearTranscript = async () => {
    setClearBusy(true);
    try {
      await clearGrokbotTranscript();
      setTranscript([]);
      setTranscriptCount(0);
      await onRefresh();
      onToast('info', 'Cleared AI Buddy chat history.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to clear chat history');
    } finally {
      setClearBusy(false);
    }
  };

  const checkedCount = HARDENING_ITEMS.filter(
    (item) => config.cloudHardeningChecklist[item.key]
  ).length;
  const allHardened = checkedCount === HARDENING_ITEMS.length;
  const showLiveAmberWarning = config.mode === 'live' && !allHardened;

  const pinnedAgent = agents.find((a) => a.agentId === config.allowedAgentId);
  const blockedCount = agents.filter((a) => a.agentId !== config.allowedAgentId).length;
  const avatarSrc = config.avatarUrl || '/assets/avatar-grokbot-pal.jpg';

  return (
    <section
      className="control-card grokbot-featured-card"
      aria-label="Single-Bot Grok Bot Buddy Control"
    >
      <div className="card-plaque">
        <h2>SINGLE-BOT GROK BOT BUDDY</h2>
      </div>

      {/* Hero Header & Instant Kill Switch */}
      <div className="grokbot-hero-bar">
        <div className="grokbot-hero-identity">
          <div className={`grokbot-avatar-frame ${config.enabled ? 'active' : 'paused'}`}>
            {!avatarBroken ? (
              <img
                src={avatarSrc}
                alt={`${config.displayName} AI Buddy Avatar`}
                className="grokbot-avatar-img"
                onError={() => setAvatarBroken(true)}
              />
            ) : (
              <div className="grokbot-avatar-fallback" aria-hidden="true">
                <Bot size={32} />
              </div>
            )}
          </div>

          <div className="grokbot-hero-meta">
            <div className="grokbot-hero-title-row">
              <h3 className="grokbot-buddy-name">{config.displayName || 'Sparky'}</h3>
              <span
                className={`grokbot-status-badge ${config.enabled ? 'enabled' : 'paused'}`}
                data-testid="grokbot-enabled-badge"
              >
                {config.enabled ? 'BUDDY LIVE' : 'PAUSED'}
              </span>
            </div>

            <div className="grokbot-pills-row">
              <span
                className={`grokbot-mode-pill ${config.mode === 'live' ? 'live' : 'mock'}`}
                data-testid="grokbot-mode-pill"
              >
                {config.mode === 'live' ? (
                  <>
                    <Radio size={12} /> LIVE CONNECT-RPC
                  </>
                ) : (
                  <>
                    <Sparkles size={12} /> LOCAL MOCK MODE
                  </>
                )}
              </span>

              <span className="grokbot-isolation-pill">
                <Lock size={12} /> 🔒 1 BOT EXPOSED · ALL OTHERS HIDDEN
              </span>

              {config.allowedAgentId && (
                <span className="mini-stat-pill" title={`Pinned agentId: ${config.allowedAgentId}`}>
                  Pinned: <code>{pinnedAgent?.name || config.allowedAgentId}</code>
                </span>
              )}

              {config.connectionStatus === 'error' && (
                <span className="status-pill status-quarantined">
                  <WifiOff size={11} /> CONNECTION ERROR
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Prominent Tactile Enable / Pause Instant Kill Switch */}
        <div className="grokbot-kill-switch-wrap">
          <button
            type="button"
            className={`btn ${config.enabled ? 'btn-crimson' : 'btn-emerald'} grokbot-kill-btn`}
            disabled={toggleBusy}
            onClick={handleToggleEnabled}
            data-testid="grokbot-kill-switch"
          >
            {config.enabled ? (
              <>
                <PauseCircle size={18} />
                {toggleBusy ? 'Pausing...' : 'Pause AI Buddy'}
              </>
            ) : (
              <>
                <PlayCircle size={18} />
                {toggleBusy ? 'Enabling...' : 'Enable AI Buddy'}
              </>
            )}
          </button>
          <span className="grokbot-kill-caption">
            Instant Kill Switch · {config.enabled ? 'Kid can chat on :4000' : 'Hidden / sleeping on kid desk'}
          </span>
        </div>
      </div>

      {config.lastError && (
        <div className="grokbot-amber-warning" role="alert">
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <strong>Upstream Notice:</strong> {config.lastError}
          </div>
        </div>
      )}

      {/* Two-Column Centerpiece Control Workspace */}
      <div className="grokbot-body-grid">
        {/* LEFT COLUMN: Parent Connection, Single-Bot Picker & Buddy Settings */}
        <div className="grokbot-col">
          {/* Mode Toggle & Collapsible Account Credentials */}
          <div className="sub-panel">
            <div className="sub-panel-header">
              <h3 className="sub-panel-title">
                <KeyRound size={15} /> Parent Account Connection
              </h3>
              {config.hasCredentials ? (
                <span className="tier-pill tier-learn">Token Stored ✓</span>
              ) : (
                <span className="runner-badge">No Token Stored</span>
              )}
            </div>

            <div className="tab-strip" role="tablist" aria-label="Grok Bot Bridge Mode">
              <button
                type="button"
                role="tab"
                aria-selected={config.mode === 'mock'}
                className={`tab-btn ${config.mode === 'mock' ? 'active' : ''}`}
                disabled={modeBusy}
                onClick={() => void handleSwitchMode('mock')}
              >
                <Sparkles size={13} /> Local Mock Mode
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={config.mode === 'live'}
                className={`tab-btn ${config.mode === 'live' ? 'active' : ''}`}
                disabled={modeBusy}
                onClick={() => void handleSwitchMode('live')}
              >
                <Radio size={13} /> Live Connect-RPC (api2.cursor.sh)
              </button>
            </div>

            <div className="grokbot-cred-bar">
              <button
                type="button"
                className="btn btn-cream btn-sm"
                onClick={() => setShowCredentials((v) => !v)}
                aria-expanded={showCredentials}
              >
                {showCredentials ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                Account Credentials
              </button>

              {config.hasCredentials && (
                <button
                  type="button"
                  className="btn btn-crimson btn-sm"
                  disabled={credBusy}
                  onClick={handleDisconnectCredentials}
                >
                  <Unlink size={13} />
                  Disconnect
                </button>
              )}
            </div>

            {showCredentials && (
              <form onSubmit={handleSaveCredentials} className="grokbot-cred-form">
                <div className="info-callout">
                  <Lock size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
                  Tokens are stored root-only in <code>/etc/xploreos/grokbot.env</code> (mode{' '}
                  <code>0600</code>) and are <strong>never echoed back</strong> to the browser or
                  accessible to the air-gapped child session.
                </div>

                <label className="field-label">
                  Access Token {config.hasCredentials ? '(enter new token to rotate)' : ''}
                  <input
                    type="password"
                    className="field-input"
                    autoComplete="off"
                    value={accessTokenInput}
                    onChange={(e) => setAccessTokenInput(e.target.value)}
                    placeholder={config.hasCredentials ? '•••••••••••••••• (stored on device)' : 'Paste Connect-RPC Access Token'}
                  />
                </label>

                <label className="field-label">
                  Refresh Token (optional, for automatic token refresh)
                  <input
                    type="password"
                    className="field-input"
                    autoComplete="off"
                    value={refreshTokenInput}
                    onChange={(e) => setRefreshTokenInput(e.target.value)}
                    placeholder={config.hasCredentials ? '•••••••••••••••• (optional rotation)' : 'Paste Refresh Token'}
                  />
                </label>

                <button type="submit" className="btn btn-gold btn-sm btn-block" disabled={credBusy}>
                  <KeyRound size={14} />
                  {credBusy ? 'Saving Root-Only Credentials...' : 'Save Account Credentials'}
                </button>
              </form>
            )}
          </div>

          {/* Single-Bot Picker (Parent-Only) */}
          <div className="sub-panel">
            <div className="sub-panel-header">
              <h3 className="sub-panel-title">
                <Bot size={15} /> Single-Bot Picker
              </h3>
              {agentsLoaded && agents.length > 0 && (
                <span className="mini-stat-pill">
                  1 Visible · {blockedCount} Blocked
                </span>
              )}
            </div>

            <button
              type="button"
              className="btn btn-gold btn-block"
              style={{ marginBottom: 10 }}
              disabled={agentsBusy}
              onClick={() => void handleLoadAgents(false)}
              data-testid="load-grokbot-agents-btn"
            >
              <RefreshCw size={15} className={agentsBusy ? 'spin' : ''} />
              {agentsBusy ? 'Loading Parent Grok Bots...' : '🔄 Load My Grok Bots'}
            </button>

            {agents.length === 0 ? (
              <div className="empty-state">
                Click <strong>&ldquo;🔄 Load My Grok Bots&rdquo;</strong> to list bots privately on{' '}
                <code>:8443</code> and pin strictly ONE bot for your child.
              </div>
            ) : (
              <div className="grokbot-agent-list" role="list">
                {agents.map((agent) => {
                  const isPinned = agent.agentId === config.allowedAgentId;
                  return (
                    <div
                      key={agent.agentId}
                      role="listitem"
                      className={`grokbot-agent-item ${isPinned ? 'pinned' : 'blocked'}`}
                    >
                      <div className="grokbot-agent-top">
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div className="grokbot-agent-name-row">
                            <span className="grokbot-agent-name">{agent.name}</span>
                            {isPinned ? (
                              <span className="grokbot-badge-visible">
                                <CheckCircle2 size={11} /> VISIBLE TO CHILD
                              </span>
                            ) : (
                              <span className="grokbot-badge-blocked">
                                <Lock size={11} /> HIDDEN &amp; BLOCKED SERVER-SIDE
                              </span>
                            )}
                          </div>
                          {agent.description && (
                            <p className="grokbot-agent-desc">{agent.description}</p>
                          )}
                          <div className="grokbot-agent-id">ID: {agent.agentId}</div>
                        </div>
                      </div>

                      <div className="grokbot-agent-actions">
                        {isPinned ? (
                          <span className="grokbot-pinned-indicator">
                            <Star size={13} fill="#d99520" color="#966318" />
                            Active Child Buddy (Pinned)
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-cream btn-sm"
                            disabled={pinBusyId !== null}
                            onClick={() => void handlePinAgent(agent)}
                          >
                            <Star size={13} />
                            {pinBusyId === agent.agentId ? 'Pinning...' : '⭐ Pin as Child Buddy'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Kid-Friendly Buddy Settings */}
          <form className="sub-panel" onSubmit={handleSaveBuddySettings}>
            <div className="sub-panel-header">
              <h3 className="sub-panel-title">
                <Sparkles size={15} /> Buddy Settings &amp; Limits
              </h3>
              {settingsDirty && <span className="runner-badge">Unsaved</span>}
            </div>

            <div className="field-grid" style={{ marginBottom: 9 }}>
              <label className="field-label">
                Kid-Friendly Display Name
                <input
                  type="text"
                  className="field-input"
                  value={displayName}
                  onChange={(e) => {
                    setSettingsDirty(true);
                    setDisplayName(e.target.value);
                  }}
                  placeholder="Sparky"
                  maxLength={36}
                  required
                />
              </label>

              <label className="field-label">
                Economy Tier
                <select
                  className="field-select"
                  value={economyTier}
                  onChange={(e) => {
                    setSettingsDirty(true);
                    setEconomyTier(e.target.value === 'create' ? 'create' : 'learn');
                  }}
                >
                  <option value="learn">Learn (Earn Coins)</option>
                  <option value="create">Create (Creative Studio)</option>
                </select>
              </label>
            </div>

            <label className="field-label" style={{ marginBottom: 9 }}>
              <span style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Max Messages / Hour</span>
                <strong>{maxMessagesPerHour} msg/hr</strong>
              </span>
              <input
                type="range"
                className="range-slider"
                min={5}
                max={60}
                step={5}
                value={maxMessagesPerHour}
                onChange={(e) => {
                  setSettingsDirty(true);
                  setMaxMessagesPerHour(Number(e.target.value));
                }}
              />
            </label>

            <label className="field-label" style={{ marginBottom: 11 }}>
              <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>Curiosity Coin Bonus</span>
                <span className="tier-pill tier-learn">
                  <Coins size={11} /> +{earnCoinsPerQuest} Coins
                </span>
              </span>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                  type="range"
                  className="range-slider"
                  min={0}
                  max={20}
                  step={1}
                  value={earnCoinsPerQuest}
                  onChange={(e) => {
                    setSettingsDirty(true);
                    setEarnCoinsPerQuest(Number(e.target.value));
                  }}
                />
                <input
                  type="number"
                  className="field-input"
                  style={{ width: 68, flexShrink: 0 }}
                  min={0}
                  max={50}
                  value={earnCoinsPerQuest}
                  onChange={(e) => {
                    setSettingsDirty(true);
                    setEarnCoinsPerQuest(Math.max(0, Math.min(50, Number(e.target.value) || 0)));
                  }}
                  aria-label="Curiosity Coin Bonus amount"
                />
              </div>
            </label>

            <button
              type="submit"
              className="btn btn-emerald btn-sm btn-block"
              disabled={settingsBusy}
            >
              <Save size={14} />
              {settingsBusy ? 'Saving Buddy Settings...' : '💾 Save Buddy Settings'}
            </button>
          </form>
        </div>

        {/* RIGHT COLUMN: Cloud-Side Hardening Checklist & Live Transcript Audit Log */}
        <div className="grokbot-col">
          {/* Cloud-Side Hardening Checklist (4 Interactive Checkboxes) */}
          <div className="sub-panel">
            <div className="sub-panel-header">
              <h3 className="sub-panel-title">
                {allHardened ? <ShieldCheck size={15} /> : <ShieldAlert size={15} />}
                Cloud-Side Hardening Checklist
              </h3>
              {allHardened ? (
                <span className="tier-pill tier-learn">Hardening Checklist Complete ✓</span>
              ) : (
                <span className="runner-badge">{checkedCount}/4 Checked</span>
              )}
            </div>

            {showLiveAmberWarning && (
              <div className="grokbot-amber-warning" role="alert">
                <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  <strong>Live Mode Safety Reminder:</strong> Only {checkedCount} of 4 cloud-side
                  safeguards are confirmed. Verify Vault, Connectors, Local-Exec, and Kid-Safe
                  Instructions inside your Grok Bot settings before giving your child live access!
                </div>
              </div>
            )}

            {allHardened && (
              <div className="grokbot-green-complete" role="status">
                <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
                <span>
                  <strong>Hardening Checklist Complete ✓</strong> — All 4 cloud-side bot guardrails
                  verified by Parent.
                </span>
              </div>
            )}

            <div className="grokbot-hardening-list">
              {HARDENING_ITEMS.map((item) => {
                const checked = config.cloudHardeningChecklist[item.key];
                const busy = hardeningBusyKey === item.key;
                return (
                  <label
                    key={item.key}
                    className={`grokbot-hardening-item ${checked ? 'checked' : ''}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={busy}
                      onChange={() => void handleToggleHardening(item.key)}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="grokbot-hardening-label">{item.label}</div>
                      <div className="grokbot-hardening-detail">{item.detail}</div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Live Transcript Audit Log */}
          <div className="sub-panel grokbot-transcript-panel">
            <div className="sub-panel-header">
              <h3 className="sub-panel-title">
                <MessageSquareText size={15} /> Live Transcript Audit Log
              </h3>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span className="mini-stat-pill">{transcriptCount} msgs</span>
                <button
                  type="button"
                  className="btn btn-cream btn-sm"
                  onClick={() => void loadFullTranscript(false)}
                  disabled={transcriptBusy}
                  title="Refresh transcript log"
                  aria-label="Refresh transcript log"
                >
                  <RefreshCw size={12} className={transcriptBusy ? 'spin' : ''} />
                </button>
                <button
                  type="button"
                  className="btn btn-crimson btn-sm"
                  disabled={clearBusy || transcript.length === 0}
                  onClick={handleClearTranscript}
                  data-testid="clear-grokbot-transcript-btn"
                >
                  <Trash2 size={12} />
                  {clearBusy ? 'Clearing...' : '🗑️ Clear Chat History'}
                </button>
              </div>
            </div>

            {transcript.length === 0 ? (
              <div className="empty-state">
                No conversation turns recorded yet. Child questions and CDR-sanitized bot replies
                will stream here in real time.
              </div>
            ) : (
              <div className="grokbot-transcript-list" role="log" aria-live="polite">
                {transcript.map((msg) => {
                  const isKid = msg.role === 'kid';
                  return (
                    <article
                      key={msg.id}
                      className={`grokbot-msg ${isKid ? 'kid' : 'bot'}`}
                    >
                      <div className="grokbot-msg-header">
                        <span className="grokbot-msg-author">
                          {isKid ? '🧒 Explorer (Child)' : `✨ ${config.displayName || 'Sparky'} (CDR-Sanitized)`}
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                          {msg.coinsAwarded > 0 && (
                            <span className="tier-pill tier-learn">
                              +{msg.coinsAwarded} Coins
                            </span>
                          )}
                          {msg.status !== 'complete' && msg.status !== 'sent' && (
                            <span className="runner-badge">{msg.status.toUpperCase()}</span>
                          )}
                          <span className="grokbot-msg-time">{formatMessageTime(msg.createdAt)}</span>
                        </div>
                      </div>

                      <div className="grokbot-msg-body">
                        {renderSanitizedText(msg.textSanitized || '(Empty message)')}
                      </div>

                      {msg.attachments.length > 0 && (
                        <div className="attachment-strip" style={{ marginTop: 6 }}>
                          {msg.attachments.map((att, attIdx) =>
                            att.type === 'image' ? (
                              <a
                                key={`${msg.id}-att-${attIdx}`}
                                href={att.localUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="attachment-thumb-wrap"
                                title={att.caption || `CDR-reconstructed image: ${att.filename}`}
                              >
                                <img
                                  src={att.localUrl}
                                  alt={att.caption || att.filename}
                                  className="attachment-thumb"
                                />
                                <span
                                  style={{
                                    fontSize: '0.66rem',
                                    fontWeight: 800,
                                    color: 'var(--ink-secondary)',
                                  }}
                                >
                                  {att.filename}
                                </span>
                              </a>
                            ) : (
                              <div key={`${msg.id}-att-${attIdx}`} className="attachment-thumb-wrap">
                                <audio
                                  controls
                                  src={att.localUrl}
                                  style={{ height: 30, maxWidth: 210 }}
                                />
                                <span
                                  style={{
                                    fontSize: '0.66rem',
                                    fontWeight: 800,
                                    color: 'var(--ink-secondary)',
                                  }}
                                >
                                  {att.filename}
                                </span>
                              </div>
                            )
                          )}
                        </div>
                      )}

                      {!isKid && msg.suggestedReplies.length > 0 && (
                        <div className="grokbot-suggested-preview">
                          <span className="grokbot-suggested-label">Quick chips:</span>
                          {msg.suggestedReplies.map((reply, rIdx) => (
                            <span key={rIdx} className="grokbot-suggested-chip">
                              {reply}
                            </span>
                          ))}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
