import * as THREE from 'three';
import { NOISE } from './deform.js';
const SKY = (sun) => new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, toneMapped: true, uniforms: { uSun: { value: sun.clone().normalize() }, uEnv: { value: 0 } },
  vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.); gl_Position = p.xyww; }',
  fragmentShader: /* glsl */`${NOISE} varying vec3 vD; const mat3 T = mat3(.36, .48, -.8, -.8, .6, 0., .48, .64, .6);
  float soft(vec3 p) { return vnoise(p) * .5 + vnoise(T * p * 1.7 + 3.) * .3 + vnoise(T * T * p * 3.1 + 7.) * .2; } uniform vec3 uSun; uniform float uEnv;
  void main() { vec3 d = normalize(vD);
    vec3 c = mix(vec3(.33, .68, .88), vec3(.035, .27, .66), smoothstep(-.05, .7, d.y));
    // out-of-focus trees: three depths of soft blobs
    float az = atan(d.x, d.z);
    for (int i = 0; i < 3; i++) { float fi = float(i); vec3 q = vec3(sin(az), d.y * 1.3, cos(az)) * (7. + fi * 5.) + fi * 9.;
      float n = soft(q * .8), line = .10 - fi * .11 + .34 * (vnoise(vec3(sin(az), 0., cos(az)) * 2.1 + fi * 5.) - .4);
      float m = smoothstep(-.05, .16, line - d.y + (n - .5) * .62);
      vec3 leaf = mix(vec3(.035, .085, .022), vec3(.42, .56, .10), smoothstep(.35, .75, soft(q * 1.3 + 4.)));
      c = mix(c, mix(leaf, vec3(.30, .48, .50), .32 - fi * .15), m * (.72 + .1 * fi)); }
    vec3 ground = mix(vec3(.20, .12, .055), vec3(.36, .25, .12), vnoise(d * 6.)); c = mix(c, ground, smoothstep(-.12, -.34, d.y));
    c = mix(c, vec3(dot(c, vec3(.3, .55, .15))) * vec3(1.12, .98, .80), uEnv * .6); // reflections and fill stay warm
    float s = max(0., dot(d, uSun)); c += vec3(1., .85, .6) * (.35 * pow(s, 12.) + uEnv * 26. * smoothstep(.985, .995, s));
    gl_FragColor = vec4(c, 1.);
    #include <colorspace_fragment>
  }` });
export function buildScene(renderer) {
  const scene = new THREE.Scene(), sun = new THREE.Vector3(-1.9, 5.2, 3.5), sky = SKY(sun), dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), sky); dome.frustumCulled = false; dome.renderOrder = -1;
  const envScene = new THREE.Scene(), envSky = SKY(sun); envSky.uniforms.uEnv.value = 1; envSky.vertexShader = envSky.vertexShader.replace('p.xyww', 'p.xyww'); const e = new THREE.Mesh(dome.geometry, envSky); e.frustumCulled = false; envScene.add(e);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(envScene, 0.015).texture; scene.environmentIntensity = 0.6; scene.add(dome);
  const key = new THREE.DirectionalLight(0xffe2bd, 3.1); key.position.copy(sun).multiplyScalar(1.6); key.target.position.set(0, -0.2, 0); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.8, near: 2, far: 16 }); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.018; key.shadow.radius = 4;
  const rim = new THREE.DirectionalLight(0x9fd0ff, 0.9); rim.position.set(4, 2.2, -2.5); const fill = new THREE.DirectionalLight(0xffcf9c, 0.35); fill.position.set(1.5, -2, 4);
  scene.add(key, key.target, rim, fill); return scene;
}
