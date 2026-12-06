/**
 * The look trial's step 4b: the near ground (src/render/ground/nearGround.ts: grass tufts and the crops' stalks round
 * the camera) with step 5's trees, under step 4's daylight (patchPage.ts).
 *
 * @module
 */
import { startPatchPage } from './patchPage';

startPatchPage({ fields: true, edges: true, day: true, trees: true, near: true });
