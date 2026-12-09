// Security cameras on a few tower corners. Each one scans slowly across its street intersection and, when you
// walk into its view, turns its head to follow you. A small red light blinks to say it is recording.
// Model: "Security Camera" by Bryan, CC BY 4.0. https://sketchfab.com/3d-models/security-camera-7da2489681d749fda57ffdf1db9f0419
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import model from '../assets/security-camera.glb';

const S = 0.06;                                   // the model is a few centimetres of "units" across
const PIVOT = new THREE.Vector3(0, 6.7, -0.45);   // the head swivels on the end of the arm
const PLATE_Y = 3.22, PLATE_Z = -8.4;             // the wall plate, so it can be set on the wall
const LED = new THREE.Vector3(-3.03, 11.0, -2.43);
const SCAN = 0.75, SPEED = 0.33;                  // sweep half-angle (rad) and rate (rad/s)
const SEE = 60, GRACE = 1.2;

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

let loading = null;
function load() {
  loading ??= new GLTFLoader().parseAsync(model.slice().buffer, '').then((gltf) => gltf.scene);
  return loading;
}

// shared, weathered materials (the picture on the lens was dropped, so it is plain dark glass)
const shell = new THREE.MeshStandardMaterial({ color: '#6c706a', roughness: 0.62, metalness: 0.25, side: THREE.DoubleSide });
const bolt = new THREE.MeshStandardMaterial({ color: '#4a4f4c', roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide });
const lens = new THREE.MeshStandardMaterial({ color: '#04090c', roughness: 0.06, metalness: 0.7, side: THREE.DoubleSide });
const dull = new THREE.MeshStandardMaterial({ color: '#2c302f', roughness: 0.8, metalness: 0.1, side: THREE.DoubleSide });
const MATERIALS = [shell, bolt, lens, dull];

export function gleamCameras(k) { for (const m of MATERIALS) m.envMapIntensity = k * 0.6; }

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,90,60,1)'); r.addColorStop(0.25, 'rgba(255,30,15,0.7)'); r.addColorStop(1, 'rgba(255,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Cameras {
  /** mounts: lot.cam records. */
  constructor(root, mounts, environment) {
    this.root = root;
    this.list = [];
    this.dead = false;
    this.glow = glowTexture();
    for (const m of MATERIALS) m.envMap = environment;
    load().then((scene) => { if (!this.dead) mounts.forEach((m, i) => this.add(scene, m, i)); })
      .catch((e) => console.error('the security cameras failed to load', e));
  }

  add(scene, m, index) {
    const rig = scene.clone(true);
    const head = rig.getObjectByName('SecurityCamera');
    const sockets = head.parent;
    const pan = new THREE.Group(), tilt = new THREE.Group();
    pan.position.copy(PIVOT);
    pan.add(tilt);
    head.removeFromParent();
    head.position.copy(PIVOT).negate();
    tilt.add(head);
    sockets.add(pan);

    const led = new THREE.MeshBasicMaterial({ color: '#ff2a14', fog: false });
    const halo = new THREE.SpriteMaterial({ map: this.glow, color: '#ff4030', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false });
    const spark = new THREE.Sprite(halo);
    spark.position.copy(LED).add(new THREE.Vector3(0, 0.5, 0));
    spark.scale.setScalar(0.2 / S);
    head.add(spark);

    rig.traverse((o) => {
      if (!o.isMesh) return;
      const n = o.material.name;
      if (n.endsWith('OnButton')) o.material = led;
      else if (n.endsWith('CameraBase')) o.material = shell;
      else if (n.endsWith('CameraBolt')) o.material = bolt;
      else if (n.includes('Lens')) o.material = lens;
      else o.material = dull;
    });

    const mount = new THREE.Group();
    rig.position.set(0, -PLATE_Y, -PLATE_Z + 1); // plate just sunk into the wall
    mount.add(rig);
    mount.position.set(m.x, m.y, m.z);
    mount.rotation.y = Math.atan2(m.nx, m.nz); // the arm points out of the wall
    mount.scale.setScalar(S);
    this.root.add(mount);

    const out = Math.atan2(m.nz, m.nx);
    const centre = Math.atan2(m.iz - m.z, m.ix - m.x);
    this.list.push({
      m, mount, pan, tilt, led, halo, out, centre,
      yaw: centre, pitch: 0.25, seen: 0, phase: index * 2.1, blink: index * 0.45,
      ground: Math.atan2(m.y, Math.hypot(m.ix - m.x, m.iz - m.z)),
    });
  }

  /** px, py, pz: the player's feet. */
  update(dt, clock, px, py, pz, active) {
    for (const c of this.list) {
      const { m } = c;
      const dx = px - m.x, dz = pz - m.z, dist = Math.hypot(dx, dz);
      const toward = Math.atan2(dz, dx);
      // in view: close enough, inside the arc this camera sweeps, and out in the open
      const inView = active && dist < SEE && Math.abs(wrap(toward - c.centre)) < SCAN + 0.3 && Math.abs(wrap(toward - c.out)) < 1.45;
      c.seen = inView ? GRACE : Math.max(0, c.seen - dt);
      const tracking = c.seen > 0;
      const sweep = c.centre + SCAN * Math.sin(clock * SPEED + c.phase);
      let target = tracking ? toward : sweep;
      target = c.out + Math.max(-1.35, Math.min(1.35, wrap(target - c.out)));
      const rate = tracking ? 3.2 : 1.4, cap = tracking ? 1.5 : 0.7;
      c.yaw += Math.max(-cap * dt, Math.min(cap * dt, wrap(target - c.yaw) * (1 - Math.exp(-rate * dt))));
      const down = tracking ? Math.atan2(m.y - (py + 1.4), Math.max(dist, 1)) : c.ground;
      c.pitch += (Math.max(0.05, Math.min(0.85, down)) - c.pitch) * (1 - Math.exp(-3 * dt));
      c.pan.rotation.y = -(c.yaw + c.mount.rotation.y);
      c.tilt.rotation.z = -c.pitch;
      // recording light: a short blink every second and a half
      const on = ((clock + c.blink) % 1.5) < 0.3;
      c.led.color.set(on ? '#ff2a14' : '#3a0805');
      c.halo.opacity = on ? 0.95 : 0;
    }
  }

  dispose() {
    this.dead = true;
    this.glow.dispose();
    for (const c of this.list) { c.led.dispose(); c.halo.dispose(); }
    this.list = [];
  }
}
