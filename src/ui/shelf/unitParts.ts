/**
 * A unit model's moving parts on the shelf (a video game): its propellers and rotors and the axis each turns on, a gun's
 * turret, barrel mount, recoiling barrel and muzzle, its stores, found by the file's own names in its near detail; and
 * how they are aimed and turned (the battle shelf's, and the chapter table's unit at its upgrade tree's foot).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { AIM, ease } from './shelfMotion';

/** A model's moving parts (its near detail's, the one shown): propellers and rotors and the axis each turns on, a
 * gun's turret, its barrel's mount (`gun`, raised) and what slides back as it fires (3D Models' `barrel` with its
 * extras recoilBack and recoilM where the file has them, else the mount along its bore), its muzzle, their rests. */
export interface Moving { spin: { o: THREE.Object3D; axis: 'x' | 'y' }[]; turret: THREE.Object3D | null; gun: THREE.Object3D | null; slide: THREE.Object3D | null; back: THREE.Vector3; muzzle: THREE.Object3D | null; rest: { ry: number; rx: number; at: THREE.Vector3 } }
/** No moving parts: a slot's before its model is loaded. */
export const noParts = (): Moving => ({ spin: [], turret: null, gun: null, slide: null, back: new THREE.Vector3(), muzzle: null, rest: { ry: 0, rx: 0, at: new THREE.Vector3() } });

/** The part of `root` named `name`: as the file names it, or as three's loader made it unique (`gun_2`: the near detail's,
 * the file's levels each holding a 'turret', a 'gun', a 'barrel' and a 'muzzle'; looked for by the file's name alone,
 * none was found under 'near', and the gun on the shelf never traversed, raised, kicked or puffed). */
export function partOf(root: THREE.Object3D, name: string): THREE.Object3D | null {
  let found: THREE.Object3D | null = null;
  root.traverse(o => { if (!found && o !== root && o.name.replace(/_\d+$/, '') === name) found = o; });
  return found;
}

/** Model `g`'s near detail, the one shown (the desk model hides the others, src/ui/table/deskModel.ts), or `g`. */
const nearOf = (g: THREE.Object3D): THREE.Object3D => g.getObjectByName('near') ?? g;

/** A propeller's or a tail rotor's name (on x), a main rotor's (on y), each as the file names it or as three's loader
 * made it unique (the near detail's `prop_1_2`, `rotor_2`: matched by the file's names alone, no propeller or rotor on
 * the shelf ever turned). */
const SPIN = { x: /^(prop_\d|tail_rotor)(_\d+)?$/, y: /^rotor(_\d+)?$/ } as const;

/** The propellers and rotors under `root` and the axis each turns on. */
export function spinOf(root: THREE.Object3D): Moving['spin'] {
  const spin: Moving['spin'] = [];
  root.traverse(o => { if (SPIN.x.test(o.name)) spin.push({ o, axis: 'x' }); else if (SPIN.y.test(o.name)) spin.push({ o, axis: 'y' }); });
  return spin;
}

/** The stores model `g` shows, in its near detail only (every level carries its own copy; taken from the whole model,
 * the hidden middle detail's came first and a reload's first half popped back out of sight). */
export function storesOf(g: THREE.Object3D): THREE.Object3D[] {
  const stores: THREE.Object3D[] = [];
  nearOf(g).traverse(o => { if (/^(mk20|mk82|m117|agm|tow_|shell_)/.test(o.name)) stores.push(o); });
  return stores;
}

/** Model `g`'s moving parts (the battle shelf's, and the chapter table's unit at its upgrade tree's foot,
 * src/ui/table/tableScene.ts). */
export function movingOf(g: THREE.Object3D): Moving {
  const m = noParts(), root = nearOf(g);
  m.spin = spinOf(root);
  m.turret = partOf(root, 'turret'); m.gun = m.turret && partOf(m.turret, 'gun'); m.muzzle = m.gun && partOf(m.gun, 'muzzle');
  if (m.turret) m.rest.ry = m.turret.rotation.y;
  const barrel = m.gun && partOf(m.gun, 'barrel'), said = barrel?.userData as { recoilBack?: number[]; recoilM?: number } | undefined;
  if (barrel && said?.recoilBack && said.recoilM) { m.slide = barrel; m.back.fromArray(said.recoilBack).multiplyScalar(said.recoilM); }
  else if (m.gun && m.muzzle) { m.slide = m.gun; m.back.copy(m.muzzle.position).multiplyScalar(-AIM.kick); }
  if (m.gun) m.rest.rx = m.gun.rotation.x;
  if (m.slide) m.rest.at.copy(m.slide.position);
  return m;
}

/** A gun's parts `r` aimed `share` of the way (0 at rest, 1 picked): its turret traversed, its barrel raised (the
 * battle shelf's pick, and the chapter table's unit at its upgrade tree's foot). */
export function aimParts(r: Moving, share: number): void {
  const e = ease(share);
  if (r.turret) r.turret.rotation.y = r.rest.ry + AIM.traverse * e;
  if (r.gun) r.gun.rotation.x = r.rest.rx + AIM.raise * e;
}

/** Parts `r`'s propellers and rotors turned for `dt` s at full speed (a held aircraft's, scaled by its hold). */
export function spinParts(r: Moving, dt: number): void {
  const d = dt * 31;
  for (const q of r.spin) { if (q.axis === 'x') q.o.rotateX(d); else q.o.rotateY(d); }
}
