#!/usr/bin/env node
/**
 * Copy the half-size sprite sheets and the recorded voices out of
 * guide-assets.tgz into packages/starter-games/guides/<id>/.
 *
 * Ships sheet@0.5x (256px cells) as sheet.png. Leaves the 512px sheets
 * and the preview GIFs out of the bundle.
 *
 * Usage: node scripts/install-guide-assets.mjs [path/to/guide-assets.tgz]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const guidesDir = path.join(root, 'packages/starter-games/guides');
const ids = ['tumble', 'wren', 'juniper', 'bramble', 'pebble'];
const archive = process.argv[2] || path.join(root, 'uploads/guide-assets.tgz');

if (!fs.existsSync(archive)) {
  console.error(`Missing ${archive}`);
  process.exit(1);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'guide-assets-'));
execFileSync('tar', ['-xzf', archive, '-C', tmp]);

function findDir(name) {
  const hits = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === name) hits.push(full);
        walk(full);
      }
    }
  };
  walk(tmp);
  return hits[0] || null;
}

const spritesRoot = findDir('sprites');
const voicesRoot = findDir('voices');
if (!spritesRoot || !voicesRoot) {
  console.error('Archive is missing sprites/ or voices/');
  process.exit(1);
}

for (const id of ids) {
  const dest = path.join(guidesDir, id);
  const sheet = path.join(spritesRoot, id, 'sheet@0.5x.png');
  const atlasPath = path.join(spritesRoot, id, 'atlas@0.5x.json');
  if (!fs.existsSync(sheet) || !fs.existsSync(atlasPath)) {
    console.error(`Missing half-size sheet for ${id}`);
    process.exit(1);
  }
  fs.copyFileSync(sheet, path.join(dest, 'sheet.png'));
  const atlas = JSON.parse(fs.readFileSync(atlasPath, 'utf8'));
  if (atlas.meta) atlas.meta.image = 'sheet.png';
  atlas.image = 'sheet.png';
  fs.writeFileSync(path.join(dest, 'atlas.json'), `${JSON.stringify(atlas, null, 2)}\n`);
  const voiceDest = path.join(dest, 'voices');
  fs.mkdirSync(voiceDest, { recursive: true });
  const voiceSrc = path.join(voicesRoot, id);
  for (const name of fs.readdirSync(voiceSrc)) {
    if (name.endsWith('.ogg') || name === 'voices.json') {
      fs.copyFileSync(path.join(voiceSrc, name), path.join(voiceDest, name));
    }
  }
  const packPath = path.join(dest, 'guide.json');
  const pack = JSON.parse(fs.readFileSync(packPath, 'utf8'));
  pack.sprites = { sheet: 'sheet.png', atlas: 'atlas.json' };
  pack.voices = { manifest: 'voices/voices.json' };
  fs.writeFileSync(packPath, `${JSON.stringify(pack, null, 2)}\n`);
  console.log(`installed ${id}`);
}

const voicesDoc = path.join(voicesRoot, 'VOICES.md');
if (fs.existsSync(voicesDoc)) {
  const text = fs.readFileSync(voicesDoc, 'utf8');
  const credits = `# Guide art and voices

The portraits and sprite sheets for Tumble, Wren, Juniper, Bramble, and Pebble were generated for XploreOS.

The spoken lines were generated with ElevenLabs. Voice names and ids, from \`VOICES.md\`:

${text.trim()}
`;
  fs.writeFileSync(path.join(guidesDir, 'CREDITS.md'), credits.endsWith('\n') ? credits : `${credits}\n`);
  console.log('wrote CREDITS.md from VOICES.md');
}

fs.rmSync(tmp, { recursive: true, force: true });
