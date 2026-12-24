import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { desc, eq, gte, and, inArray, sql } from 'drizzle-orm';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { createReadStream, existsSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {
  COMPASS_DEFAULT_ALIAS,
  CanvasStateSnapshotSchema,
  DEFAULT_VISUAL_THEME,
  SystemPoliciesSchema,
  DeskFolderSchema,
  ThermalProfileSchema,
  isVisualTheme,
  type ActivePlaySession,
  type AppManifest,
  type BotProvisionRequest,
  type CoinLedgerEntry,
  type DeskFolder,
  type DeviceControlsState,
  type DictationHotkey,
  type DictationMode,
  type EconomyTier,
  type GrokbotBotCreateInput,
  type GrokbotBotUpdateInput,
  type MailAttachment,
  type MailContact,
  type PiggyBankStatus,
  type QuarantinedMailItem,
  type SanitizedMailCard,
  type ShellWsEvent,
  type SystemPolicies,
  type ChildProfile,
  type ScreenTimeGrantKind,
  type ScreenTimeGrantSource,
  type DeviceTlsInfo,
  type ChildActiveSurface,
} from '@xploreos/shared';
import * as schema from './db/schema.js';
import { EarnedPlayEngine } from './services/economy.js';
import { SystemControlsService } from './services/system-controls.js';
import { ChrootedDeskFs, type WritableDeskFolder } from './services/desk-fs.js';
import {
  DeskCloudSyncService,
  type DeskCloudSyncConfigUpdate,
} from './services/desk-cloud-sync.js';
import { SwayIpcService } from './services/sway-ipc.js';
import { SystemTelemetryService } from './services/system-telemetry.js';
import { HandyDictationService } from './services/dictation.js';
import { TailscaleService } from './services/tailscale.js';
import {
  buildSimulatedInboundMime,
  evaluateStage1Gate,
  reconstructImageToWebp,
  sanitizeInboundMime,
  sanitizePlainTextBody,
  transcodeAudioToOgg,
} from './services/mail-cdr.js';
import { MailWorker } from './services/mail-worker.js';
import {
  GrokbotBridgeService,
  type GrokbotConfigUpdateInput,
} from './services/grokbot-bridge.js';
import {
  GrokbotSkillInjector,
  ensureCompassConfigSchema,
  type UpdateSkillPackPatch,
} from './services/grokbot-skill-injector.js';
import { GrokbotSessionService } from './services/grokbot-session.js';
import {
  normalizeTerminalMode,
  PARENT_TERMINAL_WS_PATH,
  ParentTerminalService,
  sanitizeTerminalDims,
} from './services/parent-terminal.js';
import { extractZipBundleSafe, regenerateChromiumPolicy } from './services/sideloader.js';
import {
  createXploreOsMcpServer,
  type DeviceStatusSnapshot,
  type TelemetrySummarySnapshot,
  type XploreOsStateBridge,
} from './mcp/server.js';
import {
  BUNDLED_STARTER_GAMES,
  DEFAULT_MAIL_CONTACTS,
  DEFAULT_SYSTEM_POLICIES,
  WELCOME_QUEST_POSTCARD,
  syncBundledManifests,
} from './starter-seed.js';
import { ensureLearningSchema, getGrades, type PayResult } from './services/learning-store.js';
import { registerLearningRoutes } from './services/learning-routes.js';
import { ensureHomeschoolSchema, readTodayChecklistSummary, type ChecklistPay } from './services/homeschool.js';
import { registerHomeschoolRoutes } from './services/homeschool-routes.js';
import {
  ensureWorksheetSchema,
  getWorksheetAdminDetail,
  getWorksheetKidSafe,
  WorksheetStoreService,
} from './services/worksheet-store.js';
import { registerWorksheetRoutes } from './services/worksheet-routes.js';
import { ensureEducationCenterSchema } from './services/education-catalog.js';
import { registerEducationRoutes } from './services/education-routes.js';
import { PrinterService } from './services/printers.js';
import { ActivityTrackerService, ensureActivitySchema } from './services/activity-tracker.js';
import {
  applyProposal,
  buildPlan,
  cancelProposal,
  enrollCourse,
  enrollKit,
  ensureCurriculumSchema,
  getPendingProposal,
  getToday,
  listCatalog,
  listMcpAudit,
  proposalProfile,
  recordProgress,
  setBreakWeek,
  unenrollCourse,
  updateEnrollment,
  type CustomCourseInput,
} from './services/curriculum-store.js';
import { importBundledFixturePdf, importTimberdoodlePdf } from './services/curriculum-pdf-importer.js';
import {
  CurriculumMcpHost,
  KID_TUTOR_TOOLS,
  applyStagedProposal,
} from './services/curriculum-mcp.js';
import { clampMilestoneRequest } from './services/skills.js';
import {
  appAllowed,
  createChild,
  deleteChild,
  ensureProfileWorld,
  getChild,
  isChildId,
  listChildren,
  listPickerProfiles,
  migrateLegacyDeskIntoProfile,
  readActiveChild,
  rememberActiveChild,
  setAllowedApps,
  setChildGrokbotAssignment,
  updateChild,
} from './services/profiles.js';
import { RewardStoreService } from './services/reward-store.js';
import { ScreenTimeStore } from './services/screen-time.js';
import {
  SESSION_COOKIE,
  adminPathNeedsAuth,
  createPinAttemptGuard,
  createSessionToken,
  evaluateAdminCors,
  evaluateKidCors,
  readBearerToken,
  readCookie,
  verifySessionToken,
} from './services/admin-auth.js';
import {
  buildSanList,
  certIsIosCompliant,
  certMatchesSans,
  collectLocalNetworkSanIps,
  describeCertificate,
  loadOrCreateSessionSecret,
  loadOrCreateTls,
  regenerateTls,
} from './services/tls.js';
import { resolveInboundChild } from './services/mail-routing.js';
import { childMayUseApp } from './services/app-gate.js';
import {
  attachPackageSpec,
  computeGameProgress,
  GameSaveSlotStore,
  synthesizeGamePackage,
} from './services/game-packaging.js';
import { GamepadService } from './services/gamepads.js';
import { EmuBrowserService } from './services/emubrowser.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const AGENT_PKG_DIR = path.resolve(__dirname, '..');

const KID_PORT = Number(process.env.XPLOREOS_KID_PORT ?? 4000);
const ADMIN_PORT = Number(process.env.XPLOREOS_ADMIN_PORT ?? 8443);
const DB_PATH = process.env.XPLOREOS_DB_PATH ?? './xploreos-dev.sqlite';
const DATA_DIR = process.env.XPLOREOS_DATA_DIR ?? path.dirname(path.resolve(DB_PATH));
const DESK_ROOT = process.env.XPLOREOS_DESK_ROOT ?? './dev-kid-desk';
const BACKUP_ROOT = process.env.XPLOREOS_BACKUP_ROOT ?? './dev-xploreos-backups';
const APPS_ROOT = process.env.XPLOREOS_APPS_ROOT ?? './dev-xploreos-apps';
const MAIL_MEDIA_DIR =
  process.env.XPLOREOS_MAIL_MEDIA_DIR ??
  process.env.XPLOREOS_MAIL_MEDIA_ROOT ??
  './dev-xploreos-mail-media';
const GROKBOT_MEDIA_DIR =
  process.env.XPLOREOS_GROKBOT_MEDIA_DIR ?? './dev-xploreos-grokbot-media';
const WORKSHEETS_DIR =
  process.env.XPLOREOS_WORKSHEETS_DIR ?? path.join(DATA_DIR, 'worksheets');
const GDRIVE_SYNC_DIR =
  process.env.XPLOREOS_GDRIVE_SYNC_DIR ??
  (process.platform === 'linux' && process.getuid?.() === 0
    ? '/var/lib/xploreos/gdrive-sync'
    : './dev-xploreos-gdrive-sync');
const STARTER_GAMES_DIR =
  process.env.XPLOREOS_STARTER_GAMES_DIR ?? path.resolve(AGENT_PKG_DIR, '../starter-games');
const PARENT_DASHBOARD_DIST =
  process.env.XPLOREOS_PARENT_DASHBOARD_DIR ??
  process.env.XPLOREOS_PARENT_DASHBOARD_DIST ??
  path.resolve(AGENT_PKG_DIR, '../parent-dashboard/dist');
const SHELL_DIST_DIR =
  process.env.XPLOREOS_SHELL_DIST_DIR ??
  (existsSync(path.resolve(AGENT_PKG_DIR, '../xploreos-shell/dist'))
    ? path.resolve(AGENT_PKG_DIR, '../xploreos-shell/dist')
    : '/usr/share/xploreos/shell-dist');
const PROFILES_ROOT = process.env.XPLOREOS_PROFILES_ROOT || undefined;
const SHARED_ASSETS_DIRS = [
  process.env.XPLOREOS_ASSETS_DIR,
  path.resolve(SHELL_DIST_DIR, 'assets'),
  path.resolve(AGENT_PKG_DIR, '../xploreos-shell/public/assets'),
  '/usr/share/xploreos/assets',
].filter((d): d is string => Boolean(d));

const INITIAL_COIN_BALANCE = 45;

// Ensure runtime directories exist
await fs.mkdir(path.resolve(APPS_ROOT), { recursive: true });
await fs.mkdir(path.resolve(MAIL_MEDIA_DIR), { recursive: true });
await fs.mkdir(path.resolve(GROKBOT_MEDIA_DIR), { recursive: true });
await fs.mkdir(path.resolve(WORKSHEETS_DIR), { recursive: true });

// ===========================================================================
// SQLite + Drizzle Initialization & Migrations
// ===========================================================================
const sqlite = new Database(DB_PATH);
sqlite.pragma('journal_mode = WAL');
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

// Safe column migration for pre-existing dev SQLite databases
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

// Seed a sensible starter Today checklist once on a brand-new appliance (never re-adds if parent edits/clears)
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

// Seed starter apps, contacts, welcome quest postcard, and default policies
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
  .values({
    ...WELCOME_QUEST_POSTCARD,
    createdAt: new Date(),
  })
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

// ===========================================================================
// Core Services
// ===========================================================================
interface SystemAuditLogEntry {
  ts: string;
  source: string;
  level: 'info' | 'warn' | 'error';
  message: string;
}
const systemAuditLogs: SystemAuditLogEntry[] = [];
function recordSystemLog(source: string, level: 'info' | 'warn' | 'error', message: string): void {
  systemAuditLogs.push({
    ts: new Date().toISOString(),
    source,
    level,
    message: message.slice(0, 500),
  });
  if (systemAuditLogs.length > 250) systemAuditLogs.shift();
}
recordSystemLog('agent', 'info', 'XploreOS v0.3 control daemon initializing');

const economy = new EarnedPlayEngine();
economy.startSwayIpcWatcher();

const swayIpc = new SwayIpcService({
  ...(process.env.XPLOREOS_RUNNERS_DIR?.trim()
    ? { runnerDir: process.env.XPLOREOS_RUNNERS_DIR.trim() }
    : {}),
});
const telemetryService = new SystemTelemetryService();

const deskFs = new ChrootedDeskFs(DESK_ROOT, BACKUP_ROOT, PROFILES_ROOT);
const gameSaveSlots = new GameSaveSlotStore(PROFILES_ROOT, DESK_ROOT);
const gamepadService = new GamepadService((state) => {
  bridge.broadcastShellEvent({ type: 'GAMEPADS_UPDATED', gamepads: state });
});
await migrateLegacyDeskIntoProfile(DESK_ROOT, readActiveChild(sqlite));
let deviceTls: DeviceTlsInfo = {
  fingerprintSha256: '',
  subject: '',
  notAfter: '',
  sans: [],
};
let sessionChildId = readActiveChild(sqlite);
let economyChildId = sessionChildId;
deskFs.setActiveProfile(sessionChildId);
await deskFs.init();
const deskCloudSync = new DeskCloudSyncService({
  deskFs,
  stateDir: GDRIVE_SYNC_DIR,
  listProfiles: () =>
    listChildren(sqlite).map((child) => ({
      id: child.id,
      displayName: child.displayName,
    })),
  recordLog: (level, scope, message) => recordSystemLog(scope, level, message),
});
await deskCloudSync.init();
const lastSlideBonusAtByChild = new Map<string, number>();
let bindGrokbotProfile: (profileId: string) => void = () => {};
let syncMacKeyboardForProfile: (profileId: string) => void = () => {};
let activityTracker: ActivityTrackerService | null = null;

const parentSessionTokens = new Map<string, number>();
const pinAttempts = createPinAttemptGuard();

function bindChildSession(profileId: string): void {
  if (!isChildId(sqlite, profileId) || profileId === sessionChildId) return;
  sessionChildId = profileId;
  economyChildId = profileId;
  rememberActiveChild(sqlite, profileId);
  deskFs.setActiveProfile(profileId);
  void deskFs.init();
  bindGrokbotProfile(profileId);
  syncMacKeyboardForProfile(profileId);
}

function issueParentToken(): string {
  const token = crypto.randomBytes(32).toString('hex');
  parentSessionTokens.set(token, Date.now() + 15 * 60_000);
  return token;
}

function parentTokenOk(token: unknown): boolean {
  if (typeof token !== 'string' || token.length < 16) return false;
  const exp = parentSessionTokens.get(token);
  if (!exp || exp < Date.now()) {
    parentSessionTokens.delete(token);
    return false;
  }
  return true;
}

function revokeParentTokens(): void {
  parentSessionTokens.clear();
}

function withEconomyChild<T>(profileId: string, fn: () => T): T {
  const prev = economyChildId;
  economyChildId = profileId;
  try {
    return fn();
  } finally {
    economyChildId = prev;
  }
}

type WsClientLike = {
  send: (payload: string) => void;
  readyState?: number;
  close?: (code?: number, reason?: string) => void;
};

const wsClients = new Set<WsClientLike>();
const adminWsClients = new Set<WsClientLike>();
const ADMIN_MIRRORED_WS_EVENTS = new Set<ShellWsEvent['type']>([
  'COINS_UPDATED',
  'GROKBOT_UPDATED',
  'OVERRIDES_UPDATED',
  'DEVICE_CONTROLS_UPDATED',
  'MAIL_UPDATED',
  'CHECKLIST_UPDATED',
  'TAILSCALE_UPDATED',
  'POLICIES_UPDATED',
  'CATALOG_UPDATED',
  'PLAY_FROZEN',
  'PLAY_RESUMED',
  'PROFILE_UPDATED',
  'WINDOWS_UPDATED',
  'GROKBOT_SESSION_UPDATED',
  'THERMAL_UPDATED',
  'CURRICULUM_UPDATED',
  'MCP_PROPOSAL_UPDATED',
  'WORKSHEET_UPDATED',
  'WORKSHEET_PROGRESS',
  'EDUCATION_CENTER_UPDATED',
  'CHILD_ACTIVITY_UPDATED',
  'PROFILE_DELETED',
  'STORE_UPDATED',
]);
const sinkholeLogs: Array<{ url: string; source: string; timestamp: string }> = [];
const recentMilestones = new Map<string, number>();
const MILESTONE_DEDUP_WINDOW_MS = 2000;

// Helper functions
function startOfTodayDate(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
}

function parseAppRow(row: typeof schema.apps.$inferSelect): AppManifest {
  let base: Partial<AppManifest> = {};
  try {
    base = JSON.parse(row.manifestJson) as Partial<AppManifest>;
  } catch {
    base = {};
  }
  return {
    slug: row.slug,
    title: row.title,
    subtitle: base.subtitle ?? '',
    runner: row.runner,
    economyTier: row.economyTier,
    iconUrl: base.iconUrl ?? '/assets/icon-launchpad.jpg',
    visible: row.visible,
    earnCoinsPer15Min: row.earnCoinsPer15Min,
    dailyEarnCap: row.dailyEarnCap,
    maxMilestoneCoinsPerHour: base.maxMilestoneCoinsPerHour ?? 45,
    unlockCostCoins: row.unlockCostCoins,
    sessionBlockMinutes: row.sessionBlockMinutes,
    ...(base.webapp ? { webapp: base.webapp } : {}),
    ...(base.retro ? { retro: base.retro } : {}),
    ...(base.flatpak ? { flatpak: base.flatpak } : {}),
    ...(base.subjects ? { subjects: base.subjects } : {}),
    ...(base.gradePacks ? { gradePacks: base.gradePacks } : {}),
    ...(base.packageSpec ? { packageSpec: base.packageSpec } : {}),
  };
}

function parseAttachments(jsonStr: string): MailAttachment[] {
  try {
    const parsed = JSON.parse(jsonStr);
    return Array.isArray(parsed) ? (parsed as MailAttachment[]) : [];
  } catch {
    return [];
  }
}

function getContactMap(): Map<string, MailContact> {
  const rows = db.select().from(schema.mailContacts).all();
  const map = new Map<string, MailContact>();
  for (const r of rows) {
    map.set(r.id, r);
    map.set(r.emailAddress.toLowerCase(), r);
  }
  return map;
}

function toSanitizedMailCard(
  row: typeof schema.mailMessages.$inferSelect,
  contactMap: Map<string, MailContact>
): SanitizedMailCard {
  const contact =
    (row.contactId ? contactMap.get(row.contactId) : undefined) ??
    contactMap.get(row.rawSenderAddress.toLowerCase());
  const fallbackName = row.contactId
    ? row.contactId.charAt(0).toUpperCase() + row.contactId.slice(1)
    : row.rawSenderAddress.split('@')[0] || 'Family';

  return {
    id: row.id,
    direction: row.direction,
    status: row.status as SanitizedMailCard['status'],
    contactId: row.contactId,
    senderName: contact?.displayName ?? fallbackName,
    avatarUrl: contact?.avatarUrl ?? '/assets/avatar-dad.jpg',
    subjectPlain: row.subjectPlain,
    bodySanitizedPlain: row.bodySanitizedPlain,
    attachments: parseAttachments(row.attachmentsJson),
    rewardCoins: row.rewardCoins,
    rewardClaimed: row.rewardClaimed,
    readByKid: row.readByKid,
    createdAt: row.createdAt.toISOString(),
  };
}

function toQuarantinedItem(row: typeof schema.mailMessages.$inferSelect): QuarantinedMailItem {
  return {
    id: row.id,
    direction: row.direction,
    status: row.status as QuarantinedMailItem['status'],
    contactId: row.contactId,
    rawSenderAddress: row.rawSenderAddress,
    subjectPlain: row.subjectPlain,
    bodySanitizedPlain: row.bodySanitizedPlain,
    attachments: parseAttachments(row.attachmentsJson),
    reason:
      row.quarantineReason ??
      (row.status === 'pending_parent_review'
        ? 'Held for parent review (rate limit or outbound policy)'
        : 'Held by CDR sender/authentication policy'),
    createdAt: row.createdAt.toISOString(),
    profileId: row.profileId,
    childName: getChild(sqlite, row.profileId)?.displayName,
  };
}

function unreadCountsByChild(): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const child of listChildren(sqlite)) counts[child.id] = 0;
  const rows = sqlite
    .prepare(
      `SELECT profile_id AS profileId, COUNT(*) AS n
       FROM mail_messages
       WHERE direction = 'inbound' AND status = 'delivered' AND read_by_kid = 0
       GROUP BY profile_id`
    )
    .all() as Array<{ profileId: string; n: number }>;
  for (const row of rows) counts[row.profileId] = Number(row.n);
  return counts;
}

function mailUpdateEvent(unreadCount = getUnreadMailCount(), profileId?: string) {
  return {
    type: 'MAIL_UPDATED' as const,
    unreadCount,
    unreadByChild: unreadCountsByChild(),
    ...(profileId ? { profileId } : {}),
  };
}

function gateShellApp(slug: string, writing: boolean): { ok: true } | { ok: false; status: number; error: string } {
  const time = kidScreenTime();
  const decision = childMayUseApp({
    allowed: appAllowed(sqlite, sessionChildId, slug),
    timeUp: time.timeUp,
    bedtimeActive: time.bedtimeActive,
    writing,
  });
  if (!decision.ok) return { ok: false, status: 403, error: decision.error };
  return { ok: true };
}

function getUnreadMailCount(profileId = sessionChildId): number {
  const row = db
    .select({ count: sql<number>`COUNT(*)` })
    .from(schema.mailMessages)
    .where(
      and(
        eq(schema.mailMessages.profileId, profileId),
        eq(schema.mailMessages.direction, 'inbound'),
        eq(schema.mailMessages.status, 'delivered'),
        eq(schema.mailMessages.readByKid, false)
      )
    )
    .get();
  return Number(row?.count ?? 0);
}

async function ingestInboundMime(rawMimeBuffer: Buffer) {
  const cdr = await sanitizeInboundMime(rawMimeBuffer, MAIL_MEDIA_DIR);
  const contact =
    db
      .select()
      .from(schema.mailContacts)
      .where(eq(schema.mailContacts.emailAddress, cdr.senderEmail))
      .get() ?? null;

  const decision = evaluateStage1Gate(contact, cdr.spfOrDkimPassed);
  const routed = resolveInboundChild(listChildren(sqlite), {
    recipients: cdr.recipients,
    headerChild: cdr.childHint,
  });
  let status = decision.status;
  let quarantineReason = decision.reason;
  let profileId = routed.ok ? routed.profileId : '';
  if (!routed.ok) {
    status = 'quarantined';
    quarantineReason = decision.reason ? `${decision.reason}. ${routed.reason}` : routed.reason;
    profileId = '';
  }
  const id = crypto.randomUUID();
  const createdAt = new Date();

  db.insert(schema.mailMessages)
    .values({
      id,
      direction: 'inbound',
      status,
      contactId: contact?.id ?? null,
      rawSenderAddress: cdr.senderEmail,
      subjectPlain: cdr.subjectPlain,
      bodySanitizedPlain: cdr.bodySanitizedPlain,
      attachmentsJson: JSON.stringify(cdr.attachments),
      rewardCoins: 0,
      rewardClaimed: false,
      quarantineReason,
      readByKid: false,
      createdAt,
      profileId,
    })
    .run();

  bridge.broadcastShellEvent(mailUpdateEvent(getUnreadMailCount(), profileId || undefined));

  const inserted = db.select().from(schema.mailMessages).where(eq(schema.mailMessages.id, id)).get()!;
  return {
    row: inserted,
    item: toQuarantinedItem(inserted),
    cdr,
    decision,
  };
}

const mailWorker = new MailWorker(async (rawMime) => {
  await ingestInboundMime(rawMime);
});
await mailWorker.start();

