/**
 * The chapter screen's hit areas (a video game's map room of sand tables, tableScreen.ts): plain see-through buttons
 * laid over the picture at each thing's place (a mission's writing, a unit's label), moved and
 * sized every frame, shown only where their thing is in view and shown. The presses' data (`data-mission`,
 * `data-sound`, the checks' `data-smoke`) ride on them.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { addHitButton } from '../hitButton';

/** The hit areas' sizes round each thing's middle, m: a mission's writing on the slide (its number and name: a press
 * anywhere in its area lands too, by the pointer's place: tableInput.ts), a unit's DYMO label. */
export const HIT_M = { mission: 0.16, offer: 0.08 } as const;

/** A hit area: its button, the thing it sits over, its size round the thing's middle (m). */
interface Hit { el: HTMLButtonElement; at: THREE.Object3D; size: number }

/** The hit areas over the picture. */
interface HitLayer {
  /** Every hit area now. */
  readonly hits: readonly Hit[];
  /** A hit area over `at`, `size` m across, its button carrying `data`. */
  add(at: THREE.Object3D, size: number, data: Record<string, string>): HTMLButtonElement;
  /** Every hit area removed. */
  clear(): void;
  /** Each hit area moved over its thing as `camera` sees it now; shown where it is in front, all its parents are shown,
   * and nothing is `busy` (a dive, the opening). */
  place(camera: THREE.PerspectiveCamera, busy: boolean): void;
}

/** Whether `o`'s parents are all shown (a hit inside a hidden part: the tree down, a lens it lacks). */
const isShown = (o: THREE.Object3D) => { for (let q = o.parent; q; q = q.parent) if (!q.visible) return false; return true; };

/** The hit layer in `root`, over the whole screen. */
export function createHitLayer(root: HTMLElement): HitLayer {
  const layer = root.appendChild(Object.assign(document.createElement('div'), { className: 'table-hits' }));
  layer.style.cssText = 'position:absolute;inset:0';
  let hits: Hit[] = [];
  const tmpWorld = new THREE.Vector3(), tmpScreen = new THREE.Vector3();
  return {
    get hits() { return hits; },
    add(at, size, data) {
      const el = addHitButton(layer, data, { isPointerAuto: false, isTabbable: true });
      hits.push({ el, at, size });
      return el;
    },
    clear() { layer.replaceChildren(); hits = []; },
    place(camera, busy) {
      // (The view's height a metre away: over the screen's height, metres a pixel at a thing's distance.)
      const span = 2 * Math.tan((camera.fov * Math.PI) / 360);
      for (const h of hits) {
        h.at.getWorldPosition(tmpWorld);
        const side = h.size / ((span * camera.position.distanceTo(tmpWorld)) / innerHeight), p = tmpScreen.copy(tmpWorld).project(camera);
        const shown = !busy && p.z < 1 && isShown(h.at);
        h.el.style.display = shown ? '' : 'none';
        h.el.style.left = `${((p.x + 1) / 2) * innerWidth - side / 2}px`; h.el.style.top = `${((1 - p.y) / 2) * innerHeight - side / 2}px`;
        h.el.style.width = h.el.style.height = `${side}px`;
      }
    },
  };
}
