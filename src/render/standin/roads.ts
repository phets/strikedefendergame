/**
 * The stand-in's roads (until the engine track's true-width strips replace them): each a flat strip over the ground,
 * wider than life so it reads from far off (balance before realism), lifted a little above the ground mesh so it is
 * not hidden in it; the big roads widest and palest, field tracks narrow and faint.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { Area, Road } from '../../area/area';

/** Each kind's drawn width, m, colour, and the step between its strip's points, m (so it follows the ground). */
const LOOK: Record<Road['kind'], { width: number; colour: number; step: number }> = {
  major: { width: 16, colour: 0xe4dfd0, step: 15 },
  minor: { width: 10, colour: 0xcfc8b4, step: 20 },
  track: { width: 5, colour: 0x9c9172, step: 30 },
};
/** The strips' lift above the ground, m. */
const LIFT = 1.5;

/** The area's roads as one mesh. */
export function roadsMesh(area: Area): THREE.Mesh {
  const pos: number[] = [], colour: number[] = [], index: number[] = [], c = new THREE.Color();
  for (const r of area.roads) {
    const look = LOOK[r.kind] ?? LOOK.minor, half = look.width / 2;
    c.setHex(look.colour, THREE.SRGBColorSpace);
    for (let k = 1; k < r.pts.length; k++) {
      const [ax, ay] = r.pts[k - 1]!, [bx, by] = r.pts[k]!, len = Math.hypot(bx - ax, by - ay) || 1;
      const nx = (-(by - ay) / len) * half, ny = ((bx - ax) / len) * half, steps = Math.max(1, Math.ceil(len / look.step));
      for (let s = 0; s <= steps; s++) {
        const x = ax + ((bx - ax) * s) / steps, y = ay + ((by - ay) * s) / steps, base = pos.length / 3;
        for (const side of [-1, 1]) { const px = x + nx * side, py = y + ny * side; pos.push(px, area.heightAt(px, py) + LIFT, -py); colour.push(c.r, c.g, c.b); }
        if (s > 0) index.push(base - 2, base, base - 1, base - 1, base, base + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  geometry.setIndex(index);
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
}