// ===========================================================================
// State Bridge shared by REST APIs & MCP Server
// ===========================================================================
const bridge: XploreOsStateBridge = {
  getPiggyBankBalance() {
    const row = db
      .select({
        total: sql<number>`${INITIAL_COIN_BALANCE} + COALESCE(SUM(${schema.coinLedger.delta}), 0)`,
      })
      .from(schema.coinLedger)
      .where(eq(schema.coinLedger.profileId, economyChildId))
      .get();
    return Number(row?.total ?? INITIAL_COIN_BALANCE);
  },

  getPiggyBankStatus(): PiggyBankStatus {
    const balance = this.getPiggyBankBalance();
    const today = startOfTodayDate();
    const earnedRow = db
      .select({
        earned: sql<number>`COALESCE(SUM(CASE WHEN ${schema.coinLedger.delta} > 0 THEN ${schema.coinLedger.delta} ELSE 0 END), 0)`,
      })
      .from(schema.coinLedger)
      .where(and(eq(schema.coinLedger.profileId, economyChildId), gte(schema.coinLedger.createdAt, today)))
      .get();
    const dailyEarned = Number(earnedRow?.earned ?? 0);
    const level = Math.max(1, Math.floor(Math.max(0, balance) / 50) + 1);
    const xpProgress = Math.min(100, Math.max(0, (Math.max(0, balance) % 50) * 2));

    return {
      balance,
      dailyEarned,
      level,
      xpProgress,
      frozenSession: economy.getFrozenSession(),
      unlockedSlugs: economy.getUnlockedSlugs(),
    };
  },

  getRecentLedger(limit = 30): CoinLedgerEntry[] {
    const rows = db
      .select()
      .from(schema.coinLedger)
      .where(eq(schema.coinLedger.profileId, economyChildId))
      .orderBy(desc(schema.coinLedger.id))
      .limit(limit)
      .all();
    return rows.map((r) => ({
      id: r.id,
      delta: r.delta,
      reasonType: r.reasonType,
      appSlug: r.appSlug ?? null,
      note: r.note ?? null,
      createdAt: r.createdAt.toISOString(),
    }));
  },

  addLedgerEntry(delta, reasonType, note, appSlug = null) {
    db.insert(schema.coinLedger)
      .values({
        delta,
        reasonType,
        appSlug,
        note,
        createdAt: new Date(),
        profileId: economyChildId,
      })
      .run();
    try {
      activityTracker?.recordEvent({
        childId: economyChildId,
        category: 'coins',
        action: delta >= 0 ? 'coins_earned' : 'coins_spent',
        title: note?.trim() || (delta >= 0 ? 'Earned Magic Coins' : 'Spent Magic Coins'),
        detail: `${delta >= 0 ? '+' : ''}${delta} coins (${reasonType})`,
        appSlug: appSlug ?? null,
        metadata: { delta, reasonType },
      });
    } catch {
      // Non-fatal
    }
    return this.getPiggyBankBalance();
  },

  listApps(): AppManifest[] {
    return db.select().from(schema.apps).all().map((row) => attachPackageSpec(parseAppRow(row)));
  },

  async upsertWebApp(input) {
    const mode =
      input.mode ??
      (input.entryUrl.startsWith('http://127.0.0.1') || input.entryUrl.startsWith('/apps/') || input.entryUrl.startsWith('/games/')
        ? 'local-bundle'
        : 'remote-allowlist');
    const baseManifest: AppManifest = {
      slug: input.slug,
      title: input.title,
      subtitle: input.subtitle ?? (mode === 'remote-allowlist' ? 'Allowlisted Web App' : 'Sideloaded HTML5 App'),
      runner: 'webapp',
      economyTier: input.economyTier,
      iconUrl: input.iconUrl ?? '/assets/icon-launchpad.jpg',
      visible: true,
      earnCoinsPer15Min: input.earnCoinsPer15Min ?? (input.economyTier === 'learn' ? 15 : 0),
      dailyEarnCap: input.dailyEarnCap ?? (input.economyTier === 'learn' ? 60 : 0),
      maxMilestoneCoinsPerHour: input.economyTier === 'learn' ? 45 : 0,
      unlockCostCoins: input.unlockCostCoins ?? (input.economyTier === 'play' ? 20 : 0),
      sessionBlockMinutes: input.sessionBlockMinutes ?? 15,
      webapp: {
        mode,
        entryUrl: input.entryUrl,
        allowedDomains: input.allowedDomains ?? [],
      },
    };
    const manifest: AppManifest = {
      ...baseManifest,
      packageSpec: synthesizeGamePackage(baseManifest, {
        ...(input.packageSpec ?? {}),
        ...(input.platform ? { platform: input.platform } : {}),
      }),
    };

    db.insert(schema.apps)
      .values({
        slug: manifest.slug,
        title: manifest.title,
        runner: manifest.runner,
        economyTier: manifest.economyTier,
        visible: manifest.visible,
        earnCoinsPer15Min: manifest.earnCoinsPer15Min,
        dailyEarnCap: manifest.dailyEarnCap,
        unlockCostCoins: manifest.unlockCostCoins,
        sessionBlockMinutes: manifest.sessionBlockMinutes,
        manifestJson: JSON.stringify(manifest),
      })
      .onConflictDoUpdate({
        target: schema.apps.slug,
        set: {
          title: manifest.title,
          runner: manifest.runner,
          economyTier: manifest.economyTier,
          visible: manifest.visible,
          earnCoinsPer15Min: manifest.earnCoinsPer15Min,
          dailyEarnCap: manifest.dailyEarnCap,
          unlockCostCoins: manifest.unlockCostCoins,
          sessionBlockMinutes: manifest.sessionBlockMinutes,
          manifestJson: JSON.stringify(manifest),
        },
      })
      .run();

    let policyPath: string | undefined;
    if (mode === 'remote-allowlist') {
      const policyRes = await regenerateChromiumPolicy(this.listApps());
      policyPath = policyRes.policyPath;
    }

    return { app: manifest, policyPath };
  },

  registerRetroGame(input) {
    const baseManifest: AppManifest = {
      slug: input.slug,
      title: input.title,
      subtitle: input.subtitle ?? `Classic ${input.engine} Edition`,
      runner: 'retro',
      economyTier: input.economyTier,
      iconUrl: input.iconUrl ?? '/assets/icon-launchpad.jpg',
      visible: true,
      earnCoinsPer15Min: input.earnCoinsPer15Min ?? (input.economyTier === 'learn' ? 15 : 0),
      dailyEarnCap: input.economyTier === 'learn' ? 60 : 0,
      maxMilestoneCoinsPerHour: input.economyTier === 'learn' ? 45 : 0,
      unlockCostCoins: input.unlockCostCoins ?? (input.economyTier === 'play' ? 20 : 0),
      sessionBlockMinutes: input.sessionBlockMinutes ?? 15,
      retro: {
        engine: input.engine,
        mediaPath: input.mediaPath,
        ...(input.launchExe ? { launchExe: input.launchExe } : {}),
      },
    };
    const manifest: AppManifest = {
      ...baseManifest,
      packageSpec: synthesizeGamePackage(baseManifest, {
        ...(input.packageSpec ?? {}),
        ...(input.platform ? { platform: input.platform } : {}),
      }),
    };

    db.insert(schema.apps)
      .values({
        slug: manifest.slug,
        title: manifest.title,
        runner: manifest.runner,
        economyTier: manifest.economyTier,
        visible: manifest.visible,
        earnCoinsPer15Min: manifest.earnCoinsPer15Min,
        dailyEarnCap: manifest.dailyEarnCap,
        unlockCostCoins: manifest.unlockCostCoins,
        sessionBlockMinutes: manifest.sessionBlockMinutes,
        manifestJson: JSON.stringify(manifest),
      })
      .onConflictDoUpdate({
        target: schema.apps.slug,
        set: {
          title: manifest.title,
          runner: manifest.runner,
          economyTier: manifest.economyTier,
          visible: manifest.visible,
          earnCoinsPer15Min: manifest.earnCoinsPer15Min,
          dailyEarnCap: manifest.dailyEarnCap,
          unlockCostCoins: manifest.unlockCostCoins,
          sessionBlockMinutes: manifest.sessionBlockMinutes,
          manifestJson: JSON.stringify(manifest),
        },
      })
      .run();

    return manifest;
  },

  async setAppVisibility(slug, visible) {
    const existing = db.select().from(schema.apps).where(eq(schema.apps.slug, slug)).get();
    if (!existing) return null;
    const updatedManifest = { ...parseAppRow(existing), visible };
    db.update(schema.apps)
      .set({ visible, manifestJson: JSON.stringify(updatedManifest) })
      .where(eq(schema.apps.slug, slug))
      .run();
    if (updatedManifest.runner === 'webapp' && updatedManifest.webapp?.mode === 'remote-allowlist') {
      await regenerateChromiumPolicy(this.listApps());
    }
    return updatedManifest;
  },

  async configureAppEconomy(input) {
    const existing = db.select().from(schema.apps).where(eq(schema.apps.slug, input.slug)).get();
    if (!existing) return null;
    const current = parseAppRow(existing);
    const updated: AppManifest = {
      ...current,
      economyTier: input.economyTier ?? current.economyTier,
      earnCoinsPer15Min: input.earnCoinsPer15Min ?? current.earnCoinsPer15Min,
      dailyEarnCap: input.dailyEarnCap ?? current.dailyEarnCap,
      unlockCostCoins: input.unlockCostCoins ?? current.unlockCostCoins,
      sessionBlockMinutes: input.sessionBlockMinutes ?? current.sessionBlockMinutes,
    };

    db.update(schema.apps)
      .set({
        economyTier: updated.economyTier,
        earnCoinsPer15Min: updated.earnCoinsPer15Min,
        dailyEarnCap: updated.dailyEarnCap,
        unlockCostCoins: updated.unlockCostCoins,
        sessionBlockMinutes: updated.sessionBlockMinutes,
        manifestJson: JSON.stringify(updated),
      })
      .where(eq(schema.apps.slug, input.slug))
      .run();

    return updated;
  },

  getPolicies(): SystemPolicies {
    const row = db.select().from(schema.systemPolicies).where(eq(schema.systemPolicies.id, 1)).get();
    if (!row) return { ...DEFAULT_SYSTEM_POLICIES };
    return SystemPoliciesSchema.parse({
      bedtimeStart: row.bedtimeStart,
      bedtimeEnd: row.bedtimeEnd,
      maxVolumePercent: row.maxVolumePercent,
      dailyScreenLimitMinutes: row.dailyScreenLimitMinutes,
      freeExploreMode: Boolean(row.freeExploreMode),
      bedtimeOverrideUntilMs: Number(row.bedtimeOverrideUntilMs ?? 0),
      dictationHotkey: row.dictationHotkey ?? 'right_cmd',
      dictationMode: row.dictationMode ?? 'both',
      macKeyboardMode: row.macKeyboardMode !== undefined ? Boolean(row.macKeyboardMode) : true,
    });
  },

  updatePolicies(patch): SystemPolicies {
    const merged = SystemPoliciesSchema.parse({
      ...this.getPolicies(),
      ...patch,
    });
    db.insert(schema.systemPolicies)
      .values({
        id: 1,
        ...merged,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: schema.systemPolicies.id,
        set: {
          ...merged,
          updatedAt: new Date(),
        },
      })
      .run();
    economy.setFreeExploreMode(merged.freeExploreMode);
    if (dictationService) {
      dictationService.setConfig({
        hotkey: merged.dictationHotkey,
        mode: merged.dictationMode,
      });
    }
    return merged;
  },

  setChildDailyLimit(profileId, minutes) {
    const id = profileId && isChildId(sqlite, profileId) ? profileId : sessionChildId;
    const updated = updateChild(sqlite, id, { dailyLimitMinutes: minutes });
    if (!updated.ok) return { ok: false as const, error: updated.error };
    if (id === sessionChildId) broadcastScreenTime(id);
    return {
      ok: true as const,
      childName: updated.child.displayName,
      minutes: updated.child.dailyLimitMinutes,
    };
  },

  listContacts(): MailContact[] {
    return db.select().from(schema.mailContacts).all();
  },

  upsertContact(input): MailContact {
    const cleanEmail = input.emailAddress.trim().toLowerCase();
    const id =
      input.id?.trim() ||
      input.displayName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') ||
      `contact-${crypto.randomBytes(3).toString('hex')}`;

    const existing = db.select().from(schema.mailContacts).where(eq(schema.mailContacts.id, id)).get();
    const contact: MailContact = {
      id,
      displayName: input.displayName.trim(),
      emailAddress: cleanEmail,
      avatarUrl: input.avatarUrl?.trim() || existing?.avatarUrl || '/assets/avatar-grandma.jpg',
      alwaysReviewInbound: input.alwaysReviewInbound ?? existing?.alwaysReviewInbound ?? false,
      alwaysReviewOutbound: input.alwaysReviewOutbound ?? existing?.alwaysReviewOutbound ?? false,
      maxOutboundPerHour: input.maxOutboundPerHour ?? existing?.maxOutboundPerHour ?? 3,
    };

    db.insert(schema.mailContacts)
      .values(contact)
      .onConflictDoUpdate({
        target: schema.mailContacts.id,
        set: {
          displayName: contact.displayName,
          emailAddress: contact.emailAddress,
          avatarUrl: contact.avatarUrl,
          alwaysReviewInbound: contact.alwaysReviewInbound,
          alwaysReviewOutbound: contact.alwaysReviewOutbound,
          maxOutboundPerHour: contact.maxOutboundPerHour,
        },
      })
      .run();

    return contact;
  },

  deleteContact(id: string): boolean {
    const res = db.delete(schema.mailContacts).where(eq(schema.mailContacts.id, id)).run();
    return res.changes > 0;
  },

  listQuarantineQueue(): QuarantinedMailItem[] {
    const rows = db
      .select()
      .from(schema.mailMessages)
      .where(inArray(schema.mailMessages.status, ['quarantined', 'pending_parent_review']))
      .orderBy(desc(schema.mailMessages.createdAt))
      .all();
    return rows.map(toQuarantinedItem);
  },

  async moderateQuarantinedMail(messageId, action, displayName, profileId) {
    const msg = db.select().from(schema.mailMessages).where(eq(schema.mailMessages.id, messageId)).get();
    if (!msg) {
      return { ok: false, status: 'not_found', message: `Message ${messageId} not found` };
    }

    if (action === 'block') {
      db.update(schema.mailMessages)
        .set({ status: 'blocked', quarantineReason: 'Blocked by parent' })
        .where(eq(schema.mailMessages.id, messageId))
        .run();
      this.broadcastShellEvent(mailUpdateEvent());
      return { ok: true, status: 'blocked' };
    }

    const children = listChildren(sqlite);
    const assigned =
      msg.profileId && isChildId(sqlite, msg.profileId)
        ? msg.profileId
        : profileId && isChildId(sqlite, profileId)
          ? profileId
          : children.length === 1
            ? children[0]!.id
            : null;
    if (!assigned) {
      return {
        ok: false,
        status: 'needs_child',
        message: 'Choose which explorer receives this postcard',
      };
    }

    let contactId = msg.contactId;

    if (action === 'approve_whitelist' && msg.direction === 'inbound') {
      const senderEmail = msg.rawSenderAddress.toLowerCase();
      const existingByEmail = db
        .select()
        .from(schema.mailContacts)
        .where(eq(schema.mailContacts.emailAddress, senderEmail))
        .get();
      if (existingByEmail) {
        contactId = existingByEmail.id;
      } else {
        const inferredName =
          displayName?.trim() ||
          senderEmail
            .split('@')[0]
            .replace(/[._-]+/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase());
        const created = this.upsertContact({
          displayName: inferredName || 'Family Friend',
          emailAddress: senderEmail,
          avatarUrl: '/assets/avatar-grandma.jpg',
        });
        contactId = created.id;
      }
    }

    const nextStatus = msg.direction === 'outbound' ? 'sent' : 'delivered';
    db.update(schema.mailMessages)
      .set({
        status: nextStatus,
        contactId,
        quarantineReason: null,
        profileId: assigned,
      })
      .where(eq(schema.mailMessages.id, messageId))
      .run();

    // If approving a held outbound message, dispatch via SMTP/mock mail worker
    if (msg.direction === 'outbound') {
      const contact = contactId
        ? db.select().from(schema.mailContacts).where(eq(schema.mailContacts.id, contactId)).get()
        : undefined;
      if (contact) {
        const attachments = parseAttachments(msg.attachmentsJson).map((att) => ({
          filename: att.filename,
          path: path.join(path.resolve(MAIL_MEDIA_DIR), path.basename(att.filename)),
        }));
        void mailWorker.sendOutboundMail({
          toEmail: contact.emailAddress,
          subject: msg.subjectPlain,
          text: msg.bodySanitizedPlain,
          attachmentPaths: attachments,
        });
      }
    }

    this.broadcastShellEvent(mailUpdateEvent(getUnreadMailCount(assigned), assigned));
    return { ok: true, status: nextStatus };
  },

  deliverParentPostcard(fromName, subject, body, rewardCoins, profileId) {
    const cleanPersona = fromName.trim() || 'Dad';
    const matchingContact = db
      .select()
      .from(schema.mailContacts)
      .all()
      .find(
        (c) =>
          c.id.toLowerCase() === cleanPersona.toLowerCase() ||
          c.displayName.toLowerCase() === cleanPersona.toLowerCase()
      );
    const targetId = profileId && isChildId(sqlite, profileId) ? profileId : economyChildId;
    const id = crypto.randomUUID();
    db.insert(schema.mailMessages)
      .values({
        id,
        direction: 'inbound',
        status: 'delivered',
        contactId: matchingContact?.id ?? cleanPersona.toLowerCase(),
        rawSenderAddress: matchingContact?.emailAddress ?? `${cleanPersona.toLowerCase()}@xploreos.local`,
        subjectPlain: sanitizePlainTextBody(subject).slice(0, 120) || 'Parent Postcard',
        bodySanitizedPlain: sanitizePlainTextBody(body),
        attachmentsJson: '[]',
        rewardCoins: Math.max(0, Math.floor(rewardCoins)),
        rewardClaimed: false,
        quarantineReason: null,
        readByKid: false,
        createdAt: new Date(),
        profileId: targetId,
      })
      .run();
    return { id, unreadCount: getUnreadMailCount(targetId), profileId: targetId };
  },

  deliverWritingPrompt(title, prompt, rewardCoins, fromPersonaName = 'Mom', profileId) {
    const body = `Story Writer Challenge: ${prompt}\n\nOpen Story Writer, write at least two sentences, and press Cmd+S to save your story!`;
    return this.deliverParentPostcard(fromPersonaName, title, body, rewardCoins, profileId);
  },

  getDeviceStatus(): DeviceStatusSnapshot {
    const workerStatus = mailWorker.getStatus();
    return {
      online: true,
      hostname: os.hostname(),
      platform: process.platform,
      arch: process.arch,
      uptimeSeconds: Math.floor(process.uptime()),
      memoryRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
      agentVersion: '0.2.0',
      kidPort: KID_PORT,
      adminPort: ADMIN_PORT,
      mcpEndpoint: '/mcp',
      mailMode: workerStatus.mode,
      mailConnected: workerStatus.connected,
      connectedShellClients: wsClients.size,
      policies: this.getPolicies(),
      deviceControls: (() => {
        systemControls.refreshPowerState();
        return systemControls.getState();
      })(),
    };
  },

  async getTelemetrySummary(): Promise<TelemetrySummarySnapshot> {
    const allApps = this.listApps();
    const contacts = this.listContacts();
    const quarantine = this.listQuarantineQueue();
    const today = startOfTodayDate();

    const ledgerToday = db
      .select()
      .from(schema.coinLedger)
      .where(and(eq(schema.coinLedger.profileId, economyChildId), gte(schema.coinLedger.createdAt, today)))
      .all();

    let dailyEarnedCoins = 0;
    let dailySpentCoins = 0;
    let storiesSavedToday = 0;
    for (const entry of ledgerToday) {
      if (entry.delta > 0) dailyEarnedCoins += entry.delta;
      if (entry.delta < 0) dailySpentCoins += Math.abs(entry.delta);
      if (entry.reasonType === 'STORY_AUTHOR_BONUS') storiesSavedToday += 1;
    }

    const deliveredCountRow = db
      .select({ count: sql<number>`COUNT(*)` })
      .from(schema.mailMessages)
      .where(inArray(schema.mailMessages.status, ['delivered', 'sent']))
      .get();

    const deskFiles = await deskFs.listFiles();
    const totalDeskStories = deskFiles.filter((f) => f.extension === '.DOC' && f.folder !== 'Trash').length;
    const totalDeskArt = deskFiles.filter((f) => f.extension === '.PNG' && f.folder !== 'Trash').length;

    const recentSessions = db
      .select()
      .from(schema.activitySessions)
      .orderBy(desc(schema.activitySessions.id))
      .limit(15)
      .all()
      .map((s) => ({
        id: s.id,
        appSlug: s.appSlug,
        economyTier: s.economyTier,
        startedAt: s.startedAt.toISOString(),
        endedAt: s.endedAt ? s.endedAt.toISOString() : null,
        activeMinutes: s.activeMinutes,
        coinsDelta: s.coinsDelta,
        status: s.status,
      }));

    return {
      totalApps: allApps.length,
      visibleApps: allApps.filter((a) => a.visible).length,
      totalContacts: contacts.length,
      quarantinedCount: quarantine.filter((q) => q.status === 'quarantined').length,
      pendingReviewCount: quarantine.filter((q) => q.status === 'pending_parent_review').length,
      totalDeliveredMail: Number(deliveredCountRow?.count ?? 0),
      unreadMailCount: getUnreadMailCount(),
      dailyEarnedCoins,
      dailySpentCoins,
      storiesSavedToday,
      totalDeskStories,
      totalDeskArt,
      sinkholeBlockedCount: sinkholeLogs.length,
      recentSessions,
    };
  },

  async runSystemControl(action) {
    switch (action) {
      case 'status':
        return { deviceStatus: this.getDeviceStatus() };
      case 'sync_chromium_policy': {
        const res = await regenerateChromiumPolicy(this.listApps());
        return { chromiumPolicy: res };
      }
      case 'prune_backups': {
        const pruned = await deskFs.pruneExpiredBackups();
        return { prunedCount: pruned };
      }
      case 'reload_catalog': {
        this.broadcastShellEvent({ type: 'CATALOG_UPDATED' });
        return { appCount: this.listApps().length };
      }
      case 'lock_screen': {
        const frozen = economy.freezePlaySession('desktop', 'XploreOS Session');
        if (frozen) this.broadcastShellEvent({ type: 'PLAY_FROZEN', session: frozen });
        this.broadcastShellEvent({
          type: 'SCREEN_BANNER',
          message: 'Parent Lock enabled. Take a break!',
          speakTts: true,
        });
        return { locked: true };
      }
      case 'sleep': {
        this.broadcastShellEvent({
          type: 'SCREEN_BANNER',
          message: 'Goodnight! XploreOS is going to sleep.',
          speakTts: true,
        });
        if (process.platform === 'linux') {
          execFile('systemctl', ['suspend'], (err) => {
            if (err) console.warn('[xploreos-system] systemctl suspend failed:', err.message);
          });
          return { sleepRequested: true, platform: 'linux' };
        }
        return { sleepRequested: true, platform: process.platform, devNoOp: true };
      }
    }
  },

  getGrokbotConfig() {
    return grokbotBridge.getPublicConfig();
  },

  async updateGrokbotConfig(input) {
    return grokbotBridge.updateConfig(input);
  },

  getGrokbotTranscript(limit = 60) {
    return grokbotBridge.getMessages(limit);
  },

  async listGrokbotAgents(profileId?: string) {
    const focusId = profileId && isChildId(sqlite, profileId) ? profileId : sessionChildId;
    return grokbotBridge.listParentAgents(focusId);
  },

  async assignGrokbotBot(input) {
    if (input.profileId && !isChildId(sqlite, input.profileId)) {
      throw new Error('Child profile not found');
    }
    return grokbotBridge.assignBotToChild(input);
  },

  async createGrokbotBot(input) {
    if (input.assignToProfileId && !isChildId(sqlite, input.assignToProfileId)) {
      throw new Error('Child profile not found');
    }
    return grokbotBridge.createRemoteBot(input);
  },

  async listGrokbotSkills() {
    return grokbotBridge.listRemoteSkills();
  },

  getDeviceControls(): DeviceControlsState {
    return systemControls.getState();
  },

  async setDeviceControls(input) {
    const maxCap = this.getPolicies().maxVolumePercent;
    if (typeof input.volumePercent === 'number') {
      await systemControls.setVolume(input.volumePercent, maxCap);
    }
    if (typeof input.muted === 'boolean') {
      await systemControls.setMuted(input.muted, maxCap);
    }
    if (typeof input.brightnessPercent === 'number') {
      await systemControls.setBrightness(input.brightnessPercent);
    }
    if (typeof input.keyboardBacklightPercent === 'number') {
      await systemControls.setKeyboardBacklight(input.keyboardBacklightPercent);
    }
    if (typeof input.wifiEnabled === 'boolean') {
      await systemControls.toggleWifi(input.wifiEnabled);
    }
    const controls = systemControls.getState(maxCap);
    this.broadcastShellEvent({ type: 'DEVICE_CONTROLS_UPDATED', controls });
    return controls;
  },

  async enforceMaxVolume(maxVolumePercent: number) {
    return systemControls.enforceMaxVolume(maxVolumePercent);
  },

  broadcastShellEvent(event) {
    const payload = JSON.stringify(event);
    for (const client of wsClients) {
      try {
        client.send(payload);
      } catch {
        wsClients.delete(client);
      }
    }
    if (ADMIN_MIRRORED_WS_EVENTS.has(event.type)) {
      for (const client of adminWsClients) {
        try {
          client.send(payload);
        } catch {
          adminWsClients.delete(client);
        }
      }
    }
  },

  setFreeExploreMode(enabled: boolean) {
    const policies = this.updatePolicies({ freeExploreMode: enabled });
    recordSystemLog('overrides', 'info', `Free Explore Mode ${enabled ? 'ENABLED' : 'DISABLED'}`);
    this.broadcastShellEvent({ type: 'POLICIES_UPDATED', policies });
    this.broadcastShellEvent({
      type: 'OVERRIDES_UPDATED',
      freeExploreMode: policies.freeExploreMode,
      bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs,
      unlockedSlugs: economy.getUnlockedSlugs(),
    });
    broadcastScreenTime(sessionChildId);
    return { freeExploreMode: policies.freeExploreMode };
  },

  setBedtimeOverride(overrideMinutes: number) {
    const until = overrideMinutes > 0 ? Date.now() + Math.min(720, overrideMinutes) * 60_000 : 0;
    const policies = this.updatePolicies({ bedtimeOverrideUntilMs: until });
    recordSystemLog(
      'overrides',
      'info',
      until > 0 ? `Bedtime overridden for ${overrideMinutes}m` : 'Bedtime override cleared'
    );
    this.broadcastShellEvent({ type: 'POLICIES_UPDATED', policies });
    this.broadcastShellEvent({
      type: 'OVERRIDES_UPDATED',
      freeExploreMode: policies.freeExploreMode,
      bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs,
      unlockedSlugs: economy.getUnlockedSlugs(),
      dismissedTimeUp: until > 0,
    });
    broadcastScreenTime(sessionChildId);
    return { bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs };
  },

  unlockAppOverride(slug: string, durationMinutes = 60) {
    const allPlaySlugs = this.listApps()
      .filter((a) => a.economyTier === 'play')
      .map((a) => a.slug);
    if (slug === '*' || slug === 'all') {
      economy.unlockAllApps(allPlaySlugs, durationMinutes);
    } else {
      economy.unlockAppWithoutCharge(slug, durationMinutes);
    }
    const unlockedSlugs = economy.getUnlockedSlugs();
    recordSystemLog('overrides', 'info', `Unlocked app override: ${slug} (${durationMinutes}m)`);
    const policies = this.getPolicies();
    this.broadcastShellEvent({
      type: 'OVERRIDES_UPDATED',
      freeExploreMode: policies.freeExploreMode,
      bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs,
      unlockedSlugs,
    });
    this.broadcastShellEvent({ type: 'CATALOG_UPDATED', slug: slug === '*' ? undefined : slug });
    return { unlockedSlugs };
  },

  async clearAllLocks(profileId?: string) {
    const targetId = profileId && isChildId(sqlite, profileId) ? profileId : sessionChildId;
    let resumedSession = false;
    const frozen = economy.getFrozenSession();
    if (frozen) {
      const resumed = economy.resumePlaySession(30);
      swayIpc.markWindowFrozen(frozen.appSlug, false);
      this.broadcastShellEvent({ type: 'PLAY_RESUMED', session: resumed });
      resumedSession = true;
    } else {
      economy.clearFrozenSession();
      this.broadcastShellEvent({ type: 'PLAY_RESUMED', session: null });
    }
    const prevPolicies = this.getPolicies();
    const currentStatus = screenTime.status(
      targetId,
      prevPolicies.bedtimeStart,
      prevPolicies.bedtimeEnd,
      new Date(),
      { freeExploreMode: prevPolicies.freeExploreMode, bedtimeOverrideUntilMs: prevPolicies.bedtimeOverrideUntilMs }
    );
    let bedtimeUntil = prevPolicies.bedtimeOverrideUntilMs;
    if (currentStatus.bedtimeActive) {
      bedtimeUntil = Date.now() + 120 * 60_000;
    }
    const policies = this.updatePolicies({ bedtimeOverrideUntilMs: bedtimeUntil });
    let dismissedTimeUp = false;
    if (currentStatus.timeUp || currentStatus.remainingMinutes <= 5) {
      screenTime.grantOverride({
        profileId: targetId,
        minutes: 60,
        source: 'dashboard',
        bedtimeStart: policies.bedtimeStart,
        bedtimeEnd: policies.bedtimeEnd,
        overrides: { freeExploreMode: policies.freeExploreMode, bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs },
      });
      dismissedTimeUp = true;
    }
    pinAttempts.reset();
    let aiEnabled = true;
    if (!grokbotBridge.getPublicConfig().enabled) {
      await grokbotBridge.updateConfig({ enabled: true });
    }
    const allPlaySlugs = this.listApps()
      .filter((a) => a.economyTier === 'play')
      .map((a) => a.slug);
    const unlockedSlugs = economy.unlockAllApps(allPlaySlugs, 60);
    recordSystemLog('overrides', 'info', `Master Clear All Locks executed for ${targetId}`);
    this.broadcastShellEvent({ type: 'POLICIES_UPDATED', policies });
    this.broadcastShellEvent({
      type: 'OVERRIDES_UPDATED',
      freeExploreMode: policies.freeExploreMode,
      bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs,
      unlockedSlugs,
      dismissedTimeUp: true,
    });
    broadcastScreenTime(targetId);
    return {
      resumedSession,
      dismissedTimeUp,
      clearedPinLockout: true,
      aiEnabled,
      unlockedSlugs,
      bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs,
    };
  },

  async getTailscaleStatus() {
    const status = await tailscaleService.getStatus(deviceTls.sans ?? []);
    return status as unknown as Record<string, unknown>;
  },
};

const initialPolicies = bridge.getPolicies();
economy.setFreeExploreMode(initialPolicies.freeExploreMode);

const printerService = new PrinterService({
  recordLog: recordSystemLog,
});

activityTracker = new ActivityTrackerService({
  sqlite,
  broadcastShellEvent: (event) => bridge.broadcastShellEvent(event),
  getChildName: (childId) => getChild(sqlite, childId)?.displayName,
});

const emuBrowserService = new EmuBrowserService({
  dataDir: DATA_DIR,
  appsRoot: APPS_ROOT,
  kidPort: KID_PORT,
  listApps: () => bridge.listApps(),
  upsertWebApp: (input) => bridge.upsertWebApp(input),
  registerRetroGame: (input) => bridge.registerRetroGame(input),
  deleteAppRow: (slug) => {
    const res = db.delete(schema.apps).where(eq(schema.apps.slug, slug)).run();
    try {
      sqlite.prepare('DELETE FROM profile_app_allows WHERE app_slug = ?').run(slug);
    } catch {
      // Ignore if profile_app_allows table does not exist
    }
    return res.changes > 0;
  },
  broadcastCatalogUpdated: (slug) => {
    bridge.broadcastShellEvent({ type: 'CATALOG_UPDATED', ...(slug ? { slug } : {}) });
  },
  recordLog: recordSystemLog,
});

const tailscaleService = new TailscaleService({
  broadcastShellEvent: (event) => bridge.broadcastShellEvent(event),
  getCurrentCertSans: () => deviceTls.sans ?? [],
});

let dictationService: HandyDictationService | null = null;

swayIpc.startPolling((windows, activeWorkspace) => {
  bridge.broadcastShellEvent({
    type: 'WINDOWS_UPDATED',
    windows,
    activeWorkspace,
  });
});

deskFs.startTuxPaintWatcher((ev) => {
  if (ev) {
    recordSystemLog('tuxpaint', 'info', `Synced drawing ${ev.filename} into ${ev.profileId}/My Art`);
    try {
      activityTracker?.recordEvent({
        childId: ev.profileId,
        category: 'desk',
        action: 'saved_art',
        title: `Saved ${ev.filename}`,
        detail: 'My Art · Drawing',
        appSlug: 'tux-paint',
      });
    } catch {
      // Non-fatal
    }
  }
  bridge.broadcastShellEvent({ type: 'FILES_UPDATED', folder: 'My Art' });
});

const grokbotBridge = new GrokbotBridgeService({
  db,
  mediaDir: GROKBOT_MEDIA_DIR,
  getPolicies: () => bridge.getPolicies(),
  getPiggyBankBalance: () => bridge.getPiggyBankBalance(),
  addLedgerEntry: (delta, reasonType, note, appSlug = null) =>
    bridge.addLedgerEntry(delta, reasonType, note, appSlug),
  broadcastShellEvent: (event) => bridge.broadcastShellEvent(event),
  readKidArtFile: (artName) => deskFs.readFile('My Art', artName, undefined, sessionChildId),
  getChildFirstName: (profileId) => getChild(sqlite, profileId)?.displayName,
  getChildAssignment: (profileId) => {
    const child = getChild(sqlite, profileId);
    if (!child) return null;
    return {
      agentId: child.grokbotAgentId ?? null,
      displayName: child.grokbotDisplayName ?? null,
    };
  },
  setChildAssignment: (profileId, agentId, displayName) => {
    const res = setChildGrokbotAssignment(sqlite, profileId, agentId, displayName);
    if (res.ok) {
      bridge.broadcastShellEvent({
        type: 'PROFILE_UPDATED',
        profileId: res.child.id,
        theme: res.child.theme,
        visualTheme: res.child.visualTheme,
        macKeyboardMode: res.child.macKeyboardMode,
        displayName: res.child.displayName,
        avatarUrl: res.child.avatarUrl,
        grokbotAgentId: res.child.grokbotAgentId ?? null,
        grokbotDisplayName: res.child.grokbotDisplayName ?? null,
      });
    }
  },
});
await grokbotBridge.init();
bindGrokbotProfile = (profileId: string) => {
  const child = getChild(sqlite, profileId);
  grokbotBridge.setActiveProfile(profileId, child?.theme);
};
bindGrokbotProfile(sessionChildId);

const grokbotSession = new GrokbotSessionService({
  grokbotBridge,
  swayIpc,
  broadcastShellEvent: (event) => bridge.broadcastShellEvent(event),
  recordLog: recordSystemLog,
});

const parentTerminal = new ParentTerminalService({
  runnersDir: process.env.XPLOREOS_RUNNERS_DIR?.trim() || '/usr/local/libexec/xploreos',
  recordLog: recordSystemLog,
});

const worksheetService = new WorksheetStoreService({
  sqlite,
  worksheetsRootDir: path.resolve(WORKSHEETS_DIR),
  deskFs,
  broadcastShellEvent: (event) => bridge.broadcastShellEvent(event),
  getChildInfo: (childId) => {
    const child = getChild(sqlite, childId);
    return child ? { displayName: child.displayName, theme: child.theme } : null;
  },
  getChildGrades: (childId) => getGrades(sqlite, childId),
  isAiPaused: () => !grokbotBridge.getPublicConfig().enabled,
  payWorksheetCoins: (childId, coins, note) =>
    withEconomyChild(childId, () => {
      const balance = bridge.addLedgerEntry(coins, 'WORKSHEET_APPROVED', note, 'xplore-preview');
      bridge.broadcastShellEvent({
        type: 'COINS_UPDATED',
        balance,
        delta: coins,
        note,
        announceTts: true,
        profileId: childId,
      });
      return { awarded: coins, balance };
    }),
  runGrokbotJson: async (prompt) => {
    const res = await grokbotBridge.runStructuredParentPrompt({
      profileId: sessionChildId,
      prompt,
      timeoutMs: 65_000,
    });
    if (!res.ok) {
      console.warn(`[worksheet-grokbot] runStructuredParentPrompt failed (${res.engineUsed}, ${res.durationMs}ms): ${res.error ?? 'unknown'}`);
      return null;
    }
    return res.rawReply;
  },
});
void worksheetService.promoteQueuedForToday().catch(() => {});

const curriculumMcp: CurriculumMcpHost = new CurriculumMcpHost({
  sqlite,
  broadcastShellEvent: (event) => bridge.broadcastShellEvent(event),
  fixtureRoots: [AGENT_PKG_DIR, path.resolve(AGENT_PKG_DIR, '..', '..')],
  worksheetService,
  isLiveAiAvailable: () => {
    const cfg = grokbotBridge.getPublicConfig();
    return Boolean(cfg.enabled && cfg.mode === 'live' && cfg.connectionStatus === 'connected' && (cfg.cliAvailable || cfg.hasCredentials));
  },
  getActiveOsContext: (profileId) => {
    const child = getChild(sqlite, profileId);
    const focusedWin = swayIpc.getCachedWindows().find((w) => w.focused);
    return {
      childFirstName: child?.displayName,
      ageTheme: child?.theme ?? 'explorers',
      visualTheme: child?.visualTheme ?? DEFAULT_VISUAL_THEME,
      activeWindow: focusedWin?.title ?? null,
      activeAppSlug: focusedWin?.slug ?? null,
    };
  },
  getProfileDeskRoot: (profileId) => deskFs.getProfileDeskRoot(profileId),
  isLearningAppAllowed: (profileId, appId) => {
    const app = bridge.listApps().find((a) => a.slug === appId);
    return Boolean(app && app.economyTier !== 'play' && appAllowed(sqlite, profileId, appId));
  },
  enhanceSocraticHint: async ({ profileId, appSlug, toolName, baseHint, prompt, hintAttemptCount }) => {
    const cfg = grokbotBridge.getPublicConfig();
    if (!cfg.enabled || cfg.mode !== 'live') return null;
    const socraticPrompt = [
      `You are Compass, a calm Socratic thinking instrument inside "${appSlug}" (${toolName}).`,
      'Reply in 1-2 short, warm sentences. NEVER spoil or state the direct answer, NEVER promise or mint coins, NEVER emit URLs, and NEVER mention Mac/MacBook/macOS.',
      prompt ? `Child said: "${prompt.slice(0, 180)}"` : '',
      `Suggested hint direction: "${baseHint}"`,
    ]
      .filter(Boolean)
      .join(' ');
    const timer = new Promise<null>((resolve) => setTimeout(() => resolve(null), 14_000));
    const call = grokbotBridge
      .sendParentTestPrompt({ profileId, prompt: socraticPrompt, hintAttemptCount })
      .then((res) => (res.ok && res.reply ? res.reply : null))
      .catch(() => null);
    return Promise.race([call, timer]);
  },
  recordCompassAuditEntry: (profileId, text) => {
    db.insert(schema.grokbotMessages)
      .values({
        id: `mcp-audit-${crypto.randomUUID()}`,
        remoteEntryId: null,
        threadId: grokbotBridge.getActiveThreadId(profileId),
        role: 'bot',
        textSanitized: text.slice(0, 600),
        attachmentsJson: '[]',
        suggestedRepliesJson: '[]',
        status: 'complete',
        coinsAwarded: 0,
        createdAt: new Date(),
        profileId,
      })
      .run();
  },
  onKidTutorInvoked: (ev) => {
    activityTracker?.recordEvent({
      childId: ev.profileId,
      category: 'compass',
      action: ev.toolName,
      title: `Compass Tutor (${ev.toolName})`,
      detail: ev.summary.slice(0, 180),
      appSlug: ev.appSlug,
      metadata: { mode: ev.mode },
    });
  },
});

const compassSkillInjector = new GrokbotSkillInjector({
  sqlite,
  grokbotBridge,
  getKidTutorTools: () => KID_TUTOR_TOOLS,
  mcpServerUrl: `http://127.0.0.1:${KID_PORT}/api/kid/mcp`,
  recordLog: recordSystemLog,
  onConfigUpdated: () => {
    bridge.broadcastShellEvent({ type: 'GROKBOT_UPDATED', isThinking: false });
  },
});

grokbotBridge.setCompassDisplayAliasResolver(
  () => compassSkillInjector.getConfig().displayAlias || COMPASS_DEFAULT_ALIAS
);
grokbotBridge.setRuntimeEnvelopeBuilder((ctx) => {
  const child = getChild(sqlite, ctx.profileId);
  const focusedWin = swayIpc.getCachedWindows().find((w) => w.focused);
  const latestSnap = curriculumMcp.getLatestCanvasStateForProfile(ctx.profileId);
  return compassSkillInjector.buildRuntimeEnvelope({
    plane: 'mcp:kid_tutor',
    userText: ctx.userText,
    ageTheme: ctx.ageTheme,
    gradeBySubject: getGrades(sqlite, ctx.profileId),
    visualTheme: child?.visualTheme ?? DEFAULT_VISUAL_THEME,
    childFirstName: ctx.childFirstName,
    hintAttemptCount: ctx.hintAttemptCount,
    activeWindow: focusedWin?.title ?? latestSnap?.appTitle ?? null,
    canvasStateSnapshot: latestSnap,
    attachedArtLabel: ctx.attachedArtLabel,
  });
});

bridge.curriculum = {
  getPlan: (profileId?: string) => {
    const targetId = profileId && isChildId(sqlite, profileId) ? profileId : sessionChildId;
    return buildPlan(sqlite, targetId) as unknown as Record<string, unknown>;
  },
  propose: async ({ profileId, toolName, args }) => {
    const targetId = profileId && isChildId(sqlite, profileId) ? profileId : sessionChildId;
    return curriculumMcp.invokeParentStore({ profileId: targetId, toolName, args });
  },
};

const systemControls = new SystemControlsService({
  sqlite,
  adminPort: ADMIN_PORT,
  getMaxVolumePercent: () => bridge.getPolicies().maxVolumePercent,
});
await systemControls.init();
syncMacKeyboardForProfile = (profileId: string) => {
  const child = getChild(sqlite, profileId);
  const enabled = child?.macKeyboardMode ?? bridge.getPolicies().macKeyboardMode ?? true;
  void systemControls.applyMacKeyboardMode(enabled);
};
syncMacKeyboardForProfile(sessionChildId);

dictationService = new HandyDictationService({
  initialHotkey: initialPolicies.dictationHotkey,
  initialMode: initialPolicies.dictationMode,
  broadcastShellEvent: (event) => bridge.broadcastShellEvent(event),
  getTargetSurface: async () => {
    const ws = await swayIpc.getActiveWorkspace().catch(() => 1);
    return ws === 1 ? 'dom' : 'wayland';
  },
  getActiveVisualTheme: () => getChild(sqlite, sessionChildId)?.visualTheme ?? DEFAULT_VISUAL_THEME,
  assetsDirs: SHARED_ASSETS_DIRS.map((d) => path.resolve(d)),
  isAudioMuted: () => {
    const st = systemControls.getState();
    return Boolean(st.muted || st.volumePercent <= 0);
  },
});
void dictationService.start();

async function applyVolumeMutation(body: {
  volumePercent?: number;
  delta?: number;
  muted?: boolean;
  toggleMute?: boolean;
}): Promise<DeviceControlsState> {
  const maxCap = bridge.getPolicies().maxVolumePercent;
  if (typeof body.volumePercent === 'number' && Number.isFinite(body.volumePercent)) {
    await systemControls.setVolume(body.volumePercent, maxCap);
  } else if (typeof body.delta === 'number' && Number.isFinite(body.delta)) {
    await systemControls.adjustVolume(body.delta, maxCap);
  }
  if (typeof body.muted === 'boolean') {
    await systemControls.setMuted(body.muted, maxCap);
  } else if (body.toggleMute === true) {
    await systemControls.toggleMute(maxCap);
  }
  const controls = systemControls.getState(maxCap);
  bridge.broadcastShellEvent({ type: 'DEVICE_CONTROLS_UPDATED', controls, osd: 'volume' });
  return controls;
}

async function applyBrightnessMutation(body: {
  brightnessPercent?: number;
  delta?: number;
  keyboardBacklightPercent?: number;
  keyboardDelta?: number;
}): Promise<DeviceControlsState> {
  let displayChanged = false;
  let keyboardChanged = false;
  if (typeof body.brightnessPercent === 'number' && Number.isFinite(body.brightnessPercent)) {
    await systemControls.setBrightness(body.brightnessPercent);
    displayChanged = true;
  } else if (typeof body.delta === 'number' && Number.isFinite(body.delta)) {
    await systemControls.adjustBrightness(body.delta);
    displayChanged = true;
  }
  if (
    typeof body.keyboardBacklightPercent === 'number' &&
    Number.isFinite(body.keyboardBacklightPercent)
  ) {
    await systemControls.setKeyboardBacklight(body.keyboardBacklightPercent);
    keyboardChanged = true;
  } else if (typeof body.keyboardDelta === 'number' && Number.isFinite(body.keyboardDelta)) {
    await systemControls.adjustKeyboardBacklight(body.keyboardDelta);
    keyboardChanged = true;
  }
  const controls = systemControls.getState();
  const osd = displayChanged ? 'brightness' : keyboardChanged ? 'keyboard' : undefined;
  bridge.broadcastShellEvent({
    type: 'DEVICE_CONTROLS_UPDATED',
    controls,
    ...(osd ? { osd } : {}),
  });
  return controls;
}

// Live 2015 MacBook Pro Battery & MagSafe Charger Monitor (15s poll on Linux)
// Emits real-time HUD updates, kid-friendly low-battery warnings, and a 5% suspend safety net
let lowBattery20Warned = false;
let lowBattery10Warned = false;
let criticalSuspendScheduled = false;

const powerPollTimer = setInterval(() => {
  const { changed, acChanged } = systemControls.refreshPowerState();
  const controls = systemControls.getState();

  if (changed) {
    bridge.broadcastShellEvent({
      type: 'DEVICE_CONTROLS_UPDATED',
      controls,
      ...(acChanged ? { osd: 'power' as const } : {}),
    });
  }

  if (!controls.batteryPresent || controls.batteryPercent === null) return;

  if (controls.acConnected || controls.batteryStatus === 'charging' || controls.batteryStatus === 'full') {
    lowBattery20Warned = false;
    lowBattery10Warned = false;
    criticalSuspendScheduled = false;
    return;
  }

  if (controls.batteryPercent > 25) {
    lowBattery20Warned = false;
    lowBattery10Warned = false;
    criticalSuspendScheduled = false;
    return;
  }

  if (controls.batteryPercent <= 5 && !criticalSuspendScheduled) {
    criticalSuspendScheduled = true;
    bridge.broadcastShellEvent({
      type: 'SCREEN_BANNER',
      message: `Battery is critically low (${controls.batteryPercent}%)! Putting XploreOS to sleep safely.`,
      speakTts: true,
    });
    if (process.platform === 'linux') {
      setTimeout(() => {
        systemControls.refreshPowerState();
        const latest = systemControls.getState();
        if (!latest.acConnected && latest.batteryPercent !== null && latest.batteryPercent <= 5) {
          execFile('systemctl', ['suspend'], (err) => {
            if (err) console.warn('[xploreos-power] critical battery suspend failed:', err.message);
          });
        } else {
          criticalSuspendScheduled = false;
        }
      }, 4000).unref();
    }
  } else if (controls.batteryPercent <= 10 && !lowBattery10Warned) {
    lowBattery10Warned = true;
    lowBattery20Warned = true;
    bridge.broadcastShellEvent({
      type: 'SCREEN_BANNER',
      message: `Battery is very low (${controls.batteryPercent}%)! Please plug in your charger now.`,
      speakTts: true,
    });
  } else if (controls.batteryPercent <= 20 && !lowBattery20Warned) {
    lowBattery20Warned = true;
    bridge.broadcastShellEvent({
      type: 'SCREEN_BANNER',
      message: `Battery is getting low (${controls.batteryPercent}%)! Time to plug in the charger soon.`,
      speakTts: true,
    });
  }
}, 15_000);
powerPollTimer.unref();

// Periodic 60-second Earned Play tick (checks play session expiration & focused Sway app)
const tickTimer = setInterval(() => {
  const extWindows = swayIpc.getCachedWindows();
  const focusedWin = extWindows.find((w) => w.focused);
  const focusedManifest = focusedWin
    ? bridge.listApps().find((a) => a.slug === focusedWin.slug)
    : null;
  const focusedApp = focusedManifest
    ? {
        slug: focusedManifest.slug,
        economyTier: focusedManifest.economyTier,
        earnCoinsPer15Min: focusedManifest.earnCoinsPer15Min,
      }
    : null;

  economy.tickMinute(
    focusedApp,
    (delta, slug, note) => {
      const balance = bridge.addLedgerEntry(delta, 'LEARN_ACTIVE_TIME', note, slug);
      bridge.broadcastShellEvent({ type: 'COINS_UPDATED', balance, delta, note });
    },
    (frozenSession) => {
      swayIpc.markWindowFrozen(frozenSession.appSlug, true);
      void swayIpc.returnHome();
      recordSystemLog('economy', 'warn', `Frozen play session ${frozenSession.appSlug} (pid=${frozenSession.pid})`);
      bridge.broadcastShellEvent({ type: 'PLAY_FROZEN', session: frozenSession });
      economy.speakOfflineTts('Play time is paused safely in memory! Earn more coins to continue.');
    }
  );
}, 60_000);
tickTimer.unref();

// ===========================================================================
// Shared Static Helpers (MIME types, Mail Media, Multipart Parser)
// ===========================================================================
const MIME_BY_EXT: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.wasm': 'application/wasm',
  '.zip': 'application/zip',
  '.7z': 'application/x-7z-compressed',
  '.jsdos': 'application/octet-stream',
  '.gba': 'application/octet-stream',
  '.gb': 'application/octet-stream',
  '.gbc': 'application/octet-stream',
  '.smc': 'application/octet-stream',
  '.sfc': 'application/octet-stream',
  '.nes': 'application/octet-stream',
  '.n64': 'application/octet-stream',
  '.z64': 'application/octet-stream',
  '.v64': 'application/octet-stream',
  '.md': 'application/octet-stream',
  '.gen': 'application/octet-stream',
  '.chd': 'application/octet-stream',
  '.nds': 'application/octet-stream',
  '.bin': 'application/octet-stream',
  '.cue': 'text/plain; charset=utf-8',
  '.iso': 'application/octet-stream',
  '.gg': 'application/octet-stream',
  '.a26': 'application/octet-stream',
  '.vb': 'application/octet-stream',
  '.data': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8',
};

