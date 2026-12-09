// Turns the scanned wreck into a small game mesh: dirt patch cut away, car squared to +Z, paint marked.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { writeFileSync } from 'node:fs';
const [src, outDir] = process.argv.slice(2);
const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(src);
const root = doc.getRoot();
const P = [], UV = [], I = [];
for (const node of root.listNodes()) {
  const mesh = node.getMesh(); if (!mesh) continue;
  const m = node.getWorldMatrix();
  for (const prim of mesh.listPrimitives()) {
    const base = P.length / 3, pos = prim.getAttribute('POSITION'), uv = prim.getAttribute('TEXCOORD_0');
    const v = [], t = [];
    for (let i = 0; i < pos.getCount(); i++) {
      pos.getElement(i, v); uv.getElement(i, t);
      for (let k = 0; k < 3; k++) P.push(m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2] + m[12 + k]);
      UV.push(t[0], t[1]);
    }
    const ix = prim.getIndices();
    for (let i = 0; i < (ix ? ix.getCount() : pos.getCount()); i++) I.push(base + (ix ? ix.getScalar(i) : i));
  }
}
const n = P.length / 3;
const image = root.listTextures()[0].getImage();
const { data: px, info } = await sharp(image).raw().toBuffer({ resolveWithObject: true });
const colourAt = (i) => {
  const x = Math.min(info.width - 1, Math.max(0, Math.floor(UV[i * 2] * info.width))), y = Math.min(info.height - 1, Math.max(0, Math.floor(UV[i * 2 + 1] * info.height)));
  const o = (y * info.width + x) * info.channels; return [px[o], px[o + 1], px[o + 2]];
};
// ground plane: RANSAC, normal roughly upright
let rnd = 7; const rand = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
const at = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
let best = { score: 0 };
for (let it = 0; it < 600; it++) {
  const [a, b, c] = [0, 0, 0].map(() => at(Math.floor(rand() * n)));
  let nn = unit(cross(sub(b, a), sub(c, a))); if (nn[1] < 0) nn = nn.map((x) => -x);
  if (nn[1] < 0.85) continue;
  let score = 0, below = 0;
  for (let i = 0; i < n; i += 61) { const h = dot(sub(at(i), a), nn); if (Math.abs(h) < 0.035) score++; else if (h < -0.08) below++; }
  if (score - below * 3 > best.score) best = { score: score - below * 3, a, n: nn };
}
const up = best.n;
const e1 = unit(cross(up, [0, 0, 1])), e2 = cross(e1, up);
let Q = []; for (let i = 0; i < n; i++) { const d = sub(at(i), best.a); Q.push([dot(d, e1), dot(d, up), dot(d, e2)]); }
// long axis of the body
const body = []; for (let i = 0; i < n; i++) if (Q[i][1] > 0.4) body.push(i);
let mx = 0, mz = 0; for (const i of body) { mx += Q[i][0]; mz += Q[i][2]; } mx /= body.length; mz /= body.length;
let sxx = 0, szz = 0, sxz = 0; for (const i of body) { const x = Q[i][0] - mx, z = Q[i][2] - mz; sxx += x * x; szz += z * z; sxz += x * z; }
const th = 0.5 * Math.atan2(2 * sxz, sxx - szz); // angle of long axis from +x
const turn = (flip) => Q.map(([x, y, z]) => { const dx = x - mx, dz = z - mz; const along = dx * Math.cos(th) + dz * Math.sin(th), side = -dx * Math.sin(th) + dz * Math.cos(th); return flip ? [side, y, -along] : [-side, y, along]; });
let R = turn(false);
// tail lights are red: they belong at -z
let red = 0, redN = 0; for (const i of body) { const [r, g, b] = colourAt(i); if (r > 80 && r > g * 2.2 && r > b * 2) { red += R[i][2]; redN++; } }
if (red / redN > 0) R = turn(true);
const pct = (arr, p) => arr[Math.floor((arr.length - 1) * p)];
const xs = body.map((i) => R[i][0]).sort((a, b) => a - b), zs = body.map((i) => R[i][2]).sort((a, b) => a - b);
const cx = (pct(xs, 0.004) + pct(xs, 0.996)) / 2, cz = (pct(zs, 0.002) + pct(zs, 0.998)) / 2;
const halfW = (pct(xs, 0.996) - pct(xs, 0.004)) / 2, halfL = (pct(zs, 0.998) - pct(zs, 0.002)) / 2;
R = R.map(([x, y, z]) => [x - cx, y, z - cz]);
const top = pct(body.map((i) => R[i][1]).sort((a, b) => a - b), 0.999);
console.log('car', (halfW * 2).toFixed(2), 'wide', (halfL * 2).toFixed(2), 'long', top.toFixed(2), 'tall; red verts', redN);
// cut the dirt
const kept = [];
for (let t = 0; t < I.length; t += 3) {
  const v = [I[t], I[t + 1], I[t + 2]];
  const c = [0, 1, 2].map((k) => (R[v[0]][k] + R[v[1]][k] + R[v[2]][k]) / 3);
  const [r, g, b] = colourAt(v[0]);
  const brown = r > b * 1.08;
  if (c[1] < 0.07) continue;
  if (c[1] < 0.32 && (Math.abs(c[0]) > halfW + 0.02 || Math.abs(c[2]) > halfL + 0.05)) continue;
  if (c[1] < 0.2 && brown) continue;
  kept.push(...v);
}
// weld identical corners, drop stray scraps, simplify
const key = new Map(), pos = [], uv = [], index = [];
for (const i of kept) {
  const k = `${R[i].map((x) => x.toFixed(4))}|${UV[i * 2].toFixed(4)},${UV[i * 2 + 1].toFixed(4)}`;
  let j = key.get(k);
  if (j === undefined) { j = pos.length / 3; key.set(k, j); pos.push(...R[i]); uv.push(UV[i * 2], UV[i * 2 + 1]); }
  index.push(j);
}
await MeshoptSimplifier.ready;
const P32 = new Float32Array(pos), U32 = new Float32Array(uv), I32 = new Uint32Array(index);
// 'Permissive' smears the scan's texture across its seams, so only the distant copy may use it
const lod = (target, flags) => {
  let [out, err] = MeshoptSimplifier.simplifyWithAttributes(I32, P32, 3, U32, 2, [0.5, 0.5], null, target * 3, 0.1, flags);
  console.log('lod target', target, 'got', out.length / 3, 'error', err.toFixed(4));
  const map = new Map(), p = [], t = [], paint = [], ix = [];
  for (const i of out) {
    let j = map.get(i);
    if (j === undefined) {
      j = p.length / 3; map.set(i, j);
      const x = P32[i * 3], y = P32[i * 3 + 1], z = P32[i * 3 + 2];
      p.push(x, y, z); t.push(U32[i * 2], U32[i * 2 + 1]);
      // paint: the shell, but not the wheels, the glass band or the crushed nose's innards
      const ss = (a, b, v) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
      let w = ss(0.24, 0.36, y);
      for (const wz of [-halfL + 0.82, halfL - 0.82]) w *= ss(0.3, 0.4, Math.hypot(z - wz, y - 0.31)) + (Math.abs(x) < halfW - 0.3 ? 1 : 0) > 0.5 ? 1 : 0;
      paint.push(w);
    }
    ix.push(j);
  }
  return { p, t, paint, ix };
};
const out = {};
for (const [name, target, flags] of [['near', 30000, []], ['far', 3000, ['Permissive']]]) {
  const l = lod(target, flags);
  const head = new Uint32Array([l.p.length / 3, l.ix.length, 0]);
  const posA = new Float32Array(l.p), uvA = new Uint16Array(l.t.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 65535)));
  const paintA = new Uint8Array(Math.ceil(l.paint.length / 4) * 4); l.paint.forEach((v, i) => { paintA[i] = Math.round(v * 255); });
  const ixA = new Uint16Array(l.ix);
  if (l.p.length / 3 > 65535) throw new Error('too many vertices');
  out[name] = Buffer.concat([head, posA, uvA, paintA, ixA].map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength)));
  writeFileSync(`${outDir}/wreck-${name}.bin`, out[name]);
  console.log(name, l.p.length / 3, 'verts', out[name].length, 'bytes');
}
await sharp(image).webp({ quality: 84 }).toFile(`${outDir}/wreck.webp`);
