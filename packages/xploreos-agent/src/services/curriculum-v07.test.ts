import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import zlib from 'node:zlib';
import Database from 'better-sqlite3';
import type { ShellWsEvent } from '@xploreos/shared';
import { ensureLearningSchema } from './learning-store.js';
import { approveWork, buildRecords, ensureHomeschoolSchema, listReview, type ChecklistPay } from './homeschool.js';
import {
  FIRST_GRADE_KIT_ID,
  applyProposal,
  buildPlan,
  cancelProposal,
  enrollCourse,
  enrollKit,
  ensureCurriculumSchema,
  getCompletion,
  getPendingProposal,
  getToday,
  listCatalog,
  listMcpAudit,
  recordProgress,
  setBreakWeek,
  unenrollCourse,
  updateEnrollment,
} from './curriculum-store.js';
import {
  importBundledFixturePdf,
  importTimberdoodlePdf,
  parseTimberdoodlePdfBuffer,
  resolveBundledCurriculumPdfPath,
} from './curriculum-pdf-importer.js';
import { CurriculumMcpHost, KID_TUTOR_TOOLS } from './curriculum-mcp.js';
import { BUNDLED_STARTER_GAMES, syncBundledManifests } from '../starter-seed.js';
import { ensureProfileWorld } from './profiles.js';

function openDb(): Database.Database {
  const sqlite = new Database(':memory:');
  sqlite.exec(`
    CREATE TABLE apps (
      slug TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      runner TEXT NOT NULL,
      economy_tier TEXT NOT NULL,
      visible INTEGER NOT NULL DEFAULT 1,
      earn_coins_per_15m INTEGER NOT NULL DEFAULT 0,
      daily_earn_cap INTEGER NOT NULL DEFAULT 60,
      unlock_cost_coins INTEGER NOT NULL DEFAULT 0,
      session_block_minutes INTEGER NOT NULL DEFAULT 15,
      manifest_json TEXT NOT NULL
    );
    CREATE TABLE coin_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      delta INTEGER NOT NULL,
      reason_type TEXT NOT NULL,
      app_slug TEXT,
      note TEXT,
      created_at INTEGER NOT NULL,
      profile_id TEXT NOT NULL
    );
    CREATE TABLE activity_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      app_slug TEXT NOT NULL,
      economy_tier TEXT NOT NULL,
      started_at INTEGER NOT NULL,
      active_minutes INTEGER NOT NULL DEFAULT 0,
      profile_id TEXT NOT NULL
    );
    CREATE TABLE mail_messages (
      id TEXT PRIMARY KEY,
      direction TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE grokbot_messages (
      id TEXT PRIMARY KEY,
      role TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE system_policies (
      id INTEGER PRIMARY KEY,
      parent_pin TEXT NOT NULL DEFAULT '1234',
      daily_screen_limit_minutes INTEGER NOT NULL DEFAULT 75
    );
    INSERT INTO system_policies (id, parent_pin, daily_screen_limit_minutes) VALUES (1, '1234', 75);
  `);
  ensureProfileWorld(sqlite);
  ensureLearningSchema(sqlite);
  ensureHomeschoolSchema(sqlite);
  ensureCurriculumSchema(sqlite);
  return sqlite;
}

function payWith(sqlite: Database.Database, now: number): ChecklistPay {
  return (profileId, coins, reason, note, appSlug) => {
    sqlite
      .prepare('INSERT INTO coin_ledger (delta, reason_type, app_slug, note, created_at, profile_id) VALUES (?, ?, ?, ?, ?, ?)')
      .run(coins, reason, appSlug, note, now, profileId);
    const row = sqlite.prepare('SELECT COALESCE(SUM(delta), 0) AS n FROM coin_ledger WHERE profile_id = ?').get(profileId) as { n: number };
    return { awarded: coins, balance: row.n };
  };
}

function buildMinimalFlatePdf(lines: string[]): Buffer {
  const btBlocks = lines
    .map((line) => `BT (${line.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')}) Tj ET`)
    .join('\n');
  const compressed = zlib.deflateSync(Buffer.from(btBlocks, 'latin1'));
  return Buffer.concat([
    Buffer.from('%PDF-1.4\n1 0 obj << /Filter /FlateDecode /Length ' + compressed.length + ' >>\nstream\n', 'latin1'),
    compressed,
    Buffer.from('\nendstream\nendobj\n%%EOF\n', 'latin1'),
  ]);
}

