import type Database from 'better-sqlite3';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import type {
  DeviceControlsState,
  DeviceTlsInfo,
  ScreenTimeGrantKind,
  ScreenTimeGrantSource,
  ShellWsEvent,
} from '@xploreos/shared';
import type { AgentConfig } from '../bootstrap/config.js';
import type { AgentDb } from '../bootstrap/db-init.js';
import type { MailHelpers } from '../bootstrap/mail-helpers.js';
import type { StaticMediaHelpers } from '../bootstrap/static-media.js';
import type { XploreOsStateBridge } from '../mcp/server.js';
import type { ActivityTrackerService } from '../services/activity-tracker.js';
import {
  SESSION_COOKIE,
  createPinAttemptGuard,
  readBearerToken,
  readCookie,
} from '../services/admin-auth.js';
import type { CurriculumMcpHost } from '../services/curriculum-mcp.js';
import type { DeskCloudSyncService } from '../services/desk-cloud-sync.js';
import type { ChrootedDeskFs, WritableDeskFolder } from '../services/desk-fs.js';
import type { HandyDictationService } from '../services/dictation.js';
import type { EarnedPlayEngine } from '../services/economy.js';
import type { EmuBrowserService } from '../services/emubrowser.js';
import type { GameSaveSlotStore } from '../services/game-packaging.js';
import type { GamepadService } from '../services/gamepads.js';
import type { GrokbotBridgeService } from '../services/grokbot-bridge.js';
import type { GrokbotSessionService } from '../services/grokbot-session.js';
import type { GrokbotSkillInjector } from '../services/grokbot-skill-injector.js';
import type { GrokVoiceTtsService } from '../services/grok-voice-tts.js';
import type { ClassroomService } from '../services/classroom/index.js';
import type { ChecklistPay } from '../services/homeschool.js';
import type { PayResult } from '../services/learning-store.js';
import type { MailWorker } from '../services/mail-worker.js';
import type { ParentTerminalService } from '../services/parent-terminal.js';
import type { PrinterService } from '../services/printers.js';
import type { RewardStoreService } from '../services/reward-store.js';
import type { ScreenTimeStore } from '../services/screen-time.js';
import type { SwayIpcService } from '../services/sway-ipc.js';
import type { SystemControlsService } from '../services/system-controls.js';
import type { SystemTelemetryService } from '../services/system-telemetry.js';
import type { TailscaleService } from '../services/tailscale.js';
import type { loadOrCreateTls } from '../services/tls.js';
import type { WorksheetStoreService } from '../services/worksheet-store.js';

export interface SystemAuditLogEntry {
  ts: string;
  source: string;
  level: 'info' | 'warn' | 'error';
  message: string;
}

export type WsClientLike = {
  send: (payload: string) => void;
  readyState?: number;
  bufferedAmount?: number;
  ping?: () => void;
  terminate?: () => void;
  close?: (code?: number, reason?: string) => void;
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
};

export type TlsMaterial = Awaited<ReturnType<typeof loadOrCreateTls>>;

export interface AgentRouteContext {
  config: AgentConfig;
  sqlite: Database.Database;
  db: AgentDb;
  screenTime: ScreenTimeStore;
  rewardStore: RewardStoreService;
  economy: EarnedPlayEngine;
  swayIpc: SwayIpcService;
  telemetryService: SystemTelemetryService;
  deskFs: ChrootedDeskFs;
  gameSaveSlots: GameSaveSlotStore;
  gamepadService: GamepadService;
  deskCloudSync: DeskCloudSyncService;
  mailWorker: MailWorker;
  mailHelpers: MailHelpers;
  staticMedia: StaticMediaHelpers;
  bridge: XploreOsStateBridge;
  printerService: PrinterService;
  activityTracker: ActivityTrackerService;
  emuBrowserService: EmuBrowserService;
  tailscaleService: TailscaleService;
  grokbotBridge: GrokbotBridgeService;
  grokbotSession: GrokbotSessionService;
  parentTerminal: ParentTerminalService;
  worksheetService: WorksheetStoreService;
  curriculumMcp: CurriculumMcpHost;
  compassSkillInjector: GrokbotSkillInjector;
  grokVoiceTts: GrokVoiceTtsService;
  classroomService: ClassroomService;
  systemControls: SystemControlsService;
  dictationService: HandyDictationService;

