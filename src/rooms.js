// Partition walls: every floor of a tower gets a corridor down its long axis with rooms either side, doorways into
// the corridor, and a few doorways between neighbouring rooms. The stair well, the entrance lobby and window
// positions are kept clear. Output is one mesh plus collision triangles in the tower's own coordinates.
import { makeRng } from '../vendor/building-generator/src/core/rng.js';
import { pointInLoops } from '../vendor/building-generator/src/core/footprint.js';
import { SLAB } from '../vendor/building-generator/src/core/plan.js';

const THICK = 0.14, DOOR_W = 1.0, DOOR_H = 2.1, STEP = 0.25, COLOR = 0xb4afa2;

export function makeRooms(plan, { skipGround = false } = {}) {
  const boxes = [];
  const t = plan.thickness;
  const s = plan.stair;
  const keep = s && { x0: s.x0 - 0.9, x1: s.x1 + (s.rot ? 1.8 : 0.9), z0: s.z0 - 0.9, z1: s.z1 + (s.rot ? 0.9 : 1.8) };
  const entry = plan.doors[0] && (() => {
    const { wall, door } = plan.doors[0], u = (door.u0 + door.u1) / 2;
    return [wall.a[0] + wall.dir[0] * u - wall.n[0] * 1.2, wall.a[1] + wall.dir[1] * u - wall.n[1] * 1.2];
  })();

  for (const L of plan.levels) {
    if (L.index < 0 || (L.index === 0 && skipGround)) continue;
    if (plan.damage && !plan.damage.keepsFloor(L)) continue;
    const loops = L.inner;
    const xs = loops[0].map((p) => p[0]), zs = loops[0].map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    const alongX = x1 - x0 >= z1 - z0;
    const a0 = alongX ? x0 : z0, a1 = alongX ? x1 : z1, b0 = alongX ? z0 : x0, b1 = alongX ? z1 : x1;
    if (b1 - b0 < 6.2 || a1 - a0 < 8) continue;
    const rng = makeRng(plan.cfg.seed, 'rooms', L.index);
    const P = (a, b) => (alongX ? [a, b] : [b, a]);
    const inside = (a, b) => { const [x, z] = P(a, b); return pointInLoops(loops, x, z); };
    const free = (a, b) => {
      const [x, z] = P(a, b);
      if (keep && x > keep.x0 && x < keep.x1 && z > keep.z0 && z < keep.z1) return false;
      if (L.index === 0 && entry && Math.hypot(x - entry[0], z - entry[1]) < 2.8) return false;
      return true;
    };
    const y0 = L.y, y1 = L.index === plan.levels[plan.levels.length - 1].index ? L.top - 0.06 : L.top - SLAB;

    // a window or door in an outside wall where a partition would meet it
    const clash = (a, b) => {
      const [x, z] = P(a, b);
      for (const w of L.walls) {
        if (w.loop !== 0) continue;
        const dx = x - w.a[0], dz = z - w.a[1];
        const u = dx * w.dir[0] + dz * w.dir[1], d = dx * w.n[0] + dz * w.n[1];
        if (u < 0 || u > w.len || Math.abs(d + t) > 0.6) continue;
        if (w.openings.some((o) => u + 0.2 > o.u0 - 0.15 && u - 0.2 < o.u1 + 0.15)) return true;
      }
      return false;
    };

    // a wall along `axis` at fixed position `at`, from `from` to `to`, with doorways at `doors` (centres)
    const run = (axisA, at, from, to, doors) => {
      // axisA true: runs along the long axis (a varies, b = at); false: crosses it (b varies, a = at)
      const pt = (v) => (axisA ? [v, at] : [at, v]);
      const ok = (v) => { const [a, b] = pt(v); return inside(a, b) && free(a, b); };
      let start = null;
      const pieces = [];
      for (let v = from; v <= to + 1e-6; v += STEP) {
        if (ok(v)) { if (start === null) start = v; } else if (start !== null) { pieces.push([start, v - STEP]); start = null; }
      }
      if (start !== null) pieces.push([start, to]);
      for (let [p, q] of pieces) {
        // bury the ends in the outside wall, but not where the stair or lobby cut the wall short
        if (ok(p - STEP) === false && inside(...pt(p - STEP)) === false) p -= 0.18;
        if (ok(q + STEP) === false && inside(...pt(q + STEP)) === false) q += 0.18;
        if (q - p < 0.9) continue;
        const cuts = doors.filter((d) => d > p + 0.4 && d < q - 0.4).sort((m, n) => m - n);
        let cur = p;
        for (const d of cuts) {
          seg(axisA, at, cur, d - DOOR_W / 2, 0, y1 - y0);
          seg(axisA, at, d - DOOR_W / 2, d + DOOR_W / 2, DOOR_H, y1 - y0); // lintel
          cur = d + DOOR_W / 2;
        }
        seg(axisA, at, cur, q, 0, y1 - y0);
      }
    };
    const seg = (axisA, at, from, to, lo, hi) => {
      if (to - from < 0.02 || hi - lo < 0.02) return;
      const [pa, pb] = axisA ? [[from, to], [at - THICK / 2, at + THICK / 2]] : [[at - THICK / 2, at + THICK / 2], [from, to]];
      const [ax0, ax1] = alongX ? pa : pb, [az0, az1] = alongX ? pb : pa;
      boxes.push([ax0, ax1, y0 + lo, y0 + hi, az0, az1]);
    };

    const bc = (b0 + b1) / 2 + rng.range(-0.9, 0.9), half = 0.95;
    const walls = [[bc - half, b0], [bc + half, b1]];
    for (const [edge, outer] of walls) {
      // cross walls, staggered from side to side
      const cuts = [];
      let a = a0 + rng.range(3.2, 5);
      while (a < a1 - 3.2) {
        let pos = a;
        for (let k = 0; k < 9 && clash(pos, outer) ; k++) pos = a + (k % 2 ? -1 : 1) * Math.ceil((k + 1) / 2) * 0.25;
        cuts.push(pos);
        a += rng.range(3.6, 5.6);
      }
      const cells = [a0, ...cuts, a1];
      const doors = [];
      for (let i = 0; i < cells.length - 1; i++) doors.push((cells[i] + cells[i + 1]) / 2 + rng.range(-0.4, 0.4));
      run(true, edge, a0 - 0.18, a1 + 0.18, doors);
      for (const c of cuts) {
        const between = rng() < 0.35 ? [(edge + outer) / 2 + rng.range(-0.6, 0.6)] : [];
        run(false, c, Math.min(edge, outer) - 0.1, Math.max(edge, outer) + 0.1, between);
      }
    }
  }
  if (!boxes.length) return null;

  // boxes to one mesh and a triangle soup for collision
  const n = boxes.length, pos = new Float32Array(n * 72), nor = new Float32Array(n * 72), uv = new Float32Array(n * 48), index = new Uint32Array(n * 36);
  const tris = new Float32Array(n * 108);
  const FACES = [
    [[1, 0, 0], [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]]], [[-1, 0, 0], [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]]],
    [[0, 1, 0], [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]]], [[0, -1, 0], [[0, 0, 1], [0, 0, 0], [1, 0, 0], [1, 0, 1]]],
    [[0, 0, 1], [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]]], [[0, 0, -1], [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]]],
  ];
  let v = 0, ti = 0;
  boxes.forEach(([xa, xb, ya, yb, za, zb], i) => {
    for (const [nrm, corners] of FACES) {
      const base = v;
      for (const c of corners) {
        pos.set([c[0] ? xb : xa, c[1] ? yb : ya, c[2] ? zb : za], v * 3);
        nor.set(nrm, v * 3);
        v++;
      }
      index.set([base, base + 1, base + 2, base, base + 2, base + 3], (base / 4) * 6);
      for (const k of [0, 1, 2, 0, 2, 3]) tris.set(pos.subarray((base + k) * 3, (base + k) * 3 + 3), ti++ * 3);
    }
  });
  const mat = { slot: 'wall', color: COLOR, map: null, emissive: 0, double: false, opacity: 1 };
  return { mesh: { pos, nor, uv, col: undefined, index, mat }, tris };
}