const ALLOWED_MAIL_MEDIA_EXTS = new Set(['.webp', '.ogg', '.png', '.jpg', '.jpeg', '.m4a', '.webm']);

async function serveMailMediaFile(filename: string): Promise<{ buffer: Buffer; contentType: string } | null> {
  if (!filename || filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
    return null;
  }
  const clean = path.basename(filename);
  const ext = path.extname(clean).toLowerCase();
  if (!ALLOWED_MAIL_MEDIA_EXTS.has(ext)) return null;
  const mediaDir = path.resolve(MAIL_MEDIA_DIR);
  const fullPath = path.resolve(mediaDir, clean);
  if (!fullPath.startsWith(mediaDir + path.sep)) return null;
  try {
    const buffer = await fs.readFile(fullPath);
    return { buffer, contentType: MIME_BY_EXT[ext] ?? 'application/octet-stream' };
  } catch {
    return null;
  }
}

const ALLOWED_GROKBOT_MEDIA_EXTS = new Set(['.webp', '.ogg']);

async function serveGrokbotMediaFile(
  filename: string
): Promise<{ buffer: Buffer; contentType: string } | null> {
  if (!filename || filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
    return null;
  }
  const clean = path.basename(filename);
  const ext = path.extname(clean).toLowerCase();
  if (!ALLOWED_GROKBOT_MEDIA_EXTS.has(ext)) return null;
  const mediaDir = path.resolve(GROKBOT_MEDIA_DIR);
  const fullPath = path.resolve(mediaDir, clean);
  if (!fullPath.startsWith(mediaDir + path.sep)) return null;
  try {
    const buffer = await fs.readFile(fullPath);
    return { buffer, contentType: MIME_BY_EXT[ext] ?? 'application/octet-stream' };
  } catch {
    return null;
  }
}

function parseMultipartFormData(
  bodyBuffer: Buffer,
  contentTypeHeader: string
): { fields: Record<string, string>; files: Array<{ fieldName: string; filename: string; data: Buffer }> } {
  const boundaryMatch = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentTypeHeader);
  if (!boundaryMatch) {
    throw new Error('Missing multipart/form-data boundary');
  }
  const boundary = boundaryMatch[1] ?? boundaryMatch[2];
  const delimiter = Buffer.from(`--${boundary}`);
  const headerSep = Buffer.from('\r\n\r\n');

  const fields: Record<string, string> = {};
  const files: Array<{ fieldName: string; filename: string; data: Buffer }> = [];

  let offset = bodyBuffer.indexOf(delimiter);
  while (offset !== -1) {
    const partStart = offset + delimiter.length;
    if (bodyBuffer.subarray(partStart, partStart + 2).toString('utf8') === '--') {
      break;
    }
    const nextOffset = bodyBuffer.indexOf(delimiter, partStart);
    if (nextOffset === -1) break;

    let partBodyStart = partStart;
    if (bodyBuffer[partBodyStart] === 13 && bodyBuffer[partBodyStart + 1] === 10) {
      partBodyStart += 2;
    }
    let partEnd = nextOffset;
    if (partEnd >= 2 && bodyBuffer[partEnd - 2] === 13 && bodyBuffer[partEnd - 1] === 10) {
      partEnd -= 2;
    }

    const partSlice = bodyBuffer.subarray(partBodyStart, partEnd);
    const sepIdx = partSlice.indexOf(headerSep);
    if (sepIdx !== -1) {
      const headersRaw = partSlice.subarray(0, sepIdx).toString('utf8');
      const data = partSlice.subarray(sepIdx + 4);
      const dispMatch = /Content-Disposition:\s*form-data;([^\r\n]+)/i.exec(headersRaw);
      if (dispMatch) {
        const nameMatch = /name="([^"]+)"/i.exec(dispMatch[1]);
        const fileMatch = /filename="([^"]*)"/i.exec(dispMatch[1]);
        const fieldName = nameMatch?.[1] ?? 'field';
        if (fileMatch) {
          files.push({ fieldName, filename: fileMatch[1], data });
        } else {
          fields[fieldName] = data.toString('utf8');
        }
      }
    }
    offset = nextOffset;
  }

  return { fields, files };
}

// ===========================================================================
// 1. KID LOOPBACK SERVER (127.0.0.1:4000)
// ===========================================================================
const kidServer = Fastify({ bodyLimit: 35 * 1024 * 1024 });
const kidCorsExtra = (process.env.XPLOREOS_KID_CORS_ORIGINS ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
await kidServer.register(cors, {
  origin: (origin, cb) => {
    cb(null, evaluateKidCors(origin, kidCorsExtra));
  },
});
await kidServer.register(websocket);

kidServer.addContentTypeParser(
  ['application/pdf', 'application/octet-stream', 'multipart/form-data'],
  { parseAs: 'buffer' },
  (_req, body, done) => {
    done(null, body);
  }
);

kidServer.addHook('onRequest', async (req) => {
  const header = req.headers['x-xplore-profile'];
  const profileId = Array.isArray(header) ? header[0] : header;
  if (profileId && isChildId(sqlite, profileId)) bindChildSession(profileId);
});

function isChecklistMutationPath(url: string, method: string): boolean {
  if (method !== 'POST' && method !== 'PUT' && method !== 'PATCH' && method !== 'DELETE') {
    return false;
  }
  const pathOnly = url.split('?')[0] ?? url;
  return (
    pathOnly.startsWith('/api/kid/checklist') ||
    pathOnly === '/api/kid/work' ||
    pathOnly.startsWith('/api/kid/parent/homeschool/') ||
    pathOnly.startsWith('/api/admin/checklist') ||
    pathOnly.startsWith('/api/admin/homeschool/')
  );
}

const checklistBroadcastHook = async (req: FastifyRequest, reply: FastifyReply) => {
  if (
    reply.statusCode >= 200 &&
    reply.statusCode < 300 &&
    isChecklistMutationPath(req.url, req.method)
  ) {
    const params = req.params as { profileId?: string } | undefined;
    const profileId =
      typeof params?.profileId === 'string' && params.profileId
        ? params.profileId
        : sessionChildId;
    bridge.broadcastShellEvent({ type: 'CHECKLIST_UPDATED', profileId });
  }
};

kidServer.addHook('onResponse', checklistBroadcastHook);

const registerKidWsClient = (socket: {
  send: (payload: string) => void;
  readyState?: number;
  on: (event: string, listener: () => void) => void;
}) => {
  wsClients.add(socket);
  socket.on('close', () => wsClients.delete(socket));
  socket.on('error', () => wsClients.delete(socket));
};

kidServer.get('/ws', { websocket: true }, registerKidWsClient);
kidServer.get('/ws/kid', { websocket: true }, registerKidWsClient);

function kidScreenTime(profileId = sessionChildId) {
  const policies = bridge.getPolicies();
  return screenTime.status(profileId, policies.bedtimeStart, policies.bedtimeEnd, new Date(), {
    freeExploreMode: policies.freeExploreMode,
    bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs,
  });
}

function broadcastScreenTime(profileId = sessionChildId): void {
  const status = kidScreenTime(profileId);
  bridge.broadcastShellEvent({
    type: 'SCREEN_TIME',
    profileId,
    timeUp: status.timeUp,
    bedtimeActive: status.bedtimeActive,
    remainingMinutes: status.remainingMinutes,
  });
}

kidServer.get('/api/kid/profiles', async () => {
  const profiles = listPickerProfiles(sqlite).map((profile) => {
    if (profile.kind !== 'child') return profile;
    const coins = withEconomyChild(profile.id, () => bridge.getPiggyBankBalance());
    let todayDone = 0;
    let todayTotal = 0;
    let guideId = 'tumble';
    try {
      const check = readTodayChecklistSummary(sqlite, profile.id);
      todayDone += check.done;
      todayTotal += check.total;
      guideId = check.guideId;
    } catch {
      // Ignore if checklist schema not yet populated
    }
    try {
      const curr = getToday(sqlite, profile.id);
      if (curr.weekNumber > 0 && Array.isArray(curr.assignments)) {
        todayTotal += curr.assignments.length;
        todayDone += curr.assignments.filter((a) => a.status === 'done' || a.status === 'approved').length;
      }
    } catch {
      // Ignore if curriculum not enrolled
    }
    return {
      ...profile,
      coins,
      todayDone,
      todayTotal,
      guideId,
    };
  });
  return {
    profiles,
    activeChildId: sessionChildId,
    mustChangePin: systemControls.mustChangePin(),
    unreadByChild: unreadCountsByChild(),
  };
});

kidServer.post<{ Body?: { profileId?: string } }>('/api/kid/session', async (req, reply) => {
  const profileId = String(req.body?.profileId ?? '');
  if (!isChildId(sqlite, profileId)) {
    return reply.code(404).send({ ok: false, error: 'Choose an explorer' });
  }
  bindChildSession(profileId);
  const profile = getChild(sqlite, profileId);
  if (profile) {
    void systemControls.applyMacKeyboardMode(profile.macKeyboardMode);
  }
  return { ok: true, profile, screenTime: kidScreenTime(profileId) };
});

kidServer.post<{ Body?: { visible?: boolean } }>('/api/kid/presence', async (req) => {
  const policies = bridge.getPolicies();
  const status = screenTime.ping(
    sessionChildId,
    req.body?.visible !== false,
    policies.bedtimeStart,
    policies.bedtimeEnd,
    new Date(),
    {
      freeExploreMode: policies.freeExploreMode,
      bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs,
    }
  );
  return { ok: true, screenTime: status };
});

kidServer.get('/api/kid/bootstrap', async () => {
  const piggyBank = bridge.getPiggyBankStatus();
  const child = getChild(sqlite, sessionChildId);
  const apps = bridge.listApps().filter((app) => app.visible && appAllowed(sqlite, sessionChildId, app.slug));
  const policies = bridge.getPolicies();
  const screenTimeStatus = kidScreenTime();
  const gameProgress: Record<string, ReturnType<typeof computeGameProgress>> = {};
  for (const app of apps) {
    gameProgress[app.slug] = computeGameProgress(sqlite, sessionChildId, app.slug);
  }
  return {
    balance: piggyBank.balance,
    piggyBank,
    apps,
    policies,
    frozenSession: piggyBank.frozenSession,
    unlockedSlugs: policies.freeExploreMode
      ? apps.filter((a) => a.economyTier === 'play').map((a) => a.slug)
      : piggyBank.unlockedSlugs,
    unreadMailCount: getUnreadMailCount(),
    grokbot: (() => {
      const summary = grokbotBridge.getBootstrapSummary();
      const aiCfg = compassSkillInjector.getConfig();
      return {
        ...summary,
        displayName:
          aiCfg.displayAlias ||
          (summary.displayName && summary.displayName !== 'Sparky'
            ? summary.displayName
            : COMPASS_DEFAULT_ALIAS),
      };
    })(),
    aiConfig: compassSkillInjector.getConfig(),
    deviceControls: (() => {
      systemControls.refreshPowerState();
      return systemControls.getState(policies.maxVolumePercent);
    })(),
    mustChangePin: systemControls.mustChangePin(),
    profile: child,
    visualTheme: child?.visualTheme ?? DEFAULT_VISUAL_THEME,
    macKeyboardMode: child?.macKeyboardMode ?? policies.macKeyboardMode ?? true,
    screenTime: screenTimeStatus,
    freeExploreMode: policies.freeExploreMode,
    bedtimeOverrideActive: policies.bedtimeOverrideUntilMs > Date.now(),
    externalWindows: swayIpc.getCachedWindows(),
    activeWorkspace: swayIpc.getCachedActiveWorkspace(),
    dictation: dictationService?.getState(),
    gameProgress,
    gamepads: gamepadService.getCachedState(),
  };
});

kidServer.get('/api/kid/gamepads', async (req) => {
  const q = (req.query ?? {}) as { force?: string };
  const gamepads = await gamepadService.refresh(q.force === '1' || q.force === 'true');
  return { ok: true, gamepads };
});

kidServer.post<{ Body?: { powered?: boolean } }>('/api/kid/gamepads/bluetooth', async (req) => {
  const gamepads = await gamepadService.setBluetoothPower(Boolean(req.body?.powered));
  return { ok: true, gamepads };
});

kidServer.post<{ Body?: { action?: 'start' | 'stop'; durationSec?: number } }>(
  '/api/kid/gamepads/scan',
  async (req) => {
    const gamepads =
      req.body?.action === 'stop'
        ? await gamepadService.stopScan()
        : await gamepadService.startScan(req.body?.durationSec ?? 18);
    return { ok: true, gamepads };
  }
);

kidServer.post<{ Body?: { mac?: string } }>('/api/kid/gamepads/pair', async (req, reply) => {
  const mac = String(req.body?.mac ?? '').trim();
  const res = await gamepadService.pairAndConnect(mac);
  if (!res.ok) return reply.code(400).send({ ok: false, error: res.error ?? 'Pairing failed', gamepads: res.state });
  return { ok: true, gamepads: res.state };
});

kidServer.post<{ Body?: { mac?: string } }>('/api/kid/gamepads/disconnect', async (req) => {
  const gamepads = await gamepadService.disconnect(String(req.body?.mac ?? ''));
  return { ok: true, gamepads };
});

kidServer.post<{ Body?: { mac?: string } }>('/api/kid/gamepads/forget', async (req) => {
  const gamepads = await gamepadService.forget(String(req.body?.mac ?? ''));
  return { ok: true, gamepads };
});

kidServer.get<{ Params: { slug: string } }>('/api/kid/games/:slug/package', async (req, reply) => {
  const slug = String(req.params.slug ?? '').trim();
  const app = bridge.listApps().find((a) => a.slug === slug);
  if (!app) {
    return reply.code(404).send({ ok: false, error: 'Game not found' });
  }
  const packageSpec = app.packageSpec ?? synthesizeGamePackage(app);
  let slots: Awaited<ReturnType<GameSaveSlotStore['listSlots']>> = [];
  try {
    slots = await gameSaveSlots.listSlots(sessionChildId, slug);
  } catch {
    slots = [];
  }
  const progress = computeGameProgress(sqlite, sessionChildId, slug);
  return { ok: true, app, packageSpec, slots, progress };
});

kidServer.get<{ Params: { slug: string } }>('/api/kid/games/:slug/slots', async (req, reply) => {
  try {
    const slots = await gameSaveSlots.listSlots(sessionChildId, req.params.slug);
    return { ok: true, slots };
  } catch (err) {
    return reply.code(400).send({ ok: false, error: err instanceof Error ? err.message : 'Invalid slug' });
  }
});

kidServer.post<{
  Params: { slug: string };
  Body?: {
    slotId?: string;
    label?: string;
    summary?: string;
    playMinutes?: number;
    tier?: 'core' | 'medium' | 'hard';
    thumbnailBase64?: string;
  };
}>('/api/kid/games/:slug/slots', async (req, reply) => {
  try {
    const slot = await gameSaveSlots.upsertSlot(sessionChildId, req.params.slug, req.body ?? {});
    const slots = await gameSaveSlots.listSlots(sessionChildId, req.params.slug);
    return { ok: true, slot, slots };
  } catch (err) {
    return reply.code(400).send({ ok: false, error: err instanceof Error ? err.message : 'Failed to save slot' });
  }
});

kidServer.delete<{ Params: { slug: string; slotId: string } }>(
  '/api/kid/games/:slug/slots/:slotId',
  async (req, reply) => {
    try {
      const deleted = await gameSaveSlots.deleteSlot(sessionChildId, req.params.slug, req.params.slotId);
      const slots = await gameSaveSlots.listSlots(sessionChildId, req.params.slug);
      return { ok: true, deleted, slots };
    } catch (err) {
      return reply.code(400).send({ ok: false, error: err instanceof Error ? err.message : 'Failed to delete slot' });
    }
  }
);

kidServer.get<{ Params: { slug: string; slotId: string } }>(
  '/api/kid/games/:slug/slots/:slotId/thumb',
  async (req, reply) => {
    try {
      const thumbPath = await gameSaveSlots.resolveThumbnailPath(
        sessionChildId,
        req.params.slug,
        req.params.slotId
      );
      if (!thumbPath) {
        return reply.code(404).send({ ok: false, error: 'Thumbnail not found' });
      }
      const data = await fs.readFile(thumbPath);
      reply.header('Content-Type', 'image/webp');
      reply.header('Cache-Control', 'no-cache');
      return reply.send(data);
    } catch {
      return reply.code(400).send({ ok: false, error: 'Invalid slot thumbnail request' });
    }
  }
);

function readParentToken(req: FastifyRequest, allowQueryToken = false): string {
  const header = req.headers['x-parent-token'];
  const fromHeader = Array.isArray(header) ? header[0] : header;
  if (typeof fromHeader === 'string' && fromHeader) return fromHeader;
  const body = req.body as { token?: string } | undefined;
  if (typeof body?.token === 'string' && body.token) return body.token;
  if (allowQueryToken) {
    const query = req.query as { token?: string } | undefined;
    if (typeof query?.token === 'string' && query.token) return query.token;
  }
  return '';
}

function requireParent(req: FastifyRequest, reply: FastifyReply, allowQueryToken = false): boolean {
  if (systemControls.mustChangePin()) {
    reply.code(409).send({ ok: false, mustChangePin: true, error: 'Choose a new Parent PIN before continuing' });
    return false;
  }
  if (!parentTokenOk(readParentToken(req, allowQueryToken))) {
    reply.code(401).send({ ok: false, error: 'Parent PIN required' });
    return false;
  }
  return true;
}

kidServer.post<{ Body?: { pin?: string; newPin?: string } }>('/api/kid/parent/unlock', async (req, reply) => {
  if (systemControls.mustChangePin()) {
    return reply.code(409).send({
      ok: false,
      mustChangePin: true,
      error: 'Choose a new Parent PIN before continuing',
    });
  }
  const gate = pinAttempts.check();
  if (!gate.ok) {
    return reply.code(429).send({ ok: false, error: 'Too many PIN tries. Wait a minute and try again.' });
  }
  if (!systemControls.verifyPin(req.body?.pin)) {
    pinAttempts.fail();
    return reply.code(403).send({ ok: false, error: 'Incorrect Parent PIN' });
  }
  pinAttempts.succeed();
  return { ok: true, token: issueParentToken(), mustChangePin: false };
});

kidServer.post<{ Body?: { newPin?: string } }>('/api/kid/parent/pin/first-run', async (req, reply) => {
  if (!systemControls.mustChangePin()) {
    return reply.code(400).send({ ok: false, error: 'Parent PIN is already set' });
  }
  const res = systemControls.setPin(req.body?.newPin);
  if (!res.ok) return reply.code(400).send({ ok: false, error: res.error ?? 'Invalid PIN' });
  revokeParentTokens();
  return { ok: true, token: issueParentToken(), mustChangePin: false };
});

kidServer.post('/api/kid/parent/lock', async (req) => {
  const token = readParentToken(req);
  if (token) parentSessionTokens.delete(token);
  return { ok: true };
});

kidServer.get('/api/kid/parent/overview', async (req, reply) => {
  if (!requireParent(req, reply)) return;
  const policies = bridge.getPolicies();
  const stOverrides = {
    freeExploreMode: policies.freeExploreMode,
    bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs,
  };
  const children = listChildren(sqlite).map((child) => ({
    ...child,
    screenTime: screenTime.status(child.id, policies.bedtimeStart, policies.bedtimeEnd, new Date(), stOverrides),
    balance: withEconomyChild(child.id, () => bridge.getPiggyBankBalance()),
  }));
  const [grokbotSessionStatus, systemTelemetry, tailscale] = await Promise.all([
    grokbotSession.getStatus(),
    collectSystemTelemetry(),
    tailscaleService.getStatus(deviceTls.sans ?? []),
  ]);
  const thermal = systemTelemetry.thermal ?? (await telemetryService.getThermalTelemetry());
  return {
    ok: true,
    children,
    apps: bridge.listApps(),
    quarantine: bridge.listQuarantineQueue(),
    policies,
    mustChangePin: false,
    tls: deviceTls,
    grokbotSession: grokbotSessionStatus,
    grokbot: grokbotBridge.getOverviewSummary(sessionChildId),
    aiConfig: compassSkillInjector.getConfig(),
    mcpAudit: curriculumMcp.listAuditLog(sessionChildId, 60),
    systemTelemetry,
    thermal,
    deviceControls: systemControls.getState(policies.maxVolumePercent),
    tailscale,
    frozenSession: economy.getFrozenSession(),
    overrides: {
      freeExploreMode: policies.freeExploreMode,
      bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs,
      unlockedSlugs: economy.getUnlockedSlugs(),
      pinLockedOut: pinAttempts.isLocked(),
    },
  };
});

kidServer.post<{
  Body?: {
    token?: string;
    displayName?: string;
    avatarUrl?: string;
    theme?: string;
    visualTheme?: string;
    macKeyboardMode?: boolean;
    dailyLimitMinutes?: number;
  };
}>('/api/kid/parent/children', async (req, reply) => {
  if (!requireParent(req, reply)) return;
  const created = createChild(sqlite, req.body ?? {}, bridge.listApps().map((app) => app.slug));
  if (!created.ok) return reply.code(400).send(created);
  bindGrokbotProfile(created.child.id);
  grokbotBridge.setActiveProfile(sessionChildId);
  return { ok: true, child: created.child };
});

kidServer.patch<{
  Params: { id: string };
  Body?: {
    token?: string;
    displayName?: string;
    avatarUrl?: string;
    theme?: string;
    visualTheme?: string;
    macKeyboardMode?: boolean;
    dailyLimitMinutes?: number;
    grokbotAgentId?: string | null;
    grokbotDisplayName?: string | null;
  };
}>('/api/kid/parent/children/:id', async (req, reply) => {
  if (!requireParent(req, reply)) return;
  const updated = updateChild(sqlite, req.params.id, req.body ?? {});
  if (!updated.ok) return reply.code(400).send(updated);
  if (req.params.id === sessionChildId && typeof req.body?.macKeyboardMode === 'boolean') {
    const policies = bridge.updatePolicies({ macKeyboardMode: updated.child.macKeyboardMode });
    bridge.broadcastShellEvent({ type: 'POLICIES_UPDATED', policies });
    await systemControls.applyMacKeyboardMode(updated.child.macKeyboardMode, true);
  }
  bridge.broadcastShellEvent({
    type: 'PROFILE_UPDATED',
    profileId: req.params.id,
    theme: updated.child.theme,
    visualTheme: updated.child.visualTheme,
    macKeyboardMode: updated.child.macKeyboardMode,
    displayName: updated.child.displayName,
    avatarUrl: updated.child.avatarUrl,
    grokbotAgentId: updated.child.grokbotAgentId ?? null,
    grokbotDisplayName: updated.child.grokbotDisplayName ?? null,
  });
  return { ok: true, child: updated.child };
});

function performDeleteChild(id: string) {
  const deleted = deleteChild(sqlite, id);
  if (!deleted.ok) return deleted;
  if (sessionChildId === id) {
    bindChildSession(deleted.nextActiveChildId);
  }
  recordSystemLog('profiles', 'info', `Removed explorer account "${deleted.displayName}" (${id})`);
  bridge.broadcastShellEvent({
    type: 'PROFILE_DELETED',
    profileId: id,
    nextActiveChildId: deleted.nextActiveChildId,
  });
  return deleted;
}

kidServer.delete<{ Params: { id: string } }>('/api/kid/parent/children/:id', async (req, reply) => {
  if (!requireParent(req, reply)) return;
  const result = performDeleteChild(req.params.id);
  if (!result.ok) return reply.code(result.statusCode ?? 400).send(result);
  return result;
});

// ---------------- Kid & Parent Reward Store Routes ----------------
kidServer.get('/api/kid/store', async () => {
  const snapshot = rewardStore.getSnapshot({ profileId: sessionChildId, includeInactive: false });
  const balance = withEconomyChild(sessionChildId, () => bridge.getPiggyBankBalance());
  return { ok: true, ...snapshot, balance };
});

kidServer.post<{ Body?: { itemId?: string; note?: string } }>('/api/kid/store/redeem', async (req, reply) => {
  const itemId = typeof req.body?.itemId === 'string' ? req.body.itemId.trim() : '';
  if (!itemId) return reply.code(400).send({ ok: false, error: 'Choose a store reward first.' });
  const currentBalance = withEconomyChild(sessionChildId, () => bridge.getPiggyBankBalance());
  const result = rewardStore.redeemItem({
    profileId: sessionChildId,
    itemId,
    currentBalance,
    note: req.body?.note,
    deductCoins: (delta, reasonType, note) =>
      withEconomyChild(sessionChildId, () => bridge.addLedgerEntry(delta, reasonType, note)),
  });
  if (!result.ok) return reply.code(result.statusCode ?? 400).send(result);
  bridge.broadcastShellEvent({
    type: 'COINS_UPDATED',
    balance: result.balance,
    delta: -result.redemption.priceCoins,
    note: `Bought: ${result.redemption.itemTitle}`,
    profileId: sessionChildId,
  });
  bridge.broadcastShellEvent({
    type: 'STORE_UPDATED',
    profileId: sessionChildId,
    action: 'redeemed',
  });
  return { ok: true, redemption: result.redemption, balance: result.balance };
});

kidServer.get<{ Querystring: { profileId?: string } }>('/api/kid/parent/store', async (req, reply) => {
  if (!requireParent(req, reply)) return;
  const profileId =
    req.query?.profileId && isChildId(sqlite, req.query.profileId) ? req.query.profileId : undefined;
  return { ok: true, ...rewardStore.getSnapshot({ profileId, includeInactive: true }) };
});

kidServer.post<{
  Body?: {
    title?: string;
    description?: string;
    priceCoins?: number;
    category?: string;
    icon?: string;
    active?: boolean;
    repeatable?: boolean;
  };
}>('/api/kid/parent/store/items', async (req, reply) => {
  if (!requireParent(req, reply)) return;
  const created = rewardStore.createItem(req.body ?? {});
  if (!created.ok) return reply.code(400).send(created);
  bridge.broadcastShellEvent({ type: 'STORE_UPDATED', action: 'item_created' });
  return created;
});

kidServer.patch<{
  Params: { id: string };
  Body?: {
    title?: string;
    description?: string;
    priceCoins?: number;
    category?: string;
    icon?: string;
    active?: boolean;
    repeatable?: boolean;
  };
}>('/api/kid/parent/store/items/:id', async (req, reply) => {
  if (!requireParent(req, reply)) return;
  const updated = rewardStore.updateItem(req.params.id, req.body ?? {});
  if (!updated.ok) return reply.code(updated.statusCode ?? 400).send(updated);
  bridge.broadcastShellEvent({ type: 'STORE_UPDATED', action: 'item_updated' });
  return updated;
});

kidServer.delete<{ Params: { id: string } }>('/api/kid/parent/store/items/:id', async (req, reply) => {
  if (!requireParent(req, reply)) return;
  const deleted = rewardStore.deleteItem(req.params.id);
  if (!deleted.ok) return reply.code(deleted.statusCode ?? 400).send(deleted);
  bridge.broadcastShellEvent({ type: 'STORE_UPDATED', action: 'item_deleted' });
  return deleted;
});

kidServer.post<{
  Params: { id: string };
  Body?: { action?: 'fulfill' | 'refund' };
}>('/api/kid/parent/store/redemptions/:id', async (req, reply) => {
  if (!requireParent(req, reply)) return;
  const action = req.body?.action;
  if (action !== 'fulfill' && action !== 'refund') {
    return reply.code(400).send({ ok: false, error: 'Action must be "fulfill" or "refund".' });
  }
  const resolved = rewardStore.resolveRedemption({
    id: req.params.id,
    action,
    creditCoins: (profileId, delta, reasonType, note) =>
      withEconomyChild(profileId, () => bridge.addLedgerEntry(delta, reasonType, note)),
  });
  if (!resolved.ok) return reply.code(resolved.statusCode ?? 400).send(resolved);
  if (action === 'refund' && typeof resolved.balance === 'number') {
    bridge.broadcastShellEvent({
      type: 'COINS_UPDATED',
      balance: resolved.balance,
      delta: resolved.redemption.priceCoins,
      note: `Refund: ${resolved.redemption.itemTitle}`,
      profileId: resolved.redemption.profileId,
    });
  }
  bridge.broadcastShellEvent({
    type: 'STORE_UPDATED',
    profileId: resolved.redemption.profileId,
    action: action === 'refund' ? 'refunded' : 'fulfilled',
  });
  return resolved;
});

kidServer.put<{ Params: { id: string }; Body?: { token?: string; slugs?: string[] } }>(
  '/api/kid/parent/children/:id/apps',
  async (req, reply) => {
    if (!requireParent(req, reply)) return;
    const updated = setAllowedApps(
      sqlite,
      req.params.id,
      Array.isArray(req.body?.slugs) ? req.body.slugs : [],
      bridge.listApps().map((app) => app.slug)
    );
    if (!updated.ok) return reply.code(400).send(updated);
    bridge.broadcastShellEvent({ type: 'CATALOG_UPDATED' });
    return { ok: true, child: updated.child };
  }
);

kidServer.post<{
  Params: { id: string };
  Body?: { token?: string; delta?: number; note?: string };
}>('/api/kid/parent/children/:id/coins', async (req, reply) => {
  if (!requireParent(req, reply)) return;
  if (!isChildId(sqlite, req.params.id)) return reply.code(404).send({ ok: false, error: 'Child profile not found' });
  const delta = Number(req.body?.delta);
  if (!Number.isInteger(delta) || delta === 0) {
    return reply.code(400).send({ ok: false, error: 'delta must be a non-zero integer' });
  }
  const note = req.body?.note?.trim() || (delta > 0 ? 'Parent Bonus' : 'Parent Adjustment');
  const balance = withEconomyChild(req.params.id, () =>
    bridge.addLedgerEntry(delta, delta > 0 ? 'PARENT_REWARD' : 'PARENT_DEDUCT', note)
  );
  if (req.params.id === sessionChildId) {
    bridge.broadcastShellEvent({ type: 'COINS_UPDATED', balance, delta, note, profileId: req.params.id });
  }
  return { ok: true, balance, delta };
});

kidServer.post<{
  Params: { id: string };
  Body?: { token?: string; kind?: ScreenTimeGrantKind; source?: ScreenTimeGrantSource };
}>('/api/kid/parent/children/:id/extend', async (req, reply) => {
  if (!requireParent(req, reply)) return;
  const outcome = applyTimeGrant(req.params.id, req.body?.kind, req.body?.source ?? 'parent_mode');
  if (!outcome.ok) return reply.code(outcome.statusCode).send(outcome.body);
  return outcome.body;
});

kidServer.post<{
  Params: { id: string };
  Body?: { token?: string; action?: 'approve_once' | 'approve_whitelist' | 'block'; profileId?: string };
}>('/api/kid/parent/mail/:id', async (req, reply) => {
  if (!requireParent(req, reply)) return;
  const action = req.body?.action;
  if (action !== 'approve_once' && action !== 'approve_whitelist' && action !== 'block') {
    return reply.code(400).send({ ok: false, error: 'Unknown mail action' });
  }
  const result = await bridge.moderateQuarantinedMail(req.params.id, action, undefined, req.body?.profileId);
  if (!result.ok) return reply.code(result.status === 'needs_child' ? 400 : 404).send(result);
  return { ...result, quarantine: bridge.listQuarantineQueue() };
});

function applyTimeGrant(
  profileId: string,
  kind: ScreenTimeGrantKind | undefined,
  source: ScreenTimeGrantSource
): { ok: true; body: unknown } | { ok: false; statusCode: number; body: unknown } {
  if (!isChildId(sqlite, profileId)) {
    return { ok: false, statusCode: 404, body: { ok: false, error: 'Child profile not found' } };
  }
  if (kind !== 'plus_15' && kind !== 'plus_30' && kind !== 'plus_60' && kind !== 'until_bedtime') {
    return { ok: false, statusCode: 400, body: { ok: false, error: 'Choose +15, +30, +60, or until bedtime' } };
  }
  const policies = bridge.getPolicies();
  const result = screenTime.grant({
    profileId,
    kind,
    source,
    bedtimeStart: policies.bedtimeStart,
    bedtimeEnd: policies.bedtimeEnd,
    overrides: {
      freeExploreMode: policies.freeExploreMode,
      bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs,
    },
  });
  if (!result.ok) return { ok: false, statusCode: 400, body: result };
  if (profileId === sessionChildId) broadcastScreenTime(profileId);
  return { ok: true, body: { ok: true, clamped: result.clamped, screenTime: result.status } };
}

kidServer.get<{ Querystring: { refresh?: string } }>('/api/kid/controls', async (req) => {
  if (req.query?.refresh === '1' || req.query?.refresh === 'true') {
    return systemControls.refreshFromSystem(true);
  }
  systemControls.refreshPowerState();
  return systemControls.getState();
});

kidServer.post<{
  Body?: { volumePercent?: number; delta?: number; muted?: boolean; toggleMute?: boolean };
}>('/api/kid/controls/volume', async (req) => {
  const controls = await applyVolumeMutation(req.body ?? {});
  return { ok: true, controls };
});

kidServer.post<{
  Body?: {
    brightnessPercent?: number;
    delta?: number;
    keyboardBacklightPercent?: number;
    keyboardDelta?: number;
  };
}>('/api/kid/controls/brightness', async (req) => {
  const controls = await applyBrightnessMutation(req.body ?? {});
  return { ok: true, controls };
});

kidServer.post<{ Body?: { pin?: string } }>('/api/kid/controls/parent-unlock', async (req, reply) => {
  if (!systemControls.verifyPin(req.body?.pin)) {
    return reply.code(403).send({ ok: false, error: 'Incorrect Parent PIN' });
  }
  return { ok: true };
});

kidServer.post<{ Body?: { pin?: string } }>('/api/kid/controls/wifi/scan', async (req, reply) => {
  if (!systemControls.verifyPin(req.body?.pin)) {
    return reply.code(403).send({ ok: false, error: 'Incorrect Parent PIN' });
  }
  const networks = await systemControls.scanWifi();
  return { ok: true, networks, controls: systemControls.getState() };
});

kidServer.post<{ Body?: { pin?: string; ssid?: string; password?: string } }>(
  '/api/kid/controls/wifi/connect',
  async (req, reply) => {
    if (!systemControls.verifyPin(req.body?.pin)) {
      return reply.code(403).send({ ok: false, error: 'Incorrect Parent PIN' });
    }
    const ssid = String(req.body?.ssid ?? '').trim();
    if (!ssid) {
      return reply.code(400).send({ ok: false, error: 'Wi-Fi SSID is required' });
    }
    const result = await systemControls.connectWifi(ssid, req.body?.password);
    if (!result.ok) {
      return reply.code(400).send({
        ok: false,
        error: result.error ?? 'Unable to connect to Wi-Fi network',
        controls: result.controls,
      });
    }
    bridge.broadcastShellEvent({ type: 'DEVICE_CONTROLS_UPDATED', controls: result.controls });
    return { ok: true, controls: result.controls };
  }
);

kidServer.post<{ Body?: { pin?: string; enabled?: boolean } }>(
  '/api/kid/controls/wifi/toggle',
  async (req, reply) => {
    if (!systemControls.verifyPin(req.body?.pin)) {
      return reply.code(403).send({ ok: false, error: 'Incorrect Parent PIN' });
    }
    if (typeof req.body?.enabled !== 'boolean') {
      return reply.code(400).send({ ok: false, error: 'enabled boolean is required' });
    }
    const controls = await systemControls.toggleWifi(req.body.enabled);
    bridge.broadcastShellEvent({ type: 'DEVICE_CONTROLS_UPDATED', controls });
    return { ok: true, controls };
  }
);

kidServer.get<{ Querystring: { threadId?: string } }>('/api/kid/grokbot/state', async (req) => {
  const threadId = typeof req.query?.threadId === 'string' && req.query.threadId.trim() ? req.query.threadId.trim() : undefined;
  return grokbotBridge.getKidState(threadId);
});

kidServer.post<{ Body: { title?: string } }>('/api/kid/grokbot/threads', async (req, reply) => {
  try {
    economy.recordHidActivity();
    const res = grokbotBridge.createThread(typeof req.body?.title === 'string' ? req.body.title : undefined);
    return { ok: true, ...res };
  } catch (err) {
    return reply.code(400).send({
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to start a new chat right now',
    });
  }
});

kidServer.patch<{ Params: { id: string }; Body: { title?: string } }>(
  '/api/kid/grokbot/threads/:id',
  async (req, reply) => {
    try {
      const res = grokbotBridge.renameThread(req.params.id, String(req.body?.title ?? ''));
      return { ok: true, ...res };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to rename chat thread',
      });
    }
  }
);

