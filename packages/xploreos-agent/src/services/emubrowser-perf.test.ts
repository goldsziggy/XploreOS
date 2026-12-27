import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { EmuBrowserService } from './emubrowser.js';

test('EmuBrowserService serves stale disk catalog immediately (SWR) while refreshing in background', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xploreos-emub-swr-'));
  try {
    const dataDir = path.join(tmpDir, 'data');
    const appsRoot = path.join(tmpDir, 'apps');
    await fs.mkdir(dataDir, { recursive: true });
    await fs.mkdir(appsRoot, { recursive: true });

    // Seed an expired catalog snapshot on disk (48 hours old)
    const expiredIso = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
    await fs.writeFile(
      path.join(dataDir, 'emubrowser-catalog.json'),
      JSON.stringify({
        version: 1,
        fetchedAt: expiredIso,
        items: [
          {
            id: 'snes:/games/snes/cached-game',
            slug: 'snes-cached-game',
            title: 'Cached Mario World',
            consoleId: 'snes',
            consoleLabel: 'Super Nintendo',
            mediaType: 'snes-cart',
            pagePath: '/games/snes/cached-game',
            coverPath: '/sites/default/files/styles/max_325x325/public/igdb/covers/cached.webp',
          },
        ],
      }),
      'utf8'
    );

    let releaseUpstream!: () => void;
    const upstreamGate = new Promise<void>((resolve) => {
      releaseUpstream = resolve;
    });
    let crawlStarted = false;

    const slowFetch: typeof fetch = async () => {
      crawlStarted = true;
      await upstreamGate;
      return new Response('<html><body></body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    };

    const service = new EmuBrowserService({
      dataDir,
      appsRoot,
      fetchImpl: slowFetch,
      listApps: () => [],
      upsertWebApp: async () => {
        throw new Error('unused');
      },
      deleteAppRow: () => false,
      broadcastCatalogUpdated: () => undefined,
    });

    const start = Date.now();
    const res = await service.getCatalog();
    const elapsedMs = Date.now() - start;

    assert.equal(res.totalCount, 1);
    assert.equal(res.items[0]?.title, 'Cached Mario World');
    assert.equal(res.stale, false);
    assert.ok(elapsedMs < 250, `Expected SWR response <250ms, got ${elapsedMs}ms`);
    assert.equal(crawlStarted, true);

    // Unblock background crawl so timer/promise finishes cleanly
    releaseUpstream();
    await new Promise((resolve) => setTimeout(resolve, 20));
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('EmuBrowserService deduplicates concurrent cover fetches and bounds upstream fanout', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xploreos-emub-covers-'));
  try {
    const dataDir = path.join(tmpDir, 'data');
    const appsRoot = path.join(tmpDir, 'apps');
    await fs.mkdir(dataDir, { recursive: true });
    await fs.mkdir(appsRoot, { recursive: true });

    let fetchCount = 0;
    let inFlight = 0;
    let peakInFlight = 0;

    const mockFetch: typeof fetch = async () => {
      fetchCount += 1;
      inFlight += 1;
      peakInFlight = Math.max(peakInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 25));
      inFlight -= 1;
      return new Response(Buffer.from('FAKE_WEBP_BYTES'), {
        status: 200,
        headers: { 'content-type': 'image/webp' },
      });
    };

    const service = new EmuBrowserService({
      dataDir,
      appsRoot,
      fetchImpl: mockFetch,
      listApps: () => [],
      upsertWebApp: async () => {
        throw new Error('unused');
      },
      deleteAppRow: () => false,
      broadcastCatalogUpdated: () => undefined,
    });

    // 1. Identical cover path requested 5x concurrently -> 1 upstream fetch
    const sameCover = '/sites/default/files/styles/max_325x325/public/igdb/covers/same.webp?itok=1';
    const dupes = await Promise.all(
      Array.from({ length: 5 }, () => service.getCachedEmuBrowserCover(sameCover))
    );
    assert.equal(fetchCount, 1);
    assert.equal(dupes.every((d) => d.buffer.toString('utf8') === 'FAKE_WEBP_BYTES'), true);

    // 2. 14 distinct cover paths concurrently -> peak upstream concurrency capped at <= 6
    fetchCount = 0;
    peakInFlight = 0;
    await Promise.all(
      Array.from({ length: 14 }, (_, idx) =>
        service.getCachedEmuBrowserCover(
          `/sites/default/files/styles/max_325x325/public/igdb/covers/game-${idx}.webp?itok=1`
        )
      )
    );
    assert.equal(fetchCount, 14);
    assert.ok(peakInFlight <= 6, `Expected peak concurrent cover fetches <= 6, got ${peakInFlight}`);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
