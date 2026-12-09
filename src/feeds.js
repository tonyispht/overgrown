// Live security feeds. Each security camera's real view of the city is drawn into a small render target, one feed at a
// time, and the command centre's monitors show those pictures with a night-vision look. The fourth feed is the
// not-yet-built secure room (src/secureRoom.js).
import * as THREE from 'three';

const W = 384, H = 216;
export const FEED_NAMES = ['CAM 01 · NORTH CORNER', 'CAM 02 · CROSSING', 'CAM 03 · SOUTH CORNER', 'CAM 04 · RESTRICTED'];

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

// shared picture treatment: tone-map the HDR feed, tint it green-grey, add scanlines, noise and the odd glitch
const PICTURE = `
float h11(float n) { return fract(sin(n * 91.345) * 47453.5453); }
float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 picture(sampler2D map, sampler2D label, vec2 uv, float time, float gain, float live, float weak, float alert, float seed) {
  float t = floor(time * 8.0);
  float burst = step(0.965 - weak * 0.25, h11(t + seed * 7.0));
  uv.x += burst * (h21(vec2(floor(uv.y * 40.0), t)) - 0.5) * 0.08;
  float roll = weak * step(0.7, h11(floor(time * 0.5) + seed)) * fract(time * 0.8);
  uv.y = fract(uv.y + roll * 0.3);
  vec3 c = vec3(0.0);
  if (live > 0.5) {
    float ab = 0.0025 + burst * 0.01;
    c = vec3(texture2D(map, uv + vec2(ab, 0.0)).r, texture2D(map, uv).g, texture2D(map, uv - vec2(ab, 0.0)).b);
    c *= gain;
    c = c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14);
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(vec3(l), c, 0.45) * vec3(0.82, 1.0, 0.9);
  }
  float noise = h21(uv * vec2(W_RES, H_RES) + time);
  c += (noise - 0.5) * (live > 0.5 ? 0.06 + weak * 0.25 : 0.55);
  c *= 0.84 + 0.16 * sin(uv.y * H_RES * 3.14159);
  vec2 q = uv - 0.5;
  c *= 1.0 - dot(q, q) * 1.3;
  vec4 tag = texture2D(label, uv);
  float showTag = (uv.x > 0.55 && uv.y > 0.8) ? alert : 1.0;
  c = mix(c, tag.rgb, tag.a * showTag);
  float rec = step(length((uv - vec2(0.07, 0.88)) * vec2(1.7778, 1.0)), 0.022) * step(0.5, fract(time * 0.7));
  c = mix(c, vec3(1.0, 0.1, 0.06), rec);
  float edge = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  c = mix(c, vec3(1.0, 0.12, 0.08), alert * step(edge, 0.012) * step(0.5, fract(time * 2.0)));
  return max(c, vec3(0.0));
}`.replaceAll('W_RES', W.toFixed(1)).replaceAll('H_RES', H.toFixed(1));

const finish = 'vec3 lin = pow(col, vec3(2.2)) * 1.6; gl_FragColor = vec4(lin, 1.0);'; // the screen glows a little in the HDR frame

function labelTexture(name) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.font = '600 15px monospace';
  g.fillStyle = 'rgba(210,255,225,1)';
  g.shadowColor = 'rgba(0,0,0,1)'; g.shadowBlur = 3;
  g.fillText(name, 20 + 22, 26);
  g.font = '12px monospace';
  g.fillStyle = 'rgba(210,255,225,0.85)';
  g.fillText('NIGHT · 1080', W - 96, H - 12);
  g.font = '700 14px monospace';
  g.fillStyle = 'rgba(255,60,50,1)';
  g.fillText('TRACKING', W - 86, 26);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

