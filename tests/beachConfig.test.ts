import { describe, it, expect } from 'vitest';
import {
  freshBeachSeed,
  generateBeachConfig,
  seedFromQuery,
} from '../src/procedural/beachConfig';
import { SKY_MOODS, BEACH_BIOMES, WAVE_REGIMES } from '../src/constants';

const SEEDS = [0, 1, 42, 0xdeadbeef, 0x12345678, 0xabcdef01, 999999, 0xffffffff];

describe('generateBeachConfig', () => {
  it('always produces a valid SkyMood', () => {
    for (const seed of SEEDS) {
      expect(SKY_MOODS).toContain(generateBeachConfig(seed).skyMood);
    }
  });

  it('always produces a valid BeachBiome', () => {
    for (const seed of SEEDS) {
      expect(BEACH_BIOMES).toContain(generateBeachConfig(seed).biome);
    }
  });

  it('always produces a valid WaveRegime', () => {
    for (const seed of SEEDS) {
      expect(WAVE_REGIMES).toContain(generateBeachConfig(seed).waveRegime);
    }
  });

  it('sun direction is a unit vector above the horizon', () => {
    for (const seed of SEEDS) {
      const { sunDirection: d } = generateBeachConfig(seed);
      const len = Math.hypot(d.x, d.y, d.z);
      expect(len).toBeCloseTo(1, 2);
      expect(d.y).toBeGreaterThan(0);
    }
  });

  it('keeps the sun reflection within 12 degrees of the camera heading', () => {
    for (const seed of SEEDS) {
      const { camera, sunDirection } = generateBeachConfig(seed);
      const cameraHeading = -camera.yawRad;
      const sunAzimuth = Math.atan2(sunDirection.x, -sunDirection.z);
      const angularDifference = Math.atan2(
        Math.sin(sunAzimuth - cameraHeading),
        Math.cos(sunAzimuth - cameraHeading),
      );
      expect(Math.abs(angularDifference)).toBeLessThanOrEqual((12 * Math.PI) / 180 + 1e-10);
    }
  });

  it('directs the primary wave toward the camera and shore', () => {
    for (const seed of SEEDS) {
      const { camera, waves } = generateBeachConfig(seed);
      const shorewardHeading = Math.atan2(waves[0].dirX, waves[0].dirZ);
      const angularDifference = Math.atan2(
        Math.sin(shorewardHeading - camera.yawRad),
        Math.cos(shorewardHeading - camera.yawRad),
      );
      expect(Math.abs(angularDifference)).toBeLessThanOrEqual((9 * Math.PI) / 180 + 1e-10);
    }
  });

  it('brings the main wave in once per swash period, at shallow-water speed', () => {
    for (const seed of SEEDS) {
      const { waves, swashPeriod } = generateBeachConfig(seed);
      const primary = waves[0];
      expect(primary.wavelength / primary.speed).toBeCloseTo(swashPeriod);
      expect(swashPeriod).toBeGreaterThanOrEqual(5.5);
      expect(swashPeriod).toBeLessThanOrEqual(8.5);
      expect(primary.speed).toBeCloseTo(Math.sqrt(9.81), 1);
    }
  });

  it('chooses a different sky mood from the previous reload', () => {
    for (const previousMood of SKY_MOODS) {
      const seed = freshBeachSeed(previousMood);
      expect(generateBeachConfig(seed).skyMood).not.toBe(previousMood);
    }
  });

  it('reads a seed from the address and ignores anything else', () => {
    expect(seedFromQuery('?seed=3609267712')).toBe(3609267712);
    for (const query of ['', '?seed=', '?seed=-1', '?seed=abc', '?seed=4294967296']) {
      expect(seedFromQuery(query)).toBeUndefined();
    }
  });

  it('produces 6 wave components with positive finite amplitudes', () => {
    for (const seed of SEEDS) {
      const { waves } = generateBeachConfig(seed);
      expect(waves).toHaveLength(6);
      for (const w of waves) {
        expect(isFinite(w.amplitude)).toBe(true);
        expect(w.amplitude).toBeGreaterThan(0);
        expect(isFinite(w.wavelength)).toBe(true);
        expect(w.wavelength).toBeGreaterThan(0);
        expect(isFinite(w.speed)).toBe(true);
        expect(w.speed).toBeGreaterThan(0);
      }
    }
  });

  it('Gerstner steepness sum stays below self-intersection limit', () => {
    for (const seed of SEEDS) {
      const { waves } = generateBeachConfig(seed);
      const TWO_PI = Math.PI * 2;
      const sum = waves.reduce((acc, w) => {
        const k = TWO_PI / w.wavelength;
        return acc + w.steepness * k * w.amplitude;
      }, 0);
      // maxGerstnerSum = 0.88
      expect(sum).toBeLessThanOrEqual(0.88 + 0.001);
    }
  });

  it('wave dirZ is always positive (shoreward)', () => {
    for (const seed of SEEDS) {
      for (const w of generateBeachConfig(seed).waves) {
        expect(w.dirZ).toBeGreaterThan(0);
      }
    }
  });

  it('prop counts are non-negative integers', () => {
    for (const seed of SEEDS) {
      const { props } = generateBeachConfig(seed);
      for (const [key, val] of Object.entries(props)) {
        expect(Number.isInteger(val), `${key} is not an integer`).toBe(true);
        expect(val, `${key} is negative`).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('different seeds produce different configs', () => {
    const configs = SEEDS.map((s) => generateBeachConfig(s));
    const moods = configs.map((c) => c.skyMood);
    const biomes = configs.map((c) => c.biome);
    // Not all identical.
    expect(new Set(moods).size).toBeGreaterThan(1);
    expect(new Set(biomes).size).toBeGreaterThan(1);
  });

  it('same seed always produces the same config', () => {
    const a = generateBeachConfig(777);
    const b = generateBeachConfig(777);
    expect(a.skyMood).toBe(b.skyMood);
    expect(a.biome).toBe(b.biome);
    expect(a.waveRegime).toBe(b.waveRegime);
    expect(a.waves[0].amplitude).toBe(b.waves[0].amplitude);
    expect(a.shoreline.coveAmplitude).toBe(b.shoreline.coveAmplitude);
  });
});
