import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { EarnedPlayEngine } from '../services/economy.js';

export interface XploreOsStateBridge {
  getPiggyBankBalance: () => number;
  addLedgerEntry: (delta: number, reasonType: string, note: string) => number;
  listApps: () => unknown[];
  upsertWebApp: (input: { slug: string; title: string; economyTier: 'learn' | 'create' | 'play'; entryUrl: string; allowedDomains: string[]; earnCoinsPer15Min: number; unlockCostCoins: number }) => void;
  setAppVisibility: (slug: string, visible: boolean) => void;
  deliverParentPostcard: (fromName: string, subject: string, body: string, rewardCoins: number) => void;
  broadcastShellEvent: (event: Record<string, unknown>) => void;
}

export function createXploreOsMcpServer(bridge: XploreOsStateBridge, economy: EarnedPlayEngine): McpServer {
  const mcp = new McpServer({ name: 'xploreos-control-plane', version: '0.2.0' });

  mcp.resource('piggybank', 'xploreos://economy/piggybank', async (uri) => ({
    contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify({ balance: bridge.getPiggyBankBalance(), frozenSession: economy.getFrozenSession() }) }],
  }));

  mcp.resource('catalog', 'xploreos://apps/catalog', async (uri) => ({
    contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(bridge.listApps()) }],
  }));

  mcp.tool(
    'deploy_webapp',
    'Sideload or update a sandboxed learning/play HTML5 web app onto XploreOS Launchpad',
    { slug: z.string(), title: z.string(), economyTier: z.enum(['learn', 'create', 'play']), entryUrl: z.string(), allowedDomains: z.array(z.string()).default([]), earnCoinsPer15Min: z.number().int().default(15), unlockCostCoins: z.number().int().default(0) },
    async (input) => {
      bridge.upsertWebApp(input);
      bridge.broadcastShellEvent({ type: 'CATALOG_UPDATED', slug: input.slug });
      return { content: [{ type: 'text', text: `Deployed ${input.title} (${input.slug}) to XploreOS.` }] };
    }
  );

  mcp.tool(
    'adjust_piggybank_coins',
    'Award or deduct Magic Coins in the XploreOS Piggy Bank',
    { delta: z.number().int(), note: z.string(), announceOnScreenTts: z.boolean().default(true) },
    async ({ delta, note, announceOnScreenTts }) => {
      const updated = bridge.addLedgerEntry(delta, delta >= 0 ? 'PARENT_REWARD' : 'PARENT_DEDUCT', note);
      bridge.broadcastShellEvent({ type: 'COINS_UPDATED', balance: updated, delta, note });
      if (announceOnScreenTts) economy.speakOfflineTts(`${delta} coins updated. ${note}`);
      return { content: [{ type: 'text', text: `Piggy Bank balance is now ${updated} coins.` }] };
    }
  );

  mcp.tool(
    'send_parent_postcard',
    'Deliver an illustrated quest postcard or Story Writer prompt directly to Clubhouse Mail',
    { fromPersonaName: z.string().default('Dad'), subject: z.string(), messageText: z.string(), rewardCoins: z.number().int().nonnegative().default(10) },
    async ({ fromPersonaName, subject, messageText, rewardCoins }) => {
      bridge.deliverParentPostcard(fromPersonaName, subject, messageText, rewardCoins);
      bridge.broadcastShellEvent({ type: 'MAIL_UPDATED' });
      return { content: [{ type: 'text', text: `Delivered postcard "${subject}".` }] };
    }
  );

  return mcp;
}
