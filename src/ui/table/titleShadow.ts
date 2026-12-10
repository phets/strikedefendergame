/**
 * The game's title cast by the lamp onto the endless table (a video game's first screen, the owner's pick of
 * 2026-12-08): "POINT ALPHA" large over a small, spaced "1985", in the kit's faces, a soft, light shadow in the empty
 * wood above the dossiers. Nothing is printed: a brass cut-out of the title hangs under the lamp, out of the frame,
 * and the lamp's light is cut by it.
 *
 * How: the lamp's light (its `colorNode`) is multiplied by the cut-out read where each lit point's ray to the lamp
 * meets the cut-out's plane (a light cookie in world space: the wood, a dossier or the sand map all take it). The
 * cut-out is one picture with three blurs of the title in its red, green and blue (the focused shadow, a half-way one,
 * the out-of-focus one), one texture read a lit pixel. The cut-out moves (titleFocus.ts), keeping its size: toward the
 * lamp its shadow grows and slides from red to blue, the blur growing with it; behind the lamp it casts nothing.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { Fn, cross, dot, float, mix, positionWorld, texture, uniform, vec2, vec3 } from 'three/tsl';
import { TYPEFACE } from './tableArt';
import { TABLE } from './tableScene';
import { drawFezLogo, type Letters } from './fezLogo';

/** Where the cut-out hangs, by its shadow on the table (m): the half width of its far edge's shadow, the far and the
 * near edges' z, and the cut-out's height over the floor. */
const PLACE = { hwM: 1.05, zFarM: -0.88, zNearM: -0.27, yM: 2.3 } as const;
/** The point of the cut-out on the lamp's line as it moves (shares of its width and depth): in "POINT", so the giant
 * shadow of its arrival puts a letter, not the gap between the lines, over the row. */
const ANCHOR = { u: 0.33, v: 0.36 } as const;
/** The shadow: its darkness at its heart (a light one), and the picture's width, px. */
const SHADE = { dark: 0.5, px: 2400 } as const;
/** The three blurs, px of the picture: in focus (soft-edged even so), half-way, out of focus. */
const BLUR_PX = [9, 12, 16] as const;
/** The splash logo's blurs (fezLogo.ts), px of the picture: crisper than the title's, so the tassel's fringe keeps its
 * points; and how dark its shadow is. Read in red only: the logo is cast at the cut-out's rest, in focus. */
const LOGO_SHADE = { blurPx: [2, 3, 4], dark: 0.66, grow: 1.7 } as const;
/** The title's lines: the name filling the width at the top, the year small under it with a rule each side; their
 * middles (shares of the height), widths (shares of the width) and letter spacing (shares of the size). */
const LINES = { name: { text: 'POINT ALPHA', y: 0.36, w: 0.92, track: 0.05 }, year: { text: '1985', y: 0.8, w: 0.22, track: 0.3 }, rule: { w: 0.24, gap: 0.04, px: 8 } } as const;

/** The face for character `ch`: the stencil's letters, the mono's figures (the stencil has none; the dossiers'
 * numbers are in the mono). */
const fontOf = (ch: string, sizePx: number) => (/[0-9]/.test(ch) ? `bold ${sizePx}px "${TYPEFACE.num}"` : `${sizePx}px "${TYPEFACE.name}"`);

/** The width of `s` at `sizePx` with letter spacing `track`, px. */
function widthOf(g: CanvasRenderingContext2D, s: string, sizePx: number, track: number): number {
  let w = 0;
  for (const ch of s) { g.font = fontOf(ch, sizePx); w += g.measureText(ch).width; }
  return w + track * sizePx * (s.length - 1);
}

/** Text `s` filling `widthPx`, its middle at (x, y), with letter spacing `track`. */
function fill(g: CanvasRenderingContext2D, s: string, x: number, y: number, widthPx: number, track: number): void {
  const size = (widthPx / widthOf(g, s, 100, track)) * 100;
  let at = x - widthPx / 2;
  g.textBaseline = 'middle'; g.textAlign = 'left';
  for (const ch of s) { g.font = fontOf(ch, size); g.fillText(ch, at, y); at += g.measureText(ch).width + track * size; }
}

/** The title's printing, for the logo's lettering (fezLogo.ts). */
const LETTERS: Letters = { fill, fontOf, sizeOf: (g, s, widthPx, track) => (widthPx / widthOf(g, s, 100, track)) * 100 };

/** The title drawn white on black into `g` (`w` x `h`). */
function drawTitle(g: CanvasRenderingContext2D, w: number, h: number): void {
  const { name, year, rule } = LINES;
  g.fillStyle = '#fff';
  fill(g, name.text, w / 2, h * name.y, w * name.w, name.track);
  fill(g, year.text, w / 2, h * year.y, w * year.w, year.track);
  const ruleX = w * (year.w / 2 + rule.gap);
  g.fillRect(w / 2 - ruleX - w * rule.w, h * year.y - rule.px / 2, w * rule.w, rule.px);
  g.fillRect(w / 2 + ruleX, h * year.y - rule.px / 2, w * rule.w, rule.px);
}

/** The cut-out's picture, `w` x `h`: `draw`'s drawing (the title's) blurred `blurs[k]` in channel k (red, green, blue),
 * black round it. */
