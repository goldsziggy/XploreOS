import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  GrokbotCloudHardening,
  GrokbotConfig,
  GrokbotMessage,
  McpAuditEntry,
} from '@xploreos/shared';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  ChevronDown,
  ChevronUp,
  Coins,
  EyeOff,
  Globe,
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
  Terminal,
  Trash2,
  Unlink,
  WifiOff,
} from 'lucide-react';
import {
  clearGrokbotTranscript,
  getGrokbotConfig,
  getGrokbotTranscript,
  updateGrokbotConfig,
  type DashboardChild,
  type GrokbotOverviewSummary,
} from '../api';
import { fetchCurriculumPlan } from '../utils/curriculum-api';
import type { ToastSender } from './PiggyBankCard';

interface GrokbotCardProps {
  grokbot: GrokbotOverviewSummary;
  connected: boolean;
  mode?: 'compact' | 'full';
  section?: 'all' | 'transcript' | 'guardrails';
  activeChild?: DashboardChild;
  mcpAudit?: McpAuditEntry[];
  lastUpdated?: Date | null;
  onOpenFullConfig?: () => void;
  onManageBots?: () => void;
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
  const parts = text.split(/(\[link hidden(?: by Parent)?\])/gi);
  return parts.map((part, idx) =>
    /^\[link hidden/i.test(part) ? (
      <span className="link-hidden-badge" key={idx}>
        {part}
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

function CompassEmblem({ size = 48, active = true }: { size?: number; active?: boolean }) {
  return (
    <span
      className={`sparky-emblem ${active ? 'active' : 'paused'}`}
      style={{
        width: size,
        height: size,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: active ? 1 : 0.55,
      }}
      aria-hidden="true"
    >
      <img
        src="/assets/branding/xploreos-compass-ring.svg"
        alt=""
        width={size}
        height={size}
        style={{ display: 'block', width: size, height: size }}
      />
    </span>
  );
}

type GuardrailKey = 'redactPii' | 'blockExternalLinks' | 'ageFilterEnabled' | 'autoModerate';

export const GrokbotCard: React.FC<GrokbotCardProps> = ({
  grokbot,
  connected,
  mode = 'full',
  section = 'all',
  activeChild,
  mcpAudit: overviewMcpAudit,
  lastUpdated,
  onOpenFullConfig,
  onManageBots,
  onRefresh,
  onToast,
}) => {
  const [config, setConfig] = useState<GrokbotConfig>(grokbot.config);

  const [toggleBusy, setToggleBusy] = useState(false);
  const [modeBusy, setModeBusy] = useState(false);
  const [guardrailBusy, setGuardrailBusy] = useState<GuardrailKey | null>(null);

  const [showCredentials, setShowCredentials] = useState(false);
  const [accessTokenInput, setAccessTokenInput] = useState('');
  const [refreshTokenInput, setRefreshTokenInput] = useState('');
  const [gatewayUrlInput, setGatewayUrlInput] = useState(grokbot.config.gatewayUrl ?? '');
  const [gatewayTokenInput, setGatewayTokenInput] = useState('');
  const [credBusy, setCredBusy] = useState(false);

  const [displayName, setDisplayName] = useState(grokbot.config.displayName);
  const [economyTier, setEconomyTier] = useState<'learn' | 'create'>(grokbot.config.economyTier);
  const [maxMessagesPerHour, setMaxMessagesPerHour] = useState(grokbot.config.maxMessagesPerHour);
  const [earnCoinsPerQuest, setEarnCoinsPerQuest] = useState(grokbot.config.earnCoinsPerQuest);
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [settingsBusy, setSettingsBusy] = useState(false);

  const [hardeningBusyKey, setHardeningBusyKey] = useState<keyof GrokbotCloudHardening | null>(
    null
  );

  const [transcript, setTranscript] = useState<GrokbotMessage[]>(grokbot.recentMessages);
  const [transcriptCount, setTranscriptCount] = useState<number>(grokbot.messageCount);
  const [transcriptBusy, setTranscriptBusy] = useState(false);
  const [clearBusy, setClearBusy] = useState(false);
  const [loadedMcpAudit, setLoadedMcpAudit] = useState<McpAuditEntry[]>(overviewMcpAudit ?? []);
  const initialSyncDoneRef = useRef(false);

  useEffect(() => {
    if (overviewMcpAudit && overviewMcpAudit.length > 0) {
      setLoadedMcpAudit(overviewMcpAudit);
    }
  }, [overviewMcpAudit]);

  useEffect(() => {
    if (!connected || (section !== 'transcript' && section !== 'all')) return;
    const pid = activeChild?.id;
    if (!pid) return;
    let cancelled = false;
    void fetchCurriculumPlan(pid)
      .then((res) => {
        if (!cancelled && Array.isArray(res.audit)) {
          setLoadedMcpAudit(res.audit);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [connected, section, activeChild?.id, transcriptCount]);

  useEffect(() => {
    if (!toggleBusy && !modeBusy && !credBusy && !hardeningBusyKey && !guardrailBusy) {
      setConfig(grokbot.config);
      if (!showCredentials) {
        setGatewayUrlInput(grokbot.config.gatewayUrl ?? '');
      }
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
    showCredentials,
    toggleBusy,
    modeBusy,
    credBusy,
    hardeningBusyKey,
    guardrailBusy,
  ]);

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

  useEffect(() => {
    if (!connected) return;
    if (!initialSyncDoneRef.current) {
      initialSyncDoneRef.current = true;
      void (async () => {
        try {
          const freshConfig = await getGrokbotConfig();
          setConfig(freshConfig);
          setGatewayUrlInput(freshConfig.gatewayUrl ?? '');
          if (!settingsDirty) {
            setDisplayName(freshConfig.displayName);
            setEconomyTier(freshConfig.economyTier);
            setMaxMessagesPerHour(freshConfig.maxMessagesPerHour);
            setEarnCoinsPerQuest(freshConfig.earnCoinsPerQuest);
          }
        } catch {
          // Overview poll keeps config populated
        }
      })();
      void loadFullTranscript(true);
    }
  }, [connected, loadFullTranscript, settingsDirty]);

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
          ? `Ask ${res.config.displayName} is now active with kid-safe guardrails.`
          : `Ask ${res.config.displayName} paused immediately (Kill Switch active).`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to toggle Compass AI');
    } finally {
      setToggleBusy(false);
    }
  };

  const handleToggleGuardrail = async (key: GuardrailKey, label: string) => {
    const nextVal = !config[key];
    setGuardrailBusy(key);
    setConfig((prev) => ({ ...prev, [key]: nextVal }));
    try {
      const res = await updateGrokbotConfig({ [key]: nextVal });
      setConfig(res.config);
      await onRefresh();
      onToast('info', `${label} ${nextVal ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      setConfig((prev) => ({ ...prev, [key]: !nextVal }));
      onToast('error', err instanceof Error ? err.message : `Failed to update ${label}`);
    } finally {
      setGuardrailBusy(null);
    }
  };

  const handleSwitchMode = async (nextMode: 'live' | 'mock') => {
    if (nextMode === config.mode) return;
    setModeBusy(true);
    try {
      const res = await updateGrokbotConfig({
        mode: nextMode,
        engine: nextMode === 'live' ? 'grok-bot-cli' : 'mock',
      });
      setConfig(res.config);
      if (nextMode === 'live' && !res.config.hasCredentials && !res.config.hasGatewayConfig) {
        setShowCredentials(true);
      }
      await onRefresh();
      onToast(
        'info',
        nextMode === 'live'
          ? 'Switched to Live grok-bot-cli adapter (privileged agent network).'
          : 'Switched to Local Mock Mode (offline demo).'
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to switch mode');
    } finally {
      setModeBusy(false);
    }
  };

  const handleSaveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    const access = accessTokenInput.trim();
    const refresh = refreshTokenInput.trim();
    const gatewayUrl = gatewayUrlInput.trim();
    const gatewayToken = gatewayTokenInput.trim();
    if (!access && !refresh && !gatewayUrl && !gatewayToken) {
      onToast('error', 'Enter a token or Gateway URL to store.');
      return;
    }
    setCredBusy(true);
    try {
      const res = await updateGrokbotConfig({
        ...(access ? { accessToken: access } : {}),
        ...(refresh ? { refreshToken: refresh } : {}),
        ...(gatewayUrl ? { gatewayUrl } : {}),
        ...(gatewayToken ? { gatewayToken } : {}),
      });
      setConfig(res.config);
      setAccessTokenInput('');
      setRefreshTokenInput('');
      setGatewayTokenInput('');
      setGatewayUrlInput(res.config.gatewayUrl ?? gatewayUrl);
      await onRefresh();
      onToast('success', 'Credentials & Gateway config stored root-only (mode 0600).');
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
      setGatewayUrlInput('');
      setGatewayTokenInput('');
      await onRefresh();
      onToast('info', 'Parent Grok Bot tokens & gateway credentials removed from device.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to disconnect credentials');
    } finally {
      setCredBusy(false);
    }
  };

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
      onToast('success', `Saved settings for ${res.config.displayName}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSettingsBusy(false);
    }
  };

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
        onToast('success', 'Cloud-Side Hardening Checklist Complete.');
      }
    } catch (err) {
      setConfig((c) => ({ ...c, cloudHardeningChecklist: prevChecklist }));
      onToast('error', err instanceof Error ? err.message : 'Failed to update hardening checklist');
    } finally {
      setHardeningBusyKey(null);
    }
  };

  const handleClearTranscript = async () => {
    setClearBusy(true);
    try {
      await clearGrokbotTranscript();
      setTranscript([]);
      setTranscriptCount(0);
      await onRefresh();
      onToast('info', 'Cleared Ask Compass transcript history.');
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

  const rawCompanionName =
    grokbot.activeCompanion?.displayName?.trim() ||
    activeChild?.grokbotDisplayName?.trim() ||
    config.displayName ||
    'Compass';
  const activeCompanionName = /^sparky$/i.test(rawCompanionName) ? 'Compass' : rawCompanionName;
  const activeCompanionId =
    grokbot.activeCompanion?.agentId?.trim() ||
    activeChild?.grokbotAgentId?.trim() ||
    config.allowedAgentId;
  const ageLabel =
    activeChild?.theme === 'little'
      ? 'Age 4–6'
      : activeChild?.theme === 'adventurers'
        ? 'Age 9–12'
        : 'Age 6–8';

  const guardrailBoxes: Array<{
    key: GuardrailKey;
    title: string;
    toastLabel: string;
    value: boolean;
    accent: 'blue' | 'purple' | 'teal' | 'emerald';
    icon: React.ReactNode;
  }> = [
    {
      key: 'redactPii',
      title: 'Redact PII',
      toastLabel: 'Redact PII',
      value: config.redactPii,
      accent: 'blue',
      icon: <EyeOff size={16} />,
    },
    {
      key: 'blockExternalLinks',
      title: 'Block External Links',
      toastLabel: 'Block External Links',
      value: config.blockExternalLinks,
      accent: 'purple',
      icon: <Unlink size={16} />,
    },
    {
      key: 'ageFilterEnabled',
      title: 'Age Filter',
      toastLabel: `Age Filter (${ageLabel})`,
      value: config.ageFilterEnabled,
      accent: 'teal',
      icon: <Sparkles size={16} />,
    },
    {
      key: 'autoModerate',
      title: 'Auto-Moderate',
      toastLabel: 'Auto-Moderate',
      value: config.autoModerate,
      accent: 'emerald',
      icon: <ShieldCheck size={16} />,
    },
  ];

  const displayedMessages = mode === 'compact' ? transcript.slice(-4) : transcript;
  const lastSyncStr = lastUpdated
    ? lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : 'Live';

  const { badgesByMessageId, standaloneMcpEntries } = useMemo(() => {
    const byMsg = new Map<string, McpAuditEntry[]>();
    const unmatched: McpAuditEntry[] = [];
    const botMsgs = displayedMessages
      .filter((m) => m.role === 'bot')
      .map((m) => ({ id: m.id, ts: Date.parse(m.createdAt) || 0 }));

    for (const entry of loadedMcpAudit) {
      const entryTs = Date.parse(entry.createdAt) || 0;
      let matchedId: string | null = null;
      let bestDelta = 90_000;
      if (entryTs > 0) {
        for (const msg of botMsgs) {
          const delta = Math.abs(msg.ts - entryTs);
          if (delta <= bestDelta) {
            bestDelta = delta;
            matchedId = msg.id;
          }
        }
      }
      if (matchedId) {
        const list = byMsg.get(matchedId) ?? [];
        list.push(entry);
        byMsg.set(matchedId, list);
      } else {
        unmatched.push(entry);
      }
    }
    return {
      badgesByMessageId: byMsg,
      standaloneMcpEntries: unmatched.slice(0, 12),
    };
  }, [displayedMessages, loadedMcpAudit]);

  const renderHeroHeader = () => (
    <>
      <div className="sparky-hero-header">
        <div className="sparky-hero-left">
          <CompassEmblem size={50} active={config.enabled} />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="sparky-title-row">
              <h2 className="sparky-title">
                Ask {activeCompanionName} · Safety &amp; Live Transcript
              </h2>
              <span
                className={`pill-badge ${config.enabled ? 'pill-emerald' : 'pill-amber'}`}
                data-testid="grokbot-enabled-badge"
              >
                {config.enabled ? 'Active · Kid-Safe Guardrails' : 'Paused · Kill Switch'}
              </span>
              <span
                className={`pill-badge ${
                  config.mode === 'live'
                    ? config.cliAvailable
                      ? 'pill-emerald'
                      : 'pill-amber'
                    : 'pill-slate'
                }`}
                data-testid="grokbot-mode-pill"
                title={
                  config.cliAvailable
                    ? `grok-bot-cli ${config.cliVersion ?? ''} detected`
                    : 'Running via managed agent bridge'
                }
              >
                <Terminal size={11} />
                {config.engine === 'grok-bot-cli' ? 'grok-bot-cli' : config.engine}
                {config.cliVersion ? ` v${config.cliVersion.replace(/^v/, '')}` : ''}
                {config.mode === 'mock' ? ' · Mock' : ''}
              </span>
              {config.connectionStatus === 'error' && (
                <span className="pill-badge pill-crimson">
                  <WifiOff size={11} /> Error
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="sparky-hero-right">
          <button
            type="button"
            className={`btn ${config.enabled ? 'btn-crimson' : 'btn-emerald'} sparky-kill-btn`}
            disabled={toggleBusy}
            onClick={() => void handleToggleEnabled()}
            data-testid="grokbot-kill-switch"
          >
            {config.enabled ? (
              <>
                <PauseCircle size={15} />
                {toggleBusy ? 'Pausing...' : 'Pause AI'}
              </>
            ) : (
              <>
                <PlayCircle size={15} />
                {toggleBusy ? 'Resuming...' : 'Resume AI'}
              </>
            )}
          </button>
        </div>
      </div>

      {/* 2-Column Squircle Guardrail Toggle Grid */}
      <div className="gw-quick-grid" data-testid="gw-guardrails-grid">
        {guardrailBoxes.map((item) => (
          <button
            key={item.key}
            type="button"
            className={`gw-box-btn gw-box-toggle ${item.value ? 'active-emerald' : 'is-off'}`}
            disabled={!connected || guardrailBusy === item.key}
            onClick={() => void handleToggleGuardrail(item.key, item.toastLabel)}
            aria-pressed={item.value}
            data-testid={`guardrail-box-${item.key}`}
            title={item.toastLabel}
          >
            <div className="gw-box-top">
              <span className="gw-box-title">{item.title}</span>
            </div>
            <div className="gw-box-bottom">
              <span className={`gw-tile-icon accent-${item.accent}`} aria-hidden="true">
                {item.icon}
              </span>
              <span className={`gw-tile-status ${item.value ? 'tone-ok' : 'tone-neutral'}`}>
                {item.value ? 'ON' : 'OFF'}
              </span>
            </div>
          </button>
        ))}
      </div>
    </>
  );

  const renderTranscriptBox = (isCompact: boolean) => (
    <div className={`sparky-transcript-box ${isCompact ? 'compact' : 'full'}`} role="log" aria-live="polite">
      {displayedMessages.length === 0 && standaloneMcpEntries.length === 0 ? (
        <div className="empty-state" style={{ border: 'none', background: 'transparent' }}>
          No conversation turns recorded yet. Questions asked to {activeCompanionName} and
          CDR-sanitized answers stream here in real time.
        </div>
      ) : (
        <>
          {standaloneMcpEntries.length > 0 && (
            <div className="mcp-audit-strip" data-testid="transcript-mcp-audit-strip">
              <span className="inset-metric-label">RECENT COMPASS MCP TOOL ACTIONS</span>
              <div className="mcp-audit-list">
                {standaloneMcpEntries.map((entry) => (
                  <div key={entry.id} className="mcp-audit-row">
                    <span
                      className="mcp-tool-badge"
                      data-testid="transcript-mcp-badge"
                      title={entry.summary}
                    >
                      [mcp: {entry.toolName}]
                    </span>
                    <span className="mcp-audit-summary">{entry.summary}</span>
                    <span className="turn-time">{formatMessageTime(entry.createdAt)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {displayedMessages.map((msg) => {
            const isKid = msg.role === 'kid';
            const turnMcpEntries = !isKid ? badgesByMessageId.get(msg.id) ?? [] : [];
            return (
              <article key={msg.id} className={`sparky-turn ${isKid ? 'kid' : 'bot'}`}>
                <div className="sparky-turn-avatar">
                  {isKid ? (
                    activeChild?.avatarUrl ? (
                      <img
                        src={activeChild.avatarUrl}
                        alt={activeChild.displayName}
                        className="turn-avatar-img"
                      />
                    ) : (
                      <div className="turn-avatar-fallback">
                        {(activeChild?.displayName || 'E').slice(0, 1).toUpperCase()}
                      </div>
                    )
                  ) : (
                    <CompassEmblem size={28} active={config.enabled} />
                  )}
                </div>

                <div className="sparky-turn-content">
                  <div className="sparky-turn-body">
                    <div className="sparky-turn-text">
                      {renderSanitizedText(msg.textSanitized || '(Empty message)')}
                    </div>
                    <div className="sparky-turn-meta">
                      {msg.coinsAwarded > 0 && (
                        <span className="pill-badge pill-emerald">+{msg.coinsAwarded} Coins</span>
                      )}
                      {msg.status !== 'complete' && msg.status !== 'sent' && (
                        <span className="pill-badge pill-amber">{msg.status}</span>
                      )}
                      <span className="turn-time">{formatMessageTime(msg.createdAt)}</span>
                    </div>
                  </div>

                  {turnMcpEntries.length > 0 && (
                    <div className="mcp-turn-badges" data-testid="transcript-turn-mcp-badges">
                      {turnMcpEntries.map((entry) => (
                        <span
                          key={entry.id}
                          className="mcp-tool-badge"
                          data-testid="transcript-mcp-badge"
                          title={entry.summary}
                        >
                          [mcp: {entry.toolName}]
                        </span>
                      ))}
                    </div>
                  )}

                  {msg.attachments.length > 0 && (
                    <div className="attachment-strip" style={{ marginTop: 8 }}>
                      {msg.attachments.map((att, attIdx) =>
                        att.type === 'image' ? (
                          <a
                            key={`${msg.id}-att-${attIdx}`}
                            href={att.localUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="attachment-thumb-wrap"
                            title={att.caption || att.filename}
                          >
                            <img src={att.localUrl} alt={att.caption || att.filename} className="attachment-thumb" />
                            <span className="attachment-name">{att.filename}</span>
                          </a>
                        ) : (
                          <div key={`${msg.id}-att-${attIdx}`} className="attachment-thumb-wrap">
                            <audio controls src={att.localUrl} style={{ height: 28, maxWidth: 200 }} />
                            <span className="attachment-name">{att.filename}</span>
                          </div>
                        )
                      )}
                    </div>
                  )}

                  {!isKid && msg.suggestedReplies.length > 0 && (
                    <div className="sparky-followup-row">
                      {msg.suggestedReplies.map((reply, rIdx) => (
                        <span key={rIdx} className="sparky-followup-chip">
                          {reply}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </>
      )}
    </div>
  );

  // COMPACT MODE
  if (mode === 'compact') {
    return (
      <section
        className="panel-card sparky-hero-card"
        aria-label="Ask Compass Safety and Live Transcript"
        data-testid="compass-compact-card"
      >
        {renderHeroHeader()}

        {config.lastError && (
          <div className="alert-banner alert-amber" role="alert">
            <AlertTriangle size={15} />
            <span>
              <strong>Upstream Notice:</strong> {config.lastError}
            </span>
          </div>
        )}

        {renderTranscriptBox(true)}

        <div className="sparky-card-footer">
          <span className="muted-text">
            Live Transcript · Text-to-Speech Active · Safety Audit Verified · {transcriptCount} turns
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span className="muted-text mono-value">Last updated {lastSyncStr}</span>
            {onOpenFullConfig && (
              <button type="button" className="link-btn" onClick={onOpenFullConfig}>
                Full AI Config <ArrowRight size={13} />
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  // FULL MODE (Ask Compass Tab)
  return (
    <section
      className="panel-card sparky-full-card"
      aria-label="Ask Compass Full Configuration and Audit"
      data-testid="compass-full-card"
    >
      {renderHeroHeader()}

      <div className="telemetry-badges-row">
        <span className="pill-badge pill-slate">
          <Lock size={12} /> 1 Bot Exposed · All Others Hidden Server-Side
        </span>
        {activeCompanionId && (
          <span className="pill-badge pill-slate" title={`Active agentId: ${activeCompanionId}`}>
            Active Bot: <code style={{ marginLeft: 4 }}>{activeCompanionName}</code>
          </span>
        )}
        <span className={`pill-badge ${config.cliAvailable ? 'pill-emerald' : 'pill-amber'}`}>
          <Terminal size={12} />
          grok-bot-cli: {config.cliAvailable ? `Available ${config.cliVersion ?? ''}` : 'Not on PATH (Mock/RPC)'}
        </span>
      </div>

      {config.lastError && (
        <div className="alert-banner alert-amber" role="alert">
          <AlertTriangle size={15} />
          <span>
            <strong>Upstream Notice:</strong> {config.lastError}
          </span>
        </div>
      )}

      <div className={section === 'all' ? 'bento-two-col' : 'stack-col'}>
        {/* LEFT COLUMN */}
        {(section === 'all' || section === 'guardrails') && (
        <div className="stack-col">
          {/* Adapter Mode & Account Credentials */}
          <div className="sub-panel">
            <div className="sub-panel-header">
              <h3 className="sub-panel-title">
                <KeyRound size={14} /> Bridge Engine &amp; Parent Credentials
              </h3>
              <div className="panel-head-actions">
                {config.hasGatewayConfig && (
                  <span className="pill-badge pill-emerald" data-testid="grokbot-gateway-configured-badge">
                    <Globe size={11} /> Gateway Configured
                  </span>
                )}
                <span className={`pill-badge ${config.hasCredentials ? 'pill-emerald' : 'pill-slate'}`}>
                  {config.hasCredentials ? 'Token Stored' : 'No Token Stored'}
                </span>
              </div>
            </div>

            <div className="segmented-tabs" role="tablist" aria-label="Grok Bot Bridge Mode">
              <button
                type="button"
                role="tab"
                aria-selected={config.mode === 'mock'}
                className={`seg-tab-btn ${config.mode === 'mock' ? 'active' : ''}`}
                disabled={modeBusy}
                onClick={() => void handleSwitchMode('mock')}
              >
                <Sparkles size={13} /> Local Mock Mode
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={config.mode === 'live'}
                className={`seg-tab-btn ${config.mode === 'live' ? 'active' : ''}`}
                disabled={modeBusy}
                onClick={() => void handleSwitchMode('live')}
              >
                <Radio size={13} /> Live grok-bot-cli
              </button>
            </div>

            <div className="panel-actions-row" style={{ marginTop: 10 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowCredentials((v) => !v)}
                aria-expanded={showCredentials}
              >
                {showCredentials ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                Account Credentials
              </button>

              {(config.hasCredentials || config.hasGatewayConfig) && (
                <button
                  type="button"
                  className="btn btn-crimson-ghost btn-sm"
                  disabled={credBusy}
                  onClick={() => void handleDisconnectCredentials()}
                >
                  <Unlink size={13} />
                  Disconnect
                </button>
              )}
            </div>

            {showCredentials && (
              <form onSubmit={handleSaveCredentials} className="stack-col" style={{ marginTop: 10 }}>
                <div className="info-callout">
                  <Lock size={12} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                  Tokens and Gateway credentials are stored root-only in{' '}
                  <code>/etc/xploreos/grokbot.env</code> (mode <code>0600</code>) and are never
                  echoed back or readable by <code>kid</code>.
                </div>

                <label className="field-label">
                  Access Token / API Key {config.hasCredentials ? '(enter new token to rotate)' : ''}
                  <input
                    type="password"
                    className="field-input"
                    autoComplete="off"
                    value={accessTokenInput}
                    onChange={(e) => setAccessTokenInput(e.target.value)}
                    placeholder={
                      config.hasCredentials ? '•••••••••••••••• (stored on device)' : 'Paste token'
                    }
                  />
                </label>

                <label className="field-label">
                  Refresh Token (optional)
                  <input
                    type="password"
                    className="field-input"
                    autoComplete="off"
                    value={refreshTokenInput}
                    onChange={(e) => setRefreshTokenInput(e.target.value)}
                    placeholder={config.hasCredentials ? '•••••••••••••••• (optional)' : 'Paste refresh token'}
                  />
                </label>

                <label className="field-label">
                  Gateway URL (<code>GROK_BOT_GATEWAY_URL</code>, optional)
                  <input
                    type="url"
                    className="field-input"
                    autoComplete="off"
                    value={gatewayUrlInput}
                    onChange={(e) => setGatewayUrlInput(e.target.value)}
                    placeholder={config.gatewayUrl || 'https://gateway.example.com'}
                  />
                </label>

                <label className="field-label">
                  Gateway Token (<code>GROK_BOT_GATEWAY_TOKEN</code>, optional)
                  <input
                    type="password"
                    className="field-input"
                    autoComplete="off"
                    value={gatewayTokenInput}
                    onChange={(e) => setGatewayTokenInput(e.target.value)}
                    placeholder={
                      config.hasGatewayConfig
                        ? '•••••••••••••••• (gateway configured)'
                        : 'Paste gateway bearer token'
                    }
                  />
                </label>

                <button type="submit" className="btn btn-emerald btn-sm btn-block" disabled={credBusy}>
                  <KeyRound size={13} />
                  {credBusy ? 'Saving Credentials...' : 'Save Root-Only Credentials'}
                </button>
              </form>
            )}
          </div>

          {/* Companion Selection Quick Link */}
          <div className="sub-panel">
            <div className="sub-panel-header">
              <h3 className="sub-panel-title">
                <Bot size={14} /> Bot Roster &amp; Per-Child Selection
              </h3>
              <span className="pill-badge pill-slate">1 Visible · Others Blocked</span>
            </div>
            <p className="row-secondary-text" style={{ margin: 0 }}>
              Active companion for <strong>{activeChild?.displayName || 'Explorer'}</strong>:{' '}
              <strong>{activeCompanionName}</strong> (<code>{activeCompanionId}</code>). Manage
              the <code>xploreos-compass</code> skill pack, custom family rules, bot roster, or run
              Socratic &amp; MCP verification in <strong>Skill Packs</strong>.
            </p>
            {onManageBots && (
              <button
                type="button"
                className="btn btn-secondary btn-sm btn-block"
                onClick={onManageBots}
              >
                <Bot size={13} />
                Open Skill Packs &amp; Bots
                <ArrowRight size={13} />
              </button>
            )}
          </div>

          {/* Buddy Settings & Limits */}
          <form className="sub-panel" onSubmit={handleSaveBuddySettings}>
            <div className="sub-panel-header">
              <h3 className="sub-panel-title">
                <Sparkles size={14} /> Companion Settings &amp; Quotas
              </h3>
              {settingsDirty && <span className="pill-badge pill-amber">Unsaved</span>}
            </div>

            <div className="field-grid" style={{ marginBottom: 10 }}>
              <label className="field-label">
                Display Name
                <input
                  type="text"
                  className="field-input"
                  value={displayName}
                  onChange={(e) => {
                    setSettingsDirty(true);
                    setDisplayName(e.target.value);
                  }}
                  placeholder="Compass"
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
                  <option value="create">Create (Studio)</option>
                </select>
              </label>
            </div>

            <label className="field-label" style={{ marginBottom: 10 }}>
              <span className="field-label-spread">
                <span>Max Messages / Hour</span>
                <strong className="mono-value">{maxMessagesPerHour} msg/hr</strong>
              </span>
              <div className="pill-slider-row">
                <input
                  type="range"
                  className="pill-slider"
                  min={5}
                  max={60}
                  step={5}
                  value={maxMessagesPerHour}
                  onChange={(e) => {
                    setSettingsDirty(true);
                    setMaxMessagesPerHour(Number(e.target.value));
                  }}
                />
              </div>
            </label>

            <label className="field-label" style={{ marginBottom: 12 }}>
              <span className="field-label-spread">
                <span>Curiosity Coin Bonus</span>
                <span className="pill-badge pill-amber">
                  <Coins size={11} /> +{earnCoinsPerQuest} Coins
                </span>
              </span>
              <div className="inline-form-row pill-slider-row">
                <input
                  type="range"
                  className="pill-slider"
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
                  className="field-input field-input-sm"
                  style={{ width: 64, flexShrink: 0 }}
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

            <button type="submit" className="btn btn-emerald btn-sm btn-block" disabled={settingsBusy}>
              <Save size={13} />
              {settingsBusy ? 'Saving...' : 'Save Companion Settings'}
            </button>
          </form>
        </div>
        )}

        {/* RIGHT COLUMN */}
        <div className="stack-col">
          {/* Cloud-Side Hardening Checklist */}
          {(section === 'all' || section === 'guardrails') && (
          <div className="sub-panel">
            <div className="sub-panel-header">
              <h3 className="sub-panel-title">
                {allHardened ? <ShieldCheck size={14} /> : <ShieldAlert size={14} />}
                Cloud-Side Hardening Checklist
              </h3>
              <span className={`pill-badge ${allHardened ? 'pill-emerald' : 'pill-slate'}`}>
                {allHardened ? '4/4 Verified' : `${checkedCount}/4 Checked`}
              </span>
            </div>

            {showLiveAmberWarning && (
              <div className="alert-banner alert-amber" role="alert" style={{ marginBottom: 10 }}>
                <AlertTriangle size={15} />
                <span>
                  Only {checkedCount}/4 cloud-side safeguards confirmed. Verify all items before live access.
                </span>
              </div>
            )}

            <div className="compact-list">
              {HARDENING_ITEMS.map((item) => {
                const checked = config.cloudHardeningChecklist[item.key];
                const busy = hardeningBusyKey === item.key;
                return (
                  <label key={item.key} className={`hardening-row ${checked ? 'checked' : ''}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={busy}
                      onChange={() => void handleToggleHardening(item.key)}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="row-primary-text">{item.label}</div>
                      <div className="row-secondary-text">{item.detail}</div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
          )}

          {/* Full Transcript Audit Log */}
          {(section === 'all' || section === 'transcript') && (
          <div className="sub-panel" style={{ flex: 1 }}>
            <div className="sub-panel-header">
              <h3 className="sub-panel-title">
                <MessageSquareText size={14} /> Full Transcript Audit ({transcriptCount})
              </h3>
              <div className="panel-head-actions">
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={() => void loadFullTranscript(false)}
                  disabled={transcriptBusy}
                  aria-label="Refresh transcript log"
                >
                  <RefreshCw size={12} className={transcriptBusy ? 'spin' : ''} />
                </button>
                <button
                  type="button"
                  className="btn btn-crimson-ghost btn-xs"
                  disabled={clearBusy || transcript.length === 0}
                  onClick={() => void handleClearTranscript()}
                  data-testid="clear-grokbot-transcript-btn"
                >
                  <Trash2 size={12} />
                  {clearBusy ? 'Clearing...' : 'Clear History'}
                </button>
              </div>
            </div>

            {renderTranscriptBox(false)}
          </div>
          )}
        </div>
      </div>
    </section>
  );
};
