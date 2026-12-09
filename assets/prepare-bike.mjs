// Turns the motorcycle into small game meshes: metres, front towards +Z, tyres on the ground.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, join, flatten } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { writeFileSync } from 'node:fs';
const [src, outDir] = process.argv.slice(2);
await MeshoptSimplifier.ready;
const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(src);
await doc.transform(flatten(), join(), weld());
const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
const node = doc.getRoot().listNodes().find((n) => n.getMesh());
const m = node.getWorldMatrix();
const pos = prim.getAttribute('POSITION'), nor = prim.getAttribute('NORMAL'), tex = prim.getAttribute('TEXCOORD_0');
const n = pos.getCount(), P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), v = [], t = [];
const apply = (e, w) => [0, 1, 2].map((k) => m[k] * e[0] + m[4 + k] * e[1] + m[8 + k] * e[2] + m[12 + k] * w);
const S = 0.0011;
let lowest = 1e9, lo = [1e9, 1e9], hi = [-1e9, -1e9];
for (let i = 0; i < n; i++) {
  const p = apply(pos.getElement(i, v), 1), q = apply(nor.getElement(i, v), 0), l = Math.hypot(...q) || 1;
  P.set([p[2] * S, p[1] * S, -p[0] * S], i * 3);
  N.set([q[2] / l, q[1] / l, -q[0] / l], i * 3);
  tex.getElement(i, t); U.set(t, i * 2);
  lowest = Math.min(lowest, p[1] * S);
  for (let k = 0; k < 2; k++) { lo[k] = Math.min(lo[k], t[k]); hi[k] = Math.max(hi[k], t[k]); }
}
for (let i = 0; i < n; i++) P[i * 3 + 1] -= lowest;
console.log('uv range', lo, hi, 'world matrix', m.map((x) => +x.toFixed(2)).join(' '));
const I = Uint32Array.from(prim.getIndices().getArray());
for (const [name, target, flags] of [['near', 30000, ['Prune']], ['far', 5000, ['Permissive', 'Prune']]]) {
  const [out, err] = MeshoptSimplifier.simplifyWithAttributes(I, P, 3, U, 2, [0.5, 0.5], null, target * 3, 0.2, flags);
  const map = new Map(), p = [], nn = [], uv = [], ix = [];
  for (const i of out) {
    let j = map.get(i);
    if (j === undefined) {
      j = p.length / 3; map.set(i, j);
      p.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
      nn.push(Math.round(N[i * 3] * 127), Math.round(N[i * 3 + 1] * 127), Math.round(N[i * 3 + 2] * 127), 0);
      uv.push(Math.round(Math.min(1, Math.max(0, U[i * 2])) * 65535), Math.round(Math.min(1, Math.max(0, U[i * 2 + 1])) * 65535));
    }
    ix.push(j);
  }
  if (p.length / 3 > 65535) throw new Error('too many vertices');
  const parts = [new Uint32Array([p.length / 3, ix.length, 1]), new Float32Array(p), new Uint16Array(uv), new Uint8Array(p.length / 3 + ((4 - ((p.length / 3) % 4)) % 4)), new Int8Array(nn), new Uint16Array(ix)];
  writeFileSync(`${outDir}/bike-${name}.bin`, Buffer.concat(parts.map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength))));
  console.log(name, ix.length / 3, 'tris', p.length / 3, 'verts, error', err.toFixed(4));
}
const mat = prim.getMaterial();
await sharp(mat.getBaseColorTexture().getImage()).webp({ quality: 86 }).toFile(`${outDir}/bike.webp`);
await sharp(mat.getMetallicRoughnessTexture().getImage()).resize(512, 512).webp({ quality: 85 }).toFile(`${outDir}/bike-metal.webp`);
await sharp(mat.getNormalTexture().getImage()).resize(512, 512).webp({ quality: 90 }).toFile(`${outDir}/bike-normal.webp`);
