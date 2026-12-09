/**
 * What ordering a call draws (a video game; src/ui/order.ts), each frame in two parts: `world(layer)` the calls'
 * patterns and, while paused, the passes in the air, first (before the enemy's ghosts, which lie over them); `over(layer)`
 * last, over the rest: the countdowns (one ordered call's window, the others' tags), the call being drawn with our own
 * units under it and a guided weapon's launch and target, or the cursor's ring and chip, and a refused press's mark.
 * In the look of the style in use (src/ui/marks.ts); the shapes are orderMarks.ts, windowMarks.ts, passMarks.ts,
 * refusedMarks.ts and callMarks.ts. The state it draws is src/ui/orderInput.ts's.
 *
 * @module
 */
import type { WeaponSpec } from '../rules/spec';
import { aimsOf, layPattern, offset, type Laid, type XY } from '../rules/pattern';
import { createRng } from '../rules/rng';
import type { MarkLayer } from '../render/marks/markLayer';
import { mountCallMarks } from './callMarks';
import { appearedShare, marksNow, type MarkStyle } from './marks';
import { PATH_STEP_M, type OrderContext } from './order';
import type { OrderInput } from './orderInput';
import { chipMarks, cursorRing, launchMarks, pressRing, slotMarks, snapLine, targetMarks, warningMarks } from './orderMarks';
import { lossText } from './orderMarkKit';
import { passMarks } from './passMarks';
import { refusedMarks } from './refusedMarks';
import { mmssFloor } from './timeText';
import { countText, placeWindow, tagMark, windowMarks } from './windowMarks';

/** How long a press refused while not ready shows its refusal, ms. */
const REFUSED_FLASH_MS = 1200;
/** How near the pointer an ordered call is under it, px. */
const TOUCH_PX = 18;

/** A screen point. */
type Px = { x: number; y: number };

/** The distance from `p` to the segment from `a` to `b` (screen px). */
function toSegment(p: Px, a: Px, b: Px): number {
  const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}

