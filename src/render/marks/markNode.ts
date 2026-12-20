/**
 * The marks drawn in the world (a video game; markLayer.ts holds the shapes): laid on the finished picture, after the
 * grade, the pause's drain and the tone map (postChain.ts dayPost), in the screen's own colours, so each reads in its
 * authored colour, running or paused; still of the world, by the scene's depth. Each pixel looks at the shapes of its
 * tile only.
 *
 * - The ground's: thrown by the projector straight down onto the first surface its light meets, at full strength there
 *   (the owner, 2026-12-14: "fall on treetops and roofs at full strength, like a real projector, instead of fading out
 *   under them"): a closed wood's one canopy CROWN_M over the land (woodsCover.ts: its footprint smoothed, cut by one
 *   clean curve), a roof's, a deck's or a vehicle's own plane, else the land (on the drawn slope); the pixel's ray
 *   settled onto that surface and the marks read at its place on the map (the light falls straight down, so a mark
 *   lies on a canopy right over where it lies on the land). A leaf off the woods (a lone crown's, a
 *   hedgerow's: woodsCover.ts crownsCover) is never a plane of its own: the land's ink is drawn through it as if it
 *   were not there, a vital mark faint there and dashed, as before (no hole, no shadow, no ink at the leaf's height:
 *   the art director, 2026-12-14). Matched to the world by `world` (0 pure,
 *   1 matched): the distance haze laid on it (far marks recede, never below MATCH.floor of their strength) and a touch
 *   of the grade's colour. Each is felt-tip ink on the projector's sheet (feltTip.ts): it only darkens and tints what
 *   it falls on, its stroke streaky and uneven.
 * - The screen's, over them: in px, faint where the point they are held to is hidden behind the land (a hill between
 *   it and the camera; a crown or a roof over it hides nothing).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, acos, atan, smoothstep, clamp, cross, dot, float, floor, fract, int, ivec2, length, max, min, mix, normalize, pow, screenUV, select, textureLoad, uniform, vec2, vec3, vec4, abs, sign, sqrt, texture } from 'three/tsl';
import { CELL, RADIUS } from './faces';
import { ANCHORS, KIND, LIST_ROW, SHAPE_ROW, TEXELS, TILES, TILE_PX } from './markLayout';
import { FELT } from './feltGrain';
import type { MarkGpu } from './markTypes';
import { zonesOver } from './frontZones';
import { FILM, FILM_INKS, LENS_AXIS, PEN_M, filmOver, lensAt, lensShift, sheetAt, thrownInk } from './projector';
import { feltAt, inkOf, inkOn, strokeDensity } from './feltTip';
import { INK_BRIGHT, INK_MOST } from './feltGrain';

type F = THREE.Node<'float'>;
type V2 = THREE.Node<'vec2'>;
type V3 = THREE.Node<'vec3'>;

/** A point seen this much over the ground's height (and two texels of the depth's error) is a crown's or a roof's, m. */
const GROUND_OVER = 3;
/** The canopy over a closed wood, m over the land: about a grown tree's crown's shoulders (src/render/trees forest.ts
 * TREE_HEIGHT 20 m, its trees 0.6 to 1.15 of it). Outside the woods a deck, a low house or a vehicle, seen under
 * DECK_M, and any roof (woodsCover.ts roofsCover), take their own plane; a leaf (a lone crown's, a hedgerow's) takes
 * no ink. */
const CROWN_M = 14, DECK_M = 6;
/** How much a surface must face up (its normal's upward share) to be a plane of its own off a building: a deck, a
 * vehicle's top; a leaf card's or a crown's side's points are no plane (the art director, 2026-12-14: no ink on single
 * leaf cards at other heights). */
const FLAT_FACING = 0.8;
/** How far over a roof's top a point may be seen and still be the roof's, m (its top's half float, the depth's
 * error); higher, a crown over it. */
const ROOF_OVER = 1.5;
/** A point this much over the land (and two texels of the depth's error) under a drawn crown is a leaf, m. */
const LEAF_OVER = 0.5;
/** How far round the pixel its four more depth samples vote, CSS px (besides the depth's own texel). */
const VOTE_PX = 1.5;
/** The secant steps the ground's point under a pixel takes after its first step down its ray (marksOver). */
const GROUND_STEPS = 3;
/** The least felt density of a stroke inked `solid` (Ink.solid). */
const SOLID_FELT = 0.78;
/** The most a pen stroke's (projector.ts PEN_M) colours are parted by the lens, of its half width. */
const PEN_PARTING = 0.5;
/** The most a `steady` stroke's colours are parted, of its half width (Ink.steady: no fringe down its sides). */
const STEADY_PARTING = 0.12;
/** How much of the projector sheet's shadows falls outside the marks' light: the lamp's faint white light on the whole
 * table (projector.ts). */
const SHEET_AMBIENT = 0.12;
/** What a thrown stroke (Ink.thrown) keeps of its strength under a lone crown or a hedgerow: the front's zones'
 * outlines' share (frontZones.ts). */
const THROWN_HIDDEN = 0.45;
/** The glow's strength at the stroke's edge (the screen's marks only: on the ground a mark is ink, and ink never glows). */
const GLOW = 0.35;
/** How dark a ground mark's dark under-stroke (its casing) is, as a neutral ink's density. */
const CASING_INK = 0.25;
/** A fill's rim on the ground, px inside its edge: there its felt tip's ink is heavier (the tip drags it to its rims). */
const FILL_RIM_PX = 4;
/** The world match: the haze's distance to 63 % and its most (the world's depthHaze), the horizon's colour on the
 * screen, how much of the haze a mark takes, the least strength it keeps, and the grade's touch. */
const MATCH = { halfAt: 7000, most: 0.96, horizon: [0.84, 0.88, 0.92] as const, haze: 0.85, floor: 0.6, grade: 0.35 };

/** The numbers the last pass reads each frame: the camera's inverse view and projection, its place, the metres a px
 * covers at one metre, the view's size (CSS px); `world` (0 pure, 1 matched to the world) and a hidden vital mark's
 * strength, `faint` on the ground and `faintGlyph` on the screen (the UI expert's 40 and 50 %); what the marks inked
 * `pulse` take of their strength (`pulseInk`) and width (`pulseWidth`), and how white they flash (`flash`: the last
 * five seconds' beat, a row's flash). `update` sets them for `camera` (its own matrices, not TRAA's jittered ones) on a view `w` × `h` px. */
export function markUniforms() {
  const inverse = uniform(new THREE.Matrix4()), eye = uniform(new THREE.Vector3()), metresPerPx = uniform(1), view = uniform(new THREE.Vector2(1, 1));
  const world = uniform(0), faint = uniform(0.4), faintGlyph = uniform(0.5), cssToBuffer = uniform(1), vp = new THREE.Matrix4();
  const pulseInk = uniform(1), pulseWidth = uniform(1), flash = uniform(0);
  return {
    inverse, eye, perPx: metresPerPx, view, world, faint, faintGlyph, cssToBuffer, pulseInk, pulseWidth, flash,
    update(camera: THREE.PerspectiveCamera, w: number, h: number, pixelRatio = 1): void {
      cssToBuffer.value = pixelRatio;
      camera.updateMatrixWorld();
      inverse.value.copy(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)).invert();
      eye.value.setFromMatrixPosition(camera.matrixWorld);
      metresPerPx.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / (camera.zoom * Math.max(1, h));
      view.value.set(w, h);
    },
  };
}

