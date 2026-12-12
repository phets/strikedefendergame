/**
 * What ordering a call draws (a video game; src/ui/order.ts), each frame in two parts: `world(layer)` the calls'
 * patterns and, while paused, the passes in the air, first (before the enemy's ghosts, which lie over them); `over(layer)`
 * last, over the rest: each ordered call's time gone (a ring filling round its aim point), the call being drawn with our
 * own units under it and a guided weapon's launch and target, or the cursor's ring, and a refused press's mark. All on
 * the ground as the projector's ink (the owner, 2026-12-12: no symbol over the table that is not in the world): no
 * countdown window, callsign or chip on the screen; a call's seconds are its unit's timer band on the shelf.
 * In the look of the style in use (src/ui/marks.ts); the shapes are orderMarks.ts, passMarks.ts, refusedMarks.ts and
 * callMarks.ts. The state it draws is src/ui/orderInput.ts's.
 *
 * @module
 */
import type { WeaponSpec } from '../rules/spec';
import { aimsOf, layPattern, offset, type Laid, type XY } from '../rules/pattern';
import { createRng } from '../rules/rng';
import type { MarkLayer } from '../render/marks/markLayer';
import { isBurst, mountCallMarks } from './callMarks';
import { appearedShare, marksNow, type MarkStyle } from './marks';
import { PATH_STEP_M, type OrderContext } from './order';
import type { OrderInput } from './orderInput';
import { cursorRing, launchMarks, pressRing, slotMarks, snapLine, targetMarks, warningMarks } from './orderMarks';
import { lossText } from './orderMarkKit';
import { passMarks } from './passMarks';
import { refusedMarks } from './refusedMarks';
import { mppFor, spotOf, thrown } from './thrownKit';
import { FILM_INKS } from '../render/marks/projector';

/** How long a press refused while not ready shows its refusal, ms. */
const REFUSED_FLASH_MS = 1200;
/** An ordered call's time ring round its aim point: its radius and line, px, and its strength; on a gun's burst, the
 * most of the zone's radius it takes (it lies on the burst's film, inside its spikes). */
const TIME_RING = { r: 24, px: 3.4, alpha: 1, track: 0.7, inBurst: 0.6 } as const;

/** The share of an ordered call's time to impact gone (0 to 1): `inS` left of the most it was seen at, `first`. */
export const timeGone = (inS: number, first: number): number => (first > 0 ? Math.min(1, Math.max(0, 1 - inS / first)) : 0);

