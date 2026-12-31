import { describe, expect, it } from 'vitest';
import { WORLD_CONFIG } from '../src/constants';
import { generateBeachConfig } from '../src/procedural/beachConfig';
import { cyclesSinceArrival, swashShape, wavePhase } from '../src/procedural/surf';

const SEEDS = [1, 42, 999999, 0xdeadbeef];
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

  it('starts the run-up when a crest reaches the shoreline', () => {
    const wave = generateBeachConfig(42).waves[0];
    const period = wave.wavelength / wave.speed;
    const arrival = (1 - cyclesSinceArrival(0, 0, wave)) * period;
    expect(Math.sin(wavePhase(0, 0, arrival, wave))).toBeCloseTo(1);
    expect(swashShape(cyclesSinceArrival(0, arrival + 1e-6, wave))).toBeCloseTo(0, 3);
  });
});
