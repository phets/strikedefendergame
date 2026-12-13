/**
 * A sample of the marks' text and curves (a video game; ?marksSample in the address): the clock's "m:ss", a tag, the
 * run-in's "!", a dome's curve on the ground and a dashed polyline, drawn round the position, for the shots that check
 * the atlas (tools/worldMarks.mjs). `?marksSample=plate`: the bullseye's steel plate instead (src/ui/bullseyePlate.ts),
 * a row for each kind of bullseye (armour, an AAA gun, a SAM), each row's vehicles facing another way (down the screen,
 * up it, to its left): a weapon with a side in hand, a call into the front (the grey light), into the side (the green
 * light), and a pass along a line of three, each call's way drawn as an arrow (tools/plateShots.mjs). `?marksSample=figures`:
 * the figures the battle types on the sheet, as play lays them (a warning's ring and its loss, a pass's loss, a ghost's
 * count, an edge arrow's count; src/ui/inkWriting.ts) and a loss on its plate past the marks' ground, in a row across
 * the screen (tools/plateShots.mjs, SAMPLE=figures). Nothing in play draws it.
 *
 * @module
 */
import type { MarkLayer, Pt } from '../render/marks/markLayer';
import type { XY } from '../rules/pattern';
import type { HitSide } from './bullseyePlate';
import { bullseye, bullseyePx, bullseyeRgb } from './columnMarks';
import { marksNow } from './marks';
import type { PositionContext } from './position';
import { mountProjectorSample } from './projectorSample';
import { warningMarks } from './orderMarks';
import { lossText, plateMark } from './orderMarkKit';
import { spotOf } from './thrownKit';
import { writeOn } from './inkWriting';
import { AIM_BLACK_INK, GEL_OURS_INK, GEL_THEIRS_INK } from '../render/marks/projector';

/** What the address asks of the sample: null none, 'plate' the bullseye's steel plate, else the text and curves. */
const sampleAsked = (): string | null => new URLSearchParams(globalThis.location?.search ?? '').get('marksSample');
/** Whether the address asks for the sample. */
export const wantsMarksSample = (): boolean => sampleAsked() !== null;

/** The sample added to `layer` round the point (x, y), m. */
export function mountMarksSample(layer: MarkLayer, c: PositionContext, at: { x: number; y: number }): void {
  if (sampleAsked() === 'plate') { mountPlateSample(layer, c, at); return; }
  if (sampleAsked() === 'projector') { mountProjectorSample(layer, c, at); return; }
  if (sampleAsked() === 'figures') { mountFiguresSample(layer, c, at); return; }
  const anchor = layer.anchorAt({ x: at.x, y: at.y, z: c.heightAt(at.x, at.y) });
  const outlined = { casing: 1.5, under: 1, vital: true } as const;
  layer.screen.text({ x: 0, y: -60 }, '0:42', { face: 'digits', px: 40, align: 'centre', ink: { rgb: '255,179,64', pulse: true, ...outlined } }, anchor);
  layer.screen.text({ x: 40, y: 0 }, 'HOG 2', { face: 'stencil', px: 14, ink: { rgb: '235,228,205', ...outlined } }, anchor);
  layer.screen.text({ x: 40, y: 22 }, 'hold 1:05', { face: 'typed', px: 11, ink: { rgb: '235,228,205', ...outlined } }, anchor);
  layer.screen.glyph({ x: -50, y: 0 }, '!', { px: 30, ink: { rgb: '255,90,60', ...outlined } }, anchor);
  layer.screen.quad({ x: -30, y: 30 }, { x: 0, y: -10 }, { x: 30, y: 30 }, { rgb: '180,140,255', width: 3 }, anchor);
  layer.ground.quad({ x: at.x - 300, y: at.y - 250 }, { x: at.x, y: at.y + 150 }, { x: at.x + 300, y: at.y - 250 }, { rgb: '120,190,255', width: 3, casing: 1, under: 0.6 });
  layer.ground.polyline([{ x: at.x - 400, y: at.y + 300 }, { x: at.x - 100, y: at.y + 380 }, { x: at.x + 150, y: at.y + 300 }, { x: at.x + 400, y: at.y + 420 }], { rgb: '255,255,255', width: 2, dash: [10, 8] });
}

/** The figures' row, px down the screen from the position (on the open field south of it at Geisa south). */
const ROW = 150;

/** The figures' sample round `at`, m: across the screen, a warning's ring and its loss (the call's ink), a pass's loss
 * (its red), a ghost's count (theirs), an edge arrow's count (ours), each at play's size; under them a loss on its
 * plate, on the screen. */
function mountFiguresSample(layer: MarkLayer, c: PositionContext, at: XY): void {
  const m = marksNow(), ground = groundOf(c, at), v = { ...c, metresPerPx: () => 1 };
  warningMarks(layer, v, m, ground({ x: -470, y: ROW }), lossText(40, true), 1);
  const figure = (x: number, text: string, rgb: string, hand: { px: number; line: number }) => { const p = ground({ x, y: ROW }), s = spotOf(layer, v, p, 40); if (s) writeOn(layer, s, 0, 0, text, rgb, hand); };
  figure(-190, lossText(30, false), m.pass.hot, { px: 15, line: 2.2 });
  figure(-20, '4', GEL_THEIRS_INK, { px: 13, line: 2 });
  figure(90, '12', GEL_OURS_INK, { px: 15, line: 2.2 });
  figure(230, lossText(12, true), AIM_BLACK_INK, { px: 15, line: 2.2 });
  const q = c.project({ ...at, z: c.heightAt(at.x, at.y) });
  if (q.isVisible) plateMark(layer, m, { x: q.x - 40, y: q.y + ROW + 70 }, lossText(25, true), m.warn.edge, m.warn.ink);
}

