/**
 * The battle's look: the painted model (a video game; the owner, 2026-11-27, after the sand-table chapter screen: "It
 * looks so good that it makes me want to have the whole game with that feeling", and his pick of the third round of
 * mock-ups: the table's painted ground at battle scale, today's houses through the paint with their roofs and
 * half-timbering, today's swaying trees, a 4 px tilt-shift top and bottom). Its paints for the ground, the woods and
 * the houses, and its last grade over the picture: the lamp's tint and pool, the tilt-shift. `?look=today` shows the
 * world as it was before (for comparing).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { convertToTexture, float, luminance, mix, saturation, screenSize, screenUV, smoothstep, vec2, vec3, vec4 } from 'three/tsl';

/** The battle's looks: the painted model, or the world as it was before it (for comparing). */
export type BattleLook = 'painted' | 'today';

/** The look the page draws: the painted model, unless `?look=today`. */
export const BATTLE_LOOK: BattleLook = new URLSearchParams(globalThis.location?.search ?? '').get('look') === 'today' ? 'today' : 'painted';

/** The painted model's ground colours by the ground's eight materials (meadow, field, forest floor, gravel, asphalt,
 * rock, water, yard), linear: the sand table's palette as its dive's end shows it (pastel meadows, cream fields, white
 * roads, pink built-up ground, a light blue river; sRGB, taken to linear). */
export const PAINT: readonly (readonly [number, number, number])[] = [[148, 176, 108], [218, 200, 152], [80, 105, 64], [205, 200, 185], [240, 236, 226], [160, 155, 140], [110, 150, 190], [214, 170, 160]]
  .map(c => c.map(v => (v / 255) ** 2.2) as unknown as readonly [number, number, number]);

/** sRGB 0–255 to a linear colour node. */
const paintOf = (c: readonly [number, number, number]) => vec3(...(c.map(v => (v / 255) ** 2.2) as [number, number, number]));
/** The painted model's trees: the table's lumps, one dark wood green to a light one by the crown's own light. */
export function paintTree(c: THREE.Node<'vec3'>): THREE.Node<'vec3'> {
  return mix(paintOf([46, 74, 42]), paintOf([116, 146, 82]), smoothstep(0.01, 0.14, luminance(c)));
}
/** The painted model's houses: clean plaster walls, one roof paint a house (`pick` 0–1 chooses it), no texture. */
export function paintHouse(isRoof: THREE.Node<'float'>, pick: THREE.Node<'float'>): THREE.Node<'vec3'> {
  const roof = mix(mix(paintOf([186, 92, 74]), paintOf([150, 70, 62]), smoothstep(0.3, 0.35, pick)), paintOf([96, 92, 96]), smoothstep(0.75, 0.8, pick));
  return mix(paintOf([236, 226, 204]), roof, isRoof);
}
/** A surface's own colour read through the paint: posterized half-way to six steps a channel (in sRGB), a little
 * richer and lighter, as a painted miniature has it (the owner, 2026-11-27: keep the roofs' variety and the walls'
 * timbering, windows and doors). */
export function paintSurface(c: THREE.Node<'vec3'>): THREE.Node<'vec3'> {
  // The steps by brightness, the hue kept (#439): stepped a channel at a time, a dark, nearly grey colour (the slate
  // roofs) had its red, green and blue rounded to different steps by its slightest variation, a camouflage of purple
  // and teal blocks.
  const luma = luminance(c.max(0)).max(1e-4), s = luma.pow(1 / 2.2), stepped = s.mul(6).add(0.5).floor().div(6).pow(2.2);
  return saturation(mix(c, c.max(0).mul(stepped.div(luma)), 0.5), float(1.15)).mul(1.08);
}

/** The painted relief's shading (the table's: lit from the north-west, steepened) from the world normal `n`. */
export function reliefShade(n: THREE.Node<'vec3'>): THREE.Node<'float'> {
  return n.x.mul(-0.707).add(n.z.mul(-0.707)).mul(3.5).add(1).clamp(0.6, 1.35);
}

/** The look's numbers: the lamp's tint, the lamp pool's darkening at the frame's corners, the tilt-shift's blur at the
 * frame's top and bottom (px at 720 p) and the share of the height in focus, the painted simplification (Kuwahara
 * radius, px; 0 none), the saturation and the shade's lift. */
