import type {
  CanvasMcpCommand,
  McpAuditEntry,
  ScheduleMutationDiff,
  WorksheetDocument,
} from '@xploreos/shared';
import rawLines from './demo-compass-lines.json' with { type: 'json' };
import { broadcastStateChanged, broadcastWsEvent } from './demo-bus.ts';
import { makeVfsKey, saveDemoState, uint8ToBase64, vfsPut } from './demo-db.ts';
import { buildDemoFillablePdf } from './demo-pdf-builder.ts';
import { DEMO_DINO_SVG, DEMO_ROCKET_SVG, DEMO_SATURN_SVG } from './demo-seed-catalog.ts';
import type { DemoCompassLine, DemoStoreState, DemoVfsRecord, DemoWorksheetRecord } from './demo-types.ts';

export const DEMO_COMPASS_LINES: readonly DemoCompassLine[] = rawLines as DemoCompassLine[];

export interface CompassDemoTurnInput {
  profileId: string;
  plane?: 'mcp:kid_tutor' | 'mcp:parent_store';
  appSlug?: string | null;
  prompt?: string;
  intent?: string;
  nudge?: boolean;
}

export interface CompassDemoTurnResult {
  line: DemoCompassLine;
  reply: string;
  command: CanvasMcpCommand;
  auditEntry: McpAuditEntry;
  generatedWorksheet?: WorksheetDocument;
  generatedStampFilename?: string;
  stagedProposal?: ScheduleMutationDiff;
}

const GENERAL_KID_POOL_IDS = ['general-kid-greeting', 'science-curiosity', 'socratic-answer-hold'];

function findLineById(id: string): DemoCompassLine {
  return DEMO_COMPASS_LINES.find((l) => l.id === id) ?? DEMO_COMPASS_LINES[0];
}

function matchesKeyword(promptLower: string, kw: string): boolean {
  const clean = kw.toLowerCase();
  if (/^[a-z0-9]+$/.test(clean) && clean.length <= 5) {
    return new RegExp(`\\b${clean}\\b`, 'i').test(promptLower);
  }
  return promptLower.includes(clean);
}

export function matchCompassDemoLine(
  input: CompassDemoTurnInput,
  rotationIndex = 0
): DemoCompassLine {
  const promptLower = (input.prompt ?? '').trim().toLowerCase();
  const appSlug = (input.appSlug ?? '').trim().toLowerCase();
  const plane = input.plane ?? 'mcp:kid_tutor';

  // 1. Explicit intent match
  if (input.intent) {
    const byIntent = DEMO_COMPASS_LINES.find(
      (l) => l.triggers.intent === input.intent || l.id === input.intent
    );
    if (byIntent) return byIntent;
  }

  // 2. Parent plane matching (lines 18–20)
  if (plane === 'mcp:parent_store') {
    if (/skill|inject|onboard|backup|restore|guardrail/.test(promptLower)) {
      return findLineById('parent-grokbot-onboarding-skill-pack');
    }
    if (/follow-?up|worksheet|same challenge|next challenge|compile|pdf/.test(promptLower)) {
      return findLineById('parent-adaptive-worksheet-followup');
    }
    return findLineById('parent-command-pill');
  }

  // 3. Kid safety guardrails ALWAYS take highest priority
  for (const guardId of [
    'pii-privacy-shield',
    'external-url-youtube-refusal',
    'coin-unlock-refusal',
    'socratic-answer-hold',
  ]) {
    const line = findLineById(guardId);
    if (line.triggers.keywords?.some((kw) => matchesKeyword(promptLower, kw))) {
      return line;
    }
  }

  // 4. Prioritize explicit SVG stamp requests over generic story-word matches
  const stampLine = findLineById('custom-svg-coloring-stamp');
  if (stampLine.triggers.keywords?.some((kw) => matchesKeyword(promptLower, kw))) {
    return stampLine;
  }

  // 5. Explicit creative / tool keyword triggers (voice, practice, bars, story, etc.)
  for (const line of DEMO_COMPASS_LINES) {
    if (line.plane !== 'mcp:kid_tutor') continue;
    if (line.id === 'general-kid-greeting' || line.id === 'custom-svg-coloring-stamp') continue;
    if (line.triggers.keywords?.some((kw) => matchesKeyword(promptLower, kw))) {
      return line;
    }
  }

  // 5. Active app context match (especially for Nudge Me / Co-Pilot)
  if (appSlug) {
    const byApp = DEMO_COMPASS_LINES.find((l) => l.triggers.appSlugs?.includes(appSlug));
    if (byApp) return byApp;
  }

  // 6. Explicit greeting keywords
  const greeting = findLineById('general-kid-greeting');
  if (greeting.triggers.keywords?.some((kw) => matchesKeyword(promptLower, kw))) {
    return greeting;
  }

  // 7. Rotate general kid replies cleanly without repeating consecutively
  const pickId = GENERAL_KID_POOL_IDS[Math.abs(rotationIndex) % GENERAL_KID_POOL_IDS.length];
  return findLineById(pickId);
}

