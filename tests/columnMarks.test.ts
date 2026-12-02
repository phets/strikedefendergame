import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { newBattle, step, vehiclePlace, type Balance } from '../src/rules/battle';
import { routeOf } from '../src/rules/road';
import { columnsOf } from '../src/game/columns';
import { columnAimOf, isInside, signThreatOf, watchBox } from '../src/game/aimView';
import { columnMarker } from '../src/ui/columnMarks';
import { threatSign } from '../src/ui/threatSign';
import { KIND, TEXELS, markLayer } from '../src/render/marks/markLayer';
import { CELL, emptyAtlas, fillAtlas } from '../src/render/marks/faces';

// A video game's enemy columns drawn in the world (src/ui/columnMarks.ts): the rules' forecast of where each vehicle
// will be at the impact (src/game/columns.ts), the call read as the rules would hit (src/game/aimView.ts), the marks a
// frame adds, and the "!" over a pass under fire (src/ui/threatSign.ts).

const B: Balance = { ...(balance as unknown as Balance), waves: undefined, fleet: undefined, position: { x: 0, y: 0, radius: 200, hold: 20, drain: 1 }, entries: [[3000, 0]] };
const route = routeOf([[3000, 0], [1500, 300], [0, 0]]);
const run = (s: ReturnType<typeof newBattle>, seconds: number) => { for (let k = 0; k < seconds * 50; k++) step(s, B); };
/** A battle with its first column 20 s down the road. */
function battle() { const s = newBattle([route], B, 1); run(s, B.column.firstAt + 20); return s; }
/** A view straight down on the road's first stretch: points on the ground 1 px a metre round (2400, 100). */
const view = { project: (p: { x: number; y: number; z: number }) => ({ x: 640 + (p.x - 2400), y: 360 - (p.y - 100), isVisible: true }), heightAt: () => 0, metresPerPx: () => 1, view: () => ({ w: 1280, h: 720 }) };
const inks = { enemy: '245,85,60', gun: '255,170,40', missile: '190,110,255' };
const camera = () => { const c = new THREE.PerspectiveCamera(35, 1280 / 720, 2, 40000); c.position.set(2400, 1000, -100); c.lookAt(2400, 0, -100); c.updateMatrixWorld(); return c; };

describe('the columns', () => {
  it('places each vehicle at T by the rules, head first, stopping at its road\'s end', () => {
    const s = battle(), [col] = columnsOf(s, B, 10);
    expect(col!.vehicles.length).toBe(s.vehicles.filter(v => v.along >= 0).length);
    expect(col!.vehicles[0]!.along).toBeGreaterThan(col!.vehicles[1]!.along);
    expect(col!.vehicles[0]!.thenAlong - col!.vehicles[0]!.along).toBeCloseTo(10 * B.column.speed, 0);
    const far = columnsOf(s, B, 10000)[0]!;
    expect(far.vehicles[0]!.isAtEnd).toBe(true);
    expect(far.vehicles[0]!.thenAlong).toBeCloseTo(route.length, 3);
  });
  it('gives a vehicle in smoke no forecast: it stays where it is, hidden, as the rules hide it (src/rules/catch.ts)', () => {
    const s = battle(), v = s.vehicles.find(q => q.hp > 0 && q.along >= 0)!, p = vehiclePlace(s, v);
    s.smokes = [{ x: p.x, y: p.y, radius: 40, t: s.time, until: s.time + 30 }];
    const cv = columnsOf(s, B, 10).flatMap(c => c.vehicles).find(q => q.id === v.id)!;
    expect(cv.isHidden).toBe(true);
    expect(cv.thenAlong).toBe(v.along);
    expect(cv.isAtEnd).toBe(false);
  });
});

