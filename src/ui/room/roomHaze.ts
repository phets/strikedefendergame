/**
 * The ops room's stale smoke (in the strike video game; the ops-room main screen, `?room=ops`; the owner, 2026-12-19:
 * "a thin layer of stale smoke in the room"): a faint warm-grey haze lying in the room's upper air, denser toward the
 * ceiling and thinning toward the floor, drifting in thin slow tendrils (the owner: "make the smoke more wispy"). A term in the table's post chain
 * (tableChain.ts), worked out per pixel from the room's depth, with no marching and no extra pass:
 *
 * - **The veil:** the haze's optical depth along the view's ray to the surface, its density's height profile integrated
 *   exactly (`opticalDepth`), its slow tendrils (domain-warped noise's ridges) sampled at two points on the ray; the surface seen through it
 *   (`exp(-depth)`), the haze's own dim light over it. It lowers contrast where the ray is long: the far walls, the
 *   ceiling.
 * - **The beams:** the screen's and the table's projector each a soft shaft: the haze lit inside its picture's pyramid,
 *   sampled three times across the ray's chord through it (about its nearest pass by the beam's axis), as its projector
 *   is on.
 * - **The cigarette smoke** (the owner, 2026-12-19: "an extra layer of stale cigarette smoke at eye-height in the
 *   room"): a thin band at standing eye height, its middle wavering, in slow wispy level streaks; cool grey in its own
 *   dim light, warmer where a beam or a trough lights it. Crossed once by each ray (`bandRunM`), at no marching cost.
 * - **The troughs:** a faint glow about each fluorescent trough, the haze's in-scatter from a point light (closed form).
 * - **Kept clear:** where the view sees the screen's picture or the see-through map, the haze and its light are mostly
 *   left out, so the menu's text and the board's lines and lamps stay crisp. The map table is not: the smoke goes over
 *   it as anywhere (the owner, 2026-12-19: "let the smoke go over the map"), the table beam's shaft fading out only in
 *   the last HAZE.surfaceM over its face.
 *
 * Its place (the beams, the troughs, the faces, the room's floor and ceiling) and its time and projectors' light move
 * through module uniforms (`placeHaze`, `stirHaze`, `clearHaze`): a frame uploads a few numbers and allocates nothing.
 * Pure picture: nothing here decides anything in the game.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { abs, atan, cross, dot, exp, float, getViewPosition, length, max, min, mix, mx_noise_float, normalize, screenUV, select, sin, smoothstep, step, uniform, vec3, vec4 } from 'three/tsl';
import type { Beam, ClearFace } from './roomAir';

/** A TSL float node. */
type Num = THREE.Node<'float'>;
/** A TSL vec3 node. */
type Vec = THREE.Node<'vec3'>;

/** The haze's look: its density at the ceiling (1/m), the floor's share of it (`floor`), how quickly it thins down from
 * the ceiling (`fall`: e-folds over the room's height), the share of it lying in tendrils (`layers`), their size (`tendril`:
 * higher finer) and their mean (`tendrilMean`, to keep the whole the same), the haze's own light (linear, warm grey),
 * the beams' light in it, the troughs', how far over its picture a beam's shaft fades out (m), and how much of it stays
 * over a face kept clear (the veil; the light, over the screen and the board). Its own light low and the beams' high
 * (the AAA audit's gap 11, 2026-12-19): it shows in the light, not as a grey lift over the dark (the density kept). */
export const HAZE = {
  density: 0.044, floor: 0.12, fall: 2.6, layers: 0.4, tendril: 0.6, tendrilMean: 0.65,
  rgb: [0.62, 0.575, 0.51] as const, ambient: 0.02,
  beam: 3.4, trough: 0.1, surfaceM: 0.15,
  clearVeil: 0.35, clearLight: 0.04,
} as const;

/** The stale cigarette smoke's band (the owner, 2026-12-19: "an extra layer of stale cigarette smoke at eye-height in
 * the room"): its middle above the floor, m (standing eye height), its half thickness (a gaussian's, m), its density
 * there (1/m), its tendrils' size (higher finer), how far its middle wavers up and down (m), the least slope a ray is
 * taken to cross it at (a level ray's run through it held finite), its colour (a cool grey, warm in the light), its own
 * light, and its beams' and troughs' light. */
