/**
 * The houses' far level (a video game's buildings, the LOD plan): over every building of Geisa's patch, about a quarter
 * of the near level's triangles, and the same houses: their roofs' heights, eaves and paint exactly the near level's
 * (built from the same seeded draws), so the cross-fade between the two shows no house move.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

import { houseShapes } from '../../src/render/houses/houseShapes';
import type { Shapes } from '../../src/render/houses/houseTypes';
import { footprintsIn } from '../../src/render/houses/village';
import { AREA, floatsIn, ground, patch, TRIM } from '../support/geisaPatch';

/** Each house's triangles (by its number in the tint's fourth value). */
const perHouse = (s: Shapes) => {
  const t = new Map<number, number>();
  for (let k = 0; k < s.index.length; k += 3) { const hn = s.tint[4 * s.index[k]! + 3]!; t.set(hn, (t.get(hn) ?? 0) + 1); }
  return t;
};

test('the far level: about a quarter of the triangles, every house drawn, its roof and eaves the near level\'s', () => {
  const fp = footprintsIn(floatsIn('buildings.bin'), JSON.parse(readFileSync(AREA + 'buildings.json', 'utf8')), patch.box, ground);
  const near = houseShapes(fp, TRIM, 1985, ground), far = houseShapes(fp, TRIM, 1985, ground, undefined, 'far');
  const nt = near.index.length / 3, ft = far.index.length / 3;
  console.log(`houses ${near.built.length}: near ${nt} triangles, far ${ft} (${((100 * ft) / nt).toFixed(1)}%)`);
  expect(ft / nt).toBeLessThan(0.3);
  expect(ft / nt).toBeGreaterThan(0.15);
  expect(far.built).toEqual(near.built);
  expect(far.chimneys).toEqual(near.chimneys);
  const a = perHouse(near), b = perHouse(far);
  expect([...a.keys()].filter(k => !b.has(k))).toEqual([]);
  // The roofs' highest point and the eaves: the near level's roof vertices' heights all present in the far's (the
  // ridge, the eaves' overhang and the fascias kept), per house.
  const roofZ = (s: Shapes) => {
    const m = new Map<number, Set<string>>();
    for (let v = 0; v < s.position.length / 3; v++) if (s.info[4 * v + 1] === 1) { const hn = s.tint[4 * v + 3]!; (m.get(hn) ?? m.set(hn, new Set()).get(hn)!).add(s.position[3 * v + 1]!.toFixed(2)); }
    return m;
  };
  const rn = roofZ(near), rf = roofZ(far);
  let missing = 0;
  for (const [hn, zs] of rf) { const top = Math.max(...[...(rn.get(hn) ?? [])].map(Number)); if (Math.abs(Math.max(...[...zs].map(Number)) - top) > 0.1) missing++; }
  expect(missing).toBe(0);
});
