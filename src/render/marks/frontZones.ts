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
 * **The movement's cue** (`cue`, the mock-up's rival ways to show which way the shared border is moving, with no
 * symbol): each unit carries its stretch's flow (1 we advance, -1 we are pushed back) and where it was 15 s ago.
 * - 1, pulse: crests of light in the advancing side's fill, lapping at the border.
 * - 2, pressure: the advancing side's colour glows at the border and bleeds across it, breathing; its line the bolder.
 * - 3, wake: the border's place of 15 s ago left as a ghost, the ground between in the gainer's colour.
 * - 4, creep: wet tongues of the advancing side's colour seep across the border and dry.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { If, Loop, abs, clamp, cos, dot, exp, float, int, ivec2, length, max, mix, pow, select, smoothstep, texture, textureLoad, uniform, vec2, vec3 } from 'three/tsl';
import { FRONT } from './frontField';

type F = THREE.Node<'float'>;
type V2 = THREE.Node<'vec2'>;

/** The most units a frame. */
export const ZONE_UNITS = 96;

/** What the zones' shader reads: the units' two rows (x, y, radius, side: 0 ours, 1 theirs; then the flow, and x, y, radius of 15 s ago), and the numbers: whether
 * zones are drawn, how many units, the box round all their circles (x0, y0, x1, y1), the outlines' width, px, 
 * the fill's strength (0: none), the movement's cue (0: none) and the cues' clock, s. */
export const ZONES = (() => {
  const units = new THREE.DataTexture(new Float32Array(ZONE_UNITS * 2 * 4), ZONE_UNITS, 2, THREE.RGBAFormat, THREE.FloatType);
  units.minFilter = units.magFilter = THREE.NearestFilter; units.needsUpdate = true;
  return { units, u: { on: uniform(0), count: uniform(0), box: uniform(new THREE.Vector4()), width: uniform(4), fill: uniform(1), cue: uniform(0), time: uniform(0) } };
})();

/** The zones' colours (the screen's own): ours, theirs, and the dark under each outline. */
const INK = { ours: [0.2, 0.86, 0.46], oursLight: [0.72, 1, 0.8], theirs: [0.96, 0.27, 0.19], theirsLight: [1, 0.62, 0.5], dark: [0.02, 0.05, 0.04] } as const;
const TAU = Math.PI * 2;
const ink = (c: readonly number[]) => vec3(c[0]!, c[1]!, c[2]!);

/** Lays the zones on `colour` at the ground point `q` (m): `jac` how the point moves a px right and down, `seen` how
 * much of the ground the pixel sees (0 under a tree or a roof). */
