/**
 * The look's entry (look/game.html): the game drawn by the engine track on the dressed Geisa patch
 * (src/render/look/lookView.ts), the camera held over the patch with a margin so its edge never reads (agreed between
 * the tracks, 2026-11-25). Built as one file by tools/lookGame.mjs.
 *
 * @module
 */
import { startGame } from './game/app';
import { createLookView } from './render/look/lookView';
import type { CameraLimits } from './ui/camera';

/** The patch's box (m, the area's frame) less a 150 m margin, and its distances (the far view stops at 2 km). */
const PATCH_LIMITS: CameraLimits = { distMin: 60, distMax: 2000, box: { x0: -100 + 150, y0: -5376 + 150, x1: 1900 - 150, y1: -3376 - 150 } };

startGame(createLookView, PATCH_LIMITS);
