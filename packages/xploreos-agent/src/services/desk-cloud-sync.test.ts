import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { ChrootedDeskFs } from './desk-fs.js';
import {
  DeskCloudSyncService,
  normalizeDriveFolderId,
  renderDeckToHtml,
  renderDocToHtml,
} from './desk-cloud-sync.js';

const tmpDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tmpDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tmpDirs.length > 0) {
    const dir = tmpDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});

describe('Desk FS .DECK slide deck support', () => {
  it('saves, lists, reads, renames, and duplicates .DECK slide decks safely', async () => {
    const root = await makeTempDir('xploreos-desk-deck-');
    const deskRoot = path.join(root, 'desk');
    const backupRoot = path.join(root, 'backup');
    const deskFs = new ChrootedDeskFs(deskRoot, backupRoot);
    await deskFs.init();

    const deckJson = JSON.stringify({
      version: 1,
      title: 'Solar System Facts',
      themeId: 'space',
      slides: [
        { id: 's1', layout: 'title', title: 'Solar System', body: 'By Explorer' },
        { id: 's2', layout: 'bullets', title: 'Saturn', body: '• Icy rings\n• Gas giant' },
      ],
    });

    const saved = await deskFs.saveSlideDeck('School', 'solar_system', deckJson);
    assert.equal(saved, 'solar_system.DECK');

    const schoolFiles = await deskFs.listFiles('School');
    const deckEntry = schoolFiles.find((f) => f.name === 'solar_system.DECK');
    assert.ok(deckEntry, 'solar_system.DECK should appear in School folder');
    assert.equal(deckEntry.extension, '.DECK');

    const readBack = await deskFs.readFile('School', 'solar_system.DECK');
    assert.equal(readBack.extension, '.DECK');
    assert.match(readBack.contentType, /application\/json/);
    assert.equal(JSON.parse(readBack.buffer.toString('utf8')).title, 'Solar System Facts');

    const renamed = await deskFs.renameEntry('School', 'solar_system.DECK', 'planets_deck');
    assert.equal(renamed.name, 'planets_deck.DECK');

    const duped = await deskFs.duplicateEntry('School', 'planets_deck.DECK');
    assert.equal(duped.name, 'planets_deck Copy.DECK');

    await assert.rejects(
      () => deskFs.saveSlideDeck('School', '../escape.deck', deckJson),
      /traversal|invalid/i
    );
  });
});

describe('Google Drive Desk Sync helpers', () => {
  it('normalizes raw Drive folder IDs and full Drive URLs', () => {
    assert.equal(
      normalizeDriveFolderId('https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWx?usp=sharing'),
      '1AbCdEfGhIjKlMnOpQrStUvWx'
    );
    assert.equal(
      normalizeDriveFolderId('https://drive.google.com/drive/u/0/folders/1AbCdEfGhIjKlMnOpQrStUvWx'),
      '1AbCdEfGhIjKlMnOpQrStUvWx'
    );
    assert.equal(normalizeDriveFolderId('1AbCdEfGhIjKlMnOpQrStUvWx'), '1AbCdEfGhIjKlMnOpQrStUvWx');
    assert.equal(normalizeDriveFolderId('   '), null);
    assert.equal(normalizeDriveFolderId('not a valid id!'), null);
  });

  it('escapes HTML safely when rendering .DOC and .DECK files', () => {
    const docHtml = renderDocToHtml(
      'SCIENCE_REPORT.DOC',
      'Volcano Report\n\n• Lava is hot <script>alert(1)</script>\nIt cools into rock.'
    );
    assert.match(docHtml, /<h1>Volcano Report<\/h1>/);
    assert.match(docHtml, /<ul><li>Lava is hot &lt;script&gt;alert\(1\)&lt;\/script&gt;<\/li><\/ul>/);
    assert.doesNotMatch(docHtml, /<script>/);

    const deckHtml = renderDeckToHtml(
      'DINOS.DECK',
      JSON.stringify({
        version: 1,
        title: '<b>Dinos</b>',
        themeId: 'forest',
        slides: [{ id: '1', layout: 'fact', title: 'T-Rex', body: '• Big teeth <img src=x>' }],
      })
    );
    assert.match(deckHtml, /&lt;b&gt;Dinos&lt;\/b&gt;/);
    assert.match(deckHtml, /Slide 1 of 1/);
    assert.doesNotMatch(deckHtml, /<img src=x>/);
  });
});

