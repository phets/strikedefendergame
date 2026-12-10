/**
 * The moving front's line as a ground shader (in the strike video game; a MOCK-UP for the owner's pick of a look,
 * `?frontlook=a..e`, never the game's own yet): the line between our tanks and the enemy's, each side's wash of
 * colour, and five rival ways to show each stretch's movement with no symbol beside the line.
 *
 * The page (src/ui/frontLook.ts) writes the line as a profile across the front's strip: for each place across it
 * (`c`, m to the right of the axis) the line's depth along the axis, its slope, the flow there (-1 pushed back, 0
 * standing, 1 advancing), how much of the battle's sector it is (1; 0 far out on the run beyond it), the length
 * along the line, and where the line stood 10, 20 and 30 s ago. Each pixel's ground point (markNode.ts) reads the
 * profile at its own `c`: the distance to the line is its depth less the line's, straightened by the slope.
 *
 * - **a, pulse:** soft waves of light in the wash, travelling the way the line moves; calm where it stands.
 * - **b, pressure:** the pushing side's colour glows and bleeds across the line, breathing; balanced where it stands.
 * - **c, wake:** the line's own places of 10, 20 and 30 s ago left as fading ghosts behind it.
 * - **d, teeth:** fine teeth on the line pointing at the enemy; rows of them march off it the way it moves.
 * - **e, creep:** a watercolour edge; wet tongues seep forward where we gain, the enemy's seep in where we lose.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { If, abs, clamp, cos, dot, exp, exp2, float, floor, fract, int, ivec2, log2, max, min, mix, normalize, pow, select, smoothstep, sqrt, texture, textureLoad, uniform, vec2, vec3 } from 'three/tsl';

type F = THREE.Node<'float'>;
type V2 = THREE.Node<'vec2'>;
type V3 = THREE.Node<'vec3'>;

/** The profile's places across the strip, and the mask's and the noise's size a side. */
export const FRONT_N = 2048, FRONT_MASK = 256;
/** The noise's size a side. */
const FRONT_NOISE = 256;

/** The looks by their flag's letter (the shader's `look`). */
export const FRONT_LOOKS = { a: 1, b: 2, c: 3, d: 4, e: 5, u: 6 } as const;

/** A smooth noise that tiles, `cells` cells a side, as `size` × `size` values 0 to 1 (seeded). */
function tileNoise(size: number, cells: number, seed: number): Float32Array {
  const at = (i: number, j: number): number => { let h = (((i % cells) + cells) % cells) * 374761393 + (((j % cells) + cells) % cells) * 668265263 + seed * 2147483647; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
  const out = new Float32Array(size * size), ease = (t: number): number => t * t * t * (t * (6 * t - 15) + 10);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x / size) * cells, v = (y / size) * cells, i = Math.floor(u), j = Math.floor(v), s = ease(u - i), t = ease(v - j);
    out[y * size + x] = (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t;
  }
  return out;
}

