/**
 * The flipbook bake for the explosion look-dev (a video game's VFX lab; look/fxbake.html, run by tools/fxBench.mjs
 * bake): sprite sheets of a fireball, a smoke puff and a looping ground flame, ray-marched through an animated noise
 * volume (the way AAA studios bake their sheets from a fluid or volume tool), one 8 × 8 sheet of 128 px frames each.
 *
 * A sheet's channels are data, not colour, so the game colours them (and tunes them) at run time:
 * R the emitted light E as E / (1 + E), G the smoke's sun-lit share (premultiplied), B the emitted light's mean
 * temperature (0 to 1), A the opacity.
 *
 * @module
 */

const FS = `#version 300 es
precision highp float;
uniform int uKind;
uniform float uTiles, uSeed;
uniform vec2 uRes;
out vec4 o;
float h3(vec3 p) { p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.13)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
// Value noise, periodic in y with period per (per <= 0: not periodic).
float vn(vec3 x, float per) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  float r = 0.0;
  for (int k = 0; k < 8; k++) {
    vec3 o3 = vec3(float(k & 1), float((k >> 1) & 1), float((k >> 2) & 1));
    vec3 c = i + o3; if (per > 0.0) c.y = mod(c.y, per);
    vec3 w = mix(1.0 - f, f, o3);
    r += h3(c + uSeed) * w.x * w.y * w.z;
  }
  return r;
}
float fbm(vec3 p, float per) { float a = 0.5, s = 0.0; for (int k = 0; k < 5; k++) { s += a * vn(p, per); p = p * 2.03; per *= 2.0; a *= 0.5; } return s / 0.97; }
// The volume at q (frame space, y up, z to the viewer) at time f: density, temperature.
vec2 field(vec3 q, float f) {
  if (uKind == 0) {
    // The fireball: a cauliflower ball swelling fast, rising a little, white-hot veins cooling to orange, red, then
    // black-brown smoke rolling over (the life's first 40 % hot).
    float g = 1.0 - pow(1.0 - min(1.0, f * 3.0), 3.0), R = 0.28 + 0.52 * g + 0.08 * f;
    vec3 c = vec3(0.0, -0.12 + 0.2 * f, 0.0), d3 = (q - c) / R;
    vec3 dir = normalize(d3 + 1e-4);
    float big = fbm(dir * 1.7 + vec3(0.0, -f * 1.6, f * 0.5), 0.0), small = fbm(d3 * 3.6 + vec3(0.0, -f * 2.4, 0.0), 0.0);
    float d = length(d3) / (1.0 + 0.75 * (big - 0.5) + 0.3 * (small - 0.5));
    float rho = smoothstep(1.0, 0.82, d) * (1.4 + 1.2 * (small - 0.5)) * (1.0 - 0.35 * f);
    float heat = 1.55 - 2.3 * f;
    float vein = fbm(d3 * 2.6 - vec3(0.0, f * 3.0, 0.0), 0.0);
    float T = clamp((1.05 - length(d3) * 0.8) * heat + (vein - 0.5) * 1.1 * clamp(heat + 0.1, 0.0, 1.0), 0.0, 1.0);
    return vec2(rho, T);
  }
  if (uKind == 1) {
    // A smoke puff: billowing, swelling, thinning away.
    float R = 0.38 + 0.5 * sqrt(f);
    vec3 d3 = q / R, dir = normalize(d3 + 1e-4);
    float big = fbm(d3 * 1.1 + vec3(2.0, -f * 1.2, 0.3 * f), 0.0), small = fbm(d3 * 3.8 + vec3(0.0, -f * 1.5, 0.0), 0.0);
    float d = length(d3) / (1.0 + 0.7 * (big - 0.5) + 0.35 * (small - 0.5));
    float rho = smoothstep(1.0, 0.75, d) * (1.1 + 1.2 * (small - 0.5)) * (1.0 - smoothstep(0.45, 1.0, f));
    return vec2(rho, 0.0);
  }
  // A ground flame, looping: noise scrolled up by one whole period over the loop.
  float y = (q.y + 0.85) / 1.7;
  float w = 0.3 * pow(max(0.0, 1.0 - y), 0.9) + 0.02;
  float n = fbm(vec3(q.x * 3.0, q.y * 2.0 - f * 4.0, q.z * 3.0), 4.0);
  float d = length(q.xz) / w - (n - 0.5) * 2.2;
  float rho = smoothstep(1.0, 0.4, d) * smoothstep(-0.02, 0.12, y) * smoothstep(0.95, 0.4, y + (n - 0.5) * 0.7);
  float T = clamp(1.15 - y * 1.1 - length(q.xz) / max(w, 0.05) * 0.4 + (n - 0.5) * 0.5, 0.0, 1.0);
  return vec2(rho * 1.6, T);
}
void main() {
  vec2 px = gl_FragCoord.xy, tile = uRes / uTiles;
  vec2 cell = floor(px / tile); vec2 uv = (px - cell * tile) / tile * 2.0 - 1.0;
  // Frames run left to right, top to bottom (the GL y is up: row 0 is the top row read back).
  float frame = cell.x + (uTiles - 1.0 - cell.y) * uTiles, f = frame / (uTiles * uTiles - 1.0);
  const int STEPS = 56; float dt = 2.4 / float(STEPS);
  vec3 L = normalize(vec3(-0.55, 0.75, 0.35));
  float trans = 1.0, emit = 0.0, tW = 0.0, lit = 0.0;
  for (int s = 0; s < STEPS; s++) {
    vec3 q = vec3(uv, 1.2 - (float(s) + 0.5) * dt);
    vec2 v = field(q, f);
    if (v.x <= 0.001) continue;
    float sigma = uKind == 2 ? 3.0 : 9.0;
    float a = 1.0 - exp(-v.x * sigma * dt);
    float e = v.x * pow(v.y, 2.2) * (uKind == 2 ? 10.0 : 14.0);
    emit += trans * e * dt; tW += trans * e * dt * v.y;
    // The sun's light reaching the point (a short march toward it).
    float od = 0.0; for (int k = 1; k <= 6; k++) od += field(q + L * float(k) * 0.1, f).x;
    float sun = exp(-od * sigma * 0.1);
    lit += trans * a * (0.12 + 0.88 * sun) * (1.0 - v.y);
    trans *= 1.0 - a;
    if (trans < 0.01) break;
  }
  o = vec4(emit / (1.0 + emit), lit, emit > 1e-4 ? tW / emit : 0.0, 1.0 - trans);
}`;

const VS = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

/** Bakes sheet `kind` (0 fireball, 1 smoke, 2 flame), `tiles` × `tiles` frames of `px` px; a PNG data URL. */
export function bakeSheet(kind: number, tiles = 8, px = 128, seed = 0): string {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = tiles * px;
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: false, preserveDrawingBuffer: true })!;
  const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader'); return s; };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? 'link');
  gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.uniform1i(gl.getUniformLocation(prog, 'uKind'), kind);
  gl.uniform1f(gl.getUniformLocation(prog, 'uTiles'), tiles);
  gl.uniform1f(gl.getUniformLocation(prog, 'uSeed'), seed);
  gl.uniform2f(gl.getUniformLocation(prog, 'uRes'), canvas.width, canvas.height);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  return canvas.toDataURL('image/png');
}
