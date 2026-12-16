import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { atlasFrameProblems, chooseVoice, countVoiceLines, resolveGuideVisual, voiceEntry, voiceLineIds, GUIDE_ANIMATIONS, GUIDE_IDS } from '../../../starter-games/_sdk/guide-pack.js';
import { matchMacShortcut, shellLeavesShortcutToGame } from '../../../starter-games/_sdk/shortcuts.js';
import { generateGrainItems, grainLevelsForGrade, tenFrameCells } from '../../../starter-games/greenhollow/math.js';
import { littleCanPlay, phonicsItems } from '../../../starter-games/greenhollow/phonics.js';

const guidesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../starter-games/guides');

test('Meta-key events map to the Mac shortcuts and stay with a focused game', () => {
  assert.equal(matchMacShortcut({ key: 'c', metaKey: true, ctrlKey: false, altKey: false }), 'copy');
  assert.equal(matchMacShortcut({ key: 'v', metaKey: true }), 'paste');
  assert.equal(matchMacShortcut({ key: 'z', metaKey: true }), 'undo');
  assert.equal(matchMacShortcut({ key: 's', metaKey: true }), 'save');
  assert.equal(matchMacShortcut({ key: 'Tab', metaKey: false }), 'tab');
  assert.equal(matchMacShortcut({ key: 'ArrowLeft' }), 'arrow-left');
  assert.equal(matchMacShortcut({ key: 'ArrowRight' }), 'arrow-right');
  assert.equal(matchMacShortcut({ key: 'ArrowUp' }), 'arrow-up');
  assert.equal(matchMacShortcut({ key: 'ArrowDown' }), 'arrow-down');
  assert.equal(matchMacShortcut({ key: 'c', metaKey: true, altKey: true }), null);
  assert.equal(matchMacShortcut({ key: 'c', metaKey: false, ctrlKey: false }), null);
  assert.equal(shellLeavesShortcutToGame({ key: 'c', metaKey: true }, true), true);
  assert.equal(shellLeavesShortcutToGame({ key: 'c', metaKey: true }, false), false);
});

test('each guide pack has voice lines, a portrait, and a sprite atlas that falls back', () => {
  for (const id of GUIDE_IDS) {
    const dir = path.join(guidesDir, id);
    const pack = JSON.parse(fs.readFileSync(path.join(dir, 'guide.json'), 'utf8'));
    const atlas = JSON.parse(fs.readFileSync(path.join(dir, 'atlas.json'), 'utf8'));
    assert.equal(pack.id, id);
    assert.ok(fs.existsSync(path.join(dir, pack.portrait)));
    assert.ok(countVoiceLines(pack.lines) >= 40);
    for (const name of GUIDE_ANIMATIONS) {
      assert.ok(atlas.animations[name], `${id} missing ${name}`);
      assert.ok(atlas.animations[name].frames.length >= 1);
      assert.ok(atlas.animations[name].fps >= 1);
    }
    const fallback = resolveGuideVisual(pack, atlas, false, 'wave');
    assert.equal(fallback.mode, 'portrait');
    assert.equal(fallback.animation, 'wave');
    const sheet = resolveGuideVisual(pack, atlas, true, 'cheer');
    assert.equal(sheet.mode, 'sheet');
    assert.equal(sheet.animation, 'cheer');
    assert.equal(pack.sprites.sheet, 'sheet.png');
    assert.equal(pack.voices?.manifest, 'voices/voices.json');
    assert.equal(countVoiceLines(pack.lines), 60);
    const ids = voiceLineIds(pack.lines).map((line) => line.id);
    assert.equal(ids[0], 'greet-00');
    assert.ok(ids.includes('comingSoon-00'));
    assert.ok(ids.includes('places-barn'));
    assert.ok(ids.includes('subjects-typing-02'));
    assert.ok(ids.includes('homeschool-00'));
    assert.ok(ids.includes('homeschool-06'));
  }
});

test('templated guide lines use the clip only when the spoken words do not change', () => {
  const greet = { file: 'greet-00.ogg', template: 'Hi {name}. Onward, explorer!', spoken: 'Hi there. Onward, explorer!', duration: 1.2 };
  assert.equal(chooseVoice(greet, 'Hi {name}. Onward, explorer!').mode, 'clip');
  assert.equal(chooseVoice(greet, 'Hi there. Onward, explorer!').mode, 'clip');
  assert.equal(chooseVoice(greet, 'Hi Explorer. Onward, explorer!').mode, 'tts');
  const soon = { file: 'comingSoon-00.ogg', template: '{place} is still being built.', spoken: 'That place is still being built.', duration: 1 };
  assert.equal(chooseVoice(soon, '{place} is still being built.').mode, 'clip');
  assert.equal(chooseVoice(soon, 'Compass Tower is still being built.').mode, 'tts');
  assert.equal(chooseVoice({ file: 'cheer-00.ogg', template: 'Onward!', spoken: 'Onward!' }, 'Onward!').mode, 'clip');
  assert.equal(chooseVoice(null, 'Onward!').mode, 'tts');
  assert.equal(voiceEntry({ 'cheer-00': 'cheer-00.ogg' }, 'cheer-00')?.file, 'cheer-00.ogg');
});

