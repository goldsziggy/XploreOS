import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import type { AppManifest, GameMediaType } from '@xploreos/shared';
import { GamePackageSpecSchema } from '@xploreos/shared';
import { BUNDLED_STARTER_GAMES } from '../starter-seed.js';
import { buildSanList, certIsIosCompliant, certMatchesSans, describeCertificate, regenerateTls } from './tls.js';
import { isPublicAdminPath } from './admin-auth.js';
import { certSansIncludeTailscale, parseTailscaleStatusJson, TailscaleService } from './tailscale.js';
import {
  BUILTIN_GAME_PACKAGES,
  detectMediaType,
  GameSaveSlotStore,
  synthesizeGamePackage,
} from './game-packaging.js';
import {
  classifyGamepadVendor,
  GamepadService,
  isLikelyGamepadDevice,
  isValidBluetoothMac,
  parseBluetoothctlDevices,
  parseBluetoothctlInfo,
} from './gamepads.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../../../..');

const TWELVE_BUILTIN_SLUGS = [
  'lunchbox-lab',
  'spell-o-matic',
  'clockwork-bug-bot',
  'pie-patrol',
  'keyboard-meadow',
  'greenhollow',
  'supply-galley',
  'dispatch-desk',
  'torque-contraptions',
  'token-loom',
  'prompt-foundry',
  'verification-bureau',
  'tenfold',
  'glyphkin',
];

test('all 12 built-in XploreOS games synthesize validated GamePackageSpec with manuals & controls', () => {
  for (const slug of TWELVE_BUILTIN_SLUGS) {
    const app = BUNDLED_STARTER_GAMES.find((g) => g.slug === slug);
    assert.ok(app, `Missing bundled manifest for ${slug}`);
    assert.ok(BUILTIN_GAME_PACKAGES[slug], `Missing hand-authored package for ${slug}`);

    const spec = synthesizeGamePackage(app);
    const parsed = GamePackageSpecSchema.safeParse(spec);
    assert.equal(parsed.success, true, `Schema failed for ${slug}`);
    assert.ok(spec.frontCoverUrl.startsWith('/assets/'), `${slug} frontCoverUrl`);
    assert.ok(spec.backScreenshots.length >= 1, `${slug} backScreenshots`);
    assert.ok(spec.controlsMap.length >= 3, `${slug} controlsMap`);
    assert.ok(spec.manualPages.length >= 3 && spec.manualPages.length <= 4, `${slug} manualPages count`);
    assert.equal(spec.cachedOffline, true, `${slug} cachedOffline`);
  }
  assert.equal(synthesizeGamePackage(BUNDLED_STARTER_GAMES.find((g) => g.slug === 'pie-patrol')!).mediaType, 'snes-cart');
});

