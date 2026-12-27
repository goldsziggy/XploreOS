import type {
  AdminClassroomOverview,
  GrokVoiceConfig,
  GrokVoiceId,
  HomeroomBrief,
  KidClassroomState,
  LessonSessionView,
  SkillMasteryEntry,
  TeacherWhisperNote,
} from '@xploreos/shared';
import { broadcastWsEvent } from '../demo-bus.ts';
import type { DemoStoreState } from '../demo-types.ts';
import { commitDemoState, getActiveChild, jsonResponse, readJsonBody } from '../sandbox-helpers.ts';
import { DEMO_CLASSROOM_LESSONS, type DemoLessonDef } from './classroom-seed.ts';

export interface DemoClassroomBucket {
  voice: GrokVoiceConfig;
  sessionsByChild: Record<string, LessonSessionView | null>;
  scheduledByChild: Record<string, Record<string, string>>;
  masteryByChild: Record<string, SkillMasteryEntry[]>;
  briefsByChild: Record<string, HomeroomBrief[]>;
  whispersByChild: Record<string, TeacherWhisperNote[]>;
}

function ensureBucket(state: DemoStoreState): DemoClassroomBucket {
  const rec = state as DemoStoreState & { classroom?: DemoClassroomBucket };
  if (!rec.classroom) {
    rec.classroom = {
      voice: {
        enabled: true,
        provider: 'auto',
        voiceId: 'ara',
        language: 'en',
        autoSpeakTeacher: true,
        hasApiKey: false,
        activeEngine: 'browser_speech',
        lastError: null,
        updatedAt: new Date().toISOString(),
      },
      sessionsByChild: {},
      scheduledByChild: {
        'child-leo': { 'math-g1-make-ten-bridge': 'space rockets' },
      },
      masteryByChild: {
        'child-leo': [
          {
            profileId: 'child-leo',
            subject: 'math',
            gradeBand: '1',
            skillSlug: 'make_ten_addition',
            skillTitle: 'Make-10 Ten-Frame Bridges',
            masteryScore: 72,
            streak: 1,
            attempts: 2,
            avgHintRung: 1.5,
            misconceptionTags: ['make_ten_remainder'],
            lastPracticedAt: new Date(Date.now() - 86_400_000).toISOString(),
            nextReviewAt: new Date().toISOString(),
          },
        ],
      },
      briefsByChild: {},
      whispersByChild: {},
    };
  }
  return rec.classroom;
}

function findDemoLesson(templateId?: string): DemoLessonDef {
  return DEMO_CLASSROOM_LESSONS.find((l) => l.templateId === templateId) ?? DEMO_CLASSROOM_LESSONS[0];
}

function buildCatalog(bucket: DemoClassroomBucket, profileId: string) {
  const sched = bucket.scheduledByChild[profileId] ?? {};
  const mastery = new Map((bucket.masteryByChild[profileId] ?? []).map((m) => [m.skillSlug, m]));
  return DEMO_CLASSROOM_LESSONS.map((l) => {
    const m = mastery.get(l.skillSlug);
    return {
      templateId: l.templateId,
      title: l.title,
      subtitle: l.subtitle,
      gradeBand: l.gradeBand,
      subject: l.subject,
      skillSlug: l.skillSlug,
      durationMinutes: l.durationMinutes,
      boardKind: l.boardKind,
      companionAppSlug: l.companionAppSlug,
      eyesOffScreen: l.eyesOffScreen,
      scheduledByParent: Boolean(sched[l.templateId] !== undefined),
      reviewRecommended: Boolean(m && m.masteryScore < 80),
      ...(m ? { masteryScore: m.masteryScore } : {}),
      ...(sched[l.templateId] ? { funTwist: sched[l.templateId] } : {}),
    };
  }).sort((a, b) => Number(b.scheduledByParent) - Number(a.scheduledByParent));
}

function buildKidState(state: DemoStoreState, profileId: string, childName: string): KidClassroomState {
  const bucket = ensureBucket(state);
  return {
    profileId,
    childName,
    teacherAlias: state.aiConfig.displayAlias || 'Compass',
    aiLive: false,
    voice: bucket.voice,
    activeSession: bucket.sessionsByChild[profileId] ?? null,
    homeroomLessons: buildCatalog(bucket, profileId),
    masterySummary: bucket.masteryByChild[profileId] ?? [],
    recentBriefs: bucket.briefsByChild[profileId] ?? [],
  };
}

