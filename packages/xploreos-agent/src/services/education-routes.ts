/**
 * XploreOS v0.9 — Education Center REST Routes
 *
 * - Kid Loopback (:4000): STRICTLY ZERO answer keys!
 *   - GET  /api/kid/education-center
 *   - POST /api/kid/education-center/practice
 * - Parent Control Plane (:8443 /api/admin AND PIN-gated :4000 /api/kid/parent):
 *   - GET  ${prefix}/education-center
 *   - GET  ${prefix}/education-center/:childId
 *   - PUT  ${prefix}/education-center/:childId/grades
 *   - PUT  ${prefix}/education-center/:childId/subjects/:gradeBand/:subject
 *   - POST ${prefix}/education-center/:childId/preview-sample
 *   - POST ${prefix}/education-center/:childId/seed-starter
 *   - POST ${prefix}/education-center/:childId/practice-ledger/:worksheetId/save-to-shelf
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  EducationGradeBandSchema,
  EducationSubjectSlugSchema,
  KidPracticeRequestSchema,
  normalizeEducationSubjectSlug,
  type CompassQuickRuleId,
  type EducationGradeBand,
  type EducationSubjectSlug,
  type ShellWsEvent,
  type WorksheetAdminDetail,
} from '@xploreos/shared';
import type { SqlDb } from './screen-time.js';
import type { WorksheetStoreService } from './worksheet-store.js';
import type { ActivityTrackerService } from './activity-tracker.js';
import {
  ensureChildEducationSeeded,
  getAdminEducationCenterState,
  getKidEducationCenterSnapshot,
  getKidPracticeQuotaStatus,
  getStarterOerBlueprintByCode,
  getSubjectCuration,
  listStarterOerCatalog,
  normalizeGradeBand,
  saveKidPracticeToShelf,
  updateChildGrades,
  updateSubjectCuration,
} from './education-catalog.js';
import {
  buildDeterministicPracticeBlueprint,
  generateSampleProblemPreview,
  sanitizeKidFunTwist,
} from './compass-directive-resolver.js';

export interface EducationRouteDeps {
  kid: FastifyInstance;
  admin: FastifyInstance;
  sqlite: SqlDb;
  worksheetService: WorksheetStoreService;
  sessionChild: () => string;
  isChild: (id: string) => boolean;
  requireParent: (req: FastifyRequest, reply: FastifyReply, allowQueryToken?: boolean) => boolean;
  broadcastShellEvent: (event: ShellWsEvent) => void;
  getChildDisplayName?: (childId: string) => string | undefined;
  isAiLive?: () => boolean;
  recordCompassAuditEntry?: (profileId: string, text: string) => void;
  activityTracker?: ActivityTrackerService;
}

function bodyOf(req: FastifyRequest): Record<string, unknown> {
  return req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
}

function interactiveLaunchTargetFor(subject: EducationSubjectSlug): string {
  switch (subject) {
    case 'math':
      return 'wrap-ups-drill';
    case 'reading_ela':
      return 'phonogram-chunk-studio';
    case 'writing':
      return 'story-writer';
    case 'science':
      return 'maker-quest-snap';
    case 'history_geo':
      return 'scrunchmap-caller';
    case 'logic_coding':
      return 'luk-logic-deck';
  }
}

export function registerEducationRoutes(deps: EducationRouteDeps): void {
  const { kid, admin, sqlite, worksheetService } = deps;

  // =========================================================================
  // Kid Loopback (:4000) — STRICTLY ZERO answer keys!
  // =========================================================================

  kid.get('/api/kid/education-center', async () => {
    const childId = deps.sessionChild();
    const snapshot = getKidEducationCenterSnapshot(sqlite, childId, {
      aiLive: deps.isAiLive?.() ?? false,
    });
    return { ok: true, snapshot, ...snapshot };
  });

  kid.post('/api/kid/education-center/practice', async (req, reply) => {
    const childId = deps.sessionChild();
    ensureChildEducationSeeded(sqlite, childId);
    const body = bodyOf(req);

    const parsed = KidPracticeRequestSchema.safeParse({
      childId,
      gradeBand: normalizeGradeBand(body.gradeBand ?? '1'),
      subject: normalizeEducationSubjectSlug(body.subject ?? 'math'),
      skillSlug:
        typeof body.skillSlug === 'string' && body.skillSlug.trim()
          ? body.skillSlug.trim()
          : typeof body.skillTag === 'string' && body.skillTag.trim()
            ? body.skillTag.trim()
            : 'tricky_misses',
      funTwist:
        typeof body.funTwist === 'string'
          ? body.funTwist
          : typeof body.themeTwist === 'string'
            ? body.themeTwist
            : undefined,
      itemCount: Number(body.itemCount ?? body.count) === 10 ? 10 : 5,
      format: body.format === 'interactive_drill' ? 'interactive_drill' : 'fillable_pdf',
    });

    if (!parsed.success) {
      return reply.code(400).send({ ok: false, error: 'Invalid practice request' });
    }

    const { gradeBand, subject, skillSlug, itemCount, format } = parsed.data;
    const cleanFunTwist = sanitizeKidFunTwist(parsed.data.funTwist);

    // Strictly validate grade enabled AND subject enabled && allowKidPractice in SQLite
    const gradeRow = sqlite
      .prepare('SELECT enabled FROM child_education_grades WHERE child_id = ? AND grade_band = ?')
      .get(childId, gradeBand) as { enabled?: number } | undefined;
    const curation = getSubjectCuration(sqlite, childId, gradeBand, subject);

    if (!gradeRow?.enabled || !curation.enabled || !curation.allowKidPractice) {
      return reply.code(403).send({
        ok: false,
        error: `Self-practice for Grade ${gradeBand} ${subject} is currently locked by parent curation.`,
      });
    }

    const interactiveLaunchTarget = interactiveLaunchTargetFor(subject);
    const practiceQuota = getKidPracticeQuotaStatus(sqlite, childId);

    if (format === 'interactive_drill') {
      const auditTag = `[mcp: edu.generate_practice -> G${gradeBand}/${subject} · ${skillSlug}]`;
      try {
        deps.recordCompassAuditEntry?.(
          childId,
          `${auditTag} Launched interactive drill (${interactiveLaunchTarget}).`
        );
      } catch {
        // Non-fatal
      }
      try {
        deps.activityTracker?.recordEvent({
          childId,
          category: 'practice',
          action: 'practice_drill_started',
          title: `Started ${subject} Drill`,
          detail: `Grade ${gradeBand} · ${skillSlug} (${interactiveLaunchTarget})`,
          appSlug: interactiveLaunchTarget,
          metadata: { gradeBand, subject, skillSlug, format },
        });
      } catch {
        // Non-fatal
      }
      return {
        ok: true,
        worksheet: null,
        interactiveLaunchTarget,
        practiceQuota,
        mode: 'offline_deterministic' as const,
        appliedCompassRulesSummary: curation.quickRules,
      };
    }

    const { blueprint, envelope } = buildDeterministicPracticeBlueprint(sqlite, {
      childId,
      gradeBand,
      subject,
      skillSlug,
      funTwist: cleanFunTwist,
      itemCount,
      childName: deps.getChildDisplayName?.(childId),
    });

    const worksheet = await worksheetService.createKidPracticeWorksheet({
      childId,
      blueprint,
      extractionEngine: 'blueprint',
      childName: deps.getChildDisplayName?.(childId),
      appliedCompassRulesSummary: envelope.layer1ParentAuthority.appliedRulesSummary,
    });

    const auditTag = `[mcp: edu.generate_practice -> G${gradeBand}/${subject} · ${skillSlug}]`;
    try {
      deps.recordCompassAuditEntry?.(
        childId,
        `${auditTag} Compiled ${itemCount}-question practice PDF "${worksheet.title}" (${worksheet.deskRelativePath}).`
      );
    } catch {
      // Non-fatal
    }
    try {
      deps.activityTracker?.recordEvent({
        childId,
        category: 'practice',
        action: 'practice_generated',
        title: `Practice Sheet: ${worksheet.title}`,
        detail: `Grade ${gradeBand} · ${subject} · ${itemCount} items`,
        appSlug: 'education-center',
        metadata: { gradeBand, subject, skillSlug, itemCount, worksheetId: worksheet.id },
      });
    } catch {
      // Non-fatal
    }

    deps.broadcastShellEvent({
      type: 'EDUCATION_CENTER_UPDATED',
      profileId: childId,
      gradeBand,
      subject,
    });

    return {
      ok: true,
      worksheet,
      interactiveLaunchTarget,
      practiceQuota: getKidPracticeQuotaStatus(sqlite, childId),
      mode: 'offline_deterministic' as const,
      appliedCompassRulesSummary: envelope.layer1ParentAuthority.appliedRulesSummary,
    };
  });

  // =========================================================================
  // Parent Control Plane Routes (:8443 `/api/admin` & PIN-gated `/api/kid/parent`)
  // =========================================================================

  mountParentEducationRoutes(kid, '/api/kid/parent', true);
  mountParentEducationRoutes(admin, '/api/admin', false);

  function mountParentEducationRoutes(
    server: FastifyInstance,
    prefix: string,
    parentGate: boolean
  ): void {
    const allowParent = (req: FastifyRequest, reply: FastifyReply): boolean => {
      if (!parentGate) return true;
      return deps.requireParent(req, reply);
    };

    const resolveChild = (requested: unknown): string | null => {
      if (typeof requested !== 'string' || !requested.trim()) return deps.sessionChild();
      const trimmed = requested.trim();
      return deps.isChild(trimmed) ? trimmed : null;
    };

    server.get<{ Querystring: { childId?: string; profileId?: string } }>(
      `${prefix}/education-center`,
      async (req, reply) => {
        if (!allowParent(req, reply)) return;
        const childId = resolveChild(req.query?.childId ?? req.query?.profileId);
        if (!childId) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
        const state = getAdminEducationCenterState(sqlite, childId);
        return { ok: true, state, ...state };
      }
    );

    server.get<{ Params: { childId: string } }>(
      `${prefix}/education-center/:childId`,
      async (req, reply) => {
        if (!allowParent(req, reply)) return;
        const childId = resolveChild(req.params.childId);
        if (!childId) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
        const state = getAdminEducationCenterState(sqlite, childId);
        return { ok: true, state, ...state };
      }
    );

    server.put<{ Params: { childId: string } }>(
      `${prefix}/education-center/:childId/grades`,
      async (req, reply) => {
        if (!allowParent(req, reply)) return;
        const childId = resolveChild(req.params.childId);
        if (!childId) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
        const body = bodyOf(req);
        try {
          const state = updateChildGrades(sqlite, childId, {
            grades: Array.isArray(body.grades) ? (body.grades as never) : undefined,
            enabledGrades: Array.isArray(body.enabledGrades)
              ? (body.enabledGrades as EducationGradeBand[])
              : undefined,
            primaryGrade:
              typeof body.primaryGrade === 'string'
                ? normalizeGradeBand(body.primaryGrade)
                : undefined,
            globalCompassNotes:
              typeof body.globalCompassNotes === 'string' ? body.globalCompassNotes : undefined,
            dailyBonusMaxCount:
              body.dailyBonusMaxCount !== undefined ? Number(body.dailyBonusMaxCount) : undefined,
            bonusCoinsPerSheet:
              body.bonusCoinsPerSheet !== undefined ? Number(body.bonusCoinsPerSheet) : undefined,
            minAccuracyPct:
              body.minAccuracyPct !== undefined ? Number(body.minAccuracyPct) : undefined,
          });
          deps.broadcastShellEvent({
            type: 'EDUCATION_CENTER_UPDATED',
            profileId: childId,
          });
          return { ok: true, state, ...state };
        } catch (err) {
          return reply.code(400).send({
            ok: false,
            error: err instanceof Error ? err.message : 'Failed to update child grades',
          });
        }
      }
    );

    server.put<{ Params: { childId: string; gradeBand: string; subject: string } }>(
      `${prefix}/education-center/:childId/subjects/:gradeBand/:subject`,
      async (req, reply) => {
        if (!allowParent(req, reply)) return;
        const childId = resolveChild(req.params.childId);
        if (!childId) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });

        const gradeParsed = EducationGradeBandSchema.safeParse(normalizeGradeBand(req.params.gradeBand));
        const subjParsed = EducationSubjectSlugSchema.safeParse(
          normalizeEducationSubjectSlug(req.params.subject)
        );
        if (!gradeParsed.success || !subjParsed.success) {
          return reply.code(400).send({ ok: false, error: 'Invalid gradeBand or subject' });
        }

        const body = bodyOf(req);
        try {
          const curation = updateSubjectCuration(
            sqlite,
            childId,
            gradeParsed.data,
            subjParsed.data,
            {
              enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
              allowKidPractice:
                typeof body.allowKidPractice === 'boolean' ? body.allowKidPractice : undefined,
              quickRules: Array.isArray(body.quickRules)
                ? (body.quickRules as CompassQuickRuleId[])
                : undefined,
              compassInstructions:
                typeof body.compassInstructions === 'string' ? body.compassInstructions : undefined,
              allowedSkillChips: Array.isArray(body.allowedSkillChips)
                ? (body.allowedSkillChips as never)
                : undefined,
              rigorTier:
                body.rigorTier === 'core' || body.rigorTier === 'honors'
                  ? body.rigorTier
                  : undefined,
              oerSpineId: typeof body.oerSpineId === 'string' ? body.oerSpineId : undefined,
            }
          );
          const state = getAdminEducationCenterState(sqlite, childId);
          deps.broadcastShellEvent({
            type: 'EDUCATION_CENTER_UPDATED',
            profileId: childId,
            gradeBand: gradeParsed.data,
            subject: subjParsed.data,
          });
          return { ok: true, curation, state };
        } catch (err) {
          return reply.code(400).send({
            ok: false,
            error: err instanceof Error ? err.message : 'Failed to update subject curation',
          });
        }
      }
    );

    server.post<{ Params: { childId: string } }>(
      `${prefix}/education-center/:childId/preview-sample`,
      async (req, reply) => {
        if (!allowParent(req, reply)) return;
        const childId = resolveChild(req.params.childId);
        if (!childId) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
        const body = bodyOf(req);
        const gradeBand = normalizeGradeBand(body.gradeBand ?? '1');
        const subject = normalizeEducationSubjectSlug(body.subject ?? 'math');
        const preview = generateSampleProblemPreview(sqlite, childId, {
          gradeBand,
          subject,
          quickRules: Array.isArray(body.quickRules)
            ? (body.quickRules as CompassQuickRuleId[])
            : undefined,
          compassInstructions:
            typeof body.compassInstructions === 'string' ? body.compassInstructions : undefined,
          rigorTier:
            body.rigorTier === 'core' || body.rigorTier === 'honors' ? body.rigorTier : undefined,
          skillSlug: typeof body.skillSlug === 'string' ? body.skillSlug : undefined,
        });
        return { ok: true, preview, ...preview };
      }
    );

    server.post<{ Params: { childId: string } }>(
      `${prefix}/education-center/:childId/seed-starter`,
      async (req, reply) => {
        if (!allowParent(req, reply)) return;
        const childId = resolveChild(req.params.childId);
        if (!childId) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
        const body = bodyOf(req);

        const delivery =
          body.delivery === 'assign_today' ||
          body.delivery === 'pin_practice_shelf' ||
          body.delivery === 'save_library'
            ? body.delivery
            : 'pin_practice_shelf';

        const codeOrId =
          typeof body.blueprintCode === 'string' && body.blueprintCode.trim()
            ? body.blueprintCode.trim()
            : typeof body.code === 'string' && body.code.trim()
              ? body.code.trim()
              : typeof body.blueprintId === 'string' && body.blueprintId.trim()
                ? body.blueprintId.trim()
                : null;

        const targetCodes: string[] = [];
        if (codeOrId) {
          targetCodes.push(codeOrId);
        } else {
          const gradeBand = body.gradeBand ? normalizeGradeBand(body.gradeBand) : undefined;
          const subject = body.subject ? normalizeEducationSubjectSlug(body.subject) : undefined;
          const list = listStarterOerCatalog(sqlite, { gradeBand, subject });
          for (const item of list) targetCodes.push(item.code);
        }

        const seededDetails: WorksheetAdminDetail[] = [];
        const childName = deps.getChildDisplayName?.(childId);

        for (const code of targetCodes) {
          const hit = getStarterOerBlueprintByCode(sqlite, code);
          if (!hit) continue;
          const created = await worksheetService.createFromBlueprint({
            childId,
            blueprint: hit.blueprint,
            extractionEngine: 'blueprint',
            childName,
            origin: delivery === 'pin_practice_shelf' ? 'subject_shelf' : 'starter_oer',
            oerAttribution: hit.summary.oerAttribution,
          });
          const delivered =
            (await worksheetService.deliverWorksheet(created.worksheet.id, {
              childId,
              delivery,
            })) ?? created;
          seededDetails.push(delivered);
        }

        if (seededDetails.length === 0) {
          return reply.code(404).send({ ok: false, error: 'No matching starter OER blueprint found' });
        }

        deps.broadcastShellEvent({
          type: 'EDUCATION_CENTER_UPDATED',
          profileId: childId,
        });

        return {
          ok: true,
          seededCount: seededDetails.length,
          detail: seededDetails[0],
          worksheets: seededDetails,
        };
      }
    );

    server.post<{ Params: { childId: string; worksheetId: string } }>(
      `${prefix}/education-center/:childId/practice-ledger/:worksheetId/save-to-shelf`,
      async (req, reply) => {
        if (!allowParent(req, reply)) return;
        const childId = resolveChild(req.params.childId);
        if (!childId) return reply.code(404).send({ ok: false, error: 'Unknown explorer' });
        const res = saveKidPracticeToShelf(sqlite, childId, req.params.worksheetId);
        if (!res.ok) {
          return reply.code(404).send({ ok: false, error: res.error ?? 'Worksheet not found' });
        }
        deps.broadcastShellEvent({
          type: 'EDUCATION_CENTER_UPDATED',
          profileId: childId,
        });
        const state = getAdminEducationCenterState(sqlite, childId);
        return { ok: true, worksheetId: req.params.worksheetId, state };
      }
    );
  }
}
