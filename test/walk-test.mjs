// A robot walks in each front door and climbs the stairs of every tower in a few cities.
import { makeLots } from '../src/lots.js';
import { buildFull } from '../vendor/building-generator/city/builder.js';
import { Player, makeOctree } from '../vendor/building-generator/city/player.js';

const stats = { built: 0, doorFail: [], noStair: 0, climbFail: [], damagedSkipped: 0, floors: 0 };
function walk(p, body, tx, tz, limit = 12) {
  for (let t = 0; t < limit; t += 1 / 60) {
    const dx = tx - p.feet.x, dz = tz - p.feet.z, d = Math.hypot(dx, dz);
    if (d < 0.18) return true;
    p.step(1 / 60, (dx / d) * 3, (dz / d) * 3, [body]);
  }
  return false;
}
for (const seed of [2371, 88]) for (const lot of makeLots(seed)) {
  if (lot.park) continue;
  const { collision, plan } = buildFull(lot.config);
  stats.built++;
  const body = { x: 0, z: 0, turn: 1, tree: makeOctree(collision), reach: 60 };
  const tag = `${seed} ${lot.key} ${lot.config.footprint.shape} ${lot.config.floors.count}fl`;
  const { wall, door, level } = plan.doors[0];
  const um = (door.u0 + door.u1) / 2;
  const at = (out) => [wall.a[0] + wall.dir[0] * um + wall.n[0] * out, wall.a[1] + wall.dir[1] * um + wall.n[1] * out];
  const p = new Player(...at(5));
  walk(p, body, ...at(1));
  if (!(walk(p, body, ...at(-1.4)) && Math.abs(p.feet.y - level.y) < 0.15)) stats.doorFail.push(tag);
  if (!plan.stair) { stats.noStair++; continue; }
  if (plan.damage) { stats.damagedSkipped++; continue; }
  const { stair, levels } = plan;
  p.feet.set(...[stair.at(0.47, -0.5)[0], levels[0].y + 0.05, stair.at(0.47, -0.5)[1]]);
  for (let f = 0; f < levels.length - 1; f++) {
    let ok = true;
    for (const [u, v] of [[0.47, -0.45], [0.47, stair.run + 0.5], [stair.width - 0.47, stair.run + 0.5], [stair.width - 0.47, -0.45]]) ok = ok && walk(p, body, ...stair.at(u, v));
    if (!ok || Math.abs(p.feet.y - levels[f + 1].y) > 0.2) { stats.climbFail.push(`${tag} floor ${f + 2}`); break; }
    stats.floors++;
  }
}
console.log(JSON.stringify(stats));
