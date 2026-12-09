// The prison: a two-storey cell block where the sphere bot takes anyone it catches. Every cell door is shut and locked.
// It is its own scene (the command centre's fourth camera watches it; you see it from inside when you are caught).
// Model: "Prison game environment concept", supplied by the project owner; prepared by assets/prepare-prison.mjs.
import * as THREE from 'three';
import { gridData, GridCollider } from '../vendor/building-generator/city/collision.js';
import { parseGLB, bakedMeshes } from './glb.js';
import model from '../assets/prison.glb';
import layout from '../assets/prison.json';

// where the security cameras sit: [x, y, z, look x, look y, look z]
const VIEWS = [
  [-8.7, 2.4, 0.2, 8, 1.3, 0],         // the lower corridor from its west end
  [8.4, 4.4, 0.1, -3, 3.1, -4.8],      // the upper cells on the north side, from the east end
  [-8.7, 4.2, -0.2, 8, 3.7, 0.4],      // the upper walkway
  [8.4, 4.4, -0.1, -3, 1.3, 4.9],      // the lower cells on the south side
  [-0.6, 1.9, 2.2, -0.8, 1.3, -4.9],   // one locked door, close up
  [7.2, 4.3, 0.2, -6, 2.8, -1.5],      // the upper walkway from the stairs
];
const SECONDS = 9;

function quad(out, a, b, c, d, inward) {
  const u = new THREE.Vector3().subVectors(b, a), v = new THREE.Vector3().subVectors(c, a);
  const flip = u.cross(v).dot(inward) < 0;
  const tri = flip ? [[a, c, b], [a, d, c]] : [[a, b, c], [a, c, d]];
  for (const t of tri) for (const p of t) out.push(p.x, p.y, p.z);
}

