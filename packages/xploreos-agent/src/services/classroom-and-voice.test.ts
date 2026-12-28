import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import Database from 'better-sqlite3';
import Fastify from 'fastify';
import { registerClassroomAndVoiceRoutes } from '../routes/classroom.routes.js';
import type { AgentRouteContext } from '../routes/context.js';
import { GrokVoiceTtsService, sanitizeKidSpeechText } from './grok-voice-tts.js';
import { ClassroomService } from './classroom/index.js';
import { ensureHomeschoolSchema } from './homeschool.js';
import { GrokbotSkillInjector } from './grokbot-skill-injector.js';

function createMemDb() {
  const sqlite = new Database(':memory:');
  ensureHomeschoolSchema(sqlite);
  return sqlite;
}

test('GrokVoiceTtsService synthesizes via xAI /v1/tts, caches audio, scrubs PII/URLs, and falls back offline', async () => {
  const sqlite = createMemDb();
  let fetchCalls = 0;
  let lastPayload: Record<string, unknown> | null = null;
  const fakeMp3 = Buffer.alloc(256, 0x49);

  const svc = new GrokVoiceTtsService({
    sqlite,
    hasLocalPiper: () => false,
    fetchImpl: (async (_url, init) => {
      fetchCalls += 1;
      lastPayload = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return new Response(fakeMp3, {
        status: 200,
        headers: { 'Content-Type': 'audio/mpeg' },
      });
    }) as typeof fetch,
  });

  // Without API key -> graceful local fallback
  const noKey = await svc.synthesize({ text: 'Hello Explorer!' });
  assert.equal(noKey.ok, false);
  assert.equal(noKey.engine, 'browser_speech');

  // Configure Grok Voice API key & voice persona
  const cfg = svc.updateConfig({
    provider: 'grok_tts',
    voiceId: 'eve',
    apiKey: 'xai-test-secret-key',
  });
  assert.equal(cfg.hasApiKey, true);
  assert.equal(cfg.activeEngine, 'grok_tts');
  assert.equal(cfg.voiceId, 'eve');

  // First call hits xAI TTS with PII & URLs scrubbed
  const live1 = await svc.synthesize({
    text: 'Check https://youtube.com and my email is kid@example.com for 9 + 6!',
  });
  assert.equal(live1.ok, true);
  assert.equal(live1.engine, 'grok_tts');
  assert.equal(live1.cached, false);
  assert.equal(fetchCalls, 1);
  assert.equal(lastPayload?.voice_id, 'eve');
  assert.ok(!String(lastPayload?.text ?? '').includes('youtube.com'));
  assert.ok(!String(lastPayload?.text ?? '').includes('kid@example.com'));

  // Repeat call serves instant cache hit
  const live2 = await svc.synthesize({
    text: 'Check https://youtube.com and my email is kid@example.com for 9 + 6!',
  });
  assert.equal(live2.ok, true);
  assert.equal(live2.cached, true);
  assert.equal(fetchCalls, 1);

  assert.equal(sanitizeKidSpeechText('Visit https://evil.com now'), 'Visit now');
});