test('synthesizeGamePackage detects and generates specs across all 7 console and media types', () => {
  const cases: Array<{ manifest: AppManifest; expected: GameMediaType; platformHint?: string }> = [
    {
      expected: 'snes-cart',
      manifest: {
        slug: 'super-mario-world-snes',
        title: 'Super Mario World',
        subtitle: 'SNES Classic',
        runner: 'retro',
        economyTier: 'play',
        iconUrl: '/assets/icon-launchpad.jpg',
        visible: true,
        earnCoinsPer15Min: 0,
        dailyEarnCap: 0,
        maxMilestoneCoinsPerHour: 0,
        unlockCostCoins: 20,
        sessionBlockMinutes: 15,
        retro: { engine: 'snes', mediaPath: '/var/lib/xploreos/roms/smw.sfc' },
      },
    },
    {
      expected: 'nes-cart',
      manifest: {
        slug: 'kirby-adventure',
        title: "Kirby's Adventure",
        subtitle: '8-Bit NES Cartridge',
        runner: 'retro',
        economyTier: 'play',
        iconUrl: '/assets/icon-launchpad.jpg',
        visible: true,
        earnCoinsPer15Min: 0,
        dailyEarnCap: 0,
        maxMilestoneCoinsPerHour: 0,
        unlockCostCoins: 20,
        sessionBlockMinutes: 15,
        retro: { engine: 'nes', mediaPath: '/var/lib/xploreos/roms/kirby.nes' },
      },
    },
    {
      expected: 'gba-cart',
      manifest: {
        slug: 'yoshi-island-gba',
        title: "Yoshi's Island Advance",
        subtitle: 'Game Boy Advance',
        runner: 'retro',
        economyTier: 'play',
        iconUrl: '/assets/icon-launchpad.jpg',
        visible: true,
        earnCoinsPer15Min: 0,
        dailyEarnCap: 0,
        maxMilestoneCoinsPerHour: 0,
        unlockCostCoins: 20,
        sessionBlockMinutes: 15,
        retro: { engine: 'gba', mediaPath: '/var/lib/xploreos/roms/yoshi.gba' },
      },
    },
    {
      expected: 'n64-cart',
      manifest: {
        slug: 'mario-kart-64',
        title: 'Mario Kart 64',
        subtitle: 'Nintendo 64',
        runner: 'retro',
        economyTier: 'play',
        iconUrl: '/assets/icon-launchpad.jpg',
        visible: true,
        earnCoinsPer15Min: 0,
        dailyEarnCap: 0,
        maxMilestoneCoinsPerHour: 0,
        unlockCostCoins: 20,
        sessionBlockMinutes: 15,
        retro: { engine: 'n64', mediaPath: '/var/lib/xploreos/roms/mk64.z64' },
      },
    },
    {
      expected: 'genesis-cart',
      manifest: {
        slug: 'sonic-2-genesis',
        title: 'Sonic the Hedgehog 2',
        subtitle: 'Sega Genesis',
        runner: 'retro',
        economyTier: 'play',
        iconUrl: '/assets/icon-launchpad.jpg',
        visible: true,
        earnCoinsPer15Min: 0,
        dailyEarnCap: 0,
        maxMilestoneCoinsPerHour: 0,
        unlockCostCoins: 20,
        sessionBlockMinutes: 15,
        retro: { engine: 'genesis', mediaPath: '/var/lib/xploreos/roms/sonic2.md' },
      },
    },
    {
      expected: 'cd-jewel',
      manifest: {
        slug: 'jumpstart-2nd-grade',
        title: 'JumpStart 2nd Grade',
        subtitle: '1996 Interactive CD-ROM',
        runner: 'retro',
        economyTier: 'learn',
        iconUrl: '/assets/icon-launchpad.jpg',
        visible: true,
        earnCoinsPer15Min: 15,
        dailyEarnCap: 60,
        maxMilestoneCoinsPerHour: 45,
        unlockCostCoins: 0,
        sessionBlockMinutes: 15,
        retro: { engine: 'dosbox-x-win95', mediaPath: '/var/lib/xploreos/roms/jumpstart2.iso' },
      },
    },
    {
      expected: 'xplore-module',
      manifest: {
        slug: 'custom-nature-lab',
        title: 'Backyard Bird Lab',
        subtitle: 'Sideloaded HTML5 Study App',
        runner: 'webapp',
        economyTier: 'learn',
        iconUrl: '/assets/icon-launchpad.jpg',
        visible: true,
        earnCoinsPer15Min: 15,
        dailyEarnCap: 60,
        maxMilestoneCoinsPerHour: 45,
        unlockCostCoins: 0,
        sessionBlockMinutes: 15,
        webapp: { mode: 'local-bundle', entryUrl: '/apps/custom-nature-lab/index.html', allowedDomains: [] },
      },
    },
  ];

  for (const tc of cases) {
    assert.equal(detectMediaType(tc.manifest, tc.platformHint ? { platform: tc.platformHint } : undefined), tc.expected);
    const spec = synthesizeGamePackage(tc.manifest);
    assert.equal(spec.mediaType, tc.expected);
    assert.ok(spec.manualPages.length >= 3, `${tc.expected} manualPages`);
    assert.ok(spec.controlsMap.length >= 3, `${tc.expected} controlsMap`);
    assert.ok(spec.featureBullets.length >= 2, `${tc.expected} featureBullets`);
    assert.equal(GamePackageSpecSchema.safeParse(spec).success, true);
  }
});

