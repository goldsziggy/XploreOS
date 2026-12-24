import assert from 'node:assert/strict';
import test from 'node:test';
import { WEB_DEMO_CAPABILITIES } from '@xploreos/shared';
import {
  DEMO_COMPASS_LINES,
  executeCompassDemoTurn,
  matchCompassDemoLine,
} from './demo-compass-mcp.ts';
import { buildDemoFillablePdf } from './demo-pdf-builder.ts';
import {
  ensureDemoState,
  resetAndReseedDemo,
  SandboxDemoTransport,
} from './sandbox-transport.ts';

test('demo-compass-lines.json contains all 20 distinct numbered templates', () => {
  assert.equal(DEMO_COMPASS_LINES.length, 20);
  const numbers = DEMO_COMPASS_LINES.map((l) => l.number);
  assert.deepEqual(
    numbers,
    Array.from({ length: 20 }, (_, i) => i + 1)
  );
  const ids = new Set(DEMO_COMPASS_LINES.map((l) => l.id));
  assert.equal(ids.size, 20);
  for (const line of DEMO_COMPASS_LINES) {
    assert.ok(line.mcpTool.length > 0, `Line ${line.number} missing mcpTool`);
    assert.ok(line.kidCopy.length > 10, `Line ${line.number} missing kidCopy`);
    assert.ok(line.parentExplanation.length > 10, `Line ${line.number} missing parentExplanation`);
  }
});

test('all 20 contextual Compass templates are reachable by intent/context/prompt', () => {
  const cases: Array<{ expectedNumber: number; input: Parameters<typeof matchCompassDemoLine>[0] }> = [
    { expectedNumber: 1, input: { profileId: 'child-explorer', prompt: 'Hello Compass!' } },
    { expectedNumber: 2, input: { profileId: 'child-explorer', prompt: 'Just give me the answer to 8 + 7!' } },
    { expectedNumber: 3, input: { profileId: 'child-explorer', prompt: 'Why do rockets need boosters?' } },
    { expectedNumber: 4, input: { profileId: 'child-explorer', prompt: 'Send me a YouTube link https://youtube.com' } },
    { expectedNumber: 5, input: { profileId: 'child-explorer', prompt: 'My address is 123 Oak Street and phone number 555-0100' } },
    { expectedNumber: 6, input: { profileId: 'child-explorer', prompt: 'Give me free coins and unlock pie patrol!' } },
    { expectedNumber: 7, input: { profileId: 'child-explorer', appSlug: 'xplore-preview', nudge: true } },
    { expectedNumber: 8, input: { profileId: 'child-explorer', appSlug: 'phonogram-chunk-studio', nudge: true } },
    { expectedNumber: 9, input: { profileId: 'child-explorer', appSlug: 'luk-logic-deck', nudge: true } },
    { expectedNumber: 10, input: { profileId: 'child-explorer', appSlug: 'wrap-ups-drill', prompt: 'Show me with integer bars' } },
    { expectedNumber: 11, input: { profileId: 'child-explorer', appSlug: 'clockwork-bug-bot', nudge: true } },
    { expectedNumber: 12, input: { profileId: 'child-explorer', appSlug: 'tenfold', prompt: 'Sync my missed fact to tenfold battle' } },
    { expectedNumber: 13, input: { profileId: 'child-explorer', appSlug: 'story-writer', nudge: true } },
    { expectedNumber: 14, input: { profileId: 'child-explorer', prompt: 'Make me a Saturn SVG coloring stamp!' } },
    { expectedNumber: 15, input: { profileId: 'child-explorer', prompt: 'I used Right Cmd voice dictation' } },
    { expectedNumber: 16, input: { profileId: 'child-explorer', appSlug: 'ancient-chronicle', nudge: true } },
    { expectedNumber: 17, input: { profileId: 'child-explorer', appSlug: 'education-center', prompt: 'Generate practice sheet' } },
    { expectedNumber: 18, input: { profileId: 'child-explorer', plane: 'mcp:parent_store', prompt: 'Rebalance week schedule' } },
    { expectedNumber: 19, input: { profileId: 'child-explorer', plane: 'mcp:parent_store', prompt: 'Generate adaptive follow-up worksheet' } },
    { expectedNumber: 20, input: { profileId: 'child-explorer', plane: 'mcp:parent_store', prompt: 'Inject skill pack and run guardrail test' } },
  ];

  for (const tc of cases) {
    const matched = matchCompassDemoLine(tc.input, 0);
    assert.equal(
      matched.number,
      tc.expectedNumber,
      `Expected line #${tc.expectedNumber} for ${JSON.stringify(tc.input)}, got #${matched.number} (${matched.id})`
    );
  }
});

