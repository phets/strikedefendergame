/**
 * The ground's hard features drawn by their distance fields (the look trial's step 3; tools/bake/edges.ts): water,
 * roads and their verges, houses' yards, the gateways' bare soil, over the natural ground the soft weights blend. Each
 * edge is cut at its true line, about a pixel wide whatever the distance (fwidth), so a road's or a yard's edge is
 * crisp at treetop and from 1,500 m alike.
 *
 * - water: a river's line or a mapped water area (ponds, the river's own area), whichever is nearer; open water with
 *   the sky in it (waterLook.ts), a darker wet bank;
 * - roads, by kind: asphalt with lighter worn edges; an unpaved road's gravel; a farm track's two soil ruts with grass
 *   between and beside them (the unsigned distance from its centre is all a track's profile needs); a concrete
 *   track's two pale strips; a worn verge along every road;
 * - houses: a drip strip of gravel half a metre round each footprint (the plots round them: gardens.ts);
 * - the gateways: trampled bare soil where a track meets a field.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { clamp, float, fwidth, int, ivec2, mix, mx_noise_float, select, smoothstep, texture, textureLoad, uniform, uniformArray, vec2, vec3, Fn, If } from 'three/tsl';
import { BATTLE_LOOK } from '../look/battleLook';
import type { PatchFile } from './patchGround';
import { waterSurface } from './waterLook';

/** TSL values: a number, a pair, a colour. */
type F = THREE.Node<'float'>;
type V2 = THREE.Node<'vec2'>;
type V = THREE.Node<'vec3'>;

/** The distance fields' textures (edges.bin: roads and houses; edges2.bin: water and gateways). */
export interface EdgeTextures { roads: THREE.DataTexture; water: THREE.DataTexture; n: number; step: number }

/** The edge textures from their bytes (both RGBA8, smooth: a distance interpolates as a straight edge does). */
export function edgeTextures(p: PatchFile, roads: Uint8Array, water: Uint8Array): EdgeTextures {
  const n = p.weights.n, make = (b: Uint8Array) => {
    const t = new THREE.DataTexture(b, n, n, THREE.RGBAFormat);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  };
  return { roads: make(roads), water: make(water), n, step: p.weights.step };
}

/** What the ground's textures give the hard features: its soil, gravel, asphalt, grass and yard colours there. */
export interface Surfaces { soil: V; gravel: V; asphalt: V; grass: V; yard: V }

/** A stretch of road paint changed by the picture (bridgeSpans.ts): its ends (x, y, m, the area's frame) and half
 * width, m. */
export type RoadSeg = readonly [number, number, number, number, number];

/** The most stretches cut and added (each a uniform; a loop over them where the ground is inside their box). */
const CUTS = 24, ADDS = 16;
const far = () => new THREE.Vector4(1e7, 1e7, 1e7, 1e7);
const cuts = uniformArray(Array.from({ length: CUTS }, far), 'vec4'), cutHalves = uniformArray(new Array<number>(CUTS).fill(0), 'float');
const adds = uniformArray(Array.from({ length: ADDS }, far), 'vec4'), addHalves = uniformArray(new Array<number>(ADDS).fill(0), 'float');
/** The box round every stretch, (x0, y0, x1, y1): outside it, nothing is looked at. */
const paintBox = uniform(new THREE.Vector4(1e7, 1e7, -1e7, -1e7));

/** The road paint changed: `cut`, the stretches whose baked paint is left out (a bridge's deck drawn over it, or a road
 * the bake drew on another line); `add`, stretches painted as a road (that road on its right line). None: the baked
 * paint as it is. */
