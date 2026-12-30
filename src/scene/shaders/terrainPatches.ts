import * as THREE from 'three';
import type { BeachConfig } from '../../types';
import { SKY_MATH_GLSL } from './skyShaders';

// Injects wetness, caustics, and foam-sheen into MeshStandardMaterial via onBeforeCompile.
export function patchBeachTerrainMaterial(
  material: THREE.MeshStandardMaterial,
  config: BeachConfig,
  sharedTerrainUniforms: Record<string, { value: number }>,
): Record<string, { value: unknown }> {
  const extraUniforms: Record<string, { value: unknown }> = {
    ...sharedTerrainUniforms,
    uTime: { value: 0 },
    uWetBand: { value: 0.42 },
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
      uniform float uWetBand;
      uniform vec3  uSandWetColor;
      uniform vec3  uSunDir;
      varying vec3  vTerrainWorldPos;
      varying float vTerrainDist;

      ${SKY_MATH_GLSL}
    ` + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>

      // Wet sand darkens in the swash zone (y near 0).
      float wetness = 1.0 - smoothstep(-0.08, 0.55, vTerrainWorldPos.y);
      wetness *= smoothstep(0.0, 0.6, 1.0 - wetness + 0.1);

      // Clearcoat sheen: wet sand acts like a glossy mirror near the shoreline.
      // A dark stain alone is wrong — the gloss is what reads as wet.
      float clearcoat = wetness * 0.72;
      diffuseColor.rgb = mix(diffuseColor.rgb, uSandWetColor, wetness * 0.68);
      roughnessFactor  = mix(roughnessFactor, 0.06, clearcoat);

      // Animated underwater caustics on submerged sand.
      float cA = skyNoise(vTerrainWorldPos.xz * 3.8 + vec2(uTime * 0.16, -uTime * 0.12));
      float cB = skyNoise(vTerrainWorldPos.xz * 5.3 - vec2(uTime * 0.11, uTime * 0.17));
      float caustic = pow(1.0 - abs(cA - cB), 5.0)
                    * (1.0 - smoothstep(-0.5, 0.0, vTerrainWorldPos.y))
                    * max(uSunDir.y, 0.1)
                    * (1.0 - smoothstep(60.0, 120.0, vTerrainDist));
      diffuseColor.rgb += vec3(0.18, 0.28, 0.22) * caustic * 0.35;
      `,
    );
  };

  return extraUniforms;
}
