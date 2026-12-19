/**
 * The room (a video game's chapter screen; the owner's opening and case, 2026-12-11): a blue-grey Formica table in the
 * dark, lit only by an overhead projector out of the frame, throwing straight down (projector.ts), a faint light
 * bounced off unseen walls, a little dust in the beam (tableMotes.ts); the olive Zarges case on it (zarges.ts).
 *
 * - **The opening** (openingTimeline.ts gives its state; `stand` shows it): the FEZ GAMES slide pushed onto the
 *   projector's stage and off, the case dropped into the light, the year's slide on (1985 filling as the game loads),
 *   then off; the latches, the lid swung open flat behind the hinge, the projector zoomed in on the open case.
 * - **The chooser:** the chapter's map in the open lid, the mission slide over it, the foam tray in the base
 *   (tableScene.ts, laid in with `place`).
 *
 * Pure picture: the screen (tableScreen.ts) owns the camera, the presses and the time.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { steadyShadowPass } from '../../render/core/steadyShadowPass';
import { TABLE, type TableScene } from './tableScene';
import { formica } from './roomMaterials';
import { createProjector, type Frame, type Projector, type SlideKind } from './projector';
import { createTableMotes } from './tableMotes';
import { loadZarges, type ZargesCase } from './zarges';
import { ZARGES, zargesLayout, type ZargesLayout } from './zargesLayout';
import { paintWallTitle, type WallTitle } from './wallSlides';
import { waitNextFrame } from './relief';
import type { OpeningState } from './openingTimeline';
import specialElite from '../fonts/special-elite.woff?url';
import leroyLettering from '../fonts/leroy-lettering.woff?url';
import { slideFaceIn } from '../board/boardArt';
import { buildOpsRoom, isOpsRoom } from '../room/opsRoom';
import { mapTurnAbout, OPS_MAP_TURN } from './mapTurn';
import { bedUnder } from '../room/roomModules';
import { findScreens, type ScreenName } from '../room/roomScreens';
import { createRoomLights, type RoomLights } from '../room/roomLights';
import { loadBounce } from '../room/roomLightmap';
import { isLiveRoom, onOpsLayout, opsLayout, type OpsLayout } from '../room/opsLayout';
import { createLiveLights } from '../room/roomLiveLights';
import { createRoomAlive, type RoomAlive } from '../room/roomAlive';
import { reflectRebuilt } from '../room/roomEnvironment';
import type { BoardWorld } from '../board/whiteboard';

/** The table top's size, m: far past every edge of any view (the dark and the fog take it before its edges). */
const TOP_M = { w: 160, d: 90 } as const;
/** The dark round the light: the background's colour, and the fog's start and end, m from the camera. */
const DARK = { color: 0x07080a, fogFrom: 9, fogTo: 30 } as const;

/** The projector's lens over the table's top, m (out of every view's frame), and its light's strength. */
const LENS = { up: 6.5, power: 8 } as const;
/** The bounce off the unseen walls: a soft cool-neutral fill from above, darker from below. */
const BOUNCE = { sky: 0xb9c3cc, ground: 0x1e2226, power: 0.3 } as const;

/** The title's light: its middle's z and the lens's from the case's middle (shares of the case's depth, + toward the
 * viewer), and its depth over the lid's (raised to the lid's height). */
const TITLE_LIGHT = { z: -0.22, lens: 0.6, hz: 1.4 } as const;

/** The light's frames on the table's top (the light's picture on a raised thing is smaller, by the lens's height over
 * the table over its height over the thing): over the shut case (the opening's: the case and a margin of table), and
 * zoomed in over the open case (the chooser's: the map and the row, its corners out of the view's frame). Middles (x,
 * z) and half sizes (x, z), m, from the case's layout. */
