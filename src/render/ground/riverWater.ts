/**
 * The rivers' water as a surface of its own (in the strike video game; the owner, 2026-12-13: the terrain "breaks and
 * does strange things in many points" along the Ulster). Until then a river was only paint on the ground's 4 m mesh: it
 * slid up the banks, broke where the mesh's cells broke, and a bridge's water could not pass under anything. Now the
 * patch's bake carves each river's channel and gives its course (tools/bake/riverCourse.ts: patch.json `rivers`, a
 * point every 4 m with the water's level), and the water is a ribbon laid along it at that level: flat across, falling
 * only downstream, its edges tucked under the banks so the shore is where the banks meet it. It is drawn with the
 * ground's own water (waterLook.ts: the body, the sky by Fresnel, the sun's glint, the shore's foam) and gives the
 * reflections their mask, plus a slow drift of streaks downstream.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { attribute, float, Fn, max, mix, mx_noise_float, positionWorld, smoothstep, time, transformNormalToView, normalize, uniformArray, vec2, vec3, varying } from 'three/tsl';
import { waterMaskOf, waterSurface } from './waterLook';
import type { PatchFile } from './patchGround';

type F = THREE.Node<'float'>;

/** A river's course as the patch gives it: its half width, m, and its points (x, y, the water's level), m. */
export interface RiverCourse { half: number; pts: readonly number[] }

/** How far past the water's edge the ribbon runs under the banks, m. */
const TUCK = 1.8;

/** The ribbon of `course` inside `box` (the patch's, m): three vertices across each point (the far bank's side, the
 * middle, the near side), their signed distance to the shore (`shore`, negative on the water) and their distance down
 * the course (`down`, m). */
