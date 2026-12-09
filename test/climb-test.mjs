// A robot grabs the ivy at the foot of each tower, climbs it, and has to end up standing on the roof or a ledge.
import { makeLots } from '../src/lots.js';
import { growFlora } from '../src/flora.js';
import { IvyGrid, Climber } from '../src/climb.js';
import { buildFull } from '../vendor/building-generator/city/builder.js';
import { Player, makeOctree } from '../vendor/building-generator/city/player.js';

const stats = { descended: 0, descendFail: [], towers: 0, noIvy: 0, noGrab: [], stuck: [], topped: 0, ledge: 0, descentFail: [], heights: [] };
const dt = 1 / 60;
for (const seed of [2371, 88]) for (const lot of makeLots(seed)) {
  if (lot.park) continue;
  const { collision, plan } = buildFull(lot.config);
  const packed = growFlora(plan, lot.seed, lot.lush);
  const grid = new IvyGrid();
  const l0 = { x: 0, z: 0, turn: 1 };
  grid.addFlora(l0, packed);
  const body = { x: 0, z: 0, turn: 1, tree: makeOctree(collision), reach: 80 };
  const tag = `${seed} ${lot.key} ${lot.config.footprint.shape} ${lot.config.floors.count}fl`;
  stats.towers++;
  // candidate start points: ivy cells low on the wall
  const starts = [];
  for (const [k, c] of grid.cells) {
    const ix = (k % 2048) - 1024, iz = (Math.floor(k / 2048) % 2048) - 1024, iy = Math.floor(k / 4194304) - 8;
    if (iy < 1 || iy > 2 || c[2] < 2) continue;
    const l = Math.hypot(c[0], c[1]); if (l < 0.3) continue;
    starts.push([(ix + 0.5) * 0.75, (iz + 0.5) * 0.75, c[0] / l, c[1] / l]);
  }
  if (!starts.length) { stats.noIvy++; continue; }
  // try a handful of wall spots (some are doors or windows you can simply walk through)
  let grabbed = false, maxY = 0, p, cl, sn = [0, 0];
  for (let n = 0; n < Math.min(10, starts.length) && !grabbed; n++) {
    const s = starts[Math.floor((n + 0.5) * starts.length / Math.min(10, starts.length))];
    p = new Player(s[0] + s[2] * 1.6, s[1] + s[3] * 1.6);
    cl = new Climber(grid);
    sn = [s[2], s[3]];
    maxY = 0;
    for (let t = 0; t < 90; t += dt) {
      if (!cl.on) {
        const ox = p.feet.x, oz = p.feet.z;
        p.step(dt, -s[2] * 2.5, -s[3] * 2.5, [body]);
        if (!grabbed && t > 6) break;
        if (Math.hypot(p.feet.x - ox, p.feet.z - oz) < 2.5 * dt * 0.5 && cl.tryGrab(p.feet, -s[2], -s[3], p, [body])) grabbed = true;
        if (grabbed && !cl.on) break;
      } else cl.step(dt, p.feet, p, 1, 0, 1, 0, [body]);
      maxY = Math.max(maxY, p.feet.y);
      if (grabbed && !cl.on) { for (let i = 0; i < 120; i++) p.step(dt, 0, 0, [body]); break; }
    }
  }
  if (!grabbed) { stats.noGrab.push(tag); continue; }
  const top = plan.wallTop;
  stats.heights.push(`${tag}: maxY ${maxY.toFixed(1)} / top ${top.toFixed(1)} / ended y ${p.feet.y.toFixed(1)} floor ${p.onFloor}`);
  if (cl.on) stats.stuck.push(tag);
  else if (p.onFloor && p.feet.y > top - 0.8) stats.topped++;
  else if (p.onFloor && p.feet.y > 3) stats.ledge++;
  else stats.stuck.push(`${tag} (ended y ${p.feet.y.toFixed(1)})`);
  if (!cl.on && p.onFloor && p.feet.y > 3) {
    // now get back down: walk out to the edge, swing over onto the ivy, climb to the street
    cl.cool = 0;
    let down = false;
    for (let t = 0; t < 12 && !down; t += dt) {
      const ox = p.feet.x, oz = p.feet.z;
      p.step(dt, sn[0] * 2.5, sn[1] * 2.5, [body]);
      if ((Math.hypot(p.feet.x - ox, p.feet.z - oz) < 2.5 * dt * 0.4 || cl.atEdge(p.feet, sn[0], sn[1], [body])) && cl.tryDescend(p.feet, sn[0], sn[1], p, [body])) down = true;
    }
    if (down) {
      for (let t = 0; t < 60 && cl.on; t += dt) cl.step(dt, p.feet, p, -1, 0, 1, 0, [body]);
      if (p.feet.y < 0.5) stats.descended++; else stats.descendFail.push(`${tag} (y ${p.feet.y.toFixed(1)}, on ${cl.on})`);
    } else stats.descendFail.push(`${tag} no edge`);
  }
}
console.log(JSON.stringify(stats, null, 1));
