import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DEFAULT_VISUAL_THEME,
  FIRST_CHILD_ID,
  LEGACY_AVATAR_URLS,
  PARENT_AVATAR_URL,
  PARENT_PROFILE_ID,
  PROFILE_AVATARS,
  canonicalAvatarUrl,
  isAllowedProfileAvatarUrl,
  type AgeTheme,
  type ChildProfile,
  type PickerProfile,
  type VisualTheme,
  isAgeTheme,
  isVisualTheme,
  resolveVisualTheme,
} from '@xploreos/shared';
import type { SqlDb } from './screen-time.js';

export const PROFILE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

export interface ProfileMigrationResult {
  createdFirstChild: boolean;
  ledgerRows: number;
  mailRows: number;
  activityRows: number;
  grokbotRows: number;
}

interface ProfileRow {
  id: string;
  kind: 'child' | 'parent';
  display_name: string;
  avatar_url: string;
  theme: string;
  visual_theme?: string;
  mac_keyboard_mode?: number;
  daily_limit_minutes: number;
  apps_restricted: number;
  sort_order: number;
  grokbot_agent_id?: string | null;
  grokbot_display_name?: string | null;
}

function addColumn(sqlite: SqlDb, table: string, column: string, ddl: string): void {
  const cols = sqlite.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((col) => col.name === column)) {
    sqlite.exec(ddl);
  }
}