export function zonesOver(colour: THREE.Node<'vec3'>, q: V2, jac: { x: V2; y: V2 }, seen: F): void {
  const u = ZONES.u;
  If(u.on.greaterThan(0.5).and(q.x.greaterThan(u.box.x)).and(q.y.greaterThan(u.box.y)).and(q.x.lessThan(u.box.z)).and(q.y.lessThan(u.box.w)), () => {
    // Each side's nearest circle's edge, m outside it, and the way from its unit to the pixel.
    const gOurs = float(1e6).toVar(), gTheirs = float(1e6).toVar(), wayOurs = vec2(0, 1).toVar(), wayTheirs = vec2(0, 1).toVar();
    const flowSum = float(0).toVar(), weightSum = float(1e-6).toVar(), gOursThen = float(1e6).toVar(), gTheirsThen = float(1e6).toVar();
    Loop({ start: int(0), end: int(u.count), type: 'int', condition: '<' }, ({ i }: { i: THREE.Node<'int'> }) => {
      const unit = textureLoad(ZONES.units, ivec2(i, int(0))), off = q.sub(unit.xy), far = length(off), g = far.sub(unit.z), way = off.div(far.max(1e-3));
      If(unit.w.lessThan(0.5).and(g.lessThan(gOurs)), () => { gOurs.assign(g); wayOurs.assign(way); });
      If(unit.w.greaterThan(0.5).and(g.lessThan(gTheirs)), () => { gTheirs.assign(g); wayTheirs.assign(way); });
      // (The flow there: the near units' own, each weighed by how near its circle's edge is, so it eases along the border.)
      const then = textureLoad(ZONES.units, ivec2(i, int(1))), weight = exp(g.max(-200).negate().div(45)), gThen = length(q.sub(then.yz)).sub(then.w);
      flowSum.addAssign(weight.mul(then.x)); weightSum.addAssign(weight);
      If(unit.w.lessThan(0.5), () => { gOursThen.assign(gOursThen.min(gThen)); }).Else(() => { gTheirsThen.assign(gTheirsThen.min(gThen)); });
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
    const lineSeen = mix(float(0.45), float(1), seen).toVar(), washSeen = mix(float(0.5), float(1), seen).toVar();
    for (const [z, rgb] of [[ours, INK.ours], [theirs, INK.theirs]] as const) {
      // The fill: very light, a little stronger just inside the edge.
      const inside = clamp(float(0.5).sub(z.px), 0, 1);
      colour.assign(mix(colour, ink(rgb), inside.mul(float(0.05).add(exp(z.metres.min(0).div(28)).mul(0.13))).mul(u.fill).mul(washSeen)));
    }
    // The movement's cue, where the two zones meet: `b` m past the shared border toward the enemy's side.
    // (The border's own field, not straightened by its slope: it has no seam where the nearest unit changes.)
    const b = border.mul(1.25).toVar(), mppB = vec2(dot(wayOurs, jac.x), dot(wayOurs, jac.y)).length().max(1e-4).toVar(), bpx = b.div(mppB).toVar();
    const meet = float(1).sub(smoothstep(0, 45, max(gOurs, gTheirs))).mul(washSeen).toVar(), flow = flowSum.div(weightSum).clamp(-1, 1).toVar(), fwd = max(flow, 0).toVar(), back = max(flow.negate(), 0).toVar(), t = u.time;
    const isCue = (k: number) => u.cue.greaterThan(k - 0.5).and(u.cue.lessThan(k + 0.5));
    const boldOurs = float(1).toVar(), boldTheirs = float(1).toVar();
    If(isCue(1), () => {
      // (Crests 42 m apart, one every 2.5 s: they gather toward the border and die just past it.)
      const lap = (toward: F) => pow(cos(toward.div(42).sub(t.div(2.5)).mul(TAU)).mul(0.5).add(0.5), 2.2).mul(smoothstep(-135, -20, toward)).mul(float(1).sub(smoothstep(2, 16, toward)));
      colour.assign(mix(colour, ink(INK.oursLight), lap(b).mul(fwd).mul(0.62).mul(meet)));
      colour.assign(mix(colour, ink(INK.theirsLight), lap(b.negate()).mul(back).mul(0.62).mul(meet)));
    });
    If(isCue(2), () => {
      const breath = cos(t.div(2.5).mul(TAU)).mul(-0.5).add(0.5), reach = float(14).add(breath.mul(16));
      const lean = (toward: F) => smoothstep(-1, 1, toward.div(mppB)).mul(exp(toward.max(0).negate().div(reach))).mul(0.55).add(exp(toward.min(0).div(45)).mul(float(1).sub(smoothstep(-1, 1, toward.div(mppB)))).mul(0.2));
      colour.assign(mix(colour, ink(INK.ours), lean(b).mul(fwd).mul(meet)));
      colour.assign(mix(colour, ink(INK.theirs), lean(b.negate()).mul(back).mul(meet)));
      boldOurs.assign(float(1).add(fwd.mul(0.7)).sub(back.mul(0.35)).mul(meet).add(float(1).sub(meet)));
      boldTheirs.assign(float(1).add(back.mul(0.7)).sub(fwd.mul(0.35)).mul(meet).add(float(1).sub(meet)));
    });
    If(isCue(3), () => {
      const bThen = gOursThen.sub(gTheirsThen).mul(0.5).mul(1.25), mpp = mppB, met = float(1).sub(smoothstep(-40, 60, max(gOursThen, gTheirsThen))).mul(meet);
      const side = smoothstep(-0.5, 0.5, bpx), sideThen = smoothstep(-0.5, 0.5, bThen.div(mpp)), moved = smoothstep(1.5, 4, abs(b.sub(bThen)));
      // (Ours now, theirs then: gained. Theirs now, ours then: lost.)
      colour.assign(mix(colour, ink(INK.oursLight), float(1).sub(side).mul(sideThen).mul(moved).mul(0.62).mul(met)));
      colour.assign(mix(colour, ink(INK.theirsLight), side.mul(float(1).sub(sideThen)).mul(moved).mul(0.62).mul(met)));
      colour.assign(mix(colour, select(b.lessThan(bThen), ink(INK.oursLight), ink(INK.theirsLight)), clamp(float(1.4).sub(abs(bThen.div(mpp))), 0, 1).mul(moved).mul(0.8).mul(met)));
    });
    If(isCue(4), () => {
      const noise = texture(FRONT.noise), broad = noise.sample(q.div(520)).level(float(0)), mid = noise.sample(q.div(150).add(vec2(0.37, 0.11))).level(float(0));
      // (Tongues of uneven reach, each place on its own beat: they creep out across the border and draw back a little.)
      const beat = cos(t.div(2.5).sub(broad.w).mul(TAU)).mul(-0.5).add(0.5), reach = smoothstep(0.2, 0.8, mid.w).mul(0.65).add(0.35).mul(beat.mul(0.55).add(0.45)).mul(85);
      const seep = (toward: F) => smoothstep(0, 3, toward).mul(float(1).sub(smoothstep(reach.sub(10), reach, toward))).mul(float(0.78).sub(toward.div(reach.max(1)).mul(0.25)));
      colour.assign(mix(colour, mix(ink(INK.ours), ink(INK.oursLight), 0.25), seep(b).mul(fwd).mul(meet)));
      colour.assign(mix(colour, mix(ink(INK.theirs), ink(INK.theirsLight), 0.25), seep(b.negate()).mul(back).mul(meet)));
    });
    for (const [z, rgb, bold] of [[ours, INK.ours, boldOurs], [theirs, INK.theirs, boldTheirs]] as const) {
      const w = u.width.mul(bold);
      // The outline: a band `w` px wide just inside the edge, a soft dark under it.
      const off = abs(z.px.add(w.mul(0.5)));
      colour.assign(mix(colour, ink(INK.dark), clamp(w.mul(0.5).add(1.4).sub(off), 0, 1).mul(clamp(float(0.5).sub(z.px), 0, 1)).mul(0.28).mul(lineSeen)));
      colour.assign(mix(colour, ink(rgb), clamp(w.mul(0.5).add(0.5).sub(off), 0, 1).mul(0.95).mul(lineSeen)));
    }
  });
}
