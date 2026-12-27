import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import crypto from 'node:crypto';
import path from 'node:path';
import { DEFAULT_VISUAL_THEME, type DeviceTlsInfo } from '@xploreos/shared';
import * as schema from '../db/schema.js';
import type { XploreOsStateBridge } from '../mcp/server.js';
import type {
  AgentRouteContext,
  SystemAuditLogEntry,
  TlsMaterial,
  WsClientLike,
} from '../routes/context.js';
import { ActivityTrackerService } from '../services/activity-tracker.js';
import { createPinAttemptGuard } from '../services/admin-auth.js';
import { DeskCloudSyncService } from '../services/desk-cloud-sync.js';
import { ChrootedDeskFs } from '../services/desk-fs.js';
import { HandyDictationService } from '../services/dictation.js';
import { EarnedPlayEngine } from '../services/economy.js';
import { EmuBrowserService } from '../services/emubrowser.js';
import { GameSaveSlotStore } from '../services/game-packaging.js';
import { GamepadService } from '../services/gamepads.js';
import { GrokbotBridgeService } from '../services/grokbot-bridge.js';
import { GrokbotSessionService } from '../services/grokbot-session.js';
import { MailWorker } from '../services/mail-worker.js';
import { ParentTerminalService } from '../services/parent-terminal.js';
import { PrinterService } from '../services/printers.js';
import {
  getChild,
  isChildId,
  listChildren,
  migrateLegacyDeskIntoProfile,
  readActiveChild,
  rememberActiveChild,
  setChildGrokbotAssignment,
} from '../services/profiles.js';
import { SwayIpcService } from '../services/sway-ipc.js';
import { SystemControlsService } from '../services/system-controls.js';
import { SystemTelemetryService } from '../services/system-telemetry.js';
import { TailscaleService } from '../services/tailscale.js';
import {
  collectLocalNetworkSanIps,
  describeCertificate,
  loadOrCreateSessionSecret,
  loadOrCreateTls,
} from '../services/tls.js';
import { ensureRuntimeDirs, loadAgentConfig } from './config.js';
import { initDatabase } from './db-init.js';
import { createMailHelpers } from './mail-helpers.js';
import { initAiAndEducationServices } from './services-ai.js';
import { createContextHelpers } from './services-helpers.js';
import { createAppsAndEconomyBridgePart } from './state-bridge-apps.js';
import { createMailAndSystemBridgePart } from './state-bridge-mail.js';
import { createStaticMediaHelpers } from './static-media.js';

