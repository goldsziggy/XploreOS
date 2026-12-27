import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { isLowSpecForGlass, shouldReduceTransparency } from './glass-capability.js';

describe('glass-capability low-spec detector & manual override', () => {
  it('keeps frosted glass active on modern GPUs (Apple Silicon, Iris Xe, discrete Radeon/GeForce)', () => {
    for (const signals of [
      {
        renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)',
        cpuModel: 'Apple M2',
        hardwareConcurrency: 8,
        memoryTotalMb: 16384,
        devicePixelRatio: 2,
        cpuTempC: 48,
        prefersReducedTransparency: false,
      },
      {
        renderer: 'Mesa Intel(R) Iris(R) Xe Graphics (TGL GT2)',
        cpuModel: '11th Gen Intel(R) Core(TM) i5-1135G7',
        hardwareConcurrency: 8,
        memoryTotalMb: 16384,
        devicePixelRatio: 2,
        cpuTempC: 55,
        prefersReducedTransparency: false,
      },
      {
        renderer: 'AMD Radeon RX 6600',
        hardwareConcurrency: 6,
        memoryTotalMb: 16384,
        cpuTempC: 52,
        prefersReducedTransparency: false,
      },
    ]) {
      assert.equal(isLowSpecForGlass(signals), false, `Expected ${signals.renderer} to keep frosted glass`);
      assert.equal(shouldReduceTransparency('auto', signals), false);
    }
  });

  it('flags legacy Intel Gen7-9 iGPUs (including MacBookPro12,1 Broadwell Iris 6100) and software/virtual GPUs', () => {
    for (const renderer of [
      'Mesa Intel(R) Iris(R) Graphics 6100 (BDW GT3)',
      'ANGLE (Intel, Mesa Intel(R) Iris(R) Graphics 6100 (BDW GT3), OpenGL 4.6)',
      'Mesa Intel(R) HD Graphics 520 (SKL GT2)',
      'Mesa Intel(R) UHD Graphics 620 (KBL GT2)',
      'Mesa Intel(R) HD Graphics 4000 (IVB GT2)',
      'llvmpipe (LLVM 18.1.6, 256 bits)',
      'Google SwiftShader',
      'Mesa/X.org - virgl (virtio-gpu)',
      'VMware SVGA II Adapter',
      'Intel(R) HD Graphics 3000',
      'Intel(R) HD Graphics 400 (BSW)',
      'Broadcom VideoCore IV HW',
    ]) {
      assert.equal(
        isLowSpecForGlass({ renderer, hardwareConcurrency: 4, memoryTotalMb: 16384 }),
        true,
        `Expected ${renderer} to trigger low-spec fallback`
      );
    }
  });

  it('flags legacy mobile CPUs, <=2 threads, <=4.5 GB RAM, >=88C thermal throttle, or prefersReducedTransparency', () => {
    assert.equal(
      isLowSpecForGlass({
        cpuModel: 'Intel(R) Core(TM) i5-5257U CPU @ 2.70GHz',
        hardwareConcurrency: 4,
        memoryTotalMb: 16384,
      }),
      true
    );
    assert.equal(isLowSpecForGlass({ hardwareConcurrency: 2, memoryTotalMb: 8192 }), true);
    assert.equal(isLowSpecForGlass({ hardwareConcurrency: 4, memoryTotalMb: 4096 }), true);
    assert.equal(isLowSpecForGlass({ hardwareConcurrency: 4, deviceMemoryGb: 4 }), true);
    // Real telemetry memoryTotalMb overrides coarse browser deviceMemoryGb bucket
    assert.equal(isLowSpecForGlass({ hardwareConcurrency: 4, deviceMemoryGb: 4, memoryTotalMb: 8192 }), false);
    assert.equal(isLowSpecForGlass({ hardwareConcurrency: 4, memoryTotalMb: 16384, cpuTempC: 89 }), true);
    assert.equal(isLowSpecForGlass({ hardwareConcurrency: 8, memoryTotalMb: 16384, prefersReducedTransparency: true }), true);
  });

  it('honors manual GlassBlurMode overrides (on vs off vs auto)', () => {
    const lowSpec = {
      renderer: 'Mesa Intel(R) Iris(R) Graphics 6100 (BDW GT3)',
      cpuModel: 'Intel(R) Core(TM) i5-5257U CPU @ 2.70GHz',
      hardwareConcurrency: 4,
      memoryTotalMb: 16384,
    };
    const highSpec = {
      renderer: 'Mesa Intel(R) Iris(R) Xe Graphics (TGL GT2)',
      hardwareConcurrency: 8,
      memoryTotalMb: 16384,
    };

    assert.equal(shouldReduceTransparency('on', lowSpec), false);
    assert.equal(shouldReduceTransparency('off', highSpec), true);
    assert.equal(shouldReduceTransparency('auto', lowSpec), true);
    assert.equal(shouldReduceTransparency('auto', highSpec), false);
  });

  it('disables backdrop-filter blur and idle sprite-sheet looping under data-reduced-transparency="true"', () => {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const themeCss = fs.readFileSync(path.resolve(dir, '../styles/shell/theme-xplore.css'), 'utf8');
    const spriteCss = fs.readFileSync(path.resolve(dir, '../styles/sprite-avatar.css'), 'utf8');

    assert.match(
      themeCss,
      /\[data-visual-theme='xplore'\]\[data-reduced-transparency='true'\]\s+\.xploreos-window[\s\S]*?backdrop-filter:\s*none\s*!important/
    );
    assert.match(
      spriteCss,
      /\[data-reduced-transparency='true'\]\s+\.xplore-sprite-avatar--idle\s+\.xplore-sprite-avatar-sheet\s*\{\s*animation:\s*none;\s*\}/
    );
  });

  it('avoids full-viewport root CSS filter and mix-blend-mode readbacks in App.tsx and ShellOverlays.tsx', () => {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const appSrc = fs.readFileSync(path.resolve(dir, '../App.tsx'), 'utf8');
    const overlaysSrc = fs.readFileSync(path.resolve(dir, '../components/ShellOverlays.tsx'), 'utf8');

    assert.equal(/\bfilter\s*:/.test(appSrc), false, 'App.tsx must not apply a root viewport CSS filter');
    assert.equal(/mixBlendMode/.test(overlaysSrc), false, 'ShellOverlays.tsx must not use mix-blend-mode');
  });
});
