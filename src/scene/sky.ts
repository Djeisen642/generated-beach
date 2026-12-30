import * as THREE from 'three';
import { MESH_SEGMENTS, RENDER_CONFIG, WORLD_CONFIG } from '../constants';
import type { BeachConfig } from '../types';
import type { QualityProfile } from './deviceProfile';
import { SKY_FRAGMENT_SHADER, SKY_VERTEX_SHADER } from './shaders/skyShaders';

export interface SkySystem {
  readonly skyMesh: THREE.Mesh;
  readonly sunLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  readonly environmentTarget: THREE.WebGLRenderTarget;
  readonly update: (elapsedTime: number) => void;
  readonly dispose: () => void;
}

export function createSkySystem(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  config: BeachConfig,
  profile: QualityProfile,
): SkySystem {
  const { skyPreset } = config;
  const sunDir = new THREE.Vector3(
    config.sunDirection.x,
    config.sunDirection.y,
    config.sunDirection.z,
  ).normalize();

  const uniforms = {
    uSunDir:          { value: sunDir.clone() },
    uZenithColor:     { value: new THREE.Color(skyPreset.zenithColor) },
    uHorizonColor:    { value: new THREE.Color(skyPreset.horizonColor) },
    uSunColor:        { value: new THREE.Color(skyPreset.sunColor) },
    uCloudLitColor:   { value: new THREE.Color(skyPreset.cloudLitColor) },
    uCloudShadowColor:{ value: new THREE.Color(skyPreset.cloudShadowColor) },
    uCloudCoverage:   { value: config.cloudCoverage },
    uTurbidity:       { value: skyPreset.turbidity },
    uMieStrength:     { value: skyPreset.mieStrength },
    uSunDiscGlow:     { value: skyPreset.sunDiscGlow },
    uWindDir:         { value: new THREE.Vector2(config.windDirection.x, config.windDirection.z) },
    uTime:            { value: 0 },
  };

  const skyGeo = new THREE.SphereGeometry(
    WORLD_CONFIG.skyRadius,
    MESH_SEGMENTS.skyWidth,
    MESH_SEGMENTS.skyHeight,
  );
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERTEX_SHADER,
    fragmentShader: SKY_FRAGMENT_SHADER,
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.name = 'sky-dome';
  skyMesh.renderOrder = -10;
  scene.add(skyMesh);

  scene.fog = new THREE.FogExp2(skyPreset.hazeColor, skyPreset.fogDensity);
  scene.background = new THREE.Color(skyPreset.hazeColor);

  const sunLight = new THREE.DirectionalLight(skyPreset.sunColor, skyPreset.sunIntensity);
  sunLight.position.copy(sunDir).multiplyScalar(RENDER_CONFIG.shadowSunDistance);
  sunLight.target.position.set(0, 0, 8);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
  sunLight.shadow.camera.near = RENDER_CONFIG.shadowCameraNear;
  sunLight.shadow.camera.far  = RENDER_CONFIG.shadowCameraFar;
  const half = RENDER_CONFIG.shadowFrustumSize * 0.5;
  sunLight.shadow.camera.left   = -half;
  sunLight.shadow.camera.right  =  half;
  sunLight.shadow.camera.top    =  half;
  sunLight.shadow.camera.bottom = -half;
  sunLight.shadow.bias       = RENDER_CONFIG.shadowBias;
  sunLight.shadow.normalBias = RENDER_CONFIG.shadowNormalBias;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const hemiLight = new THREE.HemisphereLight(
    skyPreset.hemiSkyColor,
    skyPreset.hemiGroundColor,
    skyPreset.hemiIntensity,
  );
  scene.add(hemiLight);

  // Bake PMREM from the sky dome for physically consistent IBL.
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();
  const bakeScene = new THREE.Scene();
  bakeScene.add(new THREE.Mesh(skyGeo, skyMat));

  const cubeTarget = new THREE.WebGLCubeRenderTarget(profile.pmremCubeSize, {
    type: THREE.HalfFloatType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
  });
  const cubeCamera = new THREE.CubeCamera(RENDER_CONFIG.pmremNear, RENDER_CONFIG.pmremFar, cubeTarget);
  cubeCamera.update(renderer, bakeScene);
  const environmentTarget = pmremGenerator.fromCubemap(cubeTarget.texture);
  scene.environment = environmentTarget.texture;
  scene.environmentIntensity = 0.82;

  cubeTarget.dispose();
  pmremGenerator.dispose();

  return {
    skyMesh,
    sunLight,
    hemiLight,
    environmentTarget,
    update: (t) => { uniforms.uTime.value = t; },
    dispose: () => {
      skyGeo.dispose();
      skyMat.dispose();
      environmentTarget.dispose();
      scene.environment = null;
    },
  };
}
