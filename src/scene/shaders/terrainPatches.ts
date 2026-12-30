import * as THREE from 'three';
import { SHARED_TERRAIN_GLSL } from '../../procedural/terrainHeight';
import type { BeachConfig } from '../../types';
import { SKY_MATH_GLSL } from './skyShaders';

// Injects wetness, caustics, and foam-sheen into MeshStandardMaterial via onBeforeCompile.
export function patchBeachTerrainMaterial(
  material: THREE.MeshStandardMaterial,
  config: BeachConfig,
  sharedTerrainUniforms: Record<string, { value: number }>,
): Record<string, { value: unknown }> {
  const primaryWave = config.waves[0];
  const secondaryWave = config.waves[1];
  const primaryWaveK = (Math.PI * 2) / primaryWave.wavelength;
  const secondaryWaveK = (Math.PI * 2) / secondaryWave.wavelength;
  const extraUniforms: Record<string, { value: unknown }> = {
    ...sharedTerrainUniforms,
    uTime: { value: 0 },
    uSwashRunup: { value: config.swashRunup },
    uSwashWave0: {
      value: new THREE.Vector4(
        primaryWave.dirX,
        primaryWave.dirZ,
        primaryWaveK,
        primaryWave.phase,
      ),
    },
    uSwashWave1: {
      value: new THREE.Vector4(
        secondaryWave.dirX,
        secondaryWave.dirZ,
        secondaryWaveK,
        secondaryWave.phase,
      ),
    },
    uSwashOmega: {
      value: new THREE.Vector2(
        primaryWave.speed * primaryWaveK,
        secondaryWave.speed * secondaryWaveK,
      ),
    },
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
      uniform vec4 uSwashWave1;
      uniform vec2 uSwashOmega;
      uniform vec3  uSandWetColor;
      uniform vec3  uSunDir;
      varying vec3  vTerrainWorldPos;
      varying float vTerrainDist;

      ${SHARED_TERRAIN_GLSL}
      ${SKY_MATH_GLSL}
    ` + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>

      float shoreZ = sampleShorelineZ(vTerrainWorldPos.x);
      float shoreDist = vTerrainWorldPos.z - shoreZ;
      float runupOffset = swashRunupOffset(
        vTerrainWorldPos.x,
        shoreZ,
        uTime,
        uSwashRunup,
        uSwashWave0,
        uSwashOmega.x,
        uSwashWave1,
        uSwashOmega.y
      );
      float wetEdgeDistance = shoreDist - runupOffset;
      float wetness = 1.0 - smoothstep(-0.75, 2.0, wetEdgeDistance);
      wetness *= 1.0 - smoothstep(0.28, 0.78, vTerrainWorldPos.y);

      // Clearcoat sheen: wet sand acts like a glossy mirror near the shoreline.
      // A dark stain alone is wrong — the gloss is what reads as wet.
      diffuseColor.rgb = mix(diffuseColor.rgb, uSandWetColor, wetness * 0.68);

      // Animated underwater caustics on submerged sand.
      float cA = skyNoise(vTerrainWorldPos.xz * 3.8 + vec2(uTime * 0.16, -uTime * 0.12));
      float cB = skyNoise(vTerrainWorldPos.xz * 5.3 - vec2(uTime * 0.11, uTime * 0.17));
      float caustic = pow(1.0 - abs(cA - cB), 5.0)
                    * (1.0 - smoothstep(-0.5, 0.0, vTerrainWorldPos.y))
                    * max(uSunDir.y, 0.1)
                    * (1.0 - smoothstep(60.0, 120.0, vTerrainDist));
      diffuseColor.rgb += vec3(0.18, 0.28, 0.22) * caustic * 0.35;
      `,
    ).replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, 0.06, wetness * 0.72);
      `,
    );
  };

  return extraUniforms;
}
