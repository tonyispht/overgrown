// The kit's road signs for the roadside, each on its pole. Some of them lean, some are down in the weeds.
// Models: "Modular kit city builder starter kit", supplied by the project owner; prepared by assets/prepare-road.mjs.
import * as THREE from 'three';
import { parseGLB, bakedMeshes } from './glb.js';
import signsModel from '../assets/road.glb';

export const SIGN_KINDS = 22;
const SIGN_SCALE = 2; // the kit's signs are 1.3 m tall; make them a proper roadside height

export function makeSignKit(environment) {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0.2, envMap: environment, side: THREE.DoubleSide });
  material.color.setScalar(0.55);
  let parts = null;
  const waiting = [];
  parseGLB(signsModel).then((model) => {
    parts = bakedMeshes(model);
    material.map = parts[0].material.map;
    material.needsUpdate = true;
    for (const w of waiting.splice(0)) w();
  }).catch((err) => console.error('the road signs failed to load', err));
  return {
    material,
    /** a sign mesh of the given kind (filled in when the model has loaded) */
    make(kind) {
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
      mesh.scale.setScalar(SIGN_SCALE);
      const fill = () => { mesh.geometry = parts[kind % parts.length].geometry; };
      if (parts) fill(); else waiting.push(fill);
      mesh.userData.shared = true; // the geometry belongs to the kit
      return mesh;
    },
    gleam(k) { material.envMapIntensity = k * 0.9; },
    dispose() { material.dispose(); },
  };
}
