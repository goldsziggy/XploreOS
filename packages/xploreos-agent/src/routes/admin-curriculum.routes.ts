import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import crypto from 'node:crypto';
import path from 'node:path';
import { CanvasStateSnapshotSchema } from '@xploreos/shared';
import { parseMultipartFormData } from '../bootstrap/static-media.js';
import * as schema from '../db/schema.js';
import { registerEducationRoutes } from '../services/education-routes.js';
import { registerHomeschoolRoutes } from '../services/homeschool-routes.js';
import { registerLearningRoutes } from '../services/learning-routes.js';
import { applyStagedProposal } from '../services/curriculum-mcp.js';
import {
  buildPlan,
  cancelProposal,
  enrollCourse,
  enrollKit,
  getPendingProposal,
  getToday,
  listCatalog,
  listMcpAudit,
  proposalProfile,
  recordProgress,
  setBreakWeek,
  unenrollCourse,
  updateEnrollment,
  type CustomCourseInput,
} from '../services/curriculum-store.js';
import { importBundledFixturePdf, importTimberdoodlePdf } from '../services/curriculum-pdf-importer.js';
import { appAllowed, getChild, isChildId } from '../services/profiles.js';
import type { AgentRouteContext } from './context.js';

export function registerAdminCurriculumRoutes(
  kidServer: FastifyInstance,
  adminServer: FastifyInstance,
  ctx: AgentRouteContext
): void {
  registerLearningRoutes({
    kid: kidServer,
    admin: adminServer,
    sqlite: ctx.sqlite,
    sessionChild: () => ctx.getSessionChildId(),
    getChild: (id) => getChild(ctx.sqlite, id),
    isChild: (id) => isChildId(ctx.sqlite, id),
    allowed: (profileId, slug) => appAllowed(ctx.sqlite, profileId, slug),
    minutesLeft: (profileId) => {
      const policies = ctx.bridge.getPolicies();
      return ctx.screenTime.status(profileId, policies.bedtimeStart, policies.bedtimeEnd).remainingMinutes;
    },
    coins: (profileId) => ctx.withEconomyChild(profileId, () => ctx.bridge.getPiggyBankBalance()),
    pay: ctx.payLearnCoins,
    requireParent: ctx.requireParent,
  });

  registerHomeschoolRoutes({
    kid: kidServer,
    admin: adminServer,
    sqlite: ctx.sqlite,
    sessionChild: () => ctx.getSessionChildId(),
    isChild: (id) => isChildId(ctx.sqlite, id),
    requireParent: ctx.requireParent,
    pay: ctx.payChecklistCoins,
    appDailyCap: (slug) => ctx.bridge.listApps().find((app) => app.slug === slug)?.dailyEarnCap ?? null,
    apps: () => ctx.bridge.listApps().map((app) => ({ slug: app.slug, title: app.title, subjects: app.subjects })),
    readDocument: ctx.readDeskDocument,
  });

  registerEducationRoutes({
    kid: kidServer,
    admin: adminServer,
    sqlite: ctx.sqlite,
    worksheetService: ctx.worksheetService,
    activityTracker: ctx.activityTracker,
    sessionChild: () => ctx.getSessionChildId(),
    isChild: (id) => isChildId(ctx.sqlite, id),
    requireParent: ctx.requireParent,
    broadcastShellEvent: (event) => ctx.bridge.broadcastShellEvent(event),
    getChildDisplayName: (childId) => getChild(ctx.sqlite, childId)?.displayName,
    isAiLive: () => ctx.curriculumMcp.isMcpLive(),
    recordCompassAuditEntry: (profileId, text) => {
      ctx.db
        .insert(schema.grokbotMessages)
        .values({
          id: `edu-audit-${crypto.randomUUID()}`,
          remoteEntryId: null,
          threadId: ctx.grokbotBridge.getActiveThreadId(profileId),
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
  });

  const resolveCurriculumProfile = (requested: unknown): string | null => {
    if (typeof requested !== 'string' || !requested.trim()) return ctx.getSessionChildId();
    const trimmed = requested.trim();
    return isChildId(ctx.sqlite, trimmed) ? trimmed : null;
  };

  const broadcastCurriculumChanged = (profileId: string, weekNumber?: number): void => {
    ctx.bridge.broadcastShellEvent({
      type: 'CURRICULUM_UPDATED',
      profileId,
      ...(typeof weekNumber === 'number' ? { weekNumber } : {}),
    });
  };

  // Kid Loopback (:4000) — Today's batched assignments, progress & Plane A Kid Tutor MCP
  kidServer.get('/api/kid/curriculum/today', async () => {
    const today = getToday(ctx.sqlite, ctx.getSessionChildId());
    return {
      ok: true,
      profileId: today.profileId,
      weekNumber: today.weekNumber,
      weekLabel: today.weekLabel,
      isBreakWeek: today.isBreakWeek,
      assignments: today.assignments,
      mcpLive: ctx.curriculumMcp.isMcpLive(),
    };
  });

  kidServer.post('/api/kid/curriculum/progress', async (req, reply) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const profileId = ctx.getSessionChildId();
    const result = recordProgress(
      ctx.sqlite,
      profileId,
      {
        enrollmentId: String(body.enrollmentId ?? ''),
        unitsDelta: body.unitsDelta === undefined ? undefined : Number(body.unitsDelta),
        unitNumber: body.unitNumber === undefined ? undefined : Number(body.unitNumber),
        status: typeof body.status === 'string' ? body.status : undefined,
        notes: typeof body.notes === 'string' ? body.notes : undefined,
        transcript: typeof body.transcript === 'string' ? body.transcript : undefined,
        artFilename: typeof body.artFilename === 'string' ? body.artFilename : undefined,
      },
      {
        pay: (pid, coins, note, appSlug) =>
          ctx.withEconomyChild(pid, () => {
            const balance = ctx.bridge.addLedgerEntry(coins, 'CURRICULUM_UNIT', note, appSlug);
            ctx.bridge.broadcastShellEvent({
              type: 'COINS_UPDATED',
              balance,
              delta: coins,
              note,
              profileId: pid,
            });
            return { awarded: coins, balance };
          }),
        coins: (pid) => ctx.withEconomyChild(pid, () => ctx.bridge.getPiggyBankBalance()),
      }
    );
    if (!result.ok) return reply.code(400).send(result);
    broadcastCurriculumChanged(profileId);
    if (result.submissionId) {
      ctx.bridge.broadcastShellEvent({ type: 'CHECKLIST_UPDATED', profileId });
    }
    return {
      ok: true,
      assignment: result.assignment,
      coinsAwarded: result.coinsAwarded,
      balance: result.balance,
      ...(result.submissionId ? { submissionId: result.submissionId } : {}),
    };
  });

  kidServer.post('/api/kid/mcp/canvas-state', async (req, reply) => {
    const parsed = CanvasStateSnapshotSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ ok: false, error: 'Invalid canvas state snapshot' });
    }
    ctx.curriculumMcp.saveCanvasState(ctx.getSessionChildId(), parsed.data);
    return { ok: true };
  });

  kidServer.post('/api/kid/mcp/ask', async (req, reply) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const appSlug = String(body.appSlug ?? '').trim();
    if (!appSlug) return reply.code(400).send({ ok: false, error: 'appSlug is required' });
    const result = await ctx.curriculumMcp.invokeKidTutor({
      profileId: ctx.getSessionChildId(),
      appSlug,
      prompt: typeof body.prompt === 'string' ? body.prompt : undefined,
      nudge: typeof body.nudge === 'boolean' ? body.nudge : undefined,
      state: body.state && typeof body.state === 'object' ? (body.state as Record<string, unknown>) : undefined,
      enrollmentId: typeof body.enrollmentId === 'string' ? body.enrollmentId : null,
      toolName: typeof body.toolName === 'string' ? body.toolName : undefined,
      args: body.args && typeof body.args === 'object' ? (body.args as Record<string, unknown>) : undefined,
      hintAttemptCount:
        typeof body.hintAttemptCount === 'number' && Number.isFinite(body.hintAttemptCount)
          ? body.hintAttemptCount
          : undefined,
    });
    if (!result.ok) {
      return reply.code(result.blocked ? 403 : 400).send({ ok: false, error: result.error });
    }
    return result;
  });

  const mountParentCurriculumRoutes = (server: FastifyInstance, prefix: string, parentGate: boolean): void => {
    const allowParent = (req: FastifyRequest, reply: FastifyReply): boolean => {
      if (!parentGate) return true;
      return ctx.requireParent(req, reply);
    };

    server.get<{ Querystring: { subject?: string; grade?: string; q?: string; profileId?: string } }>(
      `${prefix}/curriculum/catalog`,
      async (req, reply) => {
        if (!allowParent(req, reply)) return;
        const profileId = resolveCurriculumProfile(req.query?.profileId);
        if (!profileId) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
        const { kits, courses } = listCatalog(ctx.sqlite, {
          subject: req.query?.subject,
          grade: req.query?.grade,
          q: req.query?.q,
          profileId,
        });
        return { ok: true, kits, courses };
      }
    );

    server.get<{ Querystring: { profileId?: string; week?: string } }>(
      `${prefix}/curriculum/plan`,
      async (req, reply) => {
        if (!allowParent(req, reply)) return;
        const profileId = resolveCurriculumProfile(req.query?.profileId);
        if (!profileId) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
        const weekNum = req.query?.week ? Number(req.query.week) : undefined;
        const plan = buildPlan(ctx.sqlite, profileId, { week: Number.isFinite(weekNum) ? weekNum : undefined });
        const pendingProposal = getPendingProposal(ctx.sqlite, profileId);
        const audit = listMcpAudit(ctx.sqlite, profileId, 40);
        return { ok: true, plan, pendingProposal, audit };
      }
    );

    server.post<{ Params: { kitId: string } }>(`${prefix}/curriculum/kits/:kitId/enroll`, async (req, reply) => {
      if (!allowParent(req, reply)) return;
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const profileId = resolveCurriculumProfile(body.profileId);
      if (!profileId) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
      const res = enrollKit(ctx.sqlite, profileId, req.params.kitId, {
        startDate: typeof body.startDate === 'string' ? body.startDate : undefined,
        breakWeeks: Array.isArray(body.breakWeeks) ? body.breakWeeks.map(Number).filter(Number.isFinite) : undefined,
      });
      if (!res.ok) return reply.code(400).send(res);
      broadcastCurriculumChanged(profileId);
      return { ok: true, plan: buildPlan(ctx.sqlite, profileId) };
    });

    server.post(`${prefix}/curriculum/enroll`, async (req, reply) => {
      if (!allowParent(req, reply)) return;
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const profileId = resolveCurriculumProfile(body.profileId);
      if (!profileId) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
      const res = enrollCourse(ctx.sqlite, profileId, {
        courseId: typeof body.courseId === 'string' ? body.courseId : null,
        customCourse:
          body.customCourse && typeof body.customCourse === 'object'
            ? (body.customCourse as CustomCourseInput)
            : null,
        weeklyPace: body.weeklyPace === undefined ? undefined : Number(body.weeklyPace),
        weekdays: Array.isArray(body.weekdays) ? body.weekdays.map(String) : undefined,
        rewardCoins: body.rewardCoins === undefined ? undefined : Number(body.rewardCoins),
      });
      if (!res.ok) return reply.code(400).send(res);
      broadcastCurriculumChanged(profileId);
      return { ok: true, enrollment: res.enrollment, plan: buildPlan(ctx.sqlite, profileId) };
    });

    server.patch<{ Params: { id: string } }>(`${prefix}/curriculum/enrollments/:id`, async (req, reply) => {
      if (!allowParent(req, reply)) return;
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const profileId = resolveCurriculumProfile(body.profileId);
      if (!profileId) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
      const res = updateEnrollment(ctx.sqlite, profileId, req.params.id, {
        weeklyPace: body.weeklyPace === undefined ? undefined : Number(body.weeklyPace),
        weekdays: Array.isArray(body.weekdays) ? body.weekdays.map(String) : undefined,
        rewardCoins: body.rewardCoins === undefined ? undefined : Number(body.rewardCoins),
        active: typeof body.active === 'boolean' ? body.active : undefined,
        projectOrder: body.projectOrder === undefined ? undefined : Number(body.projectOrder),
        completedUnits: body.completedUnits === undefined ? undefined : Number(body.completedUnits),
      });
      if (!res.ok) return reply.code(404).send(res);
      broadcastCurriculumChanged(profileId);
      return { ok: true, enrollment: res.enrollment, plan: buildPlan(ctx.sqlite, profileId) };
    });

    server.delete<{ Params: { id: string }; Querystring: { profileId?: string } }>(
      `${prefix}/curriculum/enrollments/:id`,
      async (req, reply) => {
        if (!allowParent(req, reply)) return;
        const profileId = resolveCurriculumProfile(req.query?.profileId);
        if (!profileId) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
        const res = unenrollCourse(ctx.sqlite, profileId, req.params.id);
        if (!res.ok) return reply.code(404).send(res);
        broadcastCurriculumChanged(profileId);
        return { ok: true, plan: buildPlan(ctx.sqlite, profileId) };
      }
    );

    server.post<{ Params: { weekNumber: string } }>(
      `${prefix}/curriculum/weeks/:weekNumber/break`,
      async (req, reply) => {
        if (!allowParent(req, reply)) return;
        const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
        const profileId = resolveCurriculumProfile(body.profileId);
        if (!profileId) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
        const weekNum = Number(req.params.weekNumber);
        const res = setBreakWeek(
          ctx.sqlite,
          profileId,
          weekNum,
          Boolean(body.isBreakWeek),
          typeof body.breakReason === 'string' ? body.breakReason : undefined
        );
        if (!res.ok) return reply.code(400).send(res);
        broadcastCurriculumChanged(profileId, weekNum);
        return { ok: true, plan: buildPlan(ctx.sqlite, profileId) };
      }
    );

    server.post<{ Querystring: { profileId?: string; filename?: string } }>(
      `${prefix}/curriculum/import-pdf`,
      async (req, reply) => {
        if (!allowParent(req, reply)) return;
        const contentType = String(req.headers['content-type'] ?? '').toLowerCase();
        let profileId = resolveCurriculumProfile(req.query?.profileId);
        let filename = req.query?.filename;
        let pdfBuffer: Buffer | null = null;
        let useBundledFixture = false;

        if (contentType.includes('multipart/form-data') && Buffer.isBuffer(req.body)) {
          try {
            const parsed = parseMultipartFormData(req.body, String(req.headers['content-type'] ?? ''));
            if (parsed.fields.profileId) profileId = resolveCurriculumProfile(parsed.fields.profileId);
            if (parsed.fields.useBundledFixture === 'true') useBundledFixture = true;
            const file = parsed.files[0];
            if (file) {
              pdfBuffer = file.data;
              filename = file.filename || filename;
            }
          } catch (err) {
            return reply.code(400).send({
              ok: false,
              error: err instanceof Error ? err.message : 'Invalid multipart PDF upload',
            });
          }
        } else if (contentType.includes('application/pdf') && Buffer.isBuffer(req.body)) {
          pdfBuffer = req.body;
        } else if (Buffer.isBuffer(req.body)) {
          pdfBuffer = req.body;
        } else {
          const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
          if (body.profileId) profileId = resolveCurriculumProfile(body.profileId);
          if (typeof body.filename === 'string') filename = body.filename;
          if (body.useBundledFixture === true) useBundledFixture = true;
          if (typeof body.pdfBase64 === 'string' && body.pdfBase64.trim()) {
            const cleaned = body.pdfBase64.replace(/^data:application\/pdf;base64,/i, '').trim();
            pdfBuffer = Buffer.from(cleaned, 'base64');
          }
        }

        if (!profileId) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });

        const imported =
          pdfBuffer && pdfBuffer.length > 0
            ? importTimberdoodlePdf(ctx.sqlite, profileId, pdfBuffer, { filename })
            : useBundledFixture
              ? await importBundledFixturePdf(ctx.sqlite, profileId, [
                  ctx.config.agentPkgDir,
                  path.resolve(ctx.config.agentPkgDir, '..', '..'),
                ])
              : { ok: false as const, error: 'Upload a Timberdoodle PDF or set useBundledFixture: true' };

        if (!imported.ok) return reply.code(400).send(imported);
        ctx.bridge.broadcastShellEvent({
          type: 'MCP_PROPOSAL_UPDATED',
          profileId,
          proposal: imported.importResult.proposal,
        });
        return { ok: true, importResult: imported.importResult };
      }
    );

    const handleCurriculumPropose = async (req: FastifyRequest, reply: FastifyReply) => {
      if (!allowParent(req, reply)) return;
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const profileId = resolveCurriculumProfile(body.profileId);
      if (!profileId) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
      const res = await ctx.curriculumMcp.invokeParentStore({
        profileId,
        commandText: typeof body.commandText === 'string' ? body.commandText : undefined,
        toolName: typeof body.toolName === 'string' ? body.toolName : undefined,
        args: body.args && typeof body.args === 'object' ? (body.args as Record<string, unknown>) : undefined,
      });
      if (!res.ok) return reply.code(400).send(res);
      const worksheetExtras =
        res.data && 'worksheetDetail' in res.data
          ? {
              worksheetDetail: res.data.worksheetDetail,
              ...('fastTrackWorksheetDraft' in res.data
                ? { fastTrackWorksheetDraft: res.data.fastTrackWorksheetDraft }
                : {}),
              summary: res.data.summary,
              mcpCalls: res.data.mcpCalls,
            }
          : {};
      return {
        ok: true,
        proposal: res.proposal,
        ...(res.data ? { data: res.data } : {}),
        ...worksheetExtras,
      };
    };

    server.post(`${prefix}/curriculum/mcp/propose`, handleCurriculumPropose);
    server.post(`${prefix}/curriculum/propose`, handleCurriculumPropose);

    const handleCurriculumApply = async (
      req: FastifyRequest<{ Params: { proposalId: string } }>,
      reply: FastifyReply
    ) => {
      if (!allowParent(req, reply)) return;
      const res = applyStagedProposal(ctx.sqlite, req.params.proposalId, {
        broadcastShellEvent: (event) => ctx.bridge.broadcastShellEvent(event),
      });
      if (!res.ok) return reply.code(res.code ?? 400).send({ ok: false, error: res.error });
      return { ok: true, proposal: res.proposal, plan: res.plan };
    };

    server.post<{ Params: { proposalId: string } }>(
      `${prefix}/curriculum/mcp/proposals/:proposalId/apply`,
      handleCurriculumApply
    );
    server.post<{ Params: { proposalId: string } }>(
      `${prefix}/curriculum/proposals/:proposalId/apply`,
      handleCurriculumApply
    );

    const handleCurriculumCancel = async (
      req: FastifyRequest<{ Params: { proposalId: string } }>,
      reply: FastifyReply
    ) => {
      if (!allowParent(req, reply)) return;
      const pid = proposalProfile(ctx.sqlite, req.params.proposalId);
      const res = cancelProposal(ctx.sqlite, req.params.proposalId);
      if (!res.ok) return reply.code(res.code ?? 400).send({ ok: false, error: res.error });
      if (pid) {
        ctx.bridge.broadcastShellEvent({ type: 'MCP_PROPOSAL_UPDATED', profileId: pid, proposal: null });
      }
      return { ok: true, proposal: res.proposal };
    };

    server.post<{ Params: { proposalId: string } }>(
      `${prefix}/curriculum/mcp/proposals/:proposalId/cancel`,
      handleCurriculumCancel
    );
    server.post<{ Params: { proposalId: string } }>(
      `${prefix}/curriculum/proposals/:proposalId/cancel`,
      handleCurriculumCancel
    );
  };

  mountParentCurriculumRoutes(kidServer, '/api/kid/parent', true);
  mountParentCurriculumRoutes(adminServer, '/api/admin', false);
}
