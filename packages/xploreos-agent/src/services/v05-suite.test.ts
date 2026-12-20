import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import Database from 'better-sqlite3';
import type { ShellWsEvent } from '@xploreos/shared';
import {
  HandyDictationService,
  KEY_LEFTMETA,
  KEY_RIGHTMETA,
  isModifierKeyCode,
} from './dictation.js';
import {
  ensureProfileWorld,
  getChild,
  listPickerProfiles,
  updateChild,
} from './profiles.js';
import { BUNDLED_STARTER_GAMES, syncBundledManifests } from '../starter-seed.js';
import {
  classifyMacTextKey,
  computeMacTextEdit,
} from '../../../starter-games/_sdk/shortcuts.js';
import {
  AntiRepeatRing,
  DifficultyDirector,
  TIERS,
} from '../../../starter-games/_sdk/procedural-director.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const STARTER_GAMES_ROOT = path.join(REPO_ROOT, 'packages/starter-games');

const ALL_12_GAME_SLUGS = [
  'lunchbox-lab',
  'spell-o-matic',
  'clockwork-bug-bot',
  'pie-patrol',
  'keyboard-meadow',
  'greenhollow',
  'supply-galley',
  'dispatch-desk',
  'torque-contraptions',
  'token-loom',
  'prompt-foundry',
  'verification-bureau',
] as const;

// ============================================================================
// 1. Track 2 — Mac Keyboard Commands (`mac-keymap` / `shortcuts.js` + keyd + DB)
// ============================================================================

test('mac-keymap handles Cmd+Arrows, Option+Arrows, Cmd+Backspace, Option+Backspace, and respects toggle', () => {
  const doc = 'First line here\nSecond line with words\nThird final line';
  const line2Start = doc.indexOf('Second');
  const line2Mid = doc.indexOf('with') + 2; // inside 'with'
  const line2End = doc.indexOf('\nThird');

  // Toggle OFF -> returns null for every Mac editing chord
  assert.equal(classifyMacTextKey({ key: 'ArrowLeft', metaKey: true }, false), null);
  assert.equal(classifyMacTextKey({ key: 'Backspace', metaKey: true }, false), null);
  assert.equal(classifyMacTextKey({ key: 'ArrowLeft', altKey: true }, false), null);

  // Cmd+Left / Cmd+Right -> line start / line end
  assert.equal(classifyMacTextKey({ key: 'ArrowLeft', metaKey: true }, true), 'line-start');
  assert.equal(classifyMacTextKey({ key: 'ArrowRight', metaKey: true }, true), 'line-end');
  const toLineStart = computeMacTextEdit(doc, line2Mid, line2Mid, 'line-start');
  assert.equal(toLineStart?.start, line2Start);
  assert.equal(toLineStart?.end, line2Start);
  const toLineEnd = computeMacTextEdit(doc, line2Mid, line2Mid, 'line-end');
  assert.equal(toLineEnd?.start, line2End);
  assert.equal(toLineEnd?.end, line2End);

  // Cmd+Shift+Left / Cmd+Shift+Right -> select to line start / end
  assert.equal(classifyMacTextKey({ key: 'ArrowLeft', metaKey: true, shiftKey: true }, true), 'select-line-start');
  assert.equal(classifyMacTextKey({ key: 'ArrowRight', metaKey: true, shiftKey: true }, true), 'select-line-end');
  const selLineStart = computeMacTextEdit(doc, line2Mid, line2Mid, 'select-line-start');
  assert.equal(selLineStart?.start, line2Start);
  assert.equal(selLineStart?.end, line2Mid);
  const selLineEnd = computeMacTextEdit(doc, line2Mid, line2Mid, 'select-line-end');
  assert.equal(selLineEnd?.start, line2Mid);
  assert.equal(selLineEnd?.end, line2End);

  // Cmd+Up / Cmd+Down -> document start / end (+Shift selection)
  assert.equal(classifyMacTextKey({ key: 'ArrowUp', metaKey: true }, true), 'doc-start');
  assert.equal(classifyMacTextKey({ key: 'ArrowDown', metaKey: true }, true), 'doc-end');
  assert.equal(computeMacTextEdit(doc, line2Mid, line2Mid, 'doc-start')?.start, 0);
  assert.equal(computeMacTextEdit(doc, line2Mid, line2Mid, 'doc-end')?.end, doc.length);
  const selDocTop = computeMacTextEdit(doc, line2Mid, line2Mid, 'select-doc-start');
  assert.equal(selDocTop?.start, 0);
  assert.equal(selDocTop?.end, line2Mid);

  // Option+Left / Option+Right -> previous / next word (+Shift selection)
  assert.equal(classifyMacTextKey({ key: 'ArrowLeft', altKey: true }, true), 'word-left');
  assert.equal(classifyMacTextKey({ key: 'ArrowRight', altKey: true }, true), 'word-right');
  const wordLeft = computeMacTextEdit('hello brave world', 17, 17, 'word-left');
  assert.equal(wordLeft?.start, 12); // start of 'world'
  const wordRight = computeMacTextEdit('hello brave world', 0, 0, 'word-right');
  assert.equal(wordRight?.end, 5); // end of 'hello'

  // Cmd+Backspace -> delete to start of current line
  assert.equal(classifyMacTextKey({ key: 'Backspace', metaKey: true }, true), 'delete-line-start');
  const delLine = computeMacTextEdit(doc, line2End, line2End, 'delete-line-start');
  assert.equal(delLine?.mutated, true);
  assert.equal(delLine?.value, 'First line here\n\nThird final line');
  assert.equal(delLine?.start, line2Start);

  // Option+Backspace -> delete previous word
  assert.equal(classifyMacTextKey({ key: 'Backspace', altKey: true }, true), 'delete-word');
  const delWord = computeMacTextEdit('hello brave world', 17, 17, 'delete-word');
  assert.equal(delWord?.mutated, true);
  assert.equal(delWord?.value, 'hello brave ');
  assert.equal(delWord?.start, 12);

  // keyd templates exist & keep Right Command clean for Handy STT
  for (const name of ['default.conf', 'mac-mode.conf', 'pc-mode.conf']) {
    const p = path.join(REPO_ROOT, 'os/etc/keyd', name);
    assert.ok(fs.existsSync(p), `Missing keyd config: ${p}`);
    const content = fs.readFileSync(p, 'utf8');
    assert.match(content, /rightmeta\s*=\s*rightmeta/);
    assert.match(content, /f12\s*=\s*f24/);
  }
  const macConf = fs.readFileSync(path.join(REPO_ROOT, 'os/etc/keyd/mac-mode.conf'), 'utf8');
  assert.match(macConf, /left\s*=\s*home/);
  assert.match(macConf, /right\s*=\s*end/);
  assert.match(macConf, /backspace\s*=\s*macro\(S-home backspace\)/);
});

