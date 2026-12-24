import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type {
  AppManifest,
  CoinLedgerEntry,
  DeviceControlsState,
  GamePackageSpec,
  GrokbotBotCreateInput,
  GrokbotChildAssignment,
  GrokbotCloudHardening,
  GrokbotConfig,
  GrokbotMessage,
  GrokbotRemoteAgent,
  GrokbotSkill,
  MailContact,
  PiggyBankStatus,
  QuarantinedMailItem,
  ShellWsEvent,
  SystemPolicies,
} from '@xploreos/shared';

export interface DeviceStatusSnapshot {
  online: boolean;
  hostname: string;
  platform: string;
  arch: string;
  uptimeSeconds: number;
  memoryRssMb: number;
  agentVersion: string;
  kidPort: number;
  adminPort: number;
  mcpEndpoint: string;
  mailMode: 'mock' | 'live';
  mailConnected: boolean;
  connectedShellClients: number;
  policies: SystemPolicies;
  deviceControls: DeviceControlsState;
}

export interface TelemetrySummarySnapshot {
  totalApps: number;
  visibleApps: number;
  totalContacts: number;
  quarantinedCount: number;
  pendingReviewCount: number;
  totalDeliveredMail: number;
  unreadMailCount: number;
  dailyEarnedCoins: number;
  dailySpentCoins: number;
  storiesSavedToday: number;
  totalDeskStories: number;
  totalDeskArt: number;
  sinkholeBlockedCount: number;
  recentSessions: Array<{
    id: number;
    appSlug: string;
    economyTier: string;
    startedAt: string;
    endedAt: string | null;
    activeMinutes: number;
    coinsDelta: number;
    status: string;
  }>;
}

export interface XploreOsStateBridge {
  getPiggyBankBalance: () => number;
  getPiggyBankStatus: () => PiggyBankStatus;
  getRecentLedger: (limit?: number) => CoinLedgerEntry[];
  addLedgerEntry: (delta: number, reasonType: string, note: string, appSlug?: string | null) => number;
  listApps: () => AppManifest[];
  upsertWebApp: (input: {
    slug: string;
    title: string;
    subtitle?: string;
    economyTier: 'learn' | 'create' | 'play';
    mode?: 'local-bundle' | 'remote-allowlist';
    entryUrl: string;
    allowedDomains?: string[];
    iconUrl?: string;
    earnCoinsPer15Min?: number;
    dailyEarnCap?: number;
    unlockCostCoins?: number;
    sessionBlockMinutes?: number;
    packageSpec?: Partial<GamePackageSpec>;
    platform?: string;
  }) => Promise<{ app: AppManifest; policyPath?: string }>;
  registerRetroGame: (input: {
    slug: string;
    title: string;
    subtitle?: string;
    engine: 'dosbox-x-win95' | 'wine98' | 'scummvm' | 'snes' | 'nes' | 'gba' | 'n64' | 'genesis' | 'psx';
    mediaPath: string;
    launchExe?: string;
    economyTier: 'learn' | 'create' | 'play';
    iconUrl?: string;
    earnCoinsPer15Min?: number;
    unlockCostCoins?: number;
    sessionBlockMinutes?: number;
    packageSpec?: Partial<GamePackageSpec>;
    platform?: string;
  }) => AppManifest;
  setAppVisibility: (slug: string, visible: boolean) => Promise<AppManifest | null>;
  configureAppEconomy: (input: {
    slug: string;
    economyTier?: 'learn' | 'create' | 'play';
    earnCoinsPer15Min?: number;
    dailyEarnCap?: number;
    unlockCostCoins?: number;
    sessionBlockMinutes?: number;
  }) => Promise<AppManifest | null>;
  getPolicies: () => SystemPolicies;
  updatePolicies: (patch: Partial<SystemPolicies>) => SystemPolicies;
  setChildDailyLimit: (
    profileId: string | undefined,
    minutes: number
  ) => { ok: boolean; error?: string; childName?: string; minutes?: number };
  listContacts: () => MailContact[];
  upsertContact: (input: {
    id?: string;
    displayName: string;
    emailAddress: string;
    avatarUrl?: string;
    alwaysReviewInbound?: boolean;
    alwaysReviewOutbound?: boolean;
    maxOutboundPerHour?: number;
  }) => MailContact;
  deleteContact: (id: string) => boolean;
  listQuarantineQueue: () => QuarantinedMailItem[];
  moderateQuarantinedMail: (
    messageId: string,
    action: 'approve_whitelist' | 'approve_once' | 'block',
    displayName?: string,
    profileId?: string
  ) => Promise<{ ok: boolean; status: string; message?: string }>;
  deliverParentPostcard: (
    fromName: string,
    subject: string,
    body: string,
    rewardCoins: number,
    profileId?: string
  ) => { id: string; unreadCount: number; profileId?: string };
  deliverWritingPrompt: (
    title: string,
    prompt: string,
    rewardCoins: number,
    fromPersonaName?: string,
    profileId?: string
  ) => { id: string; unreadCount: number; profileId?: string };
  getDeviceStatus: () => DeviceStatusSnapshot;
  getTelemetrySummary: () => Promise<TelemetrySummarySnapshot>;
  runSystemControl: (
    action: 'status' | 'sleep' | 'lock_screen' | 'sync_chromium_policy' | 'prune_backups' | 'reload_catalog'
  ) => Promise<Record<string, unknown>>;
  getGrokbotConfig: () => GrokbotConfig;
  updateGrokbotConfig: (input: {
    enabled?: boolean;
    mode?: 'live' | 'mock';
    allowedAgentId?: string;
    displayName?: string;
    avatarUrl?: string;
    economyTier?: 'learn' | 'create';
    maxMessagesPerHour?: number;
    earnCoinsPerQuest?: number;
    cloudHardeningChecklist?: Partial<GrokbotCloudHardening>;
  }) => Promise<GrokbotConfig>;
  getGrokbotTranscript: (limit?: number) => GrokbotMessage[];
  listGrokbotAgents?: (profileId?: string) => Promise<{
    mode: 'live' | 'mock';
    agents: GrokbotRemoteAgent[];
    allowedAgentId: string;
    activeCompanion: GrokbotChildAssignment;
    cliAvailable: boolean;
    cliVersion: string | null;
  }>;
  assignGrokbotBot?: (input: {
    profileId?: string;
    agentId?: string;
    displayName?: string;
    setAsDefault?: boolean;
    clearCustom?: boolean;
  }) => Promise<{
    config: GrokbotConfig;
    activeCompanion: GrokbotChildAssignment;
  }>;
  createGrokbotBot?: (input: GrokbotBotCreateInput) => Promise<{
    mode: 'live' | 'mock';
    bot: GrokbotRemoteAgent;
    agents: GrokbotRemoteAgent[];
    config: GrokbotConfig;
    activeCompanion?: GrokbotChildAssignment;
  }>;
  listGrokbotSkills?: () => Promise<{ mode: 'live' | 'mock'; skills: GrokbotSkill[] }>;
  getDeviceControls: () => DeviceControlsState;
  setDeviceControls: (input: {
    volumePercent?: number;
    muted?: boolean;
    brightnessPercent?: number;
    keyboardBacklightPercent?: number;
    wifiEnabled?: boolean;
  }) => Promise<DeviceControlsState>;
  enforceMaxVolume: (maxVolumePercent: number) => Promise<DeviceControlsState>;
  broadcastShellEvent: (event: ShellWsEvent) => void;
  setFreeExploreMode?: (enabled: boolean) => { freeExploreMode: boolean };
  setBedtimeOverride?: (overrideMinutes: number) => { bedtimeOverrideUntilMs: number };
  clearAllLocks?: (profileId?: string) => Promise<Record<string, unknown>>;
  unlockAppOverride?: (slug: string, durationMinutes?: number) => { unlockedSlugs: string[] };
  getTailscaleStatus?: () => Promise<Record<string, unknown>>;
  curriculum?: {
    getPlan: (profileId?: string) => Record<string, unknown>;
    propose: (input: {
      profileId?: string;
      toolName: string;
      args?: Record<string, unknown>;
    }) => Promise<{ ok: boolean; proposal?: unknown; data?: Record<string, unknown>; error?: string }>;
  };
}

