/**
 * The explosions drawn at half the screen's size (in the strike video game; the lead, 2026-12-02: a carpet landing close
 * to the camera, twelve big blasts overlapping on the screen, took the GPU 17 to 23 ms a frame, all of it the fireballs'
 * and smoke's fill). The blasts' particle layers (gpuFx.ts) are drawn in a scene of their own (`FX_SCENE`) by a pass at
 * half size (daylight.ts), and laid over the scene's picture there by a depth-aware upsampling (fxComposite.ts), so
 * their edges against roofs and trees stay as sharp as the scene's own.
 *
 * Drawn apart from the scene, they cannot be hidden by its depth buffer: each of their pixels reads the scene's depth
 * itself (`sceneDepthBehind`), at the full-size pixel its own covers (`fxDepthPixel`), and is faded or hidden by it
 * (gpuFx.ts softAgainstScene, hiddenBehindScene). The upsampling reads that same pixel's depth for each half-size texel.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { cameraFar, cameraNear, float, ivec2, perspectiveDepthToViewZ, screenCoordinate, texture, textureLoad, uniform, vec2 } from 'three/tsl';

/** The scene the blasts' particle layers are drawn in: no background (its pass clears to nothing), no fog, no light. */
export const FX_SCENE = new THREE.Scene();
FX_SCENE.name = 'half-size effects';
// (Its pass clears to nothing, whatever the renderer's clear colour is when it draws: set as the scene is drawn, the
// clear read after it, and put back after; set round the whole post chain, something in the frame set it back first.)
let alphaWas = 1;
FX_SCENE.onBeforeRender = renderer => { alphaWas = renderer.getClearAlpha(); renderer.setClearAlpha(0); };
FX_SCENE.onAfterRender = renderer => { renderer.setClearAlpha(alphaWas); };

/** A depth texture to stand in until the scene's pass is made (never drawn: its pass gives its own). */
const STAND_IN = new THREE.DepthTexture(1, 1);

/** The scene's depth as the blasts read it: the pass's depth texture in use (daylight.ts `useSceneDepth`). */
export const fxSceneDepth = texture(STAND_IN);

/** The full-size picture's texels to each of the half-size pass's (its width and height ratio). */
export const fxToFull = uniform(new THREE.Vector2(2, 2));

/** The scene's depth texture in use (the full or plain chain's), and the full and half sizes (texels): set by daylight.ts
 * each frame. */
export function useSceneDepth(depth: THREE.Texture, full: THREE.Vector2, half: THREE.Vector2): void {
  fxSceneDepth.value = depth;
  fxToFull.value.set(full.x / Math.max(1, half.x), full.y / Math.max(1, half.y));
}

/** The full-size pixel a half-size texel `at` (its integer column and row) stands for: the one under its centre. */
export function fxDepthPixel(at: THREE.Node<'vec2'>): THREE.Node<'ivec2'> {
  return ivec2(at.add(0.5).mul(fxToFull)) as unknown as THREE.Node<'ivec2'>;
}

/** The scene's distance from the camera behind this half-size pixel, m (the camera's own near and far). */
export function sceneDepthBehind(): THREE.Node<'float'> {
  // (By the pixel's own place in the pass's half-size target: screenUV there is measured against the canvas.)
  const d = textureLoad(fxSceneDepth, fxDepthPixel(vec2(screenCoordinate.xy).floor() as THREE.Node<'vec2'>)).x;
  return perspectiveDepthToViewZ(d, cameraNear, cameraFar).negate() as unknown as THREE.Node<'float'>;
}

/** 1 where a pixel `depth` m from the camera is in front of the scene, 0 behind it (a spark or a streak: no soft edge). */
export function hiddenBehindScene(depth: THREE.Node<'float'>): THREE.Node<'float'> {
  return float(depth).lessThan(sceneDepthBehind()).select(float(1), float(0)) as THREE.Node<'float'>;
}
