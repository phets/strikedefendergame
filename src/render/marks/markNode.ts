/**
 * The marks painted into the world (a video game; markLayer.ts holds the shapes): laid on the scene's colour before the
 * grade (daylight.ts), so they are lit, drained, blurred and antialiased with the world, `paint` taking the style's
 * screen colours into its light; with no `paint`, laid as given (in the screen's colours). Each pixel looks at the
 * shapes of its tile only.
 *
 * - The ground's: the pixel's point rebuilt from the scene's depth (on the drawn slope); one more than GROUND_OVER m over
 *   the ground's height is a tree's, a roof's or a hill's in front: the ray carried down to the ground under it and a
 *   vital mark drawn there faint and dashed (the rest hidden). Matched to the world by `world` (0 pure, 1 matched): the distance haze laid on it (far
 *   marks recede, never below MATCH.floor of their strength) and a touch of the grade's colour.
 * - The screen's, over them: in px, faint where the point they are held to is hidden.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, atan, smoothstep, clamp, dot, float, floor, fract, int, ivec2, length, max, min, mix, normalize, screenUV, select, textureLoad, uniform, vec2, vec3, vec4, abs, sign, sqrt, texture } from 'three/tsl';
import { ANCHORS, LIST_ROW, SHAPE_ROW, TEXELS, TILES, TILE_PX, type MarkGpu } from './markLayer';

type F = THREE.Node<'float'>;
type V2 = THREE.Node<'vec2'>;
type V3 = THREE.Node<'vec3'>;

/** A point seen this much over the ground's height is something in front (a tree, a roof, a hill), m. */
const GROUND_OVER = 3;
/** How far round the pixel its four depth samples vote, CSS px (besides the depth's own texel). */
const VOTE_PX = 1.5;
/** The glow's strength at the stroke's edge. */
const GLOW = 0.35;
/** The world match: the haze's distance to 63 % and its most (the world's depthHaze), the horizon's colour on the
 * screen, how much of the haze a mark takes, the least strength it keeps, and the grade's touch. */
const MATCH = { halfAt: 7000, most: 0.96, horizon: [0.84, 0.88, 0.92] as const, haze: 0.85, floor: 0.6, grade: 0.35 };

/** The numbers the last pass reads each frame: the camera's inverse view and projection, its place, the metres a px
 * covers at one metre, the view's size (CSS px); `world` (0 pure, 1 matched to the world) and a hidden vital mark's
 * strength, `faint` on the ground and `faintGlyph` on the screen (the UI expert's 40 and 50 %). `update` sets them for `camera` (its own matrices, not TRAA's jittered ones) on a view `w` × `h` px. */
export function markUniforms() {
  const inverse = uniform(new THREE.Matrix4()), eye = uniform(new THREE.Vector3()), perPx = uniform(1), view = uniform(new THREE.Vector2(1, 1));
  const world = uniform(0), faint = uniform(0.4), faintGlyph = uniform(0.5), cssToBuffer = uniform(1), vp = new THREE.Matrix4();
  return {
    inverse, eye, perPx, view, world, faint, faintGlyph, cssToBuffer,
    update(camera: THREE.PerspectiveCamera, w: number, h: number, pixelRatio = 1): void {
      cssToBuffer.value = pixelRatio;
      camera.updateMatrixWorld();
      inverse.value.copy(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)).invert();
      eye.value.setFromMatrixPosition(camera.matrixWorld);
      perPx.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / (camera.zoom * Math.max(1, h));
      view.value.set(w, h);
    },
  };
}

/** The last pass's numbers (markUniforms). */
export type MarkUniforms = ReturnType<typeof markUniforms>;

/** `color` with the marks of `gpu` laid on, the scene's depth `depth` (its texture node, drawn at `depthScale` of the
 * view) read for the ground's points and the anchors; `paint` takes a mark's screen colour into `color`'s. */
