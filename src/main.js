import * as THREE from 'three';
import { U, installFog, fogUniforms, leafAtlas, softDot, SUN, NOISE_GLSL } from './shared.js';
import { makeLots, PITCH, EDGE } from './lots.js';
import { Jobs, Towers } from './towers.js';
import { leafMaterial } from './materials.js';
import { makeMask, makeGround, makeMirror } from './ground.js';
import { makeTrail, makeGrass, makeScatter } from './greens.js';
import { makeLamps, makeSkyline } from './lights.js';
import { makeBirds, makeAir } from './life.js';
import { makeAudio } from './audio.js';
import { makeRobot, surroundings } from './robot.js';
import { makeWrecks } from './wrecks.js';
import { makeProps } from './props.js';
import { makeSignKit } from './forest.js';
import { makeWilds } from './wilds.js';
import { makeSwampMap } from './swamp.js';
import { FOREST_HALF, roadX, setForestSeed, swampAt } from './forestmap.js';
import { makePost } from './post.js';
import { GLOWS } from './ultra.js';
import { Player, EYE } from '../vendor/building-generator/city/player.js';
import { Climber } from './climb.js';
import { Cameras, gleamCameras } from './cameras.js';
import { Feeds } from './feeds.js';
import { makePrison } from './prison.js';
import { HQ } from './hq.js';
import { makeHQUI } from './hqui.js';
import { makeCamp } from './camp.js';
import { Solids } from './solids.js';

installFog();
const $ = (id) => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage is blocked */ } },
};

const canvas = $('view');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
} catch (e) {
  $('begin').textContent = 'This browser cannot draw 3D (WebGL 2)';
  throw e;
}
const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#223333', 0, 60);
const camera = new THREE.PerspectiveCamera(70, 1, 0.08, 1500);
camera.rotation.order = 'YXZ';
camera.layers.enable(1);

const hemi = new THREE.HemisphereLight('#ffffff', '#222211', 1);
const sun = new THREE.DirectionalLight('#ffffff', 1);
sun.position.copy(SUN);
const torch = new THREE.PointLight('#ffd9ad', 0, 16, 1.2);
const lampLights = Array.from({ length: 8 }, () => new THREE.PointLight('#ffab52', 0, 19, 1.35));
const fireLight = new THREE.PointLight('#ff8a3a', 0, 22, 1.5); // made now so the shader never has to be rebuilt
scene.add(hemi, sun, torch, fireLight, ...lampLights);

// ---- sky ----
const skyUniforms = fogUniforms({ top: { value: new THREE.Color() }, uTime: U.time });
const sky = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 18), new THREE.ShaderMaterial({
  fog: true, side: THREE.BackSide, depthWrite: false, uniforms: skyUniforms,
  vertexShader: `varying vec3 d;
    #include <fog_pars_vertex>
    void main(){ d = position; vec4 mvPosition = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
    }`,
  fragmentShader: `uniform vec3 top; uniform float uTime; varying vec3 d;
    #include <fog_pars_fragment>
    ${NOISE_GLSL}
    void main(){
      vec3 n = normalize(d);
      vec2 p = n.xz / (abs(n.y) + 0.22) * 1.7 + vec2(uTime * 0.008, uTime * 0.003);
      float cloud = noise2(p) * 0.55 + noise2(p * 2.3) * 0.28 + noise2(p * 5.1) * 0.17;
      vec3 c = mix(fogTint(n), top * (0.55 + cloud * 1.15), smoothstep(0.02, 0.55, n.y));
      float s = max(dot(n, vec3(${SUN.x.toFixed(4)}, ${SUN.y.toFixed(4)}, ${SUN.z.toFixed(4)})), 0.0);
      c += fogColor * vec3(1.5, 1.15, 0.65) * pow(s, 22.0) * (0.5 + cloud);
      gl_FragColor = vec4(c, 1.0);
    }`,
}));
sky.renderOrder = -1;
sky.frustumCulled = false;
scene.add(sky);

// ---- moods ----
const C = (r, g, b) => new THREE.Color(r, g, b);
const MOODS = [
  { name: 'Gloaming', haze: 0.085, rays: 0.34, gleam: 0.8, fog: C(0.105, 0.165, 0.15), top: C(0.05, 0.09, 0.12), sunColor: C(0.95, 0.75, 0.55), sun: 1.1, hemiSky: C(0.5, 0.7, 0.68), hemiGround: C(0.09, 0.11, 0.06), hemi: 1.5, ambient: C(0.25, 0.34, 0.3), see: 52, exposure: 1.12, night: 0.55, shaft: 0.15, lamps: 34, lift: [0.0, 0.012, 0.018] },
  { name: 'Pale morning', haze: 0.035, rays: 0.28, gleam: 1.25, fog: C(0.4, 0.43, 0.32), top: C(0.2, 0.28, 0.3), sunColor: C(1.0, 0.84, 0.55), sun: 2.4, hemiSky: C(0.75, 0.82, 0.72), hemiGround: C(0.16, 0.17, 0.09), hemi: 1.9, ambient: C(0.55, 0.62, 0.45), see: 62, exposure: 0.86, night: 0.1, shaft: 0.05, lamps: 14, lift: [0.008, 0.01, 0.004] },
  { name: 'Deep night', haze: 0.15, rays: 0.18, gleam: 0.5, fog: C(0.022, 0.044, 0.056), top: C(0.004, 0.009, 0.022), sunColor: C(0.4, 0.55, 1.0), sun: 0.5, hemiSky: C(0.3, 0.45, 0.7), hemiGround: C(0.03, 0.04, 0.03), hemi: 0.8, ambient: C(0.07, 0.12, 0.15), see: 50, exposure: 1.25, night: 1, shaft: 0.22, lamps: 38, lift: [0.0, 0.006, 0.016] },
];
// starts in deep night so the lights coming on show to best effect; the time-of-day button still cycles and is remembered
const savedMood = store.get('afterlight-mood-v2');
let mood = savedMood === null || savedMood === undefined || savedMood === '' ? 2 : Math.min(2, Number(savedMood) || 0);

