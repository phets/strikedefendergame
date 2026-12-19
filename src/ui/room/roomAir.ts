/**
 * The ops room's air (in the strike video game; the ops-room main screen, `?room=ops`; the owner, 2026-12-19: the room
 * alive with moving light and air, no people): dust in the projectors' beams and a mug's steam, each faint and slow.
 *
 * - **The dust** in the screen's beam and the table's (SCREEN_DUST, TABLE_DUST): specks laid in the beam's own frame
 *   (from the lens toward its picture, on the screen or the map, a share of the way, and across it), drifting on the
 *   room's still air; lit only inside the beam (dark past its edges, where they wrap round unseen) and only as its
 *   projector is on.
 * - **The steam** (`createSteam`): many faint soft puffs turned to the camera, each leaving the whole coffee's surface
 *   (the props' `steam_origin`, its `userData.radius`), rising a few centimetres, swelling and curling lazily as it
 *   fades.
 * - **Kept clear:** none of them is drawn where it would stand in front of the screen's picture, the see-through map or
 *   the map table (`clearOf`: the view's ray through it meets one of those faces behind it), so the menu's text, the
 *   map's lamps and the table's marks are never covered.
 *
 * Each is one instanced draw; every place is worked out in the vertex shader from a seed and the time (a uniform), so
 * a frame uploads nothing and allocates nothing.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { abs, cameraPosition, cos, cross, dot, float, fract, instancedBufferAttribute, length, cameraProjectionMatrix, max, min, screenSize, normalize, positionLocal, sin, smoothstep, step, uniform, uv, varying, vec3 } from 'three/tsl';
import { markAir } from '../table/relief';

/** A TSL float node (the shaders' sums). */
type Num = THREE.Node<'float'>;
/** A TSL vec3 node. */
type Vec = THREE.Node<'vec3'>;

/** A face kept clear: its middle and its half sides (its two half vectors; its normal their cross). */
export interface ClearFace { mid: THREE.Vector3; halfA: THREE.Vector3; halfB: THREE.Vector3 }

/** A face kept clear, as uniforms. */
interface ClearUniforms { mid: Vec; a: Vec; b: Vec }

/** How many faces are kept clear. */
const CLEAR_FACES = 3;

/** The faces `faces` as uniforms (a missing one far below the floor and tiny). */
function clearUniforms(faces: readonly ClearFace[]): ClearUniforms[] {
  const out: ClearUniforms[] = [];
  for (let k = 0; k < CLEAR_FACES; k++) {
    const f = faces[k];
    out.push({
      mid: uniform(f ? f.mid.clone() : new THREE.Vector3(0, -1000, 0)) as unknown as Vec,
      a: uniform(f ? f.halfA.clone() : new THREE.Vector3(1e-3, 0, 0)) as unknown as Vec,
      b: uniform(f ? f.halfB.clone() : new THREE.Vector3(0, 0, 1e-3)) as unknown as Vec,
    });
  }
  return out;
}

/** 1 where a thing at `p` is seen against none of the faces `faces`, fading to 0 just inside one's edge. */
function clearOf(p: Vec, faces: readonly ClearUniforms[]): Num {
  let keep: Num = float(1) as Num;
  for (const f of faces) {
    const n = cross(f.a, f.b), d = p.sub(cameraPosition), t = dot(f.mid.sub(cameraPosition), n).div(dot(d, n));
    const hit = cameraPosition.add(d.mul(t)).sub(f.mid);
    const x = abs(dot(hit, f.a).div(dot(f.a, f.a))), y = abs(dot(hit, f.b).div(dot(f.b, f.b)));
    const inside = smoothstep(1.12, 1.0, x).mul(smoothstep(1.12, 1.0, y)).mul(step(1, t));
    keep = keep.mul(float(1).sub(inside));
  }
  return keep;
}

