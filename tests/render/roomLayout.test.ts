/**
 * The operations room's layout as data (src/ui/room/opsLayout.json, `?room=ops`; the owner, 2026-12-18: layouts
 * iterated live, the bake only on approval): the props' spots and the gallery's camera follow the file, a thing moved
 * in it moves in the room and nothing else does, and tools/roomLayout.mjs edits it (moving by a step, setting a value)
 * and writes it back as it reads.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { propSpots } from '../../src/ui/room/opsRoom';
import { TABLE_TOP } from '../../src/ui/room/roomModules';
import { opsLayout, type OpsLayout } from '../../src/ui/room/opsLayout';
// @ts-expect-error (a plain node script, no types)
import { formatLayout, setLayout } from '../../tools/roomLayout.mjs';

const MAP = { x: 0, z: -0.4, hx: 1.39, hz: 1.04, y: 1.97, floor: 1.07 } as const;
/** The layout with `path` moved by `by` (a copy). */
const moved = (path: string, by: number): OpsLayout => { const l = structuredClone(opsLayout()); setLayout(l, path, `+${by}`); return l; };

describe('the ops room\'s layout as data', () => {
  it('places every cabinet at its own place along the east wall, from the map\'s middle', () => {
    const lay = opsLayout(), cabinets = propSpots(MAP, lay).filter(s => s.prop === 'cabinet');
    expect(cabinets).toHaveLength(lay.cabinets.length);
    cabinets.forEach((c, k) => expect(c.at.z).toBeCloseTo(MAP.z + lay.cabinets[k]!.along));
  });
  it('moves the one cabinet moved in the file, 0.5 m, and nothing else', () => {
    const before = propSpots(MAP), after = propSpots(MAP, moved('cabinets.0.along', 0.5));
    const changed = before.map((s, k) => s.at.distanceTo(after[k]!.at)).map((d, k) => [before[k]!.prop, d] as const).filter(([, d]) => d > 1e-9);
    expect(changed.map(([p]) => p)).toEqual(['cabinet', 'clipboards']);
    for (const [, d] of changed) expect(d).toBeCloseTo(0.5);
  });
  it('carries the wall\'s things with the wall', () => {
    const before = propSpots(MAP), after = propSpots(MAP, moved('walls.east', 0.3));
    const onEast = new Set(['roller_screen', 'roller_screen_fabric', 'roller_screen_bar', 'cabinet', 'clipboards']);
    before.forEach((s, k) => expect(after[k]!.at.x - s.at.x).toBeCloseTo(onEast.has(s.prop) ? 0.3 : 0));
  });
  it('turns the bin with the desk, and lays the phone and the papers on the map table\'s phone panel, carried with its top', () => {
    const lay = structuredClone(opsLayout());
    lay.desk.yaw = 90;
    const spots = propSpots(MAP, lay), desk = spots.find(s => s.prop === 'desk')!, bin = spots.find(s => s.prop === 'bin')!;
    // (Turned a quarter: the bin's dx east becomes north, its dz south becomes east.)
    expect(bin.at.x - desk.at.x).toBeCloseTo(lay.bin.dz);
    expect(bin.at.z - desk.at.z).toBeCloseTo(-lay.bin.dx);
    // (The York table, 2026-12-18: the phone and the papers on its panel past the map's near (south) end, kept meshes the
    // table's top carries: roomModules.ts TABLE_TOP.)
    for (const prop of ['desk_phone', 'papers']) {
      const s = spots.find(q => q.prop === prop)!;
      expect(s.keep?.startsWith(TABLE_TOP.carried)).toBe(true);
      expect(s.at.y).toBeCloseTo(MAP.y - TABLE_TOP.drop, 1);
    }
  });
  it('edits the file by a step or to a value, and writes it back as it reads', () => {
    const text = readFileSync('src/ui/room/opsLayout.json', 'utf8');
    expect(`${formatLayout(JSON.parse(text))}\n`).toBe(text);
    const l = JSON.parse(text);
    expect(setLayout(l, 'troughs.2.x', '-0.25').now).toBeCloseTo(opsLayout().troughs[2]!.x - 0.25);
    expect(setLayout(l, 'desk.x', '=-0.4').now).toBe(-0.4);
    expect(() => setLayout(l, 'cabinets.9.along', '1')).toThrow();
  });
});
