import type Database from 'better-sqlite3';
import crypto from 'node:crypto';
import path from 'node:path';
import { COMPASS_DEFAULT_ALIAS, DEFAULT_VISUAL_THEME } from '@xploreos/shared';
import * as schema from '../db/schema.js';
import type { XploreOsStateBridge } from '../mcp/server.js';
import type { ActivityTrackerService } from '../services/activity-tracker.js';
import { CurriculumMcpHost, KID_TUTOR_TOOLS } from '../services/curriculum-mcp.js';
import { buildPlan } from '../services/curriculum-store.js';
import type { ChrootedDeskFs } from '../services/desk-fs.js';
import type { GrokbotBridgeService } from '../services/grokbot-bridge.js';
import { GrokbotSkillInjector } from '../services/grokbot-skill-injector.js';
import { GrokVoiceTtsService } from '../services/grok-voice-tts.js';
import { ClassroomService } from '../services/classroom/index.js';
import { materializeCompassArtifacts } from '../services/compass-visuals/index.js';
import { normalizeGradeBand } from '../services/education-catalog.js';
import { getGrades } from '../services/learning-store.js';
import { appAllowed, getChild, isChildId } from '../services/profiles.js';
import type { SwayIpcService } from '../services/sway-ipc.js';
import { WorksheetStoreService } from '../services/worksheet-store.js';
import type { AgentConfig } from './config.js';
import type { AgentDb } from './db-init.js';

export interface InitAiServicesDeps {
  config: AgentConfig;
  sqlite: Database.Database;
  db: AgentDb;
  deskFs: ChrootedDeskFs;
  swayIpc: SwayIpcService;
  bridge: XploreOsStateBridge;
  grokbotBridge: GrokbotBridgeService;
  activityTracker: ActivityTrackerService;
  getSessionChildId: () => string;
  withEconomyChild: <T>(profileId: string, fn: () => T) => T;
  recordSystemLog: (source: string, level: 'info' | 'warn' | 'error', message: string) => void;
}

