// One leaf card = position, facing, size, roll, tint, atlas tile, sway. Packed into instance arrays.
export const TILE = { ivy: 0, canopy: 1, fern: 2, broad: 3 };

export class Cards {
  constructor() { this.m = []; this.c = []; this.a = []; }
  /** n = facing direction, up is as vertical as possible then rolled */
  add(x, y, z, nx, ny, nz, w, h, roll, r, g, b, tile, sway) {
    let l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    let ux = 0, uy = 1, uz = 0;
    if (Math.abs(ny) > 0.96) { uy = 0; uz = -1; }
    let rx = uy * nz - uz * ny, ry = uz * nx - ux * nz, rz = ux * ny - uy * nx;
    l = Math.hypot(rx, ry, rz); rx /= l; ry /= l; rz /= l;
    ux = ny * rz - nz * ry; uy = nz * rx - nx * rz; uz = nx * ry - ny * rx;
    const co = Math.cos(roll), si = Math.sin(roll);
    this.m.push(
      (rx * co + ux * si) * w, (ry * co + uy * si) * w, (rz * co + uz * si) * w, 0,
      (ux * co - rx * si) * h, (uy * co - ry * si) * h, (uz * co - rz * si) * h, 0,
      nx, ny, nz, 0, x, y, z, 1);
    this.c.push(r, g, b);
    this.a.push(tile, sway);
  }
  get count() { return this.a.length / 2; }
  pack() { return { matrix: new Float32Array(this.m), color: new Float32Array(this.c), data: new Float32Array(this.a) }; }
}

// linear-space leaf tints, some yellowing and some deep
export const GREENS = [[0.09, 0.21, 0.035], [0.13, 0.28, 0.045], [0.055, 0.15, 0.04], [0.2, 0.34, 0.045], [0.09, 0.22, 0.07], [0.27, 0.31, 0.06]];
