import { describe, it, expect } from 'vitest';
import { createRng, generateFreshSeed } from '../src/procedural/rng';

describe('createRng', () => {
  it('produces identical sequences for the same seed', () => {
    const a = createRng(42);
    const b = createRng(42);
    for (let i = 0; i < 20; i++) {
      expect(a.next()).toBe(b.next());
    }
  });

  it('produces different sequences for different seeds', () => {
    const a = createRng(1);
    const b = createRng(2);
    const seqA = Array.from({ length: 10 }, () => a.next());
    const seqB = Array.from({ length: 10 }, () => b.next());
    expect(seqA).not.toEqual(seqB);
  });

  it('range() stays within bounds over many samples', () => {
    const rng = createRng(123);
    for (let i = 0; i < 1000; i++) {
      const v = rng.range(-5, 10);
      expect(v).toBeGreaterThanOrEqual(-5);
      expect(v).toBeLessThan(10);
    }
  });

  it('int() stays within inclusive bounds', () => {
    const rng = createRng(456);
    for (let i = 0; i < 500; i++) {
      const v = rng.int(0, 3);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(3);
    }
  });

  it('pick() always returns an element from the array', () => {
    const rng = createRng(789);
    const items = ['a', 'b', 'c', 'd'] as const;
    for (let i = 0; i < 100; i++) {
      expect(items).toContain(rng.pick(items));
    }
  });

  it('chance() returns true roughly at the given probability', () => {
    const rng = createRng(999);
    let trues = 0;
    const N = 2000;
    for (let i = 0; i < N; i++) {
      if (rng.chance(0.3)) trues++;
    }
    // Allow ±5% tolerance.
    expect(trues / N).toBeGreaterThan(0.25);
    expect(trues / N).toBeLessThan(0.35);
  });

  it('signed() produces values in [-1, 1)', () => {
    const rng = createRng(321);
    for (let i = 0; i < 500; i++) {
      const v = rng.signed();
      expect(v).toBeGreaterThanOrEqual(-1);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('generateFreshSeed', () => {
  it('returns a non-negative integer', () => {
    const s = generateFreshSeed();
    expect(Number.isInteger(s)).toBe(true);
    expect(s).toBeGreaterThanOrEqual(0);
  });

  it('returns different values on successive calls', () => {
    const seeds = new Set(Array.from({ length: 20 }, () => generateFreshSeed()));
    expect(seeds.size).toBeGreaterThan(1);
  });
});
