// One tower's detailed build: the building generator's walkable version plus the interior partition walls.
import { buildFull } from '../vendor/building-generator/city/builder.js';
import { makeRooms } from './rooms.js';

export function buildTower(lot) {
  const full = buildFull(lot.config);
  const rooms = makeRooms(full.plan, { skipGround: Boolean(lot.hq) });
  if (rooms) {
    full.meshes.push(rooms.mesh);
    const merged = new Float32Array(full.collision.length + rooms.tris.length);
    merged.set(full.collision);
    merged.set(rooms.tris, full.collision.length);
    full.collision = merged;
  }
  return full;
}