export const SMOKE = {
  eyeM: 1.65, thickM: 0.12, density: 0.36, tendril: 0.9, waverM: 0.07, minSlope: 0.12,
  rgb: [0.56, 0.575, 0.6] as const, ambient: 0.04, beam: 0.28, trough: 0.6,
} as const;

/** How far a ray rising `dy` a metre (its direction's unit vertical) runs through the smoke's band, weighted by its
 * profile (m: the gaussian's integral over the ray), steep rays the band's thickness, level ones held by its least
 * slope. */
export function bandRunM(dy: number): number {
  return (SMOKE.thickM * Math.sqrt(Math.PI)) / Math.max(Math.abs(dy), SMOKE.minSlope);
}

/** The haze's density at height share `h` (0 the floor, 1 the ceiling), over its ceiling's (HAZE.density). */
export function heightDensity(h: number): number {
  return HAZE.floor + Math.exp(HAZE.fall * (h - 1));
}

/** `(e^x - 1) / x`, its limit 1 at 0 (the exponential's integral's share). */
export function expRise(x: number): number {
  return Math.abs(x) < 1e-4 ? 1 + x / 2 + (x * x) / 6 : Math.expm1(x) / x;
}

/** The haze's optical depth (over HAZE.density) along a ray of length `lengthM` starting at height share `h0` and rising
 * `dh` a metre: `heightDensity` integrated exactly along it. */
export function opticalDepth(h0: number, dh: number, lengthM: number): number {
  return HAZE.floor * lengthM + Math.exp(HAZE.fall * (h0 - 1)) * lengthM * expRise(HAZE.fall * dh * lengthM);
}

/** How many troughs glow (the layout's; slots past them stay dark). */
const TROUGHS = 4;

/** A beam's uniforms: its lens, its picture's middle and half sides, its projector's light. */
interface BeamUniforms { lens: THREE.UniformNode<'vec3', THREE.Vector3>; mid: THREE.UniformNode<'vec3', THREE.Vector3>; hw: THREE.UniformNode<'vec3', THREE.Vector3>; hh: THREE.UniformNode<'vec3', THREE.Vector3>; on: THREE.UniformNode<'float', number> }
/** A face kept clear, as uniforms. */
interface FaceUniforms { mid: THREE.UniformNode<'vec3', THREE.Vector3>; a: THREE.UniformNode<'vec3', THREE.Vector3>; b: THREE.UniformNode<'vec3', THREE.Vector3> }

const v3 = (x = 0, y = 0, z = 0) => uniform(new THREE.Vector3(x, y, z));
const beamUniforms = (): BeamUniforms => ({ lens: v3(), mid: v3(0, -1, 0), hw: v3(1e-3), hh: v3(0, 0, 1e-3), on: uniform(0) });
/** A face far below the floor and tiny: none. */
const faceUniforms = (): FaceUniforms => ({ mid: v3(0, -1000, 0), a: v3(1e-3), b: v3(0, 0, 1e-3) });

/** The haze's place and time, set by the room's life (roomAlive.ts) and read by the post chain. */
const U = {
  on: uniform(0), timeS: uniform(0), floorY: uniform(0), ceilingY: uniform(3),
  beams: [beamUniforms(), beamUniforms()],
  troughs: Array.from({ length: TROUGHS }, () => v3(0, -1000, 0)),
  faces: [faceUniforms(), faceUniforms(), faceUniforms()],
};

/** What the haze lies in: the room's floor and ceiling heights, m, the screen's beam (none: no screen) and the table's,
 * the troughs' covers' middles, and the faces kept clear. */
export interface HazePlace { floorY: number; ceilingY: number; screenBeam: Beam | null; tableBeam: Beam; troughs: readonly THREE.Vector3[]; faces: readonly ClearFace[] }