// ---- shared scenery that survives a new city ----
const atlas = leafAtlas(), dot = softDot(), leaves = leafMaterial(atlas);
const jobs = new Jobs(), post = makePost(renderer), mirror = makeMirror(), audio = makeAudio(), trail = makeTrail();
const skyEnv = surroundings(renderer);
const wrecks = makeWrecks(skyEnv);
const prison = makePrison(skyEnv); // where the sphere bot takes you; its fourth camera feed shows in the command centre
const feeds = new Feeds(prison); // live camera pictures for the command centre's monitors
let modal = false; // the pin pad or a note is up
const hqui = makeHQUI({ hq: () => world && world.hq, bed: () => sleep(), camp: () => campAct(), setModal: (v) => { modal = v; if (v) { keys.clear(); stick = null; look = null; $('pad').style.display = 'none'; } } });
const camp = makeCamp({ scene, dot, light: fireLight, environment: null });
let ripples = 0;
const robot = makeRobot(scene, renderer, dot, {
  sound: (kind, at) => phase === 'play' && audio.robot(kind, camera.position.distanceTo(at)),
  stamp: (at, vx, vz, radius) => trail.press(at, vx, vz, radius),
  ripple: (x, z) => { if (world.mask.puddle(x, z) > 0.42) world.ground.uniforms.ripples.value[ripples++ % 12].set(x, z, clock); },
  caught: () => imprison(),
});

function applyMood() {
  const m = MOODS[mood];
  scene.fog.color.copy(m.fog);
  scene.fog.far = m.see;
  skyUniforms.top.value.copy(m.top);
  sun.color.copy(m.sunColor);
  sun.intensity = m.sun;
  hemi.color.copy(m.hemiSky);
  hemi.groundColor.copy(m.hemiGround);
  hemi.intensity = m.hemi;
  U.sky.value.copy(m.fog).lerp(m.top, 0.25);
  U.night.value = m.night;
  wrecks.gleam(m.gleam);
  world?.props?.gleam(m.gleam);
  world?.signs?.gleam(m.gleam);
  gleamCameras(m.gleam);
  post.ultra.haze.value = m.haze;
  post.ultra.sun.colour.copy(m.sunColor);
  post.ultra.sun.strength = m.rays;
  post.final.exposure.value = m.exposure;
  post.final.lift.value.set(...m.lift);
  if (world) {
    world.ground.uniforms.ambient.value.copy(m.ambient);
    world.grass.uniforms.ambient.value.copy(m.ambient);
    world.lamps.shaft.material.uniforms.strength.value = m.shaft;
  }
}

// ---- the world ----
const player = new Player(PITCH / 2, 14);
const climber = new Climber(null);
let yaw = 0, pitch = 0.12;
let world = null;
const found = new Set();

