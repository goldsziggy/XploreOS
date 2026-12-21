import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import {
  FIRST_CHILD_ID,
  type ShellWsEvent,
  type SystemPolicies,
} from '@xploreos/shared';
import * as schema from '../db/schema.js';
import {
  GrokBotCliAdapter,
  extractGbotError,
  resolveGbotBinPath,
} from './grokbot-cli-adapter.js';
import {
  GrokbotBridgeService,
  decodeTranscriptBody,
  readSandSecretsAuth,
} from './grokbot-bridge.js';
import {
  createChild,
  ensureProfileWorld,
  getChild,
  setChildGrokbotAssignment,
  updateChild,
} from './profiles.js';

function createTestPolicies(): SystemPolicies {
  return {
    bedtimeStart: '23:59',
    bedtimeEnd: '23:59',
    maxVolumePercent: 75,
    dailyScreenLimitMinutes: 90,
    freeExploreMode: false,
    bedtimeOverrideUntilMs: 0,
    dictationHotkey: 'right_cmd',
    dictationMode: 'both',
    macKeyboardMode: true,
  };
}

function createFullTestDb() {
  const sqlite = new Database(':memory:');
  sqlite.exec(`
    CREATE TABLE coin_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      delta INTEGER NOT NULL,
      reason_type TEXT NOT NULL,
      app_slug TEXT,
      note TEXT,
      created_at INTEGER NOT NULL,
      profile_id TEXT NOT NULL DEFAULT '${FIRST_CHILD_ID}'
    );
    CREATE TABLE mail_messages (
      id TEXT PRIMARY KEY,
      direction TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE activity_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      app_slug TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE system_policies (
      id INTEGER PRIMARY KEY,
      parent_pin TEXT NOT NULL DEFAULT '1234',
      daily_screen_limit_minutes INTEGER NOT NULL DEFAULT 90
    );
    INSERT INTO system_policies (id, parent_pin, daily_screen_limit_minutes) VALUES (1, '1234', 90);
    CREATE TABLE grokbot_config (
      id TEXT PRIMARY KEY DEFAULT 'default',
      enabled INTEGER NOT NULL DEFAULT 1,
      mode TEXT NOT NULL DEFAULT 'mock',
      allowed_agent_id TEXT NOT NULL DEFAULT 'bot-sparky-tutor',
      display_name TEXT NOT NULL DEFAULT 'Compass',
      avatar_url TEXT NOT NULL DEFAULT '/assets/avatar-grokbot-pal.jpg',
      economy_tier TEXT NOT NULL DEFAULT 'learn',
      max_messages_per_hour INTEGER NOT NULL DEFAULT 20,
      earn_coins_per_quest INTEGER NOT NULL DEFAULT 5,
      api_base TEXT NOT NULL DEFAULT 'https://api2.cursor.sh',
      access_token TEXT NOT NULL DEFAULT '',
      refresh_token TEXT NOT NULL DEFAULT '',
      cloud_hardening_json TEXT NOT NULL DEFAULT '{"noVaultPayments":false,"noPersonalConnectors":false,"noLocalExec":false,"kidSafePrompt":false}',
      last_error TEXT,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE grokbot_messages (
      id TEXT PRIMARY KEY,
      remote_entry_id TEXT,
      role TEXT NOT NULL,
      text_sanitized TEXT NOT NULL,
      attachments_json TEXT NOT NULL DEFAULT '[]',
      suggested_replies_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'complete',
      coins_awarded INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      profile_id TEXT NOT NULL DEFAULT '${FIRST_CHILD_ID}'
    );
  `);
  ensureProfileWorld(sqlite);
  return { sqlite, db: drizzle(sqlite, { schema }) };
}

// ============================================================================
// 1. profiles.ts migration & setChildGrokbotAssignment()
// ============================================================================

