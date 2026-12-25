import * as THREE from "three";
import { createSound } from "../jal/water-engine";
import { FINISHES, ball, loadGalio, meta, loadFont, warmUp, createRenderer } from "../jal-shared/kit";
import { BACK_FRAG, DROP_VERT, FLOOR_FRAG, FULL_VERT, GLASS_FRAG, SIM_FRAG, STREAM_VERT, WATER_FRAG, WATER_VERT, WORLD_VERT } from "./shaders";

const HEADLINE = ["Precision", "in every", "drop"];
const SIM = 320;
const REGION = 14;
const DROPS = 220;
const FULL = 0.85; // water depth, world units (1 unit = 100 px of the product photo)
const FILM = 0.03;
const STEP = 1 / 120;

export interface TapScene {
  setOpen(open: boolean): void;
  setFinish(i: number): void;
  setSound(on: boolean): void;
  pointer(x: number, y: number): void;
  /** True when the point (CSS px) is over the top of the tap. */
  hitsTap(x: number, y: number): boolean;
  resize(): void;
  destroy(): void;
}

/** Photo-studio softboxes. Polished metal is only as good as what it reflects. */
function studio() {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(40, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, vertexShader: "varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: "varying vec3 v; void main(){ float y = normalize(v).y; vec3 c = mix(vec3(0.16,0.21,0.23), vec3(0.62,0.70,0.73), smoothstep(-0.05,0.75,y)); gl_FragColor = vec4(mix(c, vec3(0.035,0.11,0.135), smoothstep(0.02,-0.12,y)),1.0); }",
  })));
  const box = (w: number, h: number, at: [number, number, number], power: number, tint = "#ffffff") => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(...at);
    m.lookAt(0, 2, 0);
    s.add(m);
  };
  box(7, 24, [-15, 3, 7], 5);
  box(3, 24, [14, 3, 9], 6.5, "#e8fbff");
  box(16, 7, [2, 19, 3], 4.5);
  box(2.2, 15, [10, 5, -14], 6, "#9feaf2");
  box(1.6, 13, [-9, 5, -14], 4, "#ffe2c0");
  box(13, 20, [3, 2, 20], 1.3);
  // Black cards beside the lights give polished metal its crisp dark bands.
  box(3.4, 26, [-9.5, 3, 13], 0.004);
  box(2.4, 26, [11.5, 3, 14], 0.004);
  return s;
}

