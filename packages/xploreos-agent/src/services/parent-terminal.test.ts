import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import type { ParentTerminalMode } from '@xploreos/shared';
import {
  DEFAULT_TERMINAL_IDLE_TIMEOUT_MS,
  normalizeTerminalMode,
  PARENT_TERMINAL_WS_PATH,
  ParentTerminalService,
  sanitizeTerminalDims,
  type TerminalPtyProcess,
  type TerminalSocketLike,
  type TerminalSpawnRequest,
} from './parent-terminal.js';

class MockTerminalSocket extends EventEmitter implements TerminalSocketLike {
  readyState = 1;
  sent: Array<Record<string, unknown>> = [];
  closeCalls: Array<{ code?: number; reason?: string }> = [];

  send(data: string): void {
    assert.equal(this.readyState, 1, 'Expected open socket when sending');
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }

  close(code?: number, reason?: string): void {
    this.closeCalls.push({ code, reason });
    if (this.readyState !== 3) {
      this.readyState = 3;
      this.emit('close', code, reason);
    }
  }

  receiveClient(payload: Record<string, unknown>): void {
    this.emit('message', Buffer.from(JSON.stringify(payload), 'utf8'));
  }
}

class MockPtyProcess implements TerminalPtyProcess {
  backend: 'node-pty' | 'python-pty' | 'pipe' = 'python-pty';
  writes: string[] = [];
  resizes: Array<{ cols: number; rows: number }> = [];
  killed = false;
  readonly request: TerminalSpawnRequest;

  private dataListeners: Array<(data: string) => void> = [];
  private exitListeners: Array<(code: number | null) => void> = [];

  constructor(req: TerminalSpawnRequest) {
    this.request = req;
  }

  write(data: string): void {
    this.writes.push(data);
  }

  resize(cols: number, rows: number): void {
    this.resizes.push({ cols, rows });
  }

  kill(): void {
    this.killed = true;
  }

  onData(cb: (data: string) => void): void {
    this.dataListeners.push(cb);
  }

  onExit(cb: (exitCode: number | null) => void): void {
    this.exitListeners.push(cb);
  }

  emitOutput(data: string): void {
    for (const cb of this.dataListeners) cb(data);
  }

  emitExit(code: number | null): void {
    for (const cb of this.exitListeners) cb(code);
  }
}

interface AuditLogEntry {
  source: string;
  level: 'info' | 'warn' | 'error';
  message: string;
}

test('normalizeTerminalMode and sanitizeTerminalDims handle edge cases', () => {
  assert.equal(PARENT_TERMINAL_WS_PATH, '/ws/admin/terminal');
  assert.equal(DEFAULT_TERMINAL_IDLE_TIMEOUT_MS, 600_000);

  assert.equal(normalizeTerminalMode(undefined), 'gbot');
  assert.equal(normalizeTerminalMode(null), 'gbot');
  assert.equal(normalizeTerminalMode(''), 'gbot');
  assert.equal(normalizeTerminalMode('gbot'), 'gbot');
  assert.equal(normalizeTerminalMode('GBOT'), 'gbot');
  assert.equal(normalizeTerminalMode('unknown'), 'gbot');
  assert.equal(normalizeTerminalMode('admin'), 'admin');
  assert.equal(normalizeTerminalMode('  ADMIN  '), 'admin');

  assert.deepEqual(sanitizeTerminalDims(undefined, undefined), { cols: 96, rows: 26 });
  assert.deepEqual(sanitizeTerminalDims(null, ''), { cols: 96, rows: 26 });
  assert.deepEqual(sanitizeTerminalDims(NaN, Infinity), { cols: 96, rows: 26 });
  assert.deepEqual(sanitizeTerminalDims(5, 2), { cols: 20, rows: 8 });
  assert.deepEqual(sanitizeTerminalDims(999, 500), { cols: 240, rows: 80 });
  assert.deepEqual(sanitizeTerminalDims('120.4', '33.6'), { cols: 120, rows: 34 });
});