export interface McpAuditEntry {
  toolName: string;
  plane: 'kid_tutor' | 'parent_store';
  ok: boolean;
  timestamp: string;
  summary?: string;
}

const AUDIT_RING_MAX = 200;
const auditRing: McpAuditEntry[] = [];

export function recordMcpAudit(entry: Omit<McpAuditEntry, 'timestamp'>): void {
  auditRing.push({ ...entry, timestamp: new Date().toISOString() });
  if (auditRing.length > AUDIT_RING_MAX) {
    auditRing.splice(0, auditRing.length - AUDIT_RING_MAX);
  }
}

export function getRecentMcpAudits(limit = 50): McpAuditEntry[] {
  const n = Math.max(1, Math.min(AUDIT_RING_MAX, Math.floor(limit)));
  return auditRing.slice(-n);
}

export function textToolResult(text: string) {
  return { content: [{ type: 'text' as const, text }] };
}

export function errorToolResult(text: string) {
  return { isError: true, content: [{ type: 'text' as const, text }] };
}

export function registerCoreMcpResources(mcp: McpServer, bridge: XploreOsStateBridge): void {
  mcp.resource('device-status', 'xploreos://device/status', async (uri) => ({
    contents: [
      {
        uri: uri.href,
        mimeType: 'application/json',
        text: JSON.stringify(bridge.getDeviceStatus(), null, 2),
      },
    ],
  }));

  mcp.resource('apps-catalog', 'xploreos://apps/catalog', async (uri) => ({
    contents: [
      {
        uri: uri.href,
        mimeType: 'application/json',
        text: JSON.stringify(bridge.listApps(), null, 2),
      },
    ],
  }));

  mcp.resource('economy-piggybank', 'xploreos://economy/piggybank', async (uri) => ({
    contents: [
      {
        uri: uri.href,
        mimeType: 'application/json',
        text: JSON.stringify(
          {
            ...bridge.getPiggyBankStatus(),
            recentLedger: bridge.getRecentLedger(20),
          },
          null,
          2
        ),
      },
    ],
  }));

  mcp.resource('mail-quarantine', 'xploreos://mail/quarantine', async (uri) => ({
    contents: [
      {
        uri: uri.href,
        mimeType: 'application/json',
        text: JSON.stringify(bridge.listQuarantineQueue(), null, 2),
      },
    ],
  }));

  mcp.resource('mail-contacts', 'xploreos://mail/contacts', async (uri) => ({
    contents: [
      {
        uri: uri.href,
        mimeType: 'application/json',
        text: JSON.stringify(bridge.listContacts(), null, 2),
      },
    ],
  }));

  mcp.resource('telemetry-summary', 'xploreos://telemetry/summary', async (uri) => ({
    contents: [
      {
        uri: uri.href,
        mimeType: 'application/json',
        text: JSON.stringify(await bridge.getTelemetrySummary(), null, 2),
      },
    ],
  }));

  mcp.resource('grokbot-transcript', 'xploreos://grokbot/transcript', async (uri) => {
    const messages = bridge.getGrokbotTranscript(60);
    return {
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify(
            {
              config: bridge.getGrokbotConfig(),
              messageCount: messages.length,
              messages,
            },
            null,
            2
          ),
        },
      ],
    };
  });
}
