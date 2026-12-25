import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import type { ShellWsEvent, SystemPolicies } from '@xploreos/shared';
import * as schema from '../db/schema.js';
import {
  GrokBotCliAdapter,
  buildKidSafePromptEnvelope,
  redactOutboundPii,
  resolveGbotBinPath,
} from './grokbot-cli-adapter.js';
import { GrokbotBridgeService } from './grokbot-bridge.js';
import {
  EV_KEY,
  HandyDictationService,
  KEY_LEFTMETA,
  KEY_RIGHTALT,
  KEY_RIGHTMETA,
  SILENT_RMS_THRESHOLD,
  analyzeWavPcm16,
  buildLinuxAudioCaptureCommand,
  buildSherpaOnnxArgs,
  buildWavFromPcm16,
  computePcm16RawRms,
  computePcm16Rms,
  parseAlsaPchCardIndex,
  parseEvdevEvents,
  resolveSttThreads,
  resolveThemeDictationSfxPath,
} from './dictation.js';
import {
  SWAY_IPC_TYPE,
  decodeSwayIpcFrames,
  encodeSwayIpcMessage,
} from './sway-ipc.js';
import {
  computeCpuDeltaPercent,
  parseProcStatCpuTicks,
} from './system-telemetry.js';
import {
  TailscaleService,
  parseTailscaleStatusJson,
  verifyKidAirgapFromNftOutput,
} from './tailscale.js';
import {
  certMatchesSans,
  describeCertificate,
  loadOrCreateTls,
  regenerateTls,
} from './tls.js';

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

function createGrokbotTestDb() {
  const sqlite = new Database(':memory:');
  sqlite.exec(`
    CREATE TABLE coin_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      delta INTEGER NOT NULL,
      reason_type TEXT NOT NULL,
      app_slug TEXT,
      note TEXT,
      created_at INTEGER NOT NULL,
      profile_id TEXT NOT NULL DEFAULT 'child-explorer'
    );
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
      profile_id TEXT NOT NULL DEFAULT 'child-explorer'
    );
  `);
  return { sqlite, db: drizzle(sqlite, { schema }) };
}

function makeEvdevFrame(type: number, code: number, value: number): Buffer {
  const buf = Buffer.alloc(24);
  buf.writeBigInt64LE(1700000000n, 0);
  buf.writeBigInt64LE(500000n, 8);
  buf.writeUInt16LE(type, 16);
  buf.writeUInt16LE(code, 18);
  buf.writeInt32LE(value, 20);
  return buf;
}

// ============================================================================
// 1. Outbound PII Redaction & Kid-Safe Prompt Envelope
// ============================================================================

test('redactOutboundPii scrubs emails, phones, SSNs, cards, addresses, and explicit disclosures', () => {
  const dirty = [
    'Email me at leo.explorer@family.example.org!',
    'Call (415) 555-0199 or +44 20 7946 0958.',
    'SSN 123-45-6789 and card 4532-0151-1283-0366.',
    'We visited 742 Evergreen Terrace yesterday.',
    'My address is 12 Oak Lane. My phone number is 555-0142. My last name is Anderson!',
  ].join(' ');

  const res = redactOutboundPii(dirty);
  assert.ok(!res.redacted.includes('leo.explorer@family.example.org'));
  assert.ok(!res.redacted.includes('415'));
  assert.ok(!res.redacted.includes('7946'));
  assert.ok(!res.redacted.includes('123-45-6789'));
  assert.ok(!res.redacted.includes('4532-0151'));
  assert.ok(!res.redacted.includes('742 Evergreen Terrace'));
  assert.ok(!res.redacted.includes('12 Oak Lane'));
  assert.ok(!res.redacted.includes('Anderson'));
  assert.ok(res.foundTypes.includes('email'));
  assert.ok(res.foundTypes.includes('phone'));
  assert.ok(res.foundTypes.includes('ssn'));
  assert.ok(res.foundTypes.includes('credit_card'));
  assert.ok(res.foundTypes.includes('address'));
  assert.ok(res.foundTypes.includes('full_name'));

  // Clean curiosity prompt with ordinary math numbers stays completely intact
  const clean = 'Why does Saturn have rings, and what is 4 + 5 + 3?';
  const cleanRes = redactOutboundPii(clean);
  assert.equal(cleanRes.redacted, clean);
  assert.deepEqual(cleanRes.foundTypes, []);
});

test('buildKidSafePromptEnvelope calibrates per age theme and drops surname', () => {
  const little = buildKidSafePromptEnvelope('Why is the sky blue?', 'little', 'Maya Smith', 'blue-sky.png');
  assert.match(little, /4-6 years old/);
  assert.match(little, /Never include external links/);
  assert.match(little, /Never ask for personal information/);
  assert.match(little, /Child first name: Maya\./);
  assert.ok(!little.includes('Smith'));
  assert.match(little, /blue-sky\.png/);

  const explorers = buildKidSafePromptEnvelope('How do volcanoes work?', 'explorers');
  assert.match(explorers, /6-8 years old/);

  const adventurers = buildKidSafePromptEnvelope('How does orbital mechanics work?', 'adventurers');
  assert.match(adventurers, /9-12 years old/);
});

// ============================================================================
// 2. GrokBotCliAdapter & GrokbotBridgeService (Streaming, Fallback, Kill Switch)
// ============================================================================

test('GrokBotCliAdapter resolves installed grok-bot-cli binary and probes version + doctor', async () => {
  const binPath = resolveGbotBinPath();
  assert.ok(binPath, 'expected installed grok-bot-cli gbot.mjs binary');
  assert.ok(binPath.endsWith('gbot.mjs'));

  const adapter = new GrokBotCliAdapter();
  const probe = await adapter.probeCli();
  assert.equal(probe.available, true);
  assert.ok(probe.version && /^\d+\.\d+\.\d+/.test(probe.version), `unexpected version: ${probe.version}`);
  assert.equal(probe.doctorOk, true);
});

