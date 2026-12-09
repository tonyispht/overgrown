// Where the road out of the city goes. It leaves by the street you start on (x = 37), runs south, wanders a little, and the forest closes in the further you follow it.
import { PITCH, EDGE } from './lots.js';

export const ROAD_X = PITCH / 2;       // the street it grows out of
export const ROAD_Z0 = 100;            // the ribbon starts inside the last block, under the city's own asphalt
export const ROAD_Z1 = EDGE + 430;     // and ends in the thick of it
export const ROAD_HALF = 4;            // 8 m wide, the width of the kit's asphalt tile
export const FOREST_HALF = 62;         // the forest on either side you can walk in before it is a wall of trunks

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** How far into the forest this z is: 0 at the city's edge, 1 at the far end. */
export const depth = (z) => Math.min(1, Math.max(0, (z - EDGE) / (ROAD_Z1 - EDGE)));

/** The road's middle line. Straight to start with, then it bends. */
export function roadX(z) {
  const s = z - EDGE, k = smooth(0, 70, s);
  return ROAD_X + k * (17 * Math.sin(s / 64) + 9 * Math.sin(s / 29 + 1.3));
}
/** Which way it runs (the angle to turn something that points along +z; its right-hand side is then (cos, -sin)). */
export const roadYaw = (z) => Math.atan2((roadX(z + 1) - roadX(z - 1)) / 2, 1);

const hash = (i, j) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
const vnoise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy); const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };

/** Grass density out here (the same numbers the blades and the ground shader read). */
export function forestGrass(x, z) {
  if (z <= EDGE - 6) return 0;
  const t = depth(z), off = Math.abs(x - roadX(z));
  if (off > FOREST_HALF + 12 || z > ROAD_Z1 + 10) return 0;
  const n = vnoise(x / 6, z / 6) * 0.6 + vnoise(x / 1.7, z / 1.7) * 0.4;
  if (off < ROAD_HALF - 0.4) return Math.max(0, (n - 0.55) * 1.4 * t + (off > ROAD_HALF - 1.4 ? 0.12 * t : 0)); // the carriageway: tufts in the cracks
  const edgeIn = smooth(EDGE - 6, EDGE + 18, z); // the city's pavement gives way
  return Math.min(1, (0.42 + 0.5 * t + (n - 0.5) * 0.5) * edgeIn + (off < ROAD_HALF + 2 ? 0.1 : 0));
}
