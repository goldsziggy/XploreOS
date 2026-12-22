import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import Fastify from 'fastify';
import Database from 'better-sqlite3';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import {
  WorksheetSmartSparkSchema,
  type ShellWsEvent,
  type WorksheetBlueprint,
} from '@xploreos/shared';
import { ChrootedDeskFs } from './desk-fs.js';
import { ensureHomeschoolSchema, loadChecklist } from './homeschool.js';
import { ensureCurriculumSchema, enrollCourse } from './curriculum-store.js';
import { ensureLearningSchema } from './learning-store.js';
import { CurriculumMcpHost } from './curriculum-mcp.js';
import { compileBlueprintWorksheetPdf } from './worksheet-pdf-builder.js';
import {
  generateWorksheetFromPrompt,
  getSmartSparksForChild,
  refineWorksheetBlueprint,
} from './worksheet-generator.js';
import {
  WorksheetStoreService,
  ensureWorksheetSchema,
  listWorksheetsKidSafe,
  promoteQueuedWorksheetsForToday,
} from './worksheet-store.js';
import { registerWorksheetRoutes } from './worksheet-routes.js';

function createDb() {
  const sqlite = new Database(':memory:');
  ensureLearningSchema(sqlite);
  ensureHomeschoolSchema(sqlite);
  ensureCurriculumSchema(sqlite);
  ensureWorksheetSchema(sqlite);
  return sqlite;
}

