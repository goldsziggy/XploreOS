import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as schema from '../db/schema.js';
import {
  BUNDLED_STARTER_GAMES,
  DEFAULT_MAIL_CONTACTS,
  DEFAULT_SYSTEM_POLICIES,
  WELCOME_QUEST_POSTCARD,
  syncBundledManifests,
} from '../starter-seed.js';
import { ensureActivitySchema } from '../services/activity-tracker.js';
import { ensureCurriculumSchema } from '../services/curriculum-store.js';
import { ensureEducationCenterSchema } from '../services/education-catalog.js';
import { ensureCompassConfigSchema } from '../services/grokbot-skill-injector.js';
import { ensureHomeschoolSchema } from '../services/homeschool.js';
import { ensureLearningSchema } from '../services/learning-store.js';
import { ensureProfileWorld } from '../services/profiles.js';
import { RewardStoreService } from '../services/reward-store.js';
import { ScreenTimeStore } from '../services/screen-time.js';
import { ensureWorksheetSchema } from '../services/worksheet-store.js';

export type AgentDb = BetterSQLite3Database<typeof schema>;

export interface InitializedDatabase {
  sqlite: Database.Database;
  db: AgentDb;
  screenTime: ScreenTimeStore;
  rewardStore: RewardStoreService;
}

