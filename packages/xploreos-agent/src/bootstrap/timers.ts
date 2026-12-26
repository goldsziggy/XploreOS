import { execFile } from 'node:child_process';
import type { AgentRouteContext } from '../routes/context.js';

export interface AgentBackgroundTimers {
  stop: () => void;
}

export function startAgentBackgroundTimers(ctx: AgentRouteContext): AgentBackgroundTimers {
  let lowBattery20Warned = false;
  let lowBattery10Warned = false;
  let criticalSuspendScheduled = false;

  const powerPollTimer = setInterval(() => {
    const { changed, acChanged } = ctx.systemControls.refreshPowerState();
    const controls = ctx.systemControls.getState();

    if (changed) {
      ctx.bridge.broadcastShellEvent({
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
      ctx.bridge.broadcastShellEvent({
        type: 'SCREEN_BANNER',
        message: `Battery is critically low (${controls.batteryPercent}%)! Putting XploreOS to sleep safely.`,
        speakTts: true,
      });
      if (process.platform === 'linux') {
        setTimeout(() => {
          ctx.systemControls.refreshPowerState(true);
          const latest = ctx.systemControls.getState();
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
      ctx.bridge.broadcastShellEvent({
        type: 'SCREEN_BANNER',
        message: `Battery is very low (${controls.batteryPercent}%)! Please plug in your charger now.`,
        speakTts: true,
      });
    } else if (controls.batteryPercent <= 20 && !lowBattery20Warned) {
      lowBattery20Warned = true;
      ctx.bridge.broadcastShellEvent({
        type: 'SCREEN_BANNER',
        message: `Battery is getting low (${controls.batteryPercent}%)! Time to plug in the charger soon.`,
        speakTts: true,
      });
    }
  }, 15_000);
  powerPollTimer.unref();

  const tickTimer = setInterval(() => {
    const extWindows = ctx.swayIpc.getCachedWindows();
    const focusedWin = extWindows.find((w) => w.focused);
    const focusedManifest = focusedWin
      ? ctx.bridge.listApps().find((a) => a.slug === focusedWin.slug)
      : null;
    const focusedApp = focusedManifest
      ? {
          slug: focusedManifest.slug,
          economyTier: focusedManifest.economyTier,
          earnCoinsPer15Min: focusedManifest.earnCoinsPer15Min,
        }
      : null;

    ctx.economy.tickMinute(
      focusedApp,
      (delta, slug, note) => {
        const balance = ctx.bridge.addLedgerEntry(delta, 'LEARN_ACTIVE_TIME', note, slug);
        ctx.bridge.broadcastShellEvent({ type: 'COINS_UPDATED', balance, delta, note });
      },
      (frozenSession) => {
        ctx.swayIpc.markWindowFrozen(frozenSession.appSlug, true);
        void ctx.swayIpc.returnHome();
        ctx.recordSystemLog(
          'economy',
          'warn',
          `Frozen play session ${frozenSession.appSlug} (pid=${frozenSession.pid})`
        );
        ctx.bridge.broadcastShellEvent({ type: 'PLAY_FROZEN', session: frozenSession });
        ctx.economy.speakOfflineTts('Play time is paused safely in memory! Earn more coins to continue.');
      }
    );
  }, 60_000);
  tickTimer.unref();

  return {
    stop() {
      clearInterval(powerPollTimer);
      clearInterval(tickTimer);
    },
  };
}
