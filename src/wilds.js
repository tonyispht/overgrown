// The forest along the road, made as you walk: the world is cut into 48 m lengths of road, and the few lengths around you are built
// (trees, reeds, rocks, wrecks, signs, grass) from dice seeded by the length's number, so the same place always comes out the same and the road never ends.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRng } from '../vendor/building-generator/src/core/rng.js';
import { EDGE } from './lots.js';
import { ROAD_HALF, FOREST_HALF, roadX, roadYaw, depth, swampAt } from './forestmap.js';
import { Cards, GREENS, TILE } from './leaf.js';
import { leafMesh, weathered } from './materials.js';
import { tint } from './greens.js';
import { SCALE } from './wrecks.js';
import { SIGN_KINDS } from './forest.js';

const CH = 48;            // metres of road per length
const BEHIND = 1, AHEAD = 2;

export function makeWilds({ root, seed, leaves, wrecks, grass, signs, cells }) {
  const live = new Map();
  const rockShape = new THREE.DodecahedronGeometry(0.6, 0);
  const rockMaterial = weathered(new THREE.MeshLambertMaterial({ color: '#77766a', flatShading: true }), '0.0');
  const woodMaterial = weathered(new THREE.MeshLambertMaterial({ vertexColors: true }), '0.0');
  const gridKey = (x, z) => `${Math.floor(x / 8)}:${Math.floor(z / 8)}`;
  const addCollider = (c) => { const k = gridKey(c.x, c.z); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(c); };
  const removeCollider = (c) => { const a = cells.get(gridKey(c.x, c.z)); const i = a ? a.indexOf(c) : -1; if (i >= 0) a.splice(i, 1); };
  const crowded = (x, z, d) => {
    const i = Math.floor(x / 8), j = Math.floor(z / 8);
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const c of cells.get(`${a}:${b}`) || []) if (Math.hypot(c.x - x, c.z - z) < d + c.r) return true;
    return false;
  };

  function build(k) {
    const rng = makeRng(seed, `wild:${k}`);
    const z0 = EDGE + k * CH, z1 = z0 + CH;
    const cards = new Cards(), solid = [], rubble = [], colliders = [], cars = [], standing = [];
    const own = (c) => { colliders.push(c); addCollider(c); };
    const leaf = (x, y, z, nx, ny, nz, size, tile, shade, sway) => {
      const c = rng.pick(GREENS);
      cards.add(x, y, z, nx, ny, nz, size, size, rng.range(-0.5, 0.5), c[0] * shade, c[1] * shade, c[2] * shade, tile, sway);
    };
    const shrub = (x, z, size, tile = rng() < 0.42 ? TILE.fern : rng() < 0.4 ? TILE.broad : TILE.canopy) => {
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
      for (let i = 0; i < p.count; i++) { const kk = p.getY(i) / tall; p.setX(i, p.getX(i) + x + lean * tall * kk * kk); p.setZ(i, p.getZ(i) + z + lean2 * tall * kk * kk); }
      solid.push(tint(trunk, '#3a3228'));
      own({ x, z, r: tall * 0.055 });
      const tx = x + lean * tall, tz = z + lean2 * tall, R = tall * rng.range(0.28, 0.4);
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
      for (let y = 0.3; y < tall * 0.6; y += 0.28) { // ivy up the trunk
        const a = rng() * 6.283, kk = y / tall;
        leaf(x + lean * tall * kk * kk + Math.cos(a) * 0.3, y, z + lean2 * tall * kk * kk + Math.sin(a) * 0.3, Math.cos(a), 0.2, Math.sin(a), 0.6, TILE.ivy, 0.9, 0.1);
      }
    };
    const at = (z) => { const cx = roadX(z), ry = roadYaw(z); return (off) => [cx + Math.cos(ry) * off, z - Math.sin(ry) * off]; };

    // undergrowth: thick and tall in the dry, reeds where the water begins
    for (let i = 0; i < 380; i++) {
      const z = rng.range(z0, z1), t = depth(z), x = roadX(z) + rng.range(-FOREST_HALF - 8, FOREST_HALF + 8), off = Math.abs(x - roadX(z)), sw = swampAt(x, z);
      if (sw > 0.55) continue;
      if (off < ROAD_HALF + 0.4 && rng() > 0.05 + 0.3 * t) continue; // a few have crept onto the tarmac
      if (rng() > 0.4 + 0.6 * t) continue;
      if (sw > 0.12) { shrub(x, z, rng.range(0.7, 1.5), TILE.fern); continue; }
      shrub(x, z, rng.range(0.4, 1.3) * (1 + t * 0.9) * (off < ROAD_HALF + 0.4 ? 0.6 : 1) * (rng() < 0.06 ? 1.8 : 1));
    }
    // trees, closing in with distance, and a solid wall at the sides
    let grown = 0;
    for (let i = 0; i < 700 && grown < 60; i++) {
      const z = rng.range(z0, z1), t = depth(z), x = roadX(z) + rng.range(-FOREST_HALF - 10, FOREST_HALF + 10), off = Math.abs(x - roadX(z)), sw = swampAt(x, z);
      if (off < ROAD_HALF + 1.2 + (1 - t) * 3.5 || sw > 0.5) continue;
      if (off < FOREST_HALF - 8 && rng() > 0.14 + 0.86 * t) continue;
      if (sw > 0.2 && rng() > 0.35) continue;
      tree(x, z, rng.range(8, 14) * (1 + t * 0.45) * (sw > 0.2 ? 0.8 : 1));
      grown++;
    }
    for (let i = 0; i < 36; i++) { // stones, root heaves and fallen masonry along the way
      const z = rng.range(z0, z1), x = roadX(z) + rng.range(-FOREST_HALF, FOREST_HALF);
      if (swampAt(x, z) > 0.5) continue;
      rubble.push([x, z, rng.range(0.2, 0.9) * (1 + depth(z))]);
    }

    // old cars: in the lanes, across the road, in pile-ups and in the ditches
    const park = (x, z, yaw, sunk = 0) => {
      if (crowded(x, z, 4)) return;
      const car = new THREE.Mesh(wrecks.far, wrecks.materials[Math.floor(rng() * wrecks.materials.length)]);
      car.position.set(x, rng.range(-0.12, -0.06) - sunk, z);
      car.rotation.set(sunk ? rng.range(-0.18, 0.18) : 0, yaw, rng.range(-0.04, 0.04) + (sunk ? rng.range(-0.25, 0.25) : 0), 'YXZ');
      car.scale.setScalar(SCALE);
      car.updateMatrix();
      car.matrixAutoUpdate = false;
      root.add(car);
      cars.push(car);
      const sin = Math.sin(yaw), cos = Math.cos(yaw);
      for (const kk of [-1.35, 0, 1.35]) own({ x: x + sin * kk, z: z + cos * kk, r: 0.95, h: 1.4 });
      for (let c = 0; c < 4; c++) { // vines over the body
        const side = rng() < 0.5 ? -1 : 1, on0 = rng.range(-1.8, 1.8), reach = rng.range(0.5, 1.3);
        for (let j = 0; j < 13; j++) {
          const on = on0 + rng.range(-0.9, 0.9), out = side * rng.range(0.7, 0.98), h = rng.range(0.15, 0.3 + reach) - sunk;
          if (h < 0) continue;
          leaf(x + cos * out + sin * on, h, z - sin * out + cos * on, cos * side, rng.range(0.2, 0.9), -sin * side, rng.range(0.5, 0.95), TILE.ivy, 0.95, 0.1);
        }
      }
      for (let j = 0; j < 14; j++) { const out = rng.range(-0.55, 0.55), on = rng.range(-1.5, 1.4); leaf(x + cos * out + sin * on, rng.range(1.12, 1.4) - sunk, z - sin * out + cos * on, rng.range(-0.4, 0.4), 1, rng.range(-0.4, 0.4), rng.range(0.5, 0.9), TILE.ivy, 0.9, 0.1); }
    };
    const put = (z, off, yaw) => {
      const [x, zz] = at(z)(off), sw = swampAt(x, zz);
      if (sw > 0.85) return;
      park(x, zz, yaw, sw > 0.25 ? 0.15 + sw * 0.5 : 0);
    };
    for (let z = z0 + rng.range(2, 10); z < z1; z += rng.range(11, 24)) {
      const lane = rng() < 0.5 ? -1 : 1;
      put(z, lane * rng.range(1.5, 2.6), roadYaw(z) + (lane < 0 ? 0 : Math.PI) + rng.range(-0.25, 0.25));
    }
    if (rng() < 0.35) { const z = rng.range(z0 + 4, z1 - 4); put(z, rng.range(-2, 2), roadYaw(z) + Math.PI / 2 + rng.range(-0.7, 0.7)); }
    if (rng() < 0.3) { const zc = rng.range(z0 + 10, z1 - 10); for (let j = 0; j < 4; j++) put(zc + rng.range(-8, 8), rng.range(-3, 3), roadYaw(zc) + rng.range(-1.8, 1.8)); }
    for (let j = rng.int(0, 2); j > 0; j--) { const z = rng.range(z0, z1); put(z, (rng() < 0.5 ? -1 : 1) * rng.range(5.8, 18), roadYaw(z) + rng.range(-2.6, 2.6)); }

    // signs on the verges
    for (let z = z0 + rng.range(2, 12); z < z1; z += rng.range(14, 30)) {
      const side = rng() < 0.5 ? -1 : 1, [x, zz] = at(z)(side * (ROAD_HALF + rng.range(0.9, 2.2))), yaw = roadYaw(z), fate = rng();
      if (swampAt(x, zz) > 0.3) continue;
      const mesh = signs.make(rng.int(0, SIGN_KINDS - 1));
      const lean = fate < 0.55 ? rng.range(-0.06, 0.06) : fate < 0.88 ? rng.range(0.18, 0.5) * (rng() < 0.5 ? -1 : 1) : 1.45 * (rng() < 0.5 ? -1 : 1);
      mesh.position.set(x, fate >= 0.88 ? 0.12 : -0.05, zz);
      mesh.rotation.set(0, yaw + (rng() < 0.5 ? 0 : Math.PI) + Math.PI / 2 + rng.range(-0.4, 0.4), lean, 'YXZ');
      root.add(mesh);
      standing.push(mesh);
      if (fate < 0.88) own({ x, z: zz, r: 0.12, h: 2.2 });
    }

    // put it all in the world
    const meshes = [];
    const leafM = leafMesh(cards.pack(), leaves);
    meshes.push(leafM);
    if (solid.length) meshes.push(new THREE.Mesh(mergeGeometries(solid), woodMaterial));
    if (rubble.length) {
      const rocks = new THREE.InstancedMesh(rockShape, rockMaterial, rubble.length), o = new THREE.Object3D();
      rubble.forEach(([x, z, s], i) => {
        o.position.set(x, s * 0.12, z);
        o.rotation.set(rng() * 3, rng() * 3, rng() * 3);
        o.scale.set(s * rng.range(0.7, 1.8), s * rng.range(0.25, 0.8), s * rng.range(0.7, 1.4));
        o.updateMatrix();
        rocks.setMatrixAt(i, o.matrix);
        if (s > 0.9) own({ x, z, r: s * 0.5, h: s });
      });
      rocks.frustumCulled = false;
      meshes.push(rocks);
    }
    root.add(...meshes);
    const blades = [];
    for (let cz = Math.floor(z0 / 10); cz < Math.floor(z1 / 10); cz++) {
      const m = roadX((cz + 0.5) * 10);
      for (let cx = Math.floor((m - 48) / 10); cx <= Math.floor((m + 48) / 10); cx++) { const g = grass.add(cx, cz); if (g) blades.push(g); }
    }
    return { k, meshes, leafM, total: leafM.count, cars, standing, colliders, blades };
  }

  function drop(c) {
    for (const m of c.meshes) { root.remove(m); m.geometry.dispose(); m.dispose?.(); }
    for (const car of c.cars) root.remove(car);
    for (const s of c.standing) root.remove(s);
    c.colliders.forEach(removeCollider);
    c.blades.forEach((g) => grass.remove(g));
  }

  let density = 1;
  return {
    /** build the lengths ahead (one a call, so walking never stalls) and let go of those far behind */
    update(z) {
      const kc = Math.floor((z - EDGE) / CH);
      for (const [k, c] of live) if (k < kc - BEHIND - 1 || k > kc + AHEAD + 2) { drop(c); live.delete(k); }
      for (let k = Math.max(0, kc - BEHIND); k <= kc + AHEAD; k++) {
        if (live.has(k) || k < 0) continue;
        const c = build(k);
        c.leafM.count = Math.floor(c.total * density);
        live.set(k, c);
        break;
      }
    },
    /** how many leaf cards to show (graphics level) */
    density(d) { density = d; for (const c of live.values()) c.leafM.count = Math.floor(c.total * d); },
    /** detailed cars close by, light ones further off */
    focus(x, z, reach) {
      for (const c of live.values()) for (const car of c.cars) {
        const d = Math.hypot(car.position.x - x, car.position.z - z);
        car.geometry = d < reach ? wrecks.near : wrecks.far;
        car.visible = d < 95;
      }
    },
    /** is this length of forest built yet? */
    has(k) { return live.has(k); },
    dispose() { for (const c of live.values()) drop(c); live.clear(); rockShape.dispose(); rockMaterial.dispose(); woodMaterial.dispose(); },
  };
}
