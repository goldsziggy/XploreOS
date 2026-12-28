import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { GrokbotSessionStatus } from '@xploreos/shared';
import {
  clearSandSecretsAuthCache,
  inspectLocalProfileFiles,
  normalizeGatewayDescriptorV4ToV3,
  syncGatewayDescriptorFromSecrets,
} from './cli-health.js';
import { ensureProfileDirPermissions } from './service-lifecycle.js';
import {
  EXPIRED_ERROR_RE,
  type GrokbotBridgeAdapterLike,
  type GrokbotSessionExecRunner,
} from './types.js';

export interface GrokbotRecoveryContext {
  platform: NodeJS.Platform;
  profileDir: string;
  serviceName: string;
  fetchImpl?: typeof fetch;
  refreshWaitMs?: number;
  grokbotBridge: GrokbotBridgeAdapterLike;
  execRunner: GrokbotSessionExecRunner;
  recordLog?: (source: string, level: 'info' | 'warn' | 'error', message: string) => void;
  stopAuthSilent: () => Promise<void>;
  queryServiceState: () => Promise<GrokbotSessionStatus['serviceState']>;
  probeFreshStatus: () => Promise<GrokbotSessionStatus>;
  broadcast: (status: GrokbotSessionStatus) => void;
  clearCacheAndError: () => void;
  setLastAuthError: (err: string | null) => void;
  setMockServiceRunning: () => void;
}

export async function runGrokbotRestartApp(ctx: GrokbotRecoveryContext): Promise<GrokbotSessionStatus> {
  await ctx.stopAuthSilent();
  ctx.clearCacheAndError();

  if (ctx.platform === 'linux') {
    const res = await ctx.execRunner('systemctl', ['restart', ctx.serviceName], { timeoutMs: 12_000 });
    if (res.exitCode !== 0 && res.stderr.trim()) {
      ctx.setLastAuthError(`Service restart failed: ${res.stderr.trim().slice(0, 200)}`);
    }
  } else {
    ctx.setMockServiceRunning();
  }

  ctx.recordLog?.('grokbot-session', 'info', 'Restarted xploreos-grokbot-app background service');
  const status = await ctx.probeFreshStatus();
  ctx.broadcast(status);
  return status;
}

export async function runGrokbotResetSession(ctx: GrokbotRecoveryContext): Promise<GrokbotSessionStatus> {
  await ctx.stopAuthSilent();
  ctx.clearCacheAndError();

  if (ctx.platform === 'linux') {
    await ctx.execRunner('systemctl', ['stop', ctx.serviceName], { timeoutMs: 10_000 });
  }
  try {
    if (existsSync(ctx.profileDir)) {
      const entries = await fs.readdir(ctx.profileDir);
      await Promise.all(
        entries.map((entry) => fs.rm(path.join(ctx.profileDir, entry), { recursive: true, force: true }))
      );
    }
  } catch {
    await fs.rm(ctx.profileDir, { recursive: true, force: true }).catch(() => {});
  }
  await ensureProfileDirPermissions(ctx.profileDir, ctx.platform);
  clearSandSecretsAuthCache(ctx.profileDir);
  await ctx.grokbotBridge.updateConfig({ clearCredentials: true });

  if (ctx.platform === 'linux') {
    await ctx.execRunner('systemctl', ['start', ctx.serviceName], { timeoutMs: 10_000 });
  } else {
    ctx.setMockServiceRunning();
  }

  ctx.recordLog?.('grokbot-session', 'warn', 'Reset Grokbot Thick Client profile and cleared stored credentials');
  const status = await ctx.probeFreshStatus();
  ctx.broadcast(status);
  return status;
}

