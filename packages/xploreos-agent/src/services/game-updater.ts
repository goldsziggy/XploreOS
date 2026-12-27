import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type {
  AppManifest,
  GamePackageSpec,
  GlyphkinLatestCandidate,
  GlyphkinPullResult,
  GlyphkinReleaseMeta,
  GlyphkinUpdateStatus,
} from '@xploreos/shared';
import type { AgentConfig } from '../bootstrap/config.js';
import type { XploreOsStateBridge } from '../mcp/server.js';
import { extractZipBundleSafe } from './sideloader.js';

export const GLYPHKIN_REPO_URL = 'https://github.com/goldsziggy/glyphkin';
export const GLYPHKIN_RELEASES_API = 'https://api.github.com/repos/goldsziggy/glyphkin/releases/latest';
const MAX_DOWNLOAD_BYTES = 120 * 1024 * 1024;

export interface GlyphkinUpdaterOptions {
  checkRemote?: boolean;
  source?: 'auto' | 'github' | 'local';
  fetchImpl?: typeof fetch;
  localRepoDir?: string;
  skipGitPull?: boolean;
}

function resolveLocalRepoDir(config: AgentConfig, override?: string): string | null {
  const candidates = [
    override,
    process.env.XPLOREOS_GLYPHKIN_REPO_DIR,
    path.resolve(config.starterGamesDir, '../../..', 'glyphkin'),
  ].filter((p): p is string => Boolean(p && p.trim()));

  for (const dir of candidates) {
    const distIdx = path.join(dir, 'dist', 'web', 'index.html');
    if (existsSync(distIdx)) return dir;
  }
  return null;
}

async function readReleaseMetaFromDir(dir: string, fallbackSource: string): Promise<GlyphkinReleaseMeta | null> {
  const idxPath = path.join(dir, 'index.html');
  if (!existsSync(idxPath)) return null;

  let version = '3.0.0';
  try {
    const rawManifest = await fs.readFile(path.join(dir, 'manifest.json'), 'utf8');
    const parsed = JSON.parse(rawManifest) as { version?: unknown };
    if (typeof parsed.version === 'string' && parsed.version.trim()) {
      version = parsed.version.trim();
    }
  } catch {
    // Use default version
  }

  try {
    const rawRelease = await fs.readFile(path.join(dir, 'xplore-release.json'), 'utf8');
    const rel = JSON.parse(rawRelease) as Partial<GlyphkinReleaseMeta>;
    return {
      slug: 'glyphkin',
      version: typeof rel.version === 'string' && rel.version ? rel.version : version,
      tag: typeof rel.tag === 'string' && rel.tag ? rel.tag : `v${version}`,
      commit: typeof rel.commit === 'string' ? rel.commit : null,
      commitSubject: typeof rel.commitSubject === 'string' ? rel.commitSubject : null,
      releaseName: typeof rel.releaseName === 'string' ? rel.releaseName : null,
      publishedAt: typeof rel.publishedAt === 'string' ? rel.publishedAt : null,
      source: typeof rel.source === 'string' && rel.source ? rel.source : fallbackSource,
      repoUrl: typeof rel.repoUrl === 'string' && rel.repoUrl ? rel.repoUrl : GLYPHKIN_REPO_URL,
      syncedAt: typeof rel.syncedAt === 'string' ? rel.syncedAt : null,
      ...(typeof rel.fileCount === 'number' ? { fileCount: rel.fileCount } : {}),
    };
  } catch {
    const st = await fs.stat(idxPath).catch(() => null);
    return {
      slug: 'glyphkin',
      version,
      tag: `v${version}`,
      commit: null,
      source: fallbackSource,
      repoUrl: GLYPHKIN_REPO_URL,
      syncedAt: st ? st.mtime.toISOString() : null,
    };
  }
}