test('GameSaveSlotStore isolates slots per child profile, stores WebP thumbnails, and blocks traversal', async () => {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'xploreos-slots-'));
  try {
    const store = new GameSaveSlotStore(tmpRoot);
    const tinyPngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR42mP8z8BQzwAEjDAGNzYAAIoaB/5yQ7uPAAAAAElFTkSuQmCC';

    const created = await store.upsertSlot('child-a', 'supply-galley', {
      slotId: 'slot-1',
      label: 'Bakery Quest',
      summary: 'Medium tier · 6 rounds cleared',
      playMinutes: 12,
      tier: 'medium',
      thumbnailBase64: `data:image/png;base64,${tinyPngBase64}`,
    });

    assert.equal(created.slotId, 'slot-1');
    assert.ok(created.thumbnailUrl?.includes('/api/kid/games/supply-galley/slots/slot-1/thumb'));

    const thumbPath = await store.resolveThumbnailPath('child-a', 'supply-galley', 'slot-1');
    assert.ok(thumbPath && thumbPath.endsWith('slot-1.webp'));
    const bytes = await fs.readFile(thumbPath!);
    assert.equal(bytes.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(bytes.subarray(8, 12).toString('ascii'), 'WEBP');

    // Sibling profile isolation
    const siblingSlots = await store.listSlots('child-b', 'supply-galley');
    assert.equal(siblingSlots.length, 0);

    // Path traversal rejection
    await assert.rejects(() => store.listSlots('../etc', 'supply-galley'));
    await assert.rejects(() => store.upsertSlot('child-a', '../../passwd', { label: 'bad' }));

    // Delete cleanup
    const deleted = await store.deleteSlot('child-a', 'supply-galley', 'slot-1');
    assert.equal(deleted, true);
    assert.equal((await store.listSlots('child-a', 'supply-galley')).length, 0);
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
});

test('all 4 ElevenLabs packaging foley Ogg Opus clips exist, start with OggS, and are <= 8 KB', async () => {
  const dir = path.join(REPO_ROOT, 'packages', 'xploreos-shell', 'public', 'assets', 'sfx', 'packaging');
  const expected = ['box-flap-open.ogg', 'jewel-case-open.ogg', 'manual-page-turn.ogg', 'cart-insert-clunk.ogg'];
  for (const name of expected) {
    const file = path.join(dir, name);
    const buf = await fs.readFile(file);
    assert.ok(buf.length > 512 && buf.length <= 8192, `${name} size ${buf.length} out of bounds (<= 8KB)`);
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'OggS', `${name} must have valid OggS header`);
  }
});

test('OS udev rules, BlueZ main.conf, and kernel modules cover USB & Bluetooth 8BitDo gamepads', async () => {
  const udev = await fs.readFile(path.join(REPO_ROOT, 'os/etc/udev/rules.d/71-xploreos-gamepads.rules'), 'utf-8');
  assert.match(udev, /2dc8/, 'udev must cover 8BitDo USB VID 2dc8');
  assert.match(udev, /2DC8:/, 'udev must cover 8BitDo Bluetooth HID VID 2DC8');
  assert.match(udev, /ID_INPUT_JOYSTICK/, 'udev must cover generic joystick devices');
  assert.match(udev, /uaccess/, 'udev must grant uaccess for unprivileged kid session');

  const bluez = await fs.readFile(path.join(REPO_ROOT, 'os/etc/bluetooth/main.conf'), 'utf-8');
  assert.match(bluez, /ClassicBondedOnly\s*=\s*false/, 'BlueZ must allow 8BitDo classic reconnects');
  assert.match(bluez, /Experimental\s*=\s*true/, 'BlueZ must expose controller battery percentage');
  assert.match(bluez, /AutoEnable\s*=\s*true/, 'BlueZ must auto-enable controller on boot');

  const mods = await fs.readFile(path.join(REPO_ROOT, 'os/etc/modules-load.d/xploreos-gamepads.conf'), 'utf-8');
  for (const m of ['uinput', 'uhid', 'joydev', 'xpad', 'hid_nintendo', 'btusb']) {
    assert.match(mods, new RegExp(`^${m}$`, 'm'), `modules-load must include ${m}`);
  }
});

