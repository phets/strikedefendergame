/**
 * The intro's two animations (in the strike video game; round 2's ident-80s and title-1, the owner's picks of
 * 2026-12-20), built into their layers at the page's start, each motion a Web Animation on transform or opacity:
 *
 * - **The ident**, FEZ GAMES in chrome: speed stripes streak in, the name slams on with a flash, the red fez beside it,
 *   a glint swept across and a lens star on its last letter, then the whole fades to black.
 * - **The title**, POINT ALPHA in fire: the stripes streak in, the name slams on with a flash, 1985 burns in, the
 *   smoky dusk sky over the Gap comes up behind with the A-10 climbing away, then the
 *   speed-stripe bar, shown only once that last frame is held, as the loading starts (the owner, 2026-12-20: a bar
 *   seen while the title still moved read as the load starting before the animation's end): the loading screen
 *   (src/ui/intro/introScreen.ts).
 *
 * The times are each scene's own, s; the title's animations start after the ident's (`atS`).
 *
 * @module
 */
import { a10Of, glyphsOf, kitDefs, logoOf, PALETTE, speedBarOf, streaksOf, svgOf, trailOf } from './eightiesKit';
import { IDENT_S, TITLE_S } from './introTimeline';

/** A keyframe's properties, its `at` on its scene's clock (s), and its easing to the next. */
type Key = Record<string, string | number> & { at?: number; easing?: string };

/** Makes the scenes' animations: each one's keyframes placed on its scene's clock (`sceneS` long, from `atS`). */
type Play = (target: Element, keys: readonly Key[], options?: { sceneS?: number; atS?: number; easing?: string }) => Animation;

/** `play` for the page: every animation kept in `all`, each filled before and after, each keyframe's easing given
 * (an easing for the whole effect would move every keyframe's time). */
export function playerInto(all: Animation[]): Play {
  return (target, keys, options = {}) => {
    const { sceneS = TITLE_S, atS = 0, easing } = options;
    const frames = keys.map(({ at, ...k }) => ({ ...(easing ? { easing } : {}), ...k, ...(at === undefined ? {} : { offset: at / sceneS }) }));
    const a = target.animate(frames, { duration: sceneS * 1000, delay: atS * 1000, fill: 'both' });
    all.push(a);
    return a;
  };
}

/** A scene's layer in `root`: a box over the whole page holding its 1600×900 stage (fitted, centred) and its flash. */
function layerOf(root: HTMLElement, className: string) {
  const layer = root.appendChild(Object.assign(document.createElement('div'), { className: `intro-layer ${className}` }));
  const stage = svgOf('svg', { class: 'intro-stage', viewBox: '0 0 1600 900', preserveAspectRatio: 'xMidYMid meet' }, layer);
  kitDefs(stage);
  return { layer, stage };
}

/** The flash behind a slam, in `layer`. */
const flashIn = (layer: HTMLElement) => layer.appendChild(Object.assign(document.createElement('div'), { className: 'intro-flash' }));