/** Seeds `count` × 4 in 0..1, the same every page (`salt` the stream). */
function seedsOf(count: number, salt: number): THREE.Node<'vec4'> {
  const seeds = new Float32Array(count * 4);
  let s = salt;
  for (let k = 0; k < seeds.length; k++) { s = (s * 16807) % 2147483647; seeds[k] = s / 2147483647; }
  return instancedBufferAttribute(new THREE.InstancedBufferAttribute(seeds, 4)) as unknown as THREE.Node<'vec4'>;
}

/** The dust: their size on the screen (px, least and most, at any distance: the owner, 2026-12-19, "let all the dust be
 * 1 to 2 pixels, so no big blobs"), how far past the picture's edge they wrap (share of its half), and their
 * drift across the beam and their sinking (shares of the beam a second). */
const MOTES = { px: [1, 2], wrap: 1.35, drift: 0.011, sink: 0.004 } as const;

/** A beam's dust: its draw's name, how many specks, their light, the beam's share they lie in (from the lens: least,
 * most), and their seeds' stream. */
interface DustKind { name: string; count: number; light: number; along: readonly [number, number]; salt: number }

/** The screen projector's beam's dust: seen against the dark wall above the screen between the lens and the picture. */
export const SCREEN_DUST: DustKind = { name: 'ops room beam dust', count: 1800, light: 0.7, along: [0.1, 0.88], salt: 911 };
/** The table projector's: sparse, from high in its cone down to a hand over the map (the owner, 2026-12-19: "dust in
 * the beam of light that is being projected onto the map from above"), each speck too small to hide a mark. */
export const TABLE_DUST: DustKind = { name: 'ops room table dust', count: 1100, light: 1, along: [0.35, 0.93], salt: 4271 };

/** The beam the dust lies in: the lens, the picture's middle and its half sides (its half width and half height). */
export interface Beam { lens: THREE.Vector3; mid: THREE.Vector3; halfW: THREE.Vector3; halfH: THREE.Vector3 }

/** A quad turned to the camera at `centre`, `w` wide and `h` high (turned about the vertical alone with `upright`). */
function facing(centre: Vec, w: Num, h: Num, upright: boolean): Vec {
  // (Its face toward the camera: right × up along the way to it; turned about the vertical alone, right is up × that
  // way.)
  const toCamera = cameraPosition.sub(centre), right = upright ? normalize(cross(vec3(0, 1, 0), toCamera)) : normalize(cross(toCamera, vec3(0, 1, 0)));
  const up = upright ? vec3(0, 1, 0) : cross(normalize(toCamera), right);
  return centre.add(right.mul(positionLocal.x.mul(w))).add(up.mul(positionLocal.y.mul(h)));
}

/** The dust's place in the beam (`lens`, `mid`, `hw`, `hh`) at `time`: across and up its picture (shares of its half
 * sides, wrapping past its edges) and along it from the lens (share). */
function dustPlace(seed: THREE.Node<'vec4'>, time: Num) {
  const wrap = (s: Num, v: Num) => fract(s.add(time.mul(v))).mul(2 * MOTES.wrap).sub(MOTES.wrap);
  const across = wrap(seed.x, seed.w.sub(0.5).mul(2 * MOTES.drift)).add(sin(time.mul(0.13).add(seed.y.mul(40))).mul(0.03));
  const high = wrap(seed.y, seed.x.sub(0.7).mul(MOTES.sink * 2)).add(cos(time.mul(0.11).add(seed.w.mul(30))).mul(0.03));
  const share = fract(seed.z.add(time.mul(seed.x.sub(0.5).mul(0.004))));
  return { across, high, share };
}

/** Dust of kind `kind` in a projector's beam `beam`, kept off `faces`: its mesh, and `set(tS, on)` its time and its
 * projector's light (0 to 1). */
