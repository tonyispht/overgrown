// Grass that parts around you, street trees and shrubs, wrecked cars and rubble.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRng } from '../vendor/building-generator/src/core/rng.js';
import { PITCH, BLOCK, EDGE } from './lots.js';
import { ROAD_X, ROAD_Z1, ROAD_HALF, FOREST_HALF, roadX, roadYaw, depth } from './forestmap.js';
import { U, SUN, NOISE_GLSL, POWER_GLSL, powerUniforms, fogUniforms } from './shared.js';
import { Cards, GREENS, TILE } from './leaf.js';
import { leafMesh, weathered } from './materials.js';
import { SCALE } from './wrecks.js';

// ---- footprints in the grass: a small wrap-around map of which way each patch was pushed ----
const TN = 128, TM = 32; // texels, metres
export function makeTrail() {
  const data = new Uint8Array(TN * TN * 4);
  for (let i = 0; i < data.length; i += 4) { data[i] = data[i + 1] = 128; data[i + 3] = 255; }
  const texture = new THREE.DataTexture(data, TN, TN);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  U.trail.value = texture;
  let fade = 0;
  // push the grass aside in a circle of the given size around p, bent along (vx, vz) if moving
  const press = (p, vx, vz, radius) => {
    const speed = Math.hypot(vx, vz);
    const cell = TM / TN, r = Math.ceil(radius / cell);
    const ci = Math.floor(p.x / cell), cj = Math.floor(p.z / cell);
    for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
      const dx = (i + 0.5) * cell - p.x, dz = (j + 0.5) * cell - p.z, d = Math.hypot(dx, dz);
      const k = 1 - d / radius;
      if (k <= 0) continue;
      const o = ((((j % TN) + TN) % TN) * TN + (((i % TN) + TN) % TN)) * 4;
      const amount = Math.min(1, k * 1.8) * 255;
      if (amount < data[o + 2] - 20) continue;
      // bent away from the feet and along the way they went
      const bx = dx / (d || 1) + (speed ? vx / speed : 0), bz = dz / (d || 1) + (speed ? vz / speed : 0);
      const l = Math.hypot(bx, bz) || 1;
      data[o] = 128 + (bx / l) * 127;
      data[o + 1] = 128 + (bz / l) * 127;
      data[o + 2] = Math.max(data[o + 2], amount);
    }
    texture.needsUpdate = true;
  };
  return {
    press,
    update(dt, p, vx, vz) {
      fade += dt * 255 / 9; // flattened grass takes nine seconds to stand again
      const step = Math.floor(fade);
      fade -= step;
      if (step) for (let i = 2; i < data.length; i += 4) data[i] = Math.max(0, data[i] - step);
      if (Math.hypot(vx, vz) > 0.2 && p.y < 0.7) press(p, vx, vz, 0.75);
      texture.needsUpdate = true;
    },
  };
}

