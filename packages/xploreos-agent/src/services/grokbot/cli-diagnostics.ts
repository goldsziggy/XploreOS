import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { GrokbotConfig, GrokbotSessionStatus } from '@xploreos/shared';
import type { GrokBotCliProbeResult } from '../grokbot-cli-adapter.js';
import {
  EXPIRED_ERROR_RE,
  type ClientMetaInfo,
  type SuggestedFixContext,
} from './types.js';

function readJsonFileSafe<T>(filePath: string): T | null {
  try {
    if (!existsSync(filePath)) return null;
    return JSON.parse(readFileSync(filePath, 'utf8')) as T;
  } catch {
    return null;
  }
}

export function computeSuggestedFix(ctx: SuggestedFixContext): string | null {
  if (!ctx.appInstalled) {
    return 'Install the native Grok Bot Linux desktop client (or Chromium fallback) on this device.';
  }
  if (!ctx.cliAvailable) {
    return 'grok-bot-cli (gbot) is missing. Run Auto-Fix or redeploy XploreOS to install /usr/local/bin/gbot.';
  }
  if (
    ctx.profileSynced &&
    ctx.cliHealthy &&
    (ctx.appSessionUsable || ctx.gatewayAuthPresent) &&
    ctx.serviceState !== 'error'
  ) {
    return null;
  }
  if (ctx.descriptorVersion === 4 || ctx.appSessionCode === 'UNSUPPORTED_VERSION') {
    return 'Grok Bot v1.14+ wrote a v4 gateway descriptor that gbot CLI cannot read yet. Click Auto-Fix to normalize it to v3.';
  }
  if (ctx.appSessionCode === 'AUTH_TOKEN_EXPIRED') {
    return 'Grok Bot auth token expired (HTTP 401). Click Auto-Fix to refresh in the background or Open Grokbot App to Sign In again.';
  }
  if (ctx.serviceState !== 'running') {
    return 'Background Grok Bot service is stopped. Click Auto-Fix or Restart App to start xploreos-grokbot-app.service.';
  }
  if (!ctx.profileSynced) {
    return 'Grok Bot profile directory is missing or unsynced. Click Auto-Fix to repair permissions and symlink.';
  }
  if (ctx.cliHealthy && ctx.appSessionUsable) return null;
  if (
    ctx.authState !== 'expired' &&
    (ctx.signedInDetected || ctx.gatewayAuthPresent || ctx.discoveredUsersCount > 0) &&
    !ctx.appSessionUsable
  ) {
    return 'Grok Bot is signed in, but the gateway session descriptor needs syncing. Click Auto-Fix to refresh gateway-descriptor.json.';
  }
  if (ctx.authState === 'expired') {
    return 'Grok Bot session expired or could not be decrypted. Click Auto-Fix or Sign In Again to refresh credentials.';
  }
  if (ctx.cliHealthy) return null;
  if (ctx.authState === 'needs_login') {
    return 'Sign into Grok Bot using Remote Sign-In or On-Mac Workspace 9 to connect your bots.';
  }
  return ctx.appSessionError || 'Click Auto-Fix to verify and repair the Grok Bot session.';
}

export function classifyAuthFromProbe(
  probe: GrokBotCliProbeResult | null,
  cfg: GrokbotConfig,
  probeError: string | null
): { cliHealthy: boolean; authState: GrokbotSessionStatus['authState']; error: string | null } {
  if (!probe) {
    const err = probeError || 'Unable to probe grok-bot-cli';
    return {
      cliHealthy: false,
      authState: EXPIRED_ERROR_RE.test(err) ? 'expired' : 'needs_login',
      error: err,
    };
  }

  const sessionError = probe.appSessionError || null;
  const combinedError = sessionError || probe.error || probeError || null;
  const hasUsableSession = Boolean(probe.appSessionUsable || probe.gatewayAuthPresent);
  const hasConfiguredLiveCreds = Boolean(
    cfg.hasCredentials && probe.available && probe.doctorOk && !sessionError && !probe.error
  );

  if (probe.available && (hasUsableSession || hasConfiguredLiveCreds)) {
    return { cliHealthy: true, authState: 'authenticated', error: null };
  }

  if (probe.appSessionPresent || (combinedError && EXPIRED_ERROR_RE.test(combinedError))) {
    return {
      cliHealthy: false,
      authState: 'expired',
      error: combinedError || 'Grokbot Thick Client session expired or unreadable',
    };
  }

  return { cliHealthy: false, authState: 'needs_login', error: combinedError };
}