function framesOf(L: ZargesLayout): { title: Frame; chooser: Frame } {
  const atLid = LENS.up / (LENS.up - ZARGES.baseH - ZARGES.lidH), atMap = LENS.up / (LENS.up - L.hingeY);
  return {
    // (The owner, 2026-12-11: "In the intro the light is too far down the screen, it should be further up." Over the
    // case's middle, the pool's spill fell past the case's foot to the screen's foot, and none showed above the lid:
    // the frame's middle moved back, the lens forward (over the case's front), so the lid's top still lands in the
    // light's middle and the pool on the table shows round the case evenly.)
    title: { x: 0, z: L.baseZ + TITLE_LIGHT.z * ZARGES.d, hx: (ZARGES.w / 2) * atLid * 1.3, hz: (ZARGES.d / 2) * atLid * TITLE_LIGHT.hz, lz: L.baseZ + TITLE_LIGHT.lens * ZARGES.d },
    chooser: { x: 0, z: L.hingeZ - (ZARGES.d - (L.rowFoot - L.hingeZ)) / 2, hx: (ZARGES.w / 2) * atMap * 1.12, hz: ((ZARGES.d + L.rowFoot - L.hingeZ) / 2) * atMap * 1.12 },
  };
}

/** The chooser's beam over the case's map, in widths of the map (the battle's projector light throws the same beam over
 * the world: src/render/look/projectorLamp.ts): the lens's height over the map, the light's middle from the map's middle
 * (x east, z toward the viewer: south), and the light's half sizes on the map (x, z). The map's level is the lid's rim
 * (its highest ground lies just under it). */
interface ChooserBeam { up: number; x: number; z: number; hx: number; hz: number }

/** The chooser's beam (framesOf's chooser frame, the lens over its middle) in widths of the case's map. */
export function chooserBeam(): ChooserBeam {
  const L = zargesLayout(0, TABLE.reliefZ), f = framesOf(L).chooser, mapW = Math.min(TABLE.relief, L.innerW - 0.06);
  // (The frame is laid on the table's top; on the map, nearer the lens, the light's picture is smaller.)
  const onMap = (LENS.up - L.hingeY) / LENS.up;
  return { up: (LENS.up - L.hingeY) / mapW, x: f.x / mapW, z: (f.z - L.lidZ) / mapW, hx: (f.hx * onMap) / mapW, hz: (f.hz * onMap) / mapW };
}

/** The game's title, lettered over 1985 on the opening's sheet on the wall's screen (the owner, 2026-12-12: "Open on the
 * wall"; the case's lid reads nothing projected any more). */
const GAME_TITLE = 'POINT ALPHA';

/** The room, built: its scene, and what the screen moves and reads. */
export interface Room {
  scene: THREE.Scene;
  /** The room's own lights (the projector's lamp, the bounce). */
  lights: readonly THREE.Light[];
  projector: Projector;
  zarges: ZargesCase;
  layout: ZargesLayout;
  frames: { title: Frame; chooser: Frame };
  /** Lays chapter table `t` into the case: its map in the lid, its foam tray in the base. */
  place(t: TableScene): void;
  /** Takes the chapter table laid in out of the case again (a map's switch), returned (null: none). */
  unplace(): TableScene | null;
  /** Shows the opening's state `s` (OPENED: the chooser), the mission slide pushed `missions` of the way on (0 to 1). */
  stand(s: OpeningState, missions: number): void;
  /** The opening's pictures for the screen on the wall behind the table (wallSlides.ts: FEZ GAMES, the game's title
   * over 1985): the case's lid carries no projected name or year any more (the owner, 2026-12-12). */
  readonly wall: WallTitle;
  /** The operations room's (`?room=ops`): its two screens' places for the boards (left the list, middle the sheet)
   * and its lights (src/ui/room/roomLights.ts); null: the case room. */
  readonly ops: { screens: Partial<Record<ScreenName, BoardWorld>>; lights: RoomLights; alive: RoomAlive } | null;
  /** The table's projector's lamp `on` of the way (0 off to 1: the ops room's opening switches it on), its beam's
   * motes with it. */
  tableLamp(on: number): void;
}

/** The operations room's table light: its rectangle over the map's well, a hair past its edges (the map's own edge
 * lit, the wooden rim round it in the room's dark: the mock-up R5). */
const OPS_POOL = 1.01;

/** The grey-box map table's parts (opsRoom.ts buildOpsBox, without the room's models), by name. */
const GREY_TABLE = /^map table (frame|bed|leg)$/;

/** The map table in the ops room `built` turned `turn` rad about the vertical through `pivot` (the map's middle): the
 * models' table's holder (roomModules.ts roomOf, standing at the map's middle) and the grey-box table's parts. */