test('ClassroomService runs 5-act lesson with Socratic hold, whispers, mastery tracking, and Homeroom Brief', async () => {
  const sqlite = createMemDb();
  const events: Array<{ type: string }> = [];
  const voice = new GrokVoiceTtsService({ sqlite, hasLocalPiper: () => false });
  const classroom = new ClassroomService({
    sqlite,
    voiceService: voice,
    broadcastShellEvent: (ev) => events.push({ type: ev.type }),
    getChildName: () => 'Leo',
    getTeacherAlias: () => 'Compass',
  });

  // Parent schedules Make-10 class & sends silent whisper
  const scheduled = classroom.scheduleClass('child-leo', {
    templateId: 'math-g1-make-ten-bridge',
    funTwist: 'dinosaurs',
  });
  assert.equal(scheduled[0].templateId, 'math-g1-make-ten-bridge');
  assert.equal(scheduled[0].scheduledByParent, true);

  const session = classroom.startClass('child-leo', {
    templateId: 'math-g1-make-ten-bridge',
    funTwist: 'dinosaurs',
  });
  assert.equal(session.phase, 'warmup');
  assert.equal(session.status, 'active');

  const whisper = classroom.addWhisper('child-leo', 'Keep pace calm and gentle today', session.id);
  assert.equal(whisper.sessionId, session.id);

  // Wrong answer -> Socratic hold (does not advance, increments hint attempt)
  const miss = await classroom.respondToStep('child-leo', {
    sessionId: session.id,
    answerText: '3',
  });
  assert.equal(miss.correct, false);
  assert.equal(miss.advanced, false);
  assert.equal(miss.socraticRung, 1);
  assert.equal(miss.session.hintsUsed, 1);

  // Correct Warm-Up -> advances to mini_lesson
  const step1 = await classroom.respondToStep('child-leo', { sessionId: session.id, answerText: '1' });
  assert.equal(step1.correct, true);
  assert.equal(step1.advanced, true);
  assert.equal(step1.session.phase, 'mini_lesson');

  // Step 2 (mini_lesson: 9+6=15), Step 3 (we do: 8+7=15), Step 4 (you do: 7+5=10+2)
  const step2 = await classroom.respondToStep('child-leo', { sessionId: session.id, movedDots: 1, answerText: '15' });
  assert.equal(step2.session.phase, 'guided_practice');
  const step3 = await classroom.respondToStep('child-leo', { sessionId: session.id, movedDots: 2, answerText: '15' });
  assert.equal(step3.session.phase, 'independent_work');
  const step4 = await classroom.respondToStep('child-leo', { sessionId: session.id, answerText: '2' });
  assert.equal(step4.session.phase, 'exit_ticket');

  // Step 5 (Feynman Exit Ticket) -> dismisses class, updates mastery, builds 3-bullet Homeroom Brief
  const done = await classroom.respondToStep('child-leo', {
    sessionId: session.id,
    answerText: 'Move 1 from 8 to 9 to make 10 plus 7',
  });
  assert.equal(done.session.status, 'completed');
  assert.equal(done.session.phase, 'dismissed');
  assert.ok(done.session.brief?.whatClicked);
  assert.ok(done.session.brief?.whatWobbled);
  assert.ok(done.session.brief?.nextWarmupSuggestion);

  const overview = classroom.getAdminOverview('child-leo');
  assert.equal(overview.masteryGradebook.length, 1);
  assert.equal(overview.masteryGradebook[0].skillSlug, 'make_ten_addition');
  assert.equal(overview.recentBriefs.length, 1);
  assert.ok(events.some((e) => e.type === 'CLASSROOM_UPDATED'));
  assert.ok(events.some((e) => e.type === 'CHECKLIST_UPDATED'));
  assert.match(step2.teacherReply, /ten-frame bridge/i);
  assert.match(step2.teacherReply, /dinosaurs/i);

  // Verify expanded 6-lesson catalog includes Science & Logic + Elkonin interactiveMode safety
  const catalog = classroom.buildHomeroomCatalog('child-leo');
  assert.ok(catalog.length >= 6, `expected >= 6 classroom lessons, got ${catalog.length}`);
  assert.ok(catalog.some((c) => c.subject === 'science'));
  assert.ok(catalog.some((c) => c.subject === 'logic_coding'));

  const readingSess = classroom.startClass('child-leo', { templateId: 'reading-g1-elkonin-digraphs' });
  assert.equal(readingSess.currentStep.board.interactiveMode, 'inspect');

  const scienceSess = classroom.startClass('child-leo', { templateId: 'science-g1-light-shadows' });
  assert.equal(scienceSess.subject, 'science');
  assert.equal(scienceSess.currentStep.board.kind, 'light_beam_lab');
  // Asking Teacher Compass directly for the answer walks through the worked answer warmly!
  const askedAnswer = await classroom.respondToStep('child-leo', {
    sessionId: scienceSess.id,
    answerText: 'Just tell me the answer',
  });
  assert.equal(askedAnswer.correct, false);
  assert.equal(askedAnswer.socraticRung, 3);
  assert.match(askedAnswer.teacherReply, /The answer is/i);

  const sciStep1 = await classroom.respondToStep('child-leo', { sessionId: scienceSess.id, answerText: 'dark shadow' });
  assert.equal(sciStep1.correct, true);
  assert.equal(sciStep1.advanced, true);

  const geoSess = classroom.startClass('child-leo', { templateId: 'geo-hybrid-nile-expedition' });
  assert.equal(geoSess.currentStep.board.kind, 'compass_rose_lab');
});

test('Skill pack manifest includes 09-homeschool-classroom-teacher module', () => {
  const sqlite = createMemDb();
  const injector = new GrokbotSkillInjector({ sqlite });
  const manifest = injector.loadManifest(true);
  const teacherMod = manifest.modules.find((m) => m.id === '09-homeschool-classroom-teacher');
  assert.ok(teacherMod, 'expected 09-homeschool-classroom-teacher in manifest');
  assert.equal(teacherMod.plane, 'mcp:kid_tutor');
  assert.match(teacherMod.markdown ?? '', /Feynman Exit Ticket/i);
});

