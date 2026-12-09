// The security HQ: one tower near the start has a locked steel door and a pin pad beside it. Inside is a command centre
// with a wall of monitors showing the live camera feeds (src/feeds.js). The code is different in every city and is
// written on a note taped to a lamp post somewhere on the street.
// Pin pad model: "Security Pin Pad" by KurtSteiner, CC BY 4.0.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { makeRng, hashString } from '../vendor/building-generator/src/core/rng.js';
import padModel from '../assets/security-pin-pad.glb';

export const hqCode = (seed) => String(hashString(`afterlight-pin:${seed}`) % 10000).padStart(4, '0');
const NOTE_LINES = (code) => ['If you are reading this,', 'the control room code is', code.split('').join('  '), '(they never changed it)'];

const UNIT = new THREE.BoxGeometry(1, 1, 1);
const PLANE = new THREE.PlaneGeometry(1, 1);
let padLoading = null;
function loadPad() {
  if (!padLoading) {
    const loader = new GLTFLoader();
    // decode the pictures straight from the bytes: no blob addresses for a strict page to refuse
    loader.pluginCallbacks.unshift((parser) => ({
      name: 'inline_images',
      loadTexture: async (i) => {
        const t = parser.json.textures[i];
        const image = parser.json.images[t.extensions?.EXT_texture_webp?.source ?? t.source];
        const bytes = await parser.getDependency('bufferView', image.bufferView);
        const texture = new THREE.Texture(await createImageBitmap(new Blob([bytes], { type: image.mimeType })));
        texture.flipY = false;
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.needsUpdate = true;
        return texture;
      },
    }));
    padLoading = loader.parseAsync(padModel.slice().buffer, '').then((g) => g.scene);
  }
  return padLoading;
}