export function makePrison(environment) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#020304');
  scene.add(new THREE.HemisphereLight('#9fb3b8', '#1a1e20', 0.32));
  const lights = [[-4.5, 2.2, 0], [4.5, 2.2, 0], [-4.5, 4.4, 0], [4.5, 4.4, 0]].map(([x, y, z], i) => {
    const l = new THREE.PointLight(i % 2 ? '#d8e6d0' : '#cfe0e6', 9, 16, 1.6);
    l.position.set(x, y, z);
    scene.add(l);
    return l;
  });
  const panel = new THREE.MeshBasicMaterial({ color: new THREE.Color('#d8e6dc').multiplyScalar(2.2), toneMapped: false });
  for (const l of lights.slice(2)) { // strip lights under the upper ceiling
    const p = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.05, 0.3), panel);
    p.position.set(l.position.x, 4.88, l.position.z);
    scene.add(p);
  }
  const torch = new THREE.PointLight('#e8f0ff', 0, 7, 1.5); // yours, while you are in here
  scene.add(torch);

  const camera = new THREE.PerspectiveCamera(74, 16 / 9, 0.1, 60);
  camera.position.set(...VIEWS[0].slice(0, 3));
  const lookAt = new THREE.Vector3();

  const leds = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff3018').multiplyScalar(3), toneMapped: false });
  const dark = new THREE.MeshStandardMaterial({ color: '#15181a', roughness: 0.5, metalness: 0.8 });
  const cells = layout.cells.map((c, i) => ({ ...c, i, y: c.floor }));

  const api = {
    scene, camera, cells, body: null, ready: false, torch,
    /** the feed camera: drifts between the cameras' views */
    update(t) {
      const k = Math.floor(t / SECONDS) % VIEWS.length, v = VIEWS[k];
      camera.position.set(v[0], v[1], v[2]);
      lookAt.set(v[3] + Math.sin(t * 0.35) * 1.4, v[4], v[5] + Math.cos(t * 0.3) * 0.9);
      camera.lookAt(lookAt);
      lights[1].intensity = 9 * (0.55 + 0.45 * (Math.sin(t * 31) * Math.sin(t * 5.3) > -0.3 ? 1 : 0.2));
      lights[2].intensity = 9 * (Math.sin(t * 0.8) > 0.97 ? 0.3 : 1);
    },
    /** a cell with a bed, to lock somebody in */
    pickCell(rng = Math.random) {
      const beds = cells.filter((c) => c.bed);
      return beds[Math.floor(rng() * beds.length)];
    },
    /** where to stand inside a cell, facing its door */
    spawn(cell) {
      const { bed } = cell;
      const left = [cell.x0 + 0.35, bed.x - bed.w / 2 - 0.1], right = [bed.x + bed.w / 2 + 0.1, cell.x1 - 0.35];
      const gap = right[1] - right[0] > left[1] - left[0] ? right : left;
      return { x: (gap[0] + gap[1]) / 2, y: cell.floor, z: cell.door.z + cell.side * 1.15, yaw: cell.side < 0 ? Math.PI : 0 };
    },
    /** close enough to the bed to lie down? */
    atBed(cell, f) {
      const { bed } = cell;
      return Math.abs(f.y - cell.floor) < 1 && Math.hypot(f.x - bed.x, f.z - bed.z) < Math.max(bed.w, bed.d) * 0.5 + 0.75;
    },
    dispose() { scene.traverse((o) => { o.geometry?.dispose?.(); }); },
  };

  parseGLB(model).then((root) => {
    scene.add(root);
    const parts = bakedMeshes(root);
    const tris = [];
    const min = new THREE.Vector3(1e9, 1e9, 1e9), max = new THREE.Vector3(-1e9, -1e9, -1e9);
    for (const { geometry, material } of parts) {
      material.envMap = environment;
      material.envMapIntensity = 0.12;
      material.roughness = Math.max(material.roughness, 0.8);
      material.metalness = Math.min(material.metalness, 0.4);
      material.color.setScalar(0.6);
      const p = geometry.attributes.position, ix = geometry.index;
      const n = ix ? ix.count : p.count;
      for (let i = 0; i < n; i++) {
        const k = ix ? ix.getX(i) : i;
        tris.push(p.getX(k), p.getY(k), p.getZ(k));
        min.set(Math.min(min.x, p.getX(k)), Math.min(min.y, p.getY(k)), Math.min(min.z, p.getZ(k)));
        max.set(Math.max(max.x, p.getX(k)), Math.max(max.y, p.getY(k)), Math.max(max.z, p.getZ(k)));
      }
    }
    // a skin round the block, so that nothing can ever walk out of it
    const e = 0.15, v = (x, y, z) => new THREE.Vector3(x, y, z);
    const x0 = min.x - e, x1 = max.x + e, z0 = min.z - e, z1 = max.z + e, y1 = max.y + e;
    quad(tris, v(x0, 0, z0), v(x0, y1, z0), v(x0, y1, z1), v(x0, 0, z1), v(1, 0, 0));
    quad(tris, v(x1, 0, z0), v(x1, y1, z0), v(x1, y1, z1), v(x1, 0, z1), v(-1, 0, 0));
    quad(tris, v(x0, 0, z0), v(x1, 0, z0), v(x1, y1, z0), v(x0, y1, z0), v(0, 0, 1));
    quad(tris, v(x0, 0, z1), v(x1, 0, z1), v(x1, y1, z1), v(x0, y1, z1), v(0, 0, -1));
    quad(tris, v(x0, y1, z0), v(x1, y1, z0), v(x1, y1, z1), v(x0, y1, z1), v(0, -1, 0));
    const collision = new Float32Array(tris);
    api.body = { x: 0, z: 0, turn: 1, tree: new GridCollider(collision, gridData(collision)), reach: 40 };

    // every door has its lock on the corridor side
    for (const c of cells) {
      const g = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 0.06), dark);
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.02), leds);
      led.position.z = -c.side * 0.035;
      box.add(led);
      g.add(box);
      g.position.set(c.door.x + 0.43, c.floor + 1.05, c.door.z - c.side * 0.1);
      scene.add(g);
    }
    api.ready = true;
  }).catch((err) => console.error('the prison failed to load', err));
  return api;
}
