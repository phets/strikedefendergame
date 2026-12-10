/**
 * The front as the units themselves draw it (in the strike video game; a MOCK-UP, `?frontlook=u`, from the owner's
 * two sketches: "I want to see the frontline be defined by the actual units. Assume the circles' diameter is the
 * firing range of a tank"). Every unit holds the ground within a radius of it; a side's circles that overlap are one
 * zone with one outline (no arc inside it); where the two sides' zones would overlap they share one border, the line
 * as far from the nearest of ours as from the nearest of theirs, and each zone stops there.
 *
 * The page (src/ui/frontZones.ts) writes the units into a row of texels (x, y, radius, side); each pixel's ground
 * point (markNode.ts) finds each side's nearest circle's edge, `g` (m outside it; less than 0 inside). Our zone is
 * where `max(gOurs, (gOurs - gTheirs) / 2)` is below 0, theirs likewise: the first term the circles' union, the
 * second the shared border. Each outline is a band just inside its zone's edge, so along the shared border the
 * green and the red line run side by side, as in the sketch.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { If, Loop, abs, clamp, dot, exp, float, int, ivec2, length, max, mix, select, textureLoad, uniform, vec2, vec3 } from 'three/tsl';

type F = THREE.Node<'float'>;
type V2 = THREE.Node<'vec2'>;

/** The most units a frame. */
export const ZONE_UNITS = 96;

/** What the zones' shader reads: the units' row (x, y, radius, side: 0 ours, 1 theirs), and the numbers: whether
 * zones are drawn, how many units, the box round all their circles (x0, y0, x1, y1), the outlines' width, px, and
 * the fill's strength (0: none). */
export const ZONES = (() => {
  const units = new THREE.DataTexture(new Float32Array(ZONE_UNITS * 4), ZONE_UNITS, 1, THREE.RGBAFormat, THREE.FloatType);
  units.minFilter = units.magFilter = THREE.NearestFilter; units.needsUpdate = true;
  return { units, u: { on: uniform(0), count: uniform(0), box: uniform(new THREE.Vector4()), width: uniform(4), fill: uniform(1) } };
})();

/** The zones' colours (the screen's own): ours, theirs, and the dark under each outline. */
const INK = { ours: [0.2, 0.86, 0.46], theirs: [0.96, 0.27, 0.19], dark: [0.02, 0.05, 0.04] } as const;
const ink = (c: readonly number[]) => vec3(c[0]!, c[1]!, c[2]!);

/** Lays the zones on `colour` at the ground point `q` (m): `jac` how the point moves a px right and down, `seen` how
 * much of the ground the pixel sees (0 under a tree or a roof). */
export function zonesOver(colour: THREE.Node<'vec3'>, q: V2, jac: { x: V2; y: V2 }, seen: F): void {
  const u = ZONES.u;
  If(u.on.greaterThan(0.5).and(q.x.greaterThan(u.box.x)).and(q.y.greaterThan(u.box.y)).and(q.x.lessThan(u.box.z)).and(q.y.lessThan(u.box.w)), () => {
    // Each side's nearest circle's edge, m outside it, and the way from its unit to the pixel.
    const gOurs = float(1e6).toVar(), gTheirs = float(1e6).toVar(), wayOurs = vec2(0, 1).toVar(), wayTheirs = vec2(0, 1).toVar();
    Loop({ start: int(0), end: int(u.count), type: 'int', condition: '<' }, ({ i }: { i: THREE.Node<'int'> }) => {
      const unit = textureLoad(ZONES.units, ivec2(i, int(0))), off = q.sub(unit.xy), far = length(off), g = far.sub(unit.z), way = off.div(far.max(1e-3));
      If(unit.w.lessThan(0.5).and(g.lessThan(gOurs)), () => { gOurs.assign(g); wayOurs.assign(way); });
      If(unit.w.greaterThan(0.5).and(g.lessThan(gTheirs)), () => { gTheirs.assign(g); wayTheirs.assign(way); });
    });
    // Each zone's edge: its circles' union, or the shared border where that is nearer; the field's slope there, so
    // the outline keeps its width (the border's field is flatter than a circle's).
    const border = gOurs.sub(gTheirs).mul(0.5).toVar();
    const zone = (g: F, way: V2, other: V2, shared: F) => {
      const onBorder = shared.greaterThan(g), field = max(g, shared), slope = select(onBorder, way.sub(other).mul(0.5), way), steep = length(slope).max(0.12), normal = slope.div(steep);
      // (px from the zone's edge, less than 0 inside; across the edge, so the line keeps its width at a grazing view.)
      const mpp = vec2(dot(normal, jac.x), dot(normal, jac.y)).length().max(1e-4);
      return { px: field.div(steep).div(mpp).toVar(), metres: field.div(steep).toVar() };
    };
    const ours = zone(gOurs, wayOurs, wayTheirs, border), theirs = zone(gTheirs, wayTheirs, wayOurs, border.negate());
    const lineSeen = mix(float(0.45), float(1), seen).toVar(), washSeen = mix(float(0.5), float(1), seen).toVar(), w = u.width;
    for (const [z, rgb] of [[ours, INK.ours], [theirs, INK.theirs]] as const) {
      // The fill: very light, a little stronger just inside the edge.
      const inside = clamp(float(0.5).sub(z.px), 0, 1);
      colour.assign(mix(colour, ink(rgb), inside.mul(float(0.05).add(exp(z.metres.min(0).div(28)).mul(0.13))).mul(u.fill).mul(washSeen)));
    }
    for (const [z, rgb] of [[ours, INK.ours], [theirs, INK.theirs]] as const) {
      // The outline: a band `w` px wide just inside the edge, a soft dark under it.
      const off = abs(z.px.add(w.mul(0.5)));
      colour.assign(mix(colour, ink(INK.dark), clamp(w.mul(0.5).add(1.4).sub(off), 0, 1).mul(clamp(float(0.5).sub(z.px), 0, 1)).mul(0.28).mul(lineSeen)));
      colour.assign(mix(colour, ink(rgb), clamp(w.mul(0.5).add(0.5).sub(off), 0, 1).mul(0.95).mul(lineSeen)));
    }
  });
}