/** The marks of ordering through `c` with the picked `weapon`, drawing the state of `input`. */
export function createOrderView(c: OrderContext, weapon: () => WeaponSpec, input: OrderInput): { world(layer: MarkLayer): void; over(layer: MarkLayer): void } {
  /** The marks of the style in use, taken at each drawing. */
  let m: MarkStyle = marksNow();
  const at = (p: XY) => ({ ...p, z: c.heightAt(p.x, p.y) });
  const on = (p: XY) => c.project(at(p));
  /** What the marks need of the view. */
  const v = { project: (p: { x: number; y: number; z: number }) => c.project(p), heightAt: (x: number, y: number) => c.heightAt(x, y), metresPerPx: (p: { x: number; y: number; z: number }) => c.metresPerPx(p), view: () => c.view() };
  /** Each ordered call's time to impact when first seen (by its key), so its ring fills from empty to whole. */
  const firstIn = new Map<string, number>();

  /** A guided weapon's target: a ring round the vehicle with four ticks. */
  const targetRing = (layer: MarkLayer, p: XY, alpha: number) => {
    const q = on(p);
    if (!q.isVisible) return;
    // (Where the rules say how the weapon would hit it, the ring wears the hit's light, as its bullseye does: green for
    // a side hit, grey for a front hit, src/ui/bullseyePlate.ts: a grass green a clear hue from the aiming emerald.)
    const hit = c.hitOn?.(p) ?? null;
    targetMarks(layer, v, m, p, alpha, hit === 'side' ? m.enemy.sideHit : hit === 'front' ? m.enemy.frontHit : undefined);
  };

  /** The vehicles a call that picks several has taken so far: a target ring round each. */
  const pickedRings = (layer: MarkLayer) => {
    let last: XY | null = null;
    for (const p of input.picked) { const t = c.target(p); if (t) { targetRing(layer, t, 1); last = t; } }
    // (Under the latest: the call's slots, taken and still open.)
    if (last) slotMarks(layer, v, m, last, input.picked.length, c.picks?.() ?? 1);
  };

  /** The vehicle under forest that refuses a call pressed at `at`: the refusal mark on it. */
  const hiddenRing = (layer: MarkLayer, at: XY) => {
    const h = c.hidden?.(at);
    if (h) refusedMarks(layer, v, m, h.at, h.why, h.of);
  };

  /** An ordered call's time gone, `key` its own, `w` its weapon: a ring of the aiming ink round its aim point filling
   * clockwise from the top as its impact nears, as its unit's timer band on the shelf fills (no number). A gun's burst's
   * (the black aim) at its middle, inside its spikes, on its film (the owner, 2026-12-12: the drag's end, on the zone's
   * edge, implied a way the salvo has not). */
  const timeRing = (layer: MarkLayer, laid: Laid, w: WeaponSpec, inS: number, key: string) => {
    const first = Math.max(firstIn.get(key) ?? 0, inS);
    firstIn.set(key, first);
    if (firstIn.size > 64) firstIn.delete(firstIn.keys().next().value!);
    const onBurst = isBurst(m, w), at = onBurst ? laid.start : offset(laid.start, laid.heading, laid.length, 0), s = spotOf(layer, v, at, TIME_RING.r + 6), gone = timeGone(inS, first);
    if (!s) return;
    // (On film at the map's scale, in the one pen: the same proportions at every zoom.)
    const ringM = TIME_RING.r * mppFor(m.call.rgb, s.mpp), r = onBurst ? Math.min(ringM, TIME_RING.inBurst * laid.length) : ringM, uncut = { filmUncut: onBurst };
    layer.ground.arc(at, r, 0, 1, { ...thrown(m.call.idle, TIME_RING.track, TIME_RING.px * 0.6), ...uncut });
    if (gone > 0) layer.ground.arc(at, r, s.turn - 0.25, s.turn - 0.25 + gone, { ...thrown(m.call.rgb, TIME_RING.alpha, TIME_RING.px), ...uncut });
  };

  /** The call being drawn from `from`: our own units under it, a guided weapon's launch and target, its countdown and
   * the press locked as its start (the lane has its own A there). */
  const drawnMarks = (layer: MarkLayer, from: XY) => {
    pickedRings(layer);
    const w = weapon(), end = input.endNow() ?? from, pass = c.forecast(from, end);
    // Our own units under it: a warning ring round each, and what it would lose written beside it (an X: destroyed).
    for (const f of c.friendly(from, end)) warningMarks(layer, v, m, f.at, lossText(f.loss, f.isDown), appearedShare(m, `warn ${f.at.x} ${f.at.y}`));
    const taken = w.guided ? c.target(from) : null;
    // A guided weapon's launch: a mark where it is let go, a line from there to its target (the aircraft's break away
    // is its pass's own path).
    if (taken && pass?.launch) launchMarks(layer, v, m, pass.launch, taken);
    hiddenRing(layer, from);
    // (A guided weapon with nothing to take draws no call: the refusal mark says why, src/rules/refusal.ts refusalOf.)
    if (taken) targetRing(layer, taken, 1);
    if (m.call.shape !== 'lane') pressRing(layer, v, m, from);
  };

  /** The cursor at `p` with nothing drawn: its ring, solid when ready (a guided weapon's snapped to the vehicle a press
   * would take), else hollow with an arc filling as it rearms. (The weapon and its rounds are the picked unit's on the
   * shelf: lifted from its cut-out, its rounds as dots in the foam.) */
  const cursorMarks = (layer: MarkLayer, p: XY) => {
    pickedRings(layer);
    const ready = c.readiness();
    if (ready < 1) {
      cursorRing(layer, v, m, p, ready, 0);
      const f = input.refusedFlash;
      if (f && performance.now() - f.t < REFUSED_FLASH_MS) refusedMarks(layer, v, m, f.at, 'notReady');
      return;
    }
    const taken = weapon().guided ? c.target(p) : null;
    hiddenRing(layer, p);
    if (taken) { snapLine(layer, m, p, taken); targetRing(layer, taken, 0.85); }
    // (The ring eases in as the asset comes ready. None over a preview on film, the black aim's: the preview is the aim,
    // and the ring's own cutout bulged its film.)
    const w = weapon(), isPreviewOnFilm = FILM_INKS.has(m.call.rgb) && !w.guided && w.pattern.shape !== 'point';
    if (!isPreviewOnFilm) cursorRing(layer, v, m, p, 1, 8 * (1 - appearedShare(m, 'cursor ready')));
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
      // The ordered calls: each its time gone as a ring filling round its aim point.
      for (const q of c.pending()) timeRing(layer, q.laid, q.weapon ?? weapon(), q.inS, `${q.laid.start.x} ${q.laid.start.y}`);
      if (input.start) drawnMarks(layer, input.start);
      else if (input.cursor) cursorMarks(layer, input.cursor);
      // (The vehicles a call that picks several has taken, while the pointer is away too.)
      else pickedRings(layer);
    },
  };
}