test('ParentTerminalService session lifecycle forwards input/output/resize and records audit logs', () => {
  const spawned: MockPtyProcess[] = [];
  const logs: AuditLogEntry[] = [];
  const svc = new ParentTerminalService({
    idleTimeoutMs: 600_000,
    spawnPty: (req) => {
      const pty = new MockPtyProcess(req);
      spawned.push(pty);
      return pty;
    },
    recordLog: (source, level, message) => logs.push({ source, level, message }),
  });

  const sock = new MockTerminalSocket();
  try {
    const handle = svc.attachSession(sock, {
      mode: 'gbot',
      cols: 110,
      rows: 32,
      remoteAddress: '127.0.0.1',
    });

    assert.equal(svc.getActiveSessionCount(), 1);
    assert.equal(spawned.length, 1);
    assert.equal(spawned[0].request.mode, 'gbot');
    assert.equal(spawned[0].request.cols, 110);
    assert.equal(spawned[0].request.rows, 32);

    assert.equal(sock.sent.length, 1);
    assert.deepEqual(sock.sent[0], {
      type: 'ready',
      sessionId: handle.sessionId,
      mode: 'gbot',
      idleTimeoutSec: 600,
      backend: 'python-pty',
    });

    // Forward client input to PTY
    sock.receiveClient({ type: 'input', data: 'gbot doctor\r' });
    assert.deepEqual(spawned[0].writes, ['gbot doctor\r']);

    // Relay PTY output back to client
    spawned[0].emitOutput('Doctor OK\r\n');
    assert.deepEqual(sock.sent[1], { type: 'output', data: 'Doctor OK\r\n' });

    // Forward sanitized resize dimensions
    sock.receiveClient({ type: 'resize', cols: 500, rows: 4 });
    assert.deepEqual(spawned[0].resizes, [{ cols: 240, rows: 8 }]);

    // Client disconnect cleans up PTY and logs close
    sock.close(1000, 'Done');
    assert.equal(spawned[0].killed, true);
    assert.equal(svc.getActiveSessionCount(), 0);

    assert.ok(
      logs.some(
        (l) => l.source === 'parent-terminal' && l.level === 'info' && /Opened parent terminal/i.test(l.message)
      )
    );
    assert.ok(
      logs.some(
        (l) => l.source === 'parent-terminal' && l.level === 'info' && /Closed parent terminal/i.test(l.message)
      )
    );
  } finally {
    svc.dispose();
  }
});

test('ParentTerminalService switch_mode tears down old PTY, spawns requested mode, emits ready, and audits admin escalation', () => {
  const spawned: MockPtyProcess[] = [];
  const logs: AuditLogEntry[] = [];
  const svc = new ParentTerminalService({
    idleTimeoutMs: 600_000,
    spawnPty: (req) => {
      const pty = new MockPtyProcess(req);
      spawned.push(pty);
      return pty;
    },
    recordLog: (source, level, message) => logs.push({ source, level, message }),
  });

  const sock = new MockTerminalSocket();
  try {
    const { sessionId } = svc.attachSession(sock, { mode: 'gbot', cols: 100, rows: 30 });
    assert.equal(spawned.length, 1);
    assert.equal(spawned[0].request.mode, 'gbot');

    // Resize before switching so we verify new PTY inherits updated dims
    sock.receiveClient({ type: 'resize', cols: 132, rows: 40 });

    // Switch gbot -> admin
    sock.receiveClient({ type: 'switch_mode', mode: 'admin' satisfies ParentTerminalMode });
    assert.equal(spawned[0].killed, true);
    assert.equal(spawned.length, 2);
    assert.equal(spawned[1].request.mode, 'admin');
    assert.equal(spawned[1].request.cols, 132);
    assert.equal(spawned[1].request.rows, 40);
    assert.equal(sock.readyState, 1, 'Socket must remain open across mode switch');

    // Old PTY firing late exit must NOT close socket
    spawned[0].emitExit(0);
    assert.equal(sock.readyState, 1);

    const readyMsgs = sock.sent.filter((m) => m.type === 'ready');
    assert.equal(readyMsgs.length, 2);
    assert.deepEqual(readyMsgs[1], {
      type: 'ready',
      sessionId,
      mode: 'admin',
      idleTimeoutSec: 600,
      backend: 'python-pty',
    });

    // Subsequent input goes exclusively to new admin PTY
    sock.receiveClient({ type: 'input', data: 'whoami\r' });
    assert.deepEqual(spawned[0].writes, []);
    assert.deepEqual(spawned[1].writes, ['whoami\r']);

    // Admin escalation is logged as warn
    assert.ok(
      logs.some(
        (l) =>
          l.source === 'parent-terminal' &&
          l.level === 'warn' &&
          /switched terminal mode gbot -> admin/i.test(l.message)
      )
    );
  } finally {
    svc.dispose();
  }
});