function buildAdminOverview(state: DemoStoreState, profileId: string): AdminClassroomOverview {
  const bucket = ensureBucket(state);
  return {
    profileId,
    voice: bucket.voice,
    activeSession: bucket.sessionsByChild[profileId] ?? null,
    scheduledLessons: buildCatalog(bucket, profileId),
    masteryGradebook: bucket.masteryByChild[profileId] ?? [],
    recentBriefs: bucket.briefsByChild[profileId] ?? [],
    activeWhispers: bucket.whispersByChild[profileId] ?? [],
  };
}

export async function handleClassroomAndVoiceRoute(
  state: DemoStoreState,
  method: string,
  pathname: string,
  url: URL,
  init: RequestInit | undefined,
  profileHeader: string | null
): Promise<Response | null> {
  const bucket = ensureBucket(state);

  // Kid Voice Synthesize -> HTTP 204 in static demo so browser speechSynthesis handles playback cleanly
  if (pathname === '/api/kid/tts/synthesize' && method === 'POST') {
    return new Response(null, { status: 204 });
  }
  if (pathname === '/api/kid/voice/config' && method === 'GET') {
    return jsonResponse({ ok: true, voice: bucket.voice });
  }

  // Kid Classroom Routes
  if (pathname.startsWith('/api/kid/classroom/')) {
    const { profile } = getActiveChild(state, profileHeader);
    if (pathname === '/api/kid/classroom/state' && method === 'GET') {
      return jsonResponse({ ok: true, state: buildKidState(state, profile.id, profile.displayName) });
    }

    if (pathname === '/api/kid/classroom/start' && method === 'POST') {
      const body = await readJsonBody(init);
      const tpl = findDemoLesson(typeof body.templateId === 'string' ? body.templateId : undefined);
      const first = tpl.steps[0];
      const nowIso = new Date().toISOString();
      const twist = typeof body.funTwist === 'string' ? body.funTwist.trim().slice(0, 48) : '';
      const session: LessonSessionView = {
        id: `demo-cls-${Date.now()}`,
        profileId: profile.id,
        templateId: tpl.templateId,
        title: tpl.title,
        subject: tpl.subject,
        gradeBand: tpl.gradeBand,
        skillSlug: tpl.skillSlug,
        funTwist: twist,
        phase: first.phase,
        status: 'active',
        startedAt: nowIso,
        updatedAt: nowIso,
        completedAt: null,
        durationMinutes: 1,
        hintsUsed: 0,
        correctChecks: 0,
        totalChecks: 0,
        linkedWorksheetId: null,
        companionAppSlug: tpl.companionAppSlug,
        activeWhisperCount: (bucket.whispersByChild[profile.id] ?? []).length,
        appliedParentRules: ['No Borrowing', 'Make-10 Ten-Frames'],
        currentStep: {
          stepId: first.stepId,
          phase: first.phase,
          stepIndex: 0,
          totalSteps: tpl.steps.length,
          teacherPrompt: first.teacherPrompt,
          spokenScript: first.spokenScript,
          board: { ...first.board },
          quickChoices: first.quickChoices,
          hintAttemptCount: 0,
          socraticRung: 1,
          companionAppSlug: first.companionAppSlug ?? tpl.companionAppSlug,
          suggestedBellMinutes: first.suggestedBellMinutes,
          eyesOffScreen: Boolean(first.eyesOffScreen ?? tpl.eyesOffScreen),
          completed: false,
        },
        turns: [
          {
            id: `turn-${Date.now()}`,
            role: 'teacher',
            phase: first.phase,
            text: twist ? `${first.spokenScript} Today's theme twist: ${twist}!` : first.spokenScript,
            socraticRung: 1,
            createdAt: nowIso,
          },
        ],
        brief: null,
      };
      bucket.sessionsByChild[profile.id] = session;
      broadcastWsEvent({ type: 'CLASSROOM_UPDATED', profileId: profile.id, sessionId: session.id, phase: session.phase });
      await commitDemoState(state, 'classroom_start');
      return jsonResponse({ ok: true, session, state: buildKidState(state, profile.id, profile.displayName) });
    }

    if (pathname === '/api/kid/classroom/respond' && method === 'POST') {
      const body = await readJsonBody(init);
      const session = bucket.sessionsByChild[profile.id];
      if (!session || session.status !== 'active') return jsonResponse({ ok: false, error: 'No active class' }, 400);
      const tpl = findDemoLesson(session.templateId);
      const stepIdx = session.currentStep.stepIndex;
      const step = tpl.steps[Math.min(stepIdx, tpl.steps.length - 1)];
      const answerText = String(body.answerText ?? '').trim();
      const requestNudge = Boolean(body.requestNudge);
      const nowIso = new Date().toISOString();

      if (answerText) {
        session.turns.push({ id: `t-c-${Date.now()}`, role: 'child', phase: step.phase, text: answerText, createdAt: nowIso });
      }
      const norm = answerText.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim();
      const matched = !requestNudge && (step.openReflection ? norm.length >= 4 : step.accepted.some((a) => a === norm || norm.includes(a)));
      if (!requestNudge) session.totalChecks += 1;

      let teacherReply = '';
      let rung: 1 | 2 | 3 = 1;
      if (matched) {
        session.correctChecks += 1;
        teacherReply = `Spot on, ${profile.displayName}! Clear visual reasoning!`;
        if (stepIdx + 1 < tpl.steps.length) {
          const next = tpl.steps[stepIdx + 1];
          session.phase = next.phase;
          session.currentStep = {
            stepId: next.stepId,
            phase: next.phase,
            stepIndex: stepIdx + 1,
            totalSteps: tpl.steps.length,
            teacherPrompt: next.teacherPrompt,
            spokenScript: next.spokenScript,
            board: { ...next.board },
            quickChoices: next.quickChoices,
            hintAttemptCount: 0,
            socraticRung: 1,
            companionAppSlug: next.companionAppSlug ?? tpl.companionAppSlug,
            suggestedBellMinutes: next.suggestedBellMinutes,
            eyesOffScreen: Boolean(next.eyesOffScreen ?? tpl.eyesOffScreen),
            completed: false,
          };
          session.turns.push(
            { id: `t-ok-${Date.now()}`, role: 'teacher', phase: step.phase, text: teacherReply, correct: true, createdAt: nowIso },
            { id: `t-nxt-${Date.now() + 1}`, role: 'teacher', phase: next.phase, text: next.spokenScript, createdAt: nowIso }
          );
        } else {
          session.status = 'completed';
          session.phase = 'dismissed';
          session.completedAt = nowIso;
          session.currentStep.completed = true;
          session.brief = {
            sessionId: session.id,
            profileId: profile.id,
            lessonTitle: tpl.title,
            subject: tpl.subject,
            gradeBand: tpl.gradeBand,
            skillSlug: tpl.skillSlug,
            durationMinutes: Math.max(1, session.durationMinutes),
            whatClicked: `Mastered ${tpl.title} (${session.correctChecks}/${Math.max(1, session.totalChecks)} board checks).`,
            whatWobbled: session.hintsUsed === 0 ? 'Solved all checks independently.' : `Used ${session.hintsUsed} Socratic nudge(s).`,
            nextWarmupSuggestion: `Ready for an Honors stretch sheet in ${tpl.subject.replace(/_/g, ' ')}.`,
            exitTicketResponse: answerText,
            completedAt: nowIso,
          };
          bucket.briefsByChild[profile.id] = [session.brief, ...(bucket.briefsByChild[profile.id] ?? [])].slice(0, 6);
          session.turns.push({ id: `t-end-${Date.now()}`, role: 'teacher', phase: 'dismissed', text: `${teacherReply} Class complete!`, correct: true, createdAt: nowIso });
        }
      } else {
        session.hintsUsed += 1;
        session.currentStep.hintAttemptCount += 1;
        rung = (session.currentStep.hintAttemptCount <= 1 ? 1 : session.currentStep.hintAttemptCount === 2 ? 2 : 3) as 1 | 2 | 3;
        session.currentStep.socraticRung = rung;
        teacherReply = step.hints[rung - 1];
        session.turns.push({ id: `t-h-${Date.now()}`, role: 'teacher', phase: step.phase, text: teacherReply, socraticRung: rung, correct: false, createdAt: nowIso });
      }
      session.updatedAt = nowIso;
      broadcastWsEvent({ type: 'CLASSROOM_UPDATED', profileId: profile.id, sessionId: session.id, phase: session.phase });
      await commitDemoState(state, 'classroom_respond');
      return jsonResponse({ ok: true, session, correct: matched, advanced: matched, teacherReply, socraticRung: rung, state: buildKidState(state, profile.id, profile.displayName) });
    }

    if (pathname === '/api/kid/classroom/practice-sheet' && method === 'POST') {
      const existingWs =
        Object.values(state.worksheets).find((w) => w.doc.childId === profile.id)?.doc ??
        Object.values(state.worksheets)[0]?.doc ??
        null;
      return jsonResponse({ ok: true, worksheet: existingWs, state: buildKidState(state, profile.id, profile.displayName) });
    }
  }

  // Admin Classroom & Grok Voice Routes
  if (pathname === '/api/admin/classroom/overview' && method === 'GET') {
    const pid = url.searchParams.get('profileId') || state.activeProfileId;
    return jsonResponse({ ok: true, overview: buildAdminOverview(state, pid) });
  }
  if (pathname === '/api/admin/classroom/schedule' && method === 'POST') {
    const body = await readJsonBody(init);
    const pid = typeof body.profileId === 'string' ? body.profileId : state.activeProfileId;
    const tplId = String(body.templateId ?? 'math-g1-make-ten-bridge');
    bucket.scheduledByChild[pid] = { ...(bucket.scheduledByChild[pid] ?? {}), [tplId]: String(body.funTwist ?? '').trim() };
    broadcastWsEvent({ type: 'CLASSROOM_UPDATED', profileId: pid });
    await commitDemoState(state, 'classroom_schedule');
    return jsonResponse({ ok: true, overview: buildAdminOverview(state, pid) });
  }
  if (pathname === '/api/admin/classroom/whisper' && method === 'POST') {
    const body = await readJsonBody(init);
    const pid = typeof body.profileId === 'string' ? body.profileId : state.activeProfileId;
    const note: TeacherWhisperNote = {
      id: `whisp-${Date.now()}`,
      profileId: pid,
      sessionId: bucket.sessionsByChild[pid]?.id ?? null,
      instruction: String(body.instruction ?? '').trim().slice(0, 280),
      createdAt: new Date().toISOString(),
      appliedAt: null,
    };
    bucket.whispersByChild[pid] = [note, ...(bucket.whispersByChild[pid] ?? [])].slice(0, 8);
    if (bucket.sessionsByChild[pid]) bucket.sessionsByChild[pid]!.activeWhisperCount = bucket.whispersByChild[pid].length;
    broadcastWsEvent({ type: 'CLASSROOM_UPDATED', profileId: pid, whisperAdded: true });
    await commitDemoState(state, 'classroom_whisper');
    return jsonResponse({ ok: true, whisper: note, overview: buildAdminOverview(state, pid) });
  }
  if (pathname === '/api/admin/voice/config' && method === 'GET') {
    return jsonResponse({ ok: true, voice: bucket.voice });
  }
  if (pathname === '/api/admin/voice/config' && method === 'PUT') {
    const body = await readJsonBody(init);
    const hasKey = body.clearApiKey ? false : typeof body.apiKey === 'string' && body.apiKey.trim().length > 0 ? true : bucket.voice.hasApiKey;
    const provider = (body.provider as GrokVoiceConfig['provider']) ?? bucket.voice.provider;
    bucket.voice = {
      ...bucket.voice,
      enabled: typeof body.enabled === 'boolean' ? body.enabled : bucket.voice.enabled,
      provider,
      voiceId: (body.voiceId as GrokVoiceId) ?? bucket.voice.voiceId,
      autoSpeakTeacher: typeof body.autoSpeakTeacher === 'boolean' ? body.autoSpeakTeacher : bucket.voice.autoSpeakTeacher,
      hasApiKey: hasKey,
      activeEngine: hasKey && provider !== 'offline_local' ? 'grok_tts' : 'browser_speech',
      updatedAt: new Date().toISOString(),
    };
    broadcastWsEvent({ type: 'VOICE_CONFIG_UPDATED', enabled: bucket.voice.enabled, provider: bucket.voice.provider, voiceId: bucket.voice.voiceId });
    await commitDemoState(state, 'voice_config');
    return jsonResponse({ ok: true, voice: bucket.voice });
  }
  if (pathname === '/api/admin/voice/test' && method === 'POST') {
    return jsonResponse({
      ok: true,
      liveGrokAudio: false,
      engine: bucket.voice.activeEngine,
      voiceId: bucket.voice.voiceId,
      audioBase64: null,
      contentType: null,
      fallbackReason: 'Web Demo runs offline in browser — playing local voice preview (real appliance streams xAI /v1/tts).',
      voice: bucket.voice,
    });
  }

  return null;
}
