// All positions are in CSS pixels with y pointing DOWN, matching the DOM.

export const QUAD_VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

export const SCENE_FRAG = `#version 300 es
precision highp float;
out vec4 outColor;

uniform vec2 uRes;
uniform float uScale;      // device px per CSS px
uniform float uT;
uniform float uLevel;      // resting water line
uniform sampler2D uText;
uniform sampler2D uTapA;
uniform sampler2D uTapB;
uniform sampler2D uWave;
uniform float uMix;        // finish wipe, 0 = A, 1 = B
uniform float uAng;        // lever angle, radians
uniform vec3 uTap;         // x, y, size
uniform vec3 uStream;      // x, nozzle y, radius
uniform vec2 uFall;        // tail y, head y
uniform float uImpact;     // 0..1, stream is hitting the water

const vec3 NAVY = vec3(0.035, 0.188, 0.298);

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float wave(float x) { return texture(uWave, vec2(x / uRes.x, 0.5)).r; }

vec4 over(vec4 top, vec4 under) { return top + under * (1.0 - top.a); }

// The lever is cut from the body along the joint line, in photo px (500 x 500).
float leverMask(vec2 s) {
  float line = s.x < 208.0 ? 88.0 - (s.x - 142.0) * 0.0606 : 84.0;
  return smoothstep(0.5, -0.5, s.y - line);
}
vec4 tapTex(sampler2D tex, vec2 q) {
  if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) return vec4(0.0);
  vec4 whole = texture(tex, q);
  if (uAng < 0.002 || q.y > 0.26) return whole;
  vec2 pivot = vec2(152.0, 87.0);
  vec2 s = q * 500.0, d = s - pivot;
  float c = cos(uAng), n = sin(uAng);
  vec2 r = pivot + vec2(c * d.x - n * d.y, n * d.x + c * d.y);
  float above = leverMask(s);
  vec4 lever = texture(tex, r / 500.0) * leverMask(r);
  vec4 body = whole * (1.0 - above);
  float stem = above * (1.0 - leverMask(r)) * smoothstep(44.0, 40.0, length(d)) * step(150.0, s.x);
  vec4 split = over(lever, over(body, vec4(0.03, 0.045, 0.055, 1.0) * stem));
  return mix(whole, split, smoothstep(0.002, 0.03, uAng));
}
vec4 tap(vec2 p) {
  vec2 q = (p - uTap.xy) / uTap.z;
  if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0) return vec4(0.0);
  if (uMix <= 0.0) return tapTex(uTapA, q);
  float edge = mix(-0.05, 1.05, uMix);
  float t = smoothstep(edge + 0.03, edge - 0.03, q.y);
  vec4 col = mix(tapTex(uTapA, q), tapTex(uTapB, q), t);
  col.rgb += col.a * 0.55 * exp(-pow((q.y - edge) / 0.022, 2.0));
  return col;
}

// Everything standing in the room, seen dry (wet = 0) or through water (wet = 1).
vec3 scene(vec2 p, float wet) {
  vec2 c = (p - vec2(uStream.x - uTap.z * 0.2, uRes.y * 0.36)) / uRes.y;
  float glow = exp(-dot(c, c) * 2.4);
  vec3 dry = mix(vec3(0.800, 0.858, 0.876), vec3(0.965, 0.982, 0.986), glow);
  vec3 deep = mix(vec3(0.13, 0.50, 0.58), vec3(0.30, 0.72, 0.77), glow);
  vec3 col = mix(dry, deep, wet);
  float txt = texture(uText, p / uRes).a;
  col = mix(col, mix(NAVY, vec3(1.0), wet), txt);
  vec4 t = tap(p);
  return col * (1.0 - t.a) + t.rgb;
}

float caustic(vec2 uv) {
  vec2 p = mod(uv * 6.2831, 6.2831) - 250.0;
  vec2 i = p;
  float c = 1.0;
  for (int n = 0; n < 4; n++) {
    float t = uT * 0.55 * (1.0 - 3.5 / float(n + 1));
    i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + t) / 0.005), p.y / (cos(i.y + t) / 0.005)));
  }
  c = 1.17 - pow(c / 4.0, 1.4);
  return pow(abs(c), 8.0);
}

vec3 underwater(vec2 p, float ys, float slope) {
  float d = p.y - ys;
  float sx = p.x - uStream.x;
  float churn = 1.0 + 2.6 * uImpact * exp(-abs(sx) / 130.0) * exp(-d / 260.0);
  vec2 n = vec2(
    sin(p.y * 0.023 + uT * 1.3) + 0.7 * sin(p.y * 0.051 - uT * 1.9 + p.x * 0.012),
    cos(p.x * 0.017 + uT * 1.1) + 0.6 * cos(p.x * 0.039 - uT * 1.6 + p.y * 0.01));
  vec2 off = n * vec2(2.6, 1.9) * churn;
  off.x += 7.0 + slope * 34.0 * exp(-d / 80.0);
  off.y -= 5.0 * (1.0 - exp(-d / 40.0));

  vec3 col = vec3(scene(p + off, 1.0).r, scene(p + off * 1.16, 1.0).g, scene(p + off * 1.32, 1.0).b);

  float dn = clamp(d / (uRes.y * 0.55), 0.0, 1.0);
  vec3 trans = exp(-vec3(1.55, 0.36, 0.26) * (0.12 + dn * 0.95));
  vec3 scat = mix(vec3(0.05, 0.62, 0.70), vec3(0.015, 0.16, 0.28), smoothstep(0.0, 1.0, dn));
  col = col * trans + scat * (1.0 - trans) * 0.85;

  // Light: ripples of caustics plus slanted shafts from the surface.
  float ca = caustic((p + off * 2.0) / 330.0);
  col += vec3(0.55, 0.95, 1.0) * ca * 0.34 * exp(-dn * 1.7);
  float rx = p.x + d * 0.42;
  float ray = noise(vec2(rx * 0.013 + uT * 0.12, uT * 0.17)) * noise(vec2(rx * 0.031 - uT * 0.2, 4.0));
  col += vec3(0.45, 0.9, 0.95) * smoothstep(0.22, 0.75, ray) * 0.42 * exp(-dn * 2.1);

  // White water driven down by the stream.
  float w = uStream.z * 1.1 + d * 0.30;
  float cone = exp(-sx * sx / (w * w)) * exp(-d / (uTap.z * 0.13));
  float fo = noise(vec2(sx * 0.11, d * 0.07 - uT * 7.0)) * 0.6 + noise(vec2(sx * 0.27 + 9.0, d * 0.17 - uT * 11.0)) * 0.55;
  col = mix(col, vec3(0.88, 0.98, 1.0), clamp(uImpact * cone * smoothstep(0.25, 0.85, fo) * 1.15, 0.0, 0.92));

  // Meniscus: thin bright lip with a darker body right under it.
  col *= 1.0 - 0.22 * exp(-d / 6.0);
  col += vec3(0.75, 0.95, 0.96) * smoothstep(2.4, 0.0, d) * 0.75;
  return col;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y * uScale - gl_FragCoord.y) / uScale;
  float h = wave(p.x);
  float ys = uLevel + h;
  float back = uLevel - 13.0 + wave(p.x * 0.94 + uRes.x * 0.03) * 0.55;

  if (p.y > ys) {
    float slope = (wave(p.x + 4.0) - wave(p.x - 4.0)) / 8.0;
    outColor = vec4(underwater(p, ys, slope), 1.0);
    return;
  }

  vec3 col = scene(p, 0.0);

  // Sliver of the water's top surface, as if seen from just above it.
  if (p.y > back) {
    float t = (p.y - back) / max(ys - back, 0.5);
    float gl = noise(vec2(p.x * 0.035 + uT * 0.8, t * 3.0 - uT));
    vec3 top = mix(vec3(0.70, 0.91, 0.93), vec3(0.13, 0.62, 0.69), t * 0.8 + gl * 0.25);
    top += smoothstep(0.72, 0.95, gl) * 0.35;
    col = mix(mix(col, top, 0.82), vec3(1.0), smoothstep(1.4, 0.0, p.y - back) * 0.5);
  }

  // Falling stream: a clear cylinder that thins as it speeds up.
  if (p.y > max(uStream.y, uFall.x) && p.y < uFall.y) {
    float dy = p.y - uStream.y;
    float r = uStream.z * pow(1.0 + dy / (uStream.z * 7.0), -0.25);
    r *= 1.0 + 0.05 * sin(dy * 0.085 - uT * 24.0) + 0.09 * (noise(vec2(dy * 0.05 - uT * 13.0, 2.0)) - 0.5);
    r *= sqrt(clamp((uFall.y - p.y) / (uStream.z * 1.6), 0.0, 1.0));
    if (uFall.x > uStream.y) r *= sqrt(clamp((p.y - uFall.x) / (uStream.z * 3.0), 0.0, 1.0));
    float u = (p.x - uStream.x - sin(dy * 0.03 - uT * 8.0) * dy * 0.004) / max(r, 0.01);
    float a = smoothstep(1.0, 0.86, abs(u));
    if (a > 0.0) {
      vec3 s = scene(vec2(p.x - u * abs(u) * r * 3.0, p.y + 6.0 * u), 0.0) * vec3(0.84, 0.95, 0.975);
      s = mix(s, vec3(0.06, 0.34, 0.43), pow(abs(u), 3.5) * 0.62);
      float str = noise(vec2(u * 3.2, dy * 0.022 - uT * 9.0));
      s = mix(s, vec3(0.20, 0.55, 0.63), smoothstep(0.55, 0.9, str) * 0.35);
      s += smoothstep(0.17, 0.0, abs(u + 0.46 + 0.1 * (str - 0.5))) * 0.75;
      s += smoothstep(0.08, 0.0, abs(u - 0.52)) * 0.4;
      col = mix(col, s, a);
    }
  }
  outColor = vec4(col, 1.0);
}`;

