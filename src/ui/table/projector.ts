/**
 * The overhead projector (a video game's chapter screen; the owner's opening and case, 2026-12-11): the room's one
 * lamp, out of the frame, throwing straight down. Its light is a picture: the lamp-and-lens falloff, the Fresnel's cut
 * corners, a faint blue rim and the stage glass's dust (`light`, painted once), and the acetate slide lying on the
 * stage (`slide`): the FEZ GAMES logo, the year, or the mission slide over the map. Both share the light's
 * perspective: a point is read where its ray from the lens meets the table's top, so the picture lands larger on what
 * is lower and smaller on the case's lid.
 *
 * Done in the lamp's `colorNode` (a function three calls, never a node: calling it broke every lit material). Every
 * texture it reads is added to every lit material's shader (16 a stage at most), so it reads two: the light and the
 * slide. What moves is uniforms: the frame's place and size (a zoom scales the dust with it), the slide's push and
 * turn and presence, the year's fill, the hovered, hatched and wiped areas, the stars shown. The slide's alpha (read
 * unfiltered, `textureLoad`) carries the year's fill order, and on the mission slide each pixel's area and star slot,
 * so the fill, the hover, the hatching and the stars are drawn in the shader, with no upload a frame.
 *
 * The slide's channels: RGB the light let through by the ink always on it (multiplied over the light). On the year's:
 * G the fill's ink (shown where filled), A the fill order (0 none, else 1 + order × 254). On the mission slide: G the
 * hover's bolder border ink, B a won star's fill, A (area + 1) × 16 + star slot (1-3; 0 none), or where the hover's
 * ink runs along drawn borders 128 + the areas whose edge runs by (a bit each, areas 0-3) × 8 + (area + 1)
 * (missionSlide.ts bandCodes): there the ink is shown for those areas' hover alone.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { Fn, abs, clamp, cos, exp2, float, floor, fract, fwidth, hash, int, ivec2, max, min, mix, positionWorld, renderGroup, select, sin, smoothstep, step, texture, textureLoad, uniform, uniformArray, vec2, vec3 } from 'three/tsl';
import { SHEET, acetateSheet } from '../../render/marks/acetate';
import { GEL } from '../../render/marks/projector';

/** The slide picture's texels a side, and the light picture's. */
export const SLIDE_PX = 2048;
const LIGHT_PX = 1024;

/** What is on the stage: nothing, the logo (colour ink), the year (the game's title and 1985: outline and fill), the
 * mission slide, a chapter's name (a map's switch, on the shut case). */
export type SlideKind = 'none' | 'logo' | 'year' | 'missions' | 'name';
const KIND: Record<SlideKind, number> = { none: 0, logo: 1, year: 2, missions: 3, name: 4 };

/** The most mission areas on a slide, and star slots each. */
export const AREAS = 8;
const SLOTS = 3;

/** The black ink's cut of the bounce (inkShade): what is kept under ink letting through less than `from` of the light,
 * all of it from `to` on. */
const INK_SHADE = { floor: 0.12, from: 0.03, to: 0.2 } as const;
/** How far under the lid's top a surface still takes the case's slides' letters, m (the lid's top is not quite flat). */
const LETTER_BAND = 0.04;
/** The sheet's body's light let through (slideArt.ts PASS.body, of 255): where the year's outline is not traced yet
 * (or is off the lid), the sheet goes on there, not a paler ghost of the digits. */
const SHEET_BODY = 216 / 255;
/** The friendly pen's light (the owner, 2026-12-11: friendly is blue): what its ink lets through (the battle's own
 * gel, `GEL.ours`), and how strongly a hatch stroke and the area's tint hold the rest back. */
const FRIENDLY_BLUE = { pass: GEL.ours, stroke: 0.82, tint: 0.4 } as const;

/** The lens's chromatic aberration on the slides: how far red's shadow lands from green's (blue's the other way) for
 * each unit of the frame from its middle, the least distance it is reckoned at (it shows near the middle too, on the
 * logo), the most, in the frame's units, and the most in the operations room in a screen pixel's share. */
export const SLIDE_ABERRATION = { perUv: 0.005, from: 0.25, most: 0.002, screenPx: 0.4 } as const;

/** The light's frame on the table's top: its middle (x, z) and half sizes (x, z), m. */
/** (`lz`: the lens's z over the table, when it is not over the frame's middle: a projector set nearer the viewer than
 * the light it throws, its light on raised things (the case's lid) falling back toward the frame's middle.) */
