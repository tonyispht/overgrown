// Weathered, moss-stained, powered materials for the towers, and the leaf material.
import * as THREE from 'three';
import { U, SUN, NOISE_GLSL, POWER_GLSL, powerUniforms } from './shared.js';

const WORLD_VERT = `
  vec4 wp4 = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    wp4 = instanceMatrix * wp4;
  #endif
  vWorld = (modelMatrix * wp4).xyz;
  vWorldN = normalize(mat3(modelMatrix) * objectNormal);`;

// kind: 0 solid, 1 lit window, 2 neon, 3 dark glass
export function weathered(material, kindExpr) {
  material.onBeforeCompile = (shader) => {
    powerUniforms(shader.uniforms);
    shader.uniforms.uSky = U.sky;
    shader.uniforms.uInside = U.inside;
    const attr = kindExpr === 'glow' ? 'attribute float glow; varying float vKind;\n' : '';
    shader.vertexShader = attr + 'varying vec3 vWorld, vWorldN;\n' + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>${WORLD_VERT}${attr ? '\n vKind = glow;' : ''}`);
    shader.fragmentShader = `${attr ? 'varying float vKind;' : ''} varying vec3 vWorld, vWorldN; uniform vec3 uSky; uniform vec4 uInside;\n${NOISE_GLSL}\n${POWER_GLSL}\n` + shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
    {
      float kind = ${attr ? 'floor(vKind + 0.5)' : kindExpr};
      vec2 face = vec2(vWorld.x + vWorld.z, vWorld.y);
      if (kind < 0.5) {
        float streak = noise2(face * vec2(2.1, 0.13)) * 0.65 + noise2(face * vec2(6.0, 0.5)) * 0.35;
        float damp = noise2(face * 0.21) * 0.6 + noise2(face * 0.9) * 0.4;
        diffuseColor.rgb *= mix(0.42, 1.0, smoothstep(0.2, 0.68, streak));
        float low = 1.0 - smoothstep(1.0, 22.0, vWorld.y);
        float moss = smoothstep(0.6, 0.78, damp + low * 0.24 + max(vWorldN.y, 0.0) * 0.22);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.075, 0.018) * (0.6 + noise2(face * 7.0)), moss * 0.9);
        diffuseColor.rgb *= 0.45 + 0.55 * smoothstep(0.0, 3.2, vWorld.y);
      } else if (kind < 1.5) {
        vec2 room = floor(face / vec2(2.3, 3.1));
        float h = hash12(room + floor(vWorld.xz / 19.0));
        float on = powered(vWorld.xz, h);
        vec3 lamp = h > 0.82 ? vec3(0.55, 0.85, 1.0) : mix(vec3(1.0, 0.5, 0.16), vec3(1.0, 0.76, 0.4), fract(h * 7.0));
        if (fract(h * 13.0) < 0.04) on *= step(0.35, noise2(vec2(uTime * 7.0, h * 40.0)));
        diffuseColor.rgb = mix(vec3(0.02, 0.035, 0.035), lamp * 0.35, on);
        float grime = 0.5 + 0.5 * noise2(face * 2.4);
        totalEmissiveRadiance = lamp * on * grime * (0.75 + fract(h * 5.0) * 1.3) * (gl_FrontFacing ? 1.0 : 0.3); // softer from indoors
      } else if (kind < 2.5) {
        float on = powered(vWorld.xz, 0.3) * (0.25 + 0.75 * step(0.22, noise2(vec2(uTime * 5.0, floor(vWorld.x / 9.0)))));
        totalEmissiveRadiance = diffuseColor.rgb * on * 4.0;
        diffuseColor.rgb *= 0.2;
      }
      if ((kind > 2.5) || (kind > 0.5 && kind < 1.5)) {
        // wet glass catching the sky
        float fres = pow(1.0 - abs(dot(normalize(cameraPosition - vWorld), vWorldN)), 2.0);
        float smear = 0.4 + 0.9 * noise2(face * vec2(0.5, 0.22));
        totalEmissiveRadiance += uSky * (0.03 + fres * 0.38) * smear;
        // seen from inside the building the pane is clear glass: you can see out
        if (uInside.z > uInside.x && vWorld.x > uInside.x && vWorld.x < uInside.z && vWorld.z > uInside.y && vWorld.z < uInside.w) { diffuseColor.a *= 0.03; totalEmissiveRadiance *= 0.05; }
      }
    }`);
  };
  material.customProgramCacheKey = () => `weathered-${kindExpr}`;
  return material;
}

