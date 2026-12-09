/**
 * What the chapter screen's presses and keys do (a video game's endless table, tableScreen.ts): on the chooser, a press
 * on an open chapter's dossier (or its number) rises its sand map, the dossiers sliding off; a locked one's is refused
 * (it shakes, the refusal sounds). Over a sand table, a sign (or a mission's number) zooms to its mission at once, its
 * panel opening, the other signs sinking (a locked one too: its stars and its enemies shown, its start refused); only
 * the gold start strip on the panel starts it, no key does (the owner, 2026-12-07); Escape, a right-click, the wheel
 * pulled back or a press beside the sign goes back over the table, then (Escape, a right-click or the chapter card's
 * index tab) the map sinks back to the chooser; a
 * shelf stand only over the whole table (units bought only then); a stand or a lens goes to the upgrade tree
 * (tableTree.ts), any other press with a tree up only drops it. Each pick is told to the outer loop once
 * (`reportPick`), which builds its world. `pressOf` is the press's choice, pure.
 *
 * @module
 */
import { emitStrike } from '../../contract/events';
import { bindKeys } from '../keymap';
import { tableKeys } from './tableKeys';
import { dossierPlaces, dossierPress, liftOf, slideOrder, TRIP } from './chooser';
import { chooserShot, focusOf, frameOf, overview } from './tableShots';
import { modelAt, nextOf, openMission, type TableParts } from './tableState';
import { isStarting } from '../../game/startup';

/** What a press does: on a lens or a stand (the tree's), drops the tree up, goes back over the table, a dossier on the
 * chooser, back to the chooser (the chapter card's tab), starts a mission, picks one, or nothing. */
type Press =
  | { kind: 'lens' } | { kind: 'stand'; offer: string } | { kind: 'dropTree' } | { kind: 'overTable' }
  | { kind: 'dossier'; k: number } | { kind: 'chooser' } | { kind: 'start'; id: string } | { kind: 'pick'; id: string } | { kind: 'none' };

/** What the press reads of the screen: on a move, a rise or a dive, a tree up, the view, the mission the camera is on
 * (its sign open), the one picked. */
interface PressState { busy: boolean; hasTree: boolean; view: 'table' | 'chooser'; focused: string | null; picked: string | null }

/** What a press on a hit area carrying `data` does (null: beside everything), the screen as `now` has it. */
export function pressOf(data: DOMStringMap | null, now: PressState): Press {
  if (now.busy) return { kind: 'none' };
  if (data?.lens) return { kind: 'lens' };
  // (Zoomed in, the shelf is out of the frame: a press there, like any beside the sign, goes back over the table.)
  if (data?.offer) return now.focused ? { kind: 'overTable' } : { kind: 'stand', offer: data.offer };
  // (With a tree up, any other press only drops it.)
  if (now.hasTree) return { kind: 'dropTree' };
  if (!data) return now.view === 'table' ? { kind: 'overTable' } : { kind: 'none' };
  if (data.chapter) return now.view === 'chooser' ? { kind: 'dossier', k: Number(data.chapter) } : { kind: 'none' };
  if (data.back) return now.view === 'table' ? { kind: 'chooser' } : { kind: 'none' };
  if (data.start) return data.start === now.focused ? { kind: 'start', id: data.start } : { kind: 'none' };
  if (data.goal) return { kind: 'none' };
  if (data.mission) return data.mission === now.focused ? { kind: 'none' } : { kind: 'pick', id: data.mission };
  return { kind: 'none' };
}

