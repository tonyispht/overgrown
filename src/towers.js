// Places the towers: every one as a shell with its ivy, the closest ones swapped for walkable versions.
import * as THREE from 'three';
import { run } from './worker.js';
import { weathered, leafMesh } from './materials.js';
import { IvyGrid } from './climb.js';
import { GridCollider } from '../vendor/building-generator/city/collision.js';
import { TEXTURE_SIZE } from '../vendor/building-generator/src/core/textures.js';

const FULL_IN = 22, FULL_OUT = 34;
export const gap = (l, x, z) => Math.hypot(Math.max(Math.abs(x - l.x) - l.w / 2, 0), Math.max(Math.abs(z - l.z) - l.d / 2, 0));

/** Runs jobs on blob workers, or on this thread where a page may not start workers. */
export class Jobs {
  constructor() {
    this.queue = [];
    this.waiting = new Map();
    this.next = 1;
    this.workers = [];
    try {
      const url = URL.createObjectURL(new Blob([__WORKER__], { type: 'text/javascript' }));
      const n = Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 4) - 2));
      for (let i = 0; i < n; i++) {
        const w = new Worker(url);
        w.onmessage = ({ data }) => {
          const job = this.waiting.get(data.id);
          this.waiting.delete(data.id);
          w.job = null;
          if (data.error) console.error(data.error);
          job?.done(data.result);
          this.pump();
        };
        w.onerror = (e) => { // workers blocked: finish everything here instead
          console.warn('worker failed', e.message);
          for (const x of this.workers) { if (x.job) this.queue.unshift(x.job); x.terminate(); }
          this.workers = [];
          this.pump();
        };
        this.workers.push(w);
      }
    } catch { this.workers = []; }
  }
  add(kind, lot, done, urgent) {
    const job = { id: this.next++, kind, lot, done };
    urgent ? this.queue.unshift(job) : this.queue.push(job);
    this.pump();
    return job;
  }
  pump() {
    if (!this.workers.length) {
      if (this.busy || !this.queue.length) return;
      this.busy = true;
      setTimeout(() => {
        const job = this.queue.shift();
        this.busy = false;
        if (job) try { job.done(run(job.kind, job.lot)); } catch (e) { console.error(e); }
        this.pump();
      }, 16);
      return;
    }
    for (const w of this.workers) {
      if (w.job || !this.queue.length) continue;
      const job = (w.job = this.queue.shift());
      this.waiting.set(job.id, job);
      w.postMessage({ id: job.id, kind: job.kind, lot: job.lot });
    }
  }
  clear() { this.queue = []; this.waiting.clear(); }
}

export class Towers {
  constructor(root, lots, jobs, leaves) {
    this.root = root;
    this.jobs = jobs;
    this.leaves = leaves;
    this.textures = {};
    this.materials = new Map();
    this.shellMaterial = weathered(new THREE.MeshLambertMaterial({ vertexColors: true }), 'glow');
    this.entries = lots.filter((l) => !l.park).map((lot) => ({ lot, shell: null, full: null, loading: false }));
    this.dead = false;
    this.done = 0;
    this.ivy = new IvyGrid(); // where the climbable ivy hangs, filled in as shells arrive
  }

  load(onProgress) {
    return new Promise((resolve) => {
      this.jobs.add('textures', null, (pixels) => {
        for (const [name, data] of Object.entries(pixels)) {
          const t = new THREE.DataTexture(data, TEXTURE_SIZE, TEXTURE_SIZE);
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          t.colorSpace = THREE.SRGBColorSpace;
          t.magFilter = THREE.LinearFilter;
          t.minFilter = THREE.LinearMipmapLinearFilter;
          t.generateMipmaps = true;
          t.anisotropy = 4;
          t.needsUpdate = true;
          this.textures[name] = t;
        }
        // nearest first, so the opening view fills in early
        for (const e of [...this.entries].sort((a, b) => gap(a.lot, 37, 0) - gap(b.lot, 37, 0))) {
          this.jobs.add('shell', e.lot, (r) => {
            if (this.dead) return;
            this.addShell(e, r);
            onProgress(++this.done / this.entries.length);
            if (this.done === this.entries.length) resolve();
          });
        }
      }, true);
    });
  }

  place(object, lot) {
    object.position.set(lot.x, 0, lot.z);
    object.rotation.y = lot.turn > 0 ? 0 : Math.PI;
    object.updateMatrixWorld(true);
    object.matrixAutoUpdate = false;
    this.root.add(object);
  }

