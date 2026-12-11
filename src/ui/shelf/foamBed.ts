/**
 * The unit shelf's 1985 dress (in the strike video game; the owner's decision of 2026-12-11, "olive rail, foam,
 * DYMO"): 3D Models' shelf modules kept for their shape, their walnut rail painted as an olive Zarges case's ribbed
 * aluminium rim (worn bare at its edges), their felt bed the dark floor of the cut-outs, and a slab of dark grey cut foam
 * laid in the rail with a cut-out for each unit and one for the money's counters. Each bay's dressing: the projector's
 * timer thrown round its cut-out's edge (cutOut.ts), its rounds as dots of light on the foam in front, a gun's shells
 * standing in the foam beside them, a strip of black cloth tape across the cut-out when its unit is lost, and a plug of
 * foam in the cut-out of a bay not open.
 *
 * Still pieces only: the slab and the plugs' shape are made once, the rail's and the bed's materials swapped before the
 * rails are merged (stillMerge.ts), so the shelf's draws stay as they were or fewer.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { abs, bumpMap, clamp, color, exp, float, length, max, min, mix, normalWorld, positionWorld, smoothstep, texture, uniform, uv, vec2 } from 'three/tsl';
import { CUT, edgePath, fitScale, writeTimer, type TimerLook } from './cutOut';
import { GEL } from '../../render/marks/projector';

/** The foam: its top over the rail's bed (the cut-outs' floor at 0), m; its grey and the cut-outs' darker floor; the
 * rail's olive paint and the bare aluminium where it is worn. */
export const BED = { top: 0.015, floor: 0, foam: 0x323332, pocket: 0x222322, olive: 0x3c4326, bare: 0x9a9c98 } as const;

/** The timer's looks tried (the owner, 2026-12-11: "start experimenting by coloring the perimeter of the cut-out as a
 * timer"): a thin line of light hugging the edge, a broad soft band with the rest of the edge faint, a dial of dashes.
 * Each: how it fills (cutOut.ts TimerLook), the strip's width on the foam, m, where across it the light is brightest (0
 * at the edge) and how far it spreads, and its strength. */
const TIMER_LOOKS = {
  line: { look: { ticks: 0, track: 0, soft: 0.015 }, width: 0.012, middle: 0.3, spread: 0.26, gain: 2.4 },
  band: { look: { ticks: 0, track: 0.07, soft: 0.02 }, width: 0.018, middle: 0, spread: 0.55, gain: 3.4 },
  dial: { look: { ticks: 24, track: 0.08, soft: 0.01 }, width: 0.013, middle: 0.3, spread: 0.3, gain: 2.6 },
} as const satisfies Record<string, { look: TimerLook; width: number; middle: number; spread: number; gain: number }>;
/** The timer's look in play (`VITE_SHELF_TIMER` picks another for a try-out's pictures: tools/shelfRingShots.mjs). */
const TIMER = TIMER_LOOKS[(import.meta.env.VITE_SHELF_TIMER ?? 'band') as keyof typeof TIMER_LOOKS] ?? TIMER_LOOKS.band;
/** The timer's steps round the edge (a texel each). */
const TIMER_TEXELS = 512;

/** The projector's light colours on the shelf (washed, never saturated: projector.ts): away (ours), reloading (amber),
 * the ready flash (a warm white). */
export const BEAM = {
  away: new THREE.Color().setRGB(...washed(GEL.ours)),
  reload: new THREE.Color().setRGB(...washed([1, 0.66, 0.25])),
  ready: new THREE.Color().setRGB(1, 0.94, 0.82),
} as const;

/** A gel's colour as the projector throws it: a quarter of the way to white. */
function washed(rgb: readonly number[]): [number, number, number] {
  return [0, 1, 2].map(k => rgb[k]! + (1 - rgb[k]!) * 0.25) as [number, number, number];
}

/** The foam's grain: a grey picture of fine pores and a soft mottle, read in the world's frame (so the slab, its
 * plugs and the timer's strip lie on one grain). */
