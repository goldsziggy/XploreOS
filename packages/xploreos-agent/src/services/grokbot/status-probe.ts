import {
  GrokbotSessionStatusSchema,
  type GrokbotAppSessionCheck,
  type GrokbotDiscoveredBot,
  type GrokbotSessionStatus,
} from '@xploreos/shared';
import type { GrokBotCliProbeResult } from '../grokbot-cli-adapter.js';
import {
  classifyAuthFromProbe,
  computeSuggestedFix,
  detectGrokbotClientInfo,
  inspectLocalProfileFiles,
  normalizeGatewayDescriptorV4ToV3,
  syncGatewayDescriptorFromSecrets,
} from './cli-health.js';
import { ensureProfileDirPermissions } from './service-lifecycle.js';
import {
  EXPIRED_ERROR_RE,
  GROKBOT_AUTH_STREAM_WS_PATH,
  type GrokbotBridgeAdapterLike,
} from './types.js';

export interface DiscoveredBotsResult {
  bots: GrokbotDiscoveredBot[];
  activeBotId: string | null;
  authError?: string | null;
  timedOut?: boolean;
}

export interface ProbeFreshStatusContext {
  platform: NodeJS.Platform;
  profileDir: string;
  runtimeDir: string;
  autoSyncDescriptor: boolean;
  fetchImpl?: typeof fetch;
  binaryExists: (binPath: string) => boolean;
  grokbotBridge: GrokbotBridgeAdapterLike;
  recordLog?: (source: string, level: 'info' | 'warn' | 'error', message: string) => void;
  queryServiceState: () => Promise<GrokbotSessionStatus['serviceState']>;
  getActiveAuthMode: () => GrokbotSessionStatus['activeAuthMode'];
  getLastAuthError: () => string | null;
  clearLastAuthError: () => void;
  resolveDiscoveredBots?: (
    fallbackAllowedAgentId: string | null,
    bypassCache?: boolean
  ) => Promise<DiscoveredBotsResult>;
}

