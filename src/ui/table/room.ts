/**
 * The endless table (a video game's chapter screen; the owner's "infinite table", 2026-12-08): no room round it, one
 * wooden top running past every edge of the picture under one warm lamp, its pool falling off into the dark. On it:
 *
 * - **The chooser:** a row of six manila dossiers, one per chapter (dossier.ts), the chapters to come sealed.
 * - **A chapter's sand table** (tableScene.ts), each set in the table's middle, sunk under the top until its chapter is
 *   chosen: then the dossiers slide off the frame's sides and it rises up through its slots (`slide`, `lift`; the
 *   moves' numbers in chooser.ts). Going back, it sinks and the dossiers slide back in.
 * - **The game's title** (titleShadow.ts): its shadow cast by the lamp through a cut-out out of the frame, in the wood
 *   above the row; the cut-out comes down from the lamp each time the chooser is bare, its shadow shrinking into focus,
 *   and goes back up behind the light as the room leaves for a table (titleFocus.ts).
 * - **Unlocking** (`unlock`), the moment, on the dossier: the seal cracks off, the print's grey lifts, the string is
 *   pulled away, the label is inked (the beat: UNLOCK).
 *
 * Pure picture: the screen (tableScreen.ts) owns the camera, the presses and the time.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import type { ChapterModel } from '../../game/outerModel';
import type { Chapter } from '../../rules/chapter';
import { TABLE } from './tableScene';
import { bakedLook, waitNextFrame } from './relief';
import { steadyShadowPass } from '../../render/core/steadyShadowPass';
import { aimLamp, lightRoom } from './roomLights';
import { tableWood } from './roomMaterials';
import { buildDossier, type Dossier } from './dossier';
import { dossierPlaces, slotsOf, TRIP, type DossierPlace } from './chooser';
import { castTitle, type TitleShadow } from './titleShadow';
import { CUT_OUT, titleLook, titleMotion } from './titleFocus';
import type { SplashState } from './splash';

/** The table top's size, m: far past every edge of any view (the dark and the fog take it before its edges). */
const TOP_M = { w: 160, d: 90 } as const;
/** The dark round the lamp's pool: the background's colour, and the fog's start and end, m from the camera. */
const DARK = { color: 0x07080a, fogFrom: 9, fogTo: 30 } as const;
/** The width of the seam a sand map rises through, m. */
const SEAM_M = 0.012;

/** The unlock's beat, s from its start: the seal cracks off and lands, the print's grey lifts, the string is pulled
 * away, the label is inked, the end. (Its names are the sound's cues: src/audio/unlock.ts.) */
export const UNLOCK = { lock: [0.15, 0.8], lamp: [0.35, 1.45], sheet: [0.9, 1.9], board: 3.2, end: 3.6 } as const;

/** A chapter's place on the chooser: its chapter (none: to come), its number, its name, its state, and toward a locked
 * one the stars got of those needed. */
export interface Seat { chapter?: Chapter; n: number; name: string; state: 'open' | 'locked' | 'coming'; stars?: number; need?: number }

/** The endless table, built: its scene, and what the screen moves and reads. */
export interface Room {
  scene: THREE.Scene;
  /** The dossiers, by seat. */
  dossiers: readonly Dossier[];
  /** The room's own lights (the lamp, the fill): they fall inside a table's display case too (displayCase.ts). */
  lights: readonly THREE.Light[];
  /** Sets chapter table `g` (tableScene.ts, its relief `reliefD` m deep) of seat `k` in the table's middle, sunk; the
   * table top is cut with `hole` (the room's frame, m) while it is up, for its display case let into the top. */
  place(k: number, g: THREE.Group, reliefD: number, hole?: Hole): void;
  /** Seat `k`'s table risen `up` of the way (0 sunk and hidden, 1 up), every other one sunk; its slots open between. */
  lift(k: number, up: number): void;
  /** Each dossier slid `out[k]` of the way off the frame's side (0 on its place). */
  slide(out: readonly number[]): void;
  /** Every dossier drawn again for `seats` (their models in `models`). */
  show(seats: readonly Seat[], models: Readonly<Record<string, ChapterModel>>): void;
  /** Plays seat `k`'s unlocking on its dossier from time `t`, s. */
  unlock(k: number, t: number): void;
  /** How far the room has gone from the chooser toward a table, `t` (0 the bare chooser, 1 over a table; the trip's
   * progress): the title's cut-out leaves by it. */
  away(t: number): void;
  /** The loading splash's state (splash.ts: the logo's strength, the dossiers slid off, the title held behind the
   * light); null: none, the chooser as it is. */
  splash(s: SplashState | null): void;
  /** Moves what moves at time `t`, s (the title's cut-out, a refusal's shake, an unlocking). */
  update(t: number): void;
  /** When the title's last arrival started, s (null: none yet). */
  titleFromS(): number | null;
}