/** The marks of ordering through `c` with the picked `weapon`, drawing the state of `input`. */
export function createOrderView(c: OrderContext, weapon: () => WeaponSpec, input: OrderInput): { world(layer: MarkLayer): void; over(layer: MarkLayer): void } {
  /** The marks of the style in use, taken at each drawing. */
  let m: MarkStyle = marksNow();
  const at = (p: XY) => ({ ...p, z: c.heightAt(p.x, p.y) });
  const on = (p: XY) => c.project(at(p));
  /** What the marks need of the view. */
  const v = { project: (p: { x: number; y: number; z: number }) => c.project(p), heightAt: (x: number, y: number) => c.heightAt(x, y), metresPerPx: (p: { x: number; y: number; z: number }) => c.metresPerPx(p), view: () => c.view() };
  /** The countdown as the style writes it: m:ss, or whole seconds. */
  const time = (s: number) => (m.count.format === 'clock' || s >= 100 ? mmssFloor(s) : `${Math.max(0, Math.ceil(s))} s`);

  /** Which side of its call each countdown window stands on (by its key), kept from frame to frame so it does not flit. */
  const sides = new Map<string, number>();
  /** The screen points of the other marks a window should keep clear of (the page's, and the other calls' middles). */
  let crowd: Px[] = [];

  /** The countdown `inS` of a call at screen point `p`, at strength `alpha`: small by it, or (the console) in a window
   * on a leader line with the callsign `name` over it, sliding out as it appears (`key`). The window stands to the side
   * of the call, which runs along `dir` on the screen (a unit vector), `clear` px off `p`: the side away from the nearest
   * other mark and from the screen's edge (src/ui/orderMarks.ts placeWindow). As a `tag` (another ordered call's): its
   * seconds alone, small, in amber. */
  const count = (layer: MarkLayer, p: Px & { isVisible: boolean }, inS: number, alpha: number, name: string, key: string, dir: Px = { x: 0, y: 1 }, clear = 0, tag = false) => {
    if (!p.isVisible) return;
    const k = m.count, text = time(inS);
    if (k.shape === 'text') { countText(layer, m, p, text, alpha); return; }
    if (tag) { tagMark(layer, m, p, dir, text); return; }
    windowMarks(layer, m, placeWindow(sides, crowd, c.view(), { p, dir, clear, key, text, size: k.size, alpha, appearing: appearedShare(m, `count ${key}`) }), text, name);
  };

  /** A guided weapon's target: a ring round the vehicle with four ticks, and its number (the time to impact). */
  const targetRing = (layer: MarkLayer, p: XY, alpha: number, inS: number | null, name: string) => {
    const q = on(p);
    if (!q.isVisible) return;
    // (Where the rules say how the weapon would hit it, the ring wears the hit's light, as its bullseye does: green for
    // a side hit, grey for a front hit, src/ui/bullseyePlate.ts; the call's own green there would read as a side hit.)
    const hit = c.hitOn?.(p) ?? null;
    targetMarks(layer, m, q, alpha, hit === 'side' ? m.enemy.sideHit : hit === 'front' ? m.enemy.frontHit : undefined);
    if (inS !== null) count(layer, q, inS, alpha, name, 'target', { x: 0, y: 1 }, 24);
  };

  /** The vehicles a call that picks several has taken so far: a target ring round each. */
  const pickedRings = (layer: MarkLayer) => {
    let last: XY | null = null;
    for (const p of input.picked) { const t = c.target(p); if (t) { targetRing(layer, t, 1, null, ''); last = t; } }
    // (Under the latest: the call's slots, taken and still open.)
    const q = last ? on(last) : null;
    if (q?.isVisible) slotMarks(layer, m, q, input.picked.length, c.picks?.() ?? 1);
  };

  /** The vehicle under forest that refuses a call pressed at `at`: the refusal mark on it. */
  const hiddenRing = (layer: MarkLayer, at: XY) => {
    const h = c.hidden?.(at), q = h ? on(h.at) : null;
    if (q?.isVisible) refusedMarks(layer, m, q, h!.why, h!.of);
  };

  /** A laid call's countdown: by its start (the kit), or in its window by the lane's middle on the side with room (the
   * console; or as a `tag`). */
  const callCount = (layer: MarkLayer, laid: Laid, alpha: number, inS: number, name: string, key: string, tag: boolean, w: WeaponSpec) => {
    if (m.call.shape !== 'lane') { count(layer, on(laid.start), inS, alpha, name, key); return; }
    const isDrawn = laid.length > 0 && w.pattern.shape !== 'salvo', from = on(laid.start), to = on(offset(laid.start, laid.heading, laid.length, 0));
    const mid = on(offset(laid.start, laid.heading, isDrawn ? laid.length / 2 : 0, 0)), run = Math.hypot(to.x - from.x, to.y - from.y);
    count(layer, mid, inS, alpha, name, key, run > 1 && isDrawn ? { x: (to.x - from.x) / run, y: (to.y - from.y) / run } : { x: 0, y: 1 }, isDrawn ? 0 : 14, tag);
  };

  /** The call being drawn from `from`: our own units under it, a guided weapon's launch and target, its countdown and
   * the press locked as its start (the lane has its own A there). */
  const drawnMarks = (layer: MarkLayer, from: XY) => {
    pickedRings(layer);
    const w = weapon(), end = input.endNow() ?? from, laid = layPattern(w.pattern, from, end, c.approach()), pass = c.forecast(from, end);
    // Our own units under it: a warning ring round each, and what it would lose on a plate (an X: destroyed).
    for (const f of c.friendly(from, end)) { const q = on(f.at); if (q.isVisible) warningMarks(layer, m, q, lossText(f.loss, f.isDown), appearedShare(m, `warn ${f.at.x} ${f.at.y}`)); }
    const taken = w.guided ? c.target(from) : null, inS = pass?.impactIn ?? w.toImpact, name = c.callsign?.() ?? '';
    // A guided weapon's launch: a mark where it is let go, a line from there to its target (the aircraft's break away
    // is its pass's own path).
    if (taken && pass?.launch) { const l = on(pass.launch), t = on(taken); if (l.isVisible && t.isVisible) launchMarks(layer, m, l, t); }
    hiddenRing(layer, from);
    if (taken) targetRing(layer, taken, 1, inS, name);
    // (A guided weapon with nothing to take draws no call: the refusal mark says why, src/rules/refusal.ts refusalOf.)
    else if (!w.guided) callCount(layer, laid, 1, inS, name, 'drawn', false, w);
    if (m.call.shape !== 'lane') pressRing(layer, v, m, from);
  };

  /** The cursor at `p` with nothing drawn: the picked weapon and its rounds (what a click will spend, without looking at
   * the card), and its ring: solid when ready (a guided weapon's snapped to the vehicle a press would take), else hollow
   * with an arc filling as it rearms and the seconds left by it (a number, never a sentence). */
  const cursorMarks = (layer: MarkLayer, p: XY) => {
    pickedRings(layer);
    const ready = c.readiness(), q = on(p);
    if (q.isVisible) chipMarks(layer, m, q, weapon(), c.rounds(), ready >= 1);
    if (ready < 1) {
      cursorRing(layer, v, m, p, ready, 0, time(c.readyIn()));
      const f = input.refusedFlash, q2 = f && performance.now() - f.t < REFUSED_FLASH_MS ? on(f.at) : null;
      if (q2?.isVisible) refusedMarks(layer, m, q2, 'notReady');
      return;
    }
    const taken = weapon().guided ? c.target(p) : null, t = taken ? on(taken) : null;
    hiddenRing(layer, p);
    if (taken && t?.isVisible && q.isVisible) { snapLine(layer, m, q, t); targetRing(layer, taken, 0.85, null, ''); }
    // (The ring eases in as the asset comes ready.)
    cursorRing(layer, v, m, p, 1, 8 * (1 - appearedShare(m, 'cursor ready')), '');
  };

  return {
    world(layer) {
      m = marksNow();
      for (const q of c.inFlight()) passMarks(layer, v, m, q, PATH_STEP_M);
      for (const q of c.pending()) mountCallMarks(layer, v, m, { laid: q.laid, aims: q.aims, weapon: q.weapon ?? weapon(), alpha: m.call.pending, key: `${q.laid.start.x} ${q.laid.start.y}` });
      // The call drawn from the press, or before any press its preview under the pointer, muted (a guided weapon's
      // target ring and a point weapon's ring say all instead).
      const from = input.start ?? (input.cursor && c.readiness() >= 1 ? input.cursor : null), w = weapon();
      if (!from || (w.guided && c.target(from)) || (!input.start && (w.guided || w.pattern.shape === 'point'))) return;
      // (A fixed seed for the preview: the cluster's and the salvo's marks stand still while dragging.)
      const laid = layPattern(w.pattern, from, input.endNow() ?? from, c.approach());
      mountCallMarks(layer, v, m, { laid, aims: aimsOf(w.pattern, laid, createRng(7)), weapon: w, alpha: input.start ? 1 : m.call.preview, key: 'drawn', isMuted: !input.start });
    },
    over(layer) {
      m = marksNow();
      // The ordered calls: one shows its countdown's window (the one under the pointer, else the newest; none while
      // another call is drawn), the others a tag. The windows keep clear of the other marks and of each other's calls.
      const pending = c.pending(), ends = pending.map(q => [on(q.laid.start), on(offset(q.laid.start, q.laid.heading, q.laid.length, 0))] as const), pointer = input.cursor ? on(input.cursor) : null;
      crowd = [...(c.others?.() ?? []).map(on), ...ends.map(([a, b]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })), ...(c.crowdPx?.() ?? [])];
      const touched = pointer ? ends.findIndex(([a, b]) => toSegment(pointer, a, b) < TOUCH_PX) : -1, shown = input.start ? -1 : touched >= 0 ? touched : pending.length - 1;
      pending.forEach((q, j) => { callCount(layer, q.laid, m.call.pending, q.inS, q.name ?? '', `${q.laid.start.x} ${q.laid.start.y}`, j !== shown, q.weapon ?? weapon()); });
      if (input.start) drawnMarks(layer, input.start);
      else if (input.cursor) cursorMarks(layer, input.cursor);
      // (The vehicles a call that picks several has taken, while the pointer is away too.)
      else pickedRings(layer);
    },
  };
}
