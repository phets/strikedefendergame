/**
 * What the checks' headless browser says that is not the game's (a video game; tools/smoke.mjs, tools/smokeOwner.mjs):
 * headless Chrome on this machine sometimes has no audio output to give WebAudio (it runs muted, and the device behind
 * it comes and goes), and then logs this one error, which the game's sound cannot cause or mend: it failed a full
 * check once (2026-11-27) with everything else passing. Only that exact message is let through; any other console
 * error still fails the check.
 *
 * @module
 */

/** The audio device's failure, word for word, as Chrome logs it. */
const NO_AUDIO_DEVICE = 'The AudioContext encountered an error from the audio device or the WebAudio renderer.';

/** Whether console error `text` is the browser's own (no audio device), not the game's. */
export function isBrowserNoise(text) {
  return text.trim() === NO_AUDIO_DEVICE;
}