/** A rectangle of the table top (x from, to; z from, to), m. */
interface Hole { x0: number; x1: number; z0: number; z1: number }

/** The table top `w` by `d` m (lying in x and y, as a plane's shape is made) with `hole` cut out of it. */
function cutTop(w: number, d: number, hole: Hole): THREE.ShapeGeometry {
  const corner = (x: number, y: number) => new THREE.Vector2(x, y), shape = new THREE.Shape([corner(-w / 2, -d / 2), corner(w / 2, -d / 2), corner(w / 2, d / 2), corner(-w / 2, d / 2)]);
  // (The top lies turned flat: its y is the room's -z.)
  shape.holes.push(new THREE.Path([corner(hole.x0, -hole.z1), corner(hole.x0, -hole.z0), corner(hole.x1, -hole.z0), corner(hole.x1, -hole.z1)]));
  return new THREE.ShapeGeometry(shape);
}

/** A seat's model in `models` (none: a chapter to come). */
const modelOf = (s: Seat, models: Readonly<Record<string, ChapterModel>>) => (s.chapter ? models[s.chapter.id] ?? null : null);

/** The endless table for `seats` (their models in `models`), the lamp casting shadows where `shadows`, the prints' bakes
 * read with `ktx2`. */
export async function buildRoom(seats: readonly Seat[], models: Readonly<Record<string, ChapterModel>>, shadows: boolean, ktx2: KTX2Loader, isTitlePulled = true): Promise<Room> {
  const scene = new THREE.Scene();
  // (Its shadow pass's material keeps its version: src/render/core/steadyShadowPass.ts.)
  steadyShadowPass(scene);
  scene.background = new THREE.Color(DARK.color);
  scene.fog = new THREE.Fog(DARK.color, DARK.fogFrom, DARK.fogTo);
  const top = new THREE.Mesh(new THREE.PlaneGeometry(TOP_M.w, TOP_M.d), tableWood());
  top.rotation.x = -Math.PI / 2; top.position.y = TABLE.top; top.receiveShadow = true;
  scene.add(top);
  const { lamp, fill } = lightRoom(scene, shadows), title = castTitle(lamp);
  await waitNextFrame();
  const places = dossierPlaces(seats.length), dossiers: Dossier[] = [];
  for (const [k, s] of seats.entries()) {
    const baked = s.chapter ? await bakedLook(s.chapter.area, ktx2) : null, place = places[k]!;
    const d = buildDossier(s, modelOf(s, models), place.tabX, baked ? { map: baked.map, aspect: (baked.box.x1 - baked.box.x0) / (baked.box.y1 - baked.box.y0) } : null);
    d.group.position.set(place.x, TABLE.top, place.z);
    scene.add(d.group);
    dossiers.push(d);
    await waitNextFrame();
  }
  return roomOf(scene, { lamp, fill, top, title, motion: titleMotion(isTitlePulled) }, dossiers, places);
}

/** The lamp and the fill, the table top, the title's shadow in the lamp's light and its cut-out's motion. */
interface Lit { lamp: THREE.SpotLight; fill: THREE.HemisphereLight; top: THREE.Mesh; title: TitleShadow; motion: ReturnType<typeof titleMotion> }

