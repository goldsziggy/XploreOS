import { useEffect, useRef } from 'react';
import {
  themeCssVars,
  type AgeTheme,
  type CanvasStateSnapshot,
  type DeskFolder,
  type VisualTheme,
} from '@xploreos/shared';
import {
  AGENT_HTTP,
  agentFetch,
  fetchDeskDocContent,
  fetchDeskFiles,
  fetchSystemTelemetry,
  saveKidStory,
  speakText,
  startDictation,
  stopDictation,
  trashDeskFile,
} from '../utils/api';
import { askKidMcpCoPilot, CURRICULUM_APP_TITLES, postKidCanvasState } from '../utils/curriculum-api';
import { uiSfx } from '../utils/sound-fx';
import type { ShellCore } from './useShellCore';

export function useShellGameBridge(ctx: ShellCore) {
  const {
    coins,
    setCoins,
    apps,
    guideOverride,
    activeGame,
    activeGameRef,
    gameFrameRef,
    screenTime,
    activeChildRef,
    deviceControlsRef,
    visualThemeRef,
    macKeyboardModeRef,
    enrollmentForSlugRef,
    wsConnectedRef,
    setFilesRefreshNonce,
    pendingMilestoneTimerRef,
    recentLocalCoinSyncRef,
    lastFanfareAtRef,
    routeMcpCommand,
    showToast,
    refreshDeskList,
    launchApp,
  } = ctx;

  const bridgeStateRef = useRef({
    apps,
    coins,
    guideOverride,
    launchApp,
    remainingMinutes: screenTime?.remainingMinutes ?? 38,
  });
  bridgeStateRef.current = {
    apps,
    coins,
    guideOverride,
    launchApp,
    remainingMinutes: screenTime?.remainingMinutes ?? 38,
  };

  // Starter game milestone bridge
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type !== 'XPLOREOS_MILESTONE') return;
      const slug = String(e.data.slug ?? activeGameRef.current?.slug ?? 'starter-game');
      const earned = Math.max(1, Number(e.data.coins) || 15);
      const label = String(e.data.label ?? 'Nice work!');

      const forward = async () => {
        pendingMilestoneTimerRef.current = null;
        try {
          const res = await agentFetch(`${AGENT_HTTP}/api/kid/milestone`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ slug, coins: earned, label }),
          });
          if (res.ok) {
            const json = await res.json();
            if (typeof json.balance === 'number') {
              recentLocalCoinSyncRef.current = { balance: json.balance, at: Date.now() };
              setCoins(json.balance);
            }
            if (typeof json.awarded !== 'number' || json.awarded > 0) {
              uiSfx.coinMintFanfare();
              showToast(`+${typeof json.awarded === 'number' ? json.awarded : earned} Coins · ${label}`, 3400);
            }
            return;
          }
        } catch {
          // offline fallback
        }
        uiSfx.coinMintFanfare();
        setCoins((c) => c + earned);
        showToast(`+${earned} Coins · ${label}`, 3400);
      };

      if (pendingMilestoneTimerRef.current !== null) window.clearTimeout(pendingMilestoneTimerRef.current);
      if (wsConnectedRef.current) {
        pendingMilestoneTimerRef.current = window.setTimeout(forward, 600);
      } else {
        void forward();
      }
    };

    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      if (pendingMilestoneTimerRef.current !== null) window.clearTimeout(pendingMilestoneTimerRef.current);
    };
  }, [activeGameRef, pendingMilestoneTimerRef, recentLocalCoinSyncRef, setCoins, showToast, wsConnectedRef]);

  // Game SDK postMessage bridge — with SINGLE-CHANNEL TTS + XPLOREOS_SPOKEN reply!
  useEffect(() => {
    const reply = (source: MessageEventSource | null, message: unknown) => {
      if (source && 'postMessage' in source) source.postMessage(message, { targetOrigin: '*' });
    };
    const onMessage = (event: MessageEvent) => {
      const data = event.data as {
        type?: string;
        requestId?: string;
        round?: { game?: string };
        key?: string;
        value?: unknown;
        slug?: string;
        guideId?: string;
        verseId?: string;
        text?: string;
        game?: string;
        folder?: string;
        filename?: string;
        content?: string;
        prompt?: string;
      } | null;
      if (!data || typeof data.type !== 'string' || !data.type.startsWith('XPLOREOS_') || data.type === 'XPLOREOS_MILESTONE') return;
      const requestId = data.requestId;
      const source = event.source;
      const child = activeChildRef.current;
      const gameAudio = () => {
        const controls = deviceControlsRef.current;
        return {
          volumePercent: controls.volumePercent,
          muted: Boolean(controls.muted) || controls.volumePercent === 0,
          osApplied: controls.mode === 'linux',
        };
      };
      const fallbackContext = () => {
        const effAgeTheme: AgeTheme = child?.theme ?? 'explorers';
        const effVisualTheme: VisualTheme = visualThemeRef.current;
        const latest = bridgeStateRef.current;
        return {
          displayName: child?.displayName ?? 'Explorer',
          theme: effAgeTheme,
          visualTheme: effVisualTheme,
          macKeyboardMode: macKeyboardModeRef.current,
          tokens: themeCssVars(effAgeTheme, effVisualTheme),
          gradeBySubject: { math: 'K', reading: 'K', writing: 'K', bible: 'K', science: 'K', logic: 'K', typing: 'K' },
          readAloud: true,
          reducedMotion: false,
          showWpm: 'off',
          guideId: latest.guideOverride ?? 'tumble',
          stageStart: 'K0',
          coins: latest.coins,
          minutesLeft: latest.remainingMinutes,
          verses: [],
          earnedStickers: [],
          audio: gameAudio(),
        };
      };

      if (data.type === 'XPLOREOS_MCP_STATE' || data.type === 'XPLOREOS_MCP_ASK') {
        // Only the hosted starter-game iframe may drive the kid_tutor MCP plane.
        const frameWin = gameFrameRef.current?.contentWindow;
        if (!frameWin || source !== frameWin) return;
        const gameSlugNow = activeGameRef.current?.slug ?? 'starter-game';
        const mcpData = event.data as {
          snapshot?: Partial<CanvasStateSnapshot>;
          appSlug?: string;
          prompt?: string;
          nudge?: boolean;
          hintAttemptCount?: number;
          state?: Record<string, unknown>;
        };
        if (data.type === 'XPLOREOS_MCP_STATE') {
          const snap = mcpData.snapshot ?? {};
          const appSlug = typeof snap.appSlug === 'string' && snap.appSlug ? snap.appSlug : gameSlugNow;
          void postKidCanvasState({
            appSlug,
            appTitle:
              typeof snap.appTitle === 'string' && snap.appTitle
                ? snap.appTitle
                : activeGameRef.current?.title ?? CURRICULUM_APP_TITLES[appSlug] ?? appSlug,
            enrollmentId: snap.enrollmentId ?? enrollmentForSlugRef.current(appSlug),
            unitNumber: snap.unitNumber,
            prompt: snap.prompt,
            state: snap.state && typeof snap.state === 'object' ? snap.state : {},
            updatedAt: typeof snap.updatedAt === 'string' ? snap.updatedAt : new Date().toISOString(),
          });
          return;
        }
        const appSlug = typeof mcpData.appSlug === 'string' && mcpData.appSlug ? mcpData.appSlug : gameSlugNow;
        void askKidMcpCoPilot({
          appSlug,
          prompt: typeof mcpData.prompt === 'string' ? mcpData.prompt : undefined,
          nudge: Boolean(mcpData.nudge),
          hintAttemptCount: typeof mcpData.hintAttemptCount === 'number' ? mcpData.hintAttemptCount : undefined,
          state: mcpData.state && typeof mcpData.state === 'object' ? mcpData.state : undefined,
          enrollmentId: enrollmentForSlugRef.current(appSlug) ?? undefined,
        }).then((res) => {
          const command = res.command ?? null;
          if (command) routeMcpCommand(command, { skipIframe: true });
          reply(source, { type: 'XPLOREOS_MCP_COMMAND', requestId, command });
        });
        return;
      }

      if (data.type === 'XPLOREOS_READY') {
        const effAgeTheme: AgeTheme = child?.theme ?? 'explorers';
        const effVisualTheme: VisualTheme = visualThemeRef.current;
        const cssTokens = themeCssVars(effAgeTheme, effVisualTheme);
        void agentFetch(`${AGENT_HTTP}/api/kid/context`)
          .then(async (res) => {
            const json = res.ok ? await res.json() : null;
            const context = json?.context ?? fallbackContext();
            context.audio = gameAudio();
            context.visualTheme = effVisualTheme;
            context.macKeyboardMode = macKeyboardModeRef.current;
            context.tokens = cssTokens;
            if (child?.id) context.profileId = child.id;
            reply(source, { type: 'XPLOREOS_CONTEXT', requestId, context });
          })
          .catch(() => reply(source, { type: 'XPLOREOS_CONTEXT', requestId, context: fallbackContext() }));
        return;
      }
      if (data.type === 'XPLOREOS_REPORT') {
        void agentFetch(`${AGENT_HTTP}/api/kid/results`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data.round ?? {}),
        })
          .then(async (res) => {
            const json = await res.json().catch(() => ({ ok: false }));
            if (typeof json.balance === 'number') setCoins(json.balance);
            if (json.awarded > 0) {
              uiSfx.coinMintFanfare();
              showToast(`+${json.awarded} Coins`, 2600);
            }
            reply(source, { type: 'XPLOREOS_RESULT', requestId, result: json });
          })
          .catch(() => reply(source, { type: 'XPLOREOS_RESULT', requestId, result: { ok: false, awarded: 0, awards: [] } }));
        return;
      }
      if (data.type === 'XPLOREOS_SAVE') {
        const slug = String(data.game ?? data.round?.game ?? 'greenhollow');
        void agentFetch(`${AGENT_HTTP}/api/kid/save/${encodeURIComponent(slug)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key: data.key, value: data.value }),
        }).finally(() => reply(source, { type: 'XPLOREOS_SAVED', requestId, result: { ok: true } }));
        return;
      }
      if (data.type === 'XPLOREOS_LOAD') {
        const slug = String(data.game ?? 'greenhollow');
        void agentFetch(`${AGENT_HTTP}/api/kid/save/${encodeURIComponent(slug)}?key=${encodeURIComponent(String(data.key ?? 'main'))}`)
          .then(async (res) => reply(source, { type: 'XPLOREOS_LOADED', requestId, result: res.ok ? await res.json() : { value: null } }))
          .catch(() => reply(source, { type: 'XPLOREOS_LOADED', requestId, result: { value: null } }));
        return;
      }
      if (data.type === 'XPLOREOS_LAUNCH' && data.slug) {
        const target = bridgeStateRef.current.apps.find((item) => item.slug === data.slug);
        if (target) void bridgeStateRef.current.launchApp(target);
        reply(source, { type: 'XPLOREOS_LAUNCHED', requestId, result: { ok: Boolean(target) } });
        return;
      }
      if (data.type === 'XPLOREOS_GUIDE') {
        void agentFetch(`${AGENT_HTTP}/api/kid/guide`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ guideId: data.guideId }),
        }).finally(() => reply(source, { type: 'XPLOREOS_GUIDE_SET', requestId, result: { ok: true, guideId: data.guideId } }));
        return;
      }
      if (data.type === 'XPLOREOS_RECITAL') {
        void agentFetch(`${AGENT_HTTP}/api/kid/recital`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ verseId: data.verseId }),
        })
          .then(async (res) => reply(source, { type: 'XPLOREOS_RECITAL_FILED', requestId, result: res.ok ? await res.json() : { ok: false } }))
          .catch(() => reply(source, { type: 'XPLOREOS_RECITAL_FILED', requestId, result: { ok: false } }));
        return;
      }
      if (data.type === 'XPLOREOS_SPEAK') {
        const text = String(data.text ?? '');
        const audio = gameAudio();
        if (audio.muted || !text.trim()) {
          reply(source, { type: 'XPLOREOS_SPOKEN', requestId });
          return;
        }
        // Single-channel unified speech controller + completion callback to iframe!
        void speakText(text, {
          volume: audio.osApplied ? 1 : audio.volumePercent / 100,
        }).finally(() => {
          reply(source, { type: 'XPLOREOS_SPOKEN', requestId });
        });
        return;
      }
      if (data.type === 'XPLOREOS_DICTATE_START') {
        void startDictation()
          .then((res) => reply(source, { type: 'XPLOREOS_DICTATE_STARTED', requestId, result: res }))
          .catch(() => reply(source, { type: 'XPLOREOS_DICTATE_STARTED', requestId, result: { ok: false } }));
        return;
      }
      if (data.type === 'XPLOREOS_DICTATE_STOP') {
        void stopDictation()
          .then((res) => reply(source, { type: 'XPLOREOS_DICTATE_STOPPED', requestId, result: res }))
          .catch(() =>
            reply(source, { type: 'XPLOREOS_DICTATE_STOPPED', requestId, result: { ok: false, text: '' } })
          );
        return;
      }
      if (data.type === 'XPLOREOS_EXPORT_FILE') {
        const folder: 'My Stories' | 'School' = data.folder === 'School' ? 'School' : 'My Stories';
        const filename = String(data.filename ?? 'EXPORT.DOC');
        const content = String(data.content ?? '');
        void saveKidStory(folder, filename, content)
          .then((res) => {
            if (typeof res.balance === 'number') {
              recentLocalCoinSyncRef.current = { balance: res.balance, at: Date.now() };
              setCoins(res.balance);
            }
            setFilesRefreshNonce((n) => n + 1);
            void refreshDeskList();
            if (res.ok) {
              uiSfx.coinMintFanfare();
              showToast(`Saved ${res.savedName} to ${folder}`, 3200);
            }
            reply(source, { type: 'XPLOREOS_FILE_EXPORTED', requestId, result: res });
          })
          .catch(() =>
            reply(source, {
              type: 'XPLOREOS_FILE_EXPORTED',
              requestId,
              result: { ok: false, savedName: filename, authorBonusAwarded: false, offline: true },
            })
          );
        return;
      }
      if (data.type === 'XPLOREOS_TELEMETRY') {
        void fetchSystemTelemetry()
          .then((res) => reply(source, { type: 'XPLOREOS_TELEMETRY_RESULT', requestId, result: res.telemetry }))
          .catch(() => reply(source, { type: 'XPLOREOS_TELEMETRY_RESULT', requestId, result: null }));
        return;
      }
      if (data.type === 'XPLOREOS_ASK_SPARKY_JSON' || data.type === 'XPLOREOS_ASK_COMPASS_JSON') {
        const replyType =
          data.type === 'XPLOREOS_ASK_COMPASS_JSON'
            ? 'XPLOREOS_COMPASS_JSON_RESULT'
            : 'XPLOREOS_SPARKY_JSON_RESULT';
        const prompt = String(data.prompt ?? '').trim();
        if (!prompt) {
          reply(source, { type: replyType, requestId, result: null });
          return;
        }
        void agentFetch(`${AGENT_HTTP}/api/kid/grokbot/send`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: prompt }),
        })
          .then(async (res) => {
            if (!res.ok) {
              reply(source, { type: replyType, requestId, result: null });
              return;
            }
            const json = (await res.json().catch(() => null)) as {
              botMessage?: { textSanitized?: string };
              state?: { mode?: string };
            } | null;
            const text = String(json?.botMessage?.textSanitized ?? '').trim();
            if (!text) {
              reply(source, { type: replyType, requestId, result: null });
              return;
            }
            let parsed: unknown = null;
            const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
            const candidate = fenced ? fenced[1].trim() : text;
            const braceStart = candidate.indexOf('{');
            const braceEnd = candidate.lastIndexOf('}');
            if (braceStart !== -1 && braceEnd > braceStart) {
              try {
                parsed = JSON.parse(candidate.slice(braceStart, braceEnd + 1));
              } catch {
                parsed = null;
              }
            }
            const result =
              parsed && typeof parsed === 'object' && !Array.isArray(parsed)
                ? { ...(parsed as Record<string, unknown>), text, json: parsed, mode: json?.state?.mode ?? 'mock' }
                : { text, json: parsed, mode: json?.state?.mode ?? 'mock' };
            reply(source, { type: replyType, requestId, result });
          })
          .catch(() => reply(source, { type: replyType, requestId, result: null }));
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [
    activeChildRef,
    activeGameRef,
    deviceControlsRef,
    enrollmentForSlugRef,
    gameFrameRef,
    macKeyboardModeRef,
    recentLocalCoinSyncRef,
    refreshDeskList,
    routeMcpCommand,
    setCoins,
    setFilesRefreshNonce,
    showToast,
    visualThemeRef,
  ]);
}