async function readInstalledGlyphkin(config: AgentConfig): Promise<{
  installed: GlyphkinReleaseMeta;
  installedSource: 'runtime-override' | 'bundled' | 'missing';
}> {
  const runtimeMeta = await readReleaseMetaFromDir(path.join(config.appsRoot, 'glyphkin'), 'runtime-override');
  if (runtimeMeta) {
    return { installed: runtimeMeta, installedSource: 'runtime-override' };
  }
  const bundledMeta = await readReleaseMetaFromDir(path.join(config.starterGamesDir, 'glyphkin'), 'bundled');
  if (bundledMeta) {
    return { installed: bundledMeta, installedSource: 'bundled' };
  }
  return {
    installed: {
      slug: 'glyphkin',
      version: '0.0.0',
      tag: 'not-installed',
      commit: null,
      source: 'missing',
      repoUrl: GLYPHKIN_REPO_URL,
      syncedAt: null,
    },
    installedSource: 'missing',
  };
}

function readGitHeadInfo(repoDir: string): {
  commit: string | null;
  subject: string | null;
  committedAt: string | null;
  tag: string | null;
} {
  const execOpts = { cwd: repoDir, encoding: 'utf8' as const, stdio: ['ignore', 'pipe', 'ignore'] as ['ignore', 'pipe', 'ignore'] };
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

async function fetchLatestGitHubRelease(fetchImpl: typeof fetch): Promise<GlyphkinLatestCandidate | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'XploreOS-Agent/0.2',
  };
  type GhReleasePayload = {
    tag_name?: string;
    name?: string;
    published_at?: string;
    assets?: Array<{ name?: string; size?: number; browser_download_url?: string }>;
  };
  const pickCandidate = (data: GhReleasePayload): GlyphkinLatestCandidate | null => {
    const assets = Array.isArray(data.assets) ? data.assets : [];
    const zipAsset =
      assets.find((a) => a.name === 'glyphkin.zip' && a.browser_download_url) ??
      assets.find((a) => typeof a.name === 'string' && a.name.endsWith('.zip') && a.browser_download_url);
    if (!zipAsset?.browser_download_url) return null;
    return {
      tag: String(data.tag_name ?? 'v3.1.0'),
      name: String(data.name ?? data.tag_name ?? 'Glyphkin Latest'),
      publishedAt: typeof data.published_at === 'string' ? data.published_at : null,
      assetName: String(zipAsset.name ?? 'glyphkin.zip'),
      assetSizeBytes: Number(zipAsset.size ?? 0),
      downloadUrl: String(zipAsset.browser_download_url),
      source: 'github-release',
    };
  };
  try {
    const res = await fetchImpl(GLYPHKIN_RELEASES_API, { headers, signal: controller.signal });
    if (!res.ok) return null;
    const latest = pickCandidate((await res.json()) as GhReleasePayload);
    if (latest) return latest;
    // Fallback: if newest tag release has no zip asset attached yet, inspect recent releases
    const listRes = await fetchImpl(
      'https://api.github.com/repos/goldsziggy/glyphkin/releases?per_page=5',
      { headers, signal: controller.signal }
    );
    if (!listRes.ok) return null;
    const releases = (await listRes.json()) as GhReleasePayload[];
    for (const rel of Array.isArray(releases) ? releases : []) {
      const candidate = pickCandidate(rel);
      if (candidate) return candidate;
    }
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function copyDirRecursive(srcDir: string, dstDir: string): Promise<number> {
  await fs.mkdir(dstDir, { recursive: true });
  let count = 0;
  for (const entry of await fs.readdir(srcDir, { withFileTypes: true })) {
    const s = path.join(srcDir, entry.name);
    const d = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      count += await copyDirRecursive(s, d);
    } else if (entry.isFile()) {
      await fs.copyFile(s, d);
      count += 1;
    }
  }
  return count;
}

