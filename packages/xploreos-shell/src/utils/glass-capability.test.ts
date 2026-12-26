import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isLowSpecForGlass, shouldReduceTransparency } from './glass-capability.js';

describe('glass-capability low-spec detector & manual override', () => {
  it('keeps frosted glass active on a 4-thread / 16 GB Intel Iris 6100 MacBook Pro (i5-5257U)', () => {
    const signals = {
      renderer: 'Mesa Intel(R) Iris(R) Graphics 6100 (BDW GT3)',
      hardwareConcurrency: 4,
      deviceMemoryGb: 8,
      memoryTotalMb: 16384,
      cpuTempC: 58,
      prefersReducedTransparency: false,
    };
    assert.equal(isLowSpecForGlass(signals), false);
    assert.equal(shouldReduceTransparency('auto', signals), false);
  });

  it('flags software/virtual/legacy GPU renderers for reduced transparency', () => {
    for (const renderer of [
      'llvmpipe (LLVM 18.1.6, 256 bits)',
      'Google SwiftShader',
      'Mesa/X.org - virgl (virtio-gpu)',
      'VMware SVGA II Adapter',
      'Intel(R) HD Graphics 3000',
      'Intel(R) HD Graphics 400 (BSW)',
      'Broadcom VideoCore IV HW',
    ]) {
      assert.equal(
        isLowSpecForGlass({ renderer, hardwareConcurrency: 4, memoryTotalMb: 8192 }),
        true,
        `Expected ${renderer} to trigger low-spec fallback`
      );
    }
  });

  it('flags <=2 CPU threads, <=4.5 GB RAM, >=88C thermal throttle, or prefersReducedTransparency', () => {
    assert.equal(isLowSpecForGlass({ hardwareConcurrency: 2, memoryTotalMb: 8192 }), true);
    assert.equal(isLowSpecForGlass({ hardwareConcurrency: 4, memoryTotalMb: 4096 }), true);
    assert.equal(isLowSpecForGlass({ hardwareConcurrency: 4, deviceMemoryGb: 4 }), true);
    // Real telemetry memoryTotalMb overrides coarse browser deviceMemoryGb bucket
    assert.equal(isLowSpecForGlass({ hardwareConcurrency: 4, deviceMemoryGb: 4, memoryTotalMb: 8192 }), false);
    assert.equal(isLowSpecForGlass({ hardwareConcurrency: 4, memoryTotalMb: 16384, cpuTempC: 89 }), true);
    assert.equal(isLowSpecForGlass({ hardwareConcurrency: 8, memoryTotalMb: 16384, prefersReducedTransparency: true }), true);
  });

  it('honors manual GlassBlurMode overrides (on vs off vs auto)', () => {
    const lowSpec = { renderer: 'llvmpipe', hardwareConcurrency: 2, memoryTotalMb: 2048 };
    const highSpec = { renderer: 'Mesa Intel(R) Iris(R) Graphics 6100', hardwareConcurrency: 4, memoryTotalMb: 16384 };

    assert.equal(shouldReduceTransparency('on', lowSpec), false);
    assert.equal(shouldReduceTransparency('off', highSpec), true);
    assert.equal(shouldReduceTransparency('auto', lowSpec), true);
    assert.equal(shouldReduceTransparency('auto', highSpec), false);
  });
});