const PROFILE = 'child-explorer';

test('Maximilian Timberdoodle PDF parses with exact ground-truth counts and auto-links all 23 courses', async () => {
  const pdfPath = resolveBundledCurriculumPdfPath();
  assert.ok(pdfPath, 'Bundled Maximilian PDF fixture must exist in docs/curriculum/');
  const pdfBuffer = await fs.readFile(pdfPath);

  const parsed = parseTimberdoodlePdfBuffer(pdfBuffer);
  assert.equal(parsed.totalWeeks, 41);
  assert.equal(parsed.subjects.length, 8);
  assert.equal(parsed.courses.length, 23);
  assert.equal(parsed.totalTasks, 1844);
  assert.equal(parsed.dateRange.startDate, '2026-09-01');
  assert.equal(parsed.dateRange.endDate, '2027-06-08');

  const w1 = parsed.weeks.find((w) => w.weekNumber === 1);
  const w17 = parsed.weeks.find((w) => w.weekNumber === 17);
  const w18 = parsed.weeks.find((w) => w.weekNumber === 18);
  const w41 = parsed.weeks.find((w) => w.weekNumber === 41);
  assert.equal(w1?.plannedTasks, 26);
  assert.equal(w17?.plannedTasks, 0);
  assert.equal(w17?.isBreakWeek, true);
  assert.equal(w18?.plannedTasks, 0);
  assert.equal(w18?.isBreakWeek, true);
  assert.equal(w41?.plannedTasks, 27);
  assert.equal(
    parsed.weeks.reduce((sum, w) => sum + w.plannedTasks, 0),
    1844
  );

  // Spot-check hyphen-wrapped & paced titles
  const mathUSee = parsed.courses.find((c) => c.rawTitle === 'Math-U-See Alpha');
  assert.ok(mathUSee, 'Math-U-See Alpha hyphenated title must reconstruct cleanly');
  assert.equal(mathUSee.totalUnits, 30);
  assert.deepEqual(mathUSee.weekdays, ['mon', 'fri']);

  const realScience = parsed.courses.find((c) => c.rawTitle === 'Real Science-4-Kids Book 1');
  assert.ok(realScience, 'Real Science-4-Kids Book 1 must reconstruct cleanly');
  assert.equal(realScience.totalUnits, 134);
  assert.equal(realScience.weeklyPace, 4);
  assert.deepEqual(realScience.weekdays, ['thu']);

  const geographyBook = parsed.courses.find((c) => c.rawTitle === 'Skill Sharpeners Geography Grade 1');
  assert.ok(geographyBook, 'Skill Sharpeners Geography Grade 1 must not split on wrapped "Geography"');
  assert.equal(geographyBook.totalUnits, 135);
  assert.equal(geographyBook.weeklyPace, 4);
  assert.deepEqual(geographyBook.weekdays, ['tue']);

  const humanBody = parsed.courses.find((c) => c.rawTitle === 'Jr. Human Body Puzzle');
  assert.ok(humanBody);
  assert.equal(humanBody.weeklyPace, 0.25);

  const sqlite = openDb();
  const imported = importTimberdoodlePdf(sqlite, PROFILE, pdfBuffer);
  assert.equal(imported.ok, true);
  if (!imported.ok) return;

  assert.equal(imported.importResult.matchedCourseCount, 23);
  assert.equal(imported.importResult.customTrackerCount, 0);
  assert.equal(imported.importResult.proposal.status, 'pending');

  // Proposal must NOT have mutated enrollments before Apply
  assert.equal(buildPlan(sqlite, PROFILE).enrollments.length, 0);

  // Applying stages all 23 courses + 41 weeks + break weeks 17 & 18
  const applied = applyProposal(sqlite, imported.importResult.proposal.proposalId);
  assert.equal(applied.ok, true);
  if (!applied.ok) return;
  assert.equal(applied.plan.enrollments.length, 23);
  assert.equal(applied.plan.totalWeeks, 41);
  assert.equal(applied.plan.totalPlannedTasks, 1844);
  assert.equal(applied.plan.weeks[0].plannedTasks, 26);
  assert.equal(applied.plan.weeks[16].isBreakWeek, true);
  assert.equal(applied.plan.weeks[17].isBreakWeek, true);
  assert.equal(applied.plan.weeks[40].plannedTasks, 27);
  sqlite.close();
});

