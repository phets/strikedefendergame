/**
 * The projector look for every mark on the ground (in the strike video game; the owner's decision of 2026-12-10: the
 * marks as light thrown by an overhead projector through an acetate sheet onto the table's terrain, always). markNode.ts
 * lays the ground's marks as light with it, frontZones.ts the front's zones; src/ui/projectorDust.ts the dust in the beam.
 *
 * - **Ink, not light** (the owner, 2026-12-11: "drawn with a felt tip pen on an acetate slide and projected. This
 *   means they filter light and can only make it darker"): a mark is felt-tip ink on the sheet, holding back the light
 *   that falls through it (feltTip.ts): it darkens and tints what it falls on, never brightens it. Its stroke is a felt
 *   tip's, streaky and uneven (feltGrain.ts), its line straight.
 * - **The sheet's flaws** (acetate.ts): the light dimmed under dust specks, fibres, smudges and fingerprints, and bent a
 *   little aside by them. Held to the sheet, so to the ground (the projector stands straight over the table): they stay
 *   put on the projected picture as the camera moves, and show only where light falls. Two layers of the sheet's
 *   picture at different sizes and turns, so its tiling is not seen; read at the mip level of the pixel's footprint, so
 *   nothing sparkles or crawls far off.
 * - **The lens:** soft where the ground slopes out of its focus; its lateral chromatic aberration (the owner,
 *   2026-12-12: "I would like to see it in the new blue and red too"): each colour of the light through the sheet lands
 *   a little apart, red out from the lens's axis and blue in, more toward the throw's edge (`lensShift`). The ink's
 *   shadow is laid for each channel where that channel lands, so a line's one rim holds back only red (a cyan-green
 *   fringe on light ground) and its other only blue (a warm one): still only ever darker.
 *
 * Cost: two texture reads a ground pixel, two more where a stroke covers it (its grain), and a few sums a shape; no
 * pass of its own.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { abs, clamp, float, length, log2, max, min, mix, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import { SHEET, acetateSheet, mipsOf } from './acetate';
import { paintGrain } from './feltTip';

type F = THREE.Node<'float'>;
type V2 = THREE.Node<'vec2'>;
type V3 = THREE.Node<'vec3'>;

/** The sheet's picture laid over the ground: its two layers' sizes, m (one repeat), the second's turn (rad) and share,
 * and the most the light is bent aside, m. */
const LAY = { firstM: 1700, secondM: 2630, turn: 0.64, second: 0.55, bendM: 8 } as const;
/** The lens: the slope (rise over run) from which it loses focus, fully at `blurTo`; how soft a mark's edge is then, px. */
const LENS = { blurFrom: 0.12, blurTo: 0.45, softPx: 3.5 } as const;
/** The lens's chromatic aberration: how far red lands from green (and blue the other way) for each metre from its axis
 * on the ground, the least radius it is reckoned at (m: it shows near the axis too), and the most it parts on the
 * screen, px (close up, the metres' parting would be a wide band). */
const ABERRATION = { perM: 0.0025, fromM: 1200, mostPx: 1.3 } as const;
/** The lens's axis on the ground (m): the marks' square's middle (markNode.ts sets it). */
export const LENS_AXIS = uniform(new THREE.Vector2());
/** The inks of the lines the projector throws (the front's zones, the rings at the vehicles' feet), as what each lets
 * through (feltTip.ts inkOf): ours a deep translucent blue, theirs a red-orange felt tip (the owner, 2026-12-10: the
 * slightly orange red is fine, never saturated further). Ours is the friendly blue of a 1985
 * map (the owner, 2026-12-11: "change all friendly coloring to blue"), the one token every mark of ours is drawn in:
 * the console's marks take it too (src/ui/styles/console.ts OURS). */
export const GEL = { ours: [0.05, 0.3, 1], theirs: [1, 0.3, 0.14], aim: [0.02, 0.55, 0.28] } as const;
/** A thrown line's half width, px (a felt tip's stroke: wide enough to read as ink on a dark wood). */
const LINE = { core: 2.9 } as const;
/** A thrown line's width, px: the front's zones' outlines', for a mark's stroke to match them (Ink.thrown). */
export const THROWN_WIDTH = LINE.core * 2;
/** Their gel as a mark's ink, "r,g,b" (the enemy's arrows, a refusal's cross): the slightly orange red, never
 * saturated further. */