  wsClients: Set<WsClientLike>;
  adminWsClients: Set<WsClientLike>;
  systemAuditLogs: SystemAuditLogEntry[];
  sinkholeLogs: Array<{ url: string; source: string; timestamp: string }>;
  recentMilestones: Map<string, number>;
  lastSlideBonusAtByChild: Map<string, number>;
  parentSessionTokens: Map<string, number>;
  pinAttempts: ReturnType<typeof createPinAttemptGuard>;
  adminSessionSecret: string;
  configuredCorsOrigins: string[];

  getSessionChildId: () => string;
  getEconomyChildId: () => string;
  bindChildSession: (profileId: string) => void;
  bindGrokbotProfile: (profileId: string) => void;
  withEconomyChild: <T>(profileId: string, fn: () => T) => T;
  getDeviceTls: () => DeviceTlsInfo;
  setDeviceTls: (next: DeviceTlsInfo) => void;
  getTlsMaterial: () => TlsMaterial;
  setTlsMaterial: (next: TlsMaterial) => void;
  getAdminBindHost: () => string;
  setAdminBindHost: (host: string) => void;
  getAdminServer: () => FastifyInstance | null;
  setAdminServer: (server: FastifyInstance) => void;

  recordSystemLog: (source: string, level: 'info' | 'warn' | 'error', message: string) => void;
  issueParentToken: () => string;
  parentTokenOk: (token: unknown) => boolean;
  revokeParentTokens: () => void;
  requireParent: (req: FastifyRequest, reply: FastifyReply, allowQueryToken?: boolean) => boolean;
  kidScreenTime: (profileId?: string) => ReturnType<ScreenTimeStore['status']>;
  broadcastScreenTime: (profileId?: string) => void;
  gateShellApp: (slug: string, writing: boolean) => { ok: true } | { ok: false; status: number; error: string };
  applyTimeGrant: (
    profileId: string,
    kind: ScreenTimeGrantKind | undefined,
    source: ScreenTimeGrantSource
  ) => { ok: true; body: unknown } | { ok: false; statusCode: number; body: unknown };
  performDeleteChild: (id: string) => {
    ok: boolean;
    statusCode?: number;
    error?: string;
    displayName?: string;
    nextActiveChildId?: string;
  };
  applyVolumeMutation: (body: {
    volumePercent?: number;
    delta?: number;
    muted?: boolean;
    toggleMute?: boolean;
  }) => Promise<DeviceControlsState>;
  applyBrightnessMutation: (body: {
    brightnessPercent?: number;
    delta?: number;
    keyboardBacklightPercent?: number;
    keyboardDelta?: number;
  }) => Promise<DeviceControlsState>;
  collectSystemTelemetry: () => Promise<Awaited<ReturnType<SystemTelemetryService['collect']>>>;
  payLearnCoins: (profileId: string, slug: string, coins: number, label: string) => PayResult;
  payChecklistCoins: ChecklistPay;
  readDeskDocument: (
    profileId: string,
    folder: string,
    filename: string
  ) => Promise<{ text?: string; imageDataUrl?: string | null } | null>;
  buildLiveActivityForChild: (childId: string) => ReturnType<ActivityTrackerService['getLiveActivity']>;
  regenerateTlsWithNetworkSans: (
    existingTs?: Awaited<ReturnType<TailscaleService['getStatus']>>
  ) => Promise<{ tls: DeviceTlsInfo; tailscale: Awaited<ReturnType<TailscaleService['getStatus']>> }>;
  ensureTlsSansCurrent: (tsHint?: Awaited<ReturnType<TailscaleService['getStatus']>>) => Promise<void>;
  checklistBroadcastHook: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
}