test('PDF importer flags unrecognized physical books as custom hybrid trackers', () => {
  const sqlite = openDb();
  const customPdf = buildMinimalFlatePdf([
    "Explorer's",
    'Homeschool Year',
    'Custom Nature Year',
    'September 1, 2026 - September 18, 2026',
    '3',
    'Weeks',
    '30',
    'Total Tasks',
    '10',
    'Avg Tasks/Week',
    'Courses by Subject',
    'COURSE',
    'UNITS',
    'WEEKLY PACE',
    'WHEN',
    'Science',
    'Backyard Birding Field Guide',
    '40 pages',
    '2/week',
    'Tuesdays',
    'Thinking Skills',
    'miniLUK High IQ Set',
    '190 challenges',
    '5/week',
    'Week-by-Week Overview',
    'Week 1',
    'Aug 30',
    '10 tasks',
    'Week 2',
    'Sep 6',
    '10 tasks',
    'Week 3',
    'Sep 13',
    '10 tasks',
    'Schedule Details',
  ]);
  const res = importTimberdoodlePdf(sqlite, PROFILE, customPdf, { filename: 'custom.pdf' });
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.importResult.matchedCourseCount, 1);
  assert.equal(res.importResult.customTrackerCount, 1);
  const custom = res.importResult.courses.find((c) => c.rawTitle === 'Backyard Birding Field Guide');
  assert.equal(custom?.isCustomTracker, true);
  assert.equal(custom?.matchedCourseId, null);

  const applied = applyProposal(sqlite, res.importResult.proposal.proposalId);
  assert.equal(applied.ok, true);
  if (!applied.ok) return;
  assert.equal(applied.plan.enrollments.length, 2);
  assert.ok(applied.plan.enrollments.some((e) => e.title === 'Backyard Birding Field Guide' && e.isCustom));
  sqlite.close();
});

test('41-week kit seeding, break-week reflow, and daily multi-unit card batching', () => {
  const sqlite = openDb();
  const enrolled = enrollKit(sqlite, PROFILE, FIRST_GRADE_KIT_ID);
  assert.equal(enrolled.ok, true);
  if (enrolled.ok) assert.equal(enrolled.enrolled, 23);

  const initialPlan = buildPlan(sqlite, PROFILE, { now: new Date(2026, 8, 7, 10, 0).getTime() });
  assert.equal(initialPlan.totalWeeks, 41);
  assert.equal(initialPlan.totalPlannedTasks, 1844);
  assert.equal(initialPlan.weeks[0].plannedTasks, 26);
  assert.equal(initialPlan.weeks[16].plannedTasks, 0);
  assert.equal(initialPlan.weeks[17].plannedTasks, 0);
  assert.equal(initialPlan.weeks[40].plannedTasks, 27);

  // Monday of Week 2 (2026-09-07): Tiger Tiger Burning Bright = 2/day, miniLUK = 1, All About Reading = 1
  const monday = getToday(sqlite, PROFILE, new Date(2026, 8, 7, 10, 0).getTime());
  assert.equal(monday.weekNumber, 2);
  assert.equal(monday.isBreakWeek, false);
  const monPoems = monday.assignments.find((a) => a.slug === 'tiger-tiger-burning-bright');
  assert.equal(monPoems?.unitsDueToday, 2);
  assert.ok(monday.assignments.some((a) => a.slug === 'all-about-reading-2' && a.unitsDueToday === 1));
  assert.ok(monday.assignments.some((a) => a.slug === 'minilu-high-iq-set' && a.unitsDueToday === 1));

  // Thursday of Week 2 (2026-09-10): Real Science-4-Kids = 4/day Thursday batch!
  const thursday = getToday(sqlite, PROFILE, new Date(2026, 8, 10, 10, 0).getTime());
  const thuScience = thursday.assignments.find((a) => a.slug === 'real-science-4-kids-1');
  assert.equal(thuScience?.unitsDueToday, 4);
  const thuPoems = thursday.assignments.find((a) => a.slug === 'tiger-tiger-burning-bright');
  assert.equal(thuPoems?.unitsDueToday, 2);
  assert.ok(thursday.assignments.some((a) => a.slug === 'spelling-you-see-b' && a.unitsDueToday === 1));

  // Friday of Week 2 (2026-09-11): Tiger Tiger Burning Bright = 1/day remainder
  const friday = getToday(sqlite, PROFILE, new Date(2026, 8, 11, 10, 0).getTime());
  const friPoems = friday.assignments.find((a) => a.slug === 'tiger-tiger-burning-bright');
  assert.equal(friPoems?.unitsDueToday, 1);

  // Break-week reflow: pause Week 10, verify plannedTasks = 0 and finite progress preserved
  const luk = initialPlan.enrollments.find((e) => e.slug === 'minilu-high-iq-set')!;
  updateEnrollment(sqlite, PROFILE, luk.id, { completedUnits: 12 });
  const week10Before = buildPlan(sqlite, PROFILE).weeks[9].plannedTasks;
  assert.ok(week10Before > 0);

  const broke = setBreakWeek(sqlite, PROFILE, 10, true, 'Autumn family trip');
  assert.equal(broke.ok, true);
  const afterBreak = buildPlan(sqlite, PROFILE);
  assert.equal(afterBreak.weeks[9].isBreakWeek, true);
  assert.equal(afterBreak.weeks[9].plannedTasks, 0);
  assert.equal(afterBreak.enrollments.find((e) => e.id === luk.id)?.completedUnits, 12);

  // Winter break Week 17 (Mon 2026-12-21) shows isBreakWeek = true and 0 assignments
  const winterBreak = getToday(sqlite, PROFILE, new Date(2026, 11, 21, 10, 0).getTime());
  assert.equal(winterBreak.weekNumber, 17);
  assert.equal(winterBreak.isBreakWeek, true);
  assert.equal(winterBreak.assignments.length, 0);

  // Un-breaking Week 10 restores tasks cleanly
  setBreakWeek(sqlite, PROFILE, 10, false);
  assert.equal(buildPlan(sqlite, PROFILE).weeks[9].plannedTasks, week10Before);
  sqlite.close();
});

