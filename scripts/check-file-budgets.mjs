#!/usr/bin/env node
/**
 * XploreOS Token & File-Size Budget Guard (`pnpm check:budgets`)
 *
 * Enforces AI-agent-friendly modular file sizes across .ts, .tsx, .js, .css, .sh:
 *   - Target: <= 350 LOC / <= 14 KB
 *   - Warn:   > 375 LOC or > 15 KB (~4,000 tokens)
 *   - Error:  > 525 LOC or > 22 KB unless listed with a burn-down note in .file-budget-allowlist.json
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const WARN_LOC = 375;
const WARN_BYTES = 15 * 1024;
const ERROR_LOC = 525;
const ERROR_BYTES = 22 * 1024;

const SKIP_DIRS = new Set([
  'node_modules',
  'dist',
  '.git',
  'build',
  'out',
  '.next',
  'coverage',
  '.vite',
  '.turbo',
]);

const INCLUDE_EXTS = new Set(['.ts', '.tsx', '.js', '.css', '.sh']);

function isExcludedPath(relPath) {
  if (relPath.endsWith('.seed.json') || relPath.endsWith('.svg')) return true;
  // Prebuilt third-party/compiled starter-game bundles (minified JS/CSS assets)
  if (/^packages\/starter-games\/[^/]+\/assets\//.test(relPath)) return true;
  if (/^packages\/[^/]+\/public\//.test(relPath)) return true;
  return false;
}

function walk(dir, results = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    const rel = path.relative(REPO_ROOT, full).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      walk(full, results);
    } else if (INCLUDE_EXTS.has(path.extname(entry.name)) && !isExcludedPath(rel)) {
      const buf = fs.readFileSync(full);
      const lines = buf.toString('utf8').split(/\r?\n/).length;
      const tokens = Math.round(buf.length / 3.7);
      results.push({ rel, bytes: buf.length, lines, tokens });
    }
  }
  return results;
}

function loadAllowlist() {
  const allowPath = path.join(REPO_ROOT, '.file-budget-allowlist.json');
  if (!fs.existsSync(allowPath)) return { files: {} };
  try {
    return JSON.parse(fs.readFileSync(allowPath, 'utf8'));
  } catch (err) {
    console.error(`Failed to parse .file-budget-allowlist.json: ${err.message}`);
    process.exit(1);
  }
}

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function main() {
  const args = new Set(process.argv.slice(2));
  const files = walk(REPO_ROOT).sort((a, b) => b.bytes - a.bytes);
  const allowlist = loadAllowlist();
  const allowedFiles = allowlist.files || {};

  if (args.has('--write-baseline')) {
    const baselinePath = path.join(REPO_ROOT, '.file-budget-baseline.json');
    const summary = {
      capturedAt: new Date().toISOString(),
      totalFiles: files.length,
      totalBytes: files.reduce((s, f) => s + f.bytes, 0),
      totalTokens: files.reduce((s, f) => s + f.tokens, 0),
      overCeilingCount: files.filter((f) => f.bytes > ERROR_BYTES || f.lines > ERROR_LOC).length,
      top20: files.slice(0, 20),
    };
    fs.writeFileSync(baselinePath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
    console.log(`Wrote baseline snapshot to ${baselinePath}`);
    return;
  }

  const warnings = [];
  const errors = [];
  const allowlistedHits = [];

  for (const file of files) {
    const overError = file.bytes > ERROR_BYTES || file.lines > ERROR_LOC;
    const overWarn = file.bytes > WARN_BYTES || file.lines > WARN_LOC;
    if (overError) {
      const note = allowedFiles[file.rel];
      if (note) {
        allowlistedHits.push({ ...file, note });
      } else {
        errors.push(file);
      }
    } else if (overWarn) {
      warnings.push(file);
    }
  }

  // Check stale allowlist entries that have been decomposed below ceiling
  const fileMap = new Map(files.map((f) => [f.rel, f]));
  const staleAllowlist = Object.keys(allowedFiles).filter((rel) => {
    const f = fileMap.get(rel);
    return !f || (f.bytes <= ERROR_BYTES && f.lines <= ERROR_LOC);
  });

  console.log('\n=== XploreOS File & Token Budget Report ===');
  console.log(`Scanned: ${files.length} source files | Ceiling: ${ERROR_LOC} LOC / ${formatKb(ERROR_BYTES)} | Warn: ${WARN_LOC} LOC / ${formatKb(WARN_BYTES)}`);
  console.log(`Status: ${errors.length} errors | ${allowlistedHits.length} allowlisted burn-down | ${warnings.length} warnings\n`);

  console.log('Top 20 Largest Source Files (Current):');
  console.log('Size      |   LOC | Est. Tokens | Path');
  console.log('----------+-------+-------------+-----------------------------------------------');
  for (const f of files.slice(0, 20)) {
    const tag = f.bytes > ERROR_BYTES || f.lines > ERROR_LOC
      ? (allowedFiles[f.rel] ? ' [allowlist]' : ' [OVER]')
      : f.bytes > WARN_BYTES || f.lines > WARN_LOC
        ? ' [warn]'
        : '';
    console.log(
      `${formatKb(f.bytes).padStart(9)} | ${String(f.lines).padStart(5)} | ${String(f.tokens).padStart(11)} | ${f.rel}${tag}`
    );
  }

  const baselinePath = path.join(REPO_ROOT, '.file-budget-baseline.json');
  if (fs.existsSync(baselinePath)) {
    try {
      const base = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
      const curTop20Tokens = files.slice(0, 20).reduce((s, f) => s + f.tokens, 0);
      const baseTop20Tokens = (base.top20 || []).reduce((s, f) => s + f.tokens, 0);
      const curMaxKb = files[0] ? formatKb(files[0].bytes) : '0 KB';
      const baseMaxKb = base.top20?.[0] ? formatKb(base.top20[0].bytes) : '0 KB';
      const curOver = errors.length + allowlistedHits.length;
      console.log('\nBefore vs. After Top-20 Reduction Summary:');
      console.log(`  Largest file:       ${baseMaxKb} -> ${curMaxKb}`);
      console.log(`  Top-20 est. tokens: ~${baseTop20Tokens.toLocaleString()} -> ~${curTop20Tokens.toLocaleString()} (${baseTop20Tokens > 0 ? Math.round(((baseTop20Tokens - curTop20Tokens) / baseTop20Tokens) * 100) : 0}% reduction)`);
      console.log(`  Files > ceiling:    ${base.overCeilingCount} -> ${curOver}`);
    } catch {
      // ignore invalid baseline file
    }
  }

  if (staleAllowlist.length > 0 && args.has('--strict-allowlist')) {
    console.log('\nStale allowlist entries (can be removed):');
    for (const rel of staleAllowlist) console.log(`  - ${rel}`);
  }

  if (errors.length > 0) {
    console.error('\nERROR: The following files exceed the hard ceiling (525 LOC / 22 KB) without an allowlist burn-down entry:');
    for (const f of errors) {
      console.error(`  - ${f.rel} (${formatKb(f.bytes)}, ${f.lines} LOC, ~${f.tokens} tokens)`);
    }
    process.exit(1);
  }

  console.log('\nBudget check passed.');
}

main();
