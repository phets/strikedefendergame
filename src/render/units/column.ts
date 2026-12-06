/**
 * The tank trial (after the look trial's step 8a): a column of the 3D MODELS expert's T-72 (assets/vehicles/t72,
 * packed: tools/bake/pack.ts) on a road near Geisa, so the owner can judge its scale against the road and the houses.
 *
 * - **drawn**: as the game draws a vehicle, to its body in the rules (balance.json column.body, 14 m: 1.75 × the body's
 *   radius long, src/render/standin/units.ts), spaced by the column's gap (70 m);
 * - **real**: at the real tank's size (the file's extras: 6.95 m), the gap scaled with it.
 *
 * Each tank on the road's line, facing along it, on the ground; the near level only (a trial: the levels by distance,
 * the tracks' scroll and the numbers come with the units' drawing proper).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { createGltfLoader } from '../core/ktx2';
import type { HeightFn } from '../types';

/** A road's line (the area's frame, m), its points in order from the column's head backwards. */
type Line = readonly (readonly [number, number])[];

/** The column: its group, the tanks' positions (area frame) and the scale it was drawn at. */
interface Column { group: THREE.Group; at: { x: number; y: number }[]; scale: number }

/** `count` tanks along `line` from its start, `gap` m apart (at the drawn scale), at `size` ('drawn' or 'real'), each
 * on `groundAt`. `body`: the rules' body radius, m. */
export async function createColumn(url: string, line: Line, opts: { count: number; gap: number; body: number; size: 'drawn' | 'real' }, groundAt: HeightFn): Promise<Column> {
  const gltf = await createGltfLoader().loadAsync(url), root = gltf.scene.children[0] ?? gltf.scene;
  const real = (root.userData as { size?: { length: number } }).size?.length ?? 6.95;
  const drawnLength = 1.75 * opts.body, scale = opts.size === 'drawn' ? drawnLength / real : 1;
  // The near level only.
  for (const name of ['middle', 'far']) { const o = gltf.scene.getObjectByName(name); if (o) o.visible = false; }
  const gap = opts.size === 'drawn' ? opts.gap : opts.gap / (drawnLength / real);
  const group = new THREE.Group(), at: { x: number; y: number }[] = [];
  for (let k = 0; k < opts.count; k++) {
    const p = along(line, k * gap);
    if (!p) break;
    const tank = gltf.scene.clone(true);
    tank.scale.setScalar(scale);
    tank.position.set(p.x, groundAt(p.x, p.y), -p.y);
    // Forward is −Z (north at heading 0); the heading turns it clockwise from north.
    tank.rotation.y = -p.heading;
    tank.traverse(o => { o.castShadow = o.receiveShadow = true; });
    group.add(tank);
    at.push({ x: p.x, y: p.y });
  }
  return { group, at, scale };
}

/** The point `d` m along `line`, and the heading there (radians clockwise from north) facing back towards the line's
 * start (the column drives towards its head). */
function along(line: Line, d: number): { x: number; y: number; heading: number } | null {
  for (let k = 1, run = 0; k < line.length; k++) {
    const [ax, ay] = line[k - 1]!, [bx, by] = line[k]!, len = Math.hypot(bx - ax, by - ay);
    if (run + len >= d) {
      const t = (d - run) / len;
      return { x: ax + (bx - ax) * t, y: ay + (by - ay) * t, heading: Math.atan2(ax - bx, ay - by) };
    }
    run += len;
  }
  return null;
}
