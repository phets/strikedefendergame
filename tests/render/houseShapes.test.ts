// The houses' shapes (src/render/houses/houseShapes.ts).
import { expect, test } from 'vitest';

import { houseShapes, orientedBox, ringArea, type Trim } from '../../src/render/houses/houseShapes';

const strip = (name: string, tintable = false) => ({ name, u0: 0, u1: 1, v0: 0, v1: 0.1, heightMetres: 3, tileWidthMetres: 30, tintable });
const TRIM: Trim = {
  strips: ['wall_plaster', 'wall_halftimber', 'wall_roughcast_grey', 'roof_clay', 'roof_slate', 'plinth', 'eaves', 'roof_ridge', 'roof_felt', 'wall_barn_boards', 'wall_concrete_block', 'roof_corrugated', 'wall_planks_rough', 'wall_corrugated'].map(n => strip(n)),
  openings: ['window_shutters', 'window_wide', 'window_small', 'door_front', 'door_barn', 'door_shed', 'door_garage_metal', 'window_stable', 'vent_barn'].map(name => ({ name, u0: 0, u1: 0.1, v0: 0.5, v1: 0.6, widthMetres: 1.2, heightMetres: 1.3 })),
  tints: { wall_plaster: { baseMean: [226, 220, 206], palette: [[228, 186, 172]], weights: [1] } },
};

/** A w × d rectangle turned by `turn` round (x, y). */
const rect = (x: number, y: number, w: number, d: number, turn: number) => {
  const c = Math.cos(turn), s = Math.sin(turn);
  return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].flatMap(([a, b]) => [x + a! * c - b! * s, y + a! * s + b! * c]);
};

test("an outline's oriented box: its long side, its size, how much it fills", () => {
  const b = orientedBox(rect(100, 50, 14, 9, 0.6));
  expect(b.length).toBeCloseTo(14, 6);
  expect(b.width).toBeCloseTo(9, 6);
  expect(Math.abs(b.ux * Math.cos(0.6) + b.uy * Math.sin(0.6))).toBeCloseTo(1, 6);
  expect(b.cx).toBeCloseTo(100, 6);
  expect(b.fill).toBeCloseTo(1, 6);
  expect(ringArea(rect(0, 0, 14, 9, 0.6)).area).toBeCloseTo(126, 6);
});

test('a house of 14 × 9 m, 9 m tall on the map: walls facing out, a gable roof facing up over two storeys, a chimney', () => {
  const s = houseShapes([{ ring: rect(0, 0, 14, 9, 0.3), base: 300, top: 309 }], TRIM);
  expect(s.counts).toEqual({ house: 1 });
  expect(s.index.length % 3).toBe(0);
  let top = -Infinity;
  for (let k = 0; k < s.position.length / 3; k++) {
    const x = s.position[3 * k]!, y = s.position[3 * k + 1]!, z = -s.position[3 * k + 2]!, nx = s.normal[3 * k]!, ny = s.normal[3 * k + 1]!, nz = -s.normal[3 * k + 2]!;
    top = Math.max(top, y);
    if (s.info[4 * k + 1] === 1) expect(ny).toBeGreaterThan(0.1);
    // A wall's normal points away from the house's middle; a face turned in is the openings' relief (a surround's
    // reveal, beside its window), standing out of the walls by no more than 0.2 m (the box: 14 × 9 m turned 0.3; z
    // here is the area's y).
    else if (Math.abs(ny) < 1e-6 && nx * x + nz * z <= 0) {
      const a = x * Math.cos(0.3) + z * Math.sin(0.3), b = -x * Math.sin(0.3) + z * Math.cos(0.3), outside = Math.max(Math.abs(a) - 7, Math.abs(b) - 4.5);
      expect(outside).toBeGreaterThan(-0.01);
      expect(outside).toBeLessThan(0.2);
    }
  }
  // Two storeys (eaves about 306.4 over the plinth), the ridge 4.5 m × tan(pitch, 39–51°) over them, its cap above.
  expect(top).toBeGreaterThan(309.6);
  expect(top).toBeLessThan(312.5);
  // 126 m²: one chimney (x, y, z, turn, kind, house).
  expect(s.chimneys.length).toBe(6);
  expect(s.chimneys[5]).toBe(0);
});

