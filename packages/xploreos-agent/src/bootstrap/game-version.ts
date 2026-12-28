import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { GlyphkinReleaseMeta } from '@xploreos/shared';

export interface GameDirStamp {
  version: string;
  syncedAtMs: number;
  hasReleaseMeta: boolean;
}

/**
 * Parse dotted numeric version tuples (e.g. "v3.1.0", "3.0.2-beta") and compare them.
 * Returns >0 if a > b, <0 if a < b, 0 if equal.
 */
export function compareSemver(a: string | null | undefined, b: string | null | undefined): number {
  const parse = (raw: string | null | undefined): number[] => {
    if (!raw) return [0, 0, 0];
    const clean = raw.trim().replace(/^v/i, '').split(/[-+]/)[0] ?? '';
    const parts = clean.split('.').map((p) => {
      const n = Number.parseInt(p, 10);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    });
    while (parts.length < 3) parts.push(0);
    return parts.slice(0, 4);
  };
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export async function readGameDirStamp(dir: string): Promise<GameDirStamp | null> {
  const idxPath = path.join(dir, 'index.html');
  if (!existsSync(idxPath)) return null;

  let version = '0.0.0';
  let syncedAtMs = 0;
  let hasReleaseMeta = false;

  try {
    const rawManifest = await fs.readFile(path.join(dir, 'manifest.json'), 'utf8');
    const parsed = JSON.parse(rawManifest) as { version?: unknown };
    if (typeof parsed.version === 'string' && parsed.version.trim()) {
      version = parsed.version.trim();
    }
  } catch {
    // Optional manifest.json
  }

  try {
    const rawRelease = await fs.readFile(path.join(dir, 'xplore-release.json'), 'utf8');
    const rel = JSON.parse(rawRelease) as { version?: unknown; tag?: unknown; syncedAt?: unknown };
    hasReleaseMeta = true;
    if (typeof rel.version === 'string' && rel.version.trim()) {
      version = rel.version.trim();
    } else if (typeof rel.tag === 'string' && rel.tag.trim()) {
      version = rel.tag.trim().replace(/^v/i, '');
    }
    if (typeof rel.syncedAt === 'string') {
      const parsedTs = Date.parse(rel.syncedAt);
      if (Number.isFinite(parsedTs)) syncedAtMs = parsedTs;
    }
  } catch {
    // No xplore-release.json (e.g., older manual sideload)
  }

  if (!syncedAtMs) {
    const st = await fs.stat(idxPath).catch(() => null);
    syncedAtMs = st ? st.mtimeMs : 0;
  }

  return { version, syncedAtMs, hasReleaseMeta };
}

/**
 * Decides whether a runtime override directory (`appsRoot/<slug>`) should take precedence
 * over a bundled starter-game directory (`starterGamesDir/<slug>`).
 *
 * Prevents an older stale sideloaded copy in `/var/lib/xploreos/apps/<slug>` from masking
 * a newer OS-bundled release, while preserving newer runtime pulls ("Get Latest").
 */
export async function isRuntimeOverridePreferred(appsDir: string, starterDir: string): Promise<boolean> {
  const [appsStamp, starterStamp] = await Promise.all([
    readGameDirStamp(appsDir),
    readGameDirStamp(starterDir),
  ]);
  if (!appsStamp) return false;
  if (!starterStamp) return true;

  const semverCmp = compareSemver(appsStamp.version, starterStamp.version);
  if (semverCmp !== 0) return semverCmp > 0;

  // Same semver (or both unversioned): prefer structured release metadata over legacy manual sideload
  if (appsStamp.hasReleaseMeta !== starterStamp.hasReleaseMeta) {
    return appsStamp.hasReleaseMeta;
  }

  return appsStamp.syncedAtMs >= starterStamp.syncedAtMs;
}

export async function readGameReleaseMeta(
  dir: string,
  slug: 'glyphkin',
  fallbackSource: string,
  repoUrl: string,
  defaultVersion = '3.0.0'
): Promise<GlyphkinReleaseMeta | null> {
  const idxPath = path.join(dir, 'index.html');
  if (!existsSync(idxPath)) return null;

  let version = defaultVersion;
  try {
    const rawManifest = await fs.readFile(path.join(dir, 'manifest.json'), 'utf8');
    const parsed = JSON.parse(rawManifest) as { version?: unknown };
    if (typeof parsed.version === 'string' && parsed.version.trim()) {
      version = parsed.version.trim();
    }
  } catch {
    // Optional manifest.json
  }

  try {
    const rawRelease = await fs.readFile(path.join(dir, 'xplore-release.json'), 'utf8');
    const rel = JSON.parse(rawRelease) as Partial<GlyphkinReleaseMeta>;
    return {
      slug,
      version: typeof rel.version === 'string' && rel.version ? rel.version : version,
      tag: typeof rel.tag === 'string' && rel.tag ? rel.tag : `v${version}`,
      commit: typeof rel.commit === 'string' ? rel.commit : null,
      commitSubject: typeof rel.commitSubject === 'string' ? rel.commitSubject : null,
      releaseName: typeof rel.releaseName === 'string' ? rel.releaseName : null,
      publishedAt: typeof rel.publishedAt === 'string' ? rel.publishedAt : null,
      source: typeof rel.source === 'string' && rel.source ? rel.source : fallbackSource,
      repoUrl: typeof rel.repoUrl === 'string' && rel.repoUrl ? rel.repoUrl : repoUrl,
      syncedAt: typeof rel.syncedAt === 'string' ? rel.syncedAt : null,
      ...(typeof rel.fileCount === 'number' ? { fileCount: rel.fileCount } : {}),
    };
  } catch {
    const st = await fs.stat(idxPath).catch(() => null);
    return {
      slug,
      version,
      tag: `v${version}`,
      commit: null,
      source: fallbackSource,
      repoUrl,
      syncedAt: st ? st.mtime.toISOString() : null,
    };
  }
}

export function readRepoGitHeadInfo(repoDir: string): {
  commit: string | null;
  subject: string | null;
  committedAt: string | null;
  tag: string | null;
} {
  const execOpts = {
    cwd: repoDir,
    encoding: 'utf8' as const,
    stdio: ['ignore', 'pipe', 'ignore'] as ['ignore', 'pipe', 'ignore'],
  };
  try {
    const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], execOpts).trim();
    const subject = execFileSync('git', ['log', '-1', '--format=%s'], execOpts).trim();
    const committedAt = execFileSync('git', ['log', '-1', '--format=%cI'], execOpts).trim();
    let tag: string | null = null;
    try {
      tag = execFileSync('git', ['describe', '--tags', '--exact-match', 'HEAD'], execOpts).trim() || null;
    } catch {
      tag = null;
    }
    return { commit: commit || null, subject: subject || null, committedAt: committedAt || null, tag };
  } catch {
    return { commit: null, subject: null, committedAt: null, tag: null };
  }
}
