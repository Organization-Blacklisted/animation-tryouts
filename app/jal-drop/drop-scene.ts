import * as THREE from "three";
import { MeshSurfaceSampler } from "three/examples/jsm/math/MeshSurfaceSampler.js";
import { FINISHES, NOISE, bakeStudio, card, createLoop, loadFont, loadGalio, meta, smooth, warmUp } from "../jal-shared/kit";

const COUNT = 46000;
const AXIS_X = -0.85; // column position that centres the tap

const OUT = `gl_FragColor.rgb = min(gl_FragColor.rgb, 1.0);\n#include <colorspace_fragment>`;

const BACK_FRAG = `uniform vec2 uPx; uniform float uWarm;
void main() {
  vec2 p = (gl_FragCoord.xy / uPx - vec2(0.5, 0.52)) * vec2(uPx.x / uPx.y, 1.0);
  float d = smoothstep(0.0, 1.05, length(p * vec2(0.8, 1.0)));
  vec3 c = mix(vec3(0.985, 0.995, 1.0), vec3(0.60, 0.755, 0.80), d);
  gl_FragColor = vec4(c, 1.0); ${OUT}
}`;

/** Clear water on white: bright core, dark refracting rim, hard highlights. */
const WATER = `
uniform vec3 uRim;
vec3 waterOn(vec3 N, vec3 V, vec2 uv, vec2 bend) {
  float nv = max(dot(N, V), 0.0);
  vec3 vn = normalize((viewMatrix * vec4(N, 0.0)).xyz);
  vec3 behind = texture2D(uBehind, clamp(uv - vn.xy * bend, 0.002, 0.998)).rgb;
  vec3 col = behind * mix(uRim, vec3(0.90, 0.985, 1.0), smoothstep(0.0, uRim.r > 0.03 ? 0.75 : 0.97, nv));
  vec3 env = textureCube(uEnv, reflect(-V, N)).rgb;
  float F = 0.03 + 0.97 * pow(1.0 - nv, 4.0);
  col = mix(col, min(env, 1.6), F * 0.75) + smoothstep(2.0, 5.0, env) * 0.8;
  return col + vec3(0.0, 0.05, 0.06) * smoothstep(0.2, -0.9, vn.y);
}`;