export const ADMIN_MIRRORED_WS_EVENTS = new Set<ShellWsEvent['type']>([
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

export function readParentToken(req: FastifyRequest, allowQueryToken = false): string {
  const parentHeader = req.headers['x-parent-token'];
  const fromParentHeader = Array.isArray(parentHeader) ? parentHeader[0] : parentHeader;
  if (typeof fromParentHeader === 'string' && fromParentHeader) return fromParentHeader;
  const adminHeader = req.headers['x-admin-token'];
  const fromAdminHeader = Array.isArray(adminHeader) ? adminHeader[0] : adminHeader;
  if (typeof fromAdminHeader === 'string' && fromAdminHeader) return fromAdminHeader;
  const bearer = readBearerToken(
    typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined
  );
  if (bearer) return bearer;
  const body = req.body as { token?: string } | undefined;
  if (typeof body?.token === 'string' && body.token) return body.token;
  if (allowQueryToken) {
    const query = req.query as { token?: string } | undefined;
    if (typeof query?.token === 'string' && query.token) return query.token;
  }
  return '';
}

export function readAdminRequestToken(req: FastifyRequest, allowQueryToken = false): string {
  const bearer = readBearerToken(
    typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined
  );
  const adminHeader = req.headers['x-admin-token'];
  const fromAdminHeader = Array.isArray(adminHeader) ? adminHeader[0] : adminHeader;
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
  return bearer || (typeof fromAdminHeader === 'string' ? fromAdminHeader : '') || cookie || queryToken || '';
}

export function sendParentSession(reply: { header: (k: string, v: string) => void }, token: string): void {
  reply.header(
    'set-cookie',
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=43200`
  );
}

export function isChecklistMutationPath(url: string, method: string): boolean {
  if (method !== 'POST' && method !== 'PUT' && method !== 'PATCH' && method !== 'DELETE') return false;
  const pathOnly = url.split('?')[0] ?? url;
  return (
    pathOnly.startsWith('/api/kid/checklist') ||
    pathOnly === '/api/kid/work' ||
    pathOnly.startsWith('/api/kid/parent/homeschool/') ||
    pathOnly.startsWith('/api/admin/checklist') ||
    pathOnly.startsWith('/api/admin/homeschool/')
  );
}

export function asWritableFolder(raw: unknown): WritableDeskFolder {
  if (raw === 'My Art' || raw === 'School' || raw === 'My Stories') return raw;
  return 'My Stories';
}

const REMOTE_DESKTOP_SCRIPT_CANDIDATES = [
  '/usr/local/libexec/xploreos/remote-desktop.sh',
  '/usr/libexec/xploreos/remote-desktop.sh',
];
const PARENT_PEEK_PNG_PATH = '/tmp/xploreos-parent-peek.png';
const SNAPSHOT_CACHE_TTL_MS = 5000;
let lastSnapshotAtMs = 0;
let snapshotInFlight: Promise<Buffer | null> | null = null;

let cachedRemoteDesktopScript: string | null | undefined;

export function findRemoteDesktopScript(): string | null {
  if (cachedRemoteDesktopScript !== undefined) return cachedRemoteDesktopScript;
  if (process.platform !== 'linux') {
    cachedRemoteDesktopScript = null;
    return null;
  }
  for (const candidate of REMOTE_DESKTOP_SCRIPT_CANDIDATES) {
    if (existsSync(candidate)) {
      cachedRemoteDesktopScript = candidate;
      return candidate;
    }
  }
  cachedRemoteDesktopScript = null;
  return null;
}

export async function captureParentPeekSnapshot(): Promise<Buffer | null> {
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
