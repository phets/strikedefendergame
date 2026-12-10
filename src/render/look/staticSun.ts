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

/** The map's texels a side (about 0.7 m each over the patch's diagonal), and the sun's distance from the patch's middle
 * and the depth it covers either side, m. */
const MAP = 4096, AWAY = 3000, DEPTH = 2000;

/** The twin of `sun` over the patch (`box`, the area's frame; `heightAt` the drawn ground), added to `scene`, off. */
export function createStaticSun(scene: THREE.Scene, sun: THREE.DirectionalLight, box: PatchBox, heightAt: (x: number, y: number) => number) {
  const light = new THREE.DirectionalLight();
  const cx = box.x0 + box.size / 2, cy = box.y0 + box.size / 2, middle = new THREE.Vector3(cx, heightAt(cx, cy), -cy);
  light.castShadow = true;
  light.shadow.mapSize.set(MAP, MAP);
  // (The patch's square seen from the sun: its half-diagonal either way covers it however the sun stands.)
  const half = (box.size * Math.SQRT2) / 2;
  Object.assign(light.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: AWAY - DEPTH, far: AWAY + DEPTH });
  light.shadow.bias = -0.0002;
  light.shadow.normalBias = 0.5;
  light.shadow.autoUpdate = false;
  light.visible = false;
  light.target.position.copy(middle);
  scene.add(light, light.target);
  const toSun = new THREE.Vector3(), drawnFor = new THREE.Vector3(NaN, NaN, NaN);
  return {
    /** On (the map drawn again, once) or off; the day's sun the other way. */
    setOn(on: boolean) {
      if (on) {
        toSun.subVectors(sun.position, sun.target.position).normalize();
        light.position.copy(middle).addScaledVector(toSun, AWAY);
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