/** Lays the haze in the room `p` (once a room is built), still dark till `stirHaze`. */
export function placeHaze(p: HazePlace): void {
  U.floorY.value = p.floorY; U.ceilingY.value = Math.max(p.floorY + 0.5, p.ceilingY);
  const beams = [p.screenBeam, p.tableBeam];
  beams.forEach((b, k) => {
    const u = U.beams[k]!;
    if (!b) { u.mid.value.set(0, -1000, 0); u.on.value = 0; return; }
    u.lens.value.copy(b.lens); u.mid.value.copy(b.mid); u.hw.value.copy(b.halfW); u.hh.value.copy(b.halfH);
  });
  U.troughs.forEach((t, k) => { const at = p.troughs[k]; if (at) t.value.copy(at); else t.value.set(0, -1000, 0); });
  U.faces.forEach((f, k) => {
    const face = p.faces[k];
    if (face) { f.mid.value.copy(face.mid); f.a.value.copy(face.halfA); f.b.value.copy(face.halfB); } else { f.mid.value.set(0, -1000, 0); f.a.value.set(1e-3, 0, 0); f.b.value.set(0, 0, 1e-3); }
  });
  // (`?haze=0`: the room without it, to compare.)
  U.on.value = typeof location !== 'undefined' && new URLSearchParams(location.search).get('haze') === '0' ? 0 : 1;
}

/** The haze at time `tS`, s, its beams lit as their projectors are (the screen's, the table's: 0 to 1). */
export function stirHaze(tS: number, screenOn: number, tableOn: number): void {
  U.timeS.value = tS; U.beams[0]!.on.value = screenOn; U.beams[1]!.on.value = tableOn;
}

/** The haze gone (the room left). */
export function clearHaze(): void {
  U.on.value = 0; U.beams[0]!.on.value = 0; U.beams[1]!.on.value = 0;
}

/** Thin drifting tendrils at `p`, `scale` their size (higher: finer), 0 to about 1: domain-warped Perlin noise taken
 * as its ridges (where it crosses zero), stretched level (finer up and down than across), so the smoke lies in thin
 * curls and level streaks with gaps between them, moving slowly. */
function tendrilsAt(p: Vec, scale: number): Num {
  const t = U.timeS as unknown as Num;
  const q = vec3(p.x.mul(scale).add(t.mul(0.035)), p.y.mul(scale * 3.2), p.z.mul(scale).sub(t.mul(0.022)));
  const warp = mx_noise_float(vec3(q.x.mul(0.45), q.y.mul(0.3).add(t.mul(0.02)), q.z.mul(0.45)));
  const n = mx_noise_float(vec3(q.x.add(warp.mul(2.2)), q.y.add(warp.mul(0.7)), q.z.sub(warp.mul(1.8))));
  return float(1).sub(abs(n).mul(1.1)).clamp(0, 1).pow(1.5);
}

/** The haze's layers at `p`: about 1 on the whole, in tendrils (HAZE.layers of it) over an even share. */
function layersAt(p: Vec): Num {
  return float(1 - HAZE.layers).add(tendrilsAt(p, HAZE.tendril).mul(HAZE.layers / HAZE.tendrilMean));
}

/** The haze's density (over HAZE.density) at `p`, with its layers. */
function densityAt(p: Vec): Num {
  const h = p.y.sub(U.floorY).div((U.ceilingY as unknown as Num).sub(U.floorY));
  return float(HAZE.floor).add(exp(h.sub(1).mul(HAZE.fall))).mul(layersAt(p)).max(0);
}

/** 1 where face `f` stands before the surface (the ray `d` from `o` meets it inside, no farther than the surface), with
 * a soft edge just outside it. */
function seesFace(o: Vec, d: Vec, f: FaceUniforms): Num {
  const n = cross(f.a, f.b), t = dot(f.mid.sub(o), n).div(dot(d, n));
  const hit = o.add(d.mul(t)).sub(f.mid);
  const x = abs(dot(hit, f.a).div(dot(f.a, f.a))), y = abs(dot(hit, f.b).div(dot(f.b, f.b)));
  return smoothstep(1.15, 1.0, x).mul(smoothstep(1.15, 1.0, y)).mul(step(0, t)).mul(step(t, 1.03));
}