kidServer.delete<{ Params: { id: string } }>('/api/kid/grokbot/threads/:id', async (req, reply) => {
  try {
    const res = grokbotBridge.deleteThread(req.params.id);
    return { ok: true, ...res };
  } catch (err) {
    return reply.code(400).send({
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to delete chat thread',
    });
  }
});

kidServer.post<{ Body: { text?: string; artUrl?: string; artName?: string; threadId?: string; hintAttemptCount?: number } }>(
  '/api/kid/grokbot/send',
  async (req, reply) => {
    try {
      economy.recordHidActivity();
      // Strictly ignore any client-provided agentId; single-bot pinning is server-side only!
      const result = await grokbotBridge.sendKidMessage({
        text: typeof req.body?.text === 'string' ? req.body.text : '',
        artUrl: typeof req.body?.artUrl === 'string' ? req.body.artUrl : undefined,
        artName: typeof req.body?.artName === 'string' ? req.body.artName : undefined,
        threadId: typeof req.body?.threadId === 'string' ? req.body.threadId : undefined,
        hintAttemptCount:
          typeof req.body?.hintAttemptCount === 'number' && Number.isFinite(req.body.hintAttemptCount)
            ? req.body.hintAttemptCount
            : undefined,
      });
      try {
        const promptText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
        activityTracker?.recordEvent({
          childId: sessionChildId,
          category: 'compass',
          action: 'compass_chat',
          title: 'Asked Compass',
          detail: promptText ? promptText.slice(0, 180) : 'Shared artwork with Compass',
          appSlug: 'ask-compass',
          metadata: { hasArt: Boolean(req.body?.artName || req.body?.artUrl) },
        });
      } catch {
        // Non-fatal
      }
      return result;
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to send message right now',
        state: grokbotBridge.getKidState(typeof req.body?.threadId === 'string' ? req.body.threadId : undefined),
      });
    }
  }
);

kidServer.post('/api/kid/grokbot/interrupt', async () => {
  const res = await grokbotBridge.interruptRun();
  return { ok: true, ...res };
});

kidServer.get<{ Params: { filename: string } }>('/media/grokbot/:filename', async (req, reply) => {
  const file = await serveGrokbotMediaFile(req.params.filename);
  if (!file) return reply.code(404).send({ ok: false, error: 'Buddy media not found' });
  reply.header('Content-Type', file.contentType);
  return reply.send(file.buffer);
});

kidServer.post<{ Body: { slug: string; coins?: number; label?: string } }>(
  '/api/kid/milestone',
  async (req, reply) => {
    const slug = String(req.body?.slug ?? '').trim();
    if (!slug) {
      return reply.code(400).send({ ok: false, error: 'Missing app slug' });
    }
    if (!appAllowed(sqlite, sessionChildId, slug)) {
      return reply.code(403).send({ ok: false, error: 'This app is turned off for this explorer' });
    }
    economy.recordHidActivity();

    const label = req.body?.label?.trim() || 'Milestone Completed';
    const nowMs = Date.now();
    const dedupKey = `${slug}::${label.toLowerCase()}`;
    const lastMs = recentMilestones.get(dedupKey);
    if (lastMs !== undefined && nowMs - lastMs < MILESTONE_DEDUP_WINDOW_MS) {
      return {
        ok: true,
        balance: bridge.getPiggyBankBalance(),
        awarded: 0,
        deduplicated: true,
        rateLimited: false,
      };
    }
    recentMilestones.set(dedupKey, nowMs);
    for (const [k, ts] of recentMilestones.entries()) {
      if (nowMs - ts > 10_000) recentMilestones.delete(k);
    }

    const app = bridge.listApps().find((a) => a.slug === slug);
    const maxPerHour = app?.maxMilestoneCoinsPerHour ?? 45;
    const requested = Math.min(25, Math.max(1, Number(req.body?.coins ?? 15)));

    const oneHourAgo = new Date(nowMs - 60 * 60_000);
    const recentRow = db
      .select({
        earned: sql<number>`COALESCE(SUM(${schema.coinLedger.delta}), 0)`,
      })
      .from(schema.coinLedger)
      .where(
        and(
          eq(schema.coinLedger.reasonType, 'LEARN_MILESTONE'),
          eq(schema.coinLedger.profileId, economyChildId),
          eq(schema.coinLedger.appSlug, slug),
          gte(schema.coinLedger.createdAt, oneHourAgo)
        )
      )
      .get();

    const earnedInHour = Number(recentRow?.earned ?? 0);
    const remainingBudget = Math.max(0, maxPerHour - earnedInHour);
    const actualDelta = Math.min(requested, remainingBudget);

    let balance = bridge.getPiggyBankBalance();

    if (actualDelta > 0) {
      balance = bridge.addLedgerEntry(actualDelta, 'LEARN_MILESTONE', `${slug}: ${label}`, slug);
      db.insert(schema.activitySessions)
        .values({
          appSlug: slug,
          economyTier: app?.economyTier ?? 'learn',
          startedAt: new Date(),
          endedAt: new Date(),
          activeMinutes: 5,
          coinsDelta: actualDelta,
          status: 'completed',
          profileId: sessionChildId,
        })
        .run();
      bridge.broadcastShellEvent({
        type: 'COINS_UPDATED',
        balance,
        delta: actualDelta,
        note: label,
      });
    }

    return {
      ok: true,
      balance,
      awarded: actualDelta,
      rateLimited: actualDelta === 0,
    };
  }
);

kidServer.post<{ Body: { slug: string } }>('/api/kid/play/unlock', async (req, reply) => {
  const slug = String(req.body?.slug ?? '').trim();
  if (!slug) {
    return reply.code(400).send({ ok: false, error: 'Missing slug' });
  }
  const app = bridge.listApps().find((a) => a.slug === slug);
  if (!app) {
    return reply.code(404).send({ ok: false, error: `App "${slug}" not found` });
  }
  if (!appAllowed(sqlite, sessionChildId, slug)) {
    return reply.code(403).send({ ok: false, error: 'This app is turned off for this explorer' });
  }

  const policies = bridge.getPolicies();
  const unlocked = economy.getUnlockedSlugs();
  if (policies.freeExploreMode || unlocked.includes(slug)) {
    const pid = swayIpc.getTrackedPid(slug) ?? 0;
    const session =
      economy.getActivePlaySession() ??
      economy.startPlaySession(app.slug, app.title, 0, Math.max(60, app.sessionBlockMinutes || 15), pid);
    return {
      ok: true,
      alreadyUnlocked: true,
      freeExploreBypass: policies.freeExploreMode,
      balance: bridge.getPiggyBankBalance(),
      session,
      unlockedSlugs: policies.freeExploreMode
        ? bridge.listApps().filter((a) => a.economyTier === 'play').map((a) => a.slug)
        : unlocked,
    };
  }

  const cost = Math.max(0, app.unlockCostCoins || (app.economyTier === 'play' ? 20 : 0));
  const currentBalance = bridge.getPiggyBankBalance();
  if (currentBalance < cost) {
    return reply.code(400).send({
      ok: false,
      error: `Need ${cost - currentBalance} more Magic Coins to unlock ${app.title}`,
      needed: cost - currentBalance,
      balance: currentBalance,
    });
  }

  const balance =
    cost > 0
      ? bridge.addLedgerEntry(-cost, 'PLAY_UNLOCK', `Unlocked ${app.title}`, slug)
      : currentBalance;

  const session = economy.startPlaySession(
    app.slug,
    app.title,
    cost,
    app.sessionBlockMinutes || 15,
    0
  );

  db.insert(schema.activitySessions)
    .values({
      appSlug: app.slug,
      economyTier: app.economyTier,
      startedAt: new Date(),
      activeMinutes: app.sessionBlockMinutes || 15,
      profileId: sessionChildId,
      coinsDelta: -cost,
      status: 'active',
    })
    .run();

  if (cost > 0) {
    bridge.broadcastShellEvent({
      type: 'COINS_UPDATED',
      balance,
      delta: -cost,
      note: `Unlocked ${app.title}`,
    });
  }

  try {
    activityTracker?.recordEvent({
      childId: sessionChildId,
      category: 'game',
      action: 'unlocked_game',
      title: `Unlocked ${app.title}`,
      detail: cost > 0 ? `Spent ${cost} coins (${app.sessionBlockMinutes || 15}m)` : 'Unlocked for play',
      appSlug: app.slug,
      metadata: { cost, sessionBlockMinutes: app.sessionBlockMinutes || 15 },
    });
  } catch {
    // Non-fatal
  }

  return {
    ok: true,
    balance,
    session,
    unlockedSlugs: economy.getUnlockedSlugs(),
  };
});

kidServer.post<{ Body?: { cost?: number; minutes?: number } }>('/api/kid/play/spend-extend', async (req, reply) => {
  const policies = bridge.getPolicies();
  const stOverrides = {
    freeExploreMode: policies.freeExploreMode,
    bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs,
  };
  const currentSt = screenTime.status(
    sessionChildId,
    policies.bedtimeStart,
    policies.bedtimeEnd,
    new Date(),
    stOverrides
  );
  if (currentSt.bedtimeActive) {
    return reply.code(400).send({
      ok: false,
      error: `Bedtime quiet hours run until ${currentSt.bedtimeEnd}. Ask a grown-up for PIN override.`,
    });
  }

  const frozen = economy.getFrozenSession();
  const cost = Math.max(5, Math.min(200, Math.round(Number(req.body?.cost ?? frozen?.unlockCostCoins ?? 20))));
  const bonusMinutes = Math.max(5, Math.min(60, Math.round(Number(req.body?.minutes ?? 15))));
  const currentBalance = bridge.getPiggyBankBalance();

  if (currentBalance < cost) {
    return reply.code(400).send({
      ok: false,
      error: `Need ${cost - currentBalance} more Magic Coins (${currentBalance}/${cost}).`,
      needed: cost - currentBalance,
      balance: currentBalance,
    });
  }

  const note = frozen ? `Extended ${frozen.appTitle} (+${bonusMinutes}m)` : `Earned +${bonusMinutes}m Screen Time`;
  const balance = bridge.addLedgerEntry(-cost, 'PLAY_UNLOCK', note, frozen?.appSlug ?? undefined);
  bridge.broadcastShellEvent({
    type: 'COINS_UPDATED',
    balance,
    delta: -cost,
    note,
    profileId: sessionChildId,
  });

  let resumedSession: ActivePlaySession | null = null;
  if (frozen) {
    resumedSession = economy.resumePlaySession(bonusMinutes);
    swayIpc.markWindowFrozen(frozen.appSlug, false);
    bridge.broadcastShellEvent({ type: 'PLAY_RESUMED', session: resumedSession });
    const extWin = swayIpc.getCachedWindows().find((w) => w.slug === frozen.appSlug);
    if (extWin) {
      void swayIpc.focusWindow({ id: extWin.id, workspace: extWin.workspace });
    }
  }

  let nextScreenTime = currentSt;
  if (currentSt.timeUp || currentSt.remainingMinutes < bonusMinutes) {
    const grant = screenTime.grant({
      profileId: sessionChildId,
      kind: 'plus_15',
      source: 'shell_override',
      bedtimeStart: policies.bedtimeStart,
      bedtimeEnd: policies.bedtimeEnd,
      overrides: stOverrides,
    });
    if (grant.ok) {
      nextScreenTime = grant.status;
      broadcastScreenTime(sessionChildId);
    }
  }

  return {
    ok: true,
    balance,
    session: resumedSession,
    screenTime: nextScreenTime,
    unlockedSlugs: economy.getUnlockedSlugs(),
  };
});

kidServer.post<{ Body?: { slug?: string; title?: string } }>(
  '/api/kid/play/freeze-test',
  async (req) => {
    const slug = req.body?.slug ?? 'pie-patrol';
    const title = req.body?.title ?? 'PIE PATROL';
    const session = economy.freezePlaySession(slug, title);
    if (session) {
      bridge.broadcastShellEvent({ type: 'PLAY_FROZEN', session });
    }
    return { ok: true, session };
  }
);

kidServer.post<{ Body: { folder?: WritableDeskFolder; filename: string; content: string } }>(
  '/api/kid/story/save',
  async (req, reply) => {
    const gate = gateShellApp('story-writer', true);
    if (!gate.ok) return reply.code(gate.status).send({ ok: false, error: gate.error });
    try {
      const folder: WritableDeskFolder =
        req.body?.folder === 'School' || req.body?.folder === 'My Art'
          ? req.body.folder
          : 'My Stories';
      const filename = String(req.body?.filename ?? 'MY_STORY.DOC');
      const content = String(req.body?.content ?? '');

      const savedName = await deskFs.saveStoryDoc(folder, filename, content);
      const evalResult = economy.evaluateStoryForAuthorBonus(content);
      let balance = bridge.getPiggyBankBalance();

      if (evalResult.qualified) {
        balance = bridge.addLedgerEntry(10, 'STORY_AUTHOR_BONUS', `Wrote ${savedName}`, 'story-writer');
        bridge.broadcastShellEvent({
          type: 'COINS_UPDATED',
          balance,
          delta: 10,
          note: `Story Author Bonus: ${savedName}`,
        });
      }

      bridge.broadcastShellEvent({ type: 'FILES_UPDATED', folder });
      deskCloudSync.scheduleSync(sessionChildId);
      try {
        activityTracker?.recordEvent({
          childId: sessionChildId,
          category: 'desk',
          action: 'saved_doc',
          title: `Saved ${savedName}`,
          detail: `${folder} · ${evalResult.wordCount} words`,
          appSlug: 'story-writer',
          metadata: { folder, filename: savedName, wordCount: evalResult.wordCount },
        });
      } catch {
        // Non-fatal
      }

      return {
        ok: true,
        savedName,
        folder,
        authorBonusAwarded: evalResult.qualified,
        wordCount: evalResult.wordCount,
        uniqueWordCount: evalResult.uniqueWordCount,
        sentenceCount: evalResult.sentenceCount,
        balance,
      };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to save story',
      });
    }
  }
);

kidServer.post<{ Body: { folder?: WritableDeskFolder; filename: string; content: string } }>(
  '/api/kid/slides/save',
  async (req, reply) => {
    const gate = gateShellApp('story-writer', true);
    if (!gate.ok) return reply.code(gate.status).send({ ok: false, error: gate.error });
    try {
      const folder: WritableDeskFolder =
        req.body?.folder === 'School' || req.body?.folder === 'My Art'
          ? req.body.folder
          : 'My Stories';
      const filename = String(req.body?.filename ?? 'MY_SLIDES.DECK');
      const content = String(req.body?.content ?? '');

      const savedName = await deskFs.saveSlideDeck(folder, filename, content);

      // Extract plain outline text across slides to evaluate genuine creator bonus
      let slideCount = 0;
      let outlineText = '';
      try {
        const parsed = JSON.parse(content) as {
          title?: unknown;
          slides?: Array<{ title?: unknown; body?: unknown }>;
        };
        const slides = Array.isArray(parsed.slides) ? parsed.slides : [];
        slideCount = slides.length;
        outlineText = [
          typeof parsed.title === 'string' ? parsed.title : '',
          ...slides.flatMap((s) => [
            typeof s?.title === 'string' ? s.title : '',
            typeof s?.body === 'string' ? s.body : '',
          ]),
        ]
          .filter(Boolean)
          .join('. ');
      } catch {
        outlineText = '';
      }

      const evalResult = economy.evaluateStoryForAuthorBonus(outlineText);
      const nowMs = Date.now();
      const lastBonusMs = lastSlideBonusAtByChild.get(sessionChildId) ?? 0;
      const bonusQualified =
        slideCount >= 2 && evalResult.qualified && nowMs - lastBonusMs >= 10 * 60_000;
      let balance = bridge.getPiggyBankBalance();

      if (bonusQualified) {
        lastSlideBonusAtByChild.set(sessionChildId, nowMs);
        balance = bridge.addLedgerEntry(10, 'SLIDE_CREATOR_BONUS', `Built ${savedName}`, 'story-writer');
        bridge.broadcastShellEvent({
          type: 'COINS_UPDATED',
          balance,
          delta: 10,
          note: `Slide Studio Bonus: ${savedName}`,
        });
      }

      bridge.broadcastShellEvent({ type: 'FILES_UPDATED', folder });
      deskCloudSync.scheduleSync(sessionChildId);
      try {
        activityTracker?.recordEvent({
          childId: sessionChildId,
          category: 'desk',
          action: 'saved_deck',
          title: `Saved ${savedName}`,
          detail: `${folder} · ${slideCount} slides`,
          appSlug: 'story-writer',
          metadata: { folder, filename: savedName, slideCount, wordCount: evalResult.wordCount },
        });
      } catch {
        // Non-fatal
      }

      return {
        ok: true,
        savedName,
        folder,
        bonusAwarded: bonusQualified,
        slideCount,
        wordCount: evalResult.wordCount,
        balance,
      };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to save slide deck',
      });
    }
  }
);

kidServer.post<{ Body: { text: string } }>('/api/kid/tts', async (req) => {
  economy.speakOfflineTts(String(req.body?.text ?? ''));
  return { ok: true };
});

kidServer.post<{ Body?: { url?: string; blockedUrl?: string; source?: string } }>('/api/kid/sinkhole', async (req) => {
  const entry = {
    url: String(req.body?.url ?? req.body?.blockedUrl ?? 'unknown'),
    source: String(req.body?.source ?? 'xdg-open'),
    timestamp: new Date().toISOString(),
  };
  sinkholeLogs.push(entry);
  if (sinkholeLogs.length > 200) sinkholeLogs.shift();
  recordSystemLog('sinkhole', 'warn', `Blocked external URI: ${entry.url} (${entry.source})`);
  console.log(`[xploreos-sinkhole] Blocked external URI: ${entry.url} (source=${entry.source})`);
  return { ok: true, blocked: true };
});

kidServer.get<{ Querystring: { folder?: string; subpath?: string } }>('/api/kid/files', async (req, reply) => {
  try {
    let folderFilter: DeskFolder | undefined;
    if (req.query?.folder) {
      const parsed = DeskFolderSchema.safeParse(req.query.folder);
      if (!parsed.success) {
        return reply.code(400).send({ ok: false, error: `Invalid folder "${req.query.folder}"` });
      }
      folderFilter = parsed.data;
    }
    const subpath = typeof req.query?.subpath === 'string' ? req.query.subpath : undefined;
    const files = await deskFs.listFiles(folderFilter, subpath, sessionChildId);
    return { files };
  } catch (err) {
    return reply.code(400).send({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to list files',
    });
  }
});

function asWritableFolder(raw: unknown): WritableDeskFolder {
  if (raw === 'My Art' || raw === 'School' || raw === 'My Stories') return raw;
  return 'My Stories';
}

kidServer.post<{ Body: { folder: string; subpath?: string; name: string } }>(
  '/api/kid/files/folder',
  async (req, reply) => {
    try {
      const entry = await deskFs.createFolder(
        asWritableFolder(req.body?.folder),
        String(req.body?.name ?? ''),
        req.body?.subpath,
        sessionChildId
      );
      bridge.broadcastShellEvent({ type: 'FILES_UPDATED', folder: entry.folder });
      return { ok: true, entry };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to create folder',
      });
    }
  }
);

kidServer.post<{ Body: { folder: string; subpath?: string; oldName: string; newName: string } }>(
  '/api/kid/files/rename',
  async (req, reply) => {
    try {
      const res = await deskFs.renameEntry(
        asWritableFolder(req.body?.folder),
        String(req.body?.oldName ?? ''),
        String(req.body?.newName ?? ''),
        req.body?.subpath,
        sessionChildId
      );
      bridge.broadcastShellEvent({ type: 'FILES_UPDATED', folder: res.folder });
      return { ok: true, name: res.name };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to rename entry',
      });
    }
  }
);

kidServer.post<{ Body: { folder: string; subpath?: string; name: string } }>(
  '/api/kid/files/duplicate',
  async (req, reply) => {
    try {
      const res = await deskFs.duplicateEntry(
        asWritableFolder(req.body?.folder),
        String(req.body?.name ?? ''),
        req.body?.subpath,
        sessionChildId
      );
      bridge.broadcastShellEvent({ type: 'FILES_UPDATED', folder: res.folder });
      return { ok: true, name: res.name };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to duplicate entry',
      });
    }
  }
);

kidServer.get<{ Querystring: { folder?: string; subpath?: string; name?: string } }>(
  '/api/kid/files/info',
  async (req, reply) => {
    try {
      const entry = await deskFs.getEntryInfo(
        String(req.query?.folder ?? ''),
        String(req.query?.name ?? ''),
        req.query?.subpath,
        sessionChildId
      );
      return { ok: true, entry };
    } catch (err) {
      return reply.code(404).send({
        ok: false,
        error: err instanceof Error ? err.message : 'File not found',
      });
    }
  }
);

kidServer.post<{ Body: { folder: string; subpath?: string; name: string } }>('/api/kid/files/trash', async (req, reply) => {
  try {
    const result = await deskFs.trashFile(
      String(req.body?.folder ?? ''),
      String(req.body?.name ?? ''),
      req.body?.subpath,
      sessionChildId
    );
    bridge.broadcastShellEvent({ type: 'FILES_UPDATED', folder: 'Trash' });
    return { ok: true, ...result };
  } catch (err) {
    return reply.code(400).send({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to move file to Trash',
    });
  }
});

kidServer.post<{ Body: { name: string; targetFolder?: WritableDeskFolder } }>(
  '/api/kid/files/restore',
  async (req, reply) => {
    try {
      const result = await deskFs.restoreFile(String(req.body?.name ?? ''), req.body?.targetFolder, sessionChildId);
      bridge.broadcastShellEvent({ type: 'FILES_UPDATED', folder: result.targetFolder });
      return { ok: true, ...result };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to restore file',
      });
    }
  }
);

kidServer.get<{ Params: { folder: string; name: string }; Querystring: { subpath?: string } }>(
  '/desk-media/:folder/:name',
  async (req, reply) => {
    try {
      const folder = decodeURIComponent(req.params.folder);
      const name = decodeURIComponent(req.params.name);
      const subpath = typeof req.query?.subpath === 'string' ? req.query.subpath : undefined;
      const file = await deskFs.readFile(folder, name, subpath, sessionChildId);
      reply.header('Content-Type', file.contentType);
      reply.header('Cache-Control', 'no-cache');
      return reply.send(file.buffer);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Not found';
      const code = msg.toLowerCase().includes('traversal') || msg.toLowerCase().includes('escape') ? 403 : 404;
      return reply.code(code).send({ ok: false, error: msg });
    }
  }
);

async function resolveAppBundleFile(slug: string, wildcardPath: string) {
  if (!/^[a-z0-9-]+$/.test(slug)) return null;
  const relRaw = (wildcardPath || 'index.html').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!relRaw || relRaw.includes('..') || relRaw.includes('\0')) return null;

  const candidateRoots = [
    path.resolve(APPS_ROOT, slug),
    path.resolve(STARTER_GAMES_DIR, slug),
  ];

  for (const root of candidateRoots) {
    const target = path.resolve(root, relRaw);
    if (!target.startsWith(root + path.sep) && target !== root) continue;
    try {
      const stat = await fs.stat(target);
      const finalFile = stat.isDirectory() ? path.join(target, 'index.html') : target;
      const finalStat = stat.isDirectory() ? await fs.stat(finalFile) : stat;
      if (!finalStat.isFile()) continue;
      const ext = path.extname(finalFile).toLowerCase();
      return {
        filePath: finalFile,
        size: finalStat.size,
        contentType: MIME_BY_EXT[ext] ?? 'application/octet-stream',
      };
    } catch {
      // try next root
    }
  }
  return null;
}

async function sendAppBundleReply(slug: string, wildcardPath: string, reply: FastifyReply) {
  const asset = await resolveAppBundleFile(slug, wildcardPath);
  if (!asset) return reply.code(404).send({ ok: false, error: 'App asset not found' });
  reply.header('Content-Type', asset.contentType);
  reply.header('Content-Length', String(asset.size));
  return reply.send(createReadStream(asset.filePath));
}

async function serveStarterFile(relRaw: string) {
  const rel = (relRaw || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!rel || rel.includes('..') || rel.includes('\0')) return null;
  const root = path.resolve(STARTER_GAMES_DIR);
  const target = path.resolve(root, rel);
  if (!target.startsWith(root + path.sep)) return null;
  try {
    const stat = await fs.stat(target);
    const finalFile = stat.isDirectory() ? path.join(target, 'index.html') : target;
    const buffer = await fs.readFile(finalFile);
    const ext = path.extname(finalFile).toLowerCase();
    return { buffer, contentType: MIME_BY_EXT[ext] ?? 'application/octet-stream' };
  } catch {
    return null;
  }
}

kidServer.get<{ Params: { '*': string } }>('/games/*', async (req, reply) => {
  const asset = await serveStarterFile(req.params['*'] || 'index.html');
  if (!asset) return reply.code(404).send({ ok: false, error: 'Game file not found' });
  reply.header('Content-Type', asset.contentType);
  reply.header('Cache-Control', 'no-cache');
  return reply.send(asset.buffer);
});

kidServer.get<{ Params: { slug: string } }>('/apps/:slug', async (req, reply) => {
  return sendAppBundleReply(req.params.slug, 'index.html', reply);
});

kidServer.get<{ Params: { slug: string; '*': string } }>('/apps/:slug/*', async (req, reply) => {
  return sendAppBundleReply(req.params.slug, req.params['*'] || 'index.html', reply);
});

// Air-gapped read-through EmulatorJS / js-dos runtime cache on kid loopback (:4000)
kidServer.get<{ Params: { '*': string } }>('/emubrowser-runtime/*', async (req, reply) => {
  try {
    const asset = await emuBrowserService.resolveRuntimeAsset(req.params['*'] ?? '');
    reply.header('Content-Type', asset.contentType);
    reply.header('Cache-Control', 'public, max-age=86400');
    return reply.send(asset.buffer);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Runtime asset unavailable';
    const isBadPath = /invalid|unsafe|disallowed|malformed|escapes/i.test(msg);
    return reply.code(isBadPath ? 400 : 404).send({ ok: false, error: msg });
  }
});

kidServer.get<{ Params: { filename: string } }>('/media/mail/:filename', async (req, reply) => {
  const file = await serveMailMediaFile(req.params.filename);
  if (!file) return reply.code(404).send({ ok: false, error: 'Mail media not found' });
  reply.header('Content-Type', file.contentType);
  return reply.send(file.buffer);
});

kidServer.get('/api/kid/mail', async (req, reply) => {
  const gate = gateShellApp('clubhouse-mail', false);
  if (!gate.ok) {
    return reply.code(gate.status).send({ ok: false, error: gate.error, contacts: [], messages: [], unreadCount: 0 });
  }
  const contacts = bridge.listContacts();
  const contactMap = getContactMap();
  const rows = db
    .select()
    .from(schema.mailMessages)
    .where(
      and(
        eq(schema.mailMessages.profileId, sessionChildId),
        inArray(schema.mailMessages.status, ['delivered', 'sent'])
      )
    )
    .orderBy(desc(schema.mailMessages.createdAt))
    .all();

  const messages = rows.map((r) => toSanitizedMailCard(r, contactMap));
  return {
    contacts,
    messages,
    unreadCount: getUnreadMailCount(),
  };
});

kidServer.post<{
  Body: {
    contactId: string;
    subject?: string;
    bodyText: string;
    artUrl?: string;
    artFilename?: string;
    audioBase64?: string;
    audioMime?: string;
  };
}>('/api/kid/mail/send', async (req, reply) => {
  const gate = gateShellApp('clubhouse-mail', true);
  if (!gate.ok) return reply.code(gate.status).send({ ok: false, error: gate.error });
  const contactId = String(req.body?.contactId ?? '').trim();
  const contact = db
    .select()
    .from(schema.mailContacts)
    .where(eq(schema.mailContacts.id, contactId))
    .get();
  if (!contact) {
    return reply.code(400).send({ ok: false, error: 'Selected family contact is not on the allowlist' });
  }

  const bodySanitizedPlain = sanitizePlainTextBody(String(req.body?.bodyText ?? ''));
  if (!bodySanitizedPlain && !req.body?.artUrl && !req.body?.artFilename && !req.body?.audioBase64) {
    return reply.code(400).send({ ok: false, error: 'Postcard message cannot be empty' });
  }

  // Rolling 1-hour outbound rate-limit check per contact (default max 3/hr)
  const oneHourAgo = new Date(Date.now() - 60 * 60_000);
  const recentOutboundRow = db
    .select({ count: sql<number>`COUNT(*)` })
    .from(schema.mailMessages)
    .where(
      and(
        eq(schema.mailMessages.profileId, sessionChildId),
        eq(schema.mailMessages.direction, 'outbound'),
        eq(schema.mailMessages.contactId, contact.id),
        gte(schema.mailMessages.createdAt, oneHourAgo)
      )
    )
    .get();

  const sentInLastHour = Number(recentOutboundRow?.count ?? 0);
  const maxPerHour = Math.max(1, contact.maxOutboundPerHour || 3);
  const throttled = sentInLastHour >= maxPerHour;

  let status: 'sent' | 'pending_parent_review' = 'sent';
  let quarantineReason: string | null = null;
  if (throttled) {
    status = 'pending_parent_review';
    quarantineReason = `Outbound rate limit reached (${maxPerHour} postcards per hour to ${contact.displayName})`;
  } else if (contact.alwaysReviewOutbound) {
    status = 'pending_parent_review';
    quarantineReason = `Contact policy requires parent review on outbound postcards to ${contact.displayName}`;
  }

  // Process optional artwork & voice attachments through CDR
  const attachments: MailAttachment[] = [];

  const rawArtRef = req.body?.artFilename?.trim() || req.body?.artUrl?.trim();
  if (rawArtRef) {
    try {
      const artName = decodeURIComponent(path.basename(rawArtRef.split('?')[0]));
      const artFile = await deskFs.readFile('My Art', artName);
      const webpAtt = await reconstructImageToWebp(artFile.buffer, MAIL_MEDIA_DIR);
      if (webpAtt) attachments.push(webpAtt);
    } catch (err) {
      console.warn('[xploreos-mail] Skipping invalid art attachment:', err);
    }
  }

  if (req.body?.audioBase64) {
    try {
      const stripped = req.body.audioBase64.includes(',')
        ? req.body.audioBase64.slice(req.body.audioBase64.indexOf(',') + 1)
        : req.body.audioBase64;
      const audioBuf = Buffer.from(stripped, 'base64');
      if (audioBuf.length > 0 && audioBuf.length <= 10 * 1024 * 1024) {
        const mime = (req.body.audioMime ?? 'audio/webm').toLowerCase();
        const extHint = mime.includes('mp4') || mime.includes('m4a')
          ? 'm4a'
          : mime.includes('ogg')
            ? 'ogg'
            : mime.includes('wav')
              ? 'wav'
              : 'webm';
        const oggAtt = await transcodeAudioToOgg(audioBuf, MAIL_MEDIA_DIR, extHint);
        if (oggAtt) attachments.push(oggAtt);
      }
    } catch (err) {
      console.warn('[xploreos-mail] Voice attachment processing skipped:', err);
    }
  }

  const id = crypto.randomUUID();
  const subjectPlain =
    sanitizePlainTextBody(req.body?.subject?.trim() || `Postcard for ${contact.displayName}`).slice(
      0,
      120
    ) || `Postcard for ${contact.displayName}`;
  const createdAt = new Date();

  db.insert(schema.mailMessages)
    .values({
      id,
      direction: 'outbound',
      status,
      contactId: contact.id,
      rawSenderAddress: 'kid@xploreos.local',
      subjectPlain,
      bodySanitizedPlain: bodySanitizedPlain || 'Sent you a special postcard!',
      attachmentsJson: JSON.stringify(attachments),
      rewardCoins: 0,
      rewardClaimed: false,
      quarantineReason,
      readByKid: true,
      profileId: sessionChildId,
      createdAt,
    })
    .run();

  if (status === 'sent') {
    void mailWorker.sendOutboundMail({
      toEmail: contact.emailAddress,
      subject: subjectPlain,
      text: bodySanitizedPlain || 'Sent you a special postcard!',
      attachmentPaths: attachments.map((att) => ({
        filename: att.filename,
        path: path.join(path.resolve(MAIL_MEDIA_DIR), path.basename(att.filename)),
      })),
    });
  }

  const unreadCount = getUnreadMailCount();
  bridge.broadcastShellEvent(mailUpdateEvent(unreadCount));

  const inserted = db.select().from(schema.mailMessages).where(eq(schema.mailMessages.id, id)).get()!;
  return {
    ok: true,
    id,
    status,
    heldForReview: status === 'pending_parent_review',
    reason: quarantineReason,
    message: toSanitizedMailCard(inserted, getContactMap()),
  };
});

kidServer.post<{ Params: { id: string } }>('/api/kid/mail/:id/read', async (req, reply) => {
  const gate = gateShellApp('clubhouse-mail', false);
  if (!gate.ok) return reply.code(gate.status).send({ ok: false, error: gate.error });
  const res = db
    .update(schema.mailMessages)
    .set({ readByKid: true })
    .where(and(eq(schema.mailMessages.id, req.params.id), eq(schema.mailMessages.profileId, sessionChildId)))
    .run();
  if (res.changes === 0) {
    return reply.code(404).send({ ok: false, error: 'Message not found' });
  }
  const unreadCount = getUnreadMailCount();
  bridge.broadcastShellEvent(mailUpdateEvent(unreadCount));
  return { ok: true, unreadCount };
});

kidServer.post<{ Params: { id: string } }>('/api/kid/mail/:id/claim', async (req, reply) => {
  const gate = gateShellApp('clubhouse-mail', true);
  if (!gate.ok) return reply.code(gate.status).send({ ok: false, error: gate.error });
  const claimTx = sqlite.transaction((msgId: string) => {
    const msg = sqlite
      .prepare(
        'SELECT id, subject_plain, reward_coins, reward_claimed, status, profile_id FROM mail_messages WHERE id = ?'
      )
      .get(msgId) as
      | {
          id: string;
          subject_plain: string;
          reward_coins: number;
          reward_claimed: number;
          status: string;
          profile_id: string;
        }
      | undefined;

    if (!msg || msg.profile_id !== sessionChildId) return { found: false, claimed: false, rewardCoins: 0, subject: '' };
    if (msg.status !== 'delivered' || msg.reward_coins <= 0 || msg.reward_claimed !== 0) {
      return { found: true, claimed: false, rewardCoins: 0, subject: msg.subject_plain };
    }

    const update = sqlite
      .prepare(
        'UPDATE mail_messages SET reward_claimed = 1, read_by_kid = 1 WHERE id = ? AND reward_claimed = 0'
      )
      .run(msgId);

    if (update.changes !== 1) {
      return { found: true, claimed: false, rewardCoins: 0, subject: msg.subject_plain };
    }

    sqlite
      .prepare(
        'INSERT INTO coin_ledger (delta, reason_type, app_slug, note, created_at, profile_id) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(
        msg.reward_coins,
        'MAIL_QUEST_REWARD',
        'clubhouse-mail',
        `Quest reward: ${msg.subject_plain}`,
        Math.floor(Date.now() / 1000),
        sessionChildId
      );

    return { found: true, claimed: true, rewardCoins: msg.reward_coins, subject: msg.subject_plain };
  });

  const result = claimTx(req.params.id);
  if (!result.found) {
    return reply.code(404).send({ ok: false, error: 'Postcard not found' });
  }

  const balance = bridge.getPiggyBankBalance();
  const unreadCount = getUnreadMailCount();

  if (result.claimed) {
    bridge.broadcastShellEvent({
      type: 'COINS_UPDATED',
      balance,
      delta: result.rewardCoins,
      note: `Quest reward: ${result.subject}`,
    });
    bridge.broadcastShellEvent(mailUpdateEvent(unreadCount));
  }

  return {
    ok: true,
    claimed: result.claimed,
    rewardCoins: result.rewardCoins,
    balance,
    unreadCount,
  };
});

// ===========================================================================
// 1b. KID v0.3 UNIFIED WINDOWING, TELEMETRY, DICTATION, PREFERENCES & SHELL SPA
// ===========================================================================
async function collectSystemTelemetry() {
  const ts = await tailscaleService.getStatus(deviceTls.sans ?? []).catch(() => null);
  return telemetryService.collect({
    systemControls,
    swayIpc,
    getTailscaleStatus: async () => ts,
  });
}

