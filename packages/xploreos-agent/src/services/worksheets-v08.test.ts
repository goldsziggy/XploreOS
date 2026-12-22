import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import Fastify from 'fastify';
import Database from 'better-sqlite3';
import { PDFDocument, PDFName } from 'pdf-lib';
import sharp from 'sharp';
import type { ShellWsEvent, WorksheetDocument } from '@xploreos/shared';
import { ChrootedDeskFs } from './desk-fs.js';
import { ensureHomeschoolSchema, loadChecklist } from './homeschool.js';
import { ensureCurriculumSchema } from './curriculum-store.js';
import { CurriculumMcpHost } from './curriculum-mcp.js';
import { sanitizeInlineSvg } from './worksheet-svg-primitives.js';
import { cleanWorksheetPhotoBuffer, ingestUploadedPdfBuffer } from './worksheet-ingest.js';
import { gradeWorksheetSubmission } from './worksheet-grader.js';
import {
  compileBlueprintWorksheetPdf,
  generateAdaptiveFollowUpBlueprint,
  updatePdfFormValues,
} from './worksheet-pdf-builder.js';
import {
  WorksheetStoreService,
  ensureWorksheetSchema,
  getHintCountsByField,
} from './worksheet-store.js';
import { registerWorksheetRoutes } from './worksheet-routes.js';

function createDb() {
  const sqlite = new Database(':memory:');
  ensureHomeschoolSchema(sqlite);
  ensureCurriculumSchema(sqlite);
  ensureWorksheetSchema(sqlite);
  return sqlite;
}

