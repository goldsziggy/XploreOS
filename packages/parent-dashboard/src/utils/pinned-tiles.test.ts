import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { GatewayTileId } from '@xploreos/shared';
import { buildGatewayHash, parseGatewayHash } from './hash-route';
import {
  DEFAULT_PINNED_TILES,
  GATEWAY_TILE_IDS,
  loadPinnedTiles,
  MAX_PINNED_TILES,
  normalizeGatewayTileId,
  PINNED_TILES_STORAGE_KEY,
  pinTile,
  sanitizePinnedTiles,
  savePinnedTiles,
  togglePinnedTile,
  unpinTile,
  type StorageLike,
} from './pinned-tiles';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => (map.has(key) ? map.get(key)! : null),
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

describe('pinned-tiles & ask-compass route utilities', () => {
  it('uses ask-compass as canonical Hub tile (Mock 29 order) and default pin', () => {
    assert.equal(GATEWAY_TILE_IDS[0], 'today-school');
    assert.equal(GATEWAY_TILE_IDS[1], 'ask-compass');
    assert.equal(GATEWAY_TILE_IDS.includes('ask-sparky'), false);
    assert.deepEqual([...DEFAULT_PINNED_TILES], ['screen-time', 'ask-compass']);
  });

  it('pins and unpins tiles up to the 3-tile cap', () => {
    let pinned: GatewayTileId[] = [];

    const r1 = togglePinnedTile(pinned, 'screen-time');
    assert.equal(r1.action, 'pinned');
    pinned = r1.next;

    const r2 = togglePinnedTile(pinned, 'piggy-bank');
    assert.equal(r2.action, 'pinned');
    pinned = r2.next;

    const r3 = togglePinnedTile(pinned, 'ask-compass');
    assert.equal(r3.action, 'pinned');
    pinned = r3.next;
    assert.equal(pinned.length, MAX_PINNED_TILES);

    // 4th tile is blocked by max-3 cap
    const r4 = togglePinnedTile(pinned, 'games');
    assert.equal(r4.action, 'limit_reached');
    assert.deepEqual(r4.next, ['screen-time', 'piggy-bank', 'ask-compass']);

    // Unpinning one frees a slot
    const r5 = togglePinnedTile(pinned, 'piggy-bank');
    assert.equal(r5.action, 'unpinned');
    assert.deepEqual(r5.next, ['screen-time', 'ask-compass']);

    const r6 = pinTile(r5.next, 'mac-tailscale');
    assert.equal(r6.changed, true);
    assert.deepEqual(r6.next, ['screen-time', 'ask-compass', 'mac-tailscale']);

    const r7 = unpinTile(r6.next, 'screen-time');
    assert.equal(r7.changed, true);
    assert.deepEqual(r7.next, ['ask-compass', 'mac-tailscale']);
  });

  it('normalizes legacy ask-sparky pinned IDs & deduplicates cleanly', () => {
    assert.equal(normalizeGatewayTileId('ask-sparky'), 'ask-compass');
    assert.equal(normalizeGatewayTileId('ask-compass'), 'ask-compass');
    assert.equal(normalizeGatewayTileId('unknown-tile'), null);

    const upgraded = sanitizePinnedTiles(['screen-time', 'ask-sparky', 'ask-compass', 'games']);
    assert.deepEqual(upgraded, ['screen-time', 'ask-compass', 'games']);

    const storage = createMemoryStorage({
      [PINNED_TILES_STORAGE_KEY]: JSON.stringify(['screen-time', 'ask-sparky']),
    });
    assert.deepEqual(loadPinnedTiles(storage), ['screen-time', 'ask-compass']);
  });

  it('parses & redirects legacy #/tile/ask-sparky and #tile=ask-sparky hashes to ask-compass v0.9 segments', () => {
    assert.deepEqual(parseGatewayHash('#/tile/ask-sparky'), {
      tileId: 'ask-compass',
      tab: 'safety_skills',
    });
    assert.deepEqual(parseGatewayHash('#/tile/ask-sparky/setup'), {
      tileId: 'ask-compass',
      tab: 'safety_skills',
    });
    assert.deepEqual(parseGatewayHash('#/tile/ask-sparky?tab=transcript'), {
      tileId: 'ask-compass',
      tab: 'transcript',
    });
    assert.deepEqual(parseGatewayHash('#tile=ask-sparky&tab=bots'), {
      tileId: 'ask-compass',
      tab: 'safety_skills',
    });
    assert.deepEqual(parseGatewayHash('#tile=ask-sparky&tab=grokbot-auth'), {
      tileId: 'ask-compass',
      tab: 'safety_skills',
    });
    assert.deepEqual(parseGatewayHash('#tile=ask-compass&tab=skill-packs'), {
      tileId: 'ask-compass',
      tab: 'safety_skills',
    });
    assert.equal(buildGatewayHash('ask-sparky', 'bots'), '#tile=ask-compass&tab=safety_skills');
    assert.equal(buildGatewayHash('ask-compass', 'guardrails'), '#tile=ask-compass&tab=safety_skills');
  });

  it('sanitizes duplicates, invalid IDs, and arrays exceeding max 3', () => {
    const clean = sanitizePinnedTiles([
      'games',
      'invalid-tile',
      'games',
      'clubhouse-mail',
      'theme-keys',
      'mac-tailscale',
    ]);
    assert.deepEqual(clean, ['games', 'clubhouse-mail', 'theme-keys']);
  });

  it('persists and reloads pinned tiles via localStorage and respects explicit empty array', () => {
    const storage = createMemoryStorage();
    assert.deepEqual(loadPinnedTiles(storage, ['screen-time']), ['screen-time']);

    savePinnedTiles(['today-school', 'clubhouse-mail'], storage);
    assert.equal(
      storage.getItem(PINNED_TILES_STORAGE_KEY),
      JSON.stringify(['today-school', 'clubhouse-mail'])
    );
    assert.deepEqual(loadPinnedTiles(storage, ['screen-time']), [
      'today-school',
      'clubhouse-mail',
    ]);

    // Explicitly saving empty array does not revert to fallback
    savePinnedTiles([], storage);
    assert.deepEqual(loadPinnedTiles(storage, ['screen-time']), []);
  });
});
