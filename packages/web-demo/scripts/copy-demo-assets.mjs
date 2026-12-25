#!/usr/bin/env node
/**
 * Copies static runtime assets (shell branding/avatars/pdfjs, parent-dashboard icons,
 * and all HTML5 starter games + _sdk + guides) into packages/web-demo/public/
 * so `vite build` produces a 100% self-contained static dist/ with zero server dependencies.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WEB_DEMO_ROOT = path.resolve(__dirname, '..');
const PACKAGES_ROOT = path.resolve(WEB_DEMO_ROOT, '..');
const PUBLIC_DIR = path.join(WEB_DEMO_ROOT, 'public');

const SKIP_NAMES = new Set(['node_modules', '.git', '.vite', 'tests', 'test', 'package.json', 'tsconfig.json', 'pdfjs']);

function ensureDir(dir) {
  try {
    const stat = fs.lstatSync(dir);
    if (!stat.isDirectory() || stat.isSymbolicLink()) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  } catch {
    // Does not exist yet
  }
  fs.mkdirSync(dir, { recursive: true });
}

function copyTree(srcDir, dstDir, { overwrite = true, skipTopDirs = new Set() } = {}) {
  if (!fs.existsSync(srcDir)) return 0;
  ensureDir(dstDir);
  let copied = 0;
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (SKIP_NAMES.has(entry.name) || skipTopDirs.has(entry.name)) continue;
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    let realStat;
    try {
      realStat = fs.statSync(srcPath);
    } catch {
      continue;
    }
    if (realStat.isDirectory()) {
      copied += copyTree(srcPath, dstPath, { overwrite });
    } else if (realStat.isFile()) {
      if (!overwrite && fs.existsSync(dstPath)) continue;
      if (fs.existsSync(dstPath)) {
        try {
          const dstStat = fs.lstatSync(dstPath);
          if (dstStat.isSymbolicLink()) {
            fs.unlinkSync(dstPath);
          } else if (dstStat.size === realStat.size && dstStat.mtimeMs >= realStat.mtimeMs) {
            continue;
          }
        } catch {
          // Proceed to overwrite
        }
      }
      fs.copyFileSync(srcPath, dstPath);
      copied += 1;
    }
  }
  return copied;
}

function main() {
  ensureDir(PUBLIC_DIR);

  const shellPublic = path.join(PACKAGES_ROOT, 'xploreos-shell', 'public');
  const parentPublic = path.join(PACKAGES_ROOT, 'parent-dashboard', 'public');
  const starterGames = path.join(PACKAGES_ROOT, 'starter-games');

  // Skip `games` from shell/parent public (those may be symlinks) and copy fresh from packages/starter-games
  const skipGames = new Set(['games']);
  const shellCount = copyTree(shellPublic, PUBLIC_DIR, { overwrite: true, skipTopDirs: skipGames });
  const parentCount = copyTree(parentPublic, PUBLIC_DIR, { overwrite: false, skipTopDirs: skipGames });

  const gamesDst = path.join(PUBLIC_DIR, 'games');
  ensureDir(gamesDst);
  let gamesCount = 0;
  if (fs.existsSync(starterGames)) {
    for (const entry of fs.readdirSync(starterGames, { withFileTypes: true })) {
      if (!entry.isDirectory() || SKIP_NAMES.has(entry.name)) continue;
      const gameSrc = path.join(starterGames, entry.name);
      const distSrc = path.join(gameSrc, 'dist');
      const sourceDir = fs.existsSync(path.join(distSrc, 'index.html')) ? distSrc : gameSrc;
      gamesCount += copyTree(sourceDir, path.join(gamesDst, entry.name), { overwrite: true });
    }
  }

  // Ensure pdf.worker.min.mjs is available locally for pdfjs-dist
  const pdfWorkerCandidates = [
    path.join(WEB_DEMO_ROOT, 'node_modules', 'pdfjs-dist', 'build', 'pdf.worker.min.mjs'),
    path.join(PACKAGES_ROOT, 'xploreos-shell', 'node_modules', 'pdfjs-dist', 'build', 'pdf.worker.min.mjs'),
    path.join(PACKAGES_ROOT, 'xploreos-shell', 'public', 'assets', 'pdfjs', 'pdf.worker.min.mjs'),
  ];
  const pdfWorkerDst = path.join(PUBLIC_DIR, 'assets', 'pdfjs', 'pdf.worker.min.mjs');
  for (const cand of pdfWorkerCandidates) {
    if (fs.existsSync(cand)) {
      ensureDir(path.dirname(pdfWorkerDst));
      fs.copyFileSync(cand, pdfWorkerDst);
      break;
    }
  }

  console.log(
    `[web-demo] Synced assets -> public/ (shell: ${shellCount}, parent: ${parentCount}, games: ${gamesCount})`
  );
}

main();
