/**
 * The battle's marks each frame (a video game): the economy's and the
 * positions' marks, the enemy's groups' bands, the calls being drawn and in the air, the columns' ghosts, the pass's "!" with the aircraft being hit, and the threat to the aircraft (src/ui/threat.ts): in the
 * world where the view has marks (src/render/marks), else on the page's overlay. They draw the rules' state and the
 * orders' aim; they decide nothing (docs/HOUSE-RULES.md 1).
 *
 * @module
 */
import { flightAt, flightHeight } from '../rules/air';
import { picksVehicle } from '../rules/refusal';
import { typeOf, vehiclePlace } from '../rules/vehicles';
import type { PositionPose } from '../contract/snapshot';
import type { createColumnMarker } from '../ui/columnMarks';
import { bullseyePx, isBullseyeShown } from '../ui/columnMarks';
import { edgeArrow } from '../ui/edgeInk';
import { GEL_OURS_INK, GEL_THEIRS_INK, paintSheet } from '../render/marks/projector';
import { mountRearEdge } from '../ui/rearEdge';
import { createObjectiveInk } from '../ui/objectiveInk';
import type { ObjectivesPlan } from '../rules/objectives';
import { mountSourceInk } from '../ui/sourceInk';
import { zoneKeeper, zoneUnitsOf } from '../ui/frontZones';
import { banksBoxOf } from '../ui/zoneBanks';
import { banksAhead } from './layAhead';
import { mountColumnCues } from '../ui/columnCues';
import { columnCuesOf } from '../rules/frontArrive';
import { closingCuesOf } from '../rules/frontMeet';
import { mountGroupMarks } from '../ui/groupMarks';
import { setHitForecast, tierOf } from '../ui/shelf/hitShake';
import { mountHoverReach } from '../ui/hoverReach';
import { createReachLines } from '../ui/reachLines';
import { marksDefs, marksGroup, marksNow, syncGfx } from '../ui/marks';
import { mountMarksSample, wantsMarksSample } from '../ui/marksSample';
import { mountPickMarks } from '../ui/pickMarks';
import { positionSvg } from '../ui/position';
import { positionMarks } from '../ui/positionMarks';
import type { mountStopwatch } from '../ui/stopwatch';
import { threatSvg, TRAIL_S } from '../ui/threat';
import type { createThreatSign } from '../ui/threatSign';
import { columnAimOf, guidedSidesOf, pickUnitsOf, signThreatOf, strafeSidesOf, watchBox, lineUnitsNear } from './aimView';
import { pickedAsset, type BattleCtx, type Ground } from './battleCtx';
import type { BattleMemos } from './battleMemos';
import { columnsOf } from './columns';
import { predictedOf } from './velocities';
import type { Vehicle } from '../rules/state';
import { drawnFlight } from './drawnPass';
import type { HudModel } from './hudModel';
import type { createOrderPanel } from './orderPanel';
import { pageFlags } from './pageFlags';
import { createProjectorDust } from '../ui/projectorDust';
import { isAimPredicted } from '../ui/aimPrediction';

/** The battle's parts the marks draw with: the ground's projection, the page's overlay, the orders, the columns'
 * marks, the pass's "!" (and the picked aircraft's shake on the shelf), the stopwatch (kept clear), the memos, the frame's number,
 * whether the view draws the air itself and the position in the world. */
interface MarkParts {
  ground: Ground;
  overlay: HTMLElement;
  orders: ReturnType<typeof createOrderPanel>['orders'];
  columns: ReturnType<typeof createColumnMarker>;
  sign: ReturnType<typeof createThreatSign>;
  watch: ReturnType<typeof mountStopwatch>;
  memos: BattleMemos;
  frames(): number;
  viewDrawsAir: boolean;
  positionInWorld: boolean;
  /** The mission's objectives on the map (src/rules/objectives.ts; none outside a mission that names them). */
  objectives?: ObjectivesPlan;
  /** Objectives staged done or not over the rules' (the shot tools' pictures), null for the rules' own, false for
   * none drawn (the frame measured without them). */
  stagedObjectives(): readonly boolean[] | null | false;
}

