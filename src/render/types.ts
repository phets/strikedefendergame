/**
 * @module
 * The picture's shared function types: the ground's height at a place, and the metres a pixel covers there. Written
 * out by hand in every layer before (code review R4); one name each now.
 */

/** The height at (`x`, `y`) in the area's frame (m, east and north), m above sea level: the drawn ground, the map's
 * heights or a surface over them (a roof, a bridge's deck), as the parameter's name says. */
export type HeightFn = (x: number, y: number) => number;

/** The metres one pixel of the screen covers at (`x`, `y`, `z`) in the area's frame (m; `z` above sea level), from
 * the camera as it is this frame: what keeps a mark or a trail a few pixels wide at any distance. */
export type MetresPerPx = (x: number, y: number, z: number) => number;