export function createBeamDust(kind: DustKind, beam: Beam, faces: readonly ClearFace[]): { mesh: THREE.InstancedMesh; set(tS: number, on: number): void } {
  const seed = seedsOf(kind.count, kind.salt), time = uniform(0), power = uniform(0), clear = clearUniforms(faces);
  const pictureToScreen = uniform(1).onRenderUpdate(({ renderer }) => (renderer?.getPixelRatio() ?? 1) / (globalThis.devicePixelRatio || 1));
  const lens = uniform(beam.lens.clone()), mid = uniform(beam.mid.clone()), hw = uniform(beam.halfW.clone()), hh = uniform(beam.halfH.clone());
  const { across, high, share } = dustPlace(seed, time as unknown as Num);
  const a = float(kind.along[0]).add(share.mul(kind.along[1] - kind.along[0]));
  const centre = lens.add(mid.add(hw.mul(across)).add(hh.mul(high)).sub(lens).mul(a)) as unknown as Vec;
  // (A pixel's size in the world where the speck stands: its distance over the projection's vertical scale and the
  // screen's height in pixels.)
  const pxM = length(cameraPosition.sub(centre)).mul(2).div((cameraProjectionMatrix as unknown as { element(i: number): { element(j: number): THREE.Node<'float'> } }).element(1).element(1).mul(screenSize.y));
  // (The speck's width in the picture's own pixels: the owner's 1 to 2 are the screen's pixels, so scaled by the
  // picture's pixels to the screen's (below 1 when drawn under the screen's size: a rung's scale, hiDpi off on a HiDPI
  // screen), never under one of the picture's.)
  const core = max(float(MOTES.px[0]).add(seed.w.mul(MOTES.px[1] - MOTES.px[0])).mul(pictureToScreen), 1);
  // (The quad twice the speck: its soft round falls off to nothing at half its side.)
  const size = pxM.mul(core).mul(2);
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  material.positionNode = facing(centre, size, size, false);
  // (Lit inside the beam alone; faded at the ends of its run along it, where it wraps; glinting slowly as it turns.)
  const inBeam = smoothstep(1, 0.85, abs(across)).mul(smoothstep(1, 0.85, abs(high))).mul(smoothstep(0, 0.06, share)).mul(smoothstep(1, 0.94, share));
  const glint = float(0.3).add(sin(time.mul(seed.z.mul(0.9).add(0.3)).add(seed.x.mul(60))).mul(0.5).add(0.5).pow(3).mul(0.7));
  const lit = varying(inBeam.mul(glint).mul(clearOf(centre, clear)), 'vDustLit');
  const r = length(uv().sub(0.5)).mul(2), glow = smoothstep(1, 0, r).pow(2).mul(lit).mul(kind.light).mul(power);
  material.colorNode = vec3(1, 0.95, 0.86).mul(glow);
  // (Drawn only where the speck shows: its core, within a pixel of its middle (so never over 2 pixels across), and only
  // where it adds light. The quad writes the air's mark over the chain's albedo wherever it draws (not blended: the
  // mark's target takes the quad's pixels whole), and the felt behind the see-through map, kept clear of the dust (lit
  // 0) but deep in the board's occlusion, showed through each unseen quad un-occluded: pale-blue squares of 3 to 5
  // pixels (the owner, 2026-12-19, "the dust specks are bigger than 2 px in front of the glass map").)
  const reach = min(float(0.6), float(0.99).div(varying(core, 'vDustCore')));
  material.opacityNode = step(r, reach).mul(step(0.004, glow));
  material.alphaTest = 0.5;
  markAir(material);
  const mesh = instanced(kind.name, material, kind.count);
  return { mesh, set(tS, on) { time.value = tS; power.value = on; } };
}

/** Steam's kind: how many puffs, a puff's life (s), its rise (m), its lazy curl's width (m) and its turns a metre, its
 * size (m, at the start and the end), its colour and its strongest opacity, and the disc it leaves (m, its radius when
 * the prop gives none). */