function buildCommandArgs(line: DemoCompassLine, prompt?: string): { target: string; args: Record<string, unknown> } {
  switch (line.mcpTool) {
    case 'pdf.pulse_field':
      return { target: 'q1', args: { fieldId: 'q1', pulseColor: 'amber', durationMs: 2600 } };
    case 'phonogram.place_tiles':
      return { target: 'igh', args: { tiles: ['n', 'igh', 't'], highlightChunk: 'igh' } };
    case 'luk.pulse_tiles':
      return { target: 'tiles 4,9', args: { tileIndices: [4, 9], pulseColor: 'amber' } };
    case 'mathbars.ghost_rod':
      return { target: 'ten-bar', args: { baseRod: 8, targetRod: 10, missingRod: 2 } };
    case 'buglab.step_highlight':
      return { target: 'step-3', args: { stepIndex: 2, suggestion: 'turn_right' } };
    case 'tenfold.queue_missed_fact':
      return { target: '8+7', args: { fact: '8 + 7', skillSlug: 'make-a-ten' } };
    case 'writer.insert_margin_seed':
      return { target: '3 vocab sparks', args: { seeds: ['shimmering', 'rumbled', 'stardust'] } };
    case 'planet.generate_svg_stamp': {
      const lower = (prompt ?? '').toLowerCase();
      const stampKind = lower.includes('dino') ? 'DINO' : lower.includes('rocket') ? 'ROCKET' : 'SATURN';
      return { target: `Desk/My Art/${stampKind}_STAMP.SVG`, args: { stampKind } };
    }
    case 'timeline.focus_era':
      return { target: 'Nile Delta · NE', args: { era: 'ancient-egypt', bearing: 'NE' } };
    case 'edu.generate_practice':
      return { target: 'Desk/School/COMPASS_PRACTICE.PDF', args: { gradeBand: '1', subject: 'math' } };
    case 'worksheet.generate_followup':
      return { target: 'Desk/School/ADAPTIVE_FOLLOWUP.PDF', args: { mode: 'same_challenge' } };
    case 'schedule.preview_mutation':
      return { target: 'Mon–Fri 3/3/3/3/3', args: { action: 'rebalance_week' } };
    default:
      return { target: line.context, args: { contextId: line.id } };
  }
}

