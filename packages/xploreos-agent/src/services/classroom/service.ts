import crypto from 'node:crypto';
import type {
  AdminClassroomOverview,
  InteractiveBoardSpec,
  KidClassroomState,
  LessonCatalogItem,
  LessonSessionView,
  LessonTurn,
  ShellWsEvent,
  TeacherWhisperNote,
  WorksheetDocument,
} from '@xploreos/shared';
import type { SqlDb } from '../screen-time.js';
import type { GrokVoiceTtsService } from '../grok-voice-tts.js';
import type { WorksheetStoreService } from '../worksheet-store.js';
import {
  buildDeterministicPracticeBlueprint,
  resolveCompassDirectiveEnvelope,
  sanitizeKidFunTwist,
} from '../compass-directive-resolver.js';
import { submitWork } from '../homeschool.js';
import { CLASSROOM_LESSON_CATALOG, findLessonTemplate } from './lessons.js';
import {
  buildHomeroomBrief,
  computeUpdatedMastery,
  evaluateClassroomStep,
  type BoardInteractionInput,
} from './evaluator.js';
import {
  ensureClassroomSchema,
  hydrateSessionRow,
  queryRecentBriefs,
  querySkillMastery,
  queryWhispers,
  safeJsonParse,
  upsertSkillMastery,
  type SessionRow,
} from './schema.js';

export { ensureClassroomSchema } from './schema.js';

export interface ClassroomServiceDeps {
  sqlite: SqlDb;
  voiceService: GrokVoiceTtsService;
  broadcastShellEvent: (event: ShellWsEvent) => void;
  worksheetService?: WorksheetStoreService;
  getChildName?: (profileId: string) => string;
  getTeacherAlias?: () => string;
  isLiveAiAvailable?: () => boolean;
  enhanceTeacherReply?: (input: {
    profileId: string;
    lessonTitle: string;
    phase: string;
    baseReply: string;
    childUtterance?: string;
    parentWhisper?: string | null;
    appliedRules: string[];
  }) => Promise<string | null>;
}

export class ClassroomService {
  private readonly sqlite: SqlDb;

  constructor(private readonly deps: ClassroomServiceDeps) {
    this.sqlite = deps.sqlite;
    ensureClassroomSchema(this.sqlite);
  }

  private childName(profileId: string): string {
    return this.deps.getChildName?.(profileId)?.trim() || 'Explorer';
  }

  private teacherAlias(): string {
    return this.deps.getTeacherAlias?.()?.trim() || 'Compass';
  }

  private getSessionRow(profileId: string, sessionId?: string): SessionRow | null {
    if (sessionId) {
      const hit = this.sqlite
        .prepare('SELECT * FROM classroom_sessions WHERE id = ? AND profile_id = ?')
        .get(sessionId, profileId) as SessionRow | undefined;
      return hit ?? null;
    }
    const active = this.sqlite
      .prepare(`SELECT * FROM classroom_sessions WHERE profile_id = ? AND status = 'active' ORDER BY updated_at DESC LIMIT 1`)
      .get(profileId) as SessionRow | undefined;
    return active ?? null;
  }

