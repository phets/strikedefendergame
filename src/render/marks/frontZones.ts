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
 * blue and the red line run side by side, as in the sketch. Nothing is drawn over open water or off the map
 * (`mask`, the land over the marks' box). Where a river crosses the front (src/ui/zoneBanks.ts), a unit's circle is
 * cut at its own bank: its `g` is at least `clip`, how far the point is outside the land its unit's bank covers (its
 * piece of land less the water, and the bridges' decks), read between the banks' cells, so the cut is one smooth
 * edge and the outline follows the bank. Drawn as the projector's sheet's felt-tip ink (projector.ts, feltTip.ts): a
 * straight line of streaky, uneven ink holding the light back (never adding any), its colours' shadows parted by the
 * lens (projector.ts lensShift),
 * soft where the ground slopes; the zone's wash a faint ink too. Where the blue and the red lines touch, both inks lie
 * on the light, darker.
 *
 * Cost: a loop over the units (30 or so) for the pixels inside the box round their circles only; on an RTX 5080 the
 * frame with it and without it measured the same (under 0.05 ms).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { If, Loop, abs, clamp, dot, exp, float, floor, int, ivec2, length, max, min, mix, select, sign, smoothstep, texture, textureLoad, uniform, vec2, vec3 } from 'three/tsl';
import { GEL, MAP_MPP, PEN_M, lensAt, lensShift, thrownInk } from './projector';
import { feltAt, inkOf, inkOn, strokeDensity } from './feltTip';

type F = THREE.Node<'float'>;
type V2 = THREE.Node<'vec2'>;

/** The most units a frame, the land's mask's size a side, and the banks' grid's (src/ui/zoneBanks.ts BANK_CELLS). */
export const ZONE_UNITS = 96, ZONE_MASK = 512, ZONE_BANKS = 512;

/** What the zones' shader reads: the units' row (x, y, radius, and side + 2 x the unit's piece of land: side 0 ours,
 * 1 theirs; piece 0 none), the land's mask over the marks' box (1 land of the map, 0 open water or off it), the
 * banks' grid (src/ui/zoneBanks.ts: `banks` t, gap, bridge and half, m, between cells; `pieces` its pieces, 0 to
 * 255 over 1), and the numbers: whether zones are drawn, how many units, the box round all their circles (x0, y0, x1,
 * y1), the marks' box (x0, y0, size), whether a river is read, the banks' box (x0, y0, size) and its `near`, m. */
export const ZONES = (() => {
  const units = new THREE.DataTexture(new Float32Array(ZONE_UNITS * 4), ZONE_UNITS, 1, THREE.RGBAFormat, THREE.FloatType);
  units.minFilter = units.magFilter = THREE.NearestFilter; units.needsUpdate = true;
  const mask = new THREE.DataTexture(new Uint8Array(ZONE_MASK * ZONE_MASK), ZONE_MASK, ZONE_MASK, THREE.RedFormat, THREE.UnsignedByteType);
  mask.minFilter = mask.magFilter = THREE.LinearFilter; mask.needsUpdate = true;
  const banks = new THREE.DataTexture(new Uint16Array(ZONE_BANKS * ZONE_BANKS * 4), ZONE_BANKS, ZONE_BANKS, THREE.RGBAFormat, THREE.HalfFloatType);
  banks.minFilter = banks.magFilter = THREE.LinearFilter; banks.needsUpdate = true;
  const pieces = new THREE.DataTexture(new Uint8Array(ZONE_BANKS * ZONE_BANKS * 4), ZONE_BANKS, ZONE_BANKS, THREE.RGBAFormat, THREE.UnsignedByteType);
  pieces.minFilter = pieces.magFilter = THREE.NearestFilter; pieces.needsUpdate = true;
  const u = { on: uniform(0), count: uniform(0), box: uniform(new THREE.Vector4()), ground: uniform(new THREE.Vector3(0, 0, 1)), banksOn: uniform(0), banksBox: uniform(new THREE.Vector3(0, 0, 1)), near: uniform(0) };
  return { units, mask, banks, pieces, u };
})();

/** Hands the shader the banks' grid (src/ui/zoneBanks.ts BankField; null: no river near the front, no cut). */
export function setBanks(f: { box: { x0: number; y0: number; size: number }; n: number; t: Float32Array; half: Float32Array; gap: Float32Array; bridge: Float32Array; labels: Uint8Array; near: number } | null): void {
  ZONES.u.banksOn.value = f && f.n === ZONE_BANKS ? 1 : 0;
  if (!f || f.n !== ZONE_BANKS) return;
  const out = ZONES.banks.image.data as Uint16Array, half = THREE.DataUtils.toHalfFloat;
  for (let c = 0; c < f.n * f.n; c++) { out[c * 4] = half(f.t[c]!); out[c * 4 + 1] = half(f.gap[c]!); out[c * 4 + 2] = half(f.bridge[c]!); out[c * 4 + 3] = half(f.half[c]!); }
  (ZONES.pieces.image.data as Uint8Array).set(f.labels);
  ZONES.banks.needsUpdate = ZONES.pieces.needsUpdate = true;
  ZONES.u.banksBox.value.set(f.box.x0, f.box.y0, f.box.size); ZONES.u.near.value = f.near;
}

/** The wash's ink: all through a zone, and more just inside its edge (fading over `edgeM` m). */
const LINE = { fill: 0.05, edge: 0.13, edgeM: 28 } as const;

/** How far inside its zone's edge the outline runs, m (4.5 px at play distance: held to the map). Its line is the one
 * pen (projector.ts PEN_M; the owner, 2026-12-12: "All strokes on the map have the same width"), drawn a px wide and as
 * much fainter where it is thinner than one; its colours parted at most PEN_PARTING of its half width. */
const INSET_M = 4.5 * MAP_MPP;
/** The most the outline's colours are parted, of its half width (markNode.ts's PEN_PARTING). */
const PEN_PARTING = 0.5;
const ink = (c: readonly number[]) => vec3(c[0]!, c[1]!, c[2]!);

/** The river's cut at `q` (src/ui/zoneBanks.ts): the piece of land `q` is in (0: no river read, or off the banks'
 * box), how far it is from the water's edge (`gap`, less than 0 in it), outside a bridge's deck (`bridge`), its
 * river's half width, and how each changes a metre on (their ways). */
function banksAt(q: V2) {
  const u = ZONES.u, uv = q.sub(u.banksBox.xy).div(u.banksBox.z), step = 1 / ZONE_BANKS, cellM = u.banksBox.z.mul(step);
  const read = (at: V2) => texture(ZONES.banks).sample(at).level(float(0));
  const s = read(uv).toVar(), sx = read(uv.add(vec2(step, 0))), sy = read(uv.add(vec2(0, step)));
  const cell = ivec2(clamp(floor(uv.mul(ZONE_BANKS)), 0, ZONE_BANKS - 1)), p = textureLoad(ZONES.pieces, cell).mul(255).add(0.5).floor();
  const isIn = u.banksOn.greaterThan(0.5).and(uv.x.greaterThan(0)).and(uv.y.greaterThan(0)).and(uv.x.lessThan(1)).and(uv.y.lessThan(1));
  const piece = select(isIn, select(s.y.greaterThan(u.near), p.x, select(s.x.greaterThan(0), p.y, p.z)), float(0)).toVar();
  // (The gap's way from the middle line's, so a cell across the river's middle does not bend it.)
  const gapWay = vec2(sx.x.sub(s.x), sy.x.sub(s.x)).div(cellM).mul(sign(s.x)).toVar(), bridgeWay = vec2(sx.z.sub(s.z), sy.z.sub(s.z)).div(cellM).toVar();
  return { piece, gap: s.y, bridge: s.z, half: s.w, gapWay, bridgeWay };
}

/** How far `q` is outside the land a unit of piece `piece` may cover (src/ui/zoneBanks.ts clipOf), and its way (a
 * unit vector); -1e6 where nothing is cut. */
function clipAt(b: ReturnType<typeof banksAt>, piece: F) {
  const isOwn = abs(piece.sub(b.piece)).lessThan(0.5), river = select(isOwn, b.gap.negate(), b.half.mul(2).add(b.gap)), riverWay = select(isOwn, b.gapWay.negate(), b.gapWay);
  const isDeck = b.bridge.lessThan(river), isCut = piece.greaterThan(0.5).and(b.piece.greaterThan(0.5));
  const way = select(isDeck, b.bridgeWay, riverWay);
  return { g: select(isCut, min(river, b.bridge), float(-1e6)), way: way.div(length(way).max(1e-3)) };
}

/** Each side's nearest circle's edge (m outside it), cut at its unit's bank, at `q`, and the way from its unit to the
 * pixel (or across the cut where the cut is nearer). */
function nearest(q: V2) {
  const gOurs = float(1e6).toVar(), gTheirs = float(1e6).toVar(), wayOurs = vec2(0, 1).toVar(), wayTheirs = vec2(0, 1).toVar(), banks = banksAt(q);
  Loop({ start: int(0), end: int(ZONES.u.count), type: 'int', condition: '<' }, ({ i }: { i: THREE.Node<'int'> }) => {
    const unit = textureLoad(ZONES.units, ivec2(i, int(0))), piece = floor(unit.w.mul(0.5)), side = unit.w.sub(piece.mul(2));
    const off = q.sub(unit.xy), far = length(off), circle = far.sub(unit.z), cut = clipAt(banks, piece);
    const isCut = cut.g.greaterThan(circle), g = max(circle, cut.g), way = select(isCut, cut.way, off.div(far.max(1e-3)));
    If(side.lessThan(0.5).and(g.lessThan(gOurs)), () => { gOurs.assign(g); wayOurs.assign(way); });
    If(side.greaterThan(0.5).and(g.lessThan(gTheirs)), () => { gTheirs.assign(g); wayTheirs.assign(way); });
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
    return { px: field.div(steep).div(mpp).toVar(), metres: field.div(steep).toVar(), mpp: mpp.toVar(), normal: normal.toVar() };
  };
  return { ours: zone(f.gOurs, f.wayOurs, f.wayTheirs, border), theirs: zone(f.gTheirs, f.wayTheirs, f.wayOurs, border.negate()) };
}

/** Lays the zones on `colour` at the point `q` (m) of the first surface the projector's light meets (a closed wood's
 * canopy, a deck, a low roof or the land: markNode.ts, the owner, 2026-12-14): `jac` how the point moves a px right
 * and down, `seen` how much of it the pixel sees (0 under a single crown or a tall roof), `slope` the ground's
 * steepness there (rise over run) (`q` already bent by the acetate, src/render/marks/projector.ts). */
export function zonesOver(colour: THREE.Node<'vec3'>, q: V2, jac: { x: V2; y: V2 }, seen: F, slope: F): void {
  const u = ZONES.u;
  If(u.on.greaterThan(0.5).and(q.x.greaterThan(u.box.x)).and(q.y.greaterThan(u.box.y)).and(q.x.lessThan(u.box.z)).and(q.y.lessThan(u.box.w)), () => {
    const { ours, theirs } = zonesOf(nearest(q), jac);
    // (On land of the map only; fainter under a single crown or a tall roof.)
    const land = smoothstep(0.35, 0.65, texture(ZONES.mask).sample(q.sub(u.ground.xy).div(u.ground.z)).level(float(0)).x);
    const lineSeen = mix(float(0.45), float(1), seen).mul(land).toVar(), washSeen = mix(float(0.5), float(1), seen).mul(land).toVar();
    for (const [z, rgb] of [[ours, GEL.ours], [theirs, GEL.theirs]] as const) {
      // The wash: a very faint ink, a little deeper just inside the edge.
      const inside = clamp(float(0.5).sub(z.px), 0, 1), share = inside.mul(float(LINE.fill).add(exp(z.metres.min(0).div(LINE.edgeM)).mul(LINE.edge))).mul(washSeen);
      inkOn(colour, vec3(share), inkOf(ink(rgb)));
    }
    // The outline: a straight felt-tip line, its colours' shadows parted by the lens (lensShift), soft and
    // fainter where the ground slopes steeply out of the lens's focus; its ink streaky and uneven (feltTip.ts), read only
    // near it.
    const blur = lensAt(slope).blur, mpp = max(length(jac.x), length(jac.y)), shift = lensShift(q, mpp).toVar();
    for (const [z, rgb] of [[ours, GEL.ours], [theirs, GEL.theirs]] as const) {
      const penHalf = float(PEN_M / 2).div(z.mpp), half = max(penHalf, 0.5), share = min(penHalf.mul(2), 1);
      const off = z.px.add(float(INSET_M).div(z.mpp)), felt = float(1).toVar();
      If(abs(off).lessThan(half.mul(2).add(4)), () => {
        const g = feltAt(dot(q, vec2(z.normal.y.negate(), z.normal.x)), z.metres, mpp);
        felt.assign(strokeDensity(g, abs(off).div(half)));
      });
      const parting = clamp(dot(z.normal, shift).div(z.mpp), half.mul(-PEN_PARTING), half.mul(PEN_PARTING));
      inkOn(colour, thrownInk(off, parting, blur, half).mul(lineSeen).mul(felt).mul(share), inkOf(ink(rgb)));
    }
  });
}
