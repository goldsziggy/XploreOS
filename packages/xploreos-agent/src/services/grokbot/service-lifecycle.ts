import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { GrokbotSessionStatus } from '@xploreos/shared';
import {
  DEFAULT_GROKBOT_PROFILE_DIR,
  type GrokbotSessionCommandResult,
  type GrokbotSessionExecRunner,
  type SpawnedProcessLike,
} from './types.js';

export function defaultExecRunner(
  cmd: string,
  args: string[],
  options?: { timeoutMs?: number; env?: NodeJS.ProcessEnv }
): Promise<GrokbotSessionCommandResult> {
  const timeoutMs = options?.timeoutMs ?? 8_000;
  return new Promise<GrokbotSessionCommandResult>((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;

    let child;
    try {
      child = spawn(cmd, args, {
        env: options?.env ?? process.env,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
    } catch (err) {
      resolve({
        exitCode: 127,
        stdout: '',
        stderr: err instanceof Error ? err.message : String(err),
        timedOut: false,
      });
      return;
    }

    const timer = setTimeout(() => {
      timedOut = true;
      if (child.exitCode === null && !child.killed) {
        try {
          child.kill('SIGTERM');
        } catch {
          // ignore
        }
      }
    }, timeoutMs);
    timer.unref?.();

    child.stdout?.on('data', (chunk: Buffer) => {
      if (stdout.length < 256 * 1024) stdout += chunk.toString('utf8');
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderr.length < 256 * 1024) stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ exitCode: 127, stdout, stderr: err.message, timedOut });
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ exitCode: code, stdout, stderr, timedOut });
    });
  });
}

export function defaultProcessSpawner(
  cmd: string,
  args: string[],
  options: { env?: NodeJS.ProcessEnv; stdio?: 'ignore' | ['ignore', 'pipe', 'pipe']; detached?: boolean }
): SpawnedProcessLike {
  return spawn(cmd, args, {
    env: options.env ?? process.env,
    stdio: options.stdio ?? 'ignore',
    detached: Boolean(options.detached),
    windowsHide: true,
  });
}

export async function ensureProfileDirPermissions(
  profileDir: string,
  platform: NodeJS.Platform
): Promise<void> {
  const grokBotSubDir = path.join(profileDir, 'Grok Bot');
  try {
    await fs.mkdir(profileDir, { recursive: true, mode: 0o700 });
    await fs.mkdir(grokBotSubDir, { recursive: true, mode: 0o700 });
    if (platform !== 'win32') {
      await fs.chmod(profileDir, 0o700).catch(() => {});
      await fs.chmod(grokBotSubDir, 0o700).catch(() => {});
    }
    if (
      platform === 'linux' &&
      typeof process.getuid === 'function' &&
      process.getuid() === 0 &&
      profileDir === DEFAULT_GROKBOT_PROFILE_DIR
    ) {
      const rootConfigDir = '/root/.config';
      const rootLinkPath = path.join(rootConfigDir, 'Grok Bot');
      await fs.mkdir(rootConfigDir, { recursive: true, mode: 0o700 });
      await fs.chmod(rootConfigDir, 0o700).catch(() => {});

      let shouldRelink = true;
      try {
        const lst = await fs.lstat(rootLinkPath);
        if (lst.isSymbolicLink()) {
          const target = await fs.readlink(rootLinkPath);
          if (target === grokBotSubDir) {
            shouldRelink = false;
          } else {
            await fs.unlink(rootLinkPath);
          }
        } else if (lst.isDirectory()) {
          const entries = await fs.readdir(rootLinkPath).catch(() => []);
          for (const name of entries) {
            const src = path.join(rootLinkPath, name);
            const dst = path.join(grokBotSubDir, name);
            if (!existsSync(dst)) {
              await fs.cp(src, dst, { recursive: true }).catch(() => {});
            }
          }
          await fs.rm(rootLinkPath, { recursive: true, force: true });
        } else {
          await fs.unlink(rootLinkPath);
        }
      } catch {
        // Link does not exist yet
      }

      if (shouldRelink) {
        await fs.symlink(grokBotSubDir, rootLinkPath).catch(() => {});
      }
      await fs.chmod(rootConfigDir, 0o700).catch(() => {});
    }
  } catch {
    // Best-effort in unprivileged dev environments
  }
}

export async function querySystemdServiceState(
  execRunner: GrokbotSessionExecRunner,
  serviceName: string
): Promise<GrokbotSessionStatus['serviceState']> {
  const res = await execRunner('systemctl', ['is-active', serviceName], { timeoutMs: 3_000 });
  const state = res.stdout.trim().toLowerCase();
  if (res.exitCode === 0 || state === 'active') return 'running';
  if (state === 'failed') return 'error';
  return 'stopped';
}

export function signalSupervisorWake(runtimeDir: string, platform: NodeJS.Platform): void {
  if (platform !== 'linux') return;
  try {
    const pidFile = path.join(runtimeDir, 'supervisor.pid');
    if (!existsSync(pidFile)) return;
    const pid = Number(readFileSync(pidFile, 'utf8').trim());
    if (Number.isInteger(pid) && pid > 1) {
      process.kill(pid, 'SIGUSR1');
    }
  } catch {
    // Supervisor may not be running yet or already exited
  }
}

export async function writeRuntimeMarker(
  runtimeDir: string,
  filename: string,
  active: boolean,
  platform: NodeJS.Platform
): Promise<void> {
  const markerPath = path.join(runtimeDir, filename);
  try {
    if (active) {
      await fs.mkdir(runtimeDir, { recursive: true, mode: 0o700 });
      await fs.writeFile(markerPath, `${new Date().toISOString()}\n`, { encoding: 'utf8', mode: 0o600 });
    } else {
      await fs.rm(markerPath, { force: true });
    }
  } catch {
    // Best-effort in dev/non-root setups
  }
  signalSupervisorWake(runtimeDir, platform);
}

export async function waitForBackgroundClientStopped(
  runtimeDir: string,
  platform: NodeJS.Platform,
  waitForSocketsMs: number,
  timeoutMs = 1_500
): Promise<void> {
  if (platform !== 'linux' || waitForSocketsMs <= 0) return;
  const pidPath = path.join(runtimeDir, 'client.pid');
  const deadline = Date.now() + Math.min(timeoutMs, waitForSocketsMs);
  while (Date.now() < deadline) {
    if (!existsSync(pidPath)) return;
    await new Promise((r) => setTimeout(r, 100));
  }
}

export function terminateChildProcess(proc: SpawnedProcessLike | null, platform: NodeJS.Platform): void {
  if (!proc) return;
  if (proc.exitCode === null || proc.exitCode === undefined) {
    if (!proc.killed) {
      if (platform !== 'win32' && typeof proc.pid === 'number' && proc.pid > 1) {
        try {
          process.kill(-proc.pid, 'SIGTERM');
          return;
        } catch {
          // Fall through to direct child kill
        }
      }
      try {
        proc.kill('SIGTERM');
      } catch {
        // Already exited
      }
    }
  }
}
