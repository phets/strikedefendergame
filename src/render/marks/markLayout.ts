/**
 * @module
 * The marks layer's layout (markLayer.ts, markNode.ts): the shapes' kinds, and the textures' sizes the CPU writes and
 * the last pass reads.
 */

/** The shapes' kinds (markNode.ts draws each). */
export const KIND = { segment: 0, arc: 1, disc: 2, triangle: 3, rect: 4, outline: 5, glyph: 6, quad: 7, roof: 8, dome: 9 } as const;
/** Texels a shape takes in the shapes' texture, and the texture's size (SHAPE_ROW shapes a row). */
export const TEXELS = 5, SHAPE_ROW = 64;
export const SHAPE_ROWS = 32;
/** The ground's tiles a side, and the screen's tile, px (TILES a side at most). */
export const TILES = 64, TILE_PX = 32;
/** The tiles' list of shapes: entries a row and rows. */
export const LIST_ROW = 1024;
export const LIST_ROWS = 64;
/** The most anchors a frame. */
export const ANCHORS = 64;
/** The ground's heights a side (the faint test under trees and roofs). */
export const HEIGHTS = 512;
/** The ground's field a side (the drop's warm and cold ground: near a free roof or not). */
export const FIELD = 256;
