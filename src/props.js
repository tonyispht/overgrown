// Street furniture at the kerbs: dumpsters, bins, hydrants, stop signs, street-name posts and traffic lights.
// Some of the signals still run their cycle when the power returns; most are dead, a few blink amber or flicker.
// Model: "Street and city props (dumpster, traffic light)": low poly metal street props, supplied by the project owner.
import * as THREE from 'three';
import { makeRng } from '../vendor/building-generator/src/core/rng.js';
import { PITCH, BLOCK, BLOCKS } from './lots.js';
import { U, POWER_GLSL, powerUniforms, fogUniforms } from './shared.js';
import { parseGLB, bakedMeshes } from './glb.js';
import model from '../assets/street-props.glb';

// where each prop sits in the file: [index, base centre x, base y, base centre z]
const PARTS = {
  mast: [0, 0.709, 0.129, -0.561],
  dumpster: [1, -2.214, 0.135, 1.965],
  bin: [2, 0.538, 0.136, 1.774],
  bin2: [3, -0.509, 0.137, 1.825],
  hydrantRed: [4, -0.563, 0.139, 2.938],
  hydrantYellow: [5, -0.056, 0.139, 2.938],
  stop: [6, -0.578, 0.129, 0.546],
  signal: [7, -1.909, 0.129, 0.546],
  post: [9, 1.72, 0.129, 0.546],
};
// lens centres, relative to the pole's base (the lamps face +z before the prop is turned)
const LENSES = {
  mast: { x: -3.609, z: 0.145, y: [4.11, 4.39, 4.67] },
  signal: { x: -0.276, z: 0.145, y: [2.59, 2.87, 3.15] },
};
const ROOTS = ['Vesper', 'Ashfall', 'Hollow', 'Lantern', 'Cinder', 'Mossgate', 'Quiet', 'Fernwick', 'Rook', 'Saltmarsh', 'Candle', 'Tallow', 'Wren', 'Harrow',
  'Elder', 'Gantry', 'Marrow', 'Kestrel', 'Lowlight', 'Parable', 'Thistle', 'Umber', 'Brindle', 'Cobalt', 'Dunmore', 'Evening', 'Foxglove', 'Grayling', 'Hush',
  'Juniper', 'Kindle', 'Larkspur', 'Meridian', 'Nettle', 'Orchard', 'Pilgrim', 'Quill', 'Afterglow', 'Halcyon', 'Last Light', 'Sunder', 'Tithe', 'Reboot', 'Ember', 'Static'];
const SUFFIX = ['ST', 'AVE', 'ROW', 'WAY', 'LN', 'RD', 'CT', 'TER', 'BLVD'];

export const LINES = [-1.5, -0.5, 0.5, 1.5].map((k) => k * PITCH);

/** Eight different street names for this city: four running north-south, four east-west. */
export function streetNames(seed) {
  const rng = makeRng(seed, 'street-names');
  const roots = [...ROOTS];
  const pick = () => roots.splice(Math.floor(rng() * roots.length), 1)[0];
  const name = () => `${pick()} ${SUFFIX[Math.floor(rng() * SUFFIX.length)]}`.toUpperCase();
  return { ns: LINES.map(name), ew: LINES.map(name) };
}

const lensGeometry = () => new THREE.CircleGeometry(0.085, 14);
const COLOURS = ['vec3(7.0, 0.35, 0.22)', 'vec3(7.0, 3.4, 0.25)', 'vec3(0.35, 5.5, 1.7)'];

