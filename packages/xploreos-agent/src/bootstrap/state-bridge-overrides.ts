import type Database from 'better-sqlite3';
import { execFile } from 'node:child_process';
import type { DeviceControlsState, DeviceTlsInfo, ShellWsEvent } from '@xploreos/shared';
import type { XploreOsStateBridge } from '../mcp/server.js';
import { ADMIN_MIRRORED_WS_EVENTS, type WsClientLike } from '../routes/context.js';
import type { createPinAttemptGuard } from '../services/admin-auth.js';
import type { ChrootedDeskFs } from '../services/desk-fs.js';
import type { EarnedPlayEngine } from '../services/economy.js';
import type { GrokbotBridgeService } from '../services/grokbot-bridge.js';
import { isChildId } from '../services/profiles.js';
import type { ScreenTimeStore } from '../services/screen-time.js';
import { regenerateChromiumPolicy } from '../services/sideloader.js';
import type { SwayIpcService } from '../services/sway-ipc.js';
import type { SystemControlsService } from '../services/system-controls.js';
import type { TailscaleService } from '../services/tailscale.js';

export interface OverridesAndControlsBridgeDeps {
  sqlite: Database.Database;
  economy: EarnedPlayEngine;
  swayIpc: SwayIpcService;
  deskFs: ChrootedDeskFs;
  screenTime: ScreenTimeStore;
  wsClients: Set<WsClientLike>;
  adminWsClients: Set<WsClientLike>;
  pinAttempts: ReturnType<typeof createPinAttemptGuard>;
  getSessionChildId: () => string;
  getDeviceTls: () => DeviceTlsInfo;
  getGrokbotBridge: () => GrokbotBridgeService;
  getSystemControls: () => SystemControlsService;
  getTailscaleService: () => TailscaleService;
  recordSystemLog: (source: string, level: 'info' | 'warn' | 'error', message: string) => void;
  broadcastScreenTime: (profileId?: string) => void;
}

export function createOverridesAndControlsBridgePart(
  deps: OverridesAndControlsBridgeDeps,
  self: () => XploreOsStateBridge
): Pick<
  XploreOsStateBridge,
  | 'runSystemControl'
  | 'getGrokbotConfig'
  | 'updateGrokbotConfig'
  | 'getGrokbotTranscript'
  | 'listGrokbotAgents'
  | 'assignGrokbotBot'
  | 'createGrokbotBot'
  | 'listGrokbotSkills'
  | 'getDeviceControls'
  | 'setDeviceControls'
  | 'enforceMaxVolume'
  | 'broadcastShellEvent'
  | 'setFreeExploreMode'
  | 'setBedtimeOverride'
  | 'unlockAppOverride'
  | 'clearAllLocks'
  | 'getTailscaleStatus'
