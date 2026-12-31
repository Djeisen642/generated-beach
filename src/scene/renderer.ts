import * as THREE from 'three';
import type { BeachConfig } from '../types';
import { createFrameMeter, nextPixelRatio } from './pixelRatio';
import type { QualityProfile } from './deviceProfile';

export interface BeachRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly maxAnisotropy: number;
  readonly resize: () => { width: number; height: number };
  /** Feed each frame's duration; lowers resolution if frames stay slow. */
  readonly measureFrame: (frameSeconds: number) => void;
  readonly dispose: () => void;
}

export function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(
      canvas.getContext('webgl2') ??
      canvas.getContext('webgl') ??
      canvas.getContext('experimental-webgl')
    );
  } catch {
    return false;
  }
}

export function readViewportSize(): { width: number; height: number } {
  return {
    width: window.innerWidth,
    height: window.innerHeight,
  };
}

export function createBeachRenderer(
  canvas: HTMLCanvasElement,
  config: BeachConfig,
  profile: QualityProfile,
): BeachRenderer {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    alpha: false,
  });

  let pixelRatio = Math.min(window.devicePixelRatio, profile.maxPixelRatio);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = config.skyPreset.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const maxAnisotropy = Math.min(
    renderer.capabilities.getMaxAnisotropy(),
    8,
  );

  const resize = () => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    renderer.setSize(width, height);
    pixelRatio = Math.min(pixelRatio, window.devicePixelRatio);
    renderer.setPixelRatio(pixelRatio);
    return { width, height };
  };

  const measureFrame = createFrameMeter((averageFrameMs) => {
    const next = nextPixelRatio(pixelRatio, averageFrameMs);
    if (next >= pixelRatio) return;
    pixelRatio = next;
    renderer.setPixelRatio(pixelRatio);
  });

  return {
    renderer,
    maxAnisotropy,
    resize,
    measureFrame,
    dispose: () => renderer.dispose(),
  };
}
