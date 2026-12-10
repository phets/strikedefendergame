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
import { clamp, float, log2, max, screenUV, smoothstep, texture, vec2 } from 'three/tsl';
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
const LIGHT = { lift: 1.1, own: 0.2, shadow: 0.55 } as const;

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
