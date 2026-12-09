// Packs the supplied doctor model: textures to 1024px webp (no normal maps), T-Pose clip dropped.
//   node assets/prepare-doctor.mjs <in.glb> <out.glb>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, textureCompress } from '@gltf-transform/functions';
import sharp from 'sharp';
const [src, out] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
for (const m of doc.getRoot().listMaterials()) m.setNormalTexture(null);
for (const a of doc.getRoot().listAnimations()) if (a.getName() === 'T-Pose') a.dispose();
await doc.transform(prune(), dedup(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 80 }));
await io.write(out, doc);