describe('the call as the marks read it', () => {
  it('is under an outline, along a line within a hit\'s reach, or round a guided weapon\'s vehicle', () => {
    expect(isInside([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }], { x: 5, y: 5 })).toBe(true);
    expect(isInside([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }], { x: 15, y: 5 })).toBe(false);
    const laid = { start: { x: 0, y: 0 }, heading: Math.PI / 2, length: 100 };
    const line = columnAimOf({ laid, outline: null, target: null, inS: 9, pass: null, radius: 20, start: laid.start, end: laid.start });
    expect(line.inside({ x: 50, y: 15 })).toBe(true);
    expect(line.inside({ x: 50, y: 25 })).toBe(false);
    expect(line.centre.x).toBeCloseTo(50, 6);
    const guided = columnAimOf({ laid, outline: null, target: { x: 400, y: 0 }, inS: 9, pass: null, radius: 20, start: laid.start, end: laid.start });
    expect(guided.inside({ x: 410, y: 0 })).toBe(true);
    expect(guided.centre).toEqual({ x: 400, y: 0 });
  });

  it('counts the pass\'s shooters by kind, and shows nothing when it would lose nothing', () => {
    const s = battle(), laid = { start: { x: 0, y: 0 }, heading: 0, length: 0 }, gun = s.vehicles.find(v => B.types[v.type]?.aa?.kind === 'gun');
    const pass = { from: { x: 0, y: 0 }, to: { x: 0, y: 0 }, heading: 0, path: [], hot: [{ from: 0, to: 10, by: gun ? [{ id: gun.id, at: { x: 0, y: 0 } }] : [] }], loss: 30, isDown: true, impactIn: 9 };
    const t = signThreatOf({ laid, outline: null, target: null, inS: 9, pass, radius: 20, start: laid.start, end: laid.start }, s, B)!;
    expect(t.guns).toBe(1);
    expect(t.isLost).toBe(true);
    expect(signThreatOf({ laid, outline: null, target: null, inS: 9, pass: { ...pass, loss: 0 }, radius: 20, start: laid.start, end: laid.start }, s, B)).toBeNull();
    expect(watchBox({ a: { x: 100, y: 50 }, b: { x: 200, y: 150 } }, 10)).toEqual({ x0: 90, y0: 40, x1: 210, y1: 160 });
    expect(watchBox(null)).toBeNull();
  });
});

describe('the marks a frame adds', () => {
  /** The kinds of the shapes the layer holds after a frame. */
  const kindsOf = (layer: ReturnType<typeof markLayer>, n: number) => Array.from({ length: n }, (_, k) => (layer.gpu.shapes.image.data as Float32Array)[k * TEXELS * 4]);

  it('off the draw: three chevrons at the column\'s head, no strip, no ghost', () => {
    const s = battle(), layer = markLayer({ x0: 0, y0: -3200, size: 6400 }), cols = columnsOf(s, B, 10);
    layer.begin();
    columnMarker().draw(layer, view, cols, null, inks, 0);
    layer.end(camera(), 1280, 720);
    // (Each chevron a polyline of two segments.)
    expect(kindsOf(layer, 7)).toEqual([KIND.segment, KIND.segment, KIND.segment, KIND.segment, KIND.segment, KIND.segment, 0]);
  });

  it('drawing over the column: its strip, chevrons out to its ghosts, filled ones under the call, the head\'s count', () => {
    const atlas = emptyAtlas();
    fillAtlas(atlas, () => ({ alpha: new Float32Array(CELL * CELL).fill(1), advance: 16 }));
    const s = battle(), layer = markLayer({ x0: 0, y0: -3200, size: 6400 }, atlas), cols = columnsOf(s, B, 10), head = cols[0]!.at(cols[0]!.vehicles[0]!.thenAlong);
    const aim = { inside: (p: { x: number; y: number }) => Math.hypot(p.x - head.x, p.y - head.y) < 30, centre: head, length: 200, inS: 10 }, marker = columnMarker();
    layer.begin(); marker.draw(layer, view, cols, aim, inks, 0); layer.end(camera(), 1280, 720);
    layer.begin(); marker.draw(layer, view, cols, aim, inks, 500); layer.end(camera(), 1280, 720);
    const kinds = kindsOf(layer, 200);
    // (No silhouettes in this atlas: each ghost a disc in its place; the head's count a diamond with its digit.)
    expect(kinds.filter(k => k === KIND.disc).length).toBeGreaterThan(0);
    expect(kinds).toContain(KIND.glyph);
    expect(kinds.filter(k => k === KIND.segment).length).toBeGreaterThan(10);
    expect(marker.inS()).toBe(10);
  });

  it('the "!" over a pass under fire: a dark disc, a rim split by the shares, the sign; gone when the loss is', () => {
    const atlas = emptyAtlas();
    fillAtlas(atlas, () => ({ alpha: new Float32Array(CELL * CELL).fill(1), advance: 16 }));
    const layer = markLayer({ x0: 0, y0: -3200, size: 6400 }, atlas), sign = threatSign();
    layer.begin(); sign.draw(layer, view, { centre: { x: 2400, y: 100 }, guns: 1, missiles: 1, isLost: false }, inks, 0); layer.end(camera(), 1280, 720);
    expect(kindsOf(layer, 5)).toEqual([KIND.disc, KIND.arc, KIND.arc, KIND.glyph, 0]);
    // (It shrinks away over 150 ms, then is gone.)
    layer.begin(); sign.draw(layer, view, null, inks, 1000); layer.end(camera(), 1280, 720);
    expect(kindsOf(layer, 1)).toEqual([KIND.disc]);
    layer.begin(); sign.draw(layer, view, null, inks, 1200); layer.end(camera(), 1280, 720);
    expect(kindsOf(layer, 1)).toEqual([0]);
  });
});
