/**
 * The page's entry: the game drawn by the stand-in (src/render/view.ts) over the whole area (src/game/app.ts). The
 * look's entry, drawn by the engine track on the Geisa patch, is src/lookMain.ts. The game's scripts are run only once
 * the intro's title is held (src/ui/intro/introScreen.ts).
 *
 * @module
 */
import { whenIntroHeld } from './ui/intro/introScreen';

void whenIntroHeld().then(() => Promise.all([import('./game/app'), import('./render/view'), import('./ui/camera')])).then(([app, view, camera]) => {
  app.startGame(view.createView, camera.AREA_LIMITS);
});
