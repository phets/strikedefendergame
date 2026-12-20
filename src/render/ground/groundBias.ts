/**
 * The depth bias of what lies on the ground in the strike video game (the far ground over the patch's edge, the far
 * roads, drives, the border strip, rubble, the vehicles' blob shadows): each is drawn toward the eye by a constant
 * number of the depth buffer's steps only, never by the slope-scaled bias (the owner, 2026-12-20: "a tank becomes
 * hidden under a road as I zoom out").
 *
 * Why: the slope-scaled bias (`polygonOffsetFactor`) moves a surface toward the eye by some multiple of how far one pixel
 * of it spans in depth. That grows with the distance and as the view flattens: the far roads' factor of 6 pulled the road
 * about 3.6 m toward the eye at 1000 m and 0.75 rad of tilt, so a tank on a road in the patch's outer band (where the
 * far roads overlap it) sank into it from 450 m out and was gone by 1000 m. A constant bias of `n` steps is `n` times the
 * depth buffer's own precision at that distance (`biasMetres`), always enough to keep the layer off the ground it lies
 * on without fighting, and only centimetres at play distance. Each layer's height over its ground is geometric (its lift).
 *
 * @module
 */
import type * as THREE from 'three/webgpu';

/** The battle camera's near plane, m (lookScene.ts): the depth buffer's precision at a distance scales with 1 / near. */
export const BATTLE_NEAR = 2;

/** One step of the depth buffer near its far end (24-bit fixed or 32-bit float depth in [0.5, 1): 2^-24). */
const DEPTH_STEP = 2 ** -24;

/** Each layer's bias toward the eye, in depth-buffer steps: the far roads over the far ground over the patch; the
 * ribbons laid on the patch (drives, the border strip, rubble) and the vehicles' blob shadows over the patch's ground. */
export const GROUND_BIAS = { farGround: 2, farRoads: 3, ribbon: 2, blobShadow: 2 } as const;

/** How far toward the eye a constant bias of `steps` depth-buffer steps draws a surface `distM` m from the camera, m
 * (depth = 1 − near / distance, so one step is distance² / near × 2^-24 m). */
export function biasMetres(steps: number, distM: number, nearM = BATTLE_NEAR): number {
  return (steps * DEPTH_STEP * distM * distM) / nearM;
}

/** `material` drawn `steps` depth-buffer steps toward the eye, with no slope-scaled part. */
export function biasTowardEye(material: THREE.Material, steps: number): void {
  material.polygonOffset = true;
  material.polygonOffsetFactor = 0;
  material.polygonOffsetUnits = -steps;
}
