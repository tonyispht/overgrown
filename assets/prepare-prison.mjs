// Turns the supplied prison model into a game asset: every node baked into world space, the floor moved to y = 0,
// all sixteen cell doors swung shut into their doorways, textures repacked as webp (no normal maps).
// Writes the .glb and a small .json describing the cells and beds.   node assets/prepare-prison.mjs <in.glb> <out.glb> <out.json>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, textureCompress } from '@gltf-transform/functions';
import sharp from 'sharp';
import { writeFileSync } from 'node:fs';

const [src, out, outJson] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
const root = doc.getRoot(), scene = root.listScenes()[0], buffer = root.listBuffers()[0];
for (const m of root.listMaterials()) m.setNormalTexture(null);

// ---- bake every mesh node into its own mesh in world space
const parts = [];
for (const node of root.listNodes()) {
  const old = node.getMesh();
  if (!old) continue;
  const w = node.getWorldMatrix();
  const det = w[0] * (w[5] * w[10] - w[6] * w[9]) - w[1] * (w[4] * w[10] - w[6] * w[8]) + w[2] * (w[4] * w[9] - w[5] * w[8]);
  const mesh = doc.createMesh(node.getName());
  const prims = [];
  for (const p of old.listPrimitives()) {
    const np = doc.createPrimitive().setMaterial(p.getMaterial()).setMode(p.getMode());
    const arrays = {};
    for (const sem of p.listSemantics()) {
      const a = p.getAttribute(sem);
      const copy = Float32Array.from({ length: a.getCount() * a.getElementSize() }, (_, i) => a.getArray()[i]);
      const acc = doc.createAccessor().setType(a.getType()).setArray(copy).setBuffer(buffer);
      np.setAttribute(sem, acc);
      arrays[sem] = copy;
    }
    const pos = arrays.POSITION, nor = arrays.NORMAL;
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i], y = pos[i + 1], z = pos[i + 2];
      pos[i] = w[0] * x + w[4] * y + w[8] * z + w[12];
      pos[i + 1] = w[1] * x + w[5] * y + w[9] * z + w[13];
      pos[i + 2] = w[2] * x + w[6] * y + w[10] * z + w[14];
      if (nor) {
        const nx = nor[i], ny = nor[i + 1], nz = nor[i + 2];
        const a = w[0] * nx + w[4] * ny + w[8] * nz, b = w[1] * nx + w[5] * ny + w[9] * nz, c = w[2] * nx + w[6] * ny + w[10] * nz, l = Math.hypot(a, b, c) || 1;
        nor[i] = a / l; nor[i + 1] = b / l; nor[i + 2] = c / l;
      }
    }
    const ix = p.getIndices();
    const index = Uint32Array.from({ length: ix ? ix.getCount() : pos.length / 3 }, (_, i) => (ix ? ix.getScalar(i) : i));
    if (det < 0) for (let i = 0; i < index.length; i += 3) { const t = index[i + 1]; index[i + 1] = index[i + 2]; index[i + 2] = t; }
    np.setIndices(doc.createAccessor().setType('SCALAR').setArray(index).setBuffer(buffer));
    mesh.addPrimitive(np);
    prims.push({ pos, nor });
  }
  parts.push({ node, mesh, prims, name: node.getName() });
}

const bounds = (part) => {
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const { pos } of part.prims) for (let i = 0; i < pos.length; i += 3) for (let d = 0; d < 3; d++) { mn[d] = Math.min(mn[d], pos[i + d]); mx[d] = Math.max(mx[d], pos[i + d]); }
  return { mn, mx, c: mn.map((v, d) => (v + mx[d]) / 2) };
};

// ---- eigen vectors of a 3x3 symmetric matrix (the door's own axes)
function jacobi(A) {
  const V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let it = 0; it < 40; it++) {
    let p = 0, q = 1, mx = Math.abs(A[0][1]);
    if (Math.abs(A[0][2]) > mx) { p = 0; q = 2; mx = Math.abs(A[0][2]); }
    if (Math.abs(A[1][2]) > mx) { p = 1; q = 2; mx = Math.abs(A[1][2]); }
    if (mx < 1e-12) break;
    const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
    for (let k = 0; k < 3; k++) { const a = A[k][p], b = A[k][q]; A[k][p] = c * a - s * b; A[k][q] = s * a + c * b; }
    for (let k = 0; k < 3; k++) { const a = A[p][k], b = A[q][k]; A[p][k] = c * a - s * b; A[q][k] = s * a + c * b; }
    for (let k = 0; k < 3; k++) { const a = V[k][p], b = V[k][q]; V[k][p] = c * a - s * b; V[k][q] = s * a + c * b; }
  }
  return { values: [A[0][0], A[1][1], A[2][2]], vectors: [0, 1, 2].map((j) => [V[0][j], V[1][j], V[2][j]]) };
}

// ---- doorways: one per barred cell front (the wall pieces called polySurface72)
const fronts = parts.filter((p) => /^polySurface72/.test(p.name)).map((p) => ({ part: p, ...bounds(p) }))
  .filter((f) => f.mx[2] - f.mn[2] < 0.2 && f.mx[0] - f.mn[0] > 2);
