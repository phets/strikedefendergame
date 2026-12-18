/**
 * What the case chooser's presses and keys do (a video game's chapter screen, tableScreen.ts; the owner, 2026-12-11):
 *
 * - **During the opening's first part** a click skips to its title frame (tableOpening.ts).
 * - **On the open case** the pointer over a mission's area inks its border a touch bolder; a press hatches that area
 *   with the friendly blue pen (the area hatched before wiped), picking its mission (its world built from then,
 *   told to the outer loop once), and pulls the wall's screen down with its briefing (tableBrief.ts), whose START
 *   starts it (the dive as before): a second press on the hatched area no longer does (but for a mission with no
 *   briefing yet: tableBrief.ts startsOnSecondPress). A locked mission's area does nothing. A press on a unit's DYMO
 *   label buys it when the money allows (the model drops into its cut-out); too dear, nothing happens. A digit hatches
 *   that mission and brings its briefing down.
 *
 * The pointer's area is found by its place: its ray met with the map's plane, thrown up the projector's light to the
 * slide, read there (missionSlide.ts `areaAt`). `pressOf` is the press's choice, pure.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { bindKeys } from '../keymap';
import { tableKeys } from './tableKeys';
import { modelAt, openMission, type TableParts } from './tableState';
import { isStarting } from '../../game/startup';
import { startsOnSecondPress } from './tableBrief';

/** What a press does: skips the opening's first part, buys a unit, picks (hatches) a mission and shows its briefing,
 * starts the hatched one (a mission with no briefing only: tableBrief.ts startsOnSecondPress), or nothing. */
type Press = { kind: 'skip' } | { kind: 'buy'; offer: string } | { kind: 'start'; id: string } | { kind: 'pick'; id: string } | { kind: 'none' };

/** What the press reads of the screen: the opening playing, a dive under way, the mission hatched. */
interface PressState { opening: boolean; busy: boolean; hatched: string | null }

/** What a press does on a label carrying `offer`, or over the area of mission `area` (null: none), the screen as `now`
 * has it, mission `area` open or not (`isOpen`). */
export function pressOf(offer: string | null, area: string | null, isOpen: boolean, now: PressState): Press {
  if (now.opening) return { kind: 'skip' };
  if (now.busy) return { kind: 'none' };
  if (offer) return { kind: 'buy', offer };
  if (!area || !isOpen) return { kind: 'none' };
  return area === now.hatched && startsOnSecondPress(area) ? { kind: 'start', id: area } : { kind: 'pick', id: area };
}

/** How long the pen takes to hatch an area, and to wipe the one before, s. */
const HATCH = { layS: 0.55, wipeS: 0.25 } as const;

