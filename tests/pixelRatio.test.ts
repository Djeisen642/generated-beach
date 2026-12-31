import { describe, expect, it } from 'vitest';
import { createFrameMeter, nextPixelRatio } from '../src/scene/pixelRatio';

describe('adaptive resolution', () => {
  it('keeps the resolution while frames are fast enough', () => {
    expect(nextPixelRatio(2, 16.7)).toBe(2);
  });

  it('steps down when frames are slow, never below 1', () => {
    expect(nextPixelRatio(2, 40)).toBe(1.75);
    expect(nextPixelRatio(1.1, 40)).toBe(1);
  });

  it('averages a window of frames and ignores stalls', () => {
    const windows: number[] = [];
    const measure = createFrameMeter((ms) => windows.push(ms), 3);
    [0.02, 5, 0.03, 0.04].forEach(measure);
    expect(windows).toHaveLength(1);
    expect(windows[0]).toBeCloseTo(30);
  });
});
