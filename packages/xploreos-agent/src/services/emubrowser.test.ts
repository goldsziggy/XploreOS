import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  EmuBrowserCatalogResponseSchema,
  EmuBrowserInstallResultSchema,
  GamePackageSpecSchema,
  type AppManifest,
} from '@xploreos/shared';
import {
  EMUBROWSER_CONSOLES,
  EmuBrowserService,
  buildEmulatorJsIndexHtml,
  buildJsDosIndexHtml,
  decodeHtmlEntities,
  encodeUpstreamAssetUrl,
  isPsxMouseGame,
  parseConsoleCatalogHtml,
  parseEmuBrowserGamePage,
  validatePagePath,
  validateRuntimeAssetPath,
  validateSiteAssetPath,
} from './emubrowser.js';
import { detectMediaType, synthesizeGamePackage } from './game-packaging.js';

const TINY_WEBP = Buffer.from([
  0x52, 0x49, 0x46, 0x46, 0x1a, 0x00, 0x00, 0x00,
  0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
  0x0e, 0x00, 0x00, 0x00, 0x30, 0x01, 0x00, 0x9d,
  0x01, 0x2a, 0x01, 0x00, 0x01, 0x00, 0x00, 0x00,
]);

test('decodeHtmlEntities decodes named, decimal, and hex entities safely', () => {
  assert.equal(decodeHtmlEntities('Kirby&#039;s Dream Land &amp; Friends'), "Kirby's Dream Land & Friends");
  assert.equal(decodeHtmlEntities('Pok&eacute;mon &#x2013; Emerald &quot;DX&quot;'), 'Pokémon – Emerald "DX"');
  assert.equal(decodeHtmlEntities('Invalid &#99999999; stays'), 'Invalid &#99999999; stays');
});

test('parseConsoleCatalogHtml parses grid items strictly inside view-content and ignores sidebars & carousels', () => {
  const html = `
    <html>
      <body>
        <aside class="sidebar">
          <a href="/games/psx/sidebar-game"><img src="/sites/default/files/igdb/covers/sidebar.webp" />Sidebar Game</a>
          <div class="views-view-responsive-grid__item">
            <a href="/games/nes/outside-view-content">Outside View Content</a>
          </div>
        </aside>
        <main>
          <div class="view-content">
            <div class="views-view-responsive-grid">
              <div class="views-view-responsive-grid__item">
                <div class="views-view-responsive-grid__item-inner">
                  <div class="views-field views-field-field-cover">
                    <div class="field-content">
                      <a href="/games/snes/super-mario-world">
                        <img src="/sites/default/files/styles/max_325x325/public/igdb/covers/smw.webp?itok=AbCd1234" alt="Super Mario World cover" />
                      </a>
                    </div>
                  </div>
                  <div class="views-field views-field-title">
                    <span class="field-content"><a href="/games/snes/super-mario-world">Super Mario World &amp; Yoshi&#039;s Island</a></span>
                  </div>
                </div>
              </div>
              <div class="views-view-responsive-grid__item">
                <div class="views-view-responsive-grid__item-inner">
                  <div class="views-field views-field-field-cover">
                    <a href="/game/snes/chrono-trigger">
                      <img src="/sites/default/files/styles/max_325x325/public/igdb/covers/chrono.webp?itok=XyZ987" alt="Chrono Trigger cover" />
                    </a>
                  </div>
                  <div class="views-field views-field-title">
                    <span class="field-content"><a href="/game/snes/chrono-trigger">Chrono Trigger</a></span>
                  </div>
                </div>
              </div>
              <!-- Duplicate pagePath should be deduplicated -->
              <div class="views-view-responsive-grid__item">
                <div class="views-field views-field-title"><a href="/games/snes/super-mario-world">Duplicate SMW</a></div>
              </div>
              <!-- Non-game listing link inside grid should be skipped -->
              <div class="views-view-responsive-grid__item">
                <div class="views-field views-field-title"><a href="/games/snes/most-popular">Most Popular</a></div>
              </div>
            </div>
          </div>
          <!-- Secondary swiper view-content (cross-console carousel) must be excluded -->
          <div class="view-content">
            <div class="swiper-container">
              <div class="swiper-slide">
                <a href="/games/genesis/sonic-2">Sonic 2</a>
              </div>
            </div>
          </div>
        </main>
      </body>
    </html>
  `;

  const items = parseConsoleCatalogHtml(html, 'snes');
  assert.equal(items.length, 2);
  assert.equal(items[0].pagePath, '/games/snes/super-mario-world');
  assert.equal(items[0].title, "Super Mario World & Yoshi's Island");
  assert.equal(items[0].slug, 'snes-super-mario-world');
  assert.equal(items[0].consoleId, 'snes');
  assert.equal(items[0].mediaType, 'snes-cart');
  assert.equal(items[0].coverPath, '/sites/default/files/styles/max_325x325/public/igdb/covers/smw.webp?itok=AbCd1234');

  assert.equal(items[1].pagePath, '/game/snes/chrono-trigger');
  assert.equal(items[1].title, 'Chrono Trigger');
  assert.equal(items[1].slug, 'snes-chrono-trigger');
});