test('POST /api/kid/tts/synthesize returns HTTP 204 with pure ASCII headers (never 500) when unconfigured, and class completion awards coins', async () => {
  const sqlite = createMemDb();
  const voiceService = new GrokVoiceTtsService({ sqlite, hasLocalPiper: () => false });
  const classroomService = new ClassroomService({
    sqlite,
    voiceService,
    broadcastShellEvent: () => undefined,
    getChildName: () => 'Maximilian',
  });

  let paidCoins = 0;
  const kidServer = Fastify();
  const adminServer = Fastify();
  const ctx = {
    sqlite,
    grokVoiceTts: voiceService,
    classroomService,
    getSessionChildId: () => 'kid-1',
    activityTracker: { recordEvent: () => undefined },
    recordSystemLog: () => undefined,
    requireParent: () => true,
    payLearnCoins: (_profileId: string, _slug: string, coins: number) => {
      paidCoins += coins;
      return { awarded: coins, balance: 120 + paidCoins };
    },
  } as unknown as AgentRouteContext;

  registerClassroomAndVoiceRoutes(kidServer, adminServer, ctx);

  // 1. Unconfigured Grok Voice returns 204 with strictly ASCII header values (regression for ERR_INVALID_CHAR 500)
  const ttsRes = await kidServer.inject({
    method: 'POST',
    url: '/api/kid/tts/synthesize',
    payload: { text: 'Welcome to class!' },
  });
  assert.equal(ttsRes.statusCode, 204);
  const fallbackHeader = String(ttsRes.headers['x-xplore-voice-fallback'] ?? '');
  assert.ok(fallbackHeader.length > 0);
  assert.equal(/^[\x20-\x7e]+$/.test(fallbackHeader), true);

  // 2. Completing all 5 steps via HTTP route awards +15 learn coins and returns completed session + brief
  const startRes = await kidServer.inject({
    method: 'POST',
    url: '/api/kid/classroom/start',
    payload: { templateId: 'math-g1-make-ten-bridge' },
  });
  assert.equal(startRes.statusCode, 200);
  const sessionId = startRes.json().session.id as string;

  const answers = ['1', '15', '15', '2', 'I moved one dot to make ten then added five'];
  let finalPayload: Record<string, unknown> = {};
  for (const answerText of answers) {
    const stepRes = await kidServer.inject({
      method: 'POST',
      url: '/api/kid/classroom/respond',
      payload: { sessionId, answerText },
    });
    assert.equal(stepRes.statusCode, 200);
    finalPayload = stepRes.json() as Record<string, unknown>;
  }

  assert.equal((finalPayload.session as { status: string }).status, 'completed');
  assert.equal(finalPayload.coinsAwarded, 15);
  assert.equal(finalPayload.balance, 135);
  assert.equal(paidCoins, 15);

  await kidServer.close();
  await adminServer.close();
});

test('GrokbotSkillInjector.updateSkillPack with syncMode=background persists and returns immediately even if remote bot hangs', async () => {
  const sqlite = createMemDb();
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xploreos-skill-bg-'));
  let releaseRemote!: () => void;
  const slowRemote = new Promise<void>((resolve) => {
    releaseRemote = resolve;
  });
  try {
    const mockBridge = {
      getCliAdapter: () => undefined,
      updateConfig: async () => undefined,
      updateRemoteBot: async () => {
        await slowRemote;
      },
      listRemoteSkills: async () => {
        await slowRemote;
        return { skills: [] };
      },
    } as unknown as ConstructorParameters<typeof GrokbotSkillInjector>[0]['grokbotBridge'];

    const injector = new GrokbotSkillInjector({ sqlite, backupDir: tmpDir, grokbotBridge: mockBridge });
    injector.saveConfig({ activeBotId: 'bot-slow-test' });

    const start = Date.now();
    const res = await injector.updateSkillPack({
      enabledSkillModules: ['00-core-identity-and-rails', '09-homeschool-classroom-teacher'],
      syncMode: 'background',
    });
    const elapsedMs = Date.now() - start;

    assert.equal(res.ok, true);
    assert.equal(res.remoteSyncPending, true);
    assert.ok(res.config.enabledSkillModules.includes('09-homeschool-classroom-teacher'));
    assert.ok(elapsedMs < 200, `Expected background skill toggle <200ms, got ${elapsedMs}ms`);
  } finally {
    releaseRemote();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
