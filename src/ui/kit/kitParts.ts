/**
 * What the table kit's 3D pieces share (in the strike video game; src/ui/kit/kitLook.ts): their materials (brass,
 * steel, cotton string, red rubber, cloth), and the instanced rods that draw a string or a band as short straight
 * pieces laid end to end, lifted over the ground where it rises between their ends.
 *
 * The world's frame: the rules' (x, y, z) stand at three's (x, z, −y) (View.props).
 *
 * @module
 */
import * as THREE from 'three/webgpu';

/** A point of the rules' frame, m (z up). */
export interface P3 { x: number; y: number; z: number }

/** The kit's materials. */
export const KIT = {
  brass: () => new THREE.MeshStandardNodeMaterial({ color: new THREE.Color(0.86, 0.66, 0.3), metalness: 0.75, roughness: 0.32, emissive: new THREE.Color(0.09, 0.06, 0.02) }),
  steel: () => new THREE.MeshStandardNodeMaterial({ color: new THREE.Color(0.72, 0.74, 0.78), metalness: 0.8, roughness: 0.28, emissive: new THREE.Color(0.06, 0.06, 0.07) }),
  cotton: (rgb: readonly [number, number, number]) => new THREE.MeshStandardNodeMaterial({ color: new THREE.Color(...rgb), metalness: 0, roughness: 0.92, emissive: new THREE.Color(rgb[0] * 0.25, rgb[1] * 0.25, rgb[2] * 0.25) }),
  rubber: () => new THREE.MeshStandardNodeMaterial({ color: new THREE.Color(0.78, 0.07, 0.05), metalness: 0, roughness: 0.45, emissive: new THREE.Color(0.16, 0.01, 0.01) }),
};

/** Rules' point `p` as three's vector. */
export const toThree = (p: P3, out = new THREE.Vector3()): THREE.Vector3 => out.set(p.x, p.z, -p.y);

/** Rods laid end to end: up to `capacity` instanced cylinders of `material`, each from one point to the next. */
export function createRods(parent: THREE.Object3D, material: THREE.Material, capacity: number, sides = 6) {
  const mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, sides, 1, true).translate(0, 0.5, 0), material, capacity);
  mesh.frustumCulled = false; mesh.count = 0; mesh.castShadow = true;
  parent.add(mesh);
  const m = new THREE.Matrix4(), a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  return {
    mesh,
    /** Starts a frame's rods. */
    begin(): void { mesh.count = 0; },
    /** A rod `radius` m thick from `from` to `to` (rules' points), a hair longer each end so the joints close. */
    rod(from: P3, to: P3, radius: number): void {
      if (mesh.count >= capacity) return;
      toThree(from, a); toThree(to, b); d.subVectors(b, a);
      const len = d.length();
      if (len < 1e-3) return;
      d.divideScalar(len);
      q.setFromUnitVectors(UP, d);
      a.addScaledVector(d, -radius * 0.5);
      m.compose(a, q, s.set(radius, len + radius, radius));
      mesh.setMatrixAt(mesh.count++, m);
    },
    /** Ends the frame's rods. */
    end(): void { mesh.instanceMatrix.needsUpdate = true; },
  };
}

/** The points of a taut line from `a` to `b` (rules' points), every `step` m: a string stretched between two pins
 * rides over a rise between them in straight runs (the upper hull of the ground `clear` m under it, `heightAt`), and
 * runs straight where nothing rises. */
export function tautPoints(a: P3, b: P3, step: number, clear: number, heightAt: (x: number, y: number) => number): P3[] {
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step)), raw: { t: number; z: number }[] = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
    raw.push({ t, z: k === 0 ? a.z : k === n ? b.z : heightAt(x, y) + clear });
  }
  // (The upper hull, left to right.)
  const hull: { t: number; z: number }[] = [];
  for (const p of raw) {
    while (hull.length >= 2) { const o = hull[hull.length - 2]!, m = hull[hull.length - 1]!; if ((m.t - o.t) * (p.z - o.z) - (m.z - o.z) * (p.t - o.t) >= 0) hull.pop(); else break; }
    hull.push(p);
  }
  return hull.map(h => ({ x: a.x + (b.x - a.x) * h.t, y: a.y + (b.y - a.y) * h.t, z: h.z }));
}
