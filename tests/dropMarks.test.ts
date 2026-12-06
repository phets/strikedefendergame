/**
 * The video game's tests: a building's outline and the drop as marked (src/ui/dropMarks.ts).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { FIELD, KIND, TEXELS, boxOf, fillField, markLayer } from '../src/render/marks/markLayer';
import { mountDropMarks, heldMarks, zoomOf, type DropHouse } from '../src/ui/dropMarks';

// A video game's C-130 drop drawn in the world (src/ui/dropMarks.ts): each team's house lit on its own faces, a ghost
// canopy over it that leans clear of its neighbours, the aims; and a building outline's smallest box for the roof's mark.

/** A view straight down: 1 px a metre round (0, 0), on 1280 × 720. */
const view = { project: (p: { x: number; y: number; z: number }) => ({ x: 640 + p.x, y: 360 - p.y, isVisible: true }), heightAt: () => 0, metresPerPx: () => 1 };
const camera = () => { const c = new THREE.PerspectiveCamera(35, 1280 / 720, 2, 40000); c.position.set(0, 1000, 0); c.lookAt(0, 0, 0); c.updateMatrixWorld(); return c; };
/** A house 10 × 6 m round (x, y), its roof 8 m up. */
const house = (x: number, y: number): DropHouse => ({ ring: [x - 5, y - 3, x + 5, y - 3, x + 5, y + 3, x - 5, y + 3], centre: { x, y }, roof: 8, high: 8 });
/** The shapes the layer holds: kind and its first point, each. */
const shapesOf = (layer: ReturnType<typeof markLayer>) => { const d = layer.gpu.shapes.image.data as Float32Array, out: { kind: number; x: number; y: number }[] = []; for (let k = 0; k < d.length; k += TEXELS * 4) if (d[k] || d[k + 2] || d[k + 3]) out.push({ kind: d[k]!, x: d[k + 2]!, y: d[k + 3]! }); return out; };

describe('a building outline\'s smallest box', () => {
  it('finds a turned rectangle\'s middle, half sizes and turn', () => {
    const c = Math.cos(0.5), s = Math.sin(0.5), corner = (u: number, v: number) => [100 + u * c - v * s, 50 + u * s + v * c];
    const [x, y, hx, hy, cos, sin] = boxOf([...corner(-6, -2), ...corner(6, -2), ...corner(6, 2), ...corner(-6, 2)]);
    expect(x).toBeCloseTo(100, 6); expect(y).toBeCloseTo(50, 6);
    expect(Math.max(hx!, hy!)).toBeCloseTo(6, 6); expect(Math.min(hx!, hy!)).toBeCloseTo(2, 6);
    // (Its long side runs the rectangle's way: along the box's own x where that is its longer half, else its y.)
    const longX = hx! > hy! ? { x: cos!, y: sin! } : { x: -sin!, y: cos! };
    expect(Math.abs(longX.x * c + longX.y * s)).toBeCloseTo(1, 6);
  });
});

describe('the drop\'s marks', () => {
  it('scales by the mock\'s zoom: 1 close up, 0.35 far off', () => {
    expect(zoomOf(0.3)).toBe(1);
    expect(zoomOf(10)).toBe(0.35);
  });

  it('lights each team\'s house on its own faces and hangs a canopy over it; rims the free roofs within reach', () => {
    const layer = markLayer({ x0: -3200, y0: -3200, size: 6400 });
    layer.begin();
    mountDropMarks(layer, view, { aims: [{ x: 0, y: -60 }], houses: [house(0, 0)], isValid: true, reachable: [house(100, 0)] });
    layer.end(camera(), 1280, 720);
    const kinds = shapesOf(layer).map(s => s.kind);
    // (One rim on the free roof, then the house's tint and its edge; two domes, the fill and the edge.)
    expect(kinds.filter(k => k === KIND.roof).length).toBe(3);
    expect(kinds.filter(k => k === KIND.dome).length).toBe(2);
    expect(kinds).toContain(KIND.triangle);
  });

  it('leans a canopy clear of its neighbour\'s rather than stacking them', () => {
    const layer = markLayer({ x0: -3200, y0: -3200, size: 6400 });
    layer.begin();
    // (Two houses side by side, 12 m apart: their canopies, 30 px wide at the least, would overlap where they stand.)
    mountDropMarks(layer, view, { aims: [{ x: 0, y: -60 }, { x: 12, y: -60 }], houses: [house(0, 0), house(12, 0)], isValid: true, reachable: [] });
    layer.end(camera(), 1280, 720);
    const domes = shapesOf(layer).filter(s => s.kind === KIND.dome);
    // (Each dome twice: its fill and its edge, at the same place; the two canopies far enough apart across the screen.)
    const xs = [...new Set(domes.map(d => Math.round(d.x)))];
    expect(xs.length).toBe(2);
    expect(Math.abs(xs[1]! - xs[0]!)).toBeGreaterThan(30);
  });

  it('marks a team that finds no house with a hollow ring, its line refused', () => {
    const layer = markLayer({ x0: -3200, y0: -3200, size: 6400 });
    layer.begin();
    mountDropMarks(layer, view, { aims: [{ x: 0, y: -60 }], houses: [null], isValid: false, reachable: [] });
    layer.end(camera(), 1280, 720);
    const kinds = shapesOf(layer).map(s => s.kind);
    expect(kinds[0]).toBe(KIND.arc);
    expect(kinds).not.toContain(KIND.roof);
  });

  it('marks a house we hold with a plain rim, a flag and its hit-point blocks, lit for what is left', () => {
    const layer = markLayer({ x0: -3200, y0: -3200, size: 6400 });
    layer.begin();
    heldMarks(layer, view, [{ house: house(0, 0), health: 0.5 }]);
    layer.end(camera(), 1280, 720);
    const d = layer.gpu.shapes.image.data as Float32Array, row = TEXELS * 4, kinds = shapesOf(layer).map(sh => sh.kind);
    // (A rim, a pole, the flag, three blocks: two lit, the third dark.)
    expect(kinds).toEqual([KIND.roof, KIND.segment, KIND.rect, KIND.rect, KIND.rect, KIND.rect]);
    const lit = (k: number) => d[k * row + 12]! > 0.4;
    expect([lit(3), lit(4), lit(5)]).toEqual([true, true, false]);
  });

  it('fills the ground field warm within reach of a free roof, cold past it, eased between', () => {
    const data = new Uint8Array(FIELD * FIELD), box = { x0: 0, y0: 0, size: FIELD * 10 };
    fillField(data, box, [{ x: 1280, y: 1280 }], 85, 20);
    const at = (x: number, y: number) => data[Math.floor(y / 10) * FIELD + Math.floor(x / 10)]!;
    expect(at(1285, 1285)).toBe(255);
    expect(at(1280 + 80, 1280)).toBe(255);
    expect(at(1280 + 95, 1280)).toBeGreaterThan(0);
    expect(at(1280 + 95, 1280)).toBeLessThan(255);
    expect(at(1280 + 120, 1280)).toBe(0);
  });
});