/** The marks of the battle `ctx`, drawn with `parts`: each call draws one frame's, from its HUD's model `hud` and the
 * positions handed to the picture. */
export function marksDrawer(ctx: Pick<BattleCtx, 'battle' | 'table' | 'area' | 'view' | 'camera' | 'ui'>, parts: MarkParts) {
  const { battle, table, area, view, camera } = ctx, { ground, overlay, orders, columns, sign, watch, memos, viewDrawsAir, positionInWorld } = parts;
  const asset = () => pickedAsset(ctx), weapon = () => asset().weapon;
  /** The front as its units draw it: each side's zones (src/ui/frontZones.ts); none drawn in a battle without a front. */
  const fg = table.front?.ground, river = table.front && fg && area.rivers.length ? { rivers: area.rivers, bridges: fg.bridges ?? [], box: banksBoxOf(table.front, fg) } : undefined;
  // (Its banks' grid made ahead with the battle's laying, where it was: src/game/layAhead.ts.)
  const zones = zoneKeeper(view.marks && table.front ? { classAt: area.classAt, extent: area.extent, box: view.marks.gpu.box, river } : null, banksAhead());
  /** The ground's marks are the projector's light through its acetate sheet (src/render/marks/projector.ts): the sheet's
   * flaws drawn, and the dust in its beam (src/ui/projectorDust.ts). */
  if (view.marks) paintSheet();
  const dust = view.marks && view.props ? createProjectorDust(view.props) : null;
  /** The air defence's reach lines in Morse (src/ui/reachLines.ts), keeping their size's step. */
  const reachLines = createReachLines();
  /** The front's tanks' velocities measured from their movement, for their predictions (src/game/velocities.ts). */
  const velocities = memos.velocities;
  /** The camera's turn at the first frame (the opening view): the sources' letters are written upright to it, once. */
  let inkAz: number | undefined;
  /** The mission's objectives in felt tip (src/ui/objectiveInk.ts), their tags upright to the opening view: made at the
   * first frame. */
  let objectiveInk: ReturnType<typeof createObjectiveInk> | undefined;
  /** The sources an objective marks itself (its outline and tag in place of the source's letter). */
  const marked = new Set((parts.objectives?.marks ?? []).flatMap(o => (o.done === 'flattened' && o.source ? [o.source] : [])));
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
    // The overlay: the economy's marks, then the marks
    // over the scene in the look of the style in use (src/ui/marks.ts), in one group: one glow, where the machine is
    // known to be strong (the look's rung, read as it moves).
    syncGfx();
    // (No sum earned rising over the wreck: the money's counters drop into the shelf's tray and its DYMO strip is printed
    // again, with the coin's sound, src/ui/shelf/shelfEnds.ts. The owner, 2026-12-12: no symbol over the table that is not
    // in the world.)
    const metresPerPx = (q: { x: number; y: number; z: number }) => view.metresPerPx(q);
    // (The position drawn in the world where the view has marks (src/render/marks); off the screen, an arrow at its edge.)
    const positionsSvg = positions.filter(position => !position.isUnmarked).map(position => { const s = { ...position, time: battle.time, isInWorld: positionInWorld }; return view.marks ? positionMarks(view.marks, { ...ground, metresPerPx }, s) : positionSvg(ground, s); }).join('');
    if (view.marks && positions[0] && wantsMarksSample()) mountMarksSample(view.marks, ground, positions[0]);
    // (The call aimed, worked out every frame on every view: its forecast is the HUD's loss to come.)
    const aim = orders.aim();
    velocities.see(battle);
    if (view.marks) {
      const now = performance.now(), e = marksNow().enemy, inks = { enemy: e.rgb, gun: e.gun, missile: e.missile, side: e.sideHit, front: e.frontHit };
      const context = { ...ground, metresPerPx: (q: { x: number; y: number; z: number }) => view.metresPerPx(q), watch: () => watchBox(watch.partsOnScreen()) };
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
        // (The mission's objectives: arrows, outlines, stencil tags; done and threatened from the rules' state,
        // src/ui/objectiveInk.ts. Under the units' cues and the calls.)
        const staged = parts.stagedObjectives();
        if (staged !== false) (objectiveInk ??= createObjectiveInk(parts.objectives, (inkAz ??= camera.az))).draw(view.marks, battle, staged, now);
        mountSourceInk(view.marks, battle, area.border, (inkAz ??= camera.az), marked);
        // (Each enemy column still on its road that has chosen its stretch: its cue by its kind, src/rules/frontArrive.ts;
        // in a meeting before its line forms, the enemy's column closing on ours, src/rules/frontMeet.ts. Ours waits for
        // the arrows' green: `closingCuesOf(battle, 'ours')`.)
        // (No joining column's dashed arrow: the owner, 2026-12-10, "I don't want to see the red dashed arrow anymore".
        // A pincer's and a counter-attack's arrows stay.)
        mountColumnCues(view.marks, [...columnCuesOf(battle), ...closingCuesOf(battle, 'theirs')].filter(cue => cue.kind !== 'join'));
      }
      // (Every mission: each anti-aircraft vehicle's reach, a yellow line a gun's and a purple one a launcher's, thrown by
      // the projector at the rules' range, in Morse (AAA, SAM), src/ui/reachLines.ts.)
      reachLines.draw(view.marks, battle, view.metresPerPx({ ...camera.at, z: atZ }));
      // The enemy's groups' bands under the rest (src/ui/groupMarks.ts), then the calls' patterns: the columns' ghosts
      // added after them lie over them, both whole.
      const picks = picksVehicle(weapon());
      mountGroupMarks(view.marks, context, memos.groupsOf(parts.frames()), marksNow(), picks, now);
      orders.world(view.marks);
      // (A weapon that picks a unit draws no ghosts where the units will be: while it picks, each unit it can pick has
      // a bullseye under it where it is now, src/ui/pickMarks.ts.)
      // (A gun's call, a missile's: each bullseye's steel plate, lit by where the rules say the hit would land on its
      // vehicle, src/rules/armour.ts; a bomb's or a shell's: none.)
      // (AIM PREDICTION off on the ESC menu's OPTIONS: no strips or ghosts where the columns will be; no rule changes.)
      const ahead = columnsOf(battle, table, aim?.inS ?? columns.inS(), velocities.of);
      columns.draw(view.marks, context, ahead, aim && !picks && isAimPredicted() ? { ...columnAimOf(aim), sides: strafeSidesOf(aim, ahead, battle, weapon()) } : null, inks, now);
      // (Any other weapon in hand, the pointer over the map: each enemy vehicle in a front's line whose circle is in or
      // near the call's impact zone (the owner's rule: src/ui/columnMarks.ts isBullseyeShown) gets its prediction, the
      // circle where dead reckoning puts it at the impact (its velocity measured from its movement: src/game/velocities.ts),
      // on it while it holds still or with AIM PREDICTION off; its plate lit where the call would hit it.)
      if (aim && !picks) {
        const px = bullseyePx(innerHeight), inS = isAimPredicted() ? aim.inS : 0, predicted = (v: Vehicle) => predictedOf(battle, v, velocities.of, inS);
        const line = lineUnitsNear(aim, battle, table, weapon(), (ca, p) => isBullseyeShown(ca, p, px, view.metresPerPx({ x: p.x, y: p.y, z: area.heightAt(p.x, p.y) })), predicted);
        mountPickMarks(view.marks, context, line.units, inks, line.sides);
      }
      if (picks && (aim || orders.picked().length)) mountPickMarks(view.marks, context, pickUnitsOf(battle, table, weapon()), inks, guidedSidesOf(aim, battle, weapon()));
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