let grainMade: THREE.CanvasTexture | null = null;
/** The grain's picture, made at its first use (none in the tests' bare runs). */
const grainOf = (): THREE.CanvasTexture => (grainMade ??= makeGrain());
function makeGrain(): THREE.CanvasTexture {
  const n = 256, c = Object.assign(document.createElement('canvas'), { width: n, height: n }), g = c.getContext('2d')!;
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#e0e0e0'; g.fillRect(0, 0, n, n);
  for (let k = 0; k < 90; k++) { const v = 200 + rand() * 55; g.fillStyle = `rgba(${v},${v},${v},0.25)`; g.beginPath(); g.arc(rand() * n, rand() * n, 6 + rand() * 22, 0, Math.PI * 2); g.fill(); }
  for (let k = 0; k < 2600; k++) { const v = 60 + rand() * 90; g.fillStyle = `rgba(${v},${v},${v},${0.35 + rand() * 0.4})`; g.fillRect(rand() * n, rand() * n, 1 + rand() * 1.5, 1 + rand() * 1.5); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8;
  return t;
}
/** The grain's repeats a metre. */
const GRAIN_PER_M = 9;

/** The foam's grey `shade` on its grain: the slab's, a plug's and the timer strip's base, alike so the strip lies
 * unseen on the slab until it is lit. */
function foamColor(shade: number) {
  const grain = texture(grainOf(), positionWorld.xz.mul(GRAIN_PER_M)).r;
  return color(shade).mul(grain.mul(0.35).add(0.7));
}

/** The foam's material (the slab, the plugs): made once, sharedFoam. */
function foamMaterial(): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.97, metalness: 0 });
  m.colorNode = foamColor(BED.foam);
  m.name = 'foam';
  return m;
}

/** The cut-outs' floor (the rail's bed, the file's felt): darker foam, darker still toward each bay's cut-out's walls
 * (between `x0` and `x1`, the bays' first middle `first` and their pitch `pitch`, m). */
function floorMaterial(first: number, pitch: number, x0: number, x1: number): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
  // (The point in its bay's cut-out's frame, and its rounded box's signed distance: < 0 inside.)
  const at = positionWorld.x.sub(first).div(pitch).add(0.5).fract().sub(0.5).mul(pitch);
  const q = vec2(abs(at), abs(positionWorld.z.sub(CUT.z))).sub(vec2(CUT.halfW - CUT.r, CUT.halfD - CUT.r));
  const d = length(max(q, vec2(0, 0))).add(min(max(q.x, q.y), float(0))).sub(CUT.r);
  const inBays = smoothstep(x0 - 0.01, x0, positionWorld.x).mul(float(1).sub(smoothstep(x1, x1 + 0.01, positionWorld.x)));
  const shade = float(1).sub(smoothstep(-0.03, 0, d).mul(0.55).mul(inBays));
  m.colorNode = foamColor(BED.pocket).mul(shade);
  m.name = 'foam floor';
  return m;
}

/** The rail's paint: olive over ribbed aluminium, worn to the bare metal where its edges turn and its ribs stand. */
function railMaterial(): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.62, metalness: 0 });
  const ribs = (() => {
    const c = Object.assign(document.createElement('canvas'), { width: 4, height: 64 }), g = c.getContext('2d')!;
    for (let y = 0; y < 64; y++) { const v = Math.round(128 + 110 * Math.sin((y / 64) * Math.PI * 2)); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(0, y, 4, 1); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; return t;
  })();
  // (Ribs along the rail: across its upright faces, one each 9 mm of height.)
  const rib = texture(ribs, vec2(0.5, positionWorld.y.div(0.009)));
  const grain = texture(grainOf(), positionWorld.xy.mul(GRAIN_PER_M * 0.6).add(positionWorld.zz)).r;
  const n = normalWorld;
  // (Worn bare in sparse chips where the grain has its dark specks, most on the ribs' crowns.)
  const wear = clamp(float(1).sub(smoothstep(0.3, 0.55, grain)).mul(smoothstep(0.5, 1, rib).mul(0.5).add(0.5)), 0, 1);
  m.colorNode = mix(color(BED.olive).mul(grain.mul(0.3).add(0.78)), color(BED.bare), wear);
  m.metalnessNode = wear.mul(0.85);
  m.roughnessNode = mix(float(0.62), float(0.34), wear);
  m.normalNode = bumpMap(rib, float(0.6).mul(abs(n.z)));
  m.name = 'olive rail';
  return m;
}

/** The materials made once a page and shared by the shelf and the store (three keys a node material's shaders by its
 * graph: a store's own were new shaders in each battle, shelfStore.ts). */
