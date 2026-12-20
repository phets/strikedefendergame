/**
 * The inner-German border on a table that has it (in the strike video game; the Geisa campaign's big table, 1985): the
 * border kit's pieces where assets/props/border/tools/course.py placed them (the fence a panel every 3 m along the
 * line's GDR side, the border pillars, the watchtowers, the blocks across the cut road), drawn by the props' layer
 * (props.ts: one instanced draw a piece, its wreck swapped in where a strike lands), and the control strip behind the
 * fence and the dark band at the fence's foot, one mesh of ribbons laid on the ground. Scenery the rules ignore: nothing here is a target, and a
 * strike on it wrecks the pieces it reaches like any prop.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { abs, float, mix, mx_noise_float, positionWorld, sin, smoothstep, step, uv, vec3 } from 'three/tsl';
import type { PropPlace } from './propPlacement';
import type { HeightFn } from '../types';
import { biasTowardEye, GROUND_BIAS } from '../ground/groundBias';

/** A table's border as course.py writes it: the control strip's middle line and width, and the kit's places (the
 * area's frame, m; `turn` about up, props.ts). */
export interface BorderCourse {
  readonly strip: { readonly width: number; readonly line: readonly (readonly [number, number])[] };
  /** The fence's line (its posts), for the dark trodden band at its foot. */
  readonly foot?: readonly (readonly [number, number])[];
  readonly places: readonly { readonly piece: string; readonly x: number; readonly y: number; readonly turn: number }[];
}

/** The strip's look (a finish to swap while the field kit's palette is fixed, the owner 2026-12-11; the reference: the
 * period photos in the notes' op-alpha/refs): the K6's ploughed and raked light-brown sandy soil and its harrow lines'
 * darker brown, linear (about #a47f5c and #7d5f43 on screen); the lines' spacing, m; the fence's foot, a band of
 * trodden, shaded soil `foot` m wide in `shade` (linear), so the fence reads as a dark line from the play camera; the
 * ribbons' lift over the ground, m. */
const STRIP = { earth: [0.37, 0.22, 0.11], furrow: [0.21, 0.12, 0.057], spacing: 0.35, foot: 2.2, shade: [0.035, 0.03, 0.025], lift: 0.05 } as const;

/** The border's cleared ground through the woods (in 1985 the strip was cut clear of trees): a lane along the control
 * strip's middle as wide as this, m, which the woods' road clearing (roadClear.ts) keeps free of trees with its margin:
 * from about 20 m on the line's side of the fence to past the patrol road. */
const CLEARED = 40;

/** The course's cleared lane as the woods' road clearing takes a road: its points and width, m. */
export function borderClearing(course: BorderCourse): { pts: readonly (readonly [number, number])[]; width: number } {
  return { pts: course.strip.line, width: CLEARED };
}

/** The course of a table's border (areaSpecials.ts `border`, its address), or null when it does not load (warned). */
export async function loadBorderCourse(url: string): Promise<BorderCourse | null> {
  return fetch(url).then(r => r.json() as Promise<BorderCourse>).catch((e: unknown) => { console.warn(`the border's course did not load, the border left out: ${String(e)}`); return null; });
}

/** The course's places as the props' layer takes them (the border kit). */
export function borderPlaces(course: BorderCourse): PropPlace[] {
  return course.places.map(p => ({ kit: 'border', piece: p.piece, x: p.x, y: p.y, turn: p.turn }));
}

/** Whether (x, y) is on the border's ground (within `margin` m of the strip's middle line, the fence beside it): the
 * farm's props keep off it. A grid of 16 m cells over the line's points. */
export function borderGround(course: BorderCourse, margin: number): (x: number, y: number) => boolean {
  const CELL = 16, cells = new Map<string, (readonly [number, number])[]>();
  for (const p of course.strip.line) { const k = `${Math.floor(p[0] / CELL)},${Math.floor(p[1] / CELL)}`; (cells.get(k) ?? cells.set(k, []).get(k)!).push(p); }
  return (x, y) => {
    const i0 = Math.floor(x / CELL), j0 = Math.floor(y / CELL);
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) for (const p of cells.get(`${i},${j}`) ?? []) if (Math.hypot(p[0] - x, p[1] - y) < margin) return true;
    return false;
  };
}

