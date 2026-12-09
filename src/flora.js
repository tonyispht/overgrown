// Grows ivy, hanging vines and rooftop growth over one generated building, using its own wall plan.
import { makeRng, valueNoise } from '../vendor/building-generator/src/core/rng.js';
import { Cards, GREENS, TILE } from './leaf.js';

export function growFlora(plan, seed, lush, cam = null) {
  const keep = cam ? [].concat(cam) : [];
  const rng = makeRng(seed, 'flora');
  const cards = new Cards();
  const ground = plan.ground;
  const top = plan.wallTop;
  const door = (wall, level, u, v) => level.index === 0 && wall.openings.some((o) => o.kind === 'door' && u > o.u0 - 1 && u < o.u1 + 1 && v < o.v1 + 1.1);
  const standing = (x, z, y) => !plan.damage || y < plan.damage.ruinY(x, z);
  const leaf = (x, y, z, nx, nz, size, shade, tile = TILE.ivy, sway = 0.12) => {
    if (keep.some((c) => Math.hypot(x - c.lx, z - c.lz) < (c.r || 1.3) && Math.abs(y - c.y) < (c.h || 1.4))) return; // a camera, door or pin pad lives here
    const c = rng.pick(GREENS), s = shade * rng.range(0.75, 1.25);
    cards.add(x, y, z, nx + rng.range(-0.45, 0.45), rng.range(0.05, 0.7), nz + rng.range(-0.45, 0.45), size, size, rng.range(-0.6, 0.6), c[0] * s, c[1] * s, c[2] * s, tile, sway);
  };

  for (const level of plan.levels) {
    for (const wall of level.walls) {
      const [ax, az] = wall.a, [dx, dz] = wall.dir, [nx, nz] = wall.n;
      const wallSeed = (seed + Math.round(ax * 31 + az * 17 + nx * 5 + nz * 7)) | 0;
      // some faces are swallowed whole, others only streaked
      const face = valueNoise(wallSeed % 9973, 0.5, 0.5);
      const step = 0.66;
      for (let u = 0.2; u < wall.len; u += step) {
        for (let v = 0.1; v < level.top - level.y; v += step) {
          const y = level.y + v;
          const au = u + rng.range(-0.3, 0.3), x = ax + dx * au, z = az + dz * au;
          const along = (x * dx + z * dz);
          const clump = valueNoise(seed + 7, along * 0.23 + nx * 9, y * 0.1 + nz * 9) * 0.68 + valueNoise(seed + 8, along * 0.8, y * 0.55) * 0.32;
          const climbing = Math.max(0, 1 - y / (top * (0.35 + face * 0.7)));
          const draping = Math.max(0, 1 - (top - y) / (4 + valueNoise(seed + 9, along * 0.35, nx) * 14));
          const grow = clump + (climbing * 0.42 + draping * 0.34) * lush + (face - 0.5) * 0.25 + (lush - 0.7) * 0.12;
          if (grow < 0.6 || door(wall, level, au, v) || !standing(x, z, y)) continue;
          const thick = Math.min(1, (grow - 0.6) * 3);
          const size = rng.range(0.7, 1.05) + thick * 0.55, lift = rng() * 0.3 * thick, out = size * 0.3 + 0.04 + lift;
          leaf(x + nx * out, y + rng.range(-0.25, 0.25), z + nz * out, nx, nz, size, 0.75 + lift * 1.6);
        }
      }
    }
  }

  // hanging curtains from the roof edge and from setback ledges
  const ledges = plan.levels.filter((l, i) => i === plan.levels.length - 1 || plan.levels[i + 1].setback > l.setback + 0.05 || (l.index > 1 && l.index % 4 === 0));
  for (const level of ledges) {
    for (const wall of level.walls) {
      const [ax, az] = wall.a, [dx, dz] = wall.dir, [nx, nz] = wall.n;
      const strands = Math.floor(wall.len * rng.range(0.2, 0.65) * lush);
      for (let s = 0; s < strands; s++) {
        const u = rng.range(0.2, wall.len - 0.2), x = ax + dx * u + nx * 0.4, z = az + dz * u + nz * 0.4;
        if (!standing(x, z, level.top)) continue;
        const length = rng.range(1.5, 9) * (rng() < 0.12 ? 2 : 1);
        for (let d = 0; d < length && level.top - d > 2.8; d += 0.34) {
          const k = d / length;
          leaf(x + Math.sin(d * 1.7 + s) * 0.12 + nx * k * 0.2, level.top - d, z + Math.cos(d * 1.3 + s) * 0.12 + nz * k * 0.2, nx, nz, 0.55 - k * 0.28, 0.9 + k * 0.4, TILE.ivy, 0.15 + k * 0.9);
        }
      }
      // shrubs perched on the ledge
      for (let u = rng.range(0.5, 3); u < wall.len; u += rng.range(1.6, 6)) {
        const x = ax + dx * u, z = az + dz * u;
        if (rng() > lush || !standing(x, z, level.top)) continue;
        const size = rng.range(0.7, 1.9);
        for (let i = 0; i < 6; i++) leaf(x + rng.range(-0.5, 0.5) - nx * 0.4, level.top + size * 0.3 + rng.range(-0.2, 0.5), z + rng.range(-0.5, 0.5) - nz * 0.4, rng.range(-1, 1), rng.range(-1, 1), size, 1.15, TILE.canopy, 0.25);
      }
    }
  }

  // small trees that took root on the roof
  const wing = plan.top.wings[0];
  const trees = Math.floor(rng.range(0, 4) * lush);
  for (let t = 0; t < trees; t++) {
    const x = rng.range(wing.x0 + 1, wing.x1 - 1), z = rng.range(wing.z0 + 1, wing.z1 - 1);
    if (!standing(x, z, top - 0.5)) continue;
    const r = rng.range(1.2, 2.6);
    for (let i = 0; i < 26; i++) {
      const a = rng() * Math.PI * 2, h = rng.range(-1, 1), q = Math.sqrt(1 - h * h) * r * rng.range(0.4, 1);
      leaf(x + Math.cos(a) * q, top + r * 0.9 + h * r * 0.75, z + Math.sin(a) * q, Math.cos(a), Math.sin(a), rng.range(1.1, 1.8), 0.9 + h * 0.35, TILE.canopy, 0.4);
    }
  }

  // the forest has found its way indoors
  for (const level of plan.levels) {
    if (level.index > 0 && level.index % 3 !== 0) continue;
    for (const w of level.wings) {
      const n = Math.floor((w.x1 - w.x0) * (w.z1 - w.z0) * (level.index ? 0.035 : 0.12) * lush);
      for (let i = 0; i < n; i++) {
        const x = rng.range(w.x0 + 0.9, w.x1 - 0.9), z = rng.range(w.z0 + 0.9, w.z1 - 0.9);
        const st = plan.stair;
        if (st && x > st.x0 - 1.2 && x < st.x1 + 1.2 && z > st.z0 - 1.2 && z < st.z1 + 1.2) continue;
        if (!standing(x, z, level.y + 0.5)) continue;
        const c = rng.pick(GREENS), size = rng.range(0.3, 0.85);
        if (rng() < 0.55) cards.add(x, level.y + 0.03 + rng() * 0.04, z, 0, 1, 0, size * 1.5, size * 1.5, rng() * 6.283, c[0], c[1], c[2], TILE.ivy, 0);
        else for (let k = 0; k < 2; k++) cards.add(x, level.y + size * 0.45, z, Math.cos(k * 1.7 + i), 0.1, Math.sin(k * 1.7 + i), size, size, 0, c[0] * 1.2, c[1] * 1.2, c[2] * 1.2, TILE.fern, 0.08);
      }
    }
  }

  // thick weeds against the foot of the walls
  for (const wall of ground.walls) {
    const [ax, az] = wall.a, [dx, dz] = wall.dir, [nx, nz] = wall.n;
    for (let u = 0.3; u < wall.len; u += rng.range(0.4, 1.4)) {
      if (door(wall, ground, u, 0) || rng() > 0.4 + lush * 0.5) continue;
      const size = rng.range(0.6, 1.7), out = rng.range(0.2, 0.9);
      const tile = rng() < 0.55 ? TILE.fern : rng() < 0.5 ? TILE.broad : TILE.canopy;
      const x = ax + dx * u + nx * out, z = az + dz * u + nz * out;
      for (let i = 0; i < 2; i++) {
        const c = rng.pick(GREENS), a = rng() * Math.PI;
        cards.add(x, size * 0.45, z, Math.cos(a), 0.15, Math.sin(a), size, size, rng.range(-0.2, 0.2), c[0] * 1.15, c[1] * 1.15, c[2] * 1.15, tile, 0.2);
      }
    }
  }
  return cards.pack();
}
