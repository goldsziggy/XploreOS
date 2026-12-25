import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import Database from 'better-sqlite3';
import { PDFDocument } from 'pdf-lib';
import type { ShellWsEvent } from '@xploreos/shared';
import {
  PrinterService,
  buildTestPagePdf,
  isValidPrinterName,
  parseDiscoveredPrinterUri,
  parseLpJobId,
  parseLpinfoOutput,
  parseLpstatOutput,
} from './printers.js';
import { ActivityTrackerService, ensureActivitySchema } from './activity-tracker.js';
import { regenerateChromiumPolicy } from './sideloader.js';

describe('Chromium printing & kiosk lockdown policy', () => {
  it('writes PrintingEnabled: true and locks down browser history, bookmarks, task manager, and internal URLs', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xploreos-policy-test-'));
    const policyPath = path.join(tmpDir, 'xploreos.json');
    try {
      const res = await regenerateChromiumPolicy([], policyPath);
      assert.equal(res.written, true);
      const doc = JSON.parse(await fs.readFile(policyPath, 'utf8')) as Record<string, unknown>;
      assert.equal(doc.PrintingEnabled, true);
      assert.equal(doc.SavingBrowserHistoryDisabled, true);
      assert.equal(doc.AllowDeletingBrowserHistory, false);
      assert.equal(doc.BookmarkBarEnabled, false);
      assert.equal(doc.EditBookmarksEnabled, false);
      assert.equal(doc.TaskManagerEndProcessEnabled, false);
      assert.equal(doc.BrowserGuestModeEnabled, false);
      assert.equal(doc.BrowserAddPersonEnabled, false);
      assert.equal(doc.DeveloperToolsAvailability, 2);
      assert.equal(doc.DownloadRestrictions, 3);
      assert.equal(doc.DefaultPopupsSetting, 2);
      const blocklist = doc.URLBlocklist as string[];
      assert.ok(Array.isArray(blocklist));
      for (const blocked of [
        '*',
        'chrome://history',
        'chrome://downloads',
        'chrome://bookmarks',
        'chrome://settings',
        'chrome://extensions',
        'chrome://flags',
        'view-source:*',
        'file://*',
      ]) {
        assert.ok(blocklist.includes(blocked), `Expected ${blocked} in URLBlocklist`);
      }
      assert.equal(blocklist.includes('chrome://print'), false, 'chrome://print must remain usable for PrintingEnabled');

      // Static OS policy matches regenerated policy invariants & Sway config blocks browser accelerators
      const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../../..');
      const staticPolicy = JSON.parse(
        await fs.readFile(path.join(repoRoot, 'os/etc/chromium/policies/managed/xploreos.json'), 'utf8')
      ) as Record<string, unknown>;
      assert.equal(staticPolicy.SavingBrowserHistoryDisabled, true);
      assert.ok((staticPolicy.URLBlocklist as string[]).includes('chrome://history'));
      assert.equal(staticPolicy.PrintingEnabled, true);

      const swayConfig = await fs.readFile(path.join(repoRoot, 'os/etc/sway/config'), 'utf8');
      for (const binding of [
        'bindsym Control+h nop',
        'bindsym Control+j nop',
        'bindsym Control+t nop',
        'bindsym Control+n nop',
        'bindsym Shift+Escape nop',
        'bindsym Mod1+Left nop',
        'bindsym Mod1+Right nop',
        'bindsym F5 nop',
      ]) {
        assert.ok(swayConfig.includes(binding), `Expected Sway config to include "${binding}"`);
      }
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('PrinterService parsers, validation, and mock/linux workflows', () => {
  it('parses Canon TS9500 ipps:// URI cleanly into suggestedName and label', () => {
    const parsed = parseDiscoveredPrinterUri(
      'ipps://Canon%20TS9500%20series._ipps._tcp.local/'
    );
    assert.ok(parsed);
    assert.equal(parsed.protocol, 'ipps');
    assert.equal(parsed.label, 'Canon TS9500 series');
    assert.equal(parsed.suggestedName, 'Canon_TS9500_series');
    assert.equal(parsed.uri, 'ipps://Canon%20TS9500%20series._ipps._tcp.local/');
  });

  it('parses lpinfo -v output, filters generic backends, and sorts ipps first', () => {
    const stdout = [
      'file cups-brf:/',
      'network ipp',
      'network ipps',
      'network http',
      'direct usb://Brother/HL-L2350DW%20series?serial=E78234',
      'network dnssd://HP%20ENVY%206000._ipp._tcp.local/?uuid=abc123',
      'network ipps://Canon%20TS9500%20series._ipps._tcp.local/',
    ].join('\n');

    const discovered = parseLpinfoOutput(stdout);
    assert.equal(discovered.length, 3);
    assert.equal(discovered[0].protocol, 'ipps');
    assert.equal(discovered[0].suggestedName, 'Canon_TS9500_series');
    assert.equal(discovered[1].protocol, 'dnssd');
    assert.equal(discovered[1].label, 'HP ENVY 6000');
    assert.equal(discovered[2].protocol, 'usb');
    assert.equal(discovered[2].label, 'Brother HL-L2350DW series');
  });

  it('parses lpstat -p -d -v output into printers and default destination', () => {
    const stdout = [
      'printer Canon_TS9500_series is idle.  enabled since Mon 23 Dec 2026 09:00:00 AM EST',
      'printer Office_Laser now printing Office_Laser-14.  enabled since Mon 23 Dec 2026 09:05:00 AM EST',
      'printer Old_Inkjet disabled since Sun 22 Dec 2026 05:00:00 PM EST -',
      'system default destination: Canon_TS9500_series',
      'device for Canon_TS9500_series: ipps://Canon%20TS9500%20series._ipps._tcp.local/',
      'device for Office_Laser: ipp://192.168.1.42/ipp/print',
      'device for Old_Inkjet: usb://HP/DeskJet%202700',
    ].join('\n');

    const { printers, defaultPrinter } = parseLpstatOutput(stdout);
    assert.equal(defaultPrinter, 'Canon_TS9500_series');
    assert.equal(printers.length, 3);

    const canon = printers.find((p) => p.name === 'Canon_TS9500_series');
    assert.ok(canon);
    assert.equal(canon.isDefault, true);
    assert.equal(canon.state, 'idle');
    assert.equal(canon.accepting, true);
    assert.equal(canon.uri, 'ipps://Canon%20TS9500%20series._ipps._tcp.local/');

    const laser = printers.find((p) => p.name === 'Office_Laser');
    assert.ok(laser);
    assert.equal(laser.isDefault, false);
    assert.equal(laser.state, 'printing');

    const inkjet = printers.find((p) => p.name === 'Old_Inkjet');
    assert.ok(inkjet);
    assert.equal(inkjet.state, 'stopped');
    assert.equal(inkjet.accepting, false);
  });

  it('strictly validates safe printer names against command/flag injection', () => {
    assert.equal(isValidPrinterName('Canon_TS9500_series'), true);
    assert.equal(isValidPrinterName('HP-LaserJet.2'), true);
    assert.equal(isValidPrinterName(''), false);
    assert.equal(isValidPrinterName('-d'), false);
    assert.equal(isValidPrinterName('Canon TS9500'), false);
    assert.equal(isValidPrinterName('printer;rm -rf /'), false);
    assert.equal(isValidPrinterName('../etc/passwd'), false);
    assert.equal(parseLpJobId('request id is Canon_TS9500_series-42 (1 file(s))'), 'Canon_TS9500_series-42');
  });

  it('generates a crisp 1-page US Letter test-page PDF and prints in mock mode', async () => {
    const pdfBytes = await buildTestPagePdf({
      printerName: 'Canon_TS9500_series',
      hostname: 'xploreos-test',
      timestamp: '2026-12-23T17:45:00.000Z',
    });
    const doc = await PDFDocument.load(pdfBytes);
    assert.equal(doc.getPageCount(), 1);
    const { width, height } = doc.getPage(0).getSize();
    assert.equal(width, 612);
    assert.equal(height, 792);

    const svc = new PrinterService({ mode: 'mock', hostname: 'xploreos-test' });
    const status = await svc.getStatus();
    assert.equal(status.mode, 'mock');
    assert.equal(status.cupsActive, true);
    assert.equal(status.defaultPrinter, 'Canon_TS9500_series');

    const badDefault = await svc.setDefaultPrinter('bad;name');
    assert.equal(badDefault.ok, false);

    const setup = await svc.autoSetupPrinters({
      uri: 'ipp://192.168.1.90/ipp/print',
      name: 'Study_Room_Printer',
    });
    assert.equal(setup.ok, true);
    assert.deepEqual(setup.configured, ['Study_Room_Printer']);
    assert.equal(setup.status.defaultPrinter, 'Study_Room_Printer');

    const switchBack = await svc.setDefaultPrinter('Canon_TS9500_series');
    assert.equal(switchBack.ok, true);
    assert.equal(switchBack.status.defaultPrinter, 'Canon_TS9500_series');

    const testPrint = await svc.printTestPage();
    assert.equal(testPrint.ok, true);
    assert.equal(testPrint.printer, 'Canon_TS9500_series');
    assert.ok(testPrint.jobId?.startsWith('Canon_TS9500_series-'));
    assert.ok((testPrint.pdfBytesLength ?? 0) > 500);
  });

  it('executes expected CUPS commands without shell interpolation in linux mode', async () => {
    const calls: Array<{ file: string; args: string[] }> = [];
    const svc = new PrinterService({
      mode: 'linux',
      hostname: 'xploreos-host',
      execCommand: async (file, args) => {
        calls.push({ file, args });
        if (file === 'systemctl' && args[0] === 'is-active') {
          return { exitCode: 0, stdout: 'active\n', stderr: '' };
        }
        if (file === 'lpstat') {
          return {
            exitCode: 0,
            stdout: [
              'printer Canon_TS9500_series is idle.  enabled since Mon 23 Dec 2026',
              'system default destination: Canon_TS9500_series',
              'device for Canon_TS9500_series: ipps://Canon%20TS9500%20series._ipps._tcp.local/',
            ].join('\n'),
            stderr: '',
          };
        }
        if (file === 'lpinfo') {
          return {
            exitCode: 0,
            stdout: 'network ipps://Canon%20TS9500%20series._ipps._tcp.local/\n',
            stderr: '',
          };
        }
        if (file === 'rpm') {
          return {
            exitCode: 0,
            stdout: 'cups-filters-driverless-2.0.1-1.fc41.x86_64\nipp-usb-0.9.28-1.fc41.x86_64\n',
            stderr: '',
          };
        }
        if (file === 'lp') {
          return {
            exitCode: 0,
            stdout: 'request id is Canon_TS9500_series-9 (1 file(s))\n',
            stderr: '',
          };
        }
        return { exitCode: 0, stdout: '', stderr: '' };
      },
    });

    const setup = await svc.autoSetupPrinters();
    assert.equal(setup.ok, true);
    assert.deepEqual(setup.configured, ['Canon_TS9500_series']);
    assert.ok(
      calls.some(
        (c) =>
          c.file === 'lpadmin' &&
          c.args.join(' ') ===
            '-p Canon_TS9500_series -E -v ipps://Canon%20TS9500%20series._ipps._tcp.local/ -m everywhere'
      )
    );
    assert.ok(calls.some((c) => c.file === 'cupsenable' && c.args[0] === 'Canon_TS9500_series'));
    assert.ok(calls.some((c) => c.file === 'cupsaccept' && c.args[0] === 'Canon_TS9500_series'));

    const printRes = await svc.printPdfBuffer(Buffer.from('%PDF-1.4\n%%EOF'), {
      title: 'Fraction Sheet',
      printer: 'Canon_TS9500_series',
      copies: 99, // clamped to 5
    });
    assert.equal(printRes.ok, true);
    assert.equal(printRes.jobId, 'Canon_TS9500_series-9');
    const lpCall = calls.find((c) => c.file === 'lp');
    assert.ok(lpCall);
    assert.equal(lpCall.args[0], '-t');
    assert.equal(lpCall.args[1], 'Fraction Sheet');
    assert.equal(lpCall.args[2], '-d');
    assert.equal(lpCall.args[3], 'Canon_TS9500_series');
    assert.equal(lpCall.args[4], '-n');
    assert.equal(lpCall.args[5], '5');
    // Temp file should be cleaned up after lp exits
    const tmpFile = lpCall.args[6];
    await assert.rejects(() => fs.access(tmpFile));
  });
});

describe('ActivityTrackerService live presence, deduplication, filtering, and backfill', () => {
  it('tracks live presence, detects staleness >90s, and deduplicates app switches', () => {
    const sqlite = new Database(':memory:');
    const events: ShellWsEvent[] = [];
    let fakeNow = Date.parse('2026-12-23T15:00:00.000Z');

    const tracker = new ActivityTrackerService({
      sqlite,
      broadcastShellEvent: (ev) => events.push(ev),
      getChildName: () => 'Max',
      now: () => fakeNow,
    });

    // Heartbeat 1: opens Education Center
    const hb1 = tracker.recordHeartbeat({
      childId: 'child-max',
      surface: 'education_center',
      activeAppSlug: 'education-center',
      activeAppTitle: 'Education Center',
      activeDetail: 'Grade 1 Math',
      openWindowsCount: 1,
      openWindowTitles: ['Education Center'],
    });
    assert.equal(hb1.online, true);
    assert.equal(hb1.childName, 'Max');
    assert.equal(hb1.activeSurface, 'education_center');

    // Heartbeat 2 (5s later): same app -> should NOT create a second log entry
    fakeNow += 5_000;
    tracker.recordHeartbeat({
      childId: 'child-max',
      surface: 'education_center',
      activeAppSlug: 'education-center',
      activeAppTitle: 'Education Center',
      activeDetail: 'Grade 1 Math',
    });

    // Heartbeat 3 (10s later): switches to GLYPHKIN game -> logs 1 crisp 'game' event
    fakeNow += 10_000;
    tracker.recordHeartbeat({
      childId: 'child-max',
      surface: 'game',
      activeAppSlug: 'glyphkin',
      activeAppTitle: 'GLYPHKIN',
      activeGameTitle: 'GLYPHKIN',
      playSessionRemainingSec: 720,
    });

    const feed = tracker.getActivityFeed('child-max');
    assert.equal(feed.entries.length, 2);
    assert.equal(feed.entries[0].category, 'game');
    assert.equal(feed.entries[0].title, 'Playing GLYPHKIN');
    assert.equal(feed.entries[1].category, 'app');
    assert.equal(feed.entries[1].title, 'Opened Education Center');
    assert.ok(events.some((e) => e.type === 'CHILD_ACTIVITY_UPDATED' && e.profileId === 'child-max'));

    // Still online at +60s
    fakeNow += 60_000;
    const liveFresh = tracker.getLiveActivity('child-max');
    assert.equal(liveFresh.online, true);

    // Offline / idle after >90s total since last heartbeat
    fakeNow += 40_000;
    const liveStale = tracker.getLiveActivity('child-max');
    assert.equal(liveStale.online, false);
    assert.equal(liveStale.activeSurface, 'idle');
    assert.equal(liveStale.idleSeconds, 100);
  });

  it('filters by category and search and computes accurate daily summary counts', () => {
    const sqlite = new Database(':memory:');
    const nowMs = Date.now();
    const tracker = new ActivityTrackerService({
      sqlite,
      now: () => nowMs,
    });

    tracker.recordEvent({
      childId: 'child-1',
      category: 'worksheet',
      action: 'worksheet_submitted',
      title: 'Submitted Fractions Quest',
      detail: 'math · Grade 2',
      appSlug: 'xplore-preview',
    });
    tracker.recordEvent({
      childId: 'child-1',
      category: 'compass',
      action: 'compass_chat',
      title: 'Asked Compass',
      detail: 'How do volcanoes erupt?',
      appSlug: 'ask-compass',
    });
    tracker.recordEvent({
      childId: 'child-1',
      category: 'print',
      action: 'kid_print_worksheet',
      title: 'Printed Fractions Quest',
      detail: 'Sent to Canon_TS9500_series',
      appSlug: 'xplore-preview',
    });
    tracker.recordEvent({
      childId: 'child-1',
      category: 'desk',
      action: 'saved_doc',
      title: 'Saved DRAGON_STORY.DOC',
      detail: 'My Stories · 84 words',
      appSlug: 'story-writer',
    });

    const all = tracker.getActivityFeed('child-1');
    assert.equal(all.entries.length, 4);
    assert.equal(all.summary.totalToday, 4);
    assert.equal(all.summary.worksheetsToday, 1);
    assert.equal(all.summary.compassPromptsToday, 1);
    assert.equal(all.summary.printsToday, 1);
    assert.ok(all.summary.appsUsedToday.includes('xplore-preview'));
    assert.ok(all.summary.appsUsedToday.includes('ask-compass'));
    assert.ok(all.summary.appsUsedToday.includes('story-writer'));

    const printsOnly = tracker.getActivityFeed('child-1', { category: 'print' });
    assert.equal(printsOnly.entries.length, 1);
    assert.equal(printsOnly.entries[0].action, 'kid_print_worksheet');

    const volcanoSearch = tracker.getActivityFeed('child-1', { search: 'volcanoes' });
    assert.equal(volcanoSearch.entries.length, 1);
    assert.equal(volcanoSearch.entries[0].category, 'compass');
  });

  it('backfills historical activity seamlessly when child_activity_log is empty', () => {
    const sqlite = new Database(':memory:');
    ensureActivitySchema(sqlite);

    // Seed legacy tables mimicking an upgraded appliance
    sqlite.exec(`
      CREATE TABLE worksheets (id TEXT PRIMARY KEY, title TEXT NOT NULL, subject TEXT NOT NULL);
      CREATE TABLE worksheet_attempts (
        attempt_id TEXT PRIMARY KEY,
        worksheet_id TEXT NOT NULL,
        child_id TEXT NOT NULL,
        auto_gradable_count INTEGER NOT NULL,
        correct_count INTEGER NOT NULL,
        submitted_at TEXT NOT NULL
      );
      CREATE TABLE kid_practice_daily_ledger (
        id TEXT PRIMARY KEY,
        child_id TEXT NOT NULL,
        date_key TEXT NOT NULL,
        worksheet_id TEXT NOT NULL,
        grade_band TEXT NOT NULL,
        subject TEXT NOT NULL,
        skill_slug TEXT NOT NULL,
        score_pct INTEGER,
        bonus_coins_granted INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE TABLE coin_ledger (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        delta INTEGER NOT NULL,
        reason_type TEXT NOT NULL,
        app_slug TEXT,
        note TEXT,
        created_at INTEGER NOT NULL,
        profile_id TEXT NOT NULL
      );
      CREATE TABLE mcp_audit_log (
        id TEXT PRIMARY KEY,
        plane TEXT NOT NULL,
        profile_id TEXT NOT NULL,
        app_slug TEXT,
        tool_name TEXT NOT NULL,
        display_tag TEXT NOT NULL,
        summary TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
    `);

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const unixSec = Math.floor(nowMs / 1000);

    sqlite.prepare('INSERT INTO worksheets (id, title, subject) VALUES (?, ?, ?)').run(
      'ws-1',
      'Regrouping Tens',
      'math'
    );
    sqlite
      .prepare(
        'INSERT INTO worksheet_attempts (attempt_id, worksheet_id, child_id, auto_gradable_count, correct_count, submitted_at) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run('att-1', 'ws-1', 'child-upgrade', 10, 9, nowIso);
    sqlite
      .prepare(
        'INSERT INTO kid_practice_daily_ledger (id, child_id, date_key, worksheet_id, grade_band, subject, skill_slug, score_pct, bonus_coins_granted, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run('pl-1', 'child-upgrade', '2026-12-23', 'ws-1', '1', 'math', 'place_value', 90, 5, nowIso);
    sqlite
      .prepare(
        'INSERT INTO coin_ledger (delta, reason_type, app_slug, note, created_at, profile_id) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(15, 'WORKSHEET_APPROVED', 'xplore-preview', 'Approved Regrouping Tens', unixSec, 'child-upgrade');
    sqlite
      .prepare(
        'INSERT INTO mcp_audit_log (id, plane, profile_id, app_slug, tool_name, display_tag, summary, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        'mcp-1',
        'kid_tutor',
        'child-upgrade',
        'xplore-preview',
        'pdf.show_scaffold',
        '[mcp: pdf.show_scaffold]',
        'Showed a ten-frame helper for problem 3.',
        nowMs
      );

    const tracker = new ActivityTrackerService({ sqlite, now: () => nowMs });
    const firstFeed = tracker.getActivityFeed('child-upgrade');
    assert.equal(firstFeed.entries.length, 4);
    const categories = new Set(firstFeed.entries.map((e) => e.category));
    assert.deepEqual(categories, new Set(['worksheet', 'practice', 'coins', 'compass']));

    // Second read should be idempotent (still 4 entries, no duplicates)
    const secondFeed = tracker.getActivityFeed('child-upgrade');
    assert.equal(secondFeed.entries.length, 4);
  });
});
