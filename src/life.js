// Birds, drifting spores, drips off the ledges, falling leaves and banks of mist.
import * as THREE from 'three';
import { makeRng } from '../vendor/building-generator/src/core/rng.js';
import { PITCH } from './lots.js';
import { U, fogUniforms } from './shared.js';
import { RIPPLES } from './ground.js';

function birdGeometry() {
  const pos = [], wing = [];
  const tri = (a, b, c, w) => { pos.push(...a, ...b, ...c); wing.push(...w); };
  tri([0, 0, 0.3], [-0.07, 0, -0.05], [0.07, 0, -0.05], [0, 0, 0]);
  tri([0, 0.02, -0.38], [0.07, 0, -0.05], [-0.07, 0, -0.05], [0, 0, 0]);
  tri([0, -0.07, 0], [0, 0, 0.22], [0, 0, -0.2], [0, 0, 0]);
  for (const s of [-1, 1]) {
    tri([s * 0.05, 0, 0.12], [s * 0.36, 0, 0.05], [s * 0.05, 0, -0.1], [0, 0.45, 0]);
    tri([s * 0.36, 0, 0.05], [s * 0.74, 0, -0.14], [s * 0.05, 0, -0.1], [0.45, 1, 0]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('wing', new THREE.Float32BufferAttribute(wing, 1));
  return g;
}

export function makeBirds(root, world) {
  const rng = makeRng(world, 'birds');
  const N = 78;
  const geometry = birdGeometry();
  const state = new THREE.InstancedBufferAttribute(new Float32Array(N * 2), 2); // phase, flapping
  geometry.setAttribute('bird', state);
  const material = new THREE.ShaderMaterial({
    fog: true, side: THREE.DoubleSide, uniforms: Object.assign(fogUniforms(), { uTime: U.time }),
    vertexShader: `
      attribute float wing; attribute vec2 bird; uniform float uTime;
      #include <fog_pars_vertex>
      void main(){
        vec3 p = position;
        float beat = sin(uTime * 11.0 + bird.x);
        p.y += wing * (beat * 0.34 * bird.y + 0.07 * bird.y);
        p.x *= 1.0 - wing * (1.0 - bird.y) * 0.8; // folded when perched
        p.z -= wing * (1.0 - bird.y) * 0.25;
        vec4 mvPosition = viewMatrix * modelMatrix * instanceMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `#include <fog_pars_fragment>
      void main(){ gl_FragColor = vec4(mix(vec3(0.012, 0.016, 0.016), fogTint(normalize(vFogRay)), fogAmount(vFogRay) * 0.75), 1.0); }`,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, N);
  mesh.frustumCulled = false;
  root.add(mesh);

  const flocks = Array.from({ length: 3 }, (_, i) => ({
    x: [PITCH / 2, -PITCH / 2, PITCH / 2][i], z: [-36, 20, 55][i], y: [19, 30, 25][i],
    r: rng.range(12, 24), speed: rng.range(0.22, 0.34) * (i === 1 ? -1 : 1), phase: rng() * 6.283,
  }));
  const flyers = Array.from({ length: 48 }, (_, i) => ({ f: flocks[i % 3], a: rng.range(-0.7, 0.7), r: rng.range(-4.5, 4.5), y: rng.range(-3, 3), p: rng() * 6.283, s: rng.range(0.7, 1) }));
  const perched = [];
  const settle = (b, group) => Object.assign(b, { x: group.x + rng.range(-1.6, 1.6), z: group.z + rng.range(-1.6, 1.6), y: 0.16, yaw: rng() * 6.283, flying: false, t: 0 });
  const homes = [[PITCH / 2 - 1, -12], [PITCH / 2 + 2, -38], [PITCH / 2, 34], [-PITCH / 2, 8], [14, -PITCH / 2], [-20, PITCH / 2]];
  homes.forEach(([x, z], g) => { for (let i = 0; i < 5; i++) perched.push(settle({ p: rng() * 6.283, group: { x, z, g } }, { x, z })); });

  const o = new THREE.Object3D();
  o.rotation.order = 'YXZ';
  return {
    update(dt, t, player, onFlush) {
      let i = 0;
      const put = (x, y, z, yaw, pitch, bank, s, phase, flap) => {
        o.position.set(x, y, z);
        o.rotation.set(pitch, yaw, bank);
        o.scale.setScalar(s);
        o.updateMatrix();
        state.setXY(i, phase, flap);
        mesh.setMatrixAt(i++, o.matrix);
      };
      for (const b of flyers) {
        const f = b.f, a = f.phase + t * f.speed + b.a, r = f.r + b.r + Math.sin(t * 0.4 + b.p) * 2;
        // long glides between bursts of wingbeats
        const flap = THREE.MathUtils.smoothstep(Math.sin(t * 0.8 + b.p * 3), -0.3, 0.2);
        put(f.x + Math.cos(a) * r * 0.55, f.y + b.y + Math.sin(t * 0.7 + b.p) * 1.4, f.z + Math.sin(a) * r * 1.35,
          Math.atan2(-Math.sin(a) * 0.55 * f.speed, Math.cos(a) * 1.35 * f.speed), 0, -Math.sign(f.speed) * 0.25, b.s, b.p, 0.18 + flap * 0.82);
      }
      let flushed = false;
      for (const b of perched) {
        if (!b.flying) {
          if (Math.hypot(b.x - player.x, b.z - player.z) < 7.5 && player.y < 3) {
            for (const other of perched) {
              if (other.group.g !== b.group.g || other.flying) continue;
              const a = Math.atan2(other.x - player.x, other.z - player.z) + rng.range(-0.7, 0.7);
              Object.assign(other, { flying: true, t: -rng() * 0.25, vx: Math.sin(a) * rng.range(3, 6), vz: Math.cos(a) * rng.range(3, 6), vy: rng.range(3, 5.5) });
            }
            flushed = true;
          } else {
            const peck = Math.max(0, Math.sin(t * 2.2 + b.p * 5)) ** 8;
            put(b.x, b.y, b.z, b.yaw + Math.sin(t * 0.3 + b.p), peck * 0.7, 0, 0.55, b.p, 0);
            continue;
          }
        }
        b.t += dt;
        const k = Math.max(0, b.t);
        if (k > 0) { b.x += b.vx * dt; b.z += b.vz * dt; b.y += b.vy * dt; b.vy = Math.max(0.6, b.vy - dt); }
        // gone into the fog; come back once you have moved on
        if (k > 22 && Math.hypot(b.group.x - player.x, b.group.z - player.z) > 30) settle(b, b.group);
        if (k < 14) put(b.x, b.y, b.z, Math.atan2(b.vx, b.vz), -0.25, 0, 0.62, b.p, 1);
      }
      mesh.count = i;
      mesh.instanceMatrix.needsUpdate = state.needsUpdate = true;
      if (flushed) onFlush();
    },
    dispose() { geometry.dispose(); material.dispose(); mesh.dispose(); },
  };
}

// points that live in a box which travels with you
function motes(count, box, uniforms, move, colour, size) {
  const g = new THREE.BufferGeometry();
  const p = new Float32Array(count * 3), s = new Float32Array(count);
  for (let i = 0; i < count; i++) { p.set([Math.random() * box, Math.random() * 7, Math.random() * box], i * 3); s[i] = Math.random(); }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(s, 1));
  const m = new THREE.ShaderMaterial({
    fog: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: Object.assign(fogUniforms(), { uTime: U.time, uPlayer: U.player, night: U.night }, uniforms),
    vertexShader: `
      attribute float seed; uniform float uTime, night, scale; uniform vec3 uPlayer; varying float vA;
      #include <fog_pars_vertex>
      void main(){
        vec3 p = position;
        ${move}
        p.xz = mod(p.xz - uPlayer.xz + ${(box / 2).toFixed(1)}, ${box.toFixed(1)}) - ${(box / 2).toFixed(1)} + uPlayer.xz;
        vec4 mvPosition = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = clamp(${size} * scale / -mvPosition.z, 1.0, 22.0);
        #include <fog_vertex>
      }`,
    fragmentShader: `
      varying float vA;
      #include <fog_pars_fragment>
      void main(){
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(${colour} * max(1.0 - d * d, 0.0) * vA * (1.0 - fogAmount(vFogRay)), 1.0);
      }`,
  });
  const points = new THREE.Points(g, m);
  points.frustumCulled = false;
  points.layers.set(1);
  return points;
}

export function makeAir(root, dot, onDrip, ripples) {
  const scale = { value: 600 };
  const spores = motes(420, 34, { scale }, `
    p.x += sin(uTime * 0.19 + seed * 40.0) * 1.8 + uTime * 0.22;
    p.z += cos(uTime * 0.16 + seed * 31.0) * 1.8;
    p.y = mod(p.y + uTime * 0.06 * (seed - 0.4), 7.0) + 0.15;
    vA = 0.16 + 0.12 * sin(uTime * 0.9 + seed * 60.0);`, 'vec3(0.9, 0.95, 0.75)', '0.022');
  const flies = motes(90, 30, { scale }, `
    p.x += sin(uTime * 0.5 + seed * 40.0) * 1.2 + sin(uTime * 1.3 + seed * 9.0) * 0.3;
    p.z += cos(uTime * 0.43 + seed * 31.0) * 1.2;
    p.y = 0.3 + seed * 1.4 + sin(uTime * 0.8 + seed * 20.0) * 0.25;
    vA = pow(max(sin(uTime * (0.7 + seed) + seed * 80.0), 0.0), 6.0) * (0.35 + night);`, 'vec3(2.4, 3.2, 0.7)', '0.05');
  root.add(spores, flies);

  // single drops that fall and ring the puddles
  const N = RIPPLES;
  const dropGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.17, 4);
  const dropMat = new THREE.MeshBasicMaterial({ color: '#cfe4dc', transparent: true, opacity: 0.5, depthWrite: false });
  const drops = new THREE.InstancedMesh(dropGeo, dropMat, N);
  drops.frustumCulled = false;
  drops.layers.set(1);
  const falling = Array.from({ length: N }, () => ({ x: 0, y: -1, z: 0, v: 0, wait: Math.random() * 2 }));
  const o = new THREE.Object3D();

  // leaves letting go
  const leafGeo = new THREE.CircleGeometry(0.055, 5);
  const leafMat = new THREE.MeshBasicMaterial({ color: '#59611f', side: THREE.DoubleSide });
  const litter = new THREE.InstancedMesh(leafGeo, leafMat, 40);
  litter.frustumCulled = false;
  litter.layers.set(1);
  const leaves = Array.from({ length: 40 }, () => ({ x: Math.random() * 26 - 13, y: Math.random() * 12, z: Math.random() * 26 - 13, s: Math.random() * 6 }));

  // soft banks of mist rolling through at street level
  const mist = Array.from({ length: 26 }, (_, i) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, transparent: true, depthWrite: false, opacity: 0, fog: false }));
    sprite.scale.set(9 + (i % 5) * 2, 3 + (i % 3), 1);
    sprite.position.set(Math.random() * 60 - 30, 0.5 + Math.random() * 1.2, Math.random() * 60 - 30);
    sprite.layers.set(1);
    root.add(sprite);
    return sprite;
  });
  root.add(drops, litter);
  let ripple = 0;
  const wrap = (v, c, size) => ((((v - c + size / 2) % size) + size) % size) - size / 2 + c;

  return {
    scale,
    update(dt, t, p, indoors, mistColour) {
      falling.forEach((d, i) => {
        if (d.y < 0) {
          d.wait -= dt;
          if (d.wait < 0) {
            const a = Math.random() * 6.283, r = 1 + Math.random() ** 0.7 * 10;
            Object.assign(d, { x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r, y: 3 + Math.random() * 5, v: 0 });
          }
        } else {
          d.v += 9.8 * dt;
          d.y -= d.v * dt;
          if (d.y <= 0) {
            ripples[ripple++ % N].set(d.x, d.z, t);
            if (!indoors) onDrip(Math.hypot(d.x - p.x, d.z - p.z));
            d.y = -1;
            d.wait = Math.random() * 1.8;
          }
        }
        o.position.set(d.x, indoors ? -5 : d.y, d.z);
        o.rotation.set(0, 0, 0);
        o.updateMatrix();
        drops.setMatrixAt(i, o.matrix);
      });
      drops.instanceMatrix.needsUpdate = true;
      leaves.forEach((l, i) => {
        l.y -= dt * (0.35 + (l.s % 1) * 0.3);
        l.x += dt * (0.25 + Math.sin(t * 1.3 + l.s) * 0.5);
        l.z += dt * Math.cos(t * 1.1 + l.s) * 0.4;
        if (l.y < 0) l.y = 8 + Math.random() * 6;
        l.x = wrap(l.x, p.x, 26);
        l.z = wrap(l.z, p.z, 26);
        o.position.set(l.x, indoors ? -5 : l.y, l.z);
        o.rotation.set(t * 1.7 + l.s, l.s, t * 1.1);
        o.updateMatrix();
        litter.setMatrixAt(i, o.matrix);
      });
      litter.instanceMatrix.needsUpdate = true;
      for (const m of mist) {
        m.position.x = wrap(m.position.x + dt * 0.35, p.x, 60);
        m.position.z = wrap(m.position.z + dt * 0.12, p.z, 60);
        const d = Math.hypot(m.position.x - p.x, m.position.z - p.z);
        m.material.opacity = indoors ? 0 : 0.17 * THREE.MathUtils.smoothstep(d, 4, 12) * (1 - THREE.MathUtils.smoothstep(d, 22, 30));
        m.material.color.copy(mistColour);
      }
    },
    dispose() {
      [spores, flies].forEach((x) => { x.geometry.dispose(); x.material.dispose(); });
      dropGeo.dispose(); dropMat.dispose(); drops.dispose(); leafGeo.dispose(); leafMat.dispose(); litter.dispose();
      mist.forEach((m) => m.material.dispose());
    },
  };
}
