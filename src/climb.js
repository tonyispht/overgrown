// Climbing the ivy on tower walls. IvyGrid remembers where the ivy cards hang (world space, coarse cells);
// Climber grabs the wall when you push into ivy, climbs it, lets you lean out to look around, and mantles
// you over the edge at the top (ledge, parapet or roof).
import * as THREE from 'three';
import { Capsule } from 'three/addons/math/Capsule.js';
import { TILE } from './leaf.js';
import { RADIUS, HEIGHT } from '../vendor/building-generator/city/player.js';

const CELL = 0.75;
const key = (ix, iy, iz) => (ix + 1024) + 2048 * (iz + 1024) + 4194304 * (iy + 8);

export class IvyGrid {
  constructor() { this.cells = new Map(); }

  /** Index one tower's packed ivy cards (building space) into world cells. */
  addFlora(lot, packed) {
    const { matrix: m, data: d } = packed, t = lot.turn > 0 ? 1 : -1;
    for (let i = 0; i < d.length / 2; i++) {
      if (d[i * 2] !== TILE.ivy) continue;
      const o = i * 16, ny = m[o + 9], y = m[o + 13];
      if (y < 0.8 || Math.abs(ny) > 0.6) continue; // wall ivy and hanging curtains only, not ground cover
      const x = lot.x + m[o + 12] * t, z = lot.z + m[o + 14] * t;
      const ix = Math.floor(x / CELL), iy = Math.floor(y / CELL), iz = Math.floor(z / CELL);
      const k = key(ix, iy, iz);
      let c = this.cells.get(k);
      if (!c) this.cells.set(k, (c = [0, 0, 0]));
      c[0] += m[o + 8] * t; c[1] += m[o + 10] * t; c[2]++;
    }
  }

  /** Ivy cell at a point: [outward nx, nz, count] or undefined. */
  at(x, y, z) { return this.cells.get(key(Math.floor(x / CELL), Math.floor(y / CELL), Math.floor(z / CELL))); }
}

const cap = new Capsule(new THREE.Vector3(), new THREE.Vector3(), RADIUS);

/** True when the player capsule at (x, y, z) overlaps any nearby building. */
export function hits(bodies, x, y, z) {
  for (const b of bodies) {
    const t = b.turn;
    const lx = (x - b.x) * t, lz = (z - b.z) * t;
    if (Math.abs(lx) > b.reach || Math.abs(lz) > b.reach) continue;
    cap.start.set(lx, y + RADIUS, lz);
    cap.end.set(lx, y + HEIGHT - RADIUS, lz);
    const h = b.tree.capsuleIntersect(cap);
    if (h && h.depth > 1e-4) return true;
  }
  return false;
}

export const UP = 2.0, DOWN = 2.6, SHIFT = 1.2;

export class Climber {
  constructor(grid) {
    this.grid = grid;
    this.on = false;
    this.nx = 0; this.nz = 0;   // outward wall normal (from wall toward you)
    this.latch = false;
    this.mantle = 0;            // > 0 while hauling over the top
    this.pulled = 0;
    this.idle = 0;
    this.lean = 0;              // 0..1, how far you hang out from the wall
    this.cool = 0;              // brief lockout after letting go
  }

  reset() { this.latch = false; this.on = false; this.mantle = 0; this.lean = 0; this.idle = 0; this.cool = 0; }

  /** Ivy within reach of the body at feet position f, looking along (dx, dz). Returns [nx, nz] or null. */
  probe(f, dx, dz) {
    let nx = 0, nz = 0, n = 0;
    for (const d of [0.35, 0.7, 1.05]) for (const h of [0.5, 1.1, 1.6]) {
      const c = this.grid.at(f.x + dx * d, f.y + h, f.z + dz * d);
      if (c) { nx += c[0]; nz += c[1]; n += c[2]; }
    }
    if (!n) return null;
    const l = Math.hypot(nx, nz);
    if (l < 1e-3) return [-dx, -dz];
    return [nx / l, nz / l];
  }

  /** Grab the wall: you were pushing forward (fdx, fdz) into ivy and not getting anywhere. */
  tryGrab(f, fdx, fdz, player, bodies) {
    if (this.on || this.cool > 0) return false;
    const n = this.probe(f, fdx, fdz);
    if (!n) return false;
    // the ivy must face you, not hang on the far side of a corner
    if (n[0] * fdx + n[1] * fdz > -0.25) return false;
    if (!hits(bodies, f.x + fdx * 0.2, f.y, f.z + fdz * 0.2)) return false; // only a real, loaded wall
    this.nx = n[0]; this.nz = n[1];
    this.on = true; this.mantle = 0; this.pulled = 0; this.idle = 0; this.lean = 0;
    player.vy = 0; player.onFloor = false;
    return true;
  }

  /** True when there is no floor half a metre ahead (and we are well off the street): a roof or ledge edge. */
  atEdge(f, fdx, fdz, bodies) {
    return f.y > 2 && !hits(bodies, f.x + fdx * 0.5, f.y - 0.15, f.z + fdz * 0.5);
  }

