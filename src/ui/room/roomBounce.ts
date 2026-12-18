/**
 * The operations room's bounce's tints (in the strike video game; the ops-room main screen, `?room=ops`, P3 and P6 of
 * the build plan, the owner's rule of 2026-12-17: the room lit only by its three projectors, the rest by their
 * bounce): each projector's bright area throws back a little of its light into the room, from where it lies, so the
 * room is faint, brightest near the three bright areas, cooler near the screens and green near the table. The tints
 * colour the baked bounce (roomLightmap.ts: the lightmap's three channels, P6) and, for what the lightmap does not
 * cover, the stand-in's fill (roomLights.ts: a soft point light in front of each screen and over the map). A screen throws its slide's average colour
 * (cooled a little), the table its map's green; each only while its projector is on, so a projector off takes its
 * bounce away.
 *
 * Pure: the projectors' states in, each bounce's colour out (linear, the light's colour times its strength).
 *
 * @module
 */

/** A projector's state: how far it is on (0 to 1) and the colour its bright area throws back (linear, 0 to 1). */
export interface ProjectorLight { on: number; rgb: readonly [number, number, number] }

/** The bounce's strengths (a point light's, candela, of a fully lit white area), a screen's cool cast, and the table's
 * map's mean colour (the painted relief's greens and creams under the lamp, linear). */
export const BOUNCE = { screen: 0.8, table: 2.2, cool: [0.9, 0.97, 1.06], map: [0.34, 0.42, 0.2] } as const;

/** Each bright area's bounce: its colour times its strength (linear). */
interface Bounce { left: [number, number, number]; middle: [number, number, number]; table: [number, number, number] }

/** The room's bounce from the left screen's, the middle screen's and the table's projectors (the table's colour is its
 * map's, fixed). */
export function bounceOf(left: ProjectorLight, middle: ProjectorLight, table: Pick<ProjectorLight, 'on'>): Bounce {
  const share = (v: number) => Math.max(0, Math.min(1, v));
  const screen = (s: ProjectorLight) => [0, 1, 2].map(c => share(s.on) * s.rgb[c]! * BOUNCE.screen * BOUNCE.cool[c]!) as [number, number, number];
  return { left: screen(left), middle: screen(middle), table: [0, 1, 2].map(c => share(table.on) * BOUNCE.map[c]! * BOUNCE.table) as [number, number, number] };
}