async function createSyntheticPhotoPng(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="850" height="1100" viewBox="0 0 850 1100">
    <rect width="850" height="1100" fill="#FAF7F0"/>
    <text x="80" y="120" font-family="DejaVu Sans, Arial, sans-serif" font-size="34" font-weight="bold" fill="#18181B">Math Warm-Up</text>
    <text x="90" y="260" font-family="DejaVu Sans, Arial, sans-serif" font-size="30" fill="#18181B">1. 8 + 7 =</text>
    <text x="90" y="360" font-family="DejaVu Sans, Arial, sans-serif" font-size="30" fill="#18181B">2. 9 + 6 =</text>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

test('v0.9 getSmartSparksForChild returns grade defaults for empty profile and telemetry sparks when populated', () => {
  const sqlite = createDb();
  try {
    // 1. Brand-new empty profile -> always 3–4 valid sparks
    const emptySparks = getSmartSparksForChild(sqlite, 'child-fresh');
    assert.ok(emptySparks.length >= 3 && emptySparks.length <= 4, `expected 3-4 sparks, got ${emptySparks.length}`);
    for (const sp of emptySparks) {
      assert.doesNotThrow(() => WorksheetSmartSparkSchema.parse(sp));
    }

    // 2. Populate missed attempts + active curriculum courses + weak typing keys
    sqlite
      .prepare(
        `INSERT INTO worksheets (
          id, child_id, title, subject, grade_band, skill_tag, source_type,
          page_count, desk_relative_path, reward_coins, status, fields_json,
          saved_values_json, storage_dir, pdf_path, created_at, updated_at
        ) VALUES ('ws-prev', 'child-leo', 'Make 10 Practice', 'math', '1', 'addition_bridging_ten', 'grokbot_generated',
          1, 'School/Make10.pdf', 15, 'submitted', '[]', '{}', '/tmp', '/tmp/a.pdf', '2026-10-01T10:00:00Z', '2026-10-01T10:00:00Z')`
      )
      .run();
    sqlite
      .prepare(
        `INSERT INTO worksheet_attempts (
          attempt_id, worksheet_id, child_id, auto_gradable_count, correct_count,
          missed_field_ids_json, missed_prompts_json, total_hint_count, hints_by_field_json,
          field_results_json, saved_values_json, submitted_pdf_path, submitted_at, coins_awarded
        ) VALUES ('att-1', 'ws-prev', 'child-leo', 10, 8, '["m1","m2"]', '["8 + 7","9 + 6"]', 1, '{}', '[]', '{}', '/tmp/s.pdf', '2026-10-01T11:00:00Z', 0)`
      )
      .run();

    // Enroll Math-U-See Alpha at Lesson 15 (14 completed) + Geography Sharpeners
    enrollCourse(sqlite, 'child-leo', { courseId: 'cat-math-u-see-alpha' });
    sqlite
      .prepare(`UPDATE child_course_enrollments SET completed_units = 14 WHERE profile_id = 'child-leo' AND slug = 'math-u-see-alpha'`)
      .run();
    enrollCourse(sqlite, 'child-leo', { courseId: 'cat-skill-sharpeners-geography-1' });

    // Seed weak typing keys: e, r, t
    const now = Date.now();
    const insKey = sqlite.prepare(
      `INSERT INTO typing_key_stats (profile_id, key, attempts, errors, median_ms, recent_ms_json, updated_at)
       VALUES (?, ?, ?, ?, ?, '[]', ?)`
    );
    insKey.run('child-leo', 'e', 20, 8, 520, now);
    insKey.run('child-leo', 'r', 20, 6, 480, now);
    insKey.run('child-leo', 't', 20, 5, 440, now);
    insKey.run('child-leo', 'a', 20, 1, 180, now);

    const sparks = getSmartSparksForChild(sqlite, 'child-leo');
    assert.ok(sparks.length >= 3 && sparks.length <= 4);
    assert.ok(
      sparks.some(
        (s) =>
          s.category === 'missed_items' &&
          s.label.includes('8+7') &&
          s.recommendedVisualModel === 'ten_frame' &&
          s.defaultLength === 10
      ),
      'expected missed sums spark with ten_frame'
    );
    assert.ok(
      sparks.some((s) => s.category === 'active_curriculum' && s.label.includes('L15')),
      'expected Math-U-See Alpha L15 curriculum spark'
    );
    assert.ok(
      sparks.some(
        (s) =>
          s.category === 'weak_keys' &&
          s.label.toLowerCase().includes('e') &&
          s.recommendedVisualModel === 'word_bank'
      ),
      'expected weak spelling keys spark'
    );
  } finally {
    sqlite.close();
  }
});

test('v0.9 generateWorksheetFromPrompt handles 5/10/15 lengths, visual models, constraints, and Pause AI offline fallback', async () => {
  let grokbotInvoked = false;

  // 1. Pause AI ON -> strictly skips grokbotRunner, respects length=5, ten_frame, dinosaur, no subtraction
  const res5 = await generateWorksheetFromPrompt({
    request: {
      childId: 'child-leo',
      prompt: '5-problem dinosaur Make-10 addition worksheet (8+7, 9+6), no subtraction!',
      length: 5,
      visualModel: 'ten_frame',
      rewardCoins: 15,
    },
    childName: 'Leo',
    ageTheme: 'explorers',
    aiPaused: true,
    grokbotRunner: async () => {
      grokbotInvoked = true;
      return '{}';
    },
  });
  assert.equal(grokbotInvoked, false, 'Pause AI must NOT call grokbotRunner');
  assert.equal(res5.engine, 'blueprint');
  assert.ok(res5.blueprint.title.toLowerCase().includes('dinosaur'));
  assert.equal(res5.blueprint.sections[0].visualModel?.kind, 'ten_frame_pair');
  const allItems5 = res5.blueprint.sections.flatMap((s) => s.items);
  assert.equal(allItems5.length, 5);
  assert.ok(allItems5.every((it) => it.operator !== '-' && !/\d+\s*-\s*\d+/.test(it.promptText)));

  const compiled5 = await compileBlueprintWorksheetPdf({ blueprint: res5.blueprint, childName: 'Leo' });
  const pdf5 = await PDFDocument.load(compiled5.pdfBytes);
  assert.equal(pdf5.getForm().getFields().length, compiled5.fields.length);

  // 2. Length 10 + number_line visual model
  const res10 = await generateWorksheetFromPrompt({
    request: {
      childId: 'child-leo',
      prompt: '10-problem number line addition hops, no subtraction',
      length: 10,
      visualModel: 'number_line',
    },
    childName: 'Leo',
    aiPaused: true,
  });
  assert.equal(res10.blueprint.sections[0].visualModel?.kind, 'number_line_hops');
  assert.equal(res10.blueprint.sections.flatMap((s) => s.items).length, 10);
  const compiled10 = await compileBlueprintWorksheetPdf({ blueprint: res10.blueprint, childName: 'Leo' });
  const pdf10 = await PDFDocument.load(compiled10.pdfBytes);
  assert.equal(pdf10.getForm().getFields().length, compiled10.fields.length);

  // 3. Length 15 + state_map geography visual model
  const res15 = await generateWorksheetFromPrompt({
    request: {
      childId: 'child-leo',
      prompt: '15-item Texas state map and geography vocabulary worksheet',
      length: 15,
      visualModel: 'state_map',
    },
    childName: 'Leo',
    aiPaused: true,
  });
  assert.equal(res15.blueprint.subject, 'geography');
  assert.equal(res15.blueprint.sections.flatMap((s) => s.items).length, 15);
  assert.ok(res15.blueprint.sections.some((s) => s.visualModel?.kind === 'state_map_callouts'));
  assert.ok(res15.blueprint.sections.some((s) => s.visualModel?.kind === 'word_bank_box'));
  const compiled15 = await compileBlueprintWorksheetPdf({ blueprint: res15.blueprint, childName: 'Leo' });
  const pdf15 = await PDFDocument.load(compiled15.pdfBytes);
  assert.equal(pdf15.getForm().getFields().length, compiled15.fields.length);
});

test('v0.9 refineWorksheetBlueprint supports easier, harder, add_visual_svg, remake_vector, and "Swap #4 — no subtraction yet"', async () => {
  // Start with a 5-problem subtraction blueprint
  const baseGen = await generateWorksheetFromPrompt({
    request: {
      childId: 'child-leo',
      prompt: '5-problem subtraction practice worksheet',
      length: 5,
      visualModel: 'ten_frame',
    },
    aiPaused: true,
  });
  const baseBp = baseGen.blueprint;
  const baseItems = baseBp.sections.flatMap((s) => s.items);
  assert.ok(baseItems.some((it) => it.operator === '-'), 'expected subtraction items in seed blueprint');
  const origItem4Prompt = baseItems.find((it) => it.number === 4)?.promptText;

  const dummyDoc = {
    id: 'ws-ref',
    childId: 'child-leo',
    title: baseBp.title,
    subject: baseBp.subject,
    gradeBand: baseBp.gradeBand,
    skillTag: baseBp.skillTag,
    sourceType: 'grokbot_generated' as const,
    pageCount: 1,
    deskRelativePath: 'School/Test.pdf',
    rewardCoins: 15,
    status: 'draft_confirm' as const,
    fields: [],
    savedValues: {},
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  // Free-text: "Swap #4 — no subtraction yet"
  const swapped = await refineWorksheetBlueprint({
    existingBlueprint: baseBp,
    existingWorksheet: dummyDoc,
    existingAnswerKey: [],
    request: {
      worksheetId: 'ws-ref',
      tweakPrompt: 'Swap #4 — no subtraction yet',
    },
    aiPaused: true,
  });
  const swappedItems = swapped.blueprint.sections.flatMap((s) => s.items);
  assert.ok(swappedItems.every((it) => it.operator === '+'), 'all subtraction items must be converted to addition');
  const newItem4 = swappedItems.find((it) => it.number === 4)!;
  assert.notEqual(newItem4.promptText, origItem4Prompt);
  assert.equal(
    Number(newItem4.answerKeys[0].acceptedAnswers[0]),
    (newItem4.topOperand ?? 0) + (newItem4.bottomOperand ?? 0)
  );

  // Quick chip: harder -> adds regrouping carry_box & word problem
  const harder = await refineWorksheetBlueprint({
    existingBlueprint: swapped.blueprint,
    existingWorksheet: dummyDoc,
    existingAnswerKey: [],
    request: { worksheetId: 'ws-ref', quickChip: 'harder' },
    aiPaused: true,
  });
  assert.equal(harder.blueprint.challengeMode, 'harder');
  const harderFields = harder.blueprint.sections.flatMap((s) => s.items.flatMap((i) => i.fields));
  assert.ok(harderFields.some((f) => f.kind === 'carry_box'), 'harder chip should introduce regrouping carry_box');

  // Quick chip: easier -> lowers operands and attaches scaffold
  const easier = await refineWorksheetBlueprint({
    existingBlueprint: harder.blueprint,
    existingWorksheet: dummyDoc,
    existingAnswerKey: [],
    request: { worksheetId: 'ws-ref', quickChip: 'easier' },
    aiPaused: true,
  });
  assert.equal(easier.blueprint.challengeMode, 'easier');
  assert.equal(easier.blueprint.sections[0].visualModel?.kind, 'ten_frame_pair');

  // Quick chip: add_visual_svg -> guarantees a visual model
  const strippedBp: WorksheetBlueprint = {
    ...easier.blueprint,
    sections: easier.blueprint.sections.map((s) => ({ heading: s.heading, items: s.items })),
  };
  const withVisual = await refineWorksheetBlueprint({
    existingBlueprint: strippedBp,
    existingWorksheet: dummyDoc,
    existingAnswerKey: [],
    request: { worksheetId: 'ws-ref', quickChip: 'add_visual_svg' },
    aiPaused: true,
  });
  assert.ok(withVisual.blueprint.sections[0].visualModel, 'add_visual_svg must attach a vector visualModel');

  // Quick chip: remake_vector on a camera upload WITHOUT blueprint_json
  const remade = await refineWorksheetBlueprint({
    existingBlueprint: null,
    existingWorksheet: {
      ...dummyDoc,
      title: 'Photo Scan Addition',
      sourceType: 'camera_upload',
      fields: [
        { id: 'f1', index: 1, page: 0, kind: 'number_box', rectPct: { x: 0.2, y: 0.2, w: 0.1, h: 0.05 }, promptSummary: '8 + 7', tabOrder: 0 },
        { id: 'f2', index: 2, page: 0, kind: 'number_box', rectPct: { x: 0.2, y: 0.3, w: 0.1, h: 0.05 }, promptSummary: '9 + 6', tabOrder: 1 },
      ],
    },
    existingAnswerKey: [
      { fieldId: 'f1', acceptedAnswers: ['15'], gradingMode: 'exact_number' },
      { fieldId: 'f2', acceptedAnswers: ['15'], gradingMode: 'exact_number' },
    ],
    request: { worksheetId: 'ws-ref', quickChip: 'remake_vector' },
    aiPaused: true,
  });
  assert.ok(remade.blueprint.title.includes('Vector Edition'));
  assert.equal(remade.blueprint.sections[0].items.length, 2);
  assert.ok(remade.blueprint.sections[0].visualModel);
});

test('v0.9 full REST + SQLite lifecycle: sparks, generate, refine, all 4 delivery modes, clone, progress WS, MCP fast-track, and zero answer-key leakage', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xplore-v09-ws-'));
  const sqlite = createDb();
  const deskFs = new ChrootedDeskFs(path.join(tmpDir, 'desk'), path.join(tmpDir, 'backups'));
  await deskFs.init('child-leo');
  await deskFs.init('child-maya');

  const events: ShellWsEvent[] = [];
  const worksheetService = new WorksheetStoreService({
    sqlite,
    worksheetsRootDir: path.join(tmpDir, 'worksheets'),
    deskFs,
    broadcastShellEvent: (ev) => events.push(ev),
    getChildInfo: (id) =>
      id === 'child-maya'
        ? { displayName: 'Maya', theme: 'little' }
        : { displayName: 'Leo', theme: 'explorers' },
    isAiPaused: () => true,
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
    sessionChild: () => 'child-leo',
    isChild: (id) => id === 'child-leo' || id === 'child-maya',
    requireParent: () => true,
  });

  try {
    // 1. GET /api/admin/worksheets/sparks
    const sparksRes = await adminServer.inject({
      method: 'GET',
      url: '/api/admin/worksheets/sparks?childId=child-leo',
    });
    assert.equal(sparksRes.statusCode, 200);
    assert.ok(sparksRes.json().sparks.length >= 3);

    // 2. POST /api/admin/worksheets/generate (draft_confirm, NOT visible in kid list yet!)
    const genRes = await adminServer.inject({
      method: 'POST',
      url: '/api/admin/worksheets/generate',
      payload: {
        childId: 'child-leo',
        prompt: '10-problem dinosaur bridging-ten addition worksheet, no subtraction',
        length: 10,
        visualModel: 'ten_frame',
        rewardCoins: 20,
      },
    });
    assert.equal(genRes.statusCode, 200);
    const generated = genRes.json();
    const wsId: string = generated.worksheet.id;
    assert.equal(generated.worksheet.status, 'draft_confirm');
    assert.ok(generated.blueprint);
    assert.equal(generated.answerKey.length, 10);
    assert.equal(listWorksheetsKidSafe(sqlite, 'child-leo').length, 0, 'draft_confirm must not appear in kid Desk list');

    // 3. POST /api/admin/worksheets/:id/refine
    const t0 = Date.now();
    const refineRes = await adminServer.inject({
      method: 'POST',
      url: `/api/admin/worksheets/${wsId}/refine`,
      payload: {
        quickChip: 'add_visual_svg',
        tweakPrompt: 'Swap #4 — no subtraction yet and change theme to trains',
      },
    });
    const refineMs = Date.now() - t0;
    assert.equal(refineRes.statusCode, 200);
    const refined = refineRes.json();
    assert.ok(refined.worksheet.title.toLowerCase().includes('train'));
    assert.ok(refineMs < 1500, `expected fast local refine, took ${refineMs}ms`);

    // 4. Delivery Mode A: save_library -> saved_library status, savedLibraryOnly=true, NOT on kid Desk
    const saveLibRes = await adminServer.inject({
      method: 'POST',
      url: `/api/admin/worksheets/${wsId}/deliver`,
      payload: { childId: 'child-leo', delivery: 'save_library' },
    });
    assert.equal(saveLibRes.statusCode, 200);
    assert.equal(saveLibRes.json().worksheet.status, 'saved_library');
    assert.equal(saveLibRes.json().worksheet.savedLibraryOnly, true);
    assert.equal(listWorksheetsKidSafe(sqlite, 'child-leo').length, 0);

    // 5. Delivery Mode B: print_only -> saved_library + print-pdf?includeKey=1 works
    const printOnlyRes = await adminServer.inject({
      method: 'POST',
      url: `/api/admin/worksheets/${wsId}/deliver`,
      payload: { childId: 'child-leo', delivery: 'print_only' },
    });
    assert.equal(printOnlyRes.statusCode, 200);
    assert.equal(printOnlyRes.json().worksheet.status, 'saved_library');
    assert.equal(printOnlyRes.json().worksheet.savedLibraryOnly, true);

    const printKeyRes = await adminServer.inject({
      method: 'GET',
      url: `/api/admin/worksheets/${wsId}/print-pdf?includeKey=1`,
    });
    assert.equal(printKeyRes.statusCode, 200);
    const printDoc = await PDFDocument.load(printKeyRes.rawPayload);
    assert.ok(printDoc.getPageCount() >= 2, 'printable PDF with key should include parent key page');

    // 6. Delivery Mode C: queue_tomorrow -> queued_tomorrow, hidden from kid until due, auto-promotes on due date!
    const queueRes = await adminServer.inject({
      method: 'POST',
      url: `/api/admin/worksheets/${wsId}/deliver`,
      payload: { childId: 'child-leo', delivery: 'queue_tomorrow' },
    });
    assert.equal(queueRes.statusCode, 200);
    const queuedWs = queueRes.json().worksheet;
    assert.equal(queuedWs.status, 'queued_tomorrow');
    assert.ok(queuedWs.scheduledForDate && /^\d{4}-\d{2}-\d{2}$/.test(queuedWs.scheduledForDate));
    assert.equal(listWorksheetsKidSafe(sqlite, 'child-leo').length, 0);

    // Simulate tomorrow arriving -> promoteQueuedWorksheetsForToday auto-promotes to assigned!
    const promoted = await promoteQueuedWorksheetsForToday(sqlite, deskFs, 'child-leo', {
      todayIso: queuedWs.scheduledForDate,
      broadcastShellEvent: (ev) => events.push(ev),
    });
    assert.equal(promoted.length, 1);
    assert.equal(promoted[0].status, 'assigned');
    assert.equal(promoted[0].scheduledForDate, null);

    // 7. Delivery Mode D: assign_today on a second generated worksheet -> Desk PDF + Checklist + WS events
    const gen2Res = await adminServer.inject({
      method: 'POST',
      url: '/api/admin/worksheets/generate',
      payload: {
        childId: 'child-leo',
        prompt: '5-item phonics vowel team sheet with word bank',
        length: 5,
        visualModel: 'word_bank',
        rewardCoins: 15,
      },
    });
    const ws2Id: string = gen2Res.json().worksheet.id;
    const assignRes = await adminServer.inject({
      method: 'POST',
      url: `/api/admin/worksheets/${ws2Id}/deliver`,
      payload: { childId: 'child-leo', delivery: 'assign_today', rewardCoins: 20 },
    });
    assert.equal(assignRes.statusCode, 200);
    const assigned2 = assignRes.json().worksheet;
    assert.equal(assigned2.status, 'assigned');
    assert.equal(assigned2.savedLibraryOnly, false);
    assert.ok(assigned2.checklistItemId);

    const checklist = loadChecklist(sqlite, 'child-leo', undefined);
    assert.ok('items' in checklist);
    assert.ok(checklist.items.some((it) => it.worksheetId === ws2Id));

    const deskFiles = await deskFs.listFiles('School', undefined, 'child-leo');
    assert.ok(deskFiles.some((f) => f.extension === '.PDF'));
    assert.ok(events.some((e) => e.type === 'WORKSHEET_UPDATED' && e.worksheetId === ws2Id && e.status === 'assigned'));
    assert.ok(events.some((e) => e.type === 'CHECKLIST_UPDATED' && e.profileId === 'child-leo'));
    assert.ok(events.some((e) => e.type === 'FILES_UPDATED' && e.folder === 'School'));

    // 8. POST /api/kid/worksheets/:id/progress -> broadcasts WORKSHEET_PROGRESS & transitions assigned -> in_progress
    const progRes = await kidServer.inject({
      method: 'POST',
      url: `/api/kid/worksheets/${ws2Id}/progress`,
      payload: { filledFieldCount: 3, totalFieldCount: 5, activeFieldIndex: 3 },
    });
    assert.equal(progRes.statusCode, 200);
    assert.ok(!progRes.body.includes('acceptedAnswers'));
    assert.ok(!progRes.body.includes('answerKey'));
    assert.ok(
      events.some(
        (e) =>
          e.type === 'WORKSHEET_PROGRESS' &&
          e.progress.worksheetId === ws2Id &&
          e.progress.filledFieldCount === 3 &&
          e.progress.totalFieldCount === 5
      ),
      'expected WORKSHEET_PROGRESS event'
    );

    // 9. POST /api/admin/worksheets/:id/clone for sibling Maya + print-pdf?includeKey=1 on clone
    const cloneRes = await adminServer.inject({
      method: 'POST',
      url: `/api/admin/worksheets/${wsId}/clone`,
      payload: { targetChildId: 'child-maya', gradeBand: 'K' },
    });
    assert.equal(cloneRes.statusCode, 200);
    const cloned = cloneRes.json();
    assert.notEqual(cloned.worksheet.id, wsId);
    assert.equal(cloned.worksheet.childId, 'child-maya');
    assert.equal(cloned.worksheet.gradeBand, 'K');
    assert.equal(cloned.worksheet.parentWorksheetId, wsId);
    assert.equal(cloned.answerKey.length, refined.answerKey.length);

    const clonePrintRes = await adminServer.inject({
      method: 'GET',
      url: `/api/admin/worksheets/${cloned.worksheet.id}/print-pdf?includeKey=1`,
    });
    assert.equal(clonePrintRes.statusCode, 200);

    // 10. Fast-track MCP CommandPill (`POST /api/admin/mcp/command` + `CurriculumMcpHost`)
    const fastTrackRes = await adminServer.inject({
      method: 'POST',
      url: '/api/admin/mcp/command',
      payload: {
        childId: 'child-leo',
        toolName: 'worksheet.generate_from_prompt',
        args: {
          prompt: 'Make a 5-problem space number line addition sheet, no subtraction',
          length: 5,
          visualModel: 'number_line',
        },
      },
    });
    assert.equal(fastTrackRes.statusCode, 200);
    const fastTrack = fastTrackRes.json();
    assert.ok(fastTrack.fastTrackWorksheetDraft?.worksheet?.id);
    assert.equal(fastTrack.fastTrackWorksheetDraft.worksheet.status, 'draft_confirm');

    const mcpGen = await mcpHost.invokeParentStore({
      profileId: 'child-leo',
      toolName: 'worksheet.generate_from_prompt',
      args: { prompt: '10-problem ocean Make-10 addition worksheet', length: 10 },
    });
    assert.equal(mcpGen.ok, true);
    if (mcpGen.ok) {
      assert.ok(mcpGen.data?.fastTrackWorksheetDraft);
    }

    const mcpRefine = await mcpHost.invokeParentStore({
      profileId: 'child-leo',
      toolName: 'worksheet.refine_blueprint',
      args: { worksheetId: wsId, quickChip: 'easier' },
    });
    assert.equal(mcpRefine.ok, true);

    const mcpDeliver = await mcpHost.invokeParentStore({
      profileId: 'child-leo',
      toolName: 'worksheet.deliver',
      args: { worksheetId: wsId, delivery: 'save_library' },
    });
    assert.equal(mcpDeliver.ok, true);

    // Kid plane MUST block all new v0.9 parent worksheet tools
    for (const blockedTool of ['worksheet.generate_from_prompt', 'worksheet.refine_blueprint', 'worksheet.deliver']) {
      const blocked = await mcpHost.invokeKidTutor({
        profileId: 'child-leo',
        appSlug: 'xplore-preview',
        toolName: blockedTool,
      });
      assert.equal(blocked.ok, false, `kid plane must block ${blockedTool}`);
    }

    // 11. Strict Zero Answer-Key Leakage across Kid API JSON AND generated student PDF bytes/metadata/fields!
    const kidListRes = await kidServer.inject({ method: 'GET', url: '/api/kid/worksheets' });
    assert.equal(kidListRes.statusCode, 200);
    assert.ok(!kidListRes.body.includes('acceptedAnswers'));
    assert.ok(!kidListRes.body.includes('answerKey'));
    assert.ok(!kidListRes.body.includes('socraticHintSeeds'));

    const kidPdfRes = await kidServer.inject({ method: 'GET', url: `/api/kid/worksheets/${ws2Id}/pdf` });
    assert.equal(kidPdfRes.statusCode, 200);
    const studentPdfBytes = kidPdfRes.rawPayload;
    const studentPdfDoc = await PDFDocument.load(studentPdfBytes);
    assert.equal(studentPdfDoc.getSubject(), undefined);
    assert.equal(studentPdfDoc.getKeywords(), undefined);
    assert.equal(studentPdfDoc.getAuthor(), undefined);
    // Every student form text field must start completely empty (no prefilled answer key!)
    for (const f of studentPdfDoc.getForm().getFields()) {
      const maybeText = (f as { getText?: () => string | undefined }).getText?.();
      assert.ok(!maybeText, `student PDF field ${f.getName()} must not have prefilled answer text`);
    }
    const rawPdfLatin = studentPdfBytes.toString('latin1');
    assert.ok(!rawPdfLatin.includes('acceptedAnswers'));
    assert.ok(!rawPdfLatin.includes('socraticHintSeeds'));

    // Also verify camera-upload -> remake_vector via HTTP route
    const synthPng = await createSyntheticPhotoPng();
    const ingestRes = await adminServer.inject({
      method: 'POST',
      url: '/api/admin/worksheets/ingest',
      payload: {
        childId: 'child-leo',
        title: 'Photo Scan Sheet',
        pagesBase64: [`data:image/png;base64,${synthPng.toString('base64')}`],
      },
    });
    assert.equal(ingestRes.statusCode, 200);
    const scanId = ingestRes.json().worksheet.id;
    const remakeRes = await adminServer.inject({
      method: 'POST',
      url: `/api/admin/worksheets/${scanId}/refine`,
      payload: { quickChip: 'remake_vector' },
    });
    assert.equal(remakeRes.statusCode, 200);
    assert.equal(remakeRes.json().worksheet.sourceType, 'grokbot_generated');
    assert.ok(remakeRes.json().blueprint);
  } finally {
    await kidServer.close();
    await adminServer.close();
    sqlite.close();
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});