/** The presses and keys over the screen's parts `p`. */
export function createTableInput(p: TableParts) {
  const { st, camera } = p;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(), hit = new THREE.Vector3();
  /** Tells the outer loop the picked mission (its world built from then), once for each change. */
  const reportPick = () => {
    const picked = st.picked;
    if (!picked || picked === st.told) return;
    p.world.dropIfElsewhere(picked);
    st.told = picked;
    st.controls.pick(picked);
  };
  /** The mission whose area lies under the screen point (x, y) px (null: none, or no slide yet). */
  const worldAt = new THREE.Vector3(), worldScale = new THREE.Vector3();
  const areaAt = (x: number, y: number): string | null => {
    const scene = st.scene, room = st.room, slide = scene?.slide;
    if (!scene || !room || !slide) return null;
    ndc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    // (The map's plane at its mean height: the relief stands low, the slide's areas are broad.)
    // (In the room's frame: the map stands in the case's base, its own place the base's.)
    scene.table.updateWorldMatrix(true, false);
    const at = scene.table.getWorldPosition(worldAt), mapY = at.y + scene.relief.top * scene.table.getWorldScale(worldScale).y * 0.4;
    plane.set(new THREE.Vector3(0, 1, 0), -mapY);
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    const [u, v] = room.projector.uvOf(hit.x, hit.y, hit.z, room.frames.chooser), k = slide.areaAt(u, v);
    for (const [id, s] of scene.sites) if (s.k === k) return id;
    return null;
  };
  /** Hatches mission `id`'s area (an open one; another hatched before is wiped), picking it. */
  const pick = (id: string) => {
    if (!openMission(st, id) || id === st.hatched || st.busy || st.view !== 'table') return;
    st.wiped = st.hatched; st.wipedAt = st.nowS;
    st.picked = st.hatched = id; st.hatchedAt = st.nowS;
    if (st.kept && st.kept !== id) st.kept = null;
    p.table.marks();
    reportPick();
  };
  /** Hatches mission `id`'s area and brings its briefing down (a press on its area, its digit). */
  const pickAndBrief = (id: string) => { pick(id); p.brief.show(id); };
  /** Starts mission `id`: at once when its world is ready and laid into the table; else its press kept until it is. */
  const start = (id: string) => {
    const t = openMission(st, id), { controls } = st;
    if (!st.scene || st.busy || st.view !== 'table' || !t) return;
    if (st.hatched !== id) pick(id);
    if (controls.isReady(id) && p.world.isLaidIn()) { void p.trips.play(id); return; }
    st.kept = id;
    controls.whenReady(id).then(p.world.laidIn).then(() => { if (st.kept === id && st.isDrawing && !st.busy) void p.trips.play(id); }, () => { if (st.kept === id) st.kept = null; });
  };
  /** Buys unit `offer` when the money allows (the model drops into its cut-out); too dear, nothing happens. The ops
   * room's UNITS sheet buys through it too (tableUnits.ts). */
  const buy = (offer: string) => {
    const next = st.controls.buy(offer, st.chapters[st.at]!.id);
    if (next) p.table.show(next);
  };
  /** A press at screen point (x, y) px on element `el`. */
  const press = (x: number, y: number, el: HTMLElement | null) => {
    const offer = el?.closest<HTMLElement>('[data-offer]')?.dataset.offer ?? null;
    const area = offer ? null : areaAt(x, y) ?? el?.closest<HTMLElement>('[data-mission]')?.dataset.mission ?? null;
    const r = pressOf(offer, area, !!(area && openMission(st, area)), { opening: st.view === 'opening', busy: st.busy || (isStarting() && st.view !== 'opening'), hatched: st.hatched });
    if (r.kind === 'skip') p.opening.skip();
    else if (r.kind === 'buy') buy(r.offer);
    else if (r.kind === 'start') start(r.id);
    else if (r.kind === 'pick') pickAndBrief(r.id);
  };
  /** The presses on the screen's `root`, the pointer over it and its keys (tableKeys.ts) listened for. */
  const listen = () => {
    p.root.addEventListener('click', e => press(e.clientX, e.clientY, e.target as HTMLElement));
    p.root.addEventListener('contextmenu', e => { e.preventDefault(); });
    p.root.addEventListener('pointermove', e => { st.hovered = st.view === 'table' && !st.busy ? areaAt(e.clientX, e.clientY) : null; });
    p.root.addEventListener('pointerleave', () => { st.hovered = null; });
    bindKeys('table', tableKeys({ isLive: () => st.isDrawing && st.view === 'table' && !st.busy, missions: () => modelAt(st).missions, pick: pickAndBrief, isMenuUp: () => isMenuUp(p) }));
  };
  /** The projector's hover and hatching set for now: the hovered area's border bolder, the picked area hatched as far
   * as the pen has got, the one wiped fading. */
  const showPicks = () => {
    const room = st.room, scene = st.scene;
    if (!room || !scene) return;
    const k = (id: string | null) => (id ? scene.sites.get(id)?.k ?? -1 : -1);
    const laid = Math.min(1, Math.max(0, (st.nowS - st.hatchedAt) / HATCH.layS)), left = 1 - Math.min(1, Math.max(0, (st.nowS - st.wipedAt) / HATCH.wipeS));
    room.projector.hover(st.view === 'table' ? k(st.hovered) : -1);
    room.projector.hatch(k(st.hatched), laid, left > 0 ? k(st.wiped) : -1, left);
  };
  return { reportPick, pick, pickAndBrief, start, buy, press, listen, showPicks, areaAt };
}

/** Whether the ESC menu is up (no digit picks a mission then): on the wall's screen; in the operations room, where the
 * list is the screen's rest (escMenu.ts docked), a sheet of it. */
function isMenuUp(p: TableParts): boolean {
  const menu = p.wall;
  if (!menu?.kind || menu.kind === 'brief') return false;
  return !p.st.room?.ops || p.frames.isMenuDeep();
}
