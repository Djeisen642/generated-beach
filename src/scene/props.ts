import * as THREE from "three";
import { PROP_LIMITS } from "../constants";
import { createRng } from "../procedural/rng";
import type { BeachConfig } from "../types";

export interface CoastalProps {
  readonly update: (elapsedTime: number) => void;
  readonly dispose: () => void;
}

export function createCoastalProps(
  scene: THREE.Scene,
  config: BeachConfig,
): CoastalProps {
  const rng = createRng(config.seed + 9999);

  const birdGeo = new THREE.BufferGeometry();
  const bverts = new Float32Array([0, 0, 0, -0.5, 0.05, 0.1, 0.5, 0.05, 0.1]);
  birdGeo.setAttribute("position", new THREE.BufferAttribute(bverts, 3));
  birdGeo.setIndex([0, 1, 2]);
  birdGeo.computeVertexNormals();

  const birdMat = new THREE.MeshStandardMaterial({
    color: "#d8d8d8",
    roughness: 0.7,
    side: THREE.DoubleSide,
  });

  const birds = Array.from({ length: config.props.seabirdCount }, () => {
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
    return { mesh, phase, speed, radius, height };
  });

  const update = (t: number) => {
    for (const b of birds) {
      const a = b.phase + t * b.speed;
      b.mesh.position.set(
        Math.cos(a) * b.radius * 0.6,
        b.height + Math.sin(t * 0.4 + b.phase) * 0.8,
        Math.sin(a) * b.radius * 0.3 - 80,
      );
      b.mesh.rotation.y = -a + Math.PI * 0.5;
      // Wing flap.
      b.mesh.rotation.z = Math.sin(t * 2.2 + b.phase) * 0.18;
    }
  };

  return {
    update,
    dispose: () => {
      birdGeo.dispose();
      birdMat.dispose();
      for (const b of birds) scene.remove(b.mesh);
    },
  };
}