/** (`turn`: the frame's own axes turned about the vertical from the room's, rad (three's rotation.y: negative
 * clockwise seen from above), about its middle; `hx` and `hz` along its own axes. The operations room's table is turned
 * a quarter clockwise, its map and its slide with it: room.ts OPS_MAP_TURN.) */
export interface Frame { x: number; z: number; hx: number; hz: number; lz?: number; turn?: number }

/** Frame `f`'s half sizes along the room's x and z (its own turned: the box round it). */
export function frameReach(f: Frame): { hx: number; hz: number } {
  const c = Math.abs(Math.cos(f.turn ?? 0)), s = Math.abs(Math.sin(f.turn ?? 0));
  return { hx: c * f.hx + s * f.hz, hz: s * f.hx + c * f.hz };
}

/** The projector: its pictures and the uniforms it is moved by. */
export interface Projector {
  /** Slide `kind` put on the stage, its picture `bytes` (SLIDE_PX square, RGBA; see the module's doc; none: kept):
   * one upload. */
  slideShown(kind: SlideKind, bytes?: Uint8Array): void;
  /** The slide's push (0 off to the right, 1 on its place) and turn, rad. */
  push(at: number, turn: number): void;
  /** The light's frame now, and the lens's height over the table's top (m). */
  frame(f: Frame): void;
  /** The frame now. */
  readonly now: Frame;
  /** The lens's place, m (the room's frame). */
  readonly lens: THREE.Vector3;
  /** How far the year's outline is traced and its fill shown (0 to 1 each). */
  fill(u: number, trace: number): void;
  /** The mission area under the pointer (-1 none). */
  hover(k: number): void;
  /** The hatched area (-1 none) and how far its hatching is laid (0 to 1); the wiped one (-1 none) and how much of it
   * is left (1 to 0). */
  hatch(k: number, laid: number, wiped: number, left: number): void;
  /** Star `slot` of area `k` shown filled `u` (0 to 1). */
  star(k: number, slot: number, u: number): void;
  /** The case's slides' letters (the year's, a chapter's name) laid only on surfaces at least `y` m high (the shut
   * lid's top, room's frame). */
  lettersAbove(y: number): void;
  /** How much of the room's bounce a point on the table's top keeps under the slide's black ink (1 elsewhere): the
   * black cuts the lamp's light almost whole, and only the bounce was left, the black dark grey. Coloured ink (any
   * channel let through) keeps it: its colours stay as they are. */
  inkShade(): THREE.Node<'float'>;
  /** Where a room point (x, y, z) lands on the slide (u, v, 0 to 1 across the frame). */
  uvOf(x: number, y: number, z: number, f?: Frame): [number, number];
}

/** Where a room point (x, y, z) lands on the slide of frame `f` (u, v, 0 to 1 across the frame), from a lens at height
 * `lensY` over its frame's middle (or `lz`) throwing onto the table's top at `topY`: thrown down the light to the top,
 * then into the frame's own axes (the room's offset turned back by the frame's turn). */
export function frameUv(x: number, y: number, z: number, f: Frame, lensY: number, topY: number): [number, number] {
  const k = (lensY - topY) / Math.max(lensY - y, 0.05), lz = f.lz ?? f.z;
  const dx = (x - f.x) * k, dz = lz + (z - lz) * k - f.z, c = Math.cos(f.turn ?? 0), s = Math.sin(f.turn ?? 0);
  return [((dx * c - dz * s) / f.hx) * 0.5 + 0.5, ((dx * s + dz * c) / f.hz) * 0.5 + 0.5];
}

/** A hatch stroke's felt-tip ink (0 to 1) at slide point `su`, stroke `n`, `f` across it (0 to 1): as the battle's
 * marks' (src/render/marks/feltGrain.ts), in sums (every texture this light reads is added to every lit material): its
 * fibres' lanes streaking along it, heavier at its rims than in its core, with fine breaks. */
function hatchFelt(su: THREE.Node<'vec2'>, n: THREE.Node<'float'>, f: THREE.Node<'float'>): THREE.Node<'float'> {
  const along = su.x.mul(-0.5).add(su.y.mul(0.866)), lane = floor(f.mul(HATCH_FELT.lanes)), seed = n.mul(7.31).add(lane.mul(3.17));
  const streak = mix(float(HATCH_FELT.streak), float(1), hash(seed).mul(0.6).add(sin(along.mul(HATCH_FELT.swell).add(hash(seed.add(5.1)).mul(40))).mul(0.2).add(0.2)));
  const rim = mix(float(HATCH_FELT.core), float(1), smoothstep(0.18, 0.42, abs(f.sub(0.5))));
  const gap = step(HATCH_FELT.breaks, hash(floor(along.mul(HATCH_FELT.breakCells)).add(seed.mul(13.7))));
  return streak.mul(rim).mul(float(1).sub(gap.mul(0.6))).mul(HATCH_FELT.gain).min(1);
}