/** The last pass's numbers (markUniforms). */
export type MarkUniforms = ReturnType<typeof markUniforms>;

/** `color` (the finished picture, in the screen's colours) with the marks of `gpu` laid on, the scene's depth `depth`
 * (its texture node, drawn at `depthScale` of the view) read for the ground's points and the anchors. */
export function marksOver(gpu: MarkGpu, u: MarkUniforms, color: V3, depth: THREE.TextureNode, depthScale: F): V3 {
  const shapes = texture(gpu.shapes), heads = texture(gpu.heads), list = texture(gpu.list), anchors = texture(gpu.anchors), heights = texture(gpu.heights), atlas = texture(gpu.atlas);
  const box = vec3(gpu.box.x0, gpu.box.y0, gpu.box.size);
  // (The lens over the marks' square's middle.)
  LENS_AXIS.value.set(gpu.box.x0 + gpu.box.size / 2, gpu.box.y0 + gpu.box.size / 2);
  const heightAt = (x: F, y: F) => heights.sample(vec2(x.sub(box.x).div(box.z), y.sub(box.y).div(box.z))).x;
  const woods = texture(gpu.woods), woodsAt = (x: F, y: F) => woods.sample(vec2(x.sub(box.x).div(box.z), y.sub(box.y).div(box.z))).x;
  const roofs = texture(gpu.roofs), roofAt = (x: F, y: F) => roofs.sample(vec2(x.sub(box.x).div(box.z), y.sub(box.y).div(box.z))).x;
  const crowns = texture(gpu.crowns), crownAt = (x: F, y: F) => crowns.sample(vec2(x.sub(box.x).div(box.z), y.sub(box.y).div(box.z))).x;
  const land: Land = { heightAt, depthScale };
  return Fn(() => {
    const colour = vec3(color).toVar();
    const ndc = vec2(screenUV.x.mul(2).sub(1), float(1).sub(screenUV.y.mul(2)));
    const seenDepth = depth.sample(screenUV).x;
    // The ground's marks, where the pixel sees the world.
    If(seenDepth.lessThan(0.999999), () => {
      // The first surface the projector's light meets over the pixel's point (the owner, 2026-12-14: ink on treetops and
      // roofs at full strength, "like a real projector"):
      // - over a closed wood (woodsCover.ts: the drawn trees' footprint smoothed, small woods, single crowns and
      //   hedgerows left out), one canopy at CROWN_M over the land, wherever the pixel's ray meets that lid inside the
      //   footprint (a gap between crowns too): cut by the footprint's one clean curve, never leaf by leaf (the art
      //   director, 2026-12-14: chevrons torn into clumps at a wood's edge);
      // - else what the pixel and four round it (a texel of a depth drawn below the canvas's size, and VOTE_PX more)
      //   see: more than GROUND_OVER m (and two texels of the depth's error) over the land, on a building (woodsCover.ts
      //   roofsCover: a roof of any height, the owner's "treetops and roofs") or flat and under DECK_M (a deck, a
      //   vehicle's top), its own plane (the pixel's own point there), the ink as strong as the light
      //   falling there (none on a wall); a leaf (over the land under a drawn crown, woodsCover.ts crownsCover) is no
      //   plane: through a lone crown or a hedgerow the land's ink is drawn, faint as before (`fade`).
      const w0 = u.inverse.mul(vec4(ndc, seenDepth, 1)), seen = w0.xyz.div(w0.w).toVar();
      const reach = vec2(0.5, 0.5).div(u.view.mul(depthScale)).div(u.cssToBuffer).add(vec2(VOTE_PX, VOTE_PX).div(u.view));
      const lowShare = float(0).toVar(), tallShare = float(0).toVar(), isOwnPlane = float(0).toVar();
      // (The surface's facing from the four corner samples: a roof's slope or a deck faces up; a wall, a leaf card or a
      // crown's side does not. The light falls straight down: a wall takes none of the ink, a leaf card is no plane.)
      const pointAt = (sx: number, sy: number) => {
        const uv = screenUV.add(reach.mul(vec2(sx, sy))), di = depth.sample(uv).x;
        const wi = u.inverse.mul(vec4(uv.x.mul(2).sub(1), float(1).sub(uv.y.mul(2)), di, 1));
        return { di, pi: wi.xyz.div(wi.w).toVar() };
      };
      const samples = ([[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const).map(([sx, sy]) => pointAt(sx, sy));
      const facing = abs(normalize(cross(samples[4]!.pi.sub(samples[1]!.pi), samples[2]!.pi.sub(samples[3]!.pi))).y).toVar();
      const isFlat = facing.greaterThan(FLAT_FACING);
      samples.forEach(({ di, pi }, k) => {
        const overI = pi.y.sub(heightAt(pi.x, pi.z.negate())), texelI = length(pi.sub(u.eye)).mul(u.perPx).div(depthScale);
        const isTopI = di.lessThan(0.999999).and(overI.greaterThan(texelI.mul(2).add(GROUND_OVER)));
        // (A leaf: a point over the land under a drawn crown and off any building, at any height, a low one too: never a
        // plane of its own, the ink at its own height.)
        const topI = roofAt(pi.x, pi.z.negate()), isRoofI = topI.greaterThan(0).and(pi.y.lessThan(topI.add(ROOF_OVER)));
        const isLeafI = di.lessThan(0.999999).and(isRoofI.not()).and(crownAt(pi.x, pi.z.negate()).greaterThan(0.5)).and(overI.greaterThan(texelI.mul(2).add(LEAF_OVER)));
        const isPlaneI = isTopI.and(isLeafI.not()).and(isRoofI.or(overI.lessThanEqual(DECK_M).and(isFlat))), isTallI = isTopI.and(isPlaneI.not());
        tallShare.addAssign(select(isTallI, float(0.2), float(0)));
        lowShare.addAssign(select(isPlaneI, float(0.2), float(0)));
        // (The pixel's own point: whether it is itself on a roof's or a deck's plane.)
        if (k === 0) isOwnPlane.assign(select(isPlaneI, float(1), float(0)));
      });
      const onPlaneShare = smoothstep(0.1, 0.7, lowShare).toVar();
      // (On a building's or a deck's own plane the ink as strong as the light falling on it: none on a wall.)
      const lit = mix(float(1), smoothstep(0.25, 0.55, facing), onPlaneShare).toVar();
      // Where the pixel's ray meets a lid `high` over the land: a step down the ray to it, then secant steps (each from
      // the last two points' misses): the land's heights, smooth where the depth far off is coarse. (Two plain steps
      // left the point metres off over a slope, 2026-12-12; the secant settles it to centimetres.)
      const ray = normalize(seen.sub(u.eye)), down = max(ray.y.negate(), 0.02), from = length(seen.sub(u.eye));
      const settle = (high: F, start: F) => {
        const missAt = (t: F) => { const at = u.eye.add(ray.mul(t)); return at.y.sub(heightAt(at.x, at.z.negate())).sub(high); };
        const t0 = start.toVar(), m0 = missAt(t0).toVar(), t1 = t0.add(m0.div(down)).toVar(), m1 = missAt(t1).toVar();
        for (let step = 0; step < GROUND_STEPS; step++) {
          const dt = t1.sub(t0), dm = m1.sub(m0), isSecant = abs(dt).greaterThan(1e-3).and(dm.div(select(abs(dt).greaterThan(1e-3), dt, float(1))).lessThan(-0.01));
          const next = select(isSecant, t1.sub(m1.mul(dt).div(select(isSecant, dm, float(-1)))), t1.add(m1.div(down)));
          t0.assign(t1); m0.assign(m1); t1.assign(next); m1.assign(missAt(t1));
        }
        return u.eye.add(ray.mul(t1));
      };
      // (The lid's crossing found from where the ray crosses CROWN_M over the land where the ray meets the land: one
      // place for a leaf and for the ground in the gap beside it. From each one's own point (or the land under it),
      // the steps left them metres apart, and a crown at the woods' edge was mottled in and out of the canopy,
      // 2026-12-14.)
      const onBare = settle(float(0), from).toVar();
      const lidStart = u.eye.y.sub(heightAt(onBare.x, onBare.z.negate()).add(CROWN_M)).div(down).max(1);
      const onLid = settle(float(CROWN_M), lidStart).toVar();
      const isWood = woodsAt(onLid.x, onLid.z.negate()).greaterThan(0.5);
      // (On a roof's or a deck's plane the light lands on the pixel's own point, `seen`, straight over its place on the
      // map; off one, on the land. The plane's height once voted over the pixel and its neighbours (the highest of
      // them, eased in by how many) laid a mark on a sloped roof at its ridge's height, so along the ray it read the map
      // metres toward the camera, and a ground pixel beside a roof at the roof's height: a cutout broken into chunks
      // shifted off each other over the model houses, 2026-12-20. The vote still says how much light a wall takes.)
      const p = select(isWood, onLid, select(isOwnPlane.greaterThan(0.5), seen, onBare)).toVar();
      const fade = select(isWood, float(1), float(1).sub(smoothstep(0.3, 0.7, tallShare)));
      const light = select(isWood, float(1), lit);
      const unmarked = vec3(colour).toVar();
      const over = seen.y.sub(heightAt(seen.x, seen.z.negate()));
      // (The ground a CSS px to the right and a px down moves the point by: at a grazing view a stroke across the view is
      // squashed, so its width is measured across it on the screen, not by one size of a px.)
      const onPlane = (at: V2) => { const w = u.inverse.mul(vec4(at, 0.5, 1)), dir = w.xyz.div(w.w).sub(u.eye).normalize(); const r = u.eye.add(dir.mul(p.y.sub(u.eye.y).div(select(dir.y.abs().lessThan(1e-4), float(-1e-4), dir.y)))); return vec2(r.x, r.z.negate()); };
      const q0 = onPlane(ndc), jac = { x: onPlane(ndc.add(vec2(float(2).div(u.view.x), 0))).sub(q0), y: onPlane(ndc.sub(vec2(0, float(2).div(u.view.y)))).sub(q0) };
      // (The projector look, projector.ts: the light bent aside by the acetate's flaws over the point, and let through.)
      const q = vec2(p.x, p.z.negate()).toVar();
      const slope = vec2(heightAt(q.x.add(6), q.y).sub(heightAt(q.x.sub(6), q.y)), heightAt(q.x, q.y.add(6)).sub(heightAt(q.x, q.y.sub(6)))).length().div(12).toVar();
      const lens = lensAt(slope), sheet = sheetAt(q, max(length(jac.x), length(jac.y))), pass = sheet.pass.toVar();
      // (The film's cut takes back the sheet's fine bend, its bend less its broad bend (FILM.bendBlur times coarser): it
      // moves with the marks it is cut round but is not waved by the flaws under them. None without a film ink.)
      const fineBend = (FILM_INKS.size ? sheet.bend.sub(sheetAt(q, max(length(jac.x), length(jac.y)).mul(FILM.bendBlur)).bend) : vec2(0)).toVar();
      q.addAssign(sheet.bend); colour.mulAssign(mix(float(1), pass.min(1), SHEET_AMBIENT));
      // (Variables, built before the shapes' branches: the lens's blur first built in a thrown stroke's branch left every
      // other run's light reading it unset.)
      const mpp = max(length(jac.x), length(jac.y)).toVar();
      const lamp: Lamp = { soft: lens.soft.toVar(), shift: lensShift(q, mpp).toVar(), blur: lens.blur.toVar(), mpp, bend: fineBend };
      const haze = float(MATCH.most).mul(float(1).sub(length(p.sub(u.eye)).div(MATCH.halfAt).pow(2).negate().exp())).mul(u.world);
      // (A front mission's zones round its units, under every mark: frontZones.ts.)
      zonesOver(colour, q, jac, fade, slope);
      const tile = floor(q.sub(box.xy).div(box.z).mul(TILES));
      If(tile.x.greaterThanEqual(0).and(tile.y.greaterThanEqual(0)).and(tile.x.lessThan(TILES)).and(tile.y.lessThan(TILES)), () => {
        // (The pixel's own point, for the marks laid on a building's own faces: inside its outline, over the ground.)
        const roof = { at: vec2(seen.x, seen.z.negate()), over, mpp: length(seen.sub(u.eye)).mul(u.perPx) };
        drawTile(heads.value, ivec2(int(tile.x), int(tile.y)), q, jac, colour, fade, haze, u, { shapes, list, anchors, depth, atlas, roof, lamp, land });
      });
      colour.assign(mix(unmarked, colour, light));
    });
    // (The projector's light kept within the screen's range: a screen plate laid over it hides it as it hides ink.)
    colour.assign(clamp(colour, 0, 1));
    // The screen's, over them.
    const px = screenUV.mul(u.view), tile = floor(px.div(TILE_PX));
    drawTile(heads.value, ivec2(int(tile.x).add(TILES), int(tile.y)), px, { x: vec2(1, 0), y: vec2(0, 1) }, colour, float(1), float(0), u, { shapes, list, anchors, depth, atlas, land });
    return colour;
  })() as V3;
}

/** The textures a tile's shapes are read from. */
interface Sources { shapes: THREE.TextureNode; list: THREE.TextureNode; anchors: THREE.TextureNode; depth: THREE.TextureNode; atlas: THREE.TextureNode;
  /** The land, for the test of a point held to (hidden only behind the land). */
  land: Land;
  /** The ground's pass: the pixel's own point (m), how far over the ground it is, and the metres a px covers there. */
  roof?: { at: V2; over: F; mpp: F };
  /** The ground's pass: the projector look (projector.ts). */
  lamp?: Lamp }

/** The ground's heights at a point of the map (m), and the scale the scene's depth is drawn at. */
interface Land { heightAt: (x: F, y: F) => F; depthScale: F }

/** The projector look at a ground pixel: the lens's edge softness, px, where it lands red against green (m: blue as far
 * the other way; projector.ts lensShift), how blurred it is there (0 to 1), and the metres a px covers there (the
 * felt's grain is read by it). */
interface Lamp { soft: F; shift: V2; blur: F; mpp: F;
  /** How far the sheet's fine flaws bent the light there (m: sheetAt's `bend` less its broad bend): a film's cut is
   * taken back by it (a clean knife cut on its own film, not waved by the sheet's flaws). */
  bend: V2 }

/** How point `q` moves for a CSS px right (`x`) and down (`y`): m on the ground, px on the screen. */
interface Jac { x: V2; y: V2 }

/** Lays the shapes of tile `at` (its head's texel) on `colour`, at point `q` (m or px), `jac` its moves a px. */
function drawTile(heads: THREE.Texture, at: THREE.Node<'ivec2'>, q: V2, jac: Jac, colour: THREE.Node<'vec3'>, fade: F, haze: F, u: MarkUniforms, s: Sources): void {
  const head = textureLoad(heads, at);
  const start = int(head.x), count = int(head.y);
  // (A run: the shapes of one polyline, laid as one: each pixel takes the strongest of them, so a translucent strip is
  // not darker where its segments meet.)
  const run: Run = { glow: float(0).toVar(), glowRgb: vec3(0).toVar(), casing: float(0).toVar(), cover: float(0).toVar(), rgb: vec3(0).toVar(), most: float(INK_MOST).toVar(), lampR: float(0).toVar(), lampB: float(0).toVar(), film: float(1e4).toVar(), piece: float(1e4).toVar() };
  Loop({ start: int(0), end: count, type: 'int', condition: '<' }, ({ i }: { i: THREE.Node<'int'> }) => {
    const n = start.add(i), k = int(textureLoad(s.list.value, ivec2(n.mod(LIST_ROW), n.div(LIST_ROW))).x);
    drawShape(k, q, jac, colour, fade, haze, u, s, run);
  });
  // (A run cut by the tile's edge, its last shape in another tile, laid on here.)
  layRun(colour, run, s.lamp);
  // (The film cut round the tile's marks drawn on one (FILM_INKS'), under their ink: the nearest cutout's.)
  if (s.lamp) {
    joinFilm(run);
    If(run.film.lessThan(FILM.reachPx), () => { filmOver(colour, run.film); });
  }
}

/** A run's strongest glow (and its colour), casing and cover (and its colour) so far; the projector's red and blue
 * covers (its lens parts the colours). */
interface Run { glow: F; glowRgb: V3; casing: F; cover: F; rgb: V3;
  /** The most light the cover's ink lets through (feltGrain.ts INK_MOST, a highlighter's INK_BRIGHT: Ink.bright). */
  most: F; lampR: F; lampB: F;
  /** The tile's film (projector.ts filmOver): the pixel's distance from its cutouts' cut, px (less than 0 inside).
   * Not a run's: never laid on, nor cleared with one. */
  film: F;
  /** The run's own piece of film so far (its shapes' cuts' plain minimum: the cut round one polyline or one fill, exact
   * all round), joined into `film` at the run's end (joinFilm). */
  piece: F }

/** Joins the run's piece of film into the tile's film, smoothly (a smooth minimum, FILM.joinPx: two marks' cutouts
 * meet in a rounded cut, not a notch), and starts the next piece. (Within a run the plain minimum: a smooth one between
 * a polyline's segments or a fill's triangles bulged the cut out at each of their corners.) */
function joinFilm(run: Run): void {
  const joinK = float(FILM.joinPx), h = max(joinK.sub(abs(run.piece.sub(run.film))), 0).div(joinK);
  run.film.assign(min(run.piece, run.film).sub(h.mul(h).mul(joinK).mul(0.25)));
  run.piece.assign(1e4);
}

/** Lays `run` on `colour`: on the screen inked, on the ground (`lamp`) as the projector's sheet's felt-tip ink
 * (feltTip.ts): its colour's ink holding back the light, each channel as far as the lens has parted it, its casing a
 * neutral ink; no glow (ink never adds light). */
function layRun(colour: THREE.Node<'vec3'>, run: Run, lamp?: Lamp): void {
  if (!lamp) {
    colour.assign(mix(colour, run.glowRgb, run.glow));
    colour.assign(mix(colour, vec3(0), run.casing));
    colour.assign(mix(colour, run.rgb, run.cover));
    return;
  }
  inkOn(colour, vec3(run.lampR, run.cover, run.lampB), inkOf(run.rgb, run.most));
  colour.mulAssign(float(1).sub(run.casing.mul(CASING_INK)));
}

/** Lays shape `k` on `colour` at `q`. */
function drawShape(k: THREE.Node<'int'>, q: V2, jac: Jac, colour: THREE.Node<'vec3'>, fade: F, haze: F, u: MarkUniforms, s: Sources, run: Run): void {
  const x0 = k.mod(SHAPE_ROW).mul(TEXELS), y = k.div(SHAPE_ROW), at = (j: number) => textureLoad(s.shapes.value, ivec2(x0.add(j), y));
  // (Each read once, before any branch: a node first built inside a branch is declared there.)
  const t0 = at(0).toVar(), t1 = at(1).toVar(), t2 = at(2).toVar(), t3 = at(3).toVar(), t4 = at(4).toVar();
  // (A mark on film measured where the sheet's fine bend is taken back (`lamp.bend`), its ink and its cut alike: held
  // to the map, its pen line bent by a strong flaw looped round a crown, 2026-12-12; it moves with the broad bend still.)
  const isOnFilm = t0.y.mod(256).greaterThan(127.5), isSteady = t0.y.mod(8192).greaterThan(4095.5), seenAt = s.lamp ? select(isOnFilm.or(isSteady), q.sub(s.lamp.bend), q) : q;
  const [dist, along, normal, cutNormal] = shapeDistance(t0, t1, t2, seenAt, s.atlas);
  // (A px across the shape's line, and along it, in the shape's units.)
  // (Each measure several branches read made a variable here, before any branch: a node first built inside a branch is
  // declared there, and another branch reads the last shape's value. The pixel's distance in px, `dpx`, first built in
  // the glow's branch for strokes, left a text's casing reading a stroke's distance from before, or none: its whole
  // tiles darkened, the black squares by the "!".)
  const tangent = vec2(normal.y.negate(), normal.x), across = vec2(dot(normal, jac.x), dot(normal, jac.y)).length().max(1e-4).toVar(), onward = vec2(dot(tangent, jac.x), dot(tangent, jac.y)).length().max(1e-4).toVar();
  const kind = t0.x, isGlyph = kind.greaterThan(KIND.glyph - 0.5).and(kind.lessThan(KIND.glyph + 0.5)), isFill = kind.greaterThan(1.5).and(kind.lessThan(4.5)).or(isGlyph).or(kind.greaterThan(KIND.roof - 0.5));
  const isDome = kind.greaterThan(KIND.dome - 0.5);
  const isVital = t0.y.mod(4).greaterThan(1.5), isThrown = t0.y.mod(128).greaterThan(63.5), isPulse = t0.y.mod(8).greaterThan(3.5), goesOn = t0.y.mod(16).greaterThan(7.5), dpx = dist.div(across).sub(select(isGlyph, t4.x, float(0))).toVar();
  // (A stroke on film (FILM_INKS') or drawn `pen` (flag 512: the border, the rear edge): the one pen, PEN_M on the table whatever the stroke asked for, so as many px as the
  // metres a px covers across it allow; under a px, drawn a px wide and `pen` as strong (its ink across it the same: a
  // fixed width far off thins and fades, never shimmers or widens). Its ink held to the ground: at a grazing view a
  // spike's two sides are as far apart on the screen as the pen is wide, so they never run together into streaks.)
  const isFilm = t0.y.mod(256).greaterThan(127.5), isUncut = t0.y.mod(512).greaterThan(255.5), isPen = isFilm.or(t0.y.mod(1024).greaterThan(511.5)).and(isFill.not()).and(isDome.not());
  const penHalf = float(PEN_M / 2).div(across), pen = select(isPen, min(penHalf.mul(2), 1), float(1)).toVar();
  const half = select(isPen, max(penHalf, 0.5), max(t2.x, t2.y.div(across)).mul(select(isPulse, u.pulseWidth, float(1)))).toVar();
  // (Held to a point: hidden where the scene's depth there is nearer than the point and what is seen there is the land
  // (within GROUND_OVER m and two texels of the depth's error of its height): behind a hill. A crown or a roof over the
  // point hides nothing: the projector's ink lies on it (the owner, 2026-12-14). A mark drawn whole never hidden.)
  const anchor = int(t2.z), shown = fade.toVar();
  // (A building's own faces: never faint, they are what is seen; nor a mark drawn whole, nor one on film: the film lies
  // over the table whole, trees or none under it, its ink on it.)
  If(kind.greaterThan(KIND.roof - 0.5).and(kind.lessThan(KIND.roof + 0.5)).or(t0.y.mod(64).greaterThan(31.5)).or(isFilm), () => { shown.assign(1); });
  If(anchor.greaterThanEqual(0).and(anchor.lessThan(ANCHORS)).and(t0.y.mod(64).lessThan(31.5)), () => {
    const a = textureLoad(s.anchors.value, ivec2(anchor, int(0))), d = s.depth.sample(a.xy).x;
    If(d.lessThan(a.z.sub(0.00002)), () => {
      const w = u.inverse.mul(vec4(a.x.mul(2).sub(1), float(1).sub(a.y.mul(2)), d, 1)), at = w.xyz.div(w.w);
      const texel = length(at.sub(u.eye)).mul(u.perPx).div(s.land.depthScale);
      If(at.y.sub(s.land.heightAt(at.x, at.z.negate())).lessThan(texel.mul(2).add(GROUND_OVER)), () => { shown.assign(0); });
    });
  });
  // Hidden: a vital mark faint (the ground's `faint`, the screen's `faintGlyph`) and its solid strokes dashed (the
  // convention for hidden); the rest not drawn.
  // (A thrown stroke under a lone crown or a hedgerow: as the front's zones' outlines there, dimmer and never
  // dashed, so it stays one line over a town.)
  const isHidden = shown.lessThan(0.5), hidden = select(isThrown, float(THROWN_HIDDEN), select(isVital, select(t0.y.mod(2).greaterThan(0.5), u.faintGlyph, u.faint), float(0))), seen = mix(hidden, float(1), shown);
  const isBroken = isHidden.and(t4.x.lessThanEqual(0)).and(isThrown.not()), dashOn = select(isBroken, float(4), t4.x).toVar(), dashOff = select(isBroken, float(4), t4.y).toVar();
  // Dashed: each dash a capsule with round ends (the SVG's round caps: a short dash a round dot), its distance from the
  // pixel in px along the line and across it, so a dot stays round at a grazing view.
  const phase = along.div(onward).mod(dashOn.add(dashOff)), gap = abs(phase.sub(dashOn.mul(0.5))).sub(dashOn.mul(0.5)).max(0);
  // (`reach` a variable too: built first in the glow's branch, only where the stroke is dashed, a solid stroke's casing
  // read the last dashed shape's reach, or 0, and inked its whole tile: the dark squares round the pointer, 2026-12-11.)
  const reach = select(dashOn.greaterThan(0), vec2(gap, abs(dpx)).length(), abs(dpx)).toVar(), dash = select(dashOn.greaterThan(0), clamp(half.sub(reach).add(1), 0, 1), float(1));
  // (A hollow glyph, its casing given less than 0: only a band that wide inside its edge, in its colour.)
  const hollow = t4.z.negate().max(0), isHollow = isGlyph.and(hollow.greaterThan(0));
  const cover = select(isHollow, clamp(float(0.5).sub(abs(dpx.add(hollow.mul(0.5))).sub(hollow.mul(0.5))), 0, 1), select(isFill, clamp(float(0.5).sub(dpx), 0, 1), clamp(half.sub(reach).add(0.5), 0, 1))).toVar();
  // (A soft disc, `metres` given: its fill fades in over that many metres inside its edge, the light round a house.)
  If(kind.greaterThan(1.5).and(kind.lessThan(2.5)).and(t2.y.greaterThan(0)), () => { cover.assign(clamp(dist.negate().div(t2.y.mul(2)), 0, 1)); });
  if (s.roof) roofCover(t0, t1, t2, s.roof, cover);
  // (A hatched triangle: only its lines, on the screen's grid.)
  const isHatched = kind.greaterThan(KIND.triangle - 0.5).and(kind.lessThan(KIND.triangle + 0.5)).and(t4.x.greaterThan(0)), hatch = select(isHatched, hatchCover(t4, u), float(1)).toVar();
  cover.mulAssign(hatch);
  // (A dome's edge, its width given: a band that wide inside its outline.)
  If(isDome.and(t2.x.greaterThan(0)), () => { const edge = t2.x.mul(2); cover.assign(clamp(edge.sub(abs(dpx.add(edge))).add(0.5), 0, 1)); });
  // (The projector's light: a plain stroke's or fill's edge softened where the ground slopes out of the lens's focus, its
  // red's shadow landing a little out from the lens's axis and its blue's a little in (lensShift: px across the shape,
  // where it has a way across: a stroke, an arc, a disc); the other kinds as inked.)
  const lampR = cover.toVar(), lampB = cover.toVar(), felt = float(1).toVar();
  if (s.lamp) {
    const lamp = s.lamp, hasWay = kind.lessThan(2.5).or(kind.greaterThan(KIND.quad - 0.5).and(kind.lessThan(KIND.quad + 0.5)));
    // (A pen stroke's colours, and a thrown stroke's given in metres (the reach lines'), parted at most `PEN_PARTING` of its width: a thin line far off was all fringe, a rainbow
    // hatch at a low angle.)
    const parting = select(hasWay, dot(normal, lamp.shift).div(across), float(0)).toVar();
    If(isPen.or(isThrown.and(t2.y.greaterThan(0))), () => { parting.assign(clamp(parting, half.mul(-PEN_PARTING), half.mul(PEN_PARTING))); });
    If(isSteady, () => { parting.assign(clamp(parting, half.mul(-STEADY_PARTING), half.mul(STEADY_PARTING))); });
    const isPlain = isHollow.or(kind.greaterThan(1.5).and(kind.lessThan(2.5)).and(t2.y.greaterThan(0))).or(kind.greaterThan(KIND.roof - 0.5)).not();
    // (A fill on film (a gun's burst filled) whole to its edges, its soft edge laid outside them: the fan's triangles
    // meet at half cover each on their shared edges otherwise, a seam on every ray and a speckle where they meet.)
    If(isPlain, () => {
      const inside = select(isFill, dpx.negate().add(select(isFilm, lamp.soft.mul(0.5), float(0))), half.sub(reach)), lit = (f: F) => clamp(inside.add(f).div(lamp.soft).add(0.5), 0, 1).mul(hatch);
      cover.assign(lit(float(0))); lampR.assign(lit(parting)); lampB.assign(lit(parting.negate()));
    });
    // (A thrown stroke, Ink.thrown: a felt-tip line as the front's zones' outlines are, the stroke's width.)
    If(isThrown.and(isFill.not()), () => {
      const lit = thrownInk(reach, parting, lamp.blur, half).toVar();
      lampR.assign(lit.x); cover.assign(lit.y); lampB.assign(lit.z);
    });
    felt.assign(feltOf(t0, t1, q, { dist, along, dpx, reach, half, across, isFill, goesOn }, max(cover, max(lampR, lampB)), lamp.mpp));
    // (A stroke inked `solid` (flag 2048, the air defence's rings): the felt's streaks and breaks kept above SOLID_FELT,
    // a pen pressed harder: a small ring's breaks read as beads, not a line.)
    If(t0.y.mod(4096).greaterThan(2047.5), () => { felt.assign(max(felt, SOLID_FELT)); });
    // (On a cutout of film (FILM_INKS'): cut a margin round the ink, one clean line (no wander: a cut that wandered by
    // the pixel read beaded), measured in px across the shape's own edge (a fill's too); a run's shapes' cuts one piece,
    // the pieces joined smoothly at the run's end (joinFilm: a lane's edge of dots and dashes otherwise cut a scalloped
    // edge).)
    // (Its cut, as its ink, measured with the sheet's fine bend taken back (`seenAt`): bent with it, it waved in and out
    // by a px or two and looped round a strong flaw, the nicks along the HOG band's edge at the wood's edge, 2026-12-12.)
    // (Its margin in metres, FILM.marginM, turned to px across the shape's edge where the pixel is: the same piece of film
    // round the ink at every zoom and every tilt (the owner, 2026-12-12). A shape drawn `filmUncut` cuts none: it lies on
    // the film its mark's carrier cuts (a gun's burst on its disc: its spikes' cuts joined bulged the cut at each tip).)
    If(isFilm.and(isUncut.not()).and(shown.greaterThan(0.5)), () => {
      const cutAcross = select(isFill, vec2(dot(cutNormal, jac.x), dot(cutNormal, jac.y)).length().max(1e-4), across);
      const cut = select(isFill, dist.div(cutAcross), abs(dpx).sub(half)).sub(float(FILM.marginM).div(cutAcross));
      run.piece.assign(min(run.piece, cut));
    });
  }
  // (A text's casing is its dark outline, t4.z px out from its edge.)
  const casing = select(isGlyph, clamp(t4.z.sub(dpx).add(0.5), 0, 1).mul(t4.w).mul(select(isHollow, float(0), float(1))), select(isFill, float(0), clamp(half.add(t4.z).sub(reach).add(0.5), 0, 1).mul(t4.w).mul(min(1, t3.w.mul(1.5)))));
  // The glow (the style's, where it has one): a falloff on the distance already worked out, the stroke's width again at
  // GLOW of its strength, in place of the SVG's blur, so it is drawn at every rung.
  const glow = select(isFill, float(0), abs(dpx).sub(half).max(0).div(half.max(1)).negate().exp().mul(t2.w).mul(GLOW).mul(dash));
  // The world's match: the haze toward the horizon's colour, the grade's richer, steeper colour, a least strength.
  const pure = t3.xyz, graded = mix(vec3(dot(pure, vec3(0.299, 0.587, 0.114))), pure, 1.08).sub(0.5).mul(1.12).add(0.5).clamp(0, 1);
  // (Laid after the pause's drain: a mark inked `keep` comes out of it in its own colours with nothing pushed against it.)
  const rgb = mix(mix(mix(pure, graded, u.world.mul(MATCH.grade)), vec3(...MATCH.horizon), haze.mul(MATCH.haze)), vec3(1), select(isPulse, u.flash, float(0)));
  // (A mark on film: its strokes dense black wherever they lie (as the case's slides' black) from FILM.fullAt of
  // strength up, the haze not thinning them (a preview's lighter hand greyer; a fill keeps its own alpha), the pen's
  // share of a px where it is thinner than one, the felt tip's grain a light texture in it.)
  const strength = select(isFilm, seen.mul(select(isFill, t3.w, clamp(t3.w.div(FILM.fullAt), 0, 1).mul(pen))), t3.w.mul(seen).mul(max(float(1).sub(haze.mul(0.6)), MATCH.floor)).mul(select(isPulse, u.pulseInk, float(1))).mul(pen));
  // (A fill on film none at all: one flat, even grey; a fan's triangles each heavier at their own rims streaked it. A
  // stroke on film the felt tip's whole grain, as the tanks' lines (the owner, 2026-12-20: "They all need the
  // hand-drawn irregularities like the tanks' stroke"; it was a quarter of it, and read flat).)
  felt.assign(select(isFilm.and(isFill), float(1), felt));
  // Into the run; laid on at its last shape (a lone shape is a run of one).
  const g = glow.mul(strength), c = casing.mul(seen), v = cover.mul(strength).mul(felt);
  run.glowRgb.assign(select(g.greaterThanEqual(run.glow), rgb, run.glowRgb)); run.glow.assign(max(run.glow, g));
  run.most.assign(select(v.greaterThanEqual(run.cover), select(t0.y.mod(2048).greaterThan(1023.5), float(INK_BRIGHT), float(INK_MOST)), run.most));
  run.rgb.assign(select(v.greaterThanEqual(run.cover), rgb, run.rgb)); run.cover.assign(max(run.cover, v));
  run.casing.assign(max(run.casing, c));
  run.lampR.assign(max(run.lampR, lampR.mul(strength).mul(felt))); run.lampB.assign(max(run.lampB, lampB.mul(strength).mul(felt)));
  If(goesOn.not(), () => {
    if (s.lamp) joinFilm(run);
    layRun(colour, run, s.lamp);
    run.glow.assign(0); run.casing.assign(0); run.cover.assign(0); run.lampR.assign(0); run.lampB.assign(0);
  });
}

/** A shape's measures at the pixel, as drawShape works them out (m, px, and the metres a px covers across its line). */
interface Measures { dist: F; along: F; dpx: F; reach: F; half: F; across: F; isFill: THREE.Node<'bool'>; goesOn: THREE.Node<'bool'> }

/** How dense a ground shape's felt-tip ink is at `q` (0 to 1; feltTip.ts), read only where it covers (`covered`): a
 * stroke's grain along it (`along`, m) and across it, heavier at its rims; a fill's grain on a slant, heavier within
 * FILL_RIM_PX of its edge; a polyline's first and last ends pooled (the pen set down and lifted). */
function feltOf(t0: THREE.Node<'vec4'>, t1: THREE.Node<'vec4'>, q: V2, m: Measures, covered: F, mpp: F): F {
  const felt = float(1).toVar();
  If(covered.greaterThan(0.002), () => {
    const slant = vec2(q.x.mul(0.8).add(q.y.mul(0.6)), q.y.mul(0.8).sub(q.x.mul(0.6)));
    const g = feltAt(select(m.isFill, slant.x, m.along), select(m.isFill, slant.y, m.dist), mpp);
    // (A `steady` stroke's ink no heavier at its rims than down its middle: wide, the rims read as a glossy tube; its
    // streaks, breaks and swells along it are the tanks' line's.)
    const edge = select(m.isFill, clamp(m.dpx.add(FILL_RIM_PX).div(FILL_RIM_PX), 0, 1), select(t0.y.mod(8192).greaterThan(4095.5), float(1), m.reach.div(m.half.max(0.5))));
    felt.assign(strokeDensity(g, edge));
    // (A segment's ends: its start where it starts its polyline (nothing along before it), its end where nothing goes on.)
    // (A `steady` stroke's polyline never pooled: a hand tracing a cutout's edge round without lifting the pen.)
    If(t0.x.lessThan(0.5).and(m.isFill.not()).and(t0.y.mod(8192).lessThan(4095.5)), () => {
      const near = (at: V2) => float(1).sub(smoothstep(m.half.mul(0.5), m.half.mul(1.6), length(q.sub(at)).div(m.across)));
      const pool = max(near(t0.zw).mul(select(t1.z.lessThan(1e-3), float(1), float(0))), near(t1.xy).mul(select(m.goesOn, float(0), float(1))));
      felt.assign(max(felt, pool.mul(FELT.pool)));
    });
  });
  return felt;
}

/** A hatch's lines at this pixel (0 between, 1 on one): `t4` its spacing and width, px, and its slant, rad, as an SVG
 * pattern's of a line at x = 0 in a tile that wide, turned by the slant (the tile clips the line to its own side: the
 * half of its width from 0 on is what shows). */
function hatchCover(t4: THREE.Node<'vec4'>, u: MarkUniforms): F {
  const px = screenUV.mul(u.view), across = px.x.mul(t4.z.cos()).add(px.y.mul(t4.z.sin())), half = t4.y.mul(0.25);
  const d = abs(fract(across.sub(half).div(t4.x).add(0.5)).sub(0.5)).mul(t4.x);
  return clamp(half.sub(d).add(0.5), 0, 1);
}

/** A building's own faces (a roof shape: its outline's box, centre t0.zw, half sizes t1.xy, turned by t1.zw's cos and
 * sin): where the pixel's own point lies inside it and over the ground, filled, or (t2.x px given) only its edge, a
 * band that wide inside the outline; `cover` set to that. */
function roofCover(t0: THREE.Node<'vec4'>, t1: THREE.Node<'vec4'>, t2: THREE.Node<'vec4'>, roof: NonNullable<Sources['roof']>, cover: F): void {
  If(t0.x.greaterThan(KIND.roof - 0.5).and(t0.x.lessThan(KIND.roof + 0.5)), () => {
    const d = roof.at.sub(vec2(t0.z, t0.w)), local = vec2(d.x.mul(t1.z).add(d.y.mul(t1.w)), d.y.mul(t1.z).sub(d.x.mul(t1.w)));
    const e = abs(local).sub(vec2(t1.x, t1.y)), inside = length(max(e, 0)).add(min(max(e.x, e.y), 0)).div(roof.mpp.max(1e-4)), edge = t2.x.mul(2);
    // (Its roof's faces only: over half its height, t2.y m (its walls below show through untouched).)
    const over = select(roof.over.greaterThan(max(t2.y, 1)), float(1), float(0));
    cover.assign(select(edge.greaterThan(0), clamp(edge.sub(abs(inside.add(edge))).add(0.5), 0, 1), clamp(float(0.5).sub(inside), 0, 1)).mul(over));
  });
}

/** Shape (t0, t1, t2)'s distance from `q` (inside a filled one, less than 0), how far along its line `q` is, and the
 * way across its line there: the cheap kinds' worked out and the shape's chosen (a branch on the kind drew only the first
 * kind right), then a glyph's (its cell read from `atlas`) and a curve's in their own branches, over the chosen. */
function shapeDistance(t0: THREE.Node<'vec4'>, t1: THREE.Node<'vec4'>, t2: THREE.Node<'vec4'>, q: V2, atlas: THREE.TextureNode): [F, F, V2, V2] {
  // (The points made variables before any branch: built first in the dome's, the curve's read the last shape's.)
  const kind = t0.x, isScreen = t0.y.mod(2).greaterThan(0.5), a = vec2(t0.z, t0.w).toVar(), b = vec2(t1.x, t1.y).toVar(), c = vec2(t1.z, t1.w).toVar(), TAU = Math.PI * 2;
  // A segment from a to b.
  const pa = q.sub(a), ba = b.sub(a), h = clamp(dot(pa, ba).div(dot(ba, ba).max(1e-9)), 0, 1);
  const segment = length(pa.sub(ba.mul(h))), segmentAlong = h.mul(length(ba)).add(c.x);
  // An arc: centre a, radius b.x, from b.y to c.x turns (the ground's from north clockwise, the screen's from +x).
  const r = b.x, from = b.y, span = c.x.sub(b.y);
  const turn = fract(select(isScreen, atan(pa.y, pa.x), atan(pa.x, pa.y)).div(TAU).sub(from));
  const way = (t: F) => select(isScreen, vec2(t.mul(TAU).cos(), t.mul(TAU).sin()), vec2(t.mul(TAU).sin(), t.mul(TAU).cos()));
  const ends = min(length(q.sub(a.add(way(from).mul(r)))), length(q.sub(a.add(way(c.x).mul(r)))));
  const arc = select(turn.lessThanEqual(span), abs(length(pa).sub(r)), ends), arcAlong = turn.mul(TAU).mul(r);
  // A disc: centre a, radius b.x. A rectangle: centre a, half size b, corners rounded c.x.
  const disc = length(pa).sub(r), e = abs(pa).sub(b).add(c.x), rect = length(max(e, 0)).add(min(max(e.x, e.y), 0)).sub(c.x);
  const [triangle, triangleOff] = triangleDistance(q, a, b, c);
  const dist = select(kind.lessThan(0.5), segment, select(kind.lessThan(1.5), arc, select(kind.lessThan(2.5), disc, select(kind.lessThan(3.5), triangle, rect)))).toVar();
  // (The way across the line: from the segment's nearest point, else from the centre; the screen's shapes need none.)
  const off = pa.sub(ba.mul(h)), radial = pa.div(length(pa).max(1e-6));
  // (An arc's from its line to the pixel, as a segment's: inward inside its ring. A thrown stroke's fringe reads it.)
  const normal = select(kind.lessThan(0.5), off.div(length(off).max(1e-6)), select(kind.lessThan(1.5).and(length(pa).lessThan(r)), radial.negate(), select(kind.lessThan(2.5), radial, vec2(1, 0)))).toVar();
  const along = select(kind.lessThan(0.5), segmentAlong, arcAlong).toVar();
  // A glyph: its box a to b (px), its cell from c to t2.xy in the atlas; the distance read there (atlas px turned to
  // the screen's), plus how far outside the box the pixel is.
  If(kind.greaterThan(KIND.glyph - 0.5).and(kind.lessThan(KIND.glyph + 0.5)), () => {
    // (Turned back by its turn round its box's middle, t2.w: a ground glyph's, markLayer.ts groundText; 0 on the screen.)
    const mid = a.add(b).mul(0.5), d = q.sub(mid), cs = t2.w.cos(), sn = t2.w.sin(), ql = mid.add(vec2(d.x.mul(cs).add(d.y.mul(sn)), d.y.mul(cs).sub(d.x.mul(sn))));
    const size = b.sub(a).max(1e-3), uv = mix(c, vec2(t2.x, t2.y), clamp(ql.sub(a).div(size), 0, 1));
    const outside = length(max(a.sub(ql), ql.sub(b)).max(0));
    dist.assign(float(0.5).sub(atlas.sample(uv).level(float(0)).x).mul(2 * RADIUS).mul(size.x.div(CELL)).add(outside));
  });
  // A dome (a canopy): its rim's middle a, its half width and height b (px); the half ellipse over the rim.
  If(kind.greaterThan(KIND.dome - 0.5), () => {
    const e = q.sub(a).div(b.max(1e-3)), ellipse = length(e).sub(1).mul(min(b.x, b.y));
    dist.assign(max(ellipse, q.y.sub(a.y)));
  });
  // A quadratic curve from a to c pulled toward b.
  If(kind.greaterThan(KIND.quad - 0.5).and(kind.lessThan(KIND.quad + 0.5)), () => {
    const [d, t] = quadNearest(a, b, c, q);
    dist.assign(length(d));
    along.assign(t.mul(length(b.sub(a)).add(length(c.sub(b)))).mul(0.5).add(t.mul(length(c.sub(a))).mul(0.5)));
    normal.assign(d.negate().div(length(d).max(1e-6)));
  });
  // (The way across a triangle's nearest edge too, for a film's cut round a fill (its margin even all round: `normal`'s
  // east for a fill made it a third as wide up and down the screen as across it at a grazing view).)
  const cutNormal = select(kind.greaterThan(2.5).and(kind.lessThan(3.5)), triangleOff.div(length(triangleOff).max(1e-6)), normal).toVar();
  return [dist, along, normal, cutNormal];
}

/** The quadratic curve (a, via b, to c)'s nearest point to `q`: from `q` to it, and its parameter (Inigo Quilez's
 * closed form: the cubic's real roots). */
function quadNearest(a: V2, b: V2, c: V2, q: V2): [V2, F] {
  const e = b.sub(a), f = a.sub(b.mul(2)).add(c), g = e.mul(2), d = a.sub(q);
  const kk = float(1).div(dot(f, f).max(1e-9)), kx = kk.mul(dot(e, f)), ky = kk.mul(dot(e, e).mul(2).add(dot(d, f))).div(3), kz = kk.mul(dot(d, e));
  const p = ky.sub(kx.mul(kx)), r = kx.mul(kx.mul(kx).mul(2).sub(ky.mul(3))).add(kz), disc = r.mul(r).add(p.mul(p).mul(p).mul(4));
  const t = float(0).toVar(), offAt = (s: F) => d.add(g.add(f.mul(s)).mul(s));
  If(disc.greaterThanEqual(0), () => {
    const root = sqrt(disc), x = vec2(root, root.negate()).sub(r).div(2), cube = sign(x).mul(pow(abs(x), vec2(1 / 3)));
    t.assign(clamp(cube.x.add(cube.y).sub(kx), 0, 1));
  }).Else(() => {
    const z = sqrt(p.negate()), v = acos(clamp(r.div(p.mul(z).mul(2)), -1, 1)).div(3), m = v.cos(), n = v.sin().mul(Math.sqrt(3));
    const s1 = clamp(m.add(m).mul(z).sub(kx), 0, 1), s2 = clamp(n.add(m).negate().mul(z).sub(kx), 0, 1), o1 = offAt(s1), o2 = offAt(s2);
    t.assign(select(dot(o1, o1).lessThan(dot(o2, o2)), s1, s2));
  });
  return [offAt(t), t];
}

/** The signed distance from `p` to the triangle (a, b, c): less than 0 inside (Inigo Quilez's); and from its nearest
 * edge's nearest point to `p` (the way across that edge). */
function triangleDistance(p: V2, a: V2, b: V2, c: V2): [F, V2] {
  const e0 = b.sub(a), e1 = c.sub(b), e2 = a.sub(c), v0 = p.sub(a), v1 = p.sub(b), v2 = p.sub(c);
  const near = (e: V2, w: V2) => w.sub(e.mul(clamp(dot(w, e).div(dot(e, e).max(1e-9)), 0, 1)));
  const pq0 = near(e0, v0), pq1 = near(e1, v1), pq2 = near(e2, v2), s = sign(e0.x.mul(e2.y).sub(e0.y.mul(e2.x)));
  const d0 = vec2(dot(pq0, pq0), s.mul(v0.x.mul(e0.y).sub(v0.y.mul(e0.x))));
  const d1 = vec2(dot(pq1, pq1), s.mul(v1.x.mul(e1.y).sub(v1.y.mul(e1.x))));
  const d2 = vec2(dot(pq2, pq2), s.mul(v2.x.mul(e2.y).sub(v2.y.mul(e2.x))));
  const d = min(min(d0, d1), d2), off = select(d0.x.lessThanEqual(min(d1.x, d2.x)), pq0, select(d1.x.lessThanEqual(d2.x), pq1, pq2));
  return [sqrt(d.x).negate().mul(sign(d.y)), off];
}