function turnMapTable(built: THREE.Object3D, pivot: THREE.Vector3, turn: number): void {
  const up = new THREE.Vector3(0, 1, 0);
  built.traverse(o => {
    if (o.name === 'ops room map table') o.rotation.y += turn;
    else if (GREY_TABLE.test(o.name)) { o.position.sub(pivot).applyAxisAngle(up, turn).add(pivot); o.rotation.y += turn; }
  });
}

/** The room built: the table, the light and the case; the opening's slides painted (the year's behind the first
 * frames: `whenYear`). */
export async function buildRoom(shadows: boolean): Promise<Room> {
  const scene = new THREE.Scene();
  // (Its shadow pass's material keeps its version: src/render/core/steadyShadowPass.ts.)
  steadyShadowPass(scene);
  scene.background = new THREE.Color(DARK.color);
  scene.fog = new THREE.Fog(DARK.color, DARK.fogFrom, DARK.fogTo);
  const fill = new THREE.HemisphereLight(BOUNCE.sky, BOUNCE.ground, BOUNCE.power);
  const lamp = new THREE.SpotLight(0xffffff, LENS.power, 0, 0.9, 0, 0);
  lamp.castShadow = shadows; lamp.shadow.mapSize.set(2048, 2048); lamp.shadow.bias = -0.0006; lamp.shadow.camera.near = 1.2; lamp.shadow.camera.far = LENS.up + 1;
  lamp.position.set(0, TABLE.top + LENS.up, 0);
  scene.add(fill, lamp, lamp.target);
  const projector = createProjector(lamp, TABLE.top, isOpsRoom()), motes = createTableMotes(scene, TABLE.top);
  const top = new THREE.Mesh(new THREE.PlaneGeometry(TOP_M.w, TOP_M.d), formica(projector.inkShade()));
  top.rotation.x = -Math.PI / 2; top.position.y = TABLE.top; top.receiveShadow = true;
  scene.add(top);
  const L = zargesLayout(0, TABLE.reliefZ), frames = framesOf(L);
  projector.frame(frames.title); motes.frame(frames.title);
  const zarges = await loadZarges(L, TABLE.top);
  scene.add(zarges.group);
  // (`?room=ops`, the operations room: no case and no Formica top; the room (3D Models' and grey boxes) round the map, which
  // lies where the open case's lid holds it (its lid's frame at rest, open, kept in `mapHolder`).)
  let mapHolder: THREE.Group | null = null, ops: Room['ops'] = null;
  const foot: { y: number | null } = { y: null };
  if (isOpsRoom()) {
    zarges.drop(0, 0); zarges.lid(1); zarges.group.updateMatrixWorld(true);
    mapHolder = new THREE.Group();
    mapHolder.name = 'ops room map';
    // (The map as the open lid holds it, turned OPS_MAP_TURN about the vertical through its middle.)
    const pivot = new THREE.Vector3(0, 0, L.lidZ);
    mapHolder.matrixAutoUpdate = false; mapHolder.matrix.multiplyMatrices(mapTurnAbout(pivot, OPS_MAP_TURN), zarges.lidInner.matrixWorld);
    zarges.group.visible = false; top.visible = false;
    const built = await buildOpsRoom(L, TABLE.top);
    turnMapTable(built, pivot, OPS_MAP_TURN);
    scene.add(built, mapHolder);
    // (Live, `?room=ops&live=1`: the room's light real-time (roomLiveLights.ts), and the room rebuilt in place at each
    // change of its layout's file (opsLayout.ts), the page's state kept.)
    const isLive = isLiveRoom();
    // (Lit only by its three projectors: the old fill gone, no fog; the table's lamp thrown onto the map alone, the
    // screens' lights and the bounce over the room's own materials.)
    scene.remove(fill); scene.fog = null;
    const onMap = (LENS.up - L.hingeY) / LENS.up, pool: Frame = { x: 0, z: L.lidZ, hx: (L.innerW / 2) * OPS_POOL / onMap, hz: (L.innerD / 2) * OPS_POOL / onMap, turn: OPS_MAP_TURN };
    frames.title = pool; frames.chooser = pool;
    projector.frame(pool); motes.frame(pool);
    const mapAt = new THREE.Vector3(pool.x, TABLE.top + L.hingeY, pool.z);
    const mapHalf = Math.abs(Math.sin(OPS_MAP_TURN)) > 0.5 ? { x: L.innerD / 2, z: L.innerW / 2 } : { x: L.innerW / 2, z: L.innerD / 2 };
    const at: OpsAt = { scene, lamp, mapAt, mapHalf };
    ops = opsOf(built, at, await loadBounce(), opsLayout());
    if (isLive) liveRebuild({ scene, L, pivot, lamp, mapAt, ops, built, foot, at });
  }
  // (The wall sheets' two faces for the logo's and the title's sheets: else a fallback face is painted.)
  await slideFaceIn({ typed: specialElite, lettered: leroyLettering });
  await waitNextFrame();
  // (The opening's slides for the wall's screen, painted behind the olive screen.)
  const wall = paintWallTitle(GAME_TITLE);
  await waitNextFrame();
  return roomOf(scene, { lamp, fill, projector, motes, zarges, L, frames, wall, mapHolder, ops, foot });
}

