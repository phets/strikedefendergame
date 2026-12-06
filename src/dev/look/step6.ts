/**
 * The look trial's step 6: the houses (src/render/houses: every building of the map from its outline in the trim
 * sheet, the chimneys, Geisa's church) with step 5's trees and step 4b's near ground, under step 4's daylight.
 *
 * @module
 */
import { startPatchPage } from './patchPage';

startPatchPage({ fields: true, edges: true, day: true, trees: true, near: true, houses: true });
