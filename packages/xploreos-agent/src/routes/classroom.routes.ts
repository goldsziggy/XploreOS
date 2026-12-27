import type { FastifyInstance } from 'fastify';
import type { GrokVoiceConfigPatch, GrokVoiceId } from '@xploreos/shared';
import { isChildId } from '../services/profiles.js';
import type { AgentRouteContext } from './context.js';

export function registerClassroomAndVoiceRoutes(
  kidServer: FastifyInstance,
  adminServer: FastifyInstance,
  ctx: AgentRouteContext
): void {
  const resolveChild = (requested?: string): string =>
    requested && isChildId(ctx.sqlite, requested) ? requested : ctx.getSessionChildId();

  // ==========================================================================
  // Kid Plane (:4000 · Plane A — Read / Teach / Stage Only, Zero Key Leakage)
  // ==========================================================================

  kidServer.get('/api/kid/classroom/state', async () => {
    const profileId = ctx.getSessionChildId();
    return { ok: true, state: ctx.classroomService.getKidState(profileId) };
  });

  kidServer.post<{ Body?: { templateId?: string; funTwist?: string } }>(
    '/api/kid/classroom/start',
    async (req, reply) => {
      try {
        const profileId = ctx.getSessionChildId();
        const session = ctx.classroomService.startClass(profileId, {
          templateId: req.body?.templateId,
          funTwist: req.body?.funTwist,
        });
        ctx.activityTracker.recordEvent({
          childId: profileId,
          category: 'compass',
          action: 'classroom.start',
          title: `Joined Class: ${session.title}`,
          detail: `${session.subject} · Grade ${session.gradeBand}`,
          appSlug: 'compass-classroom',
        });
        return { ok: true, session, state: ctx.classroomService.getKidState(profileId) };
      } catch (err) {
        return reply.code(400).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Unable to start class',
        });
      }
    }
  );

  kidServer.post<{
    Body?: {
      sessionId?: string;
      answerText?: string;
      movedDots?: number;
      currentAt?: number;
      placedTiles?: string[];
      requestNudge?: boolean;
    };
  }>('/api/kid/classroom/respond', async (req, reply) => {
    try {
      const profileId = ctx.getSessionChildId();
      const result = await ctx.classroomService.respondToStep(profileId, {
        sessionId: req.body?.sessionId,
        answerText: req.body?.answerText,
        movedDots: req.body?.movedDots,
        currentAt: req.body?.currentAt,
        placedTiles: req.body?.placedTiles,
        requestNudge: Boolean(req.body?.requestNudge),
      });
      let coinsAwarded = 0;
      let balance: number | undefined;
      if (result.session.status === 'completed') {
        try {
          const pay = ctx.payLearnCoins(
            profileId,
            'compass-classroom',
            15,
            `Completed Class: ${result.session.title}`
          );
          coinsAwarded = pay.awarded;
          balance = pay.balance;
        } catch {
          // Non-fatal if coin cap reached
        }
      }
      return {
        ok: true,
        ...result,
        coinsAwarded,
        ...(typeof balance === 'number' ? { balance } : {}),
        state: ctx.classroomService.getKidState(profileId),
      };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to process classroom turn',
      });
    }
  });

  kidServer.post<{ Body?: { sessionId?: string } }>(
    '/api/kid/classroom/practice-sheet',
    async (req, reply) => {
      try {
        const profileId = ctx.getSessionChildId();
        const res = await ctx.classroomService.compilePracticeSheetForSession(
          profileId,
          req.body?.sessionId
        );
        return { ok: true, ...res, state: ctx.classroomService.getKidState(profileId) };
      } catch (err) {
        return reply.code(400).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Could not compile practice sheet',
        });
      }
    }
  );

  // Unified Grok Voice TTS endpoint for Kid Desktop (streams MP3 audio when Grok Voice is configured,
  // or returns 204 so client falls back cleanly to offline Piper / Web Speech with zero double speech).
  kidServer.get('/api/kid/voice/config', async () => {
    return { ok: true, voice: ctx.grokVoiceTts.getPublicConfig() };
  });

  kidServer.post<{ Body?: { text?: string; voiceId?: GrokVoiceId } }>(
    '/api/kid/tts/synthesize',
    async (req, reply) => {
      const text = String(req.body?.text ?? '').trim();
      if (!text) return reply.code(204).send();
      const res = await ctx.grokVoiceTts.synthesize({
        text,
        voiceId: req.body?.voiceId,
      });
      if (!res.ok || !res.audioBuffer) {
        const asciiReason = String(res.fallbackReason ?? 'offline')
          .replace(/[^\x20-\x7e]+/g, '-')
          .slice(0, 120);
        reply.header('X-Xplore-Voice-Engine', res.engine);
        reply.header('X-Xplore-Voice-Fallback', asciiReason || 'offline');
        return reply.code(204).send();
      }
      reply.header('Content-Type', res.contentType ?? 'audio/mpeg');
      reply.header('X-Xplore-Voice-Engine', 'grok_tts');
      reply.header('X-Xplore-Voice-Id', res.voiceId);
      reply.header('Cache-Control', 'no-store');
      return reply.send(res.audioBuffer);
    }
  );

  // ==========================================================================
  // Parent Control Plane (:8443 + Embedded Parent Mode Bridge · Plane B)
  // ==========================================================================

  const mountParentRoutes = (server: FastifyInstance, prefix: string, requirePin: boolean) => {
    server.get<{ Querystring: { profileId?: string } }>(
      `${prefix}/classroom/overview`,
      async (req, reply) => {
        if (requirePin && !ctx.requireParent(req, reply)) return;
        const pid = resolveChild(req.query?.profileId);
        return { ok: true, overview: ctx.classroomService.getAdminOverview(pid) };
      }
    );

    server.post<{ Body?: { profileId?: string; templateId?: string; funTwist?: string } }>(
      `${prefix}/classroom/schedule`,
      async (req, reply) => {
        if (requirePin && !ctx.requireParent(req, reply)) return;
        try {
          const pid = resolveChild(req.body?.profileId);
          const scheduledLessons = ctx.classroomService.scheduleClass(pid, {
            templateId: String(req.body?.templateId ?? 'math-g1-make-ten-bridge'),
            funTwist: req.body?.funTwist,
          });
          return {
            ok: true,
            scheduledLessons,
            overview: ctx.classroomService.getAdminOverview(pid),
          };
        } catch (err) {
          return reply.code(400).send({
            ok: false,
            error: err instanceof Error ? err.message : 'Failed to schedule class',
          });
        }
      }
    );

    server.post<{ Body?: { profileId?: string; sessionId?: string; instruction?: string } }>(
      `${prefix}/classroom/whisper`,
      async (req, reply) => {
        if (requirePin && !ctx.requireParent(req, reply)) return;
        try {
          const pid = resolveChild(req.body?.profileId);
          const whisper = ctx.classroomService.addWhisper(
            pid,
            String(req.body?.instruction ?? ''),
            req.body?.sessionId ?? null
          );
          ctx.recordSystemLog('classroom', 'info', `Parent whisper sent for ${pid}`);
          return {
            ok: true,
            whisper,
            overview: ctx.classroomService.getAdminOverview(pid),
          };
        } catch (err) {
          return reply.code(400).send({
            ok: false,
            error: err instanceof Error ? err.message : 'Failed to send whisper',
          });
        }
      }
    );

    server.get(`${prefix}/voice/config`, async (req, reply) => {
      if (requirePin && !ctx.requireParent(req, reply)) return;
      return { ok: true, voice: ctx.grokVoiceTts.getPublicConfig() };
    });

    server.put<{ Body?: GrokVoiceConfigPatch }>(`${prefix}/voice/config`, async (req, reply) => {
      if (requirePin && !ctx.requireParent(req, reply)) return;
      try {
        const voice = ctx.grokVoiceTts.updateConfig(req.body ?? {});
        ctx.recordSystemLog(
          'grok-voice',
          'info',
          `Voice updated: provider=${voice.provider}, voiceId=${voice.voiceId}, engine=${voice.activeEngine}`
        );
        return { ok: true, voice };
      } catch (err) {
        return reply.code(400).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to update voice settings',
        });
      }
    });

    server.post<{ Body?: { text?: string; voiceId?: GrokVoiceId } }>(
      `${prefix}/voice/test`,
      async (req, reply) => {
        if (requirePin && !ctx.requireParent(req, reply)) return;
        const sample =
          String(req.body?.text ?? '').trim() ||
          'Good morning, Explorer! Welcome to Compass Classroom. Ready to bridge a friendly ten together?';
        const res = await ctx.grokVoiceTts.synthesize({
          text: sample,
          voiceId: req.body?.voiceId,
        });
        return {
          ok: true,
          liveGrokAudio: res.ok && res.engine === 'grok_tts',
          engine: res.engine,
          voiceId: res.voiceId,
          cached: Boolean(res.cached),
          audioBase64: res.ok && res.audioBuffer ? res.audioBuffer.toString('base64') : null,
          contentType: res.contentType ?? null,
          fallbackReason: res.fallbackReason ?? null,
          voice: ctx.grokVoiceTts.getPublicConfig(),
        };
      }
    );
  };

  // :8443 Admin HTTPS server (already protected by admin-auth session hook)
  mountParentRoutes(adminServer, '/api/admin', false);
  // Embedded on-device Parent Mode bridge on :4000 (requires Parent PIN bearer token)
  mountParentRoutes(kidServer, '/api/kid/parent', true);
}
