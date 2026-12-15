import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { adminUrlFor, preferHttpsAdminUrl, SHELL_APP_SLUG_LIST, THEME_TOKENS } from '@xploreos/shared';
import { isPublicAdminPath } from './admin-auth.js';
import { childMayUseApp } from './app-gate.js';
import { resolveInboundChild } from './mail-routing.js';
import { buildSimulatedInboundMime, sanitizeInboundMime } from './mail-cdr.js';
import { appAllowed, createChild, ensureProfileWorld, setAllowedApps } from './profiles.js';
import { syncBundledManifests } from '../starter-seed.js';
import { describeCertificate, loadOrCreateTls } from './tls.js';
import { readThemeParam, scaledFontPx, themeScale } from '../../../starter-games/_sdk/legacy-theme.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

function memoryDb() {
  const sqlite = new Database(':memory:');
  sqlite.exec(`
    CREATE TABLE coin_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      delta INTEGER NOT NULL,
      reason_type TEXT NOT NULL,
      app_slug TEXT,
      note TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE mail_messages (
      id TEXT PRIMARY KEY,
      direction TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE activity_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      app_slug TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE grokbot_messages (
      id TEXT PRIMARY KEY,
      role TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE system_policies (
      id INTEGER PRIMARY KEY,
      parent_pin TEXT NOT NULL DEFAULT '1234',
      daily_screen_limit_minutes INTEGER NOT NULL DEFAULT 75
    );
    CREATE TABLE apps (
      slug TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      runner TEXT NOT NULL,
      economy_tier TEXT NOT NULL,
      visible INTEGER NOT NULL,
      earn_coins_per_15m INTEGER NOT NULL,
      daily_earn_cap INTEGER NOT NULL,
      unlock_cost_coins INTEGER NOT NULL,
      session_block_minutes INTEGER NOT NULL,
      manifest_json TEXT NOT NULL
    );
    INSERT INTO system_policies (id) VALUES (1);
  `);
  return sqlite;
}

test('age themes keep Little Explorers at 20px, Explorers labels at 18px, and Adventurers denser', () => {
  assert.ok(THEME_TOKENS.little.type.body >= 20);
  assert.ok(THEME_TOKENS.little.minLabelPx >= 20);
  assert.ok(THEME_TOKENS.explorers.type.label >= 18);
  assert.ok(THEME_TOKENS.explorers.minLabelPx >= 18);
  assert.ok(THEME_TOKENS.adventurers.type.body < THEME_TOKENS.explorers.type.body);
  assert.ok(THEME_TOKENS.adventurers.type.label < THEME_TOKENS.explorers.type.label);
  assert.equal(themeScale('little').label, 20);
  assert.equal(themeScale('explorers').body, 18);
  assert.equal(themeScale('adventurers').label, 14);
  assert.equal(scaledFontPx(15, 'explorers', false), 18);
  assert.equal(scaledFontPx(15, 'little', false), 20);
  assert.equal(scaledFontPx(18, 'adventurers', false), 14);
  assert.equal(scaledFontPx(36, 'little', false), null);
  assert.equal(scaledFontPx(16, 'explorers', true), null);
  assert.equal(readThemeParam('?theme=little'), 'little');
  assert.equal(readThemeParam(''), 'explorers');
});

test('Finder, Story Writer, Paint, and Mail follow the per-child allow list and screen time', () => {
  const sqlite = memoryDb();
  ensureProfileWorld(sqlite);
  syncBundledManifests(sqlite);
  const slugs = (sqlite.prepare('SELECT slug FROM apps').all() as Array<{ slug: string }>).map((row) => row.slug);
  for (const slug of SHELL_APP_SLUG_LIST) assert.ok(slugs.includes(slug), slug);

  const created = createChild(sqlite, { displayName: 'Sprout', theme: 'little', dailyLimitMinutes: 40 }, slugs);
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal(appAllowed(sqlite, created.child.id, 'clubhouse-mail'), true);

  const blocked = setAllowedApps(
    sqlite,
    created.child.id,
    slugs.filter((slug) => slug !== 'clubhouse-mail' && slug !== 'story-writer'),
    slugs
  );
  assert.equal(blocked.ok, true);
  assert.equal(appAllowed(sqlite, created.child.id, 'clubhouse-mail'), false);
  assert.equal(appAllowed(sqlite, created.child.id, 'finder'), true);

  assert.equal(childMayUseApp({ allowed: false, timeUp: false, bedtimeActive: false, writing: true }).ok, false);
  assert.equal(childMayUseApp({ allowed: true, timeUp: true, bedtimeActive: false, writing: true }).ok, false);
  assert.equal(childMayUseApp({ allowed: true, timeUp: true, bedtimeActive: false, writing: false }).ok, true);
  assert.equal(childMayUseApp({ allowed: true, timeUp: false, bedtimeActive: true, writing: true }).ok, false);
  sqlite.close();
});

