/**
 * The front as the units themselves draw it (in the strike video game; from the owner's two sketches of 2026-12-10: "I want to see the frontline be defined by the actual units. Assume the circles' diameter is the
 * firing range of a tank"). Every unit holds the ground within a radius of it; a side's circles that overlap are one
 * zone with one outline (no arc inside it); where the two sides' zones would overlap they share one border, the line
 * as far from the nearest of ours as from the nearest of theirs, and each zone stops there.
 *
 * The page (src/ui/frontZones.ts) writes the units into a row of texels (x, y, radius, side); each pixel's ground
 * point (markNode.ts) finds each side's nearest circle's edge, `g` (m outside it; less than 0 inside). Our zone is
 * where `max(gOurs, (gOurs - gTheirs) / 2)` is below 0, theirs likewise: the first term the circles' union, the
 * second the shared border. Each outline is a band just inside its zone's edge, so along the shared border the
 * green and the red line run side by side, as in the sketch. Nothing is drawn over open water or off the map
 * (`mask`, the land over the marks' box). Drawn as the projector's light (projector.ts): a thin bright core and its
 * glow, fringed toward the frame's corners, soft where the ground slopes.
 *
 * Cost: a loop over the units (30 or so) for the pixels inside the box round their circles only; on an RTX 5080 the
 * frame with it and without it measured the same (under 0.05 ms).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { If, Loop, abs, clamp, dot, exp, float, int, ivec2, length, max, mix, screenUV, select, smoothstep, texture, textureLoad, uniform, vec2, vec3 } from 'three/tsl';

type F = THREE.Node<'float'>;
type V2 = THREE.Node<'vec2'>;

/** The most units a frame, and the land's mask's size a side. */
export const ZONE_UNITS = 96, ZONE_MASK = 512;

/** What the zones' shader reads: the units' row (x, y, radius, side: 0 ours, 1 theirs), the land's mask over the
 * marks' box (1 land of the map, 0 open water or off it), and the numbers: whether zones are drawn, how many units,
 * the box round all their circles (x0, y0, x1, y1), and the marks' box (x0, y0, size). */
export const ZONES = (() => {
  const units = new THREE.DataTexture(new Float32Array(ZONE_UNITS * 4), ZONE_UNITS, 1, THREE.RGBAFormat, THREE.FloatType);
  units.minFilter = units.magFilter = THREE.NearestFilter; units.needsUpdate = true;
  const mask = new THREE.DataTexture(new Uint8Array(ZONE_MASK * ZONE_MASK), ZONE_MASK, ZONE_MASK, THREE.RedFormat, THREE.UnsignedByteType);
  mask.minFilter = mask.magFilter = THREE.LinearFilter; mask.needsUpdate = true;
  return { units, mask, u: { on: uniform(0), count: uniform(0), box: uniform(new THREE.Vector4()), ground: uniform(new THREE.Vector3(0, 0, 1)) } };
})();

/** The fill's strength: all through a zone, and more just inside its edge (fading over `edgeM` m). */
const LINE = { fill: 0.05, edge: 0.13, edgeM: 28 } as const;

/** The projector's light: ours, theirs (the lamp's gels). */
const GEL = { ours: [0.25, 1, 0.3], theirs: [1, 0.3, 0.14] } as const;
/** The projector: the line's core width, px, how far inside the edge it runs, px, its glow's reach, px, the colour
 * fringe at the frame's corner, px, and the slope (rise over run) from which the lens loses focus, fully at `blurTo`. */
const LAMP = { core: 2.2, inset: 4.5, glowPx: 3.5, fringePx: 3, blurFrom: 0.12, blurTo: 0.45 } as const;
const ink = (c: readonly number[]) => vec3(c[0]!, c[1]!, c[2]!);

/** Each side's nearest circle's edge (m outside it) at `q`, and the way from its unit to the pixel. */
function nearest(q: V2) {
  const gOurs = float(1e6).toVar(), gTheirs = float(1e6).toVar(), wayOurs = vec2(0, 1).toVar(), wayTheirs = vec2(0, 1).toVar();
  Loop({ start: int(0), end: int(ZONES.u.count), type: 'int', condition: '<' }, ({ i }: { i: THREE.Node<'int'> }) => {
    const unit = textureLoad(ZONES.units, ivec2(i, int(0))), off = q.sub(unit.xy), far = length(off), g = far.sub(unit.z), way = off.div(far.max(1e-3));
    If(unit.w.lessThan(0.5).and(g.lessThan(gOurs)), () => { gOurs.assign(g); wayOurs.assign(way); });
    If(unit.w.greaterThan(0.5).and(g.lessThan(gTheirs)), () => { gTheirs.assign(g); wayTheirs.assign(way); });
  });
  return { gOurs, gTheirs, wayOurs, wayTheirs };
}

