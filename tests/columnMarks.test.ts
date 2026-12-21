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
import { createColumnMarker } from '../src/ui/columnMarks';
import { createThreatSign, deepInk } from '../src/ui/threatSign';
import { KIND, TEXELS, markLayer } from '../src/render/marks/markLayer';
import { isOnGround } from '../src/render/marks/markLayout';
import { runFor, measure } from './support/battle';
import { markRecorder } from './support/markRecorder';
import { AIM_BLACK_INK, MAP_MPP } from '../src/render/marks/projector';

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
    const s = battle(), [col] = columnsOf(s, B, 10, measure(s, B));
    expect(col!.vehicles.length).toBe(s.vehicles.filter(v => v.along >= 0).length);
    expect(col!.vehicles[0]!.along).toBeGreaterThan(col!.vehicles[1]!.along);
    expect(col!.vehicles[0]!.thenAlong - col!.vehicles[0]!.along).toBeCloseTo(10 * B.column.speed, 0);
    const far = columnsOf(s, B, 10000, measure(s, B))[0]!;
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
    const s = battle(), layer = markLayer({ x0: 0, y0: -3200, size: 6400 }), cols = columnsOf(s, B, 10, measure(s, B));
    layer.begin();
    createColumnMarker().draw(layer, view, cols, null, inks, 0);
    layer.end(camera(), 1280, 720);
    // (Each chevron a polyline of two segments.)
    expect(kindsOf(layer, 7)).toEqual([KIND.segment, KIND.segment, KIND.segment, KIND.segment, KIND.segment, KIND.segment, 0]);
  });

  it('drawing over the column: a black circle at each ghost, a dashed line from each vehicle, no count on its head', () => {
    const s = battle(), r = markRecorder(), cols = columnsOf(s, B, 10, measure(s, B)), head = cols[0]!.vehicles[0]!.then;
    const aim = { inside: (p: { x: number; y: number }) => Math.hypot(p.x - head.x, p.y - head.y) < 30, centre: head, length: 200, inS: 10 }, marker = createColumnMarker();
    marker.draw(r.layer, view, cols, aim, inks, 0);
    r.layer.begin(); marker.draw(r.layer, view, cols, aim, inks, 1000);
    // (No bullseye's discs, no count: circles and dashed lines only, all in the aim's black and the one pen.)
    expect(r.drawn.filter(d => d.kind === 'disc' || d.kind === 'text' || d.kind === 'glyph')).toEqual([]);
    expect(r.drawn.filter(d => d.kind === 'arc').length).toBeGreaterThan(0);
    expect(r.drawn.filter(d => d.kind === 'segment' && d.ink.dash).length).toBeGreaterThan(0);
    expect(r.drawn.every(d => d.ink.rgb === AIM_BLACK_INK && d.ink.pen && d.ink.whole)).toBe(true);
    expect(marker.inS()).toBe(10);
  });

  it("each circle where dead reckoning puts its vehicle, as wide as a ghost; its line from the vehicle to the circle's edge", () => {
    const s = battle(), r = markRecorder(), cols = columnsOf(s, B, 10, measure(s, B)), head = cols[0]!.vehicles[0]!.then;
    const aim = { inside: (p: { x: number; y: number }) => Math.hypot(p.x - head.x, p.y - head.y) < 30, centre: head, length: 200, inS: 10 }, marker = createColumnMarker();
    // (Out, then come under the call, then its pop over: the frame at 1000 ms has each at its own size.)
    for (const now of [0, 500, 1000]) { r.layer.begin(); marker.draw(r.layer, view, cols, aim, inks, now); }
    const radius = ((40 * 720) / 1080 / 2) * MAP_MPP, thens = cols[0]!.vehicles.map(v => v.then);
    const arcs = r.drawn.filter(d => d.kind === 'arc');
    expect(arcs.length).toBeGreaterThan(0);
    for (const a of arcs) {
      const at = a.args[0] as { x: number; y: number };
      expect(thens.some(t => t.x === at.x && t.y === at.y)).toBe(true);
      // (Held to the map: its px at play distance, MAP_MPP a px, whatever the view's metres a px.)
      expect(a.args[1]).toBeCloseTo(radius, 6);
    }
    for (const d of r.drawn.filter(q => q.kind === 'segment')) {
      const [from, to] = d.args as { x: number; y: number }[], v = cols[0]!.vehicles.find(q => q.now.x === from!.x && q.now.y === from!.y)!;
      expect(v).toBeDefined();
      expect(Math.hypot(to!.x - v.then.x, to!.y - v.then.y)).toBeCloseTo(radius, 6);
    }
  });

  it("a stopped vehicle's circle sits on it: no line", () => {
    const at = { x: 2400, y: 100, heading: 1 }, r = markRecorder(), marker = createColumnMarker();
    const col = { id: 'c', at: () => at, length: 100, isStopped: true, vehicles: [{ id: 'v', type: 't72', kind: null, along: 50, thenAlong: 50, isAtEnd: false, now: at, then: at }] };
    const aim = { inside: () => true, centre: at, length: 200, inS: 10 };
    for (const now of [0, 500, 1000]) { r.layer.begin(); marker.draw(r.layer, view, [col], aim, inks, now); }
    expect(r.drawn.filter(d => d.kind === 'segment')).toEqual([]);
    expect(r.drawn.filter(d => d.kind === 'arc')).toHaveLength(1);
  });

  it('a compact call on the tail of a long column draws its ghosts, its head hundreds of metres on (the owner: "sometimes they\'re not drawn")', () => {
    // (Ten vehicles 45 m apart driving west, 60 m on at T; a call of no length, NEAR's least, on the last one's ghost, the
    // head's 405 m from it.)
    const vehicles = Array.from({ length: 10 }, (_, k) => { const now = { x: 2100 + k * 45, y: 100, heading: 1.5 * Math.PI }; return { id: `v${k}`, type: 't72', kind: null, along: 1000 - k * 45, thenAlong: 1060 - k * 45, isAtEnd: false, now, then: { ...now, x: now.x - 60 } }; });
    const col = { id: 'c', at: () => vehicles[0]!.now, length: 3000, isStopped: false, vehicles }, tail = vehicles[9]!.then;
    const aim = { inside: (p: { x: number; y: number }) => Math.hypot(p.x - tail.x, p.y - tail.y) < 30, centre: tail, length: 0, inS: 10 }, r = markRecorder(), marker = createColumnMarker();
    for (const now of [0, 500, 1000]) { r.layer.begin(); marker.draw(r.layer, view, [col], aim, inks, now); }
    expect(r.drawn.filter(d => d.kind === 'arc').length).toBeGreaterThan(0);
    // (Far from every vehicle: no ghost.)
    const far = { ...aim, centre: { x: tail.x + 2000, y: tail.y }, inside: () => false }, q = markRecorder(), other = createColumnMarker();
    for (const now of [0, 500, 1000]) { q.layer.begin(); other.draw(q.layer, view, [col], far, inks, now); }
    expect(q.drawn.filter(d => d.kind === 'arc')).toEqual([]);
  });

  it("past the layer's ground (an entry far from the patch) each circle the ground's circle inked on the screen", () => {
    expect(isOnGround({ x0: 0, y0: 0, size: 100 }, { x: 50, y: 50 }, 10)).toBe(true);
    expect(isOnGround({ x0: 0, y0: 0, size: 100 }, { x: 95, y: 50 }, 10)).toBe(false);
    expect(isOnGround({ x0: 0, y0: 0, size: 100 }, { x: -1, y: 50 })).toBe(false);
    const s = battle(), cols = columnsOf(s, B, 10, measure(s, B)), head = cols[0]!.vehicles[0]!.then;
    const aim = { inside: (p: { x: number; y: number }) => Math.hypot(p.x - head.x, p.y - head.y) < 30, centre: head, length: 200, inS: 10 }, marker = createColumnMarker();
    // (A ground box far from the road: none of the column on it.)
    const layer = markLayer({ x0: -9000, y0: -9000, size: 1000 });
    let arcs = 0, lines = 0;
    const arc = layer.ground.arc, polyline = layer.screen.polyline;
    layer.ground.arc = (c, rr, f, t, ink) => { arcs++; arc(c, rr, f, t, ink); };
    layer.screen.polyline = (pts, ink, anchor) => { lines++; expect(pts).toHaveLength(13); polyline(pts, ink, anchor); };
    for (const now of [0, 500, 1000]) { arcs = lines = 0; layer.begin(); marker.draw(layer, view, cols, aim, inks, now); layer.end(camera(), 1280, 720); }
    expect(arcs).toBe(0);
    expect(lines).toBeGreaterThan(0);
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
