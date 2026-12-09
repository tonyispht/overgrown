// The extra passes for Ultra: contact shading, lamp light scattering in the fog and sun rays,
// all worked out from the depth of the finished frame.
import * as THREE from 'three';
import { U, SUN, NOISE_GLSL } from './shared.js';

export const GLOWS = 14;
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false });

const VIEW_GLSL = `
uniform sampler2D depthMap; uniform mat4 projInverse; uniform vec2 proj;
vec3 viewAt(vec2 uv){
  vec4 p = projInverse * vec4(vec3(uv, texture2D(depthMap, uv).r) * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}`;

export function makeUltra(draw) {
  const rt = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
  const air = rt(), rays = rt(), lit = rt();
  const lamps = Array.from({ length: GLOWS }, () => new THREE.Vector4());
  const colours = Array.from({ length: GLOWS }, () => new THREE.Vector3());
  const view = { depthMap: { value: null }, projInverse: { value: new THREE.Matrix4() }, proj: { value: new THREE.Vector2() } };

  // half size: rgb = light gathered from the fog, a = how open the surface is
  const scatter = pass(`${VIEW_GLSL}
    uniform mat4 camWorld; uniform vec4 lamps[${GLOWS}]; uniform vec3 colours[${GLOWS}];
    uniform vec2 px; uniform float uTime, haze; varying vec2 vUv;
    ${NOISE_GLSL}
    void main(){
      vec3 p = viewAt(vUv);
      float depth = texture2D(depthMap, vUv).r;
      float open = 1.0;
      if (depth < 0.9999 && -p.z < 45.0) {
        vec3 r = viewAt(vUv + vec2(px.x, 0.0)) - p, l = p - viewAt(vUv - vec2(px.x, 0.0));
        vec3 t = viewAt(vUv + vec2(0.0, px.y)) - p, b = p - viewAt(vUv - vec2(0.0, px.y));
        // take the flatter side of each pair so edges do not smear
        vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b));
        float turn = hash12(gl_FragCoord.xy) * 6.283, reach = 1.1, sum = 0.0;
        vec2 radius = min(reach * 0.5 * proj / -p.z, vec2(0.12));
        for (int i = 0; i < 14; i++) {
          float k = (float(i) + 0.5) / 14.0, a = turn + float(i) * 2.39996;
          vec3 v = viewAt(vUv + vec2(cos(a), sin(a)) * radius * sqrt(k)) - p;
          float d2 = dot(v, v);
          sum += max(dot(v, n) + p.z * 0.004, 0.0) / (d2 + 0.02) * max(1.0 - d2 / (reach * reach), 0.0);
        }
        open = clamp(1.0 - sum * 0.17, 0.12, 1.0);
        open = mix(open, 1.0, smoothstep(16.0, 45.0, -p.z));
      }
      vec3 eye = camWorld[3].xyz;
      vec3 far = (camWorld * vec4(p, 1.0)).xyz - eye;
      float len = min(depth < 0.9999 ? length(far) : 80.0, 80.0);
      vec3 dir = normalize(far);
      vec3 light = vec3(0.0);
      for (int i = 0; i < ${GLOWS}; i++) {
        if (lamps[i].w <= 0.001) continue;
        vec3 q = eye - lamps[i].xyz;
        float b = dot(dir, q), s = sqrt(max(dot(q, q) - b * b, 0.12));
        float gathered = (atan((len + b) / s) - atan(b / s)) / s;
        vec3 c = eye + dir * clamp(-b, 0.0, len);
        float spread = exp(-distance(c, lamps[i].xyz) * 0.34);
        float under = mix(0.2, 1.0, smoothstep(1.0, -1.4, c.y - lamps[i].y));
        float drift = 0.45 + 1.1 * noise2(c.xz * 0.55 + vec2(uTime * 0.22, c.y * 0.7 - uTime * 0.16));
        light += colours[i] * lamps[i].w * gathered * spread * under * drift;
      }
      gl_FragColor = vec4(light * haze, open);
    }`, { ...view, camWorld: { value: new THREE.Matrix4() }, lamps: { value: lamps }, colours: { value: colours }, px: { value: new THREE.Vector2() }, uTime: U.time, haze: { value: 0.1 } });

  // quarter size: march towards the sun, collecting the sky that shows between the towers
  const shafts = pass(`uniform sampler2D depthMap; uniform vec2 sun, shape; uniform float uTime; varying vec2 vUv;
    ${NOISE_GLSL}
    void main(){
      vec2 step1 = (sun - vUv) / 40.0;
      vec2 at = vUv + step1 * hash12(gl_FragCoord.xy + fract(uTime) * 61.0);
      float sum = 0.0, weight = 1.0;
      for (int i = 0; i < 40; i++) {
        if (at.x > 0.0 && at.x < 1.0 && at.y > 0.0 && at.y < 1.0) {
          float open = step(0.9999, texture2D(depthMap, at).r);
          vec2 d = (at - sun) * shape;
          sum += open * weight * exp(-dot(d, d) * 55.0);
        }
        weight *= 0.962;
        at += step1;
      }
      gl_FragColor = vec4(vec3(sum / 11.0), 1.0);
    }`, { depthMap: view.depthMap, sun: { value: new THREE.Vector2() }, shape: { value: new THREE.Vector2(1, 1) }, uTime: U.time });

  const combine = pass(`uniform sampler2D map, air, rays; uniform vec2 px; uniform vec3 sunColour; varying vec2 vUv;
    ${VIEW_GLSL}
    void main(){
      float here = -viewAt(vUv).z;
      vec4 sum = vec4(0.0); float total = 0.0;
      for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
        vec2 uv = vUv + vec2(float(x), float(y)) * px;
        float w = 1.0 / (0.05 + abs(-viewAt(uv).z - here) / max(here, 1.0) * 12.0);
        sum += texture2D(air, uv) * w; total += w;
      }
      sum /= total;
      vec3 c = texture2D(map, vUv).rgb * sum.a;
      c += sum.rgb;
      // the sky already glows round the sun, so the beams mostly show against what stands in front of it
      c += sunColour * texture2D(rays, vUv).r * (texture2D(depthMap, vUv).r < 0.9999 ? smoothstep(6.0, 45.0, here) * 0.8 : 0.15);
      gl_FragColor = vec4(c, 1.0);
    }`, { ...view, map: { value: null }, air: { value: air.texture }, rays: { value: rays.texture }, px: { value: new THREE.Vector2() }, sunColour: { value: new THREE.Color() } });

  const forward = new THREE.Vector3(), spot = new THREE.Vector3();
  return {
    lamps, colours,
    haze: scatter.uniforms.haze,
    sun: { colour: new THREE.Color(), strength: 0.5 },
    resize(w, h) {
      air.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1));
      rays.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2));
      lit.setSize(w, h);
      scatter.uniforms.px.value.set(1.5 / w, 1.5 / h);
      combine.uniforms.px.value.set(2 / w, 2 / h);
      shafts.uniforms.shape.value.set(w / h, 1);
    },
    /** Returns the lit picture, ready for bloom and the tone curve. */
    render(main, camera) {
      view.depthMap.value = main.depthTexture;
      view.projInverse.value.copy(camera.projectionMatrixInverse);
      view.proj.value.set(camera.projectionMatrix.elements[0], camera.projectionMatrix.elements[5]);
      scatter.uniforms.camWorld.value.copy(camera.matrixWorld);
      draw(scatter, air);
      camera.getWorldDirection(forward);
      const facing = THREE.MathUtils.smoothstep(forward.dot(SUN), 0.1, 0.75);
      spot.copy(camera.position).addScaledVector(SUN, 100).project(camera);
      shafts.uniforms.sun.value.set(spot.x * 0.5 + 0.5, spot.y * 0.5 + 0.5);
      if (facing > 0) draw(shafts, rays);
      combine.uniforms.sunColour.value.copy(this.sun.colour).multiplyScalar(this.sun.strength * facing);
      combine.uniforms.map.value = main.texture;
      draw(combine, lit);
      return lit.texture;
    },
  };
}
