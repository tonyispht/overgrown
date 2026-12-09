// The sphere bot: a dormant ball until a security camera sees you or you touch it. Then it glows, sounds its alarm and rolls
// after you; if it reaches you, you are locked in the prison. Lose it (or stay out of sight) and it folds up and sleeps again.
// Model: "Sphere Bot" by 3DHaupt, CC BY-NC-SA 4.0 (non-commercial). https://sketchfab.com/3d-models/sphere-bot-6c3a32958c2d43cdbf12a7109616bdbe
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import model from '../assets/sphere-bot.glb';
import { U } from './shared.js';
import { EDGE, PITCH } from './lots.js';

const R = 0.665; // radius of the closed ball
const ROLL = '01_Sphere_bot_Roll', OPEN = '03_Sphere_bot_Open', SWEEP = '04_Sphere_bot_Attack', JUMP = '07_Sphere_bot_Jump';
// loop points and ground speeds measured from the clips, so the feet do not skate
const GAITS = {
  walk: { clip: '05_Sphere_bot_WalkCycle', up: 1.633, back: 3.3, fold: 8.6, speed: 0.5, turn: 1.1 },
  run: { clip: '02_Sphere_bot_Run_Cycle', up: 1.433, back: 5.6, fold: 6.95, speed: 2.06, turn: 2.6 },
};
const smooth = THREE.MathUtils.smoothstep;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// ---- finding a way round towers, cars and trees: A* on a one metre grid ----
const N = Math.floor(EDGE) * 2, LOW = -Math.floor(EDGE);
function makeMap(lots, cells) {
  const solid = new Uint8Array(N * N);
  const stamp = (x0, z0, x1, z1, test) => {
    for (let j = Math.max(0, Math.floor(z0 - LOW)); j <= Math.min(N - 1, Math.floor(z1 - LOW)); j++)
      for (let i = Math.max(0, Math.floor(x0 - LOW)); i <= Math.min(N - 1, Math.floor(x1 - LOW)); i++)
        if (!test || test(LOW + i + 0.5, LOW + j + 0.5)) solid[j * N + i] = 1;
  };
  for (const l of lots) if (!l.park) stamp(l.x - l.w / 2 - 1.6, l.z - l.d / 2 - 1.6, l.x + l.w / 2 + 1.6, l.z + l.d / 2 + 1.6);
  for (const list of cells.values()) for (const c of list) {
    const r = c.r + 0.8;
    stamp(c.x - r, c.z - r, c.x + r, c.z + r, (x, z) => Math.hypot(x - c.x, z - c.z) < r);
  }
  const index = (x, z) => {
    const i = Math.floor(x - LOW), j = Math.floor(z - LOW);
    return i < 1 || j < 1 || i >= N - 1 || j >= N - 1 ? -1 : j * N + i;
  };
  const free = (x, z) => { const k = index(x, z); return k >= 0 && !solid[k]; };
  const clear = (a, b) => {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) * 3);
    for (let s = 1; s <= n; s++) if (!free(a.x + (b.x - a.x) * s / n, a.z + (b.z - a.z) * s / n)) return false;
    return true;
  };
  const centre = (k) => ({ x: LOW + (k % N) + 0.5, z: LOW + Math.floor(k / N) + 0.5 });

  function path(from, to) {
    const start = index(from.x, from.z), goal = index(to.x, to.z);
    if (start < 0 || goal < 0 || solid[goal]) return null;
    const cost = new Float32Array(N * N).fill(1e9), came = new Int32Array(N * N).fill(-1), heap = [];
    const gx = goal % N, gz = Math.floor(goal / N);
    const push = (k, f) => {
      let i = heap.push([f, k]) - 1;
      while (i > 0) { const up = (i - 1) >> 1; if (heap[up][0] <= f) break; heap[i] = heap[up]; heap[up] = [f, k]; i = up; }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        let i = 0;
        for (;;) {
          let c = i * 2 + 1;
          if (c >= heap.length) break;
          if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
          if (heap[c][0] >= last[0]) break;
          heap[i] = heap[c]; i = c;
        }
        heap[i] = last;
      }
      return top[1];
    };
    cost[start] = 0;
    push(start, 0);
    for (let tries = 0; heap.length && tries < 20000; tries++) {
      const k = pop();
      if (k === goal) {
        const cellPath = [];
        for (let c = goal; c !== start; c = came[c]) cellPath.push(centre(c));
        cellPath.reverse();
        // cut the corners the grid put in
        const out = [{ x: from.x, z: from.z }];
        for (let i = 0; i < cellPath.length; i++) {
          if (i + 1 < cellPath.length && clear(out[out.length - 1], cellPath[i + 1])) continue;
          out.push(cellPath[i]);
        }
        return out.length > 1 ? out : null;
      }
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const i = (k % N) + dx, j = Math.floor(k / N) + dz;
        if (i < 0 || j < 0 || i >= N || j >= N) continue;
        const n = j * N + i;
        if (solid[n] || (dx && dz && (solid[k + dx] || solid[k + dz * N]))) continue;
        const c = cost[k] + (dx && dz ? 1.414 : 1);
        if (c < cost[n]) { cost[n] = c; came[n] = k; push(n, c + Math.hypot(i - gx, j - gz)); }
      }
    }
    return null;
  }
  return { free, path };
}

