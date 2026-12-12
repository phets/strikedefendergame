/**
 * The battle's marks each frame (a video game): the next wave's board where it comes in, the economy's and the
 * positions' marks, the enemy's groups' bands, the calls being drawn and in the air, the columns' ghosts, the drop's
 * field and teams, the pass's "!" with the aircraft being hit, and the threat to the aircraft (src/ui/threat.ts): in the
 * world where the view has marks (src/render/marks), else on the page's overlay. They draw the rules' state and the
 * orders' aim; they decide nothing (docs/HOUSE-RULES.md 1).
 *
 * @module
 */
import { flightAt, flightHeight } from '../rules/air';
import { isFree } from '../rules/ground';
import { picksVehicle } from '../rules/refusal';
import { typeOf, vehiclePlace } from '../rules/vehicles';
import { waveRouteOf } from '../rules/state';
import type { PositionPose } from '../contract/snapshot';
import type { createColumnMarker } from '../ui/columnMarks';
import { bullseyePx, isBullseyeShown } from '../ui/columnMarks';
import { mountDropMarks, heldMarks } from '../ui/dropMarks';
import { edgeArrow } from '../ui/edgeInk';
import { GEL_OURS_INK, GEL_THEIRS_INK, paintSheet } from '../render/marks/projector';
import { mountEdgeBand } from '../ui/edgeBand';
import { mountRearEdge } from '../ui/rearEdge';
import { mountSourceInk } from '../ui/sourceInk';
import { zoneKeeper, zoneUnitsOf } from '../ui/frontZones';
import { banksBoxOf } from '../ui/zoneBanks';
import { mountColumnCues } from '../ui/columnCues';
import { columnCuesOf } from '../rules/frontArrive';
import { closingCuesOf } from '../rules/frontMeet';
import { mountGroupMarks } from '../ui/groupMarks';
import { setHitForecast, tierOf } from '../ui/shelf/hitShake';
import { mountHoverReach } from '../ui/hoverReach';
import { marksDefs, marksGroup, marksNow, syncGfx } from '../ui/marks';
import { mountMarksSample, wantsMarksSample } from '../ui/marksSample';
import { mountPickMarks } from '../ui/pickMarks';
import { positionSvg } from '../ui/position';
import { positionMarks } from '../ui/positionMarks';
import type { mountStopwatch } from '../ui/stopwatch';
import { threatSvg, TRAIL_S } from '../ui/threat';
import type { createThreatSign } from '../ui/threatSign';
import type { mountWaveSign } from '../ui/waveSign';
import { columnAimOf, dropViewOf, guidedSidesOf, heldOf, pickUnitsOf, signThreatOf, strafeSidesOf, watchBox, lineUnitsNear } from './aimView';
import { pickedAsset, type BattleCtx, type Ground } from './battleCtx';
import type { BattleMemos } from './battleMemos';
import { columnsOf } from './columns';
import { drawnFlight } from './drawnPass';
import type { HudModel } from './hudModel';
import type { createOrderPanel } from './orderPanel';
import { pageFlags } from './pageFlags';
import { createProjectorDust } from '../ui/projectorDust';

/** How long the drop's ground field takes to fade in or out, ms. */
const FIELD_FADE_MS = 200;

/** The way a road comes in, a unit vector from its first point to its second (north for a road of one point or none). */
export function wayIn(road: readonly (readonly [number, number])[] | undefined): { x: number; y: number } {
  const inward = road && road.length > 1 ? { x: road[1]![0] - road[0]![0], y: road[1]![1] - road[0]![1] } : { x: 0, y: 1 };
  return { x: inward.x / (Math.hypot(inward.x, inward.y) || 1), y: inward.y / (Math.hypot(inward.x, inward.y) || 1) };
}

/** How far the drop's ground field is shown (0 to 1), from `shown`, `elapsedMs` later, fading in while `isOn`, else out. */
export const fieldFaded = (shown: number, isOn: boolean, elapsedMs: number): number => Math.max(0, Math.min(1, shown + (isOn ? 1 : -1) * elapsedMs / FIELD_FADE_MS));

/** The battle's parts the marks draw with: the ground's projection, the page's overlay, the orders, the columns'
 * marks, the pass's "!" (and the picked aircraft's shake on the shelf), the stopwatch (kept clear), the wave's board, the memos, the frame's number,
 * whether the view draws the air itself and the position in the world. */
