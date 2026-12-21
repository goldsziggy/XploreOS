import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import { existsSync, unlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ParentTerminalMode } from '@xploreos/shared';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DEFAULT_TERMINAL_IDLE_TIMEOUT_MS = 10 * 60_000;
export const DEFAULT_TERMINAL_HEARTBEAT_INTERVAL_MS = 10_000;
export const DEFAULT_MAX_CONCURRENT_SESSIONS = 4;
export const PARENT_TERMINAL_WS_PATH = '/ws/admin/terminal';

const MIN_COLS = 20;
const MAX_COLS = 240;
const DEFAULT_COLS = 96;
const MIN_ROWS = 8;
const MAX_ROWS = 80;
const DEFAULT_ROWS = 26;
const MAX_CLIENT_INPUT_BYTES = 64 * 1024;
const FAST_HEARTBEAT_THRESHOLD_SEC = 30;

export type TerminalPtyBackend = 'node-pty' | 'python-pty' | 'pipe';

export interface TerminalSocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  on(event: string, listener: (...args: any[]) => void): unknown;
}

export interface TerminalPtyProcess {
  backend: TerminalPtyBackend;
  write(data: string): void;
  resize(cols: number, rows: number): void;
  kill(): void;
  onData(cb: (data: string) => void): void;
  onExit(cb: (exitCode: number | null) => void): void;
}

export interface TerminalSpawnRequest {
  mode: ParentTerminalMode;
  cols: number;
  rows: number;
  envScriptPath?: string;
  runnersDir?: string;
}

export type TerminalPtySpawner = (
  req: TerminalSpawnRequest
) => Promise<TerminalPtyProcess> | TerminalPtyProcess;

export interface ParentTerminalServiceOptions {
  idleTimeoutMs?: number;
  heartbeatIntervalMs?: number;
  maxConcurrentSessions?: number;
  runnersDir?: string;
  envScriptPath?: string;
  platform?: NodeJS.Platform;
  spawnPty?: TerminalPtySpawner;
  recordLog?: (source: string, level: 'info' | 'warn' | 'error', message: string) => void;
}

export interface AttachTerminalSessionOptions {
  mode?: ParentTerminalMode | string | null;
  cols?: unknown;
  rows?: unknown;
  remoteAddress?: string;
}

interface NodePtyInstanceLike {
  pid?: number;
  write(data: string): void;
  resize(cols: number, rows: number): void;
  kill(signal?: string): void;
  onData(cb: (data: string) => void): unknown;
  onExit(cb: (ev: { exitCode: number; signal?: number }) => void): unknown;
}

interface NodePtyModuleLike {
  spawn?: (
    file: string,
    args: string[] | string,
    options: Record<string, unknown>
  ) => NodePtyInstanceLike;
}

interface ActiveTerminalSession {
  id: string;
  socket: TerminalSocketLike;
  mode: ParentTerminalMode;
  cols: number;
  rows: number;
  remoteAddress?: string;
  pty: TerminalPtyProcess | null;
  spawnGen: number;
  closed: boolean;
  deadlineMs: number;
  idleTimer: ReturnType<typeof setTimeout> | null;
  heartbeatTimer: ReturnType<typeof setTimeout> | null;
  pendingInputs: string[];
  pendingResize: { cols: number; rows: number } | null;
}

export function normalizeTerminalMode(raw?: string | null): ParentTerminalMode {
  const normalized = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return normalized === 'admin' ? 'admin' : 'gbot';
}

export function sanitizeTerminalDims(
  cols?: unknown,
  rows?: unknown
): { cols: number; rows: number } {
  const clamp = (val: unknown, min: number, max: number, fallback: number): number => {
    if (val === null || val === undefined || val === '') return fallback;
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.round(n)));
  };
  return {
    cols: clamp(cols, MIN_COLS, MAX_COLS, DEFAULT_COLS),
    rows: clamp(rows, MIN_ROWS, MAX_ROWS, DEFAULT_ROWS),
  };
}

function isPromiseLike<T>(value: T | Promise<T>): value is Promise<T> {
  return (
    value !== null &&
    typeof value === 'object' &&
    typeof (value as Promise<T>).then === 'function'
  );
}

