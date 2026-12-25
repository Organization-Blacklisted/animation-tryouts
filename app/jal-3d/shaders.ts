const NOISE = `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}`;
const OUT = `
#include <tonemapping_fragment>
#include <colorspace_fragment>`;
// World xz <-> ripple texture.
const REGION = `
uniform sampler2D uSim; uniform vec3 uRegion; // centre x, centre z, size
vec2 simUv(vec2 w) { return (w - uRegion.xy) / uRegion.z + 0.5; }
float simFade(vec2 uv) { vec2 e = smoothstep(0.0, 0.08, uv) * smoothstep(1.0, 0.92, uv); return e.x * e.y; }`;

export const FULL_VERT = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Ripple step: r = height, g = velocity. */
export const SIM_FRAG = `
varying vec2 vUv; uniform sampler2D uPrev; uniform float uTexel; uniform vec4 uPokes[8]; uniform int uCount;
void main() {
  vec2 s = texture2D(uPrev, vUv).rg;
  float avg = (texture2D(uPrev, vUv + vec2(uTexel, 0)).r + texture2D(uPrev, vUv - vec2(uTexel, 0)).r
    + texture2D(uPrev, vUv + vec2(0, uTexel)).r + texture2D(uPrev, vUv - vec2(0, uTexel)).r) * 0.25;
  s.g = (s.g + (avg - s.r) * 1.7) * 0.9925;
  for (int i = 0; i < 8; i++) { if (i >= uCount) break; vec2 d = (vUv - uPokes[i].xy) / uPokes[i].w; s.g += uPokes[i].z * exp(-dot(d, d)); }
  s.r = (s.r + s.g) * 0.9985;
  vec2 e = smoothstep(0.0, 0.05, vUv) * smoothstep(1.0, 0.95, vUv);
  gl_FragColor = vec4(clamp(s * mix(0.93, 1.0, e.x * e.y), -1.0, 1.0), 0.0, 1.0);
}`;

export const WORLD_VERT = `varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

export const BACK_FRAG = `varying vec3 vW; uniform vec3 uBg; uniform vec3 uGlow; uniform vec2 uGlowAt;
void main() { vec2 d = (vW.xy - uGlowAt) / vec2(9.0, 5.5); gl_FragColor = vec4(uBg + uGlow * exp(-dot(d, d)), 1.0); ${OUT} }`;

/** Tiled floor, with caustics once it is under water. */
export const FLOOR_FRAG = `
varying vec3 vW; uniform vec3 uBg; uniform vec3 uGlow; uniform float uLevel; uniform float uT; uniform vec2 uTapAt;
uniform sampler2D uMirror; uniform mat4 uMirrorVP; uniform float uGloss;
${NOISE} ${REGION}
float caustic(vec2 uv) {
  vec2 p = mod(uv * 6.2831, 6.2831) - 250.0, i = p; float c = 1.0;
  for (int n = 0; n < 4; n++) { float t = uT * 0.5 * (1.0 - 3.5 / float(n + 1));
    i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + t) / 0.005), p.y / (cos(i.y + t) / 0.005))); }
  return pow(abs(1.17 - pow(c / 4.0, 1.4)), 8.0);
}
void main() {
  vec2 g = vW.xz / 0.62, id = floor(g), f = abs(fract(g) - 0.5);
  vec2 aa = fwidth(g) * 1.2;
  vec2 ln = smoothstep(0.482 - aa, 0.482 + aa, f);
  float grout = max(ln.x, ln.y) * clamp(1.0 - max(aa.x, aa.y) * 1.6, 0.0, 1.0);
  float v = hash(id);
  vec3 tile = mix(vec3(0.006, 0.034, 0.049), vec3(0.011, 0.056, 0.074), v);
  vec3 col = mix(tile, vec3(0.030, 0.066, 0.076), grout * 0.55);
  vec2 l = (vW.xz - uTapAt - vec2(0.6, 0.4)) / vec2(6.5, 5.0);
  col *= 0.35 + 2.1 * exp(-dot(l, l));
  vec2 sh = (vW.xz - uTapAt); col *= 1.0 - 0.75 * exp(-dot(sh, sh) * 2.6);
  if (uGloss > 0.0) {
    vec4 m = uMirrorVP * vec4(vW, 1.0); vec2 muv = m.xy / m.w * 0.5 + 0.5; vec3 r = vec3(0.0);
    vec2 tilt = (vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5) * 0.004;
    for (int i = 0; i < 8; i++) { float a = float(i) * 2.4; r += textureLod(uMirror, muv + tilt + vec2(cos(a), sin(a) * 1.8) * 0.0024 * sqrt(float(i) + 0.5), 3.2).rgb; }
    vec3 V = normalize(cameraPosition - vW);
    col += r / 8.0 * (0.10 + 0.6 * pow(1.0 - V.y, 4.0)) * uGloss * (1.0 - grout * 0.8);
  }
  if (uLevel > 0.0) {
    vec2 uv = simUv(vW.xz); float px = 1.5 / 320.0;
    float lap = texture2D(uSim, uv + vec2(px, 0)).r + texture2D(uSim, uv - vec2(px, 0)).r + texture2D(uSim, uv + vec2(0, px)).r + texture2D(uSim, uv - vec2(0, px)).r - 4.0 * texture2D(uSim, uv).r;
    float ca = caustic(vW.xz * 0.36) * 0.8 + clamp(-lap * 26.0, -0.25, 2.2) * simFade(uv);
    col *= 1.0 + ca * 2.6 * smoothstep(0.02, 0.5, uLevel) * exp(-dot(l, l) * 0.6);
    col += vec3(0.02, 0.13, 0.15) * max(ca, 0.0) * smoothstep(0.02, 0.5, uLevel) * exp(-dot(l, l));
  }
  float far = smoothstep(4.0, 11.0, -vW.z);
  gl_FragColor = vec4(mix(col, uBg + uGlow * 0.55 * exp(-pow((vW.x - uTapAt.x) / 9.0, 2.0)), far), 1.0);
  ${OUT}
}`;

export const WATER_VERT = `varying vec3 vW; ${REGION}
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vec2 uv = simUv(w.xz); w.y += texture2D(uSim, uv).r * 0.55 * simFade(uv); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