/** The noise the looks read (it repeats): r and g two broad cloudy ones, b a fine grain, a another broad one. */
function noiseTexture(): THREE.DataTexture {
  const n = FRONT_NOISE, data = new Uint8Array(n * n * 4);
  const cloudy = (seed: number, cells: number): Float32Array => { const a = tileNoise(n, cells, seed), b = tileNoise(n, cells * 2, seed + 7), c = tileNoise(n, cells * 4, seed + 13); return a.map((v, k) => (v * 4 + b[k]! * 2 + c[k]!) / 7); };
  const chans = [cloudy(1, 4), cloudy(2, 4), cloudy(3, 32), cloudy(4, 8)];
  // (Each stretched to the whole of 0 to 1: a mean noise sits near the middle.)
  for (const [c, ch] of chans.entries()) { let lo = 1, hi = 0; for (const v of ch) { lo = Math.min(lo, v); hi = Math.max(hi, v); } for (let k = 0; k < n * n; k++) data[k * 4 + c] = Math.round(((ch[k]! - lo) / (hi - lo)) * 255); }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

/** What the front's shader reads: the profile (two rows of FRONT_N: depth, slope, flow, sector; length along, the
 * depths of 10, 20 and 30 s ago), the land's mask over the marks' box (1 land, 0 water or off the map), the noise,
 * and the numbers: whether a front is drawn, the look, the time, s, the strip's origin, its axis toward the enemy
 * and the way across it, and the profile's first place and step across, m. */
export const FRONT = (() => {
  const profile = new THREE.DataTexture(new Float32Array(FRONT_N * 2 * 4), FRONT_N, 2, THREE.RGBAFormat, THREE.FloatType);
  profile.minFilter = profile.magFilter = THREE.NearestFilter; profile.needsUpdate = true;
  const mask = new THREE.DataTexture(new Uint8Array(FRONT_MASK * FRONT_MASK), FRONT_MASK, FRONT_MASK, THREE.RedFormat, THREE.UnsignedByteType);
  mask.minFilter = mask.magFilter = THREE.LinearFilter; mask.needsUpdate = true;
  return { profile, mask, noise: noiseTexture(), u: { on: uniform(0), look: uniform(1), time: uniform(0), origin: uniform(new THREE.Vector2()), toward: uniform(new THREE.Vector2(1, 0)), right: uniform(new THREE.Vector2(0, -1)), c0: uniform(0), cStep: uniform(1) } };
})();

/** The looks' colours (the screen's own): our wash and its light, the line's core, the enemy's wash and its light. */
const INK = { ours: [0.16, 0.74, 0.42], oursLight: [0.72, 1, 0.8], line: [0.9, 1, 0.93], theirs: [0.93, 0.25, 0.17], theirsLight: [1, 0.62, 0.5], dark: [0.02, 0.06, 0.04] } as const;
const ink = (c: readonly number[]): V3 => vec3(c[0]!, c[1]!, c[2]!);
const TAU = Math.PI * 2;
/** `x` times itself (a power of a number below 0 is not a number on the GPU). */
const sq = (x: F): F => x.mul(x);

/** Lays the front on `colour` at the ground point `q` (m): `jac` how the point moves a px right and down, `seen` how
 * much of the ground the pixel sees (0 under a tree or a roof), `box` the marks' box (x0, y0, size). */
export function frontOver(colour: THREE.Node<'vec3'>, q: V2, jac: { x: V2; y: V2 }, seen: F, box: V3): void {
  const u = FRONT.u, isLook = (k: number) => u.look.greaterThan(k - 0.5).and(u.look.lessThan(k + 0.5));
  If(u.on.greaterThan(0.5), () => {
    // The pixel's place across the strip and along it; the profile there (two texels mixed: the float texture is not filtered).
    const rel = q.sub(u.origin), c = dot(rel, u.right), dep = dot(rel, u.toward);
    const x = clamp(c.sub(u.c0).div(u.cStep), 0, FRONT_N - 1.001), i = int(floor(x)), f = fract(x);
    const p0 = mix(textureLoad(FRONT.profile, ivec2(i, int(0))), textureLoad(FRONT.profile, ivec2(i.add(1), int(0))), f).toVar();
    const p1 = mix(textureLoad(FRONT.profile, ivec2(i, int(1))), textureLoad(FRONT.profile, ivec2(i.add(1), int(1))), f).toVar();
    const slope = p0.y, flow = p0.z, sector = p0.w, straight = float(1).div(sqrt(slope.mul(slope).add(1)));
    // (d: m past the line toward the enemy; less than 0 on our ground.)
    const d = dep.sub(p0.x).mul(straight).toVar();
    const normal = normalize(u.toward.sub(u.right.mul(slope))), way = vec2(normal.y, normal.x.negate());
    const across = vec2(dot(normal, jac.x), dot(normal, jac.y)).length().max(1e-4).toVar(), onward = vec2(dot(way, jac.x), dot(way, jac.y)).length().max(1e-4).toVar();
    const mpp = across.add(onward).mul(0.5).toVar();
    // Where anything is drawn: on land of the map (the mask), easing out at the box's edge; fainter under trees and roofs.
    const at = q.sub(box.xy).div(box.z), edge = min(min(at.x, at.y), min(float(1).sub(at.x), float(1).sub(at.y)));
    const land = smoothstep(0.35, 0.65, texture(FRONT.mask).sample(at).level(float(0)).x).mul(smoothstep(0, 0.02, edge)).toVar();
    const noise = texture(FRONT.noise);
    const broad = noise.sample(q.div(520)).level(float(0)).toVar(), mid = noise.sample(q.div(150).add(vec2(0.37, 0.11))).level(float(0)).toVar();
    // (The fine grain only where a px is small enough to hold it: else it would shimmer far off.)
    const grainOn = clamp(float(1).sub(mpp.div(6)), 0, 1), grain = mix(float(0.5), noise.sample(q.div(210)).level(float(0)).z, grainOn).toVar();
    const washSeen = mix(float(0.5), float(1), seen).mul(land).toVar(), lineSeen = mix(float(0.42), float(1), seen).mul(land).toVar();
    // (Calmer on the run beyond the battle.)
    const calm = mix(float(0.55), float(1), sector).toVar();
    const forward = max(flow, 0).toVar(), back = max(flow.negate(), 0).toVar();
    const t = u.time;
    // What each look sets: our wash's and the enemy's strength, the line's colour, half width (px) and strength.
    const oursGain = float(1).toVar(), theirsGain = float(1).toVar(), lineRgb = ink(INK.line).toVar(), lineHalf = float(1.35).toVar(), lineOn = float(0.92).toVar();
    // (e moves the wash's edge itself: an uneven one, the same ground always.)
    const dWash = d.toVar(), soft = across.mul(0.75).toVar();
    If(isLook(FRONT_LOOKS.b), () => { oursGain.assign(float(1).add(forward.mul(0.9)).sub(back.mul(0.45))); theirsGain.assign(float(1).add(back.mul(1.3)).sub(forward.mul(0.55))); lineRgb.assign(mix(mix(ink(INK.line), ink(INK.oursLight), forward), ink(INK.theirsLight), back)); });
    If(isLook(FRONT_LOOKS.e), () => {
      dWash.assign(d.add(broad.x.sub(0.5).mul(26)).add(mid.y.sub(0.5).mul(8)).mul(sector).add(d.mul(float(1).sub(sector))));
      soft.assign(max(across.mul(0.75), float(1.2)));
      lineOn.assign(0);
    });
    // The two washes: each strongest at the line, melting away behind it; ours with a low floor a way back.
    const side = clamp(float(0.5).sub(dWash.div(soft.mul(2))), 0, 1).toVar();
    const body = float(0.86).add(grain.mul(0.28));
    const ours = side.mul(exp(dWash.min(0).div(75)).mul(0.24).add(float(1).sub(smoothstep(170, 400, dWash.negate())).mul(0.1))).mul(oursGain).mul(body).mul(calm).toVar();
    const theirs = float(1).sub(side).mul(exp(dWash.max(0).negate().div(60)).mul(0.17)).mul(theirsGain).mul(body).mul(calm).toVar();
    colour.assign(mix(colour, ink(INK.ours), ours.mul(washSeen).clamp(0, 0.6)));
    colour.assign(mix(colour, ink(INK.theirs), theirs.mul(washSeen).clamp(0, 0.6)));

    // a, pulse: crests of light in the wash, travelling the way the line moves (48 m apart, one every 2.5 s).
    If(isLook(FRONT_LOOKS.a), () => {
      const warp = mid.x.sub(0.5).mul(9), phaseIn = d.add(warp).div(48);
      const crestF = pow(cos(phaseIn.sub(t.div(2.5)).mul(TAU)).mul(0.5).add(0.5), 2.2), crestB = pow(cos(phaseIn.add(t.div(2.5)).mul(TAU)).mul(0.5).add(0.5), 2.2);
      // (Forward: they gather toward the line and die just past it. Back: the enemy's, from the line into our ground.)
      const envF = smoothstep(-170, -25, d).mul(float(1).sub(smoothstep(6, 30, d))), envB = smoothstep(-175, -20, d).mul(float(1).sub(smoothstep(-4, 12, d)));
      colour.assign(mix(colour, ink(INK.oursLight), crestF.mul(envF).mul(forward).mul(0.42).mul(washSeen)));
      colour.assign(mix(colour, ink(INK.theirs), crestB.mul(envB).mul(back).mul(0.4).mul(washSeen)));
    });
    // b, pressure: the pushing side's colour bleeds across the line, breathing.
    If(isLook(FRONT_LOOKS.b), () => {
      const breath = cos(t.div(2.5).mul(TAU)).mul(-0.5).add(0.5), reach = float(16).add(breath.mul(16)).add(broad.y.sub(0.5).mul(10));
      colour.assign(mix(colour, ink(INK.ours), smoothstep(-1, 1, d.div(across)).mul(exp(d.max(0).negate().div(reach))).mul(forward).mul(0.5).mul(washSeen)));
      colour.assign(mix(colour, ink(INK.theirs), smoothstep(-1, 1, d.negate().div(across)).mul(exp(d.min(0).div(reach))).mul(back).mul(0.55).mul(washSeen)));
    });
    // c, wake: where the line stood 10, 20 and 30 s ago, each fainter; the ground between washed (gained: light; lost: the enemy's).
    If(isLook(FRONT_LOOKS.c), () => {
      const old = [p1.y, p1.z, p1.w] as const, gone = p0.x.sub(p1.w).toVar();
      const dOld = dep.sub(p1.w).mul(straight), between = smoothstep(-0.5, 0.5, dOld.div(across)).mul(smoothstep(-0.5, 0.5, d.negate().div(across)));
      const lost = smoothstep(-0.5, 0.5, dOld.negate().div(across)).mul(smoothstep(-0.5, 0.5, d.div(across)));
      colour.assign(mix(colour, ink(INK.oursLight), between.mul(smoothstep(1.5, 5, gone)).mul(0.2).mul(washSeen)));
      colour.assign(mix(colour, ink(INK.theirs), lost.mul(smoothstep(1.5, 5, gone.negate())).mul(0.28).mul(washSeen)));
      old.forEach((depthThen, k) => {
        const moved = p0.x.sub(depthThen), dk = dep.sub(depthThen).mul(straight).div(across), shown = smoothstep(1.5, 4.5, abs(moved)).mul([0.5, 0.34, 0.2][k]!);
        const stroke = clamp(float(0.9).sub(abs(dk)), 0, 1).mul(shown).mul(lineSeen);
        colour.assign(mix(colour, select(moved.greaterThan(0), ink(INK.oursLight), ink(INK.theirsLight)), stroke));
      });
    });
    // d, teeth: on the line, pointing at the enemy; a row marches off it the way it moves, every 1.25 s, fading.
    If(isLook(FRONT_LOOKS.d), () => {
      // (Sized to the screen: about 17 px apart at every distance, the pitch doubling or halving as the view moves.)
      const size = exp2(floor(log2(mpp.mul(17).div(15)).add(0.5))).clamp(0.125, 2).toVar(), pitch = size.mul(15).toVar();
      const high = mix(float(7.5), float(11), forward).mul(mix(float(1), float(0.38), back)).mul(sector).mul(size).toVar();
      const tri = float(1).sub(abs(fract(p1.x.div(pitch)).mul(2).sub(1))).toVar();
      // (A tooth's edge, m from the pixel: inside more than 0.)
      const tooth = (lift: F, height: F): F => min(height.mul(tri).sub(d.sub(lift)).div(sqrt(height.mul(2).div(pitch).pow(2).add(1))), d.sub(lift).add(mpp.mul(0.5)));
      const base = clamp(tooth(float(0), high).div(mpp).add(0.5), 0, 1).mul(smoothstep(0.5, 2, high.div(mpp)));
      colour.assign(mix(colour, ink(INK.dark), clamp(tooth(float(0), high).add(mpp.mul(1.2)).div(mpp).add(0.5), 0, 1).mul(0.14).mul(lineSeen).mul(sector)));
      colour.assign(mix(colour, lineRgb, base.mul(0.9).mul(lineSeen)));
      const k = fract(t.div(1.25)), gone = k.mul(30).mul(size).add(size.mul(3)), fadeOut = float(1).sub(k).mul(smoothstep(0, 0.12, k));
      const rowF = clamp(tooth(gone, size.mul(9)).div(mpp).add(0.5), 0, 1).mul(forward).mul(fadeOut).mul(0.9);
      const rowB = clamp(tooth(gone.negate().sub(size.mul(6)), size.mul(6)).div(mpp).add(0.5), 0, 1).mul(back).mul(fadeOut).mul(0.9);
      colour.assign(mix(colour, ink(INK.oursLight), rowF.mul(lineSeen)));
      colour.assign(mix(colour, ink(INK.theirsLight), rowB.mul(lineSeen)));
    });
    // (e: the pigment pooled toward the wet edge.)
    If(isLook(FRONT_LOOKS.e), () => { colour.assign(mix(colour, ink(INK.ours), side.mul(exp(dWash.min(0).div(16))).mul(0.2).mul(calm).mul(washSeen))); });
    // e, creep: the wash's own wet edge is the line (darker pigment where the paint stopped); where we gain, tongues
    // of wash seep forward and dry; where we lose, the enemy's seep into ours.
    If(isLook(FRONT_LOOKS.e), () => {
      // (The rim: pigment gathered just inside the edge, a little wider where the paint pooled.)
      const rimWide = across.mul(float(1.5).add(mid.z.mul(1.2))).add(0.8), rim = exp(sq(dWash.add(rimWide).div(rimWide)).negate());
      colour.assign(mix(colour, ink(INK.dark), exp(sq(dWash.add(rimWide).div(rimWide.mul(1.9))).negate()).mul(0.3).mul(lineSeen)));
      colour.assign(mix(colour, mix(ink(INK.ours), ink(INK.line), 0.4), rim.mul(0.92).mul(calm.mul(0.4).add(0.6)).mul(lineSeen)));
      // (Each place on its own beat: the seeping never in step along the line.)
      const k = fract(t.div(5).mul(2).sub(broad.w.mul(0.9))), blotch = smoothstep(0.2, 0.8, mid.w), reachNow = k.mul(blotch.mul(0.6).add(0.4)), drying = float(1).sub(k).pow(0.9).mul(smoothstep(0, 0.1, k));
      const wF = dWash.div(58), seepF = smoothstep(0, 0.06, wF).mul(float(1).sub(smoothstep(reachNow.sub(0.16), reachNow, wF)));
      const edgeF = exp(sq(wF.sub(reachNow).mul(58).div(max(across.mul(1.5), float(2.5)))).negate());
      colour.assign(mix(colour, mix(ink(INK.ours), ink(INK.oursLight), 0.35), seepF.mul(drying).mul(forward).mul(0.6).mul(washSeen)));
      colour.assign(mix(colour, mix(ink(INK.ours), ink(INK.line), 0.3), edgeF.mul(drying).mul(forward).mul(0.2).mul(smoothstep(0.02, 0.1, wF)).mul(washSeen)));
      const wB = dWash.negate().div(58), seepB = smoothstep(0, 0.06, wB).mul(float(1).sub(smoothstep(reachNow.sub(0.16), reachNow, wB)));
      const edgeB = exp(sq(wB.sub(reachNow).mul(58).div(max(across.mul(1.5), float(2.5)))).negate());
      colour.assign(mix(colour, ink(INK.theirs), seepB.mul(drying).mul(back).mul(0.5).mul(washSeen)));
      colour.assign(mix(colour, ink(INK.theirsLight), edgeB.mul(drying).mul(back).mul(0.2).mul(smoothstep(0.02, 0.1, wB)).mul(washSeen)));
    });
    // The line: a brushed stroke (its width a little uneven along it), a dark casing under it.
    const dpx = abs(d).div(across), half = lineHalf.mul(float(0.85).add(mid.z.mul(0.3)));
    colour.assign(mix(colour, ink(INK.dark), clamp(half.add(1.3).sub(dpx).add(0.5), 0, 1).mul(0.32).mul(lineOn).mul(lineSeen)));
    colour.assign(mix(colour, lineRgb, clamp(half.sub(dpx).add(0.5), 0, 1).mul(lineOn).mul(calm.mul(0.35).add(0.65)).mul(lineSeen)));
  });
}
