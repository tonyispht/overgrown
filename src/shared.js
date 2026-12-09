// Fog every material shares, the uniforms that drive power and time, and the canvas textures.
import * as THREE from 'three';
import { makeRng } from '../vendor/building-generator/src/core/rng.js';

export const SUN = new THREE.Vector3(-0.15, 0.42, -0.9).normalize();

export const U = {
  time: { value: 0 },
  power: { value: -100 },                 // metres the electricity has spread from the substation
  origin: { value: new THREE.Vector2(37, -90) },
  player: { value: new THREE.Vector3() },
  sky: { value: new THREE.Color() },
  night: { value: 0.5 },
  lampMap: { value: null },
  trail: { value: null },
  ultra: { value: 0 },
  inside: { value: new THREE.Vector4() }, // world rectangle (x0, z0, x1, z1) of the tower you are in, so its windows turn clear
};

export const POWER_GLSL = `
uniform float uTime, uPower; uniform vec2 uOrigin;
float powered(vec2 p, float h){
  float k = uPower - length(p - uOrigin) - h * 28.0;
  if (k <= 0.0) return 0.0;
  float on = smoothstep(0.0, 6.0, k);
  if (k < 14.0) on *= step(0.45, fract(sin(floor(uTime * 17.0) + h * 91.7) * 4375.85));
  return on;
}`;
export const powerUniforms = (s) => Object.assign(s, { uTime: U.time, uPower: U.power, uOrigin: U.origin });

export const NOISE_GLSL = `
float hash12(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1,0)), f.x), mix(hash12(i + vec2(0,1)), hash12(i + vec2(1,1)), f.x), f.y); }`;

// fogFar = how far you can see, fogNear = drift clock in metres
export function installFog() {
  THREE.ShaderChunk.fog_pars_vertex = `
#ifdef USE_FOG
  varying vec3 vFogRay;
#endif`;
  THREE.ShaderChunk.fog_vertex = `
#ifdef USE_FOG
  vFogRay = mvPosition.xyz * mat3(viewMatrix);
#endif`;
  THREE.ShaderChunk.fog_pars_fragment = `
#ifdef USE_FOG
  uniform vec3 fogColor; uniform float fogNear, fogFar; varying vec3 vFogRay;
  float fogHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float fogNoise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(fogHash(i), fogHash(i + vec3(1,0,0)), f.x), mix(fogHash(i + vec3(0,1,0)), fogHash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(fogHash(i + vec3(0,0,1)), fogHash(i + vec3(1,0,1)), f.x), mix(fogHash(i + vec3(0,1,1)), fogHash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  vec3 fogTint(vec3 dir) {
    float s = max(dot(dir, vec3(${SUN.x.toFixed(4)}, ${SUN.y.toFixed(4)}, ${SUN.z.toFixed(4)})), 0.0);
    return fogColor * (0.82 + 0.28 * smoothstep(-0.05, 0.5, dir.y)) + fogColor * vec3(1.25, 0.95, 0.55) * pow(s, 5.0) * 0.9;
  }
  float fogAmount(vec3 ray) {
    float dist = length(ray);
    vec3 wind = vec3(fogNear, 0.0, fogNear * 0.4);
    vec3 eye = vec3(cameraPosition.x, abs(cameraPosition.y), cameraPosition.z);
    vec3 a = eye + ray * min(1.0, 26.0 / max(dist, 1.0)) + wind;
    vec3 b = eye + ray * min(1.0, 70.0 / max(dist, 1.0)) + wind * 0.6;
    float banks = fogNoise(a * vec3(0.06, 0.13, 0.06)) * 0.5 + fogNoise(b * vec3(0.027, 0.07, 0.027)) * 0.5;
    float height = max(abs(cameraPosition.y + ray.y * 0.65), 0.0);
    float thick = mix(1.35, 0.62, smoothstep(2.0, 48.0, height)) * (0.3 + banks * banks * 2.7);
    float f = 1.0 - exp(-pow(max(dist - 5.0, 0.0) / fogFar, 1.35) * thick);
    // ground mist that curls along the street
    return max(f, exp(-max(abs(cameraPosition.y + ray.y), 0.0) / 1.3) * smoothstep(5.0, 32.0, dist) * smoothstep(0.38, 0.75, banks) * 0.72);
  }
#endif`;
  THREE.ShaderChunk.fog_fragment = `
#ifdef USE_FOG
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogTint(normalize(vFogRay)), fogAmount(vFogRay));
#endif`;
}