export function marksOver(gpu: MarkGpu, u: MarkUniforms, color: V3, depth: THREE.TextureNode, depthScale: F, paint?: (rgb: V3) => V3): V3 {
  const shapes = texture(gpu.shapes), heads = texture(gpu.heads), list = texture(gpu.list), anchors = texture(gpu.anchors), heights = texture(gpu.heights);
  const box = vec3(gpu.box.x0, gpu.box.y0, gpu.box.size);
  const heightAt = (x: F, y: F) => heights.sample(vec2(x.sub(box.x).div(box.z), y.sub(box.y).div(box.z))).x;
  return Fn(() => {
    // (Painted into the world's light: laid in a display-like space, the light's square root and more, so a faint fill
    // over dark water stays faint as it did over the screen's colours, and taken back to light after.)
    const col = vec3(paint ? vec3(color).max(0).pow(vec3(1 / 2.2)) : color).toVar();
    // Four depth samples round the pixel (a texel of a depth drawn below the canvas's size, and VOTE_PX more): each one's
    // point seen tested for something in front of the ground (over the ground's height by more than GROUND_OVER and a
    // texel of the depth's error); the share of them hidden eased into how hidden the pixel's marks are, so at a wood's
    // ragged edge a stroke turns hidden as a whole, not pixel by pixel.
    const ndc = vec2(screenUV.x.mul(2).sub(1), float(1).sub(screenUV.y.mul(2)));
    const reach = vec2(0.5, 0.5).div(u.view.mul(depthScale)).div(u.cssToBuffer).add(vec2(VOTE_PX, VOTE_PX).div(u.view));
    const hiddenShare = float(0).toVar(), far = float(0).toVar(), near = float(1).toVar();
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      const uv = screenUV.add(reach.mul(vec2(sx, sy))), di = depth.sample(uv).x;
      const wi = u.inverse.mul(vec4(uv.x.mul(2).sub(1), float(1).sub(uv.y.mul(2)), di, 1)), pi = wi.xyz.div(wi.w);
      const overI = pi.y.sub(heightAt(pi.x, pi.z.negate())), texelI = length(pi.sub(u.eye)).mul(u.perPx).div(depthScale);
      hiddenShare.addAssign(select(di.lessThan(0.999999).and(overI.greaterThan(texelI.mul(2).add(GROUND_OVER))), float(0.25), float(0)));
      far.assign(select(di.lessThan(0.999999), max(far, di), far)); near.assign(min(near, di));
    }
    // The ground's marks, where any of the four sees the world.
    If(near.lessThan(0.999999), () => {
      // The ground under the pixel: its own ray, from its farthest sample (the ground's, where any is), carried to the
      // ground's height twice (the second step corrects the first's slope).
      const w4 = u.inverse.mul(vec4(ndc, far, 1)), seen = w4.xyz.div(w4.w);
      const ray = normalize(seen.sub(u.eye)), down = max(ray.y.negate(), 0.02);
      const p = seen.add(ray.mul(seen.y.sub(heightAt(seen.x, seen.z.negate())).div(down))).toVar();
      p.addAssign(ray.mul(p.y.sub(heightAt(p.x, p.z.negate())).div(down)));
      const fade = float(1).sub(smoothstep(0.3, 0.7, hiddenShare));
      // (The ground a CSS px to the right and a px down moves the point by: at a grazing view a stroke across the view is
      // squashed, so its width is measured across it on the screen, not by one size of a px.)
      const onPlane = (at: V2) => { const w = u.inverse.mul(vec4(at, 0.5, 1)), dir = w.xyz.div(w.w).sub(u.eye).normalize(); const r = u.eye.add(dir.mul(p.y.sub(u.eye.y).div(select(dir.y.abs().lessThan(1e-4), float(-1e-4), dir.y)))); return vec2(r.x, r.z.negate()); };
      const q0 = onPlane(ndc), jac = { x: onPlane(ndc.add(vec2(float(2).div(u.view.x), 0))).sub(q0), y: onPlane(ndc.sub(vec2(0, float(2).div(u.view.y)))).sub(q0) };
      const q = vec2(p.x, p.z.negate());
      const haze = float(MATCH.most).mul(float(1).sub(length(p.sub(u.eye)).div(MATCH.halfAt).pow(2).negate().exp())).mul(u.world);
      const tile = floor(q.sub(box.xy).div(box.z).mul(TILES));
      If(tile.x.greaterThanEqual(0).and(tile.y.greaterThanEqual(0)).and(tile.x.lessThan(TILES)).and(tile.y.lessThan(TILES)), () => {
        drawTile(heads.value, ivec2(int(tile.x), int(tile.y)), q, jac, col, fade, haze, u, { shapes, list, anchors, depth, paint });
      });
    });
    // The screen's, over them.
    const px = screenUV.mul(u.view), tile = floor(px.div(TILE_PX));
    drawTile(heads.value, ivec2(int(tile.x).add(TILES), int(tile.y)), px, { x: vec2(1, 0), y: vec2(0, 1) }, col, float(1), float(0), u, { shapes, list, anchors, depth, paint });
    return paint ? col.max(0).pow(vec3(2.2)) : col;
  })() as V3;
}

/** The textures a tile's shapes are read from. */
interface Sources { shapes: THREE.TextureNode; list: THREE.TextureNode; anchors: THREE.TextureNode; depth: THREE.TextureNode; paint?: ((rgb: V3) => V3) | undefined }