// ============================================================================
// 2. Track 1 — Right-Cmd Chord-Cancel Rule (No Stray STT on Right Cmd + Key)
// ============================================================================

test('DictationService aborts listening cleanly on Right Cmd + non-modifier chord without transcribing', async () => {
  assert.equal(isModifierKeyCode(KEY_LEFTMETA), true);
  assert.equal(isModifierKeyCode(KEY_RIGHTMETA), true);
  assert.equal(isModifierKeyCode(42), true); // KEY_LEFTSHIFT
  assert.equal(isModifierKeyCode(105), false); // KEY_LEFT (ArrowLeft)
  assert.equal(isModifierKeyCode(46), false); // KEY_C

  const events: ShellWsEvent[] = [];
  let transcribeCalls = 0;

  const svc = new HandyDictationService({
    broadcastShellEvent: (ev) => events.push(ev),
    getTargetSurface: async () => 'dom',
    initialHotkey: 'right_cmd',
    initialMode: 'both',
    platform: 'win32',
    transcribeWavOverride: async () => {
      transcribeCalls += 1;
      return 'should not appear on chord';
    },
  });

  try {
    await svc.start();

    // Press Right Cmd -> listening begins
    svc.handleEvdevKeyEvent(KEY_RIGHTMETA, 1, 1000);
    assert.equal(svc.getState().status, 'listening');

    // Press ArrowLeft (code 105) while Right Cmd held -> chord cancels immediately!
    svc.handleEvdevKeyEvent(105, 1, 1080);
    assert.equal(svc.getState().status, 'idle');

    // Release ArrowLeft, then release Right Cmd after 500ms -> MUST stay idle and NEVER transcribe
    svc.handleEvdevKeyEvent(105, 0, 1140);
    svc.handleEvdevKeyEvent(KEY_RIGHTMETA, 0, 1500);
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(svc.getState().status, 'idle');
    assert.equal(transcribeCalls, 0, 'chord-cancelled Right Cmd press must never invoke STT');

    // Even a rapid tap right after chord cancel must NOT trigger double-tap latch
    svc.handleEvdevKeyEvent(KEY_RIGHTMETA, 1, 1600);
    assert.equal(svc.getState().status, 'listening');
    assert.equal(svc.getState().latched, false);

    // Clean hold & release (without chord) STILL transcribes and emits DICTATION_TEXT
    svc.handleEvdevKeyEvent(KEY_RIGHTMETA, 0, 2100);
    for (let i = 0; i < 30 && svc.getState().status !== 'injected'; i += 1) {
      await new Promise((r) => setTimeout(r, 15));
    }
    assert.equal(svc.getState().status, 'injected');
    assert.equal(transcribeCalls, 1);
    assert.ok(events.some((e) => e.type === 'DICTATION_TEXT' && e.text === 'should not appear on chord'));
  } finally {
    await svc.dispose();
  }
});