async function syncFromLocalRepo(
  repoDir: string,
  appsRoot: string,
  skipGitPull: boolean
): Promise<{ fileCount: number; meta: GlyphkinReleaseMeta }> {
  if (!skipGitPull && existsSync(path.join(repoDir, '.git'))) {
    try {
      const dirty = execFileSync('git', ['status', '--porcelain'], { cwd: repoDir, encoding: 'utf8' }).trim();
      if (!dirty) {
        execFileSync('git', ['pull', '--ff-only', 'origin', 'main'], {
          cwd: repoDir,
          stdio: 'ignore',
          timeout: 15_000,
        });
      }
    } catch {
      // Proceed with local built dist/web even if offline
    }
  }

  const distWebDir = path.join(repoDir, 'dist', 'web');
  if (!existsSync(path.join(distWebDir, 'index.html'))) {
    throw new Error(`Glyphkin dist/web/index.html not found in ${repoDir}`);
  }

  const resolvedRoot = path.resolve(appsRoot);
  await fs.mkdir(resolvedRoot, { recursive: true });
  const targetDir = path.join(resolvedRoot, 'glyphkin');
  const stagingDir = path.join(resolvedRoot, `glyphkin.staging-${Date.now()}`);
  await fs.rm(stagingDir, { recursive: true, force: true });

  const fileCount = await copyDirRecursive(distWebDir, stagingDir);
  const gitInfo = readGitHeadInfo(repoDir);
  let version = '3.0.0';
  try {
    const manifest = JSON.parse(await fs.readFile(path.join(stagingDir, 'manifest.json'), 'utf8')) as { version?: string };
    if (manifest.version) version = manifest.version;
  } catch {
    // Keep fallback version
  }

  const tag = gitInfo.tag || `v${version}`;
  const resolvedVersion = tag.replace(/^v/i, '') || version;
  const meta: GlyphkinReleaseMeta = {
    slug: 'glyphkin',
    version: resolvedVersion,
    tag,
    commit: gitInfo.commit,
    commitSubject: gitInfo.subject,
    publishedAt: gitInfo.committedAt,
    source: 'local-repo',
    repoUrl: GLYPHKIN_REPO_URL,
    syncedAt: new Date().toISOString(),
    fileCount,
  };
  await fs.writeFile(path.join(stagingDir, 'xplore-release.json'), `${JSON.stringify(meta, null, 2)}\n`, 'utf8');

  const backupDir = `${targetDir}.prev-${Date.now()}`;
  const hadPrev = existsSync(targetDir);
  if (hadPrev) await fs.rename(targetDir, backupDir);
  try {
    await fs.rename(stagingDir, targetDir);
  } catch (err) {
    if (hadPrev && existsSync(backupDir)) await fs.rename(backupDir, targetDir).catch(() => undefined);
    throw err;
  }
  if (hadPrev) await fs.rm(backupDir, { recursive: true, force: true }).catch(() => undefined);
  return { fileCount, meta };
}

async function syncFromGitHubRelease(
  release: GlyphkinLatestCandidate,
  appsRoot: string,
  fetchImpl: typeof fetch
): Promise<{ fileCount: number; meta: GlyphkinReleaseMeta }> {
  if (release.assetSizeBytes > MAX_DOWNLOAD_BYTES) {
    throw new Error(`Release archive exceeds 120 MB safety limit (${Math.round(release.assetSizeBytes / (1024 * 1024))} MB)`);
  }
  const dlRes = await fetchImpl(release.downloadUrl, {
    headers: { 'User-Agent': 'XploreOS-Agent/0.2' },
  });
  if (!dlRes.ok) {
    throw new Error(`Failed to download ${release.assetName} (HTTP ${dlRes.status})`);
  }
  const zipBuf = Buffer.from(await dlRes.arrayBuffer());
  if (zipBuf.length > MAX_DOWNLOAD_BYTES) {
    throw new Error('Downloaded Glyphkin archive exceeds 120 MB safety limit');
  }

  const extracted = await extractZipBundleSafe(zipBuf, appsRoot, 'glyphkin');
  let version = release.tag.replace(/^v/i, '') || '3.0.0';
  try {
    const manifest = JSON.parse(await fs.readFile(path.join(extracted.appDir, 'manifest.json'), 'utf8')) as {
      version?: string;
    };
    if (manifest.version) version = manifest.version;
  } catch {
    // Keep tag-derived version
  }

  const meta: GlyphkinReleaseMeta = {
    slug: 'glyphkin',
    version,
    tag: release.tag,
    commit: null,
    releaseName: release.name,
    publishedAt: release.publishedAt,
    source: 'github-release',
    repoUrl: GLYPHKIN_REPO_URL,
    syncedAt: new Date().toISOString(),
    fileCount: extracted.extractedFiles.length,
  };
  await fs.writeFile(
    path.join(extracted.appDir, 'xplore-release.json'),
    `${JSON.stringify(meta, null, 2)}\n`,
    'utf8'
  );
  return { fileCount: extracted.extractedFiles.length, meta };
}

