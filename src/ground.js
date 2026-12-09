// Wet streets: a painted map of grass and puddles, lamp light, ripples and a real mirror pass.
import * as THREE from 'three';
import { PITCH, BLOCK, EDGE } from './lots.js';
import { forestGrass, swampAt, ROAD_GLSL, ROAD_HALF, roadPhases } from './forestmap.js';
import { U, NOISE_GLSL, POWER_GLSL, powerUniforms, fogUniforms } from './shared.js';

export const SIZE = 256, RES = 640;

function hash(i, j, s) {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
export function noise(x, y, s) {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(i, j, s), b = hash(i + 1, j, s), c = hash(i, j + 1, s), d = hash(i + 1, j + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Distance to the middle of the nearest street. */
const toStreet = (x) => { const q = ((x % PITCH) + PITCH) % PITCH; return Math.abs(q - PITCH / 2); };

/** Grass density and puddle depth everywhere, shared by the shader and the grass blades. */
export function makeMask(world, lots) {
  const data = new Uint8Array(RES * RES * 4);
  const cell = SIZE / RES;
  for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) {
    const x = (i + 0.5) * cell - SIZE / 2, z = (j + 0.5) * cell - SIZE / 2;
    const sx = toStreet(x), sz = toStreet(z), s = Math.min(sx, sz);
    const n = noise(x / 9, z / 9, world) * 0.62 + noise(x / 2.4, z / 2.4, world + 1) * 0.38;
    // the middle of each street keeps a broken, wet track
    const wander = (noise(x / 7, z / 7, world + 2) - 0.5) * 4;
    const track = smooth(0.8, 4.2, s + wander);
    let grass = smooth(0.4, 0.62, n + (track - 0.65) * 0.34);
    let puddle = smooth(0.5, 0.7, noise(x / 5.5, z / 5.5, world + 3) * 0.75 + noise(x / 1.7, z / 1.7, world + 4) * 0.25 + (1 - track) * 0.14) * (1 - grass * 0.85);
    const o = (j * RES + i) * 4;
    data[o] = grass * 255;
    data[o + 1] = puddle * 255;
    data[o + 2] = noise(x / 3.5, z / 3.5, world + 5) * 255;
    data[o + 3] = 255;
  }
  for (const l of lots) {
    if (l.park) continue;
    const i0 = Math.floor((l.x - l.w / 2 - 0.3 + SIZE / 2) / cell), i1 = Math.ceil((l.x + l.w / 2 + 0.3 + SIZE / 2) / cell);
    const j0 = Math.floor((l.z - l.d / 2 - 0.3 + SIZE / 2) / cell), j1 = Math.ceil((l.z + l.d / 2 + 0.3 + SIZE / 2) / cell);
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) { const o = (j * RES + i) * 4; data[o] = 0; data[o + 1] = 0; }
  }
  const texture = new THREE.DataTexture(data, RES, RES);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  const at = (x, z, c) => {
    const i = Math.floor((x + SIZE / 2) / cell), j = Math.floor((z + SIZE / 2) / cell);
    if (z > EDGE - 6 && c === 0) return forestGrass(x, z); // south of the city: the forest
    if (z > EDGE + 40 && c === 1) return swampAt(x, z); // and its swamps
    return i < 0 || j < 0 || i >= RES || j >= RES ? 0 : data[(j * RES + i) * 4 + c] / 255;
  };
  return { texture, grass: (x, z) => at(x, z, 0), puddle: (x, z) => at(x, z, 1) };
}

export const RIPPLES = 12;

export function makeGround(mask, swamp) {
  const uniforms = fogUniforms();
  Object.assign(powerUniforms(uniforms), {
    mask: { value: mask.texture }, lampMap: U.lampMap, mirror: { value: null }, mirrorMatrix: { value: new THREE.Matrix4() },
    useMirror: { value: 1 }, uSky: U.sky, ripples: { value: Array.from({ length: RIPPLES }, () => new THREE.Vector3(0, 0, -100)) },
    ambient: { value: new THREE.Color() }, roadPh: { value: new THREE.Vector3(...roadPhases()) }, ...swamp,
  });
  const material = new THREE.ShaderMaterial({
    fog: true, uniforms,
    vertexShader: `
      uniform mat4 mirrorMatrix; varying vec3 vWorld; varying vec4 vMirror;
      #include <fog_pars_vertex>
      void main(){
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz; vMirror = mirrorMatrix * w;
        vec4 mvPosition = viewMatrix * w;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform sampler2D mask, lampMap, mirror; uniform float useMirror; uniform vec3 uSky, ambient;
      uniform vec3 ripples[${RIPPLES}];
      uniform sampler2D swamp; uniform vec2 swOrigin; uniform float swSize;
      ${ROAD_GLSL}
      varying vec3 vWorld; varying vec4 vMirror;
      #include <fog_pars_fragment>
      ${NOISE_GLSL}
      ${POWER_GLSL}
      const float P = ${PITCH.toFixed(1)}, B = ${BLOCK.toFixed(1)}, EDGE = ${EDGE.toFixed(1)};
      void main(){
        vec2 w = vWorld.xz;
        vec4 m = texture2D(mask, w / ${SIZE.toFixed(1)} + 0.5);
        vec2 q = mod(w + P * 0.5, P) - P * 0.5, a = abs(q);
        float side = max(a.x, a.y);
        float forest = smoothstep(EDGE - 6.0, EDGE + 18.0, w.y);
        // the road out of the city: the same wet asphalt as the streets, along a bending line
        float roadDx = w.x - roadX(w.y), roadSl = roadSlope(w.y);
        float dperp = abs(roadDx) / sqrt(1.0 + roadSl * roadSl);
        float onRoad = (1.0 - smoothstep(${ROAD_HALF.toFixed(2)} - 0.2, ${ROAD_HALF.toFixed(2)} + 0.25, dperp)) * smoothstep(EDGE - 4.0, EDGE + 3.0, w.y);
        float sw = texture2D(swamp, (w - swOrigin) / swSize).r;
        sw = smoothstep(0.3, 0.62, sw + (noise2(w * 1.3) - 0.5) * 0.22) * step(0.001, sw) * step(EDGE + 45.0, w.y) * (1.0 - onRoad);
        bool cityStreet = side > B * 0.5 + 2.5 && forest < 0.5;
        bool street = cityStreet || onRoad > 0.5;
        float grit = noise2(w * 9.0), blotch = noise2(w * 0.9);
        // cracked asphalt and heaved pavement slabs
        float crack = 1.0 - smoothstep(0.0, 0.016, abs(noise2(w * 0.8 + noise2(w * 2.3) * 0.6) - 0.5));
        crack = max(crack * step(0.4, noise2(w * 0.23)), (1.0 - smoothstep(0.0, 0.006, abs(noise2(w * 0.33 + noise2(w * 3.7) * 0.12 + 9.0) - 0.5))));
        vec3 c = street ? vec3(0.036, 0.04, 0.039) : vec3(0.085, 0.087, 0.078);
        c *= 0.65 + 0.5 * blotch + 0.35 * grit;
        if (!street) { vec2 slab = fract(w / 1.6 + noise2(floor(w / 1.6)) * 0.04); c *= 1.0 - 0.55 * step(min(slab.x, slab.y), 0.035); }
        if (street) {
          bool alongX = a.y > B * 0.5 + 2.5, alongZ = a.x > B * 0.5 + 2.5;
          float line = 0.0;
          if (cityStreet) {
            if (alongZ && !alongX && abs(a.x - P * 0.5) < 0.09) line = step(fract(w.y / 4.0), 0.55);
            if (alongX && !alongZ && abs(a.y - P * 0.5) < 0.09) line = step(fract(w.x / 4.0), 0.55);
          } else if (abs(roadDx) / sqrt(1.0 + roadSl * roadSl) < 0.09) line = step(fract(w.y / 4.0), 0.55);
          c = mix(c, vec3(0.22, 0.17, 0.06), line * smoothstep(0.35, 0.75, noise2(w * 4.0)));
          // the white edge lines, worn to flecks
          if (!cityStreet) c = mix(c, vec3(0.2, 0.2, 0.19), (1.0 - smoothstep(0.05, 0.13, abs(dperp - ${(ROAD_HALF - 0.7).toFixed(2)}))) * smoothstep(0.4, 0.8, noise2(w * 3.5 + 11.0)));
        }
        c *= 1.0 - crack * 0.55;
        // soil, moss and leaf litter where things grow
        float green = smoothstep(0.02, 0.45, m.r + (grit - 0.5) * 0.25 + crack * 0.4 + smoothstep(0.62, 0.85, m.b) * 0.3);
        green = max(green, forest * smoothstep(0.1, 0.5, 0.78 + (blotch - 0.5) * 0.6)); // forest floor: moss and leaf mould, with bare earth in patches
        // the road is taken back from its edges, and more the further it runs from the city
        float far = clamp((w.y - EDGE) / 900.0, 0.0, 1.0);
        float takeRoad = smoothstep(0.5, 0.9, far * 0.5 + smoothstep(0.45, 1.0, dperp / ${ROAD_HALF.toFixed(2)}) * 0.7 + (noise2(w * 0.8) - 0.5) * 0.9 + crack * 0.2 - 0.12);
        green = mix(green, takeRoad, onRoad);
        green *= 1.0 - sw;
        c = mix(c, mix(vec3(0.018, 0.022, 0.01), vec3(0.04, 0.075, 0.016), m.b) * (0.5 + grit), green);
        c = mix(c, vec3(0.12, 0.07, 0.02), step(0.84, noise2(w * 6.0 + 31.0)) * step(0.55, noise2(w * 0.5)) * 0.8);

        float lamp = texture2D(lampMap, w / 256.0 + 0.5).r * powered(w, 0.1);
        vec3 col = c * (ambient + vec3(1.0, 0.6, 0.24) * lamp * 7.0);

        float roadWet = onRoad * smoothstep(0.5, 0.7, noise2(w * 0.17) * 0.75 + noise2(w * 0.55) * 0.25 + 0.14);
        float puddle = max(smoothstep(0.3, 0.55, max(m.g, roadWet) + (noise2(w * 2.6) - 0.5) * 0.22) * (1.0 - green), sw);
        vec2 slope = (vec2(noise2(w * 3.1 + uTime * 0.12), noise2(w * 3.1 - uTime * 0.1 + 17.0)) - 0.5) * mix(0.07, 0.006, puddle);
        for (int i = 0; i < ${RIPPLES}; i++) {
          float age = uTime - ripples[i].z;
          if (age < 0.0 || age > 1.6) continue;
          vec2 d = w - ripples[i].xy;
          float r = length(d), ring = r - age * 0.75;
          slope += d / max(r, 0.001) * sin(ring * 34.0) * exp(-ring * ring * 60.0) * (1.0 - age / 1.6) * 0.07;
        }
        float wetSwamp = sw;
        vec3 view = normalize(cameraPosition - vWorld);
        float fres = pow(1.0 - clamp(view.y, 0.0, 1.0), 4.0);
        float wet = max(mix(0.1 + fres * 0.45, 0.3 + fres * 0.65, puddle) * (1.0 - green * 0.88), wetSwamp * (0.55 + fres * 0.45));
        vec3 shine = uSky * 0.8;
        if (useMirror > 0.5) {
          vec2 uv = vMirror.xy / vMirror.w + slope * vec2(1.0, 2.2);
          float blur = mix(3.6 - fres * 1.2, 0.0, puddle);
          shine = textureLod(mirror, uv, blur).rgb * 0.6 + textureLod(mirror, uv + vec2(0.0, 0.012 * (1.0 - puddle)), blur + 1.0).rgb * 0.4;
        }
        col = mix(col, col * 0.4, puddle);
        col = mix(col, vec3(0.006, 0.011, 0.009), sw * 0.8); // black swamp water
        col = mix(col, shine, wet);
        col += vec3(1.0, 0.62, 0.26) * lamp * pow(noise2(w * 22.0), 14.0) * (1.0 - green) * (1.0 - smoothstep(6.0, 18.0, length(cameraPosition - vWorld))) * 0.9; // wet glints
        gl_FragColor = vec4(col, 1.0);
        #include <fog_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), material);
  mesh.layers.set(1); // the mirror pass must not see itself
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

export function makeMirror() {
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const camera = new THREE.PerspectiveCamera();
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const look = new THREE.Vector3();
  return {
    target,
    render(renderer, scene, view, ground) {
      camera.position.set(view.position.x, -view.position.y, view.position.z);
      view.getWorldDirection(look);
      look.y = -look.y;
      camera.up.set(0, 1, 0).applyQuaternion(view.quaternion);
      camera.up.y = -camera.up.y;
      camera.lookAt(look.add(camera.position));
      camera.projectionMatrix.copy(view.projectionMatrix);
      camera.projectionMatrixInverse.copy(view.projectionMatrixInverse);
      camera.updateMatrixWorld();
      ground.uniforms.mirrorMatrix.value.multiplyMatrices(bias, camera.projectionMatrix).multiply(camera.matrixWorldInverse);
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, camera);
      ground.uniforms.mirror.value = target.texture;
    },
  };
}