// ---- grass ----
const CHUNK = 10;
function clumpGeometry(rng) {
  const pos = [], h = [], index = [];
  for (let b = 0; b < 7; b++) {
    const a = rng() * Math.PI * 2, r = rng() * 0.22, x = Math.cos(a) * r, z = Math.sin(a) * r;
    const face = rng() * Math.PI, wx = Math.cos(face) * 0.022, wz = Math.sin(face) * 0.022;
    const tall = rng.range(0.55, 1.15), lx = rng.range(-0.26, 0.26), lz = rng.range(-0.26, 0.26);
    const v = pos.length / 3;
    for (const [t, w] of [[0, 1], [0.55, 0.75]]) {
      const cx = x + lx * t * t, cz = z + lz * t * t;
      pos.push(cx - wx * w, tall * t, cz - wz * w, cx + wx * w, tall * t, cz + wz * w);
      h.push(t, t);
    }
    pos.push(x + lx, tall * 0.96, z + lz);
    h.push(1);
    index.push(v, v + 1, v + 3, v, v + 3, v + 2, v + 2, v + 3, v + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('h', new THREE.Float32BufferAttribute(h, 1));
  g.setIndex(index);
  return g;
}

function grassMaterial() {
  const uniforms = fogUniforms();
  Object.assign(powerUniforms(uniforms), { uPlayer: U.player, trail: U.trail, lampMap: U.lampMap, uUltra: U.ultra, ambient: { value: new THREE.Color() } });
  return new THREE.ShaderMaterial({
    fog: true, side: THREE.DoubleSide, uniforms,
    vertexShader: `
      attribute vec4 spot; attribute float h;
      uniform float uTime; uniform vec3 uPlayer; uniform sampler2D trail, lampMap;
      varying float vH, vTone, vLamp, vFlat; varying vec2 vXZ; varying vec3 vAt;
      #include <fog_pars_vertex>
      ${NOISE_GLSL}
      void main(){
        float c = cos(spot.z), s = sin(spot.z), size = spot.w;
        vec3 p = vec3(position.x * c - position.z * s, position.y, position.x * s + position.z * c) * vec3(0.9 + size * 0.2, size, 0.9 + size * 0.2);
        p.xz += spot.xy;
        float bend = h * h * size;
        // wind rolls across the street in waves
        float wave = noise2(spot.xy * 0.16 - vec2(uTime * 0.55, uTime * 0.3));
        p.x += (sin(uTime * 1.7 + spot.x * 1.3 + spot.y) * 0.05 + (wave - 0.35) * 0.34) * bend;
        p.z += (cos(uTime * 1.4 + spot.y * 1.1) * 0.05 + (wave - 0.5) * 0.16) * bend;
        vec2 away = p.xz - uPlayer.xz;
        float d = length(away);
        float feet = 1.0 - smoothstep(0.7, 1.4, abs(uPlayer.y));
        float push = (1.0 - smoothstep(0.15, 1.25, d)) * feet;
        vec2 dir = away / max(d, 0.001);
        float flat1 = push;
        vec2 bent = dir * push;
        if (d < 14.0) {
          vec4 t = texture2D(trail, spot.xy / ${TM.toFixed(1)});
          float k = t.b * (1.0 - smoothstep(11.0, 14.0, d));
          bent += (t.rg * 2.0 - 1.0) * k * (1.0 - push);
          flat1 = max(flat1, k);
        }
        p.xz += bent * h * size * 0.62;
        p.y *= 1.0 - flat1 * 0.68 * h;
        vH = h; vTone = noise2(spot.xy * 0.37) + (fract(spot.z * 7.0) - 0.5) * 0.45; vFlat = flat1;
        vLamp = texture2D(lampMap, spot.xy / 256.0 + 0.5).r;
        vXZ = spot.xy;
        vAt = p;
        vec4 mvPosition = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform vec3 ambient; uniform float uUltra; varying float vH, vTone, vLamp, vFlat; varying vec2 vXZ; varying vec3 vAt;
      #include <fog_pars_fragment>
      ${NOISE_GLSL}
      ${POWER_GLSL}
      void main(){
        float tip = clamp(vH, 0.0, 1.0);
        vec3 c = mix(vec3(0.055, 0.12, 0.022), vec3(0.17, 0.26, 0.05), smoothstep(0.2, 0.75, vTone));
        c = mix(c, vec3(0.34, 0.3, 0.1), smoothstep(0.78, 1.05, vTone));
        c *= 0.16 + tip * tip * 1.15 + tip * 0.2;
        vec3 col = c * (ambient * 1.15 + vec3(1.0, 0.62, 0.22) * vLamp * powered(vXZ, 0.1) * 3.8);
        col += vec3(0.5, 0.62, 0.55) * ambient * pow(tip, 6.0) * 0.07; // beads of water on the tips
        if (uUltra > 0.5) {
          vec3 ray = vAt - cameraPosition;
          float far = length(ray);
          float through = pow(max(dot(ray / far, normalize(vec3(${SUN.x.toFixed(4)}, 0.0, ${SUN.z.toFixed(4)}))), 0.0), 4.0);
          col += c * vec3(1.4, 1.3, 0.4) * through * tip * ambient * 2.0;
          float bead = pow(noise2(vec2(vAt.x + vAt.z, vAt.y) * 75.0), 20.0) * tip * (1.0 - smoothstep(4.0, 16.0, far));
          col += (ambient * 3.5 + vec3(1.0, 0.65, 0.3) * vLamp * 4.0) * bead;
        }
        gl_FragColor = vec4(col * (1.0 + vFlat * 0.25), 1.0);
        #include <fog_fragment>
      }`,
  });
}

export function makeGrass(root, mask, world) {
  const rng = makeRng(world, 'grass');
  const material = grassMaterial();
  const clumps = [clumpGeometry(rng), clumpGeometry(rng), clumpGeometry(rng)];
  const chunks = [];
  const reach = Math.ceil(EDGE / CHUNK);
  const cells = [];
  for (let cx = -reach; cx < reach; cx++) for (let cz = -reach; cz < reach; cz++) cells.push([cx, cz]);
  for (let cz = reach; cz < Math.ceil((ROAD_Z1 + 12) / CHUNK); cz++) {
    for (let cx = Math.floor((ROAD_X - FOREST_HALF - 40) / CHUNK); cx < Math.ceil((ROAD_X + FOREST_HALF + 40) / CHUNK); cx++) {
      if (Math.abs((cx + 0.5) * CHUNK - roadX((cz + 0.5) * CHUNK)) < FOREST_HALF + 16) cells.push([cx, cz]); // the forest along the road
    }
  }
  for (const [cx, cz] of cells) {
    const spots = [];
    const sow = (rng, tries) => {
      for (let i = 0; i < tries; i++) {
        const x = (cx + rng()) * CHUNK, z = (cz + rng()) * CHUNK;
        const g = mask.grass(x, z);
        if (g < 0.08 || rng() > g) continue;
        spots.push(x, z, rng() * 6.283, (0.14 + g * g * 0.42) * (z > EDGE ? 1 + 0.7 * depth(z) : 1) * rng.range(0.65, 1.35) * (rng() < 0.025 ? 2 : 1));
      }
    };
    sow(rng, 850);
    if (!spots.length) continue;
    const base1 = spots.length / 4;
    // extra blades for Ultra come after, from their own dice, so the city itself does not change
    sow(makeRng(world, `thick:${cx}:${cz}`), 700);
    const base = clumps[Math.floor(rng() * 3)];
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.attributes.position = base.attributes.position;
    g.attributes.h = base.attributes.h;
    g.setAttribute('spot', new THREE.InstancedBufferAttribute(new Float32Array(spots), 4));
    g.instanceCount = spots.length / 4;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3((cx + 0.5) * CHUNK, 0.5, (cz + 0.5) * CHUNK), CHUNK);
    const mesh = new THREE.Mesh(g, material);
    mesh.layers.set(1);
    root.add(mesh);
    chunks.push({ mesh, g, total: base1, most: spots.length / 4, x: (cx + 0.5) * CHUNK, z: (cz + 0.5) * CHUNK });
  }
  return {
    uniforms: material.uniforms,
    update(x, z, range, density) {
      for (const c of chunks) {
        const d = Math.hypot(c.x - x, c.z - z) - CHUNK * 0.7;
        c.mesh.visible = d < range;
        // thin out with distance; the instances are in random order so any prefix is even
        c.g.instanceCount = Math.min(c.most, Math.floor(c.total * density * (d < 14 ? 1 : d < 28 ? 0.6 : 0.3)));
      }
    },
    dispose() { chunks.forEach((c) => c.g.dispose()); material.dispose(); },
  };
}

// ---- trees, shrubs, cars, rubble ----
function tint(geometry, color) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const n = g.attributes.position.count, c = new THREE.Color(color), a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return g;
}
const box = (w, h, d, x, y, z, color) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);

