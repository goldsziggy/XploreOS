import {
  EDUCATION_SUBJECT_SLUGS,
  type AcademicWeekSummary,
  type ChildAcademicPlan,
  type ChildCourseEnrollment,
  type DailyBatchedAssignment,
  type SubjectCompassCuration,
  type WorksheetDocument,
} from '@xploreos/shared';
import { makeVfsKey, saveDemoState, uint8ToBase64, vfsPut } from './demo-db.ts';
import { buildDemoFillablePdf, type DemoWorksheetProblem } from './demo-pdf-builder.ts';
import { DEMO_CURRICULUM_COURSES, DEMO_DINO_SVG, DEMO_ROCKET_SVG } from './demo-seed-catalog.ts';
import { buildDemoSystemDefaults } from './demo-seed-system.ts';
import type { DemoChildEconomyState, DemoStoreState, DemoVfsRecord, DemoWorksheetRecord } from './demo-types.ts';

function build41Weeks(profileId: string): AcademicWeekSummary[] {
  const breakWeeks = new Set([12, 18, 28, 35]);
  const start = new Date('2026-08-24T00:00:00Z');
  return Array.from({ length: 41 }, (_, idx) => {
    const wk = idx + 1;
    const wkStart = new Date(start.getTime() + idx * 7 * 86_400_000);
    const wkEnd = new Date(wkStart.getTime() + 4 * 86_400_000);
    const isBreakWeek = breakWeeks.has(wk);
    return {
      profileId,
      weekNumber: wk,
      startDate: wkStart.toISOString().slice(0, 10),
      endDate: wkEnd.toISOString().slice(0, 10),
      label: isBreakWeek ? `Week ${wk} · Family Break` : `Week ${wk}`,
      isBreakWeek,
      breakReason: isBreakWeek ? 'Scheduled family break week' : null,
      plannedTasks: isBreakWeek ? 0 : 15,
      completedTasks: wk < 9 ? (isBreakWeek ? 0 : 15) : wk === 9 ? 6 : 0,
    };
  });
}

function buildPlanForChild(profileId: string, nowIso: string): ChildAcademicPlan {
  const enrollments: ChildCourseEnrollment[] = DEMO_CURRICULUM_COURSES.map((course, idx) => ({
    id: `enr-${profileId}-${course.slug}`,
    profileId,
    courseId: course.id,
    slug: course.slug,
    title: course.title,
    subject: course.subject,
    deliveryMode: course.deliveryMode,
    launchTarget: course.launchTarget,
    pacingModel: course.pacingModel,
    totalUnits: course.totalUnits,
    completedUnits: 10 + idx * 3,
    unitLabel: course.unitLabel,
    weeklyPace: course.defaultWeeklyPace,
    weekdays: [...course.defaultWeekdays],
    verificationMode: course.verificationMode,
    rewardCoins: course.rewardCoins,
    projectSlot: null,
    projectOrder: idx,
    active: true,
    isCustom: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  }));

  const todayAssignments: DailyBatchedAssignment[] = enrollments.map((enr, idx) => ({
    enrollmentId: enr.id,
    courseId: enr.courseId,
    slug: enr.slug,
    title: enr.title,
    subject: enr.subject,
    deliveryMode: enr.deliveryMode,
    launchTarget: enr.launchTarget,
    currentUnitStart: enr.completedUnits + 1,
    unitLabel: enr.unitLabel,
    unitsDueToday: 1,
    unitsCompletedToday: idx < 2 ? 1 : 0,
    totalCourseUnits: enr.totalUnits,
    completedCourseUnits: enr.completedUnits,
    status: idx < 2 ? 'done' : 'todo',
    rewardCoins: enr.rewardCoins,
    verificationMode: enr.verificationMode,
    weekday: 'wed',
  }));

  return {
    profileId,
    kitId: 'kit-first-grade-2026',
    startDate: '2026-08-24',
    endDate: '2027-06-04',
    totalWeeks: 41,
    currentWeekNumber: 9,
    weekdayLoad: { mon: 3, tue: 3, wed: 3, thu: 3, fri: 3 },
    weeks: build41Weeks(profileId),
    enrollments,
    todayAssignments,
    totalPlannedTasks: 555,
    totalCompletedTasks: 126,
  };
}

