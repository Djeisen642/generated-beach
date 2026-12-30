import { describe, expect, it } from 'vitest';
import { WORLD_CONFIG } from '../src/constants';
import { swashPhaseOffsetCpu, swashShapeCpu } from '../src/scene/ocean';

describe('swashShapeCpu', () => {
  it('holds the run-up longer on retreat than it takes to push ashore', () => {
    const twoPi = Math.PI * 2;
    const shortlyAfterPushBegins = swashShapeCpu(0.84 * twoPi);
    const shortlyAfterPeak = swashShapeCpu(0.58 * twoPi);

    expect(shortlyAfterPeak).toBeGreaterThan(shortlyAfterPushBegins);
  });

  it('retains most of the run-up partway through the retreat', () => {
    const twoPi = Math.PI * 2;
    const crest = swashShapeCpu(0.72 * twoPi);
    const draining = swashShapeCpu(0.36 * twoPi);

    expect(draining / crest).toBeGreaterThan(0.65);
  });

  it('aligns the swash peak with incoming crests at the reference breaker distance', () => {
    const peakPhase = WORLD_CONFIG.swashPeakCycle * Math.PI * 2;
    for (const [wavelength, dirX, dirZ] of [
      [18, 0.3, Math.sqrt(0.91)],
      [26, -0.5, Math.sqrt(0.75)],
    ]) {
      const waveNumber = (Math.PI * 2) / wavelength;
      const directionLength = Math.hypot(dirX, dirZ);
      const crestPhaseAtShore =
        Math.PI / 2 +
        waveNumber * (dirZ / directionLength) * WORLD_CONFIG.swashBreakerDistance;

      expect(swashShapeCpu(crestPhaseAtShore + swashPhaseOffsetCpu(waveNumber, dirX, dirZ)))
        .toBeCloseTo(swashShapeCpu(peakPhase));
    }
  });
});