const holes = fronts.map((f) => ({ x: f.mx[0] - 0.88, z: f.c[2], floor: f.mn[1], level: f.mn[1] < 2 ? 0 : 1, side: f.c[2] < 0 ? -1 : 1, x0: f.mn[0], x1: f.mx[0] }));
const doors = parts.filter((p) => /^door/.test(p.name)).map((p) => ({ part: p, ...bounds(p) })).filter((d) => d.mx[0] - d.mn[0] < 3);
if (doors.length !== holes.length) throw new Error(`${doors.length} doors for ${holes.length} doorways`);
const group = (o) => `${o.level ?? (o.c[1] < 3 ? 0 : 1)}:${(o.side ?? Math.sign(o.c[2]))}`;
const byGroup = new Map();
for (const d of doors) { const k = group({ c: d.c }); (byGroup.get(k) || byGroup.set(k, { doors: [], holes: [] }).get(k)).doors.push(d); }
for (const h of holes) (byGroup.get(group(h)) || byGroup.set(group(h), { doors: [], holes: [] }).get(group(h))).holes.push(h);
for (const [k, g] of byGroup) {
  if (g.doors.length !== g.holes.length) throw new Error(`group ${k}: ${g.doors.length} doors, ${g.holes.length} doorways`);
  g.doors.sort((a, b) => a.c[0] - b.c[0]);
  g.holes.sort((a, b) => a.x - b.x);
  g.doors.forEach((d, i) => closeDoor(d, g.holes[i]));
}

function closeDoor(d, hole) {
  const all = d.part.prims.flatMap(({ pos }) => { const r = []; for (let i = 0; i < pos.length; i += 3) r.push([pos[i], pos[i + 1], pos[i + 2]]); return r; });
  const c = [0, 1, 2].map((k) => all.reduce((s, p) => s + p[k], 0) / all.length);
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const p of all) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a][b] += (p[a] - c[a]) * (p[b] - c[b]) / all.length;
  const { values, vectors } = jacobi(C);
  const order = [0, 1, 2].sort((a, b) => values[b] - values[a]);
  let e0 = vectors[order[0]], e1 = vectors[order[1]]; // height, width
  if (e0[1] < 0) e0 = e0.map((v) => -v);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const e2 = cross(e1, e0); // thickness, so that (e1, e0, e2) is right handed
  const rot = (v) => { const a = e1[0] * v[0] + e1[1] * v[1] + e1[2] * v[2], b = e0[0] * v[0] + e0[1] * v[1] + e0[2] * v[2], z = e2[0] * v[0] + e2[1] * v[1] + e2[2] * v[2]; return [a, b, z]; };
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const p of all) { const r = rot([p[0] - c[0], p[1] - c[1], p[2] - c[2]]); for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], r[k]); mx[k] = Math.max(mx[k], r[k]); } }
  const at = [hole.x - (mn[0] + mx[0]) / 2, hole.floor + 0.07 - mn[1], hole.z - (mn[2] + mx[2]) / 2];
  for (const { pos, nor } of d.part.prims) for (let i = 0; i < pos.length; i += 3) {
    const r = rot([pos[i] - c[0], pos[i + 1] - c[1], pos[i + 2] - c[2]]);
    pos[i] = r[0] + at[0]; pos[i + 1] = r[1] + at[1]; pos[i + 2] = r[2] + at[2];
    if (nor) { const n = rot([nor[i], nor[i + 1], nor[i + 2]]); nor[i] = n[0]; nor[i + 1] = n[1]; nor[i + 2] = n[2]; }
  }
  d.hole = hole;
}

// ---- floor to y = 0
const FLOOR = Math.min(...holes.map((h) => h.floor));
for (const part of parts) for (const { pos } of part.prims) for (let i = 1; i < pos.length; i += 3) pos[i] -= FLOOR;
for (const part of parts) for (const prim of part.mesh.listPrimitives()) for (const sem of prim.listSemantics()) prim.getAttribute(sem).setArray(prim.getAttribute(sem).getArray());

// ---- beds: the bunk frames (polySurface104)
const slabs = parts.filter((p) => /^polySurface104/.test(p.name)).map((p) => ({ name: p.name, ...bounds(p) }));
const cells = holes.map((h, i) => {
  const lo = h.x0, hi = h.x1, floor = h.floor - FLOOR;
  const mats = slabs.filter((b) => b.c[0] > lo && b.c[0] < hi && Math.sign(b.c[2]) === h.side && Math.abs(b.c[2]) > Math.abs(h.z) + 0.3 && Math.abs(b.mn[1] - floor) < 0.3);
  // the biggest frame is the bed
  mats.sort((a, b) => (b.mx[0] - b.mn[0]) * (b.mx[2] - b.mn[2]) - (a.mx[0] - a.mn[0]) * (a.mx[2] - a.mn[2]));
  const m = mats[0];
  return {
    level: h.level, side: h.side, floor: +floor.toFixed(3), x0: +lo.toFixed(3), x1: +hi.toFixed(3), door: { x: +h.x.toFixed(3), z: +h.z.toFixed(3) },
    bed: m ? { x: +m.c[0].toFixed(3), y: +m.mx[1].toFixed(3), z: +m.c[2].toFixed(3), w: +(m.mx[0] - m.mn[0]).toFixed(3), d: +(m.mx[2] - m.mn[2]).toFixed(3) } : null,
  };
});

// ---- tidy the scene: just the baked meshes, no hierarchy
for (const n of root.listNodes()) if (!parts.some((p) => p.node === n)) n.dispose();
for (const p of parts) { p.node.getParentNode()?.removeChild(p.node); p.node.setMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); p.node.setMesh(p.mesh); }
for (const c of scene.listChildren()) scene.removeChild(c);
for (const p of parts) scene.addChild(p.node);
await doc.transform(prune(), dedup(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 78 }));
await io.write(out, doc);
writeFileSync(outJson, JSON.stringify({ floors: [0, +(holes.find((h) => h.level === 1).floor - FLOOR).toFixed(3)], cells }, null, 1));
console.log(`${parts.length} meshes, ${doors.length} doors closed, ${cells.filter((c) => c.bed).length}/${cells.length} cells with a bed`);
