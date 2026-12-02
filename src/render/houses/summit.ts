/**
 * The Brocken's summit of 1985 on its patch (a video game; the strike game's Harz chapter, 3D Models' #344, the lead of
 * 2026-12-01: "place it on patch-brocken in place of the plain houses the footprints draw now, under the same light and
 * post-processing as the world"). The model's every structure is a node at its 1985 place (`extras.at`, metres east and
 * north of the summit stone: on OpenStreetMap's footprints already, within 2 m), stood here on the drawn ground; its
 * concrete wall one element (1.2 m) instanced along its course (the root's `extras.wallCourse`), each on the ground
 * under it, its foot inward, the road gate left open in it; the map's buildings inside the wall left out (today's, not
 * 1985's). Lit, shadowed and graded as the world is: its materials are the file's, in the world's scene.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { float, materialColor, mix, positionLocal, smoothstep, uv } from 'three/tsl';
import { gltfLoader } from '../look/ktx2';
import { SUN } from '../look/daylight';
import { FAR_FORCED, showFarLevels } from '../farForced';

/** A summit: its model in packed/ and its stone's place in the area's frame, m (harz-1985: 51.7991 N, 10.6156 E, the
 * README's stone, by tools/bake/openArea.ts's frame round 51.78 N, 10.59 E). */
export interface Summit { file: string; stone: { x: number; y: number } }
/** The Brocken's, on patch-brocken. */
export const BROCKEN: Summit = { file: 'landmarks/brocken.glb', stone: { x: 1763.1, y: 2126.2 } };
/** The patches that have a summit, by name. */
export const SUMMITS: Readonly<Record<string, Summit>> = { 'patch-brocken': BROCKEN };

/** A wall element's place: its middle (x, y, m, the area's frame) and its turn about the vertical, rad (three's: its
 * own X along the wall, its +Z, its foot, toward the inside). */
export interface WallPlace { x: number; y: number; turn: number }

