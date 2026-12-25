import { loadFont } from "../jal-shared/font";
import { COPY_FRAG, DROP_FRAG, DROP_VERT, QUAD_VERT, SCENE_FRAG } from "./shaders";

/** Points on the 500px product photo, as fractions of its size. */
const NOZZLE = { x: 353 / 500, y: 120.5 / 500 };
const TAP_BASE = 0.927;
const TAP_RIGHT = 0.786;

const HEADLINE = ["Precision", "in every", "drop"];
const LEVER_OPEN = 0.19; // radians
const MAX_PARTICLES = 320;
const STEP = 1 / 120;

export interface TapLayout {
  tapX: number;
  tapY: number;
  tapSize: number;
}

export interface EngineOptions {
  canvas: HTMLCanvasElement;
  finishes: string[];
  fontFamily: string;
  reducedMotion: boolean;
  onLayout: (layout: TapLayout) => void;
  /** Current height of the water line, in CSS px from the top. */
  onLevel: (y: number) => void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  bubble: boolean;
  life: number;
}

export interface WaterEngine {
  setOpen(open: boolean): void;
  setFinish(index: number): void;
  setSound(on: boolean): void;
  pointer(x: number, y: number): void;
  resize(): void;
  destroy(): void;
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${src}`));
    img.src = src;
  });
}

function buildProgram(gl: WebGL2RenderingContext, vert: string, frag: string) {
  const program = gl.createProgram();
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vert],
    [gl.FRAGMENT_SHADER, frag],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error("Could not create shader");
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader) ?? "Shader failed to compile");
    }
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? "Program failed to link");
  }
  const cache = new Map<string, WebGLUniformLocation | null>();
  const u = (name: string) => {
    if (!cache.has(name)) cache.set(name, gl.getUniformLocation(program, name));
    return cache.get(name) ?? null;
  };
  return { program, u };
}

/** Running-water sound made from filtered noise, so there is no audio file to load. */
export function createSound() {
  const ctx = new AudioContext();
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const band = ctx.createBiquadFilter();
  band.type = "bandpass";
  band.Q.value = 0.55;
  const low = ctx.createBiquadFilter();
  low.type = "lowpass";
  low.frequency.value = 4200;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  source.connect(band).connect(low).connect(gain).connect(ctx.destination);
  source.start();
  return {
    /** `depth` 0..1 lowers the pitch as the water gets deeper. */
    update(volume: number, depth: number) {
      gain.gain.setTargetAtTime(volume * 0.22, ctx.currentTime, 0.12);
      const wobble = Math.random() * 260;
      band.frequency.setTargetAtTime(1700 - depth * 900 + wobble, ctx.currentTime, 0.08);
    },
    resume: () => void ctx.resume(),
    close: () => void ctx.close(),
  };
}

/** Throws if WebGL2 or an asset is unavailable; the caller shows a static fallback. */
export async function createWaterEngine(opts: EngineOptions): Promise<WaterEngine> {
  const { canvas, reducedMotion } = opts;
  const context = canvas.getContext("webgl2", { alpha: false, antialias: false });
  if (!context) throw new Error("WebGL2 is not available");
  const gl: WebGL2RenderingContext = context;

  const [images] = await Promise.all([
    Promise.all(opts.finishes.map(loadImage)),
    loadFont(opts.fontFamily, HEADLINE.join(" ")),
  ]);

  const scene = buildProgram(gl, QUAD_VERT, SCENE_FRAG);
  const copy = buildProgram(gl, QUAD_VERT, COPY_FRAG);
  const drops = buildProgram(gl, DROP_VERT, DROP_FRAG);

  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const dropData = new Float32Array(MAX_PARTICLES * 4);
  const dropBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, dropBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, dropData.byteLength, gl.DYNAMIC_DRAW);

  function texture(min: number, mag: number) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mag);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const tapTextures = images.map((img) => {
    const tex = texture(gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    return tex;
  });
  const textTexture = texture(gl.LINEAR, gl.LINEAR);
  const waveTexture = texture(gl.LINEAR, gl.LINEAR);
  const frameTexture = texture(gl.LINEAR, gl.LINEAR);
  const framebuffer = gl.createFramebuffer();
  const textCanvas = document.createElement("canvas");

  // ---- Layout -------------------------------------------------------------
  let W = 1;
  let H = 1;
  let scale = 1;
  let quality = 1;
  const tap = { x: 0, y: 0, size: 1 };
  const stream = { x: 0, y: 0, r: 1 };
  let fullLevel = 0;
  let dryLevel = 0;
  let level = 0;

  let N = 0;
  let height = new Float32Array(0);
  let velocity = new Float32Array(0);
  let upload = new Float32Array(0);

  function allocate() {
    scale = Math.min(window.devicePixelRatio || 1, 1.75) * quality;
    canvas.width = Math.max(1, Math.round(W * scale));
    canvas.height = Math.max(1, Math.round(H * scale));
    gl.bindTexture(gl.TEXTURE_2D, frameTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, canvas.width, canvas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, frameTexture, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function drawHeadline(wide: boolean) {
    const k = Math.min(window.devicePixelRatio || 1, 2);
    textCanvas.width = Math.round(W * k);
    textCanvas.height = Math.round(H * k);
    const ctx = textCanvas.getContext("2d");
    if (!ctx) return;
    const size = wide ? Math.min(W * 0.116, H * 0.205) : Math.min(W * 0.192, H * 0.115);
    const line = size * 0.93;
    const left = wide ? Math.max(32, W * 0.026) : 20;
    const first = wide ? H * 0.475 - line * 1.5 + size * 0.8 : 92 + size * 0.8;
    ctx.scale(k, k);
    ctx.font = `600 ${size}px ${opts.fontFamily}`;
    ctx.letterSpacing = `${-size * 0.045}px`;
    ctx.fillStyle = "#fff";
    HEADLINE.forEach((text, i) => ctx.fillText(text, left - size * 0.05, first + line * i));
    gl.bindTexture(gl.TEXTURE_2D, textTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, textCanvas);
  }

  function resize() {
    const oldLevel = dryLevel > fullLevel ? (dryLevel - level) / (dryLevel - fullLevel) : 0;
    W = Math.max(1, canvas.clientWidth);
    H = Math.max(1, canvas.clientHeight);
    const wide = W >= 900 && W > H;
    tap.size = wide ? Math.min(H, W * 0.64) : Math.min(W * 1.5, H * 0.68);
    tap.x = wide ? W * 0.955 - tap.size * TAP_RIGHT : W * 0.77 - tap.size * NOZZLE.x;
    tap.y = H + 10 - tap.size * TAP_BASE;
    stream.x = tap.x + tap.size * NOZZLE.x;
    stream.y = tap.y + tap.size * NOZZLE.y;
    stream.r = tap.size * 0.0185;
    fullLevel = Math.max(H * (wide ? 0.5 : 0.64), stream.y + tap.size * 0.12);
    dryLevel = H + 40;
    level = dryLevel - oldLevel * (dryLevel - fullLevel);

    N = Math.max(120, Math.min(480, Math.round(W / 3.4)));
    height = new Float32Array(N);
    velocity = new Float32Array(N);
    upload = new Float32Array(N);

    allocate();
    drawHeadline(wide);
    if (!open && !flowing) fall.head = fall.tail = stream.y;
    opts.onLayout({ tapX: tap.x, tapY: tap.y, tapSize: tap.size });
    opts.onLevel(level);
    dirty = true;
  }

  // ---- Simulation ---------------------------------------------------------
  let open = false;
  let openedAt = 0;
  let flowing = false; // any part of the stream is still in the air
  let time = 0;
  let angle = 0;
  let angleV = 0;
  let impact = 0;
  let drain = 0;
  const fall = { head: 0, headV: 0, tail: 0, tailV: 0 };
  let current = 0;
  let next = 0;
  let wipe = 0;
  let queued: number | null = null;
  let particles: Particle[] = [];
  let splashDebt = 0;
  let bubbleDebt = 0;
  let dripIn = 2.4;
  let dirty = true;
  const last = { x: -1, y: -1 };
  let sound: ReturnType<typeof createSound> | null = null;
  let soundOn = false;

  const cell = (x: number) => Math.max(1, Math.min(N - 2, Math.round((x / W) * N)));
  const surface = (x: number) => level + height[cell(x)];

  function poke(x: number, force: number, width = 2) {
    const c = cell(x);
    for (let i = -width; i <= width; i++) {
      const j = c + i;
      if (j > 0 && j < N - 1) velocity[j] += force * (1 - Math.abs(i) / (width + 1));
    }
  }

  function spawn(p: Particle) {
    if (particles.length < MAX_PARTICLES) particles.push(p);
  }

  function simulate(dt: number) {
    time += dt;

    // Lever springs to its position with a touch of overshoot.
    const goal = open ? LEVER_OPEN : 0;
    angleV += ((goal - angle) * 190 - angleV * 17) * dt;
    angle = Math.max(0, angle + angleV * dt);

    const g = tap.size * 3.1;
    const pouring = open && time - openedAt > 0.16;
    if (pouring && !flowing) {
      flowing = true;
      fall.head = stream.y;
      fall.headV = tap.size * 0.35;
      fall.tail = stream.y;
      fall.tailV = 0;
    }
    if (pouring) {
      fall.tail = stream.y;
      fall.tailV = tap.size * 0.35;
    }
    const top = surface(stream.x);
    let hitting = false;
    if (flowing) {
      fall.headV += g * dt;
      fall.head = Math.min(fall.head + fall.headV * dt, top + 6);
      if (!pouring) {
        fall.tailV += g * dt;
        fall.tail += fall.tailV * dt;
      }
      hitting = fall.head >= top;
      if (fall.tail >= top) {
        flowing = false;
        hitting = false;
        fall.head = fall.tail = stream.y;
      }
    }
    impact += ((hitting ? 1 : 0) - impact) * Math.min(1, dt * 9);

    // Fill, or drain once the last of the stream has landed.
    const range = dryLevel - fullLevel;
    if (hitting && open) {
      drain = 0;
      level = Math.max(fullLevel, level - (range / 5.2) * Math.min(1, (level - fullLevel) / 70 + 0.03) * dt);
    } else if (!open && !flowing && level < dryLevel) {
      drain = Math.min(range / 2.6, drain + range * 0.35 * dt);
      level = Math.min(dryLevel, level + drain * dt);
    }

    // Surface: a row of springs, each pulled by its neighbours.
    if (hitting) {
      const kick = tap.size / 900;
      poke(stream.x + (Math.random() - 0.5) * stream.r * 2, (Math.random() * 1.5 - 0.35) * 0.62 * kick, 3);
    }
    for (let i = 1; i < N - 1; i++) {
      velocity[i] += (height[i - 1] + height[i + 1] - 2 * height[i]) * 0.34 - height[i] * 0.0012;
      velocity[i] *= 0.9935;
    }
    let mean = 0;
    for (let i = 1; i < N - 1; i++) {
      height[i] = Math.max(-42, Math.min(42, height[i] + velocity[i]));
      mean += height[i];
    }
    mean /= N - 2;
    for (let i = 1; i < N - 1; i++) height[i] -= mean * 0.05;
    height[0] = height[1];
    height[N - 1] = height[N - 2];

    // Splash and bubbles.
    if (hitting && !reducedMotion) {
      const s = tap.size / 900;
      splashDebt += dt * 120;
      while (splashDebt > 1) {
        splashDebt--;
        const side = Math.random() < 0.5 ? -1 : 1;
        spawn({
          x: stream.x + side * stream.r * (0.6 + Math.random() * 0.8),
          y: Math.min(top, H) - 2,
          vx: side * (30 + Math.random() * 210) * s,
          vy: -(120 + Math.pow(Math.random(), 1.6) * 470) * s,
          r: (1.2 + Math.pow(Math.random(), 3) * 5.2) * Math.max(s, 0.65),
          bubble: false,
          life: 4,
        });
      }
      bubbleDebt += level < H - 30 ? dt * 42 : 0;
      while (bubbleDebt > 1) {
        bubbleDebt--;
        spawn({
          x: stream.x + (Math.random() - 0.5) * stream.r * 3,
          y: top + 14 + Math.random() * 30,
          vx: (Math.random() - 0.5) * 150 * s,
          vy: (90 + Math.random() * 330) * s,
          r: (1.4 + Math.pow(Math.random(), 2.2) * 6.5) * Math.max(s, 0.65),
          bubble: true,
          life: 5,
        });
      }
    }

    // A closed tap still lets go of the odd drop.
    if (!open && !flowing && !reducedMotion) {
      dripIn -= dt;
      if (dripIn < 0) {
        dripIn = 3 + Math.random() * 2;
        spawn({ x: stream.x, y: stream.y, vx: 0, vy: 0, r: stream.r * 0.36, bubble: false, life: 4 });
      }
    }

    particles = particles.filter((p) => {
      p.life -= dt;
      const y = surface(p.x);
      if (p.bubble) {
        p.vy += (-(60 + p.r * 16) - p.vy) * Math.min(1, dt * 2.6);
        p.vx += Math.sin(time * 6 + p.r * 9) * 90 * dt - p.vx * 1.4 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        return p.life > 0 && p.y > y + 4;
      }
      p.vy += tap.size * 1.75 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.vy > 0 && p.y > y) {
        poke(p.x, Math.min(1.6, p.r * p.vy * 0.0009), 1);
        return false;
      }
      return p.life > 0 && p.y < H + 20;
    });

    // Finish wipe.
    if (next !== current) {
      wipe += dt / 0.85;
      if (wipe >= 1) {
        current = next;
        wipe = 0;
      }
    } else if (queued !== null) {
      if (queued !== current) next = queued;
      queued = null;
    }
  }

  // ---- Drawing ------------------------------------------------------------
  function drawQuad(program: WebGLProgram) {
    const loc = gl.getAttribLocation(program, "aPos");
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function bind(unit: number, tex: WebGLTexture | null, loc: WebGLUniformLocation | null) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(loc, unit);
  }

  function render() {
    const swell = reducedMotion ? 0 : 1;
    for (let i = 0; i < N; i++) {
      const x = (i / N) * W;
      upload[i] =
        height[i] + swell * (1.7 * Math.sin(x * 0.012 + time * 1.1) + 1.1 * Math.sin(x * 0.023 - time * 1.7));
    }

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.useProgram(scene.program);
    bind(3, waveTexture, scene.u("uWave"));
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, N, 1, 0, gl.RED, gl.FLOAT, upload);
    bind(0, textTexture, scene.u("uText"));
    bind(1, tapTextures[current], scene.u("uTapA"));
    bind(2, tapTextures[next], scene.u("uTapB"));
    gl.uniform2f(scene.u("uRes"), W, H);
    gl.uniform1f(scene.u("uScale"), scale);
    gl.uniform1f(scene.u("uT"), time % 1000);
    gl.uniform1f(scene.u("uLevel"), level);
    gl.uniform1f(scene.u("uMix"), wipe * wipe * (3 - 2 * wipe));
    gl.uniform1f(scene.u("uAng"), angle);
    gl.uniform3f(scene.u("uTap"), tap.x, tap.y, tap.size);
    gl.uniform3f(scene.u("uStream"), stream.x, stream.y, stream.r);
    gl.uniform2f(scene.u("uFall"), fall.tail, flowing ? fall.head : -1);
    gl.uniform1f(scene.u("uImpact"), impact);
    drawQuad(scene.program);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(copy.program);
    bind(0, frameTexture, copy.u("uTex"));
    gl.uniform2f(copy.u("uPx"), canvas.width, canvas.height);
    drawQuad(copy.program);

    if (particles.length) {
      particles.forEach((p, i) => dropData.set([p.x, p.y, p.r, p.bubble ? 1 : 0], i * 4));
      gl.useProgram(drops.program);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      bind(0, frameTexture, drops.u("uTex"));
      gl.uniform2f(drops.u("uPx"), canvas.width, canvas.height);
      gl.uniform2f(drops.u("uRes"), W, H);
      gl.uniform1f(drops.u("uScale"), scale);
      const loc = gl.getAttribLocation(drops.program, "aDrop");
      gl.bindBuffer(gl.ARRAY_BUFFER, dropBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, dropData.subarray(0, particles.length * 4));
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.POINTS, 0, particles.length);
    }
  }

  // ---- Loop ---------------------------------------------------------------
  let raf = 0;
  let previous = 0;
  let owed = 0;
  let visible = true;
  let slow = 0;
  let sampled = 0;

  /** Drop the render resolution on machines that can't hold a smooth frame rate. */
  function watchSpeed(ms: number) {
    if (ms > 100) return;
    sampled++;
    if (ms > 21) slow++;
    if (sampled < 50) return;
    if (slow > 25 && quality > 0.5) {
      quality = Math.max(0.5, quality * 0.8);
      allocate();
    }
    sampled = slow = 0;
  }

  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    const ms = now - previous;
    previous = now;
    owed = Math.min(owed + ms / 1000, 0.05);
    while (owed >= STEP) {
      simulate(STEP);
      owed -= STEP;
    }
    const wet = level < dryLevel;
    const busy = wet || flowing || particles.length > 0 || next !== current || Math.abs(angleV) > 0.001;
    if (!busy && !dirty) return; // dry and still: cost nothing
    if (wet) watchSpeed(ms);
    render();
    dirty = busy;
    opts.onLevel(level);
    sound?.update(soundOn ? impact : 0, (dryLevel - level) / (dryLevel - fullLevel));
  }

  function setRunning() {
    const run = visible && !document.hidden;
    if (run && !raf) {
      previous = performance.now();
      raf = requestAnimationFrame(frame);
    } else if (!run && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
      sound?.update(0, 0);
    }
  }

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    setRunning();
  });

  resize();
  observer.observe(canvas);
  document.addEventListener("visibilitychange", setRunning);
  setRunning();

  return {
    setOpen(value) {
      if (value === open) return;
      open = value;
      openedAt = time;
      drain = 0;
      dirty = true;
    },
    setFinish(index) {
      queued = index;
      dirty = true;
    },
    setSound(on) {
      soundOn = on;
      if (on) {
        sound ??= createSound();
        sound.resume();
      }
      sound?.update(on ? impact : 0, 0);
    },
    pointer(x, y) {
      if (last.x >= 0 && level < H) {
        const dx = x - last.x;
        const dy = y - last.y;
        const near = 1 - Math.min(1, Math.abs(y - surface(x)) / 70);
        if (near > 0) {
          const push = dy * 0.09 + Math.min(1.6, Math.abs(dx) * 0.035);
          poke(x, Math.max(-3, Math.min(3, push * near)), 5);
        } else if (!reducedMotion && y > level && Math.hypot(dx, dy) > 9 && Math.random() < 0.4) {
          spawn({ x, y, vx: dx * 4, vy: 0, r: 1.2 + Math.random() * 3.6, bubble: true, life: 5 });
        }
      }
      last.x = x;
      last.y = y;
    },
    resize,
    destroy() {
      cancelAnimationFrame(raf);
      observer.disconnect();
      document.removeEventListener("visibilitychange", setRunning);
      sound?.close();
      [...tapTextures, textTexture, waveTexture, frameTexture].forEach((t) => gl.deleteTexture(t));
      [scene, copy, drops].forEach((p) => gl.deleteProgram(p.program));
      gl.deleteBuffer(quad);
      gl.deleteBuffer(dropBuffer);
      gl.deleteFramebuffer(framebuffer);
    },
  };
}
