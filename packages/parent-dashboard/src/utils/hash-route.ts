import {
  GATEWAY_SEGMENT_CONFIG,
  normalizeGatewaySegment,
  type GatewayTileId,
} from '@xploreos/shared';
import { normalizeGatewayTileId } from './pinned-tiles';

export interface GatewayRoute {
  tileId: GatewayTileId | null;
  tab: string | null;
}

export const DEFAULT_TILE_TABS: Record<GatewayTileId, string> = {
  'today-school': GATEWAY_SEGMENT_CONFIG.today_school.defaultSegment,
  'ask-compass': GATEWAY_SEGMENT_CONFIG.ask_compass.defaultSegment,
  'ask-sparky': GATEWAY_SEGMENT_CONFIG.ask_compass.defaultSegment,
  games: GATEWAY_SEGMENT_CONFIG.games_apps.defaultSegment,
  'screen-time': GATEWAY_SEGMENT_CONFIG.screen_time.defaultSegment,
  'piggy-bank': GATEWAY_SEGMENT_CONFIG.piggy_bank.defaultSegment,
  'clubhouse-mail': GATEWAY_SEGMENT_CONFIG.clubhouse_mail.defaultSegment,
  'theme-keys': GATEWAY_SEGMENT_CONFIG.theme_keys.defaultSegment,
  'mac-tailscale': GATEWAY_SEGMENT_CONFIG.mac_tailscale.defaultSegment,
};

export const VALID_TILE_TABS: Record<GatewayTileId, readonly string[]> = {
  'today-school': GATEWAY_SEGMENT_CONFIG.today_school.segments.map((s) => s.id),
  'ask-compass': GATEWAY_SEGMENT_CONFIG.ask_compass.segments.map((s) => s.id),
  'ask-sparky': GATEWAY_SEGMENT_CONFIG.ask_compass.segments.map((s) => s.id),
  games: GATEWAY_SEGMENT_CONFIG.games_apps.segments.map((s) => s.id),
  'screen-time': GATEWAY_SEGMENT_CONFIG.screen_time.segments.map((s) => s.id),
  'piggy-bank': GATEWAY_SEGMENT_CONFIG.piggy_bank.segments.map((s) => s.id),
  'clubhouse-mail': GATEWAY_SEGMENT_CONFIG.clubhouse_mail.segments.map((s) => s.id),
  'theme-keys': GATEWAY_SEGMENT_CONFIG.theme_keys.segments.map((s) => s.id),
  'mac-tailscale': GATEWAY_SEGMENT_CONFIG.mac_tailscale.segments.map((s) => s.id),
};

function normalizeTileTab(tileId: GatewayTileId, rawTab: string | null | undefined): string {
  return normalizeGatewaySegment(tileId, rawTab);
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