/** The two zones' edges from the circles' fields `f`: px and m from each edge (less than 0 inside), and the way
 * across it on the screen (a unit vector, px per px). */
function zonesOf(f: ReturnType<typeof nearest>, jac: { x: V2; y: V2 }) {
  // Each zone's edge: its circles' union, or the shared border where that is nearer; the field's slope there, so
  // the outline keeps its width (the border's field is flatter than a circle's).
  const border = f.gOurs.sub(f.gTheirs).mul(0.5).toVar();
  const zone = (g: F, way: V2, other: V2, shared: F) => {
    const onBorder = shared.greaterThan(g), field = max(g, shared), slope = select(onBorder, way.sub(other).mul(0.5), way), steep = length(slope).max(0.12), normal = slope.div(steep);
    // (px from the zone's edge, less than 0 inside; across the edge, so the line keeps its width at a grazing view.)
    const across = vec2(dot(normal, jac.x), dot(normal, jac.y)), mpp = across.length().max(1e-4);
    return { px: field.div(steep).div(mpp).toVar(), metres: field.div(steep).toVar(), screen: across.div(mpp).toVar() };
  };
  return { ours: zone(f.gOurs, f.wayOurs, f.wayTheirs, border), theirs: zone(f.gTheirs, f.wayTheirs, f.wayOurs, border.negate()) };
}

/** Lays the zones on `colour` at the ground point `q` (m): `jac` how the point moves a px right and down, `seen` how
 * much of the ground the pixel sees (0 under a tree or a roof), `slope` the ground's steepness there (rise over run), `pass`
 * the projector's light let through by its acetate there (src/render/marks/projector.ts; `q` already bent by it). */
export function zonesOver(colour: THREE.Node<'vec3'>, q: V2, jac: { x: V2; y: V2 }, seen: F, slope: F, pass: F): void {
  const u = ZONES.u;
  If(u.on.greaterThan(0.5).and(q.x.greaterThan(u.box.x)).and(q.y.greaterThan(u.box.y)).and(q.x.lessThan(u.box.z)).and(q.y.lessThan(u.box.w)), () => {
    const { ours, theirs } = zonesOf(nearest(q), jac);
    // (On land of the map only; fainter under trees and roofs.)
    const land = smoothstep(0.35, 0.65, texture(ZONES.mask).sample(q.sub(u.ground.xy).div(u.ground.z)).level(float(0)).x);
    const lineSeen = mix(float(0.45), float(1), seen).mul(land).toVar(), washSeen = mix(float(0.5), float(1), seen).mul(land).toVar();
    for (const [z, rgb] of [[ours, GEL.ours], [theirs, GEL.theirs]] as const) {
      // The fill: very light, a little stronger just inside the edge: light added, not ink.
      const inside = clamp(float(0.5).sub(z.px), 0, 1), share = inside.mul(float(LINE.fill).add(exp(z.metres.min(0).div(LINE.edgeM)).mul(LINE.edge))).mul(washSeen);
      colour.addAssign(ink(rgb).mul(share).mul(0.55).mul(pass));
    }
    // The outline: a thin bright core and its glow, added; its colours fringed apart toward the frame's corners (the
    // lens), and soft and dimmer where the ground slopes steeply out of the lens's focus.
    const blur = smoothstep(LAMP.blurFrom, LAMP.blurTo, slope), soft = blur.mul(3.2).add(0.6), dim = float(1).sub(blur.mul(0.4));
    const radial = screenUV.sub(0.5).mul(2), fringe = radial.length().mul(LAMP.fringePx);
    for (const [z, rgb] of [[ours, GEL.ours], [theirs, GEL.theirs]] as const) {
      const shift = dot(z.screen, radial.normalize()).mul(fringe), line = (px: F) => {
        const off = abs(px.add(LAMP.inset)), core = clamp(float(LAMP.core).add(soft).sub(off).div(soft.mul(2)), 0, 1);
        return core.add(exp(off.negate().div(float(LAMP.glowPx).add(blur.mul(6)))).mul(0.22)).mul(dim).mul(lineSeen).mul(pass);
      };
      const lit = vec3(line(z.px.sub(shift)).mul(rgb[0]), line(z.px).mul(rgb[1]), line(z.px.add(shift)).mul(rgb[2]));
      // (Light on the ground: it brightens what it falls on, and a little more on its own.)
      colour.assign(colour.add(colour.mul(lit).mul(1.1)).add(lit.mul(0.2)));
    }
  });
}
