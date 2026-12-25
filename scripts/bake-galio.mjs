// Bakes public/jal/galio.bin: a 3D Galio inflated from the product photo's outline.
// Run: node scripts/bake-galio.mjs
import { writeFileSync } from "node:fs";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";
import { edgeTable, triTable } from "three/examples/jsm/objects/MarchingCubes.js";

const R = 2; // field samples per photo px
const X0 = 90, Y0 = 20, WPX = 330, HPX = 580;
const W = WPX * R, H = HPX * R;
const { data } = await sharp("public/jal/galio-chrome.webp").resize(500 * R, 500 * R).ensureAlpha().extractChannel(3).raw().toBuffer({ resolveWithObject: true });
const SKEW = 0.062; // the photo leans; stand the column upright
const alpha = (x, y) => { // photo px, bilinear
  const u = x * R, v = y * R, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, S = 500 * R;
  if (i < 0 || j < 0 || i >= S - 1 || j >= S - 1) return 0;
  const a = (p, q) => data[q * S + p];
  return (a(i, j) * (1 - f) + a(i + 1, j) * f) * (1 - g) + (a(i, j + 1) * (1 - f) + a(i + 1, j + 1) * f) * g;
};
const seam = (x) => 88 - (x - 142) * 0.0606;
const unskew = (x, y) => x - (y - 90) * SKEW;

function maskFor(part) {
  const m = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const X = X0 + i / R, y = Y0 + j / R, x = unskew(X, y);
    const isLever = x < 208 ? y < seam(x) : y < 84;
    let on;
    if (part === "lever") on = isLever ? alpha(x, y) > 127 : x > 143 && x < 206 && y < seam(x) + 45;
    else if (y > 452) { const x2 = unskew(X, 452); on = alpha(x2, 452) > 127; }
    else on = isLever ? x > 143 && x < 207 && y > seam(x) - 45 : alpha(x, y) > 127;
    m[j * W + i] = on ? 1 : 0;
  }
  return m;
}
// Poisson inflation: laplacian(h) = -2 gives h = w^2 - u^2 across a strip, i.e. round sections.
function inflate(m) {
  const h = new Float32Array(W * H), w = 1.97, src = 2 / (R * R);
  for (let it = 0; it < 900; it++) for (let c = 0; c < 2; c++) for (let j = 1; j < H - 1; j++) for (let i = 1 + ((j + c) & 1); i < W - 1; i += 2) {
    const q = j * W + i; if (!m[q]) continue;
    h[q] += w * ((h[q - 1] + h[q + 1] + h[q - W] + h[q + W] + src) / 4 - h[q]);
  }
  // Continue the slope outside so the surface crosses zero cleanly, then smooth pixel steps away.
  let cur = m.slice(); const f = h.slice();
  for (let k = 0; k < 14; k++) { const nx = cur.slice(); for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const q = j * W + i; if (cur[q]) continue; let s = 0, n = 0; for (const d of [-1, 1, -W, W]) if (cur[q + d]) { s += Math.min(f[q + d], 0) ; n++; } if (n) { f[q] = s / n - 9; nx[q] = 1; } } cur = nx; }
  for (let q = 0; q < W * H; q++) if (!cur[q]) f[q] = -140;
  let a = f, b = new Float32Array(W * H);
  for (let p = 0; p < 26; p++) { for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const q = j * W + i; b[q] = (a[q] * 4 + 2 * (a[q - 1] + a[q + 1] + a[q - W] + a[q + W]) + a[q - W - 1] + a[q - W + 1] + a[q + W - 1] + a[q + W + 1]) / 16; } [a, b] = [b, a]; }
  // The column is straight, so smooth it hard along its length: chrome shows every ridge.
  for (let p = 0; p < 500; p++) { b.set(a); for (let j = 1; j < H - 1; j++) { const k = ss(150, 215, Y0 + j / R); if (k > 0) for (let i = 0; i < W; i++) { const q = j * W + i; a[q] = b[q] + k * ((b[q - W] + 2 * b[q] + b[q + W]) / 4 - b[q]); } } }
  return a;
}
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const depth = { body: (x) => 1 + 0.75 * ss(195, 275, x) - 0.25 * ss(330, 390, x), lever: (x) => 1 + 1.35 * ss(190, 250, x) };