const paperTexture = (code) => {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 160;
  const g = c.getContext('2d');
  g.fillStyle = '#c9c0a4'; g.fillRect(0, 0, 128, 160);
  g.fillStyle = 'rgba(80,60,30,0.12)';
  for (let i = 0; i < 40; i++) g.fillRect(Math.random() * 128, Math.random() * 160, 18, 1);
  g.fillStyle = '#2a2a33';
  g.font = 'italic 11px cursive';
  const lines = NOTE_LINES(code);
  lines.forEach((l, i) => { g.font = i === 2 ? 'bold 20px monospace' : 'italic 11px cursive'; g.fillText(l, i === 2 ? 12 : 8, 30 + i * 30); });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

export class HQ {
  /**
   * root: the world group, lot: the tower with lot.hq, feeds: Feeds, solids: Solids, lamps: street lamp list,
   * environment: sky env map, seed: city seed.
   */
  constructor({ root, lot, feeds, solids, lamps, environment, seed }) {
    this.lot = lot;
    this.hq = lot.hq;
    this.feeds = feeds;
    this.solids = solids;
    this.code = hqCode(seed);
    this.seed = seed;
    this.storeKey = `afterlight-hq-${seed}`;
    this.dead = false;
    this.disposables = [];
    this.open = 0;
    let saved = false;
    try { saved = localStorage.getItem(this.storeKey) === '1'; } catch { /* storage is blocked */ }
    this.unlocked = saved;
    const { hq } = this;
    const turn = lot.turn;
    this.world = (lx, lz) => [lot.x + lx * turn, lot.z + lz * turn];
    this.group = new THREE.Group();
    this.group.position.set(lot.x, 0, lot.z);
    this.group.rotation.y = turn > 0 ? 0 : Math.PI;
    root.add(this.group);

    const mat = (o) => { const m = new THREE.MeshStandardMaterial({ envMap: environment, envMapIntensity: 0.5, ...o }); this.disposables.push(m); return m; };
    this.mats = {
      steel: mat({ color: '#3b4247', roughness: 0.42, metalness: 0.85 }),
      dark: mat({ color: '#15191b', roughness: 0.55, metalness: 0.4 }),
      desk: mat({ color: '#2a3236', roughness: 0.6, metalness: 0.2 }),
      fabric: mat({ color: '#1a2125', roughness: 0.95 }),
      bezel: mat({ color: '#07090a', roughness: 0.4, metalness: 0.3 }),
      mat: mat({ color: '#05080a', roughness: 0.9, metalness: 0 }),
    };
    this.ledOff = new THREE.MeshBasicMaterial({ color: '#ff2418' });
    this.disposables.push(this.ledOff);
    this.strip = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 1.6, 1.8) });
    this.disposables.push(this.strip);
    this.rackLights = new THREE.ShaderMaterial({
      uniforms: { time: feeds.time },
      vertexShader: 'varying vec2 vUv; varying vec3 vP; void main(){ vUv = uv; vP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float time; varying vec2 vUv; varying vec3 vP;
        float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          vec2 cell = floor(vec2(vUv.x * 7.0, vUv.y * 36.0)) + floor(vP.z * 3.0) * 13.0;
          vec2 f = fract(vec2(vUv.x * 7.0, vUv.y * 36.0));
          float led = step(length(f - 0.5), 0.28);
          float r = h(cell);
          float on = step(0.35, r) * step(0.3, fract(r * 9.0 + time * (0.3 + r * 2.5) * step(0.7, r)));
          vec3 colour = r > 0.9 ? vec3(1.0, 0.35, 0.05) : r > 0.45 ? vec3(0.1, 1.0, 0.45) : vec3(0.2, 0.6, 1.0);
          float slot = step(0.03, fract(vUv.y * 6.0));
          vec3 c = vec3(0.012) + colour * led * on * 1.6;
          gl_FragColor = vec4(c * slot, 1.0);
        }`,
    });
    this.disposables.push(this.rackLights);

    this.front();
    this.inside = new THREE.Group();
    this.inside.visible = false;
    this.group.add(this.inside);
    this.interior();
    this.light = new THREE.PointLight('#8fd6ff', 0, 24, 1.4);
    this.light.position.set(this.cx, hq.y + hq.H - 1.0, this.zc);
    this.group.add(this.light);
    this.note(root, lamps);
    if (this.unlocked) this.finishOpen();
  }

  box(parent, m, w, h, d, x, y, z, ry = 0) {
    const o = new THREE.Mesh(UNIT, m);
    o.scale.set(w, h, d);
    o.position.set(x, y, z);
    o.rotation.y = ry;
    parent.add(o);
    return o;
  }

  // ---- the entrance: door slab, pin pad, warning light ----
  front() {
    const { hq, mats } = this;
    const yaw = Math.atan2(hq.n[0], hq.n[1]);
    const door = new THREE.Group();
    door.position.set(hq.door[0], hq.y, hq.door[1]);
    door.rotation.y = yaw;
    this.group.add(door);
    this.slab = new THREE.Group();
    this.slab.position.set(0, 0, -hq.t * 0.5);
    door.add(this.slab);
    this.box(this.slab, mats.steel, hq.width + 0.06, hq.height + 0.04, 0.14, 0, hq.height / 2, 0);
    for (let i = 0; i < 3; i++) this.box(this.slab, mats.dark, hq.width - 0.2, 0.05, 0.03, 0, hq.height * (0.25 + i * 0.25), 0.08);
    this.bar = this.box(this.slab, this.ledOff, hq.width * 0.5, 0.05, 0.02, 0, 1.45, 0.075);

    this.pad = new THREE.Group();
    this.pad.position.set(hq.pad[0], hq.y + 1.15, hq.pad[1]);
    this.pad.rotation.y = yaw;
    this.group.add(this.pad);
    this.box(this.pad, mats.dark, 0.5, 0.78, 0.05, 0, 0.02, 0.025);
    this.lamp = new THREE.Mesh(UNIT, this.ledOff);
    this.lamp.scale.set(0.2, 0.05, 0.02);
    this.lamp.position.set(0, 0.31, 0.06);
    this.pad.add(this.lamp);
    loadPad().then((src) => {
      if (this.dead) return;
      const m = src.clone(true);
      m.scale.setScalar(0.04);
      m.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(m);
      const c = b.getCenter(new THREE.Vector3());
      const holder = new THREE.Group();
      m.position.set(-c.x, -c.y, -b.min.z);
      holder.add(m);
      holder.position.set(0, -0.06, 0.05);
      this.pad.add(holder);
    }).catch((e) => console.error('the pin pad failed to load', e));

    // the doorway is shut: you cannot walk through the slab
    const [wx, wz] = this.world(hq.door[0], hq.door[1]);
    this.doorSolid = this.solids.add(wx, wz, yaw + (this.lot.turn > 0 ? 0 : Math.PI), hq.width / 2 + 0.12, 0.35, 0, hq.y + hq.height + 1);
    [this.padX, this.padZ] = this.world(hq.pad[0], hq.pad[1]);
  }

  // ---- the command centre ----
  interior() {
    const { hq, mats, feeds } = this;
    const [X0, X1, Z0, Z1] = hq.inner;
    const Y = hq.y, ceil = hq.y + hq.H - 0.3;
    const s = hq.stair;
    // the stair well and the space in front of it stay clear; the wall of screens skips it if it touches the back wall
    const keep = { x0: s.x0 - 0.9, x1: s.x1 + (s.rot ? 1.6 : 0.9), z0: s.z0 - 0.9, z1: s.z1 + (s.rot ? 0.9 : 1.8) };
    const blocked = (x0, x1, z0, z1) => x1 > keep.x0 && x0 < keep.x1 && z1 > keep.z0 && z0 < keep.z1;
    let xa = X0 + 0.5, xb = X1 - 0.5;
    if (s.z0 < Z0 + 1.4) {
      const left = [xa, s.x0 - 0.6], right = [s.x1 + (s.rot ? 1.6 : 0.8), xb];
      [xa, xb] = left[1] - left[0] > right[1] - right[0] ? left : right;
    }
    const seg = xb - xa;
    this.cx = (xa + xb) / 2;
    this.zc = Z0 + 5.2;
    const ins = this.inside;

    // the wall of screens: one big four-way picture in the middle, single feeds either side
    this.box(ins, mats.bezel, seg, ceil - Y - 0.05, 0.02, this.cx, Y + (ceil - Y - 0.05) / 2, Z0 + 0.012);
    const z = Z0 + 0.04;
    const screen = (kind, w, h, x, y, zz, ry = 0, parent = ins) => {
      const g = new THREE.Group();
      g.position.set(x, y, zz);
      g.rotation.y = ry;
      this.box(g, mats.bezel, w + 0.06, h + 0.06, 0.04, 0, 0, 0);
      const m = new THREE.Mesh(PLANE, kind === 'multi' ? feeds.multi : feeds.materialFor(kind));
      m.scale.set(w, h, 1);
      m.position.z = 0.022;
      g.add(m);
      parent.add(g);
    };
    screen('multi', 2.88, 1.62, this.cx, Y + 1.82, z);
    const tw = 1.44, th = 0.81, pitch = tw + 0.08;
    const cols = Math.max(0, Math.min(3, Math.floor((seg / 2 - 1.44 - 0.12) / pitch)));
    let n = 0;
    for (const side of [-1, 1]) for (let c = 0; c < cols; c++) for (const row of [0, 1]) {
      screen(feeds.pick(n++), tw, th, this.cx + side * (1.44 + 0.12 + tw / 2 + c * pitch), Y + 1.4 + row * 0.87, z);
    }

    // consoles facing the wall: desks, monitors, chairs
    const count = Math.max(2, Math.min(5, Math.floor(seg / 3.1)));
    for (const [row, dz] of [[0, 4.0], [1, 6.5]]) for (let i = 0; i < count; i++) {
      const x = this.cx + (i - (count - 1) / 2) * 3.1, zz = Z0 + dz;
      if (blocked(x - 1.3, x + 1.3, zz - 0.7, zz + 1.7)) continue;
      const d = new THREE.Group();
      d.position.set(x, Y, zz);
      ins.add(d);
      this.box(d, mats.desk, 2.2, 0.05, 0.9, 0, 0.74, 0);
      this.box(d, mats.dark, 0.05, 0.72, 0.8, -1.05, 0.36, 0);
      this.box(d, mats.dark, 0.05, 0.72, 0.8, 1.05, 0.36, 0);
      this.box(d, mats.dark, 2.0, 0.4, 0.04, 0, 0.5, -0.38);
      this.box(d, mats.bezel, 0.46, 0.02, 0.16, 0.1, 0.775, 0.22);
      for (const k of [-1, 1]) {
        this.box(d, mats.dark, 0.05, 0.22, 0.05, k * 0.52, 0.89, -0.22);
        screen(feeds.pick(n++ + row * 3), 0.62, 0.36, k * 0.52, 1.1, -0.2, -k * 0.2, d);
      }
      const ch = new THREE.Group();
      ch.position.set(x + (i % 2 ? 0.2 : -0.15), Y, zz + 1.0);
      ch.rotation.y = (row + i) % 2 ? 0.35 : -0.25;
      ins.add(ch);
      this.box(ch, mats.fabric, 0.5, 0.08, 0.5, 0, 0.5, 0);
      this.box(ch, mats.fabric, 0.5, 0.55, 0.07, 0, 0.8, 0.25);
      this.box(ch, mats.dark, 0.06, 0.45, 0.06, 0, 0.25, 0);
      this.box(ch, mats.dark, 0.55, 0.05, 0.05, 0, 0.04, 0);
      this.box(ch, mats.dark, 0.05, 0.05, 0.55, 0, 0.04, 0);
      const [wx, wz] = this.world(x, zz);
      this.solids.add(wx, wz, this.group.rotation.y, 1.15, 0.5, Y, Y + 0.85);
    }

    // server racks down the right-hand wall
    const racks = 5;
    for (let k = 0; k < racks; k++) {
      const r = new THREE.Group();
      r.position.set(X1 - 0.5, Y, Z0 + 1.4 + k * 0.78);
      r.rotation.y = -Math.PI / 2;
      ins.add(r);
      this.box(r, mats.dark, 0.72, 2.15, 0.9, 0, 1.075, 0);
      const f = new THREE.Mesh(PLANE, this.rackLights);
      f.scale.set(0.62, 1.95, 1);
      f.position.set(0, 1.08, 0.452);
      r.add(f);
    }
    {
      const [wx, wz] = this.world(X1 - 0.5, Z0 + 1.4 + ((racks - 1) * 0.78) / 2);
      this.solids.add(wx, wz, this.group.rotation.y, 0.5, ((racks - 1) * 0.78) / 2 + 0.42 + 0.05, Y, Y + 2.2);
    }

    // floor mat and ceiling lights
    const mat = new THREE.Mesh(PLANE, mats.mat);
    mat.rotation.x = -Math.PI / 2;
    mat.scale.set(seg, 5.4, 1);
    mat.position.set(this.cx, Y + 0.014, Z0 + 5.3);
    ins.add(mat);
    for (const dz of [3.2, 6.6]) for (const dx of [-3.2, 3.2]) this.box(ins, this.strip, 4.6, 0.04, 0.14, this.cx + dx * (seg > 9 ? 1 : 0.7), ceil - 0.03, Z0 + dz);
  }

  // ---- the note with the code, taped to a street lamp ----
  note(root, lamps) {
    const [dx, dz] = this.world(this.hq.door[0], this.hq.door[1]);
    const dist = (l) => Math.hypot(l.x - dx, l.z - dz);
    let pool = lamps.filter((l) => Math.abs(l.lean) < 0.03 && dist(l) > 16 && dist(l) < 42);
    if (!pool.length) pool = [...lamps].sort((a, b) => dist(a) - dist(b)).slice(2, 6);
    const lamp = pool[Math.floor(makeRng(hashString(`note:${this.seed}`), 'afterlight')() * pool.length)];
    this.noteTex = paperTexture(this.code);
    const paper = new THREE.Mesh(PLANE, new THREE.MeshStandardMaterial({ map: this.noteTex, roughness: 0.95, side: THREE.DoubleSide }));
    this.disposables.push(paper.material);
    const nx = (dx - lamp.x) / dist(lamp), nz = (dz - lamp.z) / dist(lamp);
    paper.scale.set(0.2, 0.25, 1);
    paper.position.set(lamp.x + nx * 0.125, 1.55, lamp.z + nz * 0.125);
    paper.rotation.set(0, Math.atan2(nx, nz), 0.05);
    root.add(paper);
    this.paper = paper;
    this.noteX = lamp.x; this.noteZ = lamp.z;
  }

  noteLines() { return NOTE_LINES(this.code); }

  /** What is within reach of the player (feet at f, looking along yaw): 'pad', 'note' or null. */
  reach(f, yaw) {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const aim = (x, z, r) => {
      const dx = x - f.x, dz = z - f.z, d = Math.hypot(dx, dz);
      return d < r && (d < 0.7 || (dx * fx + dz * fz) / d > 0.35);
    };
    if (!this.unlocked && Math.abs(f.y - this.hq.y) < 1.7 && aim(this.padX, this.padZ, 2.1)) return 'pad';
    if (aim(this.noteX, this.noteZ, 2.0) && f.y < 1) return 'note';
    return null;
  }

  tryCode(code) {
    if (code !== this.code) return false;
    this.unlock();
    return true;
  }

  unlock() {
    this.unlocked = true;
    try { localStorage.setItem(this.storeKey, '1'); } catch { /* storage is blocked */ }
    this.ledOff.color.set('#27ff6a');
  }

  finishOpen() {
    this.unlock();
    this.open = 1;
    this.slab.position.y = this.hq.height + 0.2;
    this.slab.visible = false;
    this.doorSolid.active = false;
  }

  /** f: the player's feet, entry: the tower entry when its detailed version is loaded. */
  update(dt, f, near) {
    // the furnished room is only drawn once the building's detailed version is there
    const full = Boolean(near);
    this.inside.visible = full;
    const gap = Math.hypot(f.x - this.lot.x, f.z - this.lot.z);
    this.active = full && gap < 26;
    this.light.intensity = THREE.MathUtils.damp(this.light.intensity, this.active ? 4.5 : 0, 4, dt);
    if (this.unlocked && this.open < 1) {
      this.open = Math.min(1, this.open + dt / 1.6);
      this.slab.position.y = this.open * (this.hq.height + 0.2);
      if (this.open >= 1) this.finishOpen();
    }
    this.doorSolid.active = !this.unlocked;
  }

  dispose() {
    this.dead = true;
    this.disposables.forEach((d) => d.dispose());
    this.noteTex?.dispose();
    this.paper?.removeFromParent();
    this.group.removeFromParent();
  }
}
