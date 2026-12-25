import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import meta from "../jal-3d/galio.json";

export { meta };
export const GALIO_URL = "/jal/galio.bin";

export const FINISHES = [
  { name: "Chrome", color: "#eef2f4", roughness: 0.05 },
  { name: "Black", color: "#34373a", roughness: 0.3 },
  { name: "Gold", color: "#c4a05a", roughness: 0.24 },
  { name: "Rose gold", color: "#c08058", roughness: 0.24 },
];

function part(buffer: ArrayBuffer, m: typeof meta.body) {
  const g = new THREE.BufferGeometry();
  const src = ([at, size]: number[]) => new Uint8Array(buffer, at, size);
  const pos = new Int16Array(m.verts * 4), nor = new Int8Array(m.verts * 4), idx = new Uint16Array(m.count);
  MeshoptDecoder.decodeVertexBuffer(new Uint8Array(pos.buffer), m.verts, 8, src(m.pos));
  MeshoptDecoder.decodeVertexBuffer(new Uint8Array(nor.buffer), m.verts, 4, src(m.nor));
  MeshoptDecoder.decodeIndexBuffer(new Uint8Array(idx.buffer), m.count, 2, src(m.idx));
  g.setAttribute("position", new THREE.BufferAttribute(pos, 4));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 4, true));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

/** Some phones refuse the high-quality graphics mode, so ask again for a plain one before giving up. */
export function createRenderer(canvas: HTMLCanvasElement) {
  try {
    return new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  } catch (error) {
    console.warn("Retrying 3D with simpler settings:", error);
    return new THREE.WebGLRenderer({ canvas, antialias: false });
  }
}

/** A sphere that shares its vertices: the same look for about a sixth of the vertex work. */
export function ball(detail: number) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute("uv");
  g.deleteAttribute("normal");
  const merged = mergeVertices(g, 1e-4);
  merged.setAttribute("normal", merged.getAttribute("position"));
  return merged;
}

/**
 * Compiles shaders in the background, for the screen and for off-screen targets, so the page never freezes.
 * Some phone drivers never report that they are done, so the wait is capped: drawing then finishes the job.
 */
export async function warmUp(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, target: THREE.WebGLRenderTarget) {
  const jobs = [target, null].map((t) => {
    renderer.setRenderTarget(t);
    return renderer.compileAsync(scene, camera);
  });
  let timer = 0;
  const limit = new Promise<void>((resolve) => {
    timer = window.setTimeout(() => {
      console.warn("Shader warm-up timed out; starting anyway");
      resolve();
    }, 2500);
  });
  await Promise.race([Promise.all(jobs), limit]);
  window.clearTimeout(timer);
}

/** The baked Galio. Positions are stored at 4000 per world unit. */
export async function loadGalio() {
  const [r] = await Promise.all([fetch(GALIO_URL), MeshoptDecoder.ready]);
  if (!r.ok) throw new Error("Could not load the tap model");
  const buffer = await r.arrayBuffer();
  return { body: part(buffer, meta.body), lever: part(buffer, meta.lever) };
}

export const loadFont = (family: string, text: string) => document.fonts.load(`600 100px ${family}`, text);

/** Glowing card for a studio environment. Values above 1 are light sources. */
export function card(scene: THREE.Scene, w: number, h: number, at: [number, number, number], power: number, tint = "#ffffff") {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(power), side: THREE.DoubleSide }));
  m.position.set(...at);
  m.lookAt(0, 2, 0);
  scene.add(m);
}

/** Renders a studio to a sharp cube map (for glass) and a blurred one (for metal). */
export function bakeStudio(renderer: THREE.WebGLRenderer, studio: THREE.Scene, keep: <T extends { dispose(): void }>(x: T) => T) {
  const cube = keep(new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }));
  new THREE.CubeCamera(0.1, 100, cube).update(renderer, studio);
  const pmrem = keep(new THREE.PMREMGenerator(renderer));
  return { cube: cube.texture, env: keep(pmrem.fromScene(studio, 0, 0.1, 100)).texture };
}

export interface LoopOptions {
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer;
  /** Advance by dt seconds. Return false when nothing changed, to skip drawing. */
  update(dt: number): boolean | void;
  render(): void;
  /** Called with the drawing-buffer size whenever it changes. */
  onSize(w: number, h: number, px: THREE.Vector2): void;
  onPause?(): void;
}

/** Runs only while visible, and trades resolution for smoothness on slow machines. */
export function createLoop(o: LoopOptions) {
  let raf = 0, prev = 0, visible = true, quality = 1, frames = -10, spent = 0, dirty = 3; // the first frames don't count
  const px = new THREE.Vector2();
  const size = () => {
    const w = Math.max(1, o.canvas.clientWidth), h = Math.max(1, o.canvas.clientHeight);
    o.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75) * quality);
    o.renderer.setSize(w, h, false);
    o.onSize(w, h, o.renderer.getDrawingBufferSize(px));
    dirty = 3;
  };
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const ms = now - prev;
    prev = now;
    if (o.update(Math.min(ms / 1000, 0.05)) !== false) dirty = 2;
    if (dirty <= 0) return;
    dirty--;
    o.render();
    if (ms > 400) return;
    if (++frames <= 0) return;
    spent += ms;
    if (frames < 24) return;
    if (spent / frames > 21 && quality > 0.5) {
      quality = Math.max(0.5, quality * 0.8);
      size();
    }
    frames = spent = 0;
  };
  const run = () => {
    const go = visible && !document.hidden;
    if (go && !raf) {
      prev = performance.now();
      raf = requestAnimationFrame(frame);
    } else if (!go && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
      o.onPause?.();
    }
  };
  const observer = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    run();
  });
  return {
    size,
    start() {
      observer.observe(o.canvas);
      document.addEventListener("visibilitychange", run);
      run();
    },
    stop() {
      cancelAnimationFrame(raf);
      observer.disconnect();
      document.removeEventListener("visibilitychange", run);
    },
  };
}

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const NOISE = `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}`;
