/**
 * XploreOS v0.8 — Fillable PDF Worksheet REST Routes (Kid :4000 & Admin :8443 / PIN-gated local).
 *
 * Security Invariants:
 * - `/api/kid/worksheets/*` NEVER returns `answerKey`, `acceptedAnswers`, or `expectedAnswers`.
 * - `/api/admin/worksheets/*` & `/api/kid/parent/worksheets/*` are strictly parent-authenticated.
 */
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  ParentWorksheetGenerateRequestSchema,
  ParentWorksheetRefineRequestSchema,
  WorksheetDeliveryTargetSchema,
  WorksheetLengthChoiceSchema,
  WorksheetRefineQuickChipSchema,
  WorksheetVisualScaffoldChoiceSchema,
  normalizeFollowUpMode,
  type CanonicalFollowUpMode,
  type WorksheetGradeBand,
  type WorksheetLengthChoice,
  type WorksheetVisualScaffoldChoice,
} from '@xploreos/shared';
import type { SqlDb } from './screen-time.js';
import type { ChrootedDeskFs } from './desk-fs.js';
import type { ActivityTrackerService } from './activity-tracker.js';
import {
  getWorksheetAdminDetail,
  getWorksheetByDeskPath,
  getWorksheetKidSafe,
  listWorksheetsAdmin,
  listWorksheetsKidSafe,
  type WorksheetStoreService,
} from './worksheet-store.js';
import {
  isEducationCurationCommand,
  proposeParentCurriculumMutation,
  type CurriculumMcpHost,
} from './curriculum-mcp.js';

export interface WorksheetRouteDeps {
  kid: FastifyInstance;
  admin: FastifyInstance;
  sqlite: SqlDb;
  deskFs: ChrootedDeskFs;
  worksheetService: WorksheetStoreService;
  curriculumMcp?: CurriculumMcpHost;
  activityTracker?: ActivityTrackerService;
  sessionChild: () => string;
  isChild: (id: string) => boolean;
  requireParent: (req: FastifyRequest, reply: FastifyReply, allowQueryToken?: boolean) => boolean;
}

function bodyOf(req: FastifyRequest): Record<string, unknown> {
  return req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
}

function parseGradeBand(raw: unknown): WorksheetGradeBand | undefined {
  const s = String(raw ?? '').trim().toUpperCase();
  if (s === 'K' || s === '1' || s === '2' || s === '3') return s;
  return undefined;
}

function resolveFollowUpMode(rawMode: unknown, commandText = ''): CanonicalFollowUpMode {
  if (
    rawMode === 'easier' ||
    rawMode === 'same_challenge' ||
    rawMode === 'harder' ||
    rawMode === 'next_challenge'
  ) {
    return normalizeFollowUpMode(rawMode);
  }
  const text = String(commandText ?? '').trim();
  if (text) {
    if (/\b(easier|simpler|step\s*down|scaffold)\b/i.test(text)) return 'easier';
    if (/\b(same|like\s+this|twin|reinforce|similar|practice\s+twin)\b/i.test(text)) return 'same_challenge';
    if (/\b(harder|next|level\s*up|stretch|challenge)\b/i.test(text)) return 'harder';
  }
  return 'harder';
}

function followUpModeDisplayLabel(mode: CanonicalFollowUpMode): string {
  if (mode === 'easier') return 'Easier · Step Down';
  if (mode === 'same_challenge') return 'More Like This · Practice Twin';
  return 'Harder · Level Up';
}

function parseLengthChoice(raw: unknown, fallbackText = ''): WorksheetLengthChoice {
  const num = Number(raw);
  if (num === 5 || num === 10 || num === 15) return num;
  const m = /\b(5|10|15)\s*(?:problems?|questions?|items?|sums?|words?)\b/i.exec(fallbackText);
  if (m) {
    const n = Number(m[1]);
    if (n === 5 || n === 10 || n === 15) return n;
  }
  return 10;
}

function parseVisualChoice(raw: unknown, fallbackText = ''): WorksheetVisualScaffoldChoice {
  const parsed = WorksheetVisualScaffoldChoiceSchema.safeParse(raw);
  if (parsed.success) return parsed.data;
  const low = fallbackText.toLowerCase();
  if (/\bten[- ]?frame\b/.test(low)) return 'ten_frame';
  if (/\bnumber\s*line\b/.test(low)) return 'number_line';
  if (/\b(base[- ]?ten|regroup)\b/.test(low)) return 'base_ten';
  if (/\b(state\s*map|map\s+callout|geography)\b/.test(low)) return 'state_map';
  if (/\b(word\s*bank|phonics)\b/.test(low)) return 'word_bank';
  return 'auto';
}