/** The room's moves over its `scene`, its light `lit`, `dossiers` lying at `places`. */
function roomOf(scene: THREE.Scene, lit: Lit, dossiers: readonly Dossier[], places: readonly DossierPlace[]): Room {
  /** How far the room has gone toward a table (0 the bare chooser). */
  let gone = 0;
  /** The loading splash's state, while it is shown. */
  let splashed: SplashState | null = null;
  /** Each seat's chapter table and its slots, where one is set (place). */
  const tables = new Map<number, { g: THREE.Group; slots: THREE.Mesh[]; cut: THREE.BufferGeometry | null }>();
  /** The table top whole (the chooser's, and while a table rises or sinks through it). */
  const whole = lit.top.geometry;
  const slotMaterial = new THREE.MeshBasicMaterial({ color: 0x030202, transparent: true, opacity: 0, depthWrite: false });
  return {
    scene, dossiers, lights: [lit.lamp, lit.fill],
    place(k, g, reliefD, hole) {
      const old = tables.get(k);
      old?.g.removeFromParent();
      old?.slots.forEach(m => m.removeFromParent());
      if (old?.cut) { if (lit.top.geometry === old.cut) lit.top.geometry = whole; old.cut.dispose(); }
      // (Each slot a dark seam round what rises, not a hole: the map comes up through the wood along it.)
      const slots = slotsOf(reliefD).flatMap(q => [[0, -q.d / 2, q.w, SEAM_M], [0, q.d / 2, q.w, SEAM_M], [-q.w / 2, 0, SEAM_M, q.d], [q.w / 2, 0, SEAM_M, q.d]].map(([dx, dz, w, d]) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w!, d!), slotMaterial);
        m.rotation.x = -Math.PI / 2; m.position.set(q.x + dx!, TABLE.top + 0.0008, q.z + dz!); m.visible = false;
        scene.add(m);
        return m;
      }));
      g.position.set(0, -TRIP.sinkM, 0); g.visible = false;
      tables.set(k, { g, slots, cut: hole ? cutTop(TOP_M.w, TOP_M.d, hole) : null });
      scene.add(g);
    },
    lift(k, up) {
      for (const [j, t] of tables) {
        const u = j === k ? Math.min(1, Math.max(0, up)) : 0;
        t.g.position.y = -TRIP.sinkM * (1 - u); t.g.visible = u > 0;
        t.slots.forEach(m => { m.visible = u > 0 && u < 1; });
        // (The seams open as the move starts and close as it ends: no hard dark edge at either end.)
        if (j === k) slotMaterial.opacity = Math.min(0.9, u * 6, (1 - u) * 6);
      }
      // (The top cut for the display case of the table that is up; whole while one rises or sinks through it, as the
      // map does, and on the chooser.)
      const risen = tables.get(k);
      lit.top.geometry = risen?.cut && risen.g.position.y === 0 ? risen.cut : whole;
    },
    slide(out) {
      dossiers.forEach((d, k) => {
        const place = places[k]!, u = Math.min(1, Math.max(0, out[k] ?? 0));
        d.group.position.x = place.x + place.side * TRIP.slideM * u;
        d.group.visible = u < 1;
      });
    },
    show(seats, models) { seats.forEach((s, k) => dossiers[k]?.show(s, modelOf(s, models))); },
    unlock(k, t) { dossiers[k]?.unlock(t, UNLOCK); },
    away(t) { gone = Math.min(1, Math.max(0, t)); aimLamp(lit.lamp, gone); },
    splash(s) {
      splashed = s;
      lit.title.logo(s ? s.logo : 0);
      if (s) dossiers.forEach((d, k) => { const place = places[k]!; d.group.position.x = place.x + place.side * TRIP.slideM * s.slide; d.group.visible = s.slide < 1; });
    },
    titleFromS: () => lit.motion.fromS(),
    update(t) {
      // (The lamp hangs still: its sway moved every shadow and read as the camera bobbing. The owner, 2026-12-09.)
      // (Held behind the light through the splash: its arrival starts once the splash lets it go.)
      if (splashed?.holdsTitle) lit.title.set(CUT_OUT.pastF, 1, 0);
      else { const f = lit.motion.at(t, gone), look = titleLook(f); lit.title.set(f, look.sharpness, look.dark); }
      for (const d of dossiers) d.update(t);
    },
  };
}
