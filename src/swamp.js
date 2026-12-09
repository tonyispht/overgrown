// A moving window of the swamp map, as a texture for the ground shader (the swamps are a function, not a picture, so this is made as you go).
import * as THREE from 'three';
import { swampAt } from './forestmap.js';

const N = 256, STEP = 16;
export function makeSwampMap() {
  const data = new Uint8Array(N * N * 4);
  const texture = new THREE.DataTexture(data, N, N);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  const origin = new THREE.Vector2(1e9, 1e9);
  const uniforms = { swamp: { value: texture }, swOrigin: { value: origin }, swSize: { value: N } };
  let cx = 1e9, cz = 1e9;
  const rebuild = (px, pz) => {
    cx = Math.round(px / STEP) * STEP; cz = Math.round(pz / STEP) * STEP;
    origin.set(cx - N / 2, cz - N / 2);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const o = (j * N + i) * 4;
      data[o] = Math.round(swampAt(origin.x + i + 0.5, origin.y + j + 0.5) * 255);
      data[o + 3] = 255;
    }
    texture.needsUpdate = true;
  };
  return {
    uniforms,
    /** Remake the window when you have walked a fair way from its middle. Only worth doing south of the city. */
    update(px, pz) { if (pz > 20 && Math.max(Math.abs(px - cx), Math.abs(pz - cz)) > 56) rebuild(px, pz); },
    /** water depth at a point, from the same function the picture is made from */
    at: swampAt,
    reset() { cx = cz = 1e9; origin.set(1e9, 1e9); data.fill(0); texture.needsUpdate = true; },
  };
}