describe('DeskCloudSyncService', () => {
  it('uploads .DOC (converted to Google Docs) and .DECK files, skips unchanged, and updates in-place on edit', async () => {
    const root = await makeTempDir('xploreos-cloud-sync-');
    const deskRoot = path.join(root, 'desk');
    const backupRoot = path.join(root, 'backup');
    const stateDir = path.join(root, 'gdrive-sync');

    const deskFs = new ChrootedDeskFs(deskRoot, backupRoot);
    await deskFs.init();

    await deskFs.saveStoryDoc('School', 'PLANET_ESSAY.DOC', 'Planet Essay\n\nMars is the red planet.');
    await deskFs.saveSlideDeck(
      'School',
      'MARS_DECK.DECK',
      JSON.stringify({
        version: 1,
        title: 'Mars Mission',
        themeId: 'space',
        slides: [
          { id: '1', layout: 'title', title: 'Mars Mission', body: 'By Explorer' },
          { id: '2', layout: 'bullets', title: 'Facts', body: '• Dusty red soil\n• Two tiny moons' },
        ],
      })
    );

    const { privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    });

    const recordedCalls: Array<{ method: string; url: string; bodyText: string }> = [];
    let folderCounter = 0;
    let fileCounter = 0;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? 'GET';
      const bodyText =
        typeof init?.body === 'string'
          ? init.body
          : init?.body instanceof Buffer
            ? init.body.toString('utf8')
            : '';
      recordedCalls.push({ method, url, bodyText });

      if (url === 'https://oauth2.googleapis.com/token') {
        return new Response(JSON.stringify({ access_token: 'mock-access-token', expires_in: 3600 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.startsWith('https://www.googleapis.com/drive/v3/files?q=')) {
        return new Response(JSON.stringify({ files: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === 'https://www.googleapis.com/drive/v3/files?fields=id' && method === 'POST') {
        folderCounter += 1;
        return new Response(JSON.stringify({ id: `folder-${folderCounter}` }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.startsWith('https://www.googleapis.com/upload/drive/v3/files')) {
        if (method === 'POST') {
          fileCounter += 1;
          return new Response(JSON.stringify({ id: `drive-file-${fileCounter}` }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (method === 'PATCH') {
          const match = /\/files\/([^?]+)/.exec(url);
          return new Response(JSON.stringify({ id: match?.[1] ?? 'patched-file' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      }
      return new Response('Not found', { status: 404 });
    };

    const sync = new DeskCloudSyncService({
      deskFs,
      stateDir,
      listProfiles: () => [{ id: 'child-explorer', displayName: 'Explorer' }],
      fetchImpl: mockFetch,
    });
    await sync.init();

    // Reject malformed service account JSON
    await assert.rejects(
      () => sync.updateConfig({ serviceAccountJson: '{bad json' }),
      /Invalid Service Account JSON/i
    );

    const configured = await sync.updateConfig({
      enabled: true,
      syncFolders: ['School'],
      convertToGoogleDocs: true,
      includeArt: false,
      driveFolderId: 'https://drive.google.com/drive/folders/1ParentRootFolderId99',
      serviceAccountJson: JSON.stringify({
        client_email: 'xploreos-sync@family-project.iam.gserviceaccount.com',
        private_key: privateKey,
      }),
    });

    assert.equal(configured.enabled, true);
    assert.equal(configured.hasCredentials, true);
    assert.equal(configured.authMode, 'service_account');
    assert.equal(configured.driveFolderId, '1ParentRootFolderId99');

    if (process.platform !== 'win32') {
      const dirStat = await fs.stat(stateDir);
      assert.equal(dirStat.mode & 0o777, 0o700);
      const cfgStat = await fs.stat(path.join(stateDir, 'config.json'));
      assert.equal(cfgStat.mode & 0o777, 0o600);
    }

    // First sync: uploads PLANET_ESSAY.DOC (as Google Doc) + MARS_DECK.DECK (as HTML slideshow)
    const run1 = await sync.syncNow();
    assert.equal(run1.ok, true);
    assert.equal(run1.uploaded, 2);
    assert.equal(run1.skipped, 0);
    assert.equal(run1.status.syncedFilesCount, 2);

    const postUploads = recordedCalls.filter(
      (c) => c.method === 'POST' && c.url.startsWith('https://www.googleapis.com/upload/drive/v3/files')
    );
    assert.equal(postUploads.length, 2);
    assert.ok(
      postUploads.some((c) => c.bodyText.includes('application/vnd.google-apps.document')),
      'Expected .DOC upload to convert into native Google Doc MIME type'
    );
    assert.ok(
      postUploads.some((c) => c.bodyText.includes('MARS_DECK (Slides).html')),
      'Expected .DECK upload to render as standalone HTML slideshow'
    );

    // Second sync with no changes: skips both files via SHA-256
    const run2 = await sync.syncNow();
    assert.equal(run2.ok, true);
    assert.equal(run2.uploaded, 0);
    assert.equal(run2.skipped, 2);

    // Edit PLANET_ESSAY.DOC and sync again: updates in-place with PATCH
    await deskFs.saveStoryDoc('School', 'PLANET_ESSAY.DOC', 'Planet Essay\n\nMars has Olympus Mons!');
    const run3 = await sync.syncNow();
    assert.equal(run3.ok, true);
    assert.equal(run3.uploaded, 1);
    assert.equal(run3.skipped, 1);
    const patchCalls = recordedCalls.filter((c) => c.method === 'PATCH');
    assert.equal(patchCalls.length, 1);

    // Clearing credentials disables sync cleanly
    const cleared = await sync.updateConfig({ clearCredentials: true });
    assert.equal(cleared.hasCredentials, false);
    assert.equal(cleared.enabled, false);
    assert.equal(cleared.authMode, 'unconfigured');
    sync.stop();
  });
});
