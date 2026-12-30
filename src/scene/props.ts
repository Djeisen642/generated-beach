import * as THREE from "three";
import { PROP_LIMITS, WORLD_CONFIG } from "../constants";
import { sampleShorelineZ, sampleTerrainHeight } from "../procedural/terrainHeight";
import { createRng } from "../procedural/rng";
import type { BeachConfig } from "../types";
import type { QualityProfile } from "./deviceProfile";

export interface CoastalProps {
  readonly update: (elapsedTime: number) => void;
  readonly dispose: () => void;
}

export function createCoastalProps(
  scene: THREE.Scene,
  config: BeachConfig,
  _textures: unknown,
  _profile: QualityProfile,
): CoastalProps {
  const rng = createRng(config.seed + 9999);
  const disposables: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const meshes: THREE.Object3D[] = [];

  const halfW = WORLD_CONFIG.terrainWidth * 0.5 * 0.9;
  const shoreZ = sampleShorelineZ(0, config);

  // ── Dune grass tufts (instanced) ─────────────────────────────────────────
  const grassCount = config.props.grassTuftCount;
  const grassGeo = new THREE.ConeGeometry(0.08, 0.55, 5);
  disposables.push(grassGeo);
  const grassMat = new THREE.MeshStandardMaterial({
    color: config.biomePalette.grassBaseColor,
    roughness: 0.9,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  materials.push(grassMat);

  const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, grassCount);
  grassMesh.castShadow = false;
  grassMesh.receiveShadow = true;
  let placed = 0;
  for (let i = 0; i < grassCount * 3 && placed < grassCount; i++) {
    const x = rng.range(-halfW * 0.85, halfW * 0.85);
    const zOff = rng.range(10, WORLD_CONFIG.terrainMaxZ - 4);
    const z = shoreZ + zOff;
    const y = sampleTerrainHeight(x, z, config);
    if (y < 0.3) continue;

    const dm = new THREE.Matrix4();
    dm.makeRotationY(rng.range(0, Math.PI * 2));
    dm.setPosition(x, y + 0.22, z);
    const scale = rng.range(0.6, 1.4);
    dm.scale(new THREE.Vector3(scale, scale + rng.range(0, 0.4), scale));
    grassMesh.setMatrixAt(placed, dm);
    placed++;
  }
  grassMesh.count = placed;
  grassMesh.instanceMatrix.needsUpdate = true;
  scene.add(grassMesh);
  meshes.push(grassMesh);

  // ── Seabirds ─────────────────────────────────────────────────────────────
  const birdGeo = new THREE.BufferGeometry();
  const bverts = new Float32Array([0, 0, 0, -0.5, 0.05, 0.1, 0.5, 0.05, 0.1]);
  birdGeo.setAttribute("position", new THREE.BufferAttribute(bverts, 3));
  birdGeo.setIndex([0, 1, 2]);
  birdGeo.computeVertexNormals();
  disposables.push(birdGeo);

  const birdMat = new THREE.MeshStandardMaterial({
    color: "#d8d8d8",
    roughness: 0.7,
    side: THREE.DoubleSide,
  });
  materials.push(birdMat);

  const birds: {
    mesh: THREE.Mesh;
    phase: number;
    speed: number;
    radius: number;
    height: number;
  }[] = [];
  for (let i = 0; i < config.props.seabirdCount; i++) {
    const mesh = new THREE.Mesh(birdGeo, birdMat);
    const height = rng.range(
      PROP_LIMITS.seabirdHeightMin,
      PROP_LIMITS.seabirdHeightMax,
    );
    const radius = rng.range(
      PROP_LIMITS.seabirdDistanceMin,
      PROP_LIMITS.seabirdDistanceMax,
    );
    const phase = rng.range(0, Math.PI * 2);
    const speed = rng.range(0.08, 0.18);
    mesh.position.set(
      Math.cos(phase) * radius * 0.6,
      height,
      Math.sin(phase) * radius * 0.3 - 80,
    );
    scene.add(mesh);
    meshes.push(mesh);
    birds.push({ mesh, phase, speed, radius, height });
  }

  const update = (t: number) => {
    // Grass sway.
    const dummy = new THREE.Matrix4();
    for (let i = 0; i < placed; i++) {
      grassMesh.getMatrixAt(i, dummy);
      const pos = new THREE.Vector3();
      pos.setFromMatrixPosition(dummy);
      const sway = Math.sin(t * 1.4 + pos.x * 0.3) * 0.04;
      dummy.makeRotationZ(sway);
      dummy.setPosition(pos);
      grassMesh.setMatrixAt(i, dummy);
    }
    grassMesh.instanceMatrix.needsUpdate = true;

    // Bird glide.
    for (const b of birds) {
      const a = b.phase + t * b.speed;
      b.mesh.position.set(
        Math.cos(a) * b.radius * 0.6,
        b.height + Math.sin(t * 0.4 + b.phase) * 0.8,
        Math.sin(a) * b.radius * 0.3 - 80,
      );
      b.mesh.rotation.y = -a + Math.PI * 0.5;
      // Wing flap.
      const flap = Math.sin(t * 2.2 + b.phase) * 0.18;
      b.mesh.rotation.z = flap;
    }
  };

  return {
    update,
    dispose: () => {
      for (const g of disposables) g.dispose();
      for (const m of materials) m.dispose();
      for (const m of meshes) scene.remove(m);
    },
  };
}