export async function getGlyphkinUpdateStatus(
  config: AgentConfig,
  opts: GlyphkinUpdaterOptions = {}
): Promise<GlyphkinUpdateStatus> {
  const { installed, installedSource } = await readInstalledGlyphkin(config);
  const fetchImpl = opts.fetchImpl ?? globalThis.fetch;
  let latest: GlyphkinLatestCandidate | null = null;
  let error: string | undefined;

  if (opts.checkRemote !== false) {
    const localRepo = resolveLocalRepoDir(config, opts.localRepoDir);
    try {
      const gh = await fetchLatestGitHubRelease(fetchImpl);
      if (gh) latest = gh;
    } catch (err) {
      error = err instanceof Error ? err.message : 'Unable to reach GitHub releases';
    }
    if (localRepo) {
      const gitInfo = readGitHeadInfo(localRepo);
      const localTs = gitInfo.committedAt ? Date.parse(gitInfo.committedAt) : 0;
      const ghTs = latest?.publishedAt ? Date.parse(latest.publishedAt) : 0;
      if (!latest || (localTs > ghTs && gitInfo.commit)) {
        latest = {
          tag: installed.tag || 'v3.0.0',
          name: gitInfo.subject ? `Local main (${gitInfo.commit})` : 'Local Glyphkin Build',
          publishedAt: gitInfo.committedAt,
          assetName: 'dist/web',
          assetSizeBytes: 0,
          downloadUrl: localRepo,
          source: 'local-repo',
          commit: gitInfo.commit,
        };
      }
    }
  }

  const updateAvailable = Boolean(
    latest &&
      (installedSource === 'missing' ||
        (latest.source === 'local-repo' && Boolean(latest.commit) && latest.commit !== installed.commit) ||
        (latest.source === 'github-release' &&
          latest.tag !== installed.tag &&
          (!installed.syncedAt ||
            !latest.publishedAt ||
            Date.parse(latest.publishedAt) > Date.parse(installed.syncedAt))))
  );

  return {
    ok: true,
    slug: 'glyphkin',
    installed,
    installedSource,
    latest,
    updateAvailable,
    checkedAt: new Date().toISOString(),
    ...(error && !latest ? { error } : {}),
  };
}

const pullInFlightByAppsRoot = new Map<string, Promise<GlyphkinPullResult>>();

export async function pullLatestGlyphkin(
  config: AgentConfig,
  bridge: Pick<XploreOsStateBridge, 'upsertWebApp' | 'broadcastShellEvent'>,
  opts: GlyphkinUpdaterOptions = {}
): Promise<GlyphkinPullResult> {
  const lockKey = path.resolve(config.appsRoot);
  const existing = pullInFlightByAppsRoot.get(lockKey);
  if (existing) {
    return existing;
  }
  const run = pullLatestGlyphkinImpl(config, bridge, opts).finally(() => {
    if (pullInFlightByAppsRoot.get(lockKey) === run) {
      pullInFlightByAppsRoot.delete(lockKey);
    }
  });
  pullInFlightByAppsRoot.set(lockKey, run);
  return run;
}

