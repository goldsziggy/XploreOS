import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { countVoiceLines, resolveGuideVisual, GUIDE_ANIMATIONS, GUIDE_IDS } from '../../../starter-games/_sdk/guide-pack.js';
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