/** The hatch's felt: its lanes across a stroke, the lightest lane, its swell's frequency along (a slide's width a
 * radian), the core's share of the rims' ink, how rare a break is (a cell's chance over this), its cells along a
 * slide's width, and the gain that keeps the stroke as dense on the whole as it was. */
const HATCH_FELT = { lanes: 5, streak: 0.62, swell: 55, core: 0.74, breaks: 0.93, breakCells: 420, gain: 1.25 } as const;

/** The light's picture: black round a frame with its corners cut (`cut` of its width; 0 a plain rectangle: the
 * operations room's map), the lamp-and-lens falloff (bright a little above the middle, greyer and cooler to the edge),
 * a faint blue fringe inside the rim, and the stage glass's dust. */
function paintLight(cutShare: number): HTMLCanvasElement {
  const c = Object.assign(document.createElement('canvas'), { width: LIGHT_PX, height: LIGHT_PX }), g = c.getContext('2d')!, n = LIGHT_PX;
  // (The frame inset a little in the picture so its soft edge is inside it.)
  const m = n * 0.02, x = m, y = m, w = n - 2 * m, h = n - 2 * m, cut = w * cutShare;
  const shape = () => { g.beginPath(); g.moveTo(x + cut, y); g.lineTo(x + w - cut, y); g.lineTo(x + w, y + cut); g.lineTo(x + w, y + h - cut); g.lineTo(x + w - cut, y + h); g.lineTo(x + cut, y + h); g.lineTo(x, y + h - cut); g.lineTo(x, y + cut); g.closePath(); };
  g.fillStyle = '#000'; g.fillRect(0, 0, n, n);
  g.save(); g.filter = `blur(${Math.round(n * 0.0025)}px)`;
  const fall = g.createRadialGradient(x + w * 0.5, y + h * 0.46, 0, x + w / 2, y + h / 2, Math.hypot(w, h) * 0.55);
  fall.addColorStop(0, 'rgb(255,251,240)'); fall.addColorStop(0.5, 'rgb(240,236,226)'); fall.addColorStop(0.82, 'rgb(196,196,198)'); fall.addColorStop(1, 'rgb(146,148,158)');
  g.fillStyle = fall; shape(); g.fill();
  g.lineWidth = n * 0.004; g.strokeStyle = 'rgba(120,150,255,0.28)'; shape(); g.stroke();
  g.restore();
  // (The stage glass's dust and fibres: the acetate's own picture, laid over by multiply.)
  const data = acetateSheet(1991), s = SHEET.size, dc = Object.assign(document.createElement('canvas'), { width: s, height: s }), dg = dc.getContext('2d')!, img = dg.createImageData(s, s);
  for (let i = 0; i < s * s; i++) { const v = 255 - (255 - Math.min(255, data[i * 4]! * 1.25)) * 0.34; img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255; }
  dg.putImageData(img, 0, 0);
  g.save(); g.globalCompositeOperation = 'multiply'; g.drawImage(dc, 0, 0, n, n); g.restore();
  return c;
}

/** The light's picture, painted once a page (the same every time: the acetate's seed is fixed). The room is built
 * again behind each battle's result, and painting it there held one task some 410 ms on the RTX 3070 laptop, a
 * second before the result came up (2026-12-14). Only read: each room's texture is made from it. */
const lightPictures = new Map<number, HTMLCanvasElement>();

/** The light's cut corners, a share of its width (the Fresnel's: the case room's lamp). */
const CUT = 0.11;

/** The projector made of `lamp` (a spot light; its colour, angle and place are set here), the table's top at `topY`;
 * `isSquare`: its light a plain rectangle, no cut corners (the operations room's: a sharp-edged rectangle on the map). */
