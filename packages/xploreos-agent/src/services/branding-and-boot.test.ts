import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..', '..', '..');

function assertNonEmptyFile(relPath: string, opts?: { maxBytes?: number }): number {
  const full = path.join(REPO_ROOT, relPath);
  assert.ok(fs.existsSync(full), `Expected asset file to exist: ${relPath}`);
  const stat = fs.statSync(full);
  assert.ok(stat.isFile() && stat.size > 0, `Expected non-empty file: ${relPath}`);
  if (opts?.maxBytes !== undefined) {
    assert.ok(
      stat.size <= opts.maxBytes,
      `Expected ${relPath} (${stat.size} bytes) <= ${opts.maxBytes} bytes`
    );
  }
  return stat.size;
}

describe('XploreOS Official Brand Identity, Boot Pipeline & Hygiene Invariants', () => {
  it('ships all precision vector SVGs in both shell and parent-dashboard public branding dirs', () => {
    const svgs = [
      'xploreos-mark.svg',
      'xploreos-compass-ring.svg',
      'xploreos-lockup-dark.svg',
      'xploreos-lockup-light.svg',
    ];
    for (const svg of svgs) {
      assertNonEmptyFile(path.join('packages/xploreos-shell/public/assets/branding', svg));
      assertNonEmptyFile(path.join('packages/parent-dashboard/public/assets/branding', svg));
    }
  });

  it('ships Xbox console boot media, audio chime, and HiDPI handoff posters within budget', () => {
    assertNonEmptyFile('packages/xploreos-shell/public/assets/branding/xploreos-xbox-boot.webm', {
      maxBytes: Math.round(1.8 * 1024 * 1024),
    });
    assertNonEmptyFile('packages/xploreos-shell/public/assets/sfx/xbox-boot-startup.ogg');
    assertNonEmptyFile('packages/xploreos-shell/public/assets/branding/boot-splash-2560x1600.png');
    assertNonEmptyFile('packages/xploreos-shell/public/assets/branding/boot-splash-2880x1800.png');
  });

  it('ships updated Tauri desktop icons and :8443 mobile PWA icons + manifest', () => {
    for (const f of ['32x32.png', '128x128.png', '128x128@2x.png', 'icon.png', 'icon.ico']) {
      assertNonEmptyFile(path.join('packages/xploreos-shell/src-tauri/icons', f));
    }
    for (const f of [
      'favicon.svg',
      'favicon-32x32.png',
      'apple-touch-icon.png',
      'icon-192.png',
      'icon-512.png',
      'manifest.webmanifest',
    ]) {
      assertNonEmptyFile(path.join('packages/parent-dashboard/public', f));
    }
    const manifest = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'packages/parent-dashboard/public/manifest.webmanifest'), 'utf8')
    );
    assert.equal(manifest.background_color, '#0E1117');
    assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2);
  });

  it('ships Plymouth theme descriptors and all 48 PNG-8 frames (frame-001..frame-048)', () => {
    const plymouthDir = 'os/usr/share/plymouth/themes/xploreos';
    assertNonEmptyFile(path.join(plymouthDir, 'xploreos.plymouth'));
    assertNonEmptyFile(path.join(plymouthDir, 'xploreos.script'));
    const scriptText = fs.readFileSync(path.join(REPO_ROOT, plymouthDir, 'xploreos.script'), 'utf8');
    assert.match(scriptText, /Window\.SetBackgroundTopColor\(0\.055,\s*0\.067,\s*0\.090\)/);
    for (let i = 1; i <= 48; i += 1) {
      const name = `frame-${String(i).padStart(3, '0')}.png`;
      assertNonEmptyFile(path.join(plymouthDir, 'frames', name));
    }
  });

  it('ships xploreos-compass manifest and all 6 curated Markdown skill modules', () => {
    const packDir = 'packages/xploreos-agent/skill-packs/xploreos-compass';
    assertNonEmptyFile(path.join(packDir, 'manifest.json'));
    const manifest = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, packDir, 'manifest.json'), 'utf8'));
    assert.equal(manifest.id, 'xploreos-compass');
    assert.equal(manifest.version, '1.0.0');
    assert.equal(manifest.modules.length, 6);
    for (const mod of manifest.modules) {
      assertNonEmptyFile(path.join(packDir, mod.filename));
    }
  });

  it('keeps Python Swaybar and PTY bridge scripts strictly 100% ASCII-safe', () => {
    for (const rel of ['os/runners/xploreos-swaybar.py', 'os/runners/xploreos-pty-bridge.py']) {
      const text = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
      let badChar = '';
      for (let i = 0; i < text.length; i += 1) {
        if (text.charCodeAt(i) >= 128) {
          badChar = `${rel}[${i}]=U+${text.charCodeAt(i).toString(16)}`;
          break;
        }
      }
      assert.equal(badChar, '', `Non-ASCII character found in ${badChar}`);
      assert.doesNotMatch(text, /\bSparky\b/, `Stale user-facing "Sparky" in ${rel}`);
    }
  });

  it('has zero stale user-facing "Sparky" copy in kid shell, parent gateway UI, and starter games', () => {
    const uiFiles = [
      'packages/xploreos-shell/src/App.tsx',
      'packages/xploreos-shell/src/apps/GrokbotPal.tsx',
      'packages/xploreos-shell/src/components/CompassCoPilotBar.tsx',
      'packages/xploreos-shell/src/components/ProfilePicker.tsx',
      'packages/xploreos-shell/src/components/TimeUpOverlay.tsx',
      'packages/xploreos-shell/src/components/ParentMode.tsx',
      'packages/xploreos-shell/src/components/GrokbotOnboardingWizard.tsx',
      'packages/parent-dashboard/src/App.tsx',
      'packages/parent-dashboard/src/components/TopGatewayBar.tsx',
      'packages/parent-dashboard/src/components/GrokbotOnboardingWizard.tsx',
      'packages/parent-dashboard/src/components/SkillPackManager.tsx',
      'packages/parent-dashboard/src/components/McpActionPreviewCard.tsx',
      'packages/starter-games/luk-logic-deck/index.html',
      'packages/starter-games/wrap-ups-drill/index.html',
      'packages/starter-games/prompt-foundry/index.html',
    ];
    const staleUserFacingPattern = /(Ask Sparky|Sparky Co-Pilot|Sparky MCP|Sparky ·|Sparky's)/i;
    for (const rel of uiFiles) {
      const text = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
      assert.doesNotMatch(text, staleUserFacingPattern, `Found stale user-facing Sparky string in ${rel}`);
    }
  });
});
