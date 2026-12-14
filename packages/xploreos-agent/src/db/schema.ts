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
});

export const systemPolicies = sqliteTable('system_policies', {
  id: integer('id').primaryKey().default(1),
  bedtimeStart: text('bedtime_start').default('20:00').notNull(),
  bedtimeEnd: text('bedtime_end').default('07:00').notNull(),
  maxVolumePercent: integer('max_volume_percent').default(75).notNull(),
  dailyScreenLimitMinutes: integer('daily_screen_limit_minutes').default(90).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
});