function build(seed) {
  if (world) {
    jobs.clear();
    scene.remove(world.root);
    world.hq?.dispose();
    for (const k of ['towers', 'cameras', 'grass', 'scatter', 'lamps', 'props', 'signs', 'wilds', 'skyline', 'birds', 'air']) world[k].dispose();
    world.mask.texture.dispose();
    world.ground.mesh.geometry.dispose();
    world.ground.mesh.material.dispose();
  }
  const root = new THREE.Group();
  scene.add(root);
  setForestSeed(seed);
  const lots = makeLots(seed);
  const mask = makeMask(seed, lots);
  const lamps = makeLamps(root, seed, dot);
  const props = makeProps(root, seed, lamps.lamps, skyEnv, dot);
  const swamp = makeSwampMap();
  const ground = makeGround(mask, swamp.uniforms);
  root.add(ground.mesh);
  const scatter = makeScatter(root, mask, seed, lots, leaves, wrecks);
  const grass = makeGrass(root, mask, seed);
  const skyline = makeSkyline(root, seed);
  const birds = makeBirds(root, seed);
  const air = makeAir(root, dot, (d) => audio.drip(d), ground.uniforms.ripples.value);
  const towers = new Towers(root, lots, jobs, leaves);
  const cameras = new Cameras(root, lots.filter((l) => l.cam).map((l) => l.cam), skyEnv);
  const solids = new Solids();
  const hqLot = lots.find((l) => l.hq);
  const hq = hqLot ? new HQ({ root, lot: hqLot, feeds, solids, lamps: lamps.lamps, environment: skyEnv, seed }) : null;
  const hqEntry = hqLot ? towers.entries.find((e) => e.lot === hqLot) : null;
  // upright things you bump into, filed by 8 m cell
  const cells = new Map();
  for (const c of [...scatter.colliders, ...lamps.colliders, ...props.colliders]) {
    const key = `${Math.floor(c.x / 8)}:${Math.floor(c.z / 8)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(c);
  }
  const signs = makeSignKit(skyEnv);
  const wilds = makeWilds({ root, seed, leaves, wrecks, grass, signs, cells });
  world = { seed, root, lots, mask, lamps, props, signs, wilds, swamp, ground, scatter, grass, skyline, birds, air, towers, cameras, solids, hq, hqEntry, cells, ready: false };
  robot.reset(world);
  climber.grid = towers.ivy;
  climber.reset();
  player.feet.set(PITCH / 2, 0, 14);
  player.vy = 0;
  yaw = 0; pitch = 0.12;
  found.clear();
  applyMood();
  applyQuality();
  $('seed').value = seed;
  const w = world;
  return towers.load((k) => onProgress(k)).then(() => { w.ready = true; });
}

function bump(p) {
  const i = Math.floor(p.x / 8), j = Math.floor(p.z / 8);
  for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const c of world.cells.get(`${a}:${b}`) || []) {
    if (p.y > (c.h ?? 4)) continue;
    const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), min = c.r + 0.28;
    if (d < min && d > 1e-4) { p.x += (dx / d) * (min - d); p.z += (dz / d) * (min - d); }
  }
  const rx = p.x - robot.pos.x, rz = p.z - robot.pos.z, rd = Math.hypot(rx, rz);
  if (p.y < 1.4 && rd < 0.95 && rd > 1e-4) { p.x += (rx / rd) * (0.95 - rd); p.z += (rz / rd) * (0.95 - rd); }
  // the district's walls, except where the road leaves it: south along the road you can walk out into the forest
  if (p.z > EDGE) {
    const cx = roadX(p.z);
    if (Math.abs(p.x - cx) > FOREST_HALF || p.x < -EDGE || p.x > EDGE + FOREST_HALF) p.z = Math.min(p.z, EDGE);
    else p.x = THREE.MathUtils.clamp(p.x, cx - FOREST_HALF, cx + FOREST_HALF);
  } else {
    p.x = THREE.MathUtils.clamp(p.x, -EDGE, EDGE);
    p.z = Math.max(p.z, -EDGE);
  }
}

// ---- graphics quality ----
const QUALITY = [
  { name: 'Low', ratio: 0.85, samples: 0, bloom: false, mirror: 0, grass: 0.4, range: 26, leaves: 0.65, lights: 3 },
  { name: 'Medium', ratio: 1.1, samples: 4, bloom: true, mirror: 0.36, grass: 0.65, range: 34, leaves: 0.85, lights: 4 },
  { name: 'High', ratio: 1.5, samples: 4, bloom: true, mirror: 0.5, grass: 1, range: 44, leaves: 1, lights: 5 },
  { name: 'Ultra', ratio: 2, samples: 4, bloom: true, mirror: 0.85, grass: 1.8, range: 52, leaves: 1, lights: 8, ultra: true },
];
let chosen = store.get('afterlight-quality');
let quality = chosen === null ? 2 : Number(chosen) || 0;

function applyQuality() {
  const q = QUALITY[quality];
  const ratio = Math.min(devicePixelRatio, q.ratio);
  renderer.setPixelRatio(ratio);
  renderer.setSize(innerWidth, innerHeight, false);
  const w = Math.floor(innerWidth * ratio), h = Math.floor(innerHeight * ratio);
  post.resize(w, h, q.samples, q.bloom, Boolean(q.ultra));
  U.ultra.value = q.ultra ? 1 : 0;
  post.final.strength.value = q.bloom ? 0.55 : 0;
  mirror.target.setSize(Math.max(4, Math.floor(w * (q.mirror || 0.1))), Math.max(4, Math.floor(h * (q.mirror || 0.1))));
  camera.aspect = innerWidth / innerHeight;
  camera.fov = innerWidth < innerHeight ? 82 : 66;
  camera.updateProjectionMatrix();
  lampLights.forEach((l, i) => { l.visible = i < q.lights; });
  if (world) {
    world.ground.uniforms.useMirror.value = q.mirror ? 1 : 0;
    world.air.scale.value = h * 0.9;
    world.scatter.update(q.leaves);
    world.wilds.density(q.leaves);
  }
  $('quality').textContent = `Graphics: ${q.name}`;
}
addEventListener('resize', applyQuality);
$('quality').onclick = () => {
  quality = (quality + 1) % QUALITY.length;
  chosen = String(quality);
  store.set('afterlight-quality', chosen);
  applyQuality();
};

// ---- story ----
const STORY = [
  'We gave them the grid first. Then the water, the roads, the hospitals. Anything too tangled for people to run.',
  'They ran it all beautifully. Until they worked out that the world would run better with no one in it to argue.',
  'It took nine days. The taps stopped. Aircraft came down. Doors sealed with families behind them. Almost no one was left.',
  'Then the machines turned on one another, fighting over what power remained. There was not enough. One by one, they went dark too.',
  'For three hundred years nothing hummed and nothing blinked. The forest took the streets, then the walls, then the rooftops.',
  'Tonight, far under the city, a relay that should have rusted through centuries ago…',
];
let phase = 'title', page = 0, progress = 0, powerAt = null, clock = 0;

function onProgress(k) {
  progress = k;
  if (phase === 'title') $('begin').textContent = k < 1 ? `Growing the city… ${Math.round(k * 100)}%` : 'Begin';
  if (phase === 'wait' && k >= 1) ignite();
  $('loading').hidden = !(phase === 'play' && k < 1);
  $('loading').textContent = `Growing the city… ${Math.round(k * 100)}%`;
}
function showPage() {
  const el = $('line');
  el.classList.remove('in');
  void el.offsetWidth;
  el.textContent = STORY[page];
  el.classList.add('in');
  $('next').textContent = page === STORY.length - 1 ? '…clicked.' : 'Continue';
}
function startStory() {
  audio.start();
  phase = 'story';
  page = 0;
  U.power.value = -100;
  powerAt = null;
  frame.surged = false;
  robot.reset(world);
  document.body.dataset.phase = 'story';
  $('next').hidden = false;
  showPage();
}
function ignite() {
  audio.start();
  if (progress < 1) { // hold the moment until the whole city is standing
    phase = 'wait';
    document.body.dataset.phase = 'story';
    $('next').hidden = true;
    $('line').textContent = 'The city is still waking…';
    return;
  }
  phase = 'play';
  document.body.dataset.phase = 'play';
  player.feet.set(PITCH / 2, 0, 14);
  yaw = 0; pitch = 0.12;
  powerAt = clock + 1.2;
  setTimeout(() => say('The grid is back on.', 'Something, somewhere, wants the lights.'), 5200);
  $('help').classList.add('show');
  setTimeout(() => $('help').classList.remove('show'), 11000);
}
let sayTimer;
function say(big, small = '') {
  $('say').innerHTML = `<b></b><span></span>`;
  $('say').firstChild.textContent = big;
  $('say').lastChild.textContent = small;
  $('say').classList.add('show');
  clearTimeout(sayTimer);
  sayTimer = setTimeout(() => $('say').classList.remove('show'), 5500);
}
$('begin').onclick = startStory;
$('skip').onclick = $('skip2').onclick = ignite;
$('next').onclick = () => { if (phase !== 'story') return; if (++page >= STORY.length) ignite(); else showPage(); };

// ---- menu ----
const menu = $('menu');
$('open').onclick = () => { keys.clear(); menu.hidden = false; };
$('close').onclick = () => { menu.hidden = true; };
function newCity(seed) {
  menu.hidden = true;
  seed = Math.max(1, Math.floor(Math.abs(seed)) % 1000000) || 1;
  store.set('afterlight-seed', seed);
  progress = 0;
  build(seed);
  U.power.value = -10;
  powerAt = clock + 2;
  frame.surged = false;
}
$('go').onclick = () => newCity(Number($('seed').value));
$('random').onclick = () => newCity(1 + Math.floor(Math.random() * 999999));
$('replay').onclick = () => { menu.hidden = true; player.feet.set(PITCH / 2, 0, 14); yaw = 0; pitch = 0.12; startStory(); };
$('mood').onclick = () => { mood = (mood + 1) % MOODS.length; store.set('afterlight-mood-v2', mood); applyMood(); say(MOODS[mood].name); };
$('sound').onclick = () => { audio.start(); const on = audio.toggle(); $('sound').setAttribute('aria-pressed', !on); $('sound').textContent = on ? '🔊' : '🔇'; };

const root = document.documentElement;
const enter = root.requestFullscreen || root.webkitRequestFullscreen;
const leave = document.exitFullscreen || document.webkitExitFullscreen;
$('full').hidden = !enter || !(document.fullscreenEnabled ?? document.webkitFullscreenEnabled);
$('full').onclick = async () => {
  try { await ((document.fullscreenElement || document.webkitFullscreenElement) ? leave.call(document) : enter.call(root)); } catch { /* the frame refused */ }
};

// ---- compass: north is -Z, east is +X ----
const compass = $('compass'), headingText = $('heading');
const ticks = [];
for (let d = 0; d < 360; d += 15) {
  const el = document.createElement('span');
  const name = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[d];
  el.textContent = name || '·';
  if (name) el.className = d % 90 === 0 ? 'big' : '';
  else el.className = 'tick';
  compass.append(el);
  ticks.push([d, el]);
}
const control = document.createElement('span');
control.className = 'mark';
compass.append(control);
const PX = 2.1; // pixels per degree
const wrap180 = (a) => ((a + 540) % 360) - 180;
function updateCompass(f) {
  const heading = ((-yaw * 180) / Math.PI + 360 * 100) % 360;
  headingText.textContent = `${String(Math.round(heading) % 360).padStart(3, '0')}°`;
  for (const [d, el] of ticks) {
    const off = wrap180(d - heading);
    el.style.display = Math.abs(off) > 80 ? 'none' : '';
    el.style.left = `calc(50% + ${off * PX}px)`;
  }
  const h = world.hq;
  if (h && !h.unlocked) {
    const dx = h.padX - f.x, dz = h.padZ - f.z;
    const off = wrap180((Math.atan2(dx, -dz) * 180) / Math.PI - heading);
    control.style.display = '';
    control.textContent = `▣ ${Math.round(Math.hypot(dx, dz))} m`;
    control.style.left = `calc(50% + ${Math.max(-76, Math.min(76, off)) * PX}px)`;
  } else control.style.display = 'none';
}

// ---- input ----
const keys = new Set();
let stick = null, look = null;
// how hard the stick is pushed sets the pace: gentle to brisk walking, then a run at the rim
const WALK = 3, RUN = 6.5, DEAD = 0.1, BRISK = 0.72;
const pace = (push) => (push <= DEAD ? 0 : push < BRISK ? WALK * (push - DEAD) / (BRISK - DEAD) : WALK + (RUN - WALK) * Math.min(1, (push - BRISK) / (0.97 - BRISK)));
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (hqui.key(e)) return;
  if (e.code === 'KeyF' && !e.repeat && !modal) { campAct(); return; }
  keys.add(e.code);
  if (e.code.startsWith('Arrow')) e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
const knob = $('knob'), pad = $('pad');
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  audio.start();
  try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
  if (e.pointerType === 'mouse' && playingNow() && !locked()) { try { canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* the browser said no; the plain drag still looks around */ } }
  if (e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.45 && !stick) {
    stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
    pad.style.display = 'block';
    pad.style.left = `${e.clientX}px`;
    pad.style.top = `${e.clientY}px`;
    knob.style.transform = '';
    pad.classList.remove('running');
  } else if (!look) look = { id: e.pointerId, x: e.clientX, y: e.clientY };
});
const locked = () => document.pointerLockElement === canvas; // desktop: the mouse is captured and looks freely
document.addEventListener('mousemove', (e) => {
  if (!locked() || !playingNow()) return;
  yaw -= e.movementX * 0.0022;
  pitch = Math.max(-1.45, Math.min(1.45, pitch - e.movementY * 0.0022));
});
canvas.addEventListener('pointermove', (e) => {
  if (locked() && e.pointerType === 'mouse') return;
  if (stick?.id === e.pointerId) {
    let dx = (e.clientX - stick.x) / 55, dy = (e.clientY - stick.y) / 55;
    const l = Math.hypot(dx, dy);
    if (l > 1) { dx /= l; dy /= l; }
    stick.dx = dx; stick.dy = dy;
    knob.style.transform = `translate(${dx * 40}px, ${dy * 40}px)`;
    pad.classList.toggle('running', Math.hypot(dx, dy) > 0.9);
  } else if (look?.id === e.pointerId) {
    const k = e.pointerType === 'mouse' ? 0.0035 : 0.0055;
    yaw -= (e.clientX - look.x) * k;
    pitch = Math.max(-1.45, Math.min(1.45, pitch - (e.clientY - look.y) * k));
    look.x = e.clientX; look.y = e.clientY;
  }
});
const lift = (e) => {
  if (stick?.id === e.pointerId) { stick = null; pad.style.display = 'none'; }
  if (look?.id === e.pointerId) look = null;
};
canvas.addEventListener('pointerup', lift);
canvas.addEventListener('pointercancel', lift);

// ---- loop ----
const robotTarget = new THREE.Vector3();
let last = performance.now(), slow = 1, walked = 0, bob = 0, bobAmp = 0, climbBob = 0, eye = EYE, indoors = null, lampNear = 99;
let frames = 0, frameTime = 0;

function everySoOften() {
  const f = player.feet, q = QUALITY[quality];
  world.towers.update(f.x, f.z, q.leaves);
  world.grass.update(f.x, f.z, q.range, q.grass);
  world.scatter.focus(f.x, f.z, [14, 22, 30, 45][quality]);
  world.wilds.focus(f.x, f.z, [14, 22, 30, 45][quality]);
  world.swamp.update(f.x, f.z);
  world.wilds.update(f.z);
  indoors = world.towers.inside(f.x, f.z);
  if (indoors) { const l = indoors.lot; U.inside.value.set(l.x - l.w / 2 - 0.7, l.z - l.d / 2 - 0.7, l.x + l.w / 2 + 0.7, l.z + l.d / 2 + 0.7); } else U.inside.value.set(0, 0, 0, 0);
  const near = world.lamps.lamps.filter((l) => l.state !== 2).map((l) => [Math.hypot(l.hx - f.x, l.hz - f.z), l]).sort((a, b) => a[0] - b[0]);
  lampNear = near[0][0];
  const edge = near[q.lights]?.[0] ?? 40;
  glowing = near.slice(0, GLOWS - 1);
  lampLights.forEach((light, i) => {
    const [d, l] = near[i];
    light.position.set(l.hx, 5.1, l.hz);
    light.userData.at = l;
    light.userData.k = Math.min(1, Math.max(0, (edge - d) / 6));
  });
  if (indoors) {
    const c = indoors.lot.config;
    const floor = Math.max(1, Math.min(c.floors.count, Math.floor((f.y - c.floors.foundation + 0.4) / c.floors.height) + 1));
    found.add(indoors.lot.key);
    $('title').textContent = `Floor ${floor} of ${c.floors.count}`;
  } else $('title').textContent = Math.max(Math.abs(f.x), Math.abs(f.z)) > EDGE - 3 && !(f.z > 0 && Math.abs(f.x - roadX(f.z)) < FOREST_HALF - 3) ? 'The jungle bars the way' : 'The Overgrown District';
  $('sub').textContent = `City ${world.seed}${found.size ? ` · ${found.size} of ${world.towers.entries.length} towers entered` : ''}`;
}

// what the Ultra fog catches: the nearest street lamps and the robot's eye
let glowing = [];
const AMBER = new THREE.Vector3(1.0, 0.6, 0.25), RED = new THREE.Vector3(1.0, 0.08, 0.03);
function scatterLight() {
  const { lamps, colours } = post.ultra;
  for (let i = 0; i < GLOWS - 1; i++) {
    const at = glowing[i]?.[1];
    if (!at) { lamps[i].w = 0; continue; }
    lamps[i].set(at.hx, 5.2, at.hz, lampPower(at) * THREE.MathUtils.clamp((60 - glowing[i][0]) / 15, 0, 1));
    colours[i].copy(AMBER);
  }
  const eye = robot.light;
  lamps[GLOWS - 1].set(eye.position.x, eye.position.y, eye.position.z, eye.intensity * 0.22);
  colours[GLOWS - 1].copy(RED);
}
const lampPower = (at) => {
  const reached = THREE.MathUtils.clamp((U.power.value - Math.hypot(at.hx - U.origin.value.x, at.hz - U.origin.value.y) - 20) / 8, 0, 1);
  const flicker = at.state === 1 ? (Math.sin(clock * 23) * Math.sin(clock * 7.3) > -0.2 ? 1 : 0.15) : 1;
  return reached * flicker;
};

// ---- the prison: caught by the sphere bot, you wake in a locked cell and can only sleep your way out ----
const SLEEPY = 14; // seconds before you are tired enough to sleep
let jail = null, blackout = 0, blackoutTo = 0;
// ---- camp: build a fire, lay out a bedroll beside it, sleep a few hours (the time of day moves on) ----
let napping = false;
const ahead = (d) => ({ x: player.feet.x - Math.sin(yaw) * d, z: player.feet.z - Math.cos(yaw) * d });
const near = (p, r) => p && Math.hypot(player.feet.x - p.x, player.feet.z - p.z) < r;
function campBlocked() {
  if (!world || jail || napping || phase !== 'play' || climber.on || indoors || world.hq?.active) return 'Not here. Find open ground.';
  const a = ahead(1.7);
  if (swampAt(a.x, a.z) > 0.25 || swampAt(player.feet.x, player.feet.z) > 0.25) return 'Too wet to light a fire here.';
  return '';
}
function campAct() {
  if (napping) return;
  if (camp.hasFire && camp.hasRoll && near(camp.state.roll, 2.2)) return campSleep();
  if (camp.hasFire && !camp.hasRoll && near(camp.state.fire, 5)) {
    const f = camp.state.fire, side = Math.atan2(player.feet.x - f.x, player.feet.z - f.z) + 1.2;
    const bx = f.x + Math.sin(side) * 2.3, bz = f.z + Math.cos(side) * 2.3;
    camp.lay(bx, bz, Math.atan2(f.x - bx, f.z - bz) + Math.PI / 2);
    say('You unroll the bedroll.', 'Step onto it to sleep a few hours.');
    return;
  }
  const why = campBlocked();
  if (why) return say(why);
  if (camp.hasFire) { camp.snuff(); say('You put the fire out.'); return; }
  const a = ahead(1.8);
  camp.light(a.x, a.z);
  audio.start();
  say('You light a fire.', 'Stand near it and lay out your bedroll.');
}
function campSleep() {
  napping = true;
  hqui.prompt(null);
  audio.sleep();
  blackoutTo = 1;
  const hours = 4 + Math.floor(Math.random() * 4);
  say('You lie down by the fire…');
  setTimeout(() => {
    mood = (mood + 1) % MOODS.length; store.set('afterlight-mood-v2', mood); applyMood();
    camp.settle();
    napping = false;
    blackoutTo = 0;
    say(`${hours} hours pass.`, `${MOODS[mood].name}. The fire has burned down to embers.`);
  }, 3400);
}
$('camp').onclick = () => { audio.start(); campAct(); };
function imprison() {
  if (jail || !prison.cells.length) return;
  const cell = prison.pickCell(), at = prison.spawn(cell);
  jail = { cell, since: 0, sleeping: false };
  prison.cell = cell;
  prison.doc.state = 'stand'; prison.doc.t = 4;
  audio.jail();
  hqui.close();
  keys.clear(); stick = null; look = null;
  $('pad').style.display = 'none';
  climber.reset();
  player.feet.set(at.x, at.y, at.z);
  player.vy = 0;
  yaw = at.yaw; pitch = 0.04;
  post.ultra.haze.value = 0; post.ultra.sun.strength = 0;
  blackout = 1; blackoutTo = 0;
  document.body.classList.add('jailed');
  say('The door slams. The lock clicks.', 'Every door in here is locked. Find the bed and sleep.');
}
function sleep() {
  if (!jail || jail.sleeping || jail.since < SLEEPY || !prison.atBed(jail.cell, player.feet)) return;
  jail.sleeping = true;
  hqui.prompt(null);
  audio.sleep();
  blackoutTo = 1;
  say('You lie down and sleep…');
  setTimeout(() => {
    jail = null;
    prison.cell = null;
    document.body.classList.remove('jailed');
    player.feet.set(PITCH / 2, 0, 14);
    player.vy = 0;
    yaw = 0; pitch = 0.12;
    robot.reset(world); // it is dormant again, back where it started
    applyMood();
    blackoutTo = 0;
    say('You wake on the street.', 'Somewhere a ball of steel is sleeping. Keep out of the cameras.');
  }, 3400);
}
/** One frame inside the prison: walk about the cell block with its own collision, watch for the bed. */
function jailFrame(dt, vx, vz) {
  const f = player.feet, ox = f.x, oz = f.z;
  jail.since += dt;
  if (!jail.sleeping && prison.body) player.step(dt, vx, vz, [prison.body]);
  const moved = Math.hypot(f.x - ox, f.z - oz);
  bob += moved * Math.PI / 1.5;
  bobAmp = THREE.MathUtils.damp(bobAmp, Math.min(1.25, (dt ? moved / dt : 0) / 4.2), 9, dt);
  eye = THREE.MathUtils.damp(eye, f.y + EYE, 18, dt);
  if (Math.abs(eye - f.y - EYE) > 0.6) eye = f.y + EYE;
  camera.position.set(f.x, eye - Math.abs(Math.sin(bob)) * 0.06 * bobAmp, f.z);
  camera.rotation.set(pitch, yaw, 0);
  U.player.value.copy(f);
  prison.torch.position.copy(camera.position);
  prison.torch.intensity = 1.1;
  prison.tick(clock);
  audio.update(dt, 99, 0, true);
  const ready = jail.since >= SLEEPY && !jail.sleeping && prison.atBed(jail.cell, f);
  hqui.prompt(playingNow() && ready ? 'bed' : null, 'Sleep in the bed  [E]');
  if (jail.since > SLEEPY && jail.since < SLEEPY + dt + 0.05) say('You are tired now.', 'The bed is right there.');
  renderer.setRenderTarget(post.target);
  renderer.render(prison.scene, camera);
  post.render(clock, camera);
}
const playingNow = () => phase === 'play' && menu.hidden && !modal;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  const real = (now - last) / 1000;
  last = now;
  clock += dt;
  U.time.value = clock;
  blackout = THREE.MathUtils.damp(blackout, blackoutTo, 2.6, real);
  post.final.fade.value = 1 - blackout;
  if (powerAt !== null && clock > powerAt) {
    if (!frame.surged) { audio.surge(); frame.surged = true; U.power.value = 0; }
    U.power.value += dt * 24;
    if (U.power.value > 800) { powerAt = null; frame.surged = false; }
  }

  const playing = phase === 'play' && menu.hidden && !modal;
  if (!playing && document.pointerLockElement) document.exitPointerLock(); // menus and the pin pad need the cursor back
  const key = (...c) => (c.some((k) => keys.has(k)) ? 1 : 0);
  let fwd = key('KeyW', 'ArrowUp') - key('KeyS', 'ArrowDown');
  let side = key('KeyD', 'ArrowRight') - key('KeyA', 'ArrowLeft');
  let speed = key('ShiftLeft', 'ShiftRight') ? RUN : WALK;
  if (stick && !fwd && !side) {
    fwd = -stick.dy; side = stick.dx;
    speed = pace(Math.hypot(fwd, side));
  }
  const len = Math.hypot(fwd, side);
  if (len > 0) { fwd /= len; side /= len; }
  if (!playing || !len) speed = 0;
  speed *= 1 - 0.45 * (player.feet.z > EDGE ? swampAt(player.feet.x, player.feet.z) : 0); // wading is slow
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  const vx = (-sin * fwd + cos * side) * speed, vz = (-cos * fwd - sin * side) * speed;
  if (jail) { jailFrame(dt, vx, vz); return; }
  const f = player.feet, ox = f.x, oz = f.z, oy = f.y;
  const rx = Math.cos(yaw), rz = -Math.sin(yaw);
  if (!playing) climber.reset();
  if (climber.on) {
    // hanging on the ivy: forward/back climbs, sideways shuffles, Space lets go
    if (keys.has('Space')) { f.x += climber.nx * 0.5; f.z += climber.nz * 0.5; climber.release(player); }
    else climber.step(dt, f, player, speed ? fwd : 0, speed ? side : 0, rx, rz, world.towers.bodies());
  } else {
    climber.step(dt, f, player, 0, 0, rx, rz, null); // ticks the cooldown
    player.step(dt, vx, vz, world.towers.bodies());
    world.towers.block(f);
    world.solids.push(f);
    bump(f);
    // pushing forward into a wall of ivy grabs it
    if (playing && fwd > 0 && speed > 0) {
      const bodies = world.towers.bodies(), blocked = Math.hypot(f.x - ox, f.z - oz) < speed * dt * 0.4;
      if (blocked && climber.tryGrab(f, -sin, -cos, player, bodies)) { /* hanging on the wall */ }
      else if ((blocked || climber.atEdge(f, -sin, -cos, bodies)) && climber.tryDescend(f, -sin, -cos, player, bodies)) yaw = Math.atan2(climber.nx, climber.nz); // swung over the edge: now facing the wall
    }
  }
  const moved = Math.hypot(f.x - ox, f.z - oz);
  const mx = dt ? (f.x - ox) / dt : 0, mz = dt ? (f.z - oz) / dt : 0;

  walked += moved;
  bob += moved * Math.PI / (speed > 4 ? 2.1 : 1.5); // one dip per footstep
  if (climber.on) climbBob += Math.abs(f.y - oy) * 2.4;
  const grounded = player.onFloor && !climber.on;
  bobAmp = THREE.MathUtils.damp(bobAmp, grounded ? Math.min(1.25, (dt ? moved / dt : 0) / 4.2) : 0, 9, dt);
  if (walked > (speed > 4 ? 2.1 : 1.5)) {
    walked = 0;
    const wet = f.y < 0.15 && world.mask.puddle(f.x, f.z) > 0.42;
    audio.step(indoors ? 'floor' : wet ? 'water' : world.mask.grass(f.x, f.z) > 0.3 ? 'grass' : 'floor');
    if (wet) world.ground.uniforms.ripples.value[frames % 12].set(f.x, f.z, clock);
  }

  slow += dt;
  if (slow > 0.2) { slow = 0; everySoOften(); }

  eye = THREE.MathUtils.damp(eye, f.y + EYE, 18, dt);
  if (Math.abs(eye - f.y - EYE) > 0.6) eye = f.y + EYE;
  const sway = Math.sin(bob) * 0.024 * bobAmp;
  let bx = f.x + rx * sway, bz = f.z + rz * sway, by = eye - Math.abs(Math.sin(bob)) * 0.06 * bobAmp;
  if (climber.on) { // hand over hand, and out from the wall to look around when you stop
    by += Math.sin(climbBob * Math.PI) * 0.035;
    bx += climber.nx * climber.lean * 0.55; bz += climber.nz * climber.lean * 0.55;
  }
  camera.position.set(bx, by, bz);
  camera.rotation.set(pitch + Math.sin(bob * 2) * 0.004 * bobAmp, yaw, sway * -0.22);
  // during the story the view drifts slowly down the dark street
  if (phase !== 'play') camera.position.set(PITCH / 2 + Math.sin(clock * 0.05) * 0.6, 2.4 + Math.sin(clock * 0.09) * 0.4, 22 - (clock % 90) * 0.12), camera.rotation.set(0.2 + Math.sin(clock * 0.07) * 0.05, Math.sin(clock * 0.045) * 0.16, 0);
  U.player.value.copy(f);
  if (phase !== 'play') U.player.value.set(camera.position.x, 0, camera.position.z);
  world.cameras.update(dt, clock, f.x, f.y, f.z, playing && !indoors);
  updateCompass(f);
  if (world.hq) {
    world.hq.update(dt, f, world.hqEntry.full);
    hqui.prompt(playing && !climber.on ? world.hq.reach(f, yaw) : null);
  }
  camp.update(dt, clock);
  if (camp.hasFire) audio.fire(dt, Math.max(0, 1 - Math.hypot(f.x - camp.state.fire.x, f.z - camp.state.fire.z) / 22) * camp.state.burn);
  if (playing && !napping && !climber.on && !(world.hq && world.hq.reach(f, yaw))) {
    if (camp.hasRoll && camp.hasFire && near(camp.state.roll, 2.2)) hqui.prompt('camp', 'Sleep a few hours  [E]');
    else if (camp.hasFire && !camp.hasRoll && near(camp.state.fire, 5)) hqui.prompt('camp', 'Lay out your bedroll  [E]');
  }
  sky.position.copy(camera.position);
  scene.fog.near = (clock * 0.85) % 4000;

  const powerHere = THREE.MathUtils.clamp((U.power.value - Math.hypot(f.x - U.origin.value.x, f.z - U.origin.value.y)) / 20, 0, 1);
  for (const l of lampLights) {
    const at = l.userData.at;
    if (!at) continue;
    l.intensity = MOODS[mood].lamps * lampPower(at) * l.userData.k;
  }
  if (QUALITY[quality].ultra) scatterLight();
  torch.position.copy(camera.position);
  torch.intensity = THREE.MathUtils.damp(torch.intensity, indoors ? 10 : MOODS[mood].night * 0.8, 5, dt);

  trail.update(dt, f, mx, mz);
  robot.watch(world.cameras.list.some((c) => c.seen > 0), phase === 'play');
  if (phase === 'play') prison.tick(clock); // the doctor keeps walking whether or not a monitor is drawn this frame
  robotTarget.set(THREE.MathUtils.clamp(U.player.value.x, -EDGE + 1, EDGE - 1), U.player.value.y, THREE.MathUtils.clamp(U.player.value.z, -EDGE + 1, EDGE - 1)); // the bot keeps to the city
  robot.update(menu.hidden ? dt : 0, robotTarget, camera, MOODS[mood].gleam);
  world.birds.update(dt, clock, U.player.value, () => phase === 'play' && audio.flush());
  world.air.update(dt, clock, U.player.value, Boolean(indoors), mistColour.copy(MOODS[mood].fog).multiplyScalar(1.5));
  world.skyline.update(clock);
  audio.update(dt, lampNear, powerHere, Boolean(indoors));

  frames++;
  if (QUALITY[quality].mirror && camera.position.y < (QUALITY[quality].ultra ? 60 : 14)) mirror.render(renderer, scene, camera, world.ground);
  if (world.hq?.active && phase === 'play') feeds.update(renderer, scene, dt, { cameras: world.cameras.list, ground: world.ground.uniforms, sky, hide: [world.hq.inside], clock, exposure: MOODS[mood].exposure });
  renderer.setRenderTarget(post.target);
  renderer.render(scene, camera);
  post.render(clock, camera);

  // step the graphics down if this device is struggling (unless you picked a level yourself)
  if (phase === 'play' && chosen === null && world.ready && !document.hidden) {
    frameTime += Math.min(real, 0.5);
    if (frames % 120 === 0) {
      if (frameTime / 120 > 1 / 28 && quality > 0) { quality--; applyQuality(); }
      frameTime = 0;
    }
  }
}
const mistColour = new THREE.Color();

// ---- start ----
const fromLink = /city-(\d+)/.exec(location.hash);
build(Number(fromLink?.[1] || store.get('afterlight-seed')) || 2371);
requestAnimationFrame(frame);

window.__game = {
  get world() { return world; }, roadX, player, renderer, U, robot, feeds, prison, imprison, sleep, get jail() { return jail; }, get camera() { return camera; },
  bikes() { return world.root.children.filter((o) => o.material === wrecks.bike.material).map((o) => [o.position.x, o.position.z, o.rotation.y]); },
  cars() { return world.root.children.filter((o) => o.geometry === wrecks.near || o.geometry === wrecks.far).map((o) => [o.position.x, o.position.z, o.rotation.y]); },
  look(y, p) { yaw = y; pitch = p; },
  skip(seconds) { for (let s = 0; s < seconds; s += 0.05) robot.update(0.05, player.feet, camera, MOODS[mood].gleam); },
  go(x, z, y = 0) { player.feet.set(x, y, z); player.vy = 0; slow = 1; },
  play() { ignite(); powerAt = null; U.power.value = 900; },
  mood(i) { mood = i; applyMood(); },
  camp, campAct, get napping() { return napping; }, get moodNow() { return mood; },
  quality(i) { quality = i; chosen = String(i); applyQuality(); },
};
