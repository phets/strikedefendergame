/**
 * @module
 * The marks layer's types (markLayer.ts): how a shape is inked, a point, a shape as the frame keeps it, and the
 * textures the last pass reads.
 */

import type * as THREE from 'three/webgpu';

/** How a shape is drawn: its colour "r,g,b" and strength, its width (px on the screen at least; wider where `metres`
 * wide is), its dashes (px, on and off), its dark under-stroke (px wider each side, and how dark), its glow (0 none, 1
 * the style's), whether it is vital (shown faint and dashed where a hill, a wood or a roof hides it; the rest hide), and
 * what it is for (presses), and whether it beats with the layer's `pulse` and flashes white with its `flash`
 * (markUniforms). A filled shape has no width; a text's `casing` is its dark outline, px, and a glyph `hollow` is only
 * a band that wide inside its edge (a ghost outside the pattern). A polyline's strength runs from `alpha` at its start
 * to `fadeTo` at its end where that is given (the time strip, faint at the vehicle, strong at its ghost). A mark to
 * `keep` keeps its colours through the pause's drain (the plan is made paused: it is laid after the drain, markNode.ts). A ground
 * fill may be `hatch`ed: only lines across the screen inside it, `spacing` px apart, `width` px wide, slanted `slant`
 * degrees from upright toward the right, as an SVG pattern's (its lines on the screen's own grid, still as the view
 * moves). A mark drawn `whole` is drawn at its full strength over whatever hides it (a group's band: the forest it
 * drives under is what its hatch says). A ground stroke `thrown` is a felt-tip line on the projector's sheet as the
 * front's zones' outlines are (projector.ts thrownInk): `width` px of streaky ink that only darkens the ground, its
 * colours parted toward the frame's corners, soft and fainter where the ground slopes; it takes no casing and no glow of
 * the style's, and under a tree or a roof it is fainter but whole, never dashed. A shape in a film ink (projector.ts
 * FILM_INKS) drawn `filmUncut` cuts no film of its own: it lies on the film another shape of its mark cuts (its carrier,
 * drawn with no ink: a gun's burst on its disc). A shape drawn `film` is on film whatever its ink's colour (the
 * mission objectives' cutouts in our blue and their red, src/ui/objectiveInk.ts: the owner, 2026-12-20, "acetate
 * cutouts like the aiming aids"). A stroke drawn `pen` (and every stroke on film) is the one pen, its
 * width projector.ts PEN_M on the table whatever `width` says (the border, the rear edge: the owner, 2026-12-12, "All
 * strokes on the map have the same width"). A stroke inked `bright` is a highlighter's: its ink may let through up to
 * feltGrain.ts INK_BRIGHT of the light, not INK_MOST (the air defence's yellow reach line). A stroke inked `solid` keeps its felt dense (its streaks and
 * breaks no lighter than markNode.ts SOLID_FELT: the air defence's rings, which read as beads otherwise). A stroke
 * inked `steady` is a hand tracing a cutout's edge (the mission objectives', src/ui/objectiveInk.ts): measured where the
 * sheet's fine bend is taken back, as a mark on film is (no wave bulging its edge), its felt no heavier at its rims
 * than down its middle (no glossy tube; its streaks along it as the tanks' line's), no pool where its polyline starts or ends, its colours parted at most STEADY_PARTING of its half width (no tube, no fringes). */
export interface Ink { rgb: string; alpha?: number; width?: number; metres?: number; dash?: readonly [number, number]; casing?: number; under?: number; glow?: number; vital?: boolean; pulse?: boolean; keep?: boolean; hollow?: number; fadeTo?: number; hatch?: Hatch; whole?: boolean; thrown?: boolean; filmUncut?: boolean; film?: boolean; pen?: boolean; bright?: boolean; solid?: boolean; steady?: boolean; id?: string }

/** A fill's hatch: its lines' spacing and width, px, and their slant, degrees (Ink.hatch). */
interface Hatch { spacing: number; width: number; slant: number }

/** A point, m (the ground) or px (the screen). */
export interface Pt { x: number; y: number }

/** One frame's shapes, kept for the presses. */
export interface Shape { space: 0 | 1; kind: number; p: number[]; ink: Ink; anchor: number; goesOn?: boolean; bold?: number }

/** What the last pass reads. */
export interface MarkGpu {
  shapes: THREE.DataTexture; heads: THREE.DataTexture; list: THREE.DataTexture; anchors: THREE.DataTexture; heights: THREE.DataTexture; atlas: THREE.DataTexture;
  /** The closed woods' footprint over the box (woodsCover.ts; all 0 until setWoods). */
  woods: THREE.DataTexture;
  /** The buildings' roof tops over the box, m (woodsCover.ts roofsCover; 0 off every roof, all 0 until setRoofs). */
  roofs: THREE.DataTexture;
  /** Every drawn crown's footprint over the box (woodsCover.ts crownsCover; all 0 until setWoods), the roofs' grid. */
  crowns: THREE.DataTexture;
  /** The ground's box (x0, y0, size, m) and its tile's size; the screen's tile (px). */
  box: { x0: number; y0: number; size: number };
}