export function detectGrokbotClientInfo(opts: {
  profileDir: string;
  runtimeDir: string;
  platform: NodeJS.Platform;
  binaryExists: (binPath: string) => boolean;
  probeVersion: string | null;
}): ClientMetaInfo {
  const desktopStatus = readJsonFileSafe<{ appVersion?: string }>(
    path.join(opts.profileDir, 'Grok Bot', 'desktop-status.json')
  );
  const desktopVersion =
    typeof desktopStatus?.appVersion === 'string' && desktopStatus.appVersion.trim()
      ? desktopStatus.appVersion.trim()
      : null;

  const meta = readJsonFileSafe<{ kind?: string; binPath?: string | null; version?: string | null }>(
    path.join(opts.runtimeDir, 'client-meta.json')
  );
  if (meta && (meta.kind === 'native' || meta.kind === 'chromium-fallback')) {
    return {
      appInstalled: true,
      appVersion:
        desktopVersion ?? (typeof meta.version === 'string' && meta.version.trim() ? meta.version.trim() : null),
      kind: meta.kind,
      binPath: typeof meta.binPath === 'string' ? meta.binPath : null,
    };
  }

  const explicitBin = process.env.XPLOREOS_GROKBOT_BIN?.trim();
  const nativeCandidates = [
    ...(explicitBin ? [explicitBin] : []),
    '/opt/grokbot/grok-bot',
    '/opt/grokbot/GrokBot',
    '/usr/lib/grokbot/grok-bot',
    '/usr/bin/grok-bot',
  ];
  const readVersionBeside = (candidate: string): string | null => {
    for (const verPath of [
      path.join(path.dirname(candidate), 'version'),
      '/opt/grokbot/version',
      '/usr/lib/grokbot/version',
    ]) {
      try {
        if (existsSync(verPath)) {
          const raw = readFileSync(verPath, 'utf8').split(/\r?\n/)[0]?.trim();
          if (raw) return raw;
        }
      } catch {
        // ignore
      }
    }
    return null;
  };
  for (const candidate of nativeCandidates) {
    if (opts.binaryExists(candidate)) {
      return {
        appInstalled: true,
        appVersion: desktopVersion ?? readVersionBeside(candidate),
        kind: 'native',
        binPath: candidate,
      };
    }
  }

  if (opts.platform === 'linux') {
    try {
      if (existsSync('/opt/grokbot')) {
        const appImage = readdirSync('/opt/grokbot').find((f) => f.endsWith('.AppImage'));
        if (appImage) {
          return {
            appInstalled: true,
            appVersion: desktopVersion,
            kind: 'native',
            binPath: path.join('/opt/grokbot', appImage),
          };
        }
      }
    } catch {
      // ignore
    }
  }

  for (const candidate of ['/usr/bin/chromium-browser', '/usr/bin/chromium', '/usr/bin/google-chrome']) {
    if (opts.binaryExists(candidate)) {
      return {
        appInstalled: true,
        appVersion: desktopVersion ?? 'chromium-fallback',
        kind: 'chromium-fallback',
        binPath: candidate,
      };
    }
  }

  if (opts.platform !== 'linux') {
    return {
      appInstalled: true,
      appVersion: desktopVersion ?? opts.probeVersion ?? 'dev-mock',
      kind: 'chromium-fallback',
      binPath: null,
    };
  }

  return { appInstalled: false, appVersion: desktopVersion, kind: 'none', binPath: null };
}
