import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { GrokbotConfig, ShellWsEvent } from '@xploreos/shared';
import {
  DEFAULT_LINUX_GROKBOT_PROFILE_DIR,
  GrokBotCliAdapter,
  resolveDefaultGrokbotXdgConfigHome,
  type GrokBotCliProbeResult,
} from './grokbot-cli-adapter.js';
import type { GrokbotConfigUpdateInput } from './grokbot-bridge.js';
import {
  GROKBOT_AUTH_STREAM_WS_PATH,
  GrokbotSessionService,
  type GrokbotBridgeAdapterLike,
  type SpawnedProcessLike,
} from './grokbot-session.js';

function makePublicConfig(overrides: Partial<GrokbotConfig> = {}): GrokbotConfig {
  return {
    enabled: true,
    mode: 'mock',
    engine: 'grok-bot-cli',
    cliAvailable: true,
    cliVersion: '0.12.5',
    allowedAgentId: 'bot-sparky-tutor',
    displayName: 'Sparky',
    avatarUrl: '/assets/avatar-grokbot-pal.jpg',
    economyTier: 'learn',
    maxMessagesPerHour: 20,
    earnCoinsPerQuest: 5,
    hasCredentials: false,
    connectionStatus: 'mock',
    lastError: null,
    redactPii: true,
    blockExternalLinks: true,
    ageFilterEnabled: true,
    autoModerate: true,
    cloudHardeningChecklist: {
      noVaultPayments: false,
      noPersonalConnectors: false,
      noLocalExec: false,
      kidSafePrompt: false,
    },
    ...overrides,
  };
}

function makeProbe(overrides: Partial<GrokBotCliProbeResult> = {}): GrokBotCliProbeResult {
  return {
    available: true,
    binPath: '/usr/lib/xploreos-agent/node_modules/grok-bot-cli/dist/bin/gbot.mjs',
    version: '0.12.5',
    gatewayAuthPresent: false,
    appSessionPresent: false,
    appSessionUsable: false,
    appSessionError: null,
    resolvedStore: null,
    doctorOk: true,
    error: null,
    ...overrides,
  };
}

interface FakeSpawnRecord {
  cmd: string;
  args: string[];
  env?: NodeJS.ProcessEnv;
  proc: SpawnedProcessLike & { killSignals: Array<NodeJS.Signals | number | undefined> };
}

function createFakeSpawner() {
  const spawns: FakeSpawnRecord[] = [];
  const spawnProcess = (
    cmd: string,
    args: string[],
    options: { env?: NodeJS.ProcessEnv }
  ): SpawnedProcessLike => {
    const killSignals: Array<NodeJS.Signals | number | undefined> = [];
    const proc: FakeSpawnRecord['proc'] = {
      pid: 41000 + spawns.length,
      killed: false,
      exitCode: null,
      killSignals,
      kill(signal?: NodeJS.Signals | number) {
        killSignals.push(signal);
        proc.killed = true;
        proc.exitCode = 0;
        return true;
      },
      on() {
        return proc;
      },
    };
    spawns.push({ cmd, args, env: options.env, proc });
    return proc;
  };
  return { spawns, spawnProcess };
}

