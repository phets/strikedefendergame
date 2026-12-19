/**
 * The ops room's air (in the strike video game; the ops-room main screen, `?room=ops`; the owner, 2026-12-19: the room
 * alive with moving light and air, no people): dust in the projectors' beams and a mug's steam, each faint and slow.
 *
 * - **The dust** in the screen's beam and the table's (SCREEN_DUST, TABLE_DUST): specks laid in the beam's own frame
 *   (from the lens toward its picture, on the screen or the map, a share of the way, and across it), drifting on the
 *   room's still air; lit only inside the beam (dark past its edges, where they wrap round unseen) and only as its
 *   projector is on.
 * - **The steam** (`createWisp`): soft quads turned to the camera about the vertical, each rising from its origin (the
 *   props' `steam_origin`) over its life, a thin thread at first, curling and spreading as
 *   it fades.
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
import { abs, cameraPosition, cos, cross, dot, float, fract, instancedBufferAttribute, length, cameraProjectionMatrix, screenSize, normalize, positionLocal, sin, smoothstep, step, uniform, uv, varying, vec3 } from 'three/tsl';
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
export interface DustKind { name: string; count: number; light: number; along: readonly [number, number]; salt: number }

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
  const lens = uniform(beam.lens.clone()), mid = uniform(beam.mid.clone()), hw = uniform(beam.halfW.clone()), hh = uniform(beam.halfH.clone());
  const { across, high, share } = dustPlace(seed, time as unknown as Num);
  const a = float(kind.along[0]).add(share.mul(kind.along[1] - kind.along[0]));
  const centre = lens.add(mid.add(hw.mul(across)).add(hh.mul(high)).sub(lens).mul(a)) as unknown as Vec;
  // (A pixel's size in the world where the speck stands: its distance over the projection's vertical scale and the
  // screen's height in pixels.)
  const pxM = length(cameraPosition.sub(centre)).mul(2).div((cameraProjectionMatrix as unknown as { element(i: number): { element(j: number): THREE.Node<'float'> } }).element(1).element(1).mul(screenSize.y));
  // (The quad twice the speck: its soft round falls off to nothing at half its side.)
  const size = pxM.mul(float(MOTES.px[0]).add(seed.w.mul(MOTES.px[1] - MOTES.px[0]))).mul(2);
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  material.positionNode = facing(centre, size, size, false);
  // (Lit inside the beam alone; faded at the ends of its run along it, where it wraps; glinting slowly as it turns.)
  const inBeam = smoothstep(1, 0.85, abs(across)).mul(smoothstep(1, 0.85, abs(high))).mul(smoothstep(0, 0.06, share)).mul(smoothstep(1, 0.94, share));
  const glint = float(0.3).add(sin(time.mul(seed.z.mul(0.9).add(0.3)).add(seed.x.mul(60))).mul(0.5).add(0.5).pow(3).mul(0.7));
  const lit = varying(inBeam.mul(glint).mul(clearOf(centre, clear)), 'vDustLit');
  const r = length(uv().sub(0.5)).mul(2);
  material.colorNode = vec3(1, 0.95, 0.86).mul(smoothstep(1, 0, r).pow(2)).mul(lit).mul(kind.light).mul(power);
  markAir(material);
  const mesh = instanced(kind.name, material, kind.count);
  return { mesh, set(tS, on) { time.value = tS; power.value = on; } };
}

/** A rising wisp's kind: how many quads, its life (s), its rise (m), its curl's width at the top (m) and its turns a
 * metre, its quads' size (m, at the start and the end), its colour and its strongest opacity. */
export interface WispKind { count: number; lifeS: number; riseM: number; curlM: number; turns: number; sizeM: readonly [number, number]; rgb: readonly [number, number, number]; alpha: number }

/** A mug's steam: short, faint, whiter, quickly gone. */
export const STEAM: WispKind = { count: 36, lifeS: 3.2, riseM: 0.14, curlM: 0.025, turns: 14, sizeM: [0.012, 0.04], rgb: [0.85, 0.87, 0.9], alpha: 0.12 };

/** A wisp `name` of kind `k` rising from `origin`, kept off `faces`: its mesh, and `set(tS)` its time. */
export function createWisp(name: string, k: WispKind, origin: THREE.Vector3, faces: readonly ClearFace[]): { mesh: THREE.InstancedMesh; set(tS: number): void } {
  const seed = seedsOf(k.count, name.length * 977 + 13), time = uniform(0), at = uniform(origin.clone()), clear = clearUniforms(faces);
  // (Each quad's age: its own share of a life (seed.w, spread evenly), a little jitter, the time.)
  const age = fract(time.div(k.lifeS).add(seed.w).add(seed.x.mul(0.04)));
  const h = age.mul(k.riseM), wide = age.pow(1.6).mul(k.curlM);
  const swirl = h.mul(k.turns).sub(time.mul(0.9)).add(seed.y.mul(1.2));
  const sway = sin(time.mul(0.23)).mul(0.012).mul(age);
  const centre = at.add(vec3(sin(swirl).mul(wide).add(sway), h, cos(swirl.mul(0.8).add(1.7)).mul(wide))) as unknown as Vec;
  const size = float(k.sizeM[0]).add(age.mul(k.sizeM[1] - k.sizeM[0]));
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  // (A thread drawn out long and thin at its foot, rounder as it spreads.)
  material.positionNode = facing(centre, size, size.mul(float(1).add(float(1).sub(age).mul(2.5))), true);
  const fade = varying(smoothstep(0, 0.06, age).mul(float(1).sub(age).pow(1.5)).mul(clearOf(centre, clear)), `v${name.replace(/\W/g, '')}Fade`);
  const r = length(uv().sub(0.5)).mul(2);
  material.colorNode = vec3(...k.rgb);
  material.opacityNode = smoothstep(1, 0, r).pow(1.5).mul(fade).mul(k.alpha);
  // (Marked as the room's air for the table chain, the see-through rim of each quad not drawn at all: its targets
  // other than the picture take the quad's whole pixels.)
  markAir(material); material.alphaTest = 0.004;
  const mesh = instanced(name, material, k.count);
  return { mesh, set(tS) { time.value = tS; } };
}

/** An instanced draw `name` of `count` unit quads in `material`, never culled, casting nothing. */
function instanced(name: string, material: THREE.Material, count: number): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, count);
  mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false; mesh.renderOrder = 10; mesh.name = name;
  return mesh;
}
