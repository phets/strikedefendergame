/**
 * The stand-in's roads: each a flat strip over the ground, wider than life so it reads from far off (balance before
 * realism), lifted a little above the ground mesh so it is not hidden in it.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { Area } from '../../area/area';

/** The strip's width, m, and its lift above the ground, m. */
const WIDTH = 14, LIFT = 1.5;

/** The area's roads as one mesh. */
export function roadsMesh(area: Area): THREE.Mesh {
  const pos: number[] = [], idx: number[] = [];
  for (const r of area.roads) {
    // Each segment a quad, with points every 15 m so the strip follows the ground.
    for (let k = 1; k < r.pts.length; k++) {
      const [ax, ay] = r.pts[k - 1]!, [bx, by] = r.pts[k]!, len = Math.hypot(bx - ax, by - ay) || 1;
      const nx = (-(by - ay) / len) * (WIDTH / 2), ny = ((bx - ax) / len) * (WIDTH / 2), steps = Math.max(1, Math.ceil(len / 15));
      for (let s = 0; s <= steps; s++) {
        const x = ax + ((bx - ax) * s) / steps, y = ay + ((by - ay) * s) / steps, base = pos.length / 3;
        for (const side of [-1, 1]) { const px = x + nx * side, py = y + ny * side; pos.push(px, area.heightAt(px, py) + LIFT, -py); }
        if (s > 0) idx.push(base - 2, base, base - 1, base - 1, base, base + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xd9d4c4, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
}