function buildCurations(childId: string, gradeBand: 'K' | '1' | '2', nowIso: string): SubjectCompassCuration[] {
  return EDUCATION_SUBJECT_SLUGS.map((subject) => ({
    childId,
    gradeBand,
    subject,
    enabled: true,
    allowKidPractice: true,
    quickRules:
      subject === 'math'
        ? ['ten_frames', 'integer_bars', 'mixed_equals_sign']
        : subject === 'reading_ela'
          ? ['decodable_only', 'elkonin_boxes']
          : ['short_stories_15w'],
    compassInstructions:
      subject === 'math'
        ? 'Use Make-a-Ten visual scaffolds and Math-U-See integer bar colors; never spoil answers.'
        : 'Keep reading sentences decodable and celebrate effort!',
    allowedSkillChips:
      subject === 'math'
        ? [
            { slug: 'make-a-ten', label: 'Make-a-Ten (Within 20)', oerStandardCode: '1.OA.C.6' },
            { slug: 'place-value-bridge', label: 'Friendly Tens & Place Value', oerStandardCode: '2.NBT.B.5' },
          ]
        : [{ slug: 'vowel-teams', label: 'Vowel Teams (igh, oa, ee)', oerStandardCode: 'RF.1.3.C' }],
    rigorTier: 'honors',
    oerSpineId: subject === 'math' ? 'engageny-im-oer' : 'ufli-ckla-oer',
    updatedAt: nowIso,
  }));
}

async function seedWorksheetFile(
  profileId: string,
  worksheetId: string,
  filename: string,
  opts: {
    title: string;
    subtitle: string;
    subject: string;
    gradeBand: 'K' | '1' | '2';
    skillTag: string;
    studentName: string;
    instructions: string;
    scaffoldKind: 'ten_frame' | 'number_line' | 'elkonin';
    problems: DemoWorksheetProblem[];
    checklistItemId?: string | null;
    nowIso: string;
  }
): Promise<DemoWorksheetRecord> {
  const built = await buildDemoFillablePdf(opts);
  const vfsKey = makeVfsKey(profileId, 'School', filename);
  const vfsRec: DemoVfsRecord = {
    key: vfsKey,
    profileId,
    folder: 'School',
    subpath: '',
    name: filename,
    isDirectory: false,
    extension: '.PDF',
    mimeType: 'application/pdf',
    binaryBase64: uint8ToBase64(built.pdfBytes),
    previewImageUrl: built.previewDataUrl,
    sizeBytes: built.pdfBytes.byteLength,
    createdAt: opts.nowIso,
    updatedAt: opts.nowIso,
  };
  await vfsPut(vfsRec);

  const doc: WorksheetDocument = {
    id: worksheetId,
    childId: profileId,
    title: opts.title,
    subject: opts.subject,
    gradeBand: opts.gradeBand,
    skillTag: opts.skillTag,
    sourceType: 'grokbot_generated',
    challengeMode: 'baseline',
    pageCount: built.pageCount,
    deskRelativePath: `School/${filename}`,
    rewardCoins: 15,
    status: 'assigned',
    fields: built.fields,
    savedValues: {},
    scratchworkDataUrls: {},
    previewPageUrls: [built.previewDataUrl],
    pdfUrl: `/api/kid/worksheets/${encodeURIComponent(worksheetId)}/pdf`,
    checklistItemId: opts.checklistItemId ?? null,
    origin: 'starter_oer',
    appliedCompassRulesSummary: ['Ten-Frames', 'Integer Bars', '3-Rung Socratic Guardrails'],
    oerAttribution: 'XploreOS Grades 1–2 Honors OER (CC BY 4.0)',
    createdAt: opts.nowIso,
    updatedAt: opts.nowIso,
  };

  return { doc, answerKey: built.answerKey, attempts: [], vfsKey };
}

