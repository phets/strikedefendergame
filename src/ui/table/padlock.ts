/**
 * The padlock on a locked seat (a video game's chapter screen), made from the table's own kit (tableArt.ts).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { box } from './tableArt';

/** The padlock's paints: brass. */
const PAINTS = { brass: 0xa8873a } as const;

/** A brass padlock 0.16 m tall on a hasp, hanging from a table's front edge (its top at y = 0, facing +z). */
export function padlock(): THREE.Group {
  // (Drawn half as large again as a real one: it is read from across the room.)
  const g = new THREE.Group(), brass = { rough: 0.35, metal: 0.85, r: 0.01 };
  const hasp = box(0.06, 0.1, 0.012, 0x4a4b45, { metal: 0.7, rough: 0.5, r: 0.004 }), body = box(0.11, 0.09, 0.04, PAINTS.brass, brass);
  hasp.position.set(0, -0.04, 0.006); body.position.set(0, -0.15, 0.03);
  const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.008, 8, 20, Math.PI), new THREE.MeshStandardMaterial({ color: 0xb9bcb4, roughness: 0.25, metalness: 0.95 }));
  shackle.position.set(0, -0.105, 0.03);
  const hole = box(0.012, 0.025, 0.004, 0x1a1a18, { r: 0.002 });
  hole.position.set(0, -0.16, 0.051);
  g.add(hasp, body, shackle, hole);
  g.scale.setScalar(1.5);
  return g;
}
