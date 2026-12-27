import type {
  DeskFileEntry,
  DeskFolder,
  WorksheetAttemptSummary,
  WorksheetDocument,
  WorksheetFieldGradeResult,
} from '@xploreos/shared';
import { broadcastWsEvent } from '../demo-bus.ts';
import {
  base64ToUint8,
  makeVfsKey,
  uint8ToBase64,
  vfsDelete,
  vfsGet,
  vfsListByProfile,
  vfsPut,
} from '../demo-db.ts';
import { buildDemoFillablePdf } from '../demo-pdf-builder.ts';
import type { DemoStoreState, DemoVfsRecord, DemoWorksheetRecord } from '../demo-types.ts';
import { handleKidArtSaveRoute } from './kid-art-save.ts';
import {
  awardCoins,
  buildEducationCenterSnapshot,
  commitDemoState,
  errorResponse,
  getActiveChild,
  jsonResponse,
  readJsonBody,
  recordActivity,
} from '../sandbox-helpers.ts';

function toDeskEntry(rec: DemoVfsRecord): DeskFileEntry {
  return {
    name: rec.name,
    folder: rec.folder,
    subpath: rec.subpath,
    isDirectory: rec.isDirectory,
    extension: rec.extension,
    sizeBytes: rec.sizeBytes,
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
    previewText: rec.textContent?.slice(0, 320),
    previewImageUrl: rec.previewImageUrl,
  };
}

function normalizeNumber(v: string): string {
  return v.trim().replace(/^0+(?=\d)/, '').toLowerCase();
}

