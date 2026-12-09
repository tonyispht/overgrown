// Seeded layout: a 3 x 3 block district of tall modern towers made by the building generator.
import { defaultConfig, randomizeConfig, sanitizeConfig } from '../vendor/building-generator/src/core/index.js';
import { makeRng, hashString } from '../vendor/building-generator/src/core/rng.js';
import { detailFor } from '../vendor/building-generator/src/core/detail.js';
import { makePlan } from '../vendor/building-generator/src/core/plan.js';
import { layoutOpenings } from '../vendor/building-generator/src/core/layout.js';

export const BLOCK = 60, STREET = 14, PITCH = BLOCK + STREET, LOT = BLOCK / 2;
export const BLOCKS = 1;                       // blocks from -1 to 1
export const EDGE = BLOCKS * PITCH + BLOCK / 2 + 12.5; // walkable half-width

const WALLS = ['#9a9c8e', '#b3ab98', '#8d928f', '#a69a86', '#7f8a82', '#bdb7a6', '#a9795a', '#8b8f96', '#c2b9a0'];
const SIGNS = ['HOTEL', 'METRO', 'CINEMA', 'BANK', 'PHARMACY', 'NEXUS', 'RAMEN', 'OPTIMA', 'ARCADE', 'HELIOS'];

export function makeLots(world) {
  const lots = [];
  for (let bx = -BLOCKS; bx <= BLOCKS; bx++) for (let bz = -BLOCKS; bz <= BLOCKS; bz++) for (let k = 0; k < 4; k++) {
    const seed = hashString(`${world}:${bx}:${bz}:${k}`) % 1000000000;
    const rng = makeRng(seed, 'afterlight');
    const south = k >= 2;
    const x = bx * PITCH + (k % 2 ? LOT / 2 : -LOT / 2);
    const edge = bz * PITCH + (south ? BLOCK / 2 : -BLOCK / 2);
    // a few lots have collapsed and gone back to forest (never beside the starting street)
    const start = bz === 0 && ((bx === 0 && k % 2 === 1) || (bx === 1 && k % 2 === 0));
    if (!start && rng() < 0.09) {
      lots.push({ key: `${bx}:${bz}:${k}`, park: true, x, z: edge + (south ? -13 : 13), w: 20, d: 18, seed });
      continue;
    }
    const base = defaultConfig();
    base.style.preset = 'modern';
    const cfg = randomizeConfig(base, { style: true, interior: true, complexity: true }, seed);
    const floors = rng() < 0.2 ? rng.int(5, 8) : rng.int(10, 18);
    cfg.floors.count = floors;
    cfg.floors.basement = false;
    cfg.floors.height = rng.range(3.1, 3.4);
    cfg.floors.foundation = rng.range(0.25, 0.55);
    const fp = cfg.footprint;
    fp.shape = rng.pick(['rect', 'rect', 'rect', 'rect', 'L', 'T', 'U', 'round']);
    fp.width = rng.range(17, 24);
    fp.depth = rng.range(14, 20);
    if (fp.shape === 'round') fp.width = fp.depth = rng.range(15, 20);
    cfg.floors.setback = 0;
    if (fp.shape === 'rect' && rng() < 0.55) {
      cfg.floors.setbackStart = rng.int(5, 8);
      const steps = Math.max(1, floors - cfg.floors.setbackStart + 1);
      cfg.floors.setback = Math.max(0, Math.floor((Math.min(fp.width, fp.depth) - 11) / 2 / steps * 10) / 10);
    }
    cfg.roof.type = 'flat';
    cfg.roof.parapet = rng.range(0.5, 1.1);
    Object.assign(cfg.windows, { shape: 'rect', width: rng.range(1.3, 2.1), height: rng.range(1.55, 2), sill: rng.range(0.5, 0.8), spacing: rng.range(0.55, 1.2), frame: 'thin', lighting: 'some', shutters: false });
    cfg.doors.steps = true;
    cfg.doors.height = Math.min(cfg.doors.height, cfg.floors.height - 0.15);
    cfg.materials.wall = rng.pick(WALLS);
    cfg.materials.wallTexture = rng.pick(['concrete', 'concrete', 'plaster', 'panels']);
    cfg.materials.trim = rng.pick(['#4a4e4a', '#6a655a', '#33383a']);
    cfg.materials.glass = '#31484a';
    Object.assign(cfg.details, {
      balconies: rng() < 0.65 ? rng.range(0.2, 0.65) : 0, railings: true, vents: rng.int(2, 8), antennas: rng.int(0, 3),
      pipes: rng.range(0, 0.4), weathering: rng.range(0.6, 0.95), damage: rng() < 0.45 ? rng.range(0.04, 0.13) : 0,
      sign: rng() < 0.22 ? 'neon' : 'none', signText: rng.pick(SIGNS),
    });
    cfg.interior.mode = 'floors';
    cfg.complexity.level = 'medium';
    cfg.complexity.budget = 0;
    const config = sanitizeConfig(cfg);
    const d = config.footprint.depth;
    lots.push({
      key: `${bx}:${bz}:${k}`, x, z: south ? edge - 4 - d / 2 : edge + 4 + d / 2, turn: south ? 1 : -1, seed, config,
      w: config.footprint.width, d, height: config.floors.foundation + config.floors.count * config.floors.height,
      // how overgrown this tower is
      lush: rng.range(0.55, 1.1),
    });
  }
  placeCameras(lots);
  placeHQ(lots);
  return lots;
}

