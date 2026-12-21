import type { GatewayTileId } from '@xploreos/shared';
import { normalizeGatewayTileId } from './pinned-tiles';

export interface GatewayRoute {
  tileId: GatewayTileId | null;
  tab: string | null;
}

const ASK_COMPASS_TABS = [
  'setup',
  'skill-packs',
  'transcript',
  'guardrails',
  'terminal',
] as const;

export const DEFAULT_TILE_TABS: Record<GatewayTileId, string> = {
  'screen-time': 'overrides',
  'piggy-bank': 'grant',
  'today-school': 'review',
  'ask-compass': 'skill-packs',
  'ask-sparky': 'skill-packs',
  games: 'catalog',
  'clubhouse-mail': 'quarantine',
  'theme-keys': 'appearance',
  'mac-tailscale': 'hardware',
};

export const VALID_TILE_TABS: Record<GatewayTileId, readonly string[]> = {
  'screen-time': ['overrides', 'limits', 'schedule'],
  'piggy-bank': ['grant', 'quests', 'ledger'],
  'today-school': ['store', 'pacing', 'review', 'worksheets', 'checklist', 'typing', 'records'],
  'ask-compass': ASK_COMPASS_TABS,
  'ask-sparky': ASK_COMPASS_TABS,
  games: ['catalog', 'emu-url', 'zip-upload'],
  'clubhouse-mail': ['quarantine', 'contacts'],
  'theme-keys': ['appearance', 'profile', 'input'],
  'mac-tailscale': ['hardware', 'tailscale', 'logs'],
};

function normalizeTileTab(tileId: GatewayTileId, rawTab: string | null | undefined): string {
  const trimmed = rawTab?.trim();
  if (!trimmed) return DEFAULT_TILE_TABS[tileId];
  let mapped = trimmed;
  if (tileId === 'ask-compass' || tileId === 'ask-sparky') {
    if (trimmed === 'bots') mapped = 'skill-packs';
    else if (trimmed === 'grokbot-auth') mapped = 'setup';
  }
  const allowed = VALID_TILE_TABS[tileId];
  return allowed.includes(mapped) ? mapped : DEFAULT_TILE_TABS[tileId];
}

export function parseGatewayHash(hash: string): GatewayRoute {
  const cleaned = hash.replace(/^#/, '').trim();
  if (!cleaned) return { tileId: null, tab: null };

  // Support legacy path-style routes: #/tile/ask-sparky, #/tile/ask-compass/setup, #/tile/ask-sparky?tab=guardrails
  if (cleaned.startsWith('/') || cleaned.startsWith('tile/')) {
    const [pathPart, queryPart] = cleaned.split('?');
    const segments = pathPart.replace(/^\/+/, '').split('/').filter(Boolean);
    if (segments[0] === 'tile' && segments[1]) {
      const normalizedTile = normalizeGatewayTileId(decodeURIComponent(segments[1]));
      if (!normalizedTile) return { tileId: null, tab: null };
      const queryTab = queryPart ? new URLSearchParams(queryPart).get('tab') : null;
      const pathTab = segments[2] ? decodeURIComponent(segments[2]) : null;
      return {
        tileId: normalizedTile,
        tab: normalizeTileTab(normalizedTile, queryTab ?? pathTab),
      };
    }
  }

  const params = new URLSearchParams(cleaned);
  const normalizedTile = normalizeGatewayTileId(params.get('tile'));
  if (!normalizedTile) {
    return { tileId: null, tab: null };
  }
  const rawTab = params.get('tab');
  return {
    tileId: normalizedTile,
    tab: normalizeTileTab(normalizedTile, rawTab),
  };
}

export function buildGatewayHash(tileId: GatewayTileId | null, tab?: string | null): string {
  if (!tileId) return '';
  const canonical = normalizeGatewayTileId(tileId);
  if (!canonical) return '';
  const resolvedTab = normalizeTileTab(canonical, tab);
  return `#tile=${encodeURIComponent(canonical)}&tab=${encodeURIComponent(resolvedTab)}`;
}
