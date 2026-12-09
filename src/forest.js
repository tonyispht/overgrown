// The road out of the city: the kit's asphalt tile laid along a bending centre line, going under moss and roots as it goes,
// with the kit's road signs on the verges, some of them leaning or knocked down.
// Models: "Modular kit city builder starter kit", supplied by the project owner; prepared by assets/prepare-road.mjs.
import * as THREE from 'three';
import { makeRng } from '../vendor/building-generator/src/core/rng.js';
import { EDGE } from './lots.js';
import { ROAD_Z0, ROAD_Z1, ROAD_HALF, roadX, roadYaw, depth } from './forestmap.js';
import { NOISE_GLSL } from './shared.js';
import { parseGLB, bakedMeshes } from './glb.js';
import tileBytes from '../assets/road-tile.webp';
import signsModel from '../assets/road.glb';

const TILE_LENGTH = 5.7; // metres of road per repeat of the kit's tile
const SIGN_SCALE = 2;    // the kit's signs are 1.3 m tall; make them a proper roadside height

async function bitmapTexture(bytes) {
  const texture = new THREE.Texture(await createImageBitmap(new Blob([bytes], { type: 'image/webp' })));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

export function makeForestRoad(root, seed, environment) {
  const rng = makeRng(seed, 'forest-road');
  const colliders = [];
  const group = new THREE.Group();
  root.add(group);

  // ---- the carriageway
  const STEP = 1.5, rows = Math.ceil((ROAD_Z1 - ROAD_Z0) / STEP);
  const pos = [], uv = [], across = [], idx = [];
  let run = 0, lastX = roadX(ROAD_Z0), lastZ = ROAD_Z0;
  for (let r = 0; r <= rows; r++) {
    const z = Math.min(ROAD_Z1, ROAD_Z0 + r * STEP), cx = roadX(z), yaw = roadYaw(z);
    run += Math.hypot(cx - lastX, z - lastZ); lastX = cx; lastZ = z;
    const nx = Math.cos(yaw), nz = -Math.sin(yaw); // across the road
    // the surface heaves a little, more as the roots take it
    for (const side of [-1, 1]) {
      const heave = Math.sin(z * 0.37 + side) * 0.012 * (1 + 3 * depth(z)) + 0.035;
      pos.push(cx + nx * ROAD_HALF * side, heave, z + nz * ROAD_HALF * side);
      uv.push(side < 0 ? 0 : 1, run / TILE_LENGTH);
      across.push(side < 0 ? 0 : 1);
    }
    if (r < rows) { const a = r * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('across', new THREE.Float32BufferAttribute(across, 1));
  geometry.setIndex(idx);
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, envMap: environment, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const along = { value: ROAD_Z1 - EDGE };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSpan = along;
    shader.vertexShader = 'attribute float across; varying vec3 vRoadW; varying float vAcross;\n' + shader.vertexShader
      .replace('#include <project_vertex>', '#include <project_vertex>\n vRoadW = (modelMatrix * vec4(transformed, 1.0)).xyz; vAcross = across;');
    shader.fragmentShader = 'uniform float uSpan; varying vec3 vRoadW; varying float vAcross;\n' + NOISE_GLSL + '\n' + shader.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          vec2 w = vRoadW.xz;
          float into = clamp((w.y - ${EDGE.toFixed(1)}) / uSpan, 0.0, 1.0);
          float n = noise2(w * 0.6) * 0.55 + noise2(w * 2.7) * 0.3 + noise2(w * 11.0) * 0.15;
          float across = abs(vAcross * 2.0 - 1.0);
          // the kit's asphalt, drained and dark; the lines it came with are mostly gone
          vec3 a = diffuseColor.rgb;
          float lum = dot(a, vec3(0.3, 0.59, 0.11));
          vec3 tar = mix(vec3(lum) * 0.42, vec3(0.03, 0.034, 0.033), 0.35);
          float lineBits = step(0.5, noise2(w * 3.3 + 7.0));
          tar = mix(tar, a * 0.8, clamp((lum - 0.55) * 3.0, 0.0, 1.0) * lineBits * (1.0 - into * 0.7));
          // a faded yellow dash down the middle
          float mid = 1.0 - smoothstep(0.012, 0.03, abs(vAcross - 0.5));
          float dash = step(fract(vRoadW.z * 0.25 + noise2(w * 0.2) * 0.3), 0.5);
          tar = mix(tar, vec3(0.3, 0.23, 0.07), mid * dash * step(0.45, n) * (1.0 - into * 0.6));
          // cracks and potholes
          float crack = 1.0 - smoothstep(0.0, 0.02, abs(noise2(w * 0.9 + noise2(w * 3.1) * 0.5) - 0.5));
          tar *= 1.0 - crack * 0.6;
          // the forest takes it back: from the edges inwards, and more with every metre from the city
          float take = into * 1.5 + smoothstep(0.4, 1.0, across) * 0.75 + (n - 0.5) * 0.9 - 0.18;
          float cover = smoothstep(0.35, 0.85, take + crack * 0.25);
          vec3 moss = mix(vec3(0.018, 0.026, 0.008), vec3(0.05, 0.085, 0.018), noise2(w * 5.0)) * (0.5 + noise2(w * 23.0));
          vec3 earth = vec3(0.045, 0.03, 0.016) * (0.6 + noise2(w * 17.0));
          diffuseColor.rgb = mix(tar, mix(moss, earth, step(0.72, noise2(w * 0.4 + 3.0)) * 0.7), cover);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = 0.78;');
  };
  material.customProgramCacheKey = () => 'forest-road';
  const road = new THREE.Mesh(geometry, material);
  road.receiveShadow = false;
  road.frustumCulled = false;
  group.add(road);
  bitmapTexture(tileBytes).then((map) => { material.map = map; material.needsUpdate = true; });

  // ---- the signs: where they stand is settled now (so you can bump into them), what they show once the model has loaded
  const signs = [];
  const sign = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0.2, envMap: environment, side: THREE.DoubleSide });
  sign.color.setScalar(0.55);
  const KINDS = 22;
  for (let s = EDGE + 10; s < ROAD_Z1 - 6; s += rng.range(9, 20)) {
    const side = rng() < 0.5 ? -1 : 1, off = ROAD_HALF + rng.range(0.9, 2.2);
    const z = s, cx = roadX(z), yaw = roadYaw(z);
    const x = cx + Math.cos(yaw) * off * side, zz = z - Math.sin(yaw) * off * side;
    const fate = rng();
    signs.push({
      kind: rng.int(0, KINDS - 1), x, z: zz,
      // the plate faces up or down the road; the pole stands, leans, or lies in the weeds
      turn: yaw + (rng() < 0.5 ? 0 : Math.PI) + Math.PI / 2 + rng.range(-0.4, 0.4),
      lean: fate < 0.55 ? rng.range(-0.06, 0.06) : fate < 0.88 ? rng.range(0.18, 0.5) * (rng() < 0.5 ? -1 : 1) : 1.45 * (rng() < 0.5 ? -1 : 1),
      down: fate >= 0.88,
    });
    if (fate < 0.88) colliders.push({ x, z: zz, r: 0.12, h: 2.2 });
  }
  parseGLB(signsModel).then((model) => {
    const parts = bakedMeshes(model);
    sign.map = parts[0].material.map;
    sign.needsUpdate = true;
    for (const s of signs) {
      const part = parts[s.kind % parts.length];
      const mesh = new THREE.Mesh(part.geometry, sign);
      mesh.scale.setScalar(SIGN_SCALE);
      mesh.position.set(s.x, s.down ? 0.12 : -0.05, s.z);
      mesh.rotation.set(0, s.turn, s.lean, 'YXZ');
      group.add(mesh);
    }
  }).catch((err) => console.error('the road signs failed to load', err));

  return {
    colliders,
    gleam(k) { material.envMapIntensity = k * 0.5; sign.envMapIntensity = k * 0.9; },
    dispose() { geometry.dispose(); material.dispose(); sign.dispose(); material.map?.dispose(); },
  };
}
