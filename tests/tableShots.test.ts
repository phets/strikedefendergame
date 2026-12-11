/**
 * The chapter screen's camera views (a video game's case chooser, src/ui/table/tableShots.ts): the ease's ends, the
 * opening's view over the shut case, the chooser's view of the open case (the owner, 2026-12-11: the space below the
 * cut-outs to the screen's foot equal to the space above them to the map's edge), and the battle's camera carried onto
 * the table.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import type { TableScene } from '../src/ui/table/tableScene';
import { BATTLE_FOV, CASE_VIEW, caseShot, ease, onTable, shotBetween, titleShot, type Shot } from '../src/ui/table/tableShots';
import { zargesLayout } from '../src/ui/table/zargesLayout';

/** Where `q` lands on the screen's height (-1 foot, 1 top) seen by shot `s` at `aspect`. */
function screenY(s: Shot, q: THREE.Vector3, aspect = 16 / 9): number {
  const c = new THREE.PerspectiveCamera(s.fov, aspect, 0.01, 100);
  c.position.copy(s.pos); c.lookAt(s.look); c.updateMatrixWorld(); c.updateProjectionMatrix();
  return q.clone().project(c).y;
}

describe('the camera views', () => {
  it('eases from 0 to 1, held outside, half way at the middle', () => {
    expect(ease(-1)).toBe(0);
    expect(ease(0)).toBe(0);
    expect(ease(0.5)).toBeCloseTo(0.5, 12);
    expect(ease(1)).toBe(1);
    expect(ease(2)).toBe(1);
    expect(ease(0.25)).toBeLessThan(0.25);
  });
  const L = zargesLayout(9, -0.42), top = 0.9;
  it('frames the open case: the map\'s far edge under the top, the row\'s gaps above and below it equal', () => {
    const s = caseShot(L, top, 16 / 9);
    const far = screenY(s, new THREE.Vector3(0, top + L.hingeY, L.lidZ - L.innerD / 2)), near = screenY(s, new THREE.Vector3(0, top + L.hingeY, L.hingeZ));
    const rowTop = screenY(s, new THREE.Vector3(0, top + L.foamY, L.rowTop)), rowFoot = screenY(s, new THREE.Vector3(0, top + L.foamY, L.rowFoot));
    expect(far).toBeCloseTo(1 - 2 * CASE_VIEW.margin, 4);
    expect(near - rowTop).toBeCloseTo(rowFoot + 1, 4);
    expect(near - rowTop).toBeGreaterThan(0);
    // (Looking down at the case's pitch, along the table.)
    const d = s.look.clone().sub(s.pos).normalize();
    expect(Math.asin(-d.y) * 180 / Math.PI).toBeCloseTo(CASE_VIEW.pitch, 6);
    expect(d.x).toBeCloseTo(0, 9);
  });
  it('stands back on a narrow window so the row\'s ends stay in the frame', () => {
    const wide = caseShot(L, top, 16 / 9), narrow = caseShot(L, top, 1);
    expect(narrow.pos.distanceTo(narrow.look)).toBeGreaterThan(wide.pos.distanceTo(wide.look));
  });
  it('looks steeply down onto the shut case for the opening, eased to the chooser\'s view', () => {
    const t = titleShot(L, top, 16 / 9), c = caseShot(L, top, 16 / 9), d = t.look.clone().sub(t.pos).normalize();
    expect(Math.asin(-d.y) * 180 / Math.PI).toBeGreaterThan(65);
    expect(t.look.z).toBeCloseTo(L.baseZ + 0.08, 9);
    expect(shotBetween(t, c, 0).pos.toArray()).toEqual(t.pos.toArray());
    expect(shotBetween(t, c, 1).look.distanceTo(c.look)).toBeCloseTo(0, 12);
  });
  it('carries the battle\'s camera onto the table at its field of view', () => {
    // (A flat relief at 1/1000 scale, its world the same frame.)
    const relief = { scale: 1e-3, at: (x: number, y: number, h: number) => new THREE.Vector3(x * 1e-3, h, y * 1e-3) };
    const s = { relief, world: (v: THREE.Vector3) => v.clone() } as unknown as TableScene;
    const shot = onTable(s, { at: { x: 1000, y: 2000 }, az: 0, el: Math.PI / 6, dist: 1000 }, 1);
    expect(shot.fov).toBe(BATTLE_FOV);
    expect(shot.look.toArray()).toEqual([1, 0, 2]);
    expect(shot.pos.y).toBeCloseTo(0.5, 12);
    expect(shot.pos.z).toBeCloseTo(2 - Math.cos(Math.PI / 6), 12);
  });
});
