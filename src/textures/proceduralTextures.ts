import * as THREE from 'three';
import { TEXTURE_CONFIG } from '../constants';
import type { BeachConfig } from '../types';
import type { QualityProfile } from '../scene/deviceProfile';

export interface ProceduralTextureSet {
  readonly sandAlbedo: THREE.CanvasTexture;
  readonly sandNormal: THREE.CanvasTexture;
  readonly sandRoughness: THREE.CanvasTexture;
  readonly foam: THREE.CanvasTexture;
  readonly dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function wrapTexture(canvas: HTMLCanvasElement, anisotropy: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function rand(x: number, y: number, seed: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + seed) * 43758.5453;
  return s - Math.floor(s);
}

function noise2d(x: number, y: number, seed: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = rand(ix, iy, seed);
  const b = rand(ix + 1, iy, seed);
  const c = rand(ix, iy + 1, seed);
  const d = rand(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, seed: number, octaves = 4): number {
  let v = 0, a = 0.5, f = 1, m = 0;
  for (let i = 0; i < octaves; i++) {
    v += noise2d(x * f, y * f, seed + i * 97) * a;
    m += a; a *= 0.5; f *= 2.1;
  }
  return v / m;
}

function buildSandAlbedo(config: BeachConfig, size: number): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size);
  const pal = config.biomePalette;

  // Parse hex to rgb
  const hex = (c: string) => {
    const n = parseInt(c.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const;
  };
  const dry   = hex(pal.sandDryColor);
  const warm  = hex(pal.sandWarmColor);
  const dark  = hex(pal.sandFleckDark);
  const light = hex(pal.sandFleckLight);

  const img = ctx.createImageData(size, size);
  const seed = config.seed & 0xffff;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = x / size * 8;
      const ny = y / size * 8;

      // Large-scale warm/dry variation.
      const macro = fbm(nx * 0.5, ny * 0.5, seed, 3);
      // Medium grain clusters.
      const mid   = fbm(nx * 2.1, ny * 2.1, seed + 11, 3);
      // Fine mineral flecks.
      const fine  = noise2d(nx * 6, ny * 6, seed + 31);
      // Wind ripple streaks.
      const ripple = Math.sin(ny * 14 + fbm(nx * 0.8, ny * 0.3, seed + 7) * 3.5) * 0.5 + 0.5;

      const t1 = macro * 0.5 + mid * 0.3 + ripple * 0.2;
      let r = dry[0] + (warm[0] - dry[0]) * t1;
      let g = dry[1] + (warm[1] - dry[1]) * t1;
      let b = dry[2] + (warm[2] - dry[2]) * t1;

      // Dark flecks (olivine / shell fragment).
      const darkMask = Math.pow(Math.max(0, fine - 0.72) / 0.28, 2);
      r += (dark[0] - r) * darkMask;
      g += (dark[1] - g) * darkMask;
      b += (dark[2] - b) * darkMask;

      // Light quartz flecks.
      const lightMask = Math.pow(Math.max(0, (1 - fine) - 0.82) / 0.18, 2);
      r += (light[0] - r) * lightMask;
      g += (light[1] - g) * lightMask;
      b += (light[2] - b) * lightMask;

      const i = (y * size + x) * 4;
      img.data[i]     = Math.round(Math.max(0, Math.min(255, r)));
      img.data[i + 1] = Math.round(Math.max(0, Math.min(255, g)));
      img.data[i + 2] = Math.round(Math.max(0, Math.min(255, b)));
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function buildSandNormal(config: BeachConfig, size: number): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  const seed = (config.seed & 0xffff) + 200;
  const eps = 1 / size;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = x / size * 12;
      const ny = y / size * 12;

      const h  = fbm(nx, ny, seed, 4) * 0.6 + noise2d(nx * 3, ny * 3, seed + 5) * 0.4;
      const hx = fbm(nx + eps * 12, ny, seed, 4) * 0.6 + noise2d((nx + eps * 12) * 3, ny * 3, seed + 5) * 0.4;
      const hy = fbm(nx, ny + eps * 12, seed, 4) * 0.6 + noise2d(nx * 3, (ny + eps * 12) * 3, seed + 5) * 0.4;

      const strength = 2.5;
      const dxN = (h - hx) * strength;
      const dyN = (h - hy) * strength;
      const len = Math.hypot(dxN, 1, dyN);

      const i = (y * size + x) * 4;
      img.data[i]     = Math.round((dxN / len * 0.5 + 0.5) * 255);
      img.data[i + 1] = Math.round((dyN / len * 0.5 + 0.5) * 255);
      img.data[i + 2] = Math.round((1 / len * 0.5 + 0.5) * 255);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function buildSandRoughness(size: number, seed: number): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size);
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = x / size * 8;
      const ny = y / size * 8;
      // Dry sand ~0.88 roughness, with slight variation.
      const v = 0.82 + fbm(nx, ny, seed, 3) * 0.14;
      const val = Math.round(Math.max(0, Math.min(255, v * 255)));
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = val;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function buildFoamTexture(size: number, seed: number): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size);
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = x / size * 10;
      const ny = y / size * 10;

      // R: large bubble rafts (Voronoi-like via layered noise inversion).
      const w1 = 1 - Math.abs(noise2d(nx * 1.8, ny * 1.8, seed) * 2 - 1);
      const w2 = 1 - Math.abs(noise2d(nx * 3.5, ny * 3.5, seed + 7) * 2 - 1);
      const bubbles = Math.pow(Math.max(0, w1 * 0.6 + w2 * 0.4 - 0.2) / 0.8, 1.5);

      // G: medium froth structure.
      const froth = fbm(nx * 1.4, ny * 1.4, seed + 13, 4);

      // B: fine bubble lattice & lace detail.
      const fine  = fbm(nx * 3.2, ny * 3.2, seed + 29, 3);
      const lace  = Math.pow(Math.max(0, fine - 0.4) / 0.6, 0.6);

      const i = (y * size + x) * 4;
      img.data[i]     = Math.round(Math.min(255, bubbles * 255));
      img.data[i + 1] = Math.round(Math.min(255, froth * 255));
      img.data[i + 2] = Math.round(Math.min(255, lace * 255));
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