export async function listDiscoveredBotsBestEffort(
  grokbotBridge: GrokbotBridgeAdapterLike,
  fallbackAllowedAgentId: string | null
): Promise<DiscoveredBotsResult> {
  const listFn = grokbotBridge.listParentAgents;
  const fallbackId = fallbackAllowedAgentId?.trim() || null;
  if (!listFn) return { bots: [], activeBotId: fallbackId };

  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    type RaceOutcome =
      | { kind: 'ok'; res: Awaited<ReturnType<NonNullable<GrokbotBridgeAdapterLike['listParentAgents']>>> }
      | { kind: 'err'; message: string }
      | { kind: 'timeout' };

    const timeoutPromise = new Promise<RaceOutcome>((resolve) => {
      timer = setTimeout(() => resolve({ kind: 'timeout' }), 7_000);
      timer.unref?.();
    });
    const listPromise: Promise<RaceOutcome> = listFn()
      .then((res): RaceOutcome => ({ kind: 'ok', res }))
      .catch((err): RaceOutcome => ({
        kind: 'err',
        message: err instanceof Error ? err.message : String(err),
      }));

    const outcome = await Promise.race([listPromise, timeoutPromise]);
    if (outcome.kind === 'timeout') {
      return { bots: [], activeBotId: fallbackId, timedOut: true };
    }
    if (outcome.kind === 'err') {
      const authError = EXPIRED_ERROR_RE.test(outcome.message) ? outcome.message : null;
      return { bots: [], activeBotId: fallbackId, ...(authError ? { authError } : {}) };
    }
    const res = outcome.res;
    if (!res || !Array.isArray(res.agents)) {
      return { bots: [], activeBotId: fallbackId };
    }
    const bots: GrokbotDiscoveredBot[] = res.agents
      .filter((a) => Boolean(a?.agentId?.trim()))
      .map((a) => ({
        id: a.agentId.trim(),
        name: (a.name || a.agentId).trim(),
        status: a.status?.trim() || 'ready',
        ...(a.title?.trim() ? { title: a.title.trim() } : {}),
        ...(a.description?.trim() ? { description: a.description.trim() } : {}),
        ...(a.avatarColor?.trim() ? { avatarColor: a.avatarColor.trim() } : {}),
        ...(a.avatarShape?.trim() ? { avatarShape: a.avatarShape.trim() } : {}),
      }));
    const activeBotId =
      res.activeCompanion?.agentId?.trim() ||
      res.allowedAgentId?.trim() ||
      fallbackId ||
      bots[0]?.id ||
      null;
    return { bots, activeBotId };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const authError = EXPIRED_ERROR_RE.test(msg) ? msg : null;
    return { bots: [], activeBotId: fallbackId, ...(authError ? { authError } : {}) };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function probeFreshGrokbotStatus(
  ctx: ProbeFreshStatusContext,
  probeOverride?: GrokBotCliProbeResult,
  skipPermissionCheck = false
): Promise<GrokbotSessionStatus> {
  if (ctx.platform === 'linux' && !skipPermissionCheck) {
    await ensureProfileDirPermissions(ctx.profileDir, ctx.platform);
  }

  let local = inspectLocalProfileFiles(ctx.profileDir);
  if (local.descriptorVersion === 4 && normalizeGatewayDescriptorV4ToV3(ctx.profileDir)) {
    ctx.recordLog?.(
      'grokbot-session',
      'info',
      'Normalized Grok Bot gateway-descriptor.json from version 4 to version 3 for gbot CLI compatibility'
    );
    local = inspectLocalProfileFiles(ctx.profileDir);
  }

  let probe: GrokBotCliProbeResult | null = probeOverride ?? null;
  let probeErr: string | null = null;
  const [serviceState] = await Promise.all([
    ctx.queryServiceState(),
    probe
      ? Promise.resolve()
      : ctx.grokbotBridge
          .probeCli()
          .then((res) => {
            probe = res;
          })
          .catch((err) => {
            probeErr = err instanceof Error ? err.message : String(err);
          }),
  ]);

  if (
    !probeOverride &&
    (local.signedInDetected || local.hasAccessToken) &&
    probe &&
    probe.gatewayAuthPresent &&
    !probe.appSessionUsable &&
    (ctx.platform === 'linux' || ctx.autoSyncDescriptor)
  ) {
    const syncRes = await syncGatewayDescriptorFromSecrets(ctx.profileDir, {
      fetchImpl: ctx.fetchImpl,
      timeoutMs: 8_000,
    }).catch(() => null);
    if (syncRes?.synced) {
      ctx.recordLog?.('grokbot-session', 'info', `Auto-synced Grok Bot gateway-descriptor.json (${syncRes.action})`);
      local = inspectLocalProfileFiles(ctx.profileDir);
      probeErr = null;
      await ctx.grokbotBridge
        .probeCli()
        .then((res) => {
          probe = res;
        })
        .catch((err) => {
          probeErr = err instanceof Error ? err.message : String(err);
        });
    }
  }

  const cfg = ctx.grokbotBridge.getPublicConfig();
  let classified = classifyAuthFromProbe(probe, cfg, probeErr);
  const client = detectGrokbotClientInfo({
    profileDir: ctx.profileDir,
    runtimeDir: ctx.runtimeDir,
    platform: ctx.platform,
    binaryExists: ctx.binaryExists,
    probeVersion: probe?.version ?? null,
  });

  const cfgAuthError =
    cfg.mode === 'live' && cfg.lastError && EXPIRED_ERROR_RE.test(cfg.lastError)
      ? cfg.lastError
      : null;

  let botDiscovery: DiscoveredBotsResult = { bots: [], activeBotId: null };
  if (classified.cliHealthy) {
    botDiscovery = ctx.resolveDiscoveredBots
      ? await ctx.resolveDiscoveredBots(cfg.allowedAgentId || null, Boolean(cfgAuthError))
      : await listDiscoveredBotsBestEffort(ctx.grokbotBridge, cfg.allowedAgentId || null);

    if (
      botDiscovery.authError &&
      !probeOverride &&
      (local.signedInDetected || local.hasAccessToken) &&
      (ctx.platform === 'linux' || ctx.autoSyncDescriptor)
    ) {
      const syncRes = await syncGatewayDescriptorFromSecrets(ctx.profileDir, {
        fetchImpl: ctx.fetchImpl,
        timeoutMs: 8_000,
        force: true,
      }).catch(() => null);
      if (syncRes?.synced) {
        ctx.recordLog?.('grokbot-session', 'info', `Refreshed Grok Bot descriptor after 401 (${syncRes.action})`);
        local = inspectLocalProfileFiles(ctx.profileDir);
        botDiscovery = await listDiscoveredBotsBestEffort(ctx.grokbotBridge, cfg.allowedAgentId || null);
      }
    }
  }

  let liveAuthExpiredError: string | null = botDiscovery.authError ?? null;
  if (!liveAuthExpiredError && classified.cliHealthy && cfgAuthError) {
    if (!ctx.grokbotBridge.listParentAgents || botDiscovery.timedOut) {
      liveAuthExpiredError = cfgAuthError;
    }
  }

  if (liveAuthExpiredError) {
    classified = {
      cliHealthy: false,
      authState: 'expired',
      error: liveAuthExpiredError,
    };
  } else if (classified.authState === 'authenticated' && classified.cliHealthy) {
    ctx.clearLastAuthError();
  }

  const discoveredBots = classified.cliHealthy ? botDiscovery.bots : [];
  const activeBotId = classified.cliHealthy ? botDiscovery.activeBotId : null;

  const signedInDetected =
    local.signedInDetected || (!local.desktopStatusPresent && Boolean(probe?.appSessionUsable));
  const gatewayAuthPresent = Boolean(probe?.gatewayAuthPresent);
  const grokBotAppSession: GrokbotAppSessionCheck = liveAuthExpiredError
    ? {
        present: Boolean(probe?.appSessionPresent ?? local.descriptorPresent),
        usable: false,
        code: 'AUTH_TOKEN_EXPIRED',
        error: liveAuthExpiredError,
      }
    : {
        present: Boolean(probe?.appSessionPresent ?? local.descriptorPresent),
        usable: Boolean(probe?.appSessionUsable),
        ...(probe?.appSessionCode ? { code: probe.appSessionCode } : {}),
        ...(probe?.appSessionError ? { error: probe.appSessionError } : {}),
      };

  const suggestedFix = computeSuggestedFix({
    appInstalled: client.appInstalled,
    serviceState,
    signedInDetected,
    profileSynced: local.profileSynced,
    cliAvailable: Boolean(probe?.available ?? cfg.cliAvailable),
    cliHealthy: classified.cliHealthy,
    gatewayAuthPresent,
    appSessionPresent: grokBotAppSession.present,
    appSessionUsable: grokBotAppSession.usable,
    appSessionCode: grokBotAppSession.code ?? null,
    appSessionError: grokBotAppSession.error ?? null,
    descriptorVersion: local.descriptorVersion,
    authState: classified.authState,
    discoveredUsersCount: local.discoveredUsersCount,
  });

  const activeAuthMode = ctx.getActiveAuthMode();
  return GrokbotSessionStatusSchema.parse({
    appInstalled: client.appInstalled,
    appVersion: client.appVersion,
    clientKind: client.kind,
    serviceState,
    authState: classified.authState,
    signedInDetected,
    profileSynced: local.profileSynced,
    cliHealthy: classified.cliHealthy,
    gatewayAuthPresent,
    grokBotAppSession,
    discoveredUsersCount: local.discoveredUsersCount,
    discoveredBots,
    activeBotId,
    activeAuthMode,
    authStreamWsPath: activeAuthMode === 'remote_stream' ? GROKBOT_AUTH_STREAM_WS_PATH : null,
    lastCheckedAt: new Date().toISOString(),
    lastAuthError: classified.error ?? ctx.getLastAuthError(),
    suggestedFix,
  });
}