/** The ground point under a screen move `px` from `at`'s point on the screen (the screen's px a metre east and a metre
 * north, turned round). */
function groundOf(c: PositionContext, at: XY): (px: Pt) => XY {
  const on = (p: XY) => c.project({ ...p, z: c.heightAt(p.x, p.y) });
  const o = on(at), east = on({ x: at.x + 20, y: at.y }), north = on({ x: at.x, y: at.y + 20 });
  const ex = (east.x - o.x) / 20, ey = (east.y - o.y) / 20, nx = (north.x - o.x) / 20, ny = (north.y - o.y) / 20, det = ex * ny - ey * nx || 1;
  return px => ({ x: at.x + (px.x * ny - px.y * nx) / det, y: at.y + (ex * px.y - ey * px.x) / det });
}

/** The plate sample's sheet, px on the screen from its middle: the cells' places along a row (in hand, a front hit, a
 * side hit, a line of three), the rows apart, an arrow's gap from its bullseye's centre, its head and its three dashes,
 * and each row's kind with the way its vehicles face on the screen (x right, y down). */
const SHEET = {
  hand: -240, front: -120, side: -20, line: [140, 186, 232], rowPx: 112, gapPx: 30, headPx: 10, dashPx: [[12, 19], [23, 30], [34, 41]],
  rows: [{ kind: null, face: { x: 0, y: 1 } }, { kind: 'gun', face: { x: 0, y: -1 } }, { kind: 'missile', face: { x: -1, y: 0 } }],
} as const;

/** The sample's own answer to where a hit travelling `heading` lands on a vehicle facing `facing` (rad from north):
 * its front within 45 degrees of head on, else its side. A stand-in: in play the rules answer (src/rules/armour.ts). */
const sampleHit = (facing: number, heading: number): HitSide => (Math.cos(heading + Math.PI - facing) >= Math.SQRT1_2 ? 'front' : 'side');

/** The plate's sample round `at`, m: SHEET laid out as the screen sees it (its rows across the screen, whichever way
 * the camera looks), flat on the ground, each bullseye its size on the screen. */
function mountPlateSample(layer: MarkLayer, c: PositionContext, at: XY): void {
  const m = marksNow(), e = m.enemy, inks = { enemy: e.rgb, gun: e.gun, missile: e.missile, side: e.sideHit, front: e.frontHit }, on = (p: XY) => c.project({ ...p, z: c.heightAt(p.x, p.y) });
  // (The ground's move for a move on the screen: the screen's px a metre east and a metre north, turned round.)
  const o = on(at), east = on({ x: at.x + 20, y: at.y }), north = on({ x: at.x, y: at.y + 20 });
  const ex = (east.x - o.x) / 20, ey = (east.y - o.y) / 20, nx = (north.x - o.x) / 20, ny = (north.y - o.y) / 20, det = ex * ny - ey * nx || 1;
  const ground = (px: Pt): XY => ({ x: at.x + (px.x * ny - px.y * nx) / det, y: at.y + (ex * px.y - ey * px.x) / det });
  /** The heading (rad from north) of the screen's way `d`. */
  const headingOf = (d: Pt): number => { const g = ground(d); return Math.atan2(g.x - at.x, g.y - at.y); };
  const radius = (bullseyePx(c.view().h) / 2) * Math.hypot(ground({ x: 1, y: 0 }).x - at.x, ground({ x: 1, y: 0 }).y - at.y), ink = { rgb: m.call.rgb, whole: true, keep: true };
  /** A call's way drawn up to the bullseye at `p` (px): an arrow travelling the screen's way `d`, a head and three dashes. */
  const arrow = (p: Pt, d: Pt) => {
    const point = (back: number, off: number): XY => ground({ x: p.x - d.x * (SHEET.gapPx + back) - d.y * off, y: p.y - d.y * (SHEET.gapPx + back) + d.x * off });
    layer.ground.fill([point(0, 0), point(SHEET.headPx, 5.5), point(SHEET.headPx, -5.5)], ink);
    for (const [from, to] of SHEET.dashPx) layer.ground.fill([point(from, 1.5), point(to, 1.5), point(to, -1.5), point(from, 1.5), point(to, -1.5), point(from, -1.5)], ink);
  };
  SHEET.rows.forEach((row, k) => {
    const facing = headingOf(row.face), y = (k - 1) * SHEET.rowPx, along = { x: 1, y: 0 }, head = { x: -row.face.x, y: -row.face.y }, flank = { x: row.face.y, y: -row.face.x };
    const mark = (x: number, way: Pt | null) => {
      bullseye(layer, c, ground({ x, y }), radius, bullseyeRgb(row.kind ?? undefined, inks), 1, { facing, hit: way ? sampleHit(facing, headingOf(way)) : null, side: inks.side, front: inks.front });
      if (way && x !== SHEET.line[1] && x !== SHEET.line[2]) arrow({ x, y }, way);
    };
    mark(SHEET.hand, null); mark(SHEET.front, head); mark(SHEET.side, flank);
    for (const x of SHEET.line) mark(x, along);
  });
}
