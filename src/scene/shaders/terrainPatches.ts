import * as THREE from 'three';
import { SURF_MOTION_GLSL } from '../../procedural/surf';
import { SHARED_TERRAIN_GLSL } from '../../procedural/terrainHeight';
import type { BeachConfig } from '../../types';
import { SKY_MATH_GLSL } from './skyShaders';
import { SURF_FOAM_GLSL } from './surfFoam';

// Injects wet sand, surf foam and caustics into MeshStandardMaterial via onBeforeCompile.
export function patchBeachTerrainMaterial(
  material: THREE.MeshStandardMaterial,
  config: BeachConfig,
  sharedTerrainUniforms: Record<string, { value: number }>,
): Record<string, { value: unknown }> {
  const primaryWave = config.waves[0];
  const primaryWaveK = (Math.PI * 2) / primaryWave.wavelength;
  const extraUniforms: Record<string, { value: unknown }> = {
    ...sharedTerrainUniforms,
    uTime: { value: 0 },
    uSwashRunup: { value: config.swashRunup },
    uBigSets: {
      value: new THREE.Vector4(
        config.bigSets.span,
        config.bigSets.size,
        config.bigSets.crest,
        config.bigSets.speed,
      ),
    },
    uSwashWave0: {
      value: new THREE.Vector4(
        primaryWave.dirX,
        primaryWave.dirZ,
        primaryWaveK,
        primaryWave.phase,
      ),
    },
    uSwashOmega: { value: primaryWave.speed * primaryWaveK },
    uSandWetColor: {
      value: new THREE.Color(config.biomePalette.sandWarmColor).multiplyScalar(
        config.biomePalette.wetDarkening,
      ),
    },
    uSunDir: {
      value: new THREE.Vector3(
        config.sunDirection.x,
        config.sunDirection.y,
        config.sunDirection.z,
      ).normalize(),
    },
  };

  material.onBeforeCompile = (shader) => {
    // Inject uniforms.
    Object.entries(extraUniforms).forEach(([key, val]) => {
      shader.uniforms[key] = val as { value: unknown };
    });

    shader.vertexShader = /* glsl */`
      varying vec3 vTerrainWorldPos;
      varying float vTerrainDist;
    ` + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vTerrainWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
      vTerrainDist = length(cameraPosition - vTerrainWorldPos);
      `,
    );

    shader.fragmentShader = /* glsl */`
      uniform float uTime;
      uniform float uSwashRunup;
      uniform vec4 uSwashWave0;
      uniform float uSwashOmega;
      uniform vec3  uSandWetColor;
      uniform vec3  uSunDir;
      varying vec3  vTerrainWorldPos;
      varying float vTerrainDist;

      ${SHARED_TERRAIN_GLSL}
      ${SKY_MATH_GLSL}
      ${SURF_MOTION_GLSL}
      ${SURF_FOAM_GLSL}
    ` + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>

      vec4 surf = swashSurface(vTerrainWorldPos.xz, uTime, uSwashRunup, uSwashWave0, uSwashOmega);

      diffuseColor.rgb = mix(diffuseColor.rgb, uSandWetColor * 0.85, surf.y * 0.85);

      // Animated underwater caustics on submerged sand.
      float cA = skyNoise(vTerrainWorldPos.xz * 3.8 + vec2(uTime * 0.16, -uTime * 0.12));
      float cB = skyNoise(vTerrainWorldPos.xz * 5.3 - vec2(uTime * 0.11, uTime * 0.17));
      float caustic = pow(1.0 - abs(cA - cB), 5.0)
                    * (1.0 - smoothstep(-0.5, 0.0, vTerrainWorldPos.y))
                    * max(uSunDir.y, 0.1)
                    * (1.0 - smoothstep(60.0, 120.0, vTerrainDist));
      diffuseColor.rgb += vec3(0.18, 0.28, 0.22) * caustic * 0.35;

      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.89, 0.91), surf.x * 0.95);
      `,
    ).replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
      // Bare sand shines less than sand under water, or it flares past the water's edge.
      roughnessFactor = mix(roughnessFactor, 0.2, surf.z * mix(0.45, 0.68, surf.w));
      roughnessFactor = mix(roughnessFactor, 0.9, surf.x);
      `,
    );
  };

  return extraUniforms;
}