export const WATER_FRAG = `
varying vec3 vW; uniform sampler2D uBehind; uniform sampler2D uMirror; uniform mat4 uMirrorVP; uniform samplerCube uEnv;
uniform vec2 uPx; uniform float uLevel; uniform float uT; uniform vec3 uHit; uniform float uSpread; uniform float uImpact;
${NOISE} ${REGION}
void main() {
  float dist = length(vW.xz - uHit.xy);
  float edge = uSpread - dist + (noise(vW.xz * 1.1) - 0.5) * 1.5 + (noise(vW.xz * 3.7) - 0.5) * 0.3;
  float a = smoothstep(0.0, 0.10, edge);
  if (a < 0.01) discard;
  vec2 uv = simUv(vW.xz); float px = 1.0 / 320.0, fade = simFade(uv);
  vec2 gr = vec2(texture2D(uSim, uv + vec2(px, 0)).r - texture2D(uSim, uv - vec2(px, 0)).r, texture2D(uSim, uv + vec2(0, px)).r - texture2D(uSim, uv - vec2(0, px)).r) * fade * 5.0;
  vec2 q = vW.xz; float calm = smoothstep(0.02, 0.4, uLevel);
  gr += calm * 0.013 * vec2(cos(q.x * 2.1 + q.y * 1.3 + uT * 1.1) + cos(q.x * 4.7 - q.y * 2.0 - uT * 1.7) * 0.7, cos(q.y * 2.6 - q.x * 1.1 + uT * 0.9) + cos(q.y * 5.3 + q.x * 1.7 + uT * 1.5) * 0.7);
  float lip = exp(-edge * 7.0); // rounded edge of the puddle
  vec3 V = normalize(cameraPosition - vW);
  vec3 N = normalize(vec3(-gr.x, 1.0, -gr.y) + vec3(normalize(vW.xz - uHit.xy + 0.001), 0.0).xzy * lip * 0.6);
  float F = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);

  vec2 suv = gl_FragCoord.xy / uPx;
  vec2 bend = N.xz * vec2(-1.0, 1.0) * (0.03 + 0.10 * calm) * a;
  bend *= min(1.0, 0.022 / max(length(bend), 1e-4)); // steep ripples must not fling highlights across the water
  vec3 behind = vec3(texture2D(uBehind, suv + bend).r, texture2D(uBehind, suv + bend * 1.03).g, texture2D(uBehind, suv + bend * 1.06).b);
  float path = uLevel / max(dot(N, V), 0.16);
  vec3 trans = exp(-vec3(0.95, 0.20, 0.15) * path);
  vec3 col = behind * trans + vec3(0.002, 0.060, 0.078) * (1.0 - trans);

  vec4 m = uMirrorVP * vec4(vW, 1.0);
  vec2 muv = m.xy / m.w * 0.5 + 0.5 + N.xz * vec2(0.16, 0.24);
  vec3 refl = textureLod(uMirror, clamp(muv, 0.001, 0.999), 0.0).rgb;
  vec3 R = reflect(-V, N); R.y = abs(R.y);
  vec3 spark = max(textureCube(uEnv, R).rgb - 1.6, 0.0) * 0.4;
  col = mix(col, refl + spark, clamp(F * 1.35 + 0.02, 0.0, 1.0));

  // Aerated water where the stream lands.
  float foam = uImpact * exp(-dist * dist * 9.0) * smoothstep(0.35, 0.9, noise(vW.xz * 17.0 + uT * vec2(5.0, -6.0)) * 0.6 + noise(vW.xz * 38.0 - uT * 8.0) * 0.6);
  col = mix(col, vec3(0.75, 0.93, 0.97), foam * 0.75);
  col += vec3(0.12, 0.28, 0.32) * a * (1.0 - a) * 0.5;
  gl_FragColor = vec4(mix(texture2D(uBehind, suv).rgb, col, a), 1.0);
  ${OUT}
}`;