test('Sequential Friday craft queue auto-advances Tree House -> Clay Cat -> Woodland Garland and integrates with Homeschool Review', () => {
  const sqlite = openDb();
  enrollKit(sqlite, PROFILE, FIRST_GRADE_KIT_ID);
  const fridayMs = new Date(2026, 8, 11, 14, 0).getTime();

  // Only Tree House should appear in the Friday craft slot initially
  const fri1 = getToday(sqlite, PROFILE, fridayMs);
  const crafts1 = fri1.assignments.filter((a) =>
    ['build-and-grow-tree-house', 'clay-by-number-cat', 'woodland-diy-garland-kit'].includes(a.slug)
  );
  assert.equal(crafts1.length, 1);
  assert.equal(crafts1[0].slug, 'build-and-grow-tree-house');

  // Complete Tree House -> stages for parent review (0 immediate coins!), auto-advances slot to Clay Cat!
  const step1 = recordProgress(
    sqlite,
    PROFILE,
    {
      enrollmentId: crafts1[0].enrollmentId,
      status: 'staged_review',
      notes: 'Painted the ladder green!',
      artFilename: 'treehouse.png',
    },
    { now: fridayMs }
  );
  assert.equal(step1.ok, true);
  if (!step1.ok) return;
  assert.equal(step1.coinsAwarded, 0);
  assert.ok(step1.submissionId, 'Photo/voice craft must stage a homeschool work_submission');

  // Homeschool review queue now holds the staged craft; parent approval awards +15 Coins & records it
  const review = listReview(sqlite, PROFILE);
  assert.equal(review.submissions.length, 1);
  assert.equal(review.submissions[0].id, step1.submissionId);
  const approved = approveWork(sqlite, step1.submissionId!, 'star-gold', { now: fridayMs + 1000, pay: payWith(sqlite, fridayMs + 1000) });
  assert.equal(approved.ok, true);
  if (approved.ok) assert.equal(approved.awarded, 15);

  // Next Friday slot automatically shows Clay by Number Cat
  const fri2 = getToday(sqlite, PROFILE, fridayMs + 7 * 86_400_000);
  const crafts2 = fri2.assignments.filter((a) =>
    ['build-and-grow-tree-house', 'clay-by-number-cat', 'woodland-diy-garland-kit'].includes(a.slug)
  );
  assert.equal(crafts2.length, 1);
  assert.equal(crafts2[0].slug, 'clay-by-number-cat');
  assert.equal(getCompletion(sqlite, step1.completionId)?.status, 'approved');

  // Complete Clay Cat -> advances to Woodland DIY Garland Kit
  const step2 = recordProgress(sqlite, PROFILE, { enrollmentId: crafts2[0].enrollmentId, status: 'staged_review' }, { now: fridayMs + 7 * 86_400_000 });
  assert.equal(step2.ok, true);
  const fri3 = getToday(sqlite, PROFILE, fridayMs + 14 * 86_400_000);
  const crafts3 = fri3.assignments.filter((a) =>
    ['build-and-grow-tree-house', 'clay-by-number-cat', 'woodland-diy-garland-kit'].includes(a.slug)
  );
  assert.equal(crafts3.length, 1);
  assert.equal(crafts3[0].slug, 'woodland-diy-garland-kit');

  // Verify approved curriculum work flows into homeschool records CSV!
  const records = buildRecords(sqlite, PROFILE, '2026-09-01', '2026-09-30', []);
  assert.ok(!('error' in records));
  if (!('error' in records)) {
    assert.ok(records.approvedWork.some((w) => w.id === step1.submissionId));
    assert.ok(records.csv.includes('Build & Grow Tree House'));
  }
  sqlite.close();
});

