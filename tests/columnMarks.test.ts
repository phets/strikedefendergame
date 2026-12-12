/**
 * The video game's tests: the columns on the road and the call as the marks read it (src/rules/state.ts, step.ts, src/ui/marks.ts).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { newBattle } from '../src/rules/state';
import type { Balance } from '../src/rules/spec';
import { routeOf } from '../src/rules/road';
import { columnsOf } from '../src/game/columns';
import { columnAimOf, isInside, signThreatOf, watchBox } from '../src/game/aimView';
import { BULLSEYE_RINGS, createColumnMarker } from '../src/ui/columnMarks';
import { createThreatSign, deepInk } from '../src/ui/threatSign';
import { KIND, TEXELS, markLayer } from '../src/render/marks/markLayer';
import { isOnGround } from '../src/render/marks/markLayout';
import { CELL, emptyAtlas, fillAtlas } from '../src/render/marks/faces';
import { runFor } from './support/battle';
import { markRecorder } from './support/markRecorder';
import { MAP_MPP } from '../src/render/marks/projector';

// A video game's enemy columns drawn in the world (src/ui/columnMarks.ts): the rules' forecast of where each vehicle
// will be at the impact (src/game/columns.ts), the call read as the rules would hit (src/game/aimView.ts), the marks a
// frame adds, and the "!" over a pass under fire (src/ui/threatSign.ts).

const B: Balance = { ...(balance as unknown as Balance), waves: undefined, fleet: undefined, position: { x: 0, y: 0, radius: 200, hold: 20, drain: 1 }, entries: [[3000, 0]] };
const route = routeOf([[3000, 0], [1500, 300], [0, 0]]);
/** A battle with its first column 20 s down the road. */
function battle() { const s = newBattle([route], B, 1); runFor(s, B, B.column.firstAt + 20); return s; }
/** A view straight down on the road's first stretch: points on the ground 1 px a metre round (2400, 100). */
const view = { project: (p: { x: number; y: number; z: number }) => ({ x: 640 + (p.x - 2400), y: 360 - (p.y - 100), isVisible: true }), heightAt: () => 0, metresPerPx: () => 1, view: () => ({ w: 1280, h: 720 }) };
const inks = { enemy: '245,85,60', gun: '255,170,40', missile: '190,110,255', side: '124,236,62', front: '170,174,180' };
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
    createColumnMarker().draw(layer, view, cols, null, inks, 0);
    layer.end(camera(), 1280, 720);
    // (Each chevron a polyline of two segments.)
    expect(kindsOf(layer, 7)).toEqual([KIND.segment, KIND.segment, KIND.segment, KIND.segment, KIND.segment, KIND.segment, 0]);
  });

  it('drawing over the column: its strip, chevrons out to its ghosts, filled ones under the call, no count on its head', () => {
    const atlas = emptyAtlas();
    fillAtlas(atlas, () => ({ alpha: new Float32Array(CELL * CELL).fill(1), advance: 16 }));
    const s = battle(), layer = markLayer({ x0: 0, y0: -3200, size: 6400 }, atlas), cols = columnsOf(s, B, 10), head = cols[0]!.at(cols[0]!.vehicles[0]!.thenAlong);
    const aim = { inside: (p: { x: number; y: number }) => Math.hypot(p.x - head.x, p.y - head.y) < 30, centre: head, length: 200, inS: 10 }, marker = createColumnMarker();
    layer.begin(); marker.draw(layer, view, cols, aim, inks, 0); layer.end(camera(), 1280, 720);
    layer.begin(); marker.draw(layer, view, cols, aim, inks, 500); layer.end(camera(), 1280, 720);
    const kinds = kindsOf(layer, 200);
    // (Each ghost a bullseye of discs on the ground; no count of the column over the head's: no diamond, no digit.)
    expect(kinds.filter(k => k === KIND.disc).length).toBeGreaterThan(0);
    expect(kinds).not.toContain(KIND.glyph);
    expect(kinds.filter(k => k === KIND.segment).length).toBeGreaterThan(10);
    expect(marker.inS()).toBe(10);
  });

  it('each ghost a flat bullseye on the ground, as wide as a ghost, its border and centre in its threat\'s colour', () => {
    const s = battle(), layer = markLayer({ x0: 0, y0: -3200, size: 6400 }), cols = columnsOf(s, B, 10), head = cols[0]!.at(cols[0]!.vehicles[0]!.thenAlong);
    const aim = { inside: (p: { x: number; y: number }) => Math.hypot(p.x - head.x, p.y - head.y) < 30, centre: head, length: 200, inS: 10 }, marker = createColumnMarker();
    const discs: { at: { x: number; y: number }; r: number; rgb: string; whole?: boolean }[] = [], disc = layer.ground.disc;
    layer.ground.disc = (at, r, ink) => { discs.push({ at, r, rgb: ink.rgb, whole: ink.whole }); disc(at, r, ink); };
    // (Out, then come under the call, then its pop over: the frame at 1000 ms has each at its own size.)
    for (const now of [0, 500, 1000]) { discs.length = 0; layer.begin(); marker.draw(layer, view, cols, aim, inks, now); layer.end(camera(), 1280, 720); }
    expect(discs.length % BULLSEYE_RINGS.length).toBe(0);
    expect(discs.length).toBeGreaterThan(0);
    // (Whole: over trees and roofs, as the standing silhouettes were.)
    expect(discs.every(d => d.whole)).toBe(true);
    const borders = new Set<string>();
    for (let k = 0; k < discs.length; k += BULLSEYE_RINGS.length) {
      const one = discs.slice(k, k + BULLSEYE_RINGS.length);
      // (One place, outside in, the outermost as wide as a ghost: 40 px at 1080 high, 26.7 at this view's 720, 1 m a px.)
      expect(new Set(one.map(d => `${d.at.x},${d.at.y}`)).size).toBe(1);
      // (Held to the map: its px at play distance, MAP_MPP a px, whatever the view's metres a px.)
      expect(one[0]!.r).toBeCloseTo(((40 * 720) / 1080 / 2) * MAP_MPP, 6);
      for (let j = 1; j < one.length; j++) expect(one[j]!.r).toBeLessThan(one[j - 1]!.r);
      // (Border, white, dark, white, centre, white dot: the border and the centre in one colour, the threat's.)
      const [border, w1, dark, w2, centre, dot] = one.map(d => d.rgb);
      expect(centre).toBe(border);
      expect(w1).toBe(w2);
      expect(dot).toBe(w1);
      expect(dark).not.toBe(w1);
      expect(border).not.toBe(w1);
      borders.add(border!);
    }
    // (Armour's red, an AAA gun's amber, a SAM's violet: nothing else.)
    for (const b of borders) expect(['225,35,20', inks.gun, inks.missile]).toContain(b);
  });

  it('past the layer\'s ground (an entry far from the patch) each ring the ground\'s circle filled on the screen', () => {
    expect(isOnGround({ x0: 0, y0: 0, size: 100 }, { x: 50, y: 50 }, 10)).toBe(true);
    expect(isOnGround({ x0: 0, y0: 0, size: 100 }, { x: 95, y: 50 }, 10)).toBe(false);
    expect(isOnGround({ x0: 0, y0: 0, size: 100 }, { x: -1, y: 50 })).toBe(false);
    const s = battle(), cols = columnsOf(s, B, 10), head = cols[0]!.at(cols[0]!.vehicles[0]!.thenAlong);
    const aim = { inside: (p: { x: number; y: number }) => Math.hypot(p.x - head.x, p.y - head.y) < 30, centre: head, length: 200, inS: 10 }, marker = createColumnMarker();
    // (A ground box far from the road: none of the column on it.)
    const layer = markLayer({ x0: -9000, y0: -9000, size: 1000 });
    let discs = 0, polygons = 0;
    const disc = layer.ground.disc, polygon = layer.screen.polygon;
    layer.ground.disc = (at, r, ink) => { discs++; disc(at, r, ink); };
    layer.screen.polygon = (pts, ink, anchor) => { polygons++; expect(pts).toHaveLength(12); polygon(pts, ink, anchor); };
    for (const now of [0, 500, 1000]) { discs = polygons = 0; layer.begin(); marker.draw(layer, view, cols, aim, inks, now); layer.end(camera(), 1280, 720); }
    expect(discs).toBe(0);
    expect(polygons).toBeGreaterThan(0);
    expect(polygons % BULLSEYE_RINGS.length).toBe(0);
  });

  it('the "!" over a pass under fire: written on the ground in felt tip, its dot in the other threat’s ink; gone when the loss is', () => {
    const r = markRecorder(), sign = createThreatSign();
    sign.draw(r.layer, view, { centre: { x: 2400, y: 100 }, guns: 1, missiles: 1, isLost: false }, inks, 0);
    // (Nothing on the screen: the "!"'s stroke in the guns' amber, its dot in the missiles' violet.)
    expect(r.drawn.filter(d => d.space === 'screen')).toEqual([]);
    expect(r.drawn.map(d => `${d.kind} ${d.ink.rgb}`)).toEqual([`segment ${deepInk(inks.gun)}`, `segment ${deepInk(inks.missile)}`]);
    expect(r.drawn.every(d => d.ink.thrown)).toBe(true);
    // (It shrinks away over 150 ms, then is gone.)
    r.layer.begin(); sign.draw(r.layer, view, null, inks, 1000);
    expect(r.drawn.length).toBeGreaterThan(0);
    r.layer.begin(); sign.draw(r.layer, view, null, inks, 1200);
    expect(r.drawn).toEqual([]);
  });
});
