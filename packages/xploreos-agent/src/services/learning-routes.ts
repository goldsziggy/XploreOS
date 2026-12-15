import { THEME_TOKENS, type ChildProfile } from '@xploreos/shared';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { SqlDb } from './screen-time.js';
import {
  applyResults,
  assignVerse,
  buildKidContext,
  createRecital,
  createVerse,
  decideRecital,
  deleteVerse,
  listRecitals,
  listVerses,
  loadGame,
  profileForResults,
  saveGame,
  setGrades,
  setLearningPrefs,
  skillsReport,
  updateVerse,
  type PayResult,
} from './learning-store.js';

interface LearningRouteDeps {
  kid: FastifyInstance;
  admin: FastifyInstance;
  sqlite: SqlDb;
  sessionChild: () => string;
  getChild: (id: string) => ChildProfile | null;
  isChild: (id: string) => boolean;
  allowed: (profileId: string, slug: string) => boolean;
  minutesLeft: (profileId: string) => number;
  coins: (profileId: string) => number;
  pay: (profileId: string, slug: string, coins: number, label: string) => PayResult;
  requireParent: (req: FastifyRequest, reply: FastifyReply) => boolean;
}

function bodyOf(req: FastifyRequest): Record<string, unknown> {
  return req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
}

export function registerLearningRoutes(deps: LearningRouteDeps): void {
  const { kid, admin, sqlite } = deps;

  kid.get('/api/kid/context', async () => {
    const profileId = deps.sessionChild();
    const child = deps.getChild(profileId);
    if (!child) return { ok: false, error: 'No explorer is signed in' };
    const context = buildKidContext(sqlite, profileId, child, THEME_TOKENS[child.theme], {
      coins: deps.coins(profileId),
      minutesLeft: deps.minutesLeft(profileId),
    });
    return { ok: true, context };
  });

  kid.post('/api/kid/results', async (req, reply) => {
    const body = bodyOf(req);
    const profileId = profileForResults(deps.sessionChild(), body.profileId);
    const slug = String(body.game ?? '').trim();
    if (!deps.allowed(profileId, slug)) {
      return reply.code(403).send({ ok: false, error: 'This app is turned off for this explorer' });
    }
    return applyResults(sqlite, profileId, body, Date.now(), (coins, label) => deps.pay(profileId, slug, coins, label));
  });

  kid.get<{ Params: { game: string }; Querystring: { key?: string } }>('/api/kid/save/:game', async (req) => {
    const value = loadGame(sqlite, deps.sessionChild(), req.params.game, String(req.query?.key ?? 'main'));
    return { ok: true, value };
  });

  kid.put<{ Params: { game: string } }>('/api/kid/save/:game', async (req, reply) => {
    const body = bodyOf(req);
    const saved = saveGame(sqlite, deps.sessionChild(), req.params.game, String(body.key ?? 'main'), body.value ?? null, Date.now());
    if (!saved.ok) return reply.code(400).send(saved);
    return saved;
  });

  kid.post('/api/kid/guide', async (req, reply) => {
    const guideId = bodyOf(req).guideId;
    const profileId = deps.sessionChild();
    if (!deps.getChild(profileId)) return reply.code(404).send({ ok: false, error: 'No explorer is signed in' });
    const prefs = setLearningPrefs(sqlite, profileId, { guideId });
    return { ok: true, guideId: prefs.guide_id };
  });

  kid.post('/api/kid/recital', async (req, reply) => {
    const verseId = String(bodyOf(req).verseId ?? '');
    const created = createRecital(sqlite, deps.sessionChild(), verseId, Date.now());
    if (!created.ok) return reply.code(400).send(created);
    return { ok: true, recital: created.recital };
  });

  kid.get('/api/kid/parent/verses', async (req, reply) => {
    if (!deps.requireParent(req, reply)) return;
    return { ok: true, verses: listVerses(sqlite) };
  });
  kid.post('/api/kid/parent/verses', async (req, reply) => {
    if (!deps.requireParent(req, reply)) return;
    const created = createVerse(sqlite, bodyOf(req), Date.now());
    if (!created.ok) return reply.code(400).send(created);
    return created;
  });
  kid.patch<{ Params: { id: string } }>('/api/kid/parent/verses/:id', async (req, reply) => {
    if (!deps.requireParent(req, reply)) return;
    const updated = updateVerse(sqlite, req.params.id, bodyOf(req));
    if (!updated.ok) return reply.code(400).send(updated);
    return updated;
  });
  kid.delete<{ Params: { id: string } }>('/api/kid/parent/verses/:id', async (req, reply) => {
    if (!deps.requireParent(req, reply)) return;
    const removed = deleteVerse(sqlite, req.params.id);
    if (!removed.ok) return reply.code(404).send(removed);
    return removed;
  });
  kid.put<{ Params: { id: string } }>('/api/kid/parent/verses/:id/assign', async (req, reply) => {
    if (!deps.requireParent(req, reply)) return;
    const body = bodyOf(req);
    const profileId = String(body.profileId ?? '');
    if (!deps.isChild(profileId)) return reply.code(400).send({ ok: false, error: 'Unknown explorer' });
    const assigned = assignVerse(sqlite, req.params.id, profileId, Boolean(body.assigned));
    if (!assigned.ok) return reply.code(400).send(assigned);
    return { ok: true, verses: listVerses(sqlite) };
  });
  kid.get<{ Querystring: { profileId?: string } }>('/api/kid/parent/recitals', async (req, reply) => {
    if (!deps.requireParent(req, reply)) return;
    const profileId = req.query?.profileId;
    return { ok: true, recitals: listRecitals(sqlite, profileId && deps.isChild(profileId) ? profileId : undefined) };
  });
  kid.post<{ Params: { id: string } }>('/api/kid/parent/recitals/:id', async (req, reply) => {
    if (!deps.requireParent(req, reply)) return;
    return decideFromParent(req, reply);
  });
  kid.get<{ Params: { profileId: string } }>('/api/kid/parent/skills/:profileId', async (req, reply) => {
    if (!deps.requireParent(req, reply)) return;
    if (!deps.isChild(req.params.profileId)) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
    return { ok: true, report: skillsReport(sqlite, req.params.profileId, Date.now()) };
  });
  kid.put<{ Params: { profileId: string } }>('/api/kid/parent/learning/:profileId', async (req, reply) => {
    if (!deps.requireParent(req, reply)) return;
    return saveLearning(req.params.profileId, bodyOf(req), reply);
  });

  admin.get<{ Params: { profileId: string } }>('/api/admin/skills/:profileId', async (req, reply) => {
    if (!deps.isChild(req.params.profileId)) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
    return { ok: true, report: skillsReport(sqlite, req.params.profileId, Date.now()) };
  });
  admin.put<{ Params: { profileId: string } }>('/api/admin/grade/:profileId', async (req, reply) => {
    if (!deps.isChild(req.params.profileId)) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
    const body = bodyOf(req);
    const grades = setGrades(sqlite, req.params.profileId, (body.grades as Record<string, unknown>) ?? body);
    return { ok: true, grades };
  });
  admin.put<{ Params: { profileId: string } }>('/api/admin/learning/:profileId', async (req, reply) => {
    return saveLearning(req.params.profileId, bodyOf(req), reply);
  });
  admin.get('/api/admin/verses', async () => ({ ok: true, verses: listVerses(sqlite) }));
  admin.post('/api/admin/verses', async (req, reply) => {
    const created = createVerse(sqlite, bodyOf(req), Date.now());
    if (!created.ok) return reply.code(400).send(created);
    return created;
  });
  admin.patch<{ Params: { id: string } }>('/api/admin/verses/:id', async (req, reply) => {
    const updated = updateVerse(sqlite, req.params.id, bodyOf(req));
    if (!updated.ok) return reply.code(400).send(updated);
    return updated;
  });
  admin.delete<{ Params: { id: string } }>('/api/admin/verses/:id', async (req, reply) => {
    const removed = deleteVerse(sqlite, req.params.id);
    if (!removed.ok) return reply.code(404).send(removed);
    return removed;
  });
  admin.put<{ Params: { id: string } }>('/api/admin/verses/:id/assign', async (req, reply) => {
    const body = bodyOf(req);
    const profileId = String(body.profileId ?? '');
    if (!deps.isChild(profileId)) return reply.code(400).send({ ok: false, error: 'Unknown explorer' });
    const assigned = assignVerse(sqlite, req.params.id, profileId, Boolean(body.assigned));
    if (!assigned.ok) return reply.code(400).send(assigned);
    return { ok: true, verses: listVerses(sqlite) };
  });
  admin.get<{ Querystring: { profileId?: string } }>('/api/admin/recitals', async (req) => {
    const profileId = req.query?.profileId;
    return { ok: true, recitals: listRecitals(sqlite, profileId && deps.isChild(profileId) ? profileId : undefined) };
  });
  admin.post<{ Params: { id: string } }>('/api/admin/recitals/:id', async (req, reply) => decideFromParent(req, reply));

  function saveLearning(profileId: string, body: Record<string, unknown>, reply: FastifyReply) {
    if (!deps.isChild(profileId)) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
    const prefs = setLearningPrefs(sqlite, profileId, {
      guideId: body.guideId,
      showWpm: body.showWpm,
      startStage: body.startStage,
      reducedMotion: body.reducedMotion,
      readAloud: body.readAloud,
    });
    const grades = body.grades && typeof body.grades === 'object' ? setGrades(sqlite, profileId, body.grades as Record<string, unknown>) : undefined;
    return { ok: true, prefs, grades, report: skillsReport(sqlite, profileId, Date.now()) };
  }

  function decideFromParent(req: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    const status = bodyOf(req).status === 'try_again' ? 'try_again' : bodyOf(req).status === 'approved' ? 'approved' : '';
    if (!status) return reply.code(400).send({ ok: false, error: 'Choose approved or try again' });
    const decided = decideRecital(sqlite, req.params.id, status, Date.now(), (profileId, coins, label) =>
      deps.pay(profileId, 'greenhollow', coins, label)
    );
    if (!decided.ok) return reply.code(404).send(decided);
    return decided;
  }

}
