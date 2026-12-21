import type { GatewayTileId } from '@xploreos/shared';
import { isGatewayTileId } from './pinned-tiles';

export interface GatewayRoute {
  tileId: GatewayTileId | null;
  tab: string | null;
}

export const DEFAULT_TILE_TABS: Record<GatewayTileId, string> = {
  'screen-time': 'overrides',
  'piggy-bank': 'grant',
  'today-school': 'review',
  'ask-sparky': 'bots',
  games: 'catalog',
  'clubhouse-mail': 'quarantine',
  'theme-keys': 'appearance',
  'mac-tailscale': 'hardware',
};

export const VALID_TILE_TABS: Record<GatewayTileId, readonly string[]> = {
  'screen-time': ['overrides', 'limits', 'schedule'],
  'piggy-bank': ['grant', 'quests', 'ledger'],
  'today-school': ['store', 'pacing', 'review', 'checklist', 'typing', 'records'],
  'ask-sparky': ['setup', 'bots', 'terminal', 'grokbot-auth', 'transcript', 'guardrails'],
  games: ['catalog', 'emu-url', 'zip-upload'],
  'clubhouse-mail': ['quarantine', 'contacts'],
  'theme-keys': ['appearance', 'profile', 'input'],
  'mac-tailscale': ['hardware', 'tailscale', 'logs'],
};

export function parseGatewayHash(hash: string): GatewayRoute {
  const cleaned = hash.replace(/^#/, '').trim();
  if (!cleaned) return { tileId: null, tab: null };
  const params = new URLSearchParams(cleaned);
  const rawTile = params.get('tile');
  if (!isGatewayTileId(rawTile)) {
    return { tileId: null, tab: null };
  }
  const rawTab = params.get('tab');
  const allowed = VALID_TILE_TABS[rawTile];
  const tab = rawTab && allowed.includes(rawTab) ? rawTab : DEFAULT_TILE_TABS[rawTile];
  return { tileId: rawTile, tab };
}

export function buildGatewayHash(tileId: GatewayTileId | null, tab?: string | null): string {
  if (!tileId) return '';
  const allowed = VALID_TILE_TABS[tileId];
  const resolvedTab = tab && allowed.includes(tab) ? tab : DEFAULT_TILE_TABS[tileId];
  return `#tile=${encodeURIComponent(tileId)}&tab=${encodeURIComponent(resolvedTab)}`;
}