export function createProjector(lamp: THREE.SpotLight, topY: number, isSquare = false): Projector {
  const cut = isSquare ? 0 : CUT, picture = lightPictures.get(cut) ?? paintLight(cut);
  lightPictures.set(cut, picture);
  const lightTex = new THREE.CanvasTexture(picture);
  lightTex.colorSpace = THREE.SRGBColorSpace; lightTex.generateMipmaps = true; lightTex.minFilter = THREE.LinearMipmapLinearFilter;
  // (The slides one array, a layer each (logo, year, missions, a chapter's name), sent behind the olive screen or a
  // still moment: the year's 16 MB written as the logo went off took the case's drop a 167 ms frame. A switch is only
  // the layer read. One sampler: the light's colorNode is added to every lit material, 16 samplers a stage at most.)
  const LAYERS = 4, LAYER = SLIDE_PX * SLIDE_PX * 4, slideData = new Uint8Array(LAYER * LAYERS).fill(255), sent: (Uint8Array | null)[] = new Array<Uint8Array | null>(LAYERS).fill(null);
  const slideTex = new THREE.DataArrayTexture(slideData, SLIDE_PX, SLIDE_PX, LAYERS);
  slideTex.format = THREE.RGBAFormat;
  // (No mip chain: a slide swapped in later kept the first slide's mips, and its ink never showed where the light was
  // read minified. Projected about a texel a pixel, the base level alone reads well.)
  slideTex.generateMipmaps = false; slideTex.minFilter = THREE.LinearFilter; slideTex.magFilter = THREE.LinearFilter; slideTex.needsUpdate = true;
  const now: Frame = { x: 0, z: 0, hx: 1.6, hz: 1.6 };
  // (Every one of the light's uniforms in the render's group, as three's own light uniforms are: in the object's own
  // (the default), the modelled case's parts kept the values they had when their lighting was built: the year never
  // showed on the lid (its fill and outline 0 then), or stood still at the share it had when built.)
  const u = (v: number) => uniform(v).setGroup(renderGroup);
  const frameU = uniform(new THREE.Vector4(now.x, now.z, now.hx, now.hz)).setGroup(renderGroup), lensU = uniform(new THREE.Vector3()).setGroup(renderGroup);
  // (The frame's turn as its cosine and sine: a room offset taken into the frame's own axes.)
  const frameTurnU = uniform(new THREE.Vector2(1, 0)).setGroup(renderGroup);
  const pushU = u(0), turnU = u(0), kindU = u(0), fillU = u(0), traceU = u(1), hoverU = u(-1);
  const hatchU = u(-1), laidU = u(0), wipedU = u(-1), leftU = u(0), letterU = u(-1e6);
  const stars = uniformArray(new Array<number>(AREAS * SLOTS).fill(0), 'float').setGroup(renderGroup);
  const top = float(topY);
  lamp.color.set(0xfff6ea);
  /** The light's picture and the slide's ink at the shaded point (its world place): the frame's own light, whether it
   * is inside the frame, the light the slide lets through, whether the year's slide is on. */
  const slideNodes = () => {
    // (The point's place thrown down from the lens to the table's top, then the frame's.)
    const k = lensU.y.sub(top).div(max(lensU.y.sub(positionWorld.y), 0.05));
    const sx = lensU.x.add(positionWorld.x.sub(lensU.x).mul(k)), sz = lensU.z.add(positionWorld.z.sub(lensU.z).mul(k));
    const dx = sx.sub(frameU.x), dz = sz.sub(frameU.y), ox = dx.mul(frameTurnU.x).sub(dz.mul(frameTurnU.y)), oz = dx.mul(frameTurnU.y).add(dz.mul(frameTurnU.x));
    const uv = vec2(ox.div(frameU.z).mul(0.5).add(0.5), oz.div(frameU.w).mul(0.5).add(0.5));
    const inFrame = uv.x.greaterThan(0).and(uv.x.lessThan(1)).and(uv.y.greaterThan(0)).and(uv.y.lessThan(1));
    const light = texture(lightTex, uv).rgb;
    // (The slide: pushed in from the right, turned a little about its middle while it moves.)
    const d = uv.sub(vec2(float(1.12).mul(float(1).sub(pushU)).add(0.5), 0.5)), c = cos(turnU), s = sin(turnU);
    const su = vec2(d.x.mul(c).sub(d.y.mul(s)), d.x.mul(s).add(d.y.mul(c))).add(0.5);
    const onSheet = su.x.greaterThan(0).and(su.x.lessThan(1)).and(su.y.greaterThan(0)).and(su.y.lessThan(1)).and(kindU.greaterThan(0.5));
    const layer = int(clamp(kindU.sub(1), 0, LAYERS - 1));
    const ink = texture(slideTex, su).depth(layer);
    // (The lens's chromatic aberration, as on the battle's marks (src/render/marks/projector.ts lensShift): red's shadow
    // lands a little out from the lens's axis, blue's a little in; read where each comes from.)
    // (Held under SLIDE_ABERRATION.screenPx of a screen pixel each way, as the board's screen holds it (whiteboard.ts):
    // a whole pixel's parting drew the sheet's rim along the plinth's steel as a cyan-and-red rainbow, a render bug,
    // not a lens (the AAA audit's gap 10).)
    // (The operations room's alone (its square frame): the case room's lid keeps its lens as the owner settled it.)
    const most = isSquare ? min(float(SLIDE_ABERRATION.most), max(fwidth(su.x), fwidth(su.y)).mul(SLIDE_ABERRATION.screenPx)) : float(SLIDE_ABERRATION.most);
    const fromAxis = uv.sub(0.5), axisR = fromAxis.length(), part = fromAxis.div(axisR.max(1e-4)).mul(min(max(axisR, SLIDE_ABERRATION.from).mul(SLIDE_ABERRATION.perUv), most));
    const inkR = texture(slideTex, su.sub(part)).depth(layer), inkB = texture(slideTex, su.add(part)).depth(layer);
    const texel = ivec2(clamp(su.mul(SLIDE_PX), 0, SLIDE_PX - 1));
    const code = textureLoad(slideTex, texel).depth(layer).a.mul(255).add(0.5).floor();
    // (The year: the fill's ink where its order is under the fill shown.)
    const isYear = step(1.5, kindU).mul(step(kindU, 2.5)), isMissions = step(2.5, kindU).mul(step(kindU, 3.5)), isName = step(3.5, kindU);
    // (The case's slides' letters (the year's 1985, a name) only on the shut lid's top: a slide crossing the lid's edge
    // threw the rest of a word on down to the table, 1.4 m lower, out and down from the lid's part (the switch's
    // LÜBE|CK): cut at the lid's edge, the sheet's body going on.)
    const onLid = isYear.add(isName).mul(step(letterU.sub(LETTER_BAND), positionWorld.y)), offLid = isYear.add(isName).sub(onLid);
    const order = code.sub(1).div(254), filled = isYear.mul(step(0.5, code)).mul(step(order, fillU)).mul(float(1).sub(offLid));
    // (The outline: always on the sheet, but on the year's slide only as far as the pen has traced it.)
    const traced = float(1).sub(isYear.mul(step(0.5, code)).mul(float(1).sub(step(order, traceU).mul(float(1).sub(offLid)))));
    // (The missions: the pixel's area and star slot.)
    const isBand = step(127.5, code), band = code.sub(128).max(0), bits = floor(band.div(8));
    const area = mix(floor(code.div(16)).sub(1), band.sub(bits.mul(8)).sub(1), isBand), slot = code.sub(floor(code.div(16)).mul(16)).mul(float(1).sub(isBand));
    const near = (dx: number, dy: number) => floor(textureLoad(slideTex, ivec2(clamp(su.mul(SLIDE_PX).add(vec2(dx, dy)), 0, SLIDE_PX - 1))).depth(layer).a.mul(255).add(0.5).div(16)).sub(1);
    const isHovered = (a: ReturnType<typeof near>) => step(abs(a.sub(hoverU)), 0.5);
    // (A band pixel: its bit for the hovered area. Else the pixel's own area or one 18 texels off it, for the grown
    // borders' discs.)
    const bandBit = floor(bits.div(exp2(hoverU.max(0)))).mod(2).mul(step(hoverU, 3.5));
    const byNear = max(max(isHovered(area), isHovered(near(18, 0))), max(max(isHovered(near(-18, 0)), isHovered(near(0, 18))), isHovered(near(0, -18))));
    const byHover = mix(byNear, bandBit, isBand).mul(step(-0.5, hoverU)).mul(isMissions);
    const starAt = int(clamp(area.mul(SLOTS).add(slot).sub(1), 0, AREAS * SLOTS - 1));
    const starOn = isMissions.mul(step(0.5, slot)).mul(step(-0.5, area)).mul(stars.element(starAt) as unknown as THREE.Node<'float'>);
    // (The hatching: quick diagonal felt-tip strokes, each its own width and pressure, laid left to right.)
    const across = su.x.mul(0.866).add(su.y.mul(0.5)).mul(150), n = floor(across), r = hash(n.add(17.3));
    const stroke = smoothstep(0.02, 0.12, fract(across)).mul(smoothstep(0.98, float(0.86).sub(r.mul(0.2)), fract(across)));
    const pressure = float(0.72).add(r.mul(0.28)).mul(float(0.85).add(sin(su.y.mul(37).add(r.mul(40))).mul(0.15))).mul(hatchFelt(su, n, fract(across)));
    const strokes = stroke.mul(pressure).mul(step(n.div(150 * 1.366), laidU)).min(1);
    const inHatched = isMissions.mul(step(abs(area.sub(hatchU)), 0.5)).mul(step(-0.5, hatchU));
    const inWiped = isMissions.mul(step(abs(area.sub(wipedU)), 0.5)).mul(step(-0.5, wipedU)).mul(leftU);
    const blue = vec3(...FRIENDLY_BLUE.pass);
    const hatchShare = max(inHatched.mul(strokes.mul(FRIENDLY_BLUE.stroke).add(min(laidU.mul(3), 1).mul(FRIENDLY_BLUE.tint))), inWiped.mul(strokes.mul(FRIENDLY_BLUE.stroke).add(FRIENDLY_BLUE.tint)));
    const passOf = (t: typeof ink) => mix(float(SHEET_BODY), t.r, traced).mul(mix(float(1), t.g, max(filled, byHover))).mul(mix(float(1), t.b, max(starOn, onLid)));
    // (On the logo's slide the ink is coloured: all three channels, each where the lens lands it; on the others each
    // channel the grey ink's where it lands.)
    const inked = select(kindU.lessThan(1.5), vec3(inkR.r, ink.g, inkB.b), vec3(passOf(inkR), passOf(ink), passOf(inkB))).mul(mix(vec3(1, 1, 1), blue, hatchShare));
    const through = select(onSheet, inked, vec3(1, 1, 1));
    return { inFrame, light, through };
  };
  (lamp as unknown as { colorNode: unknown }).colorNode = Fn(() => {
    const n = slideNodes();
    return select(n.inFrame, n.light.mul(n.through), vec3(0, 0, 0));
  });
  // (The lens stands over its frame's middle: frame().)
  const uvOf = (x: number, y: number, z: number, f: Frame = now): [number, number] => frameUv(x, y, z, f, lamp.position.y, topY);
  return {
    now, lens: lamp.position,
    inkShade: () => {
      const n = slideNodes(), most = max(max(n.through.r, n.through.g), n.through.b);
      return select(n.inFrame, mix(float(INK_SHADE.floor), float(1), smoothstep(INK_SHADE.from, INK_SHADE.to, most)), float(1));
    },
    // (The bytes copied into the texture's own array, into the kind's layer; sent again only when they are new.)
    slideShown(kind, bytes) {
      kindU.value = KIND[kind];
      const at = KIND[kind] - 1;
      if (!bytes || at < 0 || sent[at] === bytes) return;
      sent[at] = bytes; slideData.set(bytes, at * LAYER);
      slideTex.addLayerUpdate(at); slideTex.needsUpdate = true;
    },
    push(at, turn) { pushU.value = at; turnU.value = turn; },
    frame(f) {
      Object.assign(now, { turn: 0 }, f);
      frameU.value.set(f.x, f.z, f.hx, f.hz);
      frameTurnU.value.set(Math.cos(f.turn ?? 0), Math.sin(f.turn ?? 0));
      // (The lens over the frame's middle (or at `lz`), looking straight down, high enough that the frame's corners are
      // inside its cone.)
      const lz = f.lz ?? f.z, room = frameReach(f), reach = Math.max(Math.abs(f.z - room.hz - lz), Math.abs(f.z + room.hz - lz));
      lamp.position.set(f.x, lamp.position.y, lz); lamp.target.position.set(f.x, topY, lz);
      lamp.angle = Math.atan(Math.hypot(room.hx, reach) / (lamp.position.y - topY - 0.7)) + 0.03;
      lensU.value.copy(lamp.position);
    },
    fill(u, trace) { fillU.value = u; traceU.value = trace; },
    hover(k) { hoverU.value = k; },
    hatch(k, laid, wiped, left) { hatchU.value = k; laidU.value = laid; wipedU.value = wiped; leftU.value = left; },
    lettersAbove(y) { letterU.value = y; },
    star(k, slot, u) { if (k >= 0 && k < AREAS && slot >= 0 && slot < SLOTS) stars.array[k * SLOTS + slot] = u; },
    uvOf,
  };
}