function ribbonGeometry(course: RiverCourse, box: PatchFile['box']): THREE.BufferGeometry | null {
  const p = course.pts, n = p.length / 3, pos: number[] = [], shore: number[] = [], down: number[] = [], index: number[] = [];
  const isIn = (x: number, y: number) => x > box.x0 + 1 && y > box.y0 + 1 && x < box.x0 + box.w - 1 && y < box.y0 + box.h - 1;
  let rows = 0, along = 0;
  const w = course.half + TUCK;
  for (let k = 0; k < n; k++) {
    const x = p[3 * k]!, y = p[3 * k + 1]!, z = p[3 * k + 2]!;
    if (k) along += Math.hypot(x - p[3 * k - 3]!, y - p[3 * k - 2]!);
    if (!isIn(x, y)) { rows = 0; continue; }
    const a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1), dx = p[3 * b]! - p[3 * a]!, dy = p[3 * b + 1]! - p[3 * a + 1]!, len = Math.hypot(dx, dy) || 1;
    const ux = -dy / len, uy = dx / len, first = pos.length / 3;
    for (const s of [-1, 0, 1]) { pos.push(x + ux * w * s, z, -(y + uy * w * s)); shore.push(s ? TUCK : -course.half); down.push(along); }
    if (rows) for (let c = 0; c < 2; c++) { const q = first - 3 + c; index.push(q, q + 3, q + 1, q + 1, q + 3, q + 4); }
    rows++;
  }
  if (!index.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('shore', new THREE.Float32BufferAttribute(shore, 1));
  g.setAttribute('down', new THREE.Float32BufferAttribute(down, 1));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

/** The most bridge decks the water knows it lies under (in one uniform array: two entries a deck). */
const DECKS = 8;
/** Each deck as two entries: its ends (x, y, x, y, the area's frame) and its half width (the rest unused). */
const decks = uniformArray(Array.from({ length: 2 * DECKS }, (_, k) => (k % 2 ? new THREE.Vector4() : new THREE.Vector4(1e7, 1e7, 1e7, 1e7))), 'vec4');
/** The decks by who laid them (the world's road bridges, the battle's crossings). */
const deckLayers = new Map<string, readonly DeckLine[]>();

/** A deck as the water reads it: its two ends (x, y, m) and its half width, m. */
interface DeckLine { ax: number; ay: number; bx: number; by: number; half: number }

/** The water under the decks of layer `layer` (its bridges: riverPart.ts, crossingBridges.ts) shaded: their shadow and
 * the sky they hide, and no reflection there (the parapets mirrored at full light read as a pink smear). */
export function waterUnder(layer: string, lines: readonly DeckLine[]): void {
  deckLayers.set(layer, lines);
  const all = [...deckLayers.values()].flat(), a = decks.array as THREE.Vector4[];
  if (all.length > DECKS) console.warn(`rivers: ${all.length} decks over the water, past ${DECKS}`);
  for (let k = 0; k < DECKS; k++) {
    const d = all[k];
    if (d) { a[2 * k]!.set(d.ax, d.ay, d.bx, d.by); a[2 * k + 1]!.set(d.half, 0, 0, 0); } else { a[2 * k]!.set(1e7, 1e7, 1e7, 1e7); a[2 * k + 1]!.set(0, 0, 0, 0); }
  }
}

/** How much of the sky the decks hide at (`east`, `north`): 1 under a deck, fading over 3 m past its sides and ends;
 * and, fading over 14 m, how near a bridge the water is (its reflection of the bridge's sunlit faces dimmed there). */
const underDecks = Fn(([east, north]: [F, F]) => {
  const at = vec2(east, north), under = float(0).toVar(), near = float(0).toVar();
  for (let k = 0; k < DECKS; k++) {
    const q = decks.element(2 * k) as unknown as THREE.Node<'vec4'>, w = decks.element(2 * k + 1) as unknown as THREE.Node<'vec4'>, a = q.xy, span = q.zw.sub(a);
    const f = at.sub(a).dot(span).div(span.dot(span).max(1)), side = at.sub(a.add(span.mul(f.clamp(0, 1)))).length().sub(w.x);
    const off = max(side, max(f.negate(), f.sub(1)).mul(span.length()));
    under.assign(max(under, smoothstep(float(3), float(-0.5), off)));
    near.assign(max(near, smoothstep(float(14), float(0), off)));
  }
  return vec2(under, near);
});

/** The river's material: the ground's water (waterLook.ts) by the shore's distance, with streaks drifting downstream,
 * shaded under the bridges' decks. */
export function riverMaterial(): THREE.MeshStandardNodeMaterial {
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
  const east = positionWorld.x, north = positionWorld.z.negate(), edge = varying(attribute<'float'>('shore', 'float'), 'vRiverShore') as unknown as F;
  const along = varying(attribute<'float'>('down', 'float'), 'vRiverDown') as unknown as F;
  // (The shore's foam narrowed to the waterline's last few tens of centimetres, and fainter: lapping a metre and a half
  // out along the whole bank, it read as a pale wall and white blotches.)
  const water = waterSurface(east, north, edge.sub(1.45));
  // (The current: faint streaks along the flow, drifting down at about half a metre a second, thicker near the banks.)
  const streak = smoothstep(float(0.55), float(0.85), mx_noise_float(vec3(along.sub(time.mul(0.5)).div(7), edge.div(1.1), 3.7)));
  const nearBank = smoothstep(float(-3.5), float(-0.5), edge).mul(0.5).add(0.25);
  const decked = underDecks(east, north) as unknown as THREE.Node<'vec2'>, under = decked.x, open = float(1).sub(under);
  material.colorNode = mix(water.color, vec3(0.3, 0.33, 0.31), streak.mul(nearBank).mul(0.35)).mul(open.mul(0.6).add(0.4));
  material.emissiveNode = water.light.mul(open.mul(0.92).add(0.08));
  material.roughnessNode = water.rough;
  material.normalNode = transformNormalToView(normalize(vec3(water.slope.x.negate(), float(1), water.slope.y)));
  // (The reflections: none under a deck, a quarter of them near one, so the bridge's sunlit stone is not mirrored at
  // full light as a pink smear.)
  waterMaskOf.set(material, smoothstep(float(0.6), float(-0.4), edge).mul(0.95).mul(open).mul(float(1).sub(decked.y.mul(0.75))) as F);
  return material;
}

/** How far (x, y) lies from the nearest of `courses`' water (m: negative in it), or Infinity past `reach` m. */
export function fromWater(courses: readonly RiverCourse[], x: number, y: number, reach = 30): number {
  let best = Infinity;
  for (const c of courses) for (let k = 3; k < c.pts.length; k += 3) {
    const ax = c.pts[k - 3]!, ay = c.pts[k - 2]!;
    if (Math.abs(x - ax) > reach + 8 || Math.abs(y - ay) > reach + 8) continue;
    const dx = c.pts[k]! - ax, dy = c.pts[k + 1]! - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(ax + dx * t - x, ay + dy * t - y) - c.half);
  }
  return best;
}

/** The rivers of patch `p` as their water's ribbons, one mesh a course (none without courses). */
export function createRiverWater(p: PatchFile): THREE.Group {
  const group = new THREE.Group(), material = riverMaterial();
  group.name = 'rivers';
  for (const course of p.rivers?.list ?? []) {
    const g = ribbonGeometry(course, p.box);
    if (!g) continue;
    const mesh = new THREE.Mesh(g, material);
    mesh.name = 'river water';
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
