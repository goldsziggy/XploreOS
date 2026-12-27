#!/usr/bin/env node
/**
 * Pulls the latest Glyphkin standalone web bundle into XploreOS:
 *   - packages/starter-games/glyphkin/
 *   - packages/xploreos-shell/public/assets/{card-glyphkin,shot-glyphkin-*}.webp
 *   - packages/starter-games/glyphkin/xplore-release.json
 *
 * Usage:
 *   node scripts/pull-latest-glyphkin.mjs [--source=auto|local|github] [--repo=../glyphkin] [--rebuild] [--no-fetch]
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const TARGET_GAME_DIR = path.join(REPO_ROOT, 'packages', 'starter-games', 'glyphkin');
const SHELL_ASSETS_DIR = path.join(REPO_ROOT, 'packages', 'xploreos-shell', 'public', 'assets');
const GITHUB_API_LATEST = 'https://api.github.com/repos/goldsziggy/glyphkin/releases/latest';
const GITHUB_REPO_URL = 'https://github.com/goldsziggy/glyphkin';

function parseArgs(argv) {
  const opts = {
    source: 'auto',
    repoDir: process.env.XPLOREOS_GLYPHKIN_REPO_DIR || path.resolve(REPO_ROOT, '..', 'glyphkin'),
    rebuild: false,
    noFetch: false,
  };
  for (const arg of argv) {
    if (arg.startsWith('--source=')) opts.source = arg.slice('--source='.length);
    else if (arg.startsWith('--repo=')) opts.repoDir = path.resolve(arg.slice('--repo='.length));
    else if (arg === '--rebuild') opts.rebuild = true;
    else if (arg === '--no-fetch') opts.noFetch = true;
  }
  return opts;
}

function runCmd(cmd, args, cwd) {
  return execFileSync(cmd, args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function copyTreeClean(srcDir, dstDir) {
  const staging = `${dstDir}.staging-${Date.now()}`;
  fs.rmSync(staging, { recursive: true, force: true });
  fs.mkdirSync(staging, { recursive: true });

  let fileCount = 0;
  function walk(from, to) {
    fs.mkdirSync(to, { recursive: true });
    for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
      const s = path.join(from, entry.name);
      const d = path.join(to, entry.name);
      if (entry.isDirectory()) {
        walk(s, d);
      } else if (entry.isFile()) {
        fs.copyFileSync(s, d);
        fileCount += 1;
      }
    }
  }

  walk(srcDir, staging);
  fs.rmSync(dstDir, { recursive: true, force: true });
  fs.renameSync(staging, dstDir);
  return fileCount;
}

function extractZipToDir(zipBuf, dstDir) {
  let eocd = -1;
  const minOffset = Math.max(0, zipBuf.length - 65557);
  for (let i = zipBuf.length - 22; i >= minOffset; i -= 1) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Invalid glyphkin.zip archive (EOCD not found)');

  const totalEntries = zipBuf.readUInt16LE(eocd + 10);
  const centralDirOffset = zipBuf.readUInt32LE(eocd + 16);
  const staging = `${dstDir}.staging-${Date.now()}`;
  fs.rmSync(staging, { recursive: true, force: true });
  fs.mkdirSync(staging, { recursive: true });

  let cursor = centralDirOffset;
  let fileCount = 0;
  for (let idx = 0; idx < totalEntries; idx += 1) {
    if (zipBuf.readUInt32LE(cursor) !== 0x02014b50) throw new Error('Corrupt ZIP central directory');
    const method = zipBuf.readUInt16LE(cursor + 10);
    const compSize = zipBuf.readUInt32LE(cursor + 20);
    const nameLen = zipBuf.readUInt16LE(cursor + 28);
    const extraLen = zipBuf.readUInt16LE(cursor + 30);
    const commentLen = zipBuf.readUInt16LE(cursor + 32);
    const localOffset = zipBuf.readUInt32LE(cursor + 42);
    const rawName = zipBuf.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8').replace(/\\/g, '/');
    cursor += 46 + nameLen + extraLen + commentLen;

    if (!rawName || rawName.endsWith('/') || rawName.startsWith('__MACOSX/')) continue;
    if (rawName.startsWith('/') || rawName.includes('..') || rawName.includes('\0')) {
      throw new Error(`Unsafe ZIP entry path: ${rawName}`);
    }

    const localNameLen = zipBuf.readUInt16LE(localOffset + 26);
    const localExtraLen = zipBuf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const compSlice = zipBuf.subarray(dataStart, dataStart + compSize);
    const data = method === 0 ? compSlice : zlib.inflateRawSync(compSlice);

    const outPath = path.resolve(staging, rawName);
    if (!outPath.startsWith(staging + path.sep)) throw new Error(`ZipSlip blocked: ${rawName}`);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, data);
    fileCount += 1;
  }

  fs.rmSync(dstDir, { recursive: true, force: true });
  fs.renameSync(staging, dstDir);
  return fileCount;
}

function syncShellPackagingAssets() {
  fs.mkdirSync(SHELL_ASSETS_DIR, { recursive: true });
  const copies = [
    ['assets/cover_2x3.webp', 'card-glyphkin.webp'],
    ['assets/backgrounds/title_panorama.webp', 'shot-glyphkin-title.webp'],
    ['assets/world/map_home_row_meadows.webp', 'shot-glyphkin-world.webp'],
    ['assets/backgrounds/home_row_meadows_battle.webp', 'shot-glyphkin-battle.webp'],
  ];
  let copied = 0;
  for (const [relSrc, dstName] of copies) {
    const src = path.join(TARGET_GAME_DIR, relSrc);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(SHELL_ASSETS_DIR, dstName));
      copied += 1;
    }
  }
  return copied;
}

function readBundleVersion() {
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(TARGET_GAME_DIR, 'manifest.json'), 'utf8'));
    return String(manifest.version || '3.0.0');
  } catch {
    return '3.0.0';
  }
}

async function pullFromLocalRepo(opts) {
  const repoDir = opts.repoDir;
  if (!fs.existsSync(repoDir)) {
    throw new Error(`Local Glyphkin repo not found at ${repoDir}`);
  }
  if (!opts.noFetch && fs.existsSync(path.join(repoDir, '.git'))) {
    try {
      runCmd('git', ['fetch', 'origin', '--prune'], repoDir);
      const status = runCmd('git', ['status', '--porcelain'], repoDir);
      if (!status) {
        runCmd('git', ['pull', '--ff-only', 'origin', 'main'], repoDir);
      }
    } catch (err) {
      console.warn(`[pull-glyphkin] git fetch/pull skipped: ${err.message}`);
    }
  }

  const distWebDir = path.join(repoDir, 'dist', 'web');
  if (opts.rebuild || !fs.existsSync(path.join(distWebDir, 'index.html'))) {
    console.log('[pull-glyphkin] Building Glyphkin dist/web...');
    const pnpmCmd = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
    execFileSync(pnpmCmd, ['run', 'build'], { cwd: repoDir, stdio: 'inherit' });
  }

  let gitCommit = null;
  let gitSubject = null;
  let gitTag = null;
  try {
    gitCommit = runCmd('git', ['rev-parse', '--short', 'HEAD'], repoDir);
    gitSubject = runCmd('git', ['log', '-1', '--format=%s'], repoDir);
    try {
      gitTag = runCmd('git', ['describe', '--tags', '--exact-match', 'HEAD'], repoDir);
    } catch {
      gitTag = null;
    }
  } catch {
    // Non-git directory
  }

  const fileCount = copyTreeClean(distWebDir, TARGET_GAME_DIR);
  const assetsCopied = syncShellPackagingAssets();
  const manifestVersion = readBundleVersion();
  const tag = gitTag || `v${manifestVersion}`;
  const version = tag.replace(/^v/i, '') || manifestVersion;
  const releaseMeta = {
    slug: 'glyphkin',
    version,
    tag,
    commit: gitCommit,
    commitSubject: gitSubject,
    source: 'local-repo',
    repoUrl: GITHUB_REPO_URL,
    syncedAt: new Date().toISOString(),
    fileCount,
  };
  fs.writeFileSync(
    path.join(TARGET_GAME_DIR, 'xplore-release.json'),
    `${JSON.stringify(releaseMeta, null, 2)}\n`,
    'utf8'
  );
  console.log(
    `[pull-glyphkin] Synced v${version}${gitCommit ? ` (${gitCommit})` : ''} from local repo -> packages/starter-games/glyphkin (${fileCount} files, ${assetsCopied} shell cover/shot assets).`
  );
}

async function pullFromGitHubRelease() {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'XploreOS-Pull-Glyphkin/1.0' };
  const res = await fetch(GITHUB_API_LATEST, { headers });
  if (!res.ok) throw new Error(`GitHub releases API returned HTTP ${res.status}`);
  let rel = await res.json();
  let asset = (rel.assets || []).find((a) => a.name === 'glyphkin.zip' || String(a.name).endsWith('.zip'));
  if (!asset || !asset.browser_download_url) {
    const listRes = await fetch('https://api.github.com/repos/goldsziggy/glyphkin/releases?per_page=5', { headers });
    if (listRes.ok) {
      const releases = await listRes.json();
      for (const cand of Array.isArray(releases) ? releases : []) {
        const hit = (cand.assets || []).find((a) => a.name === 'glyphkin.zip' || String(a.name).endsWith('.zip'));
        if (hit && hit.browser_download_url) {
          rel = cand;
          asset = hit;
          break;
        }
      }
    }
  }
  if (!asset || !asset.browser_download_url) {
    throw new Error('No recent GitHub release includes a glyphkin.zip asset');
  }
  console.log(`[pull-glyphkin] Downloading ${asset.name} (${rel.tag_name})...`);
  const dl = await fetch(asset.browser_download_url, {
    headers: { 'User-Agent': 'XploreOS-Pull-Glyphkin/1.0' },
  });
  if (!dl.ok) throw new Error(`Failed to download ${asset.name} (HTTP ${dl.status})`);
  const zipBuf = Buffer.from(await dl.arrayBuffer());
  const fileCount = extractZipToDir(zipBuf, TARGET_GAME_DIR);
  const assetsCopied = syncShellPackagingAssets();
  const version = readBundleVersion();
  const releaseMeta = {
    slug: 'glyphkin',
    version,
    tag: String(rel.tag_name || `v${version}`),
    commit: null,
    releaseName: String(rel.name || ''),
    publishedAt: rel.published_at || null,
    source: 'github-release',
    repoUrl: GITHUB_REPO_URL,
    syncedAt: new Date().toISOString(),
    fileCount,
  };
  fs.writeFileSync(
    path.join(TARGET_GAME_DIR, 'xplore-release.json'),
    `${JSON.stringify(releaseMeta, null, 2)}\n`,
    'utf8'
  );
  console.log(
    `[pull-glyphkin] Synced ${releaseMeta.tag} from GitHub Release -> packages/starter-games/glyphkin (${fileCount} files, ${assetsCopied} shell cover/shot assets).`
  );
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const hasLocal = fs.existsSync(path.join(opts.repoDir, 'package.json'));
  if (opts.source === 'github') {
    await pullFromGitHubRelease();
  } else if (opts.source === 'local' || hasLocal) {
    await pullFromLocalRepo(opts);
  } else {
    await pullFromGitHubRelease();
  }
}

main().catch((err) => {
  console.error(`[pull-glyphkin] ERROR: ${err.message}`);
  process.exit(1);
});
