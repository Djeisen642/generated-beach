import * as THREE from 'three';
import { CAMERA_CONFIG } from '../constants';
import { sampleShorelineZ, sampleTerrainHeight } from '../procedural/terrainHeight';
import type { BeachConfig } from '../types';

export interface BeachCameraSystem {
  readonly camera: THREE.PerspectiveCamera;
  readonly resize: (width: number, height: number) => void;
  readonly update: (elapsedTime: number) => void;
  readonly dispose: () => void;
}

export function createBeachCamera(
  config: BeachConfig,
  width: number,
  height: number,
): BeachCameraSystem {
  const { camera: cfg } = config;

  const fovDeg = height > width
    ? Math.min(CAMERA_CONFIG.maxFovDeg, cfg.baseFovDeg + CAMERA_CONFIG.portraitFovBoostDeg)
    : cfg.baseFovDeg;

  const camera = new THREE.PerspectiveCamera(fovDeg, width / height, CAMERA_CONFIG.nearPlane, CAMERA_CONFIG.farPlane);

  // Standing position on the beach, looking out to sea.
  const shoreZ = sampleShorelineZ(cfg.standingX, config);
  const standZ = shoreZ + cfg.standingZOffsetFromShore;
  const groundY = sampleTerrainHeight(cfg.standingX, standZ, config);
  const eyeY = Math.max(groundY + CAMERA_CONFIG.minClearanceMeters, groundY + CAMERA_CONFIG.eyeHeightMeters);

  camera.position.set(cfg.standingX, eyeY, standZ);

  // Face outward toward the ocean (-Z), with gentle yaw and pitch variation.
  const euler = new THREE.Euler(cfg.pitchRad, Math.PI + cfg.yawRad, 0, 'YXZ');
  camera.quaternion.setFromEuler(euler);

  const basePosition = camera.position.clone();
  const baseQuaternion = camera.quaternion.clone();

  // Respect prefers-reduced-motion.
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const resize = (w: number, h: number) => {
    camera.aspect = w / h;
    camera.fov = h > w
      ? Math.min(CAMERA_CONFIG.maxFovDeg, cfg.baseFovDeg + CAMERA_CONFIG.portraitFovBoostDeg)
      : cfg.baseFovDeg;
    camera.updateProjectionMatrix();
  };

  const update = (t: number) => {
    if (reducedMotion) return;

    const breathY  = Math.sin(t * CAMERA_CONFIG.breathFreqY * Math.PI * 2) * CAMERA_CONFIG.breathAmpY;
    const swayX    = Math.sin(t * CAMERA_CONFIG.swayFreqX * Math.PI * 2) * CAMERA_CONFIG.swayAmpX;
    const tiltRad  = Math.sin(t * CAMERA_CONFIG.tiltFreq  * Math.PI * 2) * CAMERA_CONFIG.tiltAmpRad;

    camera.position.set(
      basePosition.x + swayX,
      basePosition.y + breathY,
      basePosition.z,
    );

    const tiltQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, tiltRad));
    camera.quaternion.copy(baseQuaternion).multiply(tiltQ);
  };

  return {
    camera,
    resize,
    update,
    dispose: () => {},
  };
}
