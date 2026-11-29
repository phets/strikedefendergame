/**
 * The unit shelf's moving parts (a video game): found by the file's own names under the near detail, where three's
 * loader has made them unique (`turret_2`, `gun_2`, ...).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { partOf, spinOf, storesOf } from '../src/ui/shelf/shelf';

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

/** A model of three levels named as three's loader names them (the file's names on the first copy, `_1` on the middle
 * detail's, `_2` on the near detail's), each level's parts `parts`. Stores, as in the files, only on the middle and
 * near details: the middle's under the file's name, the near's with `_1` (`mk20_1_1`). */
function model(parts: readonly string[]): THREE.Group {
  const g = new THREE.Group();
  [['far', ''], ['middle', '_1'], ['near', '_2']].forEach(([name, suffix]) => {
    const level = new THREE.Group(), body = new THREE.Object3D();
    level.name = name!; body.name = `fuselage${suffix}`; level.add(body); g.add(level);
    for (const p of parts) {
      const isStore = /^(mk20|agm\d*|tow)_/.test(p);
      if (isStore && !suffix) continue;
      const o = new THREE.Object3D(); o.name = isStore ? (suffix === '_2' ? `${p}_1` : p) : `${p}${suffix}`; body.add(o);
    }
  });
  return g;
}

describe("the shelf's propellers and stores", () => {
  it("turns the near detail's propellers and rotors under their unique names", () => {
    const c130 = model(['prop_1', 'prop_2', 'prop_1_disc']), near = c130.getObjectByName('near')!;
    expect(spinOf(near).map(s => `${s.o.name}:${s.axis}`)).toEqual(['prop_1_2:x', 'prop_2_2:x']);
    const ah1 = model(['rotor', 'tail_rotor', 'rotor_disc']);
    expect(spinOf(ah1.getObjectByName('near')!).map(s => `${s.o.name}:${s.axis}`)).toEqual(['rotor_2:y', 'tail_rotor_2:x']);
  });

  it('takes the stores of the near detail alone, the one shown', () => {
    const a10 = model(['mk20_1', 'mk20_2', 'agm65_1']), stores = storesOf(a10);
    expect(stores.map(o => o.name)).toEqual(['mk20_1_1', 'mk20_2_1', 'agm65_1_1']);
    expect(stores.every(o => o.parent?.parent?.name === 'near')).toBe(true);
  });

  it('takes a model with no levels whole', () => {
    const g = new THREE.Group(), bomb = new THREE.Object3D(); bomb.name = 'mk82_1'; g.add(bomb);
    expect(storesOf(g)).toEqual([bomb]);
  });
});