export function makeProps(root, seed, lamps, environment, dot) {
  const rng = makeRng(seed, 'props');
  const names = streetNames(seed);
  const colliders = [];
  const jobs = { mast: [], signal: [], dumpster: [], bin: [], bin2: [], hydrantRed: [], hydrantYellow: [], stop: [], post: [] };
  const heads = [];   // lens positions: [x, y, z, yaw, group offset, mode]
  const taken = [];   // where something already stands: [x, z]
  const place = (kind, x, z, yaw, r = 0.22, extra = []) => {
    jobs[kind].push({ x, z, yaw });
    taken.push([x, z]);
    if (r) colliders.push({ x, z, r });
    for (const [dx, dz, rr] of extra) colliders.push({ x: x + dx * Math.cos(yaw) + dz * Math.sin(yaw), z: z - dx * Math.sin(yaw) + dz * Math.cos(yaw), r: rr });
  };

  // ---- intersections
  const signs = []; // street-name plates: [x, y, z, normalX, normalZ, width, name]
  const plate = (cx, cz, yaw, along, text) => {
    // the name post blades, in the post's own frame: blade A runs along +z (faces +-x), blade B along -x (faces +-z)
    const blade = along === 'ns'
      ? { cx: 0.01, cz: 0.509, y: 2.99 + 0.105, w: 0.85, nx: 1, nz: 0 }
      : { cx: -0.51, cz: 0.014, y: 3.12 + 0.105, w: 0.86, nx: 0, nz: 1 };
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (const side of [1, -1]) {
      const lx = blade.cx + blade.nx * side * 0.014, lz = blade.cz + blade.nz * side * 0.014;
      signs.push({ x: cx + lx * c + lz * s, y: blade.y, z: cz - lx * s + lz * c, nx: (blade.nx * c + blade.nz * s) * side, nz: (-blade.nx * s + blade.nz * c) * side, w: blade.w, text });
    }
  };
  LINES.forEach((x, i) => LINES.forEach((z, j) => {
    const signalled = (i === 1 || i === 2) || (j === 1 || j === 2);
    const phase = rng() * 30;
    for (const sx of [1, -1]) for (const sz of [1, -1]) {
      const px = x + sx * 5.3, pz = z + sz * 5.3;
      if (signalled) {
        const mast = sx === sz;
        // heads on the far corner pairs share the intersection's phase
        const yaw = mast ? (sx > 0 ? 0 : Math.PI) : (sz > 0 ? 0 : Math.PI);
        place(mast ? 'mast' : 'signal', px, pz, yaw, 0.2);
        const L = LENSES[mast ? 'mast' : 'signal'], c = Math.cos(yaw), s = Math.sin(yaw);
        const r = rng();
        const mode = r < 0.34 ? 0 : r < 0.74 ? 1 : r < 0.88 ? 2 : 3;
        const hx = px + L.x * c + L.z * s, hz = pz - L.x * s + L.z * c;
        heads.push({ x: hx, z: hz, yaw, ys: L.y, phase, mode, h: rng() });
      } else if (sx === sz) {
        place('stop', px, pz, sx > 0 ? 0 : Math.PI, 0.18);
      }
    }
    // one name post per intersection, on the corner with the most room
    const nx = x + (i < 2 ? -1 : 1) * 6.3, nz = z + (j < 2 ? 1 : -1) * 6.3;
    place('post', nx, nz, 0, 0.18);
    plate(nx, nz, 0, 'ns', names.ns[i]);
    plate(nx, nz, 0, 'ew', names.ew[j]);
  }));
  // a second pair of stop signs on the cross street, so four-way stops read properly
  LINES.forEach((x, i) => LINES.forEach((z, j) => {
    if ((i === 1 || i === 2) || (j === 1 || j === 2)) return;
    place('stop', x - 5.3, z + 5.3, Math.PI / 2, 0.18);
  }));

  // ---- along the kerbs
  const kerb = BLOCK / 2 + 1.9;
  const free = (x, z, d) => !taken.some((t) => Math.hypot(t[0] - x, t[1] - z) < d) && !lamps.some((l) => Math.hypot(l.x - x, l.z - z) < 1.8);
  const spots = [];
  for (let bx = -BLOCKS; bx <= BLOCKS; bx++) for (let bz = -BLOCKS; bz <= BLOCKS; bz++) for (const ns of [true, false]) for (const side of [-1, 1]) spots.push({ bx, bz, ns, side });
  const sidewalk = (kind, count, r, reach) => {
    for (let n = 0, tries = 0; n < count && tries < count * 40; tries++) {
      const sp = spots[Math.floor(rng() * spots.length)], s = rng.range(-24, 24);
      const x = sp.bx * PITCH + (sp.ns ? sp.side * kerb : s), z = sp.bz * PITCH + (sp.ns ? s : sp.side * kerb);
      if (!free(x, z, 2.4)) continue;
      const yaw = (sp.ns ? Math.PI / 2 : 0) + (rng() < 0.5 ? Math.PI : 0);
      place(kind, x, z, yaw, r, reach);
      n++;
    }
  };
  sidewalk('dumpster', 11, 0.5, [[-0.5, 0, 0.5], [0.5, 0, 0.5]]);
  sidewalk('bin', 14, 0.3);
  sidewalk('bin2', 10, 0.32);
  sidewalk('hydrantRed', 9, 0.22);
  sidewalk('hydrantYellow', 7, 0.22);

  // ---- the street-name plates: one merged mesh, names painted once in an atlas
  const all = [...names.ns, ...names.ew];
  const atlas = document.createElement('canvas');
  atlas.width = 512; atlas.height = 64 * all.length;
  const g = atlas.getContext('2d');
  all.forEach((t, k) => {
    g.fillStyle = '#1d4a35'; g.fillRect(0, k * 64, 512, 64);
    g.strokeStyle = '#cfd6cc'; g.lineWidth = 4; g.strokeRect(5, k * 64 + 5, 502, 54);
    g.fillStyle = '#e8ebe0'; g.font = 'bold 36px "Arial Narrow", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(t, 256, k * 64 + 34, 470);
  });
  const atlasTexture = new THREE.CanvasTexture(atlas);
  atlasTexture.colorSpace = THREE.SRGBColorSpace;
  atlasTexture.anisotropy = 4;
  const pos = [], uv = [], nor = [], idx = [];
  signs.forEach((p) => {
    const k = all.indexOf(p.text), tx = p.nz, tz = -p.nx; // reading direction: the viewer's right
    const hw = p.w / 2 - 0.02, hh = 0.095, base = pos.length / 3;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(p.x + tx * hw * u, p.y + hh * v, p.z + tz * hw * u);
      nor.push(p.nx, 0, p.nz);
      uv.push((u + 1) / 2, (k * 64 + (v > 0 ? 0 : 64)) / (64 * all.length));
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  const plateGeo = new THREE.BufferGeometry();
  plateGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  plateGeo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  plateGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  plateGeo.setIndex(idx);
  const plateMat = new THREE.MeshStandardMaterial({ map: atlasTexture, roughness: 0.75, metalness: 0.2, envMap: environment, side: THREE.DoubleSide });
  plateMat.color.setScalar(0.7);
  atlasTexture.flipY = false;
  const plates = new THREE.Mesh(plateGeo, plateMat);
  plates.frustumCulled = false;
  root.add(plates);

  // ---- the traffic-light lamps: discs and halos driven by the clock and the power-on wave
  const lensRows = [];
  const lensMatrix = [];
  const o = new THREE.Object3D();
  for (const hd of heads) hd.ys.forEach((y, k) => {
    // k = 0 is the lowest lens (green), 2 the top one (red)
    o.position.set(hd.x, y, hd.z);
    o.rotation.set(0, hd.yaw, 0);
    o.updateMatrix();
    lensMatrix.push(o.matrix.clone());
    lensRows.push(2 - k, hd.mode, hd.phase, hd.h);
  });
  const COUNT = lensMatrix.length;
  const attr = new THREE.InstancedBufferAttribute(new Float32Array(lensRows), 4);
  const LENS = `
    attribute vec4 lens;
    ${POWER_GLSL}
    float level(vec3 w){
      float t = mod(uTime + lens.z, 30.0);
      float c = lens.x;
      float cyc = c < 0.5 ? step(16.0, t) : (c < 1.5 ? step(13.0, t) * step(t, 16.0) : step(t, 13.0));
      float m = lens.y, on = 0.0;
      if (m > 0.5 && m < 1.5) on = cyc;
      else if (m > 1.5 && m < 2.5) on = (c > 0.5 && c < 1.5) ? step(0.5, fract(uTime * 0.9 + lens.w)) : 0.0;
      else if (m > 2.5) on = c < 0.5 ? (0.25 + 0.75 * step(0.32, fract(sin(floor(uTime * 8.0) * 12.9 + lens.w * 70.0) * 437.5))) : 0.0;
      return on * powered(w.xz, lens.w * 0.4);
    }
    vec3 lensColour(){ return ${COLOURS.map((c, i) => `lens.x < ${i}.5 ? ${c} : `).join('')}vec3(0.0); }`;
  const base = () => {
    const uniforms = powerUniforms(fogUniforms({ glowMap: { value: dot } }));
    return uniforms;
  };
  const disc = new THREE.InstancedMesh(lensGeometry(), new THREE.ShaderMaterial({
    fog: true, uniforms: base(),
    vertexShader: `${LENS}\n#include <fog_pars_vertex>\nvarying float vOn; varying vec3 vC;
      void main(){
        vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vOn = level(w.xyz); vC = lensColour();
        vec4 mvPosition = viewMatrix * w;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `#include <fog_pars_fragment>\nvarying float vOn; varying vec3 vC;
      void main(){
        vec3 c = mix(vC * 0.018, vC, vOn);
        gl_FragColor = vec4(mix(c, fogTint(normalize(vFogRay)), fogAmount(vFogRay) * 0.55), 1.0);
      }`,
  }), COUNT);
  disc.geometry.setAttribute('lens', attr);
  const halo = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    fog: true, uniforms: base(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `${LENS}\n#include <fog_pars_vertex>\nvarying float vOn; varying vec2 vUv; varying vec3 vC;
      void main(){
        vec4 w = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.03, 1.0);
        vOn = level(w.xyz); vC = lensColour(); vUv = uv;
        vec4 mvPosition = viewMatrix * w;
        float d = -mvPosition.z;
        vOn *= smoothstep(1.0, 5.0, d);
        mvPosition.xy += position.xy * (0.55 + min(d, 80.0) * 0.03);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `#include <fog_pars_fragment>\nuniform sampler2D glowMap; varying float vOn; varying vec2 vUv; varying vec3 vC;
      void main(){
        float a = texture2D(glowMap, vUv).a * vOn * (1.0 - fogAmount(vFogRay) * 0.5);
        gl_FragColor = vec4(vC * 0.2 * a, 1.0);
      }`,
  }), COUNT);
  halo.geometry.setAttribute('lens', attr);
  lensMatrix.forEach((m, i) => { disc.setMatrixAt(i, m); halo.setMatrixAt(i, m); });
  disc.frustumCulled = halo.frustumCulled = false;
  root.add(disc, halo);

  // ---- the models themselves, once the file has been read
  const meshes = [];
  let disposed = false;
  parseGLB(model).then((scene) => {
    if (disposed) return;
    const parts = bakedMeshes(scene);
    const material = parts[0].material.clone();
    material.emissive.setScalar(0);
    material.emissiveMap = null;
    material.envMap = environment;
    material.color.setScalar(0.62);
    material.metalness = Math.min(material.metalness, 0.55);
    material.roughness = Math.max(material.roughness, 0.8);
    material.needsUpdate = true;
    const dummy = new THREE.Object3D();
    for (const [kind, list] of Object.entries(jobs)) {
      if (!list.length) continue;
      const [index, bx, by, bz] = PARTS[kind], geo = parts[index].geometry;
      geo.translate(-bx, -by, -bz);
      for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
      geo.computeBoundingSphere();
      const mesh = new THREE.InstancedMesh(geo, material, list.length);
      list.forEach((p, i) => { dummy.position.set(p.x, 0, p.z); dummy.rotation.set(0, p.yaw, 0); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.frustumCulled = false;
      root.add(mesh);
      meshes.push(mesh);
    }
  }).catch((e) => console.error('the street props failed to load', e));

  return {
    colliders, names, count: { lenses: COUNT, heads: heads.length, signs: signs.length },
    gleam(k) { plateMat.envMapIntensity = k * 0.5; },
    dispose() {
      disposed = true;
      [disc, halo, plates, ...meshes].forEach((m) => { root.remove(m); m.geometry.dispose?.(); });
      disc.material.dispose(); halo.material.dispose(); plateMat.dispose(); atlasTexture.dispose();
      meshes.forEach((m) => m.dispose?.());
    },
  };
}