export async function createAgentContext(): Promise<AgentRouteContext> {
  const config = loadAgentConfig();
  await ensureRuntimeDirs(config);

  const { sqlite, db, screenTime, rewardStore } = initDatabase(config.dbPath);

  const systemAuditLogs: SystemAuditLogEntry[] = [];
  const recordSystemLog = (source: string, level: 'info' | 'warn' | 'error', message: string): void => {
    systemAuditLogs.push({ ts: new Date().toISOString(), source, level, message: message.slice(0, 500) });
    if (systemAuditLogs.length > 250) systemAuditLogs.shift();
  };
  recordSystemLog('agent', 'info', 'XploreOS v0.3 control daemon initializing');

  const economy = new EarnedPlayEngine();
  economy.startSwayIpcWatcher();

  const swayIpc = new SwayIpcService({
    ...(process.env.XPLOREOS_RUNNERS_DIR?.trim() ? { runnerDir: process.env.XPLOREOS_RUNNERS_DIR.trim() } : {}),
  });
  const telemetryService = new SystemTelemetryService();
  const deskFs = new ChrootedDeskFs(config.deskRoot, config.backupRoot, config.profilesRoot);
  const gameSaveSlots = new GameSaveSlotStore(config.profilesRoot, config.deskRoot);

  let sessionChildId = readActiveChild(sqlite);
  let economyChildId = sessionChildId;
  let deviceTls: DeviceTlsInfo = { fingerprintSha256: '', subject: '', notAfter: '', sans: [] };
  let adminBindHost = '::';
  let adminServerRef: FastifyInstance | null = null;
  let activityTrackerRef: ActivityTrackerService | null = null;
  let dictationServiceRef: HandyDictationService | null = null;
  let grokbotBridgeRef!: GrokbotBridgeService;
  let systemControlsRef!: SystemControlsService;
  let tailscaleServiceRef!: TailscaleService;

  const wsClients = new Set<WsClientLike>();
  const adminWsClients = new Set<WsClientLike>();
  const sinkholeLogs: Array<{ url: string; source: string; timestamp: string }> = [];
  const recentMilestones = new Map<string, number>();
  const lastSlideBonusAtByChild = new Map<string, number>();
  const parentSessionTokens = new Map<string, number>();
  const pinAttempts = createPinAttemptGuard();

  let bindGrokbotProfile: (profileId: string) => void = () => {};
  let syncMacKeyboardForProfile: (profileId: string) => void = () => {};

  const bindChildSession = (profileId: string): void => {
    if (!isChildId(sqlite, profileId) || profileId === sessionChildId) return;
    sessionChildId = profileId;
    economyChildId = profileId;
    rememberActiveChild(sqlite, profileId);
    deskFs.setActiveProfile(profileId);
    void deskFs.init();
    bindGrokbotProfile(profileId);
    syncMacKeyboardForProfile(profileId);
  };

  const issueParentToken = (): string => {
    const token = crypto.randomBytes(32).toString('hex');
    parentSessionTokens.set(token, Date.now() + 15 * 60_000);
    return token;
  };

  const parentTokenOk = (token: unknown): boolean => {
    if (typeof token !== 'string' || token.length < 16) return false;
    const exp = parentSessionTokens.get(token);
    if (!exp || exp < Date.now()) {
      parentSessionTokens.delete(token);
      return false;
    }
    return true;
  };

  const revokeParentTokens = (): void => {
    parentSessionTokens.clear();
  };

  const withEconomyChild = <T,>(profileId: string, fn: () => T): T => {
    const prev = economyChildId;
    economyChildId = profileId;
    try {
      return fn();
    } finally {
      economyChildId = prev;
    }
  };

  await migrateLegacyDeskIntoProfile(config.deskRoot, sessionChildId);
  deskFs.setActiveProfile(sessionChildId);
  await deskFs.init();

  const deskCloudSync = new DeskCloudSyncService({
    deskFs,
    stateDir: config.gdriveSyncDir,
    listProfiles: () => listChildren(sqlite).map((c) => ({ id: c.id, displayName: c.displayName })),
    recordLog: (level, scope, message) => recordSystemLog(scope, level, message),
  });

  const staticMedia = createStaticMediaHelpers(config);
  let bridge!: XploreOsStateBridge;

  const mailHelpers = createMailHelpers({
    sqlite,
    db,
    mailMediaDir: config.mailMediaDir,
    getSessionChildId: () => sessionChildId,
    broadcastShellEvent: (ev) => bridge.broadcastShellEvent(ev),
  });

  const mailWorker = new MailWorker(async (rawMime) => {
    await mailHelpers.ingestInboundMime(rawMime);
  });

  const kidScreenTime = (profileId = sessionChildId) => {
    const policies = bridge.getPolicies();
    return screenTime.status(profileId, policies.bedtimeStart, policies.bedtimeEnd, new Date(), {
      freeExploreMode: policies.freeExploreMode,
      bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs,
    });
  };

  const broadcastScreenTime = (profileId = sessionChildId): void => {
    const status = kidScreenTime(profileId);
    bridge.broadcastShellEvent({
      type: 'SCREEN_TIME',
      profileId,
      timeUp: status.timeUp,
      bedtimeActive: status.bedtimeActive,
      remainingMinutes: status.remainingMinutes,
    });
  };

  const appsBridge = createAppsAndEconomyBridgePart({
    sqlite,
    db,
    initialCoinBalance: config.initialCoinBalance,
    economy,
    getSessionChildId: () => sessionChildId,
    getEconomyChildId: () => economyChildId,
    getActivityTracker: () => activityTrackerRef,
    getDictationService: () => dictationServiceRef,
    broadcastScreenTime,
  });

  const mailSystemBridge = createMailAndSystemBridgePart(
    {
      sqlite,
      db,
      kidPort: config.kidPort,
      adminPort: config.adminPort,
      mailMediaDir: config.mailMediaDir,
      economy,
      swayIpc,
      deskFs,
      screenTime,
      mailWorker,
      mailHelpers,
      wsClients,
      adminWsClients,
      sinkholeLogs,
      pinAttempts,
      getSessionChildId: () => sessionChildId,
      getEconomyChildId: () => economyChildId,
      getDeviceTls: () => deviceTls,
      getGrokbotBridge: () => grokbotBridgeRef,
      getSystemControls: () => systemControlsRef,
      getTailscaleService: () => tailscaleServiceRef,
      recordSystemLog,
      broadcastScreenTime,
    },
    () => bridge
  );

  bridge = { ...appsBridge, ...mailSystemBridge };

  const gamepadService = new GamepadService((state) => {
    bridge.broadcastShellEvent({ type: 'GAMEPADS_UPDATED', gamepads: state });
  });

  const initialPolicies = bridge.getPolicies();
  economy.setFreeExploreMode(initialPolicies.freeExploreMode);

  const printerService = new PrinterService({ recordLog: recordSystemLog });

  const activityTracker = new ActivityTrackerService({
    sqlite,
    broadcastShellEvent: (event) => bridge.broadcastShellEvent(event),
    getChildName: (childId) => getChild(sqlite, childId)?.displayName,
  });
  activityTrackerRef = activityTracker;

  const emuBrowserService = new EmuBrowserService({
    dataDir: config.dataDir,
    appsRoot: config.appsRoot,
    kidPort: config.kidPort,
    listApps: () => bridge.listApps(),
    upsertWebApp: (input) => bridge.upsertWebApp(input),
    registerRetroGame: (input) => bridge.registerRetroGame(input),
    deleteAppRow: (slug) => {
      const res = db.delete(schema.apps).where(eq(schema.apps.slug, slug)).run();
      try {
        sqlite.prepare('DELETE FROM profile_app_allows WHERE app_slug = ?').run(slug);
      } catch {
        // Ignore if table does not exist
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
  tailscaleServiceRef = tailscaleService;

  swayIpc.startPolling((windows, activeWorkspace) => {
    bridge.broadcastShellEvent({ type: 'WINDOWS_UPDATED', windows, activeWorkspace });
  });

  deskFs.startTuxPaintWatcher((ev) => {
    if (ev) {
      recordSystemLog('tuxpaint', 'info', `Synced drawing ${ev.filename} into ${ev.profileId}/My Art`);
      try {
        activityTracker.recordEvent({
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
    mediaDir: config.grokbotMediaDir,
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
      return { agentId: child.grokbotAgentId ?? null, displayName: child.grokbotDisplayName ?? null };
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
  grokbotBridgeRef = grokbotBridge;

  const systemControls = new SystemControlsService({
    sqlite,
    adminPort: config.adminPort,
    getMaxVolumePercent: () => bridge.getPolicies().maxVolumePercent,
  });
  systemControlsRef = systemControls;

  // Run independent async service initializers in parallel so :4000 binds faster on cold boot
  const [, , , , adminSessionSecret] = await Promise.all([
    deskCloudSync.init(),
    mailWorker.start(),
    grokbotBridge.init(),
    systemControls.init(),
    loadOrCreateSessionSecret(path.join(config.tlsDir, 'session.secret')),
  ]);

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

  const { worksheetService, curriculumMcp, compassSkillInjector, grokVoiceTts, classroomService } =
    initAiAndEducationServices({
    config,
    sqlite,
    db,
    deskFs,
    swayIpc,
    bridge,
    grokbotBridge,
    activityTracker,
    getSessionChildId: () => sessionChildId,
    withEconomyChild,
    recordSystemLog,
  });

  syncMacKeyboardForProfile = (profileId: string) => {
    const child = getChild(sqlite, profileId);
    const enabled = child?.macKeyboardMode ?? bridge.getPolicies().macKeyboardMode ?? true;
    void systemControls.applyMacKeyboardMode(enabled);
  };
  syncMacKeyboardForProfile(sessionChildId);

  const dictationService = new HandyDictationService({
    initialHotkey: initialPolicies.dictationHotkey,
    initialMode: initialPolicies.dictationMode,
    broadcastShellEvent: (event) => bridge.broadcastShellEvent(event),
    getTargetSurface: async () => {
      const ws = await swayIpc.getActiveWorkspace().catch(() => 1);
      return ws === 1 ? 'dom' : 'wayland';
    },
    getActiveVisualTheme: () => getChild(sqlite, sessionChildId)?.visualTheme ?? DEFAULT_VISUAL_THEME,
    assetsDirs: config.sharedAssetsDirs.map((d) => path.resolve(d)),
    isAudioMuted: () => {
      const st = systemControls.getState();
      return Boolean(st.muted || st.volumePercent <= 0);
    },
  });
  dictationServiceRef = dictationService;
  void dictationService.start();

  // TLS certificate material (uses initialLanIp populated by systemControls.init())
  const initialLanIp = systemControls.getLanIp();
  const initialNetIps = collectLocalNetworkSanIps();
  let tlsMaterial: TlsMaterial = await loadOrCreateTls(config.tlsDir, [
    ...(initialLanIp && initialLanIp !== '127.0.0.1' ? [`IP:${initialLanIp}`] : []),
    ...initialNetIps.allIps.map((ip) => `IP:${ip}`),
  ]);
  deviceTls = describeCertificate(tlsMaterial.cert);
  const configuredCorsOrigins = [
    ...(process.env.XPLOREOS_CORS_ORIGINS ?? '')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    'http://127.0.0.1:5174',
    'http://localhost:5174',
  ];

  const helpers = createContextHelpers({
    config,
    sqlite,
    db,
    screenTime,
    economy,
    swayIpc,
    telemetryService,
    deskFs,
    bridge,
    activityTracker,
    tailscaleService,
    systemControls,
    getSessionChildId: () => sessionChildId,
    bindChildSession,
    withEconomyChild,
    kidScreenTime,
    broadcastScreenTime,
    parentTokenOk,
    recordSystemLog,
    getTlsMaterial: () => tlsMaterial,
    setTlsMaterial: (next) => {
      tlsMaterial = next;
    },
    getDeviceTls: () => deviceTls,
    setDeviceTls: (next) => {
      deviceTls = next;
    },
    getAdminServer: () => adminServerRef,
  });

  return {
    config,
    sqlite,
    db,
    screenTime,
    rewardStore,
    economy,
    swayIpc,
    telemetryService,
    deskFs,
    gameSaveSlots,
    gamepadService,
    deskCloudSync,
    mailWorker,
    mailHelpers,
    staticMedia,
    bridge,
    printerService,
    activityTracker,
    emuBrowserService,
    tailscaleService,
    grokbotBridge,
    grokbotSession,
    parentTerminal,
    worksheetService,
    curriculumMcp,
    compassSkillInjector,
    grokVoiceTts,
    classroomService,
    systemControls,
    dictationService,
    wsClients,
    adminWsClients,
    systemAuditLogs,
    sinkholeLogs,
    recentMilestones,
    lastSlideBonusAtByChild,
    parentSessionTokens,
    pinAttempts,
    adminSessionSecret,
    configuredCorsOrigins,
    getSessionChildId: () => sessionChildId,
    getEconomyChildId: () => economyChildId,
    bindChildSession,
    bindGrokbotProfile,
    withEconomyChild,
    getDeviceTls: () => deviceTls,
    setDeviceTls: (next) => {
      deviceTls = next;
    },
    getTlsMaterial: () => tlsMaterial,
    setTlsMaterial: (next) => {
      tlsMaterial = next;
    },
    getAdminBindHost: () => adminBindHost,
    setAdminBindHost: (host) => {
      adminBindHost = host;
    },
    getAdminServer: () => adminServerRef,
    setAdminServer: (server) => {
      adminServerRef = server;
    },
    recordSystemLog,
    issueParentToken,
    parentTokenOk,
    revokeParentTokens,
    kidScreenTime,
    broadcastScreenTime,
    ...helpers,
  };
}
