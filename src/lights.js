// Street lamps with halos and shafts, the silent skyline beyond the district, and old cranes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRng } from '../vendor/building-generator/src/core/rng.js';
import { PITCH, BLOCK, BLOCKS, EDGE } from './lots.js';
import { FOREST_HALF, roadX } from './forestmap.js';
import { U, POWER_GLSL, powerUniforms, fogUniforms, NOISE_GLSL } from './shared.js';
import { SIZE } from './ground.js';

const HEAD = 5.35;

const LIGHT_VERT = `
  attribute vec4 lamp; // x, z, yaw, state (0 steady, 1 failing, 2 dead)
  uniform float uTime;
  ${POWER_GLSL.replace('uniform float uTime, uPower;', 'uniform float uPower;')}
  float level(){
    float h = fract(lamp.x * 0.137 + lamp.y * 0.291);
    float on = powered(lamp.xy, h) * step(lamp.w, 1.5);
    if (lamp.w > 0.5) on *= 0.15 + 0.85 * step(0.35, fract(sin(floor(uTime * 11.0) * 12.9 + h * 70.0) * 437.5) + 0.3 * sin(uTime * 0.7 + h * 20.0));
    return on;
  }`;

export function makeLamps(root, world, dot) {
  const rng = makeRng(world, 'lamps');
  const lamps = [];
  const kerb = BLOCK / 2 + 2.2;
  for (let bx = -BLOCKS; bx <= BLOCKS; bx++) for (let bz = -BLOCKS; bz <= BLOCKS; bz++) {
    for (let s = -27.75; s < BLOCK / 2; s += 18.5) for (const side of [-1, 1]) {
      for (const ns of [true, false]) {
        const x = bx * PITCH + (ns ? side * kerb : s), z = bz * PITCH + (ns ? s : side * kerb);
        // the arm reaches out over the road
        const yaw = ns ? (side > 0 ? 0 : Math.PI) : (side > 0 ? -Math.PI / 2 : Math.PI / 2);
        const state = rng() < 0.13 ? 2 : rng() < 0.12 ? 1 : 0;
        lamps.push({ x, z, yaw, state, lean: rng() < 0.1 ? rng.range(-0.2, 0.2) : rng.range(-0.02, 0.02), hx: x + Math.cos(yaw) * 0.95, hz: z - Math.sin(yaw) * 0.95 });
      }
    }
  }

  const post = mergeGeometries([
    new THREE.CylinderGeometry(0.065, 0.11, 5.5, 7).translate(0, 2.75, 0),
    new THREE.BoxGeometry(1.1, 0.07, 0.07).translate(0.52, 5.5, 0),
    new THREE.BoxGeometry(0.5, 0.14, 0.3).translate(0.95, 5.47, 0),
  ]);
  const posts = new THREE.InstancedMesh(post, new THREE.MeshLambertMaterial({ color: '#232a27' }), lamps.length);
  const o = new THREE.Object3D();
  lamps.forEach((l, i) => {
    o.position.set(l.x, 0, l.z);
    o.rotation.set(0, l.yaw, l.lean, 'YXZ');
    o.updateMatrix();
    posts.setMatrixAt(i, o.matrix);
  });

  const data = new THREE.InstancedBufferAttribute(new Float32Array(lamps.flatMap((l) => [l.hx, l.hz, l.yaw, l.state])), 4);
  const instanced = (base) => {
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    for (const k of ['position', 'uv', 'normal']) g.attributes[k] = base.attributes[k];
    g.setAttribute('lamp', data);
    g.instanceCount = lamps.length;
    return g;
  };
  const make = (geometry, vertex, fragment, extra = {}, additive = true) => {
    const uniforms = powerUniforms(fogUniforms(extra));
    const mesh = new THREE.Mesh(instanced(geometry), new THREE.ShaderMaterial({
      fog: true, uniforms, transparent: additive, depthWrite: !additive, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `${LIGHT_VERT}\n#include <fog_pars_vertex>\n${vertex}`, fragmentShader: `#include <fog_pars_fragment>\n${fragment}`,
    }));
    mesh.frustumCulled = false;
    root.add(mesh);
    return mesh;
  };

  const bulb = make(new THREE.BoxGeometry(0.42, 0.06, 0.24), `
    varying float vOn;
    void main(){
      vOn = level();
      vec4 mvPosition = viewMatrix * vec4(position + vec3(lamp.x, ${(HEAD + 0.03).toFixed(2)}, lamp.y), 1.0);
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`, `
    varying float vOn;
    void main(){
      vec3 c = mix(vec3(0.03), vec3(9.0, 5.6, 2.2), vOn);
      gl_FragColor = vec4(mix(c, fogTint(normalize(vFogRay)), fogAmount(vFogRay) * 0.55), 1.0);
    }`, {}, false);

  const halo = make(new THREE.PlaneGeometry(1, 1), `
    varying vec2 vUv; varying float vOn;
    void main(){
      vOn = level(); vUv = uv;
      vec4 mvPosition = viewMatrix * vec4(lamp.x, ${HEAD.toFixed(2)}, lamp.y, 1.0);
      float d = -mvPosition.z;
      vOn *= smoothstep(0.6, 6.0, d);
      mvPosition.xy += position.xy * (2.6 + min(d, 90.0) * 0.045);
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`, `
    uniform sampler2D glowMap; varying vec2 vUv; varying float vOn;
    void main(){
      float a = texture2D(glowMap, vUv).a * vOn * (1.0 - fogAmount(vFogRay) * 0.55);
      gl_FragColor = vec4(vec3(1.0, 0.6, 0.24) * a * 0.75, 1.0);
    }`, { glowMap: { value: null } });
  halo.material.uniforms.glowMap.value = dot;

  const shaft = make(new THREE.CylinderGeometry(0.2, 2.9, HEAD, 18, 1, true).translate(0, HEAD / 2, 0), `
    varying float vA; varying vec3 vAt;
    void main(){
      vec3 w = position + vec3(lamp.x, 0.0, lamp.y);
      vec3 eye = cameraPosition - w;
      float edge = abs(dot(normalize(normal.xz + 1e-5), normalize(eye.xz + 1e-5)));
      float d = length(eye);
      vA = pow(uv.y, 1.5) * pow(edge, 4.0) * smoothstep(1.5, 8.0, d) * (1.0 - smoothstep(45.0, 100.0, d)) * level();
      vAt = w;
      vec4 mvPosition = viewMatrix * vec4(w, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`, `
    uniform float uTime, strength; varying float vA; varying vec3 vAt;
    ${NOISE_GLSL}
    void main(){
      float mist = 0.45 + noise2(vAt.xz * 0.9 + vec2(uTime * 0.25, vAt.y * 0.6 - uTime * 0.12)) * 1.1;
      gl_FragColor = vec4(vec3(1.0, 0.68, 0.32) * vA * mist * strength, 1.0);
    }`, { strength: { value: 0.3 } });
  shaft.material.side = THREE.DoubleSide;
  root.add(posts);

  // light that falls on the ground, painted once
  const N = 640, canvas = document.createElement('canvas');
  canvas.width = canvas.height = N;
  const g = canvas.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, N, N);
  g.globalCompositeOperation = 'lighter';
  for (const l of lamps) {
    if (l.state === 2) continue;
    const x = (l.hx / SIZE + 0.5) * N, y = (l.hz / SIZE + 0.5) * N, r = (8.5 / SIZE) * N;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(255,255,255,.95)');
    grad.addColorStop(0.35, 'rgba(255,255,255,.34)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.flipY = false;
  map.generateMipmaps = false;
  map.minFilter = THREE.LinearFilter;
  U.lampMap.value = map;

  const colliders = lamps.map((l) => ({ x: l.x, z: l.z, r: 0.14 }));
  return {
    lamps, colliders, shaft,
    dispose() {
      [bulb, halo, shaft].forEach((m) => { m.geometry.dispose(); m.material.dispose(); });
      post.dispose(); posts.material.dispose(); posts.dispose(); map.dispose();
    },
  };
}

export function makeSkyline(root, world) {
  const rng = makeRng(world, 'skyline');
  const list = [];
  for (let i = 0; i < 520 && list.length < 170; i++) {
    const a = rng() * 6.283, r = rng.range(EDGE + 25, 330), x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.max(Math.abs(x), Math.abs(z)) < EDGE + 22) continue;
    if (z > EDGE && Math.abs(x - roadX(z)) < FOREST_HALF + 50) continue; // none over the forest road
    list.push({ x, z, w: rng.range(12, 26), d: rng.range(12, 26), h: rng.range(18, 60) * (rng() < 0.12 ? 1.7 : 1), seed: rng() * 90 });
  }
  const geometry = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  geometry.setAttribute('size', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((l) => [l.w, l.h, l.d, l.seed])), 4));
  const material = new THREE.ShaderMaterial({
    fog: true, uniforms: powerUniforms(fogUniforms()),
    vertexShader: `
      attribute vec4 size; varying vec3 vLocal, vNormal, vWorld; varying float vSeed;
      #include <fog_pars_vertex>
      void main(){
        vLocal = position * size.xyz; vNormal = normal; vSeed = size.w;
        vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        vec4 mvPosition = viewMatrix * w;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      varying vec3 vLocal, vNormal, vWorld; varying float vSeed;
      #include <fog_pars_fragment>
      ${NOISE_GLSL}
      ${POWER_GLSL}
      void main(){
        float side = step(abs(vNormal.y), 0.5);
        float u = abs(vNormal.x) > 0.5 ? vLocal.z : vLocal.x;
        vec2 g = vec2(u / 2.6, vLocal.y / 3.2), f = fract(g);
        float win = side * step(0.22, f.x) * step(f.x, 0.78) * step(0.28, f.y) * step(f.y, 0.8);
        float h = hash12(floor(g) + vSeed + vNormal.xz * 7.0);
        float ivy = smoothstep(0.45, 0.7, noise2(vec2(u + vSeed, vLocal.y) * 0.17) + (1.0 - vLocal.y / 40.0) * 0.3);
        vec3 c = mix(vec3(0.05, 0.06, 0.055), vec3(0.02, 0.05, 0.015), ivy) * (0.7 + 0.5 * abs(vNormal.x));
        vec3 fogged = mix(c, fogTint(normalize(vFogRay)), 0.62 + 0.3 * smoothstep(90.0, 300.0, length(vFogRay)) - 0.12 * smoothstep(10.0, 70.0, vWorld.y));
        float lit = win * step(0.84, h) * powered(vWorld.xz * 0.45, h) * (1.0 - ivy);
        gl_FragColor = vec4(fogged + vec3(1.0, 0.62, 0.26) * lit * (0.9 - 0.6 * smoothstep(100.0, 320.0, length(vFogRay))), 1.0);
      }`,
  });
  const towers = new THREE.InstancedMesh(geometry, material, list.length);
  const m = new THREE.Matrix4();
  list.forEach((l, i) => towers.setMatrixAt(i, m.makeScale(l.w, l.h, l.d).setPosition(l.x, 0, l.z)));
  towers.frustumCulled = false;

  // tower cranes and a mast, frozen mid-job
  const bars = [], beacons = [];
  const beam = (ax, ay, az, bx, by, bz, t) => {
    const a = new THREE.Vector3(ax, ay, az), b = new THREE.Vector3(bx, by, bz), len = a.distanceTo(b);
    const g = new THREE.BoxGeometry(t, t, len);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), b.clone().sub(a).normalize()));
    bars.push(g.translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2));
  };
  const lattice = (x, z, h, r) => {
    for (const [sx, sz] of [[-r, -r], [r, -r], [r, r], [-r, r]]) beam(x + sx, 0, z + sz, x + sx, h, z + sz, 0.28);
    for (let y = 0; y < h; y += r * 2) { beam(x - r, y, z - r, x + r, y + r * 2, z - r, 0.16); beam(x - r, y, z + r, x + r, y + r * 2, z + r, 0.16); beam(x + r, y, z - r, x + r, y + r * 2, z + r, 0.16); beam(x - r, y, z + r, x - r, y + r * 2, z - r, 0.16); }
  };
  for (const [x, z, h] of [[37 + rng.range(-8, 8), -EDGE - 30, 62], [EDGE + 34, rng.range(-60, 60), 54], [-EDGE - 28, rng.range(-60, 60), 70]]) {
    lattice(x, z, h, 1.2);
    const a = rng.range(-0.5, 0.5) + (Math.abs(x) > Math.abs(z) ? Math.PI / 2 : 0), cx = Math.cos(a), cz = Math.sin(a);
    beam(x - cx * 11, h, z - cz * 11, x + cx * 32, h, z + cz * 32, 0.7);
    beam(x, h + 7, z, x + cx * 32, h, z + cz * 32, 0.18);
    beam(x, h + 7, z, x - cx * 11, h, z - cz * 11, 0.18);
    beam(x, h, z, x, h + 7, z, 0.5);
    beam(x + cx * 22, h, z + cz * 22, x + cx * 22, h - 18, z + cz * 22, 0.12);
    beacons.push([x, h + 7.5, z]);
  }
  const iron = new THREE.ShaderMaterial({
    fog: true, uniforms: fogUniforms(),
    vertexShader: `#include <fog_pars_vertex>\nvoid main(){ vec4 mvPosition = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}`,
    fragmentShader: `#include <fog_pars_fragment>\nvoid main(){ gl_FragColor = vec4(mix(vec3(0.04,0.03,0.022), fogTint(normalize(vFogRay)), 0.55), 1.0); }`,
  });
  const cranes = new THREE.Mesh(mergeGeometries(bars), iron);
  const red = new THREE.MeshBasicMaterial({ color: '#000' });
  const ball = new THREE.SphereGeometry(0.7, 8, 6);
  root.add(towers, cranes, ...beacons.map((p) => { const b = new THREE.Mesh(ball, red); b.position.set(...p); return b; }));
  return {
    update(t) { red.color.setRGB(U.power.value > 200 && t % 2.4 < 1.2 ? 6 : 0.02, 0, 0); },
    dispose() { geometry.dispose(); material.dispose(); towers.dispose(); cranes.geometry.dispose(); iron.dispose(); red.dispose(); ball.dispose(); },
  };
}