interface MarkParts {
  ground: Ground;
  overlay: HTMLElement;
  orders: ReturnType<typeof createOrderPanel>['orders'];
  columns: ReturnType<typeof createColumnMarker>;
  sign: ReturnType<typeof createThreatSign>;
  watch: ReturnType<typeof mountStopwatch>;
  waveBoard: ReturnType<typeof mountWaveSign> | null;
  memos: BattleMemos;
  frames(): number;
  viewDrawsAir: boolean;
  positionInWorld: boolean;
}

/** The marks of the battle `ctx`, drawn with `parts`: each call draws one frame's, from its HUD's model `hud` and the
 * positions handed to the picture. */
export function marksDrawer(ctx: Pick<BattleCtx, 'battle' | 'table' | 'area' | 'view' | 'camera' | 'ui'>, parts: MarkParts) {
  const { battle, table, area, view, camera } = ctx, { ground, overlay, orders, columns, sign, watch, waveBoard, memos, viewDrawsAir, positionInWorld } = parts;
  const asset = () => pickedAsset(ctx), weapon = () => asset().weapon;
  /** The front as its units draw it: each side's zones (src/ui/frontZones.ts); none drawn in a battle without a front. */
  const fg = table.front?.ground, river = table.front && fg && area.rivers.length ? { rivers: area.rivers, bridges: fg.bridges ?? [], box: banksBoxOf(table.front, fg) } : undefined;
  const zones = zoneKeeper(view.marks && table.front ? { classAt: area.classAt, extent: area.extent, box: view.marks.gpu.box, river } : null);
  /** The ground's marks are the projector's light through its acetate sheet (src/render/marks/projector.ts): the sheet's
   * flaws drawn, and the dust in its beam (src/ui/projectorDust.ts). */
  if (view.marks) paintSheet();
  const dust = view.marks && view.props ? createProjectorDust(view.props) : null;
  /** The drop's ground field: how far it is shown (0 to 1) and when that was last moved, ms. */
  let fieldOn = 0, fieldAt = 0;
  /** The camera's turn at the first frame (the opening view): the sources' letters are written upright to it, once. */
  let inkAz: number | undefined;
  /** The threat to the aircraft for this frame, from the rules' own state (src/ui/threat.ts). */
  const threatOf = () => {
    const flightOf = (id: string) => battle.flights.find(f => f.id === id);
    const placed = (id: string) => { const f = flightOf(id); if (!f) return null; const p = flightAt(f, battle.time); return { to: p, toZ: area.heightAt(p.x, p.y) + flightHeight(f, battle.time) }; };
    return {
      aa: battle.vehicles.flatMap(v => { const aa = typeOf(table, v).aa; if (!aa || v.hp <= 0 || v.along < 0) return []; const p = vehiclePlace(battle, v); return [{ at: { x: p.x, y: p.y }, aa }]; }),
      tracers: viewDrawsAir ? [] : Object.entries(battle.gunsOn).flatMap(([vid, fid]) => { const v = battle.vehicles.find(w => w.id === vid), t = placed(fid); if (!v || !t) return []; const p = vehiclePlace(battle, v); return [{ from: { x: p.x, y: p.y }, ...t }]; }),
      missiles: viewDrawsAir ? [] : battle.shots.filter(m => battle.time - m.t < TRAIL_S).flatMap(m => { const f = flightOf(m.flight); const p = f ? flightAt(f, m.t) : null; return p && f ? [{ from: m.from, to: p, toZ: area.heightAt(p.x, p.y) + flightHeight(f, m.t), age: battle.time - m.t }] : []; }),
      smoke: viewDrawsAir ? [] : battle.flights.filter(f => (battle.airHp[f.asset] ?? 0) / (battle.fleet.find(a => a.id === f.asset)?.pass?.hp ?? 1) < 0.5).map(f => ({ track: Array.from({ length: 9 }, (_, k) => { const t = Math.max(f.t0, battle.time - k * 0.5), p = flightAt(f, t); return { x: p.x, y: p.y, z: area.heightAt(p.x, p.y) + flightHeight(f, t) - 5 }; }) })),
      drawingHeight: orders.isDrawing() ? asset().pass?.height ?? null : null,
      ringsWhileDrawing: viewDrawsAir && !pageFlags().ring,
      time: battle.time,
      groups: marksNow().enemy.group ? memos.groupsOf(parts.frames()) : undefined,
      inWorld: view.marks ? { isDrawing: !!orders.aim() } : undefined,
      picks: picksVehicle(weapon()),
      planes: battle.flights.map(f => { const p = drawnFlight(battle, f, battle.time, area.heightAt); return { x: p.x, y: p.y, z: p.z }; }),
      view: { w: innerWidth, h: innerHeight },
      outgoing: viewDrawsAir ? [] : [...memos.trails.values()].map(t => ({ track: t.pts.map(p => ({ x: p.x, y: p.y, z: p.z, age: battle.time - p.t })), head: t.ended === null ? t.pts[t.pts.length - 1]! : null, flash: t.ended !== null ? { ...t.pts[t.pts.length - 1]!, age: battle.time - t.ended } : null })),
    };
  };
  return (hud: HudModel, positions: readonly PositionPose[]): void => {
    // The next wave marked where it comes in (src/ui/waveSign.ts), not by the economy's chip: its road's way in.
    const wave = hud.next ? { ...hud.next, along: wayIn(battle.routes[waveRouteOf(battle)]?.pts) } : null;
    // The overlay: the economy's marks, then the marks
    // over the scene in the look of the style in use (src/ui/marks.ts), in one group: one glow, where the machine is
    // known to be strong (the look's rung, read as it moves).
    syncGfx();
    const scene = { ...ground, az: () => camera.az };
    waveBoard?.update({ ...scene, metresPerPx: p => view.metresPerPx(p) }, wave, performance.now() / 1000, view.marks, view.undrain ? { sat: view.undrain.sat.value, gain: view.undrain.gain.value } : undefined);
    // (No sum earned rising over the wreck: the money's counters drop into the shelf's tray and its DYMO strip is printed
    // again, with the coin's sound, src/ui/shelf/shelfEnds.ts. The owner, 2026-12-12: no symbol over the table that is not
    // in the world.)
    const metresPerPx = (q: { x: number; y: number; z: number }) => view.metresPerPx(q);
    // (The position drawn in the world where the view has marks (src/render/marks); off the screen, an arrow at its edge.)
    const positionsSvg = positions.filter(position => !position.isUnmarked).map(position => { const s = { ...position, time: battle.time, isInWorld: positionInWorld }; return view.marks ? positionMarks(view.marks, { ...ground, metresPerPx }, s) : positionSvg(ground, s); }).join('');
    if (view.marks && positions[0] && !positions[0].isUnmarked && wantsMarksSample()) mountMarksSample(view.marks, ground, positions[0]);
    // (The call aimed, worked out every frame on every view: its forecast is the HUD's loss to come.)
    const aim = orders.aim();
    if (view.marks) {
      const now = performance.now(), e = marksNow().enemy, inks = { enemy: e.rgb, gun: e.gun, missile: e.missile, side: e.sideHit, front: e.frontHit };
      const context = { ...ground, metresPerPx: (q: { x: number; y: number; z: number }) => view.metresPerPx(q), watch: () => watchBox(watch.partsOnScreen()) };
      // (A drop hits no vehicle: its call lights houses, not the columns' strips.)
      const drop = weapon().drop;
      // (Calling a drop: the roads' first stretch our teams will not fight on, src/ui/edgeBand.ts.)
      if (drop) mountEdgeBand(view.marks, battle, table);
      // (The projector's dust round the camera's target: the metres a px over the distance, the same everywhere.)
      const atZ = area.heightAt(camera.at.x, camera.at.y);
      dust?.draw(view.metresPerPx({ ...camera.at, z: atZ }) / Math.max(1, camera.dist), atZ, camera.at, camera.dist);
      // (A front mission: each side's zones round its units, under the rest: src/ui/frontZones.ts. A unit holds the
      // ground within half its gun's reach.)
      if (table.front && battle.front) {
        zones.draw(zoneUnitsOf(battle), battle.time, table.front.fire.range / 2);
        // (Our rear edge, where the hold is lost: the mission's line in our ink, red-orange where broken through,
        // src/ui/rearEdge.ts.)
        // (Where the front is lost at the border, the border instead, in black; the enemy's sources outlined and lettered,
        // src/ui/sourceInk.ts.)
        if (table.front.lose !== 'border') mountRearEdge(view.marks, battle);
        mountSourceInk(view.marks, battle, area.border, (inkAz ??= camera.az));
        // (Each enemy column still on its road that has chosen its stretch: its cue by its kind, src/rules/frontArrive.ts;
        // in a meeting before its line forms, the enemy's column closing on ours, src/rules/frontMeet.ts. Ours waits for
        // the arrows' green: `closingCuesOf(battle, 'ours')`.)
        // (No joining column's dashed arrow: the owner, 2026-12-10, "I don't want to see the red dashed arrow anymore".
        // A pincer's and a counter-attack's arrows stay.)
        mountColumnCues(view.marks, [...columnCuesOf(battle), ...closingCuesOf(battle, 'theirs')].filter(cue => cue.kind !== 'join'));
      }
      // The enemy's groups' bands under the rest (src/ui/groupMarks.ts), then the calls' patterns: the columns' ghosts
      // added after them lie over them, both whole.
      const picks = picksVehicle(weapon());
      mountGroupMarks(view.marks, context, memos.groupsOf(parts.frames()), marksNow(), picks, now);
      orders.world(view.marks);
      // (A weapon that picks a unit draws no ghosts where the units will be: while it picks, each unit it can pick has
      // a bullseye under it where it is now, src/ui/pickMarks.ts.)
      // (A gun's call, a missile's: each bullseye's steel plate, lit by where the rules say the hit would land on its
      // vehicle, src/rules/armour.ts; a bomb's or a shell's: none.)
      const ahead = columnsOf(battle, table, aim?.inS ?? columns.inS());
      columns.draw(view.marks, context, ahead, aim && !drop && !picks ? { ...columnAimOf(aim), sides: strafeSidesOf(aim, ahead, battle, weapon()) } : null, inks, now);
      // (Any other weapon in hand, the pointer over the map: a bullseye under each enemy vehicle standing in a front's
      // line in or near the call's impact zone (the owner's rule: src/ui/columnMarks.ts isBullseyeShown), where it is now;
      // its plate lit where the call would hit it.)
      if (aim && !drop && !picks) { const px = bullseyePx(innerHeight), line = lineUnitsNear(aim, battle, table, weapon(), (ca, p) => isBullseyeShown(ca, p, px, view.metresPerPx({ x: p.x, y: p.y, z: area.heightAt(p.x, p.y) }))); mountPickMarks(view.marks, context, line.units, inks, line.sides); }
      if (picks && (aim || orders.picked().length)) mountPickMarks(view.marks, context, pickUnitsOf(battle, table, weapon()), inks, guidedSidesOf(aim, battle, weapon()));
      if (aim && drop) mountDropMarks(view.marks, context, dropViewOf(aim, weapon(), battle, table, (k: number) => view.footprint?.(k) ?? null, area.heightAt));
      // The drop's ground while the C-130 is picked: warm near a free roof (its teams' glide less the scatter), fading in.
      fieldOn = fieldFaded(fieldOn, !!drop, now - (fieldAt || now));
      fieldAt = now;
      view.showField?.(fieldOn);
      if (drop && fieldOn > 0) view.marks.setField((table.spots ?? []).filter(sp => sp.kind === 'building' && isFree(battle, sp.id)), Math.max(0, drop.glide - weapon().scatter));
      heldMarks(view.marks, context, heldOf(battle, table, (k: number) => view.footprint?.(k) ?? null, area.heightAt));
      // A hovering aircraft's reach for its next call without a new pass (src/ui/hoverReach.ts).
      mountHoverReach(view.marks, battle, asset(), weapon(), marksNow().call.rgb);
      const threat = aim ? signThreatOf(aim, battle, table) : null;
      sign.draw(view.marks, context, threat, inks, now);
      // The aircraft being hit: the picked one shakes in its cut-out on the shelf, harder for a worse forecast (its tier
      // from the loss over what it has left; src/ui/shelf/hitShake.ts). No picture on the screen (the owner, 2026-12-12).
      const left = battle.airHp[asset().id] ?? asset().pass?.hp ?? 1;
      setHitForecast(threat && aim?.pass ? tierOf(aim.pass.loss, left) : null);
      // The calls' time rings, the cursor's ring last, over the rest.
      orders.over(view.marks);
      // What is off the screen: an arrow on the ground at its edge (the position and our aircraft in our blue, an enemy
      // column in play in theirs with how many still run), src/ui/edgeInk.ts.
      const edge = { ...ground, metresPerPx }, mid = camera.at;
      for (const position of positions) if (!position.isUnmarked) edgeArrow(view.marks, edge, mid, position, GEL_OURS_INK);
      for (const f of battle.flights) { const p = drawnFlight(battle, f, battle.time, area.heightAt); edgeArrow(view.marks, edge, mid, p, GEL_OURS_INK); }
      for (const w of hud.inPlay) edgeArrow(view.marks, edge, mid, w.at, GEL_THEIRS_INK, w.left);
    }
    overlay.innerHTML = `<svg>${marksDefs()}${marksGroup(`${positionsSvg}${threatSvg(ground, threatOf())}`)}</svg>`;
  };
}