> {
  const {
    sqlite,
    economy,
    swayIpc,
    deskFs,
    screenTime,
    wsClients,
    adminWsClients,
    pinAttempts,
    getSessionChildId,
    getDeviceTls,
    getGrokbotBridge,
    getSystemControls,
    getTailscaleService,
    recordSystemLog,
    broadcastScreenTime,
  } = deps;

  return {
    async runSystemControl(action) {
      switch (action) {
        case 'status':
          return { deviceStatus: self().getDeviceStatus() };
        case 'sync_chromium_policy': {
          const res = await regenerateChromiumPolicy(self().listApps());
          return { chromiumPolicy: res };
        }
        case 'prune_backups': {
          const pruned = await deskFs.pruneExpiredBackups();
          return { prunedCount: pruned };
        }
        case 'reload_catalog': {
          self().broadcastShellEvent({ type: 'CATALOG_UPDATED' });
          return { appCount: self().listApps().length };
        }
        case 'lock_screen': {
          const frozen = economy.freezePlaySession('desktop', 'XploreOS Session');
          if (frozen) self().broadcastShellEvent({ type: 'PLAY_FROZEN', session: frozen });
          self().broadcastShellEvent({
            type: 'SCREEN_BANNER',
            message: 'Parent Lock enabled. Take a break!',
            speakTts: true,
          });
          return { locked: true };
        }
        case 'sleep': {
          self().broadcastShellEvent({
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
      return getGrokbotBridge().getPublicConfig();
    },

    async updateGrokbotConfig(input) {
      return getGrokbotBridge().updateConfig(input);
    },

    getGrokbotTranscript(limit = 60) {
      return getGrokbotBridge().getMessages(limit);
    },

    async listGrokbotAgents(profileId?: string) {
      const focusId = profileId && isChildId(sqlite, profileId) ? profileId : getSessionChildId();
      return getGrokbotBridge().listParentAgents(focusId);
    },

    async assignGrokbotBot(input) {
      if (input.profileId && !isChildId(sqlite, input.profileId)) {
        throw new Error('Child profile not found');
      }
      return getGrokbotBridge().assignBotToChild(input);
    },

    async createGrokbotBot(input) {
      if (input.assignToProfileId && !isChildId(sqlite, input.assignToProfileId)) {
        throw new Error('Child profile not found');
      }
      return getGrokbotBridge().createRemoteBot(input);
    },

    async listGrokbotSkills() {
      return getGrokbotBridge().listRemoteSkills();
    },

    getDeviceControls(): DeviceControlsState {
      return getSystemControls().getState();
    },

    async setDeviceControls(input) {
      const systemControls = getSystemControls();
      const maxCap = self().getPolicies().maxVolumePercent;
      if (typeof input.volumePercent === 'number') await systemControls.setVolume(input.volumePercent, maxCap);
      if (typeof input.muted === 'boolean') await systemControls.setMuted(input.muted, maxCap);
      if (typeof input.brightnessPercent === 'number') await systemControls.setBrightness(input.brightnessPercent);
      if (typeof input.keyboardBacklightPercent === 'number') {
        await systemControls.setKeyboardBacklight(input.keyboardBacklightPercent);
      }
      if (typeof input.wifiEnabled === 'boolean') await systemControls.toggleWifi(input.wifiEnabled);
      const controls = systemControls.getState(maxCap);
      self().broadcastShellEvent({ type: 'DEVICE_CONTROLS_UPDATED', controls });
      return controls;
    },

    async enforceMaxVolume(maxVolumePercent: number) {
      return getSystemControls().enforceMaxVolume(maxVolumePercent);
    },

    broadcastShellEvent(event: ShellWsEvent) {
      const payload = JSON.stringify(event);
      const MAX_WS_BUFFERED_BYTES = 512 * 1024;
      const safeSend = (pool: Set<WsClientLike>, client: WsClientLike): void => {
        if (typeof client.readyState === 'number' && client.readyState !== 1) {
          if (client.readyState >= 2) pool.delete(client);
          return;
        }
        if (typeof client.bufferedAmount === 'number' && client.bufferedAmount > MAX_WS_BUFFERED_BYTES) {
          return;
        }
        try {
          client.send(payload);
        } catch {
          pool.delete(client);
        }
      };
      for (const client of wsClients) {
        safeSend(wsClients, client);
      }
      if (ADMIN_MIRRORED_WS_EVENTS.has(event.type)) {
        for (const client of adminWsClients) {
          safeSend(adminWsClients, client);
        }
      }
    },

    setFreeExploreMode(enabled: boolean) {
      const policies = self().updatePolicies({ freeExploreMode: enabled });
      recordSystemLog('overrides', 'info', `Free Explore Mode ${enabled ? 'ENABLED' : 'DISABLED'}`);
      self().broadcastShellEvent({ type: 'POLICIES_UPDATED', policies });
      self().broadcastShellEvent({
        type: 'OVERRIDES_UPDATED',
        freeExploreMode: policies.freeExploreMode,
        bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs,
        unlockedSlugs: economy.getUnlockedSlugs(),
      });
      broadcastScreenTime(getSessionChildId());
      return { freeExploreMode: policies.freeExploreMode };
    },

    setBedtimeOverride(overrideMinutes: number) {
      const until = overrideMinutes > 0 ? Date.now() + Math.min(720, overrideMinutes) * 60_000 : 0;
      const policies = self().updatePolicies({ bedtimeOverrideUntilMs: until });
      recordSystemLog(
        'overrides',
        'info',
        until > 0 ? `Bedtime overridden for ${overrideMinutes}m` : 'Bedtime override cleared'
      );
      self().broadcastShellEvent({ type: 'POLICIES_UPDATED', policies });
      self().broadcastShellEvent({
        type: 'OVERRIDES_UPDATED',
        freeExploreMode: policies.freeExploreMode,
        bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs,
        unlockedSlugs: economy.getUnlockedSlugs(),
        dismissedTimeUp: until > 0,
      });
      broadcastScreenTime(getSessionChildId());
      return { bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs };
    },

    unlockAppOverride(slug: string, durationMinutes = 60) {
      const allPlaySlugs = self()
        .listApps()
        .filter((a) => a.economyTier === 'play')
        .map((a) => a.slug);
      if (slug === '*' || slug === 'all') economy.unlockAllApps(allPlaySlugs, durationMinutes);
      else economy.unlockAppWithoutCharge(slug, durationMinutes);
      const unlockedSlugs = economy.getUnlockedSlugs();
      recordSystemLog('overrides', 'info', `Unlocked app override: ${slug} (${durationMinutes}m)`);
      const policies = self().getPolicies();
      self().broadcastShellEvent({
        type: 'OVERRIDES_UPDATED',
        freeExploreMode: policies.freeExploreMode,
        bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs,
        unlockedSlugs,
      });
      self().broadcastShellEvent({ type: 'CATALOG_UPDATED', slug: slug === '*' ? undefined : slug });
      return { unlockedSlugs };
    },

    async clearAllLocks(profileId?: string) {
      const targetId = profileId && isChildId(sqlite, profileId) ? profileId : getSessionChildId();
      let resumedSession = false;
      const frozen = economy.getFrozenSession();
      if (frozen) {
        const resumed = economy.resumePlaySession(30);
        swayIpc.markWindowFrozen(frozen.appSlug, false);
        self().broadcastShellEvent({ type: 'PLAY_RESUMED', session: resumed });
        resumedSession = true;
      } else {
        economy.clearFrozenSession();
        self().broadcastShellEvent({ type: 'PLAY_RESUMED', session: null });
      }
      const prevPolicies = self().getPolicies();
      const currentStatus = screenTime.status(targetId, prevPolicies.bedtimeStart, prevPolicies.bedtimeEnd, new Date(), {
        freeExploreMode: prevPolicies.freeExploreMode,
        bedtimeOverrideUntilMs: prevPolicies.bedtimeOverrideUntilMs,
      });
      let bedtimeUntil = prevPolicies.bedtimeOverrideUntilMs;
      if (currentStatus.bedtimeActive) bedtimeUntil = Date.now() + 120 * 60_000;
      const policies = self().updatePolicies({ bedtimeOverrideUntilMs: bedtimeUntil });
      let dismissedTimeUp = false;
      if (currentStatus.timeUp || currentStatus.remainingMinutes <= 5) {
        screenTime.grantOverride({
          profileId: targetId,
          minutes: 60,
          source: 'dashboard',
          bedtimeStart: policies.bedtimeStart,
          bedtimeEnd: policies.bedtimeEnd,
          overrides: {
            freeExploreMode: policies.freeExploreMode,
            bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs,
          },
        });
        dismissedTimeUp = true;
      }
      pinAttempts.reset();
      const aiEnabled = true;
      if (!getGrokbotBridge().getPublicConfig().enabled) {
        await getGrokbotBridge().updateConfig({ enabled: true });
      }
      const allPlaySlugs = self()
        .listApps()
        .filter((a) => a.economyTier === 'play')
        .map((a) => a.slug);
      const unlockedSlugs = economy.unlockAllApps(allPlaySlugs, 60);
      recordSystemLog('overrides', 'info', `Master Clear All Locks executed for ${targetId}`);
      self().broadcastShellEvent({ type: 'POLICIES_UPDATED', policies });
      self().broadcastShellEvent({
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
      const status = await getTailscaleService().getStatus(getDeviceTls().sans ?? []);
      return status as unknown as Record<string, unknown>;
    },
  };
}