const LOOK: Record<Exclude<BattleLook, 'today'>, { tint: readonly [number, number, number]; pool: number; blur: number; focus: number; paint: number; sat: number; lift: number }> = {
  painted: { tint: [1.04, 1.0, 0.93], pool: 0.4, blur: 4, focus: 0.72, paint: 0, sat: 1.0, lift: 0.02 },
};

/** The tilt-shift's blur at this pixel, px at 720 p: none in the band in focus, growing above and below it (`tilt`, the
 * look's own when none). */
export function tiltRadius(tilt?: THREE.Node<'float'>): THREE.Node<'float'> {
  const L = LOOK.painted, off = screenUV.y.sub(0.52).abs();
  return smoothstep(float(L.focus / 2), float(L.focus / 2 + 0.25), off).mul(tilt ?? float(L.blur));
}

/** `tex` at this pixel through the tilt-shift: `base` (its own sample, or a filtered one) in the band in focus, a disc
 * blur of 12 taps away from it, the more the farther (the world's in lookGrade, and the marks' in daylight.ts, so they
 * blur alike). */
export function tiltShifted(tex: THREE.TextureNode, base: THREE.Node<'vec3'>, tilt?: THREE.Node<'float'>): THREE.Node<'vec3'> {
  const px = vec2(1, 1).div(screenSize).mul(screenSize.y.div(720)), r = tiltRadius(tilt);
  let blur: THREE.Node<'vec3'> = vec3(0);
  for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2, d = k % 2 ? 1 : 0.55; blur = blur.add(tex.sample(screenUV.add(px.mul(vec2(Math.cos(a) * d, Math.sin(a) * d)).mul(r))).rgb); }
  return mix(base, blur.div(12), smoothstep(float(0.3), float(1.5), r));
}

/** The lamp's pool at this pixel: 1 in the middle, darker toward the frame's corners (a factor, linear light). */
export function lampPool(): THREE.Node<'float'> {
  return float(1).sub(smoothstep(0.3, 0.85, screenUV.sub(0.5).mul(vec2(1.4, 1)).length()).mul(LOOK.painted.pool));
}

/** The look's last grade laid over the finished picture `c` (after the mood, before the overlay); `c` itself for today's.
 * `tilt`, the tilt-shift's in px at 720 p (the look's own when none: the table's chain gives its own, larger at the
 * table's scale, closing to the battle's as the dive lands). */
export function lookGrade(c: THREE.Node<'vec4'>, tilt?: THREE.Node<'float'>): THREE.Node<'vec4'> {
  if (BATTLE_LOOK === 'today') return c;
  const L = LOOK[BATTLE_LOOK], tex = convertToTexture(c), px = vec2(1, 1).div(screenSize).mul(screenSize.y.div(720));
  const at = (dx: number, dy: number, r: THREE.Node<'float'> | number = 1) => tex.sample(screenUV.add(px.mul(vec2(dx, dy)).mul(r))).rgb;
  // The painted simplification: a Kuwahara filter (each pixel takes the mean of the calmest of its four quadrants).
  let base: THREE.Node<'vec3'> = at(0, 0);
  if (L.paint) {
    const quads = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy]) => {
      let sum: THREE.Node<'vec3'> = vec3(0), sq: THREE.Node<'float'> = float(0);
      for (let i = 0; i <= L.paint; i++) for (let j = 0; j <= L.paint; j++) { const s = at(i * sx!, j * sy!); sum = sum.add(s); sq = sq.add(luminance(s).mul(luminance(s))); }
      const n = (L.paint + 1) ** 2, mean = sum.div(n), v = sq.div(n).sub(luminance(mean).mul(luminance(mean)));
      return { mean, v };
    });
    base = quads[0]!.mean; let best: THREE.Node<'float'> = quads[0]!.v;
    for (const q of quads.slice(1)) { const pick = q.v.lessThan(best); base = pick.select(q.mean, base); best = pick.select(q.v, best); }
  }
  // The tilt-shift: a disc blur growing away from the band in focus (12 taps).
  const shifted = tiltShifted(tex, base, tilt);
  // The lamp: its warm tint, its pool darkening toward the corners; the palette's saturation.
  const pool = lampPool();
  // (The shade lifted a little, as the table's plaster is: no deep blacks under the lamp.)
  const lifted = shifted.mul(1 - L.lift).add(L.lift);
  return vec4(saturation(lifted.mul(vec3(...L.tint)), float(L.sat)).mul(pool), 1) as unknown as THREE.Node<'vec4'>;
}
