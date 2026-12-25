import React from 'react';
import ReactDOM from 'react-dom/client';
import { setActiveTransport, VISUAL_THEME_META } from '@xploreos/shared';
import { App as ShellApp } from '@xploreos/shell-src/App';
import { DemoVoiceChips } from '../components/DemoVoiceChips.tsx';
import { installKidPinchZoomBridge } from '../components/kid-pinch-zoom.ts';
import { McpDemoCalloutOverlay } from '../components/McpDemoCallout.tsx';
import { broadcastWsEvent, subscribeDemoBus } from '../engine/demo-bus.ts';
import { commitDemoState, computeScreenTime, getActiveChild } from '../engine/sandbox-helpers.ts';
import {
  ensureDemoState,
  installDemoFetchShim,
  SandboxDemoTransport,
} from '../engine/sandbox-transport.ts';

globalThis.__XPLOREOS_WEB_DEMO__ = true;

const transport = new SandboxDemoTransport('kid');
setActiveTransport(transport);
installDemoFetchShim(transport);
installKidPinchZoomBridge();

// Wire outer stage controls (Theme cycler & Simulate Time-Up) into live sandbox state
subscribeDemoBus((msg) => {
  if (msg.type === 'stage_theme') {
    void ensureDemoState().then(async (state) => {
      const { profile, child } = getActiveChild(state);
      profile.visualTheme = msg.visualTheme;
      child.wallpaper = VISUAL_THEME_META[msg.visualTheme].defaultWallpaper;
      broadcastWsEvent({
        type: 'PROFILE_UPDATED',
        profileId: profile.id,
        visualTheme: msg.visualTheme,
      });
      await commitDemoState(state, 'stage_theme');
    });
  } else if (msg.type === 'stage_timeup') {
    void ensureDemoState().then(async (state) => {
      const { profile, child } = getActiveChild(state);
      state.simulatedTimeUp = msg.active;
      state.frozenSession = msg.active
        ? {
            appSlug: 'pie-patrol',
            appTitle: 'CUSTARD PIE PATROL!',
            pid: 0,
            expiresAtMs: Date.now() - 1000,
            unlockCostCoins: 20,
            frozen: true,
          }
        : null;
      const st = computeScreenTime(state, profile, child);
      broadcastWsEvent({
        type: 'SCREEN_TIME',
        profileId: profile.id,
        timeUp: st.timeUp,
        bedtimeActive: false,
        remainingMinutes: st.remainingMinutes,
      });
      if (state.frozenSession) {
        broadcastWsEvent({ type: 'PLAY_FROZEN', session: state.frozenSession });
      } else {
        broadcastWsEvent({ type: 'PLAY_RESUMED', session: null });
      }
      await commitDemoState(state, 'stage_timeup');
    });
  }
});

void ensureDemoState().finally(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <ShellApp />
      <McpDemoCalloutOverlay surface="kid" />
      <DemoVoiceChips />
    </React.StrictMode>
  );
});