/** The ident in `root`, its motions made by `play` on its own clock from 0. */
export function buildIdent(root: HTMLElement, play: Play): void {
  const { layer, stage } = layerOf(root, 'intro-ident'), o = { sceneS: IDENT_S };
  const flash = flashIn(layer);
  // (The fez in chrome's company: red felt, its tassel black over orange.)
  const h = 96, widthPx = (logoWidth('FEZ GAMES') * h) / 40, x0 = 800 - (widthPx + 230) / 2 + 230, y0 = 410;
  const fez = svgOf('g', { transform: `translate(${x0 - 250} ${y0 - 168}) scale(1.45) skewX(-10)` }, stage);
  fez.innerHTML = `<defs><linearGradient id="fezRed" x1="0" x2="1"><stop offset="0" stop-color="#ff6a3a"/><stop offset=".35" stop-color="#e0281c"/><stop offset="1" stop-color="#6e0c08"/></linearGradient></defs>
    <path d="M44 172 L58 82 Q100 74 142 82 L156 172 Q100 186 44 172 Z" fill="url(#fezRed)" stroke="#120208" stroke-width="5"/>
    <path d="M60 92 L52 160" stroke="#ffd0a0" stroke-width="4" opacity=".55" stroke-linecap="round"/>
    <path d="M50 160 Q100 172 150 160" fill="none" stroke="#120208" stroke-width="3" opacity=".6"/>
    <ellipse cx="100" cy="82" rx="42" ry="9" fill="#5a0c08" stroke="#120208" stroke-width="4"/>
    <path d="M100 80 Q134 76 150 90" fill="none" stroke="#120208" stroke-width="5" stroke-linecap="round"/><circle cx="100" cy="80" r="5" fill="#120208"/>
    <path d="M144 88 L156 88 L164 142 L136 142 Z" fill="#120208"/><path d="M152 90 L156 90 L163 140 L157 140 Z" fill="#ffb04a" opacity=".8"/>`;
  const streaks = svgOf('g', {}, stage);
  stage.insertBefore(streaks, fez);
  const lines = streaksOf(streaks, { x1: x0 - 210, y: y0 + 48, h: 48, n: 5, len: 900 });
  const slam = svgOf('g', {}, stage), logo = logoOf(slam, 'FEZ GAMES', { x: x0, y: y0, h, fill: 'chrome' });
  slam.style.transformOrigin = `${x0 + widthPx / 2}px ${y0 + 48}px`;
  const streak = 'cubic-bezier(.15,.8,.3,1)';
  lines.forEach((l, k) => play(l, [{ transform: 'translateX(-1400px)', opacity: 0 }, { transform: 'translateX(-1400px)', opacity: 0, at: 0.2 + k * 0.04 }, { transform: 'translateX(0)', opacity: 1, at: 0.65 + k * 0.04 }, { transform: 'translateX(0)', opacity: 1 }], { ...o, easing: streak }));
  play(slam, [{ transform: 'scale(2.3)', opacity: 0 }, { transform: 'scale(2.3)', opacity: 0, at: 0.75 }, { transform: 'scale(.97)', opacity: 1, at: 0.93 }, { transform: 'scale(1)', opacity: 1, at: 1.08 }, { transform: 'scale(1)', opacity: 1 }], { ...o, easing: 'ease-in' });
  play(fez, [{ opacity: 0 }, { opacity: 0, at: 0.95 }, { opacity: 1, at: 1.2 }, { opacity: 1 }], o);
  play(flash, [{ opacity: 0 }, { opacity: 0, at: 0.9 }, { opacity: 0.8, at: 0.95 }, { opacity: 0, at: 1.4 }, { opacity: 0 }], o);
  const swept = `translateX(${logo.glyphW + 120}px) skewX(-25deg)`;
  play(logo.glint, [{ opacity: 1, transform: 'translateX(0) skewX(-25deg)' }, { opacity: 1, transform: 'translateX(0) skewX(-25deg)', at: 1.4 }, { opacity: 1, transform: swept, at: 2.1 }, { opacity: 0, transform: swept }], o);
  // (The lens star on the S's corner as the glint leaves it.)
  const star = svgOf('g', {}, svgOf('g', { transform: `translate(${x0 + widthPx + 4} ${y0 + 2}) scale(1.6)` }, stage));
  star.innerHTML = `<defs><radialGradient id="starGlow"><stop offset="0" stop-color="#fff"/><stop offset=".25" stop-color="#ffe6b0" stop-opacity=".8"/><stop offset="1" stop-color="#ff9a3a" stop-opacity="0"/></radialGradient></defs>
    <circle r="14" fill="url(#starGlow)"/><path d="M0 -50 L2.2 -2.2 L50 0 L2.2 2.2 L0 50 L-2.2 2.2 L-50 0 L-2.2 -2.2 Z" fill="#fff8e8" opacity=".9"/><path d="M0 -26 L1.2 -1.2 L26 0 L1.2 1.2 L0 26 L-1.2 1.2 L-26 0 L-1.2 -1.2 Z" fill="#fff" transform="rotate(45)" opacity=".6"/>`;
  star.style.transformOrigin = '0 0';
  play(star, [{ opacity: 0, transform: 'scale(.2) rotate(0deg)' }, { opacity: 0, transform: 'scale(.2) rotate(0deg)', at: 1.95 }, { opacity: 1, transform: 'scale(1.1) rotate(45deg)', at: 2.2 }, { opacity: 0, transform: 'scale(.4) rotate(90deg)', at: 2.7 }, { opacity: 0, transform: 'scale(.4) rotate(90deg)' }], o);
  play(layer, [{ opacity: 1 }, { opacity: 1, at: 3.3 }, { opacity: 0 }], o);
}

