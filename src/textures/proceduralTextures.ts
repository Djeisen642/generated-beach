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
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function rand(x: number, y: number, seed: number): number {
  let hash =
    Math.imul(x | 0, 0x1f123bb5) ^
    Math.imul(y | 0, 0x5f356495) ^
    Math.imul(seed | 0, 0x6c8e9cf5);
  hash = Math.imul(hash ^ (hash >>> 15), 0x2c1b3c6d);
  hash = Math.imul(hash ^ (hash >>> 12), 0x297a2d39);
  hash ^= hash >>> 15;
  return (hash >>> 0) / 0xffffffff;
}

function wrapIndex(value: number, period: number): number {
  return ((value % period) + period) % period;
}

function periodicNoise2d(
  x: number,
  y: number,
  seed: number,
  periodX: number,
  periodY: number,
): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = rand(wrapIndex(ix, periodX), wrapIndex(iy, periodY), seed);
  const b = rand(wrapIndex(ix + 1, periodX), wrapIndex(iy, periodY), seed);
  const c = rand(wrapIndex(ix, periodX), wrapIndex(iy + 1, periodY), seed);
  const d = rand(wrapIndex(ix + 1, periodX), wrapIndex(iy + 1, periodY), seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function periodicFbm(
  x: number,
  y: number,
  seed: number,
  periodX: number,
  periodY: number,
  octaves = 4,
): number {
  let value = 0, amplitude = 0.5, frequency = 1, amplitudeSum = 0;
  for (let i = 0; i < octaves; i++) {
    value += periodicNoise2d(
      x * frequency,
      y * frequency,
      seed + i * 97,
      periodX * frequency,
      periodY * frequency,
    ) * amplitude;
    amplitudeSum += amplitude;
    amplitude *= 0.5;
    frequency *= 2;
  }
  return value / amplitudeSum;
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
      const nx = x / size * 16;
      const ny = y / size * 16;

      // Large-scale warm/dry variation.
      const macro = periodicFbm(nx, ny, seed, 16, 16, 3);
      // Medium grain clusters.
      const mid   = periodicFbm(nx * 4, ny * 4, seed + 11, 64, 64, 3);
      // Fine mineral flecks.
      const fine  = periodicFbm(nx * 24, ny * 24, seed + 31, 384, 384, 2);
      const grain = (periodicFbm(nx * 48, ny * 48, seed + 71, 768, 768, 2) - 0.5) * 1.4;
      // Wind ripple streaks.
      const ripple = periodicFbm(nx * 0.75, ny * 2, seed + 7, 12, 32, 3);

      const t1 = macro * 0.4 + mid * 0.43 + ripple * 0.17;
      let r = dry[0] + (warm[0] - dry[0]) * t1;
      let g = dry[1] + (warm[1] - dry[1]) * t1;
      let b = dry[2] + (warm[2] - dry[2]) * t1;
      r += grain;
      g += grain;
      b += grain;

      // Dark flecks (olivine / shell fragment).
      const darkMask = Math.pow(Math.max(0, fine - 0.7) / 0.3, 2) * 0.62;
      r += (dark[0] - r) * darkMask;
      g += (dark[1] - g) * darkMask;
      b += (dark[2] - b) * darkMask;

      // Light quartz flecks.
      const lightMask = Math.pow(Math.max(0, (1 - fine) - 0.78) / 0.22, 2) * 0.48;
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
      const nx = x / size * 128;
      const ny = y / size * 128;

      const step = eps * 128;
      const heightAt = (u: number, v: number): number => {
        const broad = periodicFbm(u * 0.25, v * 0.25, seed, 32, 32, 4) * 0.5;
        const grain = periodicNoise2d(u * 1.5, v * 1.5, seed + 5, 192, 192) * 0.3;
        const broadWarp = periodicFbm(u * 0.125, v * 0.0625, seed + 11, 16, 8, 3) * 3.0;
        const fineWarp = periodicFbm(u * 0.3125, v * 0.125, seed + 23, 40, 16, 3) * 2.0;
        const ripple = periodicFbm(
          u * 0.125 + broadWarp * 0.08,
          v * 0.5 + fineWarp * 0.1,
          seed + 31,
          16,
          64,
          3,
        );
        return broad + grain + ripple * 0.2;
      };

      const h = heightAt(nx, ny);
      const hx = heightAt(nx + step, ny);
      const hy = heightAt(nx, ny + step);

      const strength = 1.8;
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
      const nx = x / size * 16;
      const ny = y / size * 16;
      // Dry sand ~0.88 roughness, with slight variation.
      const v = 0.82 + periodicFbm(nx, ny, seed, 16, 16, 3) * 0.14;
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
      const w1 = 1 - Math.abs(periodicNoise2d(nx * 1.8, ny * 1.8, seed, 18, 18) * 2 - 1);
      const w2 = 1 - Math.abs(periodicNoise2d(nx * 3.5, ny * 3.5, seed + 7, 35, 35) * 2 - 1);
      const bubbles = Math.pow(Math.max(0, w1 * 0.6 + w2 * 0.4 - 0.2) / 0.8, 1.5);

      // G: medium froth structure.
      const froth = periodicFbm(nx * 1.4, ny * 1.4, seed + 13, 14, 14, 4);

      // B: fine bubble lattice & lace detail.
      const fine  = periodicFbm(nx * 3.2, ny * 3.2, seed + 29, 32, 32, 3);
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
  sandAlbedo.colorSpace = THREE.SRGBColorSpace;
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
