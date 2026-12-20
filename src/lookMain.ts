/**
 * The look's entry (look/game.html): the game drawn by the engine track on the dressed Geisa patch
 * (src/render/look/lookView.ts), the camera held over the patch with a margin so its edge never reads (agreed between
 * the tracks, 2026-11-25). Built as one file by tools/lookGame.mjs. The game's scripts are run only once the intro's
 * title is held (src/ui/intro/introScreen.ts): run while the intro plays, they held its frames half a second.
 *
 * @module
 */
import { whenIntroHeld } from './ui/intro/introScreen';

void whenIntroHeld().then(() => Promise.all([import('./game/app'), import('./render/look/lookView'), import('./render/look/lookWorld'), import('./ui/camera')])).then(([app, view, world, camera]) => {
  /** The patch's box (m, the area's frame) less a 150 m margin, and the battle's distances (BATTLE_REACH). */
  const limits: import('./ui/camera').CameraLimits = { ...camera.BATTLE_REACH, box: { x0: -100 + 150, y0: -5376 + 150, x1: 1900 - 150, y1: -3376 - 150 } };
  app.startGame(view.createLookView, limits, 'look', world.prepareLookWorld);
});
