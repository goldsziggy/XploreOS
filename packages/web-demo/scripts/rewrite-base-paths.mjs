#!/usr/bin/env node
/**
 * Post-build base-path rewriter for subpath static hosting (e.g. GitHub Pages at /XploreOS/).
 *
 * When VITE_BASE_PATH is set to a non-root subpath like "/XploreOS/", rewrites root-relative
 * static asset paths ("/assets/...", "/games/...") inside dist/ bundles, HTML, CSS, starter
 * games, and manifest.webmanifest so every image, audio file, PDF worker, and game iframe
 * resolves under the subpath without touching live-hardware packages.
 * Always writes dist/.nojekyll so GitHub Pages serves underscore directories like games/_sdk/.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, '..', 'dist');

const TEXT_EXTENSIONS = new Set(['.js', '.mjs', '.css', '.html']);

function normalizeBasePath(raw) {
  const trimmed = (raw ?? '').trim();
  if (!trimmed || trimmed === '/' || trimmed === './') return '';
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  const withTrailing = withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
  return withTrailing === '/' ? '' : withTrailing;
}

function rewriteStaticPaths(text, basePath) {
  // Rewrite leading-slash static asset prefixes "/assets/" and "/games/" in JS/CSS/HTML
  // while leaving "/api/" and "/desk-media/" untouched for SandboxDemoTransport.
  return text.replace(/(["'`(=])\/(assets|games)\//g, `$1${basePath}$2/`);
}

function rewriteManifest(manifestPath, basePath) {
  if (!fs.existsSync(manifestPath)) return false;
  const raw = fs.readFileSync(manifestPath, 'utf8');
  const manifest = JSON.parse(raw);
  if (typeof manifest.start_url === 'string' && manifest.start_url.startsWith('/')) {
    manifest.start_url = `${basePath}${manifest.start_url.slice(1)}`;
  }
  if (Array.isArray(manifest.icons)) {
    for (const icon of manifest.icons) {
      if (icon && typeof icon.src === 'string' && icon.src.startsWith('/')) {
        icon.src = `${basePath}${icon.src.slice(1)}`;
      }
    }
  }
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  return true;
}

function walkFiles(dir, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, files);
    } else if (entry.isFile()) {
      files.push(full);
    }
  }
  return files;
}

function main() {
  if (!fs.existsSync(DIST_DIR)) {
    console.error(`[web-demo] dist/ not found at ${DIST_DIR}`);
    process.exit(1);
  }

  // Always ensure .nojekyll exists so underscore directories (e.g. games/_sdk/) are served
  fs.writeFileSync(path.join(DIST_DIR, '.nojekyll'), '', 'utf8');

  const basePath = normalizeBasePath(process.argv[2] ?? process.env.VITE_BASE_PATH);
  if (!basePath) {
    console.log('[web-demo] Root/relative build — wrote .nojekyll (no subpath rewrite needed)');
    return;
  }

  let rewrittenCount = 0;
  for (const filePath of walkFiles(DIST_DIR)) {
    const ext = path.extname(filePath).toLowerCase();
    if (!TEXT_EXTENSIONS.has(ext)) continue;
    const original = fs.readFileSync(filePath, 'utf8');
    const updated = rewriteStaticPaths(original, basePath);
    if (updated !== original) {
      fs.writeFileSync(filePath, updated, 'utf8');
      rewrittenCount += 1;
    }
  }

  const manifestUpdated = rewriteManifest(path.join(DIST_DIR, 'manifest.webmanifest'), basePath);
  console.log(
    `[web-demo] Rewrote static paths for base "${basePath}" (${rewrittenCount} files${manifestUpdated ? ' + manifest.webmanifest' : ''})`
  );
}

main();
