import type { GatewayTileId } from '@xploreos/shared';

export const PINNED_TILES_STORAGE_KEY = 'xploreos-gateway-pinned';
export const MAX_PINNED_TILES = 3;

export const GATEWAY_TILE_IDS: readonly GatewayTileId[] = [
  'screen-time',
  'piggy-bank',
  'today-school',
  'ask-compass',
  'games',
  'clubhouse-mail',
  'theme-keys',
  'mac-tailscale',
];

export const DEFAULT_PINNED_TILES: readonly GatewayTileId[] = ['screen-time', 'ask-compass'];

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Normalizes legacy `'ask-sparky'` tile IDs to canonical `'ask-compass'`. */
export function normalizeGatewayTileId(value: unknown): GatewayTileId | null {
  if (typeof value !== 'string') return null;
  if (value === 'ask-sparky') return 'ask-compass';
  if ((GATEWAY_TILE_IDS as readonly string[]).includes(value)) {
    return value as GatewayTileId;
  }
  return null;
}

export function isGatewayTileId(value: unknown): value is GatewayTileId {
  return normalizeGatewayTileId(value) !== null;
}

export function sanitizePinnedTiles(raw: unknown): GatewayTileId[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<GatewayTileId>();
  const out: GatewayTileId[] = [];
  for (const item of raw) {
    const normalized = normalizeGatewayTileId(item);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      out.push(normalized);
      if (out.length >= MAX_PINNED_TILES) break;
    }
  }
  return out;
}

export function loadPinnedTiles(
  storage?: StorageLike | null,
  fallback: readonly GatewayTileId[] = []
): GatewayTileId[] {
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (!target) return sanitizePinnedTiles([...fallback]);
    const raw = target.getItem(PINNED_TILES_STORAGE_KEY);
    if (raw === null) return sanitizePinnedTiles([...fallback]);
    return sanitizePinnedTiles(JSON.parse(raw));
  } catch {
    return sanitizePinnedTiles([...fallback]);
  }
}

export function savePinnedTiles(
  tiles: readonly GatewayTileId[],
  storage?: StorageLike | null
): GatewayTileId[] {
  const clean = sanitizePinnedTiles(tiles);
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (target) {
      target.setItem(PINNED_TILES_STORAGE_KEY, JSON.stringify(clean));
    }
  } catch {
    // Ignore storage errors in private browsing
  }
  return clean;
}

export function pinTile(
  current: readonly GatewayTileId[],
  tileId: GatewayTileId
): { next: GatewayTileId[]; changed: boolean; reason?: 'already_pinned' | 'limit_reached' } {
  const canonical = normalizeGatewayTileId(tileId) ?? tileId;
  const clean = sanitizePinnedTiles(current);
  if (clean.includes(canonical)) {
    return { next: clean, changed: false, reason: 'already_pinned' };
  }
  if (clean.length >= MAX_PINNED_TILES) {
    return { next: clean, changed: false, reason: 'limit_reached' };
  }
  return { next: [...clean, canonical], changed: true };
}

export function unpinTile(
  current: readonly GatewayTileId[],
  tileId: GatewayTileId
): { next: GatewayTileId[]; changed: boolean } {
  const canonical = normalizeGatewayTileId(tileId) ?? tileId;
  const clean = sanitizePinnedTiles(current);
  if (!clean.includes(canonical)) {
    return { next: clean, changed: false };
  }
  return { next: clean.filter((id) => id !== canonical), changed: true };
}

export function togglePinnedTile(
  current: readonly GatewayTileId[],
  tileId: GatewayTileId
): { next: GatewayTileId[]; action: 'pinned' | 'unpinned' | 'limit_reached' } {
  const canonical = normalizeGatewayTileId(tileId) ?? tileId;
  const clean = sanitizePinnedTiles(current);
  if (clean.includes(canonical)) {
    return { next: clean.filter((id) => id !== canonical), action: 'unpinned' };
  }
  if (clean.length >= MAX_PINNED_TILES) {
    return { next: clean, action: 'limit_reached' };
  }
  return { next: [...clean, canonical], action: 'pinned' };
}