test('parseEmuBrowserGamePage extracts EmulatorJS metadata, ROM with spaces, BIOS, cover, and max 4 unique screenshots', () => {
  const html = `
    <!doctype html>
    <html>
      <head>
        <title>Super Mario World | Emubrowser</title>
        <meta content="Play Super Mario World for the Super Nintendo in your browser for free! Super Mario World is a 1990 platform adventure across Dinosaur Land." name="description" />
      </head>
      <body>
        <h1 class="page-title"><span>Super Mario World&#039;s Quest</span></h1>
        <div class="field field--name-field-cover">
          <img src="/sites/default/files/styles/large/public/igdb/covers/smw-large.webp?itok=Lg123" />
        </div>
        <div class="field field--name-field-genres">
          <a href="/genres/platform">Platform</a>
          <a href="/genres/adventure">Adventure</a>
        </div>
        <script>
          EJS_player = '#game';
          EJS_core = 'snes';
          EJS_gameName = "Super Mario World";
          EJS_gameUrl = '/sites/default/files/games/consoles/snes/Super Mario World (USA).zip';
          EJS_biosUrl = '/sites/default/files/bios/snes-dsp.bin';
          EJS_backgroundImage = "/sites/default/files/boxart/smw.png";
          EJS_pathtodata = '/sites/default/files/emu/data/';
          EJS_AdUrl = '/sites/default/files/ad.html';
        </script>
        <div class="screenshots">
          <img src="/sites/default/files/styles/max_325x325/public/igdb/screenshots/smw-0.webp?itok=a1" />
          <img src="/sites/default/files/styles/max_650x650/public/igdb/screenshots/smw-0.webp?itok=a2" />
          <img src="/sites/default/files/styles/max_325x325/public/igdb/screenshots/smw-1.webp?itok=b1" />
          <img src="/sites/default/files/styles/max_325x325/public/igdb/screenshots/smw-2.webp?itok=c1" />
          <img src="/sites/default/files/styles/max_325x325/public/igdb/screenshots/smw-3.webp?itok=d1" />
          <img src="/sites/default/files/styles/max_325x325/public/igdb/screenshots/smw-4.webp?itok=e1" />
        </div>
      </body>
    </html>
  `;

  const parsed = parseEmuBrowserGamePage(html, '/games/snes/super-mario-world');
  assert.equal(parsed.engine, 'emulatorjs');
  assert.equal(parsed.title, "Super Mario World's Quest");
  assert.equal(parsed.releaseYear, 1990);
  assert.deepEqual(parsed.genres, ['Platform', 'Adventure']);
  assert.equal(parsed.ejsCore, 'snes');
  assert.equal(parsed.ejsGameUrl, '/sites/default/files/games/consoles/snes/Super Mario World (USA).zip');
  assert.equal(parsed.ejsBiosUrl, '/sites/default/files/bios/snes-dsp.bin');
  assert.equal(parsed.coverPath, '/sites/default/files/styles/large/public/igdb/covers/smw-large.webp?itok=Lg123');
  assert.equal(parsed.screenshotPaths.length, 4);
  assert.ok(!parsed.description.startsWith('Play Super Mario World'));

  assert.equal(
    encodeUpstreamAssetUrl(parsed.ejsGameUrl!),
    'https://emubrowser.com/sites/default/files/games/consoles/snes/Super%20Mario%20World%20(USA).zip'
  );
});

test('parseEmuBrowserGamePage parses js-dos DOS pages cleanly', () => {
  const html = `
    <html>
      <head>
        <title>Commander Keen | Emubrowser</title>
        <meta name="description" content="Play Commander Keen for the DOS in your browser for free! A 1991 classic PC platformer." />
      </head>
      <body>
        <h1>Commander Keen: Goodbye Galaxy!</h1>
        <div class="field--name-field-cover">
          <img src="/sites/default/files/styles/large/public/igdb/covers/keen.webp?itok=Kn01" />
        </div>
        <script src="https://v8.js-dos.com/latest/js-dos.js"></script>
        <div id="dos"></div>
        <script>
          Dos(document.getElementById("dos"), {
            url: "/sites/default/files/games/consoles/dos/commander-keen_js.jsdos",
            quickSave: "true",
            backend: "dosboxX",
            background: "/sites/default/files/boxart/commander-keen.webp",
          });
        </script>
      </body>
    </html>
  `;

  const parsed = parseEmuBrowserGamePage(html, '/games/dos/commander-keen');
  assert.equal(parsed.engine, 'js-dos');
  assert.equal(parsed.consoleId, 'dos');
  assert.equal(parsed.title, 'Commander Keen: Goodbye Galaxy!');
  assert.equal(parsed.releaseYear, 1991);
  assert.equal(parsed.jsDosUrl, '/sites/default/files/games/consoles/dos/commander-keen_js.jsdos');
  assert.equal(parsed.jsDosBackend, 'dosboxX');
  assert.equal(parsed.jsDosCdnBase, 'https://v8.js-dos.com/latest/');
  assert.equal(parsed.coverPath, '/sites/default/files/styles/large/public/igdb/covers/keen.webp?itok=Kn01');
});

