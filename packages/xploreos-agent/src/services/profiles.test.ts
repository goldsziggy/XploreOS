import assert from 'node:assert/strict';
import test from 'node:test';
import Database from 'better-sqlite3';
import { FIRST_CHILD_ID, PARENT_PROFILE_ID, resolveAvatarGuideId } from '@xploreos/shared';
import {
  createChild,
  deleteChild,
  ensureProfileWorld,
  getChild,
  listChildren,
  listPickerProfiles,
  readActiveChild,
  rememberActiveChild,
  updateChild,
} from './profiles.js';
import { ScreenTimeStore } from './screen-time.js';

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
    INSERT INTO system_policies (id, parent_pin, daily_screen_limit_minutes) VALUES (1, '1234', 75);
    INSERT INTO coin_ledger (delta, reason_type, created_at) VALUES (10, 'PARENT_REWARD', 1);
    INSERT INTO mail_messages (id, direction, status, created_at) VALUES ('m1', 'inbound', 'delivered', 1);
  `);
  return sqlite;
}

test('existing coins and mail move onto the first child', () => {
  const sqlite = memoryDb();
  const first = ensureProfileWorld(sqlite);
  assert.equal(first.createdFirstChild, true);

  const again = ensureProfileWorld(sqlite);
  assert.equal(again.createdFirstChild, false);
  assert.equal(listChildren(sqlite).length, 1);

  const child = getChild(sqlite, FIRST_CHILD_ID);
  assert.ok(child);
  assert.equal(child?.displayName, 'Explorer');
  assert.equal(child?.theme, 'explorers');
  assert.equal(child?.dailyLimitMinutes, 75);

  const ledger = sqlite.prepare('SELECT profile_id FROM coin_ledger').get() as { profile_id: string };
  assert.equal(ledger.profile_id, FIRST_CHILD_ID);
  const parent = sqlite.prepare('SELECT kind FROM profiles WHERE id = ?').get(PARENT_PROFILE_ID) as { kind: string };
  assert.equal(parent.kind, 'parent');
  sqlite.close();
});

test('a second child keeps a separate limit, theme, and today-only extension', () => {
  const sqlite = memoryDb();
  ensureProfileWorld(sqlite);
  const created = createChild(sqlite, { displayName: 'Sprout', theme: 'little', dailyLimitMinutes: 40 }, ['lunchbox-lab']);
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal(created.child.theme, 'little');
  assert.equal(created.child.dailyLimitMinutes, 40);

  const renamed = updateChild(sqlite, created.child.id, { theme: 'adventurers' });
  assert.equal(renamed.ok, true);
  if (renamed.ok) assert.equal(renamed.child.theme, 'adventurers');

  const store = new ScreenTimeStore(sqlite);
  store.ensureSchema();
  const morning = new Date(2026, 11, 15, 18, 0);
  const grant = store.grant({
    profileId: created.child.id,
    kind: 'plus_30',
    source: 'dashboard',
    bedtimeStart: '20:00',
    bedtimeEnd: '07:00',
    now: morning,
  });
  assert.equal(grant.ok, true);
  if (!grant.ok) return;
  assert.equal(grant.status.extensionMinutes, 30);
  assert.equal(grant.status.profileId, created.child.id);

  const explorer = store.status(FIRST_CHILD_ID, '20:00', '07:00', morning);
  assert.equal(explorer.extensionMinutes, 0);

  const nextDay = store.status(created.child.id, '20:00', '07:00', new Date(2026, 11, 16, 10, 0));
  assert.equal(nextDay.extensionMinutes, 0);
  sqlite.close();
});

test('old svg avatar urls migrate onto the storybook portraits', () => {
  const sqlite = memoryDb();
  ensureProfileWorld(sqlite);
  sqlite.prepare('UPDATE profiles SET avatar_url = ? WHERE id = ?').run('/assets/avatar-fox.svg', FIRST_CHILD_ID);
  sqlite.prepare('UPDATE profiles SET avatar_url = ? WHERE id = ?').run('/assets/avatar-parent.svg', PARENT_PROFILE_ID);
  const created = createChild(sqlite, { displayName: 'Star', avatarUrl: '/assets/avatar-star.svg' }, []);
  assert.equal(created.ok, true);
  if (!created.ok) return;
  sqlite.prepare('UPDATE profiles SET avatar_url = ? WHERE id = ?').run('/assets/avatar-star.svg', created.child.id);

  ensureProfileWorld(sqlite);

  const fox = sqlite.prepare('SELECT avatar_url FROM profiles WHERE id = ?').get(FIRST_CHILD_ID) as { avatar_url: string };
  const parent = sqlite.prepare('SELECT avatar_url FROM profiles WHERE id = ?').get(PARENT_PROFILE_ID) as {
    avatar_url: string;
  };
  const star = sqlite.prepare('SELECT avatar_url FROM profiles WHERE id = ?').get(created.child.id) as {
    avatar_url: string;
  };
  assert.equal(fox.avatar_url, '/assets/avatar-fox.png');
  assert.equal(parent.avatar_url, '/assets/avatar-parent.png');
  assert.equal(star.avatar_url, '/assets/avatar-sunflower.png');
  assert.equal(getChild(sqlite, created.child.id)?.avatarUrl, '/assets/avatar-sunflower.png');
  sqlite.close();
});

test('visual_theme migrates idempotently on older DBs, persists per child, and surfaces in listPickerProfiles', () => {
  const sqlite = memoryDb();
  // Simulate an older pre-v0.4 profiles table without visual_theme
  sqlite.exec(`
    CREATE TABLE profiles (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      display_name TEXT NOT NULL,
      avatar_url TEXT NOT NULL,
      theme TEXT NOT NULL DEFAULT 'explorers',
      daily_limit_minutes INTEGER NOT NULL DEFAULT 90,
      apps_restricted INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    INSERT INTO profiles
      (id, kind, display_name, avatar_url, theme, daily_limit_minutes, apps_restricted, sort_order, created_at)
    VALUES ('${FIRST_CHILD_ID}', 'child', 'Explorer', '/assets/avatar-fox.png', 'explorers', 75, 0, 0, 1);
  `);

  const first = ensureProfileWorld(sqlite);
  assert.equal(first.createdFirstChild, false);
  // Idempotent second run must not fail or reset anything
  const second = ensureProfileWorld(sqlite);
  assert.equal(second.createdFirstChild, false);

  const cols = sqlite.prepare('PRAGMA table_info(profiles)').all() as Array<{ name: string }>;
  assert.ok(cols.some((c) => c.name === 'visual_theme'));

  const legacyExplorer = getChild(sqlite, FIRST_CHILD_ID);
  assert.equal(legacyExplorer?.visualTheme, 'obsidian');

  const xploreChild = createChild(sqlite, { displayName: 'Orbit', theme: 'explorers', visualTheme: 'xplore' }, []);
  const toyboxChild = createChild(sqlite, { displayName: 'Sunny', theme: 'little', visualTheme: 'toybox' }, []);
  const fieldcraftChild = createChild(sqlite, { displayName: 'Rowan', theme: 'explorers', visualTheme: 'fieldcraft' }, []);
  const makerChild = createChild(sqlite, { displayName: 'Ada', theme: 'adventurers', visualTheme: 'maker' }, []);
  assert.equal(xploreChild.ok, true);
  assert.equal(toyboxChild.ok, true);
  assert.equal(fieldcraftChild.ok, true);
  assert.equal(makerChild.ok, true);
  if (!xploreChild.ok || !toyboxChild.ok || !fieldcraftChild.ok || !makerChild.ok) return;

  assert.equal(getChild(sqlite, xploreChild.child.id)?.visualTheme, 'xplore');
  assert.equal(getChild(sqlite, toyboxChild.child.id)?.visualTheme, 'toybox');
  assert.equal(getChild(sqlite, fieldcraftChild.child.id)?.visualTheme, 'fieldcraft');
  assert.equal(getChild(sqlite, makerChild.child.id)?.visualTheme, 'maker');

  const updated = updateChild(sqlite, FIRST_CHILD_ID, { visualTheme: 'maker' });
  assert.equal(updated.ok, true);
  if (updated.ok) assert.equal(updated.child.visualTheme, 'maker');
  assert.equal(getChild(sqlite, FIRST_CHILD_ID)?.visualTheme, 'maker');

  const toXplore = updateChild(sqlite, FIRST_CHILD_ID, { visualTheme: 'xplore' });
  assert.equal(toXplore.ok, true);
  assert.equal(getChild(sqlite, FIRST_CHILD_ID)?.visualTheme, 'xplore');

  const backToObsidian = updateChild(sqlite, FIRST_CHILD_ID, { visualTheme: 'obsidian' });
  assert.equal(backToObsidian.ok, true);
  assert.equal(getChild(sqlite, FIRST_CHILD_ID)?.visualTheme, 'obsidian');

  const invalid = updateChild(sqlite, FIRST_CHILD_ID, { visualTheme: 'neon-vaporwave' });
  assert.equal(invalid.ok, false);

  const picker = listPickerProfiles(sqlite);
  const byId = new Map(picker.map((p) => [p.id, p]));
  assert.equal(byId.get(FIRST_CHILD_ID)?.visualTheme, 'obsidian');
  assert.equal(byId.get(xploreChild.child.id)?.visualTheme, 'xplore');
  assert.equal(byId.get(toyboxChild.child.id)?.visualTheme, 'toybox');
  assert.equal(byId.get(fieldcraftChild.child.id)?.visualTheme, 'fieldcraft');
  assert.equal(byId.get(makerChild.child.id)?.visualTheme, 'maker');
  assert.equal(byId.get(PARENT_PROFILE_ID)?.visualTheme, undefined);

  sqlite.close();
});

test('animated sprite avatar URLs persist cleanly and legacy avatars resolve to animated guides', () => {
  const sqlite = memoryDb();
  ensureProfileWorld(sqlite);

  const created = createChild(
    sqlite,
    { displayName: 'Nova', avatarUrl: '/games/guides/bramble/sheet.png', theme: 'explorers' },
    []
  );
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal(created.child.avatarUrl, '/games/guides/bramble/sheet.png');

  const updated = updateChild(sqlite, created.child.id, { avatarUrl: '/games/guides/wren/sheet.png' });
  assert.equal(updated.ok, true);
  if (updated.ok) assert.equal(updated.child.avatarUrl, '/games/guides/wren/sheet.png');

  const rejected = updateChild(sqlite, created.child.id, { avatarUrl: 'https://evil.example/a.png' });
  assert.equal(rejected.ok, false);

  assert.equal(resolveAvatarGuideId('/games/guides/juniper/sheet.png'), 'juniper');
  assert.equal(resolveAvatarGuideId('/assets/avatar-fox.png'), 'tumble');
  assert.equal(resolveAvatarGuideId('/assets/avatar-fox.png', 'wren'), 'wren');
  assert.equal(resolveAvatarGuideId('/assets/avatar-parent.png', 'wren'), 'pebble');

  sqlite.close();
});

test('deleteChild removes a sibling account, cleans up data, shifts active child, and guards last account & parent', () => {
  const sqlite = memoryDb();
  ensureProfileWorld(sqlite);

  // Cannot remove the only child account
  const blockedLast = deleteChild(sqlite, FIRST_CHILD_ID);
  assert.equal(blockedLast.ok, false);

  // Cannot remove parent profile
  const blockedParent = deleteChild(sqlite, PARENT_PROFILE_ID);
  assert.equal(blockedParent.ok, false);

  const created = createChild(sqlite, { displayName: 'Maya', theme: 'little' }, ['lunchbox-lab']);
  assert.equal(created.ok, true);
  if (!created.ok) return;

  // Insert child-scoped rows for Maya and set Maya as active
  sqlite.prepare('INSERT INTO coin_ledger (delta, reason_type, created_at, profile_id) VALUES (20, ?, 2, ?)').run('PARENT_REWARD', created.child.id);
  sqlite.prepare('INSERT INTO mail_messages (id, direction, status, created_at, profile_id) VALUES (?, ?, ?, 2, ?)').run('m-maya', 'inbound', 'delivered', created.child.id);
  rememberActiveChild(sqlite, created.child.id);
  assert.equal(readActiveChild(sqlite), created.child.id);

  const removed = deleteChild(sqlite, created.child.id);
  assert.equal(removed.ok, true);
  if (!removed.ok) return;
  assert.equal(removed.deletedId, created.child.id);
  assert.equal(removed.displayName, 'Maya');
  assert.equal(removed.nextActiveChildId, FIRST_CHILD_ID);

  // Active child shifted back, and Maya's rows are gone
  assert.equal(readActiveChild(sqlite), FIRST_CHILD_ID);
  assert.equal(getChild(sqlite, created.child.id), null);
  assert.equal(listChildren(sqlite).length, 1);

  const mayaLedger = sqlite.prepare('SELECT COUNT(*) AS n FROM coin_ledger WHERE profile_id = ?').get(created.child.id) as { n: number };
  const mayaMail = sqlite.prepare('SELECT COUNT(*) AS n FROM mail_messages WHERE profile_id = ?').get(created.child.id) as { n: number };
  assert.equal(mayaLedger.n, 0);
  assert.equal(mayaMail.n, 0);

  // Also test removing the original FIRST_CHILD_ID when another child exists
  const second = createChild(sqlite, { displayName: 'Leo', theme: 'explorers' }, []);
  assert.equal(second.ok, true);
  if (!second.ok) return;
  rememberActiveChild(sqlite, FIRST_CHILD_ID);
  const removedFirst = deleteChild(sqlite, FIRST_CHILD_ID);
  assert.equal(removedFirst.ok, true);
  if (!removedFirst.ok) return;
  assert.equal(removedFirst.nextActiveChildId, second.child.id);
  assert.equal(readActiveChild(sqlite), second.child.id);

  sqlite.close();
});
