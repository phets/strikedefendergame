/**
 * The video game's tests: a group's marks in the world (src/ui/groupMarks.ts).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { KIND, markLayer, TEXELS } from '../src/render/marks/markLayer';
import { bandOf, mountGroupMarks } from '../src/ui/groupMarks';
import { MARKS } from '../src/ui/marks';
import type { EnemyGroup } from '../src/ui/threat';
import { markRecorder, numbersOf, settled, type Drawn } from './support/markRecorder';

// A video game's enemy groups drawn in the world (src/ui/groupMarks.ts): the band along a group's road, its stretches
// under forest hatched with dashed edges while the weapon picks a vehicle, and its diamond; and the marks layer's filled
// triangles and hatch they are drawn with (src/render/marks/markLayer.ts).

const CONSOLE = MARKS.console!;
/** A view straight down: 1 px a metre round (0, 0). */
const view = { project: (p: { x: number; y: number; z: number }) => ({ x: 640 + p.x, y: 360 - p.y, isVisible: true }), heightAt: () => 0, metresPerPx: () => 1 };
/** A group of 5 on a straight road east, 12 m a point, its middle points under forest. */
const group = (covered?: boolean[]): EnemyGroup => ({ id: '1 0', at: { x: 36, y: 0 }, along: { x: 1, y: 0 }, path: Array.from({ length: 7 }, (_, k) => ({ x: 12 * k, y: 0 })), count: 5, ahead: [], ...(covered ? { covered } : {}) });
const FOREST = [false, false, true, true, true, false, false];
const of = (drawn: Drawn[], space: Drawn['space'], kind: string) => drawn.filter(d => d.space === space && d.kind === kind);

describe('a group in the world', () => {
  it('lays its band whole on the ground: a fill under all of it, its edges and round ends solid', () => {
    const { layer, drawn } = markRecorder();
    settled(() => { layer.begin(); mountGroupMarks(layer, view, [group()], CONSOLE, false, false); });
    const fills = of(drawn, 'ground', 'fill'), lines = of(drawn, 'ground', 'polyline');
    expect(fills).toHaveLength(1);
    // (Six quads of two triangles, and two round ends of three.)
    expect((fills[0]!.args[0] as unknown[]).length).toBe(3 * (6 * 2 + 3 + 3));
    expect(fills[0]!.ink).toMatchObject({ rgb: CONSOLE.enemy.rgb, alpha: CONSOLE.enemy.bandFill, whole: true });
    expect(lines).toHaveLength(4);
    expect(lines.every(d => d.ink.whole && !d.ink.dash && d.ink.width === CONSOLE.enemy.bandWidth)).toBe(true);
    expect(numbersOf(drawn).every(Number.isFinite)).toBe(true);
  });

  it('hatches and dashes its stretch under forest only while the weapon picks a vehicle', () => {
    const picked = markRecorder(), area = markRecorder();
    settled(() => { picked.layer.begin(); mountGroupMarks(picked.layer, view, [group(FOREST)], CONSOLE, true, false); });
    settled(() => { area.layer.begin(); mountGroupMarks(area.layer, view, [group(FOREST)], CONSOLE, false, false); });
    const hatched = of(picked.drawn, 'ground', 'fill').filter(d => d.ink.hatch);
    expect(hatched).toHaveLength(1);
    // (Road points 2 to 4 under forest: the two quads between them.)
    expect((hatched[0]!.args[0] as unknown[]).length).toBe(3 * 2 * 2);
    expect(hatched[0]!.ink).toMatchObject({ rgb: '185,185,180', hatch: { spacing: 8, width: 2.4, slant: 35 }, whole: true });
    const dashed = of(picked.drawn, 'ground', 'polyline').filter(d => d.ink.dash);
    expect(dashed).toHaveLength(2);
    expect(dashed.every(d => (d.args[0] as unknown[]).length === 3 && d.ink.dash![0] === 8 && d.ink.dash![1] === 6)).toBe(true);
    expect(of(area.drawn, 'ground', 'fill').filter(d => d.ink.hatch)).toHaveLength(0);
    expect(of(area.drawn, 'ground', 'polyline').filter(d => d.ink.dash)).toHaveLength(0);
  });

  it('puts its diamond and count over the band, and none while a call is drawn', () => {
    const { layer, drawn } = markRecorder(), drawing = markRecorder();
    settled(() => { layer.begin(); mountGroupMarks(layer, view, [group()], CONSOLE, false, false); });
    settled(() => { drawing.layer.begin(); mountGroupMarks(drawing.layer, view, [group()], CONSOLE, false, true); });
    const [text] = of(drawn, 'screen', 'text'), [diamond] = of(drawn, 'screen', 'polygon');
    expect(text!.text).toBe('5');
    // (Its bottom corner the band's half-width and the lift over the group's middle on the screen.)
    expect((diamond!.args[0] as { x: number; y: number }[])[2]).toEqual({ x: 676, y: 360 - 14 - 14 });
    expect(drawing.drawn.filter(d => d.space === 'screen')).toHaveLength(0);
  });

  it('draws nothing in a style without groups', () => {
    const { layer, drawn } = markRecorder();
    mountGroupMarks(layer, view, [group(FOREST)], MARKS.kit!, true, false);
    expect(drawn).toHaveLength(0);
  });

  it('runs its band the road\'s width to each side, its ends round', () => {
    const { left, right, edge } = bandOf(group().path, 14);
    expect(left[3]!.x).toBeCloseTo(36, 9); expect(left[3]!.y).toBeCloseTo(-14, 9);
    expect(right[3]!.y).toBeCloseTo(14, 9);
    expect(edge).toHaveLength(2 * 7 + 6);
    expect(Math.hypot(edge[8]!.x - 72, edge[8]!.y)).toBeCloseTo(14, 9);
  });
});

describe('the layer\'s fills', () => {
  const camera = () => { const c = new THREE.PerspectiveCamera(35, 1280 / 720, 2, 40000); c.position.set(3200, 1000, -3200); c.lookAt(3200, 0, -3200); c.updateMatrixWorld(); return c; };

  it('lays a fill\'s triangles as one run, leaving out one with no area, and writes its hatch and whole', () => {
    const layer = markLayer({ x0: 0, y0: 0, size: 6400 });
    layer.begin();
    const a = { x: 3200, y: 3200 }, b = { x: 3240, y: 3200 }, c = { x: 3240, y: 3220 }, d = { x: 3200, y: 3220 };
    layer.ground.fill([a, b, c, a, b, b, a, c, d], { rgb: '185,185,180', alpha: 0.8, hatch: { spacing: 8, width: 2.4, slant: 35 }, whole: true });
    layer.end(camera(), 1280, 720);
    const data = layer.gpu.shapes.image.data as Float32Array, shape = (k: number) => data.subarray(k * TEXELS * 4, (k + 1) * TEXELS * 4);
    expect(shape(0)[0]).toBe(KIND.triangle);
    // (Ground, goes on into the next, drawn whole; the last ends the run.)
    expect(shape(0)[1]).toBe(8 + 32); expect(shape(1)[1]).toBe(32);
    expect([...shape(1).subarray(2, 8)]).toEqual([3200, 3200, 3240, 3220, 3200, 3220]);
    expect(shape(0)[16]).toBe(8); expect(shape(0)[17]).toBeCloseTo(2.4, 5); expect(shape(0)[18]).toBeCloseTo((35 * Math.PI) / 180, 5);
    expect(shape(2)[0]).toBe(0);
  });
});
