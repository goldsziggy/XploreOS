import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { computeBatteryPollTtlMs } from './system-controls.js';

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

  it('ships xploreos-compass manifest and all 9 curated Markdown skill modules', () => {
    const packDir = 'packages/xploreos-agent/skill-packs/xploreos-compass';
    assertNonEmptyFile(path.join(packDir, 'manifest.json'));
    const manifest = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, packDir, 'manifest.json'), 'utf8'));
    assert.equal(manifest.id, 'xploreos-compass');
    assert.equal(manifest.version, '1.0.0');
    assert.equal(manifest.modules.length, 9);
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
      'packages/xploreos-shell/src/apps/compass-classroom/CompassClassroom.tsx',
      'packages/xploreos-shell/src/apps/compass-classroom/TeacherStagePane.tsx',
      'packages/parent-dashboard/src/components/TeacherVoiceSettingsCard.tsx',
      'packages/parent-dashboard/src/components/ClassroomLiveCoachCard.tsx',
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

  it('ships XploreOS Plymouth watermark overlay assets and fast/race-free cold-boot systemd configs', () => {
    const plymouthDir = 'os/usr/share/plymouth/themes/xploreos';
    assertNonEmptyFile(path.join(plymouthDir, 'watermark.png'));
    assertNonEmptyFile(path.join(plymouthDir, 'system-logo-white.png'));
    assertNonEmptyFile(path.join(plymouthDir, 'bgrt-override.plymouth'));
    assertNonEmptyFile(path.join(plymouthDir, 'spinner-override.plymouth'));

    const bgrtOverride = fs.readFileSync(path.join(REPO_ROOT, plymouthDir, 'bgrt-override.plymouth'), 'utf8');
    assert.match(bgrtOverride, /BackgroundStartColor=0x0e1117/i);
    assert.match(bgrtOverride, /ModuleName=two-step/);

    // launch-shell.sh must wait for loopback :4000 behind swaybg to prevent ERR_CONNECTION_REFUSED
    const launchShell = fs.readFileSync(path.join(REPO_ROOT, 'os/runners/launch-shell.sh'), 'utf8');
    assert.match(launchShell, /127\.0\.0\.1:4000\/api\/kid\/controls/);

    // BD PROCHOT guard must unlock CPU in early boot (sysinit.target), never After=multi-user.target
    const prochotUnit = fs.readFileSync(
      path.join(REPO_ROOT, 'os/etc/systemd/system/xploreos-prochot-guard.service'),
      'utf8'
    );
    assert.match(prochotUnit, /WantedBy=sysinit\.target/);
    assert.match(prochotUnit, /Before=.*sysinit\.target/);
    assert.doesNotMatch(prochotUnit, /After=multi-user\.target/);

    // Post-sleep BD PROCHOT & fan recovery must run via a real systemd resume unit,
    // never a dead /etc/systemd/system-sleep hook (which systemd-sleep ignores)
    const resumeUnit = fs.readFileSync(
      path.join(REPO_ROOT, 'os/etc/systemd/system/xploreos-prochot-resume.service'),
      'utf8'
    );
    for (const target of ['suspend.target', 'hibernate.target', 'hybrid-sleep.target', 'suspend-then-hibernate.target']) {
      assert.match(resumeUnit, new RegExp(`After=.*${target.replace('.', '\\.')}`));
      assert.match(resumeUnit, new RegExp(`WantedBy=.*${target.replace('.', '\\.')}`));
    }
    assert.match(resumeUnit, /ExecStart=\/usr\/bin\/python3 \/usr\/libexec\/xploreos\/xploreos-prochot-guard\.py/);
    assert.match(resumeUnit, /try-restart xploreos-fand\.service/);

    const containerfile = fs.readFileSync(path.join(REPO_ROOT, 'os/Containerfile'), 'utf8');
    assert.match(containerfile, /xploreos-prochot-resume\.service/);
    assert.doesNotMatch(containerfile, /\/etc\/systemd\/system-sleep\/xploreos-prochot-guard/);

    const deployLib = fs.readFileSync(path.join(REPO_ROOT, 'scripts/lib/02-systemd-units.sh'), 'utf8');
    assert.match(deployLib, /systemctl enable xploreos-prochot-resume\.service/);
    assert.doesNotMatch(deployLib, /cat\s*>\s*\/etc\/systemd\/system-sleep\/xploreos-prochot-guard/);

    const deployPs1 = fs.readFileSync(path.join(REPO_ROOT, 'scripts/deploy-live-mac.ps1'), 'utf8');
    assert.match(deployPs1, /xploreos-prochot-resume\.service/);

    // xploreos-agent.service must not block loopback :4000 on network-online.target
    const agentUnit = fs.readFileSync(
      path.join(REPO_ROOT, 'os/etc/systemd/system/xploreos-agent.service'),
      'utf8'
    );
    assert.doesNotMatch(agentUnit, /network-online\.target/);

    // first-boot-provision.sh must fast-path exit on subsequent boots before restorecon -RF
    const firstboot = fs.readFileSync(path.join(REPO_ROOT, 'os/runners/first-boot-provision.sh'), 'utf8');
    const sentinelIdx = firstboot.indexOf('if [[ -f "${SENTINEL}"');
    const restoreconIdx = firstboot.lastIndexOf('restorecon -RF');
    assert.ok(sentinelIdx > 0 && restoreconIdx > sentinelIdx, 'Expected sentinel fast-path before restorecon');
  });

  it('uses adaptive BAT0 poll TTLs to avoid ACPI EC storms while keeping low-battery checks fast', () => {
    assert.equal(
      computeBatteryPollTtlMs({ acConnected: true, batteryPresent: true, batteryStatus: 'full', batteryPercent: 100 }),
      120_000
    );
    assert.equal(
      computeBatteryPollTtlMs({ acConnected: true, batteryPresent: true, batteryStatus: 'charging', batteryPercent: 50 }),
      60_000
    );
    assert.equal(
      computeBatteryPollTtlMs({ acConnected: false, batteryPresent: true, batteryStatus: 'discharging', batteryPercent: 60 }),
      60_000
    );
    assert.equal(
      computeBatteryPollTtlMs({ acConnected: false, batteryPresent: true, batteryStatus: 'discharging', batteryPercent: 25 }),
      15_000
    );
    assert.equal(
      computeBatteryPollTtlMs({ acConnected: false, batteryPresent: true, batteryStatus: 'discharging', batteryPercent: 5 }),
      15_000
    );
  });

  it('suspends swaybar HTTP polling on Workspace 1 via Sway IPC framing', () => {
    const swaybarPath = path.join(REPO_ROOT, 'os/runners/xploreos-swaybar.py');
    const pyCode = [
      'import importlib.util, json, socket',
      `spec = importlib.util.spec_from_file_location('sb', ${JSON.stringify(swaybarPath)})`,
      'mod = importlib.util.module_from_spec(spec)',
      'spec.loader.exec_module(mod)',
      'a, b = socket.socketpair()',
      'a.sendall(mod.sway_ipc_encode(mod.SWAY_IPC_EVENT_WORKSPACE, \'{"change":"focus","current":{"num":2}}\'))',
      'frame = mod.sway_ipc_read_frame(b)',
      'a.close(); b.close()',
      'print(json.dumps({',
      '  "ws1_ipc": mod.should_poll_bar(True, 1),',
      '  "ws2_ipc": mod.should_poll_bar(True, 2),',
      '  "ws9_ipc": mod.should_poll_bar(True, 9),',
      '  "ws1_no_ipc": mod.should_poll_bar(False, 1),',
      '  "frame_type": frame[0] if frame else None,',
      '  "frame_ws": json.loads(frame[1])["current"]["num"] if frame else None,',
      '}))',
    ].join('\n');
    const pyBin = process.platform === 'win32' ? 'python' : 'python3';
    const out = spawnSync(pyBin, ['-B', '-c', pyCode], { encoding: 'utf8' });
    assert.equal(out.status, 0, out.stderr || 'python swaybar IPC test failed');
    assert.deepEqual(JSON.parse(out.stdout.trim()), {
      ws1_ipc: false,
      ws2_ipc: true,
      ws9_ipc: true,
      ws1_no_ipc: true,
      frame_type: 0x80000000,
      frame_ws: 2,
    });
  });

  it('ships Broadcom brcmfmac sleep/resume recovery, VM sysctl tuning, and clean Chromium kiosk flags', () => {
    const wifiConf = fs.readFileSync(
      path.join(REPO_ROOT, 'os/etc/NetworkManager/conf.d/90-xploreos-wifi-powersave.conf'),
      'utf8'
    );
    assert.match(wifiConf, /wifi\.powersave\s*=\s*2/);
    assert.match(wifiConf, /wifi\.scan-rand-mac-address\s*=\s*no/);

    const wifiSuspendUnit = fs.readFileSync(
      path.join(REPO_ROOT, 'os/etc/systemd/system/xploreos-wifi-suspend.service'),
      'utf8'
    );
    assert.match(wifiSuspendUnit, /Before=sleep\.target/);
    assert.match(wifiSuspendUnit, /modprobe -r brcmfmac/);

    const resumeUnit = fs.readFileSync(
      path.join(REPO_ROOT, 'os/etc/systemd/system/xploreos-prochot-resume.service'),
      'utf8'
    );
    assert.match(resumeUnit, /modprobe brcmfmac/);
    assert.match(resumeUnit, /try-restart xploreos-fand\.service\r?\n/);

    const vmSysctl = fs.readFileSync(path.join(REPO_ROOT, 'os/etc/sysctl.d/90-xploreos-vm.conf'), 'utf8');
    assert.match(vmSysctl, /vm\.swappiness\s*=\s*10/);
    assert.match(vmSysctl, /vm\.vfs_cache_pressure\s*=\s*50/);

    const fallbackSh = fs.readFileSync(
      path.join(REPO_ROOT, 'os/runners/xploreos-shell-fallback.sh'),
      'utf8'
    );
    assert.match(fallbackSh, /\/usr\/lib64\/chromium-browser\/chromium-browser/);
  });
});
