import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distRoot = path.resolve(__dirname, '../dist');
const distServices = path.join(distRoot, 'services');

const schema = await import(path.join(distRoot, 'db/schema.js'));
const { GrokbotBridgeService } = await import(path.join(distServices, 'grokbot-bridge.js'));
const {
  generateAdaptiveFollowUpBlueprint,
  compileBlueprintWorksheetPdf,
} = await import(path.join(distServices, 'worksheet-pdf-builder.js'));

// Ephemeral in-memory DB so we NEVER lock or touch /var/lib/xploreos/xploreos.sqlite
const sqlite = new Database(':memory:');
sqlite.exec(`
  CREATE TABLE grokbot_config (
    id TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 1,
    mode TEXT NOT NULL DEFAULT 'live',
    api_base TEXT NOT NULL DEFAULT 'https://api2.cursor.sh',
    access_token TEXT NOT NULL DEFAULT '',
    refresh_token TEXT NOT NULL DEFAULT '',
    allowed_agent_id TEXT NOT NULL DEFAULT '',
    display_name TEXT NOT NULL DEFAULT 'Compass',
    avatar_url TEXT NOT NULL DEFAULT '/assets/avatar-grokbot-pal.jpg',
    economy_tier TEXT NOT NULL DEFAULT 'learn',
    max_messages_per_hour INTEGER NOT NULL DEFAULT 20,
    earn_coins_per_quest INTEGER NOT NULL DEFAULT 5,
    cloud_hardening_json TEXT NOT NULL DEFAULT '{}',
    last_error TEXT,
    updated_at INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE grokbot_threads (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL,
    title TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE grokbot_messages (
    id TEXT PRIMARY KEY,
    remote_entry_id TEXT,
    thread_id TEXT NOT NULL DEFAULT 'default',
    role TEXT NOT NULL,
    text_sanitized TEXT NOT NULL,
    attachments_json TEXT NOT NULL DEFAULT '[]',
    suggested_replies_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'complete',
    coins_awarded INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    profile_id TEXT NOT NULL DEFAULT 'child-explorer'
  );
  CREATE TABLE coin_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    delta INTEGER NOT NULL,
    reason_type TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    app_slug TEXT,
    created_at INTEGER NOT NULL,
    profile_id TEXT NOT NULL DEFAULT 'child-explorer'
  );
`);
const db = drizzle(sqlite, { schema });

const bridge = new GrokbotBridgeService({
  db,
  mediaDir: '/tmp/xploreos-live-verify-media',
  getPolicies: () => ({}),
  getPiggyBankBalance: () => 45,
  addLedgerEntry: () => 45,
  broadcastShellEvent: () => {},
});
await bridge.init();

const cfg = bridge.getPublicConfig();
console.log('[live-worksheet-verify] Bridge config:', {
  enabled: cfg.enabled,
  mode: cfg.mode,
  engine: cfg.engine,
  cliAvailable: cfg.cliAvailable,
  hasCredentials: cfg.hasCredentials,
  connectionStatus: cfg.connectionStatus,
});

const agentsRes = await bridge.listParentAgents('child-explorer');
const xploreBot =
  agentsRes.agents.find((a) => /xploreos/i.test(a.name)) ?? agentsRes.agents[0];
if (!xploreBot) {
  throw new Error('No live GrokBot agents found in roster');
}
console.log('[live-worksheet-verify] Target live Temporal bot:', {
  agentId: xploreBot.agentId,
  name: xploreBot.name,
});

await bridge.updateConfig({
  enabled: true,
  mode: 'live',
  allowedAgentId: xploreBot.agentId,
});

const liveRunner = async (prompt) => {
  const res = await bridge.runStructuredParentPrompt({
    profileId: 'child-explorer',
    agentId: xploreBot.agentId,
    prompt,
    timeoutMs: 60_000,
  });
  console.log(
    `[live-worksheet-verify] runStructuredParentPrompt ok=${res.ok} engine=${res.engineUsed} ${res.durationMs}ms chars=${res.rawReply.length}${res.error ? ` err=${res.error}` : ''}`
  );
  if (!res.ok) return null;
  console.log('[live-worksheet-verify] RAW PREVIEW:', res.rawReply.slice(0, 260).replace(/\s+/g, ' '));
  return res.rawReply;
};