// ============================================================================
// 3. Profile macKeyboardMode Migration & 12-Game Catalog Seeding
// ============================================================================

test('profiles persist macKeyboardMode per child and syncBundledManifests seeds all 12 games', () => {
  const sqlite = new Database(':memory:');
  try {
    sqlite.exec(`
      CREATE TABLE coin_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, delta INTEGER NOT NULL, reason_type TEXT NOT NULL, app_slug TEXT, note TEXT, created_at INTEGER NOT NULL);
      CREATE TABLE mail_messages (id TEXT PRIMARY KEY, direction TEXT NOT NULL, status TEXT NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE activity_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, app_slug TEXT NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE grokbot_messages (id TEXT PRIMARY KEY, role TEXT NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE system_policies (id INTEGER PRIMARY KEY, parent_pin TEXT NOT NULL DEFAULT '1234', daily_screen_limit_minutes INTEGER NOT NULL DEFAULT 90);
      INSERT INTO system_policies (id, parent_pin, daily_screen_limit_minutes) VALUES (1, '1234', 90);
      CREATE TABLE apps (
        slug TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        runner TEXT NOT NULL,
        economy_tier TEXT NOT NULL,
        visible INTEGER NOT NULL DEFAULT 1,
        earn_coins_per_15m INTEGER NOT NULL DEFAULT 0,
        daily_earn_cap INTEGER NOT NULL DEFAULT 60,
        unlock_cost_coins INTEGER NOT NULL DEFAULT 0,
        session_block_minutes INTEGER NOT NULL DEFAULT 15,
        manifest_json TEXT NOT NULL
      );
      CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `);
    ensureProfileWorld(sqlite);
    syncBundledManifests(sqlite);

    // Child profile defaults to macKeyboardMode = true and persists toggle
    const child = getChild(sqlite, 'child-explorer');
    assert.ok(child);
    assert.equal(child.macKeyboardMode, true);
    const updated = updateChild(sqlite, 'child-explorer', { macKeyboardMode: false });
    assert.equal(updated.ok, true);
    if (updated.ok) {
      assert.equal(updated.child.macKeyboardMode, false);
    }
    const picker = listPickerProfiles(sqlite);
    const explorerPicker = picker.find((p) => p.id === 'child-explorer');
    assert.equal(explorerPicker?.macKeyboardMode, false);

    // All 12 starter games are registered in BUNDLED_STARTER_GAMES and seeded in SQLite
    const seededSlugs = new Set(
      (sqlite.prepare('SELECT slug FROM apps').all() as Array<{ slug: string }>).map((r) => r.slug)
    );
    for (const slug of ALL_12_GAME_SLUGS) {
      assert.ok(BUNDLED_STARTER_GAMES.some((g) => g.slug === slug), `Missing ${slug} in BUNDLED_STARTER_GAMES`);
      assert.ok(seededSlugs.has(slug), `Missing ${slug} in seeded apps table`);
    }

    // All 6 new editorial SVG cover cards exist on disk
    for (const slug of [
      'supply-galley',
      'dispatch-desk',
      'torque-contraptions',
      'token-loom',
      'prompt-foundry',
      'verification-bureau',
    ]) {
      const cardPath = path.join(REPO_ROOT, 'packages/xploreos-shell/public/assets', `card-${slug}.svg`);
      assert.ok(fs.existsSync(cardPath), `Missing SVG cover card: ${cardPath}`);
      assert.match(fs.readFileSync(cardPath, 'utf8'), /<svg\b/i);
    }
  } finally {
    sqlite.close();
  }
});