test('Custom physical book creation, enrollment update, and unenrollment', () => {
  const sqlite = openDb();
  const added = enrollCourse(sqlite, PROFILE, {
    customCourse: {
      title: 'Nature Sketchbook Volume 1',
      subject: 'art',
      totalUnits: 36,
      unitLabel: 'sketch',
      weeklyPace: 1,
      weekdays: ['fri'],
    },
  });
  assert.equal(added.ok, true);
  if (!added.ok) return;
  assert.equal(added.enrollment.isCustom, true);
  assert.equal(added.enrollment.totalUnits, 36);

  const patched = updateEnrollment(sqlite, PROFILE, added.enrollment.id, { weeklyPace: 2, weekdays: ['wed', 'fri'], rewardCoins: 20 });
  assert.equal(patched.ok, true);
  if (patched.ok) {
    assert.equal(patched.enrollment.weeklyPace, 2);
    assert.equal(patched.enrollment.rewardCoins, 20);
  }

  const removed = unenrollCourse(sqlite, PROFILE, added.enrollment.id);
  assert.equal(removed.ok, true);
  assert.equal(buildPlan(sqlite, PROFILE).enrollments.length, 0);
  sqlite.close();
});

test('Two-Plane MCP strict isolation, offline-first Socratic tools, Sparky audit mirror, and staged Parent Store proposals', async () => {
  const sqlite = openDb();
  enrollKit(sqlite, PROFILE, FIRST_GRADE_KIT_ID);
  const events: ShellWsEvent[] = [];
  const sparkyEntries: string[] = [];

  const mcp = new CurriculumMcpHost({
    sqlite,
    broadcastShellEvent: (ev) => events.push(ev),
    isLiveAiAvailable: () => false, // Offline / Pause AI active
    recordSparkyAuditEntry: (_pid, text) => sparkyEntries.push(text),
  });

  // 1. Kid plane MUST reject Parent Store & forbidden coin/budget/approval tools!
  for (const forbidden of ['store.enroll', 'schedule.set_break', 'store.unenroll', 'coins.mint', 'screen_time.set', 'homeschool.approve']) {
    const blocked = await mcp.invokeKidTutor({
      profileId: PROFILE,
      appSlug: 'luk-logic-deck',
      toolName: forbidden,
      args: { amount: 999 },
    });
    assert.equal(blocked.ok, false, `Kid plane must block ${forbidden}`);
    if (!blocked.ok) assert.equal(blocked.blocked, true);
  }

  // 2. Kid plane executes all 14 allowed tools deterministically while offline & NEVER mints coins
  const chronicle = buildPlan(sqlite, PROFILE).enrollments.find((e) => e.slug === 'story-of-the-world-1')!;
  for (const toolName of KID_TUTOR_TOOLS) {
    const res = await mcp.invokeKidTutor({
      profileId: PROFILE,
      appSlug: toolName.startsWith('luk.')
        ? 'luk-logic-deck'
        : toolName.startsWith('phonogram.')
          ? 'phonogram-chunk-studio'
          : toolName.startsWith('mathbars.')
            ? 'wrap-ups-drill'
            : toolName.startsWith('buglab.')
              ? 'clockwork-bug-bot'
              : toolName.startsWith('timeline.') || toolName.startsWith('narration.')
                ? 'ancient-chronicle'
                : toolName.startsWith('scrunchmap.') || toolName.startsWith('compass.')
                  ? 'scrunchmap-caller'
                  : 'maker-quest-snap',
      toolName,
      enrollmentId: chronicle.id,
      state: { mismatches: [4, 9], transcript: 'Sargon united Akkad and Sumer with clay tablets' },
      args: toolName === 'planet.generate_svg_stamp' ? { kind: 'planet', seed: 7 } : {},
    });
    assert.equal(res.ok, true, `Kid tool ${toolName} must succeed offline`);
    if (!res.ok) continue;
    assert.equal(res.mode, 'offline_deterministic');
    assert.ok(res.command.displayTag.startsWith('[mcp: '));
    assert.ok(res.spokenHint.length > 10);
    if (toolName === 'school.stage_submission') {
      assert.equal(res.command.args.coinsAwarded, 0);
    }
    if (toolName === 'planet.generate_svg_stamp') {
      assert.ok(String(res.command.args.svg).startsWith('<svg'));
    }
  }
  assert.ok(events.filter((e) => e.type === 'MCP_CANVAS_COMMAND').length >= KID_TUTOR_TOOLS.length);
  assert.ok(sparkyEntries.length >= KID_TUTOR_TOOLS.length);
  assert.ok(sparkyEntries.every((line) => line.startsWith('[mcp: ')));

  // 3. Parent Store plane stages mutations WITHOUT mutating until parent hits Apply!
  const beforeBreak = buildPlan(sqlite, PROFILE).weeks[21].isBreakWeek;
  assert.equal(beforeBreak, false);
  const prop = await mcp.invokeParentStore({
    profileId: PROFILE,
    commandText: 'Pause Week 22 for Family Ski Trip',
  });
  assert.equal(prop.ok, true);
  if (!prop.ok) return;
  assert.equal(prop.proposal.status, 'pending');
  assert.ok(getPendingProposal(sqlite, PROFILE)?.proposalId === prop.proposal.proposalId);
  // Still unmutated before Apply!
  assert.equal(buildPlan(sqlite, PROFILE).weeks[21].isBreakWeek, false);
  assert.ok(events.some((e) => e.type === 'MCP_PROPOSAL_UPDATED' && e.proposal?.proposalId === prop.proposal.proposalId));

  // Cancel leaves plan untouched
  const cancelled = cancelProposal(sqlite, prop.proposal.proposalId);
  assert.equal(cancelled.ok, true);
  assert.equal(buildPlan(sqlite, PROFILE).weeks[21].isBreakWeek, false);

  // Stage again and Apply -> now Week 22 becomes a break week
  const prop2 = await mcp.invokeParentStore({
    profileId: PROFILE,
    toolName: 'schedule.set_break',
    args: { weekNumber: 22, isBreakWeek: true, reason: 'Spring Adventure' },
  });
  assert.equal(prop2.ok, true);
  if (!prop2.ok) return;
  const applied = applyProposal(sqlite, prop2.proposal.proposalId);
  assert.equal(applied.ok, true);
  if (applied.ok) {
    assert.equal(applied.plan.weeks[21].isBreakWeek, true);
    assert.equal(applied.plan.weeks[21].plannedTasks, 0);
  }

  // Audit log captured both planes
  const audit = listMcpAudit(sqlite, PROFILE, 50);
  assert.ok(audit.some((a) => a.plane === 'kid_tutor'));
  assert.ok(audit.some((a) => a.plane === 'parent_store'));
  assert.ok(listCatalog(sqlite, { q: 'miniLUK' }).courses.length >= 1);
  sqlite.close();
});