export const fogUniforms = (u = {}) => Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), u);

// ---- painted textures ----
function canvas(size, paint) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  paint(c.getContext('2d'), size);
  return c;
}

/** 2 x 2 atlas: ivy cluster, tree foliage, fern fronds, broad leaves. Greyscale-ish, tinted per card. */
export function leafAtlas() {
  const rng = makeRng('atlas');
  const S = 512;
  const c = canvas(S * 2, (g) => {
    const shade = (v) => `rgb(${v * 0.96 | 0},${v | 0},${v * 0.86 | 0})`;
    const leaf = (x, y, len, wide, a, v, ivy) => {
      g.save(); g.translate(x, y); g.rotate(a);
      g.fillStyle = shade(v);
      g.beginPath();
      if (ivy) {
        g.moveTo(0, 0);
        g.bezierCurveTo(wide, -len * 0.1, wide * 1.15, len * 0.4, wide * 0.45, len * 0.5);
        g.quadraticCurveTo(wide * 0.5, len * 0.75, 0, len);
        g.quadraticCurveTo(-wide * 0.5, len * 0.75, -wide * 0.45, len * 0.5);
        g.bezierCurveTo(-wide * 1.15, len * 0.4, -wide, -len * 0.1, 0, 0);
      } else {
        g.moveTo(0, 0);
        g.quadraticCurveTo(wide, len * 0.45, 0, len);
        g.quadraticCurveTo(-wide, len * 0.45, 0, 0);
      }
      g.fill();
      g.strokeStyle = shade(Math.min(255, v + 40));
      g.lineWidth = Math.max(1, wide * 0.07);
      g.beginPath(); g.moveTo(0, 2); g.lineTo(0, len * 0.86); g.stroke();
      g.restore();
    };
    const cell = (cx, cy, draw) => { g.save(); g.translate(cx, cy); g.beginPath(); g.rect(0, 0, S, S); g.clip(); draw(); g.restore(); };
    const scatter = (n, len, wide, ivy) => {
      for (let i = 0; i < n; i++) {
        const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * S * 0.38;
        const x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r, k = rng.range(0.7, 1.15);
        leaf(x, y, len * k, wide * k, rng.range(-1.3, 1.3), 120 + (i / n) * 120 + rng.range(-20, 20), ivy);
      }
    };
    cell(0, 0, () => scatter(75, 92, 46, true));
    cell(S, 0, () => scatter(260, 52, 17, false));
    cell(0, S, () => {
      for (let f = 0; f < 9; f++) {
        const a = -Math.PI / 2 + (f / 8 - 0.5) * 2.4 + rng.range(-0.1, 0.1), len = rng.range(0.65, 0.95) * S;
        let x = S / 2, y = S - 6, dir = a;
        for (let i = 0; i < 18; i++) {
          const k = i / 18;
          dir += (Math.cos(a) > 0 ? 1 : -1) * 0.045 * Math.abs(Math.cos(a)) * 2;
          const nx = x + Math.cos(dir) * len / 18, ny = y + Math.sin(dir) * len / 18;
          g.strokeStyle = shade(120); g.lineWidth = 5 * (1 - k) + 1;
          g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
          for (const side of [-1, 1]) leaf(nx, ny, 62 * (1 - k * 0.8), 11 * (1 - k * 0.6), dir + side * 1.0 - Math.PI / 2, 150 + k * 90);
          x = nx; y = ny;
        }
      }
    });
    cell(S, S, () => {
      for (let f = 0; f < 11; f++) {
        const a = (f / 10 - 0.5) * 2.6;
        leaf(S / 2 + a * 22, S - 8, rng.range(0.55, 0.9) * S * (1 - Math.abs(a) * 0.12), rng.range(48, 80), Math.PI + a * 0.75, 140 + rng() * 100);
      }
    });
  });
  // bleed colour into the transparent texels so mipmaps do not get dark fringes
  const ctx = c.getContext('2d');
  const img = ctx.getImageData(0, 0, c.width, c.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 8) { d[i] = 150; d[i + 1] = 158; d[i + 2] = 135; d[i + 3] = 0; }
  const t = new THREE.DataTexture(new Uint8Array(d.buffer), c.width, c.height);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

export function softDot() {
  const t = new THREE.CanvasTexture(canvas(128, (g, s) => {
    const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.35, 'rgba(255,255,255,.45)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, s, s);
  }));
  return t;
}