  addShell(e, r) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(r.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(r.nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(r.col, 3));
    g.setAttribute('glow', new THREE.BufferAttribute(r.glow, 1));
    g.setIndex(new THREE.BufferAttribute(r.index, 1));
    e.shell = new THREE.Mesh(g, this.shellMaterial);
    this.place(e.shell, e.lot);
    this.ivy.addFlora(e.lot, r.flora);
    e.flora = leafMesh(r.flora, this.leaves);
    e.floraCount = e.flora.count;
    this.place(e.flora, e.lot);
  }

  material(mat, vertexColors) {
    const key = `${JSON.stringify(mat)}${vertexColors}`;
    let m = this.materials.get(key);
    if (!m) {
      const kind = mat.slot === 'glassLit' ? '1.0' : mat.slot === 'glow' ? '2.0' : mat.slot === 'glass' ? '3.0' : '0.0';
      m = new THREE.MeshLambertMaterial({ color: mat.color, vertexColors, map: mat.map ? this.textures[mat.map] : null });
      if (mat.double) m.side = THREE.DoubleSide;
      if (mat.slot === 'glassLit') { m.transparent = true; m.depthWrite = false; } // clear from inside, see materials.js
      if (mat.opacity < 1) { m.transparent = true; m.opacity = 0.45; m.depthWrite = false; }
      if (mat.slot === 'glow') m.color.setHex(mat.emissive || mat.color);
      this.materials.set(key, weathered(m, kind));
    }
    return m;
  }

  addFull(e, r) {
    const group = new THREE.Group();
    for (const m of r.meshes) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(m.nor, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2));
      if (m.col) g.setAttribute('color', new THREE.BufferAttribute(m.col, 3));
      g.setIndex(new THREE.BufferAttribute(m.index, 1));
      group.add(new THREE.Mesh(g, this.material(m.mat, Boolean(m.col))));
    }
    const { lot } = e;
    this.place(group, lot);
    e.full = { group, body: { x: lot.x, z: lot.z, turn: lot.turn, tree: new GridCollider(r.collision, r.grid), reach: Math.max(lot.w, lot.d) / 2 + 6 } };
    e.shell.visible = false;
  }

  dropFull(e) {
    if (!e.full) return;
    this.root.remove(e.full.group);
    e.full.group.children.forEach((m) => m.geometry.dispose());
    e.full = null;
    e.shell.visible = true;
  }

  update(x, z, density) {
    for (const e of this.entries) {
      const d = gap(e.lot, x, z);
      if (e.flora) e.flora.count = Math.floor(e.floraCount * density * (d < 55 ? 1 : 0.7));
      if (d > FULL_OUT) this.dropFull(e);
      if (d < FULL_IN && !e.full && !e.loading && e.shell) {
        e.loading = true;
        this.jobs.add('full', e.lot, (r) => {
          e.loading = false;
          if (!this.dead && !e.full && gap(e.lot, this.x, this.z) < FULL_OUT) this.addFull(e, r);
        }, true);
      }
    }
    this.x = x; this.z = z;
  }

  bodies() { return this.entries.filter((e) => e.full).map((e) => e.full.body); }

  /** A tower without its detailed version yet is solid, so you cannot walk into thin walls. */
  block(p) {
    for (const e of this.entries) {
      if (e.full) continue;
      const l = e.lot, m = 0.4;
      const dx = p.x - l.x, dz = p.z - l.z, ox = l.w / 2 + m - Math.abs(dx), oz = l.d / 2 + m - Math.abs(dz);
      if (ox <= 0 || oz <= 0) continue;
      if (ox < oz) p.x += Math.sign(dx || 1) * ox;
      else p.z += Math.sign(dz || 1) * oz;
    }
  }

  inside(x, z) { return this.entries.find((e) => e.full && gap(e.lot, x, z) === 0) || null; }

  dispose() {
    this.dead = true;
    for (const e of this.entries) {
      this.dropFull(e);
      e.shell?.geometry.dispose();
      if (e.flora) { e.flora.geometry.dispose(); e.flora.dispose(); }
    }
    Object.values(this.textures).forEach((t) => t.dispose());
    this.materials.forEach((m) => m.dispose());
    this.shellMaterial.dispose();
  }
}