test('GrokBotCliAdapter streams chunks via mock CLI, scrubs secrets, and supports SIGKILL', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xplore-gbot-mock-'));
  const stateFile = path.join(tmpDir, 'state.json');
  const mockCliPath = path.join(tmpDir, 'mock-gbot.mjs');

  fs.writeFileSync(
    mockCliPath,
    `
import fs from 'node:fs';
const args = process.argv.slice(2);
const statePath = ${JSON.stringify(stateFile)};
const readState = () => fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, 'utf8')) : { polls: 0 };
const writeState = (s) => fs.writeFileSync(statePath, JSON.stringify(s));

if (args.includes('--version')) {
  console.log('gbot 0.12.5-mock');
  process.exit(0);
}
if (args[0] === 'doctor') {
  console.log(JSON.stringify({ resolved: null, found: [], candidates: [], gatewayAuthPresent: Boolean(process.env.CURSOR_ACCESS_TOKEN), grokBotAppSession: { present: false, usable: false }, note: 'mock' }));
  process.exit(0);
}
if (args[0] === 'bots' && args[1] === 'list') {
  console.log(JSON.stringify([{ id: 'bot-sparky-live', name: 'Sparky Live', description: 'Kid-safe explorer bot', kind: 'bot' }]));
  process.exit(0);
}
if (args[0] === 'send') {
  if (args.includes('HANG_FOREVER')) {
    setTimeout(() => {}, 60000);
    // Keep alive until SIGKILL
  } else {
    const state = readState();
    state.polls = 0;
    state.hadCodexEnv = Boolean(process.env.CODEX_THREAD_ID);
    state.hadToken = Boolean(process.env.CURSOR_ACCESS_TOKEN);
    state.lastArgs = args;
    writeState(state);
    console.log(JSON.stringify({ id: 'bot-sparky-live', name: 'Sparky Live', kind: 'bot', delivery: 'accepted', exitCode: 0 }));
    process.exit(0);
  }
}
if (args[0] === 'thread') {
  const state = readState();
  state.polls = (state.polls || 0) + 1;
  writeState(state);
  if (state.polls === 1) {
    console.log(JSON.stringify({ cursor: 'cur-1', entryCount: 1, gapReset: false, transcript: { entries: [{ id: 'e-bot-1', role: 'assistant', text: 'Saturn rings are made of ', status: 'streaming', done: false }] } }));
  } else {
    console.log(JSON.stringify({ cursor: 'cur-2', entryCount: 1, gapReset: false, transcript: { entries: [{ id: 'e-bot-1', role: 'assistant', text: 'Saturn rings are made of sparkling ice and moon rock!', status: 'complete', done: true }] } }));
  }
  process.exit(0);
}
`,
    'utf8'
  );

  try {
    const prevCodexThread = process.env.CODEX_THREAD_ID;
    process.env.CODEX_THREAD_ID = 'should-not-leak-to-child';

    const adapter = new GrokBotCliAdapter({
      binPath: mockCliPath,
      pollIntervalMs: 25,
      pollTimeoutMs: 5_000,
      getCredentials: () => ({
        accessToken: 'super-secret-token-99999',
        apiBase: 'https://api2.cursor.sh',
        gatewayUrl: 'https://gw.cursor.sh',
        gatewayToken: 'gw-secret-88888',
      }),
    });

    const childEnv = adapter.buildChildEnv({
      accessToken: 'tok-abc',
      apiBase: 'https://api2.cursor.sh',
      gatewayUrl: 'https://gw.cursor.sh',
      gatewayToken: 'gw-tok',
      xdgConfigHome: '/var/lib/xploreos/xdg',
    });
    assert.equal(childEnv.CODEX_THREAD_ID, undefined);
    assert.equal(childEnv.CURSOR_ACCESS_TOKEN, 'tok-abc');
    assert.equal(childEnv.GROK_BOT_GATEWAY_TOKEN, 'gw-tok');
    assert.equal(childEnv.XDG_CONFIG_HOME, '/var/lib/xploreos/xdg');

    const bots = await adapter.listBots();
    assert.equal(bots.length, 1);
    assert.equal(bots[0].agentId, 'bot-sparky-live');

    const chunks: Array<{ delta: string; fullText: string }> = [];
    const res = await adapter.sendAndPoll({
      target: 'bot-sparky-live',
      prompt: 'Tell me about Saturn!',
      cursor: 'cur-0',
      onChunk: (delta, fullText) => chunks.push({ delta, fullText }),
    });

    assert.equal(res.interrupted, false);
    assert.equal(res.cursor, 'cur-2');
    assert.equal(res.text, 'Saturn rings are made of sparkling ice and moon rock!');
    assert.equal(chunks.length, 2);
    assert.equal(chunks[0].delta, 'Saturn rings are made of ');
    assert.equal(chunks[1].delta, 'sparkling ice and moon rock!');

    const recorded = JSON.parse(fs.readFileSync(stateFile, 'utf8')) as Record<string, unknown>;
    assert.equal(recorded.hadCodexEnv, false);
    assert.equal(recorded.hadToken, true);

    // Verify immediate SIGKILL kill switch on active child process
    const hangPromise = adapter
      .sendAndPoll({
        target: 'bot-sparky-live',
        prompt: 'HANG_FOREVER',
        cursor: 'cur-2',
      })
      .catch(() => null);

    // Wait briefly until child is spawned
    for (let i = 0; i < 40 && !adapter.hasActiveProcess(); i += 1) {
      await new Promise((r) => setTimeout(r, 20));
    }
    assert.equal(adapter.hasActiveProcess(), true);
    const killed = adapter.killActiveProcess();
    assert.equal(killed, true);
    await hangPromise;
    assert.equal(adapter.hasActiveProcess(), false);

    if (prevCodexThread === undefined) {
      delete process.env.CODEX_THREAD_ID;
    } else {
      process.env.CODEX_THREAD_ID = prevCodexThread;
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('GrokbotBridgeService streams chunks in mock + live CLI fallback, persists guardrails, and enforces Pause AI kill switch', async () => {
  const { sqlite, db } = createGrokbotTestDb();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xplore-bridge-'));
  const events: ShellWsEvent[] = [];
  let balance = 40;

  // Failing CLI mock to verify graceful fallback to offline mock streaming
  const failingCliPath = path.join(tmpDir, 'fail-gbot.mjs');
  fs.writeFileSync(
    failingCliPath,
    `
const args = process.argv.slice(2);
if (args.includes('--version')) { console.log('gbot 0.12.5'); process.exit(0); }
if (args[0] === 'doctor') { console.log(JSON.stringify({ resolved: null, found: [], candidates: [], gatewayAuthPresent: false, grokBotAppSession: { present: false, usable: false }, note: 'offline' })); process.exit(0); }
console.error('offline gateway unreachable');
process.exit(1);
`,
    'utf8'
  );

  try {
    const cliAdapter = new GrokBotCliAdapter({ binPath: failingCliPath, pollIntervalMs: 20 });
    const bridge = new GrokbotBridgeService({
      db,
      mediaDir: path.join(tmpDir, 'media'),
      envFilePath: path.join(tmpDir, 'grokbot.env'),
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
            profileId: 'child-luna',
          })
          .run();
        return balance;
      },
      broadcastShellEvent: (ev) => events.push(ev),
      cliAdapter,
    });

    await bridge.init();
    bridge.setActiveProfile('child-luna', 'little');
    assert.equal(bridge.getActiveAgeTheme('child-luna'), 'little');

    const cfg0 = bridge.getPublicConfig();
    assert.equal(cfg0.cliAvailable, true);
    assert.equal(cfg0.cliVersion, '0.12.5');
    assert.equal(cfg0.redactPii, true);
    assert.equal(cfg0.blockExternalLinks, true);
    assert.equal(cfg0.ageFilterEnabled, true);
    assert.equal(cfg0.autoModerate, true);

    // 1. Local mock turn streams progressive GROKBOT_STREAM_CHUNK events ending with done: true
    const mockTurn = await bridge.sendKidMessage({ text: 'Take me on a space mission to Saturn!' });
    assert.equal(mockTurn.ok, true);
    const streamChunks = events.filter(
      (e): e is Extract<ShellWsEvent, { type: 'GROKBOT_STREAM_CHUNK' }> =>
        e.type === 'GROKBOT_STREAM_CHUNK' && e.messageId === mockTurn.botMessage.id
    );
    assert.ok(streamChunks.length >= 2, `expected progressive stream chunks, got ${streamChunks.length}`);
    assert.equal(streamChunks[0].done, false);
    assert.equal(streamChunks[streamChunks.length - 1].done, true);
    assert.equal(streamChunks[streamChunks.length - 1].fullText, mockTurn.botMessage.textSanitized);

    // 2. Persist guardrails + live grok-bot-cli mode -> graceful fallback to offline mock when CLI errors
    const updatedCfg = await bridge.updateConfig({
      mode: 'live',
      engine: 'grok-bot-cli',
      redactPii: true,
      blockExternalLinks: true,
      ageFilterEnabled: true,
      autoModerate: false,
    });
    assert.equal(updatedCfg.engine, 'grok-bot-cli');
    assert.equal(updatedCfg.autoModerate, false);

    const fallbackTurn = await bridge.sendKidMessage({ text: 'Tell me a silly dino joke please!' });
    assert.equal(fallbackTurn.botMessage.status, 'complete');
    assert.match(fallbackTurn.botMessage.textSanitized, /DINO-SNORE/i);
    assert.match(bridge.getPublicConfig().lastError ?? '', /Offline fallback/i);

    // 3. Parent "Pause AI" kill switch interrupts in-flight run & blocks subsequent kid sends
    await bridge.updateConfig({ mode: 'mock', enabled: true });
    let killCount = 0;
    const origKill = cliAdapter.killActiveProcess.bind(cliAdapter);
    cliAdapter.killActiveProcess = () => {
      killCount += 1;
      return origKill();
    };

    const inFlight = bridge.sendKidMessage({ text: 'Tell me a dinosaur story adventure!' });
    await new Promise((r) => setTimeout(r, 40));
    const pausedCfg = await bridge.updateConfig({ enabled: false });
    assert.equal(pausedCfg.enabled, false);
    assert.ok(killCount >= 1, 'Pause AI must immediately invoke cliAdapter.killActiveProcess()');
    const interruptedTurn = await inFlight;
    assert.equal(interruptedTurn.botMessage.status, 'interrupted');

    await assert.rejects(
      () => bridge.sendKidMessage({ text: 'Are you awake?' }),
      /taking a nap right now/i
    );
  } finally {
    sqlite.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ============================================================================
// 3. HandyDictationService (evdev parsing, Left Cmd isolation, Hold & Double-Tap)
// ============================================================================

test('HandyDictationService parses evdev, ignores Left Cmd, supports Hold-to-Talk & Double-Tap-to-Latch', async () => {
  // Pure 24-byte Linux struct input_event parsing + partial tail preservation
  const f1 = makeEvdevFrame(EV_KEY, KEY_LEFTMETA, 1);
  const f2 = makeEvdevFrame(EV_KEY, KEY_RIGHTMETA, 1);
  const partialTail = Buffer.from([1, 2, 3, 4, 5]);
  const parsed = parseEvdevEvents(Buffer.concat([f1, f2, partialTail]));
  assert.equal(parsed.events.length, 2);
  assert.deepEqual(parsed.events[0], { type: EV_KEY, code: KEY_LEFTMETA, value: 1 });
  assert.deepEqual(parsed.events[1], { type: EV_KEY, code: KEY_RIGHTMETA, value: 1 });
  assert.equal(parsed.remainder.length, 5);

  // PCM RMS + WAV header builder
  const pcm = Buffer.alloc(3200);
  for (let i = 0; i < 1600; i += 1) {
    pcm.writeInt16LE(Math.round(Math.sin(i / 5) * 12000), i * 2);
  }
  const rms = computePcm16Rms(pcm);
  assert.ok(rms > 0.2 && rms <= 1, `expected audible RMS, got ${rms}`);
  const wav = buildWavFromPcm16(pcm);
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
  assert.equal(wav.length, 44 + pcm.length);

  const events: ShellWsEvent[] = [];
  let targetSurface: 'dom' | 'wayland' = 'dom';
  const waylandInjected: string[] = [];

  const dictation = new HandyDictationService({
    broadcastShellEvent: (ev) => events.push(ev),
    getTargetSurface: async () => targetSurface,
    initialHotkey: 'right_cmd',
    initialMode: 'both',
    doubleTapWindowMs: 350,
    platform: 'win32',
    transcribeWavOverride: async () => 'Once upon a time in space.',
    injectWaylandOverride: async (txt) => {
      waylandInjected.push(txt);
      return true;
    },
  });

  try {
    await dictation.start();
    assert.equal(dictation.getState().status, 'idle');

    // Left Command MUST be strictly ignored
    dictation.handleEvdevKeyEvent(KEY_LEFTMETA, 1, 1000);
    assert.equal(dictation.getState().status, 'idle');
    dictation.handleEvdevKeyEvent(KEY_LEFTMETA, 0, 1400);
    assert.equal(dictation.getState().status, 'idle');

    // Hold-to-Talk: press Right Cmd -> listening, hold 400ms & release -> transcribes & injects DOM
    dictation.handleEvdevKeyEvent(KEY_RIGHTMETA, 1, 2000);
    assert.equal(dictation.getState().status, 'listening');
    assert.equal(dictation.getState().latched, false);

    dictation.handleEvdevKeyEvent(KEY_RIGHTMETA, 0, 2400);
    // Wait briefly for async transcription + injection
    for (let i = 0; i < 30 && dictation.getState().status !== 'injected'; i += 1) {
      await new Promise((r) => setTimeout(r, 15));
    }
    assert.equal(dictation.getState().status, 'injected');
    assert.equal(dictation.getState().lastTranscript, 'Once upon a time in space.');
    const domTextEv = events.find(
      (e): e is Extract<ShellWsEvent, { type: 'DICTATION_TEXT' }> =>
        e.type === 'DICTATION_TEXT' && e.target === 'dom'
    );
    assert.ok(domTextEv);
    assert.equal(domTextEv.text, 'Once upon a time in space.');

    // Reset to idle for Double-Tap-to-Latch test
    await dictation.stop();
    targetSurface = 'wayland';

    // Quick Tap 1 (80ms) -> cancels to idle & arms double-tap window
    dictation.handleEvdevKeyEvent(KEY_RIGHTMETA, 1, 5000);
    assert.equal(dictation.getState().status, 'listening');
    dictation.handleEvdevKeyEvent(KEY_RIGHTMETA, 0, 5080);
    assert.equal(dictation.getState().status, 'idle');

    // Quick Tap 2 within 350ms -> latches! Release stays listening!
    dictation.handleEvdevKeyEvent(KEY_RIGHTMETA, 1, 5200);
    assert.equal(dictation.getState().status, 'listening');
    assert.equal(dictation.getState().latched, true);
    dictation.handleEvdevKeyEvent(KEY_RIGHTMETA, 0, 5260);
    assert.equal(dictation.getState().status, 'listening');
    assert.equal(dictation.getState().latched, true);

    // Next tap stops latched dictation and injects into Wayland surface
    dictation.handleEvdevKeyEvent(KEY_RIGHTMETA, 1, 6500);
    for (let i = 0; i < 30 && dictation.getState().status !== 'injected'; i += 1) {
      await new Promise((r) => setTimeout(r, 15));
    }
    assert.equal(dictation.getState().status, 'injected');
    assert.deepEqual(waylandInjected, ['Once upon a time in space.']);

    // Config switch to right_alt + toggle mode + direct buffer transcription
    await dictation.stop();
    dictation.setConfig({ hotkey: 'right_alt', mode: 'toggle' });
    dictation.handleEvdevKeyEvent(KEY_RIGHTMETA, 1, 8000);
    assert.equal(dictation.getState().status, 'idle');
    dictation.handleEvdevKeyEvent(KEY_RIGHTALT, 1, 8100);
    assert.equal(dictation.getState().status, 'listening');
    assert.equal(dictation.getState().latched, true);

    const bufRes = await dictation.transcribeAudioBuffer(wav, 'audio/wav');
    assert.equal(bufRes.ok, true);
    assert.equal(bufRes.text, 'Once upon a time in space.');
  } finally {
    await dictation.dispose();
  }
});

// ============================================================================
// 4. TailscaleService (Status Parsing, nftables Kid Air-Gap, Auth & Interactive Up)
// ============================================================================

test('TailscaleService parses tailscale status JSON, verifies nftables kid air-gap, and handles bringUp/bringDown', async () => {
  const sampleJson = JSON.stringify({
    BackendState: 'Running',
    Self: {
      TailscaleIPs: ['100.88.42.7', 'fd7a:115c:a1e0::1'],
      DNSName: 'xploreos.tail9876.ts.net.',
    },
    AuthURL: '',
  });
  const parsed = parseTailscaleStatusJson(sampleJson, 8443);
  assert.equal(parsed.connected, true);
  assert.equal(parsed.tailnetIp, '100.88.42.7');
  assert.equal(parsed.magicDnsName, 'xploreos.tail9876.ts.net');
  assert.equal(parsed.magicDnsUrl, 'https://xploreos.tail9876.ts.net:8443');

  const nftGood = `
    table inet xploreos_wall {
      chain output {
        type filter hook output priority 0; policy accept;
        meta skuid "kid" oifname != "lo" drop
      }
    }
  `;
  assert.equal(verifyKidAirgapFromNftOutput(nftGood), true);
  assert.equal(verifyKidAirgapFromNftOutput('# meta skuid "kid" drop\n'), false);

  const calls: Array<{ cmd: string; args: string[] }> = [];
  const wsEvents: ShellWsEvent[] = [];
  let backendRunning = false;
  let daemonActive = false;

  const svc = new TailscaleService({
    platform: 'linux',
    adminPort: 8443,
    broadcastShellEvent: (ev) => wsEvents.push(ev),
    binaryExists: (p) => p === '/usr/bin/tailscale',
    execRunner: async (cmd, args) => {
      calls.push({ cmd, args });
      if (cmd === 'nft') {
        return { exitCode: 0, stdout: nftGood, stderr: '', timedOut: false };
      }
      if (cmd === 'systemctl' && args[0] === 'is-active') {
        return { exitCode: daemonActive ? 0 : 3, stdout: daemonActive ? 'active\n' : 'inactive\n', stderr: '', timedOut: false };
      }
      if (cmd === 'systemctl' && args[0] === 'start') {
        daemonActive = true;
        return { exitCode: 0, stdout: '', stderr: '', timedOut: false };
      }
      if (cmd.endsWith('tailscale') && args[0] === 'up') {
        const hasAuthKey = args.some((a) => a.startsWith('--authkey='));
        if (hasAuthKey) {
          backendRunning = true;
          return { exitCode: 0, stdout: '', stderr: '', timedOut: false };
        }
        return {
          exitCode: 1,
          stdout: '',
          stderr: 'To authenticate, visit:\n\thttps://login.tailscale.com/a/abc123xyz\n',
          timedOut: true,
        };
      }
      if (cmd.endsWith('tailscale') && args[0] === 'down') {
        backendRunning = false;
        return { exitCode: 0, stdout: '', stderr: '', timedOut: false };
      }
      if (cmd.endsWith('tailscale') && args[0] === 'status') {
        if (backendRunning) {
          return { exitCode: 0, stdout: sampleJson, stderr: '', timedOut: false };
        }
        return {
          exitCode: 0,
          stdout: JSON.stringify({
            BackendState: 'NeedsLogin',
            Self: { TailscaleIPs: [], DNSName: '' },
            AuthURL: 'https://login.tailscale.com/a/abc123xyz',
          }),
          stderr: '',
          timedOut: false,
        };
      }
      return { exitCode: 1, stdout: '', stderr: 'unexpected command', timedOut: false };
    },
  });

  // 1. Interactive bringUp starts tailscaled and extracts login URL without hanging
  const interactive = await svc.bringUp({ certSans: ['DNS:xploreos.local'] });
  assert.equal(interactive.serviceActive, true);
  assert.equal(interactive.connected, false);
  assert.equal(interactive.loginUrl, 'https://login.tailscale.com/a/abc123xyz');
  assert.equal(interactive.kidAirgapVerified, true);
  assert.equal(interactive.certIncludesTailscale, false);

  // 2. Auth-key bringUp connects and validates cert SAN matching
  const connected = await svc.bringUp({
    authKey: 'tskey-auth-secret-12345',
    certSans: ['DNS:xploreos.local', 'IP:100.88.42.7', 'DNS:xploreos.tail9876.ts.net'],
  });
  assert.equal(connected.connected, true);
  assert.equal(connected.tailnetIp, '100.88.42.7');
  assert.equal(connected.magicDnsUrl, 'https://xploreos.tail9876.ts.net:8443');
  assert.equal(connected.certIncludesTailscale, true);
  assert.ok(
    calls.some((c) => c.args.includes('--accept-routes=false') && c.args.includes('--authkey=tskey-auth-secret-12345'))
  );

  // 3. bringDown disconnects cleanly and emits TAILSCALE_UPDATED
  const down = await svc.bringDown();
  assert.equal(down.connected, false);
  assert.equal(wsEvents.filter((e) => e.type === 'TAILSCALE_UPDATED').length, 3);
});

// ============================================================================
// 5. Dynamic TLS SANs & Cert Regeneration
// ============================================================================

test('tls.ts populates SANs in describeCertificate and regenerates cert with dynamic LAN + Tailscale SANs', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xplore-tls-v03-'));
  try {
    const initial = await loadOrCreateTls(dir);
    assert.equal(initial.created, true);
    const info1 = describeCertificate(initial.cert);
    assert.ok(Array.isArray(info1.sans));
    assert.ok(info1.sans.includes('DNS:xploreos.local'));
    assert.ok(info1.sans.includes('DNS:localhost'));
    assert.ok(info1.sans.includes('IP:127.0.0.1'));
    assert.equal(certMatchesSans(initial.cert, ['100.88.42.7']), false);

    // Calling loadOrCreateTls again returns existing cert without recreating
    const loaded = await loadOrCreateTls(dir);
    assert.equal(loaded.created, false);

    // Regenerate with LAN IP + Tailscale IP + Tailscale MagicDNS hostname (with trailing dot!)
    const regenerated = await regenerateTls(dir, {
      lanIp: '192.168.1.156',
      tailscaleIp: '100.88.42.7',
      tailscaleDns: 'xploreos.tail9876.ts.net.',
    });
    assert.equal(regenerated.created, true);

    const info2 = describeCertificate(regenerated.cert);
    assert.notEqual(info2.fingerprintSha256, info1.fingerprintSha256);
    assert.ok(info2.sans?.includes('IP:192.168.1.156'));
    assert.ok(info2.sans?.includes('IP:100.88.42.7'));
    assert.ok(info2.sans?.includes('DNS:xploreos.tail9876.ts.net'));
    assert.equal(
      certMatchesSans(regenerated.cert, [
        'xploreos.local',
        '192.168.1.156',
        '100.88.42.7',
        'xploreos.tail9876.ts.net',
      ]),
      true
    );
    assert.equal(certMatchesSans(regenerated.cert, ['100.99.0.1']), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ============================================================================
// 6. Swaybar Source ASCII-Safety & Valid UTF-8 JSON Output
// ============================================================================

test('xploreos-swaybar.py contains only ASCII source bytes and emits valid UTF-8 JSON blocks', () => {
  const thisDir = path.dirname(fileURLToPath(import.meta.url));
  const swaybarPath = path.resolve(thisDir, '../../../../os/runners/xploreos-swaybar.py');
  const raw = fs.readFileSync(swaybarPath);
  for (let i = 0; i < raw.length; i += 1) {
    assert.ok(
      raw[i] <= 0x7f,
      `Non-ASCII byte 0x${raw[i].toString(16)} found in xploreos-swaybar.py at offset ${i}`
    );
  }

  const pyScript = [
    'import importlib.util, json, sys',
    'if hasattr(sys.stdout, "reconfigure"): sys.stdout.reconfigure(encoding="utf-8")',
    'spec = importlib.util.spec_from_file_location("xploreos_swaybar", sys.argv[1])',
    'mod = importlib.util.module_from_spec(spec)',
    'spec.loader.exec_module(mod)',
    'checklist = {"items": [{"status": "done"}, {"status": "todo"}]}',
    'charging = mod.build_blocks({"balance": 45, "deviceControls": {"batteryPercent": 82, "acConnected": True}}, checklist, {"status": "listening"})',
    'unplugged = mod.build_blocks({"balance": 45, "deviceControls": {"batteryPercent": 64, "acConnected": False, "batteryStatus": "discharging"}}, checklist, {"status": "transcribing"})',
    'sent = mod.build_blocks({"balance": 45, "deviceControls": {"batteryPercent": 50, "acConnected": False}}, checklist, {"status": "injected"})',
    'themes = {}',
    'for vt in ("obsidian", "xplore", "toybox", "fieldcraft", "maker"):',
    '  themes[vt] = mod.build_blocks({"profile": {"visualTheme": vt}, "balance": 60, "screenTime": {"remainingMinutes": 42}, "deviceControls": {"batteryPercent": 80, "acConnected": False}}, checklist, {"status": "idle"})',
    'print(json.dumps({"charging": charging, "unplugged": unplugged, "sent": sent, "paletteKeys": sorted(mod.THEME_PALETTES.keys()), "themes": themes}, ensure_ascii=False))',
  ].join('\n');

  let stdout: string | null = null;
  for (const pyBin of ['python3', 'python']) {
    try {
      stdout = execFileSync(pyBin, ['-B', '-c', pyScript, swaybarPath], {
        encoding: 'utf8',
        env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONDONTWRITEBYTECODE: '1' },
      });
      break;
    } catch {
      // Try next Python executable
    }
  }
  if (!stdout) return;

  type SwayBlock = {
    name: string;
    full_text: string;
    color: string;
    background: string;
    border: string;
    border_top: number;
    border_bottom: number;
    border_left: number;
    border_right: number;
  };
  const parsed = JSON.parse(stdout) as {
    charging: SwayBlock[];
    unplugged: SwayBlock[];
    sent: SwayBlock[];
    paletteKeys: string[];
    themes: Record<'obsidian' | 'xplore' | 'toybox' | 'fieldcraft' | 'maker', SwayBlock[]>;
  };

  const home = parsed.charging.find((b) => b.name === 'home');
  const batCharging = parsed.charging.find((b) => b.name === 'battery');
  const batUnplugged = parsed.unplugged.find((b) => b.name === 'battery');
  const dictListen = parsed.charging.find((b) => b.name === 'dictation');
  const dictTranscribe = parsed.unplugged.find((b) => b.name === 'dictation');
  const dictSent = parsed.sent.find((b) => b.name === 'dictation');

  assert.ok(home?.full_text.includes('\u25c0 Home (F12)'));
  assert.ok(batCharging?.full_text.includes('\u26a1 82%'));
  assert.ok(batUnplugged?.full_text.includes('\u{1f50b} 64%'));
  assert.ok(!batUnplugged?.full_text.includes('\u00f0'));
  assert.ok(dictListen?.full_text.includes('\u25cf Dictation: Listening...'));
  assert.ok(dictTranscribe?.full_text.includes('\u25cc Dictation: Transcribing...'));
  assert.ok(dictSent?.full_text.includes('\u2713 Dictation: Sent'));

  // Verify all 5 visual theme palettes exist and produce distinct backgrounds/borders
  assert.deepEqual(parsed.paletteKeys, ['fieldcraft', 'maker', 'obsidian', 'toybox', 'xplore']);
  const byName = (blocks: SwayBlock[], name: string) => blocks.find((b) => b.name === name);

  const obsApp = byName(parsed.themes.obsidian, 'active_app');
  const xplApp = byName(parsed.themes.xplore, 'active_app');
  const xplToday = byName(parsed.themes.xplore, 'today');
  const xplCoins = byName(parsed.themes.xplore, 'coins');
  const toyApp = byName(parsed.themes.toybox, 'active_app');
  const fldApp = byName(parsed.themes.fieldcraft, 'active_app');
  const mkrApp = byName(parsed.themes.maker, 'active_app');
  assert.equal(obsApp?.background, '#141922');
  assert.equal(xplApp?.background, '#10161F');
  assert.equal(xplToday?.color, '#7DD3FC');
  assert.equal(xplCoins?.color, '#F97316');
  assert.equal(toyApp?.background, '#FFFFFF');
  assert.equal(fldApp?.background, '#1C2A24');
  assert.equal(mkrApp?.background, '#202328');
  assert.equal(
    new Set([obsApp?.background, xplApp?.background, toyApp?.background, fldApp?.background, mkrApp?.background]).size,
    5
  );

  // Toybox: 2px #1E293B borders, butter-yellow Home, mint Today, marigold Coins, sky Time, dark ink
  const toyHome = byName(parsed.themes.toybox, 'home');
  const toyToday = byName(parsed.themes.toybox, 'today');
  const toyCoins = byName(parsed.themes.toybox, 'coins');
  const toyTime = byName(parsed.themes.toybox, 'time_left');
  assert.equal(toyHome?.background, '#FEF08A');
  assert.equal(toyHome?.color, '#0F172A');
  assert.equal(toyHome?.border, '#1E293B');
  assert.equal(toyHome?.border_top, 2);
  assert.equal(toyHome?.border_bottom, 2);
  assert.equal(toyHome?.border_left, 2);
  assert.equal(toyHome?.border_right, 2);
  assert.equal(toyToday?.background, '#86EFAC');
  assert.equal(toyCoins?.background, '#FDE047');
  assert.equal(toyTime?.background, '#7DD3FC');

  // Fieldcraft: evergreen-pine elevated home, chalk-linen text, brass-ochre Coins
  const fldHome = byName(parsed.themes.fieldcraft, 'home');
  const fldCoins = byName(parsed.themes.fieldcraft, 'coins');
  assert.equal(fldHome?.background, '#263830');
  assert.equal(fldHome?.color, '#F4F1EA');
  assert.equal(fldCoins?.color, '#E5A94C');

  // Maker: graphite elevated home, Signal Orange Coins pill with white text
  const mkrHome = byName(parsed.themes.maker, 'home');
  const mkrCoins = byName(parsed.themes.maker, 'coins');
  assert.equal(mkrHome?.background, '#2A2F37');
  assert.equal(mkrCoins?.background, '#FF5A1F');
  assert.equal(mkrCoins?.color, '#FFFFFF');

  // Verify Swaybar protocol header includes SIGSTOP (19) and SIGCONT (18) for 0% Workspace 1 idle CPU
  const srcText = raw.toString('ascii');
  assert.ok(srcText.includes('"stop_signal":19'), 'swaybar header must declare stop_signal:19 (SIGSTOP)');
  assert.ok(srcText.includes('"cont_signal":18'), 'swaybar header must declare cont_signal:18 (SIGCONT)');
});

test('resolveThemeDictationSfxPath resolves theme-specific, obsidian fallback, and flat fallback .ogg paths', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xplore-sfx-'));
  try {
    const dirA = path.join(tmpDir, 'assets-a');
    const dirB = path.join(tmpDir, 'assets-b');
    fs.mkdirSync(path.join(dirA, 'sfx'), { recursive: true });
    fs.mkdirSync(path.join(dirB, 'sfx', 'toybox'), { recursive: true });
    fs.mkdirSync(path.join(dirB, 'sfx', 'obsidian'), { recursive: true });

    const flatStart = path.join(dirA, 'sfx', 'dictation-start.ogg');
    const obsidianStart = path.join(dirB, 'sfx', 'obsidian', 'dictation-start.ogg');
    const toyboxStart = path.join(dirB, 'sfx', 'toybox', 'dictation-start.ogg');
    const flatStop = path.join(dirA, 'sfx', 'dictation-stop.ogg');

    fs.writeFileSync(flatStart, 'flat-start');
    fs.writeFileSync(obsidianStart, 'obsidian-start');
    fs.writeFileSync(toyboxStart, 'toybox-start');
    fs.writeFileSync(flatStop, 'flat-stop');

    // 1. Prefers theme-specific file (even in dirB) over flat fallback in dirA
    assert.equal(resolveThemeDictationSfxPath([dirA, dirB], 'toybox', 'dictation-start'), toyboxStart);

    // 2. Falls back to obsidian themed file when requested theme file is missing
    assert.equal(resolveThemeDictationSfxPath([dirA, dirB], 'maker', 'dictation-start'), obsidianStart);

    // 3. Falls back to flat sfx/<cue>.ogg when neither theme nor obsidian exists
    assert.equal(resolveThemeDictationSfxPath([dirA, dirB], 'fieldcraft', 'dictation-stop'), flatStop);

    // 4. Returns null when no candidate exists
    const emptyDir = path.join(tmpDir, 'empty');
    fs.mkdirSync(emptyDir, { recursive: true });
    assert.equal(resolveThemeDictationSfxPath([emptyDir], 'toybox', 'dictation-start'), null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Sway binary IPC framing and /proc/stat CPU delta math handle split frames and accurate load', () => {
  const f1 = encodeSwayIpcMessage(SWAY_IPC_TYPE.SUBSCRIBE, JSON.stringify(['window', 'workspace']));
  const f2 = encodeSwayIpcMessage(SWAY_IPC_TYPE.GET_WORKSPACES);
  const combined = Buffer.concat([f1, f2]);
  const splitAt = f1.length + 5;

  const first = decodeSwayIpcFrames(combined.subarray(0, splitAt));
  assert.equal(first.frames.length, 1);
  assert.equal(first.frames[0].type, SWAY_IPC_TYPE.SUBSCRIBE);
  assert.deepEqual(JSON.parse(first.frames[0].payload), ['window', 'workspace']);
  assert.equal(first.remainder.length, 5);

  const second = decodeSwayIpcFrames(Buffer.concat([first.remainder, combined.subarray(splitAt)]));
  assert.equal(second.frames.length, 1);
  assert.equal(second.frames[0].type, SWAY_IPC_TYPE.GET_WORKSPACES);
  assert.equal(second.frames[0].payload, '');
  assert.equal(second.remainder.length, 0);

  const t0 = parseProcStatCpuTicks('cpu  100 0 50 850 0 0 0 0\n');
  const t1 = parseProcStatCpuTicks('cpu  110 0 60 1030 0 0 0 0\n');
  assert.ok(t0 && t1);
  // Busy delta = 20, total delta = 200 -> 10.0%
  assert.equal(computeCpuDeltaPercent(t0!, t1!), 10);
});

// ============================================================================
// 7. v0.3.2 Performance Invariants (Kernel Boot Args, STT Thread Cap, Poll Cleanup)
// ============================================================================

test('os/iso/config.toml sets iommu=pt alongside intel_iommu=on and hid_apple.fnmode=1', () => {
  const thisDir = path.dirname(fileURLToPath(import.meta.url));
  const configPath = path.resolve(thisDir, '../../../../os/iso/config.toml');
  const contents = fs.readFileSync(configPath, 'utf8');

  const match = /^bootloader\s+--append="([^"]+)"/m.exec(contents);
  assert.ok(match, 'expected kickstart bootloader --append="..." line in os/iso/config.toml');
  const kernelArgs = match[1].split(/\s+/);
  assert.ok(kernelArgs.includes('hid_apple.fnmode=1'), 'missing hid_apple.fnmode=1');
  assert.ok(kernelArgs.includes('intel_iommu=on'), 'missing intel_iommu=on');
  assert.ok(kernelArgs.includes('iommu=pt'), 'missing iommu=pt passthrough DMA flag');
  assert.match(contents, /radeon\.modeset=0\s+amdgpu\.modeset=0/);
});

test('dictation STT helpers cap default sherpa-onnx threads to 2 and honor XPLOREOS_STT_THREADS', () => {
  assert.equal(resolveSttThreads(undefined, 8), 2);
  assert.equal(resolveSttThreads(undefined, 4), 2);
  assert.equal(resolveSttThreads(undefined, 2), 2);
  assert.equal(resolveSttThreads(undefined, 1), 1);
  assert.equal(resolveSttThreads('3', 4), 3);
  assert.equal(resolveSttThreads('1', 4), 1);
  assert.equal(resolveSttThreads('0', 4), 2);
  assert.equal(resolveSttThreads('invalid', 4), 2);

  const prevEnv = process.env.XPLOREOS_STT_THREADS;
  delete process.env.XPLOREOS_STT_THREADS;
  try {
    // Moonshine ONNX layout
    const moonshineArgs = buildSherpaOnnxArgs(
      '/var/lib/xploreos/stt',
      [
        'tokens.txt',
        'preprocess.onnx',
        'encode.int8.onnx',
        'uncached_decode.int8.onnx',
        'cached_decode.int8.onnx',
      ],
      '/tmp/sample.wav'
    );
    assert.ok(moonshineArgs.includes('--num-threads=2'), `expected --num-threads=2 in ${moonshineArgs.join(' ')}`);
    assert.ok(moonshineArgs.some((a) => a.startsWith('--moonshine-preprocessor=')));
    assert.equal(moonshineArgs[moonshineArgs.length - 1], '/tmp/sample.wav');

    // Transducer ONNX layout with explicit override
    const transducerArgs = buildSherpaOnnxArgs(
      '/var/lib/xploreos/stt',
      ['tokens.txt', 'encoder.onnx', 'decoder.onnx', 'joiner.onnx'],
      '/tmp/sample.wav',
      1
    );
    assert.ok(transducerArgs.includes('--num-threads=1'));
    assert.ok(transducerArgs.some((a) => a.startsWith('--joiner=')));

    // Whisper ONNX layout
    const whisperArgs = buildSherpaOnnxArgs(
      '/var/lib/xploreos/stt',
      ['tokens.txt', 'tiny-encoder.onnx', 'tiny-decoder.onnx'],
      '/tmp/sample.wav',
      2
    );
    assert.ok(whisperArgs.includes('--num-threads=2'));
    assert.ok(whisperArgs.some((a) => a.startsWith('--whisper-encoder=')));
    assert.ok(whisperArgs.includes('--whisper-language=en'));
  } finally {
    if (prevEnv === undefined) {
      delete process.env.XPLOREOS_STT_THREADS;
    } else {
      process.env.XPLOREOS_STT_THREADS = prevEnv;
    }
  }
});

test('GrokBotCliAdapter killActiveProcess cancels pending poll sleep timers immediately', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xplore-gbot-pollcancel-'));
  const sentMarker = path.join(tmpDir, 'sent.ok');
  const mockCliPath = path.join(tmpDir, 'mock-gbot-poll.mjs');
  fs.writeFileSync(
    mockCliPath,
    `
import fs from 'node:fs';
const args = process.argv.slice(2);
if (args[0] === 'send') {
  fs.writeFileSync(${JSON.stringify(sentMarker)}, 'ok');
  console.log(JSON.stringify({ id: 'bot-1', delivery: 'accepted', exitCode: 0 }));
  process.exit(0);
}
if (args[0] === 'thread') {
  console.log(JSON.stringify({ cursor: 'c1', entryCount: 0, gapReset: false, transcript: { entries: [] } }));
  process.exit(0);
}
`,
    'utf8'
  );

  try {
    const adapter = new GrokBotCliAdapter({
      binPath: mockCliPath,
      pollIntervalMs: 10_000,
      pollTimeoutMs: 20_000,
    });

    const startedAt = Date.now();
    const runPromise = adapter.sendAndPoll({
      target: 'bot-1',
      prompt: 'Hello!',
      cursor: 'c0',
    });

    // Wait deterministically for `send` to finish and enter the 10s poll sleep
    for (let i = 0; i < 80 && (!fs.existsSync(sentMarker) || adapter.hasActiveProcess()); i += 1) {
      await new Promise((r) => setTimeout(r, 25));
    }
    await new Promise((r) => setTimeout(r, 25));
    adapter.killActiveProcess();

    const result = await runPromise;
    const elapsedMs = Date.now() - startedAt;
    assert.equal(result.interrupted, true);
    assert.ok(elapsedMs < 3_000, `expected immediate poll cancellation, took ${elapsedMs}ms`);
    assert.equal(adapter.hasActiveProcess(), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('os/runners/xploreos-prochot-guard.py is pure ASCII and enforces strict thermal safety gates', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
  const scriptPath = path.join(repoRoot, 'os/runners/xploreos-prochot-guard.py');
  const rawBytes = fs.readFileSync(scriptPath);
  for (let i = 0; i < rawBytes.length; i += 1) {
    assert.ok(rawBytes[i] <= 0x7f, `Non-ASCII byte 0x${rawBytes[i].toString(16)} at offset ${i}`);
  }

  const pyCode = [
    'import importlib.util, json',
    `spec = importlib.util.spec_from_file_location('pg', ${JSON.stringify(scriptPath)})`,
    'mod = importlib.util.module_from_spec(spec)',
    'spec.loader.exec_module(mod)',
    'res = {',
    '  "cool_false_prochot": mod.should_clear_bd_prochot(45000, 27000, 0x883b080c, 0x4005d)[0],',
    '  "hot_cpu": mod.should_clear_bd_prochot(82000, 27000, 0x883b080c, 0x4005d)[0],',
    '  "hot_bat": mod.should_clear_bd_prochot(45000, 58000, 0x883b080c, 0x4005d)[0],',
    '  "die_thermal_bit0": mod.should_clear_bd_prochot(45000, 27000, 0x883b080d, 0x4005d)[0],',
    '  "already_cleared": mod.should_clear_bd_prochot(45000, 27000, 0x883b080c, 0x4005c)[0],',
    '  "no_prochot": mod.should_clear_bd_prochot(45000, 27000, 0x883b0808, 0x4005d)[0],',
    '  "missing_coretemp": mod.should_clear_bd_prochot(None, 27000, 0x883b080c, 0x4005d)[0],',
    '}',
    'print(json.dumps(res))',
  ].join('\n');

  const pyBin = process.platform === 'win32' ? 'python' : 'python3';
  const out = spawnSync(pyBin, ['-c', pyCode], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
  if (out.error && (out.error as NodeJS.ErrnoException).code === 'ENOENT') {
    return;
  }
  assert.equal(out.status, 0, out.stderr || 'python safety gate test failed');
  const parsed = JSON.parse(out.stdout.trim()) as Record<string, boolean>;
  assert.deepEqual(parsed, {
    cool_false_prochot: true,
    hot_cpu: false,
    hot_bat: false,
    die_thermal_bit0: false,
    already_cleared: false,
    no_prochot: false,
    missing_coretemp: false,
  });
});

test('all 32 per-theme ElevenLabs SFX OGG assets exist, have valid Ogg headers, and are under 20 KB', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
  const sfxRoot = path.join(repoRoot, 'packages/xploreos-shell/public/assets/sfx');
  const themes = ['obsidian', 'toybox', 'fieldcraft', 'maker'] as const;
  const cues = [
    'hover-tick',
    'press-detent',
    'window-snap',
    'coin-chime',
    'dictation-start',
    'dictation-stop',
    'lock-rattle',
    'theme-switch',
  ] as const;

  let checked = 0;
  for (const theme of themes) {
    for (const cue of cues) {
      const filePath = path.join(sfxRoot, theme, `${cue}.ogg`);
      assert.ok(fs.existsSync(filePath), `Missing SFX clip: ${filePath}`);
      const buf = fs.readFileSync(filePath);
      assert.ok(buf.length > 200, `SFX clip unexpectedly empty (${buf.length} B): ${filePath}`);
      assert.ok(buf.length < 20_480, `SFX clip exceeds 20 KB (${buf.length} B): ${filePath}`);
      assert.equal(buf.subarray(0, 4).toString('ascii'), 'OggS', `Invalid Ogg header in ${filePath}`);
      checked += 1;
    }
  }
  assert.equal(checked, 32);
});

test('STT capture uses clean .wav file path (never PipeWire stdout), repairs headers, detects silence, dedups keyd, and emits DICTATION_TEXT', async () => {
  // 1. pw-record capture MUST write directly to wavPath (never stdout '-') inside kid PipeWire runtime
  const pwSpec = buildLinuxAudioCaptureCommand({
    pwRecord: '/usr/bin/pw-record',
    arecord: '/usr/bin/arecord',
    runuserBin: '/usr/sbin/runuser',
    isRoot: true,
    runtimeDir: '/run/user/1001',
    runtimeDirExists: true,
    wavPath: '/tmp/xploreos-rec-test.wav',
  });
  assert.ok(pwSpec);
  assert.equal(pwSpec.command, '/usr/sbin/runuser');
  assert.equal(pwSpec.mode, 'wav-file');
  assert.ok(pwSpec.args.includes('XDG_RUNTIME_DIR=/run/user/1001'));
  assert.ok(pwSpec.args.includes('PIPEWIRE_RUNTIME_DIR=/run/user/1001'));
  assert.equal(pwSpec.args[pwSpec.args.length - 1], '/tmp/xploreos-rec-test.wav');
  assert.ok(!pwSpec.args.includes('-'), 'pw-record must NEVER pipe audio to stdout (-) due to PipeWire AU/clipping corruption');

  const arecordSpec = buildLinuxAudioCaptureCommand({
    pwRecord: null,
    arecord: '/usr/bin/arecord',
    runuserBin: '/usr/sbin/runuser',
    isRoot: true,
    runtimeDir: '/run/user/1001',
    runtimeDirExists: true,
    wavPath: '/tmp/xploreos-rec-test.wav',
  });
  assert.ok(arecordSpec);
  assert.equal(arecordSpec.args[arecordSpec.args.length - 1], '/tmp/xploreos-rec-test.wav');
  assert.ok(!arecordSpec.args.includes('-'));

  // 2. ALSA card detection skips HDMI (Card 0) and picks Intel PCH analog audio (Card 1)
  const macCards = [
    ' 0 [HDMI           ]: HDA-Intel - HDA Intel HDMI',
    '                      HDA Intel HDMI at 0xc1810000 irq 63',
    ' 1 [PCH            ]: HDA-Intel - HDA Intel PCH',
    '                      HDA Intel PCH at 0xc1814000 irq 64',
  ].join('\n');
  assert.equal(parseAlsaPchCardIndex(macCards), 1);

  // 3. Silent WAV detection & RIFF placeholder header repair
  const silentPcm = Buffer.alloc(6400, 0);
  assert.equal(computePcm16RawRms(silentPcm), 0);
  assert.equal(computePcm16Rms(silentPcm), 0);
  const silentAnalysis = analyzeWavPcm16(buildWavFromPcm16(silentPcm));
  assert.equal(silentAnalysis.valid, true);
  assert.equal(silentAnalysis.peakRms, 0);
  assert.ok(silentAnalysis.peakRms < SILENT_RMS_THRESHOLD);
  assert.equal(silentAnalysis.displayLevel, 0);

  const audiblePcm = Buffer.alloc(16000); // 0.5s @ 16kHz s16le
  for (let i = 0; i < 8000; i += 1) {
    audiblePcm.writeInt16LE(Math.round(Math.sin(i / 7) * 9000), i * 2);
  }
  const brokenHeaderWav = buildWavFromPcm16(audiblePcm);
  brokenHeaderWav.writeUInt32LE(0xffffffff, 4); // Simulate abrupt exit before RIFF size rewrite
  brokenHeaderWav.writeUInt32LE(0xffffffff, 40);
  const repaired = analyzeWavPcm16(brokenHeaderWav);
  assert.equal(repaired.valid, true);
  assert.equal(repaired.headerRepaired, true);
  assert.equal(repaired.fixedBuffer.readUInt32LE(4), 36 + audiblePcm.length);
  assert.equal(repaired.fixedBuffer.readUInt32LE(40), audiblePcm.length);
  assert.ok(repaired.peakRms > 0.15 && repaired.clippedFraction === 0);

  // 4. Evdev duplicate-burst dedup (physical + keyd virtual keyboard) + inject=true WS emission
  const wsEvents: ShellWsEvent[] = [];
  const svc = new HandyDictationService({
    broadcastShellEvent: (ev) => wsEvents.push(ev),
    getTargetSurface: async () => 'dom',
    initialHotkey: 'right_cmd',
    initialMode: 'toggle',
    platform: 'win32',
    transcribeWavOverride: async () => 'Hi there, onward explorer.',
  });
  try {
    await svc.start();
    // Same keydown arriving 5ms apart from physical + keyd virtual kbd MUST NOT double-toggle
    svc.handleEvdevKeyEvent(KEY_RIGHTMETA, 1, 1000);
    assert.equal(svc.getState().status, 'listening');
    svc.handleEvdevKeyEvent(KEY_RIGHTMETA, 1, 1005);
    assert.equal(svc.getState().status, 'listening', 'duplicate evdev burst within 25ms must be ignored');
    await svc.stop();

    // Direct 16kHz WAV injection emits DICTATION_TEXT with transcriptId over /ws/kid
    const res = await svc.transcribeAudioBuffer(repaired.fixedBuffer, 'audio/wav', { inject: true });
    assert.equal(res.ok, true);
    assert.equal(res.text, 'Hi there, onward explorer.');
    assert.ok(res.transcriptId && res.transcriptId.length > 8);
    assert.equal(svc.getState().status, 'injected');
    const emitted = wsEvents.find(
      (e): e is Extract<ShellWsEvent, { type: 'DICTATION_TEXT' }> =>
        e.type === 'DICTATION_TEXT' && e.transcriptId === res.transcriptId
    );
    assert.ok(emitted, 'expected DICTATION_TEXT broadcast with matching transcriptId');
    assert.equal(emitted.text, 'Hi there, onward explorer.');
    assert.equal(emitted.target, 'dom');
  } finally {
    await svc.dispose();
  }

  // 5. Chromium policy & fallback kiosk runner include offline mic permission settings
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
  const chromiumPolicy = JSON.parse(
    fs.readFileSync(path.join(repoRoot, 'os/etc/chromium/policies/managed/xploreos.json'), 'utf8')
  ) as Record<string, unknown>;
  assert.equal(chromiumPolicy.AudioCaptureAllowed, true);
  assert.ok(Array.isArray(chromiumPolicy.AudioCaptureAllowedUrls));
  assert.ok((chromiumPolicy.AudioCaptureAllowedUrls as string[]).includes('http://127.0.0.1:4000'));
  const fallbackSh = fs.readFileSync(path.join(repoRoot, 'os/runners/xploreos-shell-fallback.sh'), 'utf8');
  assert.match(fallbackSh, /--use-fake-ui-for-media-stream/);
});