/** Beam `b`'s light at `p`: inside its picture's pyramid (soft edged), brighter nearer the lens. */
function beamAt(b: BeamUniforms, p: Vec): Num {
  const axis = b.mid.sub(b.lens), v = p.sub(b.lens), a = dot(v, axis).div(dot(axis, axis));
  const x = abs(dot(v, b.hw).div(dot(b.hw, b.hw).mul(a.max(0.02)))), y = abs(dot(v, b.hh).div(dot(b.hh, b.hh).mul(a.max(0.02))));
  const inside = smoothstep(1.02, 0.7, x).mul(smoothstep(1.02, 0.7, y)).mul(smoothstep(0.04, 0.2, a)).mul(smoothstep(0, HAZE.surfaceM, float(1).sub(a).mul(length(axis))));
  return inside.mul(min(float(0.5).div(a.max(0.2)).pow(2), 2.5));
}

/** Beam `b`'s scattered light along the ray from `o` along unit `d` to the surface `lengthM` away: three samples across
 * its chord through the beam about the ray's nearest pass by the beam's axis. */
function beamScatter(b: BeamUniforms, o: Vec, d: Vec, lengthM: Num): Num {
  const axis = b.mid.sub(b.lens), u = normalize(axis), w0 = o.sub(b.lens);
  const c = dot(d, u), denom = float(1).sub(c.mul(c)).max(0.04);
  const tNear = c.mul(dot(u, w0)).sub(dot(d, w0)).div(denom).clamp(0, lengthM);
  const share = dot(o.add(d.mul(tNear)).sub(b.lens), u).div(length(axis)).clamp(0.05, 1);
  const chord = share.mul(length(b.hw).mul(length(b.hh)).sqrt()).mul(2).div(denom.sqrt());
  let sum: Num = float(0) as Num;
  for (const k of [-0.33, 0, 0.33]) {
    const p = o.add(d.mul(tNear.add(chord.mul(k)).clamp(0, lengthM))) as unknown as Vec;
    sum = sum.add(beamAt(b, p).mul(densityAt(p)));
  }
  return sum.mul(chord.min(lengthM).div(3)).mul(b.on);
}

/** Trough `at`'s glow along the ray from `o` along unit `d` to `lengthM`: a point light's in-scatter, closed form. */
function troughGlow(at: Vec, o: Vec, d: Vec, lengthM: Num): Num {
  const w = at.sub(o), t0 = dot(w, d), h = dot(w, w).sub(t0.mul(t0)).max(0.0025).sqrt();
  const high = at.y.sub(U.floorY).div((U.ceilingY as unknown as Num).sub(U.floorY));
  return atan(lengthM.sub(t0).div(h)).sub(atan(t0.negate().div(h))).div(h).mul(exp(high.sub(1).mul(HAZE.fall)).add(HAZE.floor));
}

/** The smoke's wisps at `p` (0 to about 1): finer tendrils than the haze's, with gaps between them. */
function wispsAt(p: Vec): Num {
  return tendrilsAt(p, SMOKE.tendril);
}

/** The smoke band over the colour `under` along the ray from `o` along unit `d` to `lengthM`: crossed once at its
 * wavering middle, its run there `bandRunM`, lit by its own light, the beams and the troughs at the crossing. */
function smokeBand(under: Vec, o: Vec, d: Vec, lengthM: Num, veilKeep: Num, lightKeep: Num, on: Num): Vec {
  const t = U.timeS as unknown as Num, floorY = U.floorY as unknown as Num;
  // (Its middle wavers over the room: taken at the ray's crossing of the level middle, then crossed again there.)
  const eye = floorY.add(SMOKE.eyeM), cross0 = eye.sub(o.y).div(d.y), p0 = o.add(d.mul(cross0.clamp(0, lengthM)));
  const mid = eye.add(sin(p0.x.mul(0.6).add(t.mul(0.05))).mul(SMOKE.waverM)).add(sin(p0.z.mul(0.9).sub(t.mul(0.037))).mul(SMOKE.waverM * 0.6));
  const slope = abs(d.y).max(SMOKE.minSlope), tCross = mid.sub(o.y).div(d.y), run = float(SMOKE.thickM * Math.sqrt(Math.PI)).div(slope);
  // (Seen only where the band lies before the surface (soft over its thickness along the ray) and ahead of the camera.)
  const half = float(SMOKE.thickM * 1.5).div(slope), before = smoothstep(half.negate(), half, lengthM.sub(tCross)).mul(step(0, tCross.add(half)));
  const at = o.add(d.mul(tCross.clamp(0, lengthM))) as unknown as Vec;
  const thick = run.mul(wispsAt(at)).mul(before).mul(SMOKE.density).mul(veilKeep).mul(on), through = exp(thick.negate());
  let glow: Num = float(0) as Num;
  for (const tr of U.troughs) { const w = (tr as unknown as Vec).sub(at); glow = glow.add(float(1).div(dot(w, w).add(0.3))); }
  const lit = beamAt(U.beams[0]!, at).mul(U.beams[0]!.on).add(beamAt(U.beams[1]!, at).mul(U.beams[1]!.on)).mul(SMOKE.beam).add(glow.mul(SMOKE.trough)).mul(lightKeep);
  // (Cool grey in its own dim light, warmer where the lamps light it.)
  const rgb = mix(vec3(...SMOKE.rgb), vec3(...HAZE.rgb), lit.clamp(0, 1));
  return under.mul(through).add(rgb.mul(float(1).sub(through)).mul(lit.add(SMOKE.ambient))) as unknown as Vec;
}