test('GamepadService classifies 8BitDo modes, parses BlueZ output, validates MACs, and pairs cleanly in mock mode', async () => {
  assert.equal(isValidBluetoothMac('E4:17:D8:11:22:33'), true);
  assert.equal(isValidBluetoothMac('E4:17:D8; rm -rf /'), false);

  assert.equal(classifyGamepadVendor('8BitDo Pro 2', '2dc8').vendor, '8BitDo');
  assert.equal(classifyGamepadVendor('Pro Controller', '057e').modeHint, 'Switch Mode');
  assert.equal(classifyGamepadVendor('Xbox Wireless Controller', '045e').modeHint, 'X-Input');

  assert.equal(isLikelyGamepadDevice('8BitDo SN30 Pro', null, null), true);
  assert.equal(isLikelyGamepadDevice('Unknown Pad', 'input-gaming', null), true);
  assert.equal(isLikelyGamepadDevice('Living Room TV', 'video-display', null), false);

  const parsedDevs = parseBluetoothctlDevices(
    'Device E4:17:D8:AA:BB:CC 8BitDo Pro 2\nDevice 11:22:33:44:55:66 Neighbor Phone\n'
  );
  assert.equal(parsedDevs.length, 2);
  assert.equal(parsedDevs[0].mac, 'E4:17:D8:AA:BB:CC');

  const parsedInfo = parseBluetoothctlInfo(
    'E4:17:D8:AA:BB:CC',
    [
      'Device E4:17:D8:AA:BB:CC (public)',
      '  Name: 8BitDo Pro 2',
      '  Alias: 8BitDo Pro 2',
      '  Icon: input-gaming',
      '  Paired: yes',
      '  Trusted: yes',
      '  Connected: yes',
      '  Battery Percentage: 0x5c (92)',
    ].join('\n')
  );
  assert.equal(parsedInfo.connected, true);
  assert.equal(parsedInfo.batteryPercent, 92);
  assert.equal(parsedInfo.icon, 'input-gaming');

  const svc = new GamepadService();
  if (process.platform !== 'linux') {
    const scanState = await svc.startScan();
    assert.equal(scanState.scanning, true);
    assert.ok(scanState.discovered.some((d) => d.name.includes('8BitDo')));

    const pairRes = await svc.pairAndConnect('E4:17:D8:AA:BB:CC');
    assert.equal(pairRes.ok, true);
    assert.equal(pairRes.state.connectedCount, 1);

    const badPair = await svc.pairAndConnect('not-a-mac');
    assert.equal(badPair.ok, false);
  }
  svc.dispose();
});