interface SteamKind { count: number; lifeS: number; riseM: number; curlM: number; turns: number; sizeM: readonly [number, number]; rgb: readonly [number, number, number]; alpha: number; discM: number }

/** A mug's steam (the owner, 2026-12-19: "the steam should be coming off the whole surface of the coffee", not a
 * cigarette's thread): many faint, wide, soft puffs leaving the whole coffee, rising a few centimetres, swelling and
 * curling lazily, gone within some 12 cm; pale warm white, very thin. */
export const STEAM: SteamKind = { count: 56, lifeS: 2.6, riseM: 0.12, curlM: 0.018, turns: 9, sizeM: [0.025, 0.07], rgb: [1, 0.96, 0.9], alpha: 0.075, discM: 0.035 };

/** Steam `name` of kind `k` off a disc of radius `radiusM` (none: the kind's) about `origin` (the coffee's middle), kept
 * off `faces`: its mesh, and `set(tS)` its time. */
export function createSteam(name: string, k: SteamKind, origin: THREE.Vector3, radiusM: number | null, faces: readonly ClearFace[]): { mesh: THREE.InstancedMesh; set(tS: number): void } {
  const seed = seedsOf(k.count, name.length * 977 + 13), time = uniform(0), at = uniform(origin.clone()), clear = clearUniforms(faces);
  // (Each puff's age: its own share of a life (seed.w, spread evenly), a little jitter, the time; its life a little
  // longer or shorter than the next's.)
  const life = float(k.lifeS).mul(seed.z.mul(0.5).add(0.75));
  const age = fract(time.div(life).add(seed.w).add(seed.x.mul(0.04)));
  // (Where it leaves the coffee: anywhere on its disc, evenly; drawn again each life from the cycle's index.)
  const cycle = time.div(life).add(seed.w).sub(age), pick = fract(sin(cycle.mul(12.9898).add(seed.x.mul(78.233))).mul(43758.5453));
  const pick2 = fract(sin(cycle.mul(39.3468).add(seed.y.mul(11.135))).mul(24634.6345));
  const radius = float(radiusM ?? k.discM).mul(0.9), r = radius.mul(pick.sqrt()), turn = pick2.mul(Math.PI * 2);
  const h = age.pow(0.8).mul(k.riseM), wide = age.mul(k.curlM);
  const swirl = h.mul(k.turns).sub(time.mul(0.6)).add(seed.y.mul(6.28));
  const centre = at.add(vec3(cos(turn).mul(r).add(sin(swirl).mul(wide)), h.add(0.004), sin(turn).mul(r).add(cos(swirl.mul(0.8).add(1.7)).mul(wide)))) as unknown as Vec;
  const size = float(k.sizeM[0]).add(age.pow(0.7).mul(k.sizeM[1] - k.sizeM[0]));
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  // (A soft round puff turned to the camera, a little wider than high.)
  material.positionNode = facing(centre, size.mul(1.25), size, false);
  const fade = varying(smoothstep(0, 0.15, age).mul(float(1).sub(age).pow(1.8)).mul(clearOf(centre, clear)), `v${name.replace(/\W/g, '')}Fade`);
  const rr = length(uv().sub(0.5)).mul(2);
  material.colorNode = vec3(...k.rgb);
  material.opacityNode = smoothstep(1, 0, rr).pow(2.2).mul(fade).mul(k.alpha);
  // (Marked as the room's air for the table chain, the see-through rim of each quad not drawn at all: its targets
  // other than the picture take the quad's whole pixels.)
  markAir(material); material.alphaTest = 0.002;
  const mesh = instanced(name, material, k.count);
  return { mesh, set(tS) { time.value = tS; } };
}

/** An instanced draw `name` of `count` unit quads in `material`, never culled, casting nothing. */
function instanced(name: string, material: THREE.Material, count: number): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, count);
  mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false; mesh.renderOrder = 10; mesh.name = name;
  return mesh;
}
