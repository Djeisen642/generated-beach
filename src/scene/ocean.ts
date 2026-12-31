import * as THREE from "three";
import { WORLD_CONFIG } from "../constants";
import {
  breakDistance,
  shoreCycles,
  crestCount,
  swashRunup,
  wavePhase,
} from "../procedural/surf";
import type { ProceduralTextureSet } from "../textures/proceduralTextures";
import type { BeachConfig, WaveAudioFrame } from "../types";
import type { QualityProfile } from "./deviceProfile";
import {
  OCEAN_FRAGMENT_SHADER,
  OCEAN_VERTEX_SHADER,
} from "./shaders/oceanShaders";

export interface OceanSystem {
  readonly mesh: THREE.Mesh;
  readonly update: (elapsedTime: number) => WaveAudioFrame;
  readonly dispose: () => void;
}

function buildOceanGeometry(segX: number, segZ: number): THREE.BufferGeometry {
  const vertCount = (segX + 1) * (segZ + 1);
  const positions = new Float32Array(vertCount * 3);
  const halfW = WORLD_CONFIG.oceanWidth * 0.5;
  const minZ = WORLD_CONFIG.oceanMinZ;
  const maxZ = WORLD_CONFIG.oceanMaxZ;

  let ptr = 0;
  for (let iz = 0; iz <= segZ; iz++) {
    const t = iz / segZ;
    // Concentrate vertices toward the shore (high t = shore).
    const warped = 1 - Math.pow(1 - t, 2.7);
    const z = minZ + warped * (maxZ - minZ);

    for (let ix = 0; ix <= segX; ix++) {
      const vx = ix / segX;
      const sx = Math.sign(vx * 2 - 1) * Math.pow(Math.abs(vx * 2 - 1), 1.55);
      const x = sx * halfW;
      positions[ptr] = x;
      positions[ptr + 1] = 0;
      positions[ptr + 2] = z;
      ptr += 3;
    }
  }

  const indices: number[] = [];
  const row = segX + 1;
  // Near rows first, so water hidden behind a wave is never shaded.
  for (let iz = segZ - 1; iz >= 0; iz--) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iz * row + ix;
      const b = a + 1;
      const c = (iz + 1) * row + ix;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -240), 760);
  return geo;
}