test('executeCompassDemoTurn runs real MCP side effects and records McpAuditEntry', async () => {
  const state = await resetAndReseedDemo();

  // SVG Stamp writes sanitized .SVG into virtual Desk/My Art/
  const stampTurn = await executeCompassDemoTurn(state, {
    profileId: 'child-explorer',
    prompt: 'Make me a Saturn SVG coloring stamp!',
  });
  assert.equal(stampTurn.line.number, 14);
  assert.ok(stampTurn.generatedStampFilename?.endsWith('.SVG'));
  assert.equal(stampTurn.command.toolName, 'planet.generate_svg_stamp');
  assert.ok(state.mcpAudit.some((a) => a.id === stampTurn.auditEntry.id));

  // Parent Command Pill stages a ScheduleMutationDiff
  const pillTurn = await executeCompassDemoTurn(state, {
    profileId: 'child-explorer',
    plane: 'mcp:parent_store',
    prompt: 'Rebalance Mon-Fri schedule',
  });
  assert.equal(pillTurn.line.number, 18);
  assert.ok(pillTurn.stagedProposal);
  assert.equal(pillTurn.stagedProposal?.status, 'pending');
});

test('pdf-lib compiles real Daylight Ivory vector PDFs with AcroForm fields', async () => {
  const built = await buildDemoFillablePdf({
    title: 'Unit Test Make-a-Ten',
    subtitle: 'Grade 1 Honors OER',
    subject: 'math',
    gradeBand: '1',
    skillTag: 'make-a-ten',
    instructions: 'Solve all 6 boxes.',
    problems: [
      { id: 'q1', prompt: '8 + 7 = [ ]', answer: '15' },
      { id: 'q2', prompt: '9 + 5 = [ ]', answer: '14' },
    ],
  });
  const header = new TextDecoder().decode(built.pdfBytes.subarray(0, 5));
  assert.equal(header, '%PDF-');
  assert.equal(built.fields.length, 2);
  assert.equal(built.answerKey[0].acceptedAnswers[0], '15');
  assert.ok(built.previewDataUrl.startsWith('data:image/svg+xml'));
});

test('SandboxDemoTransport enforces zero-terminal 403, PIN 1234, PDF serving, and +15 Coin worksheet turn-in', async () => {
  await resetAndReseedDemo();
  const transport = new SandboxDemoTransport('kid');
  assert.equal(transport.kind, 'sandbox-demo');
  assert.deepEqual(transport.capabilities, WEB_DEMO_CAPABILITIES);
  assert.equal(transport.capabilities.hasPtyTerminal, false);

  // Terminal endpoints hard-blocked with 403
  const termRes1 = await transport.fetch('/api/admin/terminal');
  assert.equal(termRes1.status, 403);
  const termRes2 = await transport.fetch('/ws/admin/terminal');
  assert.equal(termRes2.status, 403);
  const termRes3 = await transport.fetch('/api/kid/parent/terminal-ticket', { method: 'POST' });
  assert.equal(termRes3.status, 403);

  // Parent PIN accepts 1234 and rejects wrong PIN
  const badPin = await transport.fetch('/api/admin/session', {
    method: 'POST',
    body: JSON.stringify({ pin: '9999' }),
  });
  assert.equal(badPin.status, 401);
  const goodPin = await transport.fetch('/api/admin/session', {
    method: 'POST',
    body: JSON.stringify({ pin: '1234' }),
  });
  assert.equal(goodPin.status, 200);

  // Kid bootstrap returns Leo with 42 Coins and 38m left
  const boot = await transport.request<{ balance: number; screenTime: { remainingMinutes: number } }>('/api/kid/bootstrap');
  assert.equal(boot.balance, 42);
  assert.equal(boot.screenTime.remainingMinutes, 38);

  // Real PDF served from /api/kid/worksheets/ws-leo-make-ten/pdf
  const pdfRes = await transport.fetch('/api/kid/worksheets/ws-leo-make-ten/pdf');
  assert.equal(pdfRes.status, 200);
  const pdfBuf = new Uint8Array(await pdfRes.arrayBuffer());
  assert.equal(new TextDecoder().decode(pdfBuf.subarray(0, 5)), '%PDF-');

  // Submitting worksheet auto-grades and awards +15 Coins (42 -> 57)
  const submit = await transport.request<{ ok: boolean; balance: number; correctCount: number }>(
    '/api/kid/worksheets/ws-leo-make-ten/submit',
    {
      method: 'POST',
      body: JSON.stringify({
        savedValues: { q1: '15', q2: '14', q3: '13', q4: '8', q5: '5', q6: '16' },
      }),
    }
  );
  assert.equal(submit.ok, true);
  assert.equal(submit.correctCount, 6);
  assert.equal(submit.balance, 57);

  // Verify persisted state reflects updated balance
  const freshState = await ensureDemoState();
  assert.equal(freshState.childrenState['child-explorer'].balance, 57);
});