test('dual-stack TLS SANs, Tailscale IPv4+IPv6 parsing, shields-up=false, public /api/admin/health & loose rp_filter', async () => {
  assert.equal(isPublicAdminPath('/api/admin/health', 'GET'), true);
  assert.equal(isPublicAdminPath('/api/admin/overview', 'GET'), false);

  const sysctl = await fs.readFile(path.join(REPO_ROOT, 'os/etc/sysctl.d/90-xploreos-net.conf'), 'utf-8');
  assert.match(sysctl, /net\.ipv4\.conf\.all\.rp_filter\s*=\s*2/);
  assert.match(sysctl, /net\.ipv4\.conf\.default\.rp_filter\s*=\s*2/);

  const sans = buildSanList({
    lanIp: '192.168.1.156',
    lanIps: ['192.168.1.156', '2001:db8::42'],
    tailscaleIp: '100.88.12.34',
    tailscaleIpv6: 'fd7a:115c:a1e0::1234',
    tailscaleDns: 'xploreos.taila3fb2f.ts.net',
  });
  for (const expected of [
    'DNS:localhost',
    'DNS:xploreos',
    'DNS:xploreos.local',
    'IP:127.0.0.1',
    'IP:::1',
    'IP:192.168.1.156',
    'IP:100.88.12.34',
    'IP:fd7a:115c:a1e0::1234',
    'DNS:xploreos.taila3fb2f.ts.net',
  ]) {
    assert.ok(sans.includes(expected), `Expected SAN ${expected} in ${sans.join(', ')}`);
  }

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xploreos-tls-ds-'));
  try {
    const mat = await regenerateTls(tmpDir, {
      lanIp: '192.168.1.156',
      tailscaleIp: '100.88.12.34',
      tailscaleIpv6: 'fd7a:115c:a1e0::1234',
      tailscaleDns: 'xploreos.taila3fb2f.ts.net',
    });
    const info = describeCertificate(mat.cert);
    assert.equal(certIsIosCompliant(mat.cert), true, 'TLS cert must satisfy Apple iOS <=398d + serverAuth EKU');
    assert.equal(certMatchesSans(mat.cert, sans.filter((s) => s !== 'IP:2001:db8::42')), true);
    assert.equal(
      certSansIncludeTailscale(
        info.sans,
        '100.88.12.34',
        'xploreos.taila3fb2f.ts.net',
        'fd7a:115c:a1e0::1234'
      ),
      true
    );
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }

  const parsed = parseTailscaleStatusJson(
    JSON.stringify({
      BackendState: 'Running',
      Self: {
        TailscaleIPs: ['100.88.12.34', 'fd7a:115c:a1e0::1234'],
        DNSName: 'xploreos.taila3fb2f.ts.net.',
      },
    }),
    8443
  );
  assert.equal(parsed.connected, true);
  assert.equal(parsed.tailnetIp, '100.88.12.34');
  assert.equal(parsed.tailnetIpv6, 'fd7a:115c:a1e0::1234');
  assert.equal(parsed.magicDnsName, 'xploreos.taila3fb2f.ts.net');

  const capturedCalls: string[][] = [];
  const tsSvc = new TailscaleService({
    platform: 'linux',
    binaryExists: (p) => p === '/usr/bin/tailscale',
    execRunner: async (_cmd, args) => {
      capturedCalls.push(args);
      if (args[0] === 'is-active') return { exitCode: 0, stdout: 'active\n', stderr: '', timedOut: false };
      if (args[0] === 'status') {
        return {
          exitCode: 0,
          stdout: JSON.stringify({
            BackendState: 'Running',
            Self: { TailscaleIPs: ['100.88.12.34', 'fd7a:115c:a1e0::1234'], DNSName: 'xploreos.tail.ts.net.' },
          }),
          stderr: '',
          timedOut: false,
        };
      }
      return { exitCode: 0, stdout: '', stderr: '', timedOut: false };
    },
  });
  await tsSvc.bringUp({ authKey: 'tskey-auth-mock-only' });
  const upCall = capturedCalls.find((a) => a[0] === 'up');
  assert.ok(upCall, 'Expected tailscale up invocation');
  assert.ok(upCall!.includes('--shields-up=false'), 'Expected --shields-up=false');
  assert.ok(upCall!.includes('--advertise-routes='), 'Expected --advertise-routes=');
  assert.ok(upCall!.includes('--accept-routes=false'), 'Expected --accept-routes=false');
});