export async function createAndPersistDemoSeed(): Promise<DemoStoreState> {
  const nowIso = new Date().toISOString();
  const today = nowIso.slice(0, 10);
  const leoId = 'child-explorer';
  const mayaId = 'child-little';

  const leoStoryText =
    'THE ROCKET TREEHOUSE\n\nCaptain Leo and Tumble the Badger built a gleaming wooden rocket inside the giant oak tree. We packed three peanut butter sandwiches, a brass compass, and a glowing star chart.\n\nWhen we pulled the copper lever, the branches rumbled softly and lifted toward the bright night sky!';
  await vfsPut({
    key: makeVfsKey(leoId, 'My Stories', 'THE_ROCKET_TREEHOUSE.DOC'),
    profileId: leoId,
    folder: 'My Stories',
    subpath: '',
    name: 'THE_ROCKET_TREEHOUSE.DOC',
    isDirectory: false,
    extension: '.DOC',
    mimeType: 'text/plain;charset=utf-8',
    textContent: leoStoryText,
    sizeBytes: leoStoryText.length,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  for (const [name, svg] of [
    ['ROCKET_STAMP.SVG', DEMO_ROCKET_SVG],
    ['DINO_STAMP.SVG', DEMO_DINO_SVG],
  ] as const) {
    await vfsPut({
      key: makeVfsKey(leoId, 'My Art', name),
      profileId: leoId,
      folder: 'My Art',
      subpath: '',
      name,
      isDirectory: false,
      extension: '.PNG',
      mimeType: 'image/svg+xml',
      textContent: svg,
      previewImageUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
      sizeBytes: svg.length,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }

  const wsMath1 = await seedWorksheetFile(leoId, 'ws-leo-make-ten', 'MAKE_A_TEN_ROCKET_MATH.PDF', {
    title: 'Make-a-Ten Rocket Bridges',
    subtitle: 'Grade 1 Core · EngageNY OER Module 2',
    subject: 'math',
    gradeBand: '1',
    skillTag: 'make-a-ten-addition',
    studentName: 'Leo',
    instructions: 'Use Tab to hop between boxes. Try making 10 first, or click Nudge Me for a Compass clue!',
    scaffoldKind: 'ten_frame',
    checklistItemId: 'chk-leo-3',
    nowIso,
    problems: [
      { id: 'q1', prompt: '8 + 7 = [  ]', answer: '15' },
      { id: 'q2', prompt: '9 + 5 = [  ]', answer: '14' },
      { id: 'q3', prompt: '7 + 6 = [  ]', answer: '13' },
      { id: 'q4', prompt: '10 + [  ] = 18', answer: '8' },
      { id: 'q5', prompt: '14 = 9 + [  ]', answer: '5' },
      { id: 'q6', prompt: 'Honors *: 8 + 6 + 2 = [  ]', answer: '16' },
    ],
  });

  const wsMath2 = await seedWorksheetFile(leoId, 'ws-leo-stretch-g2', 'GRADE2_STRETCH_PLACE_VALUE.PDF', {
    title: 'Grade 2 Stretch: Friendly Tens',
    subtitle: 'Grade 2 Math Stretch · Illustrative Math OER',
    subject: 'math',
    gradeBand: '2',
    skillTag: 'two-digit-mental-bridge',
    studentName: 'Leo',
    instructions: 'Bridge to the nearest ten using your mental number line. Scratch ink works right on the page!',
    scaffoldKind: 'number_line',
    checklistItemId: null,
    nowIso,
    problems: [
      { id: 'q1', prompt: '28 + 6 = [  ]', answer: '34' },
      { id: 'q2', prompt: '39 + 5 = [  ]', answer: '44' },
      { id: 'q3', prompt: '47 + 8 = [  ]', answer: '55' },
      { id: 'q4', prompt: '50 - 20 = [  ]', answer: '30' },
      { id: 'q5', prompt: '64 = 50 + [  ]', answer: '14' },
      { id: 'q6', prompt: 'Honors *: 38 + 24 = [  ]', answer: '62' },
    ],
  });

  await vfsPut({
    key: makeVfsKey(mayaId, 'My Stories', 'SUNNY_BIRD.DOC'),
    profileId: mayaId,
    folder: 'My Stories',
    subpath: '',
    name: 'SUNNY_BIRD.DOC',
    isDirectory: false,
    extension: '.DOC',
    mimeType: 'text/plain;charset=utf-8',
    textContent: 'Wren flew over the big blue pond and sang a happy song!',
    sizeBytes: 56,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  const leoState: DemoChildEconomyState = {
    balance: 42,
    dailyEarned: 30,
    usedAwakeMinutes: 52,
    extensionMinutes: 0,
    grants: [],
    guideId: 'tumble',
    wallpaper: 'orbital-emblem',
    gradeBySubject: { math: '2', reading: '1', writing: '1', science: '1', logic: '1', typing: '1' },
    unlockedSlugs: [],
    ledger: [
      { id: 101, delta: 15, reasonType: 'CHECKLIST', appSlug: 'phonogram-chunk-studio', note: 'Completed Phonogram Step 14', createdAt: nowIso },
      { id: 102, delta: 15, reasonType: 'WORKSHEET', appSlug: 'xplore-preview', note: 'Turned in Number Bonds Quest', createdAt: nowIso },
      { id: 103, delta: 12, reasonType: 'PARENT_BONUS', appSlug: null, note: 'Helped Maya tidy Desk toys', createdAt: nowIso },
    ],
    checklist: [
      { id: 'chk-leo-1', kind: 'app_goal', title: 'Phonogram & Chunk Studio (igh team)', subject: 'reading', coins: 15, appSlug: 'phonogram-chunk-studio', targetMinutes: 10, targetCount: 1, status: 'done', progressMinutes: 10, progressCount: 1, coinsAwarded: 15, parentNote: 'Awesome decoding!', stickerId: 'star', submissionId: null },
      { id: 'chk-leo-2', kind: 'app_goal', title: 'Symmetry Deck 12 · Pattern Round', subject: 'logic', coins: 15, appSlug: 'luk-logic-deck', targetMinutes: 10, targetCount: 1, status: 'done', progressMinutes: 10, progressCount: 1, coinsAwarded: 15, parentNote: null, stickerId: null, submissionId: null },
      { id: 'chk-leo-3', kind: 'turn_in', title: 'Make-a-Ten Rocket Bridges Worksheet', subject: 'math', coins: 15, appSlug: 'xplore-preview', tool: 'xplore-preview', worksheetId: wsMath1.doc.id, status: 'open', progressMinutes: 0, progressCount: 0, coinsAwarded: 0, parentNote: null, stickerId: null, submissionId: null },
      { id: 'chk-leo-4', kind: 'app_goal', title: 'Clockwork Bug-Bot · Logic Mission', subject: 'logic', coins: 15, appSlug: 'clockwork-bug-bot', targetMinutes: 10, targetCount: 1, status: 'open', progressMinutes: 0, progressCount: 0, coinsAwarded: 0, parentNote: null, stickerId: null, submissionId: null },
      { id: 'chk-leo-5', kind: 'turn_in', title: 'Finish 2 sentences in The Rocket Treehouse', subject: 'writing', coins: 10, appSlug: 'story-writer', tool: 'story-writer', status: 'open', progressMinutes: 0, progressCount: 0, coinsAwarded: 0, parentNote: null, stickerId: null, submissionId: null },
    ],
    mail: [
      {
        id: 'mail-grandma-quest',
        direction: 'inbound',
        status: 'delivered',
        contactId: 'grandma',
        senderName: 'Grandma',
        avatarUrl: '/assets/avatar-grandma.jpg',
        subjectPlain: 'Rocket Postcard Quest (+10 Coins!)',
        bodySanitizedPlain: 'Hi Leo! Grandpa and I loved your rocket treehouse drawing. Tap Claim Reward below for +10 Coins, and tell me what planet Captain Leo visits next! Love, Grandma',
        attachments: [],
        rewardCoins: 10,
        rewardClaimed: false,
        readByKid: false,
        createdAt: nowIso,
      },
    ],
    grokbotThreads: [
      { id: 'thread-leo-main', title: 'Explorer Desk Chat', preview: "Hi Leo! I'm Compass, your safe learning co-pilot.", messageCount: 1, createdAt: nowIso, updatedAt: nowIso },
    ],
    grokbotMessagesByThread: {
      'thread-leo-main': [
        {
          id: 'msg-welcome-leo',
          threadId: 'thread-leo-main',
          role: 'bot',
          textSanitized: "Hi Leo! I'm Compass, your personal Explorer co-pilot. Ready to crack Make-a-Ten Rocket Bridges, craft an SVG coloring stamp, or test my Socratic brain?",
          attachments: [],
          suggestedReplies: ['Just give me the answer to 8 + 7!', 'Make me a rocket coloring stamp!', 'Why do rockets need boosters?'],
          status: 'complete',
          coinsAwarded: 0,
          createdAt: nowIso,
        },
      ],
    },
    activeThreadId: 'thread-leo-main',
    gameProgress: {
      'luk-logic-deck': { roundsCompleted: 4, accuracyPercent: 92, progressPercent: 68, bestTier: 'medium', lastPlayedAt: nowIso },
      'clockwork-bug-bot': { roundsCompleted: 3, accuracyPercent: 88, progressPercent: 52, bestTier: 'core', lastPlayedAt: nowIso },
      tenfold: { roundsCompleted: 5, accuracyPercent: 90, progressPercent: 74, bestTier: 'medium', lastPlayedAt: nowIso },
      glyphkin: { roundsCompleted: 6, accuracyPercent: 94, progressPercent: 62, bestTier: 'medium', lastPlayedAt: nowIso },
    },
    curriculumPlan: buildPlanForChild(leoId, nowIso),
    pendingProposal: null,
    activeGrades: [
      { childId: leoId, gradeBand: '1', enabled: true, isPrimary: true, labelTag: 'Core', pendingCount: 1 },
      { childId: leoId, gradeBand: '2', enabled: true, isPrimary: false, labelTag: 'Stretch', pendingCount: 1 },
    ],
    curationsByGrade: { '1': buildCurations(leoId, '1', nowIso), '2': buildCurations(leoId, '2', nowIso) },
    practiceQuota: { dateKey: today, bonusEarnedCount: 0, dailyBonusMaxCount: 2, bonusCoinsPerSheet: 5, remainingBonusSheets: 2 },
    practiceLedger: [],
    recentMissedSkills: [
      { gradeBand: '1', subject: 'math', skillSlug: 'make-a-ten', label: 'Bridging 8 + 7 across 10' },
      { gradeBand: '1', subject: 'reading_ela', skillSlug: 'vowel-teams', label: 'Long-i vowel team (igh)' },
    ],
    activeSurface: 'desktop',
    activeAppSlug: null,
    activeAppTitle: 'Desktop',
    activeDetail: 'Today 2/5 · 38m left',
    activeWorksheetId: wsMath1.doc.id,
    lastHeartbeatAt: nowIso,
  };

  const mayaState: DemoChildEconomyState = {
    balance: 25,
    dailyEarned: 15,
    usedAwakeMinutes: 18,
    extensionMinutes: 0,
    grants: [],
    guideId: 'wren',
    wallpaper: 'sky-dots',
    gradeBySubject: { math: 'K', reading: 'K', writing: 'K', science: 'K', logic: 'K', typing: 'K' },
    unlockedSlugs: [],
    ledger: [
      { id: 201, delta: 15, reasonType: 'CHECKLIST', appSlug: 'greenhollow', note: 'Finished Letter Garden', createdAt: nowIso },
      { id: 202, delta: 10, reasonType: 'PARENT_BONUS', appSlug: null, note: 'Kind helper star', createdAt: nowIso },
    ],
    checklist: [
      { id: 'chk-maya-1', kind: 'app_goal', title: 'Greenhollow Letter Garden', subject: 'reading', coins: 15, appSlug: 'greenhollow', targetMinutes: 10, targetCount: 1, status: 'done', progressMinutes: 10, progressCount: 1, coinsAwarded: 15, parentNote: null, stickerId: null, submissionId: null },
      { id: 'chk-maya-2', kind: 'app_goal', title: 'Wrap-Ups Counting to 10', subject: 'math', coins: 10, appSlug: 'wrap-ups-drill', targetMinutes: 8, targetCount: 1, status: 'open', progressMinutes: 0, progressCount: 0, coinsAwarded: 0, parentNote: null, stickerId: null, submissionId: null },
    ],
    mail: [],
    grokbotThreads: [
      { id: 'thread-maya-main', title: 'Wren & Compass Chat', preview: 'Hi Maya! Want to count clouds or hear a bunny story?', messageCount: 1, createdAt: nowIso, updatedAt: nowIso },
    ],
    grokbotMessagesByThread: {
      'thread-maya-main': [
        {
          id: 'msg-welcome-maya',
          threadId: 'thread-maya-main',
          role: 'bot',
          textSanitized: 'Hi Maya! Ready to play with bright letters and friendly numbers with Wren?',
          attachments: [],
          suggestedReplies: ['Tell me a bunny rhyme!', 'Give me a counting game!'],
          status: 'complete',
          coinsAwarded: 0,
          createdAt: nowIso,
        },
      ],
    },
    activeThreadId: 'thread-maya-main',
    gameProgress: { greenhollow: { roundsCompleted: 2, accuracyPercent: 95, progressPercent: 40, bestTier: 'core', lastPlayedAt: nowIso } },
    curriculumPlan: buildPlanForChild(mayaId, nowIso),
    pendingProposal: null,
    activeGrades: [{ childId: mayaId, gradeBand: 'K', enabled: true, isPrimary: true, labelTag: 'Core', pendingCount: 0 }],
    curationsByGrade: { K: buildCurations(mayaId, 'K', nowIso) },
    practiceQuota: { dateKey: today, bonusEarnedCount: 0, dailyBonusMaxCount: 2, bonusCoinsPerSheet: 5, remainingBonusSheets: 2 },
    practiceLedger: [],
    recentMissedSkills: [],
    activeSurface: 'desktop',
    activeAppSlug: null,
    activeAppTitle: 'Desktop',
    activeDetail: 'Today 1/2 · 42m left',
    activeWorksheetId: null,
    lastHeartbeatAt: nowIso,
  };

  const state: DemoStoreState = {
    ...buildDemoSystemDefaults(nowIso, leoId, mayaId),
    childrenState: { [leoId]: leoState, [mayaId]: mayaState },
    worksheets: { [wsMath1.doc.id]: wsMath1, [wsMath2.doc.id]: wsMath2 },
  };

  await saveDemoState(state);
  return state;
}
