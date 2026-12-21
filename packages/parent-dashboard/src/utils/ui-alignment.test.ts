import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyPinKeyAction,
  COMPASS_COPILOT_CONTRACT,
  GRID_BOX_TOKENS,
  mapKeyboardEventToPinAction,
  PIN_KEYPAD_CELLS,
  PIN_MAX_LENGTH,
  PIN_MIN_LENGTH,
} from '@xploreos/shared';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../../../..');

describe('shared 3x4 PIN keypad contract', () => {
  it('defines the canonical 12-cell 3x4 layout and geometry minimums', () => {
    assert.equal(PIN_KEYPAD_CELLS.length, 12);
    assert.deepEqual(
      PIN_KEYPAD_CELLS.map((c) => c.key),
      ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'back', '0', 'submit']
    );
    assert.ok(GRID_BOX_TOKENS.keypadCellMinHeightPx >= 56);
    assert.ok(GRID_BOX_TOKENS.keypadCellModalMinHeightPx >= 60);
    assert.ok(GRID_BOX_TOKENS.lockActionMinHeightPx >= 82);
    assert.ok(GRID_BOX_TOKENS.copilotButtonMinHeightPx >= 44);
    assert.equal(COMPASS_COPILOT_CONTRACT.minButtonHeightPx, 44);
    assert.equal(COMPASS_COPILOT_CONTRACT.liveBadge, 'Compass MCP · Live');
  });

  it('handles digits, max length, backspace, clear, and min-length submit guards', () => {
    let pin = '';
    for (const d of ['2', '4', '6'] as const) {
      const res = applyPinKeyAction(pin, d);
      assert.equal(res.shouldSubmit, false);
      pin = res.pin;
    }
    assert.equal(pin, '246');
    // Too short (< 4 digits) must not submit
    assert.deepEqual(applyPinKeyAction(pin, 'submit'), { pin: '246', shouldSubmit: false });

    pin = applyPinKeyAction(pin, '8').pin;
    assert.equal(pin, '2468');
    assert.equal(pin.length, PIN_MIN_LENGTH);
    assert.deepEqual(applyPinKeyAction(pin, 'submit'), { pin: '2468', shouldSubmit: true });

    // Backspace deletes last digit
    pin = applyPinKeyAction(pin, 'back').pin;
    assert.equal(pin, '246');

    // Enforces max length of 8 digits
    pin = '12345678';
    assert.equal(pin.length, PIN_MAX_LENGTH);
    assert.equal(applyPinKeyAction(pin, '9').pin, '12345678');

    // Clear resets PIN
    assert.deepEqual(applyPinKeyAction(pin, 'clear'), { pin: '', shouldSubmit: false });
  });

  it('maps physical keyboard events cleanly', () => {
    assert.equal(mapKeyboardEventToPinAction('0'), '0');
    assert.equal(mapKeyboardEventToPinAction('7'), '7');
    assert.equal(mapKeyboardEventToPinAction('Backspace'), 'back');
    assert.equal(mapKeyboardEventToPinAction('Delete'), 'clear');
    assert.equal(mapKeyboardEventToPinAction('Enter'), 'submit');
    assert.equal(mapKeyboardEventToPinAction('Escape'), 'cancel');
    assert.equal(mapKeyboardEventToPinAction('a'), null);
  });
});

describe('grid-box UI alignment & non-regression CSS/HTML invariants', () => {
  it('meadow.css has zero legacy v0.2 adventurers color clobbering while keeping spatial sizing', () => {
    const css = fs.readFileSync(
      path.join(REPO_ROOT, 'packages/starter-games/_sdk/meadow.css'),
      'utf8'
    );
    const advMatch = css.match(/body\[data-theme="adventurers"\]\s*\{([^}]*)\}/);
    assert.ok(advMatch, 'adventurers spatial sizing block must still exist');
    const advBlock = advMatch[1];
    assert.match(advBlock, /--key:\s*48px/);
    assert.match(advBlock, /--target:\s*44px/);
    for (const legacyHex of ['#141a30', '#243056', '#1e2744', '#f6e7c1', '#e0b15a', '#8c6230']) {
      assert.equal(
        css.toLowerCase().includes(legacyHex),
        false,
        `meadow.css must not contain legacy v0.2 color ${legacyHex}`
      );
    }
    assert.equal(/filter:\s*sepia/i.test(css), false, 'meadow.css must not use legacy sepia filter');
  });

  it('redesigned grid-box CSS files contain zero backdrop-filter blur rules', () => {
    const files = [
      'packages/parent-dashboard/src/styles/gateway.css',
      'packages/parent-dashboard/src/styles/auth-keypad.css',
      'packages/xploreos-shell/src/styles/gates-grid.css',
      'packages/starter-games/_sdk/game-theme.css',
      'packages/starter-games/_sdk/meadow.css',
    ];
    for (const rel of files) {
      const css = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      assert.equal(
        /backdrop-filter\s*:\s*blur/i.test(css),
        false,
        `${rel} must not use backdrop-filter: blur(...)`
      );
    }
  });

  it('parent-dashboard styles.css has no duplicate .toast-stack block and shell tactile.css retired bare parent-mode fallback', () => {
    const dashStyles = fs.readFileSync(
      path.join(REPO_ROOT, 'packages/parent-dashboard/src/styles.css'),
      'utf8'
    );
    assert.equal(/\.toast-stack\s*\{/.test(dashStyles), false);

    const tactileCss = fs.readFileSync(
      path.join(REPO_ROOT, 'packages/xploreos-shell/src/styles/tactile.css'),
      'utf8'
    );
    assert.equal(/button:not\(\[class\]\)/.test(tactileCss), false);
  });

  it('parent-dashboard index.html wires PWA manifest, favicons, apple-touch-icon & #0E1117 theme-color', () => {
    const html = fs.readFileSync(
      path.join(REPO_ROOT, 'packages/parent-dashboard/index.html'),
      'utf8'
    );
    assert.match(html, /href="\/favicon\.svg"/);
    assert.match(html, /href="\/favicon-32x32\.png"/);
    assert.match(html, /href="\/apple-touch-icon\.png"/);
    assert.match(html, /href="\/manifest\.webmanifest"/);
    assert.match(html, /content="#0E1117"/);
    assert.match(html, /<title>XploreOS Parent Gateway<\/title>/);
  });

  it('curriculum apps expose interactive button controls for Compass Co-Pilot talk & nudge', () => {
    const wuHtml = fs.readFileSync(
      path.join(REPO_ROOT, 'packages/starter-games/wrap-ups-drill/index.html'),
      'utf8'
    );
    assert.equal(/<span[^>]*class="[^"]*wu-talk/.test(wuHtml), false, 'wrap-ups-drill must not use dead span for talk');
    assert.match(wuHtml, /<button[^>]*id="talkBtn"/, 'wrap-ups-drill must render interactive talk <button>');

    const lukHtml = fs.readFileSync(
      path.join(REPO_ROOT, 'packages/starter-games/luk-logic-deck/index.html'),
      'utf8'
    );
    assert.match(lukHtml, /<button[^>]*class="[^"]*luk-talk/, 'luk-logic-deck must render interactive talk <button>');
  });
});
