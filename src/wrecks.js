// The vehicles: one scanned wreck repainted several ways, rusted and mossed, and a few motorcycles.
// Models: "Car accident" by SenYul, CC BY-NC 4.0 (non-commercial). https://sketchfab.com/3d-models/car-accident-a128ac6a8afd48da94f67c1ffa76da56
//         "Motorcycle" by Vlad, CC BY 4.0. https://sketchfab.com/3d-models/motorcycle-d2491be97414453ea6c1f2e13b6db4a5
import * as THREE from 'three';
import nearBytes from '../assets/wreck-near.bin';
import farBytes from '../assets/wreck-far.bin';
import picture from '../assets/wreck.webp';
import bikeNear from '../assets/bike-near.bin';
import bikeFar from '../assets/bike-far.bin';
import bikeColour from '../assets/bike.webp';
import bikeMetal from '../assets/bike-metal.webp';
import bikeBumps from '../assets/bike-normal.webp';
import { NOISE_GLSL } from './shared.js';

export const SCALE = 1.25; // the scan is a little smaller than life
const PAINTS = ['#8e2a20', '#b88a22', '#1f6a6e', '#aeaca0', '#a04f1e', '#3d6130', '#26447c', '#6c7478', '#5e2646'];

/** Layout written by the assets/prepare-*.mjs scripts: counts, positions, uvs, paint mask, normals if kept, indices. */
function geometry(bytes) {
  const b = bytes.slice().buffer;
  const [verts, indices, hasNormals] = new Uint32Array(b, 0, 3);
  let o = 12;
  const take = (Type, n, pad = n) => { const a = new Type(b, o, n); o += pad * Type.BYTES_PER_ELEMENT; return a; };
  const position = take(Float32Array, verts * 3);
  const uv = take(Uint16Array, verts * 2);
  const paint = take(Uint8Array, verts, Math.ceil(verts / 4) * 4);
  const normals = hasNormals ? take(Int8Array, verts * 4) : null;
  const index = take(Uint16Array, indices);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2, true));
  g.setAttribute('paint', new THREE.BufferAttribute(paint, 1, true));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  if (normals) {
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(normals, 4), 3, 0, true));
    g.computeBoundingSphere();
    return g;
  }
  g.computeVertexNormals();
  // the scan's texture seams split vertices: give both sides the same normal so no creases show
  const normal = g.attributes.normal, shared = new Map(), key = (i) => `${position[i * 3]},${position[i * 3 + 1]},${position[i * 3 + 2]}`;
  for (let i = 0; i < verts; i++) {
    const k = key(i), n = shared.get(k) || shared.set(k, new THREE.Vector3()).get(k);
    n.x += normal.getX(i); n.y += normal.getY(i); n.z += normal.getZ(i);
  }
  shared.forEach((n) => (n.lengthSq() > 1e-12 ? n.normalize() : n.set(0, 1, 0)));
  for (let i = 0; i < verts; i++) { const n = shared.get(key(i)); normal.setXYZ(i, n.x, n.y, n.z); }
  g.computeBoundingSphere();
  return g;
}

const load = (bytes, srgb) => {
  const map = new THREE.Texture();
  map.flipY = false;
  if (srgb) map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  createImageBitmap(new Blob([bytes], { type: 'image/webp' })).then((bitmap) => { map.image = bitmap; map.needsUpdate = true; })
    .catch((e) => console.error('a vehicle picture failed to load', e));
  return map;
};

export function makeWrecks(environment) {
  const near = geometry(nearBytes), far = geometry(farBytes);
  const map = load(picture, true);

  const materials = PAINTS.map((paint) => {
    const m = new THREE.MeshStandardMaterial({ map, roughness: 0.82, metalness: 0.05, envMap: environment, side: THREE.DoubleSide });
    // centuries of sun and rain: paint drained of colour and dark
    const faded = new THREE.Color(paint), hsl = {};
    faded.getHSL(hsl);
    faded.setHSL(hsl.h, hsl.s * 0.4, hsl.l * 0.52);
    const colour = { value: faded };
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uPaint = colour;
      shader.vertexShader = 'attribute float paint; varying float vPaint; varying vec3 vOn, vUp, vCar;\n' + shader.vertexShader
        .replace('#include <project_vertex>', `#include <project_vertex>
          vPaint = paint;
          vCar = position;
          vOn = position + modelMatrix[3].xyz * 0.37; // each car rusts in its own places
          vUp = normalize(mat3(modelMatrix) * objectNormal);`);
      shader.fragmentShader = 'uniform vec3 uPaint; varying float vPaint; varying vec3 vOn, vUp, vCar;\n' + NOISE_GLSL + '\n' + shader.fragmentShader
        .replace('#include <map_fragment>', `#include <map_fragment>
          float rust, moss, glass;
          {
            vec3 scan = diffuseColor.rgb;
            float lum = dot(scan, vec3(0.2126, 0.7152, 0.0722));
            // keep the scan's dents and shading, swap its dark blue for this car's colour
            float w = vPaint;
            w *= 1.0 - smoothstep(1.7, 2.6, scan.r / max(scan.g, 0.004)) * step(0.04, scan.r); // tail lights
            w *= 1.0 - smoothstep(0.16, 0.34, lum) * 0.6; // bare metal
            // the band of windows between the bonnet and the boot
            float high = clamp((vCar.y - 0.7) / 0.25, 0.0, 1.0);
            glass = smoothstep(0.68, 0.73, vCar.y) * smoothstep(-0.04, 0.04, mix(0.72, 0.3, high) - vCar.z) * smoothstep(-0.04, 0.04, vCar.z - mix(-1.12, -0.75, high));
            w *= 1.0 - glass;
            vec3 painted = uPaint * clamp(pow(max(lum, 0.0) / 0.03, 0.38), 0.35, 1.25);
            diffuseColor.rgb = mix(scan * mix(1.0, 0.22, glass), painted, w);
            float n = noise2(vOn.xz * 3.1 + vOn.y * 2.3) * 0.65 + noise2(vOn.zy * 11.0 + vOn.x * 7.0) * 0.35;
            rust = smoothstep(0.52, 0.72, n) * (1.0 - glass);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.05, 0.012) * (0.45 + noise2(vOn.xz * 31.0 + vOn.y * 23.0)), rust * 0.9);
            moss = smoothstep(0.62, 0.8, noise2(vOn.xz * 2.2 + 5.0) * 0.7 + noise2(vOn.xz * 9.0) * 0.3 + (vUp.y - 0.7) * 0.35);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.085, 0.012) * (0.5 + noise2(vOn.xz * 40.0)), moss);
          }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(mix(roughnessFactor, 0.14, glass), 0.9, max(rust, moss));');
    };
    m.customProgramCacheKey = () => 'wreck';
    return m;
  });

  const metal = load(bikeMetal);
  const bike = new THREE.MeshStandardMaterial({ map: load(bikeColour, true), roughnessMap: metal, metalnessMap: metal, metalness: 0.7, normalMap: load(bikeBumps), envMap: environment });
  bike.color.setScalar(0.62); // weathered like the cars
  bike.normalScale.set(1, -1); // no stored tangents: glTF's up is this way round

  return {
    near, far, materials,
    bike: { near: geometry(bikeNear), far: geometry(bikeFar), material: bike },
    gleam(k) {
      materials.forEach((m) => { m.envMapIntensity = k * 0.55; });
      bike.envMapIntensity = k * 1.1;
    },
  };
}