test('starter-seed registers all 6 v0.7 native curriculum apps cleanly', () => {
  const sqlite = openDb();
  syncBundledManifests(sqlite);
  const requiredSlugs = [
    'luk-logic-deck',
    'wrap-ups-drill',
    'phonogram-chunk-studio',
    'ancient-chronicle',
    'scrunchmap-caller',
    'maker-quest-snap',
  ];
  for (const slug of requiredSlugs) {
    const manifest = BUNDLED_STARTER_GAMES.find((g) => g.slug === slug);
    assert.ok(manifest, `BUNDLED_STARTER_GAMES must include ${slug}`);
    assert.equal(manifest.economyTier, 'learn');
    assert.equal(manifest.visible, true);
    assert.equal(manifest.earnCoinsPer15Min, 15);
    const row = sqlite.prepare('SELECT slug FROM apps WHERE slug = ?').get(slug) as { slug: string } | undefined;
    assert.equal(row?.slug, slug);
  }
  sqlite.close();
});

test('importBundledFixturePdf falls back cleanly when PDF is absent on deployed appliance', async () => {
  const sqlite = openDb();
  const res = await importBundledFixturePdf(sqlite, PROFILE, [], Date.now(), { allowDiskLookup: false });
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.importResult.totalWeeks, 41);
  assert.equal(res.importResult.totalTasks, 1844);
  assert.equal(res.importResult.subjects.length, 8);
  assert.equal(res.importResult.courses.length, 23);
  assert.equal(res.importResult.matchedCourseCount, 23);
  assert.equal(res.importResult.customTrackerCount, 0);
  assert.equal(res.importResult.weeks[0].plannedTasks, 26);
  assert.equal(res.importResult.weeks[16].isBreakWeek, true);
  assert.equal(res.importResult.weeks[17].isBreakWeek, true);
  assert.equal(res.importResult.weeks[40].plannedTasks, 27);

  const applied = applyProposal(sqlite, res.importResult.proposal.proposalId);
  assert.equal(applied.ok, true);
  if (!applied.ok) return;
  assert.equal(applied.plan.enrollments.length, 23);
  assert.equal(applied.plan.totalPlannedTasks, 1844);
  assert.deepEqual(applied.plan.weekdayLoad, { mon: 10, tue: 10, wed: 10, thu: 10, fri: 10 });
  sqlite.close();
});

