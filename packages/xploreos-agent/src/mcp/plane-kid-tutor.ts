import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { ActivePlaySession } from '@xploreos/shared';
import type { EarnedPlayEngine } from '../services/economy.js';
import {
  errorToolResult,
  recordMcpAudit,
  textToolResult,
  type XploreOsStateBridge,
} from './audit-logger.js';

export function registerKidTutorMcpTools(
  mcp: McpServer,
  bridge: XploreOsStateBridge,
  economy: EarnedPlayEngine
): void {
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
      recordMcpAudit({ toolName: 'deploy_webapp', plane: 'kid_tutor', ok: true, summary: app.slug });
      return textToolResult(
        `Deployed web app "${app.title}" (${app.slug}, tier=${app.economyTier}).${policyPath ? ` Chromium policy synced to ${policyPath}.` : ''}`
      );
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
      recordMcpAudit({ toolName: 'register_retro_game', plane: 'kid_tutor', ok: true, summary: app.slug });
      return textToolResult(`Registered retro game "${app.title}" (${app.slug}) on ${input.engine}.`);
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
      if (!app) return errorToolResult(`App "${slug}" not found.`);
      bridge.broadcastShellEvent({ type: 'CATALOG_UPDATED', slug });
      recordMcpAudit({ toolName: 'set_app_visibility', plane: 'kid_tutor', ok: true, summary: `${slug}:${visible}` });
      return textToolResult(`Set "${app.title}" (${slug}) visibility to ${visible ? 'visible' : 'hidden'}.`);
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
      if (!app) return errorToolResult(`App "${input.slug}" not found.`);
      bridge.broadcastShellEvent({ type: 'CATALOG_UPDATED', slug: app.slug });
      recordMcpAudit({ toolName: 'configure_app_economy', plane: 'kid_tutor', ok: true, summary: app.slug });
      return textToolResult(
        `Updated economy for "${app.title}" (${app.slug}): tier=${app.economyTier}, earn=${app.earnCoinsPer15Min}/15m, unlockCost=${app.unlockCostCoins}.`
      );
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
      const updated = bridge.addLedgerEntry(delta, delta >= 0 ? 'PARENT_REWARD' : 'PARENT_DEDUCT', note);
      bridge.broadcastShellEvent({
        type: 'COINS_UPDATED',
        balance: updated,
        delta,
        note,
        announceTts: announceOnScreenTts,
      });
      if (announceOnScreenTts) {
        const prefix = delta >= 0 ? `You earned ${delta} bonus coins!` : `${Math.abs(delta)} coins adjusted.`;
        bridge.broadcastShellEvent({ type: 'SCREEN_BANNER', message: `${prefix} ${note}`, speakTts: true });
        economy.speakOfflineTts(`${prefix} ${note}`);
      }
      recordMcpAudit({ toolName: 'adjust_piggybank_coins', plane: 'kid_tutor', ok: true, summary: `${delta}` });
      return textToolResult(
        `Piggy Bank balance is now ${updated} coins (delta ${delta >= 0 ? '+' : ''}${delta}: ${note}).`
      );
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
        return textToolResult(
          session
            ? `Resumed "${session.appTitle}" with +${mins} bonus minutes.`
            : `Broadcast PLAY_RESUMED (+${mins}m); no paused play session was currently frozen.`
        );
      }
      if (input.action === 'freeze_play') {
        const session = economy.freezePlaySession('pie-patrol', 'PIE PATROL');
        if (session) bridge.broadcastShellEvent({ type: 'PLAY_FROZEN', session });
        return textToolResult(
          session ? `Frozen active play session "${session.appTitle}" safely in RAM.` : 'No play session to freeze.'
        );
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
      recordMcpAudit({ toolName: 'adjust_screen_time', plane: 'kid_tutor', ok: true, summary: input.action });
      return textToolResult(
        `Updated device policies: bedtime ${policies.bedtimeStart}-${policies.bedtimeEnd}, maxVolume=${policies.maxVolumePercent}%.${childNote}`
      );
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
        if (!input.id) return errorToolResult('Contact id is required to delete.');
        const deleted = bridge.deleteContact(input.id);
        bridge.broadcastShellEvent({ type: 'MAIL_UPDATED' });
        return textToolResult(
          deleted ? `Removed contact "${input.id}" from allowlist.` : `Contact "${input.id}" not found.`
        );
      }
      if (!input.displayName || !input.emailAddress) {
        return errorToolResult('displayName and emailAddress are required for upsert.');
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
      return textToolResult(`Saved family contact "${contact.displayName}" <${contact.emailAddress}> (id=${contact.id}).`);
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
      if (!result.ok) return errorToolResult(result.message ?? `Message "${messageId}" not found.`);
      return textToolResult(`Moderated mail ${messageId}: action=${action} -> status=${result.status}.`);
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
      const delivered = bridge.deliverParentPostcard(fromPersonaName, subject, messageText, rewardCoins, profileId);
      bridge.broadcastShellEvent({
        type: 'MAIL_UPDATED',
        unreadCount: delivered.unreadCount,
        profileId: delivered.profileId,
      });
      return textToolResult(
        `Delivered postcard "${subject}" from ${fromPersonaName} (id=${delivered.id}, rewardCoins=${rewardCoins}).`
      );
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
      const delivered = bridge.deliverWritingPrompt(title, prompt, rewardCoins, fromPersonaName, profileId);
      bridge.broadcastShellEvent({ type: 'WRITING_PROMPT', title, prompt, rewardCoins });
      bridge.broadcastShellEvent({
        type: 'MAIL_UPDATED',
        unreadCount: delivered.unreadCount,
        profileId: delivered.profileId,
      });
      return textToolResult(
        `Sent Story Writer prompt "${title}" (id=${delivered.id}, +${rewardCoins} coins) to shell and Clubhouse Mail.`
      );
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
      bridge.broadcastShellEvent({ type: 'SCREEN_BANNER', message, speakTts });
      if (speakTts) economy.speakOfflineTts(message);
      return textToolResult(`Broadcast screen banner: "${message}" (speakTts=${speakTts}).`);
    }
  );
}
