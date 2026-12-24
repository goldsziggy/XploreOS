import type { WorksheetAdminDetail, WorksheetDocument } from '@xploreos/shared';
import { broadcastWsEvent } from '../demo-bus.ts';
import { executeCompassDemoTurn } from '../demo-compass-mcp.ts';
import { base64ToUint8, makeVfsKey, uint8ToBase64, vfsGet, vfsPut } from '../demo-db.ts';
import { buildDemoFillablePdf } from '../demo-pdf-builder.ts';
import type { DemoStoreState, DemoWorksheetRecord } from '../demo-types.ts';
import {
  awardCoins,
  commitDemoState,
  errorResponse,
  getActiveChild,
  jsonResponse,
  readJsonBody,
} from '../sandbox-helpers.ts';

function toAdminDetail(rec: DemoWorksheetRecord): WorksheetAdminDetail {
  return {
    worksheet: rec.doc,
    answerKey: rec.answerKey,
    latestAttempt: rec.attempts[0] ?? null,
    extractionEngine: 'blueprint',
    warnings: [],
  };
}

export async function handleAdminCurriculumAndWorksheetsRoute(
  state: DemoStoreState,
  method: string,
  pathname: string,
  url: URL,
  init: RequestInit | undefined
): Promise<Response | null> {
  // ---- Curriculum Store & 41-Week Pacing ----
  if (pathname === '/api/admin/curriculum/catalog' && method === 'GET') {
    return jsonResponse({
      ok: true,
      kits: state.curriculumCatalog.kits,
      courses: state.curriculumCatalog.courses,
    });
  }

  if (pathname === '/api/admin/curriculum/plan' && method === 'GET') {
    const { child } = getActiveChild(state, url.searchParams.get('profileId'));
    return jsonResponse({
      ok: true,
      plan: child.curriculumPlan,
      pendingProposal: child.pendingProposal,
      audit: state.mcpAudit,
    });
  }

  if (pathname === '/api/admin/curriculum/mcp/propose' && method === 'POST') {
    const body = await readJsonBody(init);
    const { profile } = getActiveChild(state, typeof body.profileId === 'string' ? body.profileId : null);
    const turn = await executeCompassDemoTurn(state, {
      profileId: profile.id,
      plane: 'mcp:parent_store',
      prompt: typeof body.commandText === 'string' ? body.commandText : 'Rebalance Mon-Fri week load',
      intent: 'parent_command_pill',
    });
    return jsonResponse({ ok: true, proposal: turn.stagedProposal, audit: state.mcpAudit });
  }

  const propApplyMatch = /^\/api\/admin\/curriculum\/mcp\/proposals\/([^/]+)\/apply$/.exec(pathname);
  if (propApplyMatch && method === 'POST') {
    const body = await readJsonBody(init);
    const { profile, child } = getActiveChild(state, typeof body.profileId === 'string' ? body.profileId : null);
    if (child.pendingProposal) {
      child.curriculumPlan.weekdayLoad = { ...child.pendingProposal.weekdayLoadAfter };
      child.pendingProposal.status = 'applied';
      child.pendingProposal = null;
    }
    broadcastWsEvent({ type: 'MCP_PROPOSAL_UPDATED', profileId: profile.id, proposal: null });
    broadcastWsEvent({ type: 'CURRICULUM_UPDATED', profileId: profile.id, weekNumber: child.curriculumPlan.currentWeekNumber });
    await commitDemoState(state, 'proposal_applied');
    return jsonResponse({ ok: true, plan: child.curriculumPlan });
  }

  const propCancelMatch = /^\/api\/admin\/curriculum\/mcp\/proposals\/([^/]+)\/cancel$/.exec(pathname);
  if (propCancelMatch && method === 'POST') {
    const body = await readJsonBody(init);
    const { profile, child } = getActiveChild(state, typeof body.profileId === 'string' ? body.profileId : null);
    child.pendingProposal = null;
    broadcastWsEvent({ type: 'MCP_PROPOSAL_UPDATED', profileId: profile.id, proposal: null });
    await commitDemoState(state, 'proposal_cancelled');
    return jsonResponse({ ok: true });
  }

  const weekBreakMatch = /^\/api\/admin\/curriculum\/weeks\/(\d+)\/break$/.exec(pathname);
  if (weekBreakMatch && method === 'POST') {
    const wkNum = Number(weekBreakMatch[1]);
    const body = await readJsonBody(init);
    const { profile, child } = getActiveChild(state, typeof body.profileId === 'string' ? body.profileId : null);
    const wk = child.curriculumPlan.weeks.find((w) => w.weekNumber === wkNum);
    if (wk) {
      wk.isBreakWeek = Boolean(body.isBreakWeek ?? !wk.isBreakWeek);
      wk.plannedTasks = wk.isBreakWeek ? 0 : 15;
    }
    broadcastWsEvent({ type: 'CURRICULUM_UPDATED', profileId: profile.id, weekNumber: wkNum });
    await commitDemoState(state, 'week_break');
    return jsonResponse({ ok: true, plan: child.curriculumPlan });
  }

  // ---- Worksheets Admin & Adaptive Follow-Up ----
  if (pathname === '/api/admin/worksheets' && method === 'GET') {
    const profileId = url.searchParams.get('profileId') || url.searchParams.get('childId');
    const records = Object.values(state.worksheets).filter(
      (w) => !profileId || w.doc.childId === profileId
    );
    const worksheets = records.map(toAdminDetail);
    const attempts = records.flatMap((w) => w.attempts);
    return jsonResponse({ worksheets, attempts });
  }

  if (pathname === '/api/admin/worksheets/sparks' && method === 'GET') {
    return jsonResponse({
      sparks: [
        {
          id: 'spark-make-ten',
          label: 'Target Missed Fact: 8 + 7 Make-a-Ten',
          category: 'missed_items',
          promptText: 'Generate 6 Grade 1 Make-a-Ten addition bridges with a rocket theme and ten-frame helper.',
          defaultLength: 5,
          recommendedVisualModel: 'ten_frame',
          subjectHint: 'math',
        },
        {
          id: 'spark-phonics-igh',
          label: 'Science of Reading: Vowel Team igh',
          category: 'active_curriculum',
          promptText: 'Build a decodable phonics sheet practicing igh, oa, and ee sound boxes.',
          defaultLength: 5,
          recommendedVisualModel: 'word_bank',
          subjectHint: 'reading_ela',
        },
      ],
    });
  }

  if (pathname === '/api/admin/worksheets/generate' && method === 'POST') {
    const body = await readJsonBody(init);
    const { profile } = getActiveChild(state, typeof body.childId === 'string' ? body.childId : null);
    const prompt = String(body.prompt ?? 'Make-a-Ten Rocket Practice');
    const subject = String(body.subjectHint ?? 'math');
    const nowIso = new Date().toISOString();
    const wsId = `ws-gen-${Date.now()}`;
    const filename = `COMPASS_SHEET_${String(Date.now()).slice(-3)}.PDF`;

    const built = await buildDemoFillablePdf({
      title: prompt.slice(0, 44),
      subtitle: 'Compiled by Compass via pdf-lib · Daylight Ivory Vector PDF',
      subject,
      gradeBand: '1',
      skillTag: 'compass-custom-sheet',
      studentName: profile.displayName,
      instructions: 'Type each answer using Tab or sketch with Scratch Pencil, then Turn In!',
      scaffoldKind: subject === 'reading_ela' ? 'elkonin' : 'ten_frame',
      problems: [
        { id: 'q1', prompt: '8 + 7 = [  ]', answer: '15' },
        { id: 'q2', prompt: '9 + 6 = [  ]', answer: '15' },
        { id: 'q3', prompt: '7 + 5 = [  ]', answer: '12' },
        { id: 'q4', prompt: '10 + [  ] = 19', answer: '9' },
        { id: 'q5', prompt: '13 = 8 + [  ]', answer: '5' },
        { id: 'q6', prompt: 'Honors ★: 7 + 6 + 3 = [  ]', answer: '16' },
      ],
    });

    const vfsKey = makeVfsKey(profile.id, 'School', filename);
    await vfsPut({
      key: vfsKey,
      profileId: profile.id,
      folder: 'School',
      subpath: '',
      name: filename,
      isDirectory: false,
      extension: '.PDF',
      mimeType: 'application/pdf',
      binaryBase64: uint8ToBase64(built.pdfBytes),
      previewImageUrl: built.previewDataUrl,
      sizeBytes: built.pdfBytes.byteLength,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    const doc: WorksheetDocument = {
      id: wsId,
      childId: profile.id,
      title: prompt.slice(0, 44),
      subject,
      gradeBand: '1',
      skillTag: 'compass-custom-sheet',
      sourceType: 'grokbot_generated',
      challengeMode: 'baseline',
      pageCount: 1,
      deskRelativePath: `School/${filename}`,
      rewardCoins: Number(body.rewardCoins ?? 15),
      status: 'assigned',
      fields: built.fields,
      savedValues: {},
      previewPageUrls: [built.previewDataUrl],
      pdfUrl: `/api/kid/worksheets/${encodeURIComponent(wsId)}/pdf`,
      origin: 'parent_assigned',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const rec: DemoWorksheetRecord = { doc, answerKey: built.answerKey, attempts: [], vfsKey };
    state.worksheets[wsId] = rec;

    broadcastWsEvent({ type: 'WORKSHEET_UPDATED', profileId: profile.id, worksheetId: wsId, status: 'assigned', title: doc.title });
    broadcastWsEvent({ type: 'FILES_UPDATED', folder: 'School' });
    await commitDemoState(state, 'worksheet_generated');
    return jsonResponse({ ok: true, ...toAdminDetail(rec) });
  }

  const wsFollowupMatch = /^\/api\/admin\/worksheets\/([^/]+)\/generate-followup$/.exec(pathname);
  if (wsFollowupMatch && method === 'POST') {
    const parentWs = state.worksheets[decodeURIComponent(wsFollowupMatch[1])];
    const profileId = parentWs?.doc.childId ?? state.activeProfileId;
    const turn = await executeCompassDemoTurn(state, {
      profileId,
      plane: 'mcp:parent_store',
      intent: 'adaptive_followup',
      prompt: 'Generate adaptive follow-up worksheet',
    });
    const created = turn.generatedWorksheet ? state.worksheets[turn.generatedWorksheet.id] : null;
    if (!created) return errorResponse('Could not compile follow-up worksheet', 500);
    return jsonResponse({ ok: true, ...toAdminDetail(created) });
  }

  const wsApproveMatch = /^\/api\/admin\/worksheets\/([^/]+)\/approve$/.exec(pathname);
  if (wsApproveMatch && method === 'POST') {
    const ws = state.worksheets[decodeURIComponent(wsApproveMatch[1])];
    if (!ws) return errorResponse('Worksheet not found', 404);
    const body = await readJsonBody(init);
    ws.doc.status = 'approved';
    const bonus = Number(body.coins ?? 5);
    if (bonus > 0) awardCoins(state, ws.doc.childId, bonus, 'WORKSHEET_APPROVED', `Parent approved: ${ws.doc.title}`, 'xplore-preview');
    if (ws.attempts[0]) {
      ws.attempts[0].approvedAt = new Date().toISOString();
      ws.attempts[0].parentNote = typeof body.note === 'string' ? body.note : 'Awesome effort!';
    }
    broadcastWsEvent({ type: 'WORKSHEET_UPDATED', profileId: ws.doc.childId, worksheetId: ws.doc.id, status: 'approved', title: ws.doc.title });
    await commitDemoState(state, 'worksheet_approved');
    return jsonResponse({ ok: true, ...toAdminDetail(ws) });
  }

  const wsDeliverMatch = /^\/api\/admin\/worksheets\/([^/]+)\/(deliver|assign)$/.exec(pathname);
  if (wsDeliverMatch && method === 'POST') {
    const ws = state.worksheets[decodeURIComponent(wsDeliverMatch[1])];
    if (!ws) return errorResponse('Worksheet not found', 404);
    ws.doc.status = 'assigned';
    broadcastWsEvent({ type: 'WORKSHEET_UPDATED', profileId: ws.doc.childId, worksheetId: ws.doc.id, status: 'assigned', title: ws.doc.title });
    await commitDemoState(state, 'worksheet_delivered');
    return jsonResponse({ ok: true, ...toAdminDetail(ws) });
  }

  const wsPdfMatch = /^\/api\/admin\/worksheets\/([^/]+)\/(pdf|print-pdf)$/.exec(pathname);
  if (wsPdfMatch && method === 'GET') {
    const ws = state.worksheets[decodeURIComponent(wsPdfMatch[1])];
    if (!ws) return errorResponse('Worksheet not found', 404);
    const vfsRec = await vfsGet(ws.vfsKey);
    if (!vfsRec?.binaryBase64) return errorResponse('PDF unavailable', 404);
    return new Response(new Uint8Array(base64ToUint8(vfsRec.binaryBase64)), {
      status: 200,
      headers: { 'Content-Type': 'application/pdf' },
    });
  }

  const wsGetMatch = /^\/api\/admin\/worksheets\/([^/]+)$/.exec(pathname);
  if (wsGetMatch) {
    const id = decodeURIComponent(wsGetMatch[1]);
    if (method === 'DELETE') {
      delete state.worksheets[id];
      await commitDemoState(state, 'worksheet_deleted');
      return jsonResponse({ ok: true });
    }
    const ws = state.worksheets[id];
    if (!ws) return errorResponse('Worksheet not found', 404);
    return jsonResponse(toAdminDetail(ws));
  }

  // ---- Admin Education Center ----
  const eduCenterMatch = /^\/api\/admin\/education-center\/([^/]+)$/.exec(pathname);
  if (eduCenterMatch && method === 'GET') {
    const { profile, child } = getActiveChild(state, decodeURIComponent(eduCenterMatch[1]));
    return jsonResponse({
      childId: profile.id,
      grades: child.activeGrades,
      curationsByGrade: child.curationsByGrade,
      practiceQuota: child.practiceQuota,
      recentPracticeFeed: child.practiceLedger,
      starterOerCatalog: state.starterOerCatalog,
      globalCompassNotes: 'Use Ten-Frames, Math-U-See Integer Bars, and 3-Rung Socratic Guardrails.',
    });
  }

  if (pathname.startsWith('/api/admin/education-center/') && method === 'POST') {
    return jsonResponse({
      ok: true,
      gradeBand: '1',
      subject: 'math',
      promptText: 'Leo has 8 rocket boosters and finds 7 more. How many boosters in all? Make 10 first!',
      visualModelLabel: 'Double Ten-Frame + Integer Bars',
      socraticHintRung1: 'Start at 8 — how many more boosters fill your first Ten-Frame?',
      appliedRulesSummary: ['Ten-Frames', 'Integer Bars', 'Short Stories'],
      mode: 'offline_deterministic',
    });
  }

  return null;
}
