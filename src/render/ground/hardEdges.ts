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
import { BATTLE_LOOK } from '../core/battleLook';
import type { PatchFile } from './patchGround';
import { waterSurface } from './waterLook';

/** TSL values: a number, a pair, a colour. */
type F = THREE.Node<'float'>;
type V2 = THREE.Node<'vec2'>;
type V = THREE.Node<'vec3'>;

/** The distance fields' textures (edges.bin: roads and houses; edges2.bin: water and gateways). */
export interface EdgeTextures { roads: THREE.DataTexture; water: THREE.DataTexture; nx: number; ny: number; step: number }

/** The edge textures from their bytes (both RGBA8, smooth: a distance interpolates as a straight edge does). */
export function edgeTextures(p: PatchFile, roads: Uint8Array, water: Uint8Array): EdgeTextures {
  const { nx, ny } = p.weights, make = (b: Uint8Array) => {
    const t = new THREE.DataTexture(b, nx, ny, THREE.RGBAFormat);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  };
  return { roads: make(roads), water: make(water), nx, ny, step: p.weights.step };
}

/** What the ground's textures give the hard features: its soil, gravel, asphalt, grass and yard colours there. */
interface Surfaces { soil: V; gravel: V; asphalt: V; grass: V; yard: V }

/** A stretch of road paint changed by the picture (bridgeSpans.ts): its ends (x, y, m, the area's frame) and half
 * width, m. */
export type RoadSeg = readonly [number, number, number, number, number];

/** The most stretches changed (cut and added together), in one uniform array: the ground's fragment stage has room
 * for one more uniform buffer under WebGPU's 12. */
const SEGS = 40;
/** Each stretch as two entries: its ends (x, y, x, y), then its half width and whether it adds (1) or cuts (0) road. */
const segs = uniformArray(Array.from({ length: 2 * SEGS }, (_, k) => (k % 2 ? new THREE.Vector4() : new THREE.Vector4(1e7, 1e7, 1e7, 1e7))), 'vec4');
/** 1 where the patch's rivers are the bake's carved courses (riverPart.ts): their banks painted damp. */
export const riverBanks = uniform(0);
/** The box round every stretch, (x0, y0, x1, y1): outside it, nothing is looked at. */
const paintBox = uniform(new THREE.Vector4(1e7, 1e7, -1e7, -1e7));

/** The world's own changes to the road paint by layer (the river's road bridges, the crossings' bridges:
 * src/render/bridges), kept under the battle's. */
const worldPaint = new Map<string, { cut: readonly RoadSeg[]; add: readonly RoadSeg[] }>();
/** The battle's last changes (its bridges' and crossings'), laid again over a change of the world's. */
let battlePaint: { cut: readonly RoadSeg[]; add: readonly RoadSeg[] } = { cut: [], add: [] };

/** Layer `layer` of the world's own changes to the road paint (`cut` under a bridge's deck, `add` a crossing's
 * approaches), kept whatever the battle's are. */
export function paintWorldRoad(layer: string, cut: readonly RoadSeg[] = [], add: readonly RoadSeg[] = []): void {
  worldPaint.set(layer, { cut, add });
  paintRoad(battlePaint.cut, battlePaint.add);
}

/** The road paint changed: `cut`, the stretches whose baked paint is left out (a bridge's deck drawn over it, or a road
 * the bake drew on another line); `add`, stretches painted as a road (that road on its right line). None: the baked
 * paint as it is. */
export function paintRoad(cut: readonly RoadSeg[] = [], add: readonly RoadSeg[] = []): void {
  battlePaint = { cut, add };
  const box = paintBox.value.set(1e7, 1e7, -1e7, -1e7), world = [...worldPaint.values()];
  const all = [...[...world.flatMap(w => w.cut), ...cut].map(q => [q, 0] as const), ...[...world.flatMap(w => w.add), ...add].map(q => [q, 1] as const)];
  if (all.length > SEGS) console.warn(`roads: ${all.length} stretches changed, past ${SEGS}`);
  for (let k = 0; k < SEGS; k++) {
    const e = (segs.array as THREE.Vector4[])[2 * k]!, w = (segs.array as THREE.Vector4[])[2 * k + 1]!, it = all[k];
    if (!it) { e.set(1e7, 1e7, 1e7, 1e7); w.set(0, 0, 0, 0); continue; }
    const [q, isAdd] = it;
    e.set(q[0], q[1], q[2], q[3]);
    w.set(q[4], isAdd, 0, 0);
    box.set(Math.min(box.x, q[0] - q[4], q[2] - q[4]), Math.min(box.y, q[1] - q[4], q[3] - q[4]), Math.max(box.z, q[0] + q[4], q[2] + q[4]), Math.max(box.w, q[1] + q[4], q[3] + q[4]));
  }
}