function bake(part) {
  const h = inflate(maskFor(part));
  const samp = (x, y) => { const u = Math.min(W - 2.01, Math.max(0, (x - X0) * R)), v = Math.min(H - 2.01, Math.max(0, (y - Y0) * R)), i = u | 0, j = v | 0, f = u - i, g = v - j, q = j * W + i; return (h[q] * (1 - f) + h[q + 1] * f) * (1 - g) + (h[q + W] * (1 - f) + h[q + W + 1] * f) * g; };
  const F = (x, y, z) => {
    const s = depth[part](x), a = samp(x, y) - (z / s) ** 2;
    const c = (part === "lever" ? seam(x) - 0.45 - y : y - seam(x) - 0.45) * 40;
    const k = 26, t = Math.max(0, Math.min(1, 0.5 + (c - a) / (2 * k))); // softened edge at the joint
    return c * (1 - t) + a * t - k * t * (1 - t);
  };
  const D = part === "lever" ? 1.6 : 2, x0 = 108, y0 = 34, z0 = -56;
  const nx = Math.ceil(300 / D), ny = Math.ceil((part === "lever" ? 70 : 545) / D), nz = Math.ceil(112 / D);
  const val = new Float32Array(nx * ny * nz), id = (i, j, k) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) val[id(i, j, k)] = F(x0 + i * D, y0 + j * D, z0 + k * D);
  const pos = [], nor = [], idx = [], seen = new Map();
  const C = [[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]], E = [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
  const vert = (a, b) => {
    const A = id(...a), B = id(...b), key = A < B ? A * 8e6 + B : B * 8e6 + A;
    if (seen.has(key)) return seen.get(key);
    const t = val[A] / (val[A] - val[B]), p = [0, 1, 2].map((n) => [x0, y0, z0][n] + (a[n] + (b[n] - a[n]) * t) * D), e = 0.9;
    const g = [F(p[0]-e,p[1],p[2])-F(p[0]+e,p[1],p[2]), F(p[0],p[1]-e,p[2])-F(p[0],p[1]+e,p[2]), F(p[0],p[1],p[2]-e)-F(p[0],p[1],p[2]+e)], l = Math.hypot(...g) || 1;
    pos.push(p[0], p[1], p[2]); nor.push(g[0] / l, g[1] / l, g[2] / l);
    const n = pos.length / 3 - 1; seen.set(key, n); return n;
  };
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const c = C.map(([a, b, d]) => [i + a, j + b, k + d]); let bits = 0;
    c.forEach((p, n) => { if (val[id(...p)] < 0) bits |= 1 << n; });
    if (!edgeTable[bits]) continue;
    for (let t = bits * 16; triTable[t] !== -1; t += 3) {
      const v = [0, 1, 2].map((n) => { const [a, b] = E[triTable[t + n]]; return vert(c[a], c[b]); });
      // Orient by the stored normals (y is flipped on export).
      const [a, b, d] = v.map((q) => [pos[q * 3], -pos[q * 3 + 1], pos[q * 3 + 2]]);
      const u = b.map((q, n) => q - a[n]), w = d.map((q, n) => q - a[n]);
      const cr = [u[1]*w[2]-u[2]*w[1], u[2]*w[0]-u[0]*w[2], u[0]*w[1]-u[1]*w[0]], q = v[0] * 3;
      if (cr[0] * nor[q] - cr[1] * nor[q + 1] + cr[2] * nor[q + 2] < 0) v.reverse();
      idx.push(...v);
    }
  }
  return { pos, nor, idx };
}
// World units: 100 photo px = 1. Origin: column centre at the deck. Stored at 1/4000.
const OX = 178, OY = 463, parts = [], meta = {};
let off = 0; const push = (arr) => { const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength); parts.push(b); const o = off; off += b.length; const pad = (4 - (off % 4)) % 4; parts.push(Buffer.alloc(pad)); off += pad; return o; };
for (const name of ["body", "lever"]) {
  const m = bake(name), n = m.pos.length / 3;
  const p = new Int16Array(n * 4), q = new Int8Array(n * 4);
  for (let i = 0; i < n; i++) { p[i*4] = Math.round((m.pos[i*3] - OX) * 40); p[i*4+1] = Math.round((OY - m.pos[i*3+1]) * 40); p[i*4+2] = Math.round(m.pos[i*3+2] * 40); q[i*4] = m.nor[i*3] * 127; q[i*4+1] = -m.nor[i*3+1] * 127; q[i*4+2] = m.nor[i*3+2] * 127; }
  // Drop triangles that flat areas don't need. Weighing the normals keeps the reflections intact.
  await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  MeshoptSimplifier.useExperimentalFeatures = true;
  const fp = Float32Array.from({ length: n * 3 }, (_, i) => p[Math.floor(i / 3) * 4 + (i % 3)] / 4000), fn = Float32Array.from({ length: n * 3 }, (_, i) => q[Math.floor(i / 3) * 4 + (i % 3)] / 127);
  const [slim, error] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(m.idx), fp, 3, fn, 3, [1, 1, 1], null, Math.floor((m.idx.length * 0.45) / 3) * 3, 0.002, ["LockBorder"]);
  const [remap, verts] = MeshoptEncoder.reorderMesh(slim, true, true);
  const p2 = new Int16Array(verts * 4), q2 = new Int8Array(verts * 4);
  for (let i = 0; i < n; i++) { const t = remap[i]; if (t !== 0xffffffff) { p2.set(p.subarray(i * 4, i * 4 + 4), t * 4); q2.set(q.subarray(i * 4, i * 4 + 4), t * 4); } }
  const vb = MeshoptEncoder.encodeVertexBuffer(new Uint8Array(p2.buffer), verts, 8), nb = MeshoptEncoder.encodeVertexBuffer(new Uint8Array(q2.buffer), verts, 4), ib = MeshoptEncoder.encodeIndexBuffer(new Uint8Array(new Uint16Array(slim).buffer), slim.length, 2);
  console.log(name, n, "->", verts, "vertices, error", error);
  meta[name] = { verts, count: slim.length, pos: [push(vb), vb.length], nor: [push(nb), nb.length], idx: [push(ib), ib.length] };
}
const skewed = (x, y) => [(x + (y - 90) * SKEW - OX) / 100, (OY - y) / 100];
meta.nozzle = skewed(353, 119); meta.pivot = skewed(152, 87);
writeFileSync("public/jal/galio.bin", Buffer.concat(parts)); writeFileSync("app/jal-3d/galio.json", JSON.stringify(meta));
console.log(meta, off);