/** The presses and keys over the screen's parts `p`. */
export function createTableInput(p: TableParts) {
  const { st, camera } = p;
  const moveTo: TableParts['rig']['moveTo'] = (...a) => p.rig.moveTo(...a);
  /** Tells the outer loop the picked mission (its world built from then), once for each change. */
  const reportPick = () => {
    const picked = st.picked;
    if (!picked || picked === st.told) return;
    // (A mission on another place than the world laid in (Lübeck's BRIDGE, on its own patch): that world handed back at
    // once, before the outer loop frees it for the new place's (outerLoop.ts worldFor). Left laid in, the table drew the
    // freed world, washed out over the bay with a seam at its edge, and lit the lamp for a world not the mission's.)
    p.world.dropIfElsewhere(picked);
    st.told = picked;
    st.controls.pick(picked);
  };
  const tableView = () => overview(camera.aspect, 0, st.scene ? frameOf(st.scene) : undefined);
  /** Zooms to mission `id` (null: over the whole table): its sign opens, the others sink; an open one is picked (its
   * world built), a locked one only looked at. */
  const pick = (id: string | null) => {
    const scene = st.scene;
    if (!scene) return;
    const tile = id ? modelAt(st).missions.find(q => q.id === id) : undefined, t = id ? openMission(st, id) : undefined;
    st.picked = t?.id ?? st.picked;
    st.focused = tile?.id ?? null;
    if (st.kept && st.kept !== st.picked) st.kept = null;
    scene.focus(st.focused, st.nowS);
    scene.show(modelAt(st), st.picked, st.nowS);
    reportPick();
    st.view = 'table';
    moveTo(tile ? focusOf(scene, tile.id, camera.aspect) : tableView());
  };
  /** Over the whole table again: every sign standing, shut. */
  const overTable = () => { st.focused = null; st.kept = null; st.scene?.focus(null, st.nowS); moveTo(tableView()); };
  /** The rise or the sink of seat `k`'s sand table (`toMap`: up, the dossiers sliding off; else down, the dossiers
   * back), the camera moving with it, its sound told; `then` once it is over. */
  const trip = (k: number, toMap: boolean, then?: () => void) => {
    const room = st.room;
    if (!room) return;
    st.trip = true;
    emitStrike('strike:table', { move: toMap ? 'rise' : 'sink' });
    const order = slideOrder(dossierPlaces(st.seats.length));
    moveTo(toMap ? tableView() : chooserShot(camera.aspect), TRIP.s, u => { const l = liftOf(u, toMap, order); room.slide(l.out); room.lift(k, l.up); room.away(toMap ? u : 1 - u); }, () => {
      st.trip = false; st.view = toMap ? 'table' : 'chooser';
      then?.();
    });
  };
  /** Back to the chooser: the sand table sinks, the dossiers slide back; an unlocking kept for it played then. */
  const toChooser = (then?: () => void) => {
    if (st.view !== 'table' || st.trip || st.busy) return;
    st.focused = null; st.kept = null;
    st.scene?.focus(null, st.nowS);
    // (A world laid into the relief faded out as it sinks, handed back.)
    p.world.leave();
    trip(st.at, false, () => {
      const k = st.pendingUnlock;
      st.pendingUnlock = -1;
      if (k >= 0) p.seats.unlock(k, then); else then?.();
    });
  };
  /** Back over the table (from a mission), or back to the chooser (from over the table). */
  const back = () => {
    st.kept = null;
    if (st.view === 'table' && st.focused) { overTable(); return; }
    toChooser();
  };
  /** A press on seat `k`'s dossier: an open chapter's sand table rises (made first where it is not yet); a locked
   * one's or one to come's is refused, shaking (`isKey`: pressed by its number, the refusal's sound told too, a pointer
   * press sounds it itself). */
  const choose = (k: number, isKey = false) => {
    const r = dossierPress(k, st.seats, st.trip || st.busy || st.view !== 'chooser');
    if (r.kind === 'refuse') { st.room?.dossiers[k]?.refuse(st.nowS); if (isKey) emitStrike('strike:refused'); return; }
    if (r.kind !== 'open') return;
    st.trip = true;
    void p.seats.ensure(k).then(() => {
      if (k !== st.at || !st.scene) turnTo(k, false);
      st.focused = null; st.scene?.focus(null, st.nowS);
      // (Its mission told to the outer loop once it is up: the world's build, starting, held a frame of the rise.)
      trip(k, true, reportPick);
    });
  };
  /** Seat `k`'s chapter made the one in focus (its table built and set, its next mission picked, told to the outer loop
   * where `isTold`; a world laid into the table left faded out first). */
  const turnTo = (k: number, isTold = true) => {
    p.world.leave();
    st.at = k; st.kept = null;
    st.scene = p.seats.tableAt(k) ?? st.scene; st.sweep = p.seats.paintAt(k);
    st.sweep?.clear();
    st.picked = nextOf(st, k);
    st.scene?.show(modelAt(st), st.picked, st.nowS);
    if (isTold) reportPick();
    p.seats.rebuildHits();
  };
  /** Seat `k`'s unlocking: on the chooser at once, else once the sand table has sunk back to it. */
  const unlockAt = (k: number, then?: () => void) => {
    if (st.view === 'chooser' && !st.trip) { p.seats.unlock(k, then); return; }
    st.pendingUnlock = k;
    toChooser(then);
  };
  /** Starts mission `id`: at once when its world is ready and laid into the table; else its press kept (the lamp
   * blinks) until it is (the one-file build laid it in some 40 s after the table showed, and a Start before dived
   * through the old relief). */
  const start = (id: string) => {
    const t = openMission(st, id), { controls } = st;
    if (!st.scene || st.busy || st.trip || st.view !== 'table') return;
    if (!t) { st.scene.refuse(id, st.nowS); return; }
    if (st.picked !== id) pick(id);
    if (controls.isReady(id) && p.world.isLaidIn()) { void p.trips.play(id); return; }
    st.kept = id;
    controls.whenReady(id).then(p.world.laidIn).then(() => { if (st.kept === id && st.isDrawing && !st.busy) void p.trips.play(id); }, () => { if (st.kept === id) st.kept = null; });
  };
  /** A press on a hit area `hit` (null: beside everything). */
  const press = (hit: HTMLElement | null) => {
    const r = pressOf(hit?.dataset ?? null, { busy: st.busy || st.trip || isStarting(), hasTree: !!p.tree.at(), view: st.view, focused: st.focused, picked: st.picked });
    if (r.kind === 'lens') p.tree.pressLens(hit!);
    else if (r.kind === 'stand') p.tree.pressStand(r.offer);
    else if (r.kind === 'dropTree') p.tree.up(null);
    else if (r.kind === 'overTable') overTable();
    else if (r.kind === 'dossier') choose(r.k);
    else if (r.kind === 'chooser') toChooser();
    else if (r.kind === 'start') start(r.id);
    else if (r.kind === 'pick') pick(r.id);
  };
  /** The presses on the screen's `root` and its keys (tableKeys.ts) listened for. */
  const listen = () => {
    p.root.addEventListener('click', e => press((e.target as Element).closest<HTMLElement>('[data-start],[data-goal],[data-mission],[data-offer],[data-chapter],[data-back],[data-lens]')));
    // Back out of a mission, or (no sign zoomed, no tree up) back to the chooser: a right-click; out of a mission also the
    // wheel pulled back (toward the player).
    p.root.addEventListener('contextmenu', e => { e.preventDefault(); if (st.isDrawing && !isStarting() && !st.busy && !st.trip && st.view === 'table' && !p.tree.at()) back(); });
    p.root.addEventListener('wheel', e => { if (e.deltaY > 0 && st.isDrawing && !isStarting() && !st.busy && !st.trip && st.focused && st.view === 'table') back(); }, { passive: true });
    // A goal row under the pointer: its words shown on the panel (the only words on it).
    p.root.addEventListener('pointerover', e => {
      const goal = (e.target as Element).closest<HTMLElement>('[data-goal]');
      st.scene?.hover(goal?.dataset.mission ?? null, goal ? Number(goal.dataset.goal) : -1);
    });
    bindKeys('table', tableKeys({
      isLive: () => st.isDrawing && !isStarting() && !st.busy && !st.trip, view: () => st.view, hasTree: () => !!p.tree.at(), dropTree: () => p.tree.up(null), back,
      seatCount: () => st.seats.length, choose: k => choose(k, true), missions: () => modelAt(st).missions, pick,
    }));
  };
  return { reportPick, tableView, pick, overTable, back, toChooser, choose, unlockAt, start, press, listen };
}