export async function runGrokbotAutofix(
  ctx: GrokbotRecoveryContext
): Promise<{ status: GrokbotSessionStatus; actionsTaken: string[]; fixed: boolean }> {
  const actionsTaken: string[] = [];
  await ensureProfileDirPermissions(ctx.profileDir, ctx.platform);
  actionsTaken.push('Verified root-only profile permissions (0700) and config symlink');

  let local = inspectLocalProfileFiles(ctx.profileDir);
  let attemptedSandboxSync = false;
  let sandboxAuthExpired = false;

  if (local.descriptorVersion === 4 && normalizeGatewayDescriptorV4ToV3(ctx.profileDir)) {
    actionsTaken.push('Normalized gateway-descriptor.json from v4 to v3');
    local = inspectLocalProfileFiles(ctx.profileDir);
  }

  if (local.hasAccessToken) {
    attemptedSandboxSync = true;
    const syncRes = await syncGatewayDescriptorFromSecrets(ctx.profileDir, {
      fetchImpl: ctx.fetchImpl,
      force: true,
    });
    if (syncRes.synced) {
      actionsTaken.push(
        syncRes.action === 'normalized_v4_to_v3'
          ? 'Normalized gateway-descriptor.json from v4 to v3'
          : 'Synced gateway-descriptor.json from active account via EnsureSandBox (wake)'
      );
      local = inspectLocalProfileFiles(ctx.profileDir);
    } else if (syncRes.error) {
      actionsTaken.push(`Gateway descriptor sync warning: ${syncRes.error}`);
      if (EXPIRED_ERROR_RE.test(syncRes.error)) {
        sandboxAuthExpired = true;
      }
    }
  }

  const serviceState = await ctx.queryServiceState();
  if (sandboxAuthExpired) {
    if (ctx.platform === 'linux') {
      await ctx.execRunner('systemctl', ['restart', ctx.serviceName], { timeoutMs: 12_000 });
    } else {
      ctx.setMockServiceRunning();
    }
    actionsTaken.push(`Launched ${ctx.serviceName} to refresh expired OAuth token`);

    const waitBudgetMs = ctx.refreshWaitMs ?? 0;
    if (ctx.platform === 'linux' && waitBudgetMs > 0) {
      const deadline = Date.now() + waitBudgetMs;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 3_000));
        clearSandSecretsAuthCache(ctx.profileDir);
        const retry = await syncGatewayDescriptorFromSecrets(ctx.profileDir, {
          fetchImpl: ctx.fetchImpl,
          force: true,
        }).catch(() => null);
        if (retry?.synced) {
          sandboxAuthExpired = false;
          actionsTaken.push('Refreshed Grok Bot credentials via background desktop client');
          break;
        }
      }
    }
  } else if (serviceState === 'stopped') {
    if (ctx.platform === 'linux') {
      await ctx.execRunner('systemctl', ['start', ctx.serviceName], { timeoutMs: 10_000 });
    } else {
      ctx.setMockServiceRunning();
    }
    actionsTaken.push(`Started ${ctx.serviceName}`);
  } else if (serviceState === 'error' || (!local.signedInDetected && !local.hasAccessToken)) {
    if (ctx.platform === 'linux') {
      await ctx.execRunner('systemctl', ['restart', ctx.serviceName], { timeoutMs: 12_000 });
    } else {
      ctx.setMockServiceRunning();
    }
    actionsTaken.push(`Restarted ${ctx.serviceName}`);
  }

  ctx.clearCacheAndError();
  let status = await ctx.probeFreshStatus();

  if (
    !status.grokBotAppSession.usable &&
    !attemptedSandboxSync &&
    inspectLocalProfileFiles(ctx.profileDir).hasAccessToken
  ) {
    const retrySync = await syncGatewayDescriptorFromSecrets(ctx.profileDir, {
      fetchImpl: ctx.fetchImpl,
      force: true,
    });
    if (retrySync.synced) {
      actionsTaken.push('Refreshed stale gateway-descriptor.json via EnsureSandBox');
      ctx.clearCacheAndError();
      status = await ctx.probeFreshStatus();
    } else if (retrySync.error) {
      actionsTaken.push(`Gateway descriptor refresh warning: ${retrySync.error}`);
    }
  }

  const fixed = Boolean(
    status.cliHealthy && status.authState === 'authenticated' && status.grokBotAppSession.usable
  );
  ctx.broadcast(status);
  ctx.recordLog?.(
    'grokbot-session',
    'info',
    `Grok Bot auto-fix completed (fixed=${fixed}): ${actionsTaken.join('; ')}`
  );
  return {
    status,
    actionsTaken,
    fixed,
  };
}