export async function createTapScene(canvas: HTMLCanvasElement, fontFamily: string, reducedMotion: boolean): Promise<TapScene> {
  const renderer = createRenderer(canvas);
  const [galio] = await Promise.all([
    loadGalio(),
    loadFont(fontFamily, HEADLINE.join(" ")),
  ]);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const trash: { dispose(): void }[] = [renderer];
  const keep = <T extends { dispose(): void }>(x: T) => (trash.push(x), x);

  const lights = studio();
  const cube = keep(new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }));
  new THREE.CubeCamera(0.1, 100, cube).update(renderer, lights);
  const pmrem = keep(new THREE.PMREMGenerator(renderer));
  const env = keep(pmrem.fromScene(lights, 0, 0.1, 100));

  const scene = new THREE.Scene();
  scene.environment = env.texture;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 60);
  const mirrorCam = new THREE.PerspectiveCamera();
  const hdr = { type: THREE.HalfFloatType };
  const behindRT = keep(new THREE.WebGLRenderTarget(4, 4, { ...hdr, samples: 2 }));
  const mirrorRT = keep(new THREE.WebGLRenderTarget(4, 4, { ...hdr, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }));

  // Uniform objects shared by reference between materials.
  const U = {
    uT: { value: 0 }, uLevel: { value: 0 }, uSim: { value: null as THREE.Texture | null }, uRegion: { value: new THREE.Vector3(0, 0, REGION) },
    uBehind: { value: behindRT.texture }, uMirror: { value: mirrorRT.texture }, uMirrorVP: { value: new THREE.Matrix4() }, uEnv: { value: cube.texture },
    uPx: { value: new THREE.Vector2(1, 1) }, uHit: { value: new THREE.Vector3() }, uSpread: { value: 0 }, uImpact: { value: 0 }, uMirrorPass: { value: 0 },
    uBg: { value: new THREE.Color(0.0025, 0.017, 0.027) }, uGlow: { value: new THREE.Color(0.010, 0.078, 0.102) }, uGlowAt: { value: new THREE.Vector2() },
    uTapAt: { value: new THREE.Vector2() }, uGloss: { value: 1 }, uNozzle: { value: new THREE.Vector3() }, uFall: { value: new THREE.Vector2() }, uRadius: { value: 0.092 },
  };
  const shader = (vertexShader: string, fragmentShader: string, extra: Record<string, THREE.IUniform> = {}) =>
    keep(new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...U, ...extra } }));
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D = scene) => {
    const o = new THREE.Mesh(keep(g), m);
    o.frustumCulled = false;
    parent.add(o);
    return o;
  };

  const back = mesh(new THREE.PlaneGeometry(70, 40), shader(WORLD_VERT, BACK_FRAG));
  back.position.set(0, 10, -12);
  const floor = mesh(new THREE.PlaneGeometry(70, 30).rotateX(-Math.PI / 2), shader(WORLD_VERT, FLOOR_FRAG));
  floor.position.z = 3;
  const water = mesh(new THREE.PlaneGeometry(40, 24, 260, 156).rotateX(-Math.PI / 2), shader(WATER_VERT, WATER_FRAG));

  // The tap.
  const metal = keep(new THREE.MeshPhysicalMaterial({ metalness: 1, color: FINISHES[0].color, roughness: FINISHES[0].roughness, envMapIntensity: 1.05 }));
  const rubber = keep(new THREE.MeshStandardMaterial({ color: "#0c1012", roughness: 0.55, metalness: 0.3 }));
  const tap = new THREE.Group();
  scene.add(tap);
  mesh(galio.body, metal, tap).scale.setScalar(1 / 4000);
  const lever = new THREE.Group();
  lever.position.set(meta.pivot[0], meta.pivot[1], 0);
  tap.add(lever);
  const leverMesh = mesh(galio.lever, metal, lever);
  leverMesh.scale.setScalar(1 / 4000);
  leverMesh.position.set(-meta.pivot[0], -meta.pivot[1], 0);
  const stem = mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.34, 40), rubber, tap);
  stem.position.set(0.02, 3.5, 0);
  mesh(new THREE.CylinderGeometry(0.135, 0.125, 0.12, 40), rubber, tap).position.set(meta.nozzle[0], meta.nozzle[1] + 0.045, 0);

  // Headline, standing in the room so the water can reflect it.
  const textCanvas = document.createElement("canvas");
  textCanvas.width = 2048;
  textCanvas.height = 1290;
  const ctx = textCanvas.getContext("2d");
  if (ctx) {
    const em = 455;
    ctx.font = `600 ${em}px ${fontFamily}`;
    ctx.letterSpacing = `${-em * 0.045}px`;
    ctx.fillStyle = "#fff";
    HEADLINE.forEach((t, i) => ctx.fillText(t, 4, em * 0.78 + i * em * 0.9));
  }
  const textMap = keep(new THREE.CanvasTexture(textCanvas));
  textMap.colorSpace = THREE.SRGBColorSpace;
  textMap.anisotropy = 8;
  const ink = new THREE.Color(0.92, 0.97, 0.98);
  const titleInk = keep(new THREE.MeshBasicMaterial({ map: textMap, transparent: true, alphaTest: 0.02, color: ink, toneMapped: false }));
  const title = mesh(new THREE.PlaneGeometry(2048 / 455, 1290 / 455).translate(1024 / 455, 645 / 455, 0), titleInk);

  const stream = mesh(new THREE.CylinderGeometry(1, 1, 1, 40, 90, true).translate(0, 0.5, 0), shader(STREAM_VERT, GLASS_FRAG, { uBend: { value: 0.045 } }));
  const drops = new THREE.InstancedMesh(keep(ball(3)), shader(DROP_VERT, GLASS_FRAG, { uBend: { value: 0.02 } }), DROPS);
  drops.frustumCulled = false;
  scene.add(drops);

  // Ripple simulation.
  const simOpt = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  let simA = keep(new THREE.WebGLRenderTarget(SIM, SIM, simOpt));
  let simB = keep(new THREE.WebGLRenderTarget(SIM, SIM, simOpt));
  const pokes = Array.from({ length: 8 }, () => new THREE.Vector4());
  const simU = { uPrev: { value: null as THREE.Texture | null }, uTexel: { value: 1 / SIM }, uPokes: { value: pokes }, uCount: { value: 0 } };
  const simScene = new THREE.Scene();
  simScene.add(new THREE.Mesh(keep(new THREE.PlaneGeometry(2, 2)), keep(new THREE.ShaderMaterial({ vertexShader: FULL_VERT, fragmentShader: SIM_FRAG, uniforms: simU, depthTest: false }))));
  const simCam = new THREE.Camera();
  U.uSim.value = simA.texture;

  const poke = (x: number, z: number, force: number, radius: number) => {
    if (simU.uCount.value > 7) return;
    pokes[simU.uCount.value++].set((x - U.uRegion.value.x) / REGION + 0.5, (z - U.uRegion.value.y) / REGION + 0.5, force, radius / REGION);
  };
  function ripple() {
    simU.uPrev.value = simA.texture;
    renderer.setRenderTarget(simB);
    renderer.render(simScene, simCam);
    renderer.setRenderTarget(null);
    [simA, simB] = [simB, simA];
    U.uSim.value = simA.texture;
    simU.uCount.value = 0;
  }

  // ---- State --------------------------------------------------------------
  let W = 1, H = 1, quality = 1, open = false, openedAt = 0, time = 0, flowing = false, angle = 0, angleV = 0, drain = 0, headV = 0, tailV = 0, dripIn = 2, debt = 0;
  const nozzle = U.uNozzle.value, fall = U.uFall.value; // fall.x = tail, fall.y = head
  let list: { p: THREE.Vector3; v: THREE.Vector3; r: number }[] = [];
  const look = new THREE.Vector3(), eye = new THREE.Vector3(), aim = new THREE.Vector2(), drift = new THREE.Vector2(), last = new THREE.Vector3(1e3, 0, 0);
  const ray = new THREE.Raycaster(), hit = new THREE.Vector3(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0)), clip = new THREE.Plane(new THREE.Vector3(0, 1, 0)), under = new THREE.Plane(new THREE.Vector3(0, -1, 0));
  const goal = { color: new THREE.Color(FINISHES[0].color), roughness: FINISHES[0].roughness };
  let sound: ReturnType<typeof createSound> | null = null, soundOn = false, dirty = 3;
  const wet = () => U.uSpread.value > 0;

  function resize() {
    W = Math.max(1, canvas.clientWidth);
    H = Math.max(1, canvas.clientHeight);
    const wide = W / H > 1.1;
    camera.aspect = W / H;
    if (wide) {
      const dist = Math.max(12.6, 20.2 / camera.aspect);
      const half = Math.tan(THREE.MathUtils.degToRad(15));
      eye.set(0, 3.5, dist);
      look.set(0, 1.72, 0);
      const right = half * dist * camera.aspect;
      tap.position.x = right * 0.94 - 2.15;
      const z = -2.3, edge = half * (dist - z) * camera.aspect, em = Math.min(1.62, (edge + tap.position.x - 0.9) / 4.25);
      title.position.set(-edge * 0.94, 0.1 - em * 0.2, z);
      title.scale.setScalar(em);
    } else {
      eye.set(0, 4.6, 17.5);
      look.set(0, 2.75, 0);
      const right = Math.tan(THREE.MathUtils.degToRad(15)) * 17.5 * camera.aspect;
      tap.position.x = Math.min(0, right * 0.86 - 1.95);
      const em = Math.min((right * 1.78) / 4.4, 1.1);
      // On short phones, lower the headline until it clears the header.
      camera.position.copy(eye);
      camera.lookAt(look);
      camera.updateMatrixWorld();
      camera.updateProjectionMatrix();
      const top = new THREE.Vector3(0, 1 - (2 * 92) / H, 0.5).unproject(camera).sub(eye);
      const highest = eye.y + (top.y * (-2 - eye.z)) / top.z;
      title.position.set(-right * 1.03, Math.min(4.3, highest - em * 2.77), -2);
      title.scale.setScalar(em);
    }
    const x = tap.position.x;
    nozzle.set(x + meta.nozzle[0], meta.nozzle[1], 0);
    if (!flowing) fall.set(nozzle.y, nozzle.y);
    U.uTapAt.value.set(x, 0);
    U.uGlowAt.value.set(x + 0.6, 3.4);
    U.uHit.value.set(nozzle.x, 0, 0);
    U.uRegion.value.set(Math.min(nozzle.x - 2.4, 1.5), -0.5, REGION);
    camera.updateProjectionMatrix();
    size();
  }
  function size() {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75) * quality);
    renderer.setSize(W, H, false);
    renderer.getDrawingBufferSize(U.uPx.value);
    const { x, y } = U.uPx.value;
    behindRT.setSize(Math.round(x * 0.85), Math.round(y * 0.85));
    mirrorRT.setSize(Math.round(x * 0.6), Math.round(y * 0.6));
    dirty = 3;
  }

  function simulate(dt: number) {
    time += dt;
    angleV += (((open ? 0.3 : 0) - angle) * 190 - angleV * 17) * dt;
    angle = Math.max(0, angle + angleV * dt);
    const pouring = open && time - openedAt > 0.16;
    if (pouring && !flowing) { flowing = true; fall.set(nozzle.y, nozzle.y); headV = 1.6; }
    if (pouring) { fall.x = nozzle.y; tailV = 1.2; }
    const level = U.uLevel.value;
    let hitting = false;
    if (flowing) {
      headV += 13 * dt;
      fall.y = Math.max(level - 0.02, fall.y - headV * dt);
      if (!pouring) { tailV += 13 * dt; fall.x -= tailV * dt; }
      hitting = fall.y <= level;
      if (fall.x <= level) { flowing = hitting = false; fall.set(nozzle.y, nozzle.y); }
    }
    U.uImpact.value += ((hitting ? 1 : 0) - U.uImpact.value) * Math.min(1, dt * 8);

    // A puddle spreads across the tiles first, then the room fills.
    if (hitting && open) {
      drain = 0;
      U.uSpread.value = Math.min(26, U.uSpread.value + (0.9 + U.uSpread.value * 0.75) * dt);
      if (level < FILM) U.uLevel.value = Math.min(FILM, level + 0.06 * dt);
      else if (U.uSpread.value > 4) U.uLevel.value = Math.min(FULL, level + 0.17 * Math.min(1, (FULL - level) / 0.12 + 0.02) * dt);
    } else if (!open && !flowing && wet()) {
      drain = Math.min(1, drain + dt * 0.8);
      if (level > FILM) U.uLevel.value = Math.max(FILM, level - 0.34 * drain * dt);
      else {
        U.uSpread.value = Math.max(0, Math.min(U.uSpread.value, 13) - (1.2 + U.uSpread.value * 0.9) * drain * dt);
        if (!wet()) U.uLevel.value = 0;
      }
    }
    if (hitting) {
      if (Math.random() < 0.55) poke(nozzle.x + (Math.random() - 0.5) * 0.12, (Math.random() - 0.5) * 0.12, -0.02 - Math.random() * 0.032, 0.13);
      debt += reducedMotion ? 0 : dt * 75;
      while (debt > 1) {
        debt--;
        const a = Math.random() * Math.PI * 2, s = 0.35 + Math.random() * 1.25;
        if (list.length < DROPS) list.push({ p: new THREE.Vector3(nozzle.x + Math.cos(a) * 0.09, level + 0.03, Math.sin(a) * 0.09), v: new THREE.Vector3(Math.cos(a) * s, 0.9 + Math.pow(Math.random(), 1.8) * 3, Math.sin(a) * s), r: 0.009 + Math.pow(Math.random(), 3) * 0.032 });
      }
    }
    if (!open && !flowing && !reducedMotion && (dripIn -= dt) < 0) {
      dripIn = 3 + Math.random() * 2;
      list.push({ p: nozzle.clone(), v: new THREE.Vector3(), r: 0.042 });
    }
    list = list.filter((d) => {
      d.v.y -= 9.8 * dt;
      d.p.addScaledVector(d.v, dt);
      if (d.v.y > 0 || d.p.y > level) return true;
      if (wet()) poke(d.p.x, d.p.z, -Math.min(0.09, d.r * -d.v.y * 0.42), 0.06 + d.r);
      return false;
    });
    drift.lerp(aim, Math.min(1, dt * 2.6));
    const k = Math.min(1, dt * 5);
    metal.color.lerp(goal.color, k);
    metal.roughness += (goal.roughness - metal.roughness) * k;
  }

  const m4 = new THREE.Matrix4();
  function render() {
    U.uT.value = time % 1000;
    lever.rotation.z = angle;
    stem.position.y = 3.5 + Math.min(1, angle / 0.3) * 0.2; // hidden inside the body when closed
    const level = U.uLevel.value;
    water.visible = wet();
    water.position.y = level;
    stream.visible = flowing;
    drops.count = list.length;
    list.forEach((d, i) => drops.setMatrixAt(i, m4.makeScale(d.r, d.r * (1 + Math.min(0.5, Math.abs(d.v.y) * 0.06)), d.r).setPosition(d.p)));
    drops.instanceMatrix.needsUpdate = true;
    U.uGloss.value = 1;
    camera.position.set(eye.x + drift.x * 0.4, eye.y - drift.y * 0.25, eye.z);
    camera.lookAt(look);
    camera.updateMatrixWorld();

    // 1. What the water reflects: the room from a camera mirrored below the surface.
    mirrorCam.copy(camera);
    mirrorCam.position.y = 2 * level - camera.position.y;
    mirrorCam.up.set(0, 1, 0);
    mirrorCam.lookAt(look.x, 2 * level - look.y, look.z);
    mirrorCam.updateMatrixWorld();
    U.uMirrorVP.value.multiplyMatrices(mirrorCam.projectionMatrix, mirrorCam.matrixWorldInverse);
    const showWater = water.visible;
    floor.visible = water.visible = false;
    U.uMirrorPass.value = 1;
    clip.constant = -level;
    renderer.clippingPlanes = [clip];
    titleInk.color.copy(ink).multiplyScalar(0.5);
    renderer.setRenderTarget(mirrorRT);
    renderer.render(scene, mirrorCam);
    titleInk.color.copy(ink);
    renderer.clippingPlanes = [];
    U.uMirrorPass.value = 0;
    floor.visible = true;

    // 2. Everything behind the water, for refraction.
    const showStream = stream.visible;
    stream.visible = drops.visible = false;
    // Only submerged geometry may bend, or objects above the surface get a ghost edge.
    under.constant = level + 0.02;
    if (showWater && level >= FILM) renderer.clippingPlanes = [under];
    renderer.setRenderTarget(behindRT);
    renderer.render(scene, camera);
    renderer.clippingPlanes = [];

    // 3. The picture.
    stream.visible = showStream;
    drops.visible = true;
    water.visible = showWater;
    const head = fall.y;
    if (head <= level) fall.y = level - 0.3; // run the stream into the water
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
    fall.y = head;
  }

  let raf = 0, prev = 0, owed = 0, visible = true, frames = 0, spent = 0;
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    const ms = now - prev;
    prev = now;
    owed = Math.min(owed + ms / 1000, 0.05);
    const wasWet = wet();
    while (owed >= STEP) {
      simulate(STEP);
      if (wasWet) ripple();
      owed -= STEP;
    }
    const busy = wasWet || flowing || list.length > 0 || Math.abs(angleV) > 0.001 || drift.distanceTo(aim) > 0.002 || Math.abs(metal.roughness - goal.roughness) > 0.001 || Math.abs(metal.color.r - goal.color.r) > 0.002;
    if (busy) dirty = 2;
    if (dirty <= 0) return; // still and dry: cost nothing
    dirty--;
    render();
    sound?.update(soundOn ? U.uImpact.value : 0, U.uLevel.value / FULL);
    // Trade resolution for smoothness on slower machines.
    if (wasWet && ms < 400) {
      frames++;
      spent += ms;
      if (frames >= 40) {
        if (spent / frames > 21 && quality > 0.5) { quality = Math.max(0.5, quality * 0.8); size(); }
        frames = spent = 0;
      }
    }
  }
  const run = () => {
    const go = visible && !document.hidden;
    if (go && !raf) { prev = performance.now(); raf = requestAnimationFrame(frame); }
    else if (!go && raf) { cancelAnimationFrame(raf); raf = 0; sound?.update(0, 0); }
  };
  const observer = new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); });

  resize();
  await warmUp(renderer, scene, camera, behindRT);
  // Compile every shader now, so opening the tap doesn't stutter.
  U.uSpread.value = 1; flowing = true; list = [{ p: new THREE.Vector3(0, -5, 0), v: new THREE.Vector3(), r: 0.01 }];
  ripple(); render();
  U.uSpread.value = 0; flowing = false; list = [];
  observer.observe(canvas);
  document.addEventListener("visibilitychange", run);
  run();

  const project = (x: number, y: number) => { const v = new THREE.Vector3(tap.position.x + x, y, 0).project(camera); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; };
  return {
    setOpen(v) { open = v; openedAt = time; drain = 0; dirty = 3; },
    setFinish(i) { goal.color.set(FINISHES[i].color); goal.roughness = FINISHES[i].roughness; },
    setSound(on) { soundOn = on; if (on) { sound ??= createSound(); sound.resume(); } sound?.update(on ? U.uImpact.value : 0, 0); },
    pointer(x, y) {
      const nx = (x / W) * 2 - 1, ny = 1 - (y / H) * 2;
      if (!reducedMotion) aim.set(nx, ny);
      if (!wet()) return;
      ray.setFromCamera(new THREE.Vector2(nx, ny), camera);
      plane.constant = -U.uLevel.value;
      if (!ray.ray.intersectPlane(plane, hit)) return;
      const moved = Math.min(0.6, hit.distanceTo(last));
      if (moved > 0.03) { poke(hit.x, hit.z, -0.012 - moved * 0.07, 0.16); last.copy(hit); }
    },
    hitsTap(x, y) { const [x0, y0] = project(-0.5, 4.5), [x1, y1] = project(2.3, 3.1); return x > x0 && x < x1 && y > y0 && y < y1; },
    resize,
    destroy() {
      cancelAnimationFrame(raf);
      observer.disconnect();
      document.removeEventListener("visibilitychange", run);
      sound?.close();
      drops.dispose();
      trash.reverse().forEach((t) => t.dispose());
    },
  };
}
