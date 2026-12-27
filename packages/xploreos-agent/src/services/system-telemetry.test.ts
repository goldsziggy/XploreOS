import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  SystemTelemetryService,
  parseVgaSwitcherooDgpuOff,
  readLinuxHwmonSensors,
} from './system-telemetry.js';

function writeFile(filePath: string, content: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

// ============================================================================
// 1. Linux hwmon & vgaswitcheroo sensor parsing
// ============================================================================

test('readLinuxHwmonSensors prefers coretemp max over broken -128 C applesmc thermistors and reads all fans', async () => {
  const root = makeTempDir('xplore-hwmon-');
  try {
    const hwmonRoot = path.join(root, 'hwmon');
    const platformRoot = path.join(root, 'platform-missing');
    const thermalRoot = path.join(root, 'thermal-missing');
    const vgaPath = path.join(root, 'vgaswitcheroo-switch');

    // hwmon3 = applesmc with broken -128000 thermistors + valid ambient + 2 fans in manual mode
    const smcDir = path.join(hwmonRoot, 'hwmon3');
    writeFile(path.join(smcDir, 'name'), 'applesmc\n');
    writeFile(path.join(smcDir, 'temp1_input'), '-128000\n');
    writeFile(path.join(smcDir, 'temp2_input'), '-128000\n');
    writeFile(path.join(smcDir, 'temp3_input'), '31000\n');
    writeFile(path.join(smcDir, 'fan1_input'), '1350\n');
    writeFile(path.join(smcDir, 'fan1_min'), '1299\n');
    writeFile(path.join(smcDir, 'fan1_max'), '6199\n');
    writeFile(path.join(smcDir, 'pwm1_enable'), '1\n');
    writeFile(path.join(smcDir, 'fan2_input'), '2050\n');
    writeFile(path.join(smcDir, 'fan2_min'), '2000\n');
    writeFile(path.join(smcDir, 'fan2_max'), '6200\n');
    writeFile(path.join(smcDir, 'pwm2_enable'), '1\n');

    // hwmon2 = battery sensor (must NOT override coretemp)
    const batDir = path.join(hwmonRoot, 'hwmon2');
    writeFile(path.join(batDir, 'name'), 'BAT0\n');
    writeFile(path.join(batDir, 'temp1_input'), '29000\n');

    // hwmon4 = coretemp (Package id 0 + Core 0 + Core 1)
    const coreDir = path.join(hwmonRoot, 'hwmon4');
    writeFile(path.join(coreDir, 'name'), 'coretemp\n');
    writeFile(path.join(coreDir, 'temp1_label'), 'Package id 0\n');
    writeFile(path.join(coreDir, 'temp1_input'), '43000\n');
    writeFile(path.join(coreDir, 'temp2_label'), 'Core 0\n');
    writeFile(path.join(coreDir, 'temp2_input'), '42000\n');
    writeFile(path.join(coreDir, 'temp3_label'), 'Core 1\n');
    writeFile(path.join(coreDir, 'temp3_input'), '48200\n');

    writeFile(
      vgaPath,
      '0:IGD:+:Pwr:0000:00:02.0\n1:DIS: :Off:0000:01:00.0\n'
    );

    const res = await readLinuxHwmonSensors({
      hwmonRoot,
      platformRoot,
      thermalRoot,
      vgaSwitcherooPath: vgaPath,
    });

    assert.equal(res.cpuTempC, 48.2);
    assert.deepEqual(res.fanRpms, [1350, 2050]);
    assert.equal(res.fanRpm, 2050);
    assert.equal(res.fanMinRpm, 1299);
    assert.equal(res.fanMaxRpm, 6200);
    assert.equal(res.fanControlActive, true);
    assert.equal(res.dgpuPoweredOff, true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('readLinuxHwmonSensors detects SMC auto mode, legacy platform applesmc, and never reads applesmc temp as CPU', async () => {
  const root = makeTempDir('xplore-hwmon-legacy-');
  try {
    const hwmonRoot = path.join(root, 'hwmon');
    const platformRoot = path.join(root, 'applesmc.768');
    const thermalRoot = path.join(root, 'thermal-missing');
    const vgaPath = path.join(root, 'vgaswitcheroo-switch');

    // Only applesmc with broken -128 C and ambient 35 C, NO coretemp
    const smcDir = path.join(hwmonRoot, 'hwmon1');
    writeFile(path.join(smcDir, 'name'), 'applesmc\n');
    writeFile(path.join(smcDir, 'temp1_input'), '-128000\n');
    writeFile(path.join(smcDir, 'temp2_input'), '35000\n');

    // Legacy platform fan files
    writeFile(path.join(platformRoot, 'fan1_input'), '6200\n');
    writeFile(path.join(platformRoot, 'fan1_min'), '1299\n');
    writeFile(path.join(platformRoot, 'fan1_max'), '6199\n');
    writeFile(path.join(platformRoot, 'fan1_manual'), '0\n');

    writeFile(
      vgaPath,
      '0:IGD:+:Pwr:0000:00:02.0\n1:DIS: :Pwr:0000:01:00.0\n'
    );

    const resAuto = await readLinuxHwmonSensors({
      hwmonRoot,
      platformRoot,
      thermalRoot,
      vgaSwitcherooPath: vgaPath,
    });

    assert.equal(resAuto.cpuTempC, null);
    assert.deepEqual(resAuto.fanRpms, [6200]);
    assert.equal(resAuto.fanControlActive, false);
    assert.equal(resAuto.dgpuPoweredOff, false);

    // Switch legacy fan1_manual to 1
    writeFile(path.join(platformRoot, 'fan1_manual'), '1\n');
    const resManual = await readLinuxHwmonSensors({
      hwmonRoot,
      platformRoot,
      thermalRoot,
      vgaSwitcherooPath: path.join(root, 'nonexistent-vga'),
    });
    assert.equal(resManual.fanControlActive, true);
    assert.equal(resManual.dgpuPoweredOff, true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('parseVgaSwitcherooDgpuOff handles single-GPU, DIS Off, DynOff, and active DIS Pwr', () => {
  assert.equal(parseVgaSwitcherooDgpuOff(null), true);
  assert.equal(parseVgaSwitcherooDgpuOff('0:IGD:+:Pwr:0000:00:02.0\n'), true);
  assert.equal(
    parseVgaSwitcherooDgpuOff('0:IGD:+:Pwr:0000:00:02.0\n1:DIS: :Off:0000:01:00.0\n'),
    true
  );
  assert.equal(
    parseVgaSwitcherooDgpuOff('0:IGD:+:Pwr:0000:00:02.0\n1:DIS: :DynOff:0000:01:00.0\n'),
    true
  );
  assert.equal(
    parseVgaSwitcherooDgpuOff('0:IGD:+:Pwr:0000:00:02.0\n1:DIS: :Pwr:0000:01:00.0\n'),
    false
  );
});

// ============================================================================
// 2. SystemTelemetryService thermal profile read/write & snapshot integration
// ============================================================================

test('SystemTelemetryService reads/writes thermal profiles, invalidates cache, and populates thermal telemetry', async () => {
  const root = makeTempDir('xplore-thermal-cfg-');
  const configPath = path.join(root, 'etc', 'xploreos', 'thermal.json');
  try {
    const svc = new SystemTelemetryService({
      thermalConfigPath: configPath,
      isLinux: false,
    });

    // Missing config defaults to balanced
    assert.equal(await svc.readThermalProfile(), 'balanced');

    const initial = await svc.getThermalTelemetry();
    assert.equal(initial.thermalProfile, 'balanced');
    assert.equal(initial.cpuTempC, 45.5);
    assert.deepEqual(initial.fanRpms, [1300]);
    assert.equal(initial.fanMinRpm, 1299);
    assert.equal(initial.fanMaxRpm, 6199);
    assert.equal(initial.fanControlActive, true);
    assert.equal(initial.dgpuPoweredOff, true);

    // Populate snapshot cache, then mutate profile to quiet
    const snap1 = await svc.collect();
    assert.equal(snap1.thermal?.thermalProfile, 'balanced');

    const quietThermal = await svc.setThermalProfile('quiet');
    assert.equal(quietThermal.thermalProfile, 'quiet');
    assert.equal(await svc.readThermalProfile(), 'quiet');

    const onDisk = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
      profile: string;
      updatedAt: string;
    };
    assert.equal(onDisk.profile, 'quiet');
    assert.ok(typeof onDisk.updatedAt === 'string' && onDisk.updatedAt.length > 0);

    // Snapshot cache must have been invalidated
    const snap2 = await svc.collect();
    assert.equal(snap2.thermal?.thermalProfile, 'quiet');
    assert.deepEqual(snap2.thermal?.fanRpms, [1300]);

    // Switch to cool and verify round-trip across a fresh service instance
    await svc.setThermalProfile('cool');
    const svc2 = new SystemTelemetryService({
      thermalConfigPath: configPath,
      isLinux: false,
    });
    assert.equal(await svc2.readThermalProfile(), 'cool');

    // Invalid profile rejected by Zod schema
    await assert.rejects(
      async () => svc.setThermalProfile('turbo' as unknown as 'cool')
    );

    // Corrupt JSON falls back safely to balanced on a fresh instance
    writeFile(configPath, '{not valid json');
    const svc3 = new SystemTelemetryService({
      thermalConfigPath: configPath,
      isLinux: false,
    });
    assert.equal(await svc3.readThermalProfile(), 'balanced');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// ============================================================================
// 3. Python verification of os/runners/xploreos-fand.py
// ============================================================================

test('os/runners/xploreos-fand.py is pure ASCII and passes curve, hysteresis, and failsafe release tests', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
  const scriptPath = path.join(repoRoot, 'os/runners/xploreos-fand.py');
  const rawBytes = fs.readFileSync(scriptPath);
  for (let i = 0; i < rawBytes.length; i += 1) {
    assert.ok(
      rawBytes[i] <= 0x7f,
      `Non-ASCII byte 0x${rawBytes[i].toString(16)} at offset ${i}`
    );
  }

  const pyCode = [
    'import importlib.util, json, os, sys, tempfile',
    'script_path = sys.argv[1]',
    'spec = importlib.util.spec_from_file_location("xploreos_fand", script_path)',
    'mod = importlib.util.module_from_spec(spec)',
    'sys.modules["xploreos_fand"] = mod',
    'spec.loader.exec_module(mod)',
    '',
    '# 1. Profile thresholds & pure curve evaluation (13-inch 1299..6199 & 15-inch 2000..6200)',
    'assert set(mod.PROFILES.keys()) == {"quiet", "balanced", "cool"}',
    'assert mod.compute_target_rpm(43.0, 1299, 6199, "balanced", None) == 1299',
    'assert mod.compute_target_rpm(60.0, 1299, 6199, "balanced", None) == 1299',
    'assert mod.compute_target_rpm(62.0, 1299, 6199, "quiet", None) == 1299',
    'assert mod.compute_target_rpm(52.0, 2000, 6200, "cool", None) == 2000',
    '',
    '# Midpoint of gentle ramp (balanced high_temp=75 -> min + 0.35 * span = 3014)',
    'balanced_high = mod.compute_target_rpm(75.0, 1299, 6199, "balanced", None)',
    'assert balanced_high == 3014, f"expected 3014 got {balanced_high}"',
    'quiet_67 = mod.compute_target_rpm(67.0, 1299, 6199, "quiet", None)',
    'balanced_67 = mod.compute_target_rpm(67.0, 1299, 6199, "balanced", None)',
    'cool_67 = mod.compute_target_rpm(67.0, 1299, 6199, "cool", None)',
    'assert 1299 < quiet_67 < balanced_67 < cool_67 < 6199, (quiet_67, balanced_67, cool_67)',
    '',
    '# Steeper ramp between high_temp and max_temp, max_rpm at >= max_temp',
    'balanced_82 = mod.compute_target_rpm(82.0, 1299, 6199, "balanced", None)',
    'assert balanced_high < balanced_82 < 6199',
    'assert mod.compute_target_rpm(88.0, 1299, 6199, "balanced", None) == 6199',
    'assert mod.compute_target_rpm(84.0, 1299, 6199, "cool", None) == 6199',
    'assert mod.compute_target_rpm(None, 1299, 6199, "quiet", 1299) == 6199',
    'assert mod.compute_target_rpm(90.0, 1299, 6199, "quiet", 1299) == 6199',
    '',
    '# 2. Hysteresis & slew-rate smoothing (no hunting on 1-2 C dip)',
    'held_1c = mod.compute_target_rpm(74.0, 1299, 6199, "balanced", 3014)',
    'assert held_1c == 3014, f"expected hold at 3014 on 1C dip, got {held_1c}"',
    'held_2c = mod.compute_target_rpm(73.0, 1299, 6199, "balanced", 3014)',
    'assert held_2c == 3014, f"expected hold at 3014 on 2C dip, got {held_2c}"',
    'step_down = mod.compute_target_rpm(50.0, 1299, 6199, "balanced", 4500)',
    'assert 1299 < step_down < 4500, f"expected smooth step down, got {step_down}"',
    'step_up = mod.compute_target_rpm(82.0, 1299, 6199, "balanced", 1299)',
    'assert 1299 < step_up < balanced_82, f"expected smooth ramp up, got {step_up}"',
    '',
    '# 3. Failsafe trigger (>= 90 C or None) and hysteresis clear (< 82 C)',
    'assert mod.is_failsafe_temp(89.9, False) is False',
    'assert mod.is_failsafe_temp(90.0, False) is True',
    'assert mod.is_failsafe_temp(None, False) is True',
    'assert mod.is_failsafe_temp(85.0, True) is True',
    'assert mod.is_failsafe_temp(82.0, True) is True',
    'assert mod.is_failsafe_temp(81.9, True) is False',
    '',
    '# 4. Mock sysfs discovery + coretemp filtering + release_to_hardware_auto (hwmon & platform)',
    'with tempfile.TemporaryDirectory() as tmp:',
    '    hwmon = os.path.join(tmp, "hwmon")',
    '    smc = os.path.join(hwmon, "hwmon3")',
    '    core = os.path.join(hwmon, "hwmon4")',
    '    os.makedirs(smc); os.makedirs(core)',
    '    open(os.path.join(smc, "name"), "w").write("applesmc\\n")',
    '    open(os.path.join(smc, "temp1_input"), "w").write("-128000\\n")',
    '    open(os.path.join(smc, "fan1_input"), "w").write("6200\\n")',
    '    open(os.path.join(smc, "fan1_min"), "w").write("1299\\n")',
    '    open(os.path.join(smc, "fan1_max"), "w").write("6199\\n")',
    '    open(os.path.join(smc, "fan1_target"), "w").write("6199\\n")',
    '    open(os.path.join(smc, "pwm1_enable"), "w").write("2\\n")',
    '    open(os.path.join(core, "name"), "w").write("coretemp\\n")',
    '    open(os.path.join(core, "temp1_label"), "w").write("Package id 0\\n")',
    '    open(os.path.join(core, "temp1_input"), "w").write("43000\\n")',
    '    open(os.path.join(core, "temp2_label"), "w").write("Core 0\\n")',
    '    open(os.path.join(core, "temp2_input"), "w").write("46500\\n")',
    '    assert mod.read_coretemp_max_c(hwmon) == 46.5',
    '    fans = mod.discover_applesmc_fans(hwmon, os.path.join(tmp, "no-platform"))',
    '    assert len(fans) == 1 and fans[0].interface == "hwmon"',
    '    assert mod.apply_fan_target(fans[0], 1299) is True',
    '    assert open(os.path.join(smc, "pwm1_enable")).read().strip() == "1"',
    '    assert open(os.path.join(smc, "fan1_target")).read().strip() == "1299"',
    '    assert mod.release_to_hardware_auto(fans) is True',
    '    assert open(os.path.join(smc, "fan1_target")).read().strip() == "6199"',
    '    assert open(os.path.join(smc, "pwm1_enable")).read().strip() == "2"',
    '',
    '    # Legacy platform interface',
    '    plat = os.path.join(tmp, "applesmc.768")',
    '    os.makedirs(plat)',
    '    open(os.path.join(plat, "fan1_input"), "w").write("2000\\n")',
    '    open(os.path.join(plat, "fan1_min"), "w").write("2000\\n")',
    '    open(os.path.join(plat, "fan1_max"), "w").write("6200\\n")',
    '    open(os.path.join(plat, "fan1_output"), "w").write("2000\\n")',
    '    open(os.path.join(plat, "fan1_manual"), "w").write("0\\n")',
    '    pfans = mod.discover_applesmc_fans(os.path.join(tmp, "no-hwmon"), plat)',
    '    assert len(pfans) == 1 and pfans[0].interface == "platform"',
    '    assert mod.apply_fan_target(pfans[0], 2400) is True',
    '    assert open(os.path.join(plat, "fan1_manual")).read().strip() == "1"',
    '    assert open(os.path.join(plat, "fan1_output")).read().strip() == "2400"',
    '    assert mod.release_to_hardware_auto(pfans) is True',
    '    assert open(os.path.join(plat, "fan1_output")).read().strip() == "6200"',
    '    assert open(os.path.join(plat, "fan1_manual")).read().strip() == "0"',
    '',
    '    # load_profile config handling',
    '    cfg_path = os.path.join(tmp, "thermal.json")',
    '    assert mod.load_profile(cfg_path) == "balanced"',
    '    open(cfg_path, "w").write(json.dumps({"profile": "quiet"}))',
    '    assert mod.load_profile(cfg_path) == "quiet"',
    '    open(cfg_path, "w").write(json.dumps({"profile": "invalid"}))',
    '    assert mod.load_profile(cfg_path) == "balanced"',
    '',
    '    # Cached coretemp path discovery & event-based wait (no 0.25s busy sleep)',
    '    src_text = open(script_path, "r", encoding="ascii").read()',
    '    assert "threading.Event" in src_text',
    '    assert "time.sleep(0.25)" not in src_text',
    '    cached_paths = mod.discover_coretemp_inputs(hwmon)',
    '    assert len(cached_paths) == 2',
    '    assert mod.read_coretemp_max_c(hwmon, sensor_paths=cached_paths) == 46.5',
    '',
    '    # CLI --check dry run leaves hardware untouched',
    '    rc = mod.main(["--check", "--hwmon-root", hwmon, "--config", cfg_path])',
    '    assert rc == 0',
    '    assert open(os.path.join(smc, "pwm1_enable")).read().strip() == "2"',
    'print("OK")',
  ].join('\n');

  const pyBin = process.platform === 'win32' ? 'python' : 'python3';
  const out = spawnSync(pyBin, ['-B', '-c', pyCode, scriptPath], {
    encoding: 'utf8',
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
  });
  if (out.error && (out.error as NodeJS.ErrnoException).code === 'ENOENT') {
    assert.fail(`Python executable (${pyBin}) not found`);
  }
  assert.equal(out.status, 0, out.stderr || out.stdout || 'python xploreos-fand verification failed');
  assert.ok(out.stdout.includes('OK'), `unexpected python output: ${out.stdout}`);
});