export function initDatabase(dbPath: string): InitializedDatabase {
  const sqlite = new Database(dbPath);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('synchronous = NORMAL');
  sqlite.pragma('journal_size_limit = 16777216');
  sqlite.pragma('busy_timeout = 5000');
  sqlite.pragma('temp_store = MEMORY');
  sqlite.pragma('cache_size = -16000');
  sqlite.pragma('mmap_size = 67108864');
  const db = drizzle(sqlite, { schema });

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS apps (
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
    CREATE TABLE IF NOT EXISTS coin_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      delta INTEGER NOT NULL,
      reason_type TEXT NOT NULL,
      app_slug TEXT,
      note TEXT,
      created_at INTEGER NOT NULL,
      profile_id TEXT NOT NULL DEFAULT 'child-explorer'
    );
    CREATE TABLE IF NOT EXISTS mail_contacts (
      id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      email_address TEXT NOT NULL UNIQUE,
      avatar_url TEXT NOT NULL,
      always_review_inbound INTEGER NOT NULL DEFAULT 0,
      always_review_outbound INTEGER NOT NULL DEFAULT 0,
      max_outbound_per_hour INTEGER NOT NULL DEFAULT 3
    );
    CREATE TABLE IF NOT EXISTS mail_messages (
      id TEXT PRIMARY KEY,
      direction TEXT NOT NULL,
      status TEXT NOT NULL,
      contact_id TEXT,
      raw_sender_address TEXT NOT NULL,
      subject_plain TEXT NOT NULL,
      body_sanitized_plain TEXT NOT NULL,
      attachments_json TEXT NOT NULL DEFAULT '[]',
      reward_coins INTEGER NOT NULL DEFAULT 0,
      reward_claimed INTEGER NOT NULL DEFAULT 0,
      quarantine_reason TEXT,
      read_by_kid INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      profile_id TEXT NOT NULL DEFAULT 'child-explorer'
    );
    CREATE TABLE IF NOT EXISTS activity_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      app_slug TEXT NOT NULL,
      economy_tier TEXT NOT NULL,
      started_at INTEGER NOT NULL,
      ended_at INTEGER,
      active_minutes INTEGER NOT NULL DEFAULT 0,
      coins_delta INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      profile_id TEXT NOT NULL DEFAULT 'child-explorer'
    );
    CREATE TABLE IF NOT EXISTS system_policies (
      id INTEGER PRIMARY KEY DEFAULT 1,
      bedtime_start TEXT NOT NULL DEFAULT '20:00',
      bedtime_end TEXT NOT NULL DEFAULT '07:00',
      max_volume_percent INTEGER NOT NULL DEFAULT 75,
      daily_screen_limit_minutes INTEGER NOT NULL DEFAULT 90,
      mac_keyboard_mode INTEGER NOT NULL DEFAULT 1,
      parent_pin TEXT NOT NULL DEFAULT '1234',
      pin_must_change INTEGER NOT NULL DEFAULT 1,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS grokbot_config (
      id TEXT PRIMARY KEY DEFAULT 'default',
      enabled INTEGER NOT NULL DEFAULT 1,
      mode TEXT NOT NULL DEFAULT 'mock',
      allowed_agent_id TEXT NOT NULL DEFAULT 'bot-sparky-tutor',
      display_name TEXT NOT NULL DEFAULT 'Compass',
      avatar_url TEXT NOT NULL DEFAULT '/assets/avatar-grokbot-pal.jpg',
      economy_tier TEXT NOT NULL DEFAULT 'learn',
      max_messages_per_hour INTEGER NOT NULL DEFAULT 20,
      earn_coins_per_quest INTEGER NOT NULL DEFAULT 5,
      api_base TEXT NOT NULL DEFAULT 'https://api2.cursor.sh',
      access_token TEXT NOT NULL DEFAULT '',
      refresh_token TEXT NOT NULL DEFAULT '',
      cloud_hardening_json TEXT NOT NULL DEFAULT '{"noVaultPayments":false,"noPersonalConnectors":false,"noLocalExec":false,"kidSafePrompt":false}',
      last_error TEXT,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS grokbot_threads (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL DEFAULT 'child-explorer',
      title TEXT NOT NULL DEFAULT 'General Chat',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS grokbot_messages (
      id TEXT PRIMARY KEY,
      remote_entry_id TEXT,
      thread_id TEXT NOT NULL DEFAULT 'default',
      role TEXT NOT NULL,
      text_sanitized TEXT NOT NULL,
      attachments_json TEXT NOT NULL DEFAULT '[]',
      suggested_replies_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'complete',
      coins_awarded INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      profile_id TEXT NOT NULL DEFAULT 'child-explorer'
    );
  `);

  // Safe column migrations for pre-existing dev SQLite databases
  const grokbotMsgCols = sqlite.prepare('PRAGMA table_info(grokbot_messages)').all() as Array<{ name: string }>;
  if (!grokbotMsgCols.some((c) => c.name === 'thread_id')) {
    sqlite.exec("ALTER TABLE grokbot_messages ADD COLUMN thread_id TEXT NOT NULL DEFAULT 'default';");
  }
  const mailCols = sqlite.prepare('PRAGMA table_info(mail_messages)').all() as Array<{ name: string }>;
  const mailColNames = new Set(mailCols.map((c) => c.name));
  if (!mailColNames.has('reward_claimed')) {
    sqlite.exec('ALTER TABLE mail_messages ADD COLUMN reward_claimed INTEGER NOT NULL DEFAULT 0;');
  }
  if (!mailColNames.has('quarantine_reason')) {
    sqlite.exec('ALTER TABLE mail_messages ADD COLUMN quarantine_reason TEXT;');
  }

  const policyCols = sqlite.prepare('PRAGMA table_info(system_policies)').all() as Array<{ name: string }>;
  const policyColNames = new Set(policyCols.map((c) => c.name));
  if (!policyColNames.has('free_explore_mode')) {
    sqlite.exec('ALTER TABLE system_policies ADD COLUMN free_explore_mode INTEGER NOT NULL DEFAULT 0;');
  }
  if (!policyColNames.has('bedtime_override_until_ms')) {
    sqlite.exec('ALTER TABLE system_policies ADD COLUMN bedtime_override_until_ms INTEGER NOT NULL DEFAULT 0;');
  }
  if (!policyColNames.has('dictation_hotkey')) {
    sqlite.exec("ALTER TABLE system_policies ADD COLUMN dictation_hotkey TEXT NOT NULL DEFAULT 'right_cmd';");
  }
  if (!policyColNames.has('dictation_mode')) {
    sqlite.exec("ALTER TABLE system_policies ADD COLUMN dictation_mode TEXT NOT NULL DEFAULT 'both';");
  }
  if (!policyColNames.has('mac_keyboard_mode')) {
    sqlite.exec('ALTER TABLE system_policies ADD COLUMN mac_keyboard_mode INTEGER NOT NULL DEFAULT 1;');
  }

  ensureProfileWorld(sqlite);
  sqlite.exec(`
    CREATE INDEX IF NOT EXISTS idx_coin_ledger_profile_created ON coin_ledger(profile_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_grokbot_messages_profile_thread ON grokbot_messages(profile_id, thread_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_grokbot_threads_profile_updated ON grokbot_threads(profile_id, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_mail_messages_profile_status ON mail_messages(profile_id, status, read_by_kid);
    CREATE INDEX IF NOT EXISTS idx_activity_sessions_profile_status ON activity_sessions(profile_id, status);
    CREATE INDEX IF NOT EXISTS idx_activity_sessions_profile_slug ON activity_sessions(profile_id, app_slug, started_at DESC);
  `);
  ensureLearningSchema(sqlite);
  ensureHomeschoolSchema(sqlite);
  ensureCurriculumSchema(sqlite);
  ensureCompassConfigSchema(sqlite);
  ensureWorksheetSchema(sqlite);
  ensureEducationCenterSchema(sqlite);
  ensureActivitySchema(sqlite);
  const screenTime = new ScreenTimeStore(sqlite);
  screenTime.ensureSchema();
  const rewardStore = new RewardStoreService(sqlite);
  rewardStore.ensureSchema();

  // Seed starter Today checklist once on a brand-new appliance
  try {
    sqlite.exec(`CREATE TABLE IF NOT EXISTS schema_flags (name TEXT PRIMARY KEY);`);
    const seededChecklist = sqlite.prepare('SELECT name FROM schema_flags WHERE name = ?').get('starter_checklist_v03');
    const existingTemplates = sqlite
      .prepare('SELECT COUNT(*) AS cnt FROM checklist_template')
      .get() as { cnt: number };
    if (!seededChecklist && existingTemplates.cnt === 0) {
      const starterItems = [
        { sort: 0, kind: 'app_goal', title: 'Math Lab', subject: 'math', coins: 15, appSlug: 'lunchbox-lab', targetMinutes: 10, targetCount: null, tool: null },
        { sort: 1, kind: 'turn_in', title: 'Story Time', subject: 'writing', coins: 10, appSlug: null, targetMinutes: null, targetCount: 1, tool: 'story-writer' },
        { sort: 2, kind: 'offline', title: 'Memory Verse', subject: 'bible', coins: 10, appSlug: null, targetMinutes: null, targetCount: 1, tool: null },
        { sort: 3, kind: 'app_goal', title: 'Typing', subject: 'typing', coins: 10, appSlug: 'keyboard-meadow', targetMinutes: 10, targetCount: null, tool: null },
      ];
      const insertTpl = sqlite.prepare(
        `INSERT INTO checklist_template
          (id, profile_id, weekday, sort_order, kind, title, subject, coins, app_slug, skill_id, target_minutes, target_count, tool)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`
      );
      const insertBonus = sqlite.prepare(
        `INSERT OR IGNORE INTO checklist_weekday_bonus (profile_id, weekday, bonus_coins) VALUES (?, ?, ?)`
      );
      for (let weekday = 0; weekday < 7; weekday++) {
        insertBonus.run('child-explorer', weekday, 10);
        for (const item of starterItems) {
          insertTpl.run(
            `starter-tpl-${weekday}-${item.sort}`,
            'child-explorer',
            weekday,
            item.sort,
            item.kind,
            item.title,
            item.subject,
            item.coins,
            item.appSlug,
            item.targetMinutes,
            item.targetCount,
            item.tool
          );
        }
      }
      sqlite.prepare('INSERT OR IGNORE INTO schema_flags (name) VALUES (?)').run('starter_checklist_v03');
    }
  } catch {
    // Ignore if checklist seeding encounters an unexpected legacy state
  }

  sqlite.transaction(() => {
    for (const g of BUNDLED_STARTER_GAMES) {
      db.insert(schema.apps)
        .values({
          slug: g.slug,
          title: g.title,
          runner: g.runner,
          economyTier: g.economyTier,
          visible: g.visible,
          earnCoinsPer15Min: g.earnCoinsPer15Min,
          dailyEarnCap: g.dailyEarnCap,
          unlockCostCoins: g.unlockCostCoins,
          sessionBlockMinutes: g.sessionBlockMinutes,
          manifestJson: JSON.stringify(g),
        })
        .onConflictDoNothing()
        .run();
    }
    syncBundledManifests(sqlite);

    for (const c of DEFAULT_MAIL_CONTACTS) {
      db.insert(schema.mailContacts)
        .values({
          id: c.id,
          displayName: c.displayName,
          emailAddress: c.emailAddress.toLowerCase(),
          avatarUrl: c.avatarUrl,
          alwaysReviewInbound: c.alwaysReviewInbound,
          alwaysReviewOutbound: c.alwaysReviewOutbound,
          maxOutboundPerHour: c.maxOutboundPerHour,
        })
        .onConflictDoNothing()
        .run();
    }

    db.insert(schema.mailMessages)
      .values({ ...WELCOME_QUEST_POSTCARD, createdAt: new Date() })
      .onConflictDoNothing()
      .run();

    db.insert(schema.systemPolicies)
      .values({
        id: 1,
        bedtimeStart: DEFAULT_SYSTEM_POLICIES.bedtimeStart,
        bedtimeEnd: DEFAULT_SYSTEM_POLICIES.bedtimeEnd,
        maxVolumePercent: DEFAULT_SYSTEM_POLICIES.maxVolumePercent,
        dailyScreenLimitMinutes: DEFAULT_SYSTEM_POLICIES.dailyScreenLimitMinutes,
        macKeyboardMode: DEFAULT_SYSTEM_POLICIES.macKeyboardMode,
        updatedAt: new Date(),
      })
      .onConflictDoNothing()
      .run();
  })();

  return { sqlite, db, screenTime, rewardStore };
}