export function makeScatter(root, mask, world, lots, leaves, wrecks) {
  const rng = makeRng(world, 'scatter');
  const colliders = []; // upright cylinders
  const chunks = new Map();
  const cardsAt = (x, z) => {
    const key = `${Math.floor(x / 37)}:${Math.floor(z / 37)}`;
    if (!chunks.has(key)) chunks.set(key, new Cards());
    return chunks.get(key);
  };
  const solid = [];
  const inLot = (x, z, m) => lots.some((l) => !l.park && Math.abs(x - l.x) < l.w / 2 + m && Math.abs(z - l.z) < l.d / 2 + m);
  const leaf = (x, y, z, nx, ny, nz, size, tile, shade, sway) => {
    const c = rng.pick(GREENS);
    cardsAt(x, z).add(x, y, z, nx, ny, nz, size, size, rng.range(-0.5, 0.5), c[0] * shade, c[1] * shade, c[2] * shade, tile, sway);
  };
  const shrub = (x, z, size) => {
    const tile = rng() < 0.42 ? TILE.fern : rng() < 0.4 ? TILE.broad : TILE.canopy;
    const n = tile === TILE.canopy ? 7 : 4;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rng(), r = tile === TILE.canopy ? size * 0.4 : size * 0.12;
      leaf(x + Math.cos(a) * r, size * (tile === TILE.canopy ? rng.range(0.25, 0.7) : 0.46), z + Math.sin(a) * r, Math.cos(a), 0.3, Math.sin(a), size, tile, rng.range(0.85, 1.35), 0.22);
    }
  };
  const tree = (x, z, tall) => {
    const lean = rng.range(-0.12, 0.12), lean2 = rng.range(-0.12, 0.12);
    const trunk = new THREE.CylinderGeometry(tall * 0.022, tall * 0.055, tall, 7, 3).translate(0, tall / 2, 0);
    const p = trunk.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = p.getY(i) / tall; p.setX(i, p.getX(i) + x + lean * tall * k * k); p.setZ(i, p.getZ(i) + z + lean2 * tall * k * k); }
    solid.push(tint(trunk, '#3a3228'));
    colliders.push({ x, z, r: tall * 0.055 });
    const tx = x + lean * tall, tz = z + lean2 * tall, R = tall * rng.range(0.28, 0.4);
    // several uneven boughs rather than one ball
    for (let bough = 0; bough < 6; bough++) {
      const ba = rng() * 6.283, bd = bough ? R * rng.range(0.5, 1.15) : 0;
      const bx = tx + Math.cos(ba) * bd, bz = tz + Math.sin(ba) * bd, by = tall * rng.range(0.68, 1.02), br = R * rng.range(0.45, 0.75);
      for (let i = 0; i < 20; i++) {
        const a = rng() * 6.283, h = rng.range(-1, 1), q = Math.sqrt(1 - h * h) * br * rng.range(0.5, 1.25);
        leaf(bx + Math.cos(a) * q, by + h * br * 0.6, bz + Math.sin(a) * q, Math.cos(a), h + 0.3, Math.sin(a), rng.range(0.8, 1.5), TILE.canopy, 0.85 + h * 0.45, 0.5);
      }
      const limb = new THREE.CylinderGeometry(0.03, tall * 0.02, 1, 5).translate(0, 0.5, 0);
      const from = new THREE.Vector3(x + lean * tall * 0.36, tall * 0.6, z + lean2 * tall * 0.36), to = new THREE.Vector3(bx, by, bz).sub(from);
      limb.scale(1, to.length(), 1).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.normalize()));
      solid.push(tint(limb.translate(from.x, from.y, from.z), '#3a3228'));
    }
    // ivy up the trunk
    for (let y = 0.3; y < tall * 0.6; y += 0.28) {
      const a = rng() * 6.283, k = y / tall;
      leaf(x + lean * tall * k * k + Math.cos(a) * 0.3, y, z + lean2 * tall * k * k + Math.sin(a) * 0.3, Math.cos(a), 0.2, Math.sin(a), 0.6, TILE.ivy, 0.9, 0.1);
    }
  };

  // scattered growth along the streets and in the courtyards
  for (let i = 0; i < 5200; i++) {
    const x = rng.range(-EDGE, EDGE), z = rng.range(-EDGE, EDGE);
    if (mask.grass(x, z) < 0.45 || inLot(x, z, 0.6)) continue;
    shrub(x, z, rng.range(0.35, 1.05) * (rng() < 0.05 ? 1.9 : 1));
  }
  // trees, mostly near the pavements
  let planted = 0;
  for (let i = 0; i < 900 && planted < 75; i++) {
    const x = rng.range(-EDGE + 3, EDGE - 3), z = rng.range(-EDGE + 3, EDGE - 3);
    if (inLot(x, z, 2.2) || Math.hypot(x - PITCH / 2, z - 8) < 9 || mask.grass(x, z) < 0.3) continue;
    const q = (v) => Math.abs((((v % PITCH) + PITCH) % PITCH) - PITCH / 2);
    if (Math.min(q(x), q(z)) < 3.4) continue; // keep the road open
    tree(x, z, rng.range(4.5, 9.5));
    planted++;
  }
  // collapsed lots: a grove over a heap of concrete
  const rubble = [];
  for (const l of lots.filter((l) => l.park)) {
    for (let i = 0; i < 7; i++) tree(l.x + rng.range(-9, 9), l.z + rng.range(-8, 8), rng.range(6, 12));
    for (let i = 0; i < 70; i++) shrub(l.x + rng.range(-11, 11), l.z + rng.range(-10, 10), rng.range(0.8, 2.2));
    for (let i = 0; i < 60; i++) rubble.push([l.x + rng.range(-9, 9), l.z + rng.range(-8, 8), rng.range(0.3, 1.6)]);
  }
  // the edge of the district: a wall of jungle over fallen masonry
  for (let s = -EDGE; s <= EDGE; s += 2.1) {
    for (const [x, z] of [[s, EDGE + 1.5], [s, -EDGE - 1.5], [EDGE + 1.5, s], [-EDGE - 1.5, s]]) {
      if (z > EDGE && Math.abs(x - ROAD_X) < 11) continue; // the road leaves here
      for (let i = 0; i < 3; i++) shrub(x + rng.range(-1.5, 1.5), z + rng.range(-1.5, 1.5), rng.range(1.8, 4.2));
      rubble.push([x + rng.range(-2, 2), z + rng.range(-2, 2), rng.range(0.8, 2.6)]);
      if (rng() < 0.12) tree(x + Math.sign(x) * 2, z + Math.sign(z) * 2, rng.range(8, 14));
    }
  }
  // debris at the foot of the towers
  for (let i = 0; i < 900; i++) {
    const x = rng.range(-EDGE, EDGE), z = rng.range(-EDGE, EDGE);
    if (inLot(x, z, 0.2) || !inLot(x, z, 3.5)) continue;
    rubble.push([x, z, rng.range(0.12, 0.6)]);
  }


  // ---- the forest at the end of the road: the further you go, the thicker, taller and darker it gets
  for (let i = 0; i < 4200; i++) {
    const z = rng.range(EDGE + 4, ROAD_Z1 + 12), t = depth(z), x = roadX(z) + rng.range(-FOREST_HALF - 8, FOREST_HALF + 8), off = Math.abs(x - roadX(z));
    if (off < ROAD_HALF + 0.4 && rng() > 0.05 + 0.3 * t) continue; // a few have crept onto the tarmac
    if (rng() > 0.4 + 0.6 * t) continue;
    shrub(x, z, rng.range(0.4, 1.3) * (1 + t * 0.9) * (off < ROAD_HALF + 0.4 ? 0.6 : 1) * (rng() < 0.06 ? 1.8 : 1));
  }
  let grown = 0;
  for (let i = 0; i < 5200 && grown < 520; i++) {
    const z = rng.range(EDGE + 8, ROAD_Z1 + 14), t = depth(z), x = roadX(z) + rng.range(-FOREST_HALF - 10, FOREST_HALF + 10), off = Math.abs(x - roadX(z));
    if (off < ROAD_HALF + 1.2 + (1 - t) * 3.5 || rng() > 0.12 + 0.88 * t) continue;
    tree(x, z, rng.range(8, 14) * (1 + t * 0.45));
    grown++;
  }
  for (let i = 0; i < 1300; i++) { // stones, root heaves and fallen masonry along the way
    const z = rng.range(EDGE + 6, ROAD_Z1), x = roadX(z) + rng.range(-FOREST_HALF, FOREST_HALF);
    rubble.push([x, z, rng.range(0.2, 0.9) * (1 + depth(z))]);
  }

  // wrecks left where they stopped
  const parked = [];
  const first = rng.int(0, wrecks.materials.length - 1);
  const park = (x, z, yaw) => {
    const car = new THREE.Mesh(wrecks.far, wrecks.materials[(first + parked.length * 4) % wrecks.materials.length]);
    car.position.set(x, rng.range(-0.12, -0.06), z);
    car.rotation.set(0, yaw, rng.range(-0.04, 0.04), 'YXZ');
    car.scale.setScalar(SCALE);
    car.updateMatrix();
    car.matrixAutoUpdate = false;
    root.add(car);
    parked.push(car);
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    for (const k of [-1.35, 0, 1.35]) colliders.push({ x: x + sin * k, z: z + cos * k, r: 0.95, h: 1.4 });
    // vines that have crept up the body, in a few clumps, and over the roof
    for (let c = 0; c < 4; c++) {
      const side = rng() < 0.5 ? -1 : 1, on0 = rng.range(-1.8, 1.8), reach = rng.range(0.5, 1.3);
      for (let j = 0; j < 13; j++) {
        const on = on0 + rng.range(-0.9, 0.9), out = side * rng.range(0.7, 0.98), h = rng.range(0.15, 0.3 + reach);
        leaf(x + cos * out + sin * on, h, z - sin * out + cos * on, cos * side, rng.range(0.2, 0.9), -sin * side, rng.range(0.5, 0.95), TILE.ivy, 0.95, 0.1);
      }
    }
    for (let j = 0; j < 14; j++) {
      const out = rng.range(-0.55, 0.55), on = rng.range(-1.5, 1.4);
      leaf(x + cos * out + sin * on, rng.range(1.12, 1.4), z - sin * out + cos * on, rng.range(-0.4, 0.4), 1, rng.range(-0.4, 0.4), rng.range(0.5, 0.9), TILE.ivy, 0.9, 0.1);
    }
    // weeds crowding the sills
    for (let j = 0; j < 12; j++) {
      const side = rng() < 0.5 ? -1 : 1, out = side * rng.range(0.9, 1.2), on = rng.range(-2.2, 2.2);
      leaf(x + cos * out + sin * on, rng.range(0.1, 0.45), z - sin * out + cos * on, cos * side, rng.range(0.4, 1), -sin * side, rng.range(0.4, 0.8), TILE.ivy, 1.1, 0.08);
    }
  };
  for (let i = 0; i < 300 && parked.length < 26; i++) {
    const along = rng.range(-EDGE + 6, EDGE - 6), street = (rng.int(0, 3) - 1.5) * PITCH, lane = street + (rng() < 0.5 ? -3.2 : 3.2);
    const ns = rng() < 0.5, x = ns ? lane : along, z = ns ? along : lane;
    if (Math.hypot(x - PITCH / 2, z - 6) < 11 || colliders.some((c) => Math.hypot(c.x - x, c.z - z) < 4)) continue;
    const yaw = (ns ? 0 : Math.PI / 2) + rng.range(-0.5, 0.5) + (rng() < 0.5 ? Math.PI : 0);
    // step through the colours so neighbours differ and all of them turn up
    park(x, z, yaw);
  }

  // the road out: old cars everywhere along it, in lanes, across it, in the ditches, and in pile-ups
  {
    const spots = [];
    const near = (x, z, d) => colliders.some((c) => Math.hypot(c.x - x, c.z - z) < d) || spots.some((p) => Math.hypot(p[0] - x, p[1] - z) < d);
    const put = (z, off, yaw) => {
      const cx = roadX(z), ry = roadYaw(z), x = cx + Math.cos(ry) * off, zz = z - Math.sin(ry) * off;
      if (near(x, zz, 4.2)) return false;
      spots.push([x, zz]);
      park(x, zz, yaw);
      return true;
    };
    // standing in the lanes, pointing out of the city or back at it
    for (let z = EDGE + 16, n = 0; z < ROAD_Z1 - 8 && n < 70; z += rng.range(6, 16)) {
      const lane = rng() < 0.5 ? -1 : 1, off = lane * rng.range(1.5, 2.6);
      const yaw = roadYaw(z) + (lane < 0 ? 0 : Math.PI) + rng.range(-0.25, 0.25);
      if (put(z, off, yaw)) n++;
    }
    // slewed across the road, nose in the verge
    for (let i = 0; i < 12; i++) {
      const z = rng.range(EDGE + 25, ROAD_Z1 - 10);
      put(z, rng.range(-2, 2), roadYaw(z) + Math.PI / 2 + rng.range(-0.7, 0.7));
    }
    // pile-ups: three or four jammed together
    for (let g = 0; g < 7; g++) {
      const z0 = rng.range(EDGE + 40, ROAD_Z1 - 20);
      for (let k = 0; k < 4; k++) put(z0 + rng.range(-9, 9), rng.range(-3, 3), roadYaw(z0) + rng.range(-1.8, 1.8));
    }
    // run off the road into the trees
    for (let i = 0; i < 26; i++) {
      const z = rng.range(EDGE + 20, ROAD_Z1), side = rng() < 0.5 ? -1 : 1;
      put(z, side * rng.range(5.8, 16), roadYaw(z) + rng.range(-2.6, 2.6));
    }
  }

  // the one motorcycle on its stand, by where you start
  const bikes = [];
  const stand = (x, z, yaw) => {
    const bike = new THREE.Mesh(wrecks.bike.far, wrecks.bike.material);
    bike.position.set(x, -0.03, z);
    bike.rotation.set(0, yaw, -0.09, 'YXZ');
    bike.updateMatrix();
    bike.matrixAutoUpdate = false;
    root.add(bike);
    bikes.push(bike);
    for (const k of [-0.65, 0, 0.65]) colliders.push({ x: x + Math.sin(yaw) * k, z: z + Math.cos(yaw) * k, r: 0.42, h: 1.2 });
  };
  stand(PITCH / 2 - 2.6, 7.5, 2.35);

  const rockShape = new THREE.DodecahedronGeometry(0.6, 0);
  const rocks = new THREE.InstancedMesh(rockShape, weathered(new THREE.MeshLambertMaterial({ color: '#77766a', flatShading: true }), '0.0'), rubble.length);
  const o = new THREE.Object3D();
  rubble.forEach(([x, z, s], i) => {
    o.position.set(x, s * 0.12, z);
    o.rotation.set(rng() * 3, rng() * 3, rng() * 3);
    o.scale.set(s * rng.range(0.7, 1.8), s * rng.range(0.25, 0.8), s * rng.range(0.7, 1.4));
    o.updateMatrix();
    rocks.setMatrixAt(i, o.matrix);
    if (s > 0.9) colliders.push({ x, z, r: s * 0.5, h: s });
  });
  const wood = new THREE.Mesh(mergeGeometries(solid), weathered(new THREE.MeshLambertMaterial({ vertexColors: true }), '0.0'));
  root.add(rocks, wood);
  const meshes = [...chunks.values()].map((c) => leafMesh(c.pack(), leaves));
  root.add(...meshes);
  const totals = meshes.map((m) => m.count);

  return {
    colliders,
    update(density) { meshes.forEach((m, i) => { m.count = Math.floor(totals[i] * density); }); },
    /** detailed cars close by, light ones further off */
    focus(x, z, reach) {
      for (const car of parked) {
        const d = Math.hypot(car.position.x - x, car.position.z - z);
        car.geometry = d < reach ? wrecks.near : wrecks.far;
        car.visible = d < 95;
      }
      for (const bike of bikes) {
        const d = Math.hypot(bike.position.x - x, bike.position.z - z);
        bike.geometry = d < reach * 0.6 ? wrecks.bike.near : wrecks.bike.far;
        bike.visible = d < 75;
      }
    },
    dispose() {
      meshes.forEach((m) => { m.geometry.dispose(); m.dispose(); });
      wood.geometry.dispose(); wood.material.dispose();
      rockShape.dispose(); rocks.material.dispose(); rocks.dispose();
    },
  };
}
