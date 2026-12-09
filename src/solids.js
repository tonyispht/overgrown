// Oriented boxes you cannot walk through (desks, racks, a locked door). The building's own collision knows nothing
// about props, so the walk loop pushes you out of these.
const R = 0.28;

export class Solids {
  constructor() { this.list = []; }

  /** x, z: world centre; rot: three.js rotation.y of the box; hw/hd: half width (local x) and half depth (local z). */
  add(x, z, rot, hw, hd, y0, y1) {
    const box = { x, z, rot, hw, hd, y0, y1, active: true, c: Math.cos(rot), s: Math.sin(rot) };
    this.list.push(box);
    return box;
  }

  push(f) {
    for (const b of this.list) {
      if (!b.active || f.y > b.y1 - 0.25 || f.y + 1.6 < b.y0) continue;
      const dx = f.x - b.x, dz = f.z - b.z;
      if (Math.abs(dx) > 6 || Math.abs(dz) > 6) continue;
      let lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c;
      const ex = b.hw + R - Math.abs(lx), ez = b.hd + R - Math.abs(lz);
      if (ex <= 0 || ez <= 0) continue;
      if (ex < ez) lx += Math.sign(lx || 1) * ex; else lz += Math.sign(lz || 1) * ez;
      f.x = b.x + lx * b.c + lz * b.s;
      f.z = b.z - lx * b.s + lz * b.c;
    }
  }
}
