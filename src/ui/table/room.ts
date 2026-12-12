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
import { paintLogoSlide, paintNameSlide, paintYearSlide, slideBytes, stencilFaceIn } from './slideArt';
import { waitNextFrame } from './relief';
import type { OpeningState } from './openingTimeline';
import sairaStencil from '../fonts/saira-stencil.woff2?url';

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

/** The year on the shut case's lid: its middle's z (a share of the case's depth from its middle, toward the viewer),
 * its width (a share of the case's). */
const YEAR = { z: 0.17, w: 0.3 } as const;
/** The game's title, on the shut case in the opening (the owner, 2026-12-12: "the lid reads point alpha when the game
 * starts"), above 1985: the year's slide's. */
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
  /** Chapter name `name`'s slide painted and sent (its layer: a still moment), unless it is the one painted. */
  nameSlide(name: string): void;
  /** The name's slide painted last (null: none). */
  readonly nameOn: string | null;
  /** The name's slide on the stage `push` of the way (0 off), turned `turn` rad (a map's switch: after `stand`). */
  showName(push: number, turn: number): void;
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
  const projector = createProjector(lamp, TABLE.top), motes = createTableMotes(scene, TABLE.top);
  const top = new THREE.Mesh(new THREE.PlaneGeometry(TOP_M.w, TOP_M.d), formica(projector.inkShade()));
  top.rotation.x = -Math.PI / 2; top.position.y = TABLE.top; top.receiveShadow = true;
  scene.add(top);
  const L = zargesLayout(0, TABLE.reliefZ), frames = framesOf(L);
  projector.frame(frames.title); motes.frame(frames.title);
  const zarges = await loadZarges(L, TABLE.top);
  scene.add(zarges.group);
  await stencilFaceIn(sairaStencil);
  await waitNextFrame();
  // (The logo about 40 % of the light's width, as the approved mock-up.)
  const logo = slideBytes(paintLogoSlide([0.5, 0.5], 0.78), true);
  projector.slideShown('logo', logo);
  await waitNextFrame();
  // (The year's place on the slide: where the shut lid's middle line lands in the opening's light; the case's name's:
  // where the lid's stencil area lands, POINT ALPHA's size as the spray had it, across 0.88 of the area.)
  const lidTop = TABLE.top + ZARGES.baseH + ZARGES.lidH, [yu, yv] = projector.uvOf(0, lidTop, L.baseZ + ZARGES.d * YEAR.z, frames.title);
  const [au] = projector.uvOf(-ZARGES.w * YEAR.w / 2, lidTop, L.baseZ, frames.title), [bu] = projector.uvOf(ZARGES.w * YEAR.w / 2, lidTop, L.baseZ, frames.title);
  const A = zarges.nameArea;
  projector.lettersAbove(Math.min(lidTop, A.y));
  const [nu, nv] = projector.uvOf(A.x, lidTop, A.z, frames.title);
  const [n0] = projector.uvOf(A.x - A.w * 0.44, lidTop, A.z, frames.title), [n1] = projector.uvOf(A.x + A.w * 0.44, lidTop, A.z, frames.title);
  const name = { at: [nu, nv] as const, width: n1 - n0 };
  const year = slideBytes(paintYearSlide([yu, yv], bu - au, { text: GAME_TITLE, ...name }), false);
  // (The year's layer written now, sent with the room's textures behind the olive screen; the logo's back on.)
  projector.slideShown('year', year); projector.slideShown('logo', logo);
  return roomOf(scene, { lamp, fill, projector, motes, zarges, L, frames, logo, year, nameOf: text => slideBytes(paintNameSlide({ text, ...name }), false) });
}

/** What the room's moves work on. */
interface Parts { lamp: THREE.SpotLight; fill: THREE.HemisphereLight; projector: Projector; motes: ReturnType<typeof createTableMotes>; zarges: ZargesCase; L: ZargesLayout; frames: { title: Frame; chooser: Frame }; logo: Uint8Array; year: Uint8Array; nameOf: (name: string) => Uint8Array }

/** A frame `u` of the way from `a` to `b`. */
const frameBetween = (a: Frame, b: Frame, u: number): Frame => ({ x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, hx: a.hx + (b.hx - a.hx) * u, hz: a.hz + (b.hz - a.hz) * u, lz: (a.lz ?? a.z) + ((b.lz ?? b.z) - (a.lz ?? a.z)) * u });

/** The room's moves over `scene` and its parts `p`. */
function roomOf(scene: THREE.Scene, p: Parts): Room {
  let on: SlideKind = 'logo', table: TableScene | null = null, zoom = -1, missionBytes: Uint8Array | null = null;
  /** The chapter name's slide (a map's switch) and its name (null: none painted). */
  let nameBytes: Uint8Array | null = null, nameOn: string | null = null;
  /** Whether the logo slide has been on: once it is off again, the year's is put on the stage. */
  let hasLogoShown = false;
  /** Slide `kind` put on the stage (its picture written and taken up once). */
  const put = (kind: SlideKind) => {
    if (kind === on) return;
    if (kind === 'missions' && !missionBytes && table?.slide) missionBytes = table.slide.bytes;
    const picture = kind === 'logo' ? p.logo : kind === 'year' ? p.year : kind === 'missions' ? missionBytes : kind === 'name' ? nameBytes : null;
    on = picture || kind === 'none' ? kind : 'none';
    p.projector.slideShown(on, picture ?? undefined);
  };
  return {
    scene, lights: [p.lamp, p.fill], projector: p.projector, zarges: p.zarges, layout: p.L, frames: p.frames,
    place(t) {
      table = t; missionBytes = t.slide?.bytes ?? null;
      p.zarges.lidInner.add(t.lidPart); p.zarges.baseInner.add(t.basePart);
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
    nameSlide(name) {
      if (name === nameOn) return;
      // (Painted and its layer sent at once (the slide off the stage: a still moment); the stage's kind kept.)
      nameBytes = p.nameOf(name); nameOn = name;
      p.projector.slideShown('name', nameBytes); p.projector.slideShown(on);
    },
    get nameOn() { return nameOn; },
    showName(push, turn) {
      if (push <= 0 || !nameBytes) return;
      put('name'); p.projector.push(push, turn);
    },
    stand(s, missions) {
      p.zarges.drop(s.caseUp, s.caseRock);
      p.zarges.latches(s.latches);
      p.zarges.lid(s.lid);
      // (The light zoomed in over the open case as the camera eases in.)
      if (s.camera !== zoom) {
        zoom = s.camera;
        const f = frameBetween(p.frames.title, p.frames.chooser, s.camera);
        p.projector.frame(f); p.motes.frame(f);
      }
      p.projector.fill(s.fill, s.trace);
      if (s.logo > 0) hasLogoShown = true;
      if (s.logo > 0 || (!hasLogoShown && !Number.isFinite(s.caseUp))) { put('logo'); p.projector.push(s.logo, s.logoTurn); }
      else if (s.year > 0 || (s.lid <= 0 && s.latches < 1)) { put('year'); p.projector.push(s.year, s.yearTurn); }
      else if (missions > 0 && table?.slide) { put('missions'); p.projector.push(missions, 0); }
      else { put('none'); p.projector.push(0, 0); }
    },
  };
}
