import { describe, expect, it } from 'vitest';
import { WAVE_REGIME_PRESETS, WORLD_CONFIG } from '../src/constants';
import { generateBeachConfig } from '../src/procedural/beachConfig';
import {
  bigness,
  crestCount,
  secondsToBigSet,
  shoreCycles,
  swashRunup,
  swashShape,
  waveDelay,
  wavePhase,
  waveRunup,
  waveSize,
} from '../src/procedural/surf';

const SEEDS = [1, 42, 999999, 0xdeadbeef];
const { calm, swell } = WAVE_REGIME_PRESETS;
const uprush = 1 - WORLD_CONFIG.swashBackwashShare;
const climbed = (from: number, to: number) => swashShape(to) - swashShape(from);

describe('swash run-up', () => {
  it('drains for longer than it takes to climb', () => {
    expect(swashShape(uprush)).toBeCloseTo(1);
    expect(1 - uprush).toBeGreaterThan(uprush);
  });

  it('rushes up fast and slows to a stop', () => {
    expect(climbed(0, uprush / 2)).toBeGreaterThan(climbed(uprush / 2, uprush - 0.001));
  });

  it('starts draining slowly and speeds up', () => {
    const third = (1 - uprush) / 3;
    const drops = [0, 1, 2].map((i) =>
      -climbed(uprush + i * third, uprush + (i + 1) * third - 0.001));
    expect(drops[1]).toBeGreaterThan(drops[0]);
    expect(drops[2]).toBeGreaterThan(drops[1]);
  });
});

describe('incoming waves', () => {
  // Phase falls with distance offshore and with time, so a crest can only move shoreward.
  it('never sends a crest back out to sea', () => {
    for (const seed of SEEDS) {
      for (const wave of generateBeachConfig(seed).waves) {
        for (let offshore = -5; offshore < 80; offshore += 0.5) {
          expect(wavePhase(3, offshore + 0.5, 4, wave)).toBeLessThan(wavePhase(3, offshore, 4, wave));
          expect(wavePhase(3, offshore, 4.1, wave)).toBeLessThan(wavePhase(3, offshore, 4, wave));
        }
      }
    }
  });

  it('counts a new wave as each crest reaches the shoreline', () => {
    const wave = generateBeachConfig(42).waves[0];
    const period = wave.wavelength / wave.speed;
    const next = Math.ceil(shoreCycles(0, 0, wave));
    const arrival = (next - shoreCycles(0, 0, wave)) * period;
    expect(Math.sin(wavePhase(0, 0, arrival, wave))).toBeCloseTo(1);
  });
});

describe('wave to wave variety', () => {
  const sizes = Array.from({ length: 200 }, (_, index) => waveSize(index, swell.bigSets));

  it('mixes small waves with the occasional much bigger one', () => {
    expect(Math.min(...sizes)).toBeLessThan(0.75);
    const big = sizes.filter((size) => size > 1.6).length;
    expect(big).toBeGreaterThan(10);
    expect(big).toBeLessThan(45);
  });

  it('brings big sets at uneven intervals, more often and bigger on a rough sea', () => {
    const peaks = (preset: typeof swell) =>
      Array.from({ length: 600 }, (_, i) => i).filter((i) => bigness(i, preset.bigSets) === 1);
    const gaps = peaks(swell).slice(1).map((peak, i) => peak - peaks(swell)[i]);
    expect(new Set(gaps).size).toBeGreaterThan(5);
    expect(peaks(swell).length).toBeGreaterThan(peaks(calm).length);
    expect(waveSize(peaks(swell)[0], swell.bigSets)).toBeGreaterThan(
      waveSize(peaks(calm)[0], calm.bigSets),
    );
  });

  it('brings a big wave in faster without folding a crest back, and on time', () => {
    for (const { bigSets } of Object.values(WAVE_REGIME_PRESETS)) {
      for (let shore = 0; shore < 30; shore += 0.05) {
        expect(crestCount(shore, 0, bigSets)).toBe(shore);
        let last = shore;
        for (let out = 0.05; out < 3; out += 0.05) {
          const count = crestCount(shore, out, bigSets);
          expect(count).toBeGreaterThan(last);
          last = count;
        }
      }
    }
    const sets = swell.bigSets;
    let peak = 0;
    while (bigness(peak, sets) !== 1) peak += 1;
    // Where that crest is, in wavelengths out, a given time before it lands.
    const crestAt = (before: number): number => {
      let [near, far] = [0, 4];
      for (let i = 0; i < 40; i++) {
        const mid = (near + far) / 2;
        if (crestCount(peak - before, mid, sets) < peak) near = mid;
        else far = mid;
      }
      return near;
    };
    expect(crestAt(0.2)).toBeGreaterThan(0.2 * 1.6);
  });

  it('can start just ahead of a big set', () => {
    for (const seed of SEEDS) {
      const { waves, bigSets } = generateBeachConfig(seed);
      const cycles = shoreCycles(2, secondsToBigSet(2, waves[0], bigSets), waves[0]);
      expect(bigness(Math.round(cycles + 1.5), bigSets)).toBeGreaterThan(0);
      expect(bigness(Math.floor(cycles), bigSets)).toBe(0);
    }
  });

  it('does not fall into a short loop', () => {
    for (let period = 1; period <= 40; period += 1) {
      const differences = sizes.slice(period).map((size, i) => Math.abs(size - sizes[i]));
      const mean = differences.reduce((sum, d) => sum + d, 0) / differences.length;
      expect(mean).toBeGreaterThan(0.08);
    }
  });

  it('varies when each wave arrives', () => {
    const delays = Array.from({ length: 50 }, (_, index) => waveDelay(index));
    expect(Math.max(...delays) - Math.min(...delays)).toBeGreaterThan(0.12);
  });

  it('lands each wave while the one before is still draining', () => {
    for (let index = 1; index < 50; index += 1) {
      const landing = index + waveDelay(index);
      expect(waveRunup(index - 1, landing, swell.bigSets)).toBeGreaterThan(0.1);
      expect(swashRunup(landing, swell.bigSets)).toBeGreaterThan(0.1);
    }
  });

  it('never jumps as one wave hands over to the next', () => {
    let previous = swashRunup(0, swell.bigSets);
    for (let cycles = 0.001; cycles < 60; cycles += 0.001) {
      const now = swashRunup(cycles, swell.bigSets);
      expect(Math.abs(now - previous)).toBeLessThan(0.02);
      previous = now;
    }
  });
});