test('inbound mail is routed to the addressed child, not whoever is signed in', async () => {
  const sprout = { id: 'child-sprout', displayName: 'Sprout' };
  const scout = { id: 'child-scout', displayName: 'Scout' };
  const named = resolveInboundChild([sprout, scout], {
    recipients: [{ name: 'Sprout', address: 'kid@xploreos.local' }],
  });
  assert.equal(named.ok, true);
  if (named.ok) assert.equal(named.profileId, sprout.id);

  const plus = resolveInboundChild([sprout, scout], {
    recipients: [{ address: 'kid+scout@xploreos.local' }],
  });
  assert.equal(plus.ok, true);
  if (plus.ok) assert.equal(plus.profileId, scout.id);

  const header = resolveInboundChild([sprout, scout], {
    recipients: [{ address: 'kid@xploreos.local' }],
    headerChild: 'child-sprout',
  });
  assert.equal(header.ok, true);
  if (header.ok) assert.equal(header.profileId, sprout.id);

  const unnamed = resolveInboundChild([sprout, scout], {
    recipients: [{ address: 'kid@xploreos.local' }],
  });
  assert.equal(unnamed.ok, false);

  const only = resolveInboundChild([sprout], {
    recipients: [{ address: 'kid@xploreos.local' }],
  });
  assert.equal(only.ok, true);
  if (only.ok) assert.equal(only.how, 'only-child');

  const raw = await buildSimulatedInboundMime({
    to: 'Scout <scout@xploreos.local>',
    attachImage: false,
    passAuth: true,
    from: 'Grandma <grandma@family.example>',
  });
  const cdr = await sanitizeInboundMime(raw, fs.mkdtempSync(path.join(os.tmpdir(), 'xplore-mail-')));
  const fromMime = resolveInboundChild([sprout, scout], {
    recipients: cdr.recipients,
    headerChild: cdr.childHint,
  });
  assert.equal(fromMime.ok, true);
  if (fromMime.ok) assert.equal(fromMime.profileId, scout.id);
});

test('parent dashboard links stay on https and the device certificate has a SHA-256 fingerprint', async () => {
  assert.equal(adminUrlFor('xploreos.local'), 'https://xploreos.local:8443');
  assert.equal(adminUrlFor('127.0.0.1'), 'https://127.0.0.1:8443');
  assert.equal(preferHttpsAdminUrl('http://10.0.0.8:8443'), 'https://10.0.0.8:8443');
  assert.equal(isPublicAdminPath('/api/admin/tls/cert.pem', 'GET'), true);

  const files = [
    'packages/parent-dashboard/src/api.ts',
    'packages/parent-dashboard/README.md',
    'packages/xploreos-shell/src/utils/api.ts',
    'docs/TRUST-CERTIFICATE.md',
  ];
  for (const file of files) {
    const text = fs.readFileSync(path.join(repoRoot, file), 'utf8');
    assert.equal(/http:\/\/[^\s'"]*:8443/.test(text), false, file);
  }
  assert.match(fs.readFileSync(path.join(repoRoot, 'docs/TRUST-CERTIFICATE.md'), 'utf8'), /iPhone/);
  assert.match(fs.readFileSync(path.join(repoRoot, 'docs/TRUST-CERTIFICATE.md'), 'utf8'), /Android/);
  assert.match(fs.readFileSync(path.join(repoRoot, 'docs/TRUST-CERTIFICATE.md'), 'utf8'), /Windows/);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xplore-tls-'));
  const material = await loadOrCreateTls(dir);
  const described = describeCertificate(material.cert);
  assert.match(described.fingerprintSha256, /^[0-9A-F]{2}(:[0-9A-F]{2}){31}$/);
  assert.match(described.subject, /xploreos\.local/);
});
