import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';

export const apps = sqliteTable('apps', {
  slug: text('slug').primaryKey(),
  title: text('title').notNull(),
  runner: text('runner', { enum: ['webapp', 'retro', 'flatpak', 'builtin'] }).notNull(),
  economyTier: text('economy_tier', { enum: ['learn', 'create', 'play'] }).notNull(),
  visible: integer('visible', { mode: 'boolean' }).default(true).notNull(),
  earnCoinsPer15Min: integer('earn_coins_per_15m').default(0).notNull(),
  dailyEarnCap: integer('daily_earn_cap').default(60).notNull(),
  unlockCostCoins: integer('unlock_cost_coins').default(0).notNull(),
  sessionBlockMinutes: integer('session_block_minutes').default(15).notNull(),
  manifestJson: text('manifest_json').notNull(),
});

export const coinLedger = sqliteTable('coin_ledger', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  delta: integer('delta').notNull(),
  reasonType: text('reason_type').notNull(),
  appSlug: text('app_slug'),
  note: text('note'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  profileId: text('profile_id').notNull().default('child-explorer'),
});

export const mailContacts = sqliteTable('mail_contacts', {
  id: text('id').primaryKey(),
  displayName: text('display_name').notNull(),
  emailAddress: text('email_address').notNull().unique(),
  avatarUrl: text('avatar_url').notNull(),
  alwaysReviewInbound: integer('always_review_inbound', { mode: 'boolean' }).default(false).notNull(),
  alwaysReviewOutbound: integer('always_review_outbound', { mode: 'boolean' }).default(false).notNull(),
  maxOutboundPerHour: integer('max_outbound_per_hour').default(3).notNull(),
});

export const mailMessages = sqliteTable('mail_messages', {
  id: text('id').primaryKey(),
  direction: text('direction', { enum: ['inbound', 'outbound'] }).notNull(),
  status: text('status').notNull(),
  contactId: text('contact_id'),
  rawSenderAddress: text('raw_sender_address').notNull(),
  subjectPlain: text('subject_plain').notNull(),
  bodySanitizedPlain: text('body_sanitized_plain').notNull(),
  attachmentsJson: text('attachments_json').default('[]').notNull(),
  rewardCoins: integer('reward_coins').default(0).notNull(),
  rewardClaimed: integer('reward_claimed', { mode: 'boolean' }).default(false).notNull(),
  quarantineReason: text('quarantine_reason'),
  readByKid: integer('read_by_kid', { mode: 'boolean' }).default(false).notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  profileId: text('profile_id').notNull().default('child-explorer'),
});

export const activitySessions = sqliteTable('activity_sessions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  appSlug: text('app_slug').notNull(),
  economyTier: text('economy_tier').notNull(),
  startedAt: integer('started_at', { mode: 'timestamp' }).notNull(),
  endedAt: integer('ended_at', { mode: 'timestamp' }),
  activeMinutes: integer('active_minutes').default(0).notNull(),
  coinsDelta: integer('coins_delta').default(0).notNull(),
  status: text('status').default('active').notNull(),
  profileId: text('profile_id').notNull().default('child-explorer'),
});

export const systemPolicies = sqliteTable('system_policies', {
  id: integer('id').primaryKey().default(1),
  bedtimeStart: text('bedtime_start').default('20:00').notNull(),
  bedtimeEnd: text('bedtime_end').default('07:00').notNull(),
  maxVolumePercent: integer('max_volume_percent').default(75).notNull(),
  dailyScreenLimitMinutes: integer('daily_screen_limit_minutes').default(90).notNull(),
  freeExploreMode: integer('free_explore_mode', { mode: 'boolean' }).default(false).notNull(),
  bedtimeOverrideUntilMs: integer('bedtime_override_until_ms').default(0).notNull(),
  dictationHotkey: text('dictation_hotkey').default('right_cmd').notNull(),
  dictationMode: text('dictation_mode').default('both').notNull(),
  macKeyboardMode: integer('mac_keyboard_mode', { mode: 'boolean' }).default(true).notNull(),
  parentPin: text('parent_pin').default('1234').notNull(),
  pinMustChange: integer('pin_must_change', { mode: 'boolean' }).default(true).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
});

export const grokbotConfig = sqliteTable('grokbot_config', {
  id: text('id').primaryKey().default('default'),
  enabled: integer('enabled', { mode: 'boolean' }).default(true).notNull(),
  mode: text('mode', { enum: ['live', 'mock'] }).default('mock').notNull(),
  allowedAgentId: text('allowed_agent_id').default('bot-sparky-tutor').notNull(),
  displayName: text('display_name').default('Compass').notNull(),
  avatarUrl: text('avatar_url').default('/assets/avatar-grokbot-pal.jpg').notNull(),
  economyTier: text('economy_tier', { enum: ['learn', 'create'] }).default('learn').notNull(),
  maxMessagesPerHour: integer('max_messages_per_hour').default(20).notNull(),
  earnCoinsPerQuest: integer('earn_coins_per_quest').default(5).notNull(),
  apiBase: text('api_base').default('https://api2.cursor.sh').notNull(),
  accessToken: text('access_token').default('').notNull(),
  refreshToken: text('refresh_token').default('').notNull(),
  cloudHardeningJson: text('cloud_hardening_json')
    .default('{"noVaultPayments":false,"noPersonalConnectors":false,"noLocalExec":false,"kidSafePrompt":false}')
    .notNull(),
  lastError: text('last_error'),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
});

export const compassAiConfig = sqliteTable('compass_ai_config', {
  id: text('id').primaryKey().default('default'),
  activeBotId: text('active_bot_id'),
  botName: text('bot_name').default('Compass').notNull(),
  displayAlias: text('display_alias').default('Compass').notNull(),
  provisionMode: text('provision_mode', { enum: ['create', 'reuse'] }).default('create').notNull(),
  hasBackup: integer('has_backup', { mode: 'boolean' }).default(false).notNull(),
  backupFile: text('backup_file'),
  backupCreatedAt: text('backup_created_at'),
  activeSkillPackId: text('active_skill_pack_id').default('xploreos-compass').notNull(),
  activeSkillPackVersion: text('active_skill_pack_version').default('1.0.0').notNull(),
  enabledSkillModulesJson: text('enabled_skill_modules_json')
    .default(
      '["00-core-identity-and-rails","01-socratic-pedagogy","02-mcp-canvas-choreography","03-creative-desk-bridges","04-hybrid-physical-tutor","05-parent-ops-and-scheduling"]'
    )
    .notNull(),
  customFamilyRulesJson: text('custom_family_rules_json').default('[]').notNull(),
  injectedAt: text('injected_at'),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
});

export const grokbotThreads = sqliteTable('grokbot_threads', {
  id: text('id').primaryKey(),
  profileId: text('profile_id').notNull().default('child-explorer'),
  title: text('title').notNull().default('General Chat'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
});

export const grokbotMessages = sqliteTable('grokbot_messages', {
  id: text('id').primaryKey(),
  remoteEntryId: text('remote_entry_id'),
  threadId: text('thread_id').default('default').notNull(),
  role: text('role', { enum: ['kid', 'bot'] }).notNull(),
  textSanitized: text('text_sanitized').notNull(),
  attachmentsJson: text('attachments_json').default('[]').notNull(),
  suggestedRepliesJson: text('suggested_replies_json').default('[]').notNull(),
  status: text('status', { enum: ['sent', 'streaming', 'complete', 'interrupted', 'error'] })
    .default('complete')
    .notNull(),
  coinsAwarded: integer('coins_awarded').default(0).notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  profileId: text('profile_id').notNull().default('child-explorer'),
});