test('path validation blocks traversal, NUL bytes, scheme injection, and disallowed prefixes', () => {
  // pagePath
  assert.throws(() => validatePagePath('/games/snes/../../etc/passwd'));
  assert.throws(() => validatePagePath('/games/snes/foo\0bar'));
  assert.throws(() => validatePagePath('https://evil.com/games/snes/foo'));
  assert.throws(() => validatePagePath('/games/unknownconsole/foo'));
  assert.throws(() => validatePagePath('/games/psx/most-popular'));

  // cover / site asset path
  assert.throws(() => validateSiteAssetPath('/etc/passwd', { requireImageExt: true }));
  assert.throws(() => validateSiteAssetPath('/sites/default/files/../../etc/passwd', { requireImageExt: true }));
  assert.throws(() => validateSiteAssetPath('/sites/default/files/%2e%2e/secret.webp', { requireImageExt: true }));
  assert.throws(() => validateSiteAssetPath('/sites/default/files/a\0b.webp', { requireImageExt: true }));
  assert.throws(() => validateSiteAssetPath('https://evil.example/sites/default/files/x.webp', { requireImageExt: true }));
  assert.throws(() => validateSiteAssetPath('/sites/default/files/xss.svg', { requireImageExt: true }));
  assert.throws(() => validateSiteAssetPath('/sites/default/files/cover.webp?evil=1', { requireImageExt: true }));
  assert.equal(
    validateSiteAssetPath('/sites/default/files/styles/large/public/igdb/covers/a.webp?itok=abc_123', {
      requireImageExt: true,
    }).ext,
    '.webp'
  );

  // runtime asset proxy path
  assert.throws(() => validateRuntimeAssetPath('data/../../etc/passwd'));
  assert.throws(() => validateRuntimeAssetPath('data/%2e%2e/secret.js'));
  assert.throws(() => validateRuntimeAssetPath('data/loader.js?inject=1'));
  assert.throws(() => validateRuntimeAssetPath('data\\loader.js'));
  assert.throws(() => validateRuntimeAssetPath('data/.hidden.js'));
  assert.throws(() => validateRuntimeAssetPath('other/loader.js'));
  assert.throws(() => validateRuntimeAssetPath('data/foo\0.js'));

  const wasmAsset = validateRuntimeAssetPath('data/cores/snes9x-wasm.wasm');
  assert.equal(wasmAsset.prefix, 'data');
  assert.equal(wasmAsset.contentType, 'application/wasm');
  assert.equal(wasmAsset.upstreamUrl, 'https://emubrowser.com/sites/default/files/emu/data/cores/snes9x-wasm.wasm');

  const jsDosAsset = validateRuntimeAssetPath('js-dos/emulators/wdosbox-x.wasm');
  assert.equal(jsDosAsset.prefix, 'js-dos');
  assert.equal(jsDosAsset.contentType, 'application/wasm');
  assert.equal(jsDosAsset.upstreamUrl, 'https://v8.js-dos.com/latest/emulators/wdosbox-x.wasm');
});

test('generated EmulatorJS and js-dos HTML wrappers are 100% ad-free, air-gapped, and profile-scoped', () => {
  const ejsHtml = buildEmulatorJsIndexHtml({
    slug: 'snes-actraiser',
    title: 'ActRaiser',
    ejsCore: 'snes',
    romFilename: 'game.zip',
    biosFilename: 'bios.bin',
    coverFilename: 'cover.webp',
  });
  assert.ok(ejsHtml.includes("window.EJS_player = '#game'"));
  assert.ok(ejsHtml.includes("window.EJS_pathtodata = '/emubrowser-runtime/data/'"));
  assert.ok(ejsHtml.includes('window.EJS_startOnLoaded = true'));
  assert.ok(ejsHtml.includes("window.EJS_color = '#f59e0b'"));
  assert.ok(ejsHtml.includes('window.EJS_biosUrl = "./bios.bin"'));
  assert.ok(ejsHtml.includes('window.EJS_backgroundImage = "./cover.webp"'));
  assert.ok(ejsHtml.includes('window.EJS_gameID = hashProfileGameId(profileId, APP_SLUG)'));
  assert.ok(ejsHtml.includes('XPLOREOS_READY') && ejsHtml.includes('XPLOREOS_CONTEXT'));
  assert.ok(!ejsHtml.includes('EJS_AdUrl'), 'EmulatorJS wrapper must never include EJS_AdUrl');
  assert.ok(!ejsHtml.includes('https://emubrowser.com'), 'Wrapper must not reference external upstream origins');

  const dosHtml = buildJsDosIndexHtml({
    slug: 'dos-keen',
    title: 'Commander Keen',
    bundleFilename: 'game.jsdos',
    backend: 'dosboxX',
    coverFilename: 'cover.webp',
  });
  assert.ok(dosHtml.includes('/emubrowser-runtime/js-dos/js-dos.js'));
  assert.ok(dosHtml.includes('/emubrowser-runtime/js-dos/js-dos.css'));
  assert.ok(dosHtml.includes("pathPrefix: '/emubrowser-runtime/js-dos/emulators/'"));
  assert.ok(dosHtml.includes('"./game.jsdos"'));
  assert.ok(dosHtml.includes('noCloud: true'));
  assert.ok(!dosHtml.includes('v8.js-dos.com'), 'js-dos wrapper must load runtime strictly via local proxy');
});