kidServer.get('/api/kid/windows', async () => {
  const [windows, activeWorkspace] = await Promise.all([
    swayIpc.listExternalWindows(),
    swayIpc.getActiveWorkspace(),
  ]);
  return { windows, activeWorkspace };
});

kidServer.post<{ Body?: { slug?: string } }>('/api/kid/windows/launch', async (req, reply) => {
  const slug = String(req.body?.slug ?? '').trim();
  if (!slug) return reply.code(400).send({ ok: false, error: 'Missing slug' });
  const app = bridge.listApps().find((a) => a.slug === slug);
  if (!app) return reply.code(404).send({ ok: false, error: `App "${slug}" not found` });
  if (!appAllowed(sqlite, sessionChildId, slug)) {
    return reply.code(403).send({ ok: false, error: 'This app is turned off for this explorer' });
  }
  const launched = await swayIpc.launchExternalApp(app, sessionChildId);
  if (launched.pid > 0) {
    economy.setActivePlayPid(app.slug, launched.pid);
  }
  const windows = await swayIpc.listExternalWindows();
  const activeWorkspace = await swayIpc.getActiveWorkspace();
  bridge.broadcastShellEvent({ type: 'WINDOWS_UPDATED', windows, activeWorkspace });
  recordSystemLog('sway', 'info', `Launched external app ${app.slug} (runner=${app.runner}, pid=${launched.pid})`);
  try {
    activityTracker?.recordEvent({
      childId: sessionChildId,
      category: app.economyTier === 'play' ? 'game' : 'app',
      action: 'launched_app',
      title: app.economyTier === 'play' ? `Playing ${app.title}` : `Opened ${app.title}`,
      detail: `Runner: ${app.runner}`,
      appSlug: app.slug,
      metadata: { runner: app.runner, pid: launched.pid },
    });
  } catch {
    // Non-fatal
  }
  return { ok: true, runner: app.runner, pid: launched.pid, window: launched.window, windows, activeWorkspace };
});

kidServer.post<{ Body?: { id?: string; workspace?: number; slug?: string } }>(
  '/api/kid/windows/focus',
  async (req) => {
    await swayIpc.focusWindow({
      id: req.body?.id,
      slug: req.body?.slug,
      workspace: typeof req.body?.workspace === 'number' ? req.body.workspace : undefined,
    });
    const activeWorkspace = await swayIpc.getActiveWorkspace();
    const windows = await swayIpc.listExternalWindows();
    bridge.broadcastShellEvent({ type: 'WINDOWS_UPDATED', windows, activeWorkspace });
    return { ok: true, activeWorkspace, windows };
  }
);

kidServer.post<{ Body?: { id?: string; pid?: number; slug?: string } }>(
  '/api/kid/windows/close',
  async (req) => {
    await swayIpc.closeExternalApp({
      id: req.body?.id,
      pid: typeof req.body?.pid === 'number' ? req.body.pid : undefined,
      slug: req.body?.slug,
    });
    const activeWorkspace = await swayIpc.getActiveWorkspace();
    const windows = await swayIpc.listExternalWindows();
    bridge.broadcastShellEvent({ type: 'WINDOWS_UPDATED', windows, activeWorkspace });
    return { ok: true, activeWorkspace, windows };
  }
);

kidServer.post('/api/kid/windows/home', async () => {
  if (grokbotSession.getActiveAuthMode() === 'local_display' || swayIpc.getCachedActiveWorkspace() === 9) {
    await grokbotSession.stopAuth({ forceLocalCleanup: true });
  }
  await swayIpc.returnHome();
  const windows = await swayIpc.listExternalWindows();
  bridge.broadcastShellEvent({ type: 'WINDOWS_UPDATED', windows, activeWorkspace: 1 });
  return { ok: true, activeWorkspace: 1 };
});

kidServer.get('/api/kid/telemetry', async () => {
  return collectSystemTelemetry();
});

kidServer.get('/api/kid/dictation/state', async () => {
  return dictationService!.getState();
});

kidServer.post<{ Body?: { target?: 'dom' | 'wayland' } }>('/api/kid/dictation/start', async () => {
  const state = await dictationService!.startManualListening();
  return { ok: true, dictation: state, state };
});

kidServer.post('/api/kid/dictation/stop', async () => {
  const state = await dictationService!.stopManualListening();
  const last = dictationService!.getLastSessionResult();
  return {
    ok: true,
    text: last.text,
    transcriptId: last.transcriptId,
    dictation: state,
    state,
  };
});

kidServer.post('/api/kid/dictation/toggle', async () => {
  const cur = dictationService!.getState();
  if (cur.status === 'listening') {
    const state = await dictationService!.stopManualListening();
    const last = dictationService!.getLastSessionResult();
    return { ok: true, text: last.text, transcriptId: last.transcriptId, dictation: state, state };
  }
  const state = await dictationService!.startManualListening();
  return { ok: true, dictation: state, state };
});

kidServer.post<{
  Body?: { audioBase64?: string; mimeType?: string; inject?: boolean; target?: 'dom' | 'wayland' };
}>('/api/kid/dictation/audio', async (req, reply) => {
  const b64 = String(req.body?.audioBase64 ?? '').trim();
  if (!b64) return reply.code(400).send({ ok: false, error: 'Missing audioBase64' });
  const cleaned = b64.includes(',') ? b64.split(',').pop()! : b64;
  const buf = Buffer.from(cleaned, 'base64');
  const res = await dictationService!.transcribeAudioBuffer(buf, req.body?.mimeType, {
    inject: Boolean(req.body?.inject),
    target: req.body?.target,
  });
  const state = dictationService!.getState();
  return {
    ok: res.ok,
    text: res.text,
    transcriptId: res.transcriptId,
    peakRms: res.peakRms,
    dictation: state,
    state,
    error: res.error,
  };
});

kidServer.post<{
  Body?: { theme?: string; visualTheme?: string; guideId?: string; wallpaper?: string; macKeyboardMode?: boolean };
}>(
  '/api/kid/profile/preferences',
  async (req, reply) => {
    const body = req.body ?? {};
    const profilePatch: { theme?: string; visualTheme?: string; macKeyboardMode?: boolean } = {};
    if (body.theme && (body.theme === 'little' || body.theme === 'explorers' || body.theme === 'adventurers')) {
      profilePatch.theme = body.theme;
    }
    if (body.visualTheme !== undefined) {
      if (!isVisualTheme(body.visualTheme)) {
        return reply.code(400).send({ ok: false, error: 'Unknown visual theme' });
      }
      profilePatch.visualTheme = body.visualTheme;
    }
    if (typeof body.macKeyboardMode === 'boolean') {
      profilePatch.macKeyboardMode = body.macKeyboardMode;
    }
    if (Object.keys(profilePatch).length > 0) {
      const updated = updateChild(sqlite, sessionChildId, profilePatch);
      if (!updated.ok) return reply.code(400).send(updated);
    }
    if (typeof body.macKeyboardMode === 'boolean') {
      const policies = bridge.updatePolicies({ macKeyboardMode: body.macKeyboardMode });
      bridge.broadcastShellEvent({ type: 'POLICIES_UPDATED', policies });
      await systemControls.applyMacKeyboardMode(body.macKeyboardMode, true);
      recordSystemLog(
        'keyboard',
        'info',
        `Switched keyboard mode to ${body.macKeyboardMode ? 'Mac (Cmd+Arrows)' : 'PC (Ctrl+Arrows)'}`
      );
    }
    if (body.guideId && /^[a-z0-9_-]{1,32}$/i.test(body.guideId)) {
      sqlite
        .prepare(
          `INSERT INTO child_learning (profile_id, guide_id, updated_at)
           VALUES (?, ?, ?)
           ON CONFLICT(profile_id) DO UPDATE SET guide_id = excluded.guide_id, updated_at = excluded.updated_at`
        )
        .run(sessionChildId, body.guideId, Math.floor(Date.now() / 1000));
    }
    const profile = getChild(sqlite, sessionChildId);
    const wallpaper = typeof body.wallpaper === 'string' && body.wallpaper.trim() ? body.wallpaper.trim() : undefined;
    bridge.broadcastShellEvent({
      type: 'PROFILE_UPDATED',
      profileId: sessionChildId,
      theme: profile?.theme,
      visualTheme: profile?.visualTheme,
      macKeyboardMode: profile?.macKeyboardMode,
      ...(wallpaper ? { wallpaper } : {}),
      guideId: body.guideId,
      displayName: profile?.displayName,
      avatarUrl: profile?.avatarUrl,
    });
    return { ok: true, profile, wallpaper: wallpaper ?? null };
  }
);

kidServer.post<{ Body?: { token?: string; enabled?: boolean } }>(
  '/api/kid/parent/overrides/free-explore',
  async (req, reply) => {
    if (!requireParent(req, reply)) return;
    const res = bridge.setFreeExploreMode!(Boolean(req.body?.enabled));
    return { ok: true, ...res };
  }
);

kidServer.post<{ Body?: { token?: string; profileId?: string } }>(
  '/api/kid/parent/overrides/clear-all',
  async (req, reply) => {
    if (!requireParent(req, reply)) return;
    const res = await bridge.clearAllLocks!(req.body?.profileId);
    return { ok: true, ...res };
  }
);

kidServer.post<{ Body?: { token?: string; bonusMinutes?: number } }>(
  '/api/kid/parent/overrides/resume',
  async (req, reply) => {
    if (!requireParent(req, reply)) return;
    const bonusMinutes = Math.max(1, Math.min(180, Number(req.body?.bonusMinutes ?? 15)));
    const session = economy.resumePlaySession(bonusMinutes);
    if (session) {
      swayIpc.markWindowFrozen(session.appSlug, false);
      bridge.broadcastShellEvent({ type: 'PLAY_RESUMED', session });
      const extWin = swayIpc.getCachedWindows().find((w) => w.slug === session.appSlug);
      if (extWin) {
        await swayIpc.focusWindow({ id: extWin.id, workspace: extWin.workspace });
      }
      return { ok: true, resumed: true, session, unlockedSlugs: economy.getUnlockedSlugs() };
    }
    return { ok: true, resumed: false, session: null, unlockedSlugs: economy.getUnlockedSlugs() };
  }
);

kidServer.get<{ Querystring: { force?: string } }>('/api/kid/parent/grokbot/status', async (req, reply) => {
  if (!requireParent(req, reply)) return;
  const forceProbe = req.query?.force === '1' || req.query?.force === 'true';
  const session = await grokbotSession.getStatus({ forceProbe });
  return { ok: true, session, ...session };
});

kidServer.post<{ Body?: { token?: string; mode?: 'remote_stream' | 'local_display' } }>(
  '/api/kid/parent/grokbot/auth/start',
  async (req, reply) => {
    if (!requireParent(req, reply)) return;
    const mode = req.body?.mode === 'remote_stream' ? 'remote_stream' : 'local_display';
    try {
      const session = await grokbotSession.startAuth(mode);
      return { ok: true, session, ...session };
    } catch (err) {
      return reply.code(500).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to start Grokbot sign-in session',
      });
    }
  }
);

kidServer.post<{ Body?: { token?: string } }>('/api/kid/parent/grokbot/auth/stop', async (req, reply) => {
  if (!requireParent(req, reply)) return;
  const session = await grokbotSession.stopAuth();
  return { ok: true, session, ...session };
});

kidServer.post<{ Body?: { token?: string } }>('/api/kid/parent/grokbot/restart', async (req, reply) => {
  if (!requireParent(req, reply)) return;
  const session = await grokbotSession.restartApp();
  return { ok: true, session, ...session };
});

kidServer.post<{ Body?: { token?: string } }>('/api/kid/parent/grokbot/reset', async (req, reply) => {
  if (!requireParent(req, reply)) return;
  const session = await grokbotSession.resetSession();
  return { ok: true, session, ...session };
});

kidServer.post<{ Body?: { token?: string } }>('/api/kid/parent/grokbot/test-cli', async (req, reply) => {
  if (!requireParent(req, reply)) return;
  const probe = await grokbotBridge.probeCli();
  const session = await grokbotSession.getStatus({ forceProbe: true, probeOverride: probe });
  return { ok: true, probe, session, ...session };
});

kidServer.post<{ Body?: { token?: string } }>('/api/kid/parent/grokbot/autofix', async (req, reply) => {
  if (!requireParent(req, reply)) return;
  try {
    const res = await grokbotSession.autofix();
    return { ok: true, fixed: res.fixed, actionsTaken: res.actionsTaken, session: res.status, ...res.status };
  } catch (err) {
    return reply.code(500).send({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to run GrokBot auto-fix',
    });
  }
});

kidServer.post<{
  Body?: { token?: string; agentId?: string; prompt?: string; profileId?: string };
}>('/api/kid/parent/grokbot/test-prompt', async (req, reply) => {
  if (!requireParent(req, reply)) return;
  try {
    const focusId =
      req.body?.profileId && isChildId(sqlite, req.body.profileId)
        ? req.body.profileId
        : sessionChildId;
    const prompt = String(req.body?.prompt ?? '').trim() || 'Say hi in 1 short sentence';
    const result = await grokbotBridge.sendParentTestPrompt({
      agentId: req.body?.agentId,
      prompt,
      profileId: focusId,
    });
    return result;
  } catch (err) {
    return reply.code(400).send({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to run Compass test prompt',
    });
  }
});

kidServer.post<{ Body?: { token?: string; mode?: string } }>(
  '/api/kid/parent/terminal-ticket',
  async (req, reply) => {
    if (!requireParent(req, reply)) return;
    const mode = normalizeTerminalMode(req.body?.mode);
    // Mint a short-lived (10m) admin session token ONLY after Parent PIN unlock so On-Mac
    // ParentMode connects strictly to :8443 /ws/admin/terminal (never exposing a terminal on :4000).
    const adminToken = createSessionToken(adminSessionSecret, 10 * 60 * 1000);
    const wsUrl = `wss://127.0.0.1:${ADMIN_PORT}${PARENT_TERMINAL_WS_PATH}?mode=${encodeURIComponent(mode)}&token=${encodeURIComponent(adminToken)}`;
    recordSystemLog('parent-terminal', 'info', `Issued On-Mac Parent CLI ticket (mode=${mode})`);
    return { ok: true, wsUrl, adminToken, adminPort: ADMIN_PORT, mode };
  }
);

kidServer.get('/api/kid/tls-spki', async (_req, reply) => {
  try {
    const cert = new crypto.X509Certificate(tlsMaterial.cert);
    const spkiDer = cert.publicKey.export({ type: 'spki', format: 'der' });
    const spki = crypto.createHash('sha256').update(spkiDer).digest('base64');
    reply.header('Cache-Control', 'no-store');
    return { ok: true, spki };
  } catch {
    return reply.code(503).send({ ok: false, spki: '' });
  }
});

kidServer.get('/api/kid/parent/grokbot/config', async (req, reply) => {
  if (!requireParent(req, reply)) return;
  return { ok: true, config: grokbotBridge.getPublicConfig() };
});

kidServer.put<{ Body?: GrokbotConfigUpdateInput & { token?: string } }>(
  '/api/kid/parent/grokbot/config',
  async (req, reply) => {
    if (!requireParent(req, reply)) return;
    try {
      const { token: _token, ...patch } = req.body ?? {};
      const config = await grokbotBridge.updateConfig(patch);
      return { ok: true, config };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to update AI Buddy config',
      });
    }
  }
);

kidServer.get<{ Querystring: { profileId?: string } }>(
  '/api/kid/parent/grokbot/agents',
  async (req, reply) => {
    if (!requireParent(req, reply)) return;
    const focusId =
      req.query?.profileId && isChildId(sqlite, req.query.profileId)
        ? req.query.profileId
        : sessionChildId;
    try {
      const result = await grokbotBridge.listParentAgents(focusId);
      return { ok: true, ...result };
    } catch (err) {
      const cfg = grokbotBridge.getPublicConfig();
      const needsAuth = cfg.mode === 'live' && !cfg.hasCredentials;
      return reply.code(needsAuth ? 200 : 400).send({
        ok: false,
        needsAuth,
        mode: cfg.mode,
        allowedAgentId: cfg.allowedAgentId,
        activeCompanion: grokbotBridge.resolveEffectiveCompanion(focusId),
        cliAvailable: cfg.cliAvailable,
        cliVersion: cfg.cliVersion,
        agents: [],
        error: err instanceof Error ? err.message : 'Failed to list parent Grok Bot companions',
      });
    }
  }
);

kidServer.post<{ Body?: { token?: string; profileId?: string } }>(
  '/api/kid/parent/grokbot/agents',
  async (req, reply) => {
    if (!requireParent(req, reply)) return;
    const focusId =
      req.body?.profileId && isChildId(sqlite, req.body.profileId)
        ? req.body.profileId
        : sessionChildId;
    try {
      const result = await grokbotBridge.listParentAgents(focusId);
      return { ok: true, ...result };
    } catch (err) {
      const cfg = grokbotBridge.getPublicConfig();
      const needsAuth = cfg.mode === 'live' && !cfg.hasCredentials;
      return reply.code(needsAuth ? 200 : 400).send({
        ok: false,
        needsAuth,
        mode: cfg.mode,
        allowedAgentId: cfg.allowedAgentId,
        activeCompanion: grokbotBridge.resolveEffectiveCompanion(focusId),
        cliAvailable: cfg.cliAvailable,
        cliVersion: cfg.cliVersion,
        agents: [],
        error: err instanceof Error ? err.message : 'Failed to list parent Grok Bot companions',
      });
    }
  }
);

kidServer.post<{ Body?: GrokbotBotCreateInput & { token?: string } }>(
  '/api/kid/parent/grokbot/bots',
  async (req, reply) => {
    if (!requireParent(req, reply)) return;
    try {
      const { token: _token, ...payload } = (req.body ?? {}) as GrokbotBotCreateInput & {
        token?: string;
      };
      if (payload.assignToProfileId && !isChildId(sqlite, payload.assignToProfileId)) {
        return reply.code(404).send({ ok: false, error: 'Child profile not found' });
      }
      const result = await grokbotBridge.createRemoteBot(payload);
      recordSystemLog('grokbot', 'info', `Parent Mode created AI companion "${result.bot.name}" (${result.bot.agentId})`);
      return { ok: true, ...result };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to create AI companion',
      });
    }
  }
);

kidServer.patch<{
  Params: { ref: string };
  Body?: GrokbotBotUpdateInput & { token?: string };
}>('/api/kid/parent/grokbot/bots/:ref', async (req, reply) => {
  if (!requireParent(req, reply)) return;
  try {
    const { token: _token, ...payload } = (req.body ?? {}) as GrokbotBotUpdateInput & {
      token?: string;
    };
    const result = await grokbotBridge.updateRemoteBot(decodeURIComponent(req.params.ref), payload);
    recordSystemLog('grokbot', 'info', `Parent Mode updated AI companion "${result.bot.name}" (${result.bot.agentId})`);
    return { ok: true, ...result };
  } catch (err) {
    return reply.code(400).send({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to update AI companion',
    });
  }
});

kidServer.delete<{ Params: { ref: string }; Body?: { token?: string } }>(
  '/api/kid/parent/grokbot/bots/:ref',
  async (req, reply) => {
    if (!requireParent(req, reply)) return;
    try {
      const result = await grokbotBridge.deleteRemoteBot(decodeURIComponent(req.params.ref));
      recordSystemLog('grokbot', 'info', `Parent Mode deleted AI companion "${result.deletedRef}"`);
      return { ok: true, ...result };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to delete AI companion',
      });
    }
  }
);

kidServer.post<{
  Body?: {
    token?: string;
    profileId?: string;
    agentId?: string;
    displayName?: string;
    setAsDefault?: boolean;
    clearCustom?: boolean;
  };
}>('/api/kid/parent/grokbot/assign', async (req, reply) => {
  if (!requireParent(req, reply)) return;
  try {
    const { token: _token, ...payload } = req.body ?? {};
    if (payload.profileId && !isChildId(sqlite, payload.profileId)) {
      return reply.code(404).send({ ok: false, error: 'Child profile not found' });
    }
    const result = await grokbotBridge.assignBotToChild(payload);
    const child = payload.profileId ? getChild(sqlite, payload.profileId) : undefined;
    recordSystemLog(
      'grokbot',
      'info',
      `Parent Mode assigned AI companion ${result.activeCompanion.agentId} for ${result.activeCompanion.profileId}`
    );
    return { ok: true, ...result, ...(child ? { child } : {}) };
  } catch (err) {
    return reply.code(400).send({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to assign AI companion',
    });
  }
});

kidServer.get('/api/kid/parent/grokbot/skills', async (req, reply) => {
  if (!requireParent(req, reply)) return;
  try {
    const result = await grokbotBridge.listRemoteSkills();
    return { ok: true, ...result };
  } catch (err) {
    const cfg = grokbotBridge.getPublicConfig();
    const needsAuth = cfg.mode === 'live' && !cfg.hasCredentials;
    return reply.code(needsAuth ? 200 : 400).send({
      ok: false,
      needsAuth,
      mode: cfg.mode,
      skills: [],
      error: err instanceof Error ? err.message : 'Failed to list Grok Bot skills',
    });
  }
});

kidServer.get('/api/kid/parent/grokbot/skill-pack', async (req, reply) => {
  if (!requireParent(req, reply)) return;
  try {
    return {
      ok: true,
      manifest: compassSkillInjector.loadManifest(true),
      config: compassSkillInjector.getConfig(),
    };
  } catch (err) {
    return reply.code(500).send({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to load Compass skill pack',
    });
  }
});

kidServer.patch<{ Body?: UpdateSkillPackPatch & { token?: string } }>(
  '/api/kid/parent/grokbot/skill-pack',
  async (req, reply) => {
    if (!requireParent(req, reply)) return;
    try {
      const { token: _token, ...patch } = req.body ?? {};
      const res = await compassSkillInjector.updateSkillPack(patch);
      return res;
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to update Compass skill pack',
      });
    }
  }
);

kidServer.post<{ Body?: BotProvisionRequest & { token?: string } }>(
  '/api/kid/parent/grokbot/bots/provision',
  async (req, reply) => {
    if (!requireParent(req, reply)) return;
    try {
      const { token: _token, ...payload } = (req.body ?? {}) as BotProvisionRequest & {
        token?: string;
      };
      if (payload.assignToProfileId && !isChildId(sqlite, payload.assignToProfileId)) {
        return reply.code(404).send({ ok: false, error: 'Child profile not found' });
      }
      return await compassSkillInjector.provisionBot(payload);
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to provision Compass bot',
      });
    }
  }
);

kidServer.post<{ Params: { id: string }; Body?: { token?: string } }>(
  '/api/kid/parent/grokbot/bots/:id/restore',
  async (req, reply) => {
    if (!requireParent(req, reply)) return;
    try {
      return await compassSkillInjector.restoreOriginalBot(decodeURIComponent(req.params.id));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to restore original bot';
      return reply.code(/not found|no original/i.test(msg) ? 404 : 400).send({
        ok: false,
        error: msg,
      });
    }
  }
);

kidServer.post<{
  Body?: { token?: string; botId?: string; prompt?: string; profileId?: string; hintAttemptCount?: number };
}>('/api/kid/parent/grokbot/test-skill-pack', async (req, reply) => {
  if (!requireParent(req, reply)) return;
  try {
    const focusId =
      req.body?.profileId && isChildId(sqlite, req.body.profileId)
        ? req.body.profileId
        : sessionChildId;
    return await compassSkillInjector.testSkillPack({
      botId: req.body?.botId,
      prompt: req.body?.prompt,
      profileId: focusId,
      hintAttemptCount: req.body?.hintAttemptCount,
    });
  } catch (err) {
    return reply.code(400).send({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to run Compass skill pack check',
    });
  }
});

kidServer.post<{
  Body?: { token?: string; agentId?: string; prompt?: string; profileId?: string };
}>('/api/kid/parent/grokbot/test-send', async (req, reply) => {
  if (!requireParent(req, reply)) return;
  try {
    const focusId =
      req.body?.profileId && isChildId(sqlite, req.body.profileId)
        ? req.body.profileId
        : sessionChildId;
    const result = await grokbotBridge.sendParentTestPrompt({
      agentId: req.body?.agentId,
      prompt: String(req.body?.prompt ?? ''),
      profileId: focusId,
    });
    return result;
  } catch (err) {
    return reply.code(400).send({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to run companion test prompt',
    });
  }
});

kidServer.get<{ Querystring: { limit?: string; profileId?: string } }>(
  '/api/kid/parent/grokbot/transcript',
  async (req, reply) => {
    if (!requireParent(req, reply)) return;
    const limit = req.query?.limit ? Number(req.query.limit) : 100;
    const focusId =
      req.query?.profileId && isChildId(sqlite, req.query.profileId)
        ? req.query.profileId
        : sessionChildId;
    const messages = grokbotBridge.getMessages(Number.isFinite(limit) ? limit : 100, focusId);
    return {
      ok: true,
      messages,
      messageCount: grokbotBridge.getMessageCount(focusId),
    };
  }
);

kidServer.delete<{ Querystring: { profileId?: string }; Body?: { token?: string } }>(
  '/api/kid/parent/grokbot/transcript',
  async (req, reply) => {
    if (!requireParent(req, reply)) return;
    const focusId =
      req.query?.profileId && isChildId(sqlite, req.query.profileId)
        ? req.query.profileId
        : sessionChildId;
    const prev = sessionChildId;
    if (focusId !== prev) grokbotBridge.setActiveProfile(focusId);
    const res = grokbotBridge.clearTranscript();
    if (focusId !== prev) bindGrokbotProfile(prev);
    return {
      ok: true,
      deleted: res.deletedCount,
      messages: res.messages,
    };
  }
);

kidServer.post<{ Body?: { token?: string; profile?: string } }>(
  '/api/kid/parent/device/thermal-profile',
  async (req, reply) => {
    if (!requireParent(req, reply)) return;
    const parsed = ThermalProfileSchema.safeParse(req.body?.profile);
    if (!parsed.success) {
      return reply.code(400).send({
        ok: false,
        error: 'profile must be one of: quiet, balanced, cool',
      });
    }
    const thermal = await telemetryService.setThermalProfile(parsed.data);
    recordSystemLog('thermal', 'info', `Parent Mode set thermal profile to ${parsed.data}`);
    bridge.broadcastShellEvent({ type: 'THERMAL_UPDATED', thermal });
    return { ok: true, thermal };
  }
);

// Serve shared artwork/SFX/JS bundle assets on :4000 so fallback Chromium kiosk & shell-dist never 404
kidServer.get<{ Params: { '*': string } }>('/assets/*', async (req, reply) => {
  const rel = (req.params['*'] ?? '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!rel || rel.includes('..') || rel.includes('\0')) {
    return reply.code(403).send({ ok: false, error: 'Forbidden' });
  }
  for (const root of SHARED_ASSETS_DIRS.map((d) => path.resolve(d))) {
    const target = path.resolve(root, rel);
    if (!target.startsWith(root + path.sep)) continue;
    try {
      const data = await fs.readFile(target);
      const ext = path.extname(target).toLowerCase();
      reply.header('Content-Type', MIME_BY_EXT[ext] ?? 'application/octet-stream');
      return reply.send(data);
    } catch {
      // try next asset dir
    }
  }
  return reply.code(404).send({ ok: false, error: 'Asset not found' });
});

async function serveShellDistPath(urlPath: string, reply: FastifyReply) {
  const distRoot = path.resolve(SHELL_DIST_DIR);
  if (!existsSync(distRoot)) {
    return reply.code(404).send({ ok: false, error: 'Shell dist not built yet' });
  }
  const stripped = urlPath.replace(/^\/shell(?:\/|$)/, '/');
  const requestedRel = stripped === '/' || stripped === '' ? 'index.html' : stripped.replace(/^\/+/, '');
  if (requestedRel.includes('..') || requestedRel.includes('\0')) {
    return reply.code(403).send({ ok: false, error: 'Forbidden' });
  }
  const candidate = path.resolve(distRoot, requestedRel);
  const servePath =
    candidate.startsWith(distRoot + path.sep) && existsSync(candidate) && !requestedRel.endsWith('/')
      ? candidate
      : path.join(distRoot, 'index.html');
  try {
    const data = await fs.readFile(servePath);
    const ext = path.extname(servePath).toLowerCase();
    reply.header('Content-Type', MIME_BY_EXT[ext] ?? 'application/octet-stream');
    return reply.send(data);
  } catch {
    return reply.code(404).send({ ok: false, error: 'Shell bundle not found' });
  }
}

kidServer.get('/', async (_req, reply) => serveShellDistPath('/', reply));
kidServer.get('/shell', async (_req, reply) => serveShellDistPath('/', reply));
kidServer.get<{ Params: { '*': string } }>('/shell/*', async (req, reply) =>
  serveShellDistPath(`/${req.params['*'] ?? ''}`, reply)
);
kidServer.setNotFoundHandler(async (req, reply) => {
  const urlPath = (req.url ?? '/').split('?')[0];
  if (
    req.method !== 'GET' ||
    urlPath.startsWith('/api/') ||
    urlPath.startsWith('/ws') ||
    urlPath.startsWith('/games/') ||
    urlPath.startsWith('/apps/') ||
    urlPath.startsWith('/emubrowser-runtime/') ||
    urlPath.startsWith('/media/') ||
    urlPath.startsWith('/desk-media/')
  ) {
    return reply.code(404).send({ ok: false, error: `Not found: ${req.method} ${urlPath}` });
  }
  return serveShellDistPath(urlPath, reply);
});