  /** From the top: standing at a wall edge pushing outward with ivy hanging below, swing over and hang on. */
  tryDescend(f, fdx, fdz, player, bodies) {
    if (this.on || this.cool > 0 || !player.onFloor) return false;
    if (hits(bodies, f.x, f.y + 1.2, f.z)) return false; // roofed over: you're indoors, not at an edge
    for (const d of [0.5, 0.8, 1.1, 1.5, 2.0]) for (const h of [-0.6, -1.3, -2.2, -3.2]) {
      const c = this.grid.at(f.x + fdx * d, f.y + h, f.z + fdz * d);
      if (!c) continue;
      const l = Math.hypot(c[0], c[1]);
      const n = l < 1e-3 ? [-fdx, -fdz] : [c[0] / l, c[1] / l];
      if (n[0] * fdx + n[1] * fdz < 0.25) continue; // ivy on a different face of the building
      // find a spot just outside the wall below the edge: back out of the wall if inside it, then press in until touching
      const y = f.y - 1.4;
      let x = f.x + fdx * d, z = f.z + fdz * d, ok = false;
      for (let i = 0; i < 24 && hits(bodies, x, y, z); i++) { x += n[0] * 0.05; z += n[1] * 0.05; }
      if (hits(bodies, x, y, z)) continue;
      for (let i = 0; i < 40; i++) {
        if (hits(bodies, x - n[0] * 0.05, y, z - n[1] * 0.05)) { ok = true; break; }
        x -= n[0] * 0.05; z -= n[1] * 0.05;
      }
      if (!ok) continue;
      f.x = x; f.y = y; f.z = z;
      this.nx = n[0]; this.nz = n[1];
      this.on = true; this.mantle = 0; this.pulled = 0; this.idle = 0; this.lean = 0; this.lost = 0;
      this.latch = true; // you were pushing forward to get here: don't climb straight back up until you let go
      player.vy = 0; player.onFloor = false;
      return true;
    }
    return false;
  }

  release(player) {
    this.on = false; this.mantle = 0; this.lean = 0; this.cool = 0.5;
    player.vy = 0;
  }

  /** One frame of climbing. up/side are -1..1 input, rx/rz the camera's right vector. */
  step(dt, f, player, up, side, rx, rz, bodies) {
    this.cool = Math.max(0, this.cool - dt);
    if (!this.on) return;
    player.vy = 0; player.onFloor = false;
    if (this.latch) { if (up > 0) up = 0; else this.latch = false; }

    if (this.mantle > 0) { this.haul(dt, f, player, bodies); return; }

    const { nx, nz } = this;
    // along the wall
    const tx = -nz, tz = nx;
    const lat = side * SHIFT * (tx * rx + tz * rz);
    const dy = up * (up > 0 ? UP : DOWN) * dt;
    const moving = Math.abs(up) > 0.05 || Math.abs(side) > 0.05;
    this.idle = moving ? 0 : this.idle + dt;
    this.lean = THREE.MathUtils.damp(this.lean, this.idle > 0.3 ? 1 : 0, 5, dt);

    // stay snug against the wall: if the capsule no longer touches it, ease in
    const snug = () => hits(bodies, f.x - nx * 0.12, f.y, f.z - nz * 0.12);

    if (Math.abs(side) > 0.05) {
      const px = f.x + tx * lat * dt, pz = f.z + tz * lat * dt;
      const ok = this.grid.at(px - nx * 0.5, f.y + 1.1, pz - nz * 0.5) || hits(bodies, px - nx * 0.12, f.y, pz - nz * 0.12);
      if (ok && !hits(bodies, px, f.y, pz)) { f.x = px; f.z = pz; }
    }

    if (dy !== 0) {
      const y2 = f.y + dy;
      const heldAt = (y) => this.grid.at(f.x - nx * 0.5, y + 1.1, f.z - nz * 0.5) || this.grid.at(f.x - nx * 0.5, y + 1.6, f.z - nz * 0.5)
        || hits(bodies, f.x - nx * 0.12, y, f.z - nz * 0.12);
      if (dy > 0 && !heldAt(y2)) {
        // a window or a bare patch: keep going if wall or vine resumes within a couple of metres, otherwise this is the top
        let more = false;
        for (let h = 0.5; h <= 2.5 && !more; h += 0.5) more = heldAt(y2 + h);
        if (!more) { this.mantle = 2.5; this.pulled = 0; return; }
      }
      if (y2 <= 0.02) { f.y = 0; player.onFloor = true; this.release(player); return; }
      f.y = y2;
    }
    if (!snug() && !this.grid.at(f.x - nx * 0.5, f.y + 1.1, f.z - nz * 0.5)) {
      // nothing holds you here (a window, a cut vine): hang on briefly, then let go
      this.lost = (this.lost || 0) + dt;
      if (this.lost > 0.7 && dy === 0) this.release(player);
    } else this.lost = 0;
  }

  /** Over the top: lift clear of whatever the wall top is, then slide inward and let normal walking take over. */
  haul(dt, f, player, bodies) {
    this.mantle -= dt;
    if (hits(bodies, f.x, f.y, f.z)) f.y += 2.2 * dt;
    else if (this.pulled < 1.0 || (this.pulled < 4 && !hits(bodies, f.x, f.y - 0.25, f.z))) { const s = 1.4 * dt; f.x -= this.nx * s; f.z -= this.nz * s; this.pulled += s; }
    else { this.release(player); return; }
    if (this.mantle <= 0) this.release(player);
  }
}
