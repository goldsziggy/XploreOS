import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { registerWorksheetRoutes } from '../services/worksheet-routes.js';
import { isChildId } from '../services/profiles.js';
import { getWorksheetAdminDetail } from '../services/worksheet-store.js';
import { captureParentPeekSnapshot, type AgentRouteContext } from './context.js';

function mountParentPrintersAndActivityRoutes(
  server: FastifyInstance,
  prefix: string,
  parentGate: boolean,
  ctx: AgentRouteContext
): void {
  const allowParent = (req: FastifyRequest, reply: FastifyReply, allowQueryToken = false): boolean => {
    if (!parentGate) return true;
    return ctx.requireParent(req, reply, allowQueryToken);
  };

  const resolveChild = (requested: unknown): string | null => {
    if (typeof requested !== 'string' || !requested.trim()) return ctx.getSessionChildId();
    const trimmed = requested.trim();
    return isChildId(ctx.sqlite, trimmed) ? trimmed : null;
  };

  server.get<{ Querystring?: { discover?: string; refresh?: string } }>(
    `${prefix}/printers`,
    async (req, reply) => {
      if (!allowParent(req, reply)) return;
      const discover = req.query?.discover === '1' || req.query?.discover === 'true';
      const force = req.query?.refresh === '1' || req.query?.refresh === 'true';
      const status = await ctx.printerService.getStatus({ discover, force });
      return { ok: true, ...status };
    }
  );

  server.post(`${prefix}/printers/setup`, async (req, reply) => {
    if (!allowParent(req, reply)) return;
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const res = await ctx.printerService.autoSetupPrinters({
      uri: typeof body.uri === 'string' ? body.uri : undefined,
      name: typeof body.name === 'string' ? body.name : undefined,
    });
    if (!res.ok) return reply.code(400).send(res);
    return res;
  });

  server.post(`${prefix}/printers/default`, async (req, reply) => {
    if (!allowParent(req, reply)) return;
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const name = typeof body.name === 'string' ? body.name : '';
    const res = await ctx.printerService.setDefaultPrinter(name);
    if (!res.ok) return reply.code(400).send(res);
    return res;
  });

  server.post(`${prefix}/printers/test-page`, async (req, reply) => {
    if (!allowParent(req, reply)) return;
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const printer = typeof body.printer === 'string' ? body.printer : undefined;
    const res = await ctx.printerService.printTestPage(printer);
    if (!res.ok) return reply.code(400).send(res);
    return res;
  });

  server.post<{ Params: { id: string } }>(
    `${prefix}/printers/print-worksheet/:id`,
    async (req, reply) => {
      if (!allowParent(req, reply)) return;
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const detail = getWorksheetAdminDetail(ctx.sqlite, req.params.id);
      if (!detail) return reply.code(404).send({ ok: false, error: 'Worksheet not found' });
      const includeKey = body.includeKey === true || body.includeKey === 'true' || body.includeKey === 1;
      const printer =
        typeof body.printer === 'string' && body.printer.trim() ? body.printer.trim() : undefined;
      const copies = body.copies !== undefined ? Number(body.copies) : 1;

      const compiled = await ctx.worksheetService.compilePrintablePdf(req.params.id, includeKey);
      if (!compiled) return reply.code(404).send({ ok: false, error: 'Worksheet PDF not found' });

      const printRes = await ctx.printerService.printPdfBuffer(compiled.pdfBytes, {
        title: includeKey ? `${detail.worksheet.title} (Answer Key)` : detail.worksheet.title,
        printer,
        copies,
      });
      if (!printRes.ok) {
        return reply.code(400).send({
          ok: false,
          error: printRes.error || 'Failed to print worksheet',
          printer: printRes.printer,
        });
      }

      ctx.activityTracker.recordEvent({
        childId: detail.worksheet.childId,
        category: 'print',
        action: 'parent_print_worksheet',
        title: `Printed ${detail.worksheet.title}${includeKey ? ' (+ Answer Key)' : ''}`,
        detail: printRes.printer ? `Sent to ${printRes.printer}` : 'Sent to default printer',
        appSlug: 'xplore-preview',
        metadata: {
          worksheetId: detail.worksheet.id,
          jobId: printRes.jobId,
          printer: printRes.printer,
          includeKey,
          copies: Math.max(1, Math.min(5, Math.floor(Number(copies) || 1))),
        },
      });

      return { ok: true, jobId: printRes.jobId, printer: printRes.printer, includeKey };
    }
  );

  server.get<{ Querystring: { childId?: string; profileId?: string } }>(
    `${prefix}/activity/live`,
    async (req, reply) => {
      if (!allowParent(req, reply)) return;
      const childId = resolveChild(req.query?.childId ?? req.query?.profileId);
      if (!childId) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
      const live = ctx.buildLiveActivityForChild(childId);
      const { entries, summary } = ctx.activityTracker.getActivityFeed(childId, { limit: 10 });
      return { ok: true, childId, live, entries, summary };
    }
  );

  server.get<{
    Querystring: { childId?: string; profileId?: string; category?: string; limit?: string; search?: string };
  }>(`${prefix}/activity/log`, async (req, reply) => {
    if (!allowParent(req, reply)) return;
    const childId = resolveChild(req.query?.childId ?? req.query?.profileId);
    if (!childId) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
    const live = ctx.buildLiveActivityForChild(childId);
    const limit = req.query?.limit !== undefined ? Number(req.query.limit) : 100;
    const { entries, summary } = ctx.activityTracker.getActivityFeed(childId, {
      category: typeof req.query?.category === 'string' ? req.query.category : undefined,
      limit: Number.isFinite(limit) ? limit : 100,
      search: typeof req.query?.search === 'string' ? req.query.search : undefined,
    });
    return { ok: true, childId, live, entries, summary };
  });

  server.get(`${prefix}/activity/snapshot.png`, async (req, reply) => {
    if (!allowParent(req, reply, true)) return;
    const png = await captureParentPeekSnapshot();
    if (!png) return reply.code(404).send({ ok: false, error: 'Live screen snapshot is unavailable' });
    reply.header('Content-Type', 'image/png');
    reply.header('Cache-Control', 'no-store');
    return reply.send(png);
  });
}

export function registerAdminWorksheetsRoutes(
  kidServer: FastifyInstance,
  adminServer: FastifyInstance,
  ctx: AgentRouteContext
): void {
  registerWorksheetRoutes({
    kid: kidServer,
    admin: adminServer,
    sqlite: ctx.sqlite,
    deskFs: ctx.deskFs,
    worksheetService: ctx.worksheetService,
    curriculumMcp: ctx.curriculumMcp,
    activityTracker: ctx.activityTracker,
    sessionChild: () => ctx.getSessionChildId(),
    isChild: (id) => isChildId(ctx.sqlite, id),
    requireParent: ctx.requireParent,
  });

  mountParentPrintersAndActivityRoutes(kidServer, '/api/kid/parent', true, ctx);
  mountParentPrintersAndActivityRoutes(adminServer, '/api/admin', false, ctx);
}
