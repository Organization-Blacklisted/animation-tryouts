import * as THREE from "three";
import { createSound } from "../jal/water-engine";
import { NOISE, bakeStudio, ball, card, createLoop, loadFont, warmUp } from "../jal-shared/kit";

const HEAD_Y = 4.15;
const PLATE = 2.7;
const GRID = 11;
const PER_JET = 15;
const SPLASH = 4;
const TOP = HEAD_Y - 0.1;
const FALL_TIME = (Math.sqrt(1.3 ** 2 + 2 * 9.8 * TOP) - 1.3) / 9.8;
const FALL = `
uniform float uTau; const float G = 9.8; const float V0 = 1.3; const float TOP = ${TOP.toFixed(4)};
const float T = ${FALL_TIME.toFixed(5)}; // seconds from nozzle to floor: V0*T + G*T*T/2 = TOP
float h1(float n) { return fract(sin(n * 91.3458) * 47453.5453); }`;

const OUT = `
#include <tonemapping_fragment>\n#include <colorspace_fragment>`;
const GLASS = `
varying vec3 vW; varying vec3 vN; varying float vGlow; uniform sampler2D uBehind; uniform samplerCube uEnv; uniform vec2 uPx; uniform float uMirrorPass; uniform float uBend; uniform float uHold;
void main() {
  vec3 V = normalize(cameraPosition - vW), N = normalize(vN);
  float nv = max(dot(N, V), 0.0), F = 0.03 + 0.97 * pow(1.0 - nv, 4.0);
  vec3 vn = normalize((viewMatrix * vec4(N, 0.0)).xyz);
  vec3 env = textureCube(uEnv, reflect(-V, N)).rgb, thru = textureCube(uEnv, refract(-V, N, 0.752)).rgb;
  vec3 behind = uMirrorPass > 0.5 ? thru * 0.3 : texture2D(uBehind, clamp(gl_FragCoord.xy / uPx - vn.xy * uBend, 0.002, 0.998)).rgb;
  float core = smoothstep(0.18, 0.85, nv); // clear centre, dark refracted rim
  vec3 col = behind * mix(0.10, 1.18, core) + thru * 0.035 + env * F * 0.5 + max(env - 1.2, 0.0) * 0.05;
  col += vec3(0.96, 0.98, 1.0) * pow(max(dot(N, normalize(V + normalize(vec3(-0.55, 0.75, 0.35)))), 0.0), 140.0) * 3.2;
  col += (behind + vec3(0.25, 0.4, 0.5)) * vGlow * core;
  gl_FragColor = vec4(col, 1.0); ${OUT}
}`;
/** Position is a pure function of uTau, so time can stop or run backwards. */
const DROP_VERT = `attribute vec2 aJet; attribute vec4 aSeed; varying vec3 vW; varying vec3 vN; varying float vGlow; uniform float uRate; uniform vec3 uEye; uniform vec3 uHand; uniform float uPush; uniform vec4 uPulse; uniform float uHold; uniform float uT; uniform vec3 uAt;
${FALL}
void main() {
  float c = uTau / T + aSeed.x, id = floor(c), t = fract(c) * T;
  float k = h1(id * 1.7 + aSeed.y * 311.0), k2 = h1(id * 2.3 + aSeed.z * 173.0);
  float v = V0 + G * t, y = TOP - V0 * t - 0.5 * G * t * t;
  float ang = k * 6.2831, sp = (0.02 + 0.09 * k2) * t;
  vec3 at = uAt + vec3(aJet.x * (1.0 + 0.05 * t), 0.0, aJet.y * (1.0 + 0.05 * t)) + vec3(cos(ang) * sp, y, sin(ang) * sp);
  // The rain parts around the cursor: a clear tunnel along the line of sight.
  vec3 rd = normalize(uHand - uEye), rel = at - uEye, off = rel - rd * dot(rel, rd);
  float dl = max(length(off), 0.001), R = 0.62 * uPush * smoothstep(0.0, 0.3, t);
  at += off / dl * (sqrt(dl * dl + R * R) - dl);
  // A shockwave runs out from the cursor when time stops or starts (xyz origin, w seconds).
  vec3 pd = at - uPulse.xyz; float pl = max(length(pd), 0.001), pw = (pl - uPulse.w * 5.5) / 0.45, wave = exp(-pw * pw) * exp(-uPulse.w * 1.3);
  at += pd / pl * wave * 0.28; vGlow = wave * 1.6;
  at.y = max(at.y, 0.03);
  float r = (0.013 + 0.040 * k * k * k) * mix(1.0, 1.35, uHold) * smoothstep(0.0, 0.05, t);
  vec3 n = normalize(position);
  float wob = 0.10 * sin(uT * (5.0 + k * 4.0) + k2 * 30.0) * uHold;
  float ry = r * (1.0 + wob) + abs(v * uRate) * 0.0105, rx = r * (1.0 - wob * 0.5) * mix(0.62, 1.0, uHold);
  vW = at + n * vec3(rx, ry, rx);
  vN = normalize(n / vec3(rx, ry, rx));
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
const SPLASH_VERT = `attribute vec2 aJet; attribute vec4 aSeed; attribute float aN; varying vec3 vW; varying vec3 vN; varying float vGlow; uniform float uHold; uniform vec3 uAt;
${FALL}
void main() {
  vGlow = 0.0;
  float c = uTau / T + aSeed.x, id = floor(c) - 1.0, t = fract(c) * T; // the crown of the drop that just landed
  float k = h1(id * 1.7 + aSeed.y * 311.0), k2 = h1(id * 2.3 + aSeed.z * 173.0), k3 = h1(id * 3.1 + aN * 17.0 + aSeed.w * 77.0);
  float sp0 = (0.02 + 0.09 * k2) * T, a0 = k * 6.2831;
  vec3 at = uAt + vec3(aJet.x * 1.042 + cos(a0) * sp0, 0.0, aJet.y * 1.042 + sin(a0) * sp0);
  float a = (aN + k3) * 1.571, up = 0.9 + 1.5 * k3, out1 = 0.35 + 0.75 * h1(k3 * 9.0 + aN);
  at += vec3(cos(a) * out1 * t, up * t - 0.5 * G * t * t, sin(a) * out1 * t);
  float r = (0.006 + 0.012 * k3) * step(0.0, at.y) * mix(1.0, 1.3, uHold) * step(0.001, t);
  vec3 n = normalize(position); vW = at + n * r; vN = n;
  gl_Position = r <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
const WORLD_VERT = `varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const LIGHT = `uniform vec3 uAt; uniform float uT; uniform float uHold;
vec3 wall(vec2 p) {
  vec2 d = (p - vec2(uAt.x, 2.5)) / vec2(4.6, 3.9);
  float g = exp(-dot(d, d));
  vec2 q = p * vec2(0.42, 0.5) + vec2(uT * 0.03, -uT * 0.07);
  float mist = noise(q) * 0.55 + noise(q * 2.3 + 7.0) * 0.3 + noise(q * 4.9 - uT * 0.05) * 0.15;
  vec3 cool = mix(vec3(0.05, 0.19, 0.32), vec3(0.60, 0.80, 0.92), g * g);
  vec2 e = (p - vec2(uAt.x + 3.6, 0.7)) / vec2(2.8, 1.9);
  return vec3(0.003, 0.005, 0.008) + cool * g * (0.08 + 0.62 * mist) * mix(0.85, 1.2, uHold) + vec3(1.0, 0.44, 0.15) * exp(-dot(e, e)) * (0.12 + 0.4 * mist);
}`;
const BACK_FRAG = `varying vec3 vW; ${NOISE} ${LIGHT} void main() { gl_FragColor = vec4(wall(vW.xy), 1.0); ${OUT} }`;
const FLOOR_FRAG = `varying vec3 vW; uniform sampler2D uMirror; uniform mat4 uMirrorVP; uniform float uTau; ${NOISE} ${LIGHT}
vec2 rings(vec2 p, float cell, float speed, float seed) {
  vec2 g = p / cell, id = floor(g), sum = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 c = id + vec2(i, j); float h = hash(c + seed), q = uTau * speed + h * 9.0, n = floor(q), t = q - n;
    vec2 o = c + 0.5 + 0.7 * (vec2(hash(c + n * 0.37 + seed), hash(c * 1.3 + n * 0.71 + seed)) - 0.5);
    vec2 d = g - o; float l = length(d), x = (l - t * 1.05) * 9.0;
    sum += d / max(l, 0.02) * sin(x * 2.4) * exp(-x * x) * (1.0 - t) * (1.0 - t);
  }
  return sum;
}
void main() {
  vec2 q = vW.xz - uAt.xz; float l = length(q);
  float rain = smoothstep(2.6, 1.1, l);
  vec2 n = (rings(vW.xz, 0.30, 1.9, 1.0) + rings(vW.xz + 4.1, 0.42, 1.5, 5.0)) * rain * 0.16;
  n += vec2(sin(q.x * 3.1 + uTau * 1.7) + sin(l * 7.0 - uTau * 6.0) * q.x / (l + 0.2), sin(q.y * 3.7 - uTau * 1.3) + sin(l * 7.0 - uTau * 6.0) * q.y / (l + 0.2)) * 0.013 * exp(-l * 0.22);
  vec3 V = normalize(cameraPosition - vW), N = normalize(vec3(n.x, 1.0, n.y));
  float F = 0.05 + 0.95 * pow(1.0 - max(dot(N, V), 0.0), 3.6);
  vec4 m = uMirrorVP * vec4(vW, 1.0);
  vec2 uv = m.xy / m.w * 0.5 + 0.5 + n * vec2(0.22, 0.36);
  vec3 refl = mix(textureLod(uMirror, clamp(uv, 0.002, 0.998), 0.6).rgb, textureLod(uMirror, clamp(uv, 0.002, 0.998), 3.0).rgb, 0.3);
  vec3 stone = vec3(0.008, 0.0095, 0.011) * (0.7 + 0.6 * noise(vW.xz * 3.0)) + vec3(0.014, 0.030, 0.042) * exp(-l * l * 0.10);
  vec3 col = stone + refl * clamp(F * 1.25, 0.0, 1.0);
  col += vec3(0.80, 0.92, 1.0) * pow(max(dot(N, normalize(V + normalize(vec3(-0.1, 0.35, -1.0)))), 0.0), 260.0) * 0.9 * exp(-l * 0.3);
  float far = smoothstep(3.0, 7.0, -vW.z);
  gl_FragColor = vec4(mix(col, wall(vec2(vW.x, 0.0)), far), 1.0); ${OUT}
}`;

export interface RainScene {
  /** Freeze time, or let it run. */
  hold(on: boolean): void;
  /** While held: move time by a drag, in CSS px. Left is back. */
  drag(dx: number): void;
  /** The rain parts around this point, in CSS px, until leave(). */
  pointer(x: number, y: number): void;
  leave(): void;
  setSound(on: boolean): void;
  resize(): void;
  destroy(): void;
}

export async function createRainScene(canvas: HTMLCanvasElement, fontFamily: string, reducedMotion: boolean): Promise<RainScene> {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  await loadFont(fontFamily, "Hold the rain");
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  const trash: { dispose(): void }[] = [renderer];
  const keep = <T extends { dispose(): void }>(x: T) => (trash.push(x), x);

  const studio = new THREE.Scene();
  studio.add(new THREE.Mesh(new THREE.SphereGeometry(40, 32, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.012, 0.012, 0.014), side: THREE.BackSide })));
  card(studio, 12, 9, [0, 4, -16], 3.4, "#bfe0f5");
  card(studio, 3, 20, [-15, 4, -5], 6, "#d8eeff");
  card(studio, 2.4, 20, [15, 4, -3], 6, "#ffb27a");
  card(studio, 16, 12, [0, -9, 3], 2.6, "#b9d6e6");
  card(studio, 3, 14, [-11, 4, 12], 1.6, "#cfe4ff");
  card(studio, 8, 3, [4, 15, 9], 2.2, "#eaf3ff");
  const { cube, env } = bakeStudio(renderer, studio, keep);

  const scene = new THREE.Scene();
  scene.environment = env;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.2, 60), mirrorCam = new THREE.PerspectiveCamera();
  const behindRT = keep(new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }));
  const mirrorRT = keep(new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }));
  const U = {
    uTau: { value: 500 }, uT: { value: 0 }, uRate: { value: 1 }, uHold: { value: 0 }, uAt: { value: new THREE.Vector3() }, uPx: { value: new THREE.Vector2(1, 1) },
    uBehind: { value: behindRT.texture }, uMirror: { value: mirrorRT.texture }, uMirrorVP: { value: new THREE.Matrix4() }, uEnv: { value: cube }, uMirrorPass: { value: 0 }, uBend: { value: 0.2 },
    uEye: { value: new THREE.Vector3(0, 2, 10) }, uHand: { value: new THREE.Vector3(0, 2, 0) }, uPush: { value: 0 }, uPulse: { value: new THREE.Vector4(0, 0, 0, 99) },
  };
  const shader = (vertexShader: string, fragmentShader: string) => keep(new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: U }));

  const back = new THREE.Mesh(keep(new THREE.PlaneGeometry(80, 40)), shader(WORLD_VERT, BACK_FRAG));
  back.position.set(0, 12, -7.5);
  const floor = new THREE.Mesh(keep(new THREE.PlaneGeometry(80, 30).rotateX(-Math.PI / 2)), shader(WORLD_VERT, FLOOR_FRAG));
  floor.position.z = 7;
  scene.add(back, floor);

  // Headline.
  const textCanvas = document.createElement("canvas"), E = 480;
  textCanvas.width = 2000;
  textCanvas.height = Math.round(E * 2.1);
  const x = textCanvas.getContext("2d");
  let textW = 1;
  if (x) {
    x.font = `600 ${E}px ${fontFamily}`;
    x.letterSpacing = `${-E * 0.045}px`;
    x.fillStyle = "#fff";
    ["Hold", "the rain"].forEach((t, i) => { x.fillText(t, 4, E * (0.8 + i * 0.93)); textW = Math.max(textW, x.measureText(t).width / E); });
  }
  const textMap = keep(new THREE.CanvasTexture(textCanvas));
  textMap.colorSpace = THREE.SRGBColorSpace;
  textMap.anisotropy = 8;
  const ink = keep(new THREE.MeshBasicMaterial({ map: textMap, transparent: true, alphaTest: 0.02, toneMapped: false, color: new THREE.Color(0.97, 0.99, 1) }));
  const text = new THREE.Mesh(keep(new THREE.PlaneGeometry(2000 / E, 2.1).translate(1000 / E, 0, 0)), ink);
  scene.add(text);

  // JAL "Slim Line" overhead shower: a thin steel plate, a grid of nozzles, a swivel joint.
  const steel = keep(new THREE.MeshPhysicalMaterial({ metalness: 1, color: "#e9ecee", roughness: 0.13, envMapIntensity: 1.25 }));
  const silicone = keep(new THREE.MeshStandardMaterial({ color: "#5d6264", roughness: 0.55, metalness: 0.2 }));
  const shower = new THREE.Group();
  const half = PLATE / 2, c = 0.26, s = new THREE.Shape();
  s.moveTo(-half + c, -half);
  s.lineTo(half - c, -half); s.absarc(half - c, -half + c, c, -Math.PI / 2, 0, false);
  s.lineTo(half, half - c); s.absarc(half - c, half - c, c, 0, Math.PI / 2, false);
  s.lineTo(-half + c, half); s.absarc(-half + c, half - c, c, Math.PI / 2, Math.PI, false);
  s.lineTo(-half, -half + c); s.absarc(-half + c, -half + c, c, Math.PI, Math.PI * 1.5, false);
  const plate = new THREE.Mesh(keep(new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.014, bevelSegments: 4, curveSegments: 20 }).rotateX(Math.PI / 2)), steel);
  plate.position.y = 0.03;
  shower.add(plate);
  const ring = (r0: number, r1: number, h: number, y: number) => { const m = new THREE.Mesh(keep(new THREE.CylinderGeometry(r0, r1, h, 48)), steel); m.position.y = y; shower.add(m); };
  ring(0.17, 0.24, 0.1, 0.1);
  ring(0.17, 0.17, 0.2, 0.25);
  ring(0.13, 0.13, 0.05, 0.37);
  ring(0.105, 0.105, 5, 2.85);
  const jets: [number, number][] = [];
  for (let i = 0; i < GRID; i++) for (let j = 0; j < GRID; j++) jets.push([((i / (GRID - 1)) * 2 - 1) * half * 0.84, ((j / (GRID - 1)) * 2 - 1) * half * 0.84]);
  const tips = new THREE.InstancedMesh(keep(new THREE.CylinderGeometry(0.034, 0.02, 0.05, 12)), silicone, jets.length);
  const m4 = new THREE.Matrix4();
  jets.forEach(([a, b], i) => tips.setMatrixAt(i, m4.makeTranslation(a, -0.03, b)));
  shower.add(tips);
  scene.add(shower);

  const instanced = (base: THREE.BufferGeometry, per: number) => {
    const g = keep(new THREE.InstancedBufferGeometry()), n = jets.length * PER_JET * per;
    g.index = base.index;
    g.setAttribute("position", base.getAttribute("position"));
    const jet = new Float32Array(n * 2), seed = new Float32Array(n * 4), nth = new Float32Array(n);
    let i = 0;
    jets.forEach(([a, b]) => {
      const shift = Math.random();
      for (let k = 0; k < PER_JET; k++) {
        const v = [(k + shift + (Math.random() - 0.5) * 0.7) / PER_JET, Math.random(), Math.random(), Math.random()];
        for (let q = 0; q < per; q++, i++) { jet.set([a, b], i * 2); seed.set(v, i * 4); nth[i] = q; }
      }
    });
    g.setAttribute("aJet", new THREE.InstancedBufferAttribute(jet, 2));
    g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seed, 4));
    g.setAttribute("aN", new THREE.InstancedBufferAttribute(nth, 1));
    g.instanceCount = n;
    return g;
  };
  const drops = new THREE.Mesh(instanced(keep(ball(3)), 1), shader(DROP_VERT, GLASS));
  const splash = new THREE.Mesh(instanced(keep(ball(1)), SPLASH), shader(SPLASH_VERT, GLASS));
  drops.frustumCulled = splash.frustumCulled = false;
  scene.add(drops, splash);

  let held = false, surge = 0, touching = false, k = 0, rate = 1, pending = 0, swing = 0, orbit = 0, turned = 0, sound: ReturnType<typeof createSound> | null = null, soundOn = false, wide = true;
  const pose = (eye: THREE.Vector3, look: THREE.Vector3, textX: number, em: number) => ({ eye, look, textX, em });
  let far = pose(new THREE.Vector3(), new THREE.Vector3(), 0, 1), near = far;
  const aim = new THREE.Vector2(), hand = new THREE.Vector2(), ray = new THREE.Vector3(), drift = new THREE.Vector2(), eye = new THREE.Vector3(), look = new THREE.Vector3();

  function render() {
    // Reflection in the wet floor.
    mirrorCam.copy(camera);
    mirrorCam.position.y = -camera.position.y;
    mirrorCam.up.set(0, 1, 0);
    mirrorCam.lookAt(look.x, -look.y, look.z);
    mirrorCam.updateMatrixWorld();
    U.uMirrorVP.value.multiplyMatrices(mirrorCam.projectionMatrix, mirrorCam.matrixWorldInverse);
    floor.visible = splash.visible = false;
    U.uMirrorPass.value = 1;
    ink.color.setRGB(0.47, 0.49, 0.5);
    renderer.setRenderTarget(mirrorRT);
    renderer.render(scene, mirrorCam);
    ink.color.setRGB(0.97, 0.99, 1);
    U.uMirrorPass.value = 0;
    floor.visible = true;
    // What each drop bends.
    drops.visible = false;
    renderer.setRenderTarget(behindRT);
    renderer.render(scene, camera);
    drops.visible = splash.visible = true;
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
  }

  const loop = createLoop({
    canvas, renderer, render,
    update(dt) {
      U.uT.value += dt;
      const e = (r: number) => 1 - Math.exp(-dt * r);
      k += ((held ? 1 : 0) - k) * e(held ? 3.2 : 4.5);
      const base = reducedMotion ? 0.35 : 1;
      surge *= 1 - e(1.6);
      rate += ((held ? 0.0025 : base + surge) - rate) * e(held ? 7 : 4);
      const step = pending * e(9);
      pending -= step;
      U.uTau.value += rate * dt + step;
      U.uRate.value += ((rate * dt + step) / Math.max(dt, 1e-3) - U.uRate.value) * e(20);
      U.uHold.value = k;
      drift.lerp(aim, e(2.5));
      orbit = held ? orbit + dt : 0;
      if (!held) turned = 0;
      swing += ((reducedMotion ? 0 : 0.34 * Math.sin(orbit * 0.4)) + turned - swing) * e(2.2);
      eye.lerpVectors(far.eye, near.eye, k);
      look.lerpVectors(far.look, near.look, k);
      text.position.x = far.textX + (near.textX - far.textX) * k;
      text.scale.setScalar(far.em + (near.em - far.em) * k);
      const a = swing + drift.x * (reducedMotion ? 0 : 0.05 + 0.1 * k), ox = eye.x - look.x, oz = eye.z - look.z;
      camera.position.set(look.x + ox * Math.cos(a) + oz * Math.sin(a), eye.y - (reducedMotion ? 0 : drift.y * (0.12 + 0.35 * k)), look.z - ox * Math.sin(a) + oz * Math.cos(a));
      camera.position.y = Math.max(0.35, camera.position.y);
      text.position.x += text.position.z * Math.tan(a) * (wide ? 0.6 : 1); // keep the headline in frame as the camera circles
      camera.lookAt(look);
      camera.updateMatrixWorld();
      U.uEye.value.copy(camera.position);
      hand.lerp(aim, e(10));
      ray.set(hand.x, hand.y, 0.5).unproject(camera).sub(camera.position);
      if (ray.z < -1e-3) U.uHand.value.copy(camera.position).addScaledVector(ray, -camera.position.z / ray.z);
      U.uPush.value += ((touching ? 1 : 0) - U.uPush.value) * e(4);
      U.uPulse.value.w += dt;
      sound?.update(soundOn ? Math.min(1, Math.abs(U.uRate.value)) : 0, 1 - Math.min(1, Math.abs(U.uRate.value)));
    },
    onPause: () => sound?.update(0, 0),
    onSize(w, h, px) {
      wide = w / h > 1.05;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      U.uPx.value.copy(px);
      behindRT.setSize(px.x, px.y);
      mirrorRT.setSize(Math.round(px.x * 0.6), Math.round(px.y * 0.6));
      const t = Math.tan(THREE.MathUtils.degToRad(15));
      if (wide) {
        const dist = Math.max(10.6, 17 / camera.aspect), right = dist * t * camera.aspect, z = -2.6, edge = (dist - z) * t * camera.aspect;
        const sx = right * 0.46;
        shower.position.set(sx, HEAD_Y, 0);
        const em = Math.min(2.05, (edge * 1.55) / textW);
        text.position.set(0, 2.62, z);
        far = pose(new THREE.Vector3(0, 1.95, dist), new THREE.Vector3(0, 2.35, 0), -edge * 0.94, em);
        // Closer in, the headline shrinks with the frame so it never crops.
        const d = dist * 0.86, nearEdge = (d - z) * t * camera.aspect, cx = sx - 1.5;
        near = pose(new THREE.Vector3(cx, 1.55, d), new THREE.Vector3(cx, 2.62, 0), cx - nearEdge * 0.9, (em * nearEdge) / edge);
      } else {
        const dist = 13.5, z = -2.6, edge = (dist - z) * t * camera.aspect;
        shower.position.set(0, HEAD_Y, 0);
        const em = (edge * 1.84) / textW;
        text.position.set(0, 2.7, z);
        far = pose(new THREE.Vector3(0, 1.9, dist), new THREE.Vector3(0, 2.0, 0), -edge * 0.92, em);
        const d = 9.4, nearEdge = (d - z) * t * camera.aspect;
        near = pose(new THREE.Vector3(0, 1.6, d), new THREE.Vector3(0, 2.1, 0), -nearEdge * 0.9, (em * nearEdge) / edge);
      }
      U.uAt.value.set(shower.position.x, 0, 0);
    },
  });
  loop.size();
  await warmUp(renderer, scene, camera, behindRT);
  loop.start();
  return {
    hold(on) {
      if (on === held) return;
      held = on;
      if (!on) { pending = 0; surge = reducedMotion ? 0 : 1.1; }
      const h = U.uHand.value;
      if (!reducedMotion) U.uPulse.value.set(h.x, h.y, h.z, 0);
    },
    leave() { touching = false; },
    drag(dx) { if (held) { pending += dx * 0.0032; if (!reducedMotion) turned = THREE.MathUtils.clamp(turned - dx * 0.0009, -0.35, 0.35); } },
    pointer(px, py) { if (!touching && U.uPush.value < 0.05) hand.set((px / canvas.clientWidth) * 2 - 1, 1 - (py / canvas.clientHeight) * 2); touching = true; aim.set((px / canvas.clientWidth) * 2 - 1, 1 - (py / canvas.clientHeight) * 2); },
    setSound(on) { soundOn = on; if (on) { sound ??= createSound(); sound.resume(); } sound?.update(0, 0); },
    resize: loop.size,
    destroy() { loop.stop(); sound?.close(); tips.dispose(); trash.reverse().forEach((t) => t.dispose()); },
  };
}