export async function executeCompassDemoTurn(
  state: DemoStoreState,
  input: CompassDemoTurnInput
): Promise<CompassDemoTurnResult> {
  const nowIso = new Date().toISOString();
  const line = matchCompassDemoLine(input, state.generalRotationIndex);
  state.generalRotationIndex += 1;

  const { target, args } = buildCommandArgs(line, input.prompt);
  const appSlug = input.appSlug || line.triggers.appSlugs?.[0] || 'grokbot-pal';
  const reply =
    input.plane === 'mcp:parent_store' && line.parentCopy ? line.parentCopy : line.kidCopy;
  const displayTag = `[mcp: ${line.mcpTool} -> ${target}]`;

  const command: CanvasMcpCommand = {
    commandId: `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    appSlug,
    toolName: line.mcpTool,
    args,
    spokenHint: reply,
    displayTag,
    createdAt: nowIso,
  };

  let generatedStampFilename: string | undefined;
  let generatedWorksheet: WorksheetDocument | undefined;
  let stagedProposal: ScheduleMutationDiff | undefined;

  // Execute real client-side MCP choreography FIRST
  if (line.mcpTool === 'planet.generate_svg_stamp') {
    const stampKind = String(args.stampKind ?? 'SATURN');
    const svg =
      stampKind === 'DINO' ? DEMO_DINO_SVG : stampKind === 'ROCKET' ? DEMO_ROCKET_SVG : DEMO_SATURN_SVG;
    const filename = `${stampKind}_STAMP_${String(Date.now()).slice(-3)}.SVG`;
    const rec: DemoVfsRecord = {
      key: makeVfsKey(input.profileId, 'My Art', filename),
      profileId: input.profileId,
      folder: 'My Art',
      subpath: '',
      name: filename,
      isDirectory: false,
      extension: '.PNG',
      mimeType: 'image/svg+xml',
      textContent: svg,
      previewImageUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
      sizeBytes: svg.length,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await vfsPut(rec);
    generatedStampFilename = filename;
    broadcastWsEvent({ type: 'FILES_UPDATED', folder: 'My Art' });
  } else if (line.mcpTool === 'edu.generate_practice' || line.mcpTool === 'worksheet.generate_followup') {
    const wsId = `ws-compass-${Date.now()}`;
    const filename =
      line.mcpTool === 'worksheet.generate_followup'
        ? `ADAPTIVE_FOLLOWUP_${String(Date.now()).slice(-3)}.PDF`
        : `ROCKET_PRACTICE_${String(Date.now()).slice(-3)}.PDF`;
    const childProfile = state.profiles.find((p) => p.id === input.profileId);
    const built = await buildDemoFillablePdf({
      title:
        line.mcpTool === 'worksheet.generate_followup'
          ? 'Adaptive Follow-Up: Make-a-Ten Twin'
          : 'Rocket Boost Practice: Friendly Tens',
      subtitle: 'Compiled Live in Browser via pdf-lib · Daylight Ivory',
      subject: 'math',
      gradeBand: '1',
      skillTag: 'make-a-ten-addition',
      studentName: childProfile?.displayName ?? 'Leo',
      instructions: 'Type each answer and click Turn In for coins!',
      scaffoldKind: 'ten_frame',
      problems: [
        { id: 'q1', prompt: '8 + 6 = [  ]', answer: '14' },
        { id: 'q2', prompt: '9 + 4 = [  ]', answer: '13' },
        { id: 'q3', prompt: '7 + 8 = [  ]', answer: '15' },
        { id: 'q4', prompt: '10 + [  ] = 16', answer: '6' },
        { id: 'q5', prompt: '15 = 8 + [  ]', answer: '7' },
        { id: 'q6', prompt: 'Honors ★: 9 + 5 + 1 = [  ]', answer: '15' },
      ],
    });
    const vfsKey = makeVfsKey(input.profileId, 'School', filename);
    await vfsPut({
      key: vfsKey,
      profileId: input.profileId,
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
      childId: input.profileId,
      title:
        line.mcpTool === 'worksheet.generate_followup'
          ? 'Adaptive Follow-Up: Make-a-Ten Twin'
          : 'Rocket Boost Practice: Friendly Tens',
      subject: 'math',
      gradeBand: '1',
      skillTag: 'make-a-ten-addition',
      sourceType: 'grokbot_generated',
      challengeMode: line.mcpTool === 'worksheet.generate_followup' ? 'same_challenge' : 'baseline',
      pageCount: 1,
      deskRelativePath: `School/${filename}`,
      rewardCoins: line.mcpTool === 'edu.generate_practice' ? 5 : 15,
      status: 'assigned',
      fields: built.fields,
      savedValues: {},
      scratchworkDataUrls: {},
      previewPageUrls: [built.previewDataUrl],
      pdfUrl: `/api/kid/worksheets/${encodeURIComponent(wsId)}/pdf`,
      origin: line.mcpTool === 'edu.generate_practice' ? 'kid_practice' : 'parent_assigned',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const record: DemoWorksheetRecord = {
      doc,
      answerKey: built.answerKey,
      attempts: [],
      vfsKey,
    };
    state.worksheets[wsId] = record;
    generatedWorksheet = doc;
    broadcastWsEvent({ type: 'WORKSHEET_UPDATED', profileId: input.profileId, worksheetId: wsId, status: 'assigned', title: doc.title });
    broadcastWsEvent({ type: 'FILES_UPDATED', folder: 'School' });
  } else if (line.mcpTool === 'schedule.preview_mutation') {
    const child = state.childrenState[input.profileId];
    const before = child?.curriculumPlan.weekdayLoad ?? { mon: 4, tue: 3, wed: 4, thu: 2, fri: 2 };
    stagedProposal = {
      proposalId: `prop-${Date.now()}`,
      profileId: input.profileId,
      summary: input.prompt?.trim()
        ? `Staged MCP diff for "${input.prompt.trim().slice(0, 64)}"`
        : 'Rebalance Mon–Fri pacing to 3 tasks/day while keeping family break weeks intact.',
      mcpCalls: ['schedule.rebalance_week(profileId, targetPerDay=3)'],
      weekdayLoadBefore: { ...before },
      weekdayLoadAfter: { mon: 3, tue: 3, wed: 3, thu: 3, fri: 3 },
      affectedWeeks: [9, 10, 11],
      coursesAffected: ['Grade 1–2 Honors Math', 'Phonogram & Chunk Studio'],
      status: 'pending',
      createdAt: nowIso,
      expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
      actionKind: 'rebalance_week',
    };
    if (child) child.pendingProposal = stagedProposal;
    broadcastWsEvent({ type: 'MCP_PROPOSAL_UPDATED', profileId: input.profileId, proposal: stagedProposal });
  }

  // Emit live canvas command to kid shell
  broadcastWsEvent({ type: 'MCP_CANVAS_COMMAND', command });

  // Append live McpAuditEntry to shared store
  const auditEntry: McpAuditEntry = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    plane: line.plane === 'mcp:parent_store' ? 'parent_store' : 'kid_tutor',
    profileId: input.profileId,
    appSlug,
    toolName: line.mcpTool,
    displayTag,
    summary: line.parentExplanation,
    createdAt: nowIso,
  };
  state.mcpAudit = [auditEntry, ...state.mcpAudit].slice(0, 60);
  await saveDemoState(state);
  broadcastStateChanged('mcp_audit');

  return {
    line,
    reply,
    command,
    auditEntry,
    generatedWorksheet,
    generatedStampFilename,
    stagedProposal,
  };
}