test('texture packer frame names resolve against the hash', () => {
  const atlas = {
    frames: {
      idle0: { frame: { x: 0, y: 0, w: 256, h: 256 } },
    },
    animations: {
      idle: { frames: ['idle0', 'missing'], fps: 5, loop: true },
      talk: { frames: ['idle0'], fps: 8, loop: true },
      wave: { frames: ['idle0'], fps: 6, loop: true },
      cheer: { frames: ['idle0'], fps: 8, loop: true },
      think: { frames: ['idle0'], fps: 3, loop: true },
      walk: { frames: ['idle0'], fps: 10, loop: true },
    },
    meta: { image: 'sheet.png', size: { w: 1536, h: 1536 }, anchor: { x: 0.5, y: 480 } },
  };
  const problems = atlasFrameProblems(atlas);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /missing/);
  const visual = resolveGuideVisual({ sprites: { sheet: 'sheet.png' }, portrait: 'portrait.jpg' }, atlas, true, 'talk');
  assert.equal(visual.mode, 'sheet');
  assert.equal(visual.frames.length, 1);
  assert.equal(visual.frames[0].w, 256);
  assert.ok(Math.abs(visual.anchor.y - 480 / 512) < 0.001);
  assert.equal(visual.anchor.x, 0.5);
});

test('each guide pack sheet frame and voice file is on disk', () => {
  for (const id of GUIDE_IDS) {
    const dir = path.join(guidesDir, id);
    const pack = JSON.parse(fs.readFileSync(path.join(dir, 'guide.json'), 'utf8'));
    const atlas = JSON.parse(fs.readFileSync(path.join(dir, pack.sprites.atlas), 'utf8'));
    assert.equal(atlasFrameProblems(atlas).join('; '), '', id);
    assert.ok(fs.existsSync(path.join(dir, pack.sprites.sheet)), `${id} sheet`);
    const manifestPath = path.join(dir, pack.voices.manifest);
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    for (const line of voiceLineIds(pack.lines)) {
      const entry = voiceEntry(manifest, line.id);
      if (line.id === 'homeschool-03') {
        assert.equal(entry, null, `${id} homeschool-03 stays on speech synthesis`);
        continue;
      }
      assert.ok(entry?.file, `${id} ${line.id}`);
      const file = String(entry.file).replace(/^voices\//, '');
      assert.ok(fs.existsSync(path.join(dir, 'voices', file)), `${id} ${line.id} ${file}`);
      if (line.bucket === 'homeschool') assert.equal(entry.spoken, line.template, `${id} ${line.id}`);
    }
  }
});

test('Millstone Math has four levels and at least 60 items for K and 1st grade', () => {
  for (const grade of ['K', '1']) {
    const levels = grainLevelsForGrade(grade);
    assert.equal(levels.length, 4);
    const skills = new Set(levels.map((level) => level.skill));
    if (grade === 'K') {
      assert.ok(skills.has('math.count.to20'));
      assert.ok(skills.has('math.bonds.to10'));
    } else {
      assert.ok(skills.has('math.add.within20'));
    }
    for (const level of levels) {
      const items = generateGrainItems(level, 60);
      assert.ok(items.length >= 60);
      assert.equal(new Set(items.map((item) => item.id)).size, items.length);
      assert.equal(items.every((item) => item.tenFrame), true);
    }
  }
  assert.equal(tenFrameCells(7).filter(Boolean).length, 7);
  assert.equal(tenFrameCells(7).length, 10);
});

test('Sound Treehouse can be finished from pictures and speech alone', () => {
  for (const grade of ['K', '1']) {
    const items = phonicsItems(grade);
    assert.ok(items.length >= 8);
    assert.equal(items.every((item) => littleCanPlay(item)), true);
  }
  const kinds = new Set(phonicsItems('K').map((item) => item.kind));
  assert.ok(kinds.has('sound') && kinds.has('rhyme') && kinds.has('first'));
  const older = new Set(phonicsItems('1').map((item) => item.kind));
  assert.ok(older.has('blend') && older.has('digraph'));
});
