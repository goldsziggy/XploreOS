import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { GatewayTileId } from '@xploreos/shared';
import {
  loadPinnedTiles,
  MAX_PINNED_TILES,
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

describe('pinned-tiles utilities', () => {
  it('pins and unpins tiles up to the 3-tile cap', () => {
    let pinned: GatewayTileId[] = [];

    const r1 = togglePinnedTile(pinned, 'screen-time');
    assert.equal(r1.action, 'pinned');
    pinned = r1.next;

    const r2 = togglePinnedTile(pinned, 'piggy-bank');
    assert.equal(r2.action, 'pinned');
    pinned = r2.next;

    const r3 = togglePinnedTile(pinned, 'ask-sparky');
    assert.equal(r3.action, 'pinned');
    pinned = r3.next;
    assert.equal(pinned.length, MAX_PINNED_TILES);

    // 4th tile is blocked by max-3 cap
    const r4 = togglePinnedTile(pinned, 'games');
    assert.equal(r4.action, 'limit_reached');
    assert.deepEqual(r4.next, ['screen-time', 'piggy-bank', 'ask-sparky']);

    // Unpinning one frees a slot
    const r5 = togglePinnedTile(pinned, 'piggy-bank');
    assert.equal(r5.action, 'unpinned');
    assert.deepEqual(r5.next, ['screen-time', 'ask-sparky']);

    const r6 = pinTile(r5.next, 'mac-tailscale');
    assert.equal(r6.changed, true);
    assert.deepEqual(r6.next, ['screen-time', 'ask-sparky', 'mac-tailscale']);

    const r7 = unpinTile(r6.next, 'screen-time');
    assert.equal(r7.changed, true);
    assert.deepEqual(r7.next, ['ask-sparky', 'mac-tailscale']);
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