export function initAiAndEducationServices(deps: InitAiServicesDeps): {
  worksheetService: WorksheetStoreService;
  curriculumMcp: CurriculumMcpHost;
  compassSkillInjector: GrokbotSkillInjector;
  grokVoiceTts: GrokVoiceTtsService;
  classroomService: ClassroomService;
} {
  const {
    config,
    sqlite,
    db,
    deskFs,
    swayIpc,
    bridge,
    grokbotBridge,
    activityTracker,
    getSessionChildId,
    withEconomyChild,
    recordSystemLog,
  } = deps;

  const worksheetService = new WorksheetStoreService({
    sqlite,
    worksheetsRootDir: path.resolve(config.worksheetsDir),
    deskFs,
    broadcastShellEvent: (event) => bridge.broadcastShellEvent(event),
    getChildInfo: (childId) => {
      const child = getChild(sqlite, childId);
      return child ? { displayName: child.displayName, theme: child.theme } : null;
    },
    getChildGrades: (childId) => getGrades(sqlite, childId),
    isAiPaused: () => !grokbotBridge.getPublicConfig().enabled,
    payWorksheetCoins: (childId, coins, note) =>
      withEconomyChild(childId, () => {
        const balance = bridge.addLedgerEntry(coins, 'WORKSHEET_APPROVED', note, 'xplore-preview');
        bridge.broadcastShellEvent({
          type: 'COINS_UPDATED',
          balance,
          delta: coins,
          note,
          announceTts: true,
          profileId: childId,
        });
        return { awarded: coins, balance };
      }),
    runGrokbotJson: async (prompt) => {
      const res = await grokbotBridge.runStructuredParentPrompt({
        profileId: getSessionChildId(),
        prompt,
        timeoutMs: 65_000,
      });
      if (!res.ok) {
        console.warn(
          `[worksheet-grokbot] runStructuredParentPrompt failed (${res.engineUsed}, ${res.durationMs}ms): ${res.error ?? 'unknown'}`
        );
        return null;
      }
      return res.rawReply;
    },
  });
  void worksheetService.promoteQueuedForToday().catch(() => {});

  const curriculumMcp = new CurriculumMcpHost({
    sqlite,
    broadcastShellEvent: (event) => bridge.broadcastShellEvent(event),
    fixtureRoots: [config.agentPkgDir, path.resolve(config.agentPkgDir, '..', '..')],
    worksheetService,
    isLiveAiAvailable: () => {
      const cfg = grokbotBridge.getPublicConfig();
      return Boolean(
        cfg.enabled &&
          cfg.mode === 'live' &&
          cfg.connectionStatus === 'connected' &&
          (cfg.cliAvailable || cfg.hasCredentials)
      );
    },
    getActiveOsContext: (profileId) => {
      const child = getChild(sqlite, profileId);
      const focusedWin = swayIpc.getCachedWindows().find((w) => w.focused);
      return {
        childFirstName: child?.displayName,
        ageTheme: child?.theme ?? 'explorers',
        visualTheme: child?.visualTheme ?? DEFAULT_VISUAL_THEME,
        activeWindow: focusedWin?.title ?? null,
        activeAppSlug: focusedWin?.slug ?? null,
      };
    },
    getProfileDeskRoot: (profileId) => deskFs.getProfileDeskRoot(profileId),
    isLearningAppAllowed: (profileId, appId) => {
      const app = bridge.listApps().find((a) => a.slug === appId);
      return Boolean(app && app.economyTier !== 'play' && appAllowed(sqlite, profileId, appId));
    },
    enhanceSocraticHint: async ({ profileId, appSlug, toolName, baseHint, prompt, hintAttemptCount }) => {
      const cfg = grokbotBridge.getPublicConfig();
      if (!cfg.enabled || cfg.mode !== 'live') return null;
      const socraticPrompt = [
        `You are Compass, a calm Socratic thinking instrument inside "${appSlug}" (${toolName}).`,
        'Reply in 1-2 short, warm sentences. NEVER spoil or state the direct answer, NEVER promise or mint coins, NEVER emit URLs, and NEVER mention host hardware or underlying OS names.',
        prompt ? `Child said: "${prompt.slice(0, 180)}"` : '',
        `Suggested hint direction: "${baseHint}"`,
      ]
        .filter(Boolean)
        .join(' ');
      const timer = new Promise<null>((resolve) => setTimeout(() => resolve(null), 14_000));
      const call = grokbotBridge
        .sendParentTestPrompt({ profileId, prompt: socraticPrompt, hintAttemptCount })
        .then((res) => (res.ok && res.reply ? res.reply : null))
        .catch(() => null);
      return Promise.race([call, timer]);
    },
    recordCompassAuditEntry: (profileId, text) => {
      db.insert(schema.grokbotMessages)
        .values({
          id: `mcp-audit-${crypto.randomUUID()}`,
          remoteEntryId: null,
          threadId: grokbotBridge.getActiveThreadId(profileId),
          role: 'bot',
          textSanitized: text.slice(0, 600),
          attachmentsJson: '[]',
          suggestedRepliesJson: '[]',
          status: 'complete',
          coinsAwarded: 0,
          createdAt: new Date(),
          profileId,
        })
        .run();
    },
    onKidTutorInvoked: (ev) => {
      activityTracker.recordEvent({
        childId: ev.profileId,
        category: 'compass',
        action: ev.toolName,
        title: `Compass Tutor (${ev.toolName})`,
        detail: ev.summary.slice(0, 180),
        appSlug: ev.appSlug,
        metadata: { mode: ev.mode },
      });
    },
  });

  const compassSkillInjector = new GrokbotSkillInjector({
    sqlite,
    grokbotBridge,
    getKidTutorTools: () => KID_TUTOR_TOOLS,
    mcpServerUrl: `http://127.0.0.1:${config.kidPort}/api/kid/mcp`,
    recordLog: recordSystemLog,
    onConfigUpdated: () => {
      bridge.broadcastShellEvent({ type: 'GROKBOT_UPDATED', isThinking: false });
    },
  });

  // Auto-sync refreshed skill packs (e.g. v1.1.0 warm teacher pedagogy) to the live bot in background
  const autoSyncTimer = setTimeout(() => {
    void compassSkillInjector.syncRemoteIfSkillPackOutdated().catch(() => {});
  }, 3_000);
  autoSyncTimer.unref?.();

  grokbotBridge.setCompassDisplayAliasResolver(
    () => compassSkillInjector.getConfig().displayAlias || COMPASS_DEFAULT_ALIAS
  );
  grokbotBridge.setArtifactMaterializer((input) =>
    materializeCompassArtifacts(input, {
      mediaDir: config.grokbotMediaDir,
      deskFs,
      sqlite,
      worksheetService,
      broadcastShellEvent: (event) => bridge.broadcastShellEvent(event),
      getChildFirstName: (profileId) => getChild(sqlite, profileId)?.displayName,
      getChildDefaultGrade: (profileId) => normalizeGradeBand(getGrades(sqlite, profileId).math),
    })
  );
  grokbotBridge.setRuntimeEnvelopeBuilder((ctx) => {
    const child = getChild(sqlite, ctx.profileId);
    const focusedWin = swayIpc.getCachedWindows().find((w) => w.focused);
    const latestSnap = curriculumMcp.getLatestCanvasStateForProfile(ctx.profileId);
    return compassSkillInjector.buildRuntimeEnvelope({
      plane: 'mcp:kid_tutor',
      userText: ctx.userText,
      ageTheme: ctx.ageTheme,
      gradeBySubject: getGrades(sqlite, ctx.profileId),
      visualTheme: child?.visualTheme ?? DEFAULT_VISUAL_THEME,
      childFirstName: ctx.childFirstName,
      hintAttemptCount: ctx.hintAttemptCount,
      activeWindow: focusedWin?.title ?? latestSnap?.appTitle ?? null,
      canvasStateSnapshot: latestSnap,
      attachedArtLabel: ctx.attachedArtLabel,
    });
  });

  bridge.curriculum = {
    getPlan: (profileId?: string) => {
      const targetId = profileId && isChildId(sqlite, profileId) ? profileId : getSessionChildId();
      return buildPlan(sqlite, targetId) as unknown as Record<string, unknown>;
    },
    propose: async ({ profileId, toolName, args }) => {
      const targetId = profileId && isChildId(sqlite, profileId) ? profileId : getSessionChildId();
      return curriculumMcp.invokeParentStore({ profileId: targetId, toolName, args });
    },
  };

  const grokVoiceTts = new GrokVoiceTtsService({
    sqlite,
    recordLog: recordSystemLog,
    onConfigUpdated: (voiceCfg) => {
      bridge.broadcastShellEvent({
        type: 'VOICE_CONFIG_UPDATED',
        enabled: voiceCfg.enabled,
        provider: voiceCfg.provider,
        voiceId: voiceCfg.voiceId,
      });
    },
  });

  let classroomAiBackoffUntilMs = 0;
  const classroomService = new ClassroomService({
    sqlite,
    voiceService: grokVoiceTts,
    worksheetService,
    broadcastShellEvent: (event) => bridge.broadcastShellEvent(event),
    getChildName: (profileId) => getChild(sqlite, profileId)?.displayName ?? 'Explorer',
    getTeacherAlias: () => compassSkillInjector.getConfig().displayAlias || COMPASS_DEFAULT_ALIAS,
    isLiveAiAvailable: () => Date.now() >= classroomAiBackoffUntilMs && curriculumMcp.isMcpLive(),
    enhanceTeacherReply: async ({ profileId, lessonTitle, phase, baseReply, childUtterance, parentWhisper, appliedRules }) => {
      if (Date.now() < classroomAiBackoffUntilMs) return null;
      const cfg = grokbotBridge.getPublicConfig();
      if (!cfg.enabled || cfg.mode !== 'live') return null;
      const teacherPrompt = [
        `You are Compass leading homeschool class "${lessonTitle}" (${phase}).`,
        'Reply in 1-2 short, warm spoken sentences (<= 28 words). Follow the pedagogical direction faithfully (give worked answers when the direction explains the answer; otherwise guide warmly), NEVER mention external URLs, NEVER reveal private parent whisper notes.',
        appliedRules.length > 0 ? `Parent rails: ${appliedRules.join('; ')}.` : '',
        parentWhisper ? `Silent parent co-teacher cue (honor privately): "${parentWhisper}".` : '',
        childUtterance ? `Child said: "${childUtterance.slice(0, 140)}".` : '',
        `Pedagogical direction: "${baseReply}"`,
      ]
        .filter(Boolean)
        .join(' ');
      let timedOut = false;
      const timer = new Promise<null>((resolve) =>
        setTimeout(() => {
          timedOut = true;
          resolve(null);
        }, 2_500)
      );
      const call = grokbotBridge
        .sendParentTestPrompt({ profileId, prompt: teacherPrompt })
        .then((res) => {
          if (!res.ok || !res.reply) {
            classroomAiBackoffUntilMs = Date.now() + 60_000;
            return null;
          }
          return res.reply;
        })
        .catch(() => {
          classroomAiBackoffUntilMs = Date.now() + 60_000;
          return null;
        });
      const reply = await Promise.race([call, timer]);
      if (timedOut) {
        classroomAiBackoffUntilMs = Date.now() + 60_000;
      }
      return reply;
    },
  });

  return { worksheetService, curriculumMcp, compassSkillInjector, grokVoiceTts, classroomService };
}