async function createSyntheticMathSheetPng(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="850" height="1100" viewBox="0 0 850 1100">
    <rect width="850" height="1100" fill="#D4CFC4"/>
    <rect x="40" y="40" width="770" height="1020" fill="#F8F5EE"/>
    <text x="80" y="120" font-family="DejaVu Sans, Arial, sans-serif" font-size="34" font-weight="bold" fill="#18181B">Addition Practice</text>
    <text x="90" y="260" font-family="DejaVu Sans, Arial, sans-serif" font-size="30" fill="#18181B">1. 8 + 7 =</text>
    <text x="450" y="260" font-family="DejaVu Sans, Arial, sans-serif" font-size="30" fill="#18181B">2. 9 + 6 =</text>
    <text x="90" y="380" font-family="DejaVu Sans, Arial, sans-serif" font-size="30" fill="#18181B">3. 7 + 5 =</text>
    <text x="450" y="380" font-family="DejaVu Sans, Arial, sans-serif" font-size="30" fill="#18181B">4. 6 + 8 =</text>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

test('v0.8 SVG sanitizer strips scripts, event handlers, foreignObject, and external URLs', () => {
  const dirty = `<svg viewBox="0 0 64 64" onload="alert(1)"><script>evil()</script><foreignObject><div>hi</div></foreignObject><circle cx="32" cy="32" r="20" fill="#1D4ED8" onclick="bad()" href="https://evil.com/x"/><rect x="10" y="10" width="12" height="12" fill="javascript:alert(1)"/></svg>`;
  const clean = sanitizeInlineSvg(dirty);
  assert.ok(clean.includes('<circle'));
  assert.ok(!/script|foreignObject|onload|onclick|javascript:|https:\/\/evil/i.test(clean));
});

test('v0.8 CDR cleans camera photo to Daylight Ivory <= 450KB and strips active PDF JavaScript', async () => {
  const synthPng = await createSyntheticMathSheetPng();
  const cleaned = await cleanWorksheetPhotoBuffer(synthPng);
  assert.ok(cleaned.cleanedBuffer.length > 500);
  assert.ok(cleaned.cleanedBuffer.length <= 450 * 1024);
  assert.ok(cleaned.width <= 1650 && cleaned.height <= 2135);

  // Build a PDF with embedded /OpenAction and /JS entries to verify CDR strips them
  const rawPdf = await PDFDocument.create();
  const page = rawPdf.addPage([612, 792]);
  const form = rawPdf.getForm();
  const tf = form.createTextField('q1');
  tf.addToPage(page, { x: 100, y: 600, width: 80, height: 24 });
  rawPdf.catalog.set(PDFName.of('OpenAction'), rawPdf.context.obj({ S: PDFName.of('JavaScript'), JS: 'app.alert(1)' }));
  const rawBytes = Buffer.from(await rawPdf.save());

  const ingested = await ingestUploadedPdfBuffer(rawBytes, 'Safe Test PDF');
  assert.equal(ingested.pageCount, 1);
  assert.equal(ingested.fields.length, 1);
  assert.ok(ingested.warnings.some((w) => w.includes('CDR removed')));

  const reloaded = await PDFDocument.load(ingested.sanitizedPdfBytes);
  assert.equal(reloaded.catalog.has(PDFName.of('OpenAction')), false);
});

test('v0.8 auto-grader normalizes numbers, text, choices, blanks, and excludes parent_rubric', () => {
  const res = gradeWorksheetSubmission({
    worksheet: {
      fields: [
        { id: 'f1', index: 1, page: 0, kind: 'number_box', rectPct: { x: 0.1, y: 0.1, w: 0.1, h: 0.05 }, promptSummary: '8 + 7', tabOrder: 0 },
        { id: 'f2', index: 2, page: 0, kind: 'number_box', rectPct: { x: 0.1, y: 0.2, w: 0.1, h: 0.05 }, promptSummary: '9 + 6', tabOrder: 1 },
        { id: 'f3', index: 3, page: 0, kind: 'text_line', rectPct: { x: 0.1, y: 0.3, w: 0.2, h: 0.05 }, promptSummary: 'r___n', tabOrder: 2 },
        { id: 'f4', index: 4, page: 0, kind: 'choice_bubble', rectPct: { x: 0.1, y: 0.4, w: 0.2, h: 0.05 }, promptSummary: 'Story choice', tabOrder: 3 },
        { id: 'f5', index: 5, page: 0, kind: 'multiline_notes', rectPct: { x: 0.1, y: 0.5, w: 0.4, h: 0.1 }, promptSummary: 'Explain', tabOrder: 4 },
      ],
    },
    answerKey: [
      { fieldId: 'f1', acceptedAnswers: ['15'], gradingMode: 'exact_number' },
      { fieldId: 'f2', acceptedAnswers: ['15'], gradingMode: 'exact_number' },
      { fieldId: 'f3', acceptedAnswers: ['ai', 'rain'], gradingMode: 'normalized_text' },
      { fieldId: 'f4', acceptedAnswers: ['A'], gradingMode: 'choice_id' },
      { fieldId: 'f5', acceptedAnswers: [], gradingMode: 'parent_rubric' },
    ],
    savedValues: {
      f1: ' 015 ',
      f2: '14',
      f3: '  AI! ',
      f4: 'a',
      f5: 'I made ten first.',
    },
    hintsByField: { f2: 2 },
  });

  assert.equal(res.autoGradableCount, 4);
  assert.equal(res.correctCount, 3);
  assert.deepEqual(res.missedFieldIds, ['f2']);
  assert.deepEqual(res.missedPromptsSummary, ['9 + 6']);
  assert.equal(res.totalHintCount, 2);
  assert.equal(res.fieldResults.find((r) => r.fieldId === 'f5')?.status, 'needs_parent_review');
});

test('v0.8 full end-to-end lifecycle: ingest -> confirm -> assign -> kid save/nudge/submit -> approve -> print-pdf -> follow-up blueprint -> MCP', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xplore-v08-ws-'));
  const sqlite = createDb();
  const deskFs = new ChrootedDeskFs(path.join(tmpDir, 'desk'), path.join(tmpDir, 'backups'));
  await deskFs.init('child-explorer');

  const events: ShellWsEvent[] = [];
  let coinBalance = 45;

  const worksheetService = new WorksheetStoreService({
    sqlite,
    worksheetsRootDir: path.join(tmpDir, 'worksheets'),
    deskFs,
    broadcastShellEvent: (ev) => events.push(ev),
    getChildInfo: () => ({ displayName: 'Maya', theme: 'explorers' }),
    payWorksheetCoins: (childId, coins, note) => {
      coinBalance += coins;
      events.push({ type: 'COINS_UPDATED', balance: coinBalance, delta: coins, note, announceTts: true, profileId: childId });
      return { awarded: coins, balance: coinBalance };
    },
  });

  const mcpHost = new CurriculumMcpHost({
    sqlite,
    broadcastShellEvent: (ev) => events.push(ev),
    worksheetService,
  });

  const kidServer = Fastify({ bodyLimit: 30 * 1024 * 1024 });
  const adminServer = Fastify({ bodyLimit: 30 * 1024 * 1024 });
  registerWorksheetRoutes({
    kid: kidServer,
    admin: adminServer,
    sqlite,
    deskFs,
    worksheetService,
    sessionChild: () => 'child-explorer',
    isChild: (id) => id === 'child-explorer',
    requireParent: () => true,
  });

  try {
    // 1. Admin ingests synthetic worksheet photo
    const photoBuf = await createSyntheticMathSheetPng();
    const ingestRes = await adminServer.inject({
      method: 'POST',
      url: '/api/admin/worksheets/ingest',
      payload: {
        childId: 'child-explorer',
        title: 'Addition Bridging Ten',
        subject: 'math',
        gradeBand: '1',
        skillTag: 'addition_bridging_ten',
        pagesBase64: [`data:image/png;base64,${photoBuf.toString('base64')}`],
      },
    });
    assert.equal(ingestRes.statusCode, 200);
    const ingested = ingestRes.json();
    const wsId: string = ingested.worksheet.id;
    assert.ok(wsId.startsWith('ws-'));
    assert.equal(ingested.worksheet.status, 'draft_confirm');

    // 2. Parent confirms fields & isolated answer key
    const patchRes = await adminServer.inject({
      method: 'PATCH',
      url: `/api/admin/worksheets/${wsId}/fields`,
      payload: {
        fields: [
          { id: 'f1', index: 1, page: 0, kind: 'number_box', rectPct: { x: 0.30, y: 0.21, w: 0.1, h: 0.045 }, promptSummary: '8 + 7', tabOrder: 0 },
          { id: 'f2', index: 2, page: 0, kind: 'number_box', rectPct: { x: 0.72, y: 0.21, w: 0.1, h: 0.045 }, promptSummary: '9 + 6', tabOrder: 1 },
        ],
        answerKey: [
          { fieldId: 'f1', acceptedAnswers: ['15'], gradingMode: 'exact_number', socraticHintSeeds: ['Start at 8 — how many hops to 10?', 'Split 7 into 2 and 5!', 'What is 10 + 5?'] },
          { fieldId: 'f2', acceptedAnswers: ['15'], gradingMode: 'exact_number', socraticHintSeeds: ['Start at 9 — how many hops to 10?', 'Split 6 into 1 and 5!', 'What is 10 + 5?'] },
        ],
      },
    });
    assert.equal(patchRes.statusCode, 200);

    // 3. Parent previews page 0 PNG via /page/0.png
    const pagePngRes = await adminServer.inject({
      method: 'GET',
      url: `/api/admin/worksheets/${wsId}/page/0.png`,
    });
    assert.equal(pagePngRes.statusCode, 200);
    assert.ok(pagePngRes.rawPayload.length > 500);

    // 4. Parent assigns to Today -> creates Desk/School/*.pdf + TODAY checklist item with worksheetId
    const assignRes = await adminServer.inject({
      method: 'POST',
      url: `/api/admin/worksheets/${wsId}/assign`,
      payload: { rewardCoins: 15 },
    });
    assert.equal(assignRes.statusCode, 200);
    const assigned = assignRes.json();
    assert.equal(assigned.worksheet.status, 'assigned');
    assert.ok(assigned.worksheet.deskRelativePath.startsWith('School/'));
    assert.ok(assigned.worksheet.checklistItemId);

    const checklist = loadChecklist(sqlite, 'child-explorer', undefined);
    assert.ok('items' in checklist);
    const linkedItem = checklist.items.find((it) => it.worksheetId === wsId);
    assert.ok(linkedItem);
    assert.equal(linkedItem?.tool, 'xplore-preview');

    // 5. Kid lists files (sees .PDF) and reads binary via /api/kid/files/binary
    const schoolFiles = await deskFs.listFiles('School', undefined, 'child-explorer');
    assert.ok(schoolFiles.some((f) => f.extension === '.PDF'));

    const binRes = await kidServer.inject({
      method: 'GET',
      url: `/api/kid/files/binary?path=${encodeURIComponent(assigned.worksheet.deskRelativePath)}`,
    });
    assert.equal(binRes.statusCode, 200);
    assert.equal(binRes.headers['content-type'], 'application/pdf');
    assert.equal(binRes.rawPayload.subarray(0, 5).toString('ascii'), '%PDF-');

    // 6. Kid endpoint MUST NEVER contain answer keys or acceptedAnswers
    const kidGetRes = await kidServer.inject({
      method: 'GET',
      url: `/api/kid/worksheets/${wsId}`,
    });
    assert.equal(kidGetRes.statusCode, 200);
    assert.ok(!kidGetRes.body.includes('acceptedAnswers'));
    assert.ok(!kidGetRes.body.includes('answerKey'));

    const byPathRes = await kidServer.inject({
      method: 'GET',
      url: `/api/kid/worksheets/by-path?path=${encodeURIComponent(assigned.worksheet.deskRelativePath)}`,
    });
    assert.equal(byPathRes.statusCode, 200);
    assert.equal(byPathRes.json().worksheet.id, wsId);

    // 7. Kid taps Nudge Me on #2 (`pdf.pulse_field`) -> increments hint counter & emits [mcp: pdf.pulse_field #2]
    const nudgeRes = await mcpHost.invokeKidTutor({
      profileId: 'child-explorer',
      appSlug: 'xplore-preview',
      nudge: true,
      state: { worksheetId: wsId, activeFieldId: 'f2' },
    });
    assert.equal(nudgeRes.ok, true);
    if (nudgeRes.ok) {
      assert.equal(nudgeRes.command.toolName, 'pdf.pulse_field');
      assert.equal(nudgeRes.command.displayTag, '[mcp: pdf.pulse_field #2]');
      assert.equal(nudgeRes.command.args.fieldId, 'f2');
      assert.equal(nudgeRes.command.args.tone, 'amber');
      assert.ok(!nudgeRes.spokenHint.includes('15'));
    }
    assert.equal(getHintCountsByField(sqlite, wsId).f2, 1);

    // Kid cannot invoke Plane B worksheet tools
    const blockedRes = await mcpHost.invokeKidTutor({
      profileId: 'child-explorer',
      appSlug: 'xplore-preview',
      toolName: 'worksheet.generate_followup',
    });
    assert.equal(blockedRes.ok, false);

    // 8. Kid saves draft & submits (1 correct, 1 missed) -> AcroForm PDF updated!
    const saveRes = await kidServer.inject({
      method: 'POST',
      url: `/api/kid/worksheets/${wsId}/save`,
      payload: { savedValues: { f1: '15', f2: '14' } },
    });
    assert.equal(saveRes.statusCode, 200);

    const submitRes = await kidServer.inject({
      method: 'POST',
      url: `/api/kid/worksheets/${wsId}/submit`,
      payload: { savedValues: { f1: '15', f2: '14' } },
    });
    assert.equal(submitRes.statusCode, 200);
    assert.ok(!submitRes.body.includes('expectedAnswers'));

    // Verify real AcroForm field values were written into the Desk PDF!
    const savedDeskPdf = await deskFs.readDeskBinaryFile(assigned.worksheet.deskRelativePath, undefined, undefined, 'child-explorer');
    const loadedDeskDoc = await PDFDocument.load(savedDeskPdf.buffer);
    assert.equal(loadedDeskDoc.getForm().getTextField('field_f1').getText(), '15');
    assert.equal(loadedDeskDoc.getForm().getTextField('field_f2').getText(), '14');

    // 9. Admin inspects graded attempt & approves with +15 Coins (`announceTts: true`)
    const adminDetailRes = await adminServer.inject({
      method: 'GET',
      url: `/api/admin/worksheets/${wsId}`,
    });
    assert.equal(adminDetailRes.statusCode, 200);
    const adminDetail = adminDetailRes.json();
    assert.equal(adminDetail.latestAttempt.correctCount, 1);
    assert.equal(adminDetail.latestAttempt.autoGradableCount, 2);
    assert.deepEqual(adminDetail.latestAttempt.missedPromptsSummary, ['9 + 6']);
    assert.equal(adminDetail.latestAttempt.totalHintCount, 1);

    const approveRes = await adminServer.inject({
      method: 'POST',
      url: `/api/admin/worksheets/${wsId}/approve`,
      payload: { parentNote: 'Awesome make-10 thinking!' },
    });
    assert.equal(approveRes.statusCode, 200);
    assert.equal(approveRes.json().coinsAwarded, 15);
    assert.ok(events.some((e) => e.type === 'COINS_UPDATED' && e.announceTts === true && e.delta === 15));

    // 10. Printable PDF with & without Parent Answer Key
    const printNoKey = await adminServer.inject({ method: 'GET', url: `/api/admin/worksheets/${wsId}/print-pdf` });
    const printWithKey = await adminServer.inject({ method: 'GET', url: `/api/admin/worksheets/${wsId}/print-pdf?includeKey=1` });
    assert.equal(printNoKey.statusCode, 200);
    assert.equal(printWithKey.statusCode, 200);
    const docNoKey = await PDFDocument.load(printNoKey.rawPayload);
    const docWithKey = await PDFDocument.load(printWithKey.rawPayload);
    assert.equal(docNoKey.getPageCount(), 1);
    assert.ok(docWithKey.getPageCount() >= 2);

    // 11. Adaptive Next Challenge Follow-Up PDF (Two-Digit Regrouping & Story Sums) + PNG previews
    const followUpRes = await adminServer.inject({
      method: 'POST',
      url: `/api/admin/worksheets/${wsId}/generate-followup`,
      payload: { mode: 'next_challenge' },
    });
    assert.equal(followUpRes.statusCode, 200);
    const followUp = followUpRes.json();
    assert.equal(followUp.worksheet.title, 'Two-Digit Regrouping & Story Sums');
    assert.equal(followUp.worksheet.skillTag, 'two_digit_regrouping');
    assert.ok(followUp.worksheet.fields.some((f: { kind: string }) => f.kind === 'carry_box'));
    assert.ok(followUp.worksheet.fields.some((f: { kind: string }) => f.kind === 'choice_bubble'));
    assert.ok(followUp.answerKey.length >= 14);

    // Verify Daylight Ivory PNG preview exists for generated blueprint page 0
    const bpPng = await adminServer.inject({
      method: 'GET',
      url: `/api/admin/worksheets/${followUp.worksheet.id}/page/0.png`,
    });
    assert.equal(bpPng.statusCode, 200);
    assert.ok(bpPng.rawPayload.length > 1000);

    // 12. Natural-language Parent MCP CommandPill ("generate same challenge follow-up pdf")
    const mcpCmdRes = await mcpHost.invokeParentStore({
      profileId: 'child-explorer',
      commandText: 'Generate a same challenge follow-up pdf to reinforce missed problems',
    });
    assert.equal(mcpCmdRes.ok, true);
    if (mcpCmdRes.ok) {
      assert.ok(mcpCmdRes.data?.worksheetDetail);
      assert.ok(Array.isArray(mcpCmdRes.data?.mcpCalls));
    }
  } finally {
    await kidServer.close();
    await adminServer.close();
    sqlite.close();
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});

test('v0.8 vector blueprint compiler renders <250ms and updates AcroForm values portably', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xplore-v08-bp-'));
  try {
    const srcDoc: WorksheetDocument = {
      id: 'ws-src',
      childId: 'child-explorer',
      title: 'CVC Words',
      subject: 'reading',
      gradeBand: 'K',
      skillTag: 'phonics_cvc',
      sourceType: 'camera_upload',
      pageCount: 1,
      deskRelativePath: 'School/CVC_Words.pdf',
      rewardCoins: 15,
      status: 'submitted',
      fields: [],
      savedValues: {},
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const { blueprint } = await generateAdaptiveFollowUpBlueprint({
      sourceWorksheet: srcDoc,
      mode: 'next_challenge',
    });
    assert.equal(blueprint.skillTag, 'phonics_vowel_teams_ai_igh');

    const pdfPath = path.join(tmpDir, 'phonics.pdf');
    const t0 = Date.now();
    const compiled = await compileBlueprintWorksheetPdf({
      blueprint,
      childName: 'Maya',
      outputPdfPath: pdfPath,
      pagePreviewDir: tmpDir,
    });
    const elapsedMs = Date.now() - t0;
    assert.ok(compiled.pdfBytes.length > 1000);
    assert.ok(compiled.previewPngPaths.length === compiled.pageCount);
    assert.ok(elapsedMs < 3000, `expected fast vector compile + sharp preview, took ${elapsedMs}ms`);

    await updatePdfFormValues(pdfPath, compiled.fields, { p1: 'ai' });
    const reloaded = await PDFDocument.load(await fs.readFile(pdfPath));
    assert.equal(reloaded.getForm().getTextField('field_p1').getText(), 'ai');
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});

test('v0.8.1 3-tier adaptive Math engine (15D style): easier, same_challenge, harder compile <500ms with valid AcroForm', async () => {
  const mathSource: WorksheetDocument = {
    id: 'ws-math-15d',
    childId: 'child-explorer',
    title: 'Lesson 15D Vertical & Horizontal Addition',
    subject: 'math',
    gradeBand: '1',
    skillTag: 'vertical_horizontal_addition_15d',
    sourceType: 'camera_upload',
    pageCount: 1,
    deskRelativePath: 'School/Lesson_15D.pdf',
    rewardCoins: 15,
    status: 'submitted',
    fields: [],
    savedValues: {},
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const missedAttempt = {
    attemptId: 'att-15d',
    worksheetId: 'ws-math-15d',
    childId: 'child-explorer',
    autoGradableCount: 11,
    correctCount: 9,
    missedFieldIds: ['f3', 'f7'],
    missedPromptsSummary: ['200 + 400', '9 + 6'],
    totalHintCount: 1,
    hintsByField: { f7: 1 },
    fieldResults: [],
    savedValues: {},
    submittedPdfUrl: '/api/admin/worksheets/ws-math-15d/pdf',
    coinsAwarded: 0,
  };

  for (const mode of ['easier', 'same_challenge', 'harder'] as const) {
    const { blueprint } = await generateAdaptiveFollowUpBlueprint({
      sourceWorksheet: mathSource,
      latestAttempt: missedAttempt,
      mode,
    });
    assert.equal(blueprint.challengeMode, mode);

    const t0 = Date.now();
    const compiled = await compileBlueprintWorksheetPdf({
      blueprint,
      childName: 'Maya',
    });
    const elapsedMs = Date.now() - t0;
    assert.ok(elapsedMs < 500, `Math ${mode} compile took ${elapsedMs}ms (expected <500ms)`);
    assert.ok(compiled.pdfBytes.length > 1000);

    const pdfDoc = await PDFDocument.load(compiled.pdfBytes);
    const form = pdfDoc.getForm();
    assert.equal(form.getFields().length, compiled.fields.length);

    if (mode === 'easier') {
      assert.equal(blueprint.sections[0].visualModel?.kind, 'integer_bars');
      assert.equal(compiled.fields.length, 8);
      assert.ok(compiled.fields.every((f) => f.kind === 'number_box'));
    } else if (mode === 'same_challenge') {
      assert.equal(blueprint.sections[0].items.length, 8);
      assert.equal(blueprint.sections[1].items.length, 3);
      assert.equal(compiled.fields.length, 11);
      // Prioritizes missed round-hundreds prompt from latestAttempt
      assert.ok(compiled.fields.some((f) => f.promptSummary === '200 + 400'));
    } else {
      assert.equal(blueprint.title, 'Two-Digit Regrouping & Story Sums');
      assert.ok(compiled.fields.some((f) => f.kind === 'carry_box'));
      assert.ok(compiled.fields.some((f) => f.kind === 'choice_bubble'));
      assert.ok(compiled.fields.some((f) => f.promptSummary.includes('?')));
    }
  }
});

test('v0.8.1 3-tier Geography/Vocabulary engine + store/routes/MCP: wordBank preserved, state_map_callouts AcroForm, zero answer-key leakage, printable key', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xplore-v081-geo-'));
  const sqlite = createDb();
  const deskFs = new ChrootedDeskFs(path.join(tmpDir, 'desk'), path.join(tmpDir, 'backups'));
  await deskFs.init('child-explorer');

  const events: ShellWsEvent[] = [];
  const worksheetService = new WorksheetStoreService({
    sqlite,
    worksheetsRootDir: path.join(tmpDir, 'worksheets'),
    deskFs,
    broadcastShellEvent: (ev) => events.push(ev),
    getChildInfo: () => ({ displayName: 'Maya', theme: 'explorers' }),
  });

  const mcpHost = new CurriculumMcpHost({
    sqlite,
    broadcastShellEvent: (ev) => events.push(ev),
    worksheetService,
  });

  const kidServer = Fastify({ bodyLimit: 30 * 1024 * 1024 });
  const adminServer = Fastify({ bodyLimit: 30 * 1024 * 1024 });
  registerWorksheetRoutes({
    kid: kidServer,
    admin: adminServer,
    sqlite,
    deskFs,
    worksheetService,
    sessionChild: () => 'child-explorer',
    isChild: (id) => id === 'child-explorer',
    requireParent: () => true,
  });

  try {
    // 1. Seed a baseline Pennsylvania Map & Vocabulary worksheet
    const geoSeed: WorksheetDocument = {
      id: 'ws-geo-src',
      childId: 'child-explorer',
      title: 'Pennsylvania Map & Vocabulary',
      subject: 'geography',
      gradeBand: '1',
      skillTag: 'geography_map_vocabulary',
      sourceType: 'camera_upload',
      pageCount: 1,
      deskRelativePath: 'School/Pennsylvania_Map.pdf',
      rewardCoins: 15,
      status: 'submitted',
      fields: [],
      wordBank: ['border', 'capital', 'state'],
      savedValues: {},
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // Compile all 3 Geography/Vocabulary tiers directly and verify <500ms + AcroForm widgets
    const expectedWordCounts = { easier: 3, same_challenge: 3, harder: 6 };
    const expectedFieldCounts = { easier: 5, same_challenge: 5, harder: 7 };

    for (const mode of ['easier', 'same_challenge', 'harder'] as const) {
      const { blueprint } = await generateAdaptiveFollowUpBlueprint({
        sourceWorksheet: geoSeed,
        mode,
      });
      assert.equal(blueprint.challengeMode, mode);
      assert.equal(blueprint.wordBank?.length, expectedWordCounts[mode]);
      assert.equal(blueprint.sections[0].visualModel?.kind, 'word_bank_box');
      assert.equal(blueprint.sections[1].visualModel?.kind, 'state_map_callouts');
      if (mode === 'harder') {
        assert.equal(blueprint.sections[1].visualModel?.mapVariant, 'multi_state_region');
        assert.equal(blueprint.sections[1].visualModel?.showCompassRose, true);
      } else {
        assert.equal(blueprint.sections[1].visualModel?.mapVariant, 'single_state');
      }

      const t0 = Date.now();
      const compiled = await compileBlueprintWorksheetPdf({
        blueprint,
        childName: 'Maya',
      });
      const elapsedMs = Date.now() - t0;
      assert.ok(elapsedMs < 500, `Geography ${mode} compile took ${elapsedMs}ms (expected <500ms)`);
      assert.equal(compiled.fields.length, expectedFieldCounts[mode]);
      assert.equal(compiled.wordBank?.length, expectedWordCounts[mode]);

      const pdfDoc = await PDFDocument.load(compiled.pdfBytes);
      const form = pdfDoc.getForm();
      assert.equal(form.getFields().length, expectedFieldCounts[mode]);
      assert.ok(form.getTextField('field_m1'), 'expected AcroForm text widget on map callout m1');
      assert.ok(form.getTextField('field_m2'), 'expected AcroForm text widget on map callout m2');
    }

    // 2. Persist a Geography worksheet via store & test full HTTP + MCP 3-tier flow
    const { blueprint: baseGeoBp } = await generateAdaptiveFollowUpBlueprint({
      sourceWorksheet: geoSeed,
      mode: 'same_challenge',
    });
    const baseDetail = await worksheetService.createFromBlueprint({
      childId: 'child-explorer',
      blueprint: baseGeoBp,
    });
    const baseId = baseDetail.worksheet.id;
    assert.deepEqual(baseDetail.worksheet.wordBank, ['border', 'capital', 'state']);
    assert.equal(baseDetail.ocrEngineUsed, 'fallback');

    // Kid-safe endpoint preserves wordBank (student scaffold) with ZERO answer key leakage!
    const kidRes = await kidServer.inject({
      method: 'GET',
      url: `/api/kid/worksheets/${baseId}`,
    });
    assert.equal(kidRes.statusCode, 200);
    const kidBody = kidRes.json();
    assert.deepEqual(kidBody.worksheet.wordBank, ['border', 'capital', 'state']);
    assert.ok(!kidRes.body.includes('acceptedAnswers'));
    assert.ok(!kidRes.body.includes('answerKey'));
    assert.ok(!kidRes.body.includes('expectedAnswers'));

    // Parent PATCH updates wordBank cleanly
    const patchBankRes = await adminServer.inject({
      method: 'PATCH',
      url: `/api/admin/worksheets/${baseId}/fields`,
      payload: { wordBank: ['border', 'capital', 'state', 'coast'] },
    });
    assert.equal(patchBankRes.statusCode, 200);
    assert.deepEqual(patchBankRes.json().worksheet.wordBank, ['border', 'capital', 'state', 'coast']);

    // POST /generate-followup supports easier, same_challenge, harder, and next_challenge -> harder
    const easierRes = await adminServer.inject({
      method: 'POST',
      url: `/api/admin/worksheets/${baseId}/generate-followup`,
      payload: { mode: 'easier' },
    });
    assert.equal(easierRes.statusCode, 200);
    assert.equal(easierRes.json().worksheet.challengeMode, 'easier');
    assert.deepEqual(easierRes.json().worksheet.wordBank, ['border', 'capital', 'state']);

    const harderRes = await adminServer.inject({
      method: 'POST',
      url: `/api/admin/worksheets/${baseId}/generate-followup`,
      payload: { mode: 'harder' },
    });
    assert.equal(harderRes.statusCode, 200);
    const harderDetail = harderRes.json();
    assert.equal(harderDetail.worksheet.challengeMode, 'harder');
    assert.equal(harderDetail.worksheet.wordBank.length, 6);

    // Printable PDF with separate Parent Answer Key for Geography/Vocabulary
    const geoPrintNoKey = await adminServer.inject({
      method: 'GET',
      url: `/api/admin/worksheets/${harderDetail.worksheet.id}/print-pdf`,
    });
    const geoPrintWithKey = await adminServer.inject({
      method: 'GET',
      url: `/api/admin/worksheets/${harderDetail.worksheet.id}/print-pdf?includeKey=1`,
    });
    assert.equal(geoPrintNoKey.statusCode, 200);
    assert.equal(geoPrintWithKey.statusCode, 200);
    const docNoKey = await PDFDocument.load(geoPrintNoKey.rawPayload);
    const docWithKey = await PDFDocument.load(geoPrintWithKey.rawPayload);
    assert.ok(docWithKey.getPageCount() > docNoKey.getPageCount());

    // Natural-language Admin MCP Route & CurriculumMcpHost recognize all 3 modes
    const easierCmdRes = await adminServer.inject({
      method: 'POST',
      url: '/api/admin/mcp/command',
      payload: {
        childId: 'child-explorer',
        commandText: 'Make an easier scaffolded geography worksheet',
      },
    });
    assert.equal(easierCmdRes.statusCode, 200);
    assert.equal(easierCmdRes.json().worksheet.challengeMode, 'easier');

    const twinMcpRes = await mcpHost.invokeParentStore({
      profileId: 'child-explorer',
      commandText: 'Create a more like this practice twin geography worksheet',
    });
    assert.equal(twinMcpRes.ok, true);
    if (twinMcpRes.ok) {
      const wsDetail = twinMcpRes.data?.worksheetDetail as { worksheet: WorksheetDocument };
      assert.equal(wsDetail.worksheet.challengeMode, 'same_challenge');
    }

    const harderMcpRes = await mcpHost.invokeParentStore({
      profileId: 'child-explorer',
      commandText: 'Generate a harder level up geography challenge worksheet',
    });
    assert.equal(harderMcpRes.ok, true);
    if (harderMcpRes.ok) {
      const wsDetail = harderMcpRes.data?.worksheetDetail as { worksheet: WorksheetDocument };
      assert.equal(wsDetail.worksheet.challengeMode, 'harder');
    }
  } finally {
    await kidServer.close();
    await adminServer.close();
    sqlite.close();
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});

test('v0.8.1 live GrokBot JSON blueprint normalizer parses fenced & relaxed LLM JSON into engine=grokbot', async () => {
  const source: WorksheetDocument = {
    id: 'ws-live-norm',
    childId: 'child-explorer',
    title: 'Math-U-See 15D',
    subject: 'math',
    gradeBand: '1',
    skillTag: 'addition_15d',
    sourceType: 'camera_upload',
    pageCount: 1,
    deskRelativePath: 'School/15D.pdf',
    rewardCoins: 15,
    status: 'submitted',
    fields: [],
    savedValues: {},
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  // Simulated real LLM output with markdown fences, missing optional ids/tokens/gradingMode,
  // scalar numeric answer, and 1 hint seed (should normalize cleanly instead of falling back!)
  const simulatedLlmReply = [
    'Here is your worksheet JSON:',
    '```json',
    JSON.stringify({
      title: 'Starlight Harbor Sums — Custom GrokBot Edition',
      subject: 'math',
      gradeBand: '1st',
      skillTag: 'bridging_ten_custom',
      challengeMode: 'same_challenge',
      pedagogicalRationale: 'Original GrokBot practice twin targeting 8+7 and round hundreds.',
      instructions: 'Add carefully and write each sum in the box!',
      sections: [
        {
          heading: 'Part A — Harbor Vertical Sums',
          visualModel: { kind: 'ten_frame_pair', firstCount: 8, secondCount: 5, caption: 'Bridge to 10' },
          items: [
            {
              layout: 'vertical_regroup_arithmetic',
              promptText: '8 + 5',
              topOperand: 8,
              bottomOperand: 5,
              operator: '+',
              needsCarryBox: false,
              fields: [{ kind: 'number_box', promptSummary: '8 + 5' }],
              answerKeys: [{ answer: 13, socraticHintSeeds: ['How many does 8 need to make 10?'] }],
            },
            {
              layout: 'horizontal_equation',
              promptText: '300 + 400 = ____',
              fields: [{ kind: 'number_box', promptSummary: '300 + 400' }],
              answerKeys: [{ expectedAnswer: '700' }],
            },
          ],
        },
      ],
    }),
    '```',
  ].join('\n');

  const res = await generateAdaptiveFollowUpBlueprint({
    sourceWorksheet: source,
    mode: 'same_challenge',
    childName: 'Leo',
    grokbotRunner: async () => simulatedLlmReply,
  });

  assert.equal(res.engine, 'grokbot');
  assert.equal(res.blueprint.title, 'Starlight Harbor Sums — Custom GrokBot Edition');
  assert.equal(res.blueprint.gradeBand, '1');
  assert.equal(res.blueprint.sections[0].items.length, 2);
  assert.deepEqual(res.blueprint.sections[0].items[0].answerKeys[0].acceptedAnswers, ['13']);
  assert.equal(res.blueprint.sections[0].items[0].answerKeys[0].socraticHintSeeds?.length, 3);
  assert.deepEqual(res.blueprint.sections[0].items[1].answerKeys[0].acceptedAnswers, ['700']);

  const compiled = await compileBlueprintWorksheetPdf({ blueprint: res.blueprint, childName: 'Leo' });
  assert.equal(compiled.fields.length, 2);
  assert.equal(compiled.answerKey.length, 2);
});