export function paintRoad(cut: readonly RoadSeg[] = [], add: readonly RoadSeg[] = []): void {
  const box = paintBox.value.set(1e7, 1e7, -1e7, -1e7);
  const put = (list: readonly RoadSeg[], arr: typeof cuts, halves: typeof cutHalves, n: number) => {
    for (let k = 0; k < n; k++) {
      const q = list[k], v = (arr.value as THREE.Vector4[])[k]!;
      if (q) { v.set(q[0], q[1], q[2], q[3]); (halves.value as number[])[k] = q[4]; box.set(Math.min(box.x, q[0] - q[4], q[2] - q[4]), Math.min(box.y, q[1] - q[4], q[3] - q[4]), Math.max(box.z, q[0] + q[4], q[2] + q[4]), Math.max(box.w, q[1] + q[4], q[3] + q[4])); } else { v.set(1e7, 1e7, 1e7, 1e7); (halves.value as number[])[k] = 0; }
    }
  };
  if (cut.length > CUTS || add.length > ADDS) console.warn(`roads: ${cut.length} cuts and ${add.length} adds, past ${CUTS} and ${ADDS}`);
  put(cut, cuts, cutHalves, CUTS);
  put(add, adds, addHalves, ADDS);
}

/** How far (`east`, `north`) is inside the nearest of `n` stretches (`segs`, `halves`): negative inside, m. */
function nearestInside(segs: typeof cuts, halves: typeof cutHalves, n: number, east: F, north: F): F {
  let d: F = float(1e6);
  const at = vec2(east, north);
  for (let k = 0; k < n; k++) {
    const q = segs.element(k) as unknown as THREE.Node<'vec4'>, a = q.xy, span = q.zw.sub(a), f = at.sub(a).dot(span).div(span.dot(span).max(1)).clamp(0, 1);
    d = d.min(at.sub(a.add(span.mul(f))).length().sub(halves.element(k) as unknown as F)) as F;
  }
  return d;
}

/** Where the picture changes the road paint at (`east`, `north`): how much of the baked paint is cut and how much road
 * is added (0 to 1), both 0 outside the stretches' box. */
const changedPaint = Fn(([east, north]: [F, F]) => {
  const cut = float(0).toVar(), add = float(0).toVar();
  If(east.greaterThan(paintBox.x).and(east.lessThan(paintBox.z)).and(north.greaterThan(paintBox.y)).and(north.lessThan(paintBox.w)), () => {
    cut.assign(inside(nearestInside(cuts, cutHalves, CUTS, east, north)));
    add.assign(inside(nearestInside(adds, addHalves, ADDS, east, north)));
  });
  return vec2(cut, add);
});

/** An edge's coverage: 1 inside (`d` < 0), 0 outside, about a pixel wide across the line. */
const inside = (d: F): F => { const aa = fwidth(d).mul(0.75).add(0.01); return smoothstep(aa, aa.negate(), d); };

/** The hard features over `base` (the natural ground's colour at (`east`, `north`)), with `farm` (the farm layer's
 * share there, for the gateways): the colour, and the tilt the ruts give. */