function isFollowUpCommandText(text: string): boolean {
  return /\b(next\s+challenge|same\s+challenge|more\s+like\s+this|practice\s+twin|step\s*down|level\s*up|follow[- ]?up|easier|simpler|harder|stretch|twin|reinforce|review\s+missed)\b/i.test(
    text
  );
}

export function registerWorksheetRoutes(deps: WorksheetRouteDeps): void {
  const { kid, admin, sqlite, deskFs, worksheetService } = deps;

  // =========================================================================
  // Kid Loopback (:4000) — STRICTLY ZERO answer keys!
  // =========================================================================

  kid.get('/api/kid/worksheets', async () => {
    const childId = deps.sessionChild();
    await worksheetService.promoteQueuedForToday(childId).catch(() => {});
    return {
      ok: true,
      worksheets: listWorksheetsKidSafe(sqlite, childId),
    };
  });

  kid.get<{ Querystring: { path?: string; deskRelativePath?: string; folder?: string; name?: string } }>(
    '/api/kid/worksheets/by-path',
    async (req, reply) => {
      const childId = deps.sessionChild();
      const rawPath =
        req.query?.path ??
        req.query?.deskRelativePath ??
        (req.query?.folder && req.query?.name ? `${req.query.folder}/${req.query.name}` : '');
      const worksheet = getWorksheetByDeskPath(sqlite, childId, String(rawPath ?? ''));
      if (!worksheet) {
        return reply.code(404).send({ ok: false, error: 'Worksheet not found for that Desk path' });
      }
      return { ok: true, worksheet };
    }
  );

  kid.get<{ Params: { id: string } }>('/api/kid/worksheets/:id', async (req, reply) => {
    const childId = deps.sessionChild();
    const worksheet = getWorksheetKidSafe(sqlite, req.params.id);
    if (!worksheet || worksheet.childId !== childId) {
      return reply.code(404).send({ ok: false, error: 'Worksheet not found' });
    }
    return { ok: true, worksheet };
  });

  kid.get<{ Params: { id: string } }>('/api/kid/worksheets/:id/pdf', async (req, reply) => {
    const childId = deps.sessionChild();
    const info = worksheetService.getPdfPath(req.params.id);
    if (!info || info.childId !== childId) {
      return reply.code(404).send({ ok: false, error: 'Worksheet PDF not found' });
    }
    const buf = await fs.readFile(info.pdfPath);
    reply.header('Content-Type', 'application/pdf');
    reply.header('Cache-Control', 'no-cache');
    reply.header('Content-Disposition', `inline; filename="${info.title.replace(/[^a-zA-Z0-9._ -]/g, '_')}.pdf"`);
    return reply.send(buf);
  });

  kid.get<{ Params: { id: string; pageIndex: string } }>(
    '/api/kid/worksheets/:id/page/:pageIndex.png',
    async (req, reply) => {
      const childId = deps.sessionChild();
      const ws = getWorksheetKidSafe(sqlite, req.params.id);
      if (!ws || ws.childId !== childId) {
        return reply.code(404).send({ ok: false, error: 'Worksheet page preview not found' });
      }
      const pageIndex = Math.max(0, Math.floor(Number(req.params.pageIndex) || 0));
      const imgPath = worksheetService.getPagePreviewPath(req.params.id, pageIndex);
      if (!imgPath || !existsSync(imgPath)) {
        return reply.code(404).send({ ok: false, error: 'Worksheet page preview not found' });
      }
      const buf = await fs.readFile(imgPath);
      const isJpg = buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
      reply.header('Content-Type', isJpg ? 'image/jpeg' : 'image/png');
      reply.header('Cache-Control', 'no-cache');
      return reply.send(buf);
    }
  );

  kid.post<{ Params: { id: string } }>(
    '/api/kid/worksheets/:id/save',
    { bodyLimit: 12 * 1024 * 1024 },
    async (req, reply) => {
      const childId = deps.sessionChild();
      const body = bodyOf(req);
      const savedValues =
        body.savedValues && typeof body.savedValues === 'object'
          ? (body.savedValues as Record<string, string>)
          : undefined;
      const scratchworkDataUrls =
        body.scratchworkDataUrls && typeof body.scratchworkDataUrls === 'object'
          ? (body.scratchworkDataUrls as Record<string, string>)
          : undefined;
      const updated = await worksheetService.saveWorksheetDraft(req.params.id, childId, {
        savedValues,
        scratchworkDataUrls,
      });
      if (!updated) {
        return reply.code(404).send({ ok: false, error: 'Worksheet not found' });
      }
      return { ok: true, worksheet: updated };
    }
  );

  kid.post<{ Params: { id: string } }>(
    '/api/kid/worksheets/:id/submit',
    { bodyLimit: 12 * 1024 * 1024 },
    async (req, reply) => {
      const childId = deps.sessionChild();
      const body = bodyOf(req);
      const savedValues =
        body.savedValues && typeof body.savedValues === 'object'
          ? (body.savedValues as Record<string, string>)
          : undefined;
      const scratchworkDataUrls =
        body.scratchworkDataUrls && typeof body.scratchworkDataUrls === 'object'
          ? (body.scratchworkDataUrls as Record<string, string>)
          : undefined;
      const res = await worksheetService.submitWorksheet(req.params.id, childId, {
        savedValues,
        scratchworkDataUrls,
      });
      if (!res) {
        return reply.code(404).send({ ok: false, error: 'Worksheet not found' });
      }
      try {
        deps.activityTracker?.recordEvent({
          childId,
          category: 'worksheet',
          action: 'worksheet_submitted',
          title: `Submitted ${res.worksheet.title}`,
          detail: `${res.worksheet.subject} · Grade ${res.worksheet.gradeBand}`,
          appSlug: 'xplore-preview',
          metadata: { worksheetId: res.worksheet.id, attemptId: res.attemptId },
        });
      } catch {
        // Non-fatal
      }
      // Strictly kid-safe response: ZERO answer keys or expected answers!
      return {
        ok: true,
        attemptId: res.attemptId,
        status: 'submitted',
        worksheet: res.worksheet,
        ...(res.practiceResult ? { practiceResult: res.practiceResult } : {}),
      };
    }
  );

  kid.post<{ Params: { id: string } }>(
    '/api/kid/worksheets/:id/progress',
    async (req, reply) => {
      const childId = deps.sessionChild();
      const body = bodyOf(req);
      const filledFieldCount = Number(body.filledFieldCount ?? 0);
      const totalFieldCount = Number(body.totalFieldCount ?? 0);
      const activeFieldIndex =
        body.activeFieldIndex !== undefined && body.activeFieldIndex !== null
          ? Number(body.activeFieldIndex)
          : undefined;
      if (!Number.isFinite(filledFieldCount) || !Number.isFinite(totalFieldCount)) {
        return reply.code(400).send({ ok: false, error: 'filledFieldCount and totalFieldCount must be numbers' });
      }
      const progress = worksheetService.recordWorksheetProgress(req.params.id, childId, {
        filledFieldCount,
        totalFieldCount,
        activeFieldIndex,
      });
      if (!progress) {
        return reply.code(404).send({ ok: false, error: 'Worksheet not found' });
      }
      // Strictly kid-safe response: ZERO answer keys!
      return { ok: true, progress };
    }
  );

  kid.get<{ Querystring: { path?: string; folder?: string; name?: string; subpath?: string } }>(
    '/api/kid/files/binary',
    async (req, reply) => {
      try {
        const childId = deps.sessionChild();
        const file = req.query?.path
          ? await deskFs.readDeskBinaryFile(req.query.path, undefined, undefined, childId)
          : await deskFs.readDeskBinaryFile(
              String(req.query?.folder ?? ''),
              String(req.query?.name ?? ''),
              req.query?.subpath,
              childId
            );
        reply.header('Content-Type', file.contentType);
        reply.header('Cache-Control', 'no-cache');
        return reply.send(file.buffer);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'File not found';
        const code = msg.toLowerCase().includes('traversal') || msg.toLowerCase().includes('escape') ? 403 : 404;
        return reply.code(code).send({ ok: false, error: msg });
      }
    }
  );

  // =========================================================================
  // Admin Routes (:8443 `/api/admin` + PIN-gated `/api/kid/parent`)
  // =========================================================================

  mountParentWorksheetRoutes(kid, '/api/kid/parent', true);
  mountParentWorksheetRoutes(admin, '/api/admin', false);

  function mountParentWorksheetRoutes(server: FastifyInstance, prefix: string, parentGate: boolean): void {
    const allowParent = (req: FastifyRequest, reply: FastifyReply, allowQueryToken = false): boolean => {
      if (!parentGate) return true;
      return deps.requireParent(req, reply, allowQueryToken);
    };

    const resolveChild = (requested: unknown): string | null => {
      if (typeof requested !== 'string' || !requested.trim()) return deps.sessionChild();
      const trimmed = requested.trim();
      return deps.isChild(trimmed) ? trimmed : null;
    };

    server.get<{ Querystring: { childId?: string; profileId?: string } }>(
      `${prefix}/worksheets`,
      async (req, reply) => {
        if (!allowParent(req, reply)) return;
        const requestedChild = req.query?.childId ?? req.query?.profileId;
        const childId = requestedChild ? resolveChild(requestedChild) : undefined;
        if (requestedChild && !childId) {
          return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
        }
        await worksheetService.promoteQueuedForToday(childId ?? undefined).catch(() => {});
        const details = listWorksheetsAdmin(sqlite, childId ?? undefined);
        const attempts = details
          .map((d) => d.latestAttempt)
          .filter((a): a is NonNullable<typeof a> => Boolean(a));
        return {
          ok: true,
          worksheets: details,
          attempts,
        };
      }
    );

    server.get<{ Querystring: { childId?: string; profileId?: string } }>(
      `${prefix}/worksheets/sparks`,
      async (req, reply) => {
        if (!allowParent(req, reply)) return;
        const childId = resolveChild(req.query?.childId ?? req.query?.profileId);
        if (!childId) {
          return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
        }
        const sparks = worksheetService.getSmartSparks(childId);
        return { ok: true, childId, sparks };
      }
    );

    server.post(`${prefix}/worksheets/generate`, async (req, reply) => {
      if (!allowParent(req, reply)) return;
      const body = bodyOf(req);
      const childId = resolveChild(body.childId ?? body.profileId);
      if (!childId) {
        return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
      }
      const prompt = String(body.prompt ?? '').trim();
      if (!prompt) {
        return reply.code(400).send({ ok: false, error: 'prompt is required' });
      }
      const parsedLength = WorksheetLengthChoiceSchema.safeParse(Number(body.length ?? 10));
      const parsedVisual = WorksheetVisualScaffoldChoiceSchema.safeParse(body.visualModel ?? 'auto');
      const parsed = ParentWorksheetGenerateRequestSchema.safeParse({
        childId,
        prompt,
        sparkId: typeof body.sparkId === 'string' && body.sparkId.trim() ? body.sparkId.trim() : undefined,
        length: parsedLength.success ? parsedLength.data : parseLengthChoice(body.length, prompt),
        visualModel: parsedVisual.success ? parsedVisual.data : parseVisualChoice(body.visualModel, prompt),
        subjectHint:
          typeof body.subjectHint === 'string' && body.subjectHint.trim()
            ? body.subjectHint.trim()
            : typeof body.subject === 'string' && body.subject.trim()
              ? body.subject.trim()
              : undefined,
        rewardCoins: body.rewardCoins !== undefined ? Number(body.rewardCoins) : undefined,
      });
      if (!parsed.success) {
        return reply.code(400).send({ ok: false, error: 'Invalid worksheet generation request' });
      }
      try {
        const detail = await worksheetService.generateWorksheet(parsed.data);
        return { ok: true, detail, ...detail };
      } catch (err) {
        return reply.code(400).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to generate worksheet',
        });
      }
    });

    server.post<{ Params: { id: string } }>(`${prefix}/worksheets/:id/refine`, async (req, reply) => {
      if (!allowParent(req, reply)) return;
      const body = bodyOf(req);
      const quickChipParsed =
        body.quickChip !== undefined
          ? WorksheetRefineQuickChipSchema.safeParse(body.quickChip)
          : undefined;
      if (quickChipParsed && !quickChipParsed.success) {
        return reply.code(400).send({ ok: false, error: 'Invalid quickChip value' });
      }
      const tweakPrompt =
        typeof body.tweakPrompt === 'string' && body.tweakPrompt.trim()
          ? body.tweakPrompt.trim()
          : typeof body.prompt === 'string' && body.prompt.trim()
            ? body.prompt.trim()
            : undefined;
      const check = ParentWorksheetRefineRequestSchema.safeParse({
        worksheetId: req.params.id,
        tweakPrompt,
        quickChip: quickChipParsed?.success ? quickChipParsed.data : undefined,
      });
      if (!check.success) {
        return reply.code(400).send({ ok: false, error: 'Invalid worksheet refine request' });
      }
      try {
        const detail = await worksheetService.refineWorksheet(req.params.id, {
          tweakPrompt: check.data.tweakPrompt,
          quickChip: check.data.quickChip,
        });
        if (!detail) {
          return reply.code(404).send({ ok: false, error: 'Worksheet not found' });
        }
        return { ok: true, detail, ...detail };
      } catch (err) {
        return reply.code(400).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to refine worksheet',
        });
      }
    });

    server.post<{ Params: { id: string } }>(`${prefix}/worksheets/:id/deliver`, async (req, reply) => {
      if (!allowParent(req, reply)) return;
      const body = bodyOf(req);
      const deliveryParsed = WorksheetDeliveryTargetSchema.safeParse(body.delivery);
      if (!deliveryParsed.success) {
        return reply.code(400).send({
          ok: false,
          error: 'delivery must be one of assign_today, queue_tomorrow, print_only, save_library, pin_practice_shelf',
        });
      }
      const requestedChild = body.childId ?? body.profileId;
      const childId = requestedChild ? resolveChild(requestedChild) : undefined;
      if (requestedChild && !childId) {
        return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
      }
      try {
        const detail = await worksheetService.deliverWorksheet(req.params.id, {
          childId: childId ?? undefined,
          delivery: deliveryParsed.data,
          rewardCoins: body.rewardCoins !== undefined ? Number(body.rewardCoins) : undefined,
          scheduledForDate:
            typeof body.scheduledForDate === 'string' && body.scheduledForDate.trim()
              ? body.scheduledForDate.trim()
              : undefined,
        });
        if (!detail) {
          return reply.code(404).send({ ok: false, error: 'Worksheet not found' });
        }
        return { ok: true, detail, ...detail };
      } catch (err) {
        return reply.code(400).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to deliver worksheet',
        });
      }
    });

    server.post<{ Params: { id: string } }>(`${prefix}/worksheets/:id/clone`, async (req, reply) => {
      if (!allowParent(req, reply)) return;
      const body = bodyOf(req);
      const rawTarget = body.targetChildId ?? body.childId ?? body.profileId;
      if (typeof rawTarget !== 'string' || !rawTarget.trim() || !deps.isChild(rawTarget.trim())) {
        return reply.code(404).send({ ok: false, error: 'Unknown target explorer' });
      }
      const targetChildId = rawTarget.trim();
      try {
        const detail = await worksheetService.cloneWorksheet(req.params.id, {
          targetChildId,
          title: typeof body.title === 'string' ? body.title : undefined,
          gradeBand: parseGradeBand(body.gradeBand),
          status: body.status === 'saved_library' ? 'saved_library' : 'draft_confirm',
        });
        if (!detail) {
          return reply.code(404).send({ ok: false, error: 'Source worksheet not found' });
        }
        return { ok: true, detail, ...detail };
      } catch (err) {
        return reply.code(400).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to clone worksheet',
        });
      }
    });

    server.get<{ Params: { id: string } }>(`${prefix}/worksheets/:id`, async (req, reply) => {
      if (!allowParent(req, reply)) return;
      const detail = getWorksheetAdminDetail(sqlite, req.params.id);
      if (!detail) {
        return reply.code(404).send({ ok: false, error: 'Worksheet not found' });
      }
      return { ok: true, detail, ...detail };
    });

    server.post(
      `${prefix}/worksheets/ingest`,
      { bodyLimit: 25 * 1024 * 1024 },
      async (req, reply) => {
        if (!allowParent(req, reply)) return;
        const body = bodyOf(req);
        const childId = resolveChild(body.childId ?? body.profileId);
        if (!childId) {
          return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
        }
        try {
          const uploadedFiles = Array.isArray(body.files)
            ? (body.files as Array<Record<string, unknown>>).filter(
                (f) => f && typeof f.dataBase64 === 'string' && f.dataBase64.length > 0
              )
            : [];
          const firstUploaded = uploadedFiles[0];
          const firstMime =
            typeof body.mimeType === 'string' && body.mimeType
              ? body.mimeType
              : typeof firstUploaded?.mimeType === 'string'
                ? firstUploaded.mimeType
                : undefined;
          const firstFilename =
            typeof body.filename === 'string' && body.filename
              ? body.filename
              : typeof firstUploaded?.filename === 'string'
                ? firstUploaded.filename
                : undefined;
          const isPdfUpload =
            (firstMime ?? '').toLowerCase().includes('pdf') ||
            (firstFilename ?? '').toLowerCase().endsWith('.pdf');

          const pagesBase64 = Array.isArray(body.pagesBase64)
            ? body.pagesBase64.map(String)
            : Array.isArray(body.pages)
              ? body.pages.map(String)
              : !isPdfUpload && uploadedFiles.length > 0
                ? uploadedFiles.map((f) => String(f.dataBase64))
                : undefined;
          const fileBase64 =
            pagesBase64 && pagesBase64.length > 0
              ? undefined
              : typeof body.fileBase64 === 'string'
                ? body.fileBase64
                : typeof body.dataBase64 === 'string'
                  ? body.dataBase64
                  : typeof body.imageBase64 === 'string'
                    ? body.imageBase64
                    : typeof body.pdfBase64 === 'string'
                      ? body.pdfBase64
                      : typeof firstUploaded?.dataBase64 === 'string'
                        ? firstUploaded.dataBase64
                        : undefined;

          const detail = await worksheetService.ingestWorksheet({
            childId,
            title: typeof body.title === 'string' ? body.title : undefined,
            subject: typeof body.subject === 'string' ? body.subject : undefined,
            gradeBand: parseGradeBand(body.gradeBand),
            skillTag: typeof body.skillTag === 'string' ? body.skillTag : undefined,
            rewardCoins: body.rewardCoins !== undefined ? Number(body.rewardCoins) : undefined,
            sourceType:
              body.sourceType === 'pdf_upload' || body.sourceType === 'camera_upload'
                ? body.sourceType
                : isPdfUpload
                  ? 'pdf_upload'
                  : undefined,
            pagesBase64,
            fileBase64,
            mimeType: firstMime,
            filename: firstFilename,
          });
          return { ok: true, detail, ...detail };
        } catch (err) {
          return reply.code(400).send({
            ok: false,
            error: err instanceof Error ? err.message : 'Failed to ingest worksheet',
          });
        }
      }
    );

    server.patch<{ Params: { id: string } }>(`${prefix}/worksheets/:id/fields`, async (req, reply) => {
      if (!allowParent(req, reply)) return;
      const body = bodyOf(req);
      try {
        const detail = await worksheetService.updateWorksheetFields(req.params.id, {
          title: typeof body.title === 'string' ? body.title : undefined,
          subject: typeof body.subject === 'string' ? body.subject : undefined,
          gradeBand: parseGradeBand(body.gradeBand),
          skillTag: typeof body.skillTag === 'string' ? body.skillTag : undefined,
          rewardCoins: body.rewardCoins !== undefined ? Number(body.rewardCoins) : undefined,
          wordBank: Array.isArray(body.wordBank) ? body.wordBank.map(String) : undefined,
          fields: Array.isArray(body.fields) ? (body.fields as never) : undefined,
          answerKey: Array.isArray(body.answerKey) ? (body.answerKey as never) : undefined,
        });
        if (!detail) {
          return reply.code(404).send({ ok: false, error: 'Worksheet not found' });
        }
        return { ok: true, detail, ...detail };
      } catch (err) {
        return reply.code(400).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Invalid worksheet field update',
        });
      }
    });

    server.post<{ Params: { id: string } }>(`${prefix}/worksheets/:id/assign`, async (req, reply) => {
      if (!allowParent(req, reply)) return;
      const body = bodyOf(req);
      if (typeof body.title === 'string' && body.title.trim()) {
        await worksheetService.updateWorksheetFields(req.params.id, {
          title: body.title.trim(),
          rewardCoins: body.rewardCoins !== undefined ? Number(body.rewardCoins) : undefined,
        });
      }
      const detail = await worksheetService.assignWorksheet(req.params.id, {
        rewardCoins: body.rewardCoins !== undefined ? Number(body.rewardCoins) : undefined,
      });
      if (!detail) {
        return reply.code(404).send({ ok: false, error: 'Worksheet not found' });
      }
      return { ok: true, detail, ...detail };
    });

    server.get<{ Params: { id: string } }>(`${prefix}/worksheets/:id/pdf`, async (req, reply) => {
      if (!allowParent(req, reply, true)) return;
      const info = worksheetService.getPdfPath(req.params.id);
      if (!info) {
        return reply.code(404).send({ ok: false, error: 'Worksheet PDF not found' });
      }
      const buf = await fs.readFile(info.pdfPath);
      reply.header('Content-Type', 'application/pdf');
      reply.header('Cache-Control', 'no-cache');
      return reply.send(buf);
    });

    server.get<{ Params: { id: string; pageIndex: string } }>(
      `${prefix}/worksheets/:id/page/:pageIndex.png`,
      async (req, reply) => {
        if (!allowParent(req, reply, true)) return;
        const pageIndex = Math.max(0, Math.floor(Number(req.params.pageIndex) || 0));
        const imgPath = worksheetService.getPagePreviewPath(req.params.id, pageIndex);
        if (!imgPath || !existsSync(imgPath)) {
          return reply.code(404).send({ ok: false, error: 'Worksheet page preview not found' });
        }
        const buf = await fs.readFile(imgPath);
        const isJpg = buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
        reply.header('Content-Type', isJpg ? 'image/jpeg' : 'image/png');
        reply.header('Cache-Control', 'no-cache');
        return reply.send(buf);
      }
    );

    server.get<{ Params: { id: string }; Querystring: { includeKey?: string } }>(
      `${prefix}/worksheets/:id/print-pdf`,
      async (req, reply) => {
        if (!allowParent(req, reply, true)) return;
        const includeKey =
          req.query?.includeKey === '1' || req.query?.includeKey === 'true';
        const compiled = await worksheetService.compilePrintablePdf(req.params.id, includeKey);
        if (!compiled) {
          return reply.code(404).send({ ok: false, error: 'Worksheet not found' });
        }
        reply.header('Content-Type', 'application/pdf');
        reply.header('Cache-Control', 'no-cache');
        reply.header('Content-Disposition', `inline; filename="${compiled.filename}"`);
        return reply.send(Buffer.from(compiled.pdfBytes));
      }
    );

    server.post<{ Params: { id: string } }>(`${prefix}/worksheets/:id/approve`, async (req, reply) => {
      if (!allowParent(req, reply)) return;
      const body = bodyOf(req);
      const rawNote = typeof body.parentNote === 'string'
        ? body.parentNote
        : typeof body.note === 'string'
          ? body.note
          : undefined;
      const res = worksheetService.approveWorksheet(req.params.id, {
        parentNote: rawNote,
        coins: body.coins !== undefined ? Number(body.coins) : undefined,
      });
      if (!res) {
        return reply.code(404).send({ ok: false, error: 'Worksheet not found' });
      }
      return {
        ok: true,
        detail: res.detail,
        ...res.detail,
        coinsAwarded: res.coinsAwarded,
        ...(res.balance !== undefined ? { balance: res.balance } : {}),
      };
    });

    server.post<{ Params: { id: string } }>(
      `${prefix}/worksheets/:id/generate-followup`,
      async (req, reply) => {
        if (!allowParent(req, reply)) return;
        const body = bodyOf(req);
        const mode = resolveFollowUpMode(body.mode);
        try {
          const detail = await worksheetService.generateFollowUpWorksheet(req.params.id, {
            attemptId: typeof body.attemptId === 'string' ? body.attemptId : undefined,
            mode,
            parentNote: typeof body.parentNote === 'string' ? body.parentNote : undefined,
            autoAssign: body.autoAssign === true,
          });
          if (!detail) {
            return reply.code(404).send({ ok: false, error: 'Source worksheet not found' });
          }
          return { ok: true, detail, ...detail };
        } catch (err) {
          return reply.code(400).send({
            ok: false,
            error: err instanceof Error ? err.message : 'Failed to generate follow-up worksheet',
          });
        }
      }
    );

    server.post(`${prefix}/mcp/command`, async (req, reply) => {
      if (!allowParent(req, reply)) return;
      const body = bodyOf(req);
      const childId = resolveChild(body.childId ?? body.profileId);
      if (!childId) {
        return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
      }
      const args = body.args && typeof body.args === 'object' ? (body.args as Record<string, unknown>) : {};
      const toolName = typeof body.toolName === 'string' ? body.toolName.trim() : '';
      const commandText = String(body.commandText ?? body.instruction ?? args.prompt ?? '').trim();

      // 0. v0.9 Education Center Curation Commands -> staged ScheduleMutationDiff via proposeParentCurriculumMutation
      if (
        deps.curriculumMcp &&
        (toolName.startsWith('education.') || (!toolName && isEducationCurationCommand(commandText)))
      ) {
        const res = await proposeParentCurriculumMutation(deps.curriculumMcp, {
          profileId: childId,
          commandText: commandText || undefined,
          toolName: toolName || undefined,
          args,
        });
        if (!res.ok) {
          return reply.code(400).send(res);
        }
        return {
          ok: true,
          proposal: res.proposal,
          summary: res.proposal.summary,
          mcpCalls: res.proposal.mcpCalls,
          ...(res.data ? { data: res.data } : {}),
        };
      }

      // 1. v0.9 Fast-track `worksheet.refine_blueprint`
      if (toolName === 'worksheet.refine_blueprint') {
        const details = listWorksheetsAdmin(sqlite, childId);
        const targetId =
          (typeof args.worksheetId === 'string' && args.worksheetId.trim()) ||
          (typeof body.worksheetId === 'string' && body.worksheetId.trim()) ||
          details[0]?.worksheet.id ||
          '';
        if (!targetId) {
          return reply.code(404).send({ ok: false, error: 'No worksheet found to refine.' });
        }
        const chipCheck = WorksheetRefineQuickChipSchema.safeParse(args.quickChip ?? body.quickChip);
        const tweakPrompt = String(args.tweakPrompt ?? body.tweakPrompt ?? commandText).trim() || undefined;
        try {
          const detail = await worksheetService.refineWorksheet(targetId, {
            tweakPrompt,
            quickChip: chipCheck.success ? chipCheck.data : undefined,
          });
          if (!detail) {
            return reply.code(404).send({ ok: false, error: 'Worksheet not found' });
          }
          return {
            ok: true,
            detail,
            ...detail,
            fastTrackWorksheetDraft: detail,
            mcpCalls: [`worksheet.refine_blueprint(id=${detail.worksheet.id})`],
            summary: `Refined PDF draft: ${detail.worksheet.title}`,
          };
        } catch (err) {
          return reply.code(400).send({
            ok: false,
            error: err instanceof Error ? err.message : 'Failed to refine worksheet',
          });
        }
      }

      // 2. v0.9 Fast-track `worksheet.deliver`
      if (toolName === 'worksheet.deliver') {
        const details = listWorksheetsAdmin(sqlite, childId);
        const targetId =
          (typeof args.worksheetId === 'string' && args.worksheetId.trim()) ||
          (typeof body.worksheetId === 'string' && body.worksheetId.trim()) ||
          details[0]?.worksheet.id ||
          '';
        const deliveryParsed = WorksheetDeliveryTargetSchema.safeParse(
          args.delivery ?? body.delivery ?? 'assign_today'
        );
        if (!targetId) {
          return reply.code(404).send({ ok: false, error: 'No worksheet found to deliver.' });
        }
        if (!deliveryParsed.success) {
          return reply.code(400).send({ ok: false, error: 'Invalid delivery target' });
        }
        const detail = await worksheetService.deliverWorksheet(targetId, {
          childId,
          delivery: deliveryParsed.data,
          rewardCoins: args.rewardCoins !== undefined ? Number(args.rewardCoins) : undefined,
        });
        if (!detail) {
          return reply.code(404).send({ ok: false, error: 'Worksheet not found' });
        }
        return {
          ok: true,
          detail,
          ...detail,
          mcpCalls: [`worksheet.deliver(delivery=${deliveryParsed.data})`],
          summary: `Delivered "${detail.worksheet.title}" (${deliveryParsed.data})`,
        };
      }

      const details = listWorksheetsAdmin(sqlite, childId);
      const requestedWsId = typeof args.worksheetId === 'string' ? args.worksheetId.trim() : '';
      const source =
        (requestedWsId ? details.find((d) => d.worksheet.id === requestedWsId) : undefined) ??
        details.find((d) => d.worksheet.status === 'submitted' || d.worksheet.status === 'approved') ??
        details[0];

      // 3. v0.9 Fast-track `worksheet.generate_from_prompt` (explicit tool OR natural-language prompt generation)
      const shouldGenerateFromPrompt =
        toolName === 'worksheet.generate_from_prompt' ||
        (toolName !== 'worksheet.generate_followup' &&
          commandText.length > 0 &&
          (!source || !isFollowUpCommandText(commandText)));

      if (shouldGenerateFromPrompt) {
        const prompt = String(args.prompt ?? body.prompt ?? commandText).trim();
        if (!prompt) {
          return reply.code(400).send({ ok: false, error: 'Provide a prompt to generate a worksheet.' });
        }
        try {
          const length = parseLengthChoice(args.length ?? body.length, prompt);
          const visualModel = parseVisualChoice(args.visualModel ?? body.visualModel, prompt);
          const detail = await worksheetService.generateWorksheet({
            childId,
            prompt,
            sparkId: typeof args.sparkId === 'string' ? args.sparkId : undefined,
            length,
            visualModel,
            subjectHint:
              typeof args.subjectHint === 'string'
                ? args.subjectHint
                : typeof body.subjectHint === 'string'
                  ? body.subjectHint
                  : undefined,
            rewardCoins:
              args.rewardCoins !== undefined
                ? Number(args.rewardCoins)
                : body.rewardCoins !== undefined
                  ? Number(body.rewardCoins)
                  : undefined,
          });
          return {
            ok: true,
            detail,
            ...detail,
            fastTrackWorksheetDraft: detail,
            mcpCalls: [`worksheet.generate_from_prompt(length=${length}, visual=${visualModel})`],
            summary: `Generated fillable PDF: ${detail.worksheet.title}`,
          };
        } catch (err) {
          return reply.code(400).send({
            ok: false,
            error: err instanceof Error ? err.message : 'Failed to generate worksheet from prompt',
          });
        }
      }

      // 4. Existing adaptive follow-up generation path
      const mode = resolveFollowUpMode(args.mode ?? body.mode, commandText);
      const parentNote =
        typeof args.parentNote === 'string' && args.parentNote.trim()
          ? args.parentNote.trim()
          : commandText || undefined;
      if (!source) {
        return reply.code(404).send({
          ok: false,
          error: 'No worksheet found for this explorer yet. Snap or upload a worksheet first.',
        });
      }
      try {
        const detail = await worksheetService.generateFollowUpWorksheet(source.worksheet.id, {
          attemptId: source.latestAttempt?.attemptId,
          mode,
          parentNote,
        });
        if (!detail) {
          return reply.code(404).send({ ok: false, error: 'Could not generate follow-up worksheet' });
        }
        return {
          ok: true,
          detail,
          ...detail,
          fastTrackWorksheetDraft: detail,
          mcpCalls: [`worksheet.generate_followup(mode=${mode})`],
          summary: `Generated ${followUpModeDisplayLabel(mode)} PDF: ${detail.worksheet.title}`,
        };
      } catch (err) {
        return reply.code(400).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to execute worksheet command',
        });
      }
    });

    server.delete<{ Params: { id: string } }>(`${prefix}/worksheets/:id`, async (req, reply) => {
      if (!allowParent(req, reply)) return;
      const deleted = await worksheetService.deleteWorksheet(req.params.id);
      if (!deleted) {
        return reply.code(404).send({ ok: false, error: 'Worksheet not found' });
      }
      return { ok: true, deletedId: req.params.id };
    });
  }
}
