import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { SqlDb } from './screen-time.js';
import {
  approveWork,
  buildRecords,
  claimOffline,
  confirmOffline,
  getWeekdayTemplate,
  getWork,
  listReview,
  loadChecklist,
  returnWork,
  resetDayToTemplate,
  saveDayPlan,
  saveWeekdayTemplate,
  submitWork,
  type ChecklistPay,
} from './homeschool.js';

interface HomeschoolRouteDeps {
  kid: FastifyInstance;
  admin: FastifyInstance;
  sqlite: SqlDb;
  sessionChild: () => string;
  isChild: (id: string) => boolean;
  requireParent: (req: FastifyRequest, reply: FastifyReply) => boolean;
  pay: ChecklistPay;
  appDailyCap: (slug: string) => number | null;
  apps: () => Array<{ slug: string; title: string; subjects?: string[] | null }>;
  readDocument: (
    profileId: string,
    folder: string,
    filename: string
  ) => Promise<{ text?: string; imageDataUrl?: string | null } | null>;
}

function bodyOf(req: FastifyRequest): Record<string, unknown> {
  return req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
}

export function registerHomeschoolRoutes(deps: HomeschoolRouteDeps): void {
  const { kid, admin, sqlite } = deps;

  kid.get<{ Querystring: { day?: string } }>('/api/kid/checklist', async (req, reply) => {
    const loaded = loadChecklist(sqlite, deps.sessionChild(), req.query?.day, options());
    if ('error' in loaded) return reply.code(400).send({ ok: false, error: loaded.error });
    return { ok: true, checklist: loaded };
  });

  kid.post<{ Params: { id: string } }>('/api/kid/checklist/:id/claim', async (req, reply) => {
    const claimed = claimOffline(sqlite, deps.sessionChild(), req.params.id, Date.now());
    if (!claimed.ok) return reply.code(400).send(claimed);
    return claimed;
  });

  kid.post('/api/kid/work', async (req, reply) => {
    const body = bodyOf(req);
    const folder = String(body.folder ?? '');
    const filename = String(body.filename ?? '');
    let bodyText = typeof body.bodyText === 'string' ? body.bodyText : '';
    if (folder && filename) {
      try {
        const file = await deps.readDocument(deps.sessionChild(), folder, filename);
        if (!file) return reply.code(404).send({ ok: false, error: 'That file is not on the desk' });
        if (file.text) bodyText = file.text;
      } catch (err) {
        return reply.code(400).send({ ok: false, error: err instanceof Error ? err.message : 'That file is not on the desk' });
      }
    }
    const submitted = submitWork(
      sqlite,
      deps.sessionChild(),
      {
        itemId: typeof body.itemId === 'string' ? body.itemId : null,
        tool: typeof body.tool === 'string' ? body.tool : null,
        title: typeof body.title === 'string' ? body.title : null,
        subject: typeof body.subject === 'string' ? body.subject : null,
        folder: folder || null,
        filename: filename || null,
        bodyText,
        day: typeof body.day === 'string' ? body.day : null,
      },
      Date.now()
    );
    if (!submitted.ok) return reply.code(400).send(submitted);
    return submitted;
  });

  kid.get('/api/kid/work', async () => ({ ok: true, review: listReview(sqlite, deps.sessionChild()) }));

  mount(kid, '/api/kid/parent', true);
  mount(admin, '/api/admin', false);

  function mount(server: FastifyInstance, prefix: string, parentGate: boolean): void {
    server.get<{ Params: { profileId: string } }>(`${prefix}/homeschool/:profileId/template`, async (req, reply) => {
      if (!allow(req, reply, parentGate)) return;
      return { ok: true, days: getWeekdayTemplate(sqlite, req.params.profileId) };
    });

    server.put<{ Params: { profileId: string } }>(`${prefix}/homeschool/:profileId/template`, async (req, reply) => {
      if (!allow(req, reply, parentGate)) return;
      const body = bodyOf(req);
      const saved = saveWeekdayTemplate(sqlite, req.params.profileId, Number(body.weekday), Number(body.bonusCoins ?? 0), body.items);
      if (!saved.ok) return reply.code(400).send(saved);
      return saved;
    });

    server.get<{ Params: { profileId: string }; Querystring: { day?: string } }>(`${prefix}/homeschool/:profileId/day`, async (req, reply) => {
      if (!allow(req, reply, parentGate)) return;
      const loaded = loadChecklist(sqlite, req.params.profileId, req.query?.day, options());
      if ('error' in loaded) return reply.code(400).send({ ok: false, error: loaded.error });
      return { ok: true, checklist: loaded };
    });

    server.put<{ Params: { profileId: string } }>(`${prefix}/homeschool/:profileId/day`, async (req, reply) => {
      if (!allow(req, reply, parentGate)) return;
      const body = bodyOf(req);
      const saved = saveDayPlan(sqlite, req.params.profileId, String(body.day ?? ''), Number(body.bonusCoins ?? 0), body.items, Date.now());
      if (!saved.ok) return reply.code(400).send(saved);
      return saved;
    });

    server.post<{ Params: { profileId: string } }>(`${prefix}/homeschool/:profileId/day/reset`, async (req, reply) => {
      if (!allow(req, reply, parentGate)) return;
      const reset = resetDayToTemplate(sqlite, req.params.profileId, String(bodyOf(req).day ?? ''));
      if (!reset.ok) return reply.code(400).send(reset);
      return reset;
    });

    server.post<{ Params: { id: string } }>(`${prefix}/homeschool/items/:id/confirm`, async (req, reply) => {
      if (!gate(req, reply, parentGate)) return;
      const body = bodyOf(req);
      const confirmed = confirmOffline(sqlite, req.params.id, typeof body.stickerId === 'string' ? body.stickerId : null, options());
      if (!confirmed.ok) return reply.code(400).send(confirmed);
      return confirmed;
    });

    server.get<{ Querystring: { profileId?: string } }>(`${prefix}/homeschool/review`, async (req, reply) => {
      if (!gate(req, reply, parentGate)) return;
      const profileId = req.query?.profileId;
      if (profileId && !deps.isChild(profileId)) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
      return { ok: true, ...listReview(sqlite, profileId || undefined) };
    });

    server.get<{ Params: { id: string } }>(`${prefix}/homeschool/work/:id`, async (req, reply) => {
      if (!gate(req, reply, parentGate)) return;
      const work = getWork(sqlite, req.params.id);
      if (!work) return reply.code(404).send({ ok: false, error: 'That work is not in the queue' });
      let imageDataUrl: string | null = null;
      if (work.folder && work.filename && !work.bodyText) {
        try {
          const file = await deps.readDocument(work.profileId, work.folder, work.filename);
          imageDataUrl = file?.imageDataUrl ?? null;
          if (file?.text && !work.bodyText) work.bodyText = file.text;
        } catch {
          imageDataUrl = null;
        }
      }
      return { ok: true, work, imageDataUrl };
    });

    server.post<{ Params: { id: string } }>(`${prefix}/homeschool/work/:id/approve`, async (req, reply) => {
      if (!gate(req, reply, parentGate)) return;
      const approved = approveWork(sqlite, req.params.id, typeof bodyOf(req).stickerId === 'string' ? String(bodyOf(req).stickerId) : null, options());
      if (!approved.ok) return reply.code(400).send(approved);
      return approved;
    });

    server.post<{ Params: { id: string } }>(`${prefix}/homeschool/work/:id/return`, async (req, reply) => {
      if (!gate(req, reply, parentGate)) return;
      const returned = returnWork(sqlite, req.params.id, String(bodyOf(req).note ?? ''), Date.now());
      if (!returned.ok) return reply.code(400).send(returned);
      return returned;
    });

    server.get<{ Params: { profileId: string }; Querystring: { from?: string; to?: string } }>(
      `${prefix}/homeschool/:profileId/records`,
      async (req, reply) => {
        if (!allow(req, reply, parentGate)) return;
        const records = buildRecords(sqlite, req.params.profileId, String(req.query?.from ?? ''), String(req.query?.to ?? ''), deps.apps());
        if ('error' in records) return reply.code(400).send({ ok: false, error: records.error });
        return { ok: true, records };
      }
    );

    server.get<{ Params: { profileId: string }; Querystring: { from?: string; to?: string } }>(
      `${prefix}/homeschool/:profileId/records.csv`,
      async (req, reply) => {
        if (!allow(req, reply, parentGate)) return;
        const records = buildRecords(sqlite, req.params.profileId, String(req.query?.from ?? ''), String(req.query?.to ?? ''), deps.apps());
        if ('error' in records) return reply.code(400).send({ ok: false, error: records.error });
        reply.header('Content-Type', 'text/csv; charset=utf-8');
        reply.header('Content-Disposition', `attachment; filename="xploreos-records-${req.params.profileId}.csv"`);
        return reply.send(records.csv);
      }
    );
  }

  function options() {
    return { pay: deps.pay, appDailyCap: deps.appDailyCap };
  }

  function gate(req: FastifyRequest, reply: FastifyReply, parentGate: boolean): boolean {
    if (!parentGate) return true;
    return deps.requireParent(req, reply);
  }

  function allow(req: FastifyRequest<{ Params: { profileId: string } }>, reply: FastifyReply, parentGate: boolean): boolean {
    if (!gate(req, reply, parentGate)) return false;
    if (!deps.isChild(req.params.profileId)) {
      reply.code(404).send({ ok: false, error: 'Unknown explorer' });
      return false;
    }
    return true;
  }
}
