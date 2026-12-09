// Builds towers off the main thread: detailed walkable ones up close, light shells with their ivy.
import { buildFull } from '../vendor/building-generator/city/builder.js';
import { gridData } from '../vendor/building-generator/city/collision.js';
import { generateShell, disposeBuilding } from '../vendor/building-generator/src/core/index.js';
import { texturePixels, TILE_METRES } from '../vendor/building-generator/src/core/textures.js';
import { growFlora } from './flora.js';

function shellOf(config, seed, lush, cam) {
  const b = generateShell(config);
  let verts = 0, count = 0;
  for (const m of b.group.children) { verts += m.geometry.attributes.position.count; count += m.geometry.index.count; }
  const pos = new Float32Array(verts * 3), nor = new Float32Array(verts * 3), col = new Float32Array(verts * 3), glow = new Float32Array(verts);
  const index = new Uint32Array(count);
  let v = 0, i = 0;
  for (const m of b.group.children) {
    const g = m.geometry, n = g.attributes.position.count, mat = m.material;
    pos.set(g.attributes.position.array, v * 3);
    nor.set(g.attributes.normal.array, v * 3);
    const kind = mat.name === 'glassLit' ? 1 : mat.name === 'glow' ? 2 : mat.name === 'glass' ? 3 : 0;
    const c = kind === 2 ? mat.emissive : mat.color;
    const dim = mat.map ? 0.8 : 1;
    for (let k = 0; k < n; k++) { col.set([c.r * dim, c.g * dim, c.b * dim], (v + k) * 3); glow[v + k] = kind; }
    for (const x of g.index.array) index[i++] = x + v;
    v += n;
  }
  const flora = growFlora(b.plan, seed, lush, cam);
  disposeBuilding(b);
  return { pos, nor, col, glow, index, flora };
}

export function run(kind, lot) {
  if (kind === 'textures') {
    const out = {};
    for (const name of Object.keys(TILE_METRES)) out[name] = texturePixels(name).slice();
    return out;
  }
  if (kind === 'shell') return shellOf(lot.config, lot.seed, lot.lush, [lot.cam, ...(lot.clear || [])].filter(Boolean));
  const { meshes, collision } = buildFull(lot.config);
  return { meshes, collision, grid: gridData(collision) };
}
