/**
 * The projector look for every mark on the ground (in the strike video game; the owner's decision of 2026-12-10: the
 * marks as light thrown by an overhead projector through an acetate sheet onto the table's terrain, always). markNode.ts
 * lays the ground's marks as light with it, frontZones.ts the front's zones; src/ui/projectorDust.ts the dust in the beam.
 *
 * - **Light, not ink:** a mark brightens what it falls on in its colour and adds a little of its own; a dark mark is
 *   the sheet's ink holding light back, a soft shadow. The colours stay the projector's slightly washed ones (the owner,
 *   2026-12-10: "the color from overhead projectors are never completely saturated").
 * - **The sheet's flaws** (acetate.ts): the light dimmed under dust specks, fibres, smudges and fingerprints, and bent a
 *   little aside by them. Held to the sheet, so to the ground (the projector stands straight over the table): they stay
 *   put on the projected picture as the camera moves, and show only where light falls. Two layers of the sheet's
 *   picture at different sizes and turns, so its tiling is not seen; read at the mip level of the pixel's footprint, so
 *   nothing sparkles or crawls far off.
 * - **The lens:** soft where the ground slopes out of its focus, colours a little apart toward the frame's corners.
 *
 * Cost: two texture reads a ground pixel, and a few sums a shape; no pass of its own.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { abs, clamp, dot, exp, float, log2, max, screenUV, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import { SHEET, acetateSheet, mipsOf } from './acetate';

type F = THREE.Node<'float'>;
type V2 = THREE.Node<'vec2'>;
type V3 = THREE.Node<'vec3'>;

/** The sheet's picture laid over the ground: its two layers' sizes, m (one repeat), the second's turn (rad) and share,
 * and the most the light is bent aside, m. */
const LAY = { firstM: 1700, secondM: 2630, turn: 0.64, second: 0.55, bendM: 8 } as const;
/** The lens: the slope (rise over run) from which it loses focus, fully at `blurTo`; how soft a mark's edge is then, px;
 * how far its colours part at the frame's corner, px. */
const LENS = { blurFrom: 0.12, blurTo: 0.45, softPx: 3.5, fringePx: 1.6 } as const;
/** The light on the ground: how much it brightens what it falls on, how much it adds of its own, and how dark a dark
 * mark's shadow is. */
export const LIGHT = { lift: 1.1, own: 0.2, shadow: 0.55 } as const;
/** The gels of the lines the projector throws (the front's zones, the rings at the vehicles' feet): ours, theirs (the
 * owner, 2026-12-10: the slightly orange red is fine, never saturated further). Ours is the friendly blue of a 1985
 * map (the owner, 2026-12-11: "change all friendly coloring to blue"), the one token every mark of ours is drawn in:
 * the console's marks take it too (src/ui/styles/console.ts OURS). */
export const GEL = { ours: [0.05, 0.3, 1], theirs: [1, 0.3, 0.14] } as const;
/** A thrown line: its core's half width, px, its glow's reach, px, and the colour fringe at the frame's corner, px. */
const LINE = { core: 2.2, glowPx: 3.5, fringePx: 3 } as const;
/** A thrown line's width, px: the front's zones' outlines', for a mark's stroke to match them (Ink.thrown). */
export const THROWN_WIDTH = LINE.core * 2;
/** Their gel as a mark's ink, "r,g,b" (the enemy's arrows, a refusal's cross): the slightly orange red, never
 * saturated further. */
export const GEL_THEIRS_INK = GEL.theirs.map(c => Math.round(c * 255)).join(',');
/** Our gel as a mark's ink, "r,g,b" (the position's ring, and every mark of ours in the console style). */
export const GEL_OURS_INK = GEL.ours.map(c => Math.round(c * 255)).join(',');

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

/** Draws the sheet's flaws into its picture, the first time only (about 0.2 s: a battle's set-up). */
export function paintSheet(): void {
  if (PROJECTOR.isPainted) return;
  const levels = PROJECTOR.sheet.mipmaps as unknown as { data: Uint8Array }[];
  mipsOf(acetateSheet(), SHEET.size).forEach((m, k) => levels[k]!.data.set(m.data));
  PROJECTOR.sheet.needsUpdate = true; PROJECTOR.isPainted = true;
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

/** The lens at a ground pixel whose ground slopes `slope` (rise over run): how blurred (0 to 1), the edge's softness, px,
 * and the colours' parting, px. */
export function lensAt(slope: F): { blur: F; soft: F; fringe: F } {
  const blur = smoothstep(LENS.blurFrom, LENS.blurTo, slope);
  return { blur, soft: blur.mul(LENS.softPx).add(1), fringe: screenUV.sub(0.5).mul(2).length().mul(LENS.fringePx) };
}

/** Lays the light `light` (its colour times its strength, each channel its own) on `colour`, and the shadow `shadow`
 * (0 to 1) of the sheet's dark ink. */
export function lightOn(colour: THREE.Node<'vec3'>, light: V3, shadow: F = float(0)): void {
  colour.mulAssign(float(1).sub(shadow.mul(LIGHT.shadow)));
  colour.assign(colour.add(colour.mul(light).mul(LIGHT.lift)).add(light.mul(LIGHT.own)));
}

/** How dark an ink of colour `rgb` is on the sheet (0 a bright one, toward 1 black): the light it holds back. */
export const darkOf = (rgb: V3): F => float(1).sub(max(rgb.x, max(rgb.y, rgb.z))).max(0);

/** A thrown line's light (0 to about 1.2) `off` px from its middle, the lens `blur` there (lensAt): a thin bright core
 * and its glow, soft and dimmer out of focus. */
function lineLight(off: F, blur: F): F {
  const soft = blur.mul(3.2).add(0.6), core = clamp(float(LINE.core).add(soft).sub(off).div(soft.mul(2)), 0, 1);
  return core.add(exp(off.negate().div(float(LINE.glowPx).add(blur.mul(6)))).mul(0.22)).mul(float(1).sub(blur.mul(0.4)));
}

/** A thrown line's light in colour `rgb`: `d` px from its middle (signed), `across` the way across it on the screen (a
 * unit vector), `blur` the lens's there: its red and blue parted along the frame's radius (the lens's fringe). Its core
 * `half` px each side where given (a mark's thinner stroke: its ticks), else the front's outlines'. */
export function thrownLine(d: F, across: V2, blur: F, rgb: V3, half?: F): V3 {
  const radial = screenUV.sub(0.5).mul(2), shift = dot(across, radial.normalize()).mul(radial.length().mul(LINE.fringePx));
  const lit = (off: F) => lineLight(half ? off.add(float(LINE.core).sub(half)).max(0) : off, blur);
  return vec3(lit(abs(d.sub(shift))).mul(rgb.x), lit(abs(d)).mul(rgb.y), lit(abs(d.add(shift))).mul(rgb.z));
}
