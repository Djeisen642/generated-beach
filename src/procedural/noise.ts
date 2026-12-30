// Fast seeded 2D value noise with quintic interpolation.

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function hash2(ix: number, iy: number, seed: number): number {
  let h = (ix * 1619 + iy * 31337 + seed * 1013904223) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x45d9f3b);
  h ^= h >>> 16;
  return (h >>> 0) / 0x100000000;
}

export function noise2(x: number, y: number, seed = 0): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fade(fx);
  const uy = fade(fy);

  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export function fbm2(x: number, y: number, octaves: number, seed = 0, lacunarity = 2.0, gain = 0.5): number {
  let value = 0;
  let amplitude = 0.5;
  let frequency = 1.0;
  let max = 0;
  for (let i = 0; i < octaves; i++) {
    value += noise2(x * frequency, y * frequency, seed + i * 97) * amplitude;
    max += amplitude;
    amplitude *= gain;
    frequency *= lacunarity;
  }
  return value / max;
}

export function ridged2(x: number, y: number, octaves: number, seed = 0): number {
  let value = 0;
  let amplitude = 0.5;
  let frequency = 1.0;
  let max = 0;
  for (let i = 0; i < octaves; i++) {
    const n = noise2(x * frequency, y * frequency, seed + i * 97);
    value += (1 - Math.abs(n * 2 - 1)) * amplitude;
    max += amplitude;
    amplitude *= 0.5;
    frequency *= 2.0;
  }
  return value / max;
}
