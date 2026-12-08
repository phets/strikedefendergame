/**
 * What the chapter screen's presses and keys do (a video game's map room of sand tables, tableScreen.ts): a sign
 * (or a mission's number) zooms to its mission at once, its panel opening, the other signs sinking (a locked one too:
 * its stars and its enemies shown, its start refused); only the gold start strip on the panel starts it, no key does
 * (the owner, 2026-12-07); Escape, a right-click, the wheel pulled back or a press beside the sign goes back over the
 * table, then (Escape, a press beside) out to the room; a shelf stand only over the whole table (units bought only
 * then); in the room a table (or its number) goes to it; a stand or a lens goes to the upgrade tree (tableTree.ts), any
 * other press with a tree up only drops it. Each pick is told to the outer loop once (`reportPick`), which builds its
 * world. `pressOf` is the press's choice, pure.
 *
 * @module
 */
import { bindKeys } from '../keymap';
import { tableKeys } from './tableKeys';
import { focusOf, frameOf, overview, ROOM_S, roomShot, seatShot } from './tableShots';
import { modelAt, nextOf, openMission, type TableParts } from './tableState';

/** What a press does: on a lens or a stand (the tree's), drops the tree up, goes back over the table, back out of a
 * seat, to a seat, starts a mission, picks one, or nothing. */
type Press =
  | { kind: 'lens' } | { kind: 'stand'; offer: string } | { kind: 'dropTree' } | { kind: 'overTable' } | { kind: 'back' }
  | { kind: 'seat'; k: number } | { kind: 'start'; id: string } | { kind: 'pick'; id: string } | { kind: 'none' };

/** What the press reads of the screen: on a move or a dive, a tree up, the view, the mission the camera is on (its sign
 * open), the one picked. */
interface PressState { busy: boolean; hasTree: boolean; view: 'table' | 'room' | 'seat'; focused: string | null; picked: string | null }

/** What a press on a hit area carrying `data` does (null: beside everything), the screen as `now` has it. */
export function pressOf(data: DOMStringMap | null, now: PressState): Press {
  if (now.busy) return { kind: 'none' };
  if (data?.lens) return { kind: 'lens' };
  // (Zoomed in, the shelf is out of the frame: a press there, like any beside the sign, goes back over the table.)
  if (data?.offer) return now.focused ? { kind: 'overTable' } : { kind: 'stand', offer: data.offer };
  // (With a tree up, any other press only drops it.)
  if (now.hasTree) return { kind: 'dropTree' };
  if (!data) return now.view === 'table' ? { kind: 'overTable' } : now.view === 'seat' ? { kind: 'back' } : { kind: 'none' };
  if (data.chapter) return { kind: 'seat', k: Number(data.chapter) };
  if (data.start) return data.start === now.focused ? { kind: 'start', id: data.start } : { kind: 'none' };
  if (data.goal) return { kind: 'none' };
  if (data.mission) return data.mission === now.focused ? { kind: 'none' } : { kind: 'pick', id: data.mission };
  return { kind: 'none' };
}