// ===========================================================================
// 2. ADMIN CONTROL PLANE & MCP SERVER (0.0.0.0:8443)
// ===========================================================================
const TLS_DIR = process.env.XPLOREOS_TLS_DIR ?? path.resolve(path.dirname(path.resolve(DB_PATH)), 'xploreos-tls');
const initialLanIp = systemControls.getLanIp();
const initialNetIps = collectLocalNetworkSanIps();
let adminBindHost = '::';
let tlsMaterial = await loadOrCreateTls(TLS_DIR, [
  ...(initialLanIp && initialLanIp !== '127.0.0.1' ? [`IP:${initialLanIp}`] : []),
  ...initialNetIps.allIps.map((ip) => `IP:${ip}`),
]);
deviceTls = describeCertificate(tlsMaterial.cert);
const adminSessionSecret = await loadOrCreateSessionSecret(path.join(TLS_DIR, 'session.secret'));
const configuredCorsOrigins = [
  ...(process.env.XPLOREOS_CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  // Vite dev server for the parent dashboard. Production traffic is same-host HTTPS.
  'http://127.0.0.1:5174',
  'http://localhost:5174',
];

const adminServer = Fastify({
  bodyLimit: 35 * 1024 * 1024,
  https: { key: tlsMaterial.key, cert: tlsMaterial.cert },
});
await adminServer.register(websocket);

function readAdminRequestToken(req: FastifyRequest, allowQueryToken = false): string {
  const bearer = readBearerToken(
    typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined
  );
  const cookie = readCookie(
    typeof req.headers.cookie === 'string' ? req.headers.cookie : undefined,
    SESSION_COOKIE
  );
  let queryToken = '';
  if (allowQueryToken) {
    try {
      queryToken = new URL(req.url, 'https://localhost').searchParams.get('token')?.trim() ?? '';
    } catch {
      queryToken = '';
    }
  }
  return bearer || cookie || queryToken || '';
}

adminServer.addHook('onRequest', async (req, reply) => {
  const pathOnly = req.url.split('?')[0] ?? req.url;
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
  const corsDecision = evaluateAdminCors({
    origin,
    hostHeader: typeof req.headers.host === 'string' ? req.headers.host : undefined,
    allowedOrigins: configuredCorsOrigins,
  });
  const isAdminWs =
    pathOnly === '/ws/admin' ||
    pathOnly === '/ws/admin/grokbot-auth' ||
    pathOnly === PARENT_TERMINAL_WS_PATH;
  const allowLocalParentTerminalOrigin =
    pathOnly === PARENT_TERMINAL_WS_PATH &&
    (origin === `http://127.0.0.1:${KID_PORT}` || origin === `http://localhost:${KID_PORT}`);
  if (origin && !corsDecision.allow && !allowLocalParentTerminalOrigin) {
    if (
      pathOnly.startsWith('/api/') ||
      pathOnly === '/mcp' ||
      pathOnly.startsWith('/mcp/') ||
      isAdminWs
    ) {
      return reply.code(403).send({ ok: false, error: 'Cross-origin request blocked' });
    }
    return;
  }
  if (origin && (corsDecision.allow || allowLocalParentTerminalOrigin)) {
    reply.header('Access-Control-Allow-Origin', origin);
    reply.header('Access-Control-Allow-Credentials', 'true');
    reply.header('Vary', 'Origin');
    reply.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    reply.header('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    if (req.method === 'OPTIONS') return reply.code(204).send();
  }

  if (!isAdminWs && !adminPathNeedsAuth(req.url, req.method)) return;
  const isAdminCover = pathOnly === '/api/admin/emubrowser/cover' && req.method === 'GET';
  const isAdminWorksheetMedia =
    req.method === 'GET' &&
    /^\/api\/admin\/worksheets\/[^/]+\/(?:pdf|print-pdf|page\/\d+\.png)$/.test(pathOnly);
  const isAdminActivitySnapshot =
    req.method === 'GET' && pathOnly === '/api/admin/activity/snapshot.png';
  const token = readAdminRequestToken(
    req,
    isAdminWs || isAdminCover || isAdminWorksheetMedia || isAdminActivitySnapshot
  );
  if (!verifySessionToken(token, adminSessionSecret)) {
    return reply.code(401).send({ ok: false, error: 'Parent sign-in required', code: 'AUTH_REQUIRED' });
  }
});

adminServer.addHook('onResponse', checklistBroadcastHook);

adminServer.get('/ws/admin', { websocket: true }, (socket, req) => {
  const token = readAdminRequestToken(req, true);
  if (!verifySessionToken(token, adminSessionSecret)) {
    try {
      socket.close(4401, 'Parent sign-in required');
    } catch {
      // Ignore close errors
    }
    return;
  }
  adminWsClients.add(socket);
  socket.on('close', () => adminWsClients.delete(socket));
  socket.on('error', () => adminWsClients.delete(socket));
});

adminServer.get('/ws/admin/grokbot-auth', { websocket: true }, (socket, req) => {
  const token = readAdminRequestToken(req, true);
  if (!verifySessionToken(token, adminSessionSecret)) {
    try {
      socket.close(4401, 'Parent sign-in required');
    } catch {
      // Ignore close errors
    }
    return;
  }

  const target = grokbotSession.getVncTarget();
  if (!target) {
    try {
      socket.close(4409, 'Auth stream not active');
    } catch {
      // Ignore close errors
    }
    return;
  }

  const tcp = net.createConnection({ host: target.host, port: target.port });
  let closed = false;

  const cleanup = (wsCode?: number, wsReason?: string) => {
    if (closed) return;
    closed = true;
    try {
      if (!tcp.destroyed) tcp.destroy();
    } catch {
      // Ignore TCP teardown errors
    }
    try {
      if (socket.readyState === 1 || socket.readyState === 0) {
        socket.close(wsCode ?? 1000, wsReason ?? 'Auth stream closed');
      }
    } catch {
      // Ignore WS teardown errors
    }
  };

  tcp.on('data', (chunk: Buffer) => {
    if (closed) return;
    try {
      if (socket.readyState === 1) {
        socket.send(chunk);
      }
    } catch {
      cleanup(1011, 'WebSocket send error');
    }
  });

  tcp.on('error', () => {
    cleanup(1011, 'Auth display stream unavailable');
  });

  tcp.on('close', () => {
    cleanup(1000, 'Auth display stream ended');
  });

  socket.on('message', (data: Buffer | ArrayBuffer | Buffer[] | string) => {
    if (closed || tcp.destroyed) return;
    try {
      let buf: Buffer;
      if (Buffer.isBuffer(data)) {
        buf = data;
      } else if (Array.isArray(data)) {
        buf = Buffer.concat(data);
      } else if (data instanceof ArrayBuffer) {
        buf = Buffer.from(data);
      } else {
        buf = Buffer.from(String(data));
      }
      tcp.write(buf);
    } catch {
      cleanup(1011, 'TCP write error');
    }
  });

  socket.on('close', () => cleanup());
  socket.on('error', () => cleanup());
});

adminServer.get(PARENT_TERMINAL_WS_PATH, { websocket: true }, (socket, req) => {
  const token = readAdminRequestToken(req, true);
  if (!verifySessionToken(token, adminSessionSecret)) {
    try {
      socket.close(4401, 'Parent sign-in required');
    } catch {
      // Ignore close errors
    }
    return;
  }

  let mode = normalizeTerminalMode('gbot');
  let dims = sanitizeTerminalDims(undefined, undefined);
  try {
    const parsedUrl = new URL(req.url, 'https://localhost');
    mode = normalizeTerminalMode(parsedUrl.searchParams.get('mode'));
    dims = sanitizeTerminalDims(
      parsedUrl.searchParams.get('cols'),
      parsedUrl.searchParams.get('rows')
    );
  } catch {
    // Use defaults
  }

  parentTerminal.attachSession(socket as never, {
    mode,
    cols: dims.cols,
    rows: dims.rows,
    remoteAddress: req.ip,
  });
});

function payLearnCoins(profileId: string, slug: string, coins: number, label: string): PayResult {
  return withEconomyChild(profileId, () => {
    const app = bridge.listApps().find((item) => item.slug === slug);
    const maxPerHour = app?.maxMilestoneCoinsPerHour ?? 45;
    const oneHourAgo = new Date(Date.now() - 60 * 60_000);
    const recentRow = db
      .select({ earned: sql<number>`COALESCE(SUM(${schema.coinLedger.delta}), 0)` })
      .from(schema.coinLedger)
      .where(
        and(
          eq(schema.coinLedger.reasonType, 'LEARN_MILESTONE'),
          eq(schema.coinLedger.profileId, profileId),
          eq(schema.coinLedger.appSlug, slug),
          gte(schema.coinLedger.createdAt, oneHourAgo)
        )
      )
      .get();
    const budget = clampMilestoneRequest(coins, Number(recentRow?.earned ?? 0), maxPerHour);
    let balance = bridge.getPiggyBankBalance();
    if (budget.awarded > 0) {
      balance = bridge.addLedgerEntry(budget.awarded, 'LEARN_MILESTONE', `${slug}: ${label}`, slug);
      bridge.broadcastShellEvent({
        type: 'COINS_UPDATED',
        balance,
        delta: budget.awarded,
        note: label,
        profileId,
      });
    }
    return { awarded: budget.awarded, balance, rateLimited: budget.rateLimited };
  });
}

const payChecklistCoins: ChecklistPay = (profileId, coins, reason, note, appSlug) =>
  withEconomyChild(profileId, () => {
    const balance = bridge.addLedgerEntry(coins, reason, note, appSlug);
    bridge.broadcastShellEvent({
      type: 'COINS_UPDATED',
      balance,
      delta: coins,
      note,
      profileId,
    });
    return { awarded: coins, balance };
  });

async function readDeskDocument(
  profileId: string,
  folder: string,
  filename: string
): Promise<{ text?: string; imageDataUrl?: string | null } | null> {
  const file = await deskFs.readFile(folder, filename, undefined, profileId);
  if (file.extension === '.PNG') {
    const imageDataUrl =
      file.buffer.length <= 1_500_000 ? `data:image/png;base64,${file.buffer.toString('base64')}` : null;
    return { imageDataUrl };
  }
  return { text: file.buffer.toString('utf8').slice(0, 8000) };
}

registerLearningRoutes({
  kid: kidServer,
  admin: adminServer,
  sqlite,
  sessionChild: () => sessionChildId,
  getChild: (id) => getChild(sqlite, id),
  isChild: (id) => isChildId(sqlite, id),
  allowed: (profileId, slug) => appAllowed(sqlite, profileId, slug),
  minutesLeft: (profileId) => {
    const policies = bridge.getPolicies();
    return screenTime.status(profileId, policies.bedtimeStart, policies.bedtimeEnd).remainingMinutes;
  },
  coins: (profileId) => withEconomyChild(profileId, () => bridge.getPiggyBankBalance()),
  pay: payLearnCoins,
  requireParent,
});

registerHomeschoolRoutes({
  kid: kidServer,
  admin: adminServer,
  sqlite,
  sessionChild: () => sessionChildId,
  isChild: (id) => isChildId(sqlite, id),
  requireParent,
  pay: payChecklistCoins,
  appDailyCap: (slug) => bridge.listApps().find((app) => app.slug === slug)?.dailyEarnCap ?? null,
  apps: () => bridge.listApps().map((app) => ({ slug: app.slug, title: app.title, subjects: app.subjects })),
  readDocument: readDeskDocument,
});

registerWorksheetRoutes({
  kid: kidServer,
  admin: adminServer,
  sqlite,
  deskFs,
  worksheetService,
  curriculumMcp,
  activityTracker: activityTracker!,
  sessionChild: () => sessionChildId,
  isChild: (id) => isChildId(sqlite, id),
  requireParent,
});

registerEducationRoutes({
  kid: kidServer,
  admin: adminServer,
  sqlite,
  worksheetService,
  activityTracker: activityTracker!,
  sessionChild: () => sessionChildId,
  isChild: (id) => isChildId(sqlite, id),
  requireParent,
  broadcastShellEvent: (event) => bridge.broadcastShellEvent(event),
  getChildDisplayName: (childId) => getChild(sqlite, childId)?.displayName,
  isAiLive: () => curriculumMcp.isMcpLive(),
  recordCompassAuditEntry: (profileId, text) => {
    db.insert(schema.grokbotMessages)
      .values({
        id: `edu-audit-${crypto.randomUUID()}`,
        remoteEntryId: null,
        threadId: grokbotBridge.getActiveThreadId(profileId),
        role: 'bot',
        textSanitized: text.slice(0, 600),
        attachmentsJson: '[]',
        suggestedRepliesJson: '[]',
        status: 'complete',
        coinsAwarded: 0,
        createdAt: new Date(),
        profileId,
      })
      .run();
  },
});

// ===========================================================================
// Curriculum Store, 41-Week Pacing Engine, PDF Importer & Two-Plane MCP Routes
// ===========================================================================

function resolveCurriculumProfile(requested: unknown): string | null {
  if (typeof requested !== 'string' || !requested.trim()) return sessionChildId;
  const trimmed = requested.trim();
  return isChildId(sqlite, trimmed) ? trimmed : null;
}

function broadcastCurriculumChanged(profileId: string, weekNumber?: number): void {
  bridge.broadcastShellEvent({
    type: 'CURRICULUM_UPDATED',
    profileId,
    ...(typeof weekNumber === 'number' ? { weekNumber } : {}),
  });
}

// Kid Loopback (:4000) — Today's batched assignments, progress & Plane A Kid Tutor MCP
kidServer.get('/api/kid/curriculum/today', async () => {
  const today = getToday(sqlite, sessionChildId);
  return {
    ok: true,
    profileId: today.profileId,
    weekNumber: today.weekNumber,
    weekLabel: today.weekLabel,
    isBreakWeek: today.isBreakWeek,
    assignments: today.assignments,
    mcpLive: curriculumMcp.isMcpLive(),
  };
});

kidServer.post('/api/kid/curriculum/progress', async (req, reply) => {
  const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
  const profileId = sessionChildId;
  const result = recordProgress(
    sqlite,
    profileId,
    {
      enrollmentId: String(body.enrollmentId ?? ''),
      unitsDelta: body.unitsDelta === undefined ? undefined : Number(body.unitsDelta),
      unitNumber: body.unitNumber === undefined ? undefined : Number(body.unitNumber),
      status: typeof body.status === 'string' ? body.status : undefined,
      notes: typeof body.notes === 'string' ? body.notes : undefined,
      transcript: typeof body.transcript === 'string' ? body.transcript : undefined,
      artFilename: typeof body.artFilename === 'string' ? body.artFilename : undefined,
    },
    {
      pay: (pid, coins, note, appSlug) =>
        withEconomyChild(pid, () => {
          const balance = bridge.addLedgerEntry(coins, 'CURRICULUM_UNIT', note, appSlug);
          bridge.broadcastShellEvent({
            type: 'COINS_UPDATED',
            balance,
            delta: coins,
            note,
            profileId: pid,
          });
          return { awarded: coins, balance };
        }),
      coins: (pid) => withEconomyChild(pid, () => bridge.getPiggyBankBalance()),
    }
  );
  if (!result.ok) return reply.code(400).send(result);
  broadcastCurriculumChanged(profileId);
  if (result.submissionId) {
    bridge.broadcastShellEvent({ type: 'CHECKLIST_UPDATED', profileId });
  }
  return {
    ok: true,
    assignment: result.assignment,
    coinsAwarded: result.coinsAwarded,
    balance: result.balance,
    ...(result.submissionId ? { submissionId: result.submissionId } : {}),
  };
});

kidServer.post('/api/kid/mcp/canvas-state', async (req, reply) => {
  const parsed = CanvasStateSnapshotSchema.safeParse(req.body);
  if (!parsed.success) {
    return reply.code(400).send({ ok: false, error: 'Invalid canvas state snapshot' });
  }
  curriculumMcp.saveCanvasState(sessionChildId, parsed.data);
  return { ok: true };
});

kidServer.post('/api/kid/mcp/ask', async (req, reply) => {
  const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
  const appSlug = String(body.appSlug ?? '').trim();
  if (!appSlug) {
    return reply.code(400).send({ ok: false, error: 'appSlug is required' });
  }
  const result = await curriculumMcp.invokeKidTutor({
    profileId: sessionChildId,
    appSlug,
    prompt: typeof body.prompt === 'string' ? body.prompt : undefined,
    nudge: typeof body.nudge === 'boolean' ? body.nudge : undefined,
    state: body.state && typeof body.state === 'object' ? (body.state as Record<string, unknown>) : undefined,
    enrollmentId: typeof body.enrollmentId === 'string' ? body.enrollmentId : null,
    toolName: typeof body.toolName === 'string' ? body.toolName : undefined,
    args: body.args && typeof body.args === 'object' ? (body.args as Record<string, unknown>) : undefined,
    hintAttemptCount:
      typeof body.hintAttemptCount === 'number' && Number.isFinite(body.hintAttemptCount)
        ? body.hintAttemptCount
        : undefined,
  });
  if (!result.ok) {
    return reply.code(result.blocked ? 403 : 400).send({ ok: false, error: result.error });
  }
  return result;
});

function mountParentCurriculumRoutes(server: FastifyInstance, prefix: string, parentGate: boolean): void {
  const allowParent = (req: FastifyRequest, reply: FastifyReply): boolean => {
    if (!parentGate) return true;
    return requireParent(req, reply);
  };

  server.get<{ Querystring: { subject?: string; grade?: string; q?: string; profileId?: string } }>(
    `${prefix}/curriculum/catalog`,
    async (req, reply) => {
      if (!allowParent(req, reply)) return;
      const profileId = resolveCurriculumProfile(req.query?.profileId);
      if (!profileId) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
      const { kits, courses } = listCatalog(sqlite, {
        subject: req.query?.subject,
        grade: req.query?.grade,
        q: req.query?.q,
        profileId,
      });
      return { ok: true, kits, courses };
    }
  );

  server.get<{ Querystring: { profileId?: string; week?: string } }>(
    `${prefix}/curriculum/plan`,
    async (req, reply) => {
      if (!allowParent(req, reply)) return;
      const profileId = resolveCurriculumProfile(req.query?.profileId);
      if (!profileId) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
      const weekNum = req.query?.week ? Number(req.query.week) : undefined;
      const plan = buildPlan(sqlite, profileId, { week: Number.isFinite(weekNum) ? weekNum : undefined });
      const pendingProposal = getPendingProposal(sqlite, profileId);
      const audit = listMcpAudit(sqlite, profileId, 40);
      return { ok: true, plan, pendingProposal, audit };
    }
  );

  server.post<{ Params: { kitId: string } }>(`${prefix}/curriculum/kits/:kitId/enroll`, async (req, reply) => {
    if (!allowParent(req, reply)) return;
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const profileId = resolveCurriculumProfile(body.profileId);
    if (!profileId) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
    const res = enrollKit(sqlite, profileId, req.params.kitId, {
      startDate: typeof body.startDate === 'string' ? body.startDate : undefined,
      breakWeeks: Array.isArray(body.breakWeeks) ? body.breakWeeks.map(Number).filter(Number.isFinite) : undefined,
    });
    if (!res.ok) return reply.code(400).send(res);
    broadcastCurriculumChanged(profileId);
    return { ok: true, plan: buildPlan(sqlite, profileId) };
  });

  server.post(`${prefix}/curriculum/enroll`, async (req, reply) => {
    if (!allowParent(req, reply)) return;
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const profileId = resolveCurriculumProfile(body.profileId);
    if (!profileId) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
    const res = enrollCourse(sqlite, profileId, {
      courseId: typeof body.courseId === 'string' ? body.courseId : null,
      customCourse:
        body.customCourse && typeof body.customCourse === 'object'
          ? (body.customCourse as CustomCourseInput)
          : null,
      weeklyPace: body.weeklyPace === undefined ? undefined : Number(body.weeklyPace),
      weekdays: Array.isArray(body.weekdays) ? body.weekdays.map(String) : undefined,
      rewardCoins: body.rewardCoins === undefined ? undefined : Number(body.rewardCoins),
    });
    if (!res.ok) return reply.code(400).send(res);
    broadcastCurriculumChanged(profileId);
    return { ok: true, enrollment: res.enrollment, plan: buildPlan(sqlite, profileId) };
  });

  server.patch<{ Params: { id: string } }>(`${prefix}/curriculum/enrollments/:id`, async (req, reply) => {
    if (!allowParent(req, reply)) return;
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const profileId = resolveCurriculumProfile(body.profileId);
    if (!profileId) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
    const res = updateEnrollment(sqlite, profileId, req.params.id, {
      weeklyPace: body.weeklyPace === undefined ? undefined : Number(body.weeklyPace),
      weekdays: Array.isArray(body.weekdays) ? body.weekdays.map(String) : undefined,
      rewardCoins: body.rewardCoins === undefined ? undefined : Number(body.rewardCoins),
      active: typeof body.active === 'boolean' ? body.active : undefined,
      projectOrder: body.projectOrder === undefined ? undefined : Number(body.projectOrder),
      completedUnits: body.completedUnits === undefined ? undefined : Number(body.completedUnits),
    });
    if (!res.ok) return reply.code(404).send(res);
    broadcastCurriculumChanged(profileId);
    return { ok: true, enrollment: res.enrollment, plan: buildPlan(sqlite, profileId) };
  });

  server.delete<{ Params: { id: string }; Querystring: { profileId?: string } }>(
    `${prefix}/curriculum/enrollments/:id`,
    async (req, reply) => {
      if (!allowParent(req, reply)) return;
      const profileId = resolveCurriculumProfile(req.query?.profileId);
      if (!profileId) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
      const res = unenrollCourse(sqlite, profileId, req.params.id);
      if (!res.ok) return reply.code(404).send(res);
      broadcastCurriculumChanged(profileId);
      return { ok: true, plan: buildPlan(sqlite, profileId) };
    }
  );

  server.post<{ Params: { weekNumber: string } }>(
    `${prefix}/curriculum/weeks/:weekNumber/break`,
    async (req, reply) => {
      if (!allowParent(req, reply)) return;
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const profileId = resolveCurriculumProfile(body.profileId);
      if (!profileId) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
      const weekNum = Number(req.params.weekNumber);
      const res = setBreakWeek(
        sqlite,
        profileId,
        weekNum,
        Boolean(body.isBreakWeek),
        typeof body.breakReason === 'string' ? body.breakReason : undefined
      );
      if (!res.ok) return reply.code(400).send(res);
      broadcastCurriculumChanged(profileId, weekNum);
      return { ok: true, plan: buildPlan(sqlite, profileId) };
    }
  );

  server.post<{ Querystring: { profileId?: string; filename?: string } }>(
    `${prefix}/curriculum/import-pdf`,
    async (req, reply) => {
      if (!allowParent(req, reply)) return;
      const contentType = String(req.headers['content-type'] ?? '').toLowerCase();
      let profileId = resolveCurriculumProfile(req.query?.profileId);
      let filename = req.query?.filename;
      let pdfBuffer: Buffer | null = null;
      let useBundledFixture = false;

      if (contentType.includes('multipart/form-data') && Buffer.isBuffer(req.body)) {
        try {
          const parsed = parseMultipartFormData(req.body, String(req.headers['content-type'] ?? ''));
          if (parsed.fields.profileId) profileId = resolveCurriculumProfile(parsed.fields.profileId);
          if (parsed.fields.useBundledFixture === 'true') useBundledFixture = true;
          const file = parsed.files[0];
          if (file) {
            pdfBuffer = file.data;
            filename = file.filename || filename;
          }
        } catch (err) {
          return reply.code(400).send({ ok: false, error: err instanceof Error ? err.message : 'Invalid multipart PDF upload' });
        }
      } else if (contentType.includes('application/pdf') && Buffer.isBuffer(req.body)) {
        pdfBuffer = req.body;
      } else if (Buffer.isBuffer(req.body)) {
        pdfBuffer = req.body;
      } else {
        const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
        if (body.profileId) profileId = resolveCurriculumProfile(body.profileId);
        if (typeof body.filename === 'string') filename = body.filename;
        if (body.useBundledFixture === true) useBundledFixture = true;
        if (typeof body.pdfBase64 === 'string' && body.pdfBase64.trim()) {
          const cleaned = body.pdfBase64.replace(/^data:application\/pdf;base64,/i, '').trim();
          pdfBuffer = Buffer.from(cleaned, 'base64');
        }
      }

      if (!profileId) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });

      const imported =
        pdfBuffer && pdfBuffer.length > 0
          ? importTimberdoodlePdf(sqlite, profileId, pdfBuffer, { filename })
          : useBundledFixture
            ? await importBundledFixturePdf(sqlite, profileId, [AGENT_PKG_DIR, path.resolve(AGENT_PKG_DIR, '..', '..')])
            : { ok: false as const, error: 'Upload a Timberdoodle PDF or set useBundledFixture: true' };

      if (!imported.ok) return reply.code(400).send(imported);
      bridge.broadcastShellEvent({
        type: 'MCP_PROPOSAL_UPDATED',
        profileId,
        proposal: imported.importResult.proposal,
      });
      return { ok: true, importResult: imported.importResult };
    }
  );

  const handleCurriculumPropose = async (req: FastifyRequest, reply: FastifyReply) => {
    if (!allowParent(req, reply)) return;
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const profileId = resolveCurriculumProfile(body.profileId);
    if (!profileId) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
    const res = await curriculumMcp.invokeParentStore({
      profileId,
      commandText: typeof body.commandText === 'string' ? body.commandText : undefined,
      toolName: typeof body.toolName === 'string' ? body.toolName : undefined,
      args: body.args && typeof body.args === 'object' ? (body.args as Record<string, unknown>) : undefined,
    });
    if (!res.ok) return reply.code(400).send(res);
    const worksheetExtras =
      res.data && 'worksheetDetail' in res.data
        ? {
            worksheetDetail: res.data.worksheetDetail,
            ...('fastTrackWorksheetDraft' in res.data
              ? { fastTrackWorksheetDraft: res.data.fastTrackWorksheetDraft }
              : {}),
            summary: res.data.summary,
            mcpCalls: res.data.mcpCalls,
          }
        : {};
    return {
      ok: true,
      proposal: res.proposal,
      ...(res.data ? { data: res.data } : {}),
      ...worksheetExtras,
    };
  };

  server.post(`${prefix}/curriculum/mcp/propose`, handleCurriculumPropose);
  server.post(`${prefix}/curriculum/propose`, handleCurriculumPropose);

  const handleCurriculumApply = async (
    req: FastifyRequest<{ Params: { proposalId: string } }>,
    reply: FastifyReply
  ) => {
    if (!allowParent(req, reply)) return;
    const res = applyStagedProposal(sqlite, req.params.proposalId, {
      broadcastShellEvent: (event) => bridge.broadcastShellEvent(event),
    });
    if (!res.ok) return reply.code(res.code ?? 400).send({ ok: false, error: res.error });
    return { ok: true, proposal: res.proposal, plan: res.plan };
  };

  server.post<{ Params: { proposalId: string } }>(
    `${prefix}/curriculum/mcp/proposals/:proposalId/apply`,
    handleCurriculumApply
  );
  server.post<{ Params: { proposalId: string } }>(
    `${prefix}/curriculum/proposals/:proposalId/apply`,
    handleCurriculumApply
  );

  const handleCurriculumCancel = async (
    req: FastifyRequest<{ Params: { proposalId: string } }>,
    reply: FastifyReply
  ) => {
    if (!allowParent(req, reply)) return;
    const pid = proposalProfile(sqlite, req.params.proposalId);
    const res = cancelProposal(sqlite, req.params.proposalId);
    if (!res.ok) return reply.code(res.code ?? 400).send({ ok: false, error: res.error });
    if (pid) {
      bridge.broadcastShellEvent({ type: 'MCP_PROPOSAL_UPDATED', profileId: pid, proposal: null });
    }
    return { ok: true, proposal: res.proposal };
  };

  server.post<{ Params: { proposalId: string } }>(
    `${prefix}/curriculum/mcp/proposals/:proposalId/cancel`,
    handleCurriculumCancel
  );
  server.post<{ Params: { proposalId: string } }>(
    `${prefix}/curriculum/proposals/:proposalId/cancel`,
    handleCurriculumCancel
  );
}

mountParentCurriculumRoutes(kidServer, '/api/kid/parent', true);
mountParentCurriculumRoutes(adminServer, '/api/admin', false);

function mountParentEmuBrowserRoutes(server: FastifyInstance, prefix: string, parentGate: boolean): void {
  const allowParent = (req: FastifyRequest, reply: FastifyReply, allowQueryToken = false): boolean => {
    if (!parentGate) return true;
    return requireParent(req, reply, allowQueryToken);
  };

  server.get<{ Querystring: { console?: string; q?: string; refresh?: string } }>(
    `${prefix}/emubrowser/catalog`,
    async (req, reply) => {
      if (!allowParent(req, reply)) return;
      const forceRefresh = req.query?.refresh === '1' || req.query?.refresh === 'true';
      return emuBrowserService.getCatalog({
        consoleId: req.query?.console,
        q: req.query?.q,
        forceRefresh,
      });
    }
  );

  server.get<{ Querystring: { path?: string; token?: string } }>(
    `${prefix}/emubrowser/cover`,
    async (req, reply) => {
      if (!allowParent(req, reply, true)) return;
      const coverPath = String(req.query?.path ?? '').trim();
      if (!coverPath) {
        return reply.code(400).send({ ok: false, error: 'Missing cover path query parameter' });
      }
      try {
        const asset = await emuBrowserService.getCachedEmuBrowserCover(coverPath);
        reply.header('Content-Type', asset.contentType);
        reply.header('Cache-Control', 'public, max-age=86400');
        return reply.send(asset.buffer);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Cover unavailable';
        const isBadPath = /invalid|must start with|traversal|unsafe|unsupported|unexpected|fragment|malformed/i.test(msg);
        return reply.code(isBadPath ? 400 : 404).send({ ok: false, error: msg });
      }
    }
  );

  server.post<{
    Body?: {
      token?: string;
      pagePath?: string;
      economyTier?: EconomyTier;
      unlockCostCoins?: number;
      earnCoinsPer15Min?: number;
      titleOverride?: string;
      slugOverride?: string;
    };
  }>(`${prefix}/emubrowser/install`, async (req, reply) => {
    if (!allowParent(req, reply)) return;
    try {
      const { token: _token, ...payload } = req.body ?? {};
      const result = await emuBrowserService.installEmuBrowserGame({
        pagePath: String(payload.pagePath ?? ''),
        ...(payload.economyTier ? { economyTier: payload.economyTier } : {}),
        ...(typeof payload.unlockCostCoins === 'number' ? { unlockCostCoins: payload.unlockCostCoins } : {}),
        ...(typeof payload.earnCoinsPer15Min === 'number' ? { earnCoinsPer15Min: payload.earnCoinsPer15Min } : {}),
        ...(payload.titleOverride ? { titleOverride: payload.titleOverride } : {}),
        ...(payload.slugOverride ? { slugOverride: payload.slugOverride } : {}),
      });
      return result;
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to install EmuBrowser game',
      });
    }
  });

  server.post<{ Body?: { token?: string; slug?: string } }>(
    `${prefix}/emubrowser/uninstall`,
    async (req, reply) => {
      if (!allowParent(req, reply)) return;
      const slug = String(req.body?.slug ?? '').trim();
      const result = await emuBrowserService.uninstallEmuBrowserGame(slug, { allowAnySideloaded: false });
      if (!result.ok) {
        return reply.code(result.status).send({ ok: false, error: result.error });
      }
      return result;
    }
  );
}

mountParentEmuBrowserRoutes(kidServer, '/api/kid/parent', true);
mountParentEmuBrowserRoutes(kidServer, '/api/parent', true);
mountParentEmuBrowserRoutes(adminServer, '/api/admin', false);

// ===========================================================================
// Printers (CUPS Driverless) & Live Child Activity Engine Routes
// ===========================================================================

const REMOTE_DESKTOP_SCRIPT_CANDIDATES = [
  '/usr/local/libexec/xploreos/remote-desktop.sh',
  '/usr/libexec/xploreos/remote-desktop.sh',
];
const PARENT_PEEK_PNG_PATH = '/tmp/xploreos-parent-peek.png';
const SNAPSHOT_CACHE_TTL_MS = 5000;
const KID_PRINT_MAX_PER_HOUR = 5;
let lastSnapshotAtMs = 0;
let snapshotInFlight: Promise<Buffer | null> | null = null;

