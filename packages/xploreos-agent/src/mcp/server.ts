import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  GrokbotAvatarColorSchema,
  GrokbotAvatarShapeSchema,
  type ActivePlaySession,
  type AppManifest,
  type CoinLedgerEntry,
  type DeviceControlsState,
  type GamePackageSpec,
  type GrokbotBotCreateInput,
  type GrokbotChildAssignment,
  type GrokbotCloudHardening,
  type GrokbotConfig,
  type GrokbotMessage,
  type GrokbotRemoteAgent,
  type GrokbotSkill,
  type MailContact,
  type PiggyBankStatus,
  type QuarantinedMailItem,
  type ShellWsEvent,
  type SystemPolicies,
} from '@xploreos/shared';
import type { EarnedPlayEngine } from '../services/economy.js';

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

export function createXploreOsMcpServer(
  bridge: XploreOsStateBridge,
  economy: EarnedPlayEngine
): McpServer {
  const mcp = new McpServer({ name: 'xploreos-control-plane', version: '0.2.0' });

  // =========================================================================
  // 7 MCP RESOURCES (xploreos://*)
  // =========================================================================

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

  // =========================================================================
  // 16 MCP TOOLS
  // =========================================================================

  // 1. deploy_webapp
  mcp.tool(
    'deploy_webapp',
    'Register or update a sandboxed learning, creation, or play HTML5/remote-allowlist web app on XploreOS Launchpad',
    {
      slug: z.string().regex(/^[a-z0-9-]+$/),
      title: z.string().min(1),
      subtitle: z.string().optional(),
      economyTier: z.enum(['learn', 'create', 'play']),
      mode: z.enum(['local-bundle', 'remote-allowlist']).optional(),
      entryUrl: z.string().min(1),
      allowedDomains: z.array(z.string()).default([]),
      iconUrl: z.string().optional(),
      earnCoinsPer15Min: z.number().int().nonnegative().default(15),
      dailyEarnCap: z.number().int().nonnegative().default(60),
      unlockCostCoins: z.number().int().nonnegative().default(0),
      sessionBlockMinutes: z.number().int().positive().default(15),
    },
    async (input) => {
      const { app, policyPath } = await bridge.upsertWebApp(input);
      bridge.broadcastShellEvent({ type: 'CATALOG_UPDATED', slug: app.slug });
      return {
        content: [
          {
            type: 'text',
            text: `Deployed web app "${app.title}" (${app.slug}, tier=${app.economyTier}).${policyPath ? ` Chromium policy synced to ${policyPath}.` : ''}`,
          },
        ],
      };
    }
  );

  // 2. register_retro_game
  mcp.tool(
    'register_retro_game',
    'Register a classic CD-ROM or retro edutainment game (DOSBox-X Win95, Wine98, or ScummVM) into XploreOS Launchpad',
    {
      slug: z.string().regex(/^[a-z0-9-]+$/),
      title: z.string().min(1),
      subtitle: z.string().optional(),
      engine: z.enum(['dosbox-x-win95', 'wine98', 'scummvm']),
      mediaPath: z.string().min(1),
      launchExe: z.string().optional(),
      economyTier: z.enum(['learn', 'create', 'play']).default('learn'),
      iconUrl: z.string().optional(),
      earnCoinsPer15Min: z.number().int().nonnegative().default(15),
      unlockCostCoins: z.number().int().nonnegative().default(0),
      sessionBlockMinutes: z.number().int().positive().default(15),
    },
    async (input) => {
      const app = bridge.registerRetroGame(input);
      bridge.broadcastShellEvent({ type: 'CATALOG_UPDATED', slug: app.slug });
      return {
        content: [
          {
            type: 'text',
            text: `Registered retro game "${app.title}" (${app.slug}) on ${input.engine}.`,
          },
        ],
      };
    }
  );

  // 3. set_app_visibility
  mcp.tool(
    'set_app_visibility',
    'Show or hide an installed app on the XploreOS Launchpad shelf',
    {
      slug: z.string().min(1),
      visible: z.boolean(),
    },
    async ({ slug, visible }) => {
      const app = await bridge.setAppVisibility(slug, visible);
      if (!app) {
        return { isError: true, content: [{ type: 'text', text: `App "${slug}" not found.` }] };
      }
      bridge.broadcastShellEvent({ type: 'CATALOG_UPDATED', slug });
      return {
        content: [
          {
            type: 'text',
            text: `Set "${app.title}" (${slug}) visibility to ${visible ? 'visible' : 'hidden'}.`,
          },
        ],
      };
    }
  );

  // 4. configure_app_economy
  mcp.tool(
    'configure_app_economy',
    'Configure an app economy tier, coin earn rate, daily earn cap, or play unlock cost',
    {
      slug: z.string().min(1),
      economyTier: z.enum(['learn', 'create', 'play']).optional(),
      earnCoinsPer15Min: z.number().int().nonnegative().optional(),
      dailyEarnCap: z.number().int().nonnegative().optional(),
      unlockCostCoins: z.number().int().nonnegative().optional(),
      sessionBlockMinutes: z.number().int().positive().optional(),
    },
    async (input) => {
      const app = await bridge.configureAppEconomy(input);
      if (!app) {
        return { isError: true, content: [{ type: 'text', text: `App "${input.slug}" not found.` }] };
      }
      bridge.broadcastShellEvent({ type: 'CATALOG_UPDATED', slug: app.slug });
      return {
        content: [
          {
            type: 'text',
            text: `Updated economy for "${app.title}" (${app.slug}): tier=${app.economyTier}, earn=${app.earnCoinsPer15Min}/15m, unlockCost=${app.unlockCostCoins}.`,
          },
        ],
      };
    }
  );

  // 5. adjust_piggybank_coins
  mcp.tool(
    'adjust_piggybank_coins',
    'Award or deduct Magic Coins in the XploreOS Piggy Bank with optional on-screen TTS announcement',
    {
      delta: z.number().int(),
      note: z.string().min(1),
      announceOnScreenTts: z.boolean().default(true),
    },
    async ({ delta, note, announceOnScreenTts }) => {
      const updated = bridge.addLedgerEntry(
        delta,
        delta >= 0 ? 'PARENT_REWARD' : 'PARENT_DEDUCT',
        note
      );
      bridge.broadcastShellEvent({
        type: 'COINS_UPDATED',
        balance: updated,
        delta,
        note,
        announceTts: announceOnScreenTts,
      });
      if (announceOnScreenTts) {
        const prefix = delta >= 0 ? `You earned ${delta} bonus coins!` : `${Math.abs(delta)} coins adjusted.`;
        bridge.broadcastShellEvent({
          type: 'SCREEN_BANNER',
          message: `${prefix} ${note}`,
          speakTts: true,
        });
        economy.speakOfflineTts(`${prefix} ${note}`);
      }
      return {
        content: [{ type: 'text', text: `Piggy Bank balance is now ${updated} coins (delta ${delta >= 0 ? '+' : ''}${delta}: ${note}).` }],
      };
    }
  );

  // 6. adjust_screen_time
  mcp.tool(
    'adjust_screen_time',
    'Resume a SIGSTOP-frozen play session with bonus minutes, freeze an active session, or update bedtime and volume. dailyScreenLimitMinutes applies to one child (profileId, or the signed-in child) and is not a device-wide cap.',
    {
      action: z.enum(['resume_play', 'freeze_play', 'set_policies']),
      bonusMinutes: z.number().int().positive().max(120).optional(),
      bedtimeStart: z.string().regex(/^\d{2}:\d{2}$/).optional(),
      bedtimeEnd: z.string().regex(/^\d{2}:\d{2}$/).optional(),
      maxVolumePercent: z.number().int().min(0).max(100).optional(),
      dailyScreenLimitMinutes: z.number().int().min(10).max(480).optional(),
      profileId: z.string().optional(),
    },
    async (input) => {
      if (input.action === 'resume_play') {
        const mins = input.bonusMinutes ?? 15;
        const session: ActivePlaySession | null = economy.resumePlaySession(mins);
        bridge.broadcastShellEvent({ type: 'PLAY_RESUMED', session });
        return {
          content: [
            {
              type: 'text',
              text: session
                ? `Resumed "${session.appTitle}" with +${mins} bonus minutes.`
                : `Broadcast PLAY_RESUMED (+${mins}m); no paused play session was currently frozen.`,
            },
          ],
        };
      }
      if (input.action === 'freeze_play') {
        const session = economy.freezePlaySession('pie-patrol', 'PIE PATROL');
        if (session) {
          bridge.broadcastShellEvent({ type: 'PLAY_FROZEN', session });
        }
        return {
          content: [
            {
              type: 'text',
              text: session
                ? `Frozen active play session "${session.appTitle}" safely in RAM.`
                : 'No play session to freeze.',
            },
          ],
        };
      }
      const policies = bridge.updatePolicies({
        ...(input.bedtimeStart ? { bedtimeStart: input.bedtimeStart } : {}),
        ...(input.bedtimeEnd ? { bedtimeEnd: input.bedtimeEnd } : {}),
        ...(input.maxVolumePercent !== undefined ? { maxVolumePercent: input.maxVolumePercent } : {}),
      });
      bridge.broadcastShellEvent({ type: 'POLICIES_UPDATED', policies });
      if (input.maxVolumePercent !== undefined) {
        const controls = await bridge.enforceMaxVolume(policies.maxVolumePercent);
        bridge.broadcastShellEvent({ type: 'DEVICE_CONTROLS_UPDATED', controls });
      }
      let childNote = '';
      if (input.dailyScreenLimitMinutes !== undefined) {
        const childLimit = bridge.setChildDailyLimit(input.profileId, input.dailyScreenLimitMinutes);
        childNote = childLimit.ok
          ? ` ${childLimit.childName}'s daily limit is ${childLimit.minutes}m (this child only).`
          : ` Child limit was not saved: ${childLimit.error ?? 'unknown error'}.`;
      }
      return {
        content: [
          {
            type: 'text',
            text: `Updated device policies: bedtime ${policies.bedtimeStart}-${policies.bedtimeEnd}, maxVolume=${policies.maxVolumePercent}%.${childNote}`,
          },
        ],
      };
    }
  );

  // 7. manage_mail_contact
  mcp.tool(
    'manage_mail_contact',
    'Add, update, or remove a family member on the Clubhouse Mail sender allowlist',
    {
      action: z.enum(['upsert', 'delete']),
      id: z.string().optional(),
      displayName: z.string().optional(),
      emailAddress: z.string().optional(),
      avatarUrl: z.string().optional(),
      alwaysReviewInbound: z.boolean().optional(),
      alwaysReviewOutbound: z.boolean().optional(),
      maxOutboundPerHour: z.number().int().positive().max(20).optional(),
    },
    async (input) => {
      if (input.action === 'delete') {
        if (!input.id) {
          return { isError: true, content: [{ type: 'text', text: 'Contact id is required to delete.' }] };
        }
        const deleted = bridge.deleteContact(input.id);
        bridge.broadcastShellEvent({ type: 'MAIL_UPDATED' });
        return {
          content: [
            {
              type: 'text',
              text: deleted ? `Removed contact "${input.id}" from allowlist.` : `Contact "${input.id}" not found.`,
            },
          ],
        };
      }
      if (!input.displayName || !input.emailAddress) {
        return {
          isError: true,
          content: [{ type: 'text', text: 'displayName and emailAddress are required for upsert.' }],
        };
      }
      const contact = bridge.upsertContact({
        id: input.id,
        displayName: input.displayName,
        emailAddress: input.emailAddress,
        avatarUrl: input.avatarUrl,
        alwaysReviewInbound: input.alwaysReviewInbound,
        alwaysReviewOutbound: input.alwaysReviewOutbound,
        maxOutboundPerHour: input.maxOutboundPerHour,
      });
      bridge.broadcastShellEvent({ type: 'MAIL_UPDATED' });
      return {
        content: [
          {
            type: 'text',
            text: `Saved family contact "${contact.displayName}" <${contact.emailAddress}> (id=${contact.id}).`,
          },
        ],
      };
    }
  );

  // 8. moderate_quarantined_mail
  mcp.tool(
    'moderate_quarantined_mail',
    'Approve (optionally whitelisting the sender), approve once, or block a quarantined or pending-review Clubhouse Mail item',
    {
      messageId: z.string().min(1),
      action: z.enum(['approve_whitelist', 'approve_once', 'block']),
      displayName: z.string().optional(),
      profileId: z.string().optional(),
    },
    async ({ messageId, action, displayName, profileId }) => {
      const result = await bridge.moderateQuarantinedMail(messageId, action, displayName, profileId);
      if (!result.ok) {
        return { isError: true, content: [{ type: 'text', text: result.message ?? `Message "${messageId}" not found.` }] };
      }
      return {
        content: [
          {
            type: 'text',
            text: `Moderated mail ${messageId}: action=${action} -> status=${result.status}.`,
          },
        ],
      };
    }
  );

  // 9. send_parent_postcard
  mcp.tool(
    'send_parent_postcard',
    'Deliver an illustrated quest postcard directly into Clubhouse Mail with an optional Magic Coin bounty',
    {
      fromPersonaName: z.string().default('Dad'),
      subject: z.string().min(1),
      messageText: z.string().min(1),
      rewardCoins: z.number().int().nonnegative().default(10),
      profileId: z.string().optional(),
    },
    async ({ fromPersonaName, subject, messageText, rewardCoins, profileId }) => {
      const delivered = bridge.deliverParentPostcard(
        fromPersonaName,
        subject,
        messageText,
        rewardCoins,
        profileId
      );
      bridge.broadcastShellEvent({
        type: 'MAIL_UPDATED',
        unreadCount: delivered.unreadCount,
        profileId: delivered.profileId,
      });
      return {
        content: [
          {
            type: 'text',
            text: `Delivered postcard "${subject}" from ${fromPersonaName} (id=${delivered.id}, rewardCoins=${rewardCoins}).`,
          },
        ],
      };
    }
  );

  // 10. send_writing_prompt
  mcp.tool(
    'send_writing_prompt',
    'Send a Story Writer creative prompt both to Clubhouse Mail and live onto the XploreOS desktop shell',
    {
      title: z.string().min(1),
      prompt: z.string().min(1),
      rewardCoins: z.number().int().nonnegative().default(10),
      fromPersonaName: z.string().default('Mom'),
      profileId: z.string().optional(),
    },
    async ({ title, prompt, rewardCoins, fromPersonaName, profileId }) => {
      const delivered = bridge.deliverWritingPrompt(
        title,
        prompt,
        rewardCoins,
        fromPersonaName,
        profileId
      );
      bridge.broadcastShellEvent({
        type: 'WRITING_PROMPT',
        title,
        prompt,
        rewardCoins,
      });
      bridge.broadcastShellEvent({
        type: 'MAIL_UPDATED',
        unreadCount: delivered.unreadCount,
        profileId: delivered.profileId,
      });
      return {
        content: [
          {
            type: 'text',
            text: `Sent Story Writer prompt "${title}" (id=${delivered.id}, +${rewardCoins} coins) to shell and Clubhouse Mail.`,
          },
        ],
      };
    }
  );

  // 11. send_screen_message
  mcp.tool(
    'send_screen_message',
    'Display a warm top-screen announcement banner on XploreOS and optionally read it aloud via offline TTS',
    {
      message: z.string().min(1).max(300),
      speakTts: z.boolean().default(true),
    },
    async ({ message, speakTts }) => {
      bridge.broadcastShellEvent({
        type: 'SCREEN_BANNER',
        message,
        speakTts,
      });
      if (speakTts) {
        economy.speakOfflineTts(message);
      }
      return {
        content: [{ type: 'text', text: `Broadcast screen banner: "${message}" (speakTts=${speakTts}).` }],
      };
    }
  );

  // 12. system_control
  mcp.tool(
    'system_control',
    'Execute safe XploreOS appliance control actions (status, sleep, lock_screen, sync_chromium_policy, prune_backups, reload_catalog)',
    {
      action: z.enum([
        'status',
        'sleep',
        'lock_screen',
        'sync_chromium_policy',
        'prune_backups',
        'reload_catalog',
      ]),
    },
    async ({ action }) => {
      const result = await bridge.runSystemControl(action);
      return {
        content: [{ type: 'text', text: JSON.stringify({ action, ...result }, null, 2) }],
      };
    }
  );

  // 13. configure_grokbot_buddy
  mcp.tool(
    'configure_grokbot_buddy',
    'Configure the single-bot Grok Bot AI Buddy pinned for the child (mode, allowedAgentId, displayName, economyTier, hourly cap, curiosity coin bonus, and cloud hardening checklist)',
    {
      enabled: z.boolean().optional(),
      mode: z.enum(['live', 'mock']).optional(),
      allowedAgentId: z.string().min(1).max(128).optional(),
      displayName: z.string().min(1).max(48).optional(),
      avatarUrl: z.string().min(1).optional(),
      economyTier: z.enum(['learn', 'create']).optional(),
      maxMessagesPerHour: z.number().int().positive().max(120).optional(),
      earnCoinsPerQuest: z.number().int().nonnegative().max(25).optional(),
      cloudHardeningChecklist: z
        .object({
          noVaultPayments: z.boolean().optional(),
          noPersonalConnectors: z.boolean().optional(),
          noLocalExec: z.boolean().optional(),
          kidSafePrompt: z.boolean().optional(),
        })
        .optional(),
    },
    async (input) => {
      const updated = await bridge.updateGrokbotConfig(input);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ ok: true, config: updated }, null, 2),
          },
        ],
      };
    }
  );

  // 14. get_grokbot_transcript
  mcp.tool(
    'get_grokbot_transcript',
    'Read the CDR-sanitized conversation transcript and current single-bot configuration for the child AI Buddy',
    {
      limit: z.number().int().positive().max(200).default(40),
    },
    async ({ limit }) => {
      const messages = bridge.getGrokbotTranscript(limit);
      return {
        content: [
          {
            type: 'text',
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
    }
  );

  // 15. set_grokbot_enabled
  mcp.tool(
    'set_grokbot_enabled',
    'Instantly enable or pause the child AI Buddy on XploreOS',
    {
      enabled: z.boolean(),
    },
    async ({ enabled }) => {
      const updated = await bridge.updateGrokbotConfig({ enabled });
      return {
        content: [
          {
            type: 'text',
            text: `AI Buddy "${updated.displayName}" is now ${updated.enabled ? 'ENABLED' : 'PAUSED'} (mode=${updated.mode}, pinned=${updated.allowedAgentId}).`,
          },
        ],
      };
    }
  );

  // 16. set_device_controls
  mcp.tool(
    'set_device_controls',
    'Adjust XploreOS hardware device controls: volume (clamped to Parent maxVolumePercent ceiling), mute, display brightness (clamped 15-100%), keyboard backlight (0-100%), or Wi-Fi radio',
    {
      volumePercent: z.number().int().min(0).max(100).optional(),
      muted: z.boolean().optional(),
      brightnessPercent: z.number().int().min(0).max(100).optional(),
      keyboardBacklightPercent: z.number().int().min(0).max(100).optional(),
      wifiEnabled: z.boolean().optional(),
    },
    async (input) => {
      const controls = await bridge.setDeviceControls(input);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ ok: true, controls }, null, 2),
          },
        ],
      };
    }
  );

  // 17. master_override
  mcp.tool(
    'master_override',
    'Parent master override: clear all locks, toggle Free Explore Mode, override bedtime, or unlock Play-tier apps immediately',
    {
      action: z.enum(['clear_all_locks', 'set_free_explore', 'override_bedtime', 'unlock_app']),
      enabled: z.boolean().optional(),
      overrideMinutes: z.number().int().min(0).max(720).optional(),
      slug: z.string().optional(),
      durationMinutes: z.number().int().min(1).max(480).optional(),
      profileId: z.string().optional(),
    },
    async (input) => {
      if (input.action === 'clear_all_locks' && bridge.clearAllLocks) {
        const res = await bridge.clearAllLocks(input.profileId);
        return { content: [{ type: 'text', text: JSON.stringify({ ok: true, ...res }, null, 2) }] };
      }
      if (input.action === 'set_free_explore' && bridge.setFreeExploreMode) {
        const res = bridge.setFreeExploreMode(Boolean(input.enabled));
        return { content: [{ type: 'text', text: JSON.stringify({ ok: true, ...res }, null, 2) }] };
      }
      if (input.action === 'override_bedtime' && bridge.setBedtimeOverride) {
        const res = bridge.setBedtimeOverride(input.overrideMinutes ?? 120);
        return { content: [{ type: 'text', text: JSON.stringify({ ok: true, ...res }, null, 2) }] };
      }
      if (input.action === 'unlock_app' && bridge.unlockAppOverride) {
        const res = bridge.unlockAppOverride(input.slug ?? '*', input.durationMinutes ?? 60);
        return { content: [{ type: 'text', text: JSON.stringify({ ok: true, ...res }, null, 2) }] };
      }
      return { content: [{ type: 'text', text: JSON.stringify({ ok: false, error: 'Unsupported override action' }) }] };
    }
  );

  // 18. list_grokbot_agents
  mcp.tool(
    'list_grokbot_agents',
    'List available Grok Bot AI companions (and optionally shared skills) along with the household default and active companion for a child profile',
    {
      profileId: z.string().optional(),
      includeSkills: z.boolean().optional(),
    },
    async ({ profileId, includeSkills }) => {
      if (!bridge.listGrokbotAgents) {
        return {
          isError: true,
          content: [{ type: 'text', text: 'Grok Bot companion listing is not configured on this device.' }],
        };
      }
      try {
        const result = await bridge.listGrokbotAgents(profileId);
        let skills: GrokbotSkill[] | undefined;
        if (includeSkills && bridge.listGrokbotSkills) {
          const skillRes = await bridge.listGrokbotSkills().catch(() => null);
          if (skillRes) skills = skillRes.skills;
        }
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                { ok: true, ...result, ...(skills !== undefined ? { skills } : {}) },
                null,
                2
              ),
            },
          ],
        };
      } catch (err) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: err instanceof Error ? err.message : 'Failed to list Grok Bot companions',
            },
          ],
        };
      }
    }
  );

  // 19. select_grokbot_companion
  mcp.tool(
    'select_grokbot_companion',
    'Pin a Grok Bot AI companion as the household default, assign a specific companion to a child profile, or clear a child custom override',
    {
      agentId: z.string().max(128).optional(),
      profileId: z.string().optional(),
      displayName: z.string().min(1).max(48).optional(),
      setAsDefault: z.boolean().optional(),
      clearCustom: z.boolean().optional(),
    },
    async (input) => {
      if (!bridge.assignGrokbotBot) {
        return {
          isError: true,
          content: [{ type: 'text', text: 'Grok Bot companion assignment is not configured on this device.' }],
        };
      }
      try {
        const result = await bridge.assignGrokbotBot(input);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ ok: true, ...result }, null, 2),
            },
          ],
        };
      } catch (err) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: err instanceof Error ? err.message : 'Failed to assign Grok Bot companion',
            },
          ],
        };
      }
    }
  );

  // 20. create_grokbot_bot
  mcp.tool(
    'create_grokbot_bot',
    'Create a new Grok Bot AI companion with custom name, title, instructions (description), avatar shape and color, and optionally assign it immediately',
    {
      name: z.string().min(1).max(64),
      title: z.string().max(80).optional(),
      description: z.string().max(2000).optional(),
      avatarShape: GrokbotAvatarShapeSchema.optional(),
      avatarColor: GrokbotAvatarColorSchema.optional(),
      assignToProfileId: z.string().optional(),
      setAsDefault: z.boolean().optional(),
    },
    async (input) => {
      if (!bridge.createGrokbotBot) {
        return {
          isError: true,
          content: [{ type: 'text', text: 'Grok Bot companion creation is not configured on this device.' }],
        };
      }
      try {
        const result = await bridge.createGrokbotBot(input);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ ok: true, ...result }, null, 2),
            },
          ],
        };
      } catch (err) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: err instanceof Error ? err.message : 'Failed to create Grok Bot companion',
            },
          ],
        };
      }
    }
  );

  // =========================================================================
  // PLANE B CURRICULUM STORE & 41-WEEK PLANNER (`mcp:parent_store`)
  // All mutating tools stage a ScheduleMutationDiff proposal and NEVER mutate
  // enrollments or academic weeks until the parent explicitly applies them.
  // =========================================================================

  mcp.resource('curriculum-plan', 'xploreos://curriculum/plan', async (uri) => ({
    contents: [
      {
        uri: uri.href,
        mimeType: 'application/json',
        text: JSON.stringify(bridge.curriculum ? bridge.curriculum.getPlan() : { configured: false }, null, 2),
      },
    ],
  }));

  const runParentCurriculumTool = async (
    toolName: string,
    profileId: string | undefined,
    args: Record<string, unknown>
  ) => {
    if (!bridge.curriculum) {
      return {
        isError: true,
        content: [{ type: 'text' as const, text: 'Curriculum store is not configured on this Device.' }],
      };
    }
    try {
      const res = await bridge.curriculum.propose({ profileId, toolName, args });
      if (!res.ok) {
        return {
          isError: true,
          content: [{ type: 'text' as const, text: res.error ?? `Failed to run ${toolName}` }],
        };
      }
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(res, null, 2) }],
      };
    } catch (err) {
      return {
        isError: true,
        content: [{ type: 'text' as const, text: err instanceof Error ? err.message : `Failed to run ${toolName}` }],
      };
    }
  };

  mcp.tool(
    'store.search_catalog',
    'Search the XploreOS Curriculum Store kits and courses by subject, grade band, or keyword',
    {
      profileId: z.string().optional(),
      q: z.string().optional(),
      subject: z.string().optional(),
      grade: z.string().optional(),
    },
    async ({ profileId, q, subject, grade }) =>
      runParentCurriculumTool('store.search_catalog', profileId, { q, subject, grade })
  );

  mcp.tool(
    'store.enroll',
    'Stage enrolling a child in a curriculum kit, catalog course, or custom physical book/kit (requires parent Apply)',
    {
      profileId: z.string().optional(),
      kitId: z.string().optional(),
      courseId: z.string().optional(),
      title: z.string().optional(),
      weeklyPace: z.number().nonnegative().optional(),
      weekdays: z.array(z.enum(['mon', 'tue', 'wed', 'thu', 'fri'])).optional(),
      rewardCoins: z.number().int().min(0).max(25).optional(),
      startDate: z.string().optional(),
      breakWeeks: z.array(z.number().int().positive()).optional(),
      customCourse: z
        .object({
          title: z.string().min(1),
          subject: z.string().optional(),
          totalUnits: z.number().int().positive().nullable().optional(),
          unitLabel: z.string().optional(),
          weeklyPace: z.number().nonnegative().optional(),
          weekdays: z.array(z.enum(['mon', 'tue', 'wed', 'thu', 'fri'])).optional(),
        })
        .optional(),
    },
    async ({ profileId, ...args }) => runParentCurriculumTool('store.enroll', profileId, args)
  );

  mcp.tool(
    'store.unenroll',
    'Stage removing an enrolled course from a child plan (requires parent Apply)',
    {
      profileId: z.string().optional(),
      enrollmentId: z.string().optional(),
      courseId: z.string().optional(),
      title: z.string().optional(),
    },
    async ({ profileId, ...args }) => runParentCurriculumTool('store.unenroll', profileId, args)
  );

  mcp.tool(
    'store.parse_curriculum_plan',
    'Parse a Timberdoodle Scheduler PDF (base64 or bundled fixture) and stage a 41-week import proposal (requires parent Apply)',
    {
      profileId: z.string().optional(),
      filename: z.string().optional(),
      pdfBase64: z.string().optional(),
    },
    async ({ profileId, ...args }) => runParentCurriculumTool('store.parse_curriculum_plan', profileId, args)
  );

  mcp.tool(
    'schedule.set_break',
    'Stage toggling one or more academic weeks as break weeks and reflowing finite courses (requires parent Apply)',
    {
      profileId: z.string().optional(),
      weekNumber: z.number().int().min(1).max(60).optional(),
      weeks: z.array(z.number().int().min(1).max(60)).optional(),
      isBreakWeek: z.boolean().default(true),
      reason: z.string().optional(),
    },
    async ({ profileId, ...args }) => runParentCurriculumTool('schedule.set_break', profileId, args)
  );

  mcp.tool(
    'schedule.balance_days',
    'Stage rebalancing flexible courses across Monday–Friday to smooth heavy weekdays (requires parent Apply)',
    {
      profileId: z.string().optional(),
    },
    async ({ profileId }) => runParentCurriculumTool('schedule.balance_days', profileId, {})
  );

  mcp.tool(
    'schedule.queue_projects',
    'Stage reordering sequential Friday craft projects in the project slot (requires parent Apply)',
    {
      profileId: z.string().optional(),
      order: z.array(z.string().min(1)).min(1),
    },
    async ({ profileId, order }) => runParentCurriculumTool('schedule.queue_projects', profileId, { order })
  );

  mcp.tool(
    'curriculum.analyze_telemetry',
    'Analyze a child profile pacing telemetry across active courses and weekday load',
    {
      profileId: z.string().optional(),
    },
    async ({ profileId }) => runParentCurriculumTool('curriculum.analyze_telemetry', profileId, {})
  );

  return mcp;
}