test('profiles.ts migrates grokbot_agent_id and grokbot_display_name idempotently and updates assignments', () => {
  const sqlite = new Database(':memory:');
  try {
    // Legacy schema without grokbot columns
    sqlite.exec(`
      CREATE TABLE profiles (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        display_name TEXT NOT NULL,
        avatar_url TEXT NOT NULL,
        theme TEXT NOT NULL DEFAULT 'explorers',
        daily_limit_minutes INTEGER NOT NULL DEFAULT 90,
        apps_restricted INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE coin_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, delta INTEGER NOT NULL, reason_type TEXT NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE mail_messages (id TEXT PRIMARY KEY, direction TEXT NOT NULL, status TEXT NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE activity_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, app_slug TEXT NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE grokbot_messages (id TEXT PRIMARY KEY, role TEXT NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE system_policies (id INTEGER PRIMARY KEY, parent_pin TEXT NOT NULL DEFAULT '1234', daily_screen_limit_minutes INTEGER NOT NULL DEFAULT 90);
      INSERT INTO system_policies (id, parent_pin, daily_screen_limit_minutes) VALUES (1, '1234', 90);
      INSERT INTO profiles (id, kind, display_name, avatar_url, theme, daily_limit_minutes, apps_restricted, sort_order, created_at)
      VALUES ('${FIRST_CHILD_ID}', 'child', 'Explorer', '/assets/avatar-fox.png', 'explorers', 90, 0, 0, 1);
    `);

    ensureProfileWorld(sqlite);
    ensureProfileWorld(sqlite); // idempotent second call

    const cols = sqlite.prepare('PRAGMA table_info(profiles)').all() as Array<{ name: string }>;
    assert.ok(cols.some((c) => c.name === 'grokbot_agent_id'));
    assert.ok(cols.some((c) => c.name === 'grokbot_display_name'));

    const initial = getChild(sqlite, FIRST_CHILD_ID);
    assert.ok(initial);
    assert.equal(initial.grokbotAgentId, null);
    assert.equal(initial.grokbotDisplayName, null);

    const assigned = setChildGrokbotAssignment(sqlite, FIRST_CHILD_ID, 'bot-hoot-stories', 'Professor Hoot');
    assert.equal(assigned.ok, true);
    if (assigned.ok) {
      assert.equal(assigned.child.grokbotAgentId, 'bot-hoot-stories');
      assert.equal(assigned.child.grokbotDisplayName, 'Professor Hoot');
    }

    const viaUpdate = updateChild(sqlite, FIRST_CHILD_ID, {
      grokbotAgentId: 'bot-astro-lab',
      grokbotDisplayName: 'Astro',
    });
    assert.equal(viaUpdate.ok, true);
    if (viaUpdate.ok) {
      assert.equal(viaUpdate.child.grokbotAgentId, 'bot-astro-lab');
      assert.equal(viaUpdate.child.grokbotDisplayName, 'Astro');
    }

    const cleared = setChildGrokbotAssignment(sqlite, FIRST_CHILD_ID, null, null);
    assert.equal(cleared.ok, true);
    if (cleared.ok) {
      assert.equal(cleared.child.grokbotAgentId, null);
      assert.equal(cleared.child.grokbotDisplayName, null);
    }

    const missing = setChildGrokbotAssignment(sqlite, 'child-does-not-exist', 'bot-1', 'Ghost');
    assert.equal(missing.ok, false);
  } finally {
    sqlite.close();
  }
});

// ============================================================================
// 2. Real GrokBotCliAdapter CRUD against temp --files --dir + error extraction
// ============================================================================