const lengthOf = (p) => p.reduce((s, q, i) => (i ? s + Math.hypot(q.x - p[i - 1].x, q.z - p[i - 1].z) : 0), 0);
const trim = (p, most) => {
  const out = [p[0]];
  for (let i = 1, left = most; i < p.length && left > 0.01; i++) {
    const a = p[i - 1], b = p[i], d = Math.hypot(b.x - a.x, b.z - a.z), k = Math.min(1, left / (d || 1));
    out.push({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k });
    left -= d;
  }
  return out;
};

/** Reflections for the metal shell: a dim sky, a bright hazy horizon, dark ground and two street lamps. */
export function surroundings(renderer) {
  const scene = new THREE.Scene();
  const shell = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 d; void main(){
      vec3 c = mix(vec3(0.06,0.08,0.045), vec3(0.55,0.7,0.65), smoothstep(-0.2, 0.08, d.y));
      c = mix(c, vec3(0.22,0.34,0.45), smoothstep(0.15, 0.8, d.y));
      c += vec3(6.0,3.4,1.4) * pow(max(dot(d, normalize(vec3(0.8,0.5,0.3))), 0.0), 90.0);
      c += vec3(2.5,1.6,0.8) * pow(max(dot(d, normalize(vec3(-0.7,0.35,-0.6))), 0.0), 60.0);
      gl_FragColor = vec4(c, 1.0); }`,
  }));
  scene.add(shell);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const map = pmrem.fromScene(scene, 0.02).texture;
  pmrem.dispose();
  shell.geometry.dispose();
  shell.material.dispose();
  return map;
}

export function makeRobot(scene, renderer, dot, { sound, stamp, ripple, caught }) {
  const group = new THREE.Group();   // where it stands and which way it faces (+Z is forward)
  const spin = new THREE.Group();    // turns about the middle of the ball when rolling
  const body = new THREE.Group();
  spin.position.y = R;
  body.position.y = -R;
  spin.add(body);
  group.add(spin);
  group.rotation.order = 'YXZ';

  const light = new THREE.PointLight('#ff3b24', 0, 8, 1.4);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: new THREE.Color(1.6, 0.12, 0.05), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
  glow.scale.setScalar(0.55);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: dot, color: '#000000', transparent: true, depthWrite: false, opacity: 0.7 }));
  shadow.layers.set(1);
  shadow.renderOrder = 2;
  scene.add(group, light, glow, shadow);

  let mixer = null, eyeMesh = null;
  const materials = [], slots = {};
  let current = null, previous = null, fade = 1, fadeTime = 0.3;

  const loader = new GLTFLoader();
  // decode the pictures straight from the bytes: no blob addresses for a strict page to refuse
  loader.pluginCallbacks.unshift((parser) => ({
    name: 'inline_images',
    loadTexture: async (i) => {
      const t = parser.json.textures[i];
      const image = parser.json.images[t.extensions?.EXT_texture_webp?.source ?? t.source];
      const bytes = await parser.getDependency('bufferView', image.bufferView);
      const texture = new THREE.Texture(await createImageBitmap(new Blob([bytes], { type: image.mimeType })));
      texture.flipY = false;
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.needsUpdate = true;
      return texture;
    },
  }));
  loader.parseAsync(model.slice().buffer, '').then((gltf) => {
    const env = surroundings(renderer);
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false;
      const m = o.material;
      if (m.name === 'Material_002') eyeMesh = o;
      if (!materials.includes(m)) { m.envMap = env; materials.push(m); }
    });
    body.add(gltf.scene);
    mixer = new THREE.AnimationMixer(gltf.scene);
    for (const clip of gltf.animations) {
      // two of each, so a clip can cross-fade into another part of itself
      slots[clip.name] = [clip, clip.clone()].map((c) => {
        const a = mixer.clipAction(c);
        a.play();
        a.weight = 0;
        return a;
      });
    }
    cut(ROLL, 0, 0);
  }).catch((e) => console.error('the robot failed to load', e));

  function cut(name, time, over = 0.3) {
    const pair = slots[name];
    const action = current?.action === pair[0] ? pair[1] : pair[0];
    if (previous && previous.action !== action) previous.action.weight = 0;
    previous = current;
    current = { action, time };
    fadeTime = over;
    fade = previous && over > 0 ? 0 : 1;
    if (fade === 1 && previous) { previous.action.weight = 0; previous = null; }
  }

  // ---- state ----
  const pos = new THREE.Vector3();
  let yaw = 0, angle = 0, map = null, player = null, life = null, dt = 0, t = 0;
  let eye = 0, eyeWanted = 0, moving = 0, mood = '', stepped = 0;
  const visited = new Map();
  const rng = Math.random;

  function* wait(seconds) { for (let s = 0; s < seconds; s += dt) yield; }
  function* turn(to, rate = 3) {
    while (Math.abs(wrap(to - yaw)) > 0.03) { yaw += THREE.MathUtils.clamp(wrap(to - yaw), -rate * dt, rate * dt); yield; }
  }
  function* clip(name, from, to, each) {
    cut(name, from);
    for (let s = from; s < to; s += dt) { current.time = s; each?.(s); yield; }
  }
  const inTheWay = (dx, dz) => {
    const px = player.x - pos.x, pz = player.z - pos.z, d = Math.hypot(px, pz);
    return player.y < 2 && d < 2.2 && (px * dx + pz * dz) / (d || 1) > 0.35;
  };
  /** Steers along the path. Returns false once it has arrived or someone is standing in front. */
  function follow(way, speed, rate, through = false) {
    while (way.i < way.path.length && Math.hypot(way.path[way.i].x - pos.x, way.path[way.i].z - pos.z) < 0.4) way.i++;
    const goal = way.path[way.i];
    if (!goal) return false;
    const off = wrap(Math.atan2(goal.x - pos.x, goal.z - pos.z) - yaw);
    yaw += THREE.MathUtils.clamp(off, -rate * dt, rate * dt);
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    if (!through && inTheWay(dx, dz)) return false;
    const k = speed * Math.max(0, Math.cos(off)) ** 3 * dt;
    // turning wide must not carry it through a wall
    if (!map.free(pos.x + dx * k, pos.z + dz * k) && map.free(pos.x, pos.z)) { yaw += THREE.MathUtils.clamp(off, -rate * dt, rate * dt); return true; }
    pos.x += dx * k;
    pos.z += dz * k;
    moving = dt ? k / dt : 0;
    return true;
  }

  function* roll(path) {
    const total = lengthOf(path);
    const turns = Math.max(1, Math.round(total / (2 * Math.PI * R))); // so it always stops the right way up
    const way = { path, i: 1 };
    yield* turn(Math.atan2(path[1].x - pos.x, path[1].z - pos.z));
    cut(ROLL, 0);
    mood = 'roll';
    let speed = 0, gone = 0, stuck = 0;
    for (;;) {
      const left = Math.max(0, total - gone);
      speed = Math.min(speed + 1.6 * dt, 3.4, Math.sqrt(3 * left) + 0.25);
      const x = pos.x, z = pos.z;
      const on = follow(way, speed, 5);
      const moved = Math.hypot(pos.x - x, pos.z - z);
      gone += moved;
      angle += moved * (turns * 2 * Math.PI) / total;
      stuck = moved < dt * 0.1 ? stuck + dt : 0;
      if (!on || stuck > 2) break;
      yield;
    }
    // rock back upright
    const rest = Math.round(angle / (2 * Math.PI)) * 2 * Math.PI, from = angle - rest;
    for (let s = 0; s < 1.4; s += dt) { angle = rest + from * Math.cos(s * 6) * Math.exp(-s * 3.5) * (1 - s / 1.4); yield; }
    angle = 0;
    mood = '';
  }

  function* stride(name, path) {
    const g = GAITS[name], way = { path, i: 1 };
    yield* turn(Math.atan2(path[1].x - pos.x, path[1].z - pos.z));
    sound('servo', pos);
    mood = name;
    cut(g.clip, 0);
    let s = 0, on = true, stuck = 0, looped = false;
    while (on) {
      s += dt;
      if (s >= g.back) { s = g.up + (s - g.back); cut(g.clip, s, 0.25); looped = true; }
      current.time = s;
      const x = pos.x, z = pos.z;
      const ramp = looped ? 1 : smooth(s, g.up - 0.45, g.up);
      if (ramp > 0) on = follow(way, g.speed * ramp, g.turn);
      stuck = ramp === 1 && Math.hypot(pos.x - x, pos.z - z) < dt * 0.05 ? stuck + dt : 0;
      if (stuck > 3) on = false;
      yield;
    }
    sound('servo', pos);
    mood = '';
    const end = current.action.getClip().duration;
    yield* clip(g.clip, g.fold, end);
  }

  function* search(long) {
    sound('servo', pos);
    mood = 'search';
    if (long) yield* clip(OPEN, 0, 19.9);
    else { yield* clip(OPEN, 0, 8 + rng() * 3); yield* clip(OPEN, 16, 19.9); }
    sound('servo', pos);
    mood = '';
  }
  function* sweep() {
    sound('servo', pos);
    mood = 'search';
    yield* clip(SWEEP, 0, 8.3);
    mood = '';
  }
  function* jump() {
    mood = 'jump';
    let air = false;
    yield* clip(JUMP, 0, 7, () => {
      const high = body.userData.high > 1.8;
      if (air && body.userData.high < 1) { sound('thud', pos); ripple(pos.x, pos.z); }
      if (high) air = true; else if (body.userData.high < 1) air = false;
    });
    mood = '';
  }

  /** Somewhere new to poke about: mostly streets, preferring places not seen yet and not too far from you. */
  function choose() {
    let best = null, score = -1e9;
    for (let n = 0; n < 24; n++) {
      const a = rng() * Math.PI * 2, d = 7 + rng() * 26;
      const p = { x: pos.x + Math.sin(a) * d, z: pos.z + Math.cos(a) * d };
      if (!map.free(p.x, p.z)) continue;
      // standing right beside you, it heads somewhere else rather than trying to walk through you
      const nx = player.x - pos.x, nz = player.z - pos.z;
      if (Math.hypot(nx, nz) < 4 && (p.x - pos.x) * nx + (p.z - pos.z) * nz > 0) continue;
      const street = Math.min(...[-1.5, -0.5, 0.5, 1.5].flatMap((k) => [Math.abs(p.x - k * PITCH), Math.abs(p.z - k * PITCH)])) < 8;
      const apart = Math.hypot(p.x - player.x, p.z - player.z);
      const s = rng() * 2 + (street ? 1.5 : 0) - (visited.get(`${Math.round(p.x / 12)}:${Math.round(p.z / 12)}`) || 0) - Math.max(0, apart - 35) * 0.06;
      if (s > score) { best = p; score = s; }
    }
    return best;
  }

  // ---- guard duty: dormant -> alarm -> chase -> search -> dormant
  const TOUCH = 1.35, CATCH = 1.15, CHASE = 4.4, ALARM = 2.8, HUNT = 15;
  let watched = false, armed = false, rest = 0;

  /** the nearest open ground to a spot (the player may be inside a building or beside a car) */
  function snap(x, z) {
    if (map.free(x, z)) return { x, z };
    let best = null, bd = 1e9;
    for (let r = 1; r <= 9 && !best; r++) for (let a = 0; a < 16; a++) {
      const px = x + Math.cos(a * 0.3927) * r, pz = z + Math.sin(a * 0.3927) * r;
      if (!map.free(px, pz)) continue;
      const d = Math.hypot(px - pos.x, pz - pos.z);
      if (d < bd) { bd = d; best = { x: px, z: pz }; }
    }
    return best;
  }

  function* dormant() {
    eyeWanted = 0; mood = ''; angle = 0;
    cut(ROLL, 0, 0.3);
    for (;;) {
      if (armed) rest = Math.max(0, rest - dt);
      const touching = Math.hypot(player.x - pos.x, player.z - pos.z) < TOUCH && Math.abs(player.y - pos.y) < 1.6;
      if (armed && rest <= 0 && (watched || touching)) return;
      yield;
    }
  }
  /** the eye lights up and the alarm sounds, while it is still a ball: time to run */
  function* wake() {
    eyeWanted = 1;
    mood = 'alert';
    sound('alarm', pos);
    for (let s = 0; s < ALARM; s += dt) { angle = Math.sin(s * 38) * 0.035 * Math.min(1, s * 3); yield; }
    angle = 0;
    mood = '';
  }
  function* chase() {
    let hunt = HUNT, replan = 0, way = null, speed = 0, stuck = 0;
    mood = 'roll';
    cut(ROLL, 0);
    for (;;) {
      hunt -= dt;
      if (watched) hunt = Math.max(hunt, 8);
      const d = Math.hypot(player.x - pos.x, player.z - pos.z);
      if (d < CATCH && Math.abs(player.y - pos.y) < 2.2) return 'caught';
      if (hunt <= 0 || d > 75) return 'lost';
      replan -= dt;
      if (replan <= 0) {
        replan = 0.5;
        const goal = snap(player.x, player.z), path = goal && map.path(pos, goal);
        way = path && path.length > 1 ? { path, i: 1 } : null;
      }
      speed = Math.min(speed + 2.4 * dt, CHASE);
      const x = pos.x, z = pos.z;
      if (way) follow(way, speed, 6, true);
      else if (d < 5) { // inside a doorway or in the grass beside the road: go straight at it
        const off = wrap(Math.atan2(player.x - pos.x, player.z - pos.z) - yaw);
        yaw += THREE.MathUtils.clamp(off, -6 * dt, 6 * dt);
        const k = speed * 0.8 * dt, nx = pos.x + Math.sin(yaw) * k, nz = pos.z + Math.cos(yaw) * k;
        if (map.free(nx, nz)) { pos.x = nx; pos.z = nz; moving = k / dt; }
      }
      const moved = Math.hypot(pos.x - x, pos.z - z);
      angle += moved / R;
      stuck = moved < dt * 0.15 ? stuck + dt : 0;
      if (stuck > 1.2) hunt -= dt * 2; // boxed in: it gives up sooner
      yield;
    }
  }
  /** rocks back upright, so it always stops with the same side up */
  function* settle() {
    const rest0 = Math.round(angle / (2 * Math.PI)) * 2 * Math.PI, from = angle - rest0;
    for (let s = 0; s < 1.2; s += dt) { angle = rest0 + from * Math.cos(s * 6) * Math.exp(-s * 3.5) * (1 - s / 1.2); yield; }
    angle = 0;
    mood = '';
  }
  function* live() {
    for (;;) {
      yield* dormant();
      yield* wake();
      const result = yield* chase();
      if (result === 'caught') {
        sound('thud', pos);
        caught?.();
        rest = 20;
        mood = '';
        continue;
      }
      yield* settle();
      yield* search(false); // it opens up and scans, then folds away again
      rest = 5;
    }
  }

  const eyeAt = new THREE.Vector3(), vertex = new THREE.Vector3();
  let sinceTick = 0, sinceBeep = 2;

  return {
    pos,
    light,
    get ready() { return Boolean(mixer); },
    get doing() { return mood; },
    /** main loop: is a security camera looking at you, and may the bot react at all (not during the story) */
    watch(seen, live = true) { watched = seen; armed = live; },
    get dormant() { return !life || eye < 0.05; },
    reset(world) {
      map = makeMap(world.lots, world.cells);
      let start = { x: PITCH / 2 + 1.5, z: 3 };
      for (let r = 0; r < 20 && !map.free(start.x, start.z); r++) start = { x: PITCH / 2 + (r % 2 ? 1 : -1) * r * 0.5, z: 3 - r * 0.3 };
      pos.set(start.x, 0, start.z);
      yaw = 0.25; angle = 0; eye = eyeWanted = 0; mood = '';
      visited.clear();
      life = null;
      rest = 25; // a long grace after the city appears
      if (mixer) cut(ROLL, 0, 0);
    },
    /** for tests: run one behaviour now */
    force(what, arg) {
      eyeWanted = 1;
      const first = what === 'walk' || what === 'run' ? stride(what, map.path(pos, arg)) : what === 'roll' ? roll(map.path(pos, arg)) : what === 'search' ? search(true) : what === 'sweep' ? sweep() : jump();
      life = (function* () { yield* first; for (;;) yield; })();
    },
    update(step, who, camera, brightness) {
      if (!mixer || !map) return;
      dt = step;
      t += step;
      player = who;
      moving = 0;
      if (!life) life = live();
      if (dt > 0) life.next();

      group.position.copy(pos);
      group.rotation.y = yaw;
      spin.rotation.x = angle;
      fade = Math.min(1, fade + dt / (fadeTime || 1));
      current.action.time = Math.min(current.time, current.action.getClip().duration - 1e-3);
      current.action.weight = previous ? fade : 1;
      if (previous) {
        previous.action.weight = 1 - fade;
        if (fade === 1) { previous.action.weight = 0; previous = null; }
      }
      mixer.update(0);

      const apart = camera.position.distanceTo(pos);
      group.visible = shadow.visible = apart < 80;
      group.updateMatrixWorld(true);
      eyeAt.set(0, 0, 0);
      for (let i = 0; i < 4; i++) {
        const count = eyeMesh.geometry.attributes.position.count;
        eyeAt.add(eyeMesh.getVertexPosition(Math.floor((i * count) / 4), vertex).applyMatrix4(eyeMesh.matrixWorld));
      }
      eyeAt.multiplyScalar(0.25);
      body.userData.high = eyeAt.y;

      eye = THREE.MathUtils.damp(eye, eyeWanted, 3, dt);
      const open = mood === 'search' || mood === 'alert' ? 1 : mood && mood !== 'roll' ? 0.7 : 0.3;
      const pulse = mood === 'search' ? 0.8 + 0.35 * Math.sin(t * 5) : mood === 'alert' ? 0.75 + 0.5 * Math.sin(t * 16) : mood === 'roll' ? 1.15 : 1;
      for (const m of materials) {
        m.envMapIntensity = brightness;
        if (m.name === 'Material_002') m.emissiveIntensity = 0.1 + eye * 5 * pulse;
      }
      glow.position.copy(eyeAt);
      glow.material.opacity = eye * open * pulse * 0.8 * (group.visible ? 1 : 0);
      light.position.set(eyeAt.x + Math.sin(yaw) * 0.5, eyeAt.y + 0.25, eyeAt.z + Math.cos(yaw) * 0.5);
      light.intensity = eye * open * pulse * 5;
      const lift = Math.max(0, eyeAt.y - 1.5);
      shadow.position.set(pos.x, 0.025, pos.z);
      shadow.scale.setScalar((mood && mood !== 'roll' ? 1.6 : 0.9) / (1 + lift * 0.15));
      shadow.material.opacity = 0.7 / (1 + lift * 0.4);

      // it presses the grass down where it goes, and wider where it spreads its legs
      if (moving > 0.2) stamp(pos, Math.sin(yaw) * moving, Math.cos(yaw) * moving, mood === 'roll' ? 0.85 : 1.5);
      else if (mood === 'search') stamp(pos, 0, 0, 1.6);

      sinceTick += dt;
      if (moving > 0.2) {
        stepped += moving * dt;
        if (mood === 'roll') { if (sinceTick > 0.22) { sinceTick = 0; sound('rumble', pos); } }
        else if (stepped > (mood === 'run' ? 0.5 : 0.16)) { stepped = 0; sound('tick', pos); }
        if (stepped > 1.2) { stepped = 0; ripple(pos.x, pos.z); }
      }
      if (mood === 'search' && (sinceBeep -= dt) < 0) { sinceBeep = 1.6 + rng() * 3; sound('beep', pos); }
    },
  };
}
