/**
 * The page's entry: the game drawn by the stand-in (src/render/view.ts) over the whole area (src/game/app.ts). The
 * look's entry, drawn by the engine track on the Geisa patch, is src/lookMain.ts.
 *
 * @module
 */
import { startGame } from './game/app';
import { createView } from './render/view';
import { AREA_LIMITS } from './ui/camera';

startGame(createView, AREA_LIMITS);
