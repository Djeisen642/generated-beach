import { describe, it, expect } from 'vitest';
import { generateBeachConfig } from '../src/procedural/beachConfig';
import {
  sampleTerrainHeight,
  sampleTerrainNormal,
  sampleShorelineZ,
  sampleDepth,
} from '../src/procedural/terrainHeight';

const config = generateBeachConfig(0xdeadbeef);

describe('sampleShorelineZ', () => {
  it('returns finite values across the terrain width', () => {
    for (let x = -120; x <= 120; x += 10) {
      const z = sampleShorelineZ(x, config);
      expect(isFinite(z)).toBe(true);
    }
  });

  it('is continuous — no jumps larger than 2m per 1m step', () => {
    for (let x = -119; x < 120; x++) {
      const a = sampleShorelineZ(x, config);
      const b = sampleShorelineZ(x + 1, config);
      expect(Math.abs(b - a)).toBeLessThan(2);
    }
  });
});

describe('sampleTerrainHeight', () => {
  it('offshore seabed is below sea level', () => {
    const shoreZ = sampleShorelineZ(0, config);
    for (let z = shoreZ - 20; z >= shoreZ - 100; z -= 10) {
      const h = sampleTerrainHeight(0, z, config);
      expect(h).toBeLessThan(0);
    }
  });

  it('dry berm is above sea level', () => {
    const shoreZ = sampleShorelineZ(0, config);
    // Well inland of the shore.
    const h = sampleTerrainHeight(0, shoreZ + 20, config);
    expect(h).toBeGreaterThan(0);
  });

  it('returns finite values everywhere', () => {
    for (let x = -120; x <= 120; x += 15) {
      for (let z = -60; z <= 70; z += 15) {
        const h = sampleTerrainHeight(x, z, config);
        expect(isFinite(h)).toBe(true);
      }
    }
  });
});

describe('sampleTerrainNormal', () => {
  it('always returns a unit-length upward-facing normal', () => {
    for (let x = -120; x <= 120; x += 20) {
      for (let z = -60; z <= 70; z += 20) {
        const n = sampleTerrainNormal(x, z, config);
        const len = Math.hypot(n.x, n.y, n.z);
        expect(len).toBeCloseTo(1, 2);
        expect(n.y).toBeGreaterThan(0);
      }
    }
  });
});

describe('sampleDepth', () => {
  it('depth is positive offshore and negative inland', () => {
    const shoreZ = sampleShorelineZ(0, config);
    expect(sampleDepth(0, shoreZ - 30, config)).toBeGreaterThan(0);
    expect(sampleDepth(0, shoreZ + 20, config)).toBeLessThan(0);
  });
});
