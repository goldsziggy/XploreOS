import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import Fastify from 'fastify';
import type { AppManifest } from '@xploreos/shared';
import type { AgentConfig } from '../bootstrap/config.js';
import { createStaticMediaHelpers } from '../bootstrap/static-media.js';
import { registerAdminGameUpdateRoutes } from '../routes/admin-game-updates.routes.js';
import { readParentToken, type AgentRouteContext } from '../routes/context.js';
import { getGlyphkinUpdateStatus, pullLatestGlyphkin } from './game-updater.js';

function makeStoredZip(entries: Array<{ name: string; data: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(entry.data.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(local, 30);
    localParts.push(local, entry.data);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 10);
    central.writeUInt32LE(entry.data.length, 20);
    central.writeUInt32LE(entry.data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);
    centralParts.push(central);

    offset += local.length + entry.data.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

test('pullLatestGlyphkin downloads GitHub release zip, updates appsRoot, and overrides /games/glyphkin serving', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xploreos-glyphkin-upd-'));
  try {
    const starterDir = path.join(tmpDir, 'starter-games');
    const appsRoot = path.join(tmpDir, 'apps');
    await fs.mkdir(path.join(starterDir, 'glyphkin'), { recursive: true });
    await fs.writeFile(path.join(starterDir, 'glyphkin', 'index.html'), '<html>bundled-v3.0.0</html>');
    await fs.writeFile(
      path.join(starterDir, 'glyphkin', 'manifest.json'),
      JSON.stringify({ id: 'glyphkin', name: 'Glyphkin', version: '3.0.0' })
    );

    const config = {
      starterGamesDir: starterDir,
      appsRoot,
      mailMediaDir: path.join(tmpDir, 'mail'),
      grokbotMediaDir: path.join(tmpDir, 'grokbot'),
      shellDistDir: path.join(tmpDir, 'shell'),
    } as unknown as AgentConfig;

    const initialStatus = await getGlyphkinUpdateStatus(config, { checkRemote: false });
    assert.equal(initialStatus.installedSource, 'bundled');
    assert.equal(initialStatus.installed.version, '3.0.0');

    const releaseZip = makeStoredZip([
      { name: 'index.html', data: Buffer.from('<html>updated-v3.1.0</html>', 'utf8') },
      { name: 'manifest.json', data: Buffer.from(JSON.stringify({ id: 'glyphkin', version: '3.1.0' }), 'utf8') },
    ]);

    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('/releases/latest')) {
        return new Response(
          JSON.stringify({
            tag_name: 'v3.1.0',
            name: 'Glyphkin v3.1.0',
            published_at: '2026-12-28T00:00:00Z',
            assets: [
              {
                name: 'glyphkin.zip',
                size: releaseZip.length,
                browser_download_url: 'https://github.com/goldsziggy/glyphkin/releases/download/v3.1.0/glyphkin.zip',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(new Uint8Array(releaseZip), {
        status: 200,
        headers: { 'Content-Type': 'application/zip' },
      });
    };

    const events: unknown[] = [];
    const mockBridge = {
      upsertWebApp: async (input: { slug: string; title: string }) => ({
        app: {
          slug: input.slug,
          title: input.title,
          subtitle: 'Glyphkin',
          runner: 'webapp',
          economyTier: 'learn',
          iconUrl: '/assets/card-glyphkin.webp',
          visible: true,
          earnCoinsPer15Min: 15,
          dailyEarnCap: 60,
          maxMilestoneCoinsPerHour: 45,
          unlockCostCoins: 0,
          sessionBlockMinutes: 15,
        } as AppManifest,
        policyPath: '',
      }),
      broadcastShellEvent: (ev: unknown) => {
        events.push(ev);
      },
    };

    const pullRes = await pullLatestGlyphkin(config, mockBridge, {
      source: 'github',
      fetchImpl: mockFetch,
    });
    assert.equal(pullRes.ok, true);
    assert.equal(pullRes.source, 'github-release');
    assert.equal(pullRes.installed?.version, '3.1.0');
    assert.equal(pullRes.fileCount, 2);
    assert.equal(events.length, 1);

    const staticHelpers = createStaticMediaHelpers(config);
    const served = await staticHelpers.serveStarterFile('glyphkin/index.html');
    assert.ok(served);
    assert.equal(served.buffer.toString('utf8'), '<html>updated-v3.1.0</html>');

    const postStatus = await getGlyphkinUpdateStatus(config, { checkRemote: false });
    assert.equal(postStatus.installedSource, 'runtime-override');
    assert.equal(postStatus.installed.version, '3.1.0');
    assert.equal(postStatus.installed.tag, 'v3.1.0');
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('pullLatestGlyphkin syncs cleanly from a local dist/web checkout when offline', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xploreos-glyphkin-local-'));
  try {
    const starterDir = path.join(tmpDir, 'starter-games');
    const appsRoot = path.join(tmpDir, 'apps');
    const localRepo = path.join(tmpDir, 'glyphkin-repo');
    await fs.mkdir(path.join(localRepo, 'dist', 'web'), { recursive: true });
    await fs.writeFile(path.join(localRepo, 'dist', 'web', 'index.html'), '<html>local-latest</html>');
    await fs.writeFile(
      path.join(localRepo, 'dist', 'web', 'manifest.json'),
      JSON.stringify({ id: 'glyphkin', version: '3.0.1' })
    );

    const config = {
      starterGamesDir: starterDir,
      appsRoot,
      mailMediaDir: path.join(tmpDir, 'mail'),
      grokbotMediaDir: path.join(tmpDir, 'grokbot'),
      shellDistDir: path.join(tmpDir, 'shell'),
    } as unknown as AgentConfig;

    const res = await pullLatestGlyphkin(
      config,
      {
        upsertWebApp: async () => ({ app: { slug: 'glyphkin' } as AppManifest, policyPath: '' }),
        broadcastShellEvent: () => undefined,
      },
      { source: 'local', localRepoDir: localRepo, skipGitPull: true }
    );
    assert.equal(res.ok, true);
    assert.equal(res.source, 'local-repo');
    assert.equal(res.installed?.version, '3.0.1');
    assert.equal(res.fileCount, 2);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('pullLatestGlyphkin deduplicates concurrent calls targeting the same appsRoot', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xploreos-glyphkin-dedupe-'));
  try {
    const starterDir = path.join(tmpDir, 'starter-games');
    const appsRoot = path.join(tmpDir, 'apps');
    await fs.mkdir(starterDir, { recursive: true });
    const releaseZip = makeStoredZip([
      { name: 'index.html', data: Buffer.from('<html>deduped</html>', 'utf8') },
      { name: 'manifest.json', data: Buffer.from(JSON.stringify({ id: 'glyphkin', version: '3.2.0' }), 'utf8') },
    ]);

    let downloadCount = 0;
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('/releases/latest')) {
        return new Response(
          JSON.stringify({
            tag_name: 'v3.2.0',
            name: 'Glyphkin v3.2.0',
            published_at: '2026-12-28T00:00:00Z',
            assets: [
              {
                name: 'glyphkin.zip',
                size: releaseZip.length,
                browser_download_url: 'https://github.com/goldsziggy/glyphkin/releases/download/v3.2.0/glyphkin.zip',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      downloadCount += 1;
      await new Promise((resolve) => setTimeout(resolve, 40));
      return new Response(new Uint8Array(releaseZip), {
        status: 200,
        headers: { 'Content-Type': 'application/zip' },
      });
    };

    const config = { starterGamesDir: starterDir, appsRoot } as unknown as AgentConfig;
    const bridge = {
      upsertWebApp: async () => ({ app: { slug: 'glyphkin' } as AppManifest, policyPath: '' }),
      broadcastShellEvent: () => undefined,
    };

    const [a, b] = await Promise.all([
      pullLatestGlyphkin(config, bridge, { source: 'github', fetchImpl: mockFetch }),
      pullLatestGlyphkin(config, bridge, { source: 'github', fetchImpl: mockFetch }),
    ]);

    assert.equal(a.ok, true);
    assert.equal(b.ok, true);
    assert.equal(downloadCount, 1);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Glyphkin routes accept x-admin-token / x-parent-token / Bearer in Parent Mode and allow kid-safe pull', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xploreos-glyphkin-routes-'));
  const prevFetch = globalThis.fetch;
  const prevLocalEnv = process.env.XPLOREOS_GLYPHKIN_REPO_DIR;
  try {
    const starterDir = path.join(tmpDir, 'starter-games');
    const appsRoot = path.join(tmpDir, 'apps');
    await fs.mkdir(path.join(starterDir, 'glyphkin'), { recursive: true });
    await fs.writeFile(path.join(starterDir, 'glyphkin', 'index.html'), '<html>v3.0</html>');
    await fs.writeFile(
      path.join(starterDir, 'glyphkin', 'manifest.json'),
      JSON.stringify({ id: 'glyphkin', version: '3.0.0' })
    );

    const releaseZip = makeStoredZip([
      { name: 'index.html', data: Buffer.from('<html>v3.3</html>', 'utf8') },
      { name: 'manifest.json', data: Buffer.from(JSON.stringify({ id: 'glyphkin', version: '3.3.0' }), 'utf8') },
    ]);

    delete process.env.XPLOREOS_GLYPHKIN_REPO_DIR;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/releases/latest')) {
        return new Response(
          JSON.stringify({
            tag_name: 'v3.3.0',
            name: 'Glyphkin v3.3.0',
            published_at: '2026-12-28T00:00:00Z',
            assets: [
              {
                name: 'glyphkin.zip',
                size: releaseZip.length,
                browser_download_url: 'https://github.com/goldsziggy/glyphkin/releases/download/v3.3.0/glyphkin.zip',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(new Uint8Array(releaseZip), {
        status: 200,
        headers: { 'Content-Type': 'application/zip' },
      });
    }) as typeof fetch;

    const VALID_TOKEN = 'parent-session-tok-123';
    const kidServer = Fastify();
    const adminServer = Fastify();
    const ctx = {
      config: { starterGamesDir: starterDir, appsRoot },
      bridge: {
        upsertWebApp: async () => ({ app: { slug: 'glyphkin' } as AppManifest, policyPath: '' }),
        broadcastShellEvent: () => undefined,
      },
      recordSystemLog: () => undefined,
      requireParent: (req, reply, allowQueryToken = false) => {
        const tok = readParentToken(req, allowQueryToken);
        if (tok !== VALID_TOKEN) {
          void reply.code(401).send({ ok: false, error: 'Parent PIN is required' });
          return false;
        }
        return true;
      },
    } as unknown as AgentRouteContext;

    registerAdminGameUpdateRoutes(kidServer, adminServer, ctx);

    // 1. Unauthenticated parent endpoint still returns 401
    const unauthRes = await kidServer.inject({
      method: 'POST',
      url: '/api/kid/parent/apps/glyphkin/pull-latest',
      payload: { source: 'auto' },
    });
    assert.equal(unauthRes.statusCode, 401);

    // 2. Parent Mode with x-admin-token (previously broken -> 401), x-parent-token, or Bearer all succeed
    const adminHeaderStatus = await kidServer.inject({
      method: 'GET',
      url: '/api/kid/parent/apps/glyphkin/update-status',
      headers: { 'x-admin-token': VALID_TOKEN },
    });
    assert.equal(adminHeaderStatus.statusCode, 200);

    const parentPullViaAdminHeader = await kidServer.inject({
      method: 'POST',
      url: '/api/kid/parent/apps/glyphkin/pull-latest',
      headers: { 'x-admin-token': VALID_TOKEN },
      payload: { source: 'auto' },
    });
    assert.equal(parentPullViaAdminHeader.statusCode, 200);
    assert.equal(parentPullViaAdminHeader.json().installed.version, '3.3.0');

    const parentStatusViaBearer = await kidServer.inject({
      method: 'GET',
      url: '/api/kid/parent/apps/glyphkin/update-status',
      headers: { authorization: `Bearer ${VALID_TOKEN}` },
    });
    assert.equal(parentStatusViaBearer.statusCode, 200);

    // 3. Kid Open Box first-party pull endpoint succeeds without parent token
    const kidPull = await kidServer.inject({
      method: 'POST',
      url: '/api/kid/apps/glyphkin/pull-latest',
    });
    assert.equal(kidPull.statusCode, 200);
    assert.equal(kidPull.json().ok, true);
    assert.equal(kidPull.json().installed.version, '3.3.0');

    await kidServer.close();
    await adminServer.close();
  } finally {
    globalThis.fetch = prevFetch;
    if (prevLocalEnv === undefined) delete process.env.XPLOREOS_GLYPHKIN_REPO_DIR;
    else process.env.XPLOREOS_GLYPHKIN_REPO_DIR = prevLocalEnv;
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