const MADE: { rail?: THREE.Material; foam?: THREE.Material; floor?: THREE.Material; plain?: THREE.Material } = {};
/** The foam's material, one a page. */
export const sharedFoam = (): THREE.Material => (MADE.foam ??= foamMaterial());
/** The shelf's cut-outs' floor, shaded toward each bay's cut-out's walls (the bays' middles `xs`, m, `pitch` apart). */
export const bayFloor = (xs: readonly number[], pitch: number): THREE.Material => (MADE.floor ??= floorMaterial(xs[0]!, pitch, xs[0]! - pitch / 2, xs[xs.length - 1]! + pitch / 2));
/** A cut-out's floor without the bays' shading (the store's, whose bays move with what it offers). */
export function plainFloor(): THREE.Material {
  if (!MADE.plain) { const m = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 }); m.colorNode = foamColor(BED.pocket); m.name = 'foam floor'; MADE.plain = m; }
  return MADE.plain;
}

/** The modules in `scene` dressed: the rail's wood (the file's `wood`) olive, its felt (`felt`) the cut-outs' floor
 * `floor`. Before the rails are merged. */
export function paintModules(scene: THREE.Object3D, floor: THREE.Material): void {
  const rail = (MADE.rail ??= railMaterial());
  scene.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    if (mesh.material.name === 'wood') mesh.material = rail;
    else if (mesh.material.name === 'felt') mesh.material = floor;
  });
}

/** A cut-out in the slab: its middle, m, and its half sizes and corners' radius, m. */
export interface Hole { x: number; z: number; halfW: number; halfD: number; r: number }

/** A rounded box `h` as a path in the slab's shape's frame (its y is the shelf's −z). */
function roundedPath(h: Hole, into: THREE.Path): THREE.Path {
  const { x, halfW: w, halfD: d, r } = h, y = -h.z;
  into.moveTo(x - w + r, y - d);
  into.lineTo(x + w - r, y - d); into.absarc(x + w - r, y - d + r, r, -Math.PI / 2, 0, false);
  into.lineTo(x + w, y + d - r); into.absarc(x + w - r, y + d - r, r, 0, Math.PI / 2, false);
  into.lineTo(x - w + r, y + d); into.absarc(x - w + r, y + d - r, r, Math.PI / 2, Math.PI, false);
  into.lineTo(x - w, y - d + r); into.absarc(x - w + r, y - d + r, r, Math.PI, Math.PI * 1.5, false);
  return into;
}

/** The foam's bevel at its cut edges, m: the knife's edge just softened. */
const BEVEL = 0.0012;

/** Shape `shape` as foam laid on the bed, its top at BED.top: its cut edges a hair rounded. */
function slabOf(shape: THREE.Shape): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, { depth: BED.top - 2 * BEVEL, bevelEnabled: true, bevelThickness: BEVEL, bevelSize: BEVEL, bevelOffset: -BEVEL, bevelSegments: 2, curveSegments: 10 });
  return g.rotateX(-Math.PI / 2).translate(0, BEVEL, 0);
}

/** The foam slab over the bed's box `bed` (its x and z extents, m), cut through at `holes`. */
export function foamSlab(bed: THREE.Box3, holes: readonly Hole[], material: THREE.Material): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(bed.min.x, -bed.max.z); shape.lineTo(bed.max.x, -bed.max.z); shape.lineTo(bed.max.x, -bed.min.z); shape.lineTo(bed.min.x, -bed.min.z); shape.closePath();
  for (const h of holes) shape.holes.push(roundedPath(h, new THREE.Path()));
  const slab = new THREE.Mesh(slabOf(shape), material);
  slab.name = 'foam'; slab.castShadow = slab.receiveShadow = true;
  return slab;
}

/** A plug of foam filling a cut-out (its middle at the group's origin): a bay not open. */
function plugOf(material: THREE.Material): THREE.Mesh {
  const shape = roundedPath({ x: 0, z: 0, halfW: CUT.halfW, halfD: CUT.halfD, r: CUT.r }, new THREE.Shape()) as THREE.Shape;
  const plug = new THREE.Mesh(slabOf(shape), material);
  plug.name = 'plug'; plug.castShadow = plug.receiveShadow = true;
  return plug;
}

/** The strip of foam round a cut-out's edge (its middle at the origin) the projector's timer lights: u round the edge
 * (cutOut.ts edgePath's share), v across it (0 at the edge, 1 out on the foam), lying just over the slab's top. */