// Clear water in the air: the stream and the droplets share one look.
const GLASS_FRAG_BODY = `
  vec3 V = normalize(cameraPosition - vW), N = normalize(vN);
  if (dot(N, V) < 0.0) N = -N;
  float nv = max(dot(N, V), 0.0), F = 0.03 + 0.97 * pow(1.0 - nv, 4.0);
  vec3 vn = normalize((viewMatrix * vec4(N, 0.0)).xyz);
  vec3 behind = uMirrorPass > 0.5 ? vec3(0.01, 0.05, 0.07) : texture2D(uBehind, gl_FragCoord.xy / uPx - vn.xy * uBend).rgb;
  vec3 env = textureCube(uEnv, reflect(-V, N)).rgb, thru = textureCube(uEnv, refract(-V, N, 0.75)).rgb;
  vec3 col = behind * vec3(0.90, 0.98, 1.0) + thru * vec3(0.05, 0.075, 0.08) + vec3(0.004, 0.018, 0.022);
  col = mix(col, env, F) + max(env - 1.0, 0.0) * 0.12;
  gl_FragColor = vec4(col, 1.0);
  ${OUT}`;
const GLASS_HEAD = `varying vec3 vW; varying vec3 vN; uniform sampler2D uBehind; uniform samplerCube uEnv; uniform vec2 uPx; uniform float uMirrorPass; uniform float uBend;`;
export const GLASS_FRAG = `${GLASS_HEAD} void main() { ${GLASS_FRAG_BODY} }`;
export const DROP_VERT = `varying vec3 vW; varying vec3 vN;
void main() { vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(instanceMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`;
/** Unit cylinder: position.y 0..1 runs from the tail to the head of the stream. */
export const STREAM_VERT = `varying vec3 vW; varying vec3 vN; uniform vec3 uNozzle; uniform vec2 uFall; uniform float uT; uniform float uRadius;
${NOISE}
float rad(float ang, float y) {
  float dy = uNozzle.y - y;
  float r = uRadius * pow(1.0 + dy * 1.5, -0.27);
  float flow = y * 5.0 + uT * 15.0;
  r *= 1.0 + 0.055 * sin(flow * 1.7 + ang * 2.0) * smoothstep(0.0, 1.5, dy) + 0.16 * (noise(vec2(flow, ang * 1.1 + 3.0)) - 0.5) * smoothstep(0.1, 1.6, dy) + 0.035 * sin(ang * 5.0 + dy * 2.2);
  r *= sqrt(clamp((y - uFall.y) / 0.13, 0.0, 1.0));
  if (uFall.x < uNozzle.y - 0.001) r *= sqrt(clamp((uFall.x - y) / 0.3, 0.0, 1.0));
  return r;
}
vec3 at(float ang, float y) { float r = rad(ang, y); return vec3(uNozzle.x + cos(ang) * r, y, uNozzle.z + sin(ang) * r); }
void main() {
  float ang = atan(position.z, position.x), y = mix(uFall.x, uFall.y, position.y);
  vW = at(ang, y);
  vN = normalize(cross(at(ang, y + 0.02) - at(ang, y - 0.02), at(ang + 0.06, y) - at(ang - 0.06, y)) + vec3(cos(ang), 0.0, sin(ang)) * 1e-5);
  if (dot(vN, vec3(cos(ang), 0.0, sin(ang))) < 0.0) vN = -vN;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