export class Feeds {
  /** secure: { scene, camera, update(t) } for the room that has not been made yet. */
  constructor(secure) {
    this.secure = secure;
    this.targets = FEED_NAMES.map(() => new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter }));
    this.labels = FEED_NAMES.map(labelTexture);
    this.cam = new THREE.PerspectiveCamera(66, W / H, 0.5, 220);
    this.cam.layers.enable(1);
    this.time = { value: 0 };
    this.gain = { value: 3 };
    this.live = [0, 0, 0, 1];
    this.alert = FEED_NAMES.map(() => ({ value: 0 }));
    this.cursor = 0;
    this.timer = 0;
    this.materials = [];
    this.single = FEED_NAMES.map((_, i) => this.track(new THREE.ShaderMaterial({
      vertexShader: VERT, fog: false,
      uniforms: { map: { value: this.targets[i].texture }, label: { value: this.labels[i] }, time: this.time, gain: this.gain, live: { value: this.live[i] }, weak: { value: i === 3 ? 0.3 : 0.03 }, alert: this.alert[i], seed: { value: i + 1 } },
      fragmentShader: `uniform sampler2D map, label; uniform float time, gain, live, weak, alert, seed; varying vec2 vUv;
        ${PICTURE}
        void main(){ vec3 col = picture(map, label, vUv, time, gain, live, weak, alert, seed); ${finish} }`,
    })));
    // all four at once, for the big centre screen
    const u = { time: this.time, gain: this.gain, live: { value: 1 } };
    this.targets.forEach((t, i) => { u[`map${i}`] = { value: t.texture }; u[`label${i}`] = { value: this.labels[i] }; u[`alert${i}`] = this.alert[i]; u[`on${i}`] = { value: 0 }; });
    this.multiUniforms = u;
    this.multi = this.track(new THREE.ShaderMaterial({
      vertexShader: VERT, fog: false, uniforms: u,
      fragmentShader: `uniform sampler2D map0, map1, map2, map3, label0, label1, label2, label3; uniform float time, gain, alert0, alert1, alert2, alert3, on0, on1, on2, on3; varying vec2 vUv;
        ${PICTURE}
        void main(){
          vec2 cell = floor(vUv * 2.0), uv = fract(vUv * 2.0);
          float k = cell.x + (1.0 - cell.y) * 2.0;
          vec3 col;
          if (k < 0.5) col = picture(map0, label0, uv, time, gain, on0, 0.03, alert0, 1.0);
          else if (k < 1.5) col = picture(map1, label1, uv, time, gain, on1, 0.03, alert1, 2.0);
          else if (k < 2.5) col = picture(map2, label2, uv, time, gain, on2, 0.03, alert2, 3.0);
          else col = picture(map3, label3, uv, time, gain, 1.0, 0.3, alert3, 4.0);
          vec2 g = abs(vUv - 0.5);
          col *= 1.0 - step(min(g.x, g.y), 0.004);
          ${finish}
        }`,
    }));
    // a status screen that is not a camera: scrolling readouts
    this.data = this.track(new THREE.ShaderMaterial({
      vertexShader: VERT, fog: false, uniforms: { time: this.time },
      fragmentShader: `uniform float time; varying vec2 vUv;
        float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          vec2 uv = vUv;
          vec3 col = vec3(0.01, 0.04, 0.035);
          float rows = 14.0, r = floor(uv.y * rows - time * 0.6);
          float len = 0.15 + 0.8 * h(vec2(r, 3.0));
          float bar = step(fract(uv.y * rows - time * 0.6), 0.55) * step(uv.x, 0.08 + len * 0.84) * step(0.06, uv.x);
          col += vec3(0.1, 0.55, 0.42) * bar * (0.35 + 0.65 * h(vec2(r, floor(time * 2.0))));
          float gx = step(0.97, fract(uv.x * 20.0)) + step(0.97, fract(uv.y * 12.0));
          col += vec3(0.02, 0.1, 0.09) * gx;
          float pulse = step(length(uv - vec2(0.9, 0.12)), 0.05) * step(0.4, fract(time * 0.5));
          col = mix(col, vec3(0.9, 0.7, 0.2), pulse);
          col *= 0.85 + 0.15 * sin(uv.y * 600.0);
          vec3 lin = pow(col, vec3(2.2)) * 1.6;
          gl_FragColor = vec4(lin, 1.0);
        }`,
    }));
  }

  track(m) { this.materials.push(m); return m; }

  /** The feed that monitor number `n` shows, cycling so neighbouring screens differ. */
  pick(n) { return [0, 1, 2, 3, 'data', 1, 3, 2, 0, 'data'][n % 10]; }
  materialFor(kind) { return kind === 'data' ? this.data : this.single[kind]; }

  /**
   * One feed per call, a few times a second. ctx: { cameras (Cameras.list), ground (uniforms), sky, hide: [objects],
   * clock, exposure }. The caller sets its own render target again afterwards.
   */
  update(renderer, scene, dt, ctx) {
    this.time.value = ctx.clock;
    this.gain.value = ctx.exposure * 2.4;
    ctx.cameras.forEach((c, i) => {
      if (i > 2) return;
      this.alert[i].value = c.seen > 0 ? 1 : 0;
    });
    for (let i = 0; i < 3; i++) {
      const on = i < ctx.cameras.length ? 1 : 0;
      this.live[i] = on;
      this.single[i].uniforms.live.value = on;
      this.multiUniforms[`on${i}`].value = on;
    }
    this.timer += dt;
    if (this.timer < 0.085) return false;
    this.timer = 0;
    const i = this.cursor++ % 4;
    this.draw(renderer, scene, i, ctx);
    return true;
  }

  draw(renderer, scene, i, ctx) {
    const rt = this.targets[i];
    if (i === 3) {
      this.secure.update(ctx.clock);
      renderer.setRenderTarget(rt);
      renderer.render(this.secure.scene, this.secure.camera);
      return;
    }
    const c = ctx.cameras[i];
    if (!c) return;
    const { m } = c;
    const eye = this.cam.position.set(m.x + m.nx * 0.7, m.y + 0.12, m.z + m.nz * 0.7);
    const cp = Math.cos(c.pitch);
    this.cam.lookAt(eye.x + Math.cos(c.yaw) * cp, eye.y - Math.sin(c.pitch), eye.z + Math.sin(c.yaw) * cp);
    const mirror = ctx.ground.useMirror.value;
    const skyAt = ctx.sky.position.clone();
    ctx.ground.useMirror.value = 0;
    ctx.sky.position.copy(eye);
    const was = ctx.hide.map((o) => o.visible);
    for (const o of ctx.hide) o.visible = false;
    renderer.setRenderTarget(rt);
    renderer.render(scene, this.cam);
    ctx.hide.forEach((o, k) => { o.visible = was[k]; });
    ctx.sky.position.copy(skyAt);
    ctx.ground.useMirror.value = mirror;
  }

  dispose() {
    this.targets.forEach((t) => t.dispose());
    this.labels.forEach((t) => t.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