export async function handleKidDeskAndWorksheetRoute(
  state: DemoStoreState,
  method: string,
  pathname: string,
  url: URL,
  init: RequestInit | undefined,
  profileIdHeader: string | null
): Promise<Response | null> {
  const { profile, child } = getActiveChild(state, profileIdHeader);

  // Serve virtual Desk media & file downloads
  if (pathname.startsWith('/desk-media/') && method === 'GET') {
    const rest = pathname.slice('/desk-media/'.length).split('/').map((s) => decodeURIComponent(s));
    const folder = (rest[0] || 'My Stories') as DeskFolder;
    const name = rest[rest.length - 1] || '';
    const subpath = rest.length > 2 ? rest.slice(1, -1).join('/') : '';
    const rec = await vfsGet(makeVfsKey(profile.id, folder, name, subpath));
    if (!rec) return errorResponse('Desk file not found', 404);
    if (rec.binaryBase64) {
      const bytes = base64ToUint8(rec.binaryBase64);
      return new Response(new Uint8Array(bytes), {
        status: 200,
        headers: { 'Content-Type': rec.mimeType || 'application/octet-stream' },
      });
    }
    return new Response(rec.textContent ?? '', {
      status: 200,
      headers: { 'Content-Type': rec.mimeType || 'text/plain;charset=utf-8' },
    });
  }

  if ((pathname === '/api/files/download' || pathname === '/api/kid/files/binary') && method === 'GET') {
    const folder = (url.searchParams.get('folder') || 'School') as DeskFolder;
    const name = url.searchParams.get('name') || '';
    const subpath = url.searchParams.get('subpath') || '';
    const rec = await vfsGet(makeVfsKey(profile.id, folder, name, subpath));
    if (!rec) return errorResponse('File not found', 404);
    if (rec.binaryBase64) {
      return new Response(new Uint8Array(base64ToUint8(rec.binaryBase64)), {
        status: 200,
        headers: { 'Content-Type': rec.mimeType || 'application/pdf' },
      });
    }
    return new Response(rec.textContent ?? '', {
      status: 200,
      headers: { 'Content-Type': rec.mimeType || 'text/plain;charset=utf-8' },
    });
  }

  if (pathname === '/api/kid/files' && method === 'GET') {
    const folder = (url.searchParams.get('folder') as DeskFolder | null) ?? undefined;
    const subpath = url.searchParams.get('subpath') ?? undefined;
    const recs = await vfsListByProfile(profile.id, folder, subpath);
    return jsonResponse({ files: recs.map(toDeskEntry) });
  }

  if (pathname === '/api/kid/files/info' && method === 'GET') {
    const folder = (url.searchParams.get('folder') || 'My Stories') as DeskFolder;
    const name = url.searchParams.get('name') || '';
    const subpath = url.searchParams.get('subpath') || '';
    const rec = await vfsGet(makeVfsKey(profile.id, folder, name, subpath));
    if (!rec) return errorResponse('File not found', 404);
    return jsonResponse({ ok: true, info: toDeskEntry(rec) });
  }

  if (pathname === '/api/kid/files/folder' && method === 'POST') {
    const body = await readJsonBody(init);
    const folder = (body.folder as DeskFolder) || 'My Stories';
    const subpath = typeof body.subpath === 'string' ? body.subpath : '';
    const name = String(body.name ?? 'NEW_FOLDER').trim();
    const nowIso = new Date().toISOString();
    await vfsPut({
      key: makeVfsKey(profile.id, folder, name, subpath),
      profileId: profile.id,
      folder,
      subpath,
      name,
      isDirectory: true,
      extension: 'DIR',
      mimeType: 'inode/directory',
      sizeBytes: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    broadcastWsEvent({ type: 'FILES_UPDATED', folder });
    return jsonResponse({ ok: true });
  }

  if (pathname === '/api/kid/files/rename' && method === 'POST') {
    const body = await readJsonBody(init);
    const folder = (body.folder as DeskFolder) || 'My Stories';
    const subpath = typeof body.subpath === 'string' ? body.subpath : '';
    const oldName = String(body.oldName ?? '');
    const newName = String(body.newName ?? '').trim();
    const oldKey = makeVfsKey(profile.id, folder, oldName, subpath);
    const rec = await vfsGet(oldKey);
    if (!rec || !newName) return errorResponse('File not found', 404);
    await vfsDelete(oldKey);
    rec.name = newName;
    rec.key = makeVfsKey(profile.id, folder, newName, subpath);
    rec.updatedAt = new Date().toISOString();
    await vfsPut(rec);
    broadcastWsEvent({ type: 'FILES_UPDATED', folder });
    return jsonResponse({ ok: true, name: newName });
  }

  if (pathname === '/api/kid/files/duplicate' && method === 'POST') {
    const body = await readJsonBody(init);
    const folder = (body.folder as DeskFolder) || 'My Stories';
    const subpath = typeof body.subpath === 'string' ? body.subpath : '';
    const name = String(body.name ?? '');
    const rec = await vfsGet(makeVfsKey(profile.id, folder, name, subpath));
    if (!rec) return errorResponse('File not found', 404);
    const copyName = `COPY_${name}`;
    await vfsPut({ ...rec, name: copyName, key: makeVfsKey(profile.id, folder, copyName, subpath), updatedAt: new Date().toISOString() });
    broadcastWsEvent({ type: 'FILES_UPDATED', folder });
    return jsonResponse({ ok: true, name: copyName });
  }

  if (pathname === '/api/kid/files/trash' && method === 'POST') {
    const body = await readJsonBody(init);
    const folder = (body.folder as DeskFolder) || 'My Stories';
    const subpath = typeof body.subpath === 'string' ? body.subpath : '';
    const name = String(body.name ?? '');
    const oldKey = makeVfsKey(profile.id, folder, name, subpath);
    const rec = await vfsGet(oldKey);
    if (!rec) return errorResponse('File not found', 404);
    await vfsDelete(oldKey);
    rec.trashedFromFolder = folder;
    rec.folder = 'Trash';
    rec.subpath = '';
    rec.key = makeVfsKey(profile.id, 'Trash', name, '');
    await vfsPut(rec);
    broadcastWsEvent({ type: 'FILES_UPDATED', folder: 'Trash' });
    return jsonResponse({ ok: true });
  }

  if (pathname === '/api/kid/files/restore' && method === 'POST') {
    const body = await readJsonBody(init);
    const name = String(body.name ?? '');
    const oldKey = makeVfsKey(profile.id, 'Trash', name, '');
    const rec = await vfsGet(oldKey);
    if (!rec) return errorResponse('Trashed item not found', 404);
    const targetFolder = (body.targetFolder as DeskFolder) || rec.trashedFromFolder || 'My Stories';
    await vfsDelete(oldKey);
    rec.folder = targetFolder;
    rec.key = makeVfsKey(profile.id, targetFolder, name, '');
    await vfsPut(rec);
    broadcastWsEvent({ type: 'FILES_UPDATED', folder: targetFolder });
    return jsonResponse({ ok: true });
  }

  if (pathname === '/api/kid/art/save' && method === 'POST') {
    return handleKidArtSaveRoute(state, profile.id, child.balance, init);
  }

  if ((pathname === '/api/kid/story/save' || pathname === '/api/kid/slides/save') && method === 'POST') {
    const body = await readJsonBody(init);
    const folder = (body.folder as DeskFolder) || 'My Stories';
    const isDeck = pathname.includes('/slides/');
    const rawName = String(body.filename ?? (isDeck ? 'MY_SLIDES.DECK' : 'MY_STORY.DOC')).toUpperCase();
    const content = String(body.content ?? '');
    const nowIso = new Date().toISOString();
    await vfsPut({
      key: makeVfsKey(profile.id, folder, rawName, ''),
      profileId: profile.id,
      folder,
      subpath: '',
      name: rawName,
      isDirectory: false,
      extension: isDeck ? '.DECK' : '.DOC',
      mimeType: isDeck ? 'application/json' : 'text/plain;charset=utf-8',
      textContent: content,
      sizeBytes: content.length,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    const bonus = content.trim().length >= 40;
    if (bonus) awardCoins(state, profile.id, 5, 'AUTHOR_BONUS', `Saved ${rawName}`, isDeck ? 'slide-studio' : 'story-writer');
    broadcastWsEvent({ type: 'FILES_UPDATED', folder });
    await commitDemoState(state, 'story_save');
    return jsonResponse({ ok: true, savedName: rawName, authorBonusAwarded: bonus, bonusAwarded: bonus, balance: child.balance });
  }

  // Worksheets (Kid-safe: ZERO answer keys exposed!)
  if (pathname === '/api/kid/worksheets' && method === 'GET') {
    const worksheets = Object.values(state.worksheets)
      .filter((w) => w.doc.childId === profile.id)
      .map((w) => w.doc);
    return jsonResponse({ worksheets });
  }

  if (pathname === '/api/kid/worksheets/by-path' && method === 'GET') {
    const relPath = (url.searchParams.get('path') ?? '').replace(/^\/+/, '');
    const match = Object.values(state.worksheets).find(
      (w) => w.doc.childId === profile.id && w.doc.deskRelativePath.toLowerCase() === relPath.toLowerCase()
    );
    if (!match) return errorResponse('Worksheet not found for path', 404);
    return jsonResponse({ worksheet: match.doc });
  }

  const wsPdfMatch = /^\/api\/kid\/worksheets\/([^/]+)\/pdf$/.exec(pathname);
  if (wsPdfMatch && method === 'GET') {
    const ws = state.worksheets[decodeURIComponent(wsPdfMatch[1])];
    if (!ws) return errorResponse('Worksheet PDF not found', 404);
    const vfsRec = await vfsGet(ws.vfsKey);
    if (!vfsRec?.binaryBase64) return errorResponse('PDF bytes unavailable', 404);
    return new Response(new Uint8Array(base64ToUint8(vfsRec.binaryBase64)), {
      status: 200,
      headers: { 'Content-Type': 'application/pdf', 'Cache-Control': 'no-store' },
    });
  }

  const wsSaveMatch = /^\/api\/kid\/worksheets\/([^/]+)\/save$/.exec(pathname);
  if (wsSaveMatch && method === 'POST') {
    const ws = state.worksheets[decodeURIComponent(wsSaveMatch[1])];
    if (!ws) return errorResponse('Worksheet not found', 404);
    const body = await readJsonBody(init);
    if (body.savedValues && typeof body.savedValues === 'object') {
      ws.doc.savedValues = { ...ws.doc.savedValues, ...(body.savedValues as Record<string, string>) };
    }
    if (body.scratchworkDataUrls && typeof body.scratchworkDataUrls === 'object') {
      ws.doc.scratchworkDataUrls = {
        ...(ws.doc.scratchworkDataUrls ?? {}),
        ...(body.scratchworkDataUrls as Record<string, string>),
      };
    }
    if (ws.doc.status === 'assigned') ws.doc.status = 'in_progress';
    ws.doc.updatedAt = new Date().toISOString();
    await commitDemoState(state, 'worksheet_save');
    return jsonResponse({ ok: true, worksheet: ws.doc });
  }

  const wsProgressMatch = /^\/api\/kid\/worksheets\/([^/]+)\/progress$/.exec(pathname);
  if (wsProgressMatch && method === 'POST') {
    const wsId = decodeURIComponent(wsProgressMatch[1]);
    const body = await readJsonBody(init);
    broadcastWsEvent({
      type: 'WORKSHEET_PROGRESS',
      progress: {
        worksheetId: wsId,
        childId: profile.id,
        filledFieldCount: Number(body.filledFieldCount ?? 0),
        totalFieldCount: Number(body.totalFieldCount ?? 6),
        activeFieldIndex: typeof body.activeFieldIndex === 'number' ? body.activeFieldIndex : undefined,
      },
    });
    return jsonResponse({ ok: true });
  }

  const wsSubmitMatch = /^\/api\/kid\/worksheets\/([^/]+)\/submit$/.exec(pathname);
  if (wsSubmitMatch && method === 'POST') {
    const ws = state.worksheets[decodeURIComponent(wsSubmitMatch[1])];
    if (!ws) return errorResponse('Worksheet not found', 404);
    const body = await readJsonBody(init);
    const values =
      body.savedValues && typeof body.savedValues === 'object'
        ? (body.savedValues as Record<string, string>)
        : ws.doc.savedValues;
    ws.doc.savedValues = { ...ws.doc.savedValues, ...values };
    ws.doc.status = 'submitted';
    const nowIso = new Date().toISOString();
    ws.doc.updatedAt = nowIso;

    const fieldResults: WorksheetFieldGradeResult[] = ws.doc.fields.map((field) => {
      const key = ws.answerKey.find((k) => k.fieldId === field.id);
      const submitted = String(ws.doc.savedValues[field.id] ?? '').trim();
      const expected = key?.acceptedAnswers ?? [];
      const correct =
        submitted.length > 0 &&
        expected.some((ans) => normalizeNumber(ans) === normalizeNumber(submitted));
      return {
        fieldId: field.id,
        index: field.index,
        promptSummary: field.promptSummary,
        submittedValue: submitted,
        expectedAnswers: expected,
        gradingMode: key?.gradingMode ?? 'exact_number',
        status: !submitted ? 'blank' : correct ? 'correct' : 'missed',
        hintCount: 0,
      };
    });

    const correctCount = fieldResults.filter((r) => r.status === 'correct').length;
    const missed = fieldResults.filter((r) => r.status !== 'correct');
    const coinsAwarded = ws.doc.rewardCoins || 15;
    awardCoins(state, profile.id, coinsAwarded, 'WORKSHEET_TURN_IN', `Turned in ${ws.doc.title}`, 'xplore-preview');

    if (ws.doc.checklistItemId) {
      const item = child.checklist.find((c) => c.id === ws.doc.checklistItemId);
      if (item) {
        item.status = 'done';
        item.coinsAwarded = coinsAwarded;
      }
      broadcastWsEvent({ type: 'CHECKLIST_UPDATED', profileId: profile.id });
    }

    const attempt: WorksheetAttemptSummary = {
      attemptId: `att-${Date.now()}`,
      worksheetId: ws.doc.id,
      childId: profile.id,
      worksheetTitle: ws.doc.title,
      deskRelativePath: ws.doc.deskRelativePath,
      subject: ws.doc.subject,
      skillTag: ws.doc.skillTag,
      gradeBand: ws.doc.gradeBand,
      rewardCoins: coinsAwarded,
      autoGradableCount: fieldResults.length,
      correctCount,
      missedFieldIds: missed.map((m) => m.fieldId),
      missedPromptsSummary: missed.map((m) => m.promptSummary),
      totalHintCount: 0,
      hintsByField: {},
      fieldResults,
      savedValues: ws.doc.savedValues,
      scratchworkDataUrls: ws.doc.scratchworkDataUrls,
      submittedPdfUrl: `/api/admin/worksheets/${encodeURIComponent(ws.doc.id)}/pdf`,
      previewPageUrls: ws.doc.previewPageUrls,
      submittedAt: nowIso,
      coinsAwarded,
    };
    ws.attempts.unshift(attempt);
    recordActivity(state, profile.id, 'worksheet', 'submitted', ws.doc.title, `${correctCount}/${fieldResults.length} auto-checked · +${coinsAwarded} Coins`, 'xplore-preview');
    broadcastWsEvent({ type: 'WORKSHEET_UPDATED', profileId: profile.id, worksheetId: ws.doc.id, status: 'submitted', title: ws.doc.title });
    await commitDemoState(state, 'worksheet_submit');

    return jsonResponse({
      ok: true,
      worksheet: ws.doc,
      coinsAwarded,
      balance: child.balance,
      correctCount,
      totalCount: fieldResults.length,
    });
  }

  const wsGetMatch = /^\/api\/kid\/worksheets\/([^/]+)$/.exec(pathname);
  if (wsGetMatch && method === 'GET') {
    const ws = state.worksheets[decodeURIComponent(wsGetMatch[1])];
    if (!ws) return errorResponse('Worksheet not found', 404);
    return jsonResponse({ worksheet: ws.doc });
  }

  // Education Center
  if (pathname === '/api/kid/education-center' && method === 'GET') {
    return jsonResponse(buildEducationCenterSnapshot(state, profile.id));
  }

  if (pathname === '/api/kid/education-center/practice' && method === 'POST') {
    const body = await readJsonBody(init);
    const gradeBand = (String(body.gradeBand ?? '1') as 'K' | '1' | '2') || '1';
    const subject = String(body.subject ?? 'math');
    const funTwist = String(body.funTwist ?? 'Rocket Mission').trim() || 'Rocket Mission';
    const nowIso = new Date().toISOString();
    const wsId = `ws-practice-${Date.now()}`;
    const filename = `PRACTICE_${subject.toUpperCase()}_${String(Date.now()).slice(-3)}.PDF`;
    const built = await buildDemoFillablePdf({
      title: `${funTwist} · Grade ${gradeBand} Practice`,
      subtitle: 'Kid Self-Practice · Locked Inside Parent Grade Rails',
      subject,
      gradeBand,
      skillTag: String(body.skillSlug ?? 'make-a-ten'),
      studentName: profile.displayName,
      instructions: 'Compiled live via pdf-lib! Type answers or use Scratch Pencil.',
      scaffoldKind: subject === 'reading_ela' ? 'elkonin' : 'ten_frame',
      problems:
        subject === 'reading_ela'
          ? [
              { id: 'q1', prompt: 'n + ___ + t = night', answer: 'igh', kind: 'text_line' },
              { id: 'q2', prompt: 'b + ___ + t = boat', answer: 'oa', kind: 'text_line' },
              { id: 'q3', prompt: 'tr + ___ = tree', answer: 'ee', kind: 'text_line' },
              { id: 'q4', prompt: 'l + ___ + t = light', answer: 'igh', kind: 'text_line' },
              { id: 'q5', prompt: 'r + ___ + d = road', answer: 'oa', kind: 'text_line' },
            ]
          : [
              { id: 'q1', prompt: '8 + 5 = [  ]', answer: '13' },
              { id: 'q2', prompt: '9 + 6 = [  ]', answer: '15' },
              { id: 'q3', prompt: '7 + 7 = [  ]', answer: '14' },
              { id: 'q4', prompt: '10 + [  ] = 17', answer: '7' },
              { id: 'q5', prompt: '16 = 9 + [  ]', answer: '7' },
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
      title: `${funTwist} · Grade ${gradeBand} Practice`,
      subject,
      gradeBand,
      skillTag: String(body.skillSlug ?? 'make-a-ten'),
      sourceType: 'grokbot_generated',
      pageCount: 1,
      deskRelativePath: `School/${filename}`,
      rewardCoins: 5,
      status: 'assigned',
      fields: built.fields,
      savedValues: {},
      previewPageUrls: [built.previewDataUrl],
      pdfUrl: `/api/kid/worksheets/${encodeURIComponent(wsId)}/pdf`,
      origin: 'kid_practice',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const rec: DemoWorksheetRecord = { doc, answerKey: built.answerKey, attempts: [], vfsKey };
    state.worksheets[wsId] = rec;
    broadcastWsEvent({ type: 'WORKSHEET_UPDATED', profileId: profile.id, worksheetId: wsId, status: 'assigned', title: doc.title });
    broadcastWsEvent({ type: 'FILES_UPDATED', folder: 'School' });
    await commitDemoState(state, 'kid_practice_generated');
    return jsonResponse({ ok: true, worksheet: doc, practiceQuota: child.practiceQuota });
  }

  if (pathname === '/api/kid/work' && method === 'POST') {
    const body = await readJsonBody(init);
    const sub = {
      id: `sub-${Date.now()}`,
      profileId: profile.id,
      dayItemId: typeof body.dayItemId === 'string' ? body.dayItemId : null,
      day: new Date().toISOString().slice(0, 10),
      tool: String(body.tool ?? 'story-writer'),
      title: String(body.title ?? 'Student Work'),
      subject: String(body.subject ?? 'writing'),
      folder: typeof body.folder === 'string' ? body.folder : 'My Stories',
      filename: typeof body.filename === 'string' ? body.filename : null,
      bodyText: typeof body.bodyText === 'string' ? body.bodyText : null,
      status: 'pending' as const,
      parentNote: null,
      stickerId: null,
      coinsAwarded: 0,
      createdAt: new Date().toISOString(),
      decidedAt: null,
    };
    state.workSubmissions.unshift(sub);
    await commitDemoState(state, 'kid_work_submit');
    return jsonResponse({ ok: true, submission: sub });
  }

  if (pathname.startsWith('/api/kid/print/worksheet/') && method === 'POST') {
    return jsonResponse({ ok: true, message: 'Sent to simulated Family_DeskJet_AirPrint!' });
  }

  return null;
}