function decodeWsMessage(raw: unknown): string {
  if (typeof raw === 'string') return raw;
  if (Buffer.isBuffer(raw)) return raw.toString('utf8');
  if (Array.isArray(raw)) {
    return Buffer.concat(
      raw.map((part) => (Buffer.isBuffer(part) ? part : Buffer.from(part as Uint8Array)))
    ).toString('utf8');
  }
  if (raw instanceof ArrayBuffer) return Buffer.from(raw).toString('utf8');
  if (ArrayBuffer.isView(raw)) {
    return Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength).toString('utf8');
  }
  return '';
}

function sendJson(socket: TerminalSocketLike, payload: Record<string, unknown>): boolean {
  if (socket.readyState !== 1) return false;
  try {
    socket.send(JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

function safeKillPty(pty: TerminalPtyProcess | null): void {
  if (!pty) return;
  try {
    pty.kill();
  } catch {
    // Ignore teardown errors on already-exited PTY
  }
}

function resolvePtyBridgePath(runnersDir?: string): string | null {
  const candidates: Array<string | null> = [
    runnersDir ? path.join(runnersDir, 'xploreos-pty-bridge.py') : null,
    process.env.XPLOREOS_RUNNERS_DIR
      ? path.join(process.env.XPLOREOS_RUNNERS_DIR.trim(), 'xploreos-pty-bridge.py')
      : null,
    '/usr/libexec/xploreos/xploreos-pty-bridge.py',
    '/usr/local/libexec/xploreos/xploreos-pty-bridge.py',
    path.resolve(__dirname, '../../../../os/runners/xploreos-pty-bridge.py'),
  ];
  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function resolveEnvScriptPath(explicitPath?: string): string | undefined {
  const candidates: Array<string | undefined> = [
    explicitPath?.trim() || undefined,
    process.env.XPLOREOS_GROKBOT_ENV_SCRIPT?.trim() || undefined,
    '/etc/xploreos/grokbot-env.sh',
    '/usr/libexec/xploreos/grokbot-env.sh',
  ];
  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

function buildTerminalChildEnv(mode: ParentTerminalMode, platform: NodeJS.Platform): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    TERM: 'xterm-256color',
    COLORTERM: 'truecolor',
    XPLOREOS_TERMINAL_MODE: mode,
  };
  if (
    platform === 'linux' &&
    !env.XDG_CONFIG_HOME &&
    existsSync('/var/lib/xploreos/grokbot-profile')
  ) {
    env.XDG_CONFIG_HOME = '/var/lib/xploreos/grokbot-profile';
  }
  return env;
}

function createTempLinuxRcFile(mode: ParentTerminalMode, envScriptPath?: string): string {
  const rcPath = path.join(
    os.tmpdir(),
    `xploreos-nodepty-${process.pid}-${crypto.randomBytes(6).toString('hex')}.rc`
  );
  const lines: string[] = [
    'export TERM="xterm-256color"',
    'export COLORTERM="truecolor"',
    'if [ -d "/usr/lib/xploreos-agent/node_modules/.bin" ]; then',
    '  export PATH="/usr/lib/xploreos-agent/node_modules/.bin:${PATH}"',
    'fi',
  ];
  if (envScriptPath) {
    const escaped = envScriptPath.replace(/'/g, "'\\''");
    lines.push(`if [ -r '${escaped}' ]; then . '${escaped}'; fi`);
  }
  lines.push(
    'test-compass() { gbot doctor --json && gbot bots list --json; }',
    'test-sparky() { test-compass; }',
    'restart-grokbot() { systemctl restart xploreos-grokbot-app && systemctl is-active xploreos-grokbot-app; }',
    'grokbot-logs() { journalctl -u xploreos-grokbot-app --no-pager -n "${1:-25}"; }'
  );
  if (mode === 'admin') {
    lines.push(
      'export PS1="\\[\\e[1;33m\\]xploreos-admin\\[\\e[0m\\]# "',
      "printf '\\033[1;33mXploreOS Full Admin Shell\\033[0m · root session · Auto-closes after 10m idle\\n'"
    );
  } else {
    lines.push(
      'export PS1="\\[\\e[1;36m\\]xploreos-gbot\\[\\e[0m\\]\\$ "',
      "printf '\\033[1;36mXploreOS Parent CLI\\033[0m · gbot env loaded · Type '\\''\\033[1;32mgbot doctor\\033[0m'\\'' or tap a Quick Run button above\\n'"
    );
  }
  writeFileSync(rcPath, `${lines.join('\n')}\n`, { mode: 0o600, encoding: 'utf8' });
  return rcPath;
}

async function trySpawnNodePty(
  req: TerminalSpawnRequest,
  platform: NodeJS.Platform
): Promise<TerminalPtyProcess | null> {
  let mod: NodePtyModuleLike | null = null;
  try {
    const moduleName = 'node-pty';
    mod = (await import(moduleName)) as NodePtyModuleLike;
  } catch {
    return null;
  }
  if (!mod || typeof mod.spawn !== 'function') {
    return null;
  }

  let tempRcFile: string | null = null;
  const cleanupRc = () => {
    if (!tempRcFile) return;
    const toRemove = tempRcFile;
    tempRcFile = null;
    try {
      unlinkSync(toRemove);
    } catch {
      // Ignore cleanup errors
    }
  };

  try {
    const env = buildTerminalChildEnv(req.mode, platform);
    let shellBin: string;
    let shellArgs: string[];
    if (platform === 'win32') {
      shellBin = process.env.ComSpec || 'cmd.exe';
      shellArgs = [];
    } else {
      shellBin = existsSync('/bin/bash') ? '/bin/bash' : '/usr/bin/bash';
      tempRcFile = createTempLinuxRcFile(req.mode, req.envScriptPath);
      shellArgs = ['--rcfile', tempRcFile, '-i'];
    }

    const ptyProc = mod.spawn(shellBin, shellArgs, {
      name: 'xterm-256color',
      cols: req.cols,
      rows: req.rows,
      cwd: platform === 'win32' ? process.cwd() : '/root',
      env,
    });

    const dataListeners: Array<(data: string) => void> = [];
    const exitListeners: Array<(code: number | null) => void> = [];
    let exited = false;

    const notifyExit = (code: number | null) => {
      if (exited) return;
      exited = true;
      cleanupRc();
      for (const cb of exitListeners) cb(code);
    };

    ptyProc.onData((data) => {
      for (const cb of dataListeners) cb(data);
    });
    ptyProc.onExit((ev) => {
      notifyExit(typeof ev?.exitCode === 'number' ? ev.exitCode : 0);
    });

    return {
      backend: 'node-pty',
      write(data: string) {
        if (!exited) ptyProc.write(data);
      },
      resize(cols: number, rows: number) {
        if (!exited) {
          const safe = sanitizeTerminalDims(cols, rows);
          ptyProc.resize(safe.cols, safe.rows);
        }
      },
      kill() {
        if (exited) {
          cleanupRc();
          return;
        }
        if (platform !== 'win32' && typeof ptyProc.pid === 'number' && ptyProc.pid > 0) {
          try {
            process.kill(-ptyProc.pid, 'SIGTERM');
          } catch {
            // Fall through to ptyProc.kill()
          }
        }
        try {
          ptyProc.kill();
        } catch {
          // Ignore kill errors
        }
        cleanupRc();
      },
      onData(cb) {
        dataListeners.push(cb);
      },
      onExit(cb) {
        exitListeners.push(cb);
      },
    };
  } catch {
    cleanupRc();
    return null;
  }
}

function spawnPythonPtyBridge(
  bridgePath: string,
  req: TerminalSpawnRequest,
  platform: NodeJS.Platform
): TerminalPtyProcess {
  const args = [
    bridgePath,
    '--mode',
    req.mode,
    '--cols',
    String(req.cols),
    '--rows',
    String(req.rows),
  ];
  if (req.envScriptPath) {
    args.push('--env-script', req.envScriptPath);
  }

  const child: ChildProcess = spawn('python3', args, {
    env: buildTerminalChildEnv(req.mode, platform),
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });

  const dataListeners: Array<(data: string) => void> = [];
  const exitListeners: Array<(code: number | null) => void> = [];
  let exited = false;
  let stdoutBuf = '';
  let killEscalationTimer: ReturnType<typeof setTimeout> | null = null;

  const emitData = (chunk: string) => {
    if (!chunk || exited) return;
    for (const cb of dataListeners) cb(chunk);
  };

  const emitExit = (code: number | null) => {
    if (exited) return;
    exited = true;
    if (killEscalationTimer) {
      clearTimeout(killEscalationTimer);
      killEscalationTimer = null;
    }
    for (const cb of exitListeners) cb(code);
  };

  const sendControl = (payload: Record<string, unknown>) => {
    if (exited || !child.stdin || child.stdin.destroyed || !child.stdin.writable) return;
    try {
      child.stdin.write(`${JSON.stringify(payload)}\n`);
    } catch {
      // Ignore broken pipe during teardown
    }
  };

  child.stdout?.on('data', (chunk: Buffer) => {
    stdoutBuf += chunk.toString('utf8');
    let nl = stdoutBuf.indexOf('\n');
    while (nl >= 0) {
      const line = stdoutBuf.slice(0, nl).trim();
      stdoutBuf = stdoutBuf.slice(nl + 1);
      if (line) {
        try {
          const parsed = JSON.parse(line) as {
            type?: string;
            data?: unknown;
            code?: unknown;
          };
          if (parsed.type === 'output' && typeof parsed.data === 'string') {
            emitData(parsed.data);
          } else if (parsed.type === 'exit') {
            const code = typeof parsed.code === 'number' ? parsed.code : 0;
            emitExit(code);
          }
        } catch {
          emitData(`${line}\r\n`);
        }
      }
      nl = stdoutBuf.indexOf('\n');
    }
  });

  child.stderr?.on('data', (chunk: Buffer) => {
    const text = chunk.toString('utf8');
    if (text) {
      emitData(text.replace(/\r?\n/g, '\r\n'));
    }
  });

  child.on('error', (err) => {
    emitData(`\r\n\x1b[1;31m[PTY bridge error: ${err.message}]\x1b[0m\r\n`);
    emitExit(1);
  });

  child.on('close', (code) => {
    emitExit(code ?? 0);
  });

  return {
    backend: 'python-pty',
    write(data: string) {
      sendControl({ type: 'input', data });
    },
    resize(cols: number, rows: number) {
      const safe = sanitizeTerminalDims(cols, rows);
      sendControl({ type: 'resize', cols: safe.cols, rows: safe.rows });
    },
    kill() {
      if (exited) return;
      sendControl({ type: 'close' });
      try {
        child.stdin?.end();
      } catch {
        // Ignore
      }
      try {
        if (child.exitCode === null && !child.killed) {
          child.kill('SIGTERM');
        }
      } catch {
        // Ignore
      }
      if (!killEscalationTimer) {
        killEscalationTimer = setTimeout(() => {
          killEscalationTimer = null;
          if (!exited && child.exitCode === null) {
            try {
              child.kill('SIGKILL');
            } catch {
              // Ignore
            }
          }
        }, 1_500);
        killEscalationTimer.unref?.();
      }
    },
    onData(cb) {
      dataListeners.push(cb);
    },
    onExit(cb) {
      exitListeners.push(cb);
    },
  };
}

function spawnPipeFallbackShell(
  req: TerminalSpawnRequest,
  platform: NodeJS.Platform
): TerminalPtyProcess {
  const isWin = platform === 'win32';
  const shellBin = isWin ? process.env.ComSpec || 'cmd.exe' : '/bin/sh';
  const shellArgs = isWin ? ['/Q'] : [];
  const child = spawn(shellBin, shellArgs, {
    env: buildTerminalChildEnv(req.mode, platform),
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });

  const dataListeners: Array<(data: string) => void> = [];
  const exitListeners: Array<(code: number | null) => void> = [];
  let exited = false;
  let bannerSent = false;
  let lineBuffer = '';

  const promptPrefix =
    req.mode === 'admin'
      ? '\x1b[1;33mxploreos-admin\x1b[0m# '
      : '\x1b[1;36mxploreos-gbot\x1b[0m$ ';
  const banner =
    req.mode === 'admin'
      ? `\x1b[1;33mXploreOS Full Admin Shell\x1b[0m · local pipe shell · Auto-closes after 10m idle\r\n${promptPrefix}`
      : `\x1b[1;36mXploreOS Parent CLI\x1b[0m · dev pipe mode · Type '\x1b[1;32mgbot doctor\x1b[0m' or tap a Quick Run button above\r\n${promptPrefix}`;

  const emitData = (text: string) => {
    if (!text || exited) return;
    for (const cb of dataListeners) cb(text);
  };

  const emitExit = (code: number | null) => {
    if (exited) return;
    exited = true;
    for (const cb of exitListeners) cb(code);
  };

  const normalizeOut = (buf: Buffer): string => buf.toString('utf8').replace(/\r?\n/g, '\r\n');

  child.stdout?.on('data', (chunk: Buffer) => {
    emitData(normalizeOut(chunk));
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    emitData(normalizeOut(chunk));
  });
  child.on('error', (err) => {
    emitData(`\r\n\x1b[1;31m[Shell error: ${err.message}]\x1b[0m\r\n`);
    emitExit(1);
  });
  child.on('close', (code) => {
    emitExit(code ?? 0);
  });

  return {
    backend: 'pipe',
    write(data: string) {
      if (exited) return;
      for (let i = 0; i < data.length; i += 1) {
        const ch = data[i];
        if (ch === '\x03') {
          lineBuffer = '';
          emitData(`^C\r\n${promptPrefix}`);
          continue;
        }
        if (ch === '\x0c') {
          emitData(`\x1b[2J\x1b[H${promptPrefix}${lineBuffer}`);
          continue;
        }
        if (ch === '\x7f' || ch === '\b') {
          if (lineBuffer.length > 0) {
            lineBuffer = lineBuffer.slice(0, -1);
            emitData('\b \b');
          }
          continue;
        }
        if (ch === '\r' || ch === '\n') {
          const toRun = lineBuffer;
          lineBuffer = '';
          emitData('\r\n');
          if (toRun.trim() === 'exit') {
            try {
              child.stdin?.write(isWin ? 'exit\r\n' : 'exit\n');
            } catch {
              // Ignore
            }
            continue;
          }
          if (toRun.length > 0) {
            try {
              child.stdin?.write(`${toRun}${isWin ? '\r\n' : '\n'}`);
            } catch {
              // Ignore
            }
          } else {
            emitData(promptPrefix);
          }
          continue;
        }
        if (ch === '\x1b') {
          // Skip ANSI escape sequences (arrows, etc.) in pipe fallback
          while (i + 1 < data.length && !/[A-Za-z~]/.test(data[i + 1])) {
            i += 1;
          }
          if (i + 1 < data.length) i += 1;
          continue;
        }
        if (ch >= ' ' || ch === '\t') {
          lineBuffer += ch;
          emitData(ch);
        }
      }
    },
    resize() {
      // Pipe fallback has no kernel TIOCSWINSZ ioctl
    },
    kill() {
      if (exited) return;
      try {
        child.stdin?.end();
      } catch {
        // Ignore
      }
      try {
        if (child.exitCode === null && !child.killed) {
          child.kill(isWin ? undefined : 'SIGTERM');
        }
      } catch {
        // Ignore
      }
    },
    onData(cb) {
      dataListeners.push(cb);
      if (!bannerSent) {
        bannerSent = true;
        cb(banner);
      }
    },
    onExit(cb) {
      exitListeners.push(cb);
    },
  };
}

export class ParentTerminalService {
  private readonly idleTimeoutMs: number;
  private readonly heartbeatIntervalMs: number;
  private readonly maxConcurrentSessions: number;
  private readonly runnersDir?: string;
  private readonly envScriptPath?: string;
  private readonly platform: NodeJS.Platform;
  private readonly spawnPty: TerminalPtySpawner;
  private readonly recordLog?: (
    source: string,
    level: 'info' | 'warn' | 'error',
    message: string
  ) => void;
  private readonly sessions = new Map<string, ActiveTerminalSession>();

  constructor(options: ParentTerminalServiceOptions = {}) {
    this.idleTimeoutMs = Math.max(
      1_000,
      Math.round(options.idleTimeoutMs ?? DEFAULT_TERMINAL_IDLE_TIMEOUT_MS)
    );
    this.heartbeatIntervalMs = Math.max(
      250,
      Math.round(options.heartbeatIntervalMs ?? DEFAULT_TERMINAL_HEARTBEAT_INTERVAL_MS)
    );
    this.maxConcurrentSessions = Math.max(
      1,
      Math.round(options.maxConcurrentSessions ?? DEFAULT_MAX_CONCURRENT_SESSIONS)
    );
    this.runnersDir = options.runnersDir;
    this.envScriptPath = options.envScriptPath;
    this.platform = options.platform ?? process.platform;
    this.recordLog = options.recordLog;
    this.spawnPty = options.spawnPty ?? ((req) => this.defaultSpawnPty(req));
  }

  getActiveSessionCount(): number {
    return this.sessions.size;
  }

  private async defaultSpawnPty(req: TerminalSpawnRequest): Promise<TerminalPtyProcess> {
    const envScript = resolveEnvScriptPath(req.envScriptPath ?? this.envScriptPath);
    const enrichedReq: TerminalSpawnRequest = {
      ...req,
      envScriptPath: envScript,
      runnersDir: req.runnersDir ?? this.runnersDir,
    };

    const nodePty = await trySpawnNodePty(enrichedReq, this.platform);
    if (nodePty) return nodePty;

    if (this.platform === 'linux') {
      const bridgePath = resolvePtyBridgePath(enrichedReq.runnersDir);
      if (bridgePath) {
        return spawnPythonPtyBridge(bridgePath, enrichedReq, this.platform);
      }
    }

    return spawnPipeFallbackShell(enrichedReq, this.platform);
  }

  attachSession(
    socket: TerminalSocketLike,
    opts: AttachTerminalSessionOptions = {}
  ): { sessionId: string; close: () => void } {
    const sessionId = `term-${crypto.randomBytes(6).toString('hex')}`;

    if (this.sessions.size >= this.maxConcurrentSessions) {
      this.recordLog?.(
        'parent-terminal',
        'warn',
        `Rejected parent terminal session ${sessionId}: max concurrent sessions (${this.maxConcurrentSessions}) reached`
      );
      sendJson(socket, {
        type: 'error',
        message: 'Too many concurrent terminal sessions. Close another terminal window first.',
      });
      try {
        socket.close(4429, 'Too many concurrent terminal sessions');
      } catch {
        // Ignore close errors
      }
      return { sessionId, close: () => {} };
    }

    const mode = normalizeTerminalMode(opts.mode);
    const dims = sanitizeTerminalDims(opts.cols, opts.rows);
    const session: ActiveTerminalSession = {
      id: sessionId,
      socket,
      mode,
      cols: dims.cols,
      rows: dims.rows,
      remoteAddress: opts.remoteAddress,
      pty: null,
      spawnGen: 0,
      closed: false,
      deadlineMs: Date.now() + this.idleTimeoutMs,
      idleTimer: null,
      heartbeatTimer: null,
      pendingInputs: [],
      pendingResize: null,
    };

    this.sessions.set(sessionId, session);
    this.recordLog?.(
      'parent-terminal',
      'info',
      `Opened parent terminal session ${sessionId} (mode=${mode}${
        opts.remoteAddress ? `, remote=${opts.remoteAddress}` : ''
      })`
    );

    socket.on('message', (raw: unknown) => {
      this.handleClientMessage(session, raw);
    });
    socket.on('close', () => {
      this.closeSession(session, 1000, 'Client disconnected', false);
    });
    socket.on('error', () => {
      this.closeSession(session, 1011, 'Socket error', false);
    });

    this.resetIdleTimers(session);
    this.startPtyForSession(session, mode);

    return {
      sessionId,
      close: () => this.closeSession(session, 1000, 'Session closed', true),
    };
  }

  private startPtyForSession(session: ActiveTerminalSession, targetMode: ParentTerminalMode): void {
    const gen = ++session.spawnGen;
    const prevPty = session.pty;
    session.pty = null;
    safeKillPty(prevPty);

    const bindPty = (pty: TerminalPtyProcess) => {
      if (session.closed || gen !== session.spawnGen) {
        safeKillPty(pty);
        return;
      }

      session.pty = pty;
      session.mode = targetMode;

      pty.onData((data) => {
        if (session.closed || gen !== session.spawnGen) return;
        sendJson(session.socket, { type: 'output', data });
      });

      pty.onExit((code) => {
        if (session.closed || gen !== session.spawnGen) return;
        sendJson(session.socket, {
          type: 'exit',
          code: code ?? 0,
          mode: session.mode,
        });
        this.closeSession(session, 1000, 'Shell exited', true);
      });

      sendJson(session.socket, {
        type: 'ready',
        sessionId: session.id,
        mode: targetMode,
        idleTimeoutSec: Math.max(1, Math.round(this.idleTimeoutMs / 1000)),
        backend: pty.backend,
      });

      if (session.pendingResize) {
        const { cols, rows } = session.pendingResize;
        session.pendingResize = null;
        try {
          pty.resize(cols, rows);
        } catch {
          // Ignore resize error on newly spawned PTY
        }
      }
      if (session.pendingInputs.length > 0) {
        const queued = session.pendingInputs.splice(0, session.pendingInputs.length);
        for (const chunk of queued) {
          try {
            pty.write(chunk);
          } catch {
            // Ignore write error
          }
        }
      }
    };

    const failSpawn = (err: unknown) => {
      if (session.closed || gen !== session.spawnGen) return;
      const msg = err instanceof Error ? err.message : String(err);
      this.recordLog?.(
        'parent-terminal',
        'error',
        `Failed to start PTY for session ${session.id}: ${msg}`
      );
      sendJson(session.socket, {
        type: 'error',
        message: `Failed to start terminal session: ${msg}`,
      });
      this.closeSession(session, 1011, 'PTY spawn failed', true);
    };

    try {
      const result = this.spawnPty({
        mode: targetMode,
        cols: session.cols,
        rows: session.rows,
        envScriptPath: this.envScriptPath,
        runnersDir: this.runnersDir,
      });
      if (isPromiseLike(result)) {
        result.then(bindPty, failSpawn);
      } else {
        bindPty(result);
      }
    } catch (err) {
      failSpawn(err);
    }
  }

  private handleClientMessage(session: ActiveTerminalSession, raw: unknown): void {
    if (session.closed) return;
    const text = decodeWsMessage(raw);
    if (!text) return;

    let msg: Record<string, unknown>;
    try {
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object') return;
      msg = parsed as Record<string, unknown>;
    } catch {
      return;
    }

    const type = msg.type;
    if (type === 'input') {
      if (typeof msg.data !== 'string' || msg.data.length === 0) return;
      const bounded =
        Buffer.byteLength(msg.data, 'utf8') > MAX_CLIENT_INPUT_BYTES
          ? msg.data.slice(0, MAX_CLIENT_INPUT_BYTES)
          : msg.data;
      this.resetIdleTimers(session);
      if (session.pty) {
        try {
          session.pty.write(bounded);
        } catch {
          // Ignore write errors on closing PTY
        }
      } else {
        session.pendingInputs.push(bounded);
      }
      return;
    }

    if (type === 'resize') {
      const dims = sanitizeTerminalDims(msg.cols, msg.rows);
      session.cols = dims.cols;
      session.rows = dims.rows;
      this.resetIdleTimers(session);
      if (session.pty) {
        try {
          session.pty.resize(dims.cols, dims.rows);
        } catch {
          // Ignore resize errors
        }
      } else {
        session.pendingResize = dims;
      }
      return;
    }

    if (type === 'switch_mode') {
      const nextMode = normalizeTerminalMode(typeof msg.mode === 'string' ? msg.mode : undefined);
      const prevMode = session.mode;
      this.resetIdleTimers(session);
      session.pendingInputs.length = 0;
      this.recordLog?.(
        'parent-terminal',
        nextMode === 'admin' ? 'warn' : 'info',
        `Session ${session.id} switched terminal mode ${prevMode} -> ${nextMode}`
      );
      this.startPtyForSession(session, nextMode);
    }
  }

  private clearSessionTimers(session: ActiveTerminalSession): void {
    if (session.idleTimer) {
      clearTimeout(session.idleTimer);
      session.idleTimer = null;
    }
    if (session.heartbeatTimer) {
      clearTimeout(session.heartbeatTimer);
      session.heartbeatTimer = null;
    }
  }

  private resetIdleTimers(session: ActiveTerminalSession): void {
    if (session.closed) return;
    this.clearSessionTimers(session);
    session.deadlineMs = Date.now() + this.idleTimeoutMs;

    session.idleTimer = setTimeout(() => {
      this.handleIdleTimeout(session);
    }, this.idleTimeoutMs);
    session.idleTimer.unref?.();

    this.scheduleNextHeartbeat(session);
  }

  private scheduleNextHeartbeat(session: ActiveTerminalSession): void {
    if (session.closed) return;
    if (session.heartbeatTimer) {
      clearTimeout(session.heartbeatTimer);
      session.heartbeatTimer = null;
    }

    const remainingMs = Math.max(0, session.deadlineMs - Date.now());
    if (remainingMs <= 0) return;

    const remainingSec = Math.ceil(remainingMs / 1000);
    const fastTickMs = Math.min(1_000, this.heartbeatIntervalMs);
    let nextDelayMs: number;
    if (remainingSec <= FAST_HEARTBEAT_THRESHOLD_SEC) {
      nextDelayMs = fastTickMs;
    } else {
      const msUntilFastZone = remainingMs - FAST_HEARTBEAT_THRESHOLD_SEC * 1000;
      nextDelayMs = Math.max(250, Math.min(this.heartbeatIntervalMs, msUntilFastZone));
    }

    if (nextDelayMs >= remainingMs) return;

    session.heartbeatTimer = setTimeout(() => {
      session.heartbeatTimer = null;
      if (session.closed) return;
      const leftMs = Math.max(0, session.deadlineMs - Date.now());
      const leftSec = Math.ceil(leftMs / 1000);
      if (leftSec > 0) {
        sendJson(session.socket, {
          type: 'heartbeat',
          remainingSec: leftSec,
        });
        this.scheduleNextHeartbeat(session);
      }
    }, nextDelayMs);
    session.heartbeatTimer.unref?.();
  }

  private handleIdleTimeout(session: ActiveTerminalSession): void {
    if (session.closed) return;
    const message = 'Terminal closed after 10 minutes of inactivity.';
    this.recordLog?.(
      'parent-terminal',
      'info',
      `Session ${session.id} timed out after ${Math.round(this.idleTimeoutMs / 1000)}s of inactivity`
    );
    sendJson(session.socket, { type: 'timeout', message });
    this.closeSession(session, 4408, 'Inactivity timeout', true);
  }

  private closeSession(
    session: ActiveTerminalSession,
    wsCode: number,
    wsReason: string,
    closeSocket: boolean
  ): void {
    if (session.closed) return;
    session.closed = true;
    session.spawnGen += 1;
    this.clearSessionTimers(session);
    this.sessions.delete(session.id);

    const pty = session.pty;
    session.pty = null;
    safeKillPty(pty);

    this.recordLog?.(
      'parent-terminal',
      'info',
      `Closed parent terminal session ${session.id} (mode=${session.mode}, reason=${wsReason})`
    );

    if (closeSocket && (session.socket.readyState === 0 || session.socket.readyState === 1)) {
      try {
        session.socket.close(wsCode, wsReason);
      } catch {
        // Ignore close errors
      }
    }
  }

  dispose(): void {
    const active = Array.from(this.sessions.values());
    for (const session of active) {
      this.closeSession(session, 1001, 'Server shutting down', true);
    }
  }
}