export const GEL_THEIRS_INK = GEL.theirs.map(c => Math.round(c * 255)).join(',');
/** Our gel as a mark's ink, "r,g,b" (the position's ring, and every mark of ours in the console style). */
export const GEL_OURS_INK = GEL.ours.map(c => Math.round(c * 255)).join(',');
/** The aiming ink, "r,g,b" (the owner, 2026-12-12: "Draw our aiming symbols in green"): a deep felt-tip green for
 * everything we draw to aim (the call's lane, its dots and rings, the cursor's ring, a guided weapon's target and
 * launch): green means where we aim, blue stays ours (zones, the rear edge), red theirs. An emerald, little red in it:
 * it darkens a pale field to a clear green, and stays a clear hue from the side hit's grass green (src/ui/bullseyePlate.ts)
 * and from our blue. */
export const GEL_AIM_INK = GEL.aim.map(c => Math.round(c * 255)).join(',');
/** The aiming symbology in black on its own cutouts of film (the owner, 2026-12-12: "I want to try the aiming symbology
 * to be black, it isn't visible enough as it stands. I would also like the symbology to be drawn on a little acetate
 * cutout, so that it filters out a little more projector light and has a visible edge like the slides in the intro";
 * then "make black aim the default"): the default; `?aim=green` switches back to the green (GEL_AIM_INK). */
export const AIM_BLACK = typeof location === 'undefined' || new URLSearchParams(location.search).get('aim') !== 'green';
export const AIM_BLACK_INK = '16,16,18', AIM_BLACK_IDLE = '64,64,66';
/** The inks whose ground marks lie on a cutout of film (markNode.ts filmOver): the black aim's, where it is chosen. */
export const FILM_INKS: ReadonlySet<string> = new Set(AIM_BLACK ? [AIM_BLACK_INK, AIM_BLACK_IDLE] : []);
/** A cutout of film under a mark (the owner's black aim): its margin round the ink, m (the owner, 2026-12-12: "the
 * same at every zoom", so held to the ground, not the screen: about 9 px at play distance), and how far apart two
 * shapes' cutouts are still joined smoothly, px; the light it lets through (0.88: the owner, 2026-12-12, "subtler" than
 * 0.68), one flat tint with no line at its cut (the owner: no thin dark line, no shading), only its red a little out and
 * its blue a little in, px (the intro's slides' fringes); how much of the felt's grain shows in its ink, and the
 * strength from which a stroke on it is full black (a call ordered, 0.85; a preview's lighter hand is greyer); how far
 * past its cut a pixel still reads the film, px; how much coarser the sheet's broad bend is read than the ground's px
 * (its cut takes back the rest of the bend: markNode.ts). */
export const FILM = { marginM: 5, joinPx: 16, pass: 0.88, fringePx: 0.7, grain: 0.25, fullAt: 0.85, reachPx: 14, bendBlur: 32 } as const;
/** The one pen every stroke on film is drawn with, m wide on the table (the owner, 2026-12-12: "All strokes on the map
 * have the same width (the stabilo felt tip pens)"): held to the ground as a real line on the acetate is, so it is
 * thinner from far and broader close up, the marks' proportions kept at every zoom (about 3 px at play distance, 650 m).
 * Thinner than a px far off, it is drawn a px wide and as much fainter (markNode.ts: the same ink across it, no
 * shimmer), never widened. */
export const PEN_M = 1.6;
/** The metres a px covers at play distance (the mid camera, 650 m, at 1366 x 768): a film mark's sizes, given in px as
 * they look there, are laid on the map at this many metres a px, so they scale with the map, not the screen. */
export const MAP_MPP = 0.55;
/** `colour` under the film cut round a group of marks (FILM_INKS'): `d` px from the cut (less than 0 inside). The film
 * dims the light under it, one flat tint, its cut only the tint's step: its red's a little out and its blue's a little
 * in (the intro's slides' fringes), no line. */
export function filmOver(colour: THREE.Node<'vec3'>, d: F): void {
  const under = (at: F) => clamp(float(0.5).sub(at), 0, 1);
  colour.mulAssign(mix(vec3(1), vec3(FILM.pass), vec3(under(d.sub(FILM.fringePx)), under(d), under(d.add(FILM.fringePx)))));
}

/** A blank sheet's texel: lets the light through whole (red 0.8, times 1.25) and bends none (green, blue 0.5). */
const CLEAR = [204, 128, 128, 255] as const;

/** The sheet's picture: clear until it is first drawn (paintSheet), so a mark laid before then still shows. */
const PROJECTOR = (() => {
  const blank = new Uint8Array(SHEET.size * SHEET.size * 4);
  for (let k = 0; k < blank.length; k += 4) blank.set(CLEAR, k);
  const levels = mipsOf(blank, SHEET.size), sheet = new THREE.DataTexture(levels[0]!.data, SHEET.size, SHEET.size, THREE.RGBAFormat, THREE.UnsignedByteType);
  sheet.mipmaps = levels as unknown as THREE.DataTexture['mipmaps'];
  sheet.wrapS = sheet.wrapT = THREE.RepeatWrapping;
  sheet.magFilter = THREE.LinearFilter; sheet.minFilter = THREE.LinearMipmapLinearFilter; sheet.generateMipmaps = false;
  sheet.needsUpdate = true;
  return { sheet, isPainted: false };
})();