test('EmuBrowserService full lifecycle: catalog crawl + cache + offline fallback, cover cache, runtime proxy, install (EmulatorJS & js-dos) & safe uninstall', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xploreos-emub-'));
  const dataDir = path.join(tmpDir, 'data');
  const appsRoot = path.join(tmpDir, 'apps');

  try {
    const installedApps = new Map<string, AppManifest>();
    const broadcasts: Array<string | undefined> = [];
    let offline = false;
    const requestedUrls: string[] = [];

    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      requestedUrls.push(url);
      if (offline) {
        throw new Error('Network offline');
      }

      if (url === 'https://emubrowser.com/games/snes') {
        return new Response(
          `<div class="view-content"><div class="views-view-responsive-grid__item">
            <a href="/games/snes/super-mario-world"><img src="/sites/default/files/styles/max_325x325/public/igdb/covers/smw.webp?itok=1" /></a>
            <div class="views-field-title"><a href="/games/snes/super-mario-world">Super Mario World</a></div>
          </div></div>`,
          { status: 200, headers: { 'content-type': 'text/html' } }
        );
      }
      if (url === 'https://emubrowser.com/games/dos') {
        return new Response(
          `<div class="view-content"><div class="views-view-responsive-grid__item">
            <a href="/games/dos/keen-4"><img src="/sites/default/files/styles/max_325x325/public/igdb/covers/keen.webp?itok=2" /></a>
            <div class="views-field-title"><a href="/games/dos/keen-4">Commander Keen 4</a></div>
          </div></div>`,
          { status: 200, headers: { 'content-type': 'text/html' } }
        );
      }
      if (url.startsWith('https://emubrowser.com/games/') && !url.includes('super-mario-world') && !url.includes('keen-4')) {
        return new Response('<div class="view-content"></div>', { status: 200 });
      }
      if (url === 'https://emubrowser.com/games/snes/super-mario-world') {
        return new Response(
          `<html>
            <head><meta name="description" content="Play Super Mario World for the SNES in your browser for free! A 1990 Mario classic." /></head>
            <body>
              <h1>Super Mario World</h1>
              <div class="field--name-field-cover"><img src="/sites/default/files/styles/large/public/igdb/covers/smw.webp?itok=1" /></div>
              <div class="field--name-field-genres"><a href="/genres/platform">Platform</a></div>
              <script>
                EJS_core = 'snes';
                EJS_gameUrl = '/sites/default/files/games/consoles/snes/Super Mario World.zip';
                EJS_biosUrl = '/sites/default/files/bios/dsp.bin';
                EJS_pathtodata = '/sites/default/files/emu/data/';
                EJS_AdUrl = '/sites/default/files/ad.html';
              </script>
              <img src="/sites/default/files/styles/max_325x325/public/igdb/screenshots/smw-0.webp?itok=s0" />
              <img src="/sites/default/files/styles/max_325x325/public/igdb/screenshots/smw-1.webp?itok=s1" />
            </body>
          </html>`,
          { status: 200, headers: { 'content-type': 'text/html' } }
        );
      }
      if (url === 'https://emubrowser.com/games/dos/keen-4') {
        return new Response(
          `<html>
            <head><meta name="description" content="1991 DOS adventure." /></head>
            <body>
              <h1>Commander Keen 4</h1>
              <div class="field--name-field-cover"><img src="/sites/default/files/styles/large/public/igdb/covers/keen.webp?itok=2" /></div>
              <script src="https://v8.js-dos.com/latest/js-dos.js"></script>
              <script>Dos(document.getElementById("dos"), { url: "/sites/default/files/games/consoles/dos/keen4.jsdos", backend: "dosboxX" });</script>
            </body>
          </html>`,
          { status: 200, headers: { 'content-type': 'text/html' } }
        );
      }
      if (url === 'https://emubrowser.com/sites/default/files/games/consoles/snes/Super%20Mario%20World.zip') {
        return new Response(Buffer.from('PK\x03\x04FAKE_SNES_ROM_BYTES'), {
          status: 200,
          headers: { 'content-type': 'application/zip' },
        });
      }
      if (url === 'https://emubrowser.com/sites/default/files/bios/dsp.bin') {
        return new Response(Buffer.from('BIOS_DATA'), { status: 200 });
      }
      if (url === 'https://emubrowser.com/sites/default/files/games/consoles/dos/keen4.jsdos') {
        return new Response(Buffer.from('PK\x03\x04FAKE_JSDOS_BUNDLE'), { status: 200 });
      }
      if (url.includes('/igdb/covers/') || url.includes('/igdb/screenshots/')) {
        return new Response(TINY_WEBP, { status: 200, headers: { 'content-type': 'image/webp' } });
      }
      if (url.startsWith('https://emubrowser.com/sites/default/files/emu/data/')) {
        if (url.includes('/cores/')) {
          return new Response('Not Found', { status: 404 });
        }
        return new Response('// emulatorjs runtime stub', {
          status: 200,
          headers: { 'content-type': 'application/javascript' },
        });
      }
      if (url.startsWith('https://cdn.emulatorjs.org/4.2.1/data/cores/')) {
        const isJson = url.endsWith('.json');
        return new Response(isJson ? '{"core":"snes9x","buildStart":"2025-01-01"}' : Buffer.from('FAKE_WASM_CORE'), {
          status: 200,
          headers: { 'content-type': isJson ? 'application/json' : 'application/octet-stream' },
        });
      }
      if (url.startsWith('https://v8.js-dos.com/latest/')) {
        return new Response('// js-dos runtime stub', {
          status: 200,
          headers: { 'content-type': 'application/javascript' },
        });
      }
      return new Response('Not Found', { status: 404 });
    };

    const service = new EmuBrowserService({
      dataDir,
      appsRoot,
      kidPort: 4000,
      fetchImpl: mockFetch,
      listApps: () => [...installedApps.values()],
      upsertWebApp: async (input) => {
        const base: AppManifest = {
          slug: input.slug,
          title: input.title,
          subtitle: input.subtitle ?? '',
          runner: 'webapp',
          economyTier: input.economyTier,
          iconUrl: input.iconUrl ?? '/assets/icon-launchpad.jpg',
          visible: true,
          earnCoinsPer15Min: input.earnCoinsPer15Min ?? 0,
          dailyEarnCap: input.dailyEarnCap ?? 0,
          maxMilestoneCoinsPerHour: 0,
          unlockCostCoins: input.unlockCostCoins ?? 20,
          sessionBlockMinutes: 15,
          webapp: { mode: input.mode ?? 'local-bundle', entryUrl: input.entryUrl, allowedDomains: [] },
        };
        const app: AppManifest = {
          ...base,
          packageSpec: synthesizeGamePackage(base, {
            ...(input.packageSpec ?? {}),
            ...(input.platform ? { platform: input.platform } : {}),
          }),
        };
        installedApps.set(app.slug, app);
        return { app };
      },
      deleteAppRow: (slug) => installedApps.delete(slug),
      broadcastCatalogUpdated: (slug) => broadcasts.push(slug),
    });

    // 1. Live catalog crawl + schema validation
    const cat = await service.getCatalog();
    assert.equal(EmuBrowserCatalogResponseSchema.safeParse(cat).success, true);
    assert.equal(cat.consoles.length, EMUBROWSER_CONSOLES.length);
    assert.equal(cat.totalCount, 2);
    assert.equal(cat.stale, false);
    assert.equal(existsSync(path.join(dataDir, 'emubrowser-catalog.json')), true);

    // 2. Cover thumbnail cache (miss -> hit while offline!)
    const coverPath = '/sites/default/files/styles/max_325x325/public/igdb/covers/smw.webp?itok=1';
    const c1 = await service.getCachedEmuBrowserCover(coverPath);
    assert.equal(c1.cacheHit, false);
    assert.equal(c1.contentType, 'image/webp');

    // 3. Install EmulatorJS SNES game (ROM with spaces + BIOS + cover + 2 screenshots)
    const snesInstall = await service.installEmuBrowserGame({
      pagePath: '/games/snes/super-mario-world',
      economyTier: 'play',
      unlockCostCoins: 25,
    });
    assert.equal(EmuBrowserInstallResultSchema.safeParse(snesInstall).success, true);
    assert.equal(snesInstall.engine, 'emulatorjs');
    assert.equal(snesInstall.screenshotsCached, 2);
    assert.equal(snesInstall.runtimePrewarmed, true);
    assert.equal(snesInstall.app.slug, 'snes-super-mario-world');
    assert.equal(snesInstall.app.iconUrl, '/apps/snes-super-mario-world/cover.webp');
    assert.equal(snesInstall.app.packageSpec?.mediaType, 'snes-cart');
    assert.equal(snesInstall.app.packageSpec?.frontCoverUrl, '/apps/snes-super-mario-world/cover.webp');
    assert.deepEqual(snesInstall.app.packageSpec?.backScreenshots, [
      '/apps/snes-super-mario-world/shot-0.webp',
      '/apps/snes-super-mario-world/shot-1.webp',
    ]);
    assert.equal(existsSync(path.join(appsRoot, 'snes-super-mario-world', 'game.zip')), true);
    assert.equal(existsSync(path.join(appsRoot, 'snes-super-mario-world', 'bios.bin')), true);
    assert.equal(existsSync(path.join(appsRoot, 'snes-super-mario-world', 'index.html')), true);
    assert.ok(requestedUrls.includes('https://emubrowser.com/sites/default/files/games/consoles/snes/Super%20Mario%20World.zip'));

    // 4. Install js-dos DOS game
    const dosInstall = await service.installEmuBrowserGame({
      pagePath: '/games/dos/keen-4',
      economyTier: 'learn',
      earnCoinsPer15Min: 15,
    });
    assert.equal(dosInstall.engine, 'js-dos');
    assert.equal(dosInstall.app.slug, 'dos-keen-4');
    assert.equal(dosInstall.app.packageSpec?.mediaType, 'cd-jewel');
    assert.equal(dosInstall.runtimePrewarmed, true);
    assert.equal(existsSync(path.join(appsRoot, 'dos-keen-4', 'game.jsdos')), true);

    // 5. Go completely offline: verify catalog stale fallback, cached cover hit, and cached runtime proxy hit!
    offline = true;
    const c2 = await service.getCachedEmuBrowserCover(coverPath);
    assert.equal(c2.cacheHit, true);

    const runtimeHit = await service.resolveRuntimeAsset('data/loader.js');
    assert.equal(runtimeHit.cacheHit, true);
    assert.equal(runtimeHit.contentType, 'application/javascript; charset=utf-8');

    const coreReportHit = await service.resolveRuntimeAsset('data/cores/reports/snes9x.json');
    assert.equal(coreReportHit.cacheHit, true);
    assert.equal(coreReportHit.contentType, 'application/json; charset=utf-8');

    const coreDataHit = await service.resolveRuntimeAsset('data/cores/snes9x-wasm.data');
    assert.equal(coreDataHit.cacheHit, true);
    assert.equal(coreDataHit.contentType, 'application/octet-stream');

    const coreLegacyHit = await service.resolveRuntimeAsset('data/cores/snes9x-legacy-wasm.data');
    assert.equal(coreLegacyHit.cacheHit, true);
    assert.equal(coreLegacyHit.contentType, 'application/octet-stream');

    const dosRuntimeHit = await service.resolveRuntimeAsset('js-dos/emulators/emulators.js');
    assert.equal(dosRuntimeHit.cacheHit, true);

    const offlineCatalog = await service.getCatalog({ forceRefresh: true });
    assert.equal(offlineCatalog.stale, true);
    assert.equal(offlineCatalog.totalCount, 2);
    assert.equal(offlineCatalog.items.every((i) => i.installed), true);

    const filteredDos = await service.getCatalog({ consoleId: 'dos', q: 'keen' });
    assert.equal(filteredDos.totalCount, 1);
    assert.equal(filteredDos.items[0].installedSlug, 'dos-keen-4');

    // 6. Uninstall safety: refuse built-in starter games, allow removing installed EmuBrowser games
    const refusedBuiltin = await service.uninstallEmuBrowserGame('lunchbox-lab');
    assert.equal(refusedBuiltin.ok, false);
    if (!refusedBuiltin.ok) assert.equal(refusedBuiltin.status, 403);

    const removed = await service.uninstallEmuBrowserGame('snes-super-mario-world');
    assert.equal(removed.ok, true);
    assert.equal(existsSync(path.join(appsRoot, 'snes-super-mario-world')), false);
    assert.equal(installedApps.has('snes-super-mario-world'), false);
    assert.ok(broadcasts.includes('snes-super-mario-world'));
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('game-packaging maps all extended EmuBrowser consoles and preserves frontCoverUrl & backScreenshots hints', () => {
  const expectedMap: Array<[string, string]> = [
    ['snes', 'snes-cart'],
    ['nes', 'nes-cart'],
    ['gba', 'gba-cart'],
    ['gameboy', 'gba-cart'],
    ['gamegear', 'gba-cart'],
    ['nds', 'gba-cart'],
    ['virtualboy', 'gba-cart'],
    ['n64', 'n64-cart'],
    ['genesis', 'genesis-cart'],
    ['atari2600', 'nes-cart'],
    ['psx', 'cd-jewel'],
    ['saturn', 'cd-jewel'],
    ['dos', 'cd-jewel'],
  ];

  for (const [platform, expectedMediaType] of expectedMap) {
    const app: AppManifest = {
      slug: `${platform}-test-game`,
      title: `Test ${platform}`,
      subtitle: 'Retro test',
      runner: 'webapp',
      economyTier: 'play',
      iconUrl: `/apps/${platform}-test-game/cover.webp`,
      visible: true,
      earnCoinsPer15Min: 0,
      dailyEarnCap: 0,
      maxMilestoneCoinsPerHour: 0,
      unlockCostCoins: 20,
      sessionBlockMinutes: 15,
      webapp: { mode: 'local-bundle', entryUrl: `http://127.0.0.1:4000/apps/${platform}-test-game/index.html`, allowedDomains: [] },
    };

    assert.equal(detectMediaType(app, { platform }), expectedMediaType, `Expected ${platform} -> ${expectedMediaType}`);
    const spec = synthesizeGamePackage(app, {
      platform,
      frontCoverUrl: `/apps/${platform}-test-game/cover.webp`,
      backScreenshots: [`/apps/${platform}-test-game/shot-0.webp`, `/apps/${platform}-test-game/shot-1.webp`],
    });
    assert.equal(GamePackageSpecSchema.safeParse(spec).success, true);
    assert.equal(spec.mediaType, expectedMediaType);
    assert.equal(spec.frontCoverUrl, `/apps/${platform}-test-game/cover.webp`);
    assert.deepEqual(spec.backScreenshots, [
      `/apps/${platform}-test-game/shot-0.webp`,
      `/apps/${platform}-test-game/shot-1.webp`,
    ]);
  }
});

test('isPsxMouseGame identifies native PlayStation Mouse titles and buildEmulatorJsIndexHtml applies 3D DPR cap + PSX options', () => {
  assert.equal(isPsxMouseGame('psx-myst', 'Myst'), true);
  assert.equal(isPsxMouseGame('psx-riven', 'Riven: The Sequel to Myst'), true);
  assert.equal(isPsxMouseGame('psx-broken-sword', 'Broken Sword'), true);
  assert.equal(isPsxMouseGame('psx-spyro-dragon', 'Spyro the Dragon'), false);
  assert.equal(isPsxMouseGame('psx-oddworld-abes-oddysee', "Oddworld: Abe's Oddysee"), false);

  const psxHtml = buildEmulatorJsIndexHtml({
    slug: 'psx-myst',
    title: 'Myst',
    ejsCore: 'psx',
    romFilename: 'game.chd',
    biosFilename: 'bios.zip',
    coverFilename: 'cover.webp',
  });
  assert.ok(psxHtml.includes('xploreos-emu-v2'));
  assert.ok(psxHtml.includes("Object.defineProperty(window, 'devicePixelRatio'"));
  assert.ok(psxHtml.includes("pcsx_rearmed_frameskip_type: 'auto'"));
  assert.ok(psxHtml.includes("pcsx_rearmed_spu_reverb: 'disabled'"));

  const snesHtml = buildEmulatorJsIndexHtml({
    slug: 'snes-smw',
    title: 'Super Mario World',
    ejsCore: 'snes',
    romFilename: 'game.zip',
  });
  assert.ok(!snesHtml.includes('pcsx_rearmed_frameskip_type'));
  assert.ok(!snesHtml.includes("Object.defineProperty(window, 'devicePixelRatio'"));
});

test('EmuBrowserService upgrades installed PS1 bundles to native DuckStation (mouse for Myst, gamepad for Spyro) and supports safe uninstall', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xploreos-psx-native-'));
  const dataDir = path.join(tmpDir, 'data');
  const appsRoot = path.join(tmpDir, 'apps');

  try {
    const installedApps = new Map<string, AppManifest>();
    const broadcasts: Array<string | undefined> = [];

    // Seed two previously-installed webapp PS1 games on disk (simulating existing MacBook Pro state)
    for (const [slug, title, pagePath] of [
      ['psx-myst', 'Myst', '/games/psx/myst'],
      ['psx-spyro-dragon', 'Spyro the Dragon', '/games/psx/spyro-dragon'],
    ] as const) {
      const appDir = path.join(appsRoot, slug);
      await fs.mkdir(appDir, { recursive: true });
      await fs.writeFile(path.join(appDir, 'game.chd'), Buffer.from('FAKE_CHD'));
      await fs.writeFile(path.join(appDir, 'bios.zip'), Buffer.from('FAKE_BIOS'));
      await fs.writeFile(path.join(appDir, 'cover.webp'), TINY_WEBP);
      await fs.writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body>legacy</body></html>');
      await fs.writeFile(
        path.join(appDir, 'emubrowser.json'),
        JSON.stringify({
          source: 'emubrowser',
          pagePath,
          consoleId: 'psx',
          slug,
          title,
          engine: 'emulatorjs',
          romFile: 'game.chd',
          romBytes: 8,
          installedAt: '2026-12-21T00:00:00.000Z',
        })
      );
      installedApps.set(slug, {
        slug,
        title,
        subtitle: 'PS1 · Classic',
        runner: 'webapp',
        economyTier: 'play',
        iconUrl: `/apps/${slug}/cover.webp`,
        visible: true,
        earnCoinsPer15Min: 0,
        dailyEarnCap: 0,
        maxMilestoneCoinsPerHour: 0,
        unlockCostCoins: 20,
        sessionBlockMinutes: 15,
        webapp: {
          mode: 'local-bundle',
          entryUrl: `http://127.0.0.1:4000/apps/${slug}/index.html`,
          allowedDomains: [],
        },
      });
    }

    const service = new EmuBrowserService({
      dataDir,
      appsRoot,
      kidPort: 4000,
      isNativePsxAvailable: () => true,
      listApps: () => [...installedApps.values()],
      upsertWebApp: async (input) => {
        const app: AppManifest = {
          slug: input.slug,
          title: input.title,
          subtitle: input.subtitle ?? '',
          runner: 'webapp',
          economyTier: input.economyTier,
          iconUrl: input.iconUrl ?? '/assets/icon-launchpad.jpg',
          visible: true,
          earnCoinsPer15Min: input.earnCoinsPer15Min ?? 0,
          dailyEarnCap: input.dailyEarnCap ?? 0,
          maxMilestoneCoinsPerHour: 0,
          unlockCostCoins: input.unlockCostCoins ?? 20,
          sessionBlockMinutes: input.sessionBlockMinutes ?? 15,
          webapp: { mode: 'local-bundle', entryUrl: input.entryUrl, allowedDomains: [] },
        };
        installedApps.set(app.slug, app);
        return { app };
      },
      registerRetroGame: (input) => {
        const app: AppManifest = {
          slug: input.slug,
          title: input.title,
          subtitle: input.subtitle ?? '',
          runner: 'retro',
          economyTier: input.economyTier,
          iconUrl: input.iconUrl ?? '/assets/icon-launchpad.jpg',
          visible: true,
          earnCoinsPer15Min: input.earnCoinsPer15Min ?? 0,
          dailyEarnCap: input.dailyEarnCap ?? 0,
          maxMilestoneCoinsPerHour: 0,
          unlockCostCoins: input.unlockCostCoins ?? 20,
          sessionBlockMinutes: input.sessionBlockMinutes ?? 15,
          retro: {
            engine: input.engine,
            mediaPath: input.mediaPath,
            launchExe: input.launchExe,
          },
          packageSpec: synthesizeGamePackage(
            {
              slug: input.slug,
              title: input.title,
              subtitle: input.subtitle ?? '',
              runner: 'retro',
              economyTier: input.economyTier,
              iconUrl: input.iconUrl ?? '/assets/icon-launchpad.jpg',
              visible: true,
              earnCoinsPer15Min: 0,
              dailyEarnCap: 0,
              maxMilestoneCoinsPerHour: 0,
              unlockCostCoins: 20,
              sessionBlockMinutes: 15,
            },
            input.packageSpec
          ),
        };
        installedApps.set(app.slug, app);
        return app;
      },
      deleteAppRow: (slug) => installedApps.delete(slug),
      broadcastCatalogUpdated: (slug) => broadcasts.push(slug),
    });

    const synced = await service.syncInstalledBundles();
    assert.deepEqual(synced.upgradedNativePsx.sort(), ['psx-myst', 'psx-spyro-dragon']);
    assert.deepEqual(synced.refreshedHtml.sort(), ['psx-myst', 'psx-spyro-dragon']);

    const myst = installedApps.get('psx-myst')!;
    assert.equal(myst.runner, 'retro');
    assert.equal(myst.retro?.engine, 'psx');
    assert.equal(myst.retro?.launchExe, 'mouse');
    assert.equal(myst.retro?.mediaPath, path.join(appsRoot, 'psx-myst', 'game.chd'));
    assert.ok(myst.packageSpec?.controlsMap.some((c) => /mouse|trackpad/i.test(c.keys)));

    const spyro = installedApps.get('psx-spyro-dragon')!;
    assert.equal(spyro.runner, 'retro');
    assert.equal(spyro.retro?.engine, 'psx');
    assert.equal(spyro.retro?.launchExe, 'gamepad');

    // Legacy index.html was refreshed to v2 too
    const mystHtml = await fs.readFile(path.join(appsRoot, 'psx-myst', 'index.html'), 'utf8');
    assert.ok(mystHtml.includes('xploreos-emu-v2'));

    // Second sync is idempotent
    const syncedAgain = await service.syncInstalledBundles();
    assert.deepEqual(syncedAgain.upgradedNativePsx, []);
    assert.deepEqual(syncedAgain.refreshedHtml, []);

    // Upgraded native PS1 EmuBrowser bundle can still be safely uninstalled
    const removed = await service.uninstallEmuBrowserGame('psx-myst');
    assert.equal(removed.ok, true);
    assert.equal(existsSync(path.join(appsRoot, 'psx-myst')), false);
    assert.equal(installedApps.has('psx-myst'), false);
    assert.ok(broadcasts.includes('psx-myst'));
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