  private recordTurn(
    sessionId: string,
    role: LessonTurn['role'],
    phase: string,
    text: string,
    socraticRung?: number,
    correct?: boolean | null
  ): void {
    this.sqlite
      .prepare(
        `INSERT INTO classroom_turns (id, session_id, role, phase, text, socratic_rung, correct, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        `turn-${crypto.randomUUID().slice(0, 10)}`,
        sessionId,
        role,
        phase,
        text.slice(0, 1200),
        socraticRung ?? null,
        correct === undefined || correct === null ? null : correct ? 1 : 0,
        new Date().toISOString()
      );
  }

  buildHomeroomCatalog(profileId: string): LessonCatalogItem[] {
    const masteryBySkill = new Map(querySkillMastery(this.sqlite, profileId).map((m) => [m.skillSlug, m]));
    const scheduled = this.sqlite
      .prepare('SELECT template_id, fun_twist FROM classroom_scheduled WHERE profile_id = ? ORDER BY created_at DESC')
      .all(profileId) as Array<{ template_id: string; fun_twist: string }>;
    const scheduledMap = new Map(scheduled.map((s) => [s.template_id, s.fun_twist]));
    const nowMs = Date.now();

    return CLASSROOM_LESSON_CATALOG.map((tpl) => {
      const m = masteryBySkill.get(tpl.skillSlug);
      const reviewRecommended = Boolean(m && (m.masteryScore < 75 || Date.parse(m.nextReviewAt) <= nowMs));
      return {
        templateId: tpl.templateId,
        title: tpl.title,
        subtitle: tpl.subtitle,
        gradeBand: tpl.gradeBand,
        subject: tpl.subject,
        skillSlug: tpl.skillSlug,
        durationMinutes: tpl.durationMinutes,
        boardKind: tpl.boardKind,
        companionAppSlug: tpl.companionAppSlug,
        eyesOffScreen: tpl.eyesOffScreen,
        scheduledByParent: scheduledMap.has(tpl.templateId),
        reviewRecommended,
        ...(m ? { masteryScore: m.masteryScore } : {}),
        ...(scheduledMap.get(tpl.templateId) ? { funTwist: scheduledMap.get(tpl.templateId) } : {}),
      };
    }).sort(
      (a, b) =>
        Number(b.scheduledByParent) - Number(a.scheduledByParent) ||
        Number(b.reviewRecommended) - Number(a.reviewRecommended)
    );
  }

  getKidState(profileId: string): KidClassroomState {
    const activeRow = this.getSessionRow(profileId);
    return {
      profileId,
      childName: this.childName(profileId),
      teacherAlias: this.teacherAlias(),
      aiLive: Boolean(this.deps.isLiveAiAvailable?.()),
      voice: this.deps.voiceService.getPublicConfig(),
      activeSession: activeRow ? hydrateSessionRow(this.sqlite, activeRow) : null,
      homeroomLessons: this.buildHomeroomCatalog(profileId),
      masterySummary: querySkillMastery(this.sqlite, profileId),
      recentBriefs: queryRecentBriefs(this.sqlite, profileId),
    };
  }

  getAdminOverview(profileId: string): AdminClassroomOverview {
    const activeRow = this.getSessionRow(profileId);
    return {
      profileId,
      voice: this.deps.voiceService.getPublicConfig(),
      activeSession: activeRow ? hydrateSessionRow(this.sqlite, activeRow) : null,
      scheduledLessons: this.buildHomeroomCatalog(profileId),
      masteryGradebook: querySkillMastery(this.sqlite, profileId),
      recentBriefs: queryRecentBriefs(this.sqlite, profileId),
      activeWhispers: queryWhispers(this.sqlite, profileId, activeRow?.id ?? null),
    };
  }

  startClass(profileId: string, opts: { templateId?: string; funTwist?: string } = {}): LessonSessionView {
    const tpl = findLessonTemplate(opts.templateId);
    const funTwist = sanitizeKidFunTwist(opts.funTwist);
    const envelope = resolveCompassDirectiveEnvelope(this.sqlite, {
      childId: profileId,
      gradeBand: tpl.gradeBand,
      subject: tpl.subject,
      plane: 'kid_tutor',
      skillSlug: tpl.skillSlug,
      funTwist,
    });
    const nowIso = new Date().toISOString();
    const id = `cls-${crypto.randomUUID().slice(0, 10)}`;
    const firstStep = tpl.steps[0];

    this.sqlite
      .prepare(`UPDATE classroom_sessions SET status = 'paused', updated_at = ? WHERE profile_id = ? AND status = 'active'`)
      .run(nowIso, profileId);

    this.sqlite
      .prepare(
        `INSERT INTO classroom_sessions
          (id, profile_id, template_id, title, subject, grade_band, skill_slug, fun_twist, phase, step_index, status,
           board_json, hints_current_step, hints_used, correct_checks, total_checks, misconceptions_json, applied_rules_json,
           linked_worksheet_id, brief_json, started_at, updated_at, completed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'active', ?, 0, 0, 0, 0, '[]', ?, NULL, NULL, ?, ?, NULL)`
      )
      .run(
        id,
        profileId,
        tpl.templateId,
        tpl.title,
        tpl.subject,
        tpl.gradeBand,
        tpl.skillSlug,
        funTwist,
        firstStep.phase,
        JSON.stringify(firstStep.board),
        JSON.stringify(envelope.layer1ParentAuthority.appliedRulesSummary),
        nowIso,
        nowIso
      );

    const twistLine = funTwist ? ` Today's theme twist: ${funTwist}!` : '';
    this.recordTurn(id, 'teacher', firstStep.phase, `${firstStep.spokenScript}${twistLine}`, 1, null);
    this.deps.broadcastShellEvent({ type: 'CLASSROOM_UPDATED', profileId, sessionId: id, phase: firstStep.phase });
    return hydrateSessionRow(this.sqlite, this.getSessionRow(profileId, id)!);
  }

  async respondToStep(
    profileId: string,
    input: BoardInteractionInput & { sessionId?: string }
  ): Promise<{
    session: LessonSessionView;
    correct: boolean;
    advanced: boolean;
    teacherReply: string;
    socraticRung: 1 | 2 | 3;
  }> {
    const row = this.getSessionRow(profileId, input.sessionId);
    if (!row || row.status !== 'active') throw new Error('No active classroom session');
    const tpl = findLessonTemplate(row.template_id);
    const step = tpl.steps[Math.min(row.step_index, tpl.steps.length - 1)];
    const currentBoard = safeJsonParse<InteractiveBoardSpec>(row.board_json, step.board);
    const latestWhisper = queryWhispers(this.sqlite, profileId, row.id)[0]?.instruction ?? null;

    if (input.answerText?.trim()) {
      this.recordTurn(row.id, 'child', step.phase, input.answerText.trim());
    } else if (input.requestNudge) {
      this.recordTurn(row.id, 'child', step.phase, 'I raised my hand for a nudge.');
    }

    const evalRes = evaluateClassroomStep({
      step,
      currentBoard,
      input,
      priorHints: row.hints_current_step,
      childName: this.childName(profileId),
      funTwist: row.fun_twist,
      whisperInstruction: latestWhisper,
    });

    let teacherReply = evalRes.teacherReply;
    if (this.deps.isLiveAiAvailable?.() && this.deps.enhanceTeacherReply) {
      const enhanced = await this.deps
        .enhanceTeacherReply({
          profileId,
          lessonTitle: row.title,
          phase: step.phase,
          baseReply: teacherReply,
          childUtterance: input.answerText,
          parentWhisper: latestWhisper,
          appliedRules: safeJsonParse<string[]>(row.applied_rules_json, []),
        })
        .catch(() => null);
      if (enhanced && enhanced.trim().length >= 12 && !/https?:\/\/|www\.|the answer is/i.test(enhanced)) {
        teacherReply = enhanced.trim().slice(0, 320);
      }
    }

    const misconceptions = safeJsonParse<string[]>(row.misconceptions_json, []);
    if (evalRes.misconceptionTag) misconceptions.push(evalRes.misconceptionTag);

    const nowIso = new Date().toISOString();
    const nextTotal = input.requestNudge ? row.total_checks : row.total_checks + 1;
    const nextCorrect = evalRes.correct ? row.correct_checks + 1 : row.correct_checks;
    const nextHintsUsed = evalRes.correct ? row.hints_used : row.hints_used + 1;
    let nextStepIdx = row.step_index;
    let nextPhase = row.phase;
    let nextBoard = evalRes.updatedBoard;
    let nextHintsStep = evalRes.correct ? 0 : row.hints_current_step + 1;
    let nextStatus = row.status;
    let completedAt = row.completed_at;
    let briefJson = row.brief_json;

    if (evalRes.shouldAdvance && row.step_index + 1 < tpl.steps.length) {
      nextStepIdx = row.step_index + 1;
      const upcoming = tpl.steps[nextStepIdx];
      nextPhase = upcoming.phase;
      nextBoard = upcoming.board;
      nextHintsStep = 0;
      this.recordTurn(row.id, 'teacher', step.phase, teacherReply, 1, true);
      this.recordTurn(row.id, 'teacher', upcoming.phase, upcoming.spokenScript, 1, null);
    } else if (evalRes.shouldAdvance && row.step_index + 1 >= tpl.steps.length) {
      nextPhase = 'dismissed';
      nextStatus = 'completed';
      completedAt = nowIso;
      const durationMin = Math.max(1, Math.round((Date.now() - Date.parse(row.started_at)) / 60_000));
      briefJson = JSON.stringify(
        buildHomeroomBrief({
          sessionId: row.id,
          profileId,
          template: tpl,
          durationMinutes: durationMin,
          correctChecks: nextCorrect,
          totalChecks: nextTotal,
          hintsUsed: nextHintsUsed,
          misconceptionTags: misconceptions,
          exitTicketResponse: input.answerText?.trim(),
          linkedWorksheetId: row.linked_worksheet_id,
          completedAt: nowIso,
        })
      );
      this.recordTurn(row.id, 'teacher', 'dismissed', `${teacherReply} Class dismissed — amazing focus today!`, 1, true);
      const prior = querySkillMastery(this.sqlite, profileId).find((m) => m.skillSlug === tpl.skillSlug) ?? null;
      upsertSkillMastery(
        this.sqlite,
        computeUpdatedMastery(prior, {
          profileId,
          template: tpl,
          correctChecks: nextCorrect,
          totalChecks: nextTotal,
          hintsUsed: nextHintsUsed,
          misconceptionTags: misconceptions,
          nowMs: Date.now(),
        })
      );
      try {
        submitWork(this.sqlite, profileId, {
          tool: 'compass-classroom',
          title: `Class: ${tpl.title}`,
          subject: tpl.subject === 'reading_ela' ? 'reading' : tpl.subject === 'history_geo' ? 'history' : tpl.subject,
          bodyText: input.answerText?.trim() || `Completed ${tpl.title} (${nextCorrect}/${Math.max(1, nextTotal)} checks).`,
        });
        this.deps.broadcastShellEvent({ type: 'CHECKLIST_UPDATED', profileId });
      } catch {
        // Optional in lightweight isolated unit tests
      }
    } else {
      this.recordTurn(row.id, 'teacher', step.phase, teacherReply, evalRes.socraticRung, false);
    }

    this.sqlite
      .prepare(
        `UPDATE classroom_sessions
         SET phase = ?, step_index = ?, status = ?, board_json = ?, hints_current_step = ?, hints_used = ?,
             correct_checks = ?, total_checks = ?, misconceptions_json = ?, brief_json = ?, updated_at = ?, completed_at = ?
         WHERE id = ?`
      )
      .run(
        nextPhase,
        nextStepIdx,
        nextStatus,
        JSON.stringify(nextBoard),
        nextHintsStep,
        nextHintsUsed,
        nextCorrect,
        nextTotal,
        JSON.stringify(misconceptions.slice(-12)),
        briefJson,
        nowIso,
        completedAt,
        row.id
      );

    this.deps.broadcastShellEvent({
      type: 'CLASSROOM_UPDATED',
      profileId,
      sessionId: row.id,
      phase: nextPhase as LessonSessionView['phase'],
    });

    return {
      session: hydrateSessionRow(this.sqlite, this.getSessionRow(profileId, row.id)!),
      correct: evalRes.correct,
      advanced: evalRes.shouldAdvance,
      teacherReply,
      socraticRung: evalRes.socraticRung,
    };
  }

  async compilePracticeSheetForSession(
    profileId: string,
    sessionId?: string
  ): Promise<{ worksheet: WorksheetDocument | null; session: LessonSessionView }> {
    const row = this.getSessionRow(profileId, sessionId);
    if (!row) throw new Error('No active classroom session');
    const tpl = findLessonTemplate(row.template_id);
    if (!this.deps.worksheetService) {
      return { worksheet: null, session: hydrateSessionRow(this.sqlite, row) };
    }
    const { blueprint } = buildDeterministicPracticeBlueprint(this.sqlite, {
      childId: profileId,
      gradeBand: tpl.gradeBand,
      subject: tpl.subject,
      skillSlug: tpl.skillSlug,
      funTwist: row.fun_twist || undefined,
      itemCount: 5,
      childName: this.childName(profileId),
    });
    const created = await this.deps.worksheetService.createFromBlueprint({
      childId: profileId,
      blueprint,
      extractionEngine: 'blueprint',
      childName: this.childName(profileId),
      origin: 'kid_practice',
      initialStatus: 'assigned',
      writeToDesk: true,
    });
    this.sqlite
      .prepare('UPDATE classroom_sessions SET linked_worksheet_id = ?, updated_at = ? WHERE id = ?')
      .run(created.worksheet.id, new Date().toISOString(), row.id);
    return {
      worksheet: created.worksheet,
      session: hydrateSessionRow(this.sqlite, this.getSessionRow(profileId, row.id)!),
    };
  }

  scheduleClass(profileId: string, opts: { templateId: string; funTwist?: string }): LessonCatalogItem[] {
    const tpl = findLessonTemplate(opts.templateId);
    this.sqlite
      .prepare('DELETE FROM classroom_scheduled WHERE profile_id = ? AND template_id = ?')
      .run(profileId, tpl.templateId);
    this.sqlite
      .prepare('INSERT INTO classroom_scheduled (id, profile_id, template_id, fun_twist, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(`sched-${crypto.randomUUID().slice(0, 8)}`, profileId, tpl.templateId, sanitizeKidFunTwist(opts.funTwist), new Date().toISOString());
    this.deps.broadcastShellEvent({ type: 'CLASSROOM_UPDATED', profileId });
    return this.buildHomeroomCatalog(profileId);
  }

  addWhisper(profileId: string, instruction: string, sessionId?: string | null): TeacherWhisperNote {
    const clean = String(instruction ?? '').replace(/\s+/g, ' ').trim().slice(0, 280);
    if (!clean) throw new Error('Write a short instruction for Teacher Compass');
    const active = sessionId ? this.getSessionRow(profileId, sessionId) : this.getSessionRow(profileId);
    const note: TeacherWhisperNote = {
      id: `whisp-${crypto.randomUUID().slice(0, 8)}`,
      profileId,
      sessionId: active?.id ?? null,
      instruction: clean,
      createdAt: new Date().toISOString(),
      appliedAt: null,
    };
    this.sqlite
      .prepare('INSERT INTO classroom_whispers (id, profile_id, session_id, instruction, created_at, applied_at) VALUES (?, ?, ?, ?, ?, NULL)')
      .run(note.id, note.profileId, note.sessionId, note.instruction, note.createdAt);
    this.deps.broadcastShellEvent({
      type: 'CLASSROOM_UPDATED',
      profileId,
      sessionId: active?.id ?? null,
      whisperAdded: true,
    });
    return note;
  }
}
