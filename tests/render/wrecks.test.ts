/**
 * The tanks' wrecks (src/render/units/lookUnits.ts WRECK, wreckMotion): every knocked-out vehicle's turret askew and its
 * gun dropped, a quarter of them with the turret lifted off beside the hull, each pose fixed by the unit's id (the same
 * on every frame and page); the M1's and the T-72's damage masks beside their models.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { idShares, WRECK, wreckMotion } from '../../src/render/units/lookUnits';

const ids = Array.from({ length: 2000 }, (_, k) => `o${k % 5}-${k}`);
/** Turret `id`'s pose with its ring at `restY` over the hull's origin: where its origin goes and its turn about Y. */
const turretOf = (id: string, restY = 1.5) => {
  const w = wreckMotion(new THREE.Matrix4(), 'turret', id, restY, new THREE.Matrix4());
  const at = new THREE.Vector3().setFromMatrixPosition(w), ahead = new THREE.Vector3(0, 0, -1).transformDirection(w);
  return { at, turn: Math.atan2(-ahead.x, -ahead.z) };
};

describe('the wrecks', () => {
  it('turn each turret askew by its id, the same every time, never nearly straight', () => {
    for (const id of ids.slice(0, 200)) {
      expect(idShares(id)).toEqual(idShares(id));
      const { turn, at } = turretOf(id);
      if (Math.abs(at.x) > 1) continue;                         // (a turret set down beside: its tip turns it too)
      expect(Math.abs(turn)).toBeGreaterThan(WRECK.least - 0.01);
      expect(Math.abs(turn)).toBeLessThan(WRECK.turn + 0.01);
    }
    // (Ids a letter apart turn both ways.)
    const turns = ['wreck-a-0', 'wreck-a-1', 'wreck-a-2', 'wreck-a-3', 'wreck-a-4', 'wreck-a-5'].map(id => Math.sign(turretOf(id).turn));
    expect(new Set(turns).size).toBe(2);
  });

  it('lift about a quarter of the turrets off and set them down beside the hull', () => {
    const blown = ids.filter(id => Math.abs(turretOf(id).at.x) > 1);
    expect(blown.length / ids.length).toBeGreaterThan(0.2);
    expect(blown.length / ids.length).toBeLessThan(0.3);
    for (const id of blown.slice(0, 20)) {
      const { at } = turretOf(id, 1.5);
      expect(Math.abs(at.x)).toBeCloseTo(WRECK.aside, 5);
      expect(at.y).toBeCloseTo(WRECK.rest - 1.5, 5);
    }
  });

  it('drop the gun below the horizon', () => {
    const w = wreckMotion(new THREE.Matrix4(), 'raise', 'any', 0, new THREE.Matrix4());
    expect(new THREE.Vector3(0, 0, -1).transformDirection(w).y).toBeLessThan(-0.1);
  });

  it('have the M1\'s and the T-72\'s damage masks', () => {
    for (const id of ['m1', 't72']) expect(existsSync(`assets/vehicles/${id}/${id}_damage.png`)).toBe(true);
  });
});