export const COPY_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uPx;
out vec4 outColor;
void main() { outColor = vec4(texture(uTex, gl_FragCoord.xy / uPx).rgb, 1.0); }`;

// Droplets and bubbles are little lenses over the finished frame.
export const DROP_VERT = `#version 300 es
in vec4 aDrop; // x, y, radius, kind (0 drop, 1 bubble)
uniform vec2 uRes;
uniform float uScale;
out float vKind;
out float vR;
void main() {
  gl_Position = vec4(aDrop.x / uRes.x * 2.0 - 1.0, 1.0 - aDrop.y / uRes.y * 2.0, 0.0, 1.0);
  gl_PointSize = max(aDrop.z * 2.0 * uScale, 1.0);
  vKind = aDrop.w;
  vR = aDrop.z * uScale;
}`;

export const DROP_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uPx;
in float vKind;
in float vR;
out vec4 outColor;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r = length(c);
  float edge = smoothstep(1.0, 1.0 - min(1.5 / vR, 0.6), r);
  if (edge <= 0.0) discard;
  float spec = smoothstep(0.34, 0.08, length(c - vec2(-0.34, -0.4)));
  if (vKind > 0.5) {
    float rim = smoothstep(0.55, 0.95, r);
    outColor = vec4(vec3(0.85, 0.98, 1.0), edge * (0.07 + rim * 0.5 + spec * 0.6));
    return;
  }
  vec2 uv = (gl_FragCoord.xy + vec2(-c.x, c.y) * vR * 2.6) / uPx;
  vec3 col = texture(uTex, uv).rgb * vec3(0.88, 0.97, 0.99);
  col = mix(col, vec3(0.05, 0.33, 0.42), pow(r, 3.0) * 0.5 * smoothstep(0.7, -0.6, c.y));
  col += smoothstep(0.2, 0.95, c.y) * (1.0 - r * 0.6) * 0.3 + spec * 0.85;
  outColor = vec4(col, edge);
}`;