/** Where the ops room stands: its scene, the table's lamp, the map's middle and its half sides on the room's plan, m. */
interface OpsAt { scene: THREE.Scene; lamp: THREE.SpotLight; mapAt: THREE.Vector3; mapHalf: { x: number; z: number } }

/** The ops room's screens, lights and life (roomAlive.ts) over the built room `built` at `at`: the baked bounce
 * `bounceMap` (null: none), and in the live mode its layout `live` (real-time light). */
function opsOf(built: THREE.Object3D, at: OpsAt, bounceMap: THREE.Texture | null, live: OpsLayout | null): NonNullable<Room['ops']> {
  const screens = findScreens(built), places = { ...(screens.left ? { left: screens.left.place } : {}), ...(screens.middle ? { middle: screens.middle.place } : {}) };
  const lights = createRoomLights(built, places, at.lamp, at.mapAt, bounceMap, live ? { lights: createLiveLights(built, live), bounce: live.liveLight.bounce } : undefined);
  const map = { mid: at.mapAt.clone(), halfA: new THREE.Vector3(at.mapHalf.x, 0, 0), halfB: new THREE.Vector3(0, 0, at.mapHalf.z) };
  const alive = createRoomAlive({ scene: at.scene, room: built, lights: lights.own, map, tableLens: at.lamp.position, ...(places.middle ? { screen: places.middle } : {}) });
  return { screens, lights, alive };
}

/** What the live mode's rebuild works on: the scene, the case's layout, the map's turn's pivot, the table's lamp, the
 * map's middle, the room's screens and lights (changed in place: the frames and the screen's board hold them), the room
 * built now, and the relief's foot (the bed's level). */
interface LiveParts { scene: THREE.Scene; L: ZargesLayout; pivot: THREE.Vector3; lamp: THREE.SpotLight; mapAt: THREE.Vector3; ops: NonNullable<Room['ops']>; built: THREE.Object3D; foot: { y: number | null }; at: OpsAt }

/** The live mode's rebuild (`?room=ops&live=1`): at each new layout (opsLayout.ts, the dev server's hot update) the room
 * built again from it and put in the old one's place, its screens' places and its lights swapped in place, one at a
 * time. */
function liveRebuild(lp: LiveParts): void {
  let queue = Promise.resolve();
  onOpsLayout(lay => {
    queue = queue.then(async () => {
      const t0 = performance.now(), built = await buildOpsRoom(lp.L, TABLE.top, lay);
      turnMapTable(built, lp.pivot, OPS_MAP_TURN);
      lp.scene.remove(lp.built);
      lp.built.traverse(o => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose(); });
      lp.scene.add(built); lp.built = built;
      if (lp.foot.y !== null) bedUnder(lp.scene, lp.foot.y);
      lp.ops.alive.dispose();
      const next = opsOf(built, lp.at, await loadBounce(), lay), was = lp.ops.lights;
      // (The screen's board holds its place's object: the new place copied into it.)
      for (const k of ['left', 'middle'] as const) { const old = lp.ops.screens[k], now = next.screens[k]; if (old && now) Object.assign(old, now); }
      Object.assign(lp.ops, { lights: next.lights, alive: next.alive });
      // (Its new materials given the room's reflections, the room captured again: roomEnvironment.ts.)
      reflectRebuilt(built);
      was.dispose();
      console.info(`ops room live: layout rebuilt in ${Math.round(performance.now() - t0)} ms`);
    }).catch(e => { console.warn(`ops room live: the rebuild failed: ${String(e)}`); });
  });
}