export function hardEdges(e: EdgeTextures, p: PatchFile, east: F, north: F, base: V, farm: F, s: Surfaces): { color: V; tilt: V2; wet: F; light: V; rough: F } {
  const uv = vec2(east.sub(p.box.x0).div(p.box.size), north.sub(p.box.y0).div(p.box.size));
  const r = texture(e.roads, uv), w = texture(e.water, uv);
  const cx = int(clamp(east.sub(p.box.x0).div(e.step).round(), 0, e.n - 1)), cy = int(clamp(north.sub(p.box.y0).div(e.step).round(), 0, e.n - 1));
  const kind = int(textureLoad(e.roads, ivec2(cx, cy)).b.mul(255).round());
  const roadD = r.r.mul(25.5), roadH = r.g.mul(25.5), houseD = r.a.mul(25.5).sub(12.8);
  const waterD = w.r.mul(25.5), waterH = w.g.mul(25.5), bare = w.b, areaD = w.a.mul(25.5).sub(12.8);
  // The gateways' trampled soil, in the fields only.
  let color: V = mix(base, s.soil.mul(0.85), bare.mul(farm).mul(0.85));
  // The nearer of a river's line and a mapped water area's edge.
  // The land cover's water areas (30 m cells) widened the river to some 25 m: the lines draw rivers and streams, and an
  // area counts only as a pond out of every line's reach (25 m; a cut at 15 m left the old channel's edges as lines).
  const waterEdge = waterD.sub(waterH).min(select(waterD.greaterThan(25), areaD, float(99)));
  // A bank of reeds and wet grass 2.5 m wide, darker and greener, then the water.
  const reeds = mx_noise_float(vec3(east.div(1.3), north.div(1.3), 91)).mul(0.25).add(0.75);
  color = mix(color, vec3(0.045, 0.075, 0.025).mul(reeds), inside(waterEdge.sub(2.5)).mul(0.75));
  // The water itself (waterLook.ts).
  const water = waterSurface(east, north, waterEdge);
  color = mix(color, water.color, inside(waterEdge));
  // Roads: a verge of trodden, drier grass 1 m wide (not a drawn band), then the surface by kind.
  // (The baked paint cut where a bridge's deck or a road's right line takes its place, and painted where that road's
  // right line runs: paintRoad.)
  const changed = changedPaint(east, north) as unknown as THREE.Node<'vec2'>;
  const roadEdge = roadD.sub(roadH), onRoad = inside(roadEdge).mul(changed.x.oneMinus()).max(changed.y);
  color = mix(color, color.mul(vec3(1.04, 0.98, 0.82)), inside(roadEdge.sub(1)).mul(onRoad.oneMinus()).mul(0.7));
  // A farm track or a concrete one: the ground's own grass, trodden a little darker; its ruts or strips are geometry
  // along the track's line (tracks.ts: the distance field, 2 m a sample, pinched them into ovals).
  const rut = float(0);
  const track = color.mul(0.92), concrete = track;
  // Asphalt of 1985: dark, patched, its edges broken into the verge's soil.
  const patches = smoothstep(float(0.1), float(0.4), mx_noise_float(vec3(east.div(6), north.div(6), 81)));
  const asphalt = mix(s.asphalt.mul(0.55).mul(patches.mul(0.25).add(0.85)), s.soil.mul(0.7), smoothstep(float(-0.35), float(-0.02), roadEdge).mul(0.6));
  // (The painted model (battleLook.ts): every road one clean white paint, as the table's.)
  // (A road the picture adds is asphalt, whatever the baked kind under it.)
  const surface = BATTLE_LOOK === 'painted' ? s.asphalt : select(kind.equal(int(1)).or(changed.y.greaterThan(0.5)), asphalt, select(kind.equal(int(3)), track, select(kind.equal(int(4)), concrete, s.gravel)));
  color = mix(color, surface, onRoad);
  // Houses: a drip strip of gravel half a metre round each footprint (from step 6b the gardens and yards are the plots';
  // the lead on step 6: a pale kerb round every house).
  color = mix(color, s.yard.mul(0.75), inside(houseD.sub(0.5)));
  // The ruts sink a little: a tilt across them (the distance's gradient direction is across the track).
  const grad = vec2(texture(e.roads, uv.add(vec2(1 / p.box.size, 0))).r.sub(texture(e.roads, uv.sub(vec2(1 / p.box.size, 0))).r),
    texture(e.roads, uv.add(vec2(0, 1 / p.box.size))).r.sub(texture(e.roads, uv.sub(vec2(0, 1 / p.box.size))).r));
  const wet = inside(waterEdge);
  const tilt = grad.div(grad.length().max(1e-4)).mul(rut.mul(0.3)).mul(select(kind.equal(int(3)), float(1), float(0))).mul(onRoad)
    .add(water.slope.mul(wet).mul(float(1).sub(onRoad)));
  // Where the water is, for the material's roughness; the water's own light (the sky and the sun in it) and roughness.
  return { color: vec3(color), tilt, wet, light: water.light.mul(wet).mul(float(1).sub(onRoad)), rough: water.rough };
}
