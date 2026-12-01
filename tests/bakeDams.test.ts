// The dams laid into a patch's ground (a video game's terrain bake; tools/bake/dams.ts, the owner's Ecker dam of
// 2026-12-01): the reservoir filled out to the wall and under it, never past it; the footprint at the crest.
import { describe, expect, it } from 'vitest';
import { insideRing, layDam, type Dam, type PatchGround } from '../tools/bake/dams';

/** A 200 m square: a reservoir at 100 m south of y = 100 (its water mapped only south of y = 60, a meadow at the level
 * between it and the wall), the wall's footprint across 100 <= y <= 110, the valley 50 m lower north of it. */
function valley(): { p: PatchGround; dam: Dam } {
  const hn = 51, hstep = 4, wn = 101, wstep = 2, heights = new Float32Array(hn * hn), ids = new Uint8Array(wn * wn);
  for (let j = 0; j < hn; j++) for (let i = 0; i < hn; i++) heights[j * hn + i] = j * hstep <= 104 ? 100.4 : 50;
  for (let j = 0; j < wn; j++) for (let i = 0; i < wn; i++) if (j * wstep < 60) ids[j * wn + i] = 7;
  const dam: Dam = { id: 1, ring: [[-10, 100], [210, 100], [210, 110], [-10, 110]], crest: 106 };
  return { p: { x0: 0, y0: 0, heights, hn, hstep, ids, wn, wstep, water: 7, crest: 3 }, dam };
}

describe('the dams laid into a patch', () => {
  it('fills the reservoir out to the wall and a little under it, at its level, and no further', () => {
    const { p, dam } = valley(), level = layDam(p, dam)!;
    expect(level).toBeCloseTo(100.4, 1);
    const id = (x: number, y: number) => p.ids[Math.round(y / p.wstep) * p.wn + Math.round(x / p.wstep)];
    expect(id(100, 80)).toBe(7); // the meadow at the level, now water
    expect(id(100, 102)).toBe(7); // the water's edge under the wall
    expect(id(100, 108)).toBe(3); // the rest of the footprint: the crest
    expect(id(100, 150)).not.toBe(7); // the valley below the wall stays dry
  });
  it('raises the footprint to the crest and leaves the valley below it', () => {
    const { p, dam } = valley();
    layDam(p, dam);
    const h = (x: number, y: number) => p.heights[Math.round(y / p.hstep) * p.hn + Math.round(x / p.hstep)]!;
    expect(h(100, 108)).toBe(106);
    expect(h(100, 100)).toBe(106); // the water's strip under the wall too: the crest's walkway runs along it
    expect(h(100, 80)).toBeCloseTo(100.4, 1);
    expect(h(100, 160)).toBe(50);
  });
  it('finds no level with no water near the dam', () => {
    const { p, dam } = valley();
    p.ids.fill(0);
    expect(layDam(p, dam)).toBeNull();
    expect(insideRing(100, 105, dam.ring)).toBe(true);
    expect(insideRing(100, 95, dam.ring)).toBe(false);
  });
});

describe("a dam's model under the patch", () => {
  it('takes the lowest point over each cell, marks the holding wall, and skips faces seen edge-on', async () => {
    const { underModel } = await import('../tools/bake/damModels');
    // A flat slab 10 m below a 4 m cell grid's middle (two triangles, the holding wall's), and a vertical face.
    const tris = new Float32Array([0, 0, 10, 8, 0, 10, 8, 8, 10, 0, 0, 10, 8, 8, 10, 0, 8, 10, 0, 0, 0, 8, 0, 0, 8, 0, 20]);
    const m = underModel({ tris, holds: new Uint8Array([1, 1, 0]) }, 0, 0, 5, 2);
    expect(m.under[2 * 5 + 2]).toBe(10);
    expect(m.holds[2 * 5 + 2]).toBe(1);
    expect(m.under[0]).toBe(10); // the slab's corner (the vertical face covers no cell)
    const outside = underModel({ tris, holds: new Uint8Array([1, 1, 0]) }, 20, 20, 5, 2);
    expect(outside.under.every(v => v === Infinity)).toBe(true);
  });
});
