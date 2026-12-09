// Parses a GLB held in memory. Pictures are decoded straight from the bytes (webp included) so a strict page needs no blob addresses.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export function parseGLB(bytes) {
  const loader = new GLTFLoader();
  loader.pluginCallbacks.unshift((parser) => ({
    name: 'inline_images',
    loadTexture: async (i) => {
      const t = parser.json.textures[i];
      const image = parser.json.images[t.extensions?.EXT_texture_webp?.source ?? t.source];
      const data = await parser.getDependency('bufferView', image.bufferView);
      const texture = new THREE.Texture(await createImageBitmap(new Blob([data], { type: image.mimeType })));
      texture.flipY = false;
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.needsUpdate = true;
      return texture;
    },
  }));
  return loader.parseAsync(bytes.slice().buffer, '').then((g) => { g.scene.animations = g.animations; return g.scene; });
}

/** Every mesh of a parsed scene with its world transform baked into a copy of the geometry, in file order. */
export function bakedMeshes(scene) {
  scene.updateWorldMatrix(true, true);
  const out = [];
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
    out.push({ geometry: g, material: o.material, name: o.name, node: o });
  });
  return out;
}
