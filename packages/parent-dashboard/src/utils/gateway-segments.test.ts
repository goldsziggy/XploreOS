import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GATEWAY_SEGMENT_CONFIG,
  MAX_GATEWAY_SEGMENTS_PER_TILE,
  type GatewayTileId,
} from '@xploreos/shared';
import { GATEWAY_TILE_META } from './gateway-tiles';
import { buildGatewayHash, DEFAULT_TILE_TABS, parseGatewayHash, VALID_TILE_TABS } from './hash-route';
import { GATEWAY_TILE_IDS } from './pinned-tiles';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../../../..');

describe('XploreOS v0.9 Parent Gateway <= 3 fixed segments invariant', () => {
  it('caps every single tile in GATEWAY_TILE_META & GATEWAY_SEGMENT_CONFIG to <= 3 fixed segments', () => {
    const configEntries = Object.values(GATEWAY_SEGMENT_CONFIG);
    assert.equal(configEntries.length, 8);

    for (const def of configEntries) {
      assert.ok(
        def.segments.length >= 1 && def.segments.length <= MAX_GATEWAY_SEGMENTS_PER_TILE,
        `Tile ${def.tileId} has ${def.segments.length} segments (max ${MAX_GATEWAY_SEGMENTS_PER_TILE})`
      );
      const meta = GATEWAY_TILE_META[def.tileId as GatewayTileId];
      assert.ok(meta, `Missing GATEWAY_TILE_META for ${def.tileId}`);
      assert.equal(meta.pivots.length, def.segments.length);
      assert.deepEqual(
        meta.pivots.map((p) => p.id),
        def.segments.map((s) => s.id)
      );
      assert.deepEqual(
        [...VALID_TILE_TABS[def.tileId as GatewayTileId]],
        def.segments.map((s) => s.id)
      );
      assert.equal(DEFAULT_TILE_TABS[def.tileId as GatewayTileId], def.defaultSegment);
    }

    // Games & Apps is a single view (no sub-tab bar)
    assert.equal(GATEWAY_TILE_META.games.pivots.length, 1);
    assert.equal(GATEWAY_TILE_META.games.pivots[0]?.id, 'library');
  });

  it('retires all legacy 5-tab / 7-tab strips (no terminal tab in ask-compass, 3 segments in today-school)', () => {
    const askPivots = GATEWAY_TILE_META['ask-compass'].pivots.map((p) => p.id);
    assert.deepEqual(askPivots, ['transcript', 'safety_skills']);
    assert.equal(askPivots.includes('terminal'), false);
    assert.equal(askPivots.includes('setup'), false);
    assert.equal(askPivots.includes('guardrails'), false);

    const schoolPivots = GATEWAY_TILE_META['today-school'].pivots.map((p) => p.id);
    assert.deepEqual(schoolPivots, ['today', 'catalog_compass', 'worksheet_lab']);
    assert.equal(GATEWAY_TILE_META['today-school'].title, 'Education & Today');

    const macPivots = GATEWAY_TILE_META['mac-tailscale'].pivots.map((p) => p.id);
    assert.deepEqual(macPivots, ['hardware_fans', 'remote_access', 'logs_cli']);

    // Hub tile order matches Mock 29
    assert.deepEqual([...GATEWAY_TILE_IDS], [
      'today-school',
      'ask-compass',
      'games',
      'screen-time',
      'piggy-bank',
      'clubhouse-mail',
      'theme-keys',
      'mac-tailscale',
    ]);
  });

  it('normalizes legacy v0.8 hashes onto canonical v0.9 segments', () => {
    assert.deepEqual(parseGatewayHash('#tile=today-school&tab=worksheets'), {
      tileId: 'today-school',
      tab: 'worksheet_lab',
    });
    assert.deepEqual(parseGatewayHash('#tile=today-school&tab=review'), {
      tileId: 'today-school',
      tab: 'today',
    });
    assert.deepEqual(parseGatewayHash('#tile=today-school&tab=store'), {
      tileId: 'today-school',
      tab: 'catalog_compass',
    });
    assert.deepEqual(parseGatewayHash('#tile=today-school&tab=records'), {
      tileId: 'today-school',
      tab: 'catalog_compass',
    });
    assert.deepEqual(parseGatewayHash('#tile=today-school&tab=plan_records'), {
      tileId: 'today-school',
      tab: 'catalog_compass',
    });

    assert.deepEqual(parseGatewayHash('#tile=ask-compass&tab=terminal'), {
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

    assert.deepEqual(parseGatewayHash('#tile=mac-tailscale&tab=logs'), {
      tileId: 'mac-tailscale',
      tab: 'logs_cli',
    });
    assert.deepEqual(parseGatewayHash('#tile=mac-tailscale&tab=tailscale'), {
      tileId: 'mac-tailscale',
      tab: 'remote_access',
    });
    assert.deepEqual(parseGatewayHash('#tile=mac-tailscale&tab=hardware'), {
      tileId: 'mac-tailscale',
      tab: 'hardware_fans',
    });

    assert.deepEqual(parseGatewayHash('#tile=games&tab=emu-url'), {
      tileId: 'games',
      tab: 'library',
    });
    assert.deepEqual(parseGatewayHash('#tile=games&tab=zip-upload'), {
      tileId: 'games',
      tab: 'library',
    });

    assert.deepEqual(parseGatewayHash('#tile=screen-time&tab=limits'), {
      tileId: 'screen-time',
      tab: 'schedule_budgets',
    });
    assert.deepEqual(parseGatewayHash('#tile=piggy-bank&tab=ledger'), {
      tileId: 'piggy-bank',
      tab: 'coins_ledger',
    });
    assert.deepEqual(parseGatewayHash('#tile=piggy-bank&tab=store'), {
      tileId: 'piggy-bank',
      tab: 'reward_store',
    });
    assert.deepEqual(parseGatewayHash('#tile=piggy-bank&tab=quests'), {
      tileId: 'piggy-bank',
      tab: 'quest_bounties',
    });
    assert.deepEqual(parseGatewayHash('#tile=clubhouse-mail&tab=quarantine'), {
      tileId: 'clubhouse-mail',
      tab: 'hold_queue',
    });
    assert.deepEqual(parseGatewayHash('#tile=theme-keys&tab=profile'), {
      tileId: 'theme-keys',
      tab: 'grade_input',
    });

    assert.equal(
      buildGatewayHash('ask-sparky', 'bots'),
      '#tile=ask-compass&tab=safety_skills'
    );
    assert.equal(
      buildGatewayHash('today-school', 'worksheets'),
      '#tile=today-school&tab=worksheet_lab'
    );
  });

  it('defines fixed-grid .gw-segment-bar with zero backdrop-filter blur in gateway.css', () => {
    const css = fs
      .readFileSync(
        path.join(REPO_ROOT, 'packages/parent-dashboard/src/styles/gateway.css'),
        'utf8'
      )
      .replace(/\/\*[\s\S]*?\*\//g, '');
    assert.match(css, /\.gw-segment-bar\s*\{/);
    assert.match(css, /\.gw-segment-bar\.cols-3\s*\{[^}]*repeat\(3,\s*minmax\(0,\s*1fr\)\)/);
    assert.equal(/backdrop-filter\s*:\s*blur/i.test(css), false);
  });
});
