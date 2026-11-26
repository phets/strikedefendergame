/**
 * The HUD's panes in the overlay: a chip at the screen's edge (the next wave, a wave in play, the position, an aircraft)
 * is a pane, `class="pane"`, which takes the presses on it (index.html: `.overlay .pane`), so none reaches the map.
 *
 * @module
 */

/** A clear square round an edge chip (its arrow included) that takes every press in its box, so no corner of a chip
 * passes one to the map. */
export function catchBox(x: number, y: number, half: number): string {
  return `<rect x="${(x - half).toFixed(1)}" y="${(y - half).toFixed(1)}" width="${(2 * half).toFixed(1)}" height="${(2 * half).toFixed(1)}" fill="none"/>`;
}
