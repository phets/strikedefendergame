/**
 * The full-area measure (after step 4b): the whole 16 × 12 km play area's trees (2 million, from the land cover) drawn
 * by distance bands, stand-ins and the canopy hull (src/render/trees/forest.ts, canopyHull.ts), over the patch and the
 * area's 30 m backdrop, under step 4's daylight; its views over the area's densest wood and from high above.
 *
 * @module
 */
import { startPatchPage } from './patchPage';

startPatchPage({ fields: true, edges: true, day: true, trees: true, near: true, area: true });
