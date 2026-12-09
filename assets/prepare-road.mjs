// Turns the supplied "modular kit city builder" into two small game assets:
//   road-tile.webp  the straight asphalt tile with its two edge lines (the kit's tile "kit01", 8 m wide x 5.7 m long)
//   road.glb        the kit's road signs on their poles (kit36-42 and kit47-61), baked upright, base centre at the origin
//   node assets/prepare-road.mjs <kit.glb> <out-dir>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import sharp from 'sharp';
import { writeFileSync } from 'node:fs';

const [src, out] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
const root = doc.getRoot();
const atlas = Buffer.from(root.listTextures()[0].getImage());

// ---- the asphalt tile (two pixels in from its borders so no neighbour bleeds in)
await sharp(atlas).extract({ left: 905, top: 7, width: 115, height: 80 }).resize(460, 320, { kernel: 'lanczos3' }).webp({ quality: 88 }).toFile(`${out}/road-tile.webp`);

// ---- the signs: the part of the atlas they use, and every sign baked to world space
const CROP = { x: 160, y: 720, w: 214, h: 214 };
const SIGNS = [...Array(7).keys()].map((i) => 36 + i).concat([...Array(15).keys()].map((i) => 47 + i));
const crop = await sharp(atlas).extract({ left: CROP.x, top: CROP.y, width: CROP.w, height: CROP.h }).resize(428, 428).webp({ quality: 85 }).toBuffer();
const out_doc = (await import('@gltf-transform/core')).Document;
const nd = new out_doc();
const buffer = nd.createBuffer();
const tex = nd.createTexture('signs').setImage(new Uint8Array(crop)).setMimeType('image/webp');
const mat = nd.createMaterial('signs').setBaseColorTexture(tex).setRoughnessFactor(0.7).setMetallicFactor(0.2).setDoubleSided(true);
const scene = nd.createScene();
for (const n of root.listNodes()) {
  const m = n.getMesh();
  const k = m && /kit(\d+)_/.exec(n.getName());
  if (!k || !SIGNS.includes(+k[1])) continue;
  const w = n.getWorldMatrix();
  const p = m.listPrimitives()[0];
  const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), T = p.getAttribute('TEXCOORD_0'), I = p.getIndices();
  const pos = new Float32Array(P.getCount() * 3), nor = new Float32Array(P.getCount() * 3), uv = new Float32Array(P.getCount() * 2);
  const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
  for (let i = 0; i < P.getCount(); i++) {
    const [x, y, z] = P.getElement(i, []);
    const v = [w[0] * x + w[4] * y + w[8] * z + w[12], w[1] * x + w[5] * y + w[9] * z + w[13], w[2] * x + w[6] * y + w[10] * z + w[14]];
    pos.set(v, i * 3);
    for (let a = 0; a < 3; a++) { min[a] = Math.min(min[a], v[a]); max[a] = Math.max(max[a], v[a]); }
    const [nx, ny, nz] = N.getElement(i, []);
    const q = [w[0] * nx + w[4] * ny + w[8] * nz, w[1] * nx + w[5] * ny + w[9] * nz, w[2] * nx + w[6] * ny + w[10] * nz];
    const l = Math.hypot(...q) || 1;
    nor.set(q.map((a) => a / l), i * 3);
    const [u, vv] = T.getElement(i, []);
    uv[i * 2] = (u * 1024 - CROP.x) / CROP.w;
    uv[i * 2 + 1] = (vv * 1024 - CROP.y) / CROP.h;
  }
  const cx = (min[0] + max[0]) / 2, cz = (min[2] + max[2]) / 2;
  for (let i = 0; i < pos.length; i += 3) { pos[i] -= cx; pos[i + 1] -= min[1]; pos[i + 2] -= cz; }
  const prim = nd.createPrimitive().setMaterial(mat)
    .setAttribute('POSITION', nd.createAccessor().setType('VEC3').setArray(pos).setBuffer(buffer))
    .setAttribute('NORMAL', nd.createAccessor().setType('VEC3').setArray(nor).setBuffer(buffer))
    .setAttribute('TEXCOORD_0', nd.createAccessor().setType('VEC2').setArray(uv).setBuffer(buffer))
    .setIndices(nd.createAccessor().setType('SCALAR').setArray(new Uint32Array(I.getArray())).setBuffer(buffer));
  const mesh = nd.createMesh(`sign${k[1]}`).addPrimitive(prim);
  scene.addChild(nd.createNode(`sign${k[1]}`).setMesh(mesh));
  console.log(`sign${k[1]}`, 'height', (max[1] - min[1]).toFixed(2), 'width', [(max[0] - min[0]).toFixed(2), (max[2] - min[2]).toFixed(2)].join('x'));
}
writeFileSync(`${out}/road.glb`, await io.writeBinary(nd));
