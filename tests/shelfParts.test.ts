/**
 * The unit shelf's moving parts (a video game): found by the file's own names under the near detail, where three's
 * loader has made them unique (`turret_2`, `gun_2`, ...).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { partOf } from '../src/ui/shelf/shelf';

/** A gun's level `level`, its parts named with `suffix` as the loader names the third copy. */
function level(level: string, suffix: string): THREE.Group {
  const g = new THREE.Group(), turret = new THREE.Object3D(), gun = new THREE.Object3D(), muzzle = new THREE.Object3D();
  g.name = level; turret.name = `turret${suffix}`; gun.name = `gun${suffix}`; muzzle.name = `muzzle${suffix}`;
  g.add(turret); turret.add(gun); gun.add(muzzle);
  return g;
}

describe('the shelf\'s moving parts', () => {
  it('finds the near detail\'s turret, gun and muzzle under their unique names', () => {
    const near = level('near', '_2'), turret = partOf(near, 'turret');
    expect(turret?.name).toBe('turret_2');
    expect(partOf(turret!, 'gun')?.name).toBe('gun_2');
    expect(partOf(partOf(turret!, 'gun')!, 'muzzle')?.name).toBe('muzzle_2');
  });

  it('finds a part under its own name too, and nothing that is not there', () => {
    const far = level('far', '');
    expect(partOf(far, 'turret')?.name).toBe('turret');
    expect(partOf(far, 'barrel')).toBeNull();
  });
});