async function pullLatestGlyphkinImpl(
  config: AgentConfig,
  bridge: Pick<XploreOsStateBridge, 'upsertWebApp' | 'broadcastShellEvent'>,
  opts: GlyphkinUpdaterOptions = {}
): Promise<GlyphkinPullResult> {
  const fetchImpl = opts.fetchImpl ?? globalThis.fetch;
  const sourceMode = opts.source ?? 'auto';
  const localRepo = resolveLocalRepoDir(config, opts.localRepoDir);

  let ghRelease: GlyphkinLatestCandidate | null = null;
  if (sourceMode !== 'local') {
    try {
      ghRelease = await fetchLatestGitHubRelease(fetchImpl);
    } catch {
      ghRelease = null;
    }
  }

  let result: { fileCount: number; meta: GlyphkinReleaseMeta };
  let chosenSource: 'github-release' | 'local-repo';

  if (sourceMode === 'local') {
    if (!localRepo) {
      return {
        ok: false,
        slug: 'glyphkin',
        message: 'Local Glyphkin repository not found.',
        error: 'Local Glyphkin repository not found (set XPLOREOS_GLYPHKIN_REPO_DIR or use GitHub release).',
      };
    }
    result = await syncFromLocalRepo(localRepo, config.appsRoot, Boolean(opts.skipGitPull));
    chosenSource = 'local-repo';
  } else if (sourceMode === 'github') {
    if (!ghRelease) {
      return {
        ok: false,
        slug: 'glyphkin',
        message: 'Unable to fetch latest Glyphkin release from GitHub.',
        error: 'Unable to reach GitHub Releases API for goldsziggy/glyphkin.',
      };
    }
    result = await syncFromGitHubRelease(ghRelease, config.appsRoot, fetchImpl);
    chosenSource = 'github-release';
  } else {
    // Auto mode: prefer local repo if it has a newer commit than latest GitHub release, else GitHub Release
    const localHead = localRepo ? readGitHeadInfo(localRepo) : null;
    const localNewer =
      Boolean(localRepo) &&
      (!ghRelease ||
        (Boolean(localHead?.committedAt) &&
          Boolean(ghRelease.publishedAt) &&
          Date.parse(localHead!.committedAt!) > Date.parse(ghRelease.publishedAt!)));

    if (localNewer && localRepo) {
      result = await syncFromLocalRepo(localRepo, config.appsRoot, Boolean(opts.skipGitPull));
      chosenSource = 'local-repo';
    } else if (ghRelease) {
      result = await syncFromGitHubRelease(ghRelease, config.appsRoot, fetchImpl);
      chosenSource = 'github-release';
    } else if (localRepo) {
      result = await syncFromLocalRepo(localRepo, config.appsRoot, Boolean(opts.skipGitPull));
      chosenSource = 'local-repo';
    } else {
      return {
        ok: false,
        slug: 'glyphkin',
        message: 'Could not reach GitHub Releases and no local Glyphkin checkout was found.',
        error: 'Offline or GitHub unreachable — keeping currently bundled Glyphkin.',
      };
    }
  }

  const packageSpecPatch: Partial<GamePackageSpec> = {
    mediaType: 'xplore-module',
    cachedOffline: true,
    platformLabel: `XploreOS Typing RPG Module · ${result.meta.tag}${result.meta.commit ? ` (${result.meta.commit})` : ''}`,
    frontCoverUrl: '/assets/card-glyphkin.webp',
  };

  const { app } = await bridge.upsertWebApp({
    slug: 'glyphkin',
    title: 'GLYPHKIN',
    subtitle: 'The Unbound Archipelago · 560-Monster Touch-Typing RPG',
    economyTier: 'learn',
    mode: 'local-bundle',
    entryUrl: '/games/glyphkin/index.html',
    iconUrl: '/assets/card-glyphkin.webp',
    allowedDomains: [],
    earnCoinsPer15Min: 15,
    unlockCostCoins: 0,
    packageSpec: packageSpecPatch,
  });

  bridge.broadcastShellEvent({ type: 'CATALOG_UPDATED', slug: 'glyphkin' });
  const versionLabel = result.meta.commit
    ? `${result.meta.tag} (${result.meta.commit})`
    : result.meta.tag;

  return {
    ok: true,
    slug: 'glyphkin',
    app,
    installed: result.meta,
    source: chosenSource,
    fileCount: result.fileCount,
    message: `Updated Glyphkin to ${versionLabel} (${result.fileCount} files cached offline).`,
  };
}