// ============================================================================
// 4. Track 3 & 4 — 200-Round Procedural Stress Test Across ALL 12 Games
// ============================================================================

test('all 12 procedural game generators pass 200 consecutive rounds with 0 unsolvable and 0 windowed repeats', async () => {
  // Also verify AntiRepeatRing basic eviction invariant
  const ring = new AntiRepeatRing(50);
  for (let i = 0; i < 65; i += 1) ring.add(`sig-${i}`);
  assert.equal(ring.size, 50);
  assert.equal(ring.has('sig-0'), false);
  assert.equal(ring.has('sig-64'), true);

  for (const slug of ALL_12_GAME_SLUGS) {
    const gameDir = path.join(STARTER_GAMES_ROOT, slug);
    const manifestPath = path.join(gameDir, 'manifest.json');
    const generatorPath = path.join(gameDir, 'generator.js');
    const htmlPath = path.join(gameDir, 'index.html');

    assert.ok(fs.existsSync(manifestPath), `${slug}: missing manifest.json`);
    assert.ok(fs.existsSync(generatorPath), `${slug}: missing generator.js`);
    assert.ok(fs.existsSync(htmlPath), `${slug}: missing index.html`);

    // Verify zero hardcoded legacy parchment, zero direct speechSynthesis, zero backdrop-filter blur
    const htmlRaw = fs.readFileSync(htmlPath, 'utf8');
    assert.ok(!/#FFF8E3/i.test(htmlRaw), `${slug}/index.html still contains legacy #FFF8E3 parchment`);
    assert.ok(!/backdrop-filter\s*:/i.test(htmlRaw), `${slug}/index.html uses forbidden backdrop-filter blur`);
    assert.ok(!/window\.speechSynthesis/i.test(htmlRaw), `${slug}/index.html calls window.speechSynthesis directly`);

    const appJsPath = path.join(gameDir, 'app.js');
    if (fs.existsSync(appJsPath)) {
      const appRaw = fs.readFileSync(appJsPath, 'utf8');
      assert.ok(!/window\.speechSynthesis/i.test(appRaw), `${slug}/app.js calls window.speechSynthesis directly`);
      assert.ok(!/backdrop-filter\s*:/i.test(appRaw), `${slug}/app.js uses forbidden backdrop-filter blur`);
    }

    const mod = (await import(pathToFileURL(generatorPath).href)) as {
      generateRound?: (ctx: { rng: unknown; tier: string; mastery: number; roundNumber: number }) => { signature?: string };
      verifyRound?: (round: unknown) => boolean;
    };
    assert.equal(typeof mod.generateRound, 'function', `${slug}/generator.js must export generateRound`);
    assert.equal(typeof mod.verifyRound, 'function', `${slug}/generator.js must export verifyRound`);

    // Run 200 consecutive rounds cycling through core / medium / hard via DifficultyDirector
    const director = new DifficultyDirector({ slug, seed: `v05-stress-${slug}`, ringCapacity: 50 });
    const recentWindow: string[] = [];

    for (let i = 0; i < 200; i += 1) {
      const tier = TIERS[i % TIERS.length];
      director.tier = tier;
      const round = director.nextRound(mod.generateRound, mod.verifyRound);
      assert.ok(round, `${slug} round ${i} (${tier}) returned empty`);
      assert.equal(mod.verifyRound(round), true, `${slug} round ${i} (${tier}) failed verifyRound`);
      const sig = String(round.signature ?? '');
      assert.ok(sig.length > 0, `${slug} round ${i} missing signature`);
      assert.ok(
        !recentWindow.includes(sig),
        `${slug} emitted duplicate signature "${sig}" inside 50-round window at round ${i}`
      );
      recentWindow.push(sig);
      if (recentWindow.length > 50) recentWindow.shift();
      director.recordOutcome(i % 4 !== 0);
    }
  }
});
