/**
 * The picture's one entry point (agreed with the engine track, 2026-11-25): a `View` gives `draw`, `resize` and
 * `dispose`. The game hands `draw` a snapshot (src/render/snapshot.ts) each frame and never reaches behind it, so the
 * engine track replaces what is drawn piece by piece without touching the game's code. The shipped picture is the
 * look's (src/render/look/lookView.ts); the stand-in's is src/render/standin/view.ts. This file re-exports both
 * the snapshot's types and `createView` (the code review's R15).
 *
 * @module
 */
import type { Rung } from './core/quality';
import type { MarkLayer } from './marks/markLayer';
import type * as THREE from 'three/webgpu';
import type { Snapshot } from './snapshot';

export type * from './snapshot';
export { createView } from './standin/view';

/** What the player picks in the picture (the look view's aircraft window): an asset, by its index in the fleet. */
export interface PickHandlers { pickAsset(k: number): void }

/** The picture: draws a snapshot, follows the window's size, frees what it holds. */
export interface View {
  /** The backend three draws with: always 'webgpu' (the game requires it). */
  readonly backend: string;
  draw(s: Snapshot): void;
  /** The marks drawn in the world (src/render/marks), where the view has them: the page adds the frame's shapes between
   * `begin` and its next `draw`, which sends them with the camera it draws with. */
  readonly marks?: MarkLayer;
  /** Building `k`'s outline (x, y pairs, m) and height, m, where the view draws buildings (a paratroopers' target). */
  footprint?(k: number): { ring: Float32Array; height: number } | null;
  /** How far the marks' ground field (MarkLayer setField: the drop's warm and cold ground) is shown, 0 to 1. */
  showField?(on: number): void;
  /** Where the picture's own controls send the player's picks (only views that have such controls take them). */
  listen?(on: PickHandlers): void;
  /** Forgets the time of the last frame drawn, so a wait the game makes before its next frame (the HUD's first paint:
   * src/game/app.ts prepaint) is not counted as a slow frame; called as each battle starts, it also lets the quality
   * choice settle afresh (a battle after another on the same view is judged as the first was). */
  restartTiming?(): void;
  /** The picture's settings (src/render/core/graphicsSettings.ts, the G panel): put into the picture now, the ones held,
   * and the last frame's draw calls, triangles, GPU time (ms, null without timestamps) and average frame time, ms. */
  graphics?: { set(r: Rung): Promise<void>; get(): Rung; frameStats(): { draws: number; triangles: number; gpuMs: number | null; cpuMs: number } };
  resize(w: number, h: number): void;
  /** The ground under a screen point (CSS px), the rules' frame, or null. */
  groundAt(px: number, py: number): { x: number; y: number; z: number } | null;
  /** A point of the rules' frame on the screen (CSS px), and whether it is in front of the camera. */
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  /** The metres one screen pixel covers at a point of the rules' frame (marks drawn on the ground keep a screen size). */
  metresPerPx(p: { x: number; y: number; z: number }): number;
  /** Fades from `from` (the sand table's last frame, src/game/stage.ts Handover: what the screen showed, already
   * tone-mapped and encoded) into the battle over `seconds` s, from the next frame drawn (the one-page plan's seam). The
   * look's; the stand-in cuts. Once it is done (or on a battle's first frame with no fade), the look view fires
   * 'strike:landed' on the window, once a battle: the HUD comes in then, never over the dive. */
  crossFade?(from: THREE.RenderTarget, seconds?: number): void;
  /** What stands over the world in screen space (the stopwatch, the look's aircraft window): a scene and its camera,
   * drawn over the picture each frame it is drawn. */
  readonly overlay?: { scene: THREE.Scene; camera: THREE.PerspectiveCamera };
  /** What the page stands in the world, lit and hidden by it as the scene is (the next wave's board): a group in the
   * scene's frame (three's: the rules' (x, y, z) at (x, z, −y)), drawn each frame it is drawn. */
  readonly props?: THREE.Group;
  /** The ground's height as drawn at (x, y), m (the patch's surface: the area's grid lies a few metres off it), where
   * the view draws its own ground: what the page's props stand on. */
  surfaceAt?(x: number, y: number): number;
  /** The pause's drain pushed back (the marks' `keep`, markNode.ts): what the page's props multiply their saturation and
   * brightness by to keep their colours while paused; none where the view has no marks. */
  readonly undrain?: { sat: { value: number }; gain: { value: number } };
  dispose(): void;
}