test('balanceDayOffsets ignores inactive sequential craft projects and yields even 10/10/10/10/10 load', async () => {
  const sqlite = openDb();
  enrollKit(sqlite, PROFILE, FIRST_GRADE_KIT_ID);

  // Enrolled kit starts perfectly balanced across Mon–Fri (10 each)
  const balanced = buildPlan(sqlite, PROFILE);
  assert.deepEqual(balanced.weekdayLoad, { mon: 10, tue: 10, wed: 10, thu: 10, fri: 10 });

  // Simulate an older/uneven enrollment offset distribution (all day_offset = 0 -> heavy Mon/Tue, light Fri)
  sqlite.prepare('UPDATE child_course_enrollments SET day_offset = 0 WHERE profile_id = ?').run(PROFILE);
  const skewed = buildPlan(sqlite, PROFILE);
  assert.ok(skewed.weekdayLoad.mon > skewed.weekdayLoad.fri, 'Forced offset 0 must skew Mon heavier than Fri');

  // Auto-Balance via MCP stages a genuine rebalance to 10/10/10/10/10
  const mcp = new CurriculumMcpHost({ sqlite, broadcastShellEvent: () => {} });
  const staged = await mcp.invokeParentStore({ profileId: PROFILE, toolName: 'schedule.balance_days', args: {} });
  assert.equal(staged.ok, true);
  if (!staged.ok) return;
  assert.deepEqual(staged.proposal.weekdayLoadBefore, skewed.weekdayLoad);
  assert.deepEqual(staged.proposal.weekdayLoadAfter, { mon: 10, tue: 10, wed: 10, thu: 10, fri: 10 });

  const applied = applyProposal(sqlite, staged.proposal.proposalId);
  assert.equal(applied.ok, true);
  if (applied.ok) {
    assert.deepEqual(applied.plan.weekdayLoad, { mon: 10, tue: 10, wed: 10, thu: 10, fri: 10 });
  }
  sqlite.close();
});
