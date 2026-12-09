/**
 * The call's pattern drawn in the 3D world (a video game; src/ui/callMarks.ts, src/ui/order.ts `world`), under the
 * enemy's ghosts by draw order rather than cut away round them: the worst case, a column lying along the call drawn,
 * keeps every shape of both, the lane's added first; the countdown's window is added over them.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { afterEach, describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { newBattle } from '../src/rules/state';
import type { Balance, WeaponSpec } from '../src/rules/spec';
import { columnsOf } from '../src/game/columns';
import { columnAimOf } from '../src/game/aimView';
import { createColumnMarker } from '../src/ui/columnMarks';
import { listenOrders, type OrderContext } from '../src/ui/order';
import { KIND, TEXELS, markLayer } from '../src/render/marks/markLayer';
import { CELL, emptyAtlas, fillAtlas } from '../src/render/marks/faces';
import { markRecorder, settled } from './support/markRecorder';
import { runFor, straightRoute } from './support/battle';

const B: Balance = { ...(balance as unknown as Balance), waves: undefined, fleet: undefined, position: { x: 0, y: 0, radius: 200, hold: 20, drain: 1 }, entries: [[3000, 0]] };
/** A straight road west, the column on it. */
const route = straightRoute(3000);
/** A view straight down on the road: 1 px a metre round (2400, 0). */
const view = { project: (p: { x: number; y: number; z: number }) => ({ x: 640 + (p.x - 2400), y: 360 - p.y, isVisible: true }), heightAt: () => 0, metresPerPx: () => 1, view: () => ({ w: 1280, h: 720 }) };
const inks = { enemy: '245,85,60', gun: '255,170,40', missile: '190,110,255', side: '124,236,62', front: '170,174,180' };
const camera = () => { const c = new THREE.PerspectiveCamera(35, 1280 / 720, 2, 40000); c.position.set(2400, 1000, 0); c.lookAt(2400, 0, 0); c.updateMatrixWorld(); return c; };
const weapon = (balance.assets.find(a => a.id === 'hog') ?? balance.assets[0]!).weapon as unknown as WeaponSpec;

const page = globalThis as { document?: unknown; window?: unknown };
afterEach(() => { delete page.document; delete page.window; });

/** The orders listening on a page in the console's style, the marks in the world. */
function rig() {
  page.document = { documentElement: { dataset: { style: 'console', lowgfx: '' } } };
  const on: Record<string, (e: unknown) => void> = {};
  const el = { addEventListener: (type: string, f: (e: unknown) => void) => { on[type] = f; }, setPointerCapture: () => {} };
  page.window = { addEventListener: () => {} };
  const context = {
    ...view, groundAt: (px: number, py: number) => ({ x: px - 640 + 2400, y: 360 - py, z: 0 }), readiness: () => 1, readyIn: () => 0, approach: () => 0,
    order: () => {}, target: () => null, forecast: () => null, friendly: () => [], rounds: () => 2,
    callsign: () => 'HOG 11', others: () => [], pending: () => [], inFlight: () => [],
  } as unknown as OrderContext;
  return { on, orders: listenOrders(el as unknown as HTMLElement, context, () => weapon) };
}
const ev = (o: object) => ({ preventDefault() {}, stopImmediatePropagation() {}, pointerId: 1, ...o });

describe('the call drawn over a column lying along it', () => {
  it('lays the whole lane first and every ghost over it, the countdown’s window over them', () => {
    const s = newBattle([route], B, 1);
    runFor(s, B, B.column.firstAt + 30);
    const cols = columnsOf(s, B, weapon.toImpact), col = cols[0]!, head = col.at(col.vehicles[0]!.thenAlong), tail = col.at(col.vehicles[col.vehicles.length - 1]!.thenAlong);
    const { on, orders } = rig(), px = (p: { x: number; y: number }) => view.project({ ...p, z: 0 });
    // The call drawn along the road from past the column's head at T back over its tail.
    on.pointerdown!(ev({ button: 0, buttons: 1, clientX: px(head).x - 40, clientY: px(head).y }));
    on.pointermove!(ev({ button: -1, buttons: 1, clientX: px(tail).x + 40, clientY: px(tail).y }));
    const aim = orders.aim()!;
    const atlas = emptyAtlas();
    fillAtlas(atlas, () => ({ alpha: new Float32Array(CELL * CELL).fill(1), advance: 16 }));
    const layer = markLayer({ x0: 0, y0: -3200, size: 6400 }, atlas), marker = createColumnMarker();
    const frame = (now: number) => { layer.begin(); orders.world(layer); marker.draw(layer, view, cols, columnAimOf(aim), inks, now); layer.end(camera(), 1280, 720); };
    frame(0);
    frame(500);
    // (The lane alone, to count its shapes.)
    const alone = markLayer({ x0: 0, y0: -3200, size: 6400 }, atlas);
    alone.begin(); orders.world(alone); alone.end(camera(), 1280, 720);
    const kinds = (l: ReturnType<typeof markLayer>) => { const d = l.gpu.shapes.image.data as Float32Array, out: number[] = []; for (let k = 0; d[k * TEXELS * 4 + 2] || d[k * TEXELS * 4 + 3]; k++) out.push(d[k * TEXELS * 4]!); return out; };
    const lane = kinds(alone), both = kinds(layer);
    expect(lane.length).toBeGreaterThan(10);
    // The lane's tinted area first, laid on the ground (space 0) and whole (flag 32: over trees and roofs), so the
    // ghosts' bullseyes, on the ground too, lie over it.
    const flags = (alone.gpu.shapes.image.data as Float32Array)[1]!;
    expect(lane[0]).toBe(KIND.triangle);
    expect(flags % 2).toBe(0);
    expect(Math.floor(flags / 32) % 2).toBe(1);
    // The lane's shapes first, as they are alone; then the columns', the ghosts (bullseyes: discs) among them, every
    // one of each kept.
    expect(both.slice(0, lane.length)).toEqual(lane);
    expect(both.slice(lane.length).filter(k => k === KIND.disc).length).toBeGreaterThanOrEqual(2);
    // The countdown's window and its callsign over the rest, in the world too.
    const over = markRecorder();
    settled(() => { over.layer.begin(); orders.over(over.layer); });
    expect(over.drawn.map(d => d.text)).toContain('HOG 11');
    expect(over.drawn.filter(d => d.kind === 'rect')).toHaveLength(2);
  });
});

describe('a polygon on the screen', () => {
  it('is a fan of triangles from its first point, laid as one run', () => {
    const layer = markLayer({ x0: 0, y0: 0, size: 6400 });
    layer.begin();
    layer.screen.polygon([{ x: 100, y: 100 }, { x: 200, y: 100 }, { x: 220, y: 180 }, { x: 150, y: 230 }, { x: 90, y: 170 }], { rgb: '0,255,0', alpha: 0.2 });
    layer.end(camera(), 1280, 720);
    const d = layer.gpu.shapes.image.data as Float32Array, at = (k: number) => k * TEXELS * 4;
    for (let k = 0; k < 3; k++) {
      expect(d[at(k)]).toBe(KIND.triangle);
      expect([d[at(k) + 2], d[at(k) + 3]]).toEqual([100, 100]);
      // (The run's flag, 8, on all but the last.)
      expect(Math.floor(d[at(k) + 1]! / 8) % 2).toBe(k < 2 ? 1 : 0);
    }
    expect(d[at(3) + 2]).toBe(0);
  });
});