/** A ribbon `width` m wide along `line` over `groundAt`, its uv.x across from `u0` to `u0 + 1`, uv.y along, m; added
 * to `pos`, `uvs` and `index`. */
function addRibbon(line: readonly (readonly [number, number])[], width: number, u0: number, groundAt: HeightFn, pos: number[], uvs: number[], index: number[]): void {
  const half = width / 2, base = pos.length / 3;
  let along = 0;
  for (let k = 0; k < line.length; k++) {
    const a = line[Math.max(0, k - 1)]!, b = line[Math.min(line.length - 1, k + 1)]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len, [cx, cy] = line[k]!;
    if (k) along += Math.hypot(cx - line[k - 1]![0], cy - line[k - 1]![1]);
    // (Across in thirds, so the ribbon follows the ground's fall across it.)
    for (let s = 0; s <= 3; s++) {
      const t = s / 3, x = cx + nx * half * (2 * t - 1), y = cy + ny * half * (2 * t - 1);
      pos.push(x, groundAt(x, y) + STRIP.lift, -y);
      uvs.push(u0 + t, along);
    }
    if (k) { const r = base + 4 * k, q = r - 4; for (let s = 0; s < 3; s++) index.push(q + s, r + s, q + s + 1, q + s + 1, r + s, r + s + 1); }
  }
}

/** The border's ribbons over `groundAt`: the control strip (uv.x 0 to 1) and the fence's foot (uv.x 2 to 3). */
function stripGeometry(course: BorderCourse, groundAt: HeightFn): THREE.BufferGeometry {
  const pos: number[] = [], uvs: number[] = [], index: number[] = [];
  addRibbon(course.strip.line, course.strip.width, 0, groundAt, pos, uvs, index);
  if (course.foot) addRibbon(course.foot, STRIP.foot, 2, groundAt, pos, uvs, index);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** The border's ground mesh: the control strip, bare sandy earth raked in lines along it, patchy, its edges frayed into
 * the grass, and the fence's dark foot (alpha-hashed, so it stays in the opaque pass); one draw for the table. */
export function controlStrip(course: BorderCourse, groundAt: HeightFn): THREE.Mesh {
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
  // (uv.x past 1.5 is the fence's foot; its own across, 0 to 1, from uv.x less 2.)
  const isFoot = step(float(1.5), uv().x), across = mix(uv().x, uv().x.sub(2), isFoot);
  const metres = across.mul(course.strip.width), grain = mx_noise_float(positionWorld.xz.mul(2.3)).mul(0.5).add(0.5), patch = mx_noise_float(positionWorld.xz.mul(0.08)).mul(0.5).add(0.5);
  // (The harrow's lines along the strip, softened by the grain; drier, paler patches over tens of metres.)
  const furrow = sin(metres.mul(Math.PI * 2 / STRIP.spacing)).mul(0.5).add(0.5).mul(grain.mul(0.6).add(0.4));
  const earth = vec3(...STRIP.earth).mul(patch.mul(0.3).add(0.85)).mul(grain.mul(0.16).add(0.92));
  const raked = mix(earth, vec3(...STRIP.furrow), furrow.mul(0.4));
  material.colorNode = mix(raked, vec3(...STRIP.shade).mul(grain.mul(0.4).add(0.8)), isFoot);
  const edge = abs(across.sub(0.5)).mul(2), fray = mx_noise_float(positionWorld.xz.mul(0.9)).mul(0.1);
  // (The strip's edges frayed into the grass; the foot's soft, darkest under the fence.)
  material.opacityNode = mix(smoothstep(float(1), float(0.88), edge.add(fray)), smoothstep(float(1), float(0.2), edge).mul(0.85), isFoot);
  material.alphaHash = true;
  biasTowardEye(material, GROUND_BIAS.ribbon);
  const mesh = new THREE.Mesh(stripGeometry(course, groundAt), material);
  mesh.name = 'control strip';
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  return mesh;
}