async function waitForAsync(predicate: () => boolean, maxTurns = 50): Promise<void> {
  for (let i = 0; i < maxTurns; i += 1) {
    if (predicate()) return;
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

test('GrokbotSessionService transitions needs_login -> remote_stream -> auto-teardown when cliHealthy flips true during 3s poll', async (t) => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'xplore-grokbot-session-'));
  const profileDir = path.join(tmpRoot, 'profile');
  const runtimeDir = path.join(tmpRoot, 'runtime');
  fs.mkdirSync(runtimeDir, { recursive: true });
  // Simulate headless Sway sockets already ready inside isolated runtimeDir
  fs.writeFileSync(path.join(runtimeDir, 'wayland-1'), '');
  fs.writeFileSync(path.join(runtimeDir, 'sway-ipc.0.1234.sock'), '');
  fs.writeFileSync(
    path.join(runtimeDir, 'client-meta.json'),
    JSON.stringify({ kind: 'native', binPath: '/opt/grokbot/grok-bot', version: '1.4.2' })
  );

  const events: ShellWsEvent[] = [];
  const execCalls: Array<{ cmd: string; args: string[] }> = [];
  const { spawns, spawnProcess } = createFakeSpawner();
  let serviceActive = false;
  let probeCalls = 0;
  let currentProbe = makeProbe({ appSessionUsable: false, gatewayAuthPresent: false });

  const mockBridge: GrokbotBridgeAdapterLike = {
    probeCli: async () => {
      probeCalls += 1;
      return currentProbe;
    },
    getPublicConfig: () => makePublicConfig({ hasCredentials: currentProbe.appSessionUsable }),
    updateConfig: async () => makePublicConfig(),
  };

  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });

  const svc = new GrokbotSessionService({
    profileDir,
    runtimeDir,
    platform: 'linux',
    authVncPort: 5910,
    pollIntervalMs: 3_000,
    authTimeoutMs: 10 * 60_000,
    waitForSocketsMs: 0,
    grokbotBridge: mockBridge,
    broadcastShellEvent: (ev) => events.push(ev),
    binaryExists: (p) => p === '/usr/bin/wayvnc' || p === '/opt/grokbot/grok-bot',
    spawnProcess,
    execRunner: async (cmd, args) => {
      execCalls.push({ cmd, args });
      if (cmd === 'systemctl' && args[0] === 'is-active') {
        return {
          exitCode: serviceActive ? 0 : 3,
          stdout: serviceActive ? 'active\n' : 'inactive\n',
          stderr: '',
          timedOut: false,
        };
      }
      if (cmd === 'systemctl' && args[0] === 'start') {
        serviceActive = true;
        return { exitCode: 0, stdout: '', stderr: '', timedOut: false };
      }
      return { exitCode: 0, stdout: '', stderr: '', timedOut: false };
    },
  });

  try {
    // 1. Initial status is needs_login, service stopped, and cached for 15s when idle
    const initial = await svc.getStatus();
    assert.equal(initial.appInstalled, true);
    assert.equal(initial.appVersion, '1.4.2');
    assert.equal(initial.clientKind, 'native');
    assert.equal(initial.serviceState, 'stopped');
    assert.equal(initial.authState, 'needs_login');
    assert.equal(initial.cliHealthy, false);
    assert.equal(initial.activeAuthMode, 'none');
    assert.equal(initial.authStreamWsPath, null);
    assert.equal(svc.getVncTarget(), null);

    // Calling getStatus again within 15s uses cache (zero extra CLI spawns)
    const probesBeforeCache = probeCalls;
    await svc.getStatus();
    assert.equal(probeCalls, probesBeforeCache);

    // 2. Start remote_stream auth -> starts service, spawns localhost-only wayvnc against isolated runtimeDir
    const started = await svc.startAuth('remote_stream');
    assert.equal(started.serviceState, 'running');
    assert.equal(started.activeAuthMode, 'remote_stream');
    assert.equal(started.authStreamWsPath, GROKBOT_AUTH_STREAM_WS_PATH);
    assert.deepEqual(svc.getVncTarget(), { host: '127.0.0.1', port: 5910 });

    assert.equal(spawns.length, 1);
    assert.equal(spawns[0].cmd, '/usr/bin/wayvnc');
    assert.deepEqual(spawns[0].args, ['127.0.0.1', '5910']);
    assert.equal(spawns[0].env?.XDG_RUNTIME_DIR, runtimeDir);
    assert.equal(spawns[0].env?.WAYLAND_DISPLAY, 'wayland-1');
    assert.ok(execCalls.some((c) => c.cmd === 'systemctl' && c.args[0] === 'start'));

    // 3. First 3s poll while still unauthenticated keeps remote_stream open
    const probesBeforeFirstPoll = probeCalls;
    t.mock.timers.tick(3_000);
    await waitForAsync(() => probeCalls > probesBeforeFirstPoll);
    await waitForAsync(() => false, 3);
    assert.equal(svc.getActiveAuthMode(), 'remote_stream');
    assert.equal(spawns[0].proc.killed, false);

    // 4. Parent completes sign-in -> next 3s poll sees appSessionUsable=true -> auto-teardown!
    currentProbe = makeProbe({
      appSessionPresent: true,
      appSessionUsable: true,
      gatewayAuthPresent: true,
    });
    t.mock.timers.tick(3_000);
    await waitForAsync(() =>
      events.some(
        (e) =>
          e.type === 'GROKBOT_SESSION_UPDATED' &&
          e.session.authState === 'authenticated' &&
          e.session.activeAuthMode === 'none'
      )
    );

    assert.equal(svc.getActiveAuthMode(), 'none');
    assert.equal(svc.getVncTarget(), null);
    assert.equal(spawns[0].proc.killed, true);

    const sessionEvents = events.filter(
      (e): e is Extract<ShellWsEvent, { type: 'GROKBOT_SESSION_UPDATED' }> =>
        e.type === 'GROKBOT_SESSION_UPDATED'
    );
    assert.ok(sessionEvents.length >= 2);
    const finalEvent = sessionEvents[sessionEvents.length - 1];
    assert.equal(finalEvent.session.authState, 'authenticated');
    assert.equal(finalEvent.session.cliHealthy, true);
    assert.equal(finalEvent.session.activeAuthMode, 'none');
    assert.equal(finalEvent.session.authStreamWsPath, null);
  } finally {
    svc.dispose();
    t.mock.timers.reset();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('GrokbotSessionService enforces 10-minute safety timeout auto-teardown with fake timers', async (t) => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'xplore-grokbot-timeout-'));
  const profileDir = path.join(tmpRoot, 'profile');
  const runtimeDir = path.join(tmpRoot, 'runtime');
  fs.mkdirSync(runtimeDir, { recursive: true });
  fs.writeFileSync(path.join(runtimeDir, 'wayland-1'), '');

  const events: ShellWsEvent[] = [];
  const { spawns, spawnProcess } = createFakeSpawner();
  const mockBridge: GrokbotBridgeAdapterLike = {
    probeCli: async () => makeProbe({ appSessionUsable: false, gatewayAuthPresent: false }),
    getPublicConfig: () => makePublicConfig(),
    updateConfig: async () => makePublicConfig(),
  };

  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });

  const svc = new GrokbotSessionService({
    profileDir,
    runtimeDir,
    platform: 'linux',
    pollIntervalMs: 3_000,
    authTimeoutMs: 10 * 60_000,
    waitForSocketsMs: 0,
    grokbotBridge: mockBridge,
    broadcastShellEvent: (ev) => events.push(ev),
    binaryExists: (p) => p === '/usr/bin/wayvnc' || p === '/usr/bin/chromium-browser',
    spawnProcess,
    execRunner: async () => ({ exitCode: 0, stdout: 'active\n', stderr: '', timedOut: false }),
  });

  try {
    const started = await svc.startAuth('remote_stream');
    assert.equal(started.activeAuthMode, 'remote_stream');
    assert.equal(spawns.length, 1);

    // Advance full 10 minutes -> safety timer tears down auth session automatically
    t.mock.timers.tick(10 * 60_000);
    await waitForAsync(() =>
      events.some(
        (e) =>
          e.type === 'GROKBOT_SESSION_UPDATED' &&
          e.session.activeAuthMode === 'none' &&
          /timed out/i.test(e.session.lastAuthError ?? '')
      )
    );

    assert.equal(svc.getActiveAuthMode(), 'none');
    assert.equal(svc.getVncTarget(), null);
    assert.equal(spawns[0].proc.killed, true);

    const lastEv = [...events]
      .reverse()
      .find(
        (e): e is Extract<ShellWsEvent, { type: 'GROKBOT_SESSION_UPDATED' }> =>
          e.type === 'GROKBOT_SESSION_UPDATED'
      );
    assert.ok(lastEv);
    assert.equal(lastEv.session.activeAuthMode, 'none');
    assert.equal(lastEv.session.authStreamWsPath, null);
    assert.match(lastEv.session.lastAuthError ?? '', /timed out/i);
  } finally {
    svc.dispose();
    t.mock.timers.reset();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('GrokbotSessionService handles local_display start/stop teardown on Workspace 9', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'xplore-grokbot-local-'));
  const profileDir = path.join(tmpRoot, 'profile');
  const runtimeDir = path.join(tmpRoot, 'runtime');

  const events: ShellWsEvent[] = [];
  const swayOps: string[] = [];
  const { spawns, spawnProcess } = createFakeSpawner();
  const mockBridge: GrokbotBridgeAdapterLike = {
    probeCli: async () => makeProbe({ appSessionPresent: true, appSessionUsable: false, appSessionError: 'Session token expired' }),
    getPublicConfig: () => makePublicConfig(),
    updateConfig: async () => makePublicConfig(),
  };

  const svc = new GrokbotSessionService({
    profileDir,
    runtimeDir,
    platform: 'linux',
    pollIntervalMs: 60_000,
    authTimeoutMs: 10 * 60_000,
    grokbotBridge: mockBridge,
    broadcastShellEvent: (ev) => events.push(ev),
    binaryExists: (p) => p === '/usr/bin/chromium-browser',
    spawnProcess,
    execRunner: async () => ({ exitCode: 0, stdout: 'active\n', stderr: '', timedOut: false }),
    swayIpc: {
      resolveKidSessionEnv: () => ({
        uid: 1000,
        gid: 1000,
        runtimeDir: '/run/user/1000',
        swaySock: '/run/user/1000/sway-ipc.1000.99.sock',
        waylandDisplay: 'wayland-1',
      }),
      focusWorkspace: async (num) => {
        swayOps.push(`focus:${num}`);
        return true;
      },
      setNativeBarVisible: async (visible) => {
        swayOps.push(`bar:${visible}`);
        return true;
      },
      returnHome: async () => {
        swayOps.push('home');
        return true;
      },
    },
  });

  try {
    const started = await svc.startAuth('local_display');
    assert.equal(started.activeAuthMode, 'local_display');
    assert.equal(started.clientKind, 'chromium-fallback');
    assert.equal(started.authStreamWsPath, null);
    assert.equal(started.authState, 'expired');
    assert.equal(fs.existsSync(path.join(runtimeDir, 'local-auth-active')), true);
    assert.equal(svc.getVncTarget(), null);
    assert.deepEqual(swayOps, ['focus:9', 'bar:true']);

    assert.equal(spawns.length, 1);
    assert.equal(spawns[0].cmd, '/usr/libexec/xploreos/launch-grokbot-client.sh');
    assert.deepEqual(spawns[0].args, ['--local-auth']);
    assert.equal(spawns[0].env?.XDG_CONFIG_HOME, profileDir);
    assert.equal(spawns[0].env?.WAYLAND_DISPLAY, 'wayland-1');

    const stopped = await svc.stopAuth();
    assert.equal(stopped.activeAuthMode, 'none');
    assert.equal(stopped.authStreamWsPath, null);
    assert.equal(fs.existsSync(path.join(runtimeDir, 'local-auth-active')), false);
    assert.equal(spawns[0].proc.killed, true);
    assert.deepEqual(swayOps, ['focus:9', 'bar:true', 'home']);
    assert.ok(events.some((e) => e.type === 'GROKBOT_SESSION_UPDATED' && e.session.activeAuthMode === 'none'));
  } finally {
    svc.dispose();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('GrokbotSessionService.resetSession wipes profile dir, recreates 0700 dirs, clears credentials, and restarts app', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'xplore-grokbot-reset-'));
  const profileDir = path.join(tmpRoot, 'profile');
  const runtimeDir = path.join(tmpRoot, 'runtime');
  const grokBotDir = path.join(profileDir, 'Grok Bot');
  fs.mkdirSync(grokBotDir, { recursive: true });
  fs.writeFileSync(path.join(grokBotDir, 'sand-secrets.json'), '{"version":1}');
  fs.writeFileSync(path.join(profileDir, 'stale-file.txt'), 'secret');

  const updateCalls: GrokbotConfigUpdateInput[] = [];
  const execCalls: Array<{ cmd: string; args: string[] }> = [];
  const mockBridge: GrokbotBridgeAdapterLike = {
    probeCli: async () => makeProbe({ appSessionUsable: false, gatewayAuthPresent: false }),
    getPublicConfig: () => makePublicConfig(),
    updateConfig: async (input) => {
      updateCalls.push(input);
      return makePublicConfig();
    },
  };

  const svc = new GrokbotSessionService({
    profileDir,
    runtimeDir,
    platform: process.platform === 'win32' ? 'win32' : 'linux',
    grokbotBridge: mockBridge,
    binaryExists: (p) => p === '/usr/bin/chromium-browser',
    execRunner: async (cmd, args) => {
      execCalls.push({ cmd, args });
      return { exitCode: 0, stdout: 'active\n', stderr: '', timedOut: false };
    },
  });

  try {
    const status = await svc.resetSession();
    assert.equal(status.authState, 'needs_login');
    assert.equal(status.activeAuthMode, 'none');

    // Old files wiped; directory + Grok Bot subdir recreated cleanly
    assert.equal(fs.existsSync(path.join(grokBotDir, 'sand-secrets.json')), false);
    assert.equal(fs.existsSync(path.join(profileDir, 'stale-file.txt')), false);
    assert.equal(fs.existsSync(profileDir), true);
    assert.equal(fs.existsSync(grokBotDir), true);

    if (process.platform !== 'win32') {
      assert.equal(fs.statSync(profileDir).mode & 0o777, 0o700);
      assert.equal(fs.statSync(grokBotDir).mode & 0o777, 0o700);
    }

    assert.deepEqual(updateCalls, [{ clearCredentials: true }]);
    if (process.platform !== 'win32') {
      assert.ok(execCalls.some((c) => c.cmd === 'systemctl' && c.args[0] === 'stop'));
      assert.ok(execCalls.some((c) => c.cmd === 'systemctl' && c.args[0] === 'start'));
    }
  } finally {
    svc.dispose();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('GrokBotCliAdapter passes XDG_CONFIG_HOME pointing at configured grokbot profile dir', () => {
  const prevProfileEnv = process.env.XPLOREOS_GROKBOT_PROFILE_DIR;
  const prevXdgEnv = process.env.XDG_CONFIG_HOME;

  try {
    // 1. resolveDefaultGrokbotXdgConfigHome prefers XPLOREOS_GROKBOT_PROFILE_DIR, then Linux /var/lib/xploreos/grokbot-profile
    assert.equal(
      resolveDefaultGrokbotXdgConfigHome(
        { XPLOREOS_GROKBOT_PROFILE_DIR: '/custom/grokbot-profile', XDG_CONFIG_HOME: '/other/xdg' },
        'linux',
        () => true
      ),
      '/custom/grokbot-profile'
    );
    assert.equal(
      resolveDefaultGrokbotXdgConfigHome(
        { XDG_CONFIG_HOME: '/other/xdg' },
        'linux',
        (p) => p === DEFAULT_LINUX_GROKBOT_PROFILE_DIR
      ),
      DEFAULT_LINUX_GROKBOT_PROFILE_DIR
    );
    assert.equal(
      resolveDefaultGrokbotXdgConfigHome(
        { XDG_CONFIG_HOME: '/fallback/xdg' },
        'linux',
        () => false
      ),
      '/fallback/xdg'
    );

    // 2. GrokBotCliAdapter.buildChildEnv injects XPLOREOS_GROKBOT_PROFILE_DIR into XDG_CONFIG_HOME automatically
    process.env.XPLOREOS_GROKBOT_PROFILE_DIR = '/var/lib/xploreos/grokbot-profile';
    delete process.env.XDG_CONFIG_HOME;

    const adapter = new GrokBotCliAdapter();
    const envDefault = adapter.buildChildEnv({});
    assert.equal(envDefault.XDG_CONFIG_HOME, '/var/lib/xploreos/grokbot-profile');

    // Explicit creds.xdgConfigHome override still wins
    const envOverride = adapter.buildChildEnv({ xdgConfigHome: '/override/profile' });
    assert.equal(envOverride.XDG_CONFIG_HOME, '/override/profile');
  } finally {
    if (prevProfileEnv === undefined) delete process.env.XPLOREOS_GROKBOT_PROFILE_DIR;
    else process.env.XPLOREOS_GROKBOT_PROFILE_DIR = prevProfileEnv;
    if (prevXdgEnv === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = prevXdgEnv;
  }
});
