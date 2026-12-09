// The road out of the city, and the forest and swamps around it, all as functions of (x, z): nothing is stored, so it can go on forever.
// The road leaves by the street you start on (x = 37), runs south and wanders; the forest closes in and wet swamps open up the further you follow it.
import { PITCH, EDGE } from './lots.js';

export const ROAD_X = PITCH / 2;       // the street it grows out of
export const ROAD_HALF = 4;            // 8 m wide
export const FOREST_HALF = 62;         // how far either side of the road you can walk before it is a wall of trunks

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// every city has its own road: three waves with their own phases
const WAVES = [[14, 64], [6, 29], [28, 230]];
let PH = [0, 1, 2], SW = 0;
export const roadPhases = () => PH;
export function setForestSeed(seed) {
  const f = (k) => ((Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453) % 1 + 1) % 1;
  PH = [f(1) * 6.283, f(2) * 6.283, f(3) * 6.283];
  SW = f(4) * 100;
}
/** The shader draws the same road: keep this in step with roadX / roadSlope below. */
export const ROAD_GLSL = `
  uniform vec3 roadPh;
  float roadX(float z) {
    float s = z - ${EDGE.toFixed(1)}, k = smoothstep(0.0, 70.0, s);
    return ${ROAD_X.toFixed(1)} + k * (${WAVES[0][0].toFixed(1)} * sin(s / ${WAVES[0][1].toFixed(1)} + roadPh.x) + ${WAVES[1][0].toFixed(1)} * sin(s / ${WAVES[1][1].toFixed(1)} + roadPh.y) + ${WAVES[2][0].toFixed(1)} * sin(s / ${WAVES[2][1].toFixed(1)} + roadPh.z));
  }
  float roadSlope(float z) {
    float s = z - ${EDGE.toFixed(1)}, t = clamp(s / 70.0, 0.0, 1.0), k = t * t * (3.0 - 2.0 * t), dk = (6.0 * t - 6.0 * t * t) / 70.0 * step(0.0, s) * step(s, 70.0);
    float sum = ${WAVES[0][0].toFixed(1)} * sin(s / ${WAVES[0][1].toFixed(1)} + roadPh.x) + ${WAVES[1][0].toFixed(1)} * sin(s / ${WAVES[1][1].toFixed(1)} + roadPh.y) + ${WAVES[2][0].toFixed(1)} * sin(s / ${WAVES[2][1].toFixed(1)} + roadPh.z);
    float d = ${(WAVES[0][0] / WAVES[0][1]).toFixed(5)} * cos(s / ${WAVES[0][1].toFixed(1)} + roadPh.x) + ${(WAVES[1][0] / WAVES[1][1]).toFixed(5)} * cos(s / ${WAVES[1][1].toFixed(1)} + roadPh.y) + ${(WAVES[2][0] / WAVES[2][1]).toFixed(5)} * cos(s / ${WAVES[2][1].toFixed(1)} + roadPh.z);
    return dk * sum + k * d;
  }`;

/** How far into the forest this z is: 0 at the city's edge, 1 a kilometre on and beyond. */
export const depth = (z) => Math.min(1, Math.max(0, (z - EDGE) / 900));

/** The road's middle line. */
export function roadX(z) {
  const s = z - EDGE, k = smooth(0, 70, s);
  return ROAD_X + k * (WAVES[0][0] * Math.sin(s / WAVES[0][1] + PH[0]) + WAVES[1][0] * Math.sin(s / WAVES[1][1] + PH[1]) + WAVES[2][0] * Math.sin(s / WAVES[2][1] + PH[2]));
}
/** Which way it runs: the angle to turn something that points along +z (its right-hand side is then (cos, -sin)). */
export const roadYaw = (z) => Math.atan2((roadX(z + 1) - roadX(z - 1)) / 2, 1);

const hash = (i, j) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
const vnoise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy); const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };

/** Standing water, 0 (dry) to 1 (deep). The road itself is always a dry causeway. */
export function swampAt(x, z) {
  if (z < EDGE + 50) return 0;
  const d = Math.abs(x - roadX(z)), g = SW;
  const n = vnoise(x / 52 + g, z / 52) * 0.58 + vnoise(x / 18, z / 18 + g) * 0.28 + vnoise(x / 6.5, z / 6.5) * 0.14;
  return smooth(0.57, 0.7, n) * smooth(ROAD_HALF + 2.5, ROAD_HALF + 9, d) * smooth(EDGE + 50, EDGE + 170, z);
}

/** Grass density out here (the same numbers the blades and the ground shader read). */
export function forestGrass(x, z) {
  if (z <= EDGE - 6) return 0;
  const t = depth(z), off = Math.abs(x - roadX(z));
  if (off > FOREST_HALF + 12) return 0;
  const n = vnoise(x / 6, z / 6) * 0.6 + vnoise(x / 1.7, z / 1.7) * 0.4;
  if (off < ROAD_HALF - 0.4) return Math.max(0, (n - 0.55) * 1.4 * (0.3 + t) + (off > ROAD_HALF - 1.4 ? 0.12 * t : 0)); // the carriageway: tufts in the cracks
  const edgeIn = smooth(EDGE - 6, EDGE + 18, z); // the city's pavement gives way
  const dry = 1 - smooth(0.04, 0.3, swampAt(x, z));
  return Math.min(1, (0.42 + 0.5 * t + (n - 0.5) * 0.5) * edgeIn + (off < ROAD_HALF + 2 ? 0.1 : 0)) * dry;
}
