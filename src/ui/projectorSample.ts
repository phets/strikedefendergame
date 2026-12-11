/**
 * The marks that lie on or point at the ground, sampled (in the strike video game; `?marksSample=projector`): each one
 * drawn by its own function round the position, for the shots that judge them as the projector's light
 * (tools/projectorShots.mjs `sample`). In rows as the screen sees them: a guided weapon's target ring (the call's
 * green, a side hit's, a front hit's), our own unit's warning ring, a call's slots under a target, a target with a
 * refusal over it; a call refused (under forest, not ready), a drop's teams with no house, a team's aim with its drift
 * line to its house, a stopped column's square. Past them, in metres: a hover's reach ring, a pincer's two arrows, a
 * counter-attack's broad arrow with the base it cuts, and a road's edge band. Nothing in play draws it.
 *
 * @module
 */
import type { MarkLayer } from '../render/marks/markLayer';
import type { XY } from '../rules/pattern';
import { mountColumnCues } from './columnCues';
import { createColumnMarker } from './columnMarks';
import { mountDropMarks, type DropHouse } from './dropMarks';
import { bandShapeOf, layBand } from './edgeBand';
import { hoverRing } from './hoverReach';
import { marksNow } from './marks';
import { slotMarks, targetMarks, warningMarks } from './orderMarks';
import type { PositionContext } from './position';
import { refusedMarks } from './refusedMarks';

/** The sample's sheet: its rows' heights and its cells' places, px on the screen from its middle. */
const SHEET = { top: -150, low: -20, target: -330, side: -240, front: -150, warn: -40, slots: 110, both: 250, covered: -330, wait: -220, bare: -90, aim: 60, stop: 250 } as const;

/** The sample round `at`, m. */
export function mountProjectorSample(layer: MarkLayer, c: PositionContext, at: XY): void {
  const m = marksNow(), e = m.enemy, on = (p: XY) => c.project({ ...p, z: c.heightAt(p.x, p.y) });
  // (The ground's move for a move on the screen: the screen's px a metre east and a metre north, turned round.)
  const o = on(at), east = on({ x: at.x + 20, y: at.y }), north = on({ x: at.x, y: at.y + 20 });
  const ex = (east.x - o.x) / 20, ey = (east.y - o.y) / 20, nx = (north.x - o.x) / 20, ny = (north.y - o.y) / 20, det = ex * ny - ey * nx || 1;
  const ground = (x: number, y: number): XY => ({ x: at.x + (x * ny - y * nx) / det, y: at.y + (ex * y - ey * x) / det });
  const mpp = Math.hypot(ground(1, 0).x - at.x, ground(1, 0).y - at.y);
  const view = { ...c, metresPerPx: () => mpp }, px = ground;
  targetMarks(layer, view, m, px(SHEET.target, SHEET.top), 1);
  targetMarks(layer, view, m, px(SHEET.side, SHEET.top), 1, e.sideHit);
  targetMarks(layer, view, m, px(SHEET.front, SHEET.top), 1, e.frontHit);
  warningMarks(layer, view, m, px(SHEET.warn, SHEET.top), '-40', 1);
  targetMarks(layer, view, m, px(SHEET.slots, SHEET.top), 1);
  slotMarks(layer, view, m, px(SHEET.slots, SHEET.top), 1, 3);
  targetMarks(layer, view, m, px(SHEET.both, SHEET.top), 1);
  refusedMarks(layer, view, m, px(SHEET.both, SHEET.top), 'inSmoke');
  refusedMarks(layer, view, m, px(SHEET.covered, SHEET.low), 'covered');
  refusedMarks(layer, view, m, px(SHEET.wait, SHEET.low), 'notReady');
  const spot = ground(SHEET.aim + 46, SHEET.low - 30), z = c.heightAt(spot.x, spot.y);
  const house: DropHouse = { ring: [spot.x - 5, spot.y - 4, spot.x + 5, spot.y - 4, spot.x + 5, spot.y + 4, spot.x - 5, spot.y + 4], centre: spot, roof: z + 6, high: 6 };
  mountDropMarks(layer, view, { aims: [ground(SHEET.bare, SHEET.low), ground(SHEET.bare + 40, SHEET.low), ground(SHEET.aim, SHEET.low)], houses: [null, null, house], isValid: true, reachable: [] });
  const stop = ground(SHEET.stop, SHEET.low);
  createColumnMarker().draw(layer, view, [{ id: 'sample', at: () => ({ ...stop, heading: 0 }), length: 100, vehicles: [{ id: 'v', type: 't72', kind: null, along: 10, thenAlong: 10, isAtEnd: false }], isStopped: true }], null, { enemy: e.rgb, gun: e.gun, missile: e.missile, side: e.sideHit, front: e.frontHit }, 0);
  groundSample(layer, at, m.chip.arc);
}

/** The marks sized in metres, south of `at`: the hover's ring, the pincer's and the counter's arrows, the edge band. */
function groundSample(layer: MarkLayer, at: XY, ours: string): void {
  const to = (x: number, y: number): XY => ({ x: at.x + x, y: at.y + y });
  hoverRing(layer, to(-420, -330), 200, ours);
  mountColumnCues(layer, [
    { kind: 'pincer', from: to(-120, -520), heading: 0, to: to(60, -230), stretch: 0, move: 'a' },
    { kind: 'pincer', from: to(130, -540), heading: 0, to: to(250, -250), stretch: 1, move: 'a' },
    { kind: 'counter', from: to(430, -540), heading: -0.2, to: to(520, -230), stretch: 2, cut: [to(430, -200), to(610, -200)] },
  ]);
  layBand(layer, bandShapeOf(Array.from({ length: 16 }, (_, k) => to(-700 + k * 14, 180 + 40 * Math.sin(k / 5)))));
}
