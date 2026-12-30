import * as THREE from 'three';
import { WORLD_CONFIG } from '../constants';
import { sampleTerrainHeight, sampleTerrainNormal } from '../procedural/terrainHeight';
import type { ProceduralTextureSet } from '../textures/proceduralTextures';
import type { BeachConfig } from '../types';
import type { QualityProfile } from './deviceProfile';
import { patchBeachTerrainMaterial } from './shaders/terrainPatches';

export interface BeachTerrainSystem {
  readonly mesh: THREE.Mesh;
  readonly update: (elapsedTime: number) => void;
  readonly dispose: () => void;
}

function buildAdaptiveTerrainGeometry(
  config: BeachConfig,
  segX: number,
  segZ: number,
): THREE.BufferGeometry {
  const vertCount = (segX + 1) * (segZ + 1);
  const positions = new Float32Array(vertCount * 3);
  const normals   = new Float32Array(vertCount * 3);
  const uvs       = new Float32Array(vertCount * 2);

  const halfW = WORLD_CONFIG.terrainWidth * 0.5;
  const minZ  = WORLD_CONFIG.terrainMinZ;
  const maxZ  = WORLD_CONFIG.terrainMaxZ;

  let p3 = 0, p2 = 0;
  for (let iz = 0; iz <= segZ; iz++) {
    const vz = iz / segZ;
    const sz = Math.sign(vz * 2 - 1) * Math.pow(Math.abs(vz * 2 - 1), 1.38);
    const z  = (minZ + maxZ) * 0.5 + sz * (maxZ - minZ) * 0.5;

    for (let ix = 0; ix <= segX; ix++) {
      const vx = ix / segX;
      const sx = Math.sign(vx * 2 - 1) * Math.pow(Math.abs(vx * 2 - 1), 1.28);
      const x  = sx * halfW;

      const y = sampleTerrainHeight(x, z, config);
      const n = sampleTerrainNormal(x, z, config);

      positions[p3] = x; positions[p3 + 1] = y; positions[p3 + 2] = z;
      normals[p3]   = n.x; normals[p3 + 1] = n.y; normals[p3 + 2] = n.z;
      uvs[p2]       = (x + halfW) / WORLD_CONFIG.terrainWidth;
      uvs[p2 + 1]   = (z - minZ) / (maxZ - minZ);
      p3 += 3; p2 += 2;
    }
  }

  const indices: number[] = [];
  const row = segX + 1;
  for (let iz = 0; iz < segZ; iz++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iz * row + ix;
      const b = a + 1;
      const c = (iz + 1) * row + ix;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal',   new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv',       new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

export function createBeachTerrain(
  scene: THREE.Scene,
  config: BeachConfig,
  textures: ProceduralTextureSet,
  sharedTerrainUniforms: Record<string, { value: number }>,
  profile: QualityProfile,
): BeachTerrainSystem {
  const geometry = buildAdaptiveTerrainGeometry(config, profile.terrainSegX, profile.terrainSegZ);

  const material = new THREE.MeshStandardMaterial({
    map:          textures.sandAlbedo,
    normalMap:    textures.sandNormal,
    normalScale:  new THREE.Vector2(0.28, 0.28),
    roughnessMap: textures.sandRoughness,
    roughness:    1.0,
    metalness:    0.0,
    envMapIntensity: 0.18,
  });

  const extraUniforms = patchBeachTerrainMaterial(material, config, sharedTerrainUniforms);

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'beach-terrain';
  mesh.receiveShadow = true;
  mesh.castShadow    = false;
  scene.add(mesh);

  return {
    mesh,
    update: (t) => { (extraUniforms.uTime as { value: number }).value = t; },
    dispose: () => { geometry.dispose(); material.dispose(); },
  };
}