/** `text`'s width in glyph units. */
const logoWidth = (text: string) => glyphsOf(text).w;

/** The title in `root`, its motions made by `play` on its own clock from `IDENT_S`: its loading bar. */
export function buildTitle(root: HTMLElement, play: Play) {
  const { layer, stage } = layerOf(root, 'intro-title'), o = { sceneS: TITLE_S, atS: IDENT_S };
  const sky = layer.insertBefore(Object.assign(document.createElement('div'), { className: 'intro-sky' }), stage);
  const flash = flashIn(layer);
  layer.appendChild(Object.assign(document.createElement('div'), { className: 'intro-frame' }));
  // (The A-10 high in the smoke, nose up and away to the right, coming up as the sky does.)
  const jet = jetLayerIn(layer, stage);
  // (The logo, POINT ALPHA in the palette's oranges, clean letters; its speed stripes trailing off the back of the P
  // alone, in the P's own colours (the owner's pick of round 3, r3-a, with the 1982 Firefox title's trail); 1985.)
  const h = 124, widthPx = (logoWidth('POINT ALPHA') * h) / 40, x0 = 800 - widthPx / 2 - 20, y0 = 455;
  const slam = svgOf('g', {}, stage), logo = logoOf(slam, 'POINT ALPHA', { x: x0, y: y0, h, fill: 'palette', outline: PALETTE.navy, stripes: false });
  slam.style.transformOrigin = `800px ${y0 + 60}px`;
  const lines = trailOf(stage, logo.transform);
  const year = svgOf('g', { filter: 'url(#glow)' }, stage);
  logoOf(year, '1985', { x: x0 + widthPx - 190, y: y0 + h + 22, h: 58, fill: 'palette', outline: PALETTE.navy, stripes: false, strokeW: 7 });
  // (No tagline (the owner, 2026-12-20: "remove the slogan"); the bar under the year, straight on the hills.)
  const bar = speedBarOf(stage, { x: 800 - 330, y: 735, w: 560 });
  bar.show(0);
  bar.g.style.opacity = '0';
  // (The navy ground; the stripes streak in from the left; the logo slams on with a flash at their head; 1985 burns in.)
  lines.forEach((l, k) => play(l, [{ transform: 'translateX(-460px)', opacity: 0 }, { transform: 'translateX(-460px)', opacity: 0, at: 0.3 + k * 0.05 }, { transform: 'translateX(0)', opacity: 1, at: 0.85 + k * 0.05 }, { transform: 'translateX(0)', opacity: 1 }], { ...o, easing: 'cubic-bezier(.15,.8,.3,1)' }));
  play(slam, [{ transform: 'scale(2.4)', opacity: 0 }, { transform: 'scale(2.4)', opacity: 0, at: 1.05 }, { opacity: 1, at: 1.12 }, { transform: 'scale(.97)', at: 1.24 }, { transform: 'scale(1.01)', at: 1.36 }, { transform: 'scale(1)', opacity: 1, at: 1.5 }, { transform: 'scale(1)', opacity: 1 }], { ...o, easing: 'ease-in' });
  play(flash, [{ opacity: 0 }, { opacity: 0, at: 1.22 }, { opacity: 0.9, at: 1.26 }, { opacity: 0, at: 1.8 }, { opacity: 0 }], o);
  const swept = `translateX(${logo.glyphW + 120}px) skewX(-25deg)`;
  play(logo.glint, [{ opacity: 1, transform: 'translateX(0) skewX(-25deg)' }, { opacity: 1, transform: 'translateX(0) skewX(-25deg)', at: 1.7 }, { opacity: 1, transform: swept, at: 2.5 }, { opacity: 0, transform: swept }], o);
  play(year, [{ opacity: 0 }, { opacity: 0, at: 2.3 }, { opacity: 0.6, at: 2.42 }, { opacity: 0.15, at: 2.5 }, { opacity: 0.9, at: 2.62 }, { opacity: 0.5, at: 2.7 }, { opacity: 1, at: 2.95 }, { opacity: 1 }], o);
  // (The smoky sky comes up behind, slowly pushing in; the jet with it, climbing away.)
  play(sky, [{ opacity: 0, transform: 'scale(1.12)' }, { opacity: 0, transform: 'scale(1.12)', at: 2.9 }, { opacity: 1, transform: 'scale(1.06)', at: 5.4 }, { opacity: 1, transform: 'scale(1)' }], { ...o, easing: 'ease-out' });
  play(jet, flightKeys(3.6, 6.8), o);
  return { bar, stage };
}