export function leafMaterial(atlas) {
  const material = new THREE.MeshLambertMaterial({ map: atlas, alphaTest: 0.42, side: THREE.DoubleSide, alphaToCoverage: true });
  material.onBeforeCompile = (shader) => {
    powerUniforms(shader.uniforms);
    shader.uniforms.uPlayer = U.player;
    shader.uniforms.lampMap = U.lampMap;
    shader.uniforms.uUltra = U.ultra;
    shader.uniforms.uNight = U.night;
    shader.uniforms.uSky = U.sky;
    shader.vertexShader = 'attribute vec2 leaf; uniform float uTime; uniform vec3 uPlayer; varying vec3 vWorld; varying float vTop;\n' + shader.vertexShader
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv = uv * 0.5 + vec2(mod(leaf.x, 2.0), floor(leaf.x / 2.0)) * 0.5;\n // atlas rows are stored top-down\n vMapUv = vec2(vMapUv.x, (floor(leaf.x / 2.0) + 1.0 - uv.y) * 0.5);')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(vec3(0.0, 0.0, 1.0) + vec3((uv.x - 0.5) * 0.7, (uv.y - 0.5) * 0.7, 0.0));')
      .replace('#include <project_vertex>', `
        vec4 wp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        float ph = wp.x * 0.7 + wp.y * 0.5 + wp.z * 0.9;
        float gust = 0.6 + 0.4 * sin(uTime * 0.31 + wp.x * 0.05);
        wp.xyz += vec3(sin(uTime * 1.4 + ph), sin(uTime * 2.3 + ph * 1.7) * 0.35, cos(uTime * 1.1 + ph)) * leaf.y * 0.09 * gust;
        // brush past low plants and they give way
        vec2 away = wp.xz - uPlayer.xz;
        float near = (1.0 - smoothstep(0.25, 1.25, length(away))) * (1.0 - smoothstep(1.2, 2.4, wp.y - uPlayer.y));
        wp.xz += normalize(away + 1e-4) * near * 0.45 * uv.y;
        vWorld = wp.xyz; vTop = uv.y;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;`)
      .replace('#include <worldpos_vertex>', 'vec4 worldPosition = wp;');
    shader.fragmentShader = 'uniform sampler2D lampMap; uniform float uUltra, uNight; uniform vec3 uSky; varying vec3 vWorld; varying float vTop;\n' + NOISE_GLSL + '\n' + POWER_GLSL + '\n' + shader.fragmentShader
      .replace('#include <alphatest_fragment>', `
        diffuseColor.a = (diffuseColor.a - alphaTest) / max(fwidth(diffuseColor.a), 0.001) + 0.5;
        if (diffuseColor.a < 0.5) discard;`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal *= faceDirection; // both sides catch the light the same way')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          float lamp = texture2D(lampMap, vWorld.xz / 256.0 + 0.5).r * (1.0 - smoothstep(2.0, 11.0, vWorld.y)) * powered(vWorld.xz, 0.1);
          totalEmissiveRadiance += diffuseColor.rgb * (vec3(0.05, 0.07, 0.04) + vec3(1.0, 0.6, 0.22) * lamp * 2.2);
          if (uUltra > 0.5) {
            vec3 ray = vWorld - cameraPosition;
            float far = length(ray);
            // light coming through the leaf from behind
            float through = pow(max(dot(ray / far, vec3(${SUN.x.toFixed(4)}, ${SUN.y.toFixed(4)}, ${SUN.z.toFixed(4)})), 0.0), 3.0);
            totalEmissiveRadiance += diffuseColor.rgb * vec3(1.3, 1.25, 0.45) * (through * 1.5 + 0.04) * (1.0 - uNight * 0.8);
            // beads of water catching the sky and the lamps
            float bead = pow(noise2(vMapUv * 260.0 + vWorld.xz * 3.0), 18.0) * (1.0 - smoothstep(5.0, 20.0, far));
            totalEmissiveRadiance += (uSky * 2.2 + vec3(1.0, 0.65, 0.3) * lamp * 3.0) * bead * (0.7 + 0.3 * sin(uTime * 2.0 + vWorld.x * 40.0));
          }
        }`);
  };
  return material;
}

export function leafMesh(packed, material) {
  const g = new THREE.PlaneGeometry(1, 1);
  const mesh = new THREE.InstancedMesh(g, material, packed.data.length / 2);
  mesh.instanceMatrix = new THREE.InstancedBufferAttribute(packed.matrix, 16);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(packed.color, 3);
  g.setAttribute('leaf', new THREE.InstancedBufferAttribute(packed.data, 2));
  mesh.computeBoundingSphere();
  return mesh;
}
