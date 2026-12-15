import assert from 'node:assert/strict';
import test from 'node:test';
import Database from 'better-sqlite3';
import { FIRST_CHILD_ID, PARENT_PROFILE_ID } from '@xploreos/shared';
import { createChild, ensureProfileWorld, getChild, listChildren, updateChild } from './profiles.js';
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
