// A campfire and a bedroll to sleep on. One of each at a time; the fire burns down to embers while you sleep.
import * as THREE from 'three';

const FLAMES = [[0, 0.32, 1.0, '#ff7a1c'], [0.07, 0.5, 0.8, '#ffa63a'], [-0.08, 0.62, 0.62, '#ffcc66'], [0.03, 0.82, 0.42, '#ffe2a0'], [-0.04, 0.4, 0.7, '#ff5a14']];

export function makeCamp({ scene, dot, light, environment }) {
  const fire = new THREE.Group(), roll = new THREE.Group();
  fire.visible = roll.visible = false;
  scene.add(fire, roll);

  // ---- the fire: crossed logs in a ring of stones, flames and sparks of additive glow
  const log = new THREE.MeshStandardMaterial({ color: '#2b1d12', roughness: 1, emissive: new THREE.Color('#ff4a0c'), emissiveIntensity: 0.4, envMap: environment, envMapIntensity: 0.1 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2, l = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.95, 6), log);
    l.position.set(Math.cos(a) * 0.17, 0.2, Math.sin(a) * 0.17);
    l.rotation.set(Math.sin(a) * 0.95, 0, -Math.cos(a) * 0.95);
    fire.add(l);
  }
  const stone = new THREE.MeshStandardMaterial({ color: '#4a4a46', roughness: 0.95, flatShading: true, envMap: environment, envMapIntensity: 0.15 });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2, s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.15 + (i % 3) * 0.03, 0), stone);
    s.position.set(Math.cos(a) * 0.62, 0.08, Math.sin(a) * 0.62);
    s.rotation.set(i, i * 2, i * 3);
    s.scale.y = 0.7;
    fire.add(s);
  }
  const flames = FLAMES.map(([x, y, s, c]) => {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: new THREE.Color(c).multiplyScalar(2.2), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
    m.userData = { x, y, s, ph: Math.random() * 6.28 };
    fire.add(m);
    return m;
  });
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: new THREE.Color('#ff7a2a').multiplyScalar(1.2), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
  glow.position.y = 0.5;
  fire.add(glow);
  const N = 36, sparkPos = new Float32Array(N * 3), sparkAge = new Float32Array(N).map(() => Math.random() * 3);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ map: dot, color: new THREE.Color('#ffb04a').multiplyScalar(3), size: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
  sparks.frustumCulled = false;
  fire.add(sparks);

  // ---- the bedroll: a mat, a blanket and a rolled pillow
  const mat = new THREE.MeshStandardMaterial({ color: '#3e4a3c', roughness: 1, envMap: environment, envMapIntensity: 0.1 });
  const blanket = new THREE.MeshStandardMaterial({ color: '#6a3a2c', roughness: 1, envMap: environment, envMapIntensity: 0.1 });
  const pillow = new THREE.MeshStandardMaterial({ color: '#b9b196', roughness: 1, envMap: environment, envMapIntensity: 0.1 });
  const m1 = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.06, 2.0), mat); m1.position.y = 0.04;
  const m2 = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.05, 1.25), blanket); m2.position.set(0, 0.095, 0.3);
  const m3 = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.6, 10), pillow); m3.rotation.z = Math.PI / 2; m3.position.set(0, 0.13, -0.78);
  const m4 = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.84, 10), mat); m4.rotation.z = Math.PI / 2; m4.position.set(0, 0.07, 1.04);
  roll.add(m1, m2, m3, m4);

  const state = { fire: null, roll: null, burn: 1, grow: 0 };
  const api = {
    state,
    get hasFire() { return Boolean(state.fire); },
    get hasRoll() { return Boolean(state.roll); },
    light(x, z) { fire.position.set(x, 0, z); fire.visible = true; state.fire = { x, z }; state.burn = 1; state.grow = 0; },
    lay(x, z, yaw) { roll.position.set(x, 0, z); roll.rotation.y = yaw; roll.visible = true; state.roll = { x, z, yaw }; },
    /** hours pass: down to embers */
    settle() { state.burn = 0.22; },
    snuff() { fire.visible = roll.visible = false; state.fire = state.roll = null; light.intensity = 0; },
    update(dt, t, camera) {
      if (!state.fire) return;
      state.grow = Math.min(1, state.grow + dt * 0.7);
      const k = state.grow * state.burn, flick = 0.82 + 0.18 * Math.sin(t * 13) * Math.sin(t * 5.1 + 1) + 0.08 * Math.sin(t * 29);
      light.position.set(state.fire.x, 0.9, state.fire.z);
      light.intensity = 46 * k * flick;
      log.emissiveIntensity = 0.15 + 0.55 * state.burn * (0.7 + 0.3 * flick);
      flames.forEach((f, i) => {
        const u = f.userData, w = 0.85 + 0.2 * Math.sin(t * (8 + i * 1.7) + u.ph);
        f.position.set(u.x + Math.sin(t * 3 + u.ph) * 0.05, u.y * (0.5 + 0.5 * k) * w, 0);
        f.scale.setScalar(u.s * (0.25 + 0.95 * k) * w * 0.9);
        f.material.opacity = Math.min(1, k * 1.4);
      });
      glow.scale.setScalar(1.6 + 1.2 * k * flick);
      glow.material.opacity = 0.1 + 0.2 * k;
      for (let i = 0; i < N; i++) {
        sparkAge[i] += dt * (0.5 + (i % 5) * 0.12);
        if (sparkAge[i] > 3) { sparkAge[i] = 0; sparkPos[i * 3] = (Math.random() - 0.5) * 0.3; sparkPos[i * 3 + 1] = 0.5; sparkPos[i * 3 + 2] = (Math.random() - 0.5) * 0.3; }
        sparkPos[i * 3] += Math.sin(t * 2 + i) * dt * 0.1; sparkPos[i * 3 + 1] += dt * (0.6 + (i % 4) * 0.25); sparkPos[i * 3 + 2] += Math.cos(t * 1.7 + i) * dt * 0.1;
      }
      sparkGeo.attributes.position.needsUpdate = true;
      sparks.material.opacity = Math.min(1, k * 1.5);
      sparks.visible = k > 0.35;
    },
    dispose() { fire.traverse((o) => { o.geometry?.dispose?.(); }); roll.traverse((o) => { o.geometry?.dispose?.(); }); scene.remove(fire, roll); },
  };
  return api;
}
