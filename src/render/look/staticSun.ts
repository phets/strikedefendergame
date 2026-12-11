/**
 * The sun's shadows drawn once (the laptop's rungs, quality.ts `staticShadows`; the lead: "a whole-patch shadow map
 * drawn once for the static scene"): a second sun, the day's sun's twin in colour, strength and direction, whose one
 * shadow map covers the whole patch from above and is drawn only when it is switched on (the houses, the trees and the
 * ground do not move; the sun does not either). While it is on the day's sun, with its four cascades drawn every
 * frame, is off. What moves (the vehicles, the aircraft) is left out of it: their shadows are blobShadows.ts's ovals
 * and the aircraft's stand-in shadow.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import type { PatchBox } from '../../area/patchBox';

/** A square patch's map's texels a side (about 0.7 m each over the patch's diagonal), and the sun's distance from the
 * patch's middle and the depth it covers either side, m. */
const MAP = 4096, AWAY = 3000, DEPTH = 2000;
/** A rectangle's map (Geisa's big table, 5.2 by 2.6 km: a square over its diagonal at MAP texels drew a house's shadow
 * at 1.4 m a texel): a texel's size on the ground, m (a square patch's), the most texels a side (a GPU's limit), and
 * how far past the patch's corners the map reaches, m (the corners stand higher or lower than its middle). */
const TEXEL_M = 0.7, MAP_MOST = 8192, PAST = 150;

const UP = new THREE.Vector3(0, 1, 0), across = new THREE.Vector3(), upward = new THREE.Vector3(), corner = new THREE.Vector3();

/** Half the width and half the height of rectangle `box` as the sun at `toSun` (a unit vector) sees it round its
 * middle, m, on the shadow camera's own axes (three's: across the sun's bearing, and up it), PAST m more each way; and
 * `deep`, how far its corners lie before and behind its middle along the sun's ray, m, twice PAST more. */
function seenFromSun(box: PatchBox, toSun: THREE.Vector3): { x: number; y: number; deep: number } {
  // (A sun straight overhead has no bearing: any axis across it does.)
  if (across.crossVectors(UP, toSun).lengthSq() < 1e-8) across.set(1, 0, 0);
  across.normalize();
  upward.crossVectors(toSun, across);
  let x = 0, y = 0, deep = 0;
  for (const [i, j] of [[1, 1], [1, -1]] as const) {
    corner.set((i * box.w) / 2, 0, (-j * box.h) / 2);
    x = Math.max(x, Math.abs(corner.dot(across)));
    y = Math.max(y, Math.abs(corner.dot(upward)));
    deep = Math.max(deep, Math.abs(corner.dot(toSun)));
  }
  return { x: x + PAST, y: y + PAST, deep: deep + 2 * PAST };
}

/** The twin of `sun` over the patch (`box`, the area's frame; `heightAt` the drawn ground), added to `scene`, off. */
export function createStaticSun(scene: THREE.Scene, sun: THREE.DirectionalLight, box: PatchBox, heightAt: (x: number, y: number) => number) {
  const light = new THREE.DirectionalLight();
  const cx = box.x0 + box.w / 2, cy = box.y0 + box.h / 2, middle = new THREE.Vector3(cx, heightAt(cx, cy), -cy);
  light.castShadow = true;
  const toSun = new THREE.Vector3(), drawnFor = new THREE.Vector3(NaN, NaN, NaN), isSquare = box.w === box.h;
  // (A square patch seen from the sun: its half-diagonal either way covers it however the sun stands. Its map as it
  // always was: its look on those rungs is the approved one. A rectangle: the map fitted to it as the sun sees it.)
  const half = Math.hypot(box.w, box.h) / 2;
  let away = AWAY;
  const fitMap = () => {
    const seen = isSquare ? { x: half, y: half, deep: DEPTH } : seenFromSun(box, toSun), deep = Math.max(DEPTH, seen.deep);
    // (A rectangle's far corners lie deeper along a low sun's ray than DEPTH: the sun stands further off, the depth grows.)
    away = Math.max(AWAY, deep + AWAY - DEPTH);
    Object.assign(light.shadow.camera, { left: -seen.x, right: seen.x, top: seen.y, bottom: -seen.y, near: away - deep, far: away + deep });
    return seen;
  };
  toSun.subVectors(sun.position, sun.target.position).normalize();
  const first = fitMap();
  if (isSquare) light.shadow.mapSize.set(MAP, MAP);
  else light.shadow.mapSize.set(Math.min(MAP_MOST, Math.ceil((2 * first.x) / TEXEL_M)), Math.min(MAP_MOST, Math.ceil((2 * first.y) / TEXEL_M)));
  light.shadow.bias = -0.0002;
  light.shadow.normalBias = 0.5;
  light.shadow.autoUpdate = false;
  light.visible = false;
  light.target.position.copy(middle);
  scene.add(light, light.target);
  return {
    /** On (the map drawn again, once) or off; the day's sun the other way. */
    setOn(on: boolean) {
      if (on) {
        toSun.subVectors(sun.position, sun.target.position).normalize();
        fitMap();
        light.position.copy(middle).addScaledVector(toSun, away);
        light.color.copy(sun.color);
        light.intensity = sun.intensity;
        light.shadow.camera.updateProjectionMatrix();
        // (Drawn again only when the sun has moved since it was last drawn: the map keeps while it is off, and drawn
        // whole each time it came on, every lay-in of the world on the sand table, it held a frame 1 to 1.5 s.)
        if (!(drawnFor.distanceToSquared(toSun) < 1e-10)) { light.shadow.needsUpdate = true; drawnFor.copy(toSun); }
      }
      light.visible = on;
      sun.visible = !on;
    },
    /** Whether it is on. */
    isOn: () => light.visible,
    /** Its light (the sand table's view of the world keeps it among the lights it shows). */
    light,
    /** The map drawn again on the next frame (while on): a warm-up drawing it with each slice of the scene, so every
     * caster's shadow is built before the frame that draws them all. */
    redraw() { if (light.visible) light.shadow.needsUpdate = true; },
  };
}
