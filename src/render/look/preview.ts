/**
 * The owner's preview of the look (the owner: "Can I see the look in-game?"): the patch round Geisa with everything the
 * look trial has (fields, edges, daylight, trees, near ground, houses with their roof rules, the tank column at the drawn
 * size), flown with the game's own camera controls. Published as one HTML file by tools/look/preview.mjs.
 *
 * @module
 */
import { startPatchPage } from './patchPage';

startPatchPage({ fields: true, edges: true, day: true, trees: true, near: true, houses: true, tanks: true, fly: true });
