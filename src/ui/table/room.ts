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
import { paintLogoSlide, paintYearSlide, slideBytes, stencilFaceIn } from './slideArt';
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

/** The light's frames on the table's top (the light's picture on a raised thing is smaller, by the lens's height over
 * the table over its height over the thing): over the shut case (the opening's: the case and a margin of table), and
 * zoomed in over the open case (the chooser's: the map and the row, its corners out of the view's frame). Middles (x,
 * z) and half sizes (x, z), m, from the case's layout. */
function framesOf(L: ZargesLayout): { title: Frame; chooser: Frame } {
  const atLid = LENS.up / (LENS.up - ZARGES.baseH - ZARGES.lidH), atMap = LENS.up / (LENS.up - L.hingeY);
  return {
    title: { x: 0, z: L.baseZ, hx: (ZARGES.w / 2) * atLid * 1.3, hz: (ZARGES.d / 2) * atLid * 1.35 },
    chooser: { x: 0, z: L.hingeZ - (ZARGES.d - (L.rowFoot - L.hingeZ)) / 2, hx: (ZARGES.w / 2) * atMap * 1.12, hz: ((ZARGES.d + L.rowFoot - L.hingeZ) / 2) * atMap * 1.12 },
  };
}

/** The year on the shut case's lid: its middle's z (a share of the case's depth from its middle, toward the viewer),
 * its width (a share of the case's). */
const YEAR = { z: 0.17, w: 0.3 } as const;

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
  /** The lamp's shadow matrices brought up to date (each frame, before the draw): three reads the light's picture
   * through them, and only a drawn shadow map updates them; stale, the picture fell outside them and the slide never
   * reached the case's lid. */
  keepLight(): void;
  /** Shows the opening's state `s` (OPENED: the chooser), the mission slide pushed `missions` of the way on (0 to 1). */
  stand(s: OpeningState, missions: number): void;
}

/** The room built: the table, the light and the case; the opening's slides painted (the year's behind the first
 * frames: `whenYear`). */
export async function buildRoom(shadows: boolean): Promise<Room> {
  const scene = new THREE.Scene();
  // (Its shadow pass's material keeps its version: src/render/core/steadyShadowPass.ts.)
  steadyShadowPass(scene);
  scene.background = new THREE.Color(DARK.color);
  scene.fog = new THREE.Fog(DARK.color, DARK.fogFrom, DARK.fogTo);
  const top = new THREE.Mesh(new THREE.PlaneGeometry(TOP_M.w, TOP_M.d), formica());
  top.rotation.x = -Math.PI / 2; top.position.y = TABLE.top; top.receiveShadow = true;
  scene.add(top);
  const fill = new THREE.HemisphereLight(BOUNCE.sky, BOUNCE.ground, BOUNCE.power);
  const lamp = new THREE.SpotLight(0xffffff, LENS.power, 0, 0.9, 0, 0);
  lamp.castShadow = shadows; lamp.shadow.mapSize.set(2048, 2048); lamp.shadow.bias = -0.0006; lamp.shadow.camera.near = 1.2; lamp.shadow.camera.far = LENS.up + 1;
  scene.add(fill, lamp, lamp.target);
  const projector = createProjector(lamp, TABLE.top), motes = createTableMotes(scene, TABLE.top);
  const L = zargesLayout(0, TABLE.reliefZ), frames = framesOf(L);
  // (The lens over the middle between the two frames, where it stays: projector.ts aim.)
  projector.aim(new THREE.Vector3(0, TABLE.top + LENS.up, (frames.title.z + frames.chooser.z) / 2), [frames.title, frames.chooser], ZARGES.baseH + ZARGES.lidH);
  projector.frame(frames.title); motes.frame(frames.title);
  const zarges = await loadZarges(L, TABLE.top);
  scene.add(zarges.group);
  await stencilFaceIn(sairaStencil);
  await waitNextFrame();
  const logo = slideBytes(paintLogoSlide([0.5, 0.5], 0.44), true);
  // (Both of the opening's slides sent at once, before its first frame: the year's on the texture's right half.)
  await waitNextFrame();
  // (The year's place on the slide: where the shut lid's middle line lands in the opening's light.)
  const lidTop = TABLE.top + ZARGES.baseH + ZARGES.lidH, [yu, yv] = projector.uvOf(0, lidTop, L.baseZ + ZARGES.d * YEAR.z, frames.title);
  const [au] = projector.uvOf(-ZARGES.w * YEAR.w / 2, lidTop, L.baseZ, frames.title), [bu] = projector.uvOf(ZARGES.w * YEAR.w / 2, lidTop, L.baseZ, frames.title);
  const year = slideBytes(paintYearSlide([yu, yv], bu - au), false);
  projector.slideShown('year', year); projector.slideShown('logo', logo);
  return roomOf(scene, { lamp, fill, projector, motes, zarges, L, frames, logo, year });
}

/** What the room's moves work on. */
interface Parts { lamp: THREE.SpotLight; fill: THREE.HemisphereLight; projector: Projector; motes: ReturnType<typeof createTableMotes>; zarges: ZargesCase; L: ZargesLayout; frames: { title: Frame; chooser: Frame }; logo: Uint8Array; year: Uint8Array }

/** A frame `u` of the way from `a` to `b`. */
const frameBetween = (a: Frame, b: Frame, u: number): Frame => ({ x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, hx: a.hx + (b.hx - a.hx) * u, hz: a.hz + (b.hz - a.hz) * u });

/** The room's moves over `scene` and its parts `p`. */
function roomOf(scene: THREE.Scene, p: Parts): Room {
  let on: SlideKind = 'logo', table: TableScene | null = null, zoom = -1, missionBytes: Uint8Array | null = null;
  /** What the texture's left half holds (the year's always holds the right). */
  let left: 'logo' | 'missions' | 'stale' = 'logo';
  /** Whether the logo slide has been on: once it is off again, the year's is put on the stage while the light is bare
   * (its upload a still moment, not the case's drop). */
  let hasLogoShown = false;
  /** Slide `kind` put on the stage (its picture written and taken up once). */
  const put = (kind: SlideKind) => {
    if (kind === on) return;
    if (kind === 'missions' && !missionBytes && table?.slide) missionBytes = table.slide.bytes;
    const picture = kind === 'logo' ? p.logo : kind === 'year' ? p.year : kind === 'missions' ? missionBytes : null;
    on = picture || kind === 'none' ? kind : 'none';
    // (Written only where its half holds another slide.)
    const send = (on === 'logo' || on === 'missions') && left !== on;
    if (send) left = on as 'logo' | 'missions';
    p.projector.slideShown(on, send ? picture ?? undefined : undefined);
  };
  return {
    scene, lights: [p.lamp, p.fill], projector: p.projector, zarges: p.zarges, layout: p.L, frames: p.frames,
    place(t) {
      table = t; missionBytes = t.slide?.bytes ?? null;
      p.zarges.lidInner.add(t.lidPart); p.zarges.baseInner.add(t.basePart);
      if (on === 'missions') { on = 'none'; put('missions'); }
    },
    unplace() {
      const t = table;
      if (!t) return null;
      t.lidPart.removeFromParent(); t.basePart.removeFromParent();
      table = null; missionBytes = null; if (left === 'missions') left = 'stale';
      if (on === 'missions') put('none');
      return t;
    },
    keepLight() { p.lamp.updateMatrixWorld(); p.lamp.target.updateMatrixWorld(); p.lamp.shadow.updateMatrices(p.lamp); },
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