const mathSource = {
  id: 'ws-live-15d',
  childId: 'child-explorer',
  title: 'Math-U-See Alpha — Systematic Review 15D',
  subject: 'math',
  gradeBand: '1',
  skillTag: 'vertical_and_horizontal_addition',
  sourceType: 'camera_upload',
  pageCount: 1,
  deskRelativePath: 'School/Math_15D.pdf',
  rewardCoins: 15,
  status: 'submitted',
  fields: [
    { id: 'q1', index: 1, page: 0, kind: 'number_box', rectPct: { x: 0.2, y: 0.2, w: 0.1, h: 0.05 }, promptSummary: '5 + 5', tabOrder: 1 },
    { id: 'q2', index: 2, page: 0, kind: 'number_box', rectPct: { x: 0.5, y: 0.2, w: 0.1, h: 0.05 }, promptSummary: '3 + 7', tabOrder: 2 },
    { id: 'q4', index: 4, page: 0, kind: 'number_box', rectPct: { x: 0.5, y: 0.35, w: 0.12, h: 0.05 }, promptSummary: '200 + 300', tabOrder: 4 },
    { id: 'q6', index: 6, page: 0, kind: 'number_box', rectPct: { x: 0.5, y: 0.5, w: 0.1, h: 0.05 }, promptSummary: '8 + 6', tabOrder: 6 },
    { id: 'q11', index: 11, page: 0, kind: 'number_box', rectPct: { x: 0.6, y: 0.8, w: 0.1, h: 0.05 }, promptSummary: '9 + 8', tabOrder: 11 },
  ],
  savedValues: {},
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

console.log('\n=== LIVE TEST 1: MATH 15D -> MORE LIKE THIS ===');
const mathGen = await generateAdaptiveFollowUpBlueprint({
  sourceWorksheet: mathSource,
  mode: 'same_challenge',
  childName: 'Leo',
  ageTheme: 'explorers',
  grokbotRunner: liveRunner,
});
console.log('[LIVE TEST 1]', JSON.stringify({
  engine: mathGen.engine,
  title: mathGen.blueprint.title,
  rationale: mathGen.blueprint.pedagogicalRationale,
  sections: mathGen.blueprint.sections.map((s) => ({ heading: s.heading, visual: s.visualModel?.kind, count: s.items.length })),
  sampleItems: mathGen.blueprint.sections.flatMap((s) =>
    s.items.map((it) => `${it.number}. ${it.promptText} => ${it.answerKeys.map((k) => k.acceptedAnswers.join('/')).join(',')}`)
  ),
}, null, 2));

const pdf1 = await compileBlueprintWorksheetPdf({
  blueprint: mathGen.blueprint,
  outputPdfPath: '/tmp/live-grok-math-verify.pdf',
  childName: 'Leo',
});
console.log('[LIVE TEST 1 PDF]', { pageCount: pdf1.pageCount, fields: pdf1.fields.length, answerKeys: pdf1.answerKey.length });
await fs.rm('/tmp/live-grok-math-verify.pdf', { force: true });

const geoSource = {
  id: 'ws-live-geo',
  childId: 'child-explorer',
  title: 'Use Vocabulary: Places and Regions (Pennsylvania Map)',
  subject: 'geography',
  gradeBand: '1',
  skillTag: 'word_bank_context_and_diagram',
  sourceType: 'camera_upload',
  wordBank: ['border', 'capital', 'state'],
  pageCount: 1,
  deskRelativePath: 'School/Pennsylvania_Map.pdf',
  rewardCoins: 15,
  status: 'submitted',
  fields: [
    { id: 'g1', index: 1, page: 0, kind: 'text_line', rectPct: { x: 0.3, y: 0.3, w: 0.2, h: 0.04 }, promptSummary: '1. A _____ is part of a country.', tabOrder: 1 },
    { id: 'g2', index: 2, page: 0, kind: 'text_line', rectPct: { x: 0.3, y: 0.4, w: 0.2, h: 0.04 }, promptSummary: '2. A _____ is a line between two places.', tabOrder: 2 },
    { id: 'g3', index: 3, page: 0, kind: 'text_line', rectPct: { x: 0.3, y: 0.5, w: 0.2, h: 0.04 }, promptSummary: '3. A _____ is a special city.', tabOrder: 3 },
    { id: 'g4', index: 4, page: 0, kind: 'text_line', rectPct: { x: 0.4, y: 0.75, w: 0.2, h: 0.04 }, promptSummary: 'Map border callout', tabOrder: 4 },
    { id: 'g5', index: 5, page: 0, kind: 'text_line', rectPct: { x: 0.7, y: 0.75, w: 0.2, h: 0.04 }, promptSummary: 'Map capital callout', tabOrder: 5 },
  ],
  savedValues: {},
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

console.log('\n=== LIVE TEST 2: GEOGRAPHY PENNSYLVANIA MAP -> HARDER ===');
const geoGen = await generateAdaptiveFollowUpBlueprint({
  sourceWorksheet: geoSource,
  mode: 'harder',
  childName: 'Leo',
  ageTheme: 'explorers',
  grokbotRunner: liveRunner,
});
console.log('[LIVE TEST 2]', JSON.stringify({
  engine: geoGen.engine,
  title: geoGen.blueprint.title,
  wordBank: geoGen.blueprint.wordBank,
  rationale: geoGen.blueprint.pedagogicalRationale,
  sections: geoGen.blueprint.sections.map((s) => ({ heading: s.heading, visual: s.visualModel?.kind, count: s.items.length })),
  sampleItems: geoGen.blueprint.sections.flatMap((s) =>
    s.items.map((it) => `${it.number}. ${it.promptText} => ${it.answerKeys.map((k) => k.acceptedAnswers.join('/')).join(',')}`)
  ),
}, null, 2));

const pdf2 = await compileBlueprintWorksheetPdf({
  blueprint: geoGen.blueprint,
  outputPdfPath: '/tmp/live-grok-geo-verify.pdf',
  childName: 'Leo',
});
console.log('[LIVE TEST 2 PDF]', { pageCount: pdf2.pageCount, fields: pdf2.fields.length, answerKeys: pdf2.answerKey.length });
await fs.rm('/tmp/live-grok-geo-verify.pdf', { force: true });

sqlite.close();
await fs.rm('/tmp/xploreos-live-verify-media', { recursive: true, force: true }).catch(() => {});

if (mathGen.engine !== 'grokbot' || geoGen.engine !== 'grokbot') {
  console.error(`FAIL: Expected engine === 'grokbot' for both, got math=${mathGen.engine}, geo=${geoGen.engine}`);
  process.exit(1);
}
console.log('\n=== PASS: BOTH LIVE GROKBOT WORKSHEETS GENERATED & COMPILED ===');
