/**
 * The tank trial: the look of step 8a with a column of T-72s on the road into Geisa from the south, at the game's drawn
 * size (?tanks=drawn, the default) or real size (?tanks=real), from the play camera's 300 and 800 m (patchPage.ts).
 *
 * @module
 */
import { startPatchPage } from './patchPage';

startPatchPage({ fields: true, edges: true, day: true, trees: true, near: true, houses: true, tanks: true });