test('a building by its area: a shed, a garage, a barn; an L-shaped outline built as two wings', () => {
  const L = [0, 0, 20, 0, 20, 8, 8, 8, 8, 20, 0, 20];
  const s = houseShapes([
    { ring: rect(0, 0, 4, 3, 0), base: 0, top: 3 },
    { ring: rect(50, 0, 7, 5, 0), base: 0, top: 3 },
    { ring: rect(100, 0, 40, 15, 0), base: 0, top: 12 },
    { ring: L, base: 0, top: 6 },
  ], TRIM);
  expect(s.counts).toEqual({ shed: 1, garage: 1, barn: 1, house_wings: 1 });
  // A star-shaped outline no few rectangles cover keeps its outline under a flat roof.
  const star = [...Array(10).keys()].flatMap(k => { const a = (k / 10) * Math.PI * 2, r = k % 2 ? 6 : 15; return [r * Math.cos(a), r * Math.sin(a)]; });
  expect(houseShapes([{ ring: star, base: 0, top: 6 }], TRIM).counts).toEqual({ house_outline: 1 });
});

test('a house on a steep slope stands on a concrete-block terrace below its basement storey, not on a tall blank wall (the Ecker dam, 2026-12-01)', () => {
  const trim: Trim = { ...TRIM, strips: [...TRIM.strips.filter(t => t.name !== 'wall_concrete_block'), { ...strip('wall_concrete_block'), u0: 0.5 }] };
  // 14 × 9 m, its ground falling 11 m across its long side; and the same house on flat ground.
  const slope = (x: number) => 300 + 0.8 * x, ring = rect(0, 0, 14, 9, 0);
  const steep = houseShapes([{ ring, base: 294, top: 303, ground: { min: slope(-7), max: slope(7) } }], trim, 1985, x => slope(x));
  const flat = houseShapes([{ ring, base: 300, top: 309, ground: { min: 300, max: 300 } }], trim, 1985, () => 300);
  // Block standing more than a plinth's band (0.8 m) over the ground beside it: the terrace (the flat house is plaster).
  const terrace = (s: ReturnType<typeof houseShapes>, ground: (x: number) => number) => { let n = 0, top = -Infinity; for (let k = 0; k < s.position.length / 3; k++) { const x = s.position[3 * k]!, y = s.position[3 * k + 1]!; if (s.rect[4 * k] === 0.5 && y > ground(x) + 1) { n++; top = Math.max(top, y); } } return { n, top }; };
  const st = terrace(steep, slope);
  expect(st.n).toBeGreaterThan(0);
  // (Its top a storey under the ground floor: the highest ground and the plinth's 0.6 m, less 3 m.)
  expect(st.top).toBeLessThanOrEqual(slope(7) + 0.6 - 3 + 1e-3);
  expect(terrace(flat, () => 300).n).toBe(0);
});

test("every vertex knows its house, so the village can hide one house (its collapse stands in its place)", () => {
  const s = houseShapes([{ ring: rect(0, 0, 14, 9, 0), base: 300, top: 309 }, { ring: rect(40, 0, 12, 10, 0.4), base: 300, top: 306 }], TRIM);
  // (The house in the tint's fourth number: the mesh's vertex buffers are all used.)
  expect(s.tint.length).toBe((s.position.length / 3) * 4);
  const house = (k: number) => s.tint[4 * k + 3]!, n = s.position.length / 3;
  expect([...new Set(Array.from({ length: n }, (_, k) => house(k)))].sort()).toEqual([0, 1]);
  // (Each house's vertices are its own: the second's lie round x = 40, the first's round 0.)
  for (let k = 0; k < n; k++) expect(Math.abs(s.position[3 * k]! - (house(k) === 1 ? 40 : 0))).toBeLessThan(12);
});