/** The room's colour `seen` (linear) through the haze, its depth `depth` (the room's pass's, sampled here at the
 * screen's point) seen by `camera`; `share` how much of the pixel is the room's own (0 where the battle's world is laid
 * in). */
export function hazed(seen: Vec, depth: THREE.TextureNode, camera: THREE.Camera, share: Num): Vec {
  const projInv = uniform(camera.projectionMatrixInverse), world = uniform(camera.matrixWorld);
  const viewP = getViewPosition(screenUV, depth.sample(screenUV).r, projInv) as unknown as Vec;
  const o = world.mul(vec4(0, 0, 0, 1)).xyz as unknown as Vec, p = world.mul(vec4(viewP, 1)).xyz as unknown as Vec;
  const ray = p.sub(o), lengthM = length(ray).min(40) as Num, d = normalize(ray) as unknown as Vec;
  // (The veil: the height profile integrated exactly, its layers sampled at two points along the ray.)
  const span = (U.ceilingY as unknown as Num).sub(U.floorY), h0 = o.y.sub(U.floorY).div(span), dh = d.y.div(span);
  const x = dh.mul(lengthM).mul(HAZE.fall), rise = select(abs(x).lessThan(1e-3), x.mul(0.5).add(1), exp(x).sub(1).div(x));
  const depthOf = float(HAZE.floor).mul(lengthM).add(exp(h0.sub(1).mul(HAZE.fall)).mul(lengthM).mul(rise));
  const layers = layersAt(o.add(ray.mul(0.3)) as unknown as Vec).add(layersAt(o.add(ray.mul(0.7)) as unknown as Vec)).div(2);
  // (Only the screen and the see-through board kept clear: the smoke goes over the map table as anywhere else (the
  // owner, 2026-12-19: "let the smoke go over the map"), the beam's shaft fading out just over its face (beamAt).)
  const clear = max(seesFace(o, ray as unknown as Vec, U.faces[0]!), seesFace(o, ray as unknown as Vec, U.faces[1]!));
  const on = (U.on as unknown as Num).mul(share);
  const veilKeep = float(1).sub(clear.mul(1 - HAZE.clearVeil)), lightKeep = float(1).sub(clear.mul(1 - HAZE.clearLight));
  const thick = depthOf.mul(layers.max(0)).mul(HAZE.density).mul(veilKeep).mul(on), through = exp(thick.negate());
  const rgb = vec3(...HAZE.rgb);
  // (The light in it: the beams' shafts and the troughs' glow, only where it is.)
  const beams = beamScatter(U.beams[0]!, o, d, lengthM).add(beamScatter(U.beams[1]!, o, d, lengthM)).mul(HAZE.beam);
  let glow: Num = float(0) as Num;
  for (const t of U.troughs) glow = glow.add(troughGlow(t as unknown as Vec, o, d, lengthM));
  const light = beams.add(glow.mul(HAZE.trough)).mul(HAZE.density).mul(lightKeep).mul(on);
  const veiled = seen.mul(through).add(rgb.mul(float(1).sub(through).mul(HAZE.ambient).add(light))) as unknown as Vec;
  // (The cigarette smoke's band at eye height over it.)
  return smokeBand(veiled, o, d, lengthM, veilKeep, lightKeep, on);
}
