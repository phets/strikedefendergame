/**
 * The seams of the one-page game (a video game): the page never loads again between the sand table and the battle,
 * nor between chapters; only a new terrain may pause it. These are the types the three tracks build against:
 *
 * - **The world** (Rendering, src/render/look): a place's terrain, village, trees and shaders, built behind the table
 *   in slices of a frame and kept while its place stays picked. Every mission on a place shares it; only the battle
 *   (the rules, the units, the HUD) is made per mission.
 * - **The hand-over** (the UI expert's table to the battle): the dive's last camera and the table's last frame, in
 *   memory, for the battle's first frame and the cross-fade between them.
 * - **The battle run** (src/game/app.ts): one battle on the page, begun from a hand-over and ended in full, so the
 *   next one starts on the same page.
 * - **The table's controls** (src/game/outerLoop.ts to src/ui/table): the picks, the readiness of the start lamp, the
 *   start, the way back.
 *
 * The `?mission=<id>` links (the tests', the screenshots') still build their battle at once behind the loading screen.
 *
 * @module
 */
import type * as THREE from 'three/webgpu';
import type { Place } from '../render/core/patchFiles';
import type { View } from '../render/view';
import type { CameraState, PositionPose } from '../contract/snapshot';
import type { ChapterModel } from './outerModel';
import type { Gpu } from './gpu';
import type { Rung } from '../render/core/quality';

export type { Place };

/** A place's world being built or built (Rendering's, src/render/look): opaque to the game, which only waits for it,
 * hands it to the view and lets it go. */
export interface World {
  readonly place: Place;
  /** Settles when every part is built and every shader the battle's first minute draws is compiled (a world's
   * stalls never move into play). Rejects when it is cancelled. */
  readonly ready: Promise<void>;
  isReady(): boolean;
  /** The share of the build done, 0 to 1 (the start lamp's: src/game/worldBuild.ts). */
  progress(): number;
  /** Stops a build (a pick moved on) or frees a world built: its GPU memory and its parts. */
  dispose(): void;
  /** The battle's view built with it (the look's: src/render/look/lookWorld.ts), which every battle on its place draws
   * on, and never frees (the world does). Absent where the battle makes its own. */
  readonly view?: Promise<View>;
}

/** Builds `place`'s world on `gpu` behind whatever the page is drawing: its work in slices short enough that every
 * frame of the page stays within the frame budget (16.6 ms at 60 Hz), stopped by `signal`. */
export type PrepareWorld = (gpu: Gpu, place: Place, signal: AbortSignal, positions?: readonly PositionPose[]) => World;

/** The cross-fade from the sand table's last frame to the battle's first, s: the one seam between them. */
export const FADE_S = 0.4;

/** The table's dive handed to the battle: the mission, the battle's opening camera as the dive ends on it, its field
 * of view (deg), and the table's last frame (drawn on the shared renderer; the battle cross-fades from it, then the
 * table frees it). */
export interface Handover { mission: string; camera: CameraState; fov: number; lastFrame?: THREE.RenderTarget }

/** How a battle on the page ended, for the screens after it: the camera it ended on (the table pulls out from it). */
interface BattleEnd { camera: CameraState }

/** One battle on the page (src/game/app.ts runBattle). */
export interface BattleRun {
  /** Settles on the battle's first frame drawn. */
  readonly begun: Promise<void>;
  /** The camera now. */
  camera(): CameraState;
  /** Ends it in full: its frame loop stopped, its listeners, panels and view freed (the world it was drawn on is kept
   * for its place), `window.__strike` gone. Safe to call twice. */
  end(): BattleEnd;
}

/** What the outer loop gives the sand table (src/ui/table/tableScreen.ts). */
export interface TableControls {
  /** A flag focused (a click or a number key), and the suggested mission once at the table's opening: its world is
   * prepared from then. */
  pick(id: string): void;
  /** Whether mission `id`'s world is ready (the start lamp lit), and a promise of it (the kept press: the dive starts
   * the moment it settles, never waits half-way). */
  isReady(id: string): boolean;
  whenReady(id: string): Promise<void>;
  /** How far mission `id`'s world is built, 0 to 1 (the lamp's, while it waits). */
  progress(id: string): number;
  /** Mission `id`'s built world as the table's model (src/render/core/tableWorld.ts TableWorld; the match mock), once
   * it is ready; null where the page builds none. */
  world?(id: string): Promise<unknown> | null;
  /** The dive ended: the battle starts on this page from it. */
  play(id: string, from: Handover): void;
  /** Settings `r` chosen in the graphics panel at the table: put into the battle's view built behind it, where there is
   * one (src/ui/table/tableGraphics.ts). */
  graphics?(r: Rung): void;
  /** Buys offer `id` of chapter `chapter` (the map room's table it is on): that chapter's model after it, or null when
   * it cannot be bought. */
  buy(id: string, chapter: string): ChapterModel | null;
  /** Buys unit `asset`'s next upgrade on path `on` (the standard first, whatever the path), or refits it to its other
   * path (`refit`), on chapter `chapter`'s table: that chapter's model after it, or null when it cannot be bought. */
  buyTree?(asset: string, on: 'a' | 'b' | 'refit', chapter: string): ChapterModel | null;
  /** The page's sound (the ESC menu's volume and mute on the map), where it has one. */
  sound?: { readonly volume: number; setVolume(v: number): void; readonly isMuted: boolean; setMuted(m: boolean): void };
  /** RESET PROGRESS (the ESC menu's OPTIONS): the progress cleared, the chapter screen again (src/game/outerLoop.ts). */
  reset?(): void;
}

/** How the table opens after a battle: from the battle's last camera, every chapter's model after the result (by the
 * chapter's id; the map room shows them all), the chapter in focus (the one played), and the mission it starts at once
 * when given (Retry, Next; its world's readiness gates it like any start); `isNext`: it is the result's NEXT, whose
 * mission's briefing comes down instead, its START starting it (src/ui/table/tableBrief.ts). */
export interface TableOpening { from: CameraState; models: Readonly<Record<string, ChapterModel>>; focus: string; next?: string; isNext?: true }

/** The sand table on the page (src/ui/table/tableScreen.ts). */
export interface TableScreen {
  /** Shows the chapter's model again (after a purchase). */
  show(m: ChapterModel): void;
  /** Built again behind the result screen (optional, before `open`): the rebuild after a battle (about 2 s at a laptop's
   * rung) is then spent while the result shows, and `open` only draws. */
  prepare?(o: Pick<TableOpening, 'models' | 'focus'>): Promise<void>;
  /** Opened again after a result: pulls out from the battle's last camera, with the progress after it. */
  open(o: TableOpening): Promise<void>;
  /** Frees its scene, textures and model clones (the page's gpu stays). */
  dispose(): void;
}