export function createProceduralTextures(
  config: BeachConfig,
  maxAnisotropy: number,
  _profile: QualityProfile,
): ProceduralTextureSet {
  const aniso = Math.min(maxAnisotropy, TEXTURE_CONFIG.maxAnisotropyCap);
  const seed  = config.seed & 0xffff;

  const sandAlbedoCanvas   = buildSandAlbedo(config, TEXTURE_CONFIG.sandSize);
  const sandNormalCanvas   = buildSandNormal(config, TEXTURE_CONFIG.sandSize);
  const sandRoughnessCanvas = buildSandRoughness(TEXTURE_CONFIG.sandSize, seed + 300);
  const foamCanvas         = buildFoamTexture(TEXTURE_CONFIG.foamSize, seed + 500);

  const sandAlbedo   = wrapTexture(sandAlbedoCanvas, aniso);
  const sandNormal   = wrapTexture(sandNormalCanvas, aniso);
  sandNormal.colorSpace = THREE.NoColorSpace;
  const sandRoughness = wrapTexture(sandRoughnessCanvas, 1);
  sandRoughness.colorSpace = THREE.NoColorSpace;
  const foam = wrapTexture(foamCanvas, aniso);

  sandAlbedo.repeat.set(TEXTURE_CONFIG.sandRepeatX, TEXTURE_CONFIG.sandRepeatZ);
  sandNormal.repeat.set(TEXTURE_CONFIG.sandRepeatX, TEXTURE_CONFIG.sandRepeatZ);
  sandRoughness.repeat.set(TEXTURE_CONFIG.sandRepeatX, TEXTURE_CONFIG.sandRepeatZ);

  return {
    sandAlbedo,
    sandNormal,
    sandRoughness,
    foam,
    dispose: () => {
      sandAlbedo.dispose();
      sandNormal.dispose();
      sandRoughness.dispose();
      foam.dispose();
    },
  };
}