test('GrokBotCliAdapter performs full real gbot --files CRUD and extracts structured JSON errors', async () => {
  const binPath = resolveGbotBinPath();
  assert.ok(binPath, 'expected installed grok-bot-cli binary');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xplore-gbot-files-'));
  try {
    const adapter = new GrokBotCliAdapter({ filesDir: tmpDir });

    // Starts empty
    const initialList = await adapter.listBots();
    assert.deepEqual(initialList, []);

    // Create bot with rich fields
    const created = await adapter.createBot({
      name: 'Astro Explorer',
      title: 'Space & Science Tutor',
      description: 'Explain space and science warmly in plain kid-friendly sentences.',
      avatarShape: 'gem',
      avatarColor: 'blue',
    });
    assert.ok(created.agentId.length > 0);
    assert.equal(created.name, 'Astro Explorer');
    assert.equal(created.title, 'Space & Science Tutor');
    assert.equal(created.description, 'Explain space and science warmly in plain kid-friendly sentences.');
    assert.equal(created.kind, 'bot');
    assert.equal(created.avatarShape, 'gem');
    assert.equal(created.avatarColor, 'blue');
    assert.equal(created.notifyOnAgentUpdates, true);
    assert.equal(created.hiddenFromSidebar, false);
    assert.equal(created.source, 'files');

    // List bots returns created bot
    const listed = await adapter.listBots();
    assert.equal(listed.length, 1);
    assert.equal(listed[0].agentId, created.agentId);
    assert.equal(listed[0].avatarColor, 'blue');
    assert.equal(listed[0].avatarShape, 'gem');

    // Get bot by id
    const fetched = await adapter.getBot(created.agentId);
    assert.equal(fetched.agentId, created.agentId);
    assert.equal(fetched.name, 'Astro Explorer');

    // Update bot (name, title, description, avatar, notify off, hidden on)
    const updated = await adapter.updateBot(created.agentId, {
      name: 'Professor Hoot',
      title: 'Story Coach',
      description: 'Guide imaginative bedtime adventures and rhyming games.',
      avatarShape: 'cloud',
      avatarColor: 'violet',
      notifyOnAgentUpdates: false,
      hiddenFromSidebar: true,
    });
    assert.equal(updated.agentId, created.agentId);
    assert.equal(updated.name, 'Professor Hoot');
    assert.equal(updated.title, 'Story Coach');
    assert.equal(updated.description, 'Guide imaginative bedtime adventures and rhyming games.');
    assert.equal(updated.avatarShape, 'cloud');
    assert.equal(updated.avatarColor, 'violet');
    assert.equal(updated.notifyOnAgentUpdates, false);
    assert.equal(updated.hiddenFromSidebar, true);

    // Rejects invalid avatar color & shape before spawning
    await assert.rejects(
      () =>
        adapter.createBot({
          name: 'Bad Color Bot',
          avatarColor: 'neon-pink' as never,
        }),
      /Invalid avatarColor/i
    );
    await assert.rejects(
      () =>
        adapter.createBot({
          name: 'Bad Shape Bot',
          avatarShape: 'triangle-pyramid' as never,
        }),
      /Invalid avatarShape/i
    );

    // Rejects flag-like ref starting with "-"
    await assert.rejects(() => adapter.getBot('--files'), /must not start with "-"/i);
    await assert.rejects(() => adapter.updateBot('-bad', { name: 'X' }), /must not start with "-"/i);

    // Real gbot structured JSON error on missing bot ref
    await assert.rejects(() => adapter.getBot('nonexistent-bot-id-xyz'), /No bot or group named/i);

    // Verify extractGbotError against real gbot CLI_INPUT_INVALID JSON (invalid color & shape)
    for (const [flag, badVal] of [
      ['--avatar-color', 'neon'],
      ['--avatar-shape', 'pyramid'],
    ] as const) {
      const proc = spawnSync(
        process.execPath,
        [binPath, 'bots', 'create', '--name', 'Invalid', flag, badVal, '--files', '--dir', tmpDir, '--json'],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
      );
      assert.notEqual(proc.status, 0);
      const extracted = extractGbotError(
        proc.stdout ?? '',
        proc.stderr ?? '',
        proc.status,
        {},
        'gbot bots create failed'
      );
      assert.match(extracted, /CLI_INPUT_INVALID/);
      assert.match(extracted, new RegExp(flag));
    }

    // Verify extractGbotError handles string { error: "..." } and redacts secrets
    const redactedErr = extractGbotError(
      JSON.stringify({ error: 'Gateway auth failed for token gw-secret-999999' }),
      '',
      1,
      { gatewayToken: 'gw-secret-999999' },
      'fallback'
    );
    assert.ok(!redactedErr.includes('gw-secret-999999'));
    assert.match(redactedErr, /\[secret-redacted\]/);

    // Delete bot and confirm list is empty again
    const deleted = await adapter.deleteBot(created.agentId);
    assert.equal(deleted.agentId, created.agentId);
    const afterDelete = await adapter.listBots();
    assert.deepEqual(afterDelete, []);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ============================================================================
// 3. GrokbotBridgeService mock CRUD, per-child assignment, skills & test prompt
// ============================================================================

test('GrokbotBridgeService supports mock CRUD, per-child companions, skills, test prompts without pollution, and default delete guard', async () => {
  const { sqlite, db } = createFullTestDb();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xplore-companion-bridge-'));
  const envFile = path.join(tmpDir, 'grokbot.env');
  const events: ShellWsEvent[] = [];
  let balance = 50;

  // Create sibling child profile ("Maya")
  const mayaRes = createChild(sqlite, { displayName: 'Maya', theme: 'adventurers' }, []);
  assert.equal(mayaRes.ok, true);
  if (!mayaRes.ok) throw new Error('Failed to create Maya');
  const mayaId = mayaRes.child.id;

  try {
    const bridge = new GrokbotBridgeService({
      db,
      mediaDir: path.join(tmpDir, 'media'),
      envFilePath: envFile,
      getPolicies: createTestPolicies,
      getPiggyBankBalance: () => balance,
      addLedgerEntry: (delta, reasonType, note, appSlug) => {
        balance += delta;
        db.insert(schema.coinLedger)
          .values({
            delta,
            reasonType,
            appSlug: appSlug ?? null,
            note,
            createdAt: new Date(),
            profileId: FIRST_CHILD_ID,
          })
          .run();
        return balance;
      },
      broadcastShellEvent: (ev) => events.push(ev),
      getChildFirstName: (profileId) => getChild(sqlite, profileId)?.displayName,
      getChildAssignment: (profileId) => {
        const child = getChild(sqlite, profileId);
        if (!child) return null;
        return {
          agentId: child.grokbotAgentId ?? null,
          displayName: child.grokbotDisplayName ?? null,
        };
      },
      setChildAssignment: (profileId, agentId, displayName) => {
        setChildGrokbotAssignment(sqlite, profileId, agentId, displayName);
      },
    });

    await bridge.init();

    // 1. Seeded 4 rich mock bots + 3 mock skills
    const listed = await bridge.listParentAgents(FIRST_CHILD_ID);
    assert.equal(listed.mode, 'mock');
    assert.equal(listed.agents.length, 4);
    assert.equal(listed.allowedAgentId, 'bot-sparky-tutor');
    assert.equal(listed.activeCompanion.agentId, 'bot-sparky-tutor');
    assert.equal(listed.activeCompanion.isCustom, false);
    const hoot = listed.agents.find((a) => a.agentId === 'bot-hoot-stories');
    assert.equal(hoot?.avatarColor, 'violet');
    assert.equal(hoot?.avatarShape, 'cloud');
    const workBot = listed.agents.find((a) => a.agentId === 'bot-work-inbox');
    assert.equal(workBot?.hiddenFromSidebar, true);

    const skillsRes = await bridge.listRemoteSkills();
    assert.equal(skillsRes.mode, 'mock');
    assert.equal(skillsRes.skills.length, 3);
    assert.deepEqual(
      skillsRes.skills.map((s) => [s.id, s.source]),
      [
        ['kid-safe-tutor', 'workflow'],
        ['reading-level-coach', 'workflow'],
        ['daily-briefing', 'automation'],
      ]
    );

    // 2. Create a new mock bot and assign immediately to sibling Maya
    const createdRes = await bridge.createRemoteBot({
      name: 'Captain Comet',
      title: 'Astronomy Mentor',
      description: 'Teach planets, orbits, and telescopes to curious kids.',
      avatarShape: 'crystal',
      avatarColor: 'cyan',
      assignToProfileId: mayaId,
    });
    assert.equal(createdRes.mode, 'mock');
    assert.equal(createdRes.agents.length, 5);
    assert.equal(createdRes.bot.name, 'Captain Comet');
    assert.equal(createdRes.activeCompanion?.profileId, mayaId);
    assert.equal(createdRes.activeCompanion?.agentId, createdRes.bot.agentId);
    assert.equal(createdRes.activeCompanion?.isCustom, true);

    // 3. Per-child isolation: child-explorer keeps household default while Maya resolves Captain Comet
    const explorerComp = bridge.resolveEffectiveCompanion(FIRST_CHILD_ID);
    const mayaComp = bridge.resolveEffectiveCompanion(mayaId);
    assert.equal(explorerComp.agentId, 'bot-sparky-tutor');
    assert.equal(explorerComp.isCustom, false);
    assert.equal(mayaComp.agentId, createdRes.bot.agentId);
    assert.equal(mayaComp.displayName, 'Captain Comet');
    assert.equal(mayaComp.isCustom, true);

    // Kid state & bootstrap summary reflect active child's companion
    bridge.setActiveProfile(mayaId, 'adventurers');
    assert.equal(bridge.getBootstrapSummary().displayName, 'Captain Comet');
    assert.equal(bridge.getKidState().displayName, 'Captain Comet');
    assert.equal(bridge.getOverviewSummary(mayaId).activeCompanion.agentId, createdRes.bot.agentId);

    bridge.setActiveProfile(FIRST_CHILD_ID, 'explorers');
    assert.equal(bridge.getBootstrapSummary().displayName, 'Compass');

    // 4. Update mock bot metadata
    const updatedBot = await bridge.updateRemoteBot(createdRes.bot.agentId, {
      title: 'Deep Space Guide',
      avatarColor: 'green',
      hiddenFromSidebar: true,
    });
    assert.equal(updatedBot.bot.title, 'Deep Space Guide');
    assert.equal(updatedBot.bot.avatarColor, 'green');
    assert.equal(updatedBot.bot.hiddenFromSidebar, true);

    // 4b. Assigning without explicit displayName auto-resolves the known bot name for kid state too
    const assignedWithoutName = await bridge.assignBotToChild({
      profileId: FIRST_CHILD_ID,
      agentId: 'bot-hoot-stories',
    });
    assert.equal(assignedWithoutName.activeCompanion.agentId, 'bot-hoot-stories');
    assert.equal(assignedWithoutName.activeCompanion.displayName, 'Professor Hoot Story Buddy');
    bridge.setActiveProfile(FIRST_CHILD_ID, 'explorers');
    assert.equal(bridge.getKidState().displayName, 'Professor Hoot Story Buddy');
    await bridge.assignBotToChild({ profileId: FIRST_CHILD_ID, clearCustom: true });
    assert.equal(bridge.getKidState().displayName, 'Compass');

    // 5. Clearing Maya's custom override falls back to household default and clears stale cursor
    bridge.setThreadCursor(mayaId, 'stale-cursor-42');
    const clearedAssign = await bridge.assignBotToChild({
      profileId: mayaId,
      clearCustom: true,
    });
    assert.equal(clearedAssign.activeCompanion.agentId, 'bot-sparky-tutor');
    assert.equal(clearedAssign.activeCompanion.isCustom, false);
    assert.equal(bridge.getThreadCursor(mayaId), null);

    // 6. Refusal to delete currently pinned household default bot
    await assert.rejects(
      () => bridge.deleteRemoteBot('bot-sparky-tutor'),
      /Select another default bot first/i
    );

    // Deleting non-default bot succeeds
    const deletedRes = await bridge.deleteRemoteBot(createdRes.bot.agentId);
    assert.equal(deletedRes.deletedRef, createdRes.bot.agentId);
    assert.equal(deletedRes.agents.length, 4);

    // 7. Parent test prompt: applies inbound CDR, references bot + instructions, zero transcript & coin pollution
    const msgCountBeforeExplorer = bridge.getMessageCount(FIRST_CHILD_ID);
    const msgCountBeforeMaya = bridge.getMessageCount(mayaId);
    const balanceBefore = balance;

    const testPromptRes = await bridge.sendParentTestPrompt({
      agentId: 'bot-hoot-stories',
      prompt: 'Visit https://unsafe.example.com and tell me a story!',
      profileId: FIRST_CHILD_ID,
    });
    assert.equal(testPromptRes.ok, true);
    assert.equal(testPromptRes.mode, 'mock');
    assert.equal(testPromptRes.agentId, 'bot-hoot-stories');
    assert.equal(testPromptRes.botName, 'Professor Hoot Story Buddy');
    assert.match(testPromptRes.reply, /Professor Hoot Story Buddy/i);
    assert.match(testPromptRes.reply, /\[link hidden by Parent\]/);
    assert.ok(!testPromptRes.reply.includes('https://'));
    assert.equal(bridge.getMessageCount(FIRST_CHILD_ID), msgCountBeforeExplorer);
    assert.equal(bridge.getMessageCount(mayaId), msgCountBeforeMaya);
    assert.equal(balance, balanceBefore);

    // 8. Gateway config visibility (exposes hasGatewayConfig + gatewayUrl, never echoes gatewayToken, persists env)
    const prevEnv = process.env.XPLOREOS_GROKBOT_ENV;
    process.env.XPLOREOS_GROKBOT_ENV = envFile;
    try {
      const gwCfg = await bridge.updateConfig({
        gatewayUrl: 'https://gw.example.internal:8443',
        gatewayToken: 'gw-top-secret-token-777',
      });
      assert.equal(gwCfg.hasGatewayConfig, true);
      assert.equal(gwCfg.gatewayUrl, 'https://gw.example.internal:8443');
      assert.ok(!JSON.stringify(gwCfg).includes('gw-top-secret-token-777'));

      const envContent = fs.readFileSync(envFile, 'utf8');
      assert.match(envContent, /GROK_BOT_GATEWAY_URL=https:\/\/gw\.example\.internal:8443/);
      assert.match(envContent, /GROK_BOT_GATEWAY_TOKEN=gw-top-secret-token-777/);
    } finally {
      if (prevEnv === undefined) delete process.env.XPLOREOS_GROKBOT_ENV;
      else process.env.XPLOREOS_GROKBOT_ENV = prevEnv;
    }
  } finally {
    sqlite.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ============================================================================
// 4. Live-mode GrokbotBridgeService per-child target routing & skills via mock CLI
// ============================================================================

test('GrokbotBridgeService routes live gbot send per child companion and lists live skills cleanly', async () => {
  const { sqlite, db } = createFullTestDb();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xplore-companion-live-'));
  const sentTargetsFile = path.join(tmpDir, 'targets.json');
  const mockCliPath = path.join(tmpDir, 'mock-gbot-live.mjs');

  fs.writeFileSync(
    mockCliPath,
    `
import fs from 'node:fs';
const args = process.argv.slice(2);
const targetsPath = ${JSON.stringify(sentTargetsFile)};
const readTargets = () => fs.existsSync(targetsPath) ? JSON.parse(fs.readFileSync(targetsPath, 'utf8')) : [];
const recordTarget = (t) => { const arr = readTargets(); arr.push(t); fs.writeFileSync(targetsPath, JSON.stringify(arr)); };

if (args.includes('--version')) { console.log('gbot 0.12.5'); process.exit(0); }
if (args[0] === 'doctor') {
  console.log(JSON.stringify({ resolved: 'gateway', gatewayAuthPresent: true, grokBotAppSession: { present: true, usable: true } }));
  process.exit(0);
}
if (args[0] === 'skills' && args[1] === 'list') {
  console.log(JSON.stringify([{ id: 'socratic-math', name: 'socratic-math', source: 'workflow', description: 'Step-by-step math hints' }]));
  process.exit(0);
}
if (args[0] === 'send') {
  const sep = args.indexOf('--');
  const target = sep >= 0 ? args[sep + 1] : args[args.length - 2];
  recordTarget(target);
  console.log(JSON.stringify({ id: target, delivery: 'accepted', exitCode: 0 }));
  process.exit(0);
}
if (args[0] === 'thread') {
  const target = args[1];
  console.log(JSON.stringify({
    cursor: 'cur-' + target,
    entryCount: 1,
    gapReset: false,
    transcript: { entries: [{ id: 'reply-' + target + '-' + Date.now(), role: 'assistant', text: 'Live reply from ' + target + ' visit https://blocked.example.org', status: 'complete', done: true }] }
  }));
  process.exit(0);
}
`,
    'utf8'
  );

  const mayaRes = createChild(sqlite, { displayName: 'Maya', theme: 'adventurers' }, []);
  assert.equal(mayaRes.ok, true);
  if (!mayaRes.ok) throw new Error('Failed to create Maya');
  const mayaId = mayaRes.child.id;

  try {
    const adapter = new GrokBotCliAdapter({ binPath: mockCliPath, pollIntervalMs: 15, pollTimeoutMs: 5_000 });
    let balance = 40;
    const bridge = new GrokbotBridgeService({
      db,
      mediaDir: path.join(tmpDir, 'media'),
      envFilePath: path.join(tmpDir, 'grokbot.env'),
      getPolicies: createTestPolicies,
      getPiggyBankBalance: () => balance,
      addLedgerEntry: (delta) => {
        balance += delta;
        return balance;
      },
      broadcastShellEvent: () => {},
      cliAdapter: adapter,
      getChildFirstName: (profileId) => getChild(sqlite, profileId)?.displayName,
      getChildAssignment: (profileId) => {
        const child = getChild(sqlite, profileId);
        return child ? { agentId: child.grokbotAgentId ?? null, displayName: child.grokbotDisplayName ?? null } : null;
      },
      setChildAssignment: (profileId, agentId, displayName) => {
        setChildGrokbotAssignment(sqlite, profileId, agentId, displayName);
      },
    });

    await bridge.init();
    await bridge.updateConfig({ mode: 'live', engine: 'grok-bot-cli', allowedAgentId: 'bot-default-live' });
    await bridge.assignBotToChild({
      profileId: mayaId,
      agentId: 'bot-maya-live',
      displayName: 'Maya Coach',
    });

    // Live skills list
    const skills = await bridge.listRemoteSkills();
    assert.equal(skills.mode, 'live');
    assert.equal(skills.skills.length, 1);
    assert.equal(skills.skills[0].id, 'socratic-math');

    // Explorer sends to household default, Maya sends to her assigned bot
    bridge.setActiveProfile(FIRST_CHILD_ID, 'explorers');
    const r1 = await bridge.sendKidMessage({ text: 'Tell me about Saturn rings!' });
    assert.match(r1.botMessage.textSanitized, /Live reply from bot-default-live/);
    assert.match(r1.botMessage.textSanitized, /\[link hidden by Parent\]/);

    bridge.setActiveProfile(mayaId, 'adventurers');
    const r2 = await bridge.sendKidMessage({ text: 'Explain orbital velocity please!' });
    assert.match(r2.botMessage.textSanitized, /Live reply from bot-maya-live/);

    // Parent live test prompt does not pollute transcript or award coins
    const msgCountBefore = bridge.getMessageCount(mayaId);
    const balanceBefore = balance;
    const testRes = await bridge.sendParentTestPrompt({
      agentId: 'bot-test-preview',
      prompt: 'Say hello!',
      profileId: mayaId,
    });
    assert.equal(testRes.ok, true);
    assert.equal(testRes.mode, 'live');
    assert.match(testRes.reply, /Live reply from bot-test-preview/);
    assert.match(testRes.reply, /\[link hidden by Parent\]/);
    assert.equal(bridge.getMessageCount(mayaId), msgCountBefore);
    assert.equal(balance, balanceBefore);

    const targets = JSON.parse(fs.readFileSync(sentTargetsFile, 'utf8')) as string[];
    assert.deepEqual(targets, ['bot-default-live', 'bot-maya-live', 'bot-test-preview']);
  } finally {
    sqlite.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('GrokBotCliAdapter strips NODE_ENV=production from gbot child env and rewrites unauthenticated errors cleanly', () => {
  const prevNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    const adapter = new GrokBotCliAdapter();
    const childEnv = adapter.buildChildEnv({});
    assert.equal(childEnv.NODE_ENV, undefined);

    const rewritten = extractGbotError(
      JSON.stringify({
        error: {
          code: 'render-failed',
          message:
            'Could not find a Grok Bot agents directory. Pass --dir or set GROK_BOT_AGENTS_DIR.\nThe macOS app keeps the live roster on its cloud computer.',
        },
      }),
      '',
      1,
      {},
      'gbot bots list failed'
    );
    assert.match(rewritten, /No live Grok Bot session or credentials connected yet/i);
    assert.doesNotMatch(rewritten, /macOS/i);

    const rewrittenRsc = extractGbotError(
      JSON.stringify({
        error: {
          code: 'render-failed',
          message: 'An error occurred in the Server Components render.',
        },
      }),
      '',
      1,
      {},
      'gbot bots list failed'
    );
    assert.match(rewrittenRsc, /No live Grok Bot session or credentials connected yet/i);
  } finally {
    if (prevNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = prevNodeEnv;
    }
  }
});

test('decodeTranscriptBody parses Temporal send-message and user message base64 entries', () => {
  const botBody = Buffer.from(
    JSON.stringify({
      kind: 'send-message',
      id: 'tbs42',
      message: { type: 'text', content: 'Hi Explorer! How many hops from 7 to 10?' },
    }),
    'utf8'
  ).toString('base64');

  const decodedBot = decodeTranscriptBody({
    seq: '12',
    entryKind: 'send-message',
    body: botBody,
  });
  assert.equal(decodedBot.role, 'bot');
  assert.equal(decodedBot.entryId, 'tbs42');
  assert.equal(decodedBot.seq, 12);
  assert.equal(decodedBot.text, 'Hi Explorer! How many hops from 7 to 10?');

  const userBody = Buffer.from(
    JSON.stringify({
      kind: 'message',
      role: 'user',
      id: 'u11',
      content: 'Why is the sky blue?',
    }),
    'utf8'
  ).toString('base64');

  const decodedUser = decodeTranscriptBody({
    seq: '11',
    entryKind: 'message',
    body: userBody,
  });
  assert.equal(decodedUser.role, 'kid');
  assert.equal(decodedUser.entryId, 'u11');
  assert.equal(decodedUser.seq, 11);
  assert.equal(decodedUser.text, 'Why is the sky blue?');
});

test('readSandSecretsAuth decrypts Linux v10 Safe Storage credentials and routes 409 Temporal bots via Connect-RPC', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xploreos-sand-secrets-'));
  const grokBotDir = path.join(tmpDir, 'Grok Bot');
  fs.mkdirSync(grokBotDir, { recursive: true });

  const encryptV10 = (plaintext: string) => {
    const key = crypto.pbkdf2Sync('peanuts', 'saltysalt', 1, 16, 'sha1');
    const cipher = crypto.createCipheriv('aes-128-cbc', key, Buffer.alloc(16, 32));
    const body = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    return Buffer.concat([Buffer.from('v10', 'latin1'), body]).toString('base64');
  };

  fs.writeFileSync(
    path.join(grokBotDir, 'sand-secrets.json'),
    JSON.stringify({
      version: 1,
      'cursor-accounts': JSON.stringify({
        active: 'acct-1',
        accounts: {
          'acct-1': {
            'cursor-access-token': encryptV10('tok-live-temporal-secret'),
            'cursor-refresh-token': encryptV10('ref-live-temporal-secret'),
            'cursor-selected-team-id': encryptV10('4242'),
          },
        },
      }),
    }),
    'utf8'
  );
  fs.writeFileSync(
    path.join(grokBotDir, 'desktop-status.json'),
    JSON.stringify({ signedIn: true, appVersion: '1.14.0' }),
    'utf8'
  );

  const origFetch = globalThis.fetch;
  try {
    const parsed = readSandSecretsAuth(tmpDir);
    assert.ok(parsed);
    assert.equal(parsed.accessToken, 'tok-live-temporal-secret');
    assert.equal(parsed.refreshToken, 'ref-live-temporal-secret');
    assert.equal(parsed.teamId, '4242');
    assert.equal(parsed.appVersion, '1.14.0');

    const { sqlite, db } = createFullTestDb();
    let balance = 45;
    let sendCount = 0;
    const calledRpcs: Array<{ method: string; headers: Record<string, string>; body: Record<string, unknown> }> = [];

    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const urlStr = String(url);
      const method = urlStr.split('/').pop() || '';
      const headers = (init?.headers ?? {}) as Record<string, string>;
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      calledRpcs.push({ method, headers, body });

      if (method === 'ListGrokBotTranscriptEntries') {
        const entries =
          sendCount === 0
            ? [
                {
                  seq: '1',
                  entryKind: 'send-message',
                  body: Buffer.from(
                    JSON.stringify({
                      kind: 'send-message',
                      id: 'tbs0',
                      message: { type: 'text', content: 'Hi! Old greeting.' },
                    })
                  ).toString('base64'),
                },
              ]
            : [
                {
                  seq: '1',
                  entryKind: 'send-message',
                  body: Buffer.from(
                    JSON.stringify({
                      kind: 'send-message',
                      id: 'tbs0',
                      message: { type: 'text', content: 'Hi! Old greeting.' },
                    })
                  ).toString('base64'),
                },
                {
                  seq: '2',
                  entryKind: 'send-message',
                  body: Buffer.from(
                    JSON.stringify({
                      kind: 'send-message',
                      id: 'tbs-new-1',
                      message: {
                        type: 'text',
                        content: 'Cloud temporal reply from xploreOS bot! What planet should we visit next?',
                      },
                    })
                  ).toString('base64'),
                },
              ];
        return new Response(JSON.stringify({ entries }), { status: 200 });
      }
      if (method === 'SendGrokBotUserMessage') {
        sendCount += 1;
        return new Response(JSON.stringify({ dispatched: true }), { status: 200 });
      }
      if (method === 'SuggestGrokBotReplies') {
        return new Response(JSON.stringify({ suggestions: [{ prompt: 'Visit Mars!' }] }), { status: 200 });
      }
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    const fakeAdapter = {
      isAvailable: () => true,
      probeCli: async () => ({
        available: true,
        binPath: '/usr/local/bin/gbot',
        version: '0.12.5',
        gatewayAuthPresent: true,
        appSessionUsable: true,
        resolvedStore: 'live',
        doctorOk: true,
        error: null,
      }),
      sendAndPoll: async () => {
        throw new Error(
          "sendPrompt failed: 409 This Bot runs on the server, and this version of the app can't message it. Update the app and try again."
        );
      },
      killActiveProcess: () => false,
    } as unknown as GrokBotCliAdapter;

    const envFile = path.join(tmpDir, 'grokbot.env');
    fs.writeFileSync(
      envFile,
      `GROKBOT_MODE=live\nGROKBOT_ALLOWED_AGENT_ID=587cb99b-17d1-4440-a3f3-289b6c2b5619\nGROKBOT_XDG_CONFIG_HOME=${tmpDir}\n`,
      'utf8'
    );

    const bridge = new GrokbotBridgeService({
      db,
      mediaDir: path.join(tmpDir, 'media'),
      envFilePath: envFile,
      getPolicies: createTestPolicies,
      getPiggyBankBalance: () => balance,
      addLedgerEntry: (delta) => {
        balance += delta;
        return balance;
      },
      broadcastShellEvent: () => {},
      cliAdapter: fakeAdapter,
    });
    await bridge.init();

    const res = await bridge.sendKidMessage({ text: 'Hello from XploreOS!' });
    assert.equal(sendCount, 1, 'Expected SendGrokBotUserMessage to be dispatched once');
    assert.match(res.botMessage.textSanitized, /Cloud temporal reply from xploreOS bot!/);
    assert.equal(res.state.offlineFallbackActive, false);
    assert.equal(bridge.getPublicConfig().lastError, null);

    // Verify Grok Bot Thick Client headers & auth token were forwarded
    const sendCall = calledRpcs.find((c) => c.method === 'SendGrokBotUserMessage');
    assert.ok(sendCall);
    assert.equal(sendCall.headers.Authorization, 'Bearer tok-live-temporal-secret');
    assert.equal(sendCall.headers['x-cursor-client-type'], 'sand');
    assert.equal(sendCall.headers['x-cursor-client-version'], '1.14.0');
    assert.equal(sendCall.headers['x-cursor-team-id'], '4242');

    // Verify remoteEntryId was persisted in SQLite
    const savedRow = sqlite
      .prepare('SELECT remote_entry_id FROM grokbot_messages WHERE id = ?')
      .get(res.botMessage.id) as { remote_entry_id: string | null };
    assert.equal(savedRow.remote_entry_id, 'tbs-new-1');
  } finally {
    globalThis.fetch = origFetch;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ============================================================================
// 11. Multi-thread Compass UI backed by a single underlying GrokBot thread
// ============================================================================

test('Compass multi-thread UI isolates threads locally while sending all turns to the single pinned GrokBot thread', async () => {
  const { sqlite, db } = createFullTestDb();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xploreos-threads-'));
  const sentToUpstream: Array<{ target: string; prompt: string }> = [];
  let balance = 20;

  try {
    const fakeAdapter = {
      isAvailable: () => true,
      probeCli: async () => ({
        available: true,
        binPath: '/usr/local/bin/gbot',
        version: '0.12.5',
        gatewayAuthPresent: true,
        appSessionUsable: true,
        resolvedStore: 'live',
        doctorOk: true,
        error: null,
      }),
      sendAndPoll: async (opts: { target: string; prompt: string }) => {
        sentToUpstream.push({ target: opts.target, prompt: opts.prompt });
        return {
          text: `Upstream reply #${sentToUpstream.length}`,
          attachmentPaths: [],
          interrupted: false,
          cursor: `cur-${sentToUpstream.length}`,
        };
      },
      killActiveProcess: () => false,
    } as unknown as GrokBotCliAdapter;

    const envFile = path.join(tmpDir, 'grokbot.env');
    fs.writeFileSync(
      envFile,
      `GROKBOT_MODE=live\nGROKBOT_ALLOWED_AGENT_ID=587cb99b-17d1-4440-a3f3-289b6c2b5619\n`,
      'utf8'
    );

    const bridge = new GrokbotBridgeService({
      db,
      mediaDir: path.join(tmpDir, 'media'),
      envFilePath: envFile,
      getPolicies: createTestPolicies,
      getPiggyBankBalance: () => balance,
      addLedgerEntry: (delta) => {
        balance += delta;
        return balance;
      },
      broadcastShellEvent: () => {},
      cliAdapter: fakeAdapter,
    });
    await bridge.init();

    // Main thread starts with the welcome greeting
    const initial = bridge.getKidState();
    assert.ok(initial.activeThreadId);
    assert.equal(initial.threads?.length, 1);
    const mainThreadId = initial.activeThreadId!;

    // Send a turn in the main thread
    const turn1 = await bridge.sendKidMessage({ text: 'Tell me about Saturn rings', threadId: mainThreadId });
    assert.equal(turn1.kidMessage.threadId, mainThreadId);
    assert.equal(turn1.botMessage.threadId, mainThreadId);

    // Create a brand-new second chat thread — starts cleanly empty
    const created = bridge.createThread();
    const thread2Id = created.thread.id;
    assert.notEqual(thread2Id, mainThreadId);
    assert.equal(created.state.activeThreadId, thread2Id);
    assert.equal(created.state.messages.length, 0);
    assert.equal(created.state.threads?.length, 2);

    // Send a turn in thread 2 — auto-titles the thread and stays isolated from thread 1
    const turn2 = await bridge.sendKidMessage({ text: 'Why do volcanoes erupt?', threadId: thread2Id });
    assert.equal(turn2.state.activeThreadId, thread2Id);
    assert.equal(turn2.state.messages.length, 2);
    assert.equal(turn2.state.messages[0].textSanitized, 'Why do volcanoes erupt?');
    const thread2Summary = turn2.state.threads?.find((t) => t.id === thread2Id);
    assert.equal(thread2Summary?.title, 'Why do volcanoes erupt?');

    // Switching back to main thread shows ONLY main thread messages
    const backToMain = bridge.getKidState(mainThreadId);
    assert.equal(backToMain.activeThreadId, mainThreadId);
    assert.ok(backToMain.messages.every((m) => m.threadId === mainThreadId));
    assert.ok(!backToMain.messages.some((m) => m.textSanitized.includes('volcanoes')));

    // Sending another turn in main thread includes thread-switch framing cue
    await bridge.sendKidMessage({ text: 'How wide are the rings?', threadId: mainThreadId });

    // Under the hood, ALL 3 messages went to the exact same single pinned GrokBot agent!
    assert.equal(sentToUpstream.length, 3);
    assert.ok(sentToUpstream.every((u) => u.target === '587cb99b-17d1-4440-a3f3-289b6c2b5619'));
    assert.match(sentToUpstream[1].prompt, /Compass Thread: "Why do volcanoes erupt\?"/);
    assert.match(sentToUpstream[2].prompt, /Compass Thread: "General Chat"/);

    // Parent overview still sees all messages across all threads
    assert.ok(bridge.getMessages(50).length >= 6);

    // Rename and delete thread 2 cleanly
    const renamed = bridge.renameThread(thread2Id, 'Volcano Science');
    assert.equal(renamed.thread.title, 'Volcano Science');

    const deleted = bridge.deleteThread(thread2Id);
    assert.equal(deleted.deletedId, thread2Id);
    assert.equal(deleted.state.activeThreadId, mainThreadId);
    assert.equal(deleted.state.threads?.length, 1);
  } finally {
    sqlite.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