test('ParentTerminalService enforces inactivity timeout, emits heartbeats, and resets timer on input', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });

  const spawned: MockPtyProcess[] = [];
  const logs: AuditLogEntry[] = [];
  const svc = new ParentTerminalService({
    idleTimeoutMs: 60_000,
    heartbeatIntervalMs: 10_000,
    spawnPty: (req) => {
      const pty = new MockPtyProcess(req);
      spawned.push(pty);
      return pty;
    },
    recordLog: (source, level, message) => logs.push({ source, level, message }),
  });

  const sock = new MockTerminalSocket();
  try {
    svc.attachSession(sock, { mode: 'gbot' });

    // 10s heartbeat cadence while >30s remain
    t.mock.timers.tick(10_000);
    t.mock.timers.tick(10_000);
    t.mock.timers.tick(10_000);
    // Switches to 1s heartbeat cadence once <=30s remain
    t.mock.timers.tick(1_000);
    t.mock.timers.tick(1_000);

    assert.equal(sock.readyState, 1);
    assert.equal(spawned[0].killed, false);

    const heartbeatsBeforeInput = sock.sent
      .filter((m) => m.type === 'heartbeat')
      .map((m) => m.remainingSec);
    assert.deepEqual(heartbeatsBeforeInput, [50, 40, 30, 29, 28]);

    // User types input at t=32s -> resets 60s inactivity timer (new deadline t=92s)
    sock.receiveClient({ type: 'input', data: 'ls\r' });

    // Advance 30s (to t=62s, past original t=60s deadline) -> MUST still be open!
    t.mock.timers.tick(30_000);
    assert.equal(sock.readyState, 1);
    assert.equal(spawned[0].killed, false);

    // Advance remaining 30s of inactivity (to t=92s) -> auto-close fires!
    t.mock.timers.tick(30_000);
    assert.equal(spawned[0].killed, true);
    assert.equal(svc.getActiveSessionCount(), 0);
    assert.equal(sock.readyState, 3);
    assert.deepEqual(sock.closeCalls, [{ code: 4408, reason: 'Inactivity timeout' }]);

    const timeoutMsg = sock.sent.find((m) => m.type === 'timeout');
    assert.deepEqual(timeoutMsg, {
      type: 'timeout',
      message: 'Terminal closed after 10 minutes of inactivity.',
    });

    assert.ok(
      logs.some(
        (l) => l.source === 'parent-terminal' && l.level === 'info' && /timed out/i.test(l.message)
      )
    );
  } finally {
    svc.dispose();
    t.mock.timers.reset();
  }
});

test('ParentTerminalService enforces maxConcurrentSessions and dispose() closes all sessions cleanly', () => {
  const spawned: MockPtyProcess[] = [];
  const svc = new ParentTerminalService({
    maxConcurrentSessions: 2,
    spawnPty: (req) => {
      const pty = new MockPtyProcess(req);
      spawned.push(pty);
      return pty;
    },
  });

  const sock1 = new MockTerminalSocket();
  const sock2 = new MockTerminalSocket();
  const sock3 = new MockTerminalSocket();

  try {
    svc.attachSession(sock1, { mode: 'gbot' });
    svc.attachSession(sock2, { mode: 'admin' });
    assert.equal(svc.getActiveSessionCount(), 2);

    // 3rd concurrent connection is cleanly rejected with 4429
    svc.attachSession(sock3, { mode: 'gbot' });
    assert.equal(svc.getActiveSessionCount(), 2);
    assert.equal(spawned.length, 2);
    assert.equal(sock3.readyState, 3);
    assert.equal(sock3.closeCalls[0]?.code, 4429);

    // dispose() tears down every remaining session and PTY
    svc.dispose();
    assert.equal(svc.getActiveSessionCount(), 0);
    assert.equal(spawned[0].killed, true);
    assert.equal(spawned[1].killed, true);
    assert.equal(sock1.readyState, 3);
    assert.equal(sock2.readyState, 3);
    assert.equal(sock1.closeCalls[0]?.code, 1001);
    assert.equal(sock2.closeCalls[0]?.code, 1001);
  } finally {
    svc.dispose();
  }
});