export function createOceanSystem(
  scene: THREE.Scene,
  config: BeachConfig,
  textures: ProceduralTextureSet,
  sharedTerrainUniforms: Record<string, { value: number }>,
  profile: QualityProfile,
): OceanSystem {
  const geo = buildOceanGeometry(profile.oceanSegX, profile.oceanSegZ);
  const { skyPreset, biomePalette } = config;

  // Fixed per-channel Beer-Lambert absorption coefficients for realistic ocean color.
  // Red light absorbed fastest (1.6), green moderate (0.65), blue slowest (0.42)
  // This creates the natural teal→turquoise→deep blue gradient.
  const absorb = new THREE.Vector3(1.6, 0.65, 0.42);

  // Scatter color: use the shallow water color as the in-scattering contribution
  const scatter = new THREE.Color(
    biomePalette.waterShallowColor,
  ).multiplyScalar(0.35);

  const wavesA = config.waves.map(
    (w) => new THREE.Vector4(w.dirX, w.dirZ, w.amplitude, w.wavelength),
  );
  const wavesB = config.waves.map((w) => {
    const k0 = (Math.PI * 2) / w.wavelength;
    return new THREE.Vector3(w.steepness, w.speed * k0, w.phase);
  });

  const uniforms: Record<string, { value: unknown }> = {
    ...sharedTerrainUniforms,
    uTime: { value: 0 },
    uSwashRunup: { value: config.swashRunup },
    uFoamIntensity: { value: config.foamIntensity },
    uGravity: { value: WORLD_CONFIG.gravity },
    uBreakerGamma: { value: WORLD_CONFIG.breakerGamma },
    uBreakAt: { value: breakDistance(config.waves[0].amplitude) },
    uBigSets: {
      value: new THREE.Vector4(
        config.bigSets.span,
        config.bigSets.size,
        config.bigSets.crest,
        config.bigSets.speed,
      ),
    },
    uWavesA: { value: wavesA },
    uWavesB: { value: wavesB },
    uSunDir: {
      value: new THREE.Vector3(
        config.sunDirection.x,
        config.sunDirection.y,
        config.sunDirection.z,
      ).normalize(),
    },
    uZenithColor: { value: new THREE.Color(skyPreset.zenithColor) },
    uHorizonColor: { value: new THREE.Color(skyPreset.horizonColor) },
    uSunColor: { value: new THREE.Color(skyPreset.sunColor) },
    uCloudLitColor: { value: new THREE.Color(skyPreset.cloudLitColor) },
    uCloudShadowColor: { value: new THREE.Color(skyPreset.cloudShadowColor) },
    uHazeColor: { value: new THREE.Color(skyPreset.hazeColor) },
    uCloudCoverage: { value: config.cloudCoverage },
    uTurbidity: { value: skyPreset.turbidity },
    uMieStrength: { value: skyPreset.mieStrength },
    uSunDiscGlow: { value: skyPreset.sunDiscGlow },
    uFogDensity: { value: skyPreset.fogDensity },
    uWindDir: {
      value: new THREE.Vector2(config.windDirection.x, config.windDirection.z),
    },
    uAbsorb: { value: absorb },
    uScatter: { value: scatter },
    uDeepColor: { value: new THREE.Color(biomePalette.waterDeepColor) },
    uSssColor: { value: new THREE.Color(biomePalette.sssColor) },
    uSandTint: {
      value: new THREE.Color(biomePalette.sandDryColor).multiplyScalar(
        biomePalette.wetDarkening,
      ),
    },
    uFoamTex: { value: textures.foam },
    uWaveDirection: {
      value: new THREE.Vector2(config.waves[0].dirX, config.waves[0].dirZ),
    },
  };

  const material = new THREE.ShaderMaterial({
    vertexShader: OCEAN_VERTEX_SHADER,
    fragmentShader: OCEAN_FRAGMENT_SHADER,
    uniforms,
    transparent: true,
    depthWrite: true,
    side: THREE.FrontSide,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.name = "ocean-waves";
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  scene.add(mesh);

  const w0 = config.waves[0];
  const focalX = config.camera.standingX;

  const update = (t: number): WaveAudioFrame => {
    (uniforms.uTime as { value: number }).value = t;

    const shore = shoreCycles(focalX, t, w0);
    const breakPhase = wavePhase(focalX, breakDistance(w0.amplitude), t, w0);
    const out = (Math.PI / 2 - breakPhase) / (2 * Math.PI) - shore;
    const fBreak = Math.PI / 2 - 2 * Math.PI * crestCount(shore, out, config.bigSets);
    const runup = Math.min(1, swashRunup(shore, config.bigSets));
    const swellEnergy = Math.max(0, Math.min(1, 0.5 + 0.42 * Math.sin(fBreak)));
    const breakEnergy = Math.max(
      0,
      Math.min(
        1,
        Math.pow(Math.max(0, Math.sin(fBreak)), 2) * 0.78 + runup * 0.34,
      ),
    );
    const swashEnergy = Math.max(
      0,
      Math.min(1, runup * 0.85 + 0.15 * swellEnergy),
    );
    const waveStrength = Math.pow(Math.min(1, w0.amplitude / 0.48), 1.5);
    return {
      waveStrength,
      swellEnergy,
      breakerEnergy: breakEnergy,
      swashEnergy,
      runupProgress: runup,
    };
  };

  return {
    mesh,
    update,
    dispose: () => {
      geo.dispose();
      material.dispose();
    },
  };
}