function titlePicture(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void = drawTitle, blurs: readonly number[] = BLUR_PX): HTMLCanvasElement {
  const sharp = document.createElement('canvas'); sharp.width = w; sharp.height = h;
  const s = sharp.getContext('2d')!;
  s.fillStyle = '#000'; s.fillRect(0, 0, w, h);
  draw(s, w, h);
  const out = document.createElement('canvas'); out.width = w; out.height = h;
  const g = out.getContext('2d')!;
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  blurs.forEach((px, k) => {
    // (Each blur on its own layer, kept to its channel, then added: the picture's edges stay black.)
    const layer = document.createElement('canvas'); layer.width = w; layer.height = h;
    const q = layer.getContext('2d')!;
    q.fillStyle = '#000'; q.fillRect(0, 0, w, h); q.filter = `blur(${px}px)`; q.drawImage(sharp, 0, 0); q.filter = 'none';
    q.globalCompositeOperation = 'multiply'; q.fillStyle = ['#f00', '#0f0', '#00f'][k]!; q.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'lighter'; g.drawImage(layer, 0, 0);
  });
  return out;
}

/** The cut-out's plane for a lamp at `lampAt`: its corner at the far left (O), across (U) and toward the viewer (V),
 * hung level at PLACE.yM so its shadow falls on PLACE's footprint. */
function cutOutOf(lampAt: THREE.Vector3): { O: THREE.Vector3; U: THREE.Vector3; V: THREE.Vector3 } {
  const s = (lampAt.y - PLACE.yM) / (lampAt.y - TABLE.top);
  const back = (x: number, z: number) => lampAt.clone().add(new THREE.Vector3(x, TABLE.top, z).sub(lampAt).multiplyScalar(s));
  const O = back(-PLACE.hwM, PLACE.zFarM);
  return { O, U: back(PLACE.hwM, PLACE.zFarM).sub(O), V: back(-PLACE.hwM, PLACE.zNearM).sub(O) };
}

/** The title's shadow in a lamp's light, set each frame: the cut-out's place `f` (titleFocus.ts: 1 at rest, 0 at the
 * lamp), how sharp the shadow is and how dark (a share of its rest darkness); and the splash's logo, `logo` its
 * strength (0 none, 1 in full: splash.ts). */
export interface TitleShadow { set(f: number, sharpness: number, dark: number): void; logo(shown: number): void }

/** Puts the title's shadow into `lamp`'s light (the lamp at its rest at `lamp.position`). */
export function castTitle(lamp: THREE.SpotLight): TitleShadow {
  const rest = cutOutOf(lamp.position), restLamp = lamp.position.clone(), { U: u, V: v } = rest;
  // (The cut-out's anchor from the lamp at rest, and its corner from its anchor: it keeps its size as it moves.)
  const corner = u.clone().multiplyScalar(-ANCHOR.u).addScaledVector(v, -ANCHOR.v), anchorOff = rest.O.clone().sub(corner).sub(restLamp);
  const w = SHADE.px, h = Math.round((w * v.length()) / u.length());
  const map = new THREE.CanvasTexture(titlePicture(w, h));
  map.colorSpace = THREE.NoColorSpace;
  // (The splash's logo: a second picture on the same cut-out, cast from its rest.)
  const logoMap = new THREE.CanvasTexture(titlePicture(w, h, (g, pw, ph) => drawFezLogo(g, pw, ph, LETTERS), LOGO_SHADE.blurPx));
  logoMap.colorSpace = THREE.NoColorSpace;
  const logoShown = uniform(0), restO = uniform(rest.O.clone());
  const sharp = uniform(0), shown = uniform(0), O = uniform(rest.O.clone()), U = uniform(u), V = uniform(v), at = uniform(restLamp);
  // (three's spot light multiplies its colour by a colorNode called with the light's own projection; read here by the
  // world place instead. Not in the typings.)
  (lamp as unknown as { colorNode: unknown }).colorNode = Fn(() => {
    const d = positionWorld.sub(at), N = cross(U, V), t = dot(O.sub(at), N).div(dot(d, N));
    const r = at.add(d.mul(t)).sub(O), uv = vec2(dot(r, U).div(dot(U, U)), dot(r, V).div(dot(V, V)));
    const c = texture(map, vec2(uv.x, uv.y.oneMinus()));
    const ink = mix(mix(c.b, c.g, sharp.mul(2).min(1)), c.r, sharp.mul(2).sub(1).max(0));
    const inside = t.greaterThan(0).and(t.lessThan(1)).and(uv.x.greaterThan(0)).and(uv.x.lessThan(1)).and(uv.y.greaterThan(0)).and(uv.y.lessThan(1));
    // (The logo read where the ray meets the cut-out at its rest.)
    const tR = dot(restO.sub(at), N).div(dot(d, N)), rR = at.add(d.mul(tR)).sub(restO), uvR = vec2(dot(rR, U).div(dot(U, U)), dot(rR, V).div(dot(V, V)));
    // (The logo's picture `grow` times the cut-out's size about its middle: the hat-on-the-word stack is tall, and
    // would be small held to the cut-out's height.)
    const uvL = uvR.sub(0.5).div(LOGO_SHADE.grow).add(0.5);
    const insideR = tR.greaterThan(0).and(tR.lessThan(1)).and(uvL.x.greaterThan(0)).and(uvL.x.lessThan(1)).and(uvL.y.greaterThan(0)).and(uvL.y.lessThan(1));
    const logo = insideR.select(texture(logoMap, vec2(uvL.x, uvL.y.oneMinus())).r.mul(LOGO_SHADE.dark).mul(logoShown), float(0));
    return vec3(float(1).sub(inside.select(ink.mul(SHADE.dark).mul(shown), float(0)).add(logo).min(0.9)));
  });
  return {
    logo(v) { logoShown.value = v; },
    set(f, s, k) {
      sharp.value = s; shown.value = f > 0 ? k : 0;
      if (f <= 0) return;
      // (Its anchor on the line from the lamp's rest through its rest, f of the way, its size kept: its shadow 1/f its
      // rest size. Cast from the lamp's rest, not its sway: the title never swings (the owner, 2026-12-09).)
      O.value.copy(restLamp).addScaledVector(anchorOff, f).add(corner);
    },
  };
}
