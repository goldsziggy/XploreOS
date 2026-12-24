import type Database from 'better-sqlite3';
import { and, eq, gte, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type {
  DeviceControlsState,
  DeviceTlsInfo,
  ScreenTimeGrantKind,
  ScreenTimeGrantSource,
} from '@xploreos/shared';
import * as schema from '../db/schema.js';
import type { XploreOsStateBridge } from '../mcp/server.js';
import {
  findRemoteDesktopScript,
  isChecklistMutationPath,
  readParentToken,
  type AgentRouteContext,
  type TlsMaterial,
} from '../routes/context.js';
import type { ActivityTrackerService } from '../services/activity-tracker.js';
import { childMayUseApp } from '../services/app-gate.js';
import type { ChrootedDeskFs } from '../services/desk-fs.js';
import type { EarnedPlayEngine } from '../services/economy.js';
import type { ChecklistPay } from '../services/homeschool.js';
import type { PayResult } from '../services/learning-store.js';
import { appAllowed, deleteChild, getChild, isChildId } from '../services/profiles.js';
import type { ScreenTimeStore } from '../services/screen-time.js';
import { clampMilestoneRequest } from '../services/skills.js';
import type { SwayIpcService } from '../services/sway-ipc.js';
import type { SystemControlsService } from '../services/system-controls.js';
import type { SystemTelemetryService } from '../services/system-telemetry.js';
import type { TailscaleService } from '../services/tailscale.js';
import {
  buildSanList,
  certIsIosCompliant,
  certMatchesSans,
  collectLocalNetworkSanIps,
  describeCertificate,
  regenerateTls,
} from '../services/tls.js';
import type { AgentConfig } from './config.js';
import type { AgentDb } from './db-init.js';

export interface ContextHelpersDeps {
  config: AgentConfig;
  sqlite: Database.Database;
  db: AgentDb;
  screenTime: ScreenTimeStore;
  economy: EarnedPlayEngine;
  swayIpc: SwayIpcService;
  telemetryService: SystemTelemetryService;
  deskFs: ChrootedDeskFs;
  bridge: XploreOsStateBridge;
  activityTracker: ActivityTrackerService;
  tailscaleService: TailscaleService;
  systemControls: SystemControlsService;
  getSessionChildId: () => string;
  bindChildSession: (profileId: string) => void;
  withEconomyChild: <T>(profileId: string, fn: () => T) => T;
  kidScreenTime: (profileId?: string) => ReturnType<ScreenTimeStore['status']>;
  broadcastScreenTime: (profileId?: string) => void;
  parentTokenOk: (token: unknown) => boolean;
  recordSystemLog: (source: string, level: 'info' | 'warn' | 'error', message: string) => void;
  getTlsMaterial: () => TlsMaterial;
  setTlsMaterial: (next: TlsMaterial) => void;
  getDeviceTls: () => DeviceTlsInfo;
  setDeviceTls: (next: DeviceTlsInfo) => void;
  getAdminServer: () => FastifyInstance | null;
}

export function createContextHelpers(
  deps: ContextHelpersDeps
): Pick<
  AgentRouteContext,
  | 'requireParent'
  | 'gateShellApp'
  | 'applyTimeGrant'
  | 'performDeleteChild'
  | 'applyVolumeMutation'
  | 'applyBrightnessMutation'
  | 'collectSystemTelemetry'
  | 'payLearnCoins'
  | 'payChecklistCoins'
  | 'readDeskDocument'
  | 'buildLiveActivityForChild'
  | 'regenerateTlsWithNetworkSans'
  | 'ensureTlsSansCurrent'
  | 'checklistBroadcastHook'
> {
  const {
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
    getSessionChildId,
    bindChildSession,
    withEconomyChild,
    kidScreenTime,
    broadcastScreenTime,
    parentTokenOk,
    recordSystemLog,
    getTlsMaterial,
    setTlsMaterial,
    getDeviceTls,
    setDeviceTls,
    getAdminServer,
  } = deps;

  const requireParent = (req: FastifyRequest, reply: FastifyReply, allowQueryToken = false): boolean => {
    if (systemControls.mustChangePin()) {
      reply.code(409).send({ ok: false, mustChangePin: true, error: 'Choose a new Parent PIN before continuing' });
      return false;
    }
    if (!parentTokenOk(readParentToken(req, allowQueryToken))) {
      reply.code(401).send({ ok: false, error: 'Parent PIN required' });
      return false;
    }
    return true;
  };

  const gateShellApp = (slug: string, writing: boolean) => {
    const time = kidScreenTime();
    const decision = childMayUseApp({
      allowed: appAllowed(sqlite, getSessionChildId(), slug),
      timeUp: time.timeUp,
      bedtimeActive: time.bedtimeActive,
      writing,
    });
    if (!decision.ok) return { ok: false as const, status: 403, error: decision.error };
    return { ok: true as const };
  };

  const applyTimeGrant = (
    profileId: string,
    kind: ScreenTimeGrantKind | undefined,
    source: ScreenTimeGrantSource
  ) => {
    if (!isChildId(sqlite, profileId)) {
      return { ok: false as const, statusCode: 404, body: { ok: false, error: 'Child profile not found' } };
    }
    if (kind !== 'plus_15' && kind !== 'plus_30' && kind !== 'plus_60' && kind !== 'until_bedtime') {
      return {
        ok: false as const,
        statusCode: 400,
        body: { ok: false, error: 'Choose +15, +30, +60, or until bedtime' },
      };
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
    if (!result.ok) return { ok: false as const, statusCode: 400, body: result };
    if (profileId === getSessionChildId()) broadcastScreenTime(profileId);
    return { ok: true as const, body: { ok: true, clamped: result.clamped, screenTime: result.status } };
  };

  const performDeleteChild = (id: string) => {
    const deleted = deleteChild(sqlite, id);
    if (!deleted.ok) return deleted;
    if (getSessionChildId() === id) bindChildSession(deleted.nextActiveChildId);
    recordSystemLog('profiles', 'info', `Removed explorer account "${deleted.displayName}" (${id})`);
    bridge.broadcastShellEvent({
      type: 'PROFILE_DELETED',
      profileId: id,
      nextActiveChildId: deleted.nextActiveChildId,
    });
    return deleted;
  };

  const applyVolumeMutation = async (body: {
    volumePercent?: number;
    delta?: number;
    muted?: boolean;
    toggleMute?: boolean;
  }): Promise<DeviceControlsState> => {
    const maxCap = bridge.getPolicies().maxVolumePercent;
    if (typeof body.volumePercent === 'number' && Number.isFinite(body.volumePercent)) {
      await systemControls.setVolume(body.volumePercent, maxCap);
    } else if (typeof body.delta === 'number' && Number.isFinite(body.delta)) {
      await systemControls.adjustVolume(body.delta, maxCap);
    }
    if (typeof body.muted === 'boolean') await systemControls.setMuted(body.muted, maxCap);
    else if (body.toggleMute === true) await systemControls.toggleMute(maxCap);
    const controls = systemControls.getState(maxCap);
    bridge.broadcastShellEvent({ type: 'DEVICE_CONTROLS_UPDATED', controls, osd: 'volume' });
    return controls;
  };

  const applyBrightnessMutation = async (body: {
    brightnessPercent?: number;
    delta?: number;
    keyboardBacklightPercent?: number;
    keyboardDelta?: number;
  }): Promise<DeviceControlsState> => {
    let displayChanged = false;
    let keyboardChanged = false;
    if (typeof body.brightnessPercent === 'number' && Number.isFinite(body.brightnessPercent)) {
      await systemControls.setBrightness(body.brightnessPercent);
      displayChanged = true;
    } else if (typeof body.delta === 'number' && Number.isFinite(body.delta)) {
      await systemControls.adjustBrightness(body.delta);
      displayChanged = true;
    }
    if (typeof body.keyboardBacklightPercent === 'number' && Number.isFinite(body.keyboardBacklightPercent)) {
      await systemControls.setKeyboardBacklight(body.keyboardBacklightPercent);
      keyboardChanged = true;
    } else if (typeof body.keyboardDelta === 'number' && Number.isFinite(body.keyboardDelta)) {
      await systemControls.adjustKeyboardBacklight(body.keyboardDelta);
      keyboardChanged = true;
    }
    const controls = systemControls.getState();
    const osd = displayChanged ? 'brightness' : keyboardChanged ? 'keyboard' : undefined;
    bridge.broadcastShellEvent({ type: 'DEVICE_CONTROLS_UPDATED', controls, ...(osd ? { osd } : {}) });
    return controls;
  };

  const collectSystemTelemetry = async () => {
    const ts = await tailscaleService.getStatus(getDeviceTls().sans ?? []).catch(() => null);
    return telemetryService.collect({ systemControls, swayIpc, getTailscaleStatus: async () => ts });
  };

  const payLearnCoins = (profileId: string, slug: string, coins: number, label: string): PayResult =>
    withEconomyChild(profileId, () => {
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

  const payChecklistCoins: ChecklistPay = (profileId, coins, reason, note, appSlug) =>
    withEconomyChild(profileId, () => {
      const balance = bridge.addLedgerEntry(coins, reason, note, appSlug);
      bridge.broadcastShellEvent({ type: 'COINS_UPDATED', balance, delta: coins, note, profileId });
      return { awarded: coins, balance };
    });

  const readDeskDocument = async (profileId: string, folder: string, filename: string) => {
    const file = await deskFs.readFile(folder, filename, undefined, profileId);
    if (file.extension === '.PNG') {
      const imageDataUrl =
        file.buffer.length <= 1_500_000 ? `data:image/png;base64,${file.buffer.toString('base64')}` : null;
      return { imageDataUrl };
    }
    return { text: file.buffer.toString('utf8').slice(0, 8000) };
  };

  const buildLiveActivityForChild = (childId: string) => {
    const isCurrentSession = childId === getSessionChildId();
    return activityTracker.getLiveActivity(childId, {
      childName: getChild(sqlite, childId)?.displayName,
      activePlaySession: isCurrentSession ? economy.getActivePlaySession() : null,
      openWindows: isCurrentSession ? swayIpc.getCachedWindows() : [],
      screenSnapshotAvailable: Boolean(findRemoteDesktopScript()),
    });
  };

  const regenerateTlsWithNetworkSans = async (
    existingTs?: Awaited<ReturnType<TailscaleService['getStatus']>>
  ) => {
    if (!existingTs) tailscaleService.invalidateCache();
    const ts = existingTs ?? (await tailscaleService.getStatus(getDeviceTls().sans ?? [], { force: true }));
    const lanIp = systemControls.getLanIp();
    const netIps = collectLocalNetworkSanIps();
    const nextTls = await regenerateTls(config.tlsDir, {
      lanIp: lanIp && lanIp !== '127.0.0.1' ? lanIp : null,
      lanIps: netIps.lanIps,
      tailscaleIp: ts.tailnetIp ?? netIps.tailscaleIpv4,
      tailscaleIpv6: ts.tailnetIpv6 ?? netIps.tailscaleIpv6,
      tailscaleDns: ts.magicDnsName,
    });
    setTlsMaterial(nextTls);
    const nextDeviceTls = describeCertificate(nextTls.cert);
    setDeviceTls(nextDeviceTls);
    const rawServer = getAdminServer()?.server as unknown as {
      setSecureContext?: (opts: { key: Buffer; cert: Buffer }) => void;
    };
    if (typeof rawServer?.setSecureContext === 'function') {
      rawServer.setSecureContext({ key: nextTls.key, cert: nextTls.cert });
    }
    tailscaleService.invalidateCache();
    const updatedTailscale = await tailscaleService.getStatus(nextDeviceTls.sans ?? [], { force: true });
    bridge.broadcastShellEvent({ type: 'TAILSCALE_UPDATED', tailscale: updatedTailscale });
    recordSystemLog('tls', 'info', `Regenerated HTTPS TLS cert with SANs: ${(nextDeviceTls.sans ?? []).join(', ')}`);
    return { tls: nextDeviceTls, tailscale: updatedTailscale };
  };

  let tlsAutoRefreshInFlight: Promise<void> | null = null;
  const ensureTlsSansCurrent = async (
    tsHint?: Awaited<ReturnType<TailscaleService['getStatus']>>
  ): Promise<void> => {
    if (tlsAutoRefreshInFlight) return tlsAutoRefreshInFlight;
    const run = (async () => {
      const ts =
        tsHint ?? (await tailscaleService.getStatus(getDeviceTls().sans ?? [], { force: true }).catch(() => null));
      const lanIp = systemControls.getLanIp();
      const netIps = collectLocalNetworkSanIps();
      const desiredSans = buildSanList({
        lanIp: lanIp && lanIp !== '127.0.0.1' ? lanIp : null,
        lanIps: netIps.lanIps,
        tailscaleIp: ts?.tailnetIp ?? netIps.tailscaleIpv4,
        tailscaleIpv6: ts?.tailnetIpv6 ?? netIps.tailscaleIpv6,
        tailscaleDns: ts?.magicDnsName ?? null,
      });
      const currentTls = getTlsMaterial();
      if (!certIsIosCompliant(currentTls.cert) || !certMatchesSans(currentTls.cert, desiredSans)) {
        await regenerateTlsWithNetworkSans(ts ?? undefined);
      }
    })()
      .catch((err) => {
        recordSystemLog(
          'tls',
          'warn',
          `TLS SAN auto-refresh skipped: ${err instanceof Error ? err.message : String(err)}`
        );
      })
      .finally(() => {
        tlsAutoRefreshInFlight = null;
      });
    tlsAutoRefreshInFlight = run;
    return run;
  };

  const checklistBroadcastHook = async (req: FastifyRequest, reply: FastifyReply) => {
    if (reply.statusCode >= 200 && reply.statusCode < 300 && isChecklistMutationPath(req.url, req.method)) {
      const params = req.params as { profileId?: string } | undefined;
      const profileId =
        typeof params?.profileId === 'string' && params.profileId ? params.profileId : getSessionChildId();
      bridge.broadcastShellEvent({ type: 'CHECKLIST_UPDATED', profileId });
    }
  };

  return {
    requireParent,
    gateShellApp,
    applyTimeGrant,
    performDeleteChild,
    applyVolumeMutation,
    applyBrightnessMutation,
    collectSystemTelemetry,
    payLearnCoins,
    payChecklistCoins,
    readDeskDocument,
    buildLiveActivityForChild,
    regenerateTlsWithNetworkSans,
    ensureTlsSansCurrent,
    checklistBroadcastHook,
  };
}
