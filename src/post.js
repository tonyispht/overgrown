// Soft bloom, filmic tone curve, colour grade and vignette over the HDR frame.
import * as THREE from 'three';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false });

export function makePost(renderer) {
  const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  scene.add(quad);
  const rt = (samples = 0) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples });
  let main = rt(4);
  const down = [rt(), rt(), rt(), rt()], up = [rt(), rt(), rt()];

  const bright = pass(`uniform sampler2D map; uniform vec2 px; uniform float cut; varying vec2 vUv;
    void main(){
      vec3 c = vec3(0.0);
      for (int i = 0; i < 4; i++) c += texture2D(map, vUv + px * (vec2(mod(float(i), 2.0), floor(float(i) / 2.0)) - 0.5) * 2.0).rgb;
      c *= 0.25;
      float l = max(c.r, max(c.g, c.b));
      gl_FragColor = vec4(min(c * max(l - cut, 0.0) / max(l, 0.001), vec3(8.0)), 1.0);
    }`, { map: { value: null }, px: { value: new THREE.Vector2() }, cut: { value: 0.75 } });
  const blur = pass(`uniform sampler2D map, add; uniform vec2 px; uniform float mixAdd; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(map, vUv).rgb * 4.0;
      c += texture2D(map, vUv + px).rgb + texture2D(map, vUv - px).rgb + texture2D(map, vUv + vec2(px.x, -px.y)).rgb + texture2D(map, vUv - vec2(px.x, -px.y)).rgb;
      gl_FragColor = vec4(c / 8.0 + texture2D(add, vUv).rgb * mixAdd, 1.0);
    }`, { map: { value: null }, add: { value: null }, px: { value: new THREE.Vector2() }, mixAdd: { value: 0 } });
  const final = pass(`uniform sampler2D map, glow; uniform float strength, exposure, time, fade; uniform vec3 lift; varying vec2 vUv;
    vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
    void main(){
      vec2 d = vUv - 0.5;
      vec3 c = texture2D(map, vUv).rgb + texture2D(glow, vUv).rgb * strength;
      c = aces(c * exposure);
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, 1.04);
      c += lift * (1.0 - l) * (1.0 - l);
      c *= 1.0 - dot(d, d) * 0.75;
      c = pow(c, vec3(1.0 / 2.2));
      c += (fract(sin(dot(gl_FragCoord.xy + time, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 90.0;
      gl_FragColor = vec4(c * fade, 1.0);
    }`, { map: { value: null }, glow: { value: null }, strength: { value: 0.9 }, exposure: { value: 1.1 }, time: { value: 0 }, fade: { value: 1 }, lift: { value: new THREE.Vector3() } });

  const draw = (material, target) => { quad.material = material; renderer.setRenderTarget(target); renderer.render(scene, camera); };
  let bloom = true;
  return {
    final: final.uniforms,
    get target() { return main; },
    resize(w, h, samples, wantBloom) {
      bloom = wantBloom;
      if (main.samples !== samples) { main.dispose(); main = rt(samples); }
      main.setSize(w, h);
      down.forEach((t, i) => t.setSize(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1))));
      up.forEach((t, i) => t.setSize(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1))));
    },
    render(time) {
      if (bloom) {
        bright.uniforms.map.value = main.texture;
        bright.uniforms.px.value.set(0.5 / main.width, 0.5 / main.height);
        draw(bright, down[0]);
        const u = blur.uniforms;
        u.mixAdd.value = 0;
        u.add.value = down[0].texture;
        for (let i = 1; i < down.length; i++) {
          u.map.value = down[i - 1].texture;
          u.px.value.set(1 / down[i - 1].width, 1 / down[i - 1].height);
          draw(blur, down[i]);
        }
        for (let i = up.length - 1; i >= 0; i--) {
          const from = i === up.length - 1 ? down[down.length - 1] : up[i + 1];
          u.map.value = from.texture;
          u.add.value = down[i].texture;
          u.mixAdd.value = 0.8;
          u.px.value.set(1 / from.width, 1 / from.height);
          draw(blur, up[i]);
        }
      }
      final.uniforms.map.value = main.texture;
      final.uniforms.glow.value = bloom ? up[0].texture : main.texture;
      if (!bloom) final.uniforms.strength.value = 0;
      final.uniforms.time.value = time % 10;
      draw(final, null);
    },
  };
}