/** What the room's moves work on. */
interface Parts { lamp: THREE.SpotLight; fill: THREE.HemisphereLight; projector: Projector; motes: ReturnType<typeof createTableMotes>; zarges: ZargesCase; L: ZargesLayout; frames: { title: Frame; chooser: Frame }; wall: WallTitle;
  /** The operations room's map holder (`?room=ops`): the map laid there, no case; null: the case. */
  mapHolder: THREE.Group | null;
  ops: Room['ops'];
  /** The relief's foot, world y, once a map is laid (the bed set under it; the live mode's rebuild sets it again). */
  foot: { y: number | null } }

/** A frame `u` of the way from `a` to `b`. */
const frameBetween = (a: Frame, b: Frame, u: number): Frame => ({ x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, hx: a.hx + (b.hx - a.hx) * u, hz: a.hz + (b.hz - a.hz) * u, lz: (a.lz ?? a.z) + ((b.lz ?? b.z) - (a.lz ?? a.z)) * u, turn: (a.turn ?? 0) + ((b.turn ?? 0) - (a.turn ?? 0)) * u });

/** The room's moves over `scene` and its parts `p`. */
function roomOf(scene: THREE.Scene, p: Parts): Room {
  let on: SlideKind = 'none', table: TableScene | null = null, zoom = -1, missionBytes: Uint8Array | null = null;
  /** Slide `kind` put on the stage (its picture written and taken up once). */
  const put = (kind: SlideKind) => {
    if (kind === on) return;
    if (kind === 'missions' && !missionBytes && table?.slide) missionBytes = table.slide.bytes;
    const picture = kind === 'missions' ? missionBytes : null;
    on = picture || kind === 'none' ? kind : 'none';
    p.projector.slideShown(on, picture ?? undefined);
  };
  return {
    scene, lights: p.ops ? [p.lamp, ...p.ops.lights.own] : [p.lamp, p.fill], projector: p.projector, zarges: p.zarges, layout: p.L, frames: p.frames, wall: p.wall, ops: p.ops,
    tableLamp(on) {
      // (Its intensity only: the lights the materials were built with stay the same, no pipeline made again.)
      // (The ops room's dust in the table's beam drifts: roomAlive.ts; the case room's still motes off there.)
      p.lamp.intensity = LENS.power * on; p.motes.lamp(p.ops ? 0 : on);
    },
    place(t) {
      table = t; missionBytes = t.slide?.bytes ?? null;
      // (The operations room: the map alone, on its table; the units' tray is P9's, on the middle screen.)
      if (p.mapHolder) {
        p.mapHolder.add(t.lidPart);
        // (The map table's well bed set just under the relief's lowest ground, its foot: none of the low ground covered.)
        t.lidPart.updateWorldMatrix(true, true);
        p.foot.y = t.relief.mesh.getWorldPosition(new THREE.Vector3()).y;
        bedUnder(scene, p.foot.y);
      }
      else { p.zarges.lidInner.add(t.lidPart); p.zarges.baseInner.add(t.basePart); }
      // (Its layer sent now, while the case is shut or the olive screen up: not as the slide goes on.)
      if (missionBytes) { p.projector.slideShown('missions', missionBytes); p.projector.slideShown(on); }
      if (on === 'missions') { on = 'none'; put('missions'); }
    },
    unplace() {
      const t = table;
      if (!t) return null;
      t.lidPart.removeFromParent(); t.basePart.removeFromParent();
      table = null; missionBytes = null;
      if (on === 'missions') put('none');
      return t;
    },
    stand(s, missions) {
      if (!p.mapHolder) {
        p.zarges.drop(s.caseUp, s.caseRock);
        p.zarges.latches(s.latches);
        p.zarges.lid(s.lid);
      }
      // (The light zoomed in over the open case as the camera eases in.)
      if (s.camera !== zoom) {
        zoom = s.camera;
        const f = frameBetween(p.frames.title, p.frames.chooser, s.camera);
        p.projector.frame(f); p.motes.frame(f);
      }
      // (The opening's logo and title are on the wall's screen now: the case's light carries only the mission slide.)
      if (missions > 0 && table?.slide) { put('missions'); p.projector.push(missions, 0); }
      else { put('none'); p.projector.push(0, 0); }
    },
  };
}