/** The A-10's flight (the owner, 2026-12-20: "should move as if it was flying, along its path, not sideways"): nose
 * first in a straight line ("make it go straight"): one heading (the silhouette's rotation, deg) from start to end, the
 * path along the nose, `lengthU` stage units long, ending at `end`, where it stops: the held frame is still (the owner,
 * 2026-12-20). */
const FLIGHT = { end: { x: 1160, y: 230 }, fromDeg: 152, toDeg: 152, lengthU: 620, scaleFrom: 0.62, samples: 12 } as const;

/** The way the nose points at heading `deg` (the silhouette's nose is its local -x), in stage units. */
const noseOf = (deg: number) => ({ x: -Math.cos((deg * Math.PI) / 180), y: -Math.sin((deg * Math.PI) / 180) });

/** The jet's transform at stage point (x, y), heading `deg`, size `scale` (its layer is the fitted 1600×900 box:
 * 1 % across is 16 units, 1 % down 9). */
const jetAt = (x: number, y: number, deg: number, scale: number) => `translate(${(x / 16).toFixed(3)}%, ${(y / 9).toFixed(3)}%) rotate(${deg.toFixed(2)}deg) scale(${(13 * scale).toFixed(3)})`;

/** The jet's point at share `u` of its flight (0 to 1): walked back from its end along the turning heading. */
function flightPointAt(u: number): { x: number; y: number; deg: number } {
  const { end, fromDeg, toDeg, lengthU } = FLIGHT, steps = 40, degAt = (v: number) => fromDeg + (toDeg - fromDeg) * v;
  let x = end.x, y = end.y;
  for (let k = 0; k < steps; k++) {
    const v = 1 - ((k + 0.5) / steps) * (1 - u), d = noseOf(degAt(v)), step = (lengthU * (1 - u)) / steps;
    x -= d.x * step; y -= d.y * step;
  }
  return { x, y, deg: degAt(u) };
}

/** The jet's flight in, from `fromS` to `toS` on the title's clock: faded up as it comes, easing off its speed as it
 * reaches its place (the camera matching it), its every keyframe nose along the path. */
function flightKeys(fromS: number, toS: number): Key[] {
  const n = FLIGHT.samples, keys: Key[] = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n, u = 1 - (1 - t) * (1 - t), p = flightPointAt(u), scale = FLIGHT.scaleFrom + (1 - FLIGHT.scaleFrom) * u;
    keys.push({ transform: jetAt(p.x, p.y, p.deg, scale), opacity: Math.min(1, t * 2.5), at: fromS + (toS - fromS) * t });
  }
  return [{ ...keys[0]!, at: 0 }, ...keys, { transform: keys.at(-1)!.transform as string, opacity: 1 }];
}

/** The jet's own layer over the title's sky, under its stage (an HTML box the size of the fitted stage, its motion a
 * composited transform): the A-10 drawn at its origin. */
function jetLayerIn(layer: HTMLElement, stage: SVGSVGElement): HTMLElement {
  const box = layer.insertBefore(document.createElement('div'), stage);
  box.style.cssText = 'position:absolute;left:50%;top:50%;width:min(100vw,177.78vh);aspect-ratio:16/9;margin:0;translate:-50% -50%;pointer-events:none';
  const plane = box.appendChild(document.createElement('div'));
  plane.style.cssText = 'position:absolute;inset:0;transform-origin:0 0;opacity:0;will-change:transform,opacity';
  const svg = svgOf('svg', { viewBox: '0 0 1600 900', style: 'position:absolute;inset:0;width:100%;height:100%;overflow:visible' }, plane);
  a10Of(svg, { fill: PALETTE.navy });
  return plane;
}