/** The sheet's picture (its flaws, painted by paintSheet at a battle's set-up), for the projection board's dust
 * (src/ui/board/whiteboard.ts): the same stage glass. */
export const sheetPicture = (): THREE.DataTexture => PROJECTOR.sheet;

/** Draws the sheet's flaws into its picture, and the felt's grain into its own, the first time only (about 0.2 s: a
 * battle's set-up). */
export function paintSheet(): void {
  if (PROJECTOR.isPainted) return;
  const levels = PROJECTOR.sheet.mipmaps as unknown as { data: Uint8Array }[];
  mipsOf(acetateSheet(), SHEET.size).forEach((m, k) => levels[k]!.data.set(m.data));
  PROJECTOR.sheet.needsUpdate = true; PROJECTOR.isPainted = true;
  paintGrain();
}

/** The sheet at ground point `q` (m), `mpp` the metres a px covers there: the light it lets through (`pass`, about 1)
 * and how far aside it bends it (`bend`, m). */
export function sheetAt(q: V2, mpp: F): { pass: F; bend: V2 } {
  const t = texture(PROJECTOR.sheet), c = Math.cos(LAY.turn), s = Math.sin(LAY.turn);
  const read = (at: V2, sizeM: number) => t.sample(at.div(sizeM)).level(clamp(log2(mpp.mul(SHEET.size / sizeM).max(1e-4)), 0, 10));
  const a = read(q, LAY.firstM), b = read(vec2(q.x.mul(c).sub(q.y.mul(s)), q.x.mul(s).add(q.y.mul(c))).add(vec2(311, 157)), LAY.secondM);
  // (Shadows a little deeper than the sheet's share: the light is what shows them.)
  const pass = a.x.mul(1.25).mul(float(1).sub(float(1).sub(b.x.mul(1.25)).mul(LAY.second))).pow(1.4);
  const bendB = b.yz.sub(0.5).mul(2), back = vec2(bendB.x.mul(c).add(bendB.y.mul(s)), bendB.y.mul(c).sub(bendB.x.mul(s)));
  return { pass, bend: a.yz.sub(0.5).mul(2).add(back.mul(LAY.second)).mul(LAY.bendM) };
}

/** The lens at a ground pixel whose ground slopes `slope` (rise over run): how blurred (0 to 1) and the edge's softness,
 * px. */
export function lensAt(slope: F): { blur: F; soft: F } {
  const blur = smoothstep(LENS.blurFrom, LENS.blurTo, slope);
  return { blur, soft: blur.mul(LENS.softPx).add(1) };
}

/** Where the lens lands red at ground point `q` (m) against green, `mpp` the metres a px covers there: a shift (m) out
 * from the lens's axis (blue lands as far the other way). Held to the ground, so it never moves as the camera does. */
export function lensShift(q: V2, mpp: F): V2 {
  const off = q.sub(LENS_AXIS), r = length(off);
  return off.div(r.max(1)).mul(min(max(r, ABERRATION.fromM).mul(ABERRATION.perM), mpp.mul(ABERRATION.mostPx)));
}

/** A thrown line's ink (0 to 1: how much of the line covers) `off` px from its middle, the lens `blur` there (lensAt),
 * its half width `half` px: a straight-edged stroke, softer out of focus (no glow: ink only holds light back). */
function lineCover(off: F, blur: F, half: F): F {
  const soft = blur.mul(3.2).add(1);
  return clamp(half.add(soft.mul(0.5)).sub(off).div(soft), 0, 1).mul(float(1).sub(blur.mul(0.4)));
}

/** A thrown line's ink, each channel how much of it covers there: `d` px from its middle (signed, along the way across
 * it that `parting` is measured on), `blur` the lens's there, `parting` how far red's shadow lands from green's across
 * it, px (lensShift's, across the line; blue's as far the other way). `half` px each side where given (a mark's thinner
 * stroke: its ticks), else the front's outlines'. */
export function thrownInk(d: F, parting: F, blur: F, half?: F): V3 {
  const w = half ?? float(LINE.core), lit = (off: F) => lineCover(off, blur, w);
  return vec3(lit(abs(d.sub(parting))), lit(abs(d)), lit(abs(d.add(parting))));
}