/** Where the picture changes the road paint at (`east`, `north`): how much of the baked paint is cut and how much road
 * is added (0 to 1), both 0 outside the stretches' box. */
const changedPaint = Fn(([east, north]: [F, F]) => {
  const cut = float(1e6).toVar(), add = float(1e6).toVar();
  If(east.greaterThan(paintBox.x).and(east.lessThan(paintBox.z)).and(north.greaterThan(paintBox.y)).and(north.lessThan(paintBox.w)), () => {
    const at = vec2(east, north);
    for (let k = 0; k < SEGS; k++) {
      const q = segs.element(2 * k) as unknown as THREE.Node<'vec4'>, w = segs.element(2 * k + 1) as unknown as THREE.Node<'vec4'>, a = q.xy, span = q.zw.sub(a);
      const f = at.sub(a).dot(span).div(span.dot(span).max(1)).clamp(0, 1), d = at.sub(a.add(span.mul(f))).length().sub(w.x);
      // (Each stretch's distance kept as a cut's or an add's by its flag.)
      cut.assign(cut.min(select(w.y.greaterThan(0.5), float(1e6), d)));
      add.assign(add.min(select(w.y.greaterThan(0.5), d, float(1e6))));
    }
  });
  return vec2(inside(cut), inside(add));
});

/** An edge's coverage: 1 inside (`d` < 0), 0 outside, about a pixel wide across the line. */
const inside = (d: F): F => { const aa = fwidth(d).mul(0.75).add(0.01); return smoothstep(aa, aa.negate(), d); };

/** The hard features over `base` (the natural ground's colour at (`east`, `north`)), with `farm` (the farm layer's
 * share there, for the gateways): the colour, and the tilt the ruts give. */
export function hardEdges(e: EdgeTextures, p: PatchFile, east: F, north: F, base: V, farm: F, s: Surfaces): { color: V; tilt: V2; wet: F; light: V; rough: F } {
  const uv = vec2(east.sub(p.box.x0).div(p.box.w), north.sub(p.box.y0).div(p.box.h));
  const r = texture(e.roads, uv), w = texture(e.water, uv);
  const cx = int(clamp(east.sub(p.box.x0).div(e.step).round(), 0, e.nx - 1)), cy = int(clamp(north.sub(p.box.y0).div(e.step).round(), 0, e.ny - 1));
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
  // A river's carved bank (riverBanks, the bake's courses: their half width past 3.5 m, the streams' under it): damp
  // earth and grass darkening down to the water over its 5.5 m, broken by a grain, and reed tufts at the waterline,
  // so the bank's faces read as ground, not as flat pale planes.
  const isRiver = riverBanks.mul(smoothstep(float(3.2), float(3.6), waterH));
  const grain = mx_noise_float(vec3(east.div(0.7), north.div(0.7), 37)).mul(0.5).add(0.5);
  const bank = smoothstep(float(5.5), float(0), waterEdge).pow(1.5);
  color = mix(color, vec3(0.06, 0.062, 0.032).mul(grain.mul(0.45).add(0.8)), bank.mul(0.8).mul(isRiver));
  const tufts = smoothstep(float(0.5), float(0.8), mx_noise_float(vec3(east.mul(1.7), north.mul(1.7), 53)));
  color = mix(color, vec3(0.035, 0.062, 0.022), tufts.mul(smoothstep(float(1.8), float(0.2), waterEdge)).mul(0.75).mul(isRiver));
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
  const grad = vec2(texture(e.roads, uv.add(vec2(1 / p.box.w, 0))).r.sub(texture(e.roads, uv.sub(vec2(1 / p.box.w, 0))).r),
    texture(e.roads, uv.add(vec2(0, 1 / p.box.h))).r.sub(texture(e.roads, uv.sub(vec2(0, 1 / p.box.h))).r));
  const wet = inside(waterEdge);
  const tilt = grad.div(grad.length().max(1e-4)).mul(rut.mul(0.3)).mul(select(kind.equal(int(3)), float(1), float(0))).mul(onRoad)
    .add(water.slope.mul(wet).mul(float(1).sub(onRoad)));
  // Where the water is, for the material's roughness; the water's own light (the sky and the sun in it) and roughness.
  return { color: vec3(color), tilt, wet, light: water.light.mul(wet).mul(float(1).sub(onRoad)), rough: water.rough };
}