/** Whether (x, y) is inside ring `r` ([x, y] points). */
export function isInsideRing(r: readonly (readonly [number, number])[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i]!, [xj, yj] = r[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** The turn (three's, about the vertical) that lays an element's own X along direction (dx, dy) of the area's frame and
 * its own +Z toward point `inner`'s side, from (x, y). */
function turnAlong(dx: number, dy: number, x: number, y: number, inner: { x: number; y: number }): number {
  // (Its +Z turned by θ = atan2(dy, dx) points to (dy, −dx) in the area's frame; turned half round when that is outward.)
  const turn = Math.atan2(dy, dx);
  return dy * (inner.x - x) - dx * (inner.y - y) >= 0 ? turn : turn + Math.PI;
}

/** The wall elements' places along closed course `course` (the area's frame), one each `width` m, none within the gate
 * `gate`'s half width and half an element of its middle. */
export function wallPlaces(course: readonly (readonly [number, number])[], width: number, gate?: { x: number; y: number; width: number }): WallPlace[] {
  const n = course.length, inner = { x: course.reduce((s, p) => s + p[0], 0) / n, y: course.reduce((s, p) => s + p[1], 0) / n };
  const out: WallPlace[] = [];
  let carry = width / 2;
  for (let k = 0; k < n; k++) {
    const [ax, ay] = course[k]!, [bx, by] = course[(k + 1) % n]!, len = Math.hypot(bx - ax, by - ay);
    if (len < 1e-6) continue;
    const dx = (bx - ax) / len, dy = (by - ay) / len;
    let s = carry;
    for (; s <= len; s += width) {
      const x = ax + dx * s, y = ay + dy * s;
      if (gate && Math.hypot(x - gate.x, y - gate.y) < gate.width / 2 + width / 2) continue;
      out.push({ x, y, turn: turnAlong(dx, dy, x, y, inner) });
    }
    carry = s - len;
  }
  return out;
}

/** A summit structure's ground plan: its node's name and its model's box, m, in the area's frame. */
export interface Plan { name: string; x0: number; x1: number; y0: number; y1: number }

/** Hides the far levels under `o` (a landmark structure's `<structure>_far` child, the LOD plan's far level, made by
 * assets/landmarks/far_levels.py): drawn only when the renderer switches to it, never with the structure. */
export function hideFarLevels(o: THREE.Object3D): void {
  o.traverse(q => { if (q.name.endsWith('_far')) q.visible = false; });
  // (Or drawn in its structure's place, when the page asks for the far levels: farForced.ts.)
  if (FAR_FORCED.has('landmarks')) showFarLevels(o);
}

/** The ground plans of the structures under `root` (each node placed at `userData.at`, east and north from `stone`; the
 * wall's element and the gate left out): each its model's box, east its X, north its −Z. */
export function plansOf(root: THREE.Object3D, stone: { x: number; y: number }): Plan[] {
  return [...root.children].flatMap(o => {
    const p = (o.userData as { at?: [number, number] }).at;
    if (!p || o.name === 'wall_element' || o.name === 'gate') return [];
    const b = new THREE.Box3();
    o.traverse(q => { const m = q as THREE.Mesh; if (!m.isMesh) return; m.geometry.computeBoundingBox(); b.union(m.geometry.boundingBox!); });
    if (b.isEmpty()) return [];
    const x = stone.x + p[0], y = stone.y + p[1];
    return [{ name: o.name, x0: x + b.min.x, x1: x + b.max.x, y0: y - b.max.z, y1: y - b.min.z }];
  });
}

/** The name of the structure of `plans` standing over (x, y), or null. */
export function standingOver(plans: readonly Plan[], x: number, y: number): string | null {
  return plans.find(q => x >= q.x0 && x <= q.x1 && y >= q.y0 && y <= q.y1)?.name ?? null;
}

/** The summit `s`'s model loaded from `url`: its standing structures on the ground `groundAt` at their places, its wall
 * along its course, its gate in it; whether a point is inside the wall (the map's buildings there are left out); and
 * the structure standing over a point, by its node's name, or null (a rules building under it, the GRU's radomes of
 * #423, is that structure's, not a house drawn inside it). */
export async function summit(url: string, s: Summit): Promise<{ inside(x: number, y: number): boolean; standingOver(x: number, y: number): string | null; place(groundAt: (x: number, y: number) => number): THREE.Group }> {
  const gltf = await gltfLoader().loadAsync(url), root = gltf.scene.getObjectByName('brocken') ?? gltf.scene;
  const at = (o: THREE.Object3D) => (o.userData as { at?: [number, number] }).at;
  const course = ((root.userData as { wallCourse?: [number, number][] }).wallCourse ?? []).map(([e, n]) => [s.stone.x + e, s.stone.y + n] as [number, number]);
  const plans = plansOf(root, s.stone);
  return {
    inside: (x, y) => course.length > 2 && isInsideRing(course, x, y),
    standingOver: (x, y) => standingOver(plans, x, y),
    place(groundAt) {
      const group = new THREE.Group();
      group.name = 'summit';
      const element = root.getObjectByName('wall_element') as THREE.Mesh | undefined, gate = root.getObjectByName('gate');
      const gateAt = gate && at(gate) ? { x: s.stone.x + at(gate)![0], y: s.stone.y + at(gate)![1], width: Number((gate.userData as { width?: number }).width ?? 9) } : undefined;
      // The standing structures, each on the drawn ground under its origin (its base reaches 1 m below, for the slope).
      for (const o of [...root.children]) {
        const p = at(o);
        if (!p || o === element) continue;
        const x = s.stone.x + p[0], y = s.stone.y + p[1];
        o.position.set(x, groundAt(x, y), -y);
        hideFarLevels(o);
        group.add(o);
      }
      // The gate turned to the wall's course where it stands.
      if (gate && gateAt && course.length > 1) {
        const k = nearestSegment(course, gateAt.x, gateAt.y), [ax, ay] = course[k]!, [bx, by] = course[(k + 1) % course.length]!, len = Math.hypot(bx - ax, by - ay) || 1;
        gate.rotation.set(0, turnAlong((bx - ax) / len, (by - ay) / len, gateAt.x, gateAt.y, { x: s.stone.x, y: s.stone.y }), 0);
      }
      // The wall: one draw of all its elements.
      if (element?.isMesh && course.length > 2) {
        const places = wallPlaces(course, Number((element.userData as { width?: number }).width ?? 1.2), gateAt);
        const wall = new THREE.InstancedMesh(element.geometry, wallLook(element.material as THREE.MeshStandardMaterial), places.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
        places.forEach((w, k) => wall.setMatrixAt(k, m.compose(v.set(w.x, groundAt(w.x, w.y), -w.y), q.setFromAxisAngle(up, w.turn), one)));
        wall.instanceMatrix.needsUpdate = true;
        wall.computeBoundingSphere();
        wall.name = 'wall';
        group.add(wall);
        group.traverse(o => { o.castShadow = o.receiveShadow = true; });
        group.add(wallShade(places, groundAt));
      } else group.traverse(o => { o.castShadow = o.receiveShadow = true; });
      return group;
    },
  };
}

/** The wall's look from the battle's cameras (the lead, 2026-12-01: "the wall reads only as a thin grey line at 800 m"):
 * its top WALL.edge m lighter by WALL.lighter, the concrete's lit cap. */
const WALL = { height: 3.6, edge: 0.3, lighter: 1.55, shade: 0.6, shadeColour: 0x1f241b } as const;

/** Wall material `m` with its lighter top edge. */
function wallLook(m: THREE.MeshStandardMaterial): THREE.Material {
  const lit = new THREE.MeshStandardNodeMaterial();
  lit.copy(m as unknown as THREE.MeshStandardNodeMaterial);
  lit.colorNode = materialColor.mul(mix(float(1), float(WALL.lighter), smoothstep(WALL.height - WALL.edge, WALL.height - 0.05, positionLocal.y)));
  return lit;
}

/** The wall's shadow on the ground, a soft dark band away from the day's sun (daylight.ts SUN) as long as the wall's
 * would be: the shadow map, its texels a metre and more over a patch, drew none a 3.6 m wall could read by. One quad an
 * element, on the ground under its middle, in one draw. */
export function wallShade(places: readonly WallPlace[], groundAt: (x: number, y: number) => number): THREE.InstancedMesh {
  const az = (SUN.az * Math.PI) / 180, length = WALL.height / Math.tan((SUN.el * Math.PI) / 180);
  // (The shadow falls away from the sun: toward its azimuth plus half a turn, in the area's frame east, north.)
  const fall = { x: -Math.sin(az), y: -Math.cos(az) };
  const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat = new THREE.MeshBasicNodeMaterial({ color: WALL.shadeColour, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  // (Darkest at the wall's foot, fading out at the shadow's far edge: the quad's v runs from its far edge, 0, to the
  // wall, 1, whichever side it lies.)
  mat.opacityNode = float(WALL.shade).mul(uv().y.smoothstep(0, 0.7));
  const shade = new THREE.InstancedMesh(geo, mat, places.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), size = new THREE.Vector3();
  places.forEach((w, k) => {
    // (The wall's own direction from its turn: east cos, north sin; the band across it as deep as the shadow reaches.)
    const ax = Math.cos(w.turn), ay = Math.sin(w.turn), nx = ay, ny = -ax, across = (fall.x * nx + fall.y * ny) * length, side = Math.sign(across) || 1;
    const depth = Math.max(0.4, Math.abs(across)), x = w.x + nx * side * depth / 2, y = w.y + ny * side * depth / 2;
    size.set(1.2, 1, depth);
    shade.setMatrixAt(k, m.compose(v.set(x, groundAt(x, y) + 0.08, -y), q.setFromAxisAngle(up, w.turn + (side < 0 ? Math.PI : 0)), size));
  });
  shade.instanceMatrix.needsUpdate = true;
  shade.computeBoundingSphere();
  shade.name = 'wallShade';
  return shade;
}

/** The segment of closed course `course` nearest (x, y): its first point's index. */
function nearestSegment(course: readonly (readonly [number, number])[], x: number, y: number): number {
  let best = 0, bestD = Infinity;
  for (let k = 0; k < course.length; k++) {
    const [ax, ay] = course[k]!, [bx, by] = course[(k + 1) % course.length]!, dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0, d = Math.hypot(ax + dx * t - x, ay + dy * t - y);
    if (d < bestD) { bestD = d; best = k; }
  }
  return best;
}