function stripGeometry(width: number): THREE.BufferGeometry {
  const path = edgePath(CUT.halfW, CUT.halfD, CUT.r, 10), pos: number[] = [], uvs: number[] = [], index: number[] = [];
  path.forEach((p, k) => {
    for (const v of [0, 1]) { pos.push(p.x + p.nx * width * v, BED.top + 0.0004, p.z + p.nz * width * v); uvs.push(p.s, v); }
    // (Wound to face up: the edge runs clockwise seen from above.)
    if (k > 0) { const a = 2 * (k - 1); index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(index);
  return g;
}
/** One strip's shape for every cut-out. */
const STRIP = { geometry: null as THREE.BufferGeometry | null };

/** A cut-out's timer: its strip (the foam as the slab, plus the projector's light where the timer has reached), its
 * light round the edge (a texel a step, written by `writeTimer`) and its colour. */
export function timerOf(): { strip: THREE.Mesh; light: THREE.DataTexture; tint: { value: THREE.Color } } {
  const light = new THREE.DataTexture(new Uint8Array(TIMER_TEXELS * 4), TIMER_TEXELS, 1, THREE.RGBAFormat);
  light.magFilter = light.minFilter = THREE.LinearFilter; light.wrapS = THREE.ClampToEdgeWrapping; light.needsUpdate = true;
  const tint = uniform(new THREE.Color(BEAM.away)), m = new THREE.MeshStandardNodeMaterial({ roughness: 0.97, metalness: 0 });
  // (Light across the strip: a soft profile, nothing at either side, so the strip's edges never show.)
  const v = uv().y, across = exp(v.sub(TIMER.middle).div(TIMER.spread).pow(2).negate()).mul(float(1).sub(smoothstep(0.7, 1, v)));
  const on = texture(light, vec2(uv().x, 0.5)).r;
  m.colorNode = foamColor(BED.foam);
  // (Light thrown on the foam: it lifts what it falls on in its colour, and adds a little of its own.)
  m.emissiveNode = tint.mul(on).mul(across).mul(TIMER.gain * 0.16);
  m.name = 'cut-out timer';
  STRIP.geometry ??= stripGeometry(TIMER.width);
  const strip = new THREE.Mesh(STRIP.geometry, m);
  strip.name = 'timer'; strip.receiveShadow = true;
  return { strip, light, tint };
}

/** Timer `light` lit for `fill` of the cut-out's edge. */
export function lightTimer(light: THREE.DataTexture, fill: number): void {
  const data = light.image.data as Uint8Array, one = new Uint8Array(TIMER_TEXELS);
  writeTimer(one, fill, TIMER.look);
  for (let k = 0; k < TIMER_TEXELS; k++) { data[4 * k] = data[4 * k + 1] = data[4 * k + 2] = one[k]!; data[4 * k + 3] = 255; }
  light.needsUpdate = true;
}

/** The olive cloth tape laid across a lost unit's cut-out, corner to corner, its ends stuck down on the foam. */
export function tapeOf(): THREE.Mesh {
  const length = Math.hypot(2 * CUT.halfW, 2 * CUT.halfD) * 1.1;
  const tape = new THREE.Mesh(new THREE.BoxGeometry(length, 0.0012, 0.034), new THREE.MeshStandardMaterial({ color: 0x6a6842, roughness: 0.95, name: 'cloth tape' }));
  tape.position.y = BED.top + 0.0011;
  tape.rotation.y = -Math.atan2(2 * CUT.halfD, 2 * CUT.halfW);
  tape.name = 'band'; tape.castShadow = tape.receiveShadow = true; tape.visible = false;
  return tape;
}

/** A plug for a bay not open, with the foam's `material`, hidden. */
export function plugFor(material: THREE.Material): THREE.Group {
  const g = new THREE.Group(); g.add(plugOf(material)); g.visible = false;
  return g;
}

/** The dots of light for a unit's rounds (one shape for every bay: their board draws them as instances). */
export const PIP_SHAPE = new THREE.CylinderGeometry(0.0065, 0.0065, 0.0006, 20);
/** The rounds' dots: their row's start along the cut-out's front, m, their pitch, m, and their place in front of it. */
export const PIP_ROW = { x: -CUT.halfW + 0.012, pitch: 0.017, z: CUT.halfD + 0.0105 } as const;

/** Unit model `g` (a desk model, its nose along −z) scaled to lie in its cut-out with its nose along the shelf. */
export function layInCutOut(g: THREE.Object3D): void {
  g.scale.setScalar(1); g.rotation.set(0, 0, 0); g.updateMatrixWorld(true);
  // (Its shown meshes only, as deskModel sized it: a hidden detail level or part would shrink it.)
  const box = new THREE.Box3();
  g.traverse(o => { let shown = (o as THREE.Mesh).isMesh === true; for (let q: THREE.Object3D | null = o; q && shown; q = q.parent) shown = q.visible; if (shown) box.expandByObject(o); });
  const size = box.getSize(new THREE.Vector3());
  g.scale.setScalar(fitScale(size.x, size.z));
}