const DROP_VERT = `uniform float uT; uniform float uWob; varying vec3 vW; varying vec3 vN;
void main() {
  vec3 n = normalize(position), g = vec3(0.0); float d = 0.0;
  vec3 k1 = vec3(2.1, 1.3, 0.7), k2 = vec3(-1.1, 2.7, 1.9), k3 = vec3(3.1, -2.2, 2.6);
  float a1 = 0.034 * uWob, a2 = 0.026 * uWob, a3 = 0.012 * uWob;
  float p1 = dot(k1, n) + uT * 1.5, p2 = dot(k2, n) - uT * 2.0, p3 = dot(k3, n) + uT * 2.9;
  d = a1 * sin(p1) + a2 * sin(p2) + a3 * sin(p3);
  g = a1 * k1 * cos(p1) + a2 * k2 * cos(p2) + a3 * k3 * cos(p3);
  vec4 w = modelMatrix * vec4(n * (1.0 + d), 1.0);
  vW = w.xyz; vN = normalize(mat3(modelMatrix) * (n - (g - dot(g, n) * n)));
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const DROP_FRAG = `uniform sampler2D uBehind; uniform samplerCube uEnv; uniform vec2 uPx; uniform vec2 uBend; varying vec3 vW; varying vec3 vN;
${WATER}
void main() { gl_FragColor = vec4(waterOn(normalize(vN), normalize(cameraPosition - vW), gl_FragCoord.xy / uPx, uBend), 1.0); ${OUT} }`;

/**
 * Every droplet's path is a pure function of uF, so scrolling back un-builds the tap.
 * drop -> vortex around the column -> its own point on the metal.
 */
const PART_VERT = `
attribute vec4 aSeed; uniform mat4 uTap; uniform vec3 uDrop; uniform float uDropR; uniform float uF; uniform float uT; uniform float uPxH; uniform float uReveal;
varying vec3 vC; varying float vR;
void main() {
  vec3 goal = (uTap * vec4(position, 1.0)).xyz;
  vec2 axis = uTap[3].xz;
  vec4 s = aSeed;
  float a = smoothstep(0.0, 0.24, uF - s.x * 0.07);
  float start = 0.30 + 0.40 * position.y / 4.15 + s.x * 0.10;
  float b = smoothstep(start, start + 0.20, uF);

  float th = s.y * 6.2831, ph = acos(2.0 * s.z - 1.0);
  vec3 ball = uDrop + uDropR * 0.93 * pow(s.w, 0.33) * vec3(sin(ph) * cos(th), cos(ph), sin(ph) * sin(th));

  vec2 g2 = goal.xz - axis;
  float gr = length(g2), ga = atan(g2.y, g2.x);
  float h = -0.1 + 5.0 * s.w;
  float arm = floor(s.y * 3.0) / 3.0 * 6.2831;                    // three spiral arms
  float spin = arm + h * 0.75 + (s.z - 0.5) * 1.5 + uF * 8.0 + uT * 0.22;
  float r = 1.0 + 1.5 * pow(s.z, 1.5) + 0.35 * sin(h * 2.2 + uT * 0.6) + 1.3 * (1.0 - a);
  float e = b * b * (3.0 - 2.0 * b);
  float ang = ga + (1.0 - e) * (spin - ga);
  float rad = mix(r, gr, e);
  vec3 swirl = vec3(axis.x + cos(ang) * rad, mix(h, goal.y, e), axis.y + sin(ang) * rad);
  vec3 p = mix(ball, swirl, a);
  p.y += sin(a * 3.1416) * 0.35 * (s.x - 0.3);

  float size = 0.012 + 0.075 * pow(s.x * s.z, 2.2);
  size = mix(size, 0.026, e);
  size *= smoothstep(0.0, 0.035, uF);
  size *= 1.0 - smoothstep(0.02, 0.30, uReveal - goal.y) * step(0.5, e);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  vC = p; vR = size;
  gl_Position = size < 0.0008 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
  gl_PointSize = max(1.0, size * projectionMatrix[1][1] * uPxH / gl_Position.w);
}`;
const PART_FRAG = `uniform sampler2D uBehind; uniform samplerCube uEnv; uniform vec2 uPx; varying vec3 vC; varying float vR;
${WATER}
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0; float r2 = dot(c, c);
  float al = 1.0 - smoothstep(0.80, 1.0, r2);
  if (al < 0.02) discard;
  vec3 n = vec3(c.x, -c.y, sqrt(max(0.0, 1.0 - r2)));
  vec3 N = normalize((vec4(n, 0.0) * viewMatrix).xyz);
  gl_FragColor = vec4(waterOn(N, normalize(cameraPosition - vC), gl_FragCoord.xy / uPx, vec2(0.05)), al); ${OUT}
}`;

const SHADOW_FRAG = `varying vec2 vUv; uniform float uA; void main() { vec2 p = vUv * 2.0 - 1.0; float d = length(p);
  float a = (0.42 * exp(-d * d * 26.0) + 0.20 * exp(-d * d * 5.0)) * smoothstep(1.0, 0.7, d); gl_FragColor = vec4(0.02, 0.12, 0.17, a * uA); }`;

// Scroll position -> camera. [p, eye, target, tap rotation]
type Key = [number, [number, number, number], [number, number, number], number];
const WIDE: Key[] = [
  [0, [0, 2.05, 11], [0, 2.05, 0], 0],
  [0.12, [0, 2.1, 11.4], [0, 2.1, 0], 0],
  [0.42, [0.9, 2.5, 11.2], [0.75, 2.1, 0], -0.25],
  [0.54, [1.0, 2.3, 10.4], [1.25, 2.12, 0], 0.3],
  [0.64, [3.0, 4.9, 6.2], [0.3, 3.1, 0], -0.55],
  [0.73, [2.7, 4.7, 6.0], [0.3, 3.05, 0], -0.75],
  [0.88, [0, 3.3, 16.4], [0, 2.75, 0], -0.32],
  [1, [0, 3.1, 15.6], [0, 2.75, 0], -0.12],
];
const TALL: Key[] = [
  [0, [0, 2.05, 13], [0, 2.05, 0], 0],
  [0.12, [0, 2.1, 14], [0, 2.1, 0], 0],
  [0.42, [0.6, 2.8, 15], [0, 2.3, 0], -0.25],
  [0.54, [-0.6, 3.0, 14.4], [0, 2.65, 0], 0.35],
  [0.64, [2.8, 5.0, 9.6], [-0.2, 3.3, 0], -0.55],
  [0.73, [2.5, 4.8, 9.4], [-0.2, 3.3, 0], -0.75],
  [0.88, [0, 4.6, 22], [0, 2.5, 0], -0.32],
  [1, [0, 4.3, 21.4], [0, 2.5, 0], -0.12],
];

export interface DropScene {
  /** 0..1 through the page. */
  scroll(p: number): void;
  pointer(x: number, y: number): void;
  resize(): void;
  destroy(): void;
}

export async function createDropScene(canvas: HTMLCanvasElement, fontFamily: string, reducedMotion: boolean): Promise<DropScene> {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  const [galio] = await Promise.all([loadGalio(), loadFont(fontFamily, "One drop")]);
  renderer.toneMapping = THREE.NeutralToneMapping;
  const trash: { dispose(): void }[] = [renderer];
  const keep = <T extends { dispose(): void }>(x: T) => (trash.push(x), x);
  keep(galio.body);
  keep(galio.lever);

  // White cyclorama. On white, black cards are what draw the metal's shape.
  const studio = new THREE.Scene();
  studio.add(new THREE.Mesh(new THREE.SphereGeometry(40, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: "varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: "varying vec3 v; void main(){ float y = normalize(v).y; gl_FragColor = vec4(mix(vec3(0.42,0.53,0.57), vec3(0.98,1.0,1.0), smoothstep(-0.35,0.5,y)),1.0); }",
  })));
  card(studio, 6, 26, [-14, 3, 9], 5);
  card(studio, 3, 26, [13, 3, 11], 6);
  card(studio, 14, 6, [2, 19, 4], 4);
  card(studio, 4.2, 28, [-8.6, 3, 14], 0.015);
  card(studio, 2.6, 28, [9.6, 3, 15], 0.015);
  card(studio, 5, 28, [-17, 3, -5], 0.02, "#0f5a70");
  card(studio, 5, 28, [17, 3, -4], 0.02, "#0f5a70");
  const { cube, env } = bakeStudio(renderer, studio, keep);

  const scene = new THREE.Scene();
  scene.environment = env;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.3, 60);
  const behindRT = keep(new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }));
  const U = {
    uT: { value: 0 }, uF: { value: 0 }, uWarm: { value: 0 }, uWob: { value: 1 }, uPx: { value: new THREE.Vector2(1, 1) }, uPxH: { value: 1 }, uBehind: { value: behindRT.texture }, uEnv: { value: cube },
    uBend: { value: new THREE.Vector2(0.2, 0.2) }, uRim: { value: new THREE.Color(0.05, 0.36, 0.47) }, uTap: { value: new THREE.Matrix4() }, uDrop: { value: new THREE.Vector3() }, uDropR: { value: 0.5 },
  };
  const reveal = FINISHES.map(() => ({ value: -1 }));

  const back = new THREE.Mesh(keep(new THREE.PlaneGeometry(2, 2)), keep(new THREE.ShaderMaterial({ vertexShader: "void main(){ gl_Position = vec4(position.xy, 0.9999, 1.0); }", fragmentShader: BACK_FRAG, uniforms: U, depthWrite: false })));
  back.frustumCulled = false;
  back.renderOrder = -10;
  scene.add(back);

  // "One dr●p": the water drop is the letter o.
  const textCanvas = document.createElement("canvas");
  const textMap = keep(new THREE.CanvasTexture(textCanvas));
  textMap.colorSpace = THREE.SRGBColorSpace;
  textMap.anisotropy = 8;
  const textMat = keep(new THREE.MeshBasicMaterial({ map: textMap, transparent: true, toneMapped: false, depthWrite: false }));
  const text = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1)), textMat);
  scene.add(text);
  const drop = new THREE.Mesh(keep(new THREE.IcosahedronGeometry(1, 24)), keep(new THREE.ShaderMaterial({ vertexShader: DROP_VERT, fragmentShader: DROP_FRAG, uniforms: U })));
  scene.add(drop);
  const home = new THREE.Vector3();
  let homeR = 0.5;

  function drawText(wide: boolean) {
    const E = 400, x = textCanvas.getContext("2d");
    if (!x) return;
    const style = () => { x.font = `600 ${E}px ${fontFamily}`; x.letterSpacing = `${-E * 0.045}px`; x.fillStyle = "#09304c"; };
    style();
    const lead = wide ? "One dr" : "dr", lw = x.measureText(lead).width, pw = x.measureText("p").width, o = E * 0.55;
    const width = lw + o + pw + E * 0.05, line = E * 0.95, height = E * (wide ? 1.25 : 2.2), base = E * (wide ? 0.9 : 1.85);
    textCanvas.width = Math.ceil(width);
    textCanvas.height = Math.ceil(height);
    style();
    if (!wide) x.fillText("One", 0, base - line);
    x.fillText(lead, 0, base);
    x.fillText("p", lw + o, base);
    textMap.dispose();
    textMap.needsUpdate = true;
    const k = wide ? WIDE : TALL, fit = 2 * k[0][1][2] * Math.tan(THREE.MathUtils.degToRad(15)) * camera.aspect;
    const em = Math.min(wide ? 2.75 : 9, (fit * (wide ? 0.86 : 0.84)) / (width / E));
    text.scale.set((width / E) * em, (height / E) * em, 1);
    const cy = k[0][2][1];
    text.position.set(0, cy, -0.02);
    // Centre of the missing o, half an x-height above the baseline.
    home.set(((lw + o * 0.5 - E * 0.012) / E) * em - text.scale.x / 2, cy + text.scale.y / 2 - ((base - E * 0.252) / E) * em, 0);
    homeR = 0.262 * em;
  }

  // Taps.
  const makeMetal = (i: number) => {
    const m = keep(new THREE.MeshPhysicalMaterial({ metalness: 1, color: FINISHES[i].color, roughness: FINISHES[i].roughness }));
    m.onBeforeCompile = (s) => {
      s.uniforms.uReveal = reveal[i];
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp;").replace("#include <project_vertex>", "#include <project_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vWp; uniform float uReveal;${NOISE}`)
        .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\nfloat rv = uReveal + 0.16 * (noise(vWp.xz * 9.0 + vWp.y * 3.0) - 0.5) - vWp.y; if (rv < 0.0) discard;")
        .replace("#include <opaque_fragment>", "outgoingLight = mix(outgoingLight, vec3(0.55, 0.93, 1.0), 0.75 * exp(-rv * 16.0));\n#include <opaque_fragment>");
    };
    return m;
  };
  const rubber = keep(new THREE.MeshStandardMaterial({ color: "#14191c", roughness: 0.5, metalness: 0.3 }));
  const nozzleGeo = keep(new THREE.CylinderGeometry(0.135, 0.125, 0.12, 32));
  const shadowGeo = keep(new THREE.PlaneGeometry(4.2, 2.6).rotateX(-Math.PI / 2));
  const taps = FINISHES.map((_, i) => {
    const g = new THREE.Group(), metal = makeMetal(i);
    for (const geo of [galio.body, galio.lever]) {
      const m = new THREE.Mesh(geo, metal);
      m.scale.setScalar(1 / 4000);
      m.frustumCulled = false;
      g.add(m);
    }
    const nozzle = new THREE.Mesh(nozzleGeo, rubber);
    nozzle.position.set(meta.nozzle[0], meta.nozzle[1] + 0.045, 0);
    g.add(nozzle);
    // The model continues below the deck; hide that part.
    const uA = { value: 0 };
    const shadow = new THREE.Mesh(shadowGeo, keep(new THREE.ShaderMaterial({ vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }", fragmentShader: SHADOW_FRAG, uniforms: { uA }, transparent: true, depthWrite: false })));
    shadow.position.y = 0.001;
    scene.add(g, shadow);
    return { g, nozzle, shadow, uA };
  });
  const deck = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  renderer.clippingPlanes = [deck];

  // Droplet targets: evenly spread over the tap's surface.
  const pos = new Float32Array(COUNT * 3), seed = new Float32Array(COUNT * 4), v = new THREE.Vector3();
  const samplers = [galio.body, galio.lever].map((g) => new MeshSurfaceSampler(new THREE.Mesh(g)).build());
  for (let i = 0; i < COUNT; i++) {
    do samplers[i % 5 === 0 ? 1 : 0].sample(v); while (v.y < 0);
    pos.set([v.x / 4000, v.y / 4000, v.z / 4000], i * 3);
    seed.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
  }
  const pg = keep(new THREE.BufferGeometry());
  pg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  pg.setAttribute("aSeed", new THREE.BufferAttribute(seed, 4));
  const points = new THREE.Points(pg, keep(new THREE.ShaderMaterial({ vertexShader: PART_VERT, fragmentShader: PART_FRAG, uniforms: { ...U, uReveal: reveal[0], uRim: { value: new THREE.Color(0.004, 0.17, 0.27) } }, alphaToCoverage: true })));
  points.frustumCulled = false;
  scene.add(points);

  let target = 0, p = -1, time = 0, intro = 0, wide = true;
  const aim = new THREE.Vector2(), drift = new THREE.Vector2(), eye = new THREE.Vector3(), look = new THREE.Vector3(), a3 = new THREE.Vector3();

  function pose() {
    const keys = wide ? WIDE : TALL;
    let i = 0;
    while (i < keys.length - 2 && p > keys[i + 1][0]) i++;
    const [k, n] = [keys[i], keys[i + 1]], t = smooth(k[0], n[0], p);
    eye.set(...k[1]).lerp(a3.set(...n[1]), t);
    look.set(...k[2]).lerp(a3.set(...n[2]), t);
    const line = smooth(0.74, 0.88, p), turn = k[3] + (n[3] - k[3]) * t;
    camera.position.set(eye.x + drift.x * 0.45, eye.y - drift.y * 0.22, eye.z);
    camera.lookAt(look);

    const f = smooth(0.0, 1, (p - 0.05) / 0.41) * 0.35 + Math.min(1, Math.max(0, (p - 0.05) / 0.41)) * 0.65;
    U.uF.value = f * 1.08;
    reveal[0].value = -0.3 + Math.max(0, (U.uF.value - 0.6) / 0.44) * 4.9;
    taps.forEach((tap, j) => {
      const slot = wide ? -5.05 + j * 2.8 : -2.15 + j * 1.0;
      tap.g.position.set(AXIS_X + (slot - AXIS_X) * line, 0, wide ? 0 : j * -1.3 * line);
      tap.g.rotation.y = turn + (reducedMotion ? 0 : Math.sin(time * 0.5 + j * 0.7) * 0.05 * line);
      if (j) reveal[j].value = -0.3 + smooth(0.73 + j * 0.03, 0.85 + j * 0.03, p) * 5;
      tap.g.visible = reveal[j].value > -0.2;
      tap.nozzle.visible = reveal[j].value > meta.nozzle[1];
      tap.uA.value = Math.min(1, Math.max(0, reveal[j].value + 0.3) / 2);
      tap.shadow.position.set(tap.g.position.x + 0.25, 0.001, tap.g.position.z);
      tap.shadow.visible = tap.uA.value > 0;
      tap.g.updateMatrixWorld();
    });
    U.uTap.value.copy(taps[0].g.matrixWorld);

    const gone = smooth(0.0, 0.1, U.uF.value);
    const bob = reducedMotion ? 0 : Math.sin(time * 1.3) * 0.02;
    const fallIn = Math.max(0, 1 - intro) ** 3;
    drop.position.set(home.x, home.y + bob + fallIn * 4.5, 0.05);
    const s = homeR * (1 - gone);
    drop.scale.set(s * (1 - 0.12 * fallIn), s * (1 + 0.25 * fallIn), s);
    drop.visible = gone < 1;
    U.uWob.value = (reducedMotion ? 0 : 1) * (0.7 + 2.6 * Math.exp(-Math.max(0, intro * 1.2 - 1.0) * 9) * smooth(0.6, 0.95, intro) + 5 * smooth(0.0, 0.04, U.uF.value));
    U.uDrop.value.copy(drop.position);
    U.uDropR.value = homeR;
    points.visible = U.uF.value > 0.001 && reveal[0].value < 4.5;
    textMat.opacity = 1 - smooth(0.02, 0.2, U.uF.value);
    text.visible = textMat.opacity > 0.01;
  }

  function render() {
    U.uT.value = time;
    camera.updateMatrixWorld();
    const [d, q] = [drop.visible, points.visible];
    // Water bends whatever is behind it, so draw that first.
    if (d || q) {
      drop.visible = points.visible = false;
      renderer.setRenderTarget(behindRT);
      renderer.render(scene, camera);
      drop.visible = d;
      points.visible = q;
    }
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
  }

  const loop = createLoop({
    canvas, renderer, render,
    update(dt) {
      time += dt;
      intro = reducedMotion ? 1 : Math.min(2, intro + dt * 0.8);
      const old = p;
      p = p < 0 || reducedMotion ? target : p + (target - p) * Math.min(1, dt * 5.5);
      if (!reducedMotion) drift.lerp(aim, Math.min(1, dt * 2.5));
      pose();
      return !reducedMotion || old !== p;
    },
    onSize(w, h, px) {
      wide = w / h > 1.05;
      camera.aspect = w / h;
      camera.fov = wide ? Math.min(48, 30 * Math.max(1, 1.45 / camera.aspect)) : 30;
      camera.updateProjectionMatrix();
      U.uPx.value.copy(px);
      U.uPxH.value = px.y;
      behindRT.setSize(px.x, px.y);
      pg.setDrawRange(0, wide ? COUNT : 30000); // a phone shows the tap smaller, so it needs fewer
      drawText(wide);
      const k = (homeR / (2 * (wide ? 11 : 13) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)))) * 1.9;
      U.uBend.value.set(k / camera.aspect, k);
    },
  });
  loop.size();
  // Compile everything up front so the first scroll doesn't stutter.
  await warmUp(renderer, scene, camera, behindRT);
  p = 0.3; pose(); taps.forEach((t) => (t.g.visible = true)); render();
  p = -1;
  loop.start();
  return {
    scroll(x) { target = Math.min(1, Math.max(0, x)); },
    pointer(x, y) { aim.set((x / canvas.clientWidth) * 2 - 1, 1 - (y / canvas.clientHeight) * 2); },
    resize: loop.size,
    destroy() { loop.stop(); trash.reverse().forEach((t) => t.dispose()); },
  };
}