/**
 * Security cameras on 3 tower corners, each looking over a street intersection near the start. A camera sits on one
 * face of an undamaged rectangular tower, a little way in from the corner, above the shopfronts.
 * lot.cam = { x, y, z (world), nx, nz (wall normal), ix, iz (intersection), lx, lz (tower-local, to keep the ivy clear) }
 */
function placeCameras(lots) {
  const crossings = [[PITCH / 2, PITCH / 2], [PITCH / 2, -PITCH / 2], [-PITCH / 2, PITCH / 2], [-PITCH / 2, -PITCH / 2]]; // nearest the start first
  let placed = 0;
  for (const [ix, iz] of crossings) {
    if (placed >= 3) break;
    let best = null;
    for (const lot of lots) {
      if (lot.park || lot.cam || lot.config.footprint.shape !== 'rect' || lot.config.details.damage) continue;
      const sx = Math.sign(ix - lot.x) || 1, sz = Math.sign(iz - lot.z) || 1;
      const cx = lot.x + sx * lot.w / 2, cz = lot.z + sz * lot.d / 2;
      const gap = Math.hypot(ix - cx, iz - cz);
      if (gap < 30 && (!best || gap < best.gap)) best = { lot, sx, sz, cx, cz, gap };
    }
    if (!best) continue;
    const { lot, sx, sz, cx, cz } = best;
    const y = lot.config.floors.foundation + lot.config.floors.height * 1.7;
    const onX = lot.seed % 2 === 0; // which face of the corner
    const x = onX ? cx : cx - sx * 0.7, z = onX ? cz - sz * 0.7 : cz;
    lot.cam = { x, y, z, nx: onX ? sx : 0, nz: onX ? 0 : sz, ix, iz, lx: (x - lot.x) * lot.turn, lz: (z - lot.z) * lot.turn };
    placed++;
  }
}

/**
 * The control room: one undamaged rectangular tower close to the start becomes the security HQ. It gets a single locked
 * front door. lot.hq holds plain numbers (it travels to the worker): the door and pin pad in tower-local metres, the
 * ground floor's inner rectangle and the stair well, so the command centre can be laid out around them.
 * lot.clear lists spots the ivy keeps off.
 */
function placeHQ(lots) {
  const near = (l) => Math.hypot(l.x - PITCH / 2, l.z);
  const lot = lots
    .filter((l) => !l.park && !l.cam && l.config.footprint.shape === 'rect' && !l.config.details.damage && l.w >= 17 && l.d >= 14 && l.config.floors.count >= 8)
    .sort((a, b) => near(a) - near(b))[0];
  if (!lot) return;
  const cfg = lot.config;
  cfg.doors.count = 1;
  cfg.doors.placement = 'front';
  const plan = makePlan(cfg, detailFor(cfg.complexity.level, cfg));
  layoutOpenings(plan);
  const first = plan.doors[0];
  if (!first || !plan.stair) return;
  const { wall, door, level } = first;
  const at = (u) => [wall.a[0] + wall.dir[0] * u, wall.a[1] + wall.dir[1] * u];
  const um = (door.u0 + door.u1) / 2;
  // the pin pad goes on the wall just beside the doorway, on whichever side has room
  const room = Math.min(wall.len, wall.u1) - 0.35;
  const padU = door.u1 + 0.6 < room ? door.u1 + 0.6 : door.u0 - 0.6;
  const loop = level.inner[0];
  const xs = loop.map((p) => p[0]), zs = loop.map((p) => p[1]);
  const s = plan.stair;
  lot.hq = {
    door: at(um), pad: at(padU), n: [...wall.n], dir: [...wall.dir], width: door.u1 - door.u0, height: door.v1,
    y: level.y, t: plan.thickness, H: cfg.floors.height,
    inner: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)],
    stair: { x0: s.x0, x1: s.x1, z0: s.z0, z1: s.z1, rot: Boolean(s.rot) },
  };
  lot.clear = [{ lx: at(padU)[0], lz: at(padU)[1], y: level.y + 1.1, r: 1.3, h: 1.9 }, { lx: at(um)[0], lz: at(um)[1], y: level.y + 1.2, r: 1.6, h: 2.6 }];
}