/** How point `q` moves for a CSS px right (`x`) and down (`y`): m on the ground, px on the screen. */
interface Jac { x: V2; y: V2 }

/** Lays the shapes of tile `at` (its head's texel) on `col`, at point `q` (m or px), `jac` its moves a px. */
function drawTile(heads: THREE.Texture, at: THREE.Node<'ivec2'>, q: V2, jac: Jac, col: THREE.Node<'vec3'>, fade: F, haze: F, u: MarkUniforms, s: Sources): void {
  const head = textureLoad(heads, at);
  const start = int(head.x), count = int(head.y);
  Loop({ start: int(0), end: count, type: 'int', condition: '<' }, ({ i }: { i: THREE.Node<'int'> }) => {
    const n = start.add(i), k = int(textureLoad(s.list.value, ivec2(n.mod(LIST_ROW), n.div(LIST_ROW))).x);
    drawShape(k, q, jac, col, fade, haze, u, s);
  });
}

/** Lays shape `k` on `col` at `q`. */
function drawShape(k: THREE.Node<'int'>, q: V2, jac: Jac, col: THREE.Node<'vec3'>, fade: F, haze: F, u: MarkUniforms, s: Sources): void {
  const x0 = k.mod(SHAPE_ROW).mul(TEXELS), y = k.div(SHAPE_ROW), at = (j: number) => textureLoad(s.shapes.value, ivec2(x0.add(j), y));
  const t0 = at(0), t1 = at(1), t2 = at(2), t3 = at(3), t4 = at(4);
  const [dist, along, normal] = shapeDistance(t0, t1, q);
  // (A px across the shape's line, and along it, in the shape's units.)
  const tangent = vec2(normal.y.negate(), normal.x), across = vec2(dot(normal, jac.x), dot(normal, jac.y)).length().max(1e-4), onward = vec2(dot(tangent, jac.x), dot(tangent, jac.y)).length().max(1e-4);
  const kind = t0.x, isFill = kind.greaterThan(1.5).and(kind.lessThan(4.5)), isVital = t0.y.greaterThan(1.5), dpx = dist.div(across), half = max(t2.x, t2.y.div(across));
  // (Held to a point: hidden where the scene's depth there is nearer than the point.)
  const anchor = int(t2.z), shown = fade.toVar();
  If(anchor.greaterThanEqual(0).and(anchor.lessThan(ANCHORS)), () => {
    const a = textureLoad(s.anchors.value, ivec2(anchor, int(0)));
    If(s.depth.sample(a.xy).x.lessThan(a.z.sub(0.00002)), () => { shown.assign(0); });
  });
  // Hidden: a vital mark faint (the ground's `faint`, the screen's `faintGlyph`) and its solid strokes dashed (the
  // convention for hidden); the rest not drawn.
  const isHidden = shown.lessThan(0.5), hidden = select(isVital, select(t0.y.mod(2).greaterThan(0.5), u.faintGlyph, u.faint), float(0)), seen = mix(hidden, float(1), shown);
  const dashOn = select(isHidden.and(t4.x.lessThanEqual(0)), float(4), t4.x), dashOff = select(isHidden.and(t4.x.lessThanEqual(0)), float(4), t4.y);
  // Dashed: each dash a capsule with round ends (the SVG's round caps: a short dash a round dot), its distance from the
  // pixel in px along the line and across it, so a dot stays round at a grazing view.
  const phase = along.div(onward).mod(dashOn.add(dashOff)), gap = abs(phase.sub(dashOn.mul(0.5))).sub(dashOn.mul(0.5)).max(0);
  const reach = select(dashOn.greaterThan(0), vec2(gap, abs(dpx)).length(), abs(dpx)), dash = select(dashOn.greaterThan(0), clamp(half.sub(reach).add(1), 0, 1), float(1));
  const cover = select(isFill, clamp(float(0.5).sub(dpx), 0, 1), clamp(half.sub(reach).add(0.5), 0, 1));
  const casing = select(isFill, float(0), clamp(half.add(t4.z).sub(reach).add(0.5), 0, 1).mul(t4.w).mul(min(1, t3.w.mul(1.5))));
  // The glow (the style's, where it has one): a falloff on the distance already worked out, the stroke's width again at
  // GLOW of its strength, in place of the SVG's blur, so it is drawn at every rung.
  const glow = select(isFill, float(0), abs(dpx).sub(half).max(0).div(half.max(1)).negate().exp().mul(t2.w).mul(GLOW).mul(dash));
  // The world's match: the haze toward the horizon's colour, the grade's richer, steeper colour, a least strength.
  const pure = t3.xyz, graded = mix(vec3(dot(pure, vec3(0.299, 0.587, 0.114))), pure, 1.08).sub(0.5).mul(1.12).add(0.5).clamp(0, 1);
  const matched = mix(mix(pure, graded, u.world.mul(MATCH.grade)), vec3(...MATCH.horizon), haze.mul(MATCH.haze)), rgb = s.paint ? s.paint(matched) : matched;
  const strength = t3.w.mul(seen).mul(max(float(1).sub(haze.mul(0.6)), MATCH.floor));
  col.assign(mix(col, rgb, glow.mul(strength)));
  col.assign(mix(col, vec3(0), casing.mul(seen)));
  col.assign(mix(col, rgb, cover.mul(strength)));
}