export function ensureProfileWorld(sqlite: SqlDb): ProfileMigrationResult {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      display_name TEXT NOT NULL,
      avatar_url TEXT NOT NULL,
      theme TEXT NOT NULL DEFAULT 'explorers',
      visual_theme TEXT NOT NULL DEFAULT 'obsidian',
      mac_keyboard_mode INTEGER NOT NULL DEFAULT 1,
      daily_limit_minutes INTEGER NOT NULL DEFAULT 90,
      apps_restricted INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      grokbot_agent_id TEXT,
      grokbot_display_name TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS profile_app_allows (
      profile_id TEXT NOT NULL,
      app_slug TEXT NOT NULL,
      PRIMARY KEY (profile_id, app_slug)
    );
    CREATE TABLE IF NOT EXISTS device_session (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      active_child_id TEXT,
      updated_at INTEGER NOT NULL
    );
  `);

  addColumn(
    sqlite,
    'profiles',
    'visual_theme',
    "ALTER TABLE profiles ADD COLUMN visual_theme TEXT NOT NULL DEFAULT 'obsidian';"
  );
  addColumn(
    sqlite,
    'profiles',
    'mac_keyboard_mode',
    'ALTER TABLE profiles ADD COLUMN mac_keyboard_mode INTEGER NOT NULL DEFAULT 1;'
  );
  addColumn(
    sqlite,
    'profiles',
    'grokbot_agent_id',
    'ALTER TABLE profiles ADD COLUMN grokbot_agent_id TEXT;'
  );
  addColumn(
    sqlite,
    'profiles',
    'grokbot_display_name',
    'ALTER TABLE profiles ADD COLUMN grokbot_display_name TEXT;'
  );
  addColumn(
    sqlite,
    'coin_ledger',
    'profile_id',
    `ALTER TABLE coin_ledger ADD COLUMN profile_id TEXT NOT NULL DEFAULT '${FIRST_CHILD_ID}';`
  );
  addColumn(
    sqlite,
    'mail_messages',
    'profile_id',
    `ALTER TABLE mail_messages ADD COLUMN profile_id TEXT NOT NULL DEFAULT '${FIRST_CHILD_ID}';`
  );
  addColumn(
    sqlite,
    'activity_sessions',
    'profile_id',
    `ALTER TABLE activity_sessions ADD COLUMN profile_id TEXT NOT NULL DEFAULT '${FIRST_CHILD_ID}';`
  );
  addColumn(
    sqlite,
    'grokbot_messages',
    'profile_id',
    `ALTER TABLE grokbot_messages ADD COLUMN profile_id TEXT NOT NULL DEFAULT '${FIRST_CHILD_ID}';`
  );
  addColumn(
    sqlite,
    'system_policies',
    'pin_must_change',
    `ALTER TABLE system_policies ADD COLUMN pin_must_change INTEGER NOT NULL DEFAULT 1;`
  );

  const policy = sqlite.prepare('SELECT parent_pin, daily_screen_limit_minutes FROM system_policies WHERE id = 1').get() as
    | { parent_pin?: string; daily_screen_limit_minutes?: number }
    | undefined;
  if (policy?.parent_pin && policy.parent_pin !== '1234') {
    sqlite.prepare('UPDATE system_policies SET pin_must_change = 0 WHERE id = 1 AND parent_pin != ?').run('1234');
  }

  const childCount = sqlite.prepare(`SELECT COUNT(*) AS n FROM profiles WHERE kind = 'child'`).get() as { n: number };
  const createdFirstChild = Number(childCount?.n ?? 0) === 0;
  const now = Math.floor(Date.now() / 1000);
  const dailyLimit = Math.max(10, Math.min(480, Number(policy?.daily_screen_limit_minutes ?? 90)));

  if (createdFirstChild) {
    sqlite
      .prepare(
        `INSERT INTO profiles
          (id, kind, display_name, avatar_url, theme, visual_theme, daily_limit_minutes, apps_restricted, sort_order, created_at)
         VALUES (?, 'child', 'Explorer', ?, 'explorers', ?, ?, 0, 0, ?)`
      )
      .run(FIRST_CHILD_ID, PROFILE_AVATARS[0].url, DEFAULT_VISUAL_THEME, dailyLimit, now);
  }

  const parent = sqlite.prepare('SELECT id FROM profiles WHERE id = ?').get(PARENT_PROFILE_ID);
  if (!parent) {
    sqlite
      .prepare(
        `INSERT INTO profiles
          (id, kind, display_name, avatar_url, theme, visual_theme, daily_limit_minutes, apps_restricted, sort_order, created_at)
         VALUES (?, 'parent', 'Parent', ?, 'explorers', ?, 90, 0, 100, ?)`
      )
      .run(PARENT_PROFILE_ID, PARENT_AVATAR_URL, DEFAULT_VISUAL_THEME, now);
  }

  const ledgerRows = sqlite
    .prepare(`UPDATE coin_ledger SET profile_id = ? WHERE profile_id IS NULL OR profile_id = ''`)
    .run(FIRST_CHILD_ID).changes;
  const mailRows = sqlite
    .prepare(`UPDATE mail_messages SET profile_id = ? WHERE profile_id IS NULL OR profile_id = ''`)
    .run(FIRST_CHILD_ID).changes;
  const activityRows = sqlite
    .prepare(`UPDATE activity_sessions SET profile_id = ? WHERE profile_id IS NULL OR profile_id = ''`)
    .run(FIRST_CHILD_ID).changes;
  const grokbotRows = sqlite
    .prepare(`UPDATE grokbot_messages SET profile_id = ? WHERE profile_id IS NULL OR profile_id = ''`)
    .run(FIRST_CHILD_ID).changes;

  const rewriteAvatar = sqlite.prepare('UPDATE profiles SET avatar_url = ? WHERE avatar_url = ?');
  for (const [from, to] of Object.entries(LEGACY_AVATAR_URLS)) rewriteAvatar.run(to, from);

  const session = sqlite.prepare('SELECT id FROM device_session WHERE id = 1').get();
  if (!session) {
    sqlite
      .prepare('INSERT INTO device_session (id, active_child_id, updated_at) VALUES (1, ?, ?)')
      .run(FIRST_CHILD_ID, now);
  }

  return { createdFirstChild, ledgerRows, mailRows, activityRows, grokbotRows };
}

function rowToChild(sqlite: SqlDb, row: ProfileRow): ChildProfile {
  const allows = sqlite
    .prepare('SELECT app_slug FROM profile_app_allows WHERE profile_id = ? ORDER BY app_slug')
    .all(row.id) as Array<{ app_slug: string }>;
  return {
    id: row.id,
    displayName: row.display_name,
    avatarUrl: canonicalAvatarUrl(row.avatar_url),
    theme: isAgeTheme(row.theme) ? row.theme : 'explorers',
    visualTheme: resolveVisualTheme(row.visual_theme),
    macKeyboardMode: row.mac_keyboard_mode === undefined ? true : row.mac_keyboard_mode !== 0,
    dailyLimitMinutes: row.daily_limit_minutes,
    appsRestricted: row.apps_restricted === 1,
    allowedAppSlugs: allows.map((item) => item.app_slug),
    sortOrder: row.sort_order,
    grokbotAgentId: row.grokbot_agent_id ?? null,
    grokbotDisplayName: row.grokbot_display_name ?? null,
  };
}

export function listChildren(sqlite: SqlDb): ChildProfile[] {
  const rows = sqlite
    .prepare(`SELECT * FROM profiles WHERE kind = 'child' ORDER BY sort_order ASC, display_name ASC`)
    .all() as ProfileRow[];
  return rows.map((row) => rowToChild(sqlite, row));
}

export function listPickerProfiles(sqlite: SqlDb): PickerProfile[] {
  const rows = sqlite
    .prepare(`SELECT * FROM profiles ORDER BY CASE kind WHEN 'child' THEN 0 ELSE 1 END, sort_order ASC`)
    .all() as ProfileRow[];
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    displayName: row.display_name,
    avatarUrl: canonicalAvatarUrl(row.avatar_url),
    ...(row.kind === 'child'
      ? {
          theme: (isAgeTheme(row.theme) ? row.theme : 'explorers') as AgeTheme,
          visualTheme: resolveVisualTheme(row.visual_theme) as VisualTheme,
          macKeyboardMode: row.mac_keyboard_mode === undefined ? true : row.mac_keyboard_mode !== 0,
        }
      : {}),
  }));
}

export function getChild(sqlite: SqlDb, id: string): ChildProfile | null {
  const row = sqlite.prepare(`SELECT * FROM profiles WHERE id = ? AND kind = 'child'`).get(id) as ProfileRow | undefined;
  return row ? rowToChild(sqlite, row) : null;
}

export function isChildId(sqlite: SqlDb, id: string): boolean {
  if (!PROFILE_ID_RE.test(id)) return false;
  const row = sqlite.prepare(`SELECT id FROM profiles WHERE id = ? AND kind = 'child'`).get(id);
  return Boolean(row);
}

export function rememberActiveChild(sqlite: SqlDb, profileId: string): void {
  sqlite
    .prepare(
      `INSERT INTO device_session (id, active_child_id, updated_at) VALUES (1, ?, ?)
       ON CONFLICT(id) DO UPDATE SET active_child_id = excluded.active_child_id, updated_at = excluded.updated_at`
    )
    .run(profileId, Math.floor(Date.now() / 1000));
}

export function readActiveChild(sqlite: SqlDb): string {
  const row = sqlite.prepare('SELECT active_child_id FROM device_session WHERE id = 1').get() as
    | { active_child_id?: string }
    | undefined;
  if (row?.active_child_id && isChildId(sqlite, row.active_child_id)) {
    return row.active_child_id;
  }
  const firstChild = sqlite
    .prepare(`SELECT id FROM profiles WHERE kind = 'child' ORDER BY sort_order ASC, display_name ASC LIMIT 1`)
    .get() as { id?: string } | undefined;
  return firstChild?.id ?? FIRST_CHILD_ID;
}

export function appAllowed(sqlite: SqlDb, profileId: string, slug: string): boolean {
  const child = getChild(sqlite, profileId);
  if (!child) return false;
  if (!child.appsRestricted) return true;
  return child.allowedAppSlugs.includes(slug);
}

function cleanName(name: unknown): string | null {
  if (typeof name !== 'string') return null;
  const trimmed = name.trim().replace(/\s+/g, ' ');
  if (trimmed.length < 1 || trimmed.length > 24) return null;
  if (!/^[\p{L}\p{N} .'-]+$/u.test(trimmed)) return null;
  return trimmed;
}

export function createChild(
  sqlite: SqlDb,
  input: {
    displayName?: unknown;
    avatarUrl?: unknown;
    theme?: unknown;
    visualTheme?: unknown;
    macKeyboardMode?: unknown;
    dailyLimitMinutes?: unknown;
  },
  allAppSlugs: string[]
): { ok: true; child: ChildProfile } | { ok: false; error: string } {
  const displayName = cleanName(input.displayName);
  if (!displayName) return { ok: false, error: 'Name needs 1–24 letters' };
  const theme = isAgeTheme(input.theme) ? input.theme : 'explorers';
  const visualTheme = resolveVisualTheme(input.visualTheme);
  const macKeyboardMode = input.macKeyboardMode === undefined ? 1 : input.macKeyboardMode ? 1 : 0;
  const daily = Number(input.dailyLimitMinutes ?? 90);
  if (!Number.isInteger(daily) || daily < 10 || daily > 480) {
    return { ok: false, error: 'Daily limit must be between 10 and 480 minutes' };
  }
  const avatar = isAllowedProfileAvatarUrl(input.avatarUrl)
    ? canonicalAvatarUrl(input.avatarUrl)
    : PROFILE_AVATARS[0].url;
  const id = `child-${crypto.randomBytes(4).toString('hex')}`;
  const sortRow = sqlite.prepare(`SELECT COALESCE(MAX(sort_order), 0) AS n FROM profiles WHERE kind = 'child'`).get() as {
    n: number;
  };
  sqlite
    .prepare(
      `INSERT INTO profiles
        (id, kind, display_name, avatar_url, theme, visual_theme, mac_keyboard_mode, daily_limit_minutes, apps_restricted, sort_order, created_at)
       VALUES (?, 'child', ?, ?, ?, ?, ?, ?, 0, ?, ?)`
    )
    .run(id, displayName, avatar, theme, visualTheme, macKeyboardMode, daily, Number(sortRow?.n ?? 0) + 1, Math.floor(Date.now() / 1000));
  if (allAppSlugs.length > 0) {
    const insert = sqlite.prepare('INSERT OR IGNORE INTO profile_app_allows (profile_id, app_slug) VALUES (?, ?)');
    for (const slug of allAppSlugs) insert.run(id, slug);
  }
  const child = getChild(sqlite, id);
  if (!child) return { ok: false, error: 'Could not create that profile' };
  return { ok: true, child };
}

export function updateChild(
  sqlite: SqlDb,
  id: string,
  patch: {
    displayName?: unknown;
    avatarUrl?: unknown;
    theme?: unknown;
    visualTheme?: unknown;
    macKeyboardMode?: unknown;
    dailyLimitMinutes?: unknown;
    grokbotAgentId?: unknown;
    grokbotDisplayName?: unknown;
  }
): { ok: true; child: ChildProfile } | { ok: false; error: string } {
  const existing = getChild(sqlite, id);
  if (!existing) return { ok: false, error: 'Child profile not found' };
  const displayName = patch.displayName === undefined ? existing.displayName : cleanName(patch.displayName);
  if (!displayName) return { ok: false, error: 'Name needs 1–24 letters' };
  const theme = patch.theme === undefined ? existing.theme : isAgeTheme(patch.theme) ? patch.theme : null;
  if (!theme) return { ok: false, error: 'Unknown theme' };
  const visualTheme =
    patch.visualTheme === undefined
      ? existing.visualTheme
      : isVisualTheme(patch.visualTheme)
        ? patch.visualTheme
        : null;
  if (!visualTheme) return { ok: false, error: 'Unknown visual theme' };
  if (patch.macKeyboardMode !== undefined && typeof patch.macKeyboardMode !== 'boolean') {
    return { ok: false, error: 'macKeyboardMode must be a boolean' };
  }
  const macKeyboardMode =
    patch.macKeyboardMode === undefined ? existing.macKeyboardMode : patch.macKeyboardMode;
  const daily =
    patch.dailyLimitMinutes === undefined ? existing.dailyLimitMinutes : Number(patch.dailyLimitMinutes);
  if (!Number.isInteger(daily) || daily < 10 || daily > 480) {
    return { ok: false, error: 'Daily limit must be between 10 and 480 minutes' };
  }
  const avatar =
    patch.avatarUrl === undefined
      ? existing.avatarUrl
      : isAllowedProfileAvatarUrl(patch.avatarUrl)
        ? canonicalAvatarUrl(patch.avatarUrl)
        : null;
  if (!avatar) return { ok: false, error: 'Pick a picture from the XploreOS set' };
  if (
    patch.grokbotAgentId !== undefined &&
    patch.grokbotAgentId !== null &&
    typeof patch.grokbotAgentId !== 'string'
  ) {
    return { ok: false, error: 'grokbotAgentId must be a string or null' };
  }
  if (
    patch.grokbotDisplayName !== undefined &&
    patch.grokbotDisplayName !== null &&
    typeof patch.grokbotDisplayName !== 'string'
  ) {
    return { ok: false, error: 'grokbotDisplayName must be a string or null' };
  }
  const grokbotAgentId =
    patch.grokbotAgentId === undefined
      ? (existing.grokbotAgentId ?? null)
      : typeof patch.grokbotAgentId === 'string' && patch.grokbotAgentId.trim().length > 0
        ? patch.grokbotAgentId.trim().slice(0, 128)
        : null;
  const grokbotDisplayName =
    patch.grokbotDisplayName === undefined
      ? (existing.grokbotDisplayName ?? null)
      : typeof patch.grokbotDisplayName === 'string' && patch.grokbotDisplayName.trim().length > 0
        ? patch.grokbotDisplayName.trim().slice(0, 48)
        : null;
  sqlite
    .prepare(
      `UPDATE profiles
       SET display_name = ?, avatar_url = ?, theme = ?, visual_theme = ?, mac_keyboard_mode = ?, daily_limit_minutes = ?,
           grokbot_agent_id = ?, grokbot_display_name = ?
       WHERE id = ? AND kind = 'child'`
    )
    .run(
      displayName,
      avatar,
      theme,
      visualTheme,
      macKeyboardMode ? 1 : 0,
      daily,
      grokbotAgentId,
      grokbotDisplayName,
      id
    );
  const child = getChild(sqlite, id);
  if (!child) return { ok: false, error: 'Child profile not found' };
  return { ok: true, child };
}

export function setChildGrokbotAssignment(
  sqlite: SqlDb,
  id: string,
  agentId: string | null,
  displayName: string | null
): { ok: true; child: ChildProfile } | { ok: false; error: string } {
  const existing = getChild(sqlite, id);
  if (!existing) return { ok: false, error: 'Child profile not found' };
  const cleanAgentId =
    typeof agentId === 'string' && agentId.trim().length > 0 ? agentId.trim().slice(0, 128) : null;
  const cleanDisplayName =
    typeof displayName === 'string' && displayName.trim().length > 0
      ? displayName.trim().slice(0, 48)
      : null;
  sqlite
    .prepare(
      `UPDATE profiles
       SET grokbot_agent_id = ?, grokbot_display_name = ?
       WHERE id = ? AND kind = 'child'`
    )
    .run(cleanAgentId, cleanDisplayName, id);
  const child = getChild(sqlite, id);
  if (!child) return { ok: false, error: 'Child profile not found' };
  return { ok: true, child };
}

/**
 * One-time allow-list grant. Later parent unchecks stay unchecked.
 * Used so Finder, Story Writer, Paint, and Mail stay available for children
 * who already had a restricted list before those apps were gated.
 */
export function grantSlugsOnce(sqlite: SqlDb, flag: string, slugs: string[]): void {
  sqlite.exec(`CREATE TABLE IF NOT EXISTS schema_flags (name TEXT PRIMARY KEY);`);
  const seen = sqlite.prepare('SELECT name FROM schema_flags WHERE name = ?').get(flag);
  if (seen) return;
  const children = sqlite.prepare(`SELECT id FROM profiles WHERE kind = 'child'`).all() as Array<{ id: string }>;
  const insert = sqlite.prepare('INSERT OR IGNORE INTO profile_app_allows (profile_id, app_slug) VALUES (?, ?)');
  for (const child of children) {
    for (const slug of slugs) insert.run(child.id, slug);
  }
  sqlite.prepare('INSERT INTO schema_flags (name) VALUES (?)').run(flag);
}

export function setAllowedApps(
  sqlite: SqlDb,
  id: string,
  slugs: string[],
  knownSlugs: string[]
): { ok: true; child: ChildProfile } | { ok: false; error: string } {
  if (!getChild(sqlite, id)) return { ok: false, error: 'Child profile not found' };
  const known = new Set(knownSlugs);
  const unique = [...new Set(slugs.map((slug) => slug.trim()).filter((slug) => known.has(slug)))];
  const restricted = unique.length !== knownSlugs.length;
  sqlite.prepare('DELETE FROM profile_app_allows WHERE profile_id = ?').run(id);
  const insert = sqlite.prepare('INSERT INTO profile_app_allows (profile_id, app_slug) VALUES (?, ?)');
  for (const slug of unique) insert.run(id, slug);
  sqlite.prepare('UPDATE profiles SET apps_restricted = ? WHERE id = ?').run(restricted ? 1 : 0, id);
  const child = getChild(sqlite, id);
  if (!child) return { ok: false, error: 'Child profile not found' };
  return { ok: true, child };
}

export function deleteChild(
  sqlite: SqlDb,
  id: string
):
  | { ok: true; deletedId: string; displayName: string; nextActiveChildId: string }
  | { ok: false; error: string; statusCode?: number } {
  if (!PROFILE_ID_RE.test(id) || id === PARENT_PROFILE_ID) {
    return { ok: false, error: 'Only child explorer accounts can be removed.', statusCode: 400 };
  }
  const existing = getChild(sqlite, id);
  if (!existing) {
    return { ok: false, error: 'Child profile not found.', statusCode: 404 };
  }
  const allChildren = listChildren(sqlite);
  if (allChildren.length <= 1) {
    return {
      ok: false,
      error: 'At least one explorer account must remain on XploreOS.',
      statusCode: 400,
    };
  }
  const remaining = allChildren.filter((c) => c.id !== id);
  const nextActiveChildId = remaining[0]?.id ?? FIRST_CHILD_ID;

  // Clean up all per-profile tables dynamically so no orphaned rows remain across full or minimal DBs.
  const tables = sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .all() as Array<{ name: string }>;

  sqlite.exec('BEGIN');
  try {
    for (const { name } of tables) {
      if (name === 'profiles' || name === 'device_session') continue;
      if (!/^[a-zA-Z0-9_]+$/.test(name)) continue;
      const cols = sqlite.prepare(`PRAGMA table_info(${name})`).all() as Array<{ name: string }>;
      const colNames = new Set(cols.map((c) => c.name));
      if (colNames.has('profile_id')) {
        sqlite.prepare(`DELETE FROM ${name} WHERE profile_id = ?`).run(id);
      } else if (colNames.has('child_id')) {
        sqlite.prepare(`DELETE FROM ${name} WHERE child_id = ?`).run(id);
      }
    }

    sqlite.prepare(`DELETE FROM profiles WHERE id = ? AND kind = 'child'`).run(id);

    const session = sqlite.prepare('SELECT active_child_id FROM device_session WHERE id = 1').get() as
      | { active_child_id?: string }
      | undefined;
    if (session?.active_child_id === id) {
      rememberActiveChild(sqlite, nextActiveChildId);
    }
    sqlite.exec('COMMIT');
  } catch (err) {
    sqlite.exec('ROLLBACK');
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to remove explorer account.',
      statusCode: 500,
    };
  }

  return {
    ok: true,
    deletedId: id,
    displayName: existing.displayName,
    nextActiveChildId,
  };
}

/** Move a pre-profile desk (My Art, My Stories, …) into the first child's folder. */
export async function migrateLegacyDeskIntoProfile(deskRoot: string, profileId: string): Promise<void> {
  if (!PROFILE_ID_RE.test(profileId)) return;
  const base = path.resolve(deskRoot);
  const dest = path.join(base, profileId);
  await fs.mkdir(dest, { recursive: true });
  for (const folder of ['My Stories', 'My Art', 'School', 'Trash']) {
    const legacy = path.join(base, folder);
    const target = path.join(dest, folder);
    try {
      await fs.access(legacy);
    } catch {
      continue;
    }
    try {
      await fs.access(target);
      continue;
    } catch {
      await fs.rename(legacy, target);
    }
  }
}