function findRemoteDesktopScript(): string | null {
  if (process.platform !== 'linux') return null;
  for (const candidate of REMOTE_DESKTOP_SCRIPT_CANDIDATES) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

async function captureParentPeekSnapshot(): Promise<Buffer | null> {
  const scriptPath = findRemoteDesktopScript();
  if (!scriptPath) return null;
  const nowMs = Date.now();
  if (nowMs - lastSnapshotAtMs < SNAPSHOT_CACHE_TTL_MS && existsSync(PARENT_PEEK_PNG_PATH)) {
    try {
      const cached = await fs.readFile(PARENT_PEEK_PNG_PATH);
      if (cached.length > 0) return cached;
    } catch {
      // Fall through to capture fresh snapshot
    }
  }
  if (!snapshotInFlight) {
    snapshotInFlight = new Promise<Buffer | null>((resolve) => {
      execFile(scriptPath, ['screenshot', PARENT_PEEK_PNG_PATH], { timeout: 8000 }, async (err) => {
        if (err || !existsSync(PARENT_PEEK_PNG_PATH)) {
          resolve(null);
          return;
        }
        try {
          const buf = await fs.readFile(PARENT_PEEK_PNG_PATH);
          lastSnapshotAtMs = Date.now();
          resolve(buf.length > 0 ? buf : null);
        } catch {
          resolve(null);
        }
      });
    }).finally(() => {
      snapshotInFlight = null;
    });
  }
  return snapshotInFlight;
}

function buildLiveActivityForChild(childId: string) {
  const isCurrentSession = childId === sessionChildId;
  return activityTracker!.getLiveActivity(childId, {
    childName: getChild(sqlite, childId)?.displayName,
    activePlaySession: isCurrentSession ? economy.getActivePlaySession() : null,
    openWindows: isCurrentSession ? swayIpc.getCachedWindows() : [],
    screenSnapshotAvailable: Boolean(findRemoteDesktopScript()),
  });
}

// Kid Loopback (:4000) — Activity Heartbeat & Safe Printing
kidServer.post('/api/kid/activity/heartbeat', async (req) => {
  const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
  const childId = sessionChildId;
  const rawProgress =
    body.activeWorksheetProgress && typeof body.activeWorksheetProgress === 'object'
      ? (body.activeWorksheetProgress as Record<string, unknown>)
      : null;

  const live = activityTracker!.recordHeartbeat({
    childId,
    childName: getChild(sqlite, childId)?.displayName,
    surface: (body.surface ?? body.activeSurface) as ChildActiveSurface | undefined,
    activeAppSlug: typeof body.activeAppSlug === 'string' ? body.activeAppSlug : null,
    activeAppTitle: typeof body.activeAppTitle === 'string' ? body.activeAppTitle : undefined,
    activeDetail: typeof body.activeDetail === 'string' ? body.activeDetail : null,
    activeWorksheetId: typeof body.activeWorksheetId === 'string' ? body.activeWorksheetId : null,
    activeWorksheetProgress:
      rawProgress && Number.isFinite(Number(rawProgress.filled)) && Number.isFinite(Number(rawProgress.total))
        ? { filled: Number(rawProgress.filled), total: Number(rawProgress.total) }
        : null,
    activeGameTitle: typeof body.activeGameTitle === 'string' ? body.activeGameTitle : null,
    playSessionRemainingSec:
      typeof body.playSessionRemainingSec === 'number' && Number.isFinite(body.playSessionRemainingSec)
        ? body.playSessionRemainingSec
        : null,
    openWindowsCount:
      typeof body.openWindowsCount === 'number' && Number.isFinite(body.openWindowsCount)
        ? body.openWindowsCount
        : undefined,
    openWindowTitles: Array.isArray(body.openWindowTitles)
      ? body.openWindowTitles.map(String)
      : undefined,
    idleSeconds:
      typeof body.idleSeconds === 'number' && Number.isFinite(body.idleSeconds)
        ? body.idleSeconds
        : undefined,
    screenSnapshotAvailable: Boolean(findRemoteDesktopScript()),
  });

  return { ok: true, live };
});

kidServer.get('/api/kid/printers/status', async () => {
  const status = await printerService.getStatus();
  const ready = status.cupsActive && (status.defaultPrinter !== null || status.printers.length > 0);
  return {
    ok: true,
    ready,
    defaultPrinter: status.defaultPrinter,
    cupsActive: status.cupsActive,
  };
});

kidServer.post<{ Params: { id: string } }>('/api/kid/print/worksheet/:id', async (req, reply) => {
  const childId = sessionChildId;
  const ws = getWorksheetKidSafe(sqlite, req.params.id);
  if (!ws || ws.childId !== childId) {
    return reply.code(404).send({ ok: false, error: 'Worksheet not found' });
  }

  const recentKidPrints = activityTracker!.countRecentEvents(
    childId,
    'print',
    'kid_print_worksheet',
    60 * 60 * 1000
  );
  if (recentKidPrints >= KID_PRINT_MAX_PER_HOUR) {
    return reply.code(429).send({
      ok: false,
      error: `Print limit reached (max ${KID_PRINT_MAX_PER_HOUR} worksheets per hour). Ask a grown-up for more copies.`,
    });
  }

  // STRICTLY ZERO answer keys for kid printouts!
  const compiled = await worksheetService.compilePrintablePdf(req.params.id, false);
  if (!compiled) {
    return reply.code(404).send({ ok: false, error: 'Worksheet PDF is not ready to print' });
  }

  const printRes = await printerService.printPdfBuffer(compiled.pdfBytes, {
    title: ws.title,
    copies: 1,
  });
  if (!printRes.ok) {
    return reply.code(503).send({
      ok: false,
      error: printRes.error || 'Could not send worksheet to printer',
      printer: printRes.printer,
    });
  }

  activityTracker!.recordEvent({
    childId,
    category: 'print',
    action: 'kid_print_worksheet',
    title: `Printed ${ws.title}`,
    detail: printRes.printer ? `Sent to ${printRes.printer}` : 'Sent to default printer',
    appSlug: 'xplore-preview',
    metadata: {
      worksheetId: ws.id,
      jobId: printRes.jobId,
      printer: printRes.printer,
      includeKey: false,
    },
  });

  return {
    ok: true,
    jobId: printRes.jobId,
    printer: printRes.printer,
  };
});

function mountParentPrintersAndActivityRoutes(
  server: FastifyInstance,
  prefix: string,
  parentGate: boolean
): void {
  const allowParent = (
    req: FastifyRequest,
    reply: FastifyReply,
    allowQueryToken = false
  ): boolean => {
    if (!parentGate) return true;
    return requireParent(req, reply, allowQueryToken);
  };

  const resolveChild = (requested: unknown): string | null => {
    if (typeof requested !== 'string' || !requested.trim()) return sessionChildId;
    const trimmed = requested.trim();
    return isChildId(sqlite, trimmed) ? trimmed : null;
  };

  server.get(`${prefix}/printers`, async (req, reply) => {
    if (!allowParent(req, reply)) return;
    const status = await printerService.getStatus();
    return { ok: true, ...status };
  });

  server.post(`${prefix}/printers/setup`, async (req, reply) => {
    if (!allowParent(req, reply)) return;
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const res = await printerService.autoSetupPrinters({
      uri: typeof body.uri === 'string' ? body.uri : undefined,
      name: typeof body.name === 'string' ? body.name : undefined,
    });
    if (!res.ok) {
      return reply.code(400).send(res);
    }
    return res;
  });

  server.post(`${prefix}/printers/default`, async (req, reply) => {
    if (!allowParent(req, reply)) return;
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const name = typeof body.name === 'string' ? body.name : '';
    const res = await printerService.setDefaultPrinter(name);
    if (!res.ok) {
      return reply.code(400).send(res);
    }
    return res;
  });

  server.post(`${prefix}/printers/test-page`, async (req, reply) => {
    if (!allowParent(req, reply)) return;
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const printer = typeof body.printer === 'string' ? body.printer : undefined;
    const res = await printerService.printTestPage(printer);
    if (!res.ok) {
      return reply.code(400).send(res);
    }
    return res;
  });

  server.post<{ Params: { id: string } }>(
    `${prefix}/printers/print-worksheet/:id`,
    async (req, reply) => {
      if (!allowParent(req, reply)) return;
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const detail = getWorksheetAdminDetail(sqlite, req.params.id);
      if (!detail) {
        return reply.code(404).send({ ok: false, error: 'Worksheet not found' });
      }
      const includeKey =
        body.includeKey === true || body.includeKey === 'true' || body.includeKey === 1;
      const printer =
        typeof body.printer === 'string' && body.printer.trim() ? body.printer.trim() : undefined;
      const copies = body.copies !== undefined ? Number(body.copies) : 1;

      const compiled = await worksheetService.compilePrintablePdf(req.params.id, includeKey);
      if (!compiled) {
        return reply.code(404).send({ ok: false, error: 'Worksheet PDF not found' });
      }

      const printRes = await printerService.printPdfBuffer(compiled.pdfBytes, {
        title: includeKey ? `${detail.worksheet.title} (Answer Key)` : detail.worksheet.title,
        printer,
        copies,
      });
      if (!printRes.ok) {
        return reply.code(400).send({
          ok: false,
          error: printRes.error || 'Failed to print worksheet',
          printer: printRes.printer,
        });
      }

      activityTracker!.recordEvent({
        childId: detail.worksheet.childId,
        category: 'print',
        action: 'parent_print_worksheet',
        title: `Printed ${detail.worksheet.title}${includeKey ? ' (+ Answer Key)' : ''}`,
        detail: printRes.printer ? `Sent to ${printRes.printer}` : 'Sent to default printer',
        appSlug: 'xplore-preview',
        metadata: {
          worksheetId: detail.worksheet.id,
          jobId: printRes.jobId,
          printer: printRes.printer,
          includeKey,
          copies: Math.max(1, Math.min(5, Math.floor(Number(copies) || 1))),
        },
      });

      return {
        ok: true,
        jobId: printRes.jobId,
        printer: printRes.printer,
        includeKey,
      };
    }
  );

  server.get<{ Querystring: { childId?: string; profileId?: string } }>(
    `${prefix}/activity/live`,
    async (req, reply) => {
      if (!allowParent(req, reply)) return;
      const childId = resolveChild(req.query?.childId ?? req.query?.profileId);
      if (!childId) {
        return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
      }
      const live = buildLiveActivityForChild(childId);
      const { entries, summary } = activityTracker!.getActivityFeed(childId, { limit: 10 });
      return { ok: true, childId, live, entries, summary };
    }
  );

  server.get<{
    Querystring: { childId?: string; profileId?: string; category?: string; limit?: string; search?: string };
  }>(`${prefix}/activity/log`, async (req, reply) => {
    if (!allowParent(req, reply)) return;
    const childId = resolveChild(req.query?.childId ?? req.query?.profileId);
    if (!childId) {
      return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
    }
    const live = buildLiveActivityForChild(childId);
    const limit = req.query?.limit !== undefined ? Number(req.query.limit) : 100;
    const { entries, summary } = activityTracker!.getActivityFeed(childId, {
      category: typeof req.query?.category === 'string' ? req.query.category : undefined,
      limit: Number.isFinite(limit) ? limit : 100,
      search: typeof req.query?.search === 'string' ? req.query.search : undefined,
    });
    return { ok: true, childId, live, entries, summary };
  });

  server.get(`${prefix}/activity/snapshot.png`, async (req, reply) => {
    if (!allowParent(req, reply, true)) return;
    const png = await captureParentPeekSnapshot();
    if (!png) {
      return reply.code(404).send({ ok: false, error: 'Live screen snapshot is unavailable' });
    }
    reply.header('Content-Type', 'image/png');
    reply.header('Cache-Control', 'no-store');
    return reply.send(png);
  });
}

mountParentPrintersAndActivityRoutes(kidServer, '/api/kid/parent', true);
mountParentPrintersAndActivityRoutes(adminServer, '/api/admin', false);

function sendParentSession(reply: { header: (k: string, v: string) => void }, token: string): void {
  reply.header(
    'set-cookie',
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=43200`
  );
}

adminServer.get('/api/admin/auth/status', async () => {
  return {
    ok: true,
    mustChangePin: systemControls.mustChangePin(),
    https: true,
    tls: deviceTls,
  };
});

adminServer.get('/api/admin/health', async () => ({
  ok: true,
  status: 'ok',
  dualStack: adminBindHost === '::',
  bindHost: adminBindHost,
  adminPort: ADMIN_PORT,
  certSans: deviceTls.sans ?? [],
}));

adminServer.get('/api/admin/tls/cert.pem', async (_req, reply) => {
  reply.header('Content-Type', 'application/x-pem-file');
  reply.header('Content-Disposition', 'attachment; filename="xploreos-admin.crt"');
  return reply.send(tlsMaterial.cert);
});

adminServer.get('/api/admin/tls/cert.crt', async (_req, reply) => {
  reply.header('Content-Type', 'application/x-pem-file');
  reply.header('Content-Disposition', 'attachment; filename="xploreos-admin.crt"');
  return reply.send(tlsMaterial.cert);
});

adminServer.post<{ Body?: { pin?: string } }>('/api/admin/session', async (req, reply) => {
  if (systemControls.mustChangePin()) {
    return reply.code(409).send({
      ok: false,
      mustChangePin: true,
      code: 'PIN_CHANGE_REQUIRED',
      error: 'Choose a new Parent PIN before signing in',
    });
  }
  const gate = pinAttempts.check();
  if (!gate.ok) {
    return reply.code(429).send({ ok: false, error: 'Too many PIN tries. Wait a minute and try again.' });
  }
  if (!systemControls.verifyPin(req.body?.pin)) {
    pinAttempts.fail();
    return reply.code(401).send({ ok: false, error: 'Incorrect Parent PIN' });
  }
  pinAttempts.succeed();
  const token = createSessionToken(adminSessionSecret, 12 * 60 * 60 * 1000);
  sendParentSession(reply, token);
  return { ok: true, token, mustChangePin: false };
});

adminServer.post<{ Body?: { newPin?: string } }>('/api/admin/pin/first-run', async (req, reply) => {
  if (!systemControls.mustChangePin()) {
    return reply.code(400).send({ ok: false, error: 'Parent PIN is already set' });
  }
  const res = systemControls.setPin(req.body?.newPin);
  if (!res.ok) return reply.code(400).send({ ok: false, error: res.error ?? 'Invalid PIN' });
  revokeParentTokens();
  const token = createSessionToken(adminSessionSecret, 12 * 60 * 60 * 1000);
  sendParentSession(reply, token);
  return { ok: true, token, mustChangePin: false };
});

// Accept raw ZIP/PDF binary and multipart/form-data cleanly with zero extra npm deps
adminServer.addContentTypeParser(
  ['application/zip', 'application/pdf', 'application/octet-stream', 'multipart/form-data'],
  { parseAs: 'buffer' },
  (_req, body, done) => {
    done(null, body);
  }
);

// Stateless Streamable HTTP MCP Endpoint (fresh McpServer + Transport per request!)
adminServer.post('/mcp', async (req, reply) => {
  // Normalize Accept header so simple JSON-RPC POST clients also succeed alongside full MCP clients
  const currentAccept = String(req.raw.headers.accept ?? '');
  if (!currentAccept.includes('application/json') || !currentAccept.includes('text/event-stream')) {
    req.raw.headers.accept = 'application/json, text/event-stream';
  }

  const server = createXploreOsMcpServer(bridge, economy);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  reply.hijack();
  reply.raw.on('close', () => {
    void transport.close();
    void server.close();
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req.raw, reply.raw, req.body);
  } catch (err) {
    console.error('[xploreos-mcp] Error handling MCP request:', err);
    if (!reply.raw.headersSent) {
      reply.raw.writeHead(500, { 'Content-Type': 'application/json' });
      reply.raw.end(
        JSON.stringify({
          jsonrpc: '2.0',
          error: { code: -32603, message: 'Internal MCP server error' },
          id: null,
        })
      );
    }
  }
});

adminServer.route({
  method: ['GET', 'DELETE'],
  url: '/mcp',
  handler: async (_req, reply) => {
    return reply.code(405).send({
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Method not allowed on stateless MCP endpoint; use POST /mcp' },
      id: null,
    });
  },
});

adminServer.get<{ Params: { filename: string } }>('/media/mail/:filename', async (req, reply) => {
  const file = await serveMailMediaFile(req.params.filename);
  if (!file) return reply.code(404).send({ ok: false, error: 'Mail media not found' });
  reply.header('Content-Type', file.contentType);
  return reply.send(file.buffer);
});

adminServer.get<{ Params: { filename: string } }>('/media/grokbot/:filename', async (req, reply) => {
  const file = await serveGrokbotMediaFile(req.params.filename);
  if (!file) return reply.code(404).send({ ok: false, error: 'Buddy media not found' });
  reply.header('Content-Type', file.contentType);
  return reply.send(file.buffer);
});

adminServer.get<{ Querystring: { profileId?: string } }>('/api/admin/overview', async (req) => {
  const requested = req.query?.profileId;
  const focusId = requested && isChildId(sqlite, requested) ? requested : sessionChildId;
  const policies = bridge.getPolicies();
  const stOverrides = {
    freeExploreMode: policies.freeExploreMode,
    bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs,
  };
  const children = listChildren(sqlite).map((child) => ({
    ...child,
    screenTime: screenTime.status(child.id, policies.bedtimeStart, policies.bedtimeEnd, new Date(), stOverrides),
    balance: withEconomyChild(child.id, () => bridge.getPiggyBankBalance()),
  }));
  const focused = withEconomyChild(focusId, () => {
    const piggyBank = bridge.getPiggyBankStatus();
    return {
      balance: piggyBank.balance,
      piggyBank,
      ledger: bridge.getRecentLedger(30),
    };
  });
  const [telemetrySummary, tailscale, systemTelemetry, windows, grokbotSessionStatus] = await Promise.all([
    withEconomyChild(focusId, () => bridge.getTelemetrySummary()),
    tailscaleService.getStatus(deviceTls.sans ?? []),
    collectSystemTelemetry(),
    swayIpc.listExternalWindows(),
    grokbotSession.getStatus(),
  ]);
  const thermal = systemTelemetry.thermal ?? (await telemetryService.getThermalTelemetry());
  return {
    ...focused,
    activeProfileId: focusId,
    children,
    frozenSession: economy.getFrozenSession(),
    activePlaySession: economy.getActivePlaySession(),
    apps: bridge.listApps(),
    contacts: bridge.listContacts(),
    quarantine: bridge.listQuarantineQueue(),
    policies,
    deviceStatus: bridge.getDeviceStatus(),
    deviceControls: systemControls.getState(policies.maxVolumePercent),
    telemetry: telemetrySummary,
    systemTelemetry,
    thermal,
    tailscale,
    dictation: dictationService!.getState(),
    windows,
    overrides: {
      freeExploreMode: policies.freeExploreMode,
      bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs,
      unlockedSlugs: economy.getUnlockedSlugs(),
      pinLockedOut: pinAttempts.isLocked(),
    },
    systemLogs: [...systemAuditLogs].reverse().slice(0, 100),
    grokbot: grokbotBridge.getOverviewSummary(focusId),
    grokbotSession: grokbotSessionStatus,
    aiConfig: compassSkillInjector.getConfig(),
    mcpAudit: curriculumMcp.listAuditLog(focusId, 60),
    mustChangePin: systemControls.mustChangePin(),
    tls: deviceTls,
  };
});

adminServer.post<{
  Body?: {
    displayName?: string;
    avatarUrl?: string;
    theme?: string;
    visualTheme?: string;
    macKeyboardMode?: boolean;
    dailyLimitMinutes?: number;
  };
}>('/api/admin/children', async (req, reply) => {
  const created = createChild(sqlite, req.body ?? {}, bridge.listApps().map((app) => app.slug));
  if (!created.ok) return reply.code(400).send(created);
  grokbotBridge.setActiveProfile(created.child.id);
  grokbotBridge.setActiveProfile(sessionChildId);
  return { ok: true, child: created.child };
});

adminServer.patch<{
  Params: { id: string };
  Body?: {
    displayName?: string;
    avatarUrl?: string;
    theme?: string;
    visualTheme?: string;
    macKeyboardMode?: boolean;
    dailyLimitMinutes?: number;
    grokbotAgentId?: string | null;
    grokbotDisplayName?: string | null;
  };
}>('/api/admin/children/:id', async (req, reply) => {
  const updated = updateChild(sqlite, req.params.id, req.body ?? {});
  if (!updated.ok) return reply.code(400).send(updated);
  if (req.params.id === sessionChildId) {
    broadcastScreenTime(req.params.id);
    if (typeof req.body?.macKeyboardMode === 'boolean') {
      const policies = bridge.updatePolicies({ macKeyboardMode: updated.child.macKeyboardMode });
      bridge.broadcastShellEvent({ type: 'POLICIES_UPDATED', policies });
      await systemControls.applyMacKeyboardMode(updated.child.macKeyboardMode, true);
    }
  }
  bridge.broadcastShellEvent({
    type: 'PROFILE_UPDATED',
    profileId: req.params.id,
    theme: updated.child.theme,
    visualTheme: updated.child.visualTheme,
    macKeyboardMode: updated.child.macKeyboardMode,
    displayName: updated.child.displayName,
    avatarUrl: updated.child.avatarUrl,
    grokbotAgentId: updated.child.grokbotAgentId ?? null,
    grokbotDisplayName: updated.child.grokbotDisplayName ?? null,
  });
  return { ok: true, child: updated.child };
});

adminServer.delete<{ Params: { id: string } }>('/api/admin/children/:id', async (req, reply) => {
  const result = performDeleteChild(req.params.id);
  if (!result.ok) return reply.code(result.statusCode ?? 400).send(result);
  return result;
});

adminServer.get<{ Querystring: { profileId?: string } }>('/api/admin/store', async (req) => {
  const profileId =
    req.query?.profileId && isChildId(sqlite, req.query.profileId) ? req.query.profileId : undefined;
  return { ok: true, ...rewardStore.getSnapshot({ profileId, includeInactive: true }) };
});

adminServer.post<{
  Body?: {
    title?: string;
    description?: string;
    priceCoins?: number;
    category?: string;
    icon?: string;
    active?: boolean;
    repeatable?: boolean;
  };
}>('/api/admin/store/items', async (req, reply) => {
  const created = rewardStore.createItem(req.body ?? {});
  if (!created.ok) return reply.code(400).send(created);
  bridge.broadcastShellEvent({ type: 'STORE_UPDATED', action: 'item_created' });
  return created;
});

adminServer.patch<{
  Params: { id: string };
  Body?: {
    title?: string;
    description?: string;
    priceCoins?: number;
    category?: string;
    icon?: string;
    active?: boolean;
    repeatable?: boolean;
  };
}>('/api/admin/store/items/:id', async (req, reply) => {
  const updated = rewardStore.updateItem(req.params.id, req.body ?? {});
  if (!updated.ok) return reply.code(updated.statusCode ?? 400).send(updated);
  bridge.broadcastShellEvent({ type: 'STORE_UPDATED', action: 'item_updated' });
  return updated;
});

adminServer.delete<{ Params: { id: string } }>('/api/admin/store/items/:id', async (req, reply) => {
  const deleted = rewardStore.deleteItem(req.params.id);
  if (!deleted.ok) return reply.code(deleted.statusCode ?? 400).send(deleted);
  bridge.broadcastShellEvent({ type: 'STORE_UPDATED', action: 'item_deleted' });
  return deleted;
});

adminServer.post<{
  Params: { id: string };
  Body?: { action?: 'fulfill' | 'refund' };
}>('/api/admin/store/redemptions/:id', async (req, reply) => {
  const action = req.body?.action;
  if (action !== 'fulfill' && action !== 'refund') {
    return reply.code(400).send({ ok: false, error: 'Action must be "fulfill" or "refund".' });
  }
  const resolved = rewardStore.resolveRedemption({
    id: req.params.id,
    action,
    creditCoins: (profileId, delta, reasonType, note) =>
      withEconomyChild(profileId, () => bridge.addLedgerEntry(delta, reasonType, note)),
  });
  if (!resolved.ok) return reply.code(resolved.statusCode ?? 400).send(resolved);
  if (action === 'refund' && typeof resolved.balance === 'number') {
    bridge.broadcastShellEvent({
      type: 'COINS_UPDATED',
      balance: resolved.balance,
      delta: resolved.redemption.priceCoins,
      note: `Refund: ${resolved.redemption.itemTitle}`,
      profileId: resolved.redemption.profileId,
    });
  }
  bridge.broadcastShellEvent({
    type: 'STORE_UPDATED',
    profileId: resolved.redemption.profileId,
    action: action === 'refund' ? 'refunded' : 'fulfilled',
  });
  return resolved;
});

adminServer.put<{ Params: { id: string }; Body?: { slugs?: string[] } }>(
  '/api/admin/children/:id/apps',
  async (req, reply) => {
    const updated = setAllowedApps(
      sqlite,
      req.params.id,
      Array.isArray(req.body?.slugs) ? req.body.slugs : [],
      bridge.listApps().map((app) => app.slug)
    );
    if (!updated.ok) return reply.code(400).send(updated);
    bridge.broadcastShellEvent({ type: 'CATALOG_UPDATED' });
    return { ok: true, child: updated.child };
  }
);

adminServer.post<{ Params: { id: string }; Body?: { kind?: ScreenTimeGrantKind } }>(
  '/api/admin/children/:id/extend',
  async (req, reply) => {
    const outcome = applyTimeGrant(req.params.id, req.body?.kind, 'dashboard');
    if (!outcome.ok) return reply.code(outcome.statusCode).send(outcome.body);
    return outcome.body;
  }
);

adminServer.get<{ Querystring: { refresh?: string } }>('/api/admin/controls', async (req) => {
  if (req.query?.refresh === '1' || req.query?.refresh === 'true') {
    const controls = await systemControls.refreshFromSystem(true);
    return { ok: true, controls };
  }
  systemControls.refreshPowerState();
  return { ok: true, controls: systemControls.getState() };
});

adminServer.post<{
  Body?: { volumePercent?: number; delta?: number; muted?: boolean; toggleMute?: boolean };
}>('/api/admin/controls/volume', async (req) => {
  const controls = await applyVolumeMutation(req.body ?? {});
  return { ok: true, controls };
});

adminServer.post<{
  Body?: {
    brightnessPercent?: number;
    delta?: number;
    keyboardBacklightPercent?: number;
    keyboardDelta?: number;
  };
}>('/api/admin/controls/brightness', async (req) => {
  const controls = await applyBrightnessMutation(req.body ?? {});
  return { ok: true, controls };
});

adminServer.post('/api/admin/controls/wifi/scan', async () => {
  const networks = await systemControls.scanWifi();
  return { ok: true, networks, controls: systemControls.getState() };
});

adminServer.post<{ Body?: { ssid?: string; password?: string } }>(
  '/api/admin/controls/wifi/connect',
  async (req, reply) => {
    const ssid = String(req.body?.ssid ?? '').trim();
    if (!ssid) {
      return reply.code(400).send({ ok: false, error: 'Wi-Fi SSID is required' });
    }
    const result = await systemControls.connectWifi(ssid, req.body?.password);
    if (!result.ok) {
      return reply.code(400).send({
        ok: false,
        error: result.error ?? 'Unable to connect to Wi-Fi network',
        controls: result.controls,
      });
    }
    bridge.broadcastShellEvent({ type: 'DEVICE_CONTROLS_UPDATED', controls: result.controls });
    return { ok: true, controls: result.controls };
  }
);

adminServer.post<{ Body?: { enabled?: boolean } }>(
  '/api/admin/controls/wifi/toggle',
  async (req, reply) => {
    if (typeof req.body?.enabled !== 'boolean') {
      return reply.code(400).send({ ok: false, error: 'enabled boolean is required' });
    }
    const controls = await systemControls.toggleWifi(req.body.enabled);
    bridge.broadcastShellEvent({ type: 'DEVICE_CONTROLS_UPDATED', controls });
    return { ok: true, controls };
  }
);

adminServer.put<{ Body?: { pin?: string } }>('/api/admin/controls/pin', async (req, reply) => {
  const res = systemControls.setPin(req.body?.pin);
  if (!res.ok) {
    return reply.code(400).send({ ok: false, error: res.error ?? 'Invalid PIN' });
  }
  revokeParentTokens();
  return { ok: true, pinProtected: true };
});

adminServer.get('/api/admin/grokbot/config', async () => {
  return { ok: true, config: grokbotBridge.getPublicConfig() };
});

adminServer.put<{ Body: GrokbotConfigUpdateInput }>('/api/admin/grokbot/config', async (req, reply) => {
  try {
    const config = await grokbotBridge.updateConfig(req.body ?? {});
    return { ok: true, config };
  } catch (err) {
    return reply.code(400).send({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to update AI Buddy config',
    });
  }
});

adminServer.get<{ Querystring: { profileId?: string } }>(
  '/api/admin/grokbot/agents',
  async (req, reply) => {
    const focusId =
      req.query?.profileId && isChildId(sqlite, req.query.profileId)
        ? req.query.profileId
        : sessionChildId;
    try {
      const result = await grokbotBridge.listParentAgents(focusId);
      return { ok: true, ...result };
    } catch (err) {
      const cfg = grokbotBridge.getPublicConfig();
      const needsAuth = cfg.mode === 'live' && !cfg.hasCredentials;
      return reply.code(needsAuth ? 200 : 400).send({
        ok: false,
        needsAuth,
        mode: cfg.mode,
        allowedAgentId: cfg.allowedAgentId,
        activeCompanion: grokbotBridge.resolveEffectiveCompanion(focusId),
        cliAvailable: cfg.cliAvailable,
        cliVersion: cfg.cliVersion,
        agents: [],
        error: err instanceof Error ? err.message : 'Failed to list parent Grok Bot agents',
      });
    }
  }
);

adminServer.post<{ Body?: { profileId?: string } }>(
  '/api/admin/grokbot/agents',
  async (req, reply) => {
    const focusId =
      req.body?.profileId && isChildId(sqlite, req.body.profileId)
        ? req.body.profileId
        : sessionChildId;
    try {
      const result = await grokbotBridge.listParentAgents(focusId);
      return { ok: true, ...result };
    } catch (err) {
      const cfg = grokbotBridge.getPublicConfig();
      const needsAuth = cfg.mode === 'live' && !cfg.hasCredentials;
      return reply.code(needsAuth ? 200 : 400).send({
        ok: false,
        needsAuth,
        mode: cfg.mode,
        allowedAgentId: cfg.allowedAgentId,
        activeCompanion: grokbotBridge.resolveEffectiveCompanion(focusId),
        cliAvailable: cfg.cliAvailable,
        cliVersion: cfg.cliVersion,
        agents: [],
        error: err instanceof Error ? err.message : 'Failed to list parent Grok Bot agents',
      });
    }
  }
);

adminServer.get<{ Params: { ref: string } }>('/api/admin/grokbot/bots/:ref', async (req, reply) => {
  try {
    const result = await grokbotBridge.getRemoteBot(decodeURIComponent(req.params.ref));
    return { ok: true, ...result };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch AI companion';
    const status = /not found|no bot/i.test(msg) ? 404 : 400;
    return reply.code(status).send({ ok: false, error: msg });
  }
});

adminServer.post<{ Body?: GrokbotBotCreateInput }>('/api/admin/grokbot/bots', async (req, reply) => {
  try {
    const payload = (req.body ?? {}) as GrokbotBotCreateInput;
    if (payload.assignToProfileId && !isChildId(sqlite, payload.assignToProfileId)) {
      return reply.code(404).send({ ok: false, error: 'Child profile not found' });
    }
    const result = await grokbotBridge.createRemoteBot(payload);
    recordSystemLog('grokbot', 'info', `Created AI companion "${result.bot.name}" (${result.bot.agentId})`);
    return { ok: true, ...result };
  } catch (err) {
    return reply.code(400).send({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to create AI companion',
    });
  }
});

adminServer.patch<{ Params: { ref: string }; Body?: GrokbotBotUpdateInput }>(
  '/api/admin/grokbot/bots/:ref',
  async (req, reply) => {
    try {
      const result = await grokbotBridge.updateRemoteBot(
        decodeURIComponent(req.params.ref),
        (req.body ?? {}) as GrokbotBotUpdateInput
      );
      recordSystemLog('grokbot', 'info', `Updated AI companion "${result.bot.name}" (${result.bot.agentId})`);
      return { ok: true, ...result };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to update AI companion',
      });
    }
  }
);

adminServer.delete<{ Params: { ref: string } }>(
  '/api/admin/grokbot/bots/:ref',
  async (req, reply) => {
    try {
      const result = await grokbotBridge.deleteRemoteBot(decodeURIComponent(req.params.ref));
      recordSystemLog('grokbot', 'info', `Deleted AI companion "${result.deletedRef}"`);
      return { ok: true, ...result };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to delete AI companion',
      });
    }
  }
);

adminServer.post<{
  Body?: {
    profileId?: string;
    agentId?: string;
    displayName?: string;
    setAsDefault?: boolean;
    clearCustom?: boolean;
  };
}>('/api/admin/grokbot/assign', async (req, reply) => {
  try {
    const payload = req.body ?? {};
    if (payload.profileId && !isChildId(sqlite, payload.profileId)) {
      return reply.code(404).send({ ok: false, error: 'Child profile not found' });
    }
    const result = await grokbotBridge.assignBotToChild(payload);
    const child = payload.profileId ? getChild(sqlite, payload.profileId) : undefined;
    recordSystemLog(
      'grokbot',
      'info',
      `Assigned AI companion ${result.activeCompanion.agentId} for ${result.activeCompanion.profileId}`
    );
    return { ok: true, ...result, ...(child ? { child } : {}) };
  } catch (err) {
    return reply.code(400).send({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to assign AI companion',
    });
  }
});

adminServer.get('/api/admin/grokbot/skills', async (_req, reply) => {
  try {
    const result = await grokbotBridge.listRemoteSkills();
    return { ok: true, ...result };
  } catch (err) {
    const cfg = grokbotBridge.getPublicConfig();
    const needsAuth = cfg.mode === 'live' && !cfg.hasCredentials;
    return reply.code(needsAuth ? 200 : 400).send({
      ok: false,
      needsAuth,
      mode: cfg.mode,
      skills: [],
      error: err instanceof Error ? err.message : 'Failed to list Grok Bot skills',
    });
  }
});

adminServer.post<{ Body?: { agentId?: string; prompt?: string; profileId?: string } }>(
  '/api/admin/grokbot/test-send',
  async (req, reply) => {
    try {
      const focusId =
        req.body?.profileId && isChildId(sqlite, req.body.profileId)
          ? req.body.profileId
          : sessionChildId;
      const result = await grokbotBridge.sendParentTestPrompt({
        agentId: req.body?.agentId,
        prompt: String(req.body?.prompt ?? ''),
        profileId: focusId,
      });
      return result;
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to run companion test prompt',
      });
    }
  }
);

adminServer.get<{ Querystring: { limit?: string; profileId?: string } }>('/api/admin/grokbot/transcript', async (req) => {
  const limit = req.query?.limit ? Number(req.query.limit) : 100;
  const focusId = req.query?.profileId && isChildId(sqlite, req.query.profileId) ? req.query.profileId : sessionChildId;
  const messages = grokbotBridge.getMessages(Number.isFinite(limit) ? limit : 100, focusId);
  return {
    ok: true,
    messages,
    messageCount: grokbotBridge.getMessageCount(focusId),
  };
});

adminServer.delete<{ Querystring: { profileId?: string } }>('/api/admin/grokbot/transcript', async (req) => {
  const focusId = req.query?.profileId && isChildId(sqlite, req.query.profileId) ? req.query.profileId : sessionChildId;
  const prev = sessionChildId;
  if (focusId !== prev) grokbotBridge.setActiveProfile(focusId);
  const res = grokbotBridge.clearTranscript();
  if (focusId !== prev) bindGrokbotProfile(prev);
  return {
    ok: true,
    deleted: res.deletedCount,
    messages: res.messages,
  };
});

adminServer.get<{ Querystring: { force?: string } }>('/api/admin/grokbot/status', async (req) => {
  const forceProbe = req.query?.force === '1' || req.query?.force === 'true';
  const session = await grokbotSession.getStatus({ forceProbe });
  return { ok: true, session, ...session };
});

adminServer.post<{ Body?: { mode?: 'remote_stream' | 'local_display' } }>(
  '/api/admin/grokbot/auth/start',
  async (req, reply) => {
    const mode = req.body?.mode === 'local_display' ? 'local_display' : 'remote_stream';
    try {
      const session = await grokbotSession.startAuth(mode);
      return { ok: true, session, ...session };
    } catch (err) {
      return reply.code(500).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to start Grokbot sign-in session',
      });
    }
  }
);

adminServer.post('/api/admin/grokbot/auth/stop', async () => {
  const session = await grokbotSession.stopAuth();
  return { ok: true, session, ...session };
});

adminServer.post('/api/admin/grokbot/restart', async () => {
  const session = await grokbotSession.restartApp();
  return { ok: true, session, ...session };
});

adminServer.post('/api/admin/grokbot/reset', async () => {
  const session = await grokbotSession.resetSession();
  return { ok: true, session, ...session };
});

adminServer.post('/api/admin/grokbot/test-cli', async () => {
  const probe = await grokbotBridge.probeCli();
  const session = await grokbotSession.getStatus({ forceProbe: true, probeOverride: probe });
  return { ok: true, probe, session, ...session };
});

adminServer.post('/api/admin/grokbot/autofix', async (_req, reply) => {
  try {
    const res = await grokbotSession.autofix();
    return {
      ok: true,
      fixed: res.fixed,
      actionsTaken: res.actionsTaken,
      session: res.status,
      ...res.status,
    };
  } catch (err) {
    return reply.code(500).send({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to run GrokBot auto-fix',
    });
  }
});

adminServer.get('/api/admin/grokbot/skill-pack', async (_req, reply) => {
  try {
    return {
      ok: true,
      manifest: compassSkillInjector.loadManifest(true),
      config: compassSkillInjector.getConfig(),
    };
  } catch (err) {
    return reply.code(500).send({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to load Compass skill pack',
    });
  }
});

adminServer.patch<{ Body?: UpdateSkillPackPatch }>(
  '/api/admin/grokbot/skill-pack',
  async (req, reply) => {
    try {
      const res = await compassSkillInjector.updateSkillPack(req.body ?? {});
      recordSystemLog(
        'compass-skill-pack',
        'info',
        `Updated Compass skill pack (${res.config.enabledSkillModules.length} modules enabled)`
      );
      return res;
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to update Compass skill pack',
      });
    }
  }
);

adminServer.post<{ Body?: BotProvisionRequest }>(
  '/api/admin/grokbot/bots/provision',
  async (req, reply) => {
    try {
      const payload = (req.body ?? {}) as BotProvisionRequest;
      if (payload.assignToProfileId && !isChildId(sqlite, payload.assignToProfileId)) {
        return reply.code(404).send({ ok: false, error: 'Child profile not found' });
      }
      const result = await compassSkillInjector.provisionBot(payload);
      return result;
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to provision Compass bot',
      });
    }
  }
);

adminServer.post<{ Params: { id: string } }>(
  '/api/admin/grokbot/bots/:id/restore',
  async (req, reply) => {
    try {
      const result = await compassSkillInjector.restoreOriginalBot(decodeURIComponent(req.params.id));
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to restore original bot';
      return reply.code(/not found|no original/i.test(msg) ? 404 : 400).send({
        ok: false,
        error: msg,
      });
    }
  }
);

adminServer.post<{
  Body?: { botId?: string; prompt?: string; profileId?: string; hintAttemptCount?: number };
}>('/api/admin/grokbot/test-skill-pack', async (req, reply) => {
  try {
    const focusId =
      req.body?.profileId && isChildId(sqlite, req.body.profileId)
        ? req.body.profileId
        : sessionChildId;
    return await compassSkillInjector.testSkillPack({
      botId: req.body?.botId,
      prompt: req.body?.prompt,
      profileId: focusId,
      hintAttemptCount: req.body?.hintAttemptCount,
    });
  } catch (err) {
    return reply.code(400).send({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to test Compass skill pack',
    });
  }
});

adminServer.post<{ Body?: { agentId?: string; prompt?: string; profileId?: string } }>(
  '/api/admin/grokbot/test-prompt',
  async (req, reply) => {
    try {
      const focusId =
        req.body?.profileId && isChildId(sqlite, req.body.profileId)
          ? req.body.profileId
          : sessionChildId;
      const prompt = String(req.body?.prompt ?? '').trim() || 'Say hi in 1 short sentence';
      const result = await grokbotBridge.sendParentTestPrompt({
        agentId: req.body?.agentId,
        prompt,
        profileId: focusId,
      });
      return result;
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to run Compass test prompt',
      });
    }
  }
);

adminServer.post<{ Body?: { profile?: string } }>(
  '/api/admin/device/thermal-profile',
  async (req, reply) => {
    const parsed = ThermalProfileSchema.safeParse(req.body?.profile);
    if (!parsed.success) {
      return reply.code(400).send({
        ok: false,
        error: 'profile must be one of: quiet, balanced, cool',
      });
    }
    const thermal = await telemetryService.setThermalProfile(parsed.data);
    recordSystemLog('thermal', 'info', `Parent set thermal profile to ${parsed.data}`);
    bridge.broadcastShellEvent({ type: 'THERMAL_UPDATED', thermal });
    return { ok: true, thermal };
  }
);

adminServer.post<{ Body: { delta: number; note?: string; announceOnScreenTts?: boolean; profileId?: string } }>(
  '/api/admin/coins/adjust',
  async (req, reply) => {
    const delta = Number(req.body?.delta);
    if (!Number.isInteger(delta) || delta === 0) {
      return reply.code(400).send({ ok: false, error: 'delta must be a non-zero integer' });
    }
    const focusId =
      req.body?.profileId && isChildId(sqlite, req.body.profileId) ? req.body.profileId : economyChildId;
    const note = req.body?.note?.trim() || (delta > 0 ? 'Parent Bonus' : 'Parent Adjustment');
    const announce = req.body?.announceOnScreenTts ?? true;

    const balance = withEconomyChild(focusId, () =>
      bridge.addLedgerEntry(delta, delta > 0 ? 'PARENT_REWARD' : 'PARENT_DEDUCT', note)
    );
    bridge.broadcastShellEvent({
      type: 'COINS_UPDATED',
      balance,
      delta,
      note,
      announceTts: announce,
      profileId: focusId,
    });

    if (announce) {
      const msg = delta > 0 ? `+${delta} Magic Coins! ${note}` : `${delta} Coins: ${note}`;
      bridge.broadcastShellEvent({ type: 'SCREEN_BANNER', message: msg, speakTts: true });
      economy.speakOfflineTts(msg);
    }

    return { ok: true, balance, delta };
  }
);

adminServer.post<{ Body?: { bonusMinutes?: number } }>(
  '/api/admin/economy/resume-play',
  async (req) => {
    const bonusMinutes = Math.max(1, Number(req.body?.bonusMinutes ?? 15));
    const session = economy.resumePlaySession(bonusMinutes);
    if (session) {
      swayIpc.markWindowFrozen(session.appSlug, false);
      const extWin = swayIpc.getCachedWindows().find((w) => w.slug === session.appSlug);
      if (extWin) {
        await swayIpc.focusWindow({ id: extWin.id, workspace: extWin.workspace });
      }
    }
    recordSystemLog('overrides', 'info', `Resumed play session (+${bonusMinutes}m SIGCONT)`);
    bridge.broadcastShellEvent({ type: 'PLAY_RESUMED', session });
    return { ok: true, session, bonusMinutes };
  }
);

// ===========================================================================
// 2b. ADMIN MASTER OVERRIDES, DICTATION CONFIG, TAILSCALE & DYNAMIC TLS SANs
// ===========================================================================
adminServer.post<{ Body?: { profileId?: string } }>('/api/admin/overrides/clear-all', async (req) => {
  const result = await bridge.clearAllLocks!(req.body?.profileId);
  return { ok: true, ...result };
});

adminServer.post<{ Body?: { enabled?: boolean } }>('/api/admin/overrides/free-explore', async (req) => {
  const result = bridge.setFreeExploreMode!(Boolean(req.body?.enabled));
  return { ok: true, ...result };
});

adminServer.post<{ Body?: { overrideMinutes?: number } }>('/api/admin/overrides/bedtime', async (req) => {
  const mins = Math.max(0, Number(req.body?.overrideMinutes ?? 0));
  const result = bridge.setBedtimeOverride!(mins);
  return { ok: true, ...result };
});

adminServer.post<{ Body?: { profileId?: string; bonusMinutes?: number } }>(
  '/api/admin/overrides/dismiss-timeup',
  async (req) => {
    const targetId =
      req.body?.profileId && isChildId(sqlite, req.body.profileId) ? req.body.profileId : sessionChildId;
    const bonusMinutes = Math.max(5, Number(req.body?.bonusMinutes ?? 30));
    const policies = bridge.getPolicies();
    const st = screenTime.grantOverride({
      profileId: targetId,
      minutes: bonusMinutes,
      source: 'dashboard',
      bedtimeStart: policies.bedtimeStart,
      bedtimeEnd: policies.bedtimeEnd,
      overrides: {
        freeExploreMode: policies.freeExploreMode,
        bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs,
      },
    });
    recordSystemLog('overrides', 'info', `Dismissed TimeUp for ${targetId} (+${bonusMinutes}m)`);
    bridge.broadcastShellEvent({
      type: 'OVERRIDES_UPDATED',
      freeExploreMode: policies.freeExploreMode,
      bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs,
      unlockedSlugs: economy.getUnlockedSlugs(),
      dismissedTimeUp: true,
    });
    broadcastScreenTime(targetId);
    return { ok: true, screenTime: st };
  }
);

adminServer.post<{ Body?: { slug?: string; durationMinutes?: number } }>(
  '/api/admin/overrides/unlock-app',
  async (req) => {
    const slug = String(req.body?.slug ?? '*').trim() || '*';
    const durationMinutes = Math.max(1, Number(req.body?.durationMinutes ?? 60));
    const result = bridge.unlockAppOverride!(slug, durationMinutes);
    return { ok: true, ...result };
  }
);

adminServer.post<{ Body?: { slug?: string } }>('/api/admin/overrides/launch-app', async (req, reply) => {
  const slug = String(req.body?.slug ?? '').trim();
  const app = bridge.listApps().find((a) => a.slug === slug);
  if (!app) return reply.code(404).send({ ok: false, error: `App "${slug}" not found` });
  bridge.unlockAppOverride!(slug, 60);
  if (app.runner !== 'builtin') {
    const launched = await swayIpc.launchExternalApp(app, sessionChildId);
    if (launched.pid > 0) economy.setActivePlayPid(app.slug, launched.pid);
  }
  const windows = await swayIpc.listExternalWindows();
  const activeWorkspace = await swayIpc.getActiveWorkspace();
  bridge.broadcastShellEvent({ type: 'WINDOWS_UPDATED', windows, activeWorkspace });
  return { ok: true, slug, windows, activeWorkspace };
});

adminServer.post<{ Body?: { slug?: string; pid?: number; id?: string } }>(
  '/api/admin/overrides/close-app',
  async (req) => {
    await swayIpc.closeExternalApp({
      id: req.body?.id,
      slug: req.body?.slug,
      pid: typeof req.body?.pid === 'number' ? req.body.pid : undefined,
    });
    const windows = await swayIpc.listExternalWindows();
    const activeWorkspace = await swayIpc.getActiveWorkspace();
    bridge.broadcastShellEvent({ type: 'WINDOWS_UPDATED', windows, activeWorkspace });
    return { ok: true, windows, activeWorkspace };
  }
);

adminServer.post('/api/admin/overrides/clear-pin-lockout', async () => {
  pinAttempts.reset();
  recordSystemLog('overrides', 'info', 'Parent PIN attempt lockout cleared');
  return { ok: true, pinLockedOut: false };
});

adminServer.put<{ Body?: { hotkey?: DictationHotkey; mode?: DictationMode } }>(
  '/api/admin/dictation/config',
  async (req, reply) => {
    try {
      const policies = bridge.updatePolicies({
        ...(req.body?.hotkey ? { dictationHotkey: req.body.hotkey } : {}),
        ...(req.body?.mode ? { dictationMode: req.body.mode } : {}),
      });
      bridge.broadcastShellEvent({ type: 'POLICIES_UPDATED', policies });
      recordSystemLog(
        'dictation',
        'info',
        `Updated dictation config: hotkey=${policies.dictationHotkey}, mode=${policies.dictationMode}`
      );
      return { ok: true, policies, dictation: dictationService!.getState() };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Invalid dictation configuration',
      });
    }
  }
);

async function regenerateTlsWithNetworkSans(existingTs?: Awaited<ReturnType<typeof tailscaleService.getStatus>>) {
  if (!existingTs) tailscaleService.invalidateCache();
  const ts = existingTs ?? (await tailscaleService.getStatus(deviceTls.sans ?? [], { force: true }));
  const lanIp = systemControls.getLanIp();
  const netIps = collectLocalNetworkSanIps();
  const nextTls = await regenerateTls(TLS_DIR, {
    lanIp: lanIp && lanIp !== '127.0.0.1' ? lanIp : null,
    lanIps: netIps.lanIps,
    tailscaleIp: ts.tailnetIp ?? netIps.tailscaleIpv4,
    tailscaleIpv6: ts.tailnetIpv6 ?? netIps.tailscaleIpv6,
    tailscaleDns: ts.magicDnsName,
  });
  tlsMaterial = nextTls;
  deviceTls = describeCertificate(nextTls.cert);
  const rawServer = adminServer.server as unknown as {
    setSecureContext?: (opts: { key: Buffer; cert: Buffer }) => void;
  };
  if (typeof rawServer?.setSecureContext === 'function') {
    rawServer.setSecureContext({ key: nextTls.key, cert: nextTls.cert });
  }
  tailscaleService.invalidateCache();
  const updatedTailscale = await tailscaleService.getStatus(deviceTls.sans ?? [], { force: true });
  bridge.broadcastShellEvent({ type: 'TAILSCALE_UPDATED', tailscale: updatedTailscale });
  recordSystemLog('tls', 'info', `Regenerated HTTPS TLS cert with SANs: ${(deviceTls.sans ?? []).join(', ')}`);
  return { tls: deviceTls, tailscale: updatedTailscale };
}

let tlsAutoRefreshInFlight: Promise<void> | null = null;
async function ensureTlsSansCurrent(tsHint?: Awaited<ReturnType<typeof tailscaleService.getStatus>>): Promise<void> {
  if (tlsAutoRefreshInFlight) return tlsAutoRefreshInFlight;
  const run = (async () => {
    const ts = tsHint ?? (await tailscaleService.getStatus(deviceTls.sans ?? [], { force: true }).catch(() => null));
    const lanIp = systemControls.getLanIp();
    const netIps = collectLocalNetworkSanIps();
    const desiredSans = buildSanList({
      lanIp: lanIp && lanIp !== '127.0.0.1' ? lanIp : null,
      lanIps: netIps.lanIps,
      tailscaleIp: ts?.tailnetIp ?? netIps.tailscaleIpv4,
      tailscaleIpv6: ts?.tailnetIpv6 ?? netIps.tailscaleIpv6,
      tailscaleDns: ts?.magicDnsName ?? null,
    });
    if (!certIsIosCompliant(tlsMaterial.cert) || !certMatchesSans(tlsMaterial.cert, desiredSans)) {
      await regenerateTlsWithNetworkSans(ts ?? undefined);
    }
  })()
    .catch((err) => {
      recordSystemLog('tls', 'warn', `TLS SAN auto-refresh skipped: ${err instanceof Error ? err.message : String(err)}`);
    })
    .finally(() => {
      tlsAutoRefreshInFlight = null;
    });
  tlsAutoRefreshInFlight = run;
  return run;
}

adminServer.get<{ Querystring: { force?: string } }>('/api/admin/tailscale/status', async (req) => {
  const force = req.query?.force === '1' || req.query?.force === 'true';
  let status = await tailscaleService.getStatus(deviceTls.sans ?? [], { force });
  if (status.connected && !status.certIncludesTailscale) {
    await ensureTlsSansCurrent(status);
    status = await tailscaleService.getStatus(deviceTls.sans ?? [], { force: true });
  }
  return status;
});

adminServer.post<{ Body?: { authKey?: string } }>('/api/admin/tailscale/up', async (req) => {
  const status = await tailscaleService.bringUp({ authKey: req.body?.authKey });
  let finalStatus = status;
  if (status.connected && !status.certIncludesTailscale) {
    try {
      const regen = await regenerateTlsWithNetworkSans();
      finalStatus = regen.tailscale;
    } catch (err) {
      recordSystemLog('tls', 'warn', `Auto TLS SAN update skipped: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return { ok: true, tailscale: finalStatus };
});

adminServer.post('/api/admin/tailscale/down', async () => {
  const tailscale = await tailscaleService.bringDown();
  recordSystemLog('tailscale', 'info', 'Tailscale brought down by Parent');
  return { ok: true, tailscale };
});

adminServer.post('/api/admin/tls/regenerate', async (_req, reply) => {
  try {
    const res = await regenerateTlsWithNetworkSans();
    return { ok: true, ...res };
  } catch (err) {
    return reply.code(500).send({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to regenerate TLS certificate',
    });
  }
});

adminServer.get('/api/admin/telemetry', async () => {
  return collectSystemTelemetry();
});

adminServer.get('/api/admin/logs', async () => {
  return { logs: [...systemAuditLogs].reverse().slice(0, 150) };
});

adminServer.put<{ Body: Partial<SystemPolicies> }>('/api/admin/policies', async (req, reply) => {
  try {
    const prevPolicies = bridge.getPolicies();
    const policies = bridge.updatePolicies(req.body ?? {});
    bridge.broadcastShellEvent({ type: 'POLICIES_UPDATED', policies });
    if (
      typeof req.body?.macKeyboardMode === 'boolean' ||
      prevPolicies.macKeyboardMode !== policies.macKeyboardMode
    ) {
      const updatedChild = updateChild(sqlite, sessionChildId, { macKeyboardMode: policies.macKeyboardMode });
      const child = updatedChild.ok ? updatedChild.child : getChild(sqlite, sessionChildId);
      bridge.broadcastShellEvent({
        type: 'PROFILE_UPDATED',
        profileId: sessionChildId,
        theme: child?.theme,
        visualTheme: child?.visualTheme,
        macKeyboardMode: policies.macKeyboardMode,
        displayName: child?.displayName,
        avatarUrl: child?.avatarUrl,
      });
      await systemControls.applyMacKeyboardMode(policies.macKeyboardMode, true);
      recordSystemLog(
        'keyboard',
        'info',
        `Parent set Mac Keyboard Mode to ${policies.macKeyboardMode ? 'ON' : 'OFF'}`
      );
    }
    let deviceControls: DeviceControlsState | undefined;
    if (
      prevPolicies.maxVolumePercent !== policies.maxVolumePercent ||
      req.body?.maxVolumePercent !== undefined
    ) {
      deviceControls = await systemControls.enforceMaxVolume(policies.maxVolumePercent);
      bridge.broadcastShellEvent({ type: 'DEVICE_CONTROLS_UPDATED', controls: deviceControls });
    }
    return { ok: true, policies, ...(deviceControls ? { deviceControls } : {}) };
  } catch (err) {
    return reply.code(400).send({
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid policies payload',
    });
  }
});

adminServer.post('/api/admin/apps/sideload-zip', { bodyLimit: 80 * 1024 * 1024 }, async (req, reply) => {
  try {
    const contentType = String(req.headers['content-type'] ?? '').toLowerCase();
    let slug = '';
    let title = '';
    let subtitle = '';
    let economyTier: EconomyTier = 'learn';
    let earnCoinsPer15Min: number | undefined;
    let unlockCostCoins: number | undefined;
    let zipBuffer: Buffer | null = null;

    if (contentType.includes('multipart/form-data') && Buffer.isBuffer(req.body)) {
      const parsed = parseMultipartFormData(req.body, String(req.headers['content-type'] ?? ''));
      slug = (parsed.fields.slug ?? '').trim();
      title = (parsed.fields.title ?? '').trim();
      subtitle = (parsed.fields.subtitle ?? '').trim();
      if (parsed.fields.economyTier === 'learn' || parsed.fields.economyTier === 'create' || parsed.fields.economyTier === 'play') {
        economyTier = parsed.fields.economyTier;
      }
      if (parsed.fields.earnCoinsPer15Min !== undefined) {
        earnCoinsPer15Min = Number(parsed.fields.earnCoinsPer15Min);
      }
      if (parsed.fields.unlockCostCoins !== undefined) {
        unlockCostCoins = Number(parsed.fields.unlockCostCoins);
      }
      zipBuffer = parsed.files[0]?.data ?? null;
    } else if (
      (contentType.includes('application/zip') || contentType.includes('application/octet-stream')) &&
      Buffer.isBuffer(req.body)
    ) {
      const q = (req.query ?? {}) as Record<string, string | undefined>;
      slug = String(q.slug ?? req.headers['x-xploreos-slug'] ?? '').trim();
      title = String(q.title ?? req.headers['x-xploreos-title'] ?? slug).trim();
      subtitle = String(q.subtitle ?? req.headers['x-xploreos-subtitle'] ?? '').trim();
      const tierRaw = String(q.economyTier ?? req.headers['x-xploreos-tier'] ?? 'learn');
      if (tierRaw === 'learn' || tierRaw === 'create' || tierRaw === 'play') economyTier = tierRaw;
      if (q.earnCoinsPer15Min !== undefined) earnCoinsPer15Min = Number(q.earnCoinsPer15Min);
      if (q.unlockCostCoins !== undefined) unlockCostCoins = Number(q.unlockCostCoins);
      zipBuffer = req.body;
    } else {
      const body = (req.body ?? {}) as Record<string, unknown>;
      slug = String(body.slug ?? '').trim();
      title = String(body.title ?? '').trim();
      subtitle = String(body.subtitle ?? '').trim();
      if (body.economyTier === 'learn' || body.economyTier === 'create' || body.economyTier === 'play') {
        economyTier = body.economyTier;
      }
      if (body.earnCoinsPer15Min !== undefined) earnCoinsPer15Min = Number(body.earnCoinsPer15Min);
      if (body.unlockCostCoins !== undefined) unlockCostCoins = Number(body.unlockCostCoins);
      if (typeof body.zipBase64 === 'string' && body.zipBase64.trim()) {
        const cleanB64 = body.zipBase64.includes(',')
          ? body.zipBase64.slice(body.zipBase64.indexOf(',') + 1)
          : body.zipBase64;
        zipBuffer = Buffer.from(cleanB64, 'base64');
      }
    }

    slug = slug.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
    if (!slug) {
      return reply.code(400).send({ ok: false, error: 'Valid slug is required' });
    }
    if (!title) title = slug.replace(/-/g, ' ').toUpperCase();
    if (!zipBuffer || zipBuffer.length === 0) {
      return reply.code(400).send({ ok: false, error: 'ZIP payload is required' });
    }

    const extracted = await extractZipBundleSafe(zipBuffer, APPS_ROOT, slug);
    const entryUrl = `/apps/${slug}/${extracted.entryFile}`;

    // Auto-read optional xplore-module manifest.json and manual.json from the extracted bundle
    let bundleIconUrl: string | undefined;
    let bundleSubtitle = subtitle;
    const bundlePackageSpec: Partial<import('@xploreos/shared').GamePackageSpec> = {
      mediaType: 'xplore-module',
      cachedOffline: true,
    };
    const toAppAssetUrl = (rel: string): string => {
      const cleaned = rel.replace(/^\.\//, '').replace(/^\/+/, '');
      return `/apps/${slug}/${cleaned}`;
    };
    try {
      const manifestPath = path.join(extracted.appDir, 'manifest.json');
      const rawManifest = await fs.readFile(manifestPath, 'utf8');
      const meta = JSON.parse(rawManifest) as Record<string, unknown>;
      if (!bundleSubtitle && typeof meta.description === 'string' && meta.description.trim()) {
        bundleSubtitle = meta.description.trim().slice(0, 120);
      }
      if (typeof meta.frontCoverUrl === 'string' && meta.frontCoverUrl.trim()) {
        const coverUrl = toAppAssetUrl(meta.frontCoverUrl.trim());
        bundleIconUrl = coverUrl;
        bundlePackageSpec.frontCoverUrl = coverUrl;
      }
      if (typeof meta.description === 'string' && meta.description.trim()) {
        bundlePackageSpec.tagline = meta.description.trim();
      }
      if (typeof meta.category === 'string' && meta.category.trim()) {
        bundlePackageSpec.genre = meta.category.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      }
      if (meta.controlsMap && typeof meta.controlsMap === 'object' && !Array.isArray(meta.controlsMap)) {
        bundlePackageSpec.controlsMap = Object.entries(meta.controlsMap as Record<string, unknown>).map(
          ([actionKey, keysVal]) => ({
            keys: Array.isArray(keysVal) ? keysVal.map(String).join(' / ') : String(keysVal ?? ''),
            action: actionKey.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()),
          })
        );
      }
      const screenshots: string[] = [];
      for (const cand of [
        'assets/backgrounds/title_panorama.webp',
        'assets/world/map_home_row_meadows.webp',
        'assets/backgrounds/home_row_meadows_battle.webp',
      ]) {
        if (extracted.extractedFiles.includes(cand)) {
          screenshots.push(`/apps/${slug}/${cand}`);
        }
      }
      if (screenshots.length > 0) {
        bundlePackageSpec.backScreenshots = screenshots;
      }

      const manualRel = typeof meta.manualUrl === 'string' ? meta.manualUrl.replace(/^\.\//, '') : 'manual.json';
      const manualPath = path.join(extracted.appDir, manualRel);
      const rawManual = await fs.readFile(manualPath, 'utf8').catch(() => '');
      if (rawManual) {
        const manualJson = JSON.parse(rawManual) as {
          pages?: Array<{ title?: string; subtitle?: string; body?: string; tips?: string[]; bullets?: string[] }>;
        };
        if (Array.isArray(manualJson.pages) && manualJson.pages.length > 0) {
          bundlePackageSpec.manualPages = manualJson.pages.map((p, idx) => ({
            title: String(p.title ?? `Page ${idx + 1}`),
            ...(typeof p.subtitle === 'string' ? { subtitle: p.subtitle } : {}),
            body: String(p.body ?? ''),
            bullets: Array.isArray(p.tips)
              ? p.tips.map(String)
              : Array.isArray(p.bullets)
                ? p.bullets.map(String)
                : [],
          }));
        }
      }
    } catch {
      // Optional manifest.json / manual.json not present or invalid — keep clean defaults
    }

    const { app } = await bridge.upsertWebApp({
      slug,
      title,
      subtitle: bundleSubtitle || 'Sideloaded Offline HTML5 Bundle',
      economyTier,
      mode: 'local-bundle',
      entryUrl,
      iconUrl: bundleIconUrl,
      allowedDomains: [],
      earnCoinsPer15Min: earnCoinsPer15Min ?? (economyTier === 'learn' ? 15 : 0),
      unlockCostCoins: unlockCostCoins ?? (economyTier === 'play' ? 20 : 0),
      packageSpec: bundlePackageSpec,
    });

    bridge.broadcastShellEvent({ type: 'CATALOG_UPDATED', slug: app.slug });
    return {
      ok: true,
      app,
      extractedFiles: extracted.extractedFiles.length,
      extractedPaths: extracted.extractedFiles,
      entryFile: extracted.entryFile,
    };
  } catch (err) {
    return reply.code(400).send({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to sideload ZIP bundle',
    });
  }
});

adminServer.post<{
  Body: {
    slug: string;
    title: string;
    subtitle?: string;
    entryUrl: string;
    allowedDomains?: string[];
    economyTier?: EconomyTier;
    iconUrl?: string;
    earnCoinsPer15Min?: number;
    unlockCostCoins?: number;
    platform?: string;
    packageSpec?: Partial<import('@xploreos/shared').GamePackageSpec>;
  };
}>('/api/admin/apps/webapp', async (req, reply) => {
  const slug = String(req.body?.slug ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-|-$/g, '');
  const title = String(req.body?.title ?? '').trim();
  const entryUrl = String(req.body?.entryUrl ?? '').trim();
  if (!slug || !title || !entryUrl) {
    return reply.code(400).send({ ok: false, error: 'slug, title, and entryUrl are required' });
  }

  const economyTier: EconomyTier = req.body?.economyTier ?? 'learn';
  const inferredMode =
    entryUrl.startsWith('/apps/') || entryUrl.startsWith('/games/') || entryUrl.startsWith('http://127.0.0.1')
      ? 'local-bundle'
      : 'remote-allowlist';
  const result = await bridge.upsertWebApp({
    slug,
    title,
    subtitle: req.body?.subtitle,
    economyTier,
    mode: inferredMode,
    entryUrl,
    allowedDomains: Array.isArray(req.body?.allowedDomains) ? req.body.allowedDomains : [],
    iconUrl: req.body?.iconUrl,
    earnCoinsPer15Min: req.body?.earnCoinsPer15Min,
    unlockCostCoins: req.body?.unlockCostCoins,
    platform: req.body?.platform,
    packageSpec: req.body?.packageSpec,
  });

  bridge.broadcastShellEvent({ type: 'CATALOG_UPDATED', slug: result.app.slug });
  return { ok: true, app: result.app, policyPath: result.policyPath };
});

adminServer.post<{
  Body: {
    slug: string;
    title: string;
    subtitle?: string;
    engine: 'dosbox-x-win95' | 'wine98' | 'scummvm' | 'snes' | 'nes' | 'gba' | 'n64' | 'genesis' | 'psx';
    mediaPath: string;
    launchExe?: string;
    economyTier?: EconomyTier;
    iconUrl?: string;
    earnCoinsPer15Min?: number;
    unlockCostCoins?: number;
    platform?: string;
    packageSpec?: Partial<import('@xploreos/shared').GamePackageSpec>;
  };
}>('/api/admin/apps/retro', async (req, reply) => {
  const slug = String(req.body?.slug ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-|-$/g, '');
  const title = String(req.body?.title ?? '').trim();
  const mediaPath = String(req.body?.mediaPath ?? '').trim();
  const engine = req.body?.engine;
  const validEngines = ['dosbox-x-win95', 'wine98', 'scummvm', 'snes', 'nes', 'gba', 'n64', 'genesis', 'psx'];
  if (!slug || !title || !mediaPath || !validEngines.includes(engine)) {
    return reply
      .code(400)
      .send({ ok: false, error: 'slug, title, mediaPath, and valid engine are required' });
  }

  const app = bridge.registerRetroGame({
    slug,
    title,
    subtitle: req.body?.subtitle,
    engine,
    mediaPath,
    launchExe: req.body?.launchExe,
    economyTier: req.body?.economyTier ?? 'learn',
    iconUrl: req.body?.iconUrl,
    earnCoinsPer15Min: req.body?.earnCoinsPer15Min,
    unlockCostCoins: req.body?.unlockCostCoins,
    platform: req.body?.platform,
    packageSpec: req.body?.packageSpec,
  });
  bridge.broadcastShellEvent({ type: 'CATALOG_UPDATED', slug: app.slug });
  return { ok: true, app };
});

adminServer.get('/api/admin/gamepads', async () => {
  const gamepads = await gamepadService.refresh(true);
  return { ok: true, gamepads };
});

adminServer.post<{ Body?: { powered?: boolean } }>('/api/admin/gamepads/bluetooth', async (req) => {
  const gamepads = await gamepadService.setBluetoothPower(Boolean(req.body?.powered));
  return { ok: true, gamepads };
});

adminServer.post<{ Body?: { action?: 'start' | 'stop'; durationSec?: number } }>(
  '/api/admin/gamepads/scan',
  async (req) => {
    const gamepads =
      req.body?.action === 'stop'
        ? await gamepadService.stopScan()
        : await gamepadService.startScan(req.body?.durationSec ?? 18);
    return { ok: true, gamepads };
  }
);

adminServer.post<{ Body?: { mac?: string } }>('/api/admin/gamepads/pair', async (req, reply) => {
  const res = await gamepadService.pairAndConnect(String(req.body?.mac ?? ''));
  if (!res.ok) return reply.code(400).send({ ok: false, error: res.error ?? 'Pairing failed', gamepads: res.state });
  return { ok: true, gamepads: res.state };
});

adminServer.post<{ Body?: { mac?: string } }>('/api/admin/gamepads/disconnect', async (req) => {
  const gamepads = await gamepadService.disconnect(String(req.body?.mac ?? ''));
  return { ok: true, gamepads };
});

adminServer.post<{ Body?: { mac?: string } }>('/api/admin/gamepads/forget', async (req) => {
  const gamepads = await gamepadService.forget(String(req.body?.mac ?? ''));
  return { ok: true, gamepads };
});

adminServer.patch<{
  Params: { slug: string };
  Body: {
    visible?: boolean;
    economyTier?: EconomyTier;
    earnCoinsPer15Min?: number;
    dailyEarnCap?: number;
    unlockCostCoins?: number;
    sessionBlockMinutes?: number;
  };
}>('/api/admin/apps/:slug', async (req, reply) => {
  const { slug } = req.params;
  let updated: AppManifest | null = null;

  if (req.body?.visible !== undefined) {
    updated = await bridge.setAppVisibility(slug, Boolean(req.body.visible));
    if (!updated) return reply.code(404).send({ ok: false, error: `App "${slug}" not found` });
  }

  if (
    req.body?.economyTier !== undefined ||
    req.body?.earnCoinsPer15Min !== undefined ||
    req.body?.dailyEarnCap !== undefined ||
    req.body?.unlockCostCoins !== undefined ||
    req.body?.sessionBlockMinutes !== undefined
  ) {
    updated = await bridge.configureAppEconomy({
      slug,
      economyTier: req.body.economyTier,
      earnCoinsPer15Min: req.body.earnCoinsPer15Min,
      dailyEarnCap: req.body.dailyEarnCap,
      unlockCostCoins: req.body.unlockCostCoins,
      sessionBlockMinutes: req.body.sessionBlockMinutes,
    });
    if (!updated) return reply.code(404).send({ ok: false, error: `App "${slug}" not found` });
  }

  if (!updated) {
    const existing = bridge.listApps().find((a) => a.slug === slug);
    if (!existing) return reply.code(404).send({ ok: false, error: `App "${slug}" not found` });
    updated = existing;
  }

  bridge.broadcastShellEvent({ type: 'CATALOG_UPDATED', slug });
  return { ok: true, app: updated };
});

adminServer.delete<{ Params: { slug: string } }>('/api/admin/apps/:slug', async (req, reply) => {
  const result = await emuBrowserService.uninstallEmuBrowserGame(req.params.slug, { allowAnySideloaded: true });
  if (!result.ok) {
    return reply.code(result.status).send({ ok: false, error: result.error });
  }
  return result;
});

adminServer.get('/api/admin/contacts', async () => {
  return { contacts: bridge.listContacts() };
});

adminServer.post<{
  Body: {
    id?: string;
    displayName: string;
    emailAddress: string;
    avatarUrl?: string;
    alwaysReviewInbound?: boolean;
    alwaysReviewOutbound?: boolean;
    maxOutboundPerHour?: number;
  };
}>('/api/admin/contacts', async (req, reply) => {
  try {
    if (!req.body?.displayName?.trim() || !req.body?.emailAddress?.includes('@')) {
      return reply.code(400).send({ ok: false, error: 'displayName and valid emailAddress required' });
    }
    const contact = bridge.upsertContact(req.body);
    bridge.broadcastShellEvent(mailUpdateEvent());
    return { ok: true, contact };
  } catch (err) {
    return reply.code(400).send({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to save contact',
    });
  }
});

adminServer.put<{
  Params: { id: string };
  Body: Partial<{
    displayName: string;
    emailAddress: string;
    avatarUrl: string;
    alwaysReviewInbound: boolean;
    alwaysReviewOutbound: boolean;
    maxOutboundPerHour: number;
  }>;
}>('/api/admin/contacts/:id', async (req, reply) => {
  const existing = bridge.listContacts().find((c) => c.id === req.params.id);
  if (!existing) {
    return reply.code(404).send({ ok: false, error: `Contact "${req.params.id}" not found` });
  }
  try {
    const contact = bridge.upsertContact({
      id: existing.id,
      displayName: req.body?.displayName ?? existing.displayName,
      emailAddress: req.body?.emailAddress ?? existing.emailAddress,
      avatarUrl: req.body?.avatarUrl ?? existing.avatarUrl,
      alwaysReviewInbound: req.body?.alwaysReviewInbound ?? existing.alwaysReviewInbound,
      alwaysReviewOutbound: req.body?.alwaysReviewOutbound ?? existing.alwaysReviewOutbound,
      maxOutboundPerHour: req.body?.maxOutboundPerHour ?? existing.maxOutboundPerHour,
    });
    bridge.broadcastShellEvent(mailUpdateEvent());
    return { ok: true, contact };
  } catch (err) {
    return reply.code(400).send({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to update contact',
    });
  }
});

adminServer.delete<{ Params: { id: string } }>('/api/admin/contacts/:id', async (req, reply) => {
  const deleted = bridge.deleteContact(req.params.id);
  if (!deleted) {
    return reply.code(404).send({ ok: false, error: `Contact "${req.params.id}" not found` });
  }
  bridge.broadcastShellEvent(mailUpdateEvent());
  return { ok: true, deletedId: req.params.id };
});

adminServer.post<{
  Body: { fromPersonaName?: string; subject: string; messageText: string; rewardCoins?: number; profileId?: string };
}>('/api/admin/mail/postcard', async (req, reply) => {
  if (!req.body?.subject?.trim() || !req.body?.messageText?.trim()) {
    return reply.code(400).send({ ok: false, error: 'subject and messageText are required' });
  }
  const delivered = bridge.deliverParentPostcard(
    req.body.fromPersonaName ?? 'Dad',
    req.body.subject,
    req.body.messageText,
    Number(req.body.rewardCoins ?? 0),
    req.body.profileId
  );
  bridge.broadcastShellEvent(mailUpdateEvent(getUnreadMailCount(), delivered.profileId));
  return { ok: true, id: delivered.id, unreadCount: delivered.unreadCount, profileId: delivered.profileId };
});

adminServer.post<{
  Body: { title: string; prompt: string; rewardCoins?: number; fromPersonaName?: string; profileId?: string };
}>('/api/admin/mail/writing-prompt', async (req, reply) => {
  if (!req.body?.title?.trim() || !req.body?.prompt?.trim()) {
    return reply.code(400).send({ ok: false, error: 'title and prompt are required' });
  }
  const rewardCoins = Math.max(0, Number(req.body.rewardCoins ?? 10));
  const delivered = bridge.deliverWritingPrompt(
    req.body.title,
    req.body.prompt,
    rewardCoins,
    req.body.fromPersonaName ?? 'Mom',
    req.body.profileId
  );
  bridge.broadcastShellEvent({
    type: 'WRITING_PROMPT',
    title: req.body.title,
    prompt: req.body.prompt,
    rewardCoins,
  });
  bridge.broadcastShellEvent(mailUpdateEvent(getUnreadMailCount(), delivered.profileId));
  return { ok: true, id: delivered.id, unreadCount: delivered.unreadCount, profileId: delivered.profileId };
});

adminServer.post<{
  Params: { id: string };
  Body: { action: 'approve_whitelist' | 'approve_once' | 'block'; displayName?: string; profileId?: string };
}>('/api/admin/mail/:id/moderate', async (req, reply) => {
  const action = req.body?.action;
  if (action !== 'approve_whitelist' && action !== 'approve_once' && action !== 'block') {
    return reply.code(400).send({ ok: false, error: 'Invalid moderation action' });
  }
  const result = await bridge.moderateQuarantinedMail(req.params.id, action, req.body?.displayName, req.body?.profileId);
  if (!result.ok) {
    return reply.code(result.status === 'needs_child' ? 400 : 404).send({ ok: false, error: result.message ?? 'Mail item not found' });
  }
  return { ok: true, id: req.params.id, status: result.status };
});

adminServer.post<{
  Body?: {
    from?: string;
    to?: string;
    subject?: string;
    childHint?: string;
    htmlBody?: string;
    url?: string;
    attachImage?: boolean;
    passAuth?: boolean;
  };
}>('/api/admin/mail/simulate-inbound', async (req) => {
  const rawMime = await buildSimulatedInboundMime(req.body ?? {});
  const result = await ingestInboundMime(rawMime);
  return {
    ok: true,
    id: result.item.id,
    item: result.item,
    cdrReport: {
      senderEmail: result.cdr.senderEmail,
      spfOrDkimPassed: result.cdr.spfOrDkimPassed,
      status: result.decision.status,
      reason: result.decision.reason,
      attachmentsRebuilt: result.cdr.attachments.length,
      droppedAttachments: result.cdr.droppedAttachments,
    },
  };
});

// Parent-only Google Drive Desk Sync (root-only 0700 credentials; UID kid remains 100% air-gapped)
adminServer.get('/api/admin/cloud-sync/status', async () => {
  return { ok: true, status: deskCloudSync.getStatus() };
});

adminServer.put<{ Body?: DeskCloudSyncConfigUpdate }>('/api/admin/cloud-sync/config', async (req, reply) => {
  try {
    const status = await deskCloudSync.updateConfig(req.body ?? {});
    return { ok: true, status };
  } catch (err) {
    return reply.code(400).send({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to update Google Drive sync settings',
    });
  }
});

adminServer.post<{ Body?: { profileId?: string } }>('/api/admin/cloud-sync/run', async (req, reply) => {
  try {
    const profileId =
      typeof req.body?.profileId === 'string' && isChildId(sqlite, req.body.profileId)
        ? req.body.profileId
        : undefined;
    return await deskCloudSync.syncNow(profileId);
  } catch (err) {
    return reply.code(400).send({
      ok: false,
      error: err instanceof Error ? err.message : 'Google Drive sync failed',
    });
  }
});

// Serve installed local-bundle app artwork & assets on :8443 so /apps/<slug>/cover.<ext> renders in Parent Console
adminServer.get<{ Params: { slug: string } }>('/apps/:slug', async (req, reply) => {
  return sendAppBundleReply(req.params.slug, 'index.html', reply);
});

adminServer.get<{ Params: { slug: string; '*': string } }>('/apps/:slug/*', async (req, reply) => {
  return sendAppBundleReply(req.params.slug, req.params['*'] || 'index.html', reply);
});

// Serve starter-games assets (including animated guide sprites) on :8443 Parent Gateway
adminServer.get<{ Params: { '*': string } }>('/games/*', async (req, reply) => {
  const asset = await serveStarterFile(req.params['*'] || 'index.html');
  if (!asset) return reply.code(404).send({ ok: false, error: 'Game asset not found' });
  reply.header('Content-Type', asset.contentType);
  reply.header('Cache-Control', 'public, max-age=3600');
  return reply.send(asset.buffer);
});

// Serve shared XploreOS artwork/avatar assets on :8443 if not in parent-dashboard/dist/assets
adminServer.get<{ Params: { '*': string } }>('/assets/*', async (req, reply) => {
  const rel = (req.params['*'] ?? '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!rel || rel.includes('..') || rel.includes('\0')) {
    return reply.code(403).send({ ok: false, error: 'Forbidden' });
  }
  const candidateRoots = [path.resolve(PARENT_DASHBOARD_DIST, 'assets'), ...SHARED_ASSETS_DIRS.map((d) => path.resolve(d))];
  for (const root of candidateRoots) {
    const target = path.resolve(root, rel);
    if (!target.startsWith(root + path.sep)) continue;
    try {
      const data = await fs.readFile(target);
      const ext = path.extname(target).toLowerCase();
      reply.header('Content-Type', MIME_BY_EXT[ext] ?? 'application/octet-stream');
      return reply.send(data);
    } catch {
      // try next asset directory
    }
  }
  return reply.code(404).send({ ok: false, error: 'Asset not found' });
});

// Serve Parent Dashboard SPA statically from packages/parent-dashboard/dist at '/'
adminServer.setNotFoundHandler(async (req, reply) => {
  const urlPath = (req.url ?? '/').split('?')[0];
  if (
    req.method !== 'GET' ||
    urlPath.startsWith('/api/') ||
    urlPath.startsWith('/ws') ||
    urlPath.startsWith('/mcp') ||
    urlPath.startsWith('/apps/') ||
    urlPath.startsWith('/games/') ||
    urlPath.startsWith('/media/')
  ) {
    return reply.code(404).send({ ok: false, error: `Not found: ${req.method} ${urlPath}` });
  }

  const distRoot = path.resolve(PARENT_DASHBOARD_DIST);
  if (!existsSync(distRoot)) {
    return reply.code(200).type('text/html').send(
      '<!doctype html><html><body><h1>XploreOS Parent Control Plane</h1><p>Admin API & MCP server online. Build <code>@xploreos/parent-dashboard</code> to serve the web UI here.</p></body></html>'
    );
  }

  const requestedRel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  if (requestedRel.includes('..') || requestedRel.includes('\0')) {
    return reply.code(403).send({ ok: false, error: 'Forbidden' });
  }

  const candidate = path.resolve(distRoot, requestedRel);
  const servePath =
    candidate.startsWith(distRoot + path.sep) && existsSync(candidate) && !urlPath.endsWith('/')
      ? candidate
      : path.join(distRoot, 'index.html');

  try {
    const data = await fs.readFile(servePath);
    const ext = path.extname(servePath).toLowerCase();
    reply.header('Content-Type', MIME_BY_EXT[ext] ?? 'application/octet-stream');
    return reply.send(data);
  } catch {
    return reply.code(404).send({ ok: false, error: 'Dashboard bundle not found' });
  }
});

// Auto-upgrade installed PS1 EmuBrowser bundles to native DuckStation & refresh legacy wrappers
await emuBrowserService.syncInstalledBundles().catch((err) => {
  recordSystemLog(
    'emubrowser',
    'warn',
    `syncInstalledBundles failed: ${err instanceof Error ? err.message : String(err)}`
  );
});

// ===========================================================================
// Start Servers & Graceful Shutdown
// ===========================================================================
await kidServer.listen({ host: '127.0.0.1', port: KID_PORT });
adminServer.server.on('tlsClientError', (err: Error, tlsSocket: { remoteAddress?: string }) => {
  const peer = tlsSocket?.remoteAddress ?? 'unknown';
  recordSystemLog('tls', 'warn', `TLS handshake error from ${peer}: ${err.message}`);
  console.warn(`[xploreos-tls] Handshake error from ${peer}: ${err.message}`);
});
try {
  // Bind dual-stack IPv6+IPv4 (:: with ipv6Only: false) so mDNS IPv6, LAN IPv4,
  // Tailscale 100.x.y.z, and Tailscale fd7a:115c:a1e0:: all reach :8443 cleanly.
  await adminServer.listen({
    host: '::',
    port: ADMIN_PORT,
    ipv6Only: false,
  } as { host: string; port: number; ipv6Only: boolean });
  adminBindHost = '::';
} catch {
  adminBindHost = '0.0.0.0';
  await adminServer.listen({ host: '0.0.0.0', port: ADMIN_PORT });
}

// Auto-refresh TLS SANs with active LAN IPv4/IPv6 + Tailscale IPv4/IPv6 + MagicDNS (live SecureContext hot-reload)
void ensureTlsSansCurrent();

// Pre-warm live hardware telemetry cache so About This Mac opens instantaneously
void collectSystemTelemetry().catch(() => {});

console.log(`[xploreos-agent] Kid loopback API listening on http://127.0.0.1:${KID_PORT}`);
console.log(
  `[xploreos-agent] Parent Control Plane & MCP listening on https://${adminBindHost === '::' ? '[::]' : adminBindHost}:${ADMIN_PORT}`
);
if (tlsMaterial.created) {
  console.log(`[xploreos-agent] Created TLS certificate at ${tlsMaterial.certPath}`);
}
if (systemControls.mustChangePin()) {
  console.log('[xploreos-agent] Parent PIN must be changed before the dashboard or Parent Mode will unlock');
}

async function shutdown() {
  clearInterval(powerPollTimer);
  clearInterval(tickTimer);
  grokbotSession.dispose();
  parentTerminal.dispose();
  swayIpc.stopPolling();
  dictationService?.dispose();
  deskFs.stopTuxPaintWatcher();
  deskCloudSync.stop();
  await mailWorker.stop();
  await kidServer.close().catch(() => {});
  await adminServer.close().catch(() => {});
  sqlite.close();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