/** Shape (t0, t1)'s distance from `q` (inside a filled one, less than 0), how far along its line `q` is, and the way
 * across its line there: each
 * kind's worked out and the shape's chosen (a branch on the kind drew only the first kind right). */
function shapeDistance(t0: THREE.Node<'vec4'>, t1: THREE.Node<'vec4'>, q: V2): [F, F, V2] {
  const kind = t0.x, isScreen = t0.y.mod(2).greaterThan(0.5), a = vec2(t0.z, t0.w), b = vec2(t1.x, t1.y), c = vec2(t1.z, t1.w), TAU = Math.PI * 2;
  // A segment from a to b.
  const pa = q.sub(a), ba = b.sub(a), h = clamp(dot(pa, ba).div(dot(ba, ba).max(1e-9)), 0, 1);
  const segment = length(pa.sub(ba.mul(h))), segmentAlong = h.mul(length(ba));
  // An arc: centre a, radius b.x, from b.y to c.x turns (the ground's from north clockwise, the screen's from +x).
  const r = b.x, from = b.y, span = c.x.sub(b.y);
  const turn = fract(select(isScreen, atan(pa.y, pa.x), atan(pa.x, pa.y)).div(TAU).sub(from));
  const way = (t: F) => select(isScreen, vec2(t.mul(TAU).cos(), t.mul(TAU).sin()), vec2(t.mul(TAU).sin(), t.mul(TAU).cos()));
  const ends = min(length(q.sub(a.add(way(from).mul(r)))), length(q.sub(a.add(way(c.x).mul(r)))));
  const arc = select(turn.lessThanEqual(span), abs(length(pa).sub(r)), ends), arcAlong = turn.mul(TAU).mul(r);
  // A disc: centre a, radius b.x. A rectangle: centre a, half size b, corners rounded c.x.
  const disc = length(pa).sub(r), e = abs(pa).sub(b).add(c.x), rect = length(max(e, 0)).add(min(max(e.x, e.y), 0)).sub(c.x);
  const dist = select(kind.lessThan(0.5), segment, select(kind.lessThan(1.5), arc, select(kind.lessThan(2.5), disc, select(kind.lessThan(3.5), triangleDistance(q, a, b, c), rect))));
  // (The way across the line: from the segment's nearest point, else from the centre; the screen's shapes need none.)
  const off = pa.sub(ba.mul(h)), radial = pa.div(length(pa).max(1e-6));
  const normal = select(kind.lessThan(0.5), off.div(length(off).max(1e-6)), select(kind.lessThan(2.5), radial, vec2(1, 0)));
  return [dist, select(kind.lessThan(0.5), segmentAlong, arcAlong), normal];
}

/** The signed distance from `p` to the triangle (a, b, c): less than 0 inside (Inigo Quilez's). */
function triangleDistance(p: V2, a: V2, b: V2, c: V2): F {
  const e0 = b.sub(a), e1 = c.sub(b), e2 = a.sub(c), v0 = p.sub(a), v1 = p.sub(b), v2 = p.sub(c);
  const near = (e: V2, w: V2) => w.sub(e.mul(clamp(dot(w, e).div(dot(e, e).max(1e-9)), 0, 1)));
  const pq0 = near(e0, v0), pq1 = near(e1, v1), pq2 = near(e2, v2), s = sign(e0.x.mul(e2.y).sub(e0.y.mul(e2.x)));
  const d0 = vec2(dot(pq0, pq0), s.mul(v0.x.mul(e0.y).sub(v0.y.mul(e0.x))));
  const d1 = vec2(dot(pq1, pq1), s.mul(v1.x.mul(e1.y).sub(v1.y.mul(e1.x))));
  const d2 = vec2(dot(pq2, pq2), s.mul(v2.x.mul(e2.y).sub(v2.y.mul(e2.x))));
  const d = min(min(d0, d1), d2);
  return sqrt(d.x).negate().mul(sign(d.y));
}