/** The presses and keys over the screen's parts `p`. */
export function createTableInput(p: TableParts) {
  const { st, camera } = p;
  /** The seat the camera waits at for its table to be made, -1 none. */
  let awaited = -1;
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
  const tableView = () => overview(camera.aspect, st.room?.x(st.at) ?? 0, st.scene ? frameOf(st.scene) : undefined);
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
  /** Back over the table (from a mission), or out to the room (from over the table). */
  const back = () => {
    st.kept = null;
    if (st.view === 'table' && st.focused) { overTable(); return; }
    if (st.view === 'table' || st.view === 'seat') {
      st.view = 'room'; st.focused = null; awaited = -1;
      if (st.room) moveTo(roomShot(st.room, st.seats.length, camera.aspect), ROOM_S);
      // (The room shows every seat: the tables not made yet made now, one after another, their lumps till then.)
      void p.seats.ensureAll();
    }
  };
  /** Goes to seat `k`'s table from the room: an open chapter's becomes the full table; a locked one's is looked at. */
  const toSeat = (k: number) => {
    const q = st.seats[k], room = st.room;
    if (!room || !q || st.busy) return;
    if (q.state !== 'open') { st.view = 'seat'; awaited = -1; moveTo(seatShot(room, k), ROOM_S); void p.seats.ensure(k); return; }
    // (Its table not made yet: the camera goes to its seat (its lump) at once, and on to the table once it is made, if
    // the player is still there.)
    if (!p.seats.tableAt(k)) {
      st.view = 'seat'; awaited = k;
      moveTo(seatShot(room, k), ROOM_S);
      void p.seats.ensure(k).then(() => { if (awaited === k && st.view === 'seat') { awaited = -1; toSeat(k); } });
      return;
    }
    st.view = 'table'; st.focused = null;
    if (k !== st.at) turnTo(k);
    moveTo(overview(camera.aspect, room.x(k), st.scene ? frameOf(st.scene) : undefined), ROOM_S);
  };
  /** Seat `k`'s table made the one in focus. (Its table stands there already, laid out as in focus, its next mission
   * picked: only the camera moves, the shadow lamp handed over on the way, a world laid into the table left faded out
   * first.) */
  const turnTo = (k: number) => {
    p.world.leave();
    st.at = k; st.kept = null;
    st.scene = p.seats.tableAt(k) ?? st.scene; st.sweep = p.seats.paintAt(k);
    st.sweep?.clear();
    st.picked = nextOf(st, k);
    st.scene?.show(modelAt(st), st.picked, st.nowS);
    reportPick();
    st.room?.focus(k, st.nowS);
    p.seats.rebuildHits();
  };
  /** Starts mission `id`: at once when its world is ready and laid into the table; else its press kept (the lamp
   * blinks) until it is (the one-file build laid it in some 40 s after the table showed, and a Start before dived
   * through the old relief). */
  const start = (id: string) => {
    const t = openMission(st, id), { controls } = st;
    if (!st.scene || st.busy || st.view !== 'table') return;
    if (!t) { st.scene.refuse(id, st.nowS); return; }
    if (st.picked !== id) pick(id);
    if (controls.isReady(id) && p.world.isLaidIn()) { void p.trips.play(id); return; }
    st.kept = id;
    controls.whenReady(id).then(p.world.laidIn).then(() => { if (st.kept === id && st.isDrawing && !st.busy) void p.trips.play(id); }, () => { if (st.kept === id) st.kept = null; });
  };
  /** A press on a hit area `hit` (null: beside everything). */
  const press = (hit: HTMLElement | null) => {
    const r = pressOf(hit?.dataset ?? null, { busy: st.busy, hasTree: !!p.tree.at(), view: st.view, focused: st.focused, picked: st.picked });
    if (r.kind === 'lens') p.tree.pressLens(hit!);
    else if (r.kind === 'stand') p.tree.pressStand(r.offer);
    else if (r.kind === 'dropTree') p.tree.up(null);
    else if (r.kind === 'overTable') overTable();
    else if (r.kind === 'back') back();
    else if (r.kind === 'seat') toSeat(r.k);
    else if (r.kind === 'start') start(r.id);
    else if (r.kind === 'pick') pick(r.id);
  };
  /** The presses on the screen's `root` and its keys (tableKeys.ts) listened for. */
  const listen = () => {
    p.root.addEventListener('click', e => press((e.target as Element).closest<HTMLElement>('[data-start],[data-goal],[data-mission],[data-offer],[data-chapter],[data-lens]')));
    // Back out of a mission: a right-click, or the wheel pulled back (toward the player).
    p.root.addEventListener('contextmenu', e => { e.preventDefault(); if (st.isDrawing && !st.busy && st.focused) back(); });
    p.root.addEventListener('wheel', e => { if (e.deltaY > 0 && st.isDrawing && !st.busy && st.focused && st.view === 'table') back(); }, { passive: true });
    // A goal row under the pointer: its words shown on the panel (the only words on it).
    p.root.addEventListener('pointerover', e => {
      const goal = (e.target as Element).closest<HTMLElement>('[data-goal]');
      st.scene?.hover(goal?.dataset.mission ?? null, goal ? Number(goal.dataset.goal) : -1);
    });
    bindKeys('table', tableKeys({
      isLive: () => st.isDrawing && !st.busy, view: () => st.view, hasTree: () => !!p.tree.at(), dropTree: () => p.tree.up(null), back,
      seatCount: () => st.seats.length, toSeat, missions: () => modelAt(st).missions, pick,
    }));
  };
  return { reportPick, tableView, pick, overTable, back, toSeat, start, press, listen };
}
