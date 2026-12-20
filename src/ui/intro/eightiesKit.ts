/**
 * The 80s action-poster kit of the intro (in the strike video game; round 2's eighties.js, the owner's pick of
 * 2026-12-20): the italic chrome-or-fire logo built from square monoline glyphs, its speed stripes, the speed-stripe
 * loading bar with its % in the same glyphs, the A-10's silhouette, the film grain. Everything is SVG made at the
 * page's start; every motion is the Web Animations API on transform and opacity (src/ui/intro/introScenes.ts).
 *
 * @module
 */

const NS = 'http://www.w3.org/2000/svg';

/** The glyphs on a 24×40 cell (stroked, square ends): each one's path and its advance. No corner sharper than the
 * miter limit allows (2.6): a sharper one was beveled differently by the outline and the fill, a sliver of fill poking
 * out past the outline and a black tick under it (the N's top and foot, the owner's shot of 2026-12-20); the N, the M
 * and the Z have short flats at their diagonals' ends instead. */
const GLYPH: Readonly<Record<string, readonly [string, number]>> = {
  P: ['M2 38 V2 H24 V20 H2', 30], O: ['M2 2 H24 V38 H2 Z', 30], I: ['M4 2 V38', 12], N: ['M2 38 V2 H8 L18 38 H24 V2', 30],
  T: ['M0 2 H26 M13 2 V38', 30], A: ['M2 38 V11 L11 2 H24 V38 M2 22 H24', 30], L: ['M2 2 V38 H24', 30], H: ['M2 2 V38 M24 2 V38 M2 20 H24', 30],
  F: ['M2 38 V2 H24 M2 20 H19', 30], E: ['M24 2 H2 V38 H24 M2 20 H19', 30], Z: ['M2 2 H24 V8 L2 32 V38 H24', 30], G: ['M24 2 H2 V38 H24 V20 H14', 30],
  M: ['M2 38 V2 H6 L13 16 L20 2 H24 V38', 30], S: ['M24 2 H2 V20 H24 V38 H2', 30], ' ': ['', 16],
  0: ['M2 2 H24 V38 H2 Z', 30], 1: ['M6 8 L14 2 V38', 22], 2: ['M2 2 H24 V20 H2 V38 H24', 30], 3: ['M2 2 H24 V38 H2 M8 20 H24', 30],
  4: ['M2 2 V22 H24 M24 2 V38', 30], 5: ['M24 2 H2 V20 H24 V38 H2', 30], 6: ['M24 2 H2 V38 H24 V20 H2', 30], 7: ['M2 2 H24 V38', 30],
  8: ['M2 2 H24 V38 H2 Z M2 20 H24', 30], 9: ['M24 20 H2 V2 H24 V38 H2', 30], '%': ['M5 38 L21 2 M2 3 H9 V10 H2 Z M17 30 H24 V37 H17 Z', 30],
};

/** An SVG element `tag` with `attributes`, put in `parent` when given. */
export function svgOf<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Readonly<Record<string, string | number>> = {}, parent?: Element): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, String(v));
  parent?.appendChild(e);
  return e;
}

/** `text`'s path data on the glyphs' cells and its width, glyph units (a character with no glyph: a space). */
export function glyphsOf(text: string): { d: string; w: number } {
  let x = 0, d = '';
  for (const c of text) {
    const [path, advance] = GLYPH[c] ?? GLYPH[' ']!;
    if (path) d += path.replace(/([MLHVZ])\s*([-\d.]+)?(\s+[-\d.]+)?/g, (_, command: string, a?: string, b?: string) => command === 'H' ? `H${Number(a) + x}` : command === 'V' ? `V${a}` : command === 'Z' ? 'Z' : `${command}${Number(a) + x} ${b}`) + ' ';
    x += advance;
  }
  return { d, w: x - 6 };
}

/** The gradients and the glow every logo uses, once in `svg`'s defs. */
export function kitDefs(svg: SVGSVGElement): void {
  svgOf('defs', {}, svg).innerHTML = `<linearGradient id="fire" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff7b0"/><stop offset=".28" stop-color="#ffd53a"/><stop offset=".55" stop-color="#ff8a1a"/><stop offset=".85" stop-color="#e3261c"/><stop offset="1" stop-color="#a8140f"/></linearGradient>
  <linearGradient id="chrome" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f6ff"/><stop offset=".45" stop-color="#8fb3e8"/><stop offset=".5" stop-color="#1c2340"/><stop offset=".62" stop-color="#ff9a3a"/><stop offset="1" stop-color="#fff0c8"/></linearGradient>
  <linearGradient id="streak" x1="0" x2="1"><stop offset="0" stop-color="#ffd53a" stop-opacity="0"/><stop offset=".55" stop-color="#ffb02a"/><stop offset="1" stop-color="#ff6a14"/></linearGradient>
  <linearGradient id="glintBand" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".95"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <linearGradient id="streakBar" x1="0" x2="1"><stop offset="0" stop-color="#d76145" stop-opacity=".45"/><stop offset=".6" stop-color="#d76145"/><stop offset="1" stop-color="#e96007"/></linearGradient>
  <filter id="glow" x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;
}

/** Each logo's own masks' ids (a page-wide count). */
let logoCount = 0;

/** The title's palette (the owner's striped hexagon, 2026-12-20: its oranges kept for the logo alone): pale ochre,
 * ochre, coral, orange, burnt orange down the letters; the navy-charcoal outline. Its outline ring and the letters'
 * bright rim are one width on every piece of the title's lettering, stage units (scaled with the window only, never
 * with the glyphs' size; the owner, 2026-12-20: "it should always remain the same width"): POINT ALPHA's own. */
export const PALETTE = { stops: [[0, '#f6d690'], [0.2, '#dba650'], [0.5, '#d76145'], [0.8, '#e96007'], [1, '#a83f08']], navy: '#1e2630', ringU: 4.96, rimU: 2.8 } as const;

/** A logo's look: `h` px tall, its left top at (x, y), its fill `fill` ('palette': PALETTE's oranges, one gradient down
 * the glyphs' height, so a trail matches the letters it leaves), its outline colour, the speed stripes cut through its
 * left part (`stripes`, the ident's), its stroke `strokeW` glyph units, its slant `skewDeg`. */
interface LogoLook { x: number; y: number; h: number; fill?: 'fire' | 'chrome' | 'palette'; outline?: string; stripes?: boolean; strokeW?: number; skewDeg?: number }

/** The italic logo of `text` in `parent` (an SVG group): its group, its glint (a bright band swept across the letters),
 * its width in px and in glyph units. */
export function logoOf(parent: Element, text: string, look: LogoLook) {
  const { x, y, h, fill = 'fire', outline = '#1a0300', stripes = true, strokeW = 8, skewDeg = -16 } = look;
  const id = `lg${logoCount++}`, scale = h / 40, { d, w } = glyphsOf(text);
  // (The outline's ring each side and the rim, glyph units: the title's the same in stage units at every size.)
  const ring = fill === 'palette' ? PALETTE.ringU / scale : 1.6, rimW = fill === 'palette' ? PALETTE.rimU / scale : 0.9;
  const g = svgOf('g', { transform: `translate(${x} ${y}) scale(${scale}) skewX(${skewDeg})` }, parent);
  const defs = svgOf('defs', {}, g), box = `maskUnits="userSpaceOnUse" x="-20" y="-20" width="${w + 40}" height="80"`;
  // (The stripes: dark gaps across the letters' lower half, fading out to the right.)
  const cuts = [0, 1, 2, 3, 4].map(k => `<rect x="-20" y="${22 + k * 4}" width="${w + 40}" height="1.5" fill="url(#${id}f)"/>`).join('');
  defs.innerHTML = (stripes ? `<linearGradient id="${id}f" gradientUnits="userSpaceOnUse" x1="0" x2="${w}"><stop offset="0" stop-color="#000"/><stop offset=".45" stop-color="#000"/><stop offset=".7" stop-color="#fff"/></linearGradient>
    <mask id="${id}m" ${box}><rect x="-20" y="-20" width="${w + 40}" height="80" fill="#fff"/>${cuts}</mask>` : '')
    + (fill === 'palette' ? paletteOf(`${id}p`) : '')
    + `<mask id="${id}g" ${box}><path d="${d}" fill="none" stroke="#fff" stroke-width="${strokeW}" stroke-linecap="square" stroke-linejoin="miter" stroke-miterlimit="2.6"/></mask>`;
  const body = svgOf('g', stripes ? { mask: `url(#${id}m)` } : {}, g), line = { 'stroke-linecap': 'square', 'stroke-linejoin': 'miter', 'stroke-miterlimit': 2.6, fill: 'none', d };
  svgOf('path', { ...line, stroke: outline, 'stroke-width': strokeW + 2 * ring }, body);
  svgOf('path', { ...line, stroke: fill === 'palette' ? `url(#${id}p)` : `url(#${fill})`, 'stroke-width': strokeW }, body);
  // (A highlight along each stroke's top edge: the airbrushed chrome's bright rim, kept inside the letters: at an acute
  // corner (the N's top) its join stuck out past the beveled outline as a white sliver.)
  svgOf('path', { d, fill: 'none', stroke: 'rgba(255,255,230,.55)', 'stroke-width': rimW, transform: `translate(${-strokeW * 0.2} ${-strokeW * 0.2})`, 'stroke-linecap': 'butt', 'stroke-linejoin': 'round' }, svgOf('g', { mask: `url(#${id}g)` }, body));
  const glint = svgOf('rect', { x: -60, y: -10, width: 46, height: 60, fill: 'url(#glintBand)', transform: 'skewX(-25)' }, svgOf('g', { mask: `url(#${id}g)` }, g));
  glint.style.opacity = '0';
  return { g, glint, widthPx: w * scale, glyphW: w, transform: g.getAttribute('transform')! };
}

/** PALETTE's gradient as `id`, down the glyphs' cell (y 2 to 38, in the logo's own units): a trail drawn in the same
 * units takes the very colour of the letter at its height. */
function paletteOf(id: string): string {
  return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="2" x2="0" y2="38">${PALETTE.stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
}

/** The trail's stripes (the owner, 2026-12-20, the 1982 Firefox title: "the stripes only come out the end of the P"):
 * how many across the first letter's stem, and the gap between them, glyph units (the stem's 44 units tall with its
 * square ends); each one's length, glyph units, and where their fade ends. */
const TRAIL = { n: 9, gapU: 2.5, lengthU: (k: number) => 210 + 90 * Math.abs(Math.sin(k * 2.3 + 1)), fadeU: 230 } as const;

/**
 * The speed stripes trailing off the back of a logo's first letter (its stem at x 2, glyph units), in `parent` over the
 * logo at `transform` (logoOf's): stripes across the stem's height, each one carried off to the left in the letter's
 * own colour at its height, outlined, fading out; the stem itself stays whole (the letter must still read as a P). In
 * front of the letters, each stripe's colour runs on into the stem, so nothing breaks it where it joins. Returns the
 * stripes, each its own group (they streak in one after another).
 */
export function trailOf(parent: Element, transform: string): SVGGElement[] {
  const id = `tr${logoCount++}`, far = TRAIL.lengthU(0) + 140, pitch = 44 / TRAIL.n, thick = pitch - TRAIL.gapU;
  const g = svgOf('g', { transform, mask: `url(#${id}m)` }, parent);
  svgOf('defs', {}, g).innerHTML = paletteOf(`${id}p`)
    + `<linearGradient id="${id}f" gradientUnits="userSpaceOnUse" x1="${-far}" x2="${-far + TRAIL.fadeU}"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient>`
    + `<mask id="${id}m" maskUnits="userSpaceOnUse" x="${-far - 20}" y="-10" width="${far + 40}" height="60"><rect x="${-far - 20}" y="-10" width="${far + 40}" height="60" fill="url(#${id}f)"/></mask>`;
  const out: SVGGElement[] = [];
  for (let k = 0; k < TRAIL.n; k++) {
    const top = -2 + k * pitch + TRAIL.gapU / 2, len = TRAIL.lengthU(k), s = svgOf('g', {}, g);
    // (Its outline up to the stem's left edge; its colour on over the stem's own outline, just into its colour (short of
    // the stem's bright rim, which it would cut into dashes).)
    svgOf('rect', { x: -len - 1.6, y: top - 1.6, width: len - 0.4, height: thick + 3.2, fill: PALETTE.navy }, s);
    svgOf('rect', { x: -len, y: top, width: len - 1, height: thick, fill: `url(#${id}p)` }, s);
    out.push(s);
  }
  return out;
}

/** `n` speed stripes streaking in from the left to `x1` (px) over the band [y, y + h]: their elements. */
export function streaksOf(parent: Element, band: { x1: number; y: number; h: number; n: number; len: number }): SVGPathElement[] {
  const { x1, y, h, n, len } = band, gap = h / n, out: SVGPathElement[] = [];
  for (let k = 0; k < n; k++) {
    const t = gap * 0.42, yy = y + k * gap, l = len * (0.55 + 0.45 * Math.abs(Math.sin(k * 2.3 + 1)));
    out.push(svgOf('path', { d: `M${x1 - l} ${yy + t * 0.45} L${x1} ${yy} L${x1} ${yy + t} Z`, fill: 'url(#streak)' }, parent));
  }
  return out;
}

/**
 * The loading bar in the logo's language: three speed stripes filled left to right in coral and orange over a faint
 * navy track, the % in the logo's italic glyphs and oranges at its right end, straight on the backdrop (no plate: the
 * owner, 2026-12-20), at (x, y), `w` px long. `show(share)` shows a share (0 to 1); the % is made again only when its whole number changes.
 */
export function speedBarOf(parent: Element, at: { x: number; y: number; w: number }) {
  const { x, y, w } = at, h = 14, digitsH = 34;
  const g = svgOf('g', { transform: `translate(${x} ${y})` }, parent), fills: SVGRectElement[] = [];
  for (let k = 0; k < 3; k++) {
    const row = { x: 0, y: k * (h / 3), height: (h / 3) * 0.6, transform: 'skewX(-16)' };
    svgOf('rect', { ...row, width: w, fill: 'rgba(30,38,48,.32)' }, g);
    fills.push(svgOf('rect', { ...row, width: 0, fill: 'url(#streakBar)' }, g));
  }
  const digits = svgOf('g', {}, g);
  let percentShown = -1;
  return {
    g,
    show(share: number): void {
      const width = (w * share).toFixed(1);
      for (const f of fills) f.setAttribute('width', width);
      const percent = Math.floor(share * 100);
      if (percent === percentShown) return;
      percentShown = percent;
      digits.replaceChildren();
      logoOf(digits, `${percent}%`, { x: w + 26, y: (h - digitsH) / 2, h: digitsH, fill: 'palette', outline: PALETTE.navy, stripes: false, strokeW: 7 });
    },
  };
}

/** An A-10 seen from below and behind (plan view, metres), black, in `parent` with `attributes`. */
export function a10Of(parent: Element, attributes: Readonly<Record<string, string>>): SVGGElement {
  const g = svgOf('g', attributes, parent);
  g.innerHTML = `<path d="M0 0 C .2 -.5 .9 -.8 1.8 -.85 L13.8 -.75 L16.2 -.35 L16.2 .35 L13.8 .75 L1.8 .85 C .9 .8 .2 .5 0 0 Z"/>
  <path d="M6.2 -.8 L6.7 -8.75 L8.3 -8.9 L9.4 -.8 Z M6.2 .8 L6.7 8.75 L8.3 8.9 L9.4 .8 Z"/>
  <path d="M5.6 -.8 L6.2 -2.6 L7.6 -2.6 L7.6 -.8 Z M5.6 .8 L6.2 2.6 L7.6 2.6 L7.6 .8 Z" opacity=".9"/>
  <path d="M9.9 -.75 C 9.9 -1.6 10.3 -2.15 11 -2.15 L13.4 -2.05 L13.6 -.75 Z M9.9 .75 C 9.9 1.6 10.3 2.15 11 2.15 L13.4 2.05 L13.6 .75 Z"/>
  <path d="M14.3 -.4 L14.6 -3.0 L16.0 -3.0 L16.1 -.4 Z M14.3 .4 L14.6 3.0 L16.0 3.0 L16.1 .4 Z"/>
  <path d="M13.6 -2.75 L16.5 -2.75 L16.5 -3.25 L13.6 -3.25 Z M13.6 2.75 L16.5 2.75 L16.5 3.25 L13.6 3.25 Z"/>`;
  return g;
}

/** The film grain's tile: SVG noise, made once. */
const GRAIN_TILE = `url("data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".95" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 1.4 -.35"/></filter><rect width="220" height="220" filter="url(#n)"/></svg>')}")`;

/** The film grain over `host`: the noise tile shifted a few px six times a 1/2 s (a composited transform). */
export function grainOver(host: HTMLElement): Animation {
  const d = host.appendChild(document.createElement('div'));
  d.style.cssText = `position:absolute;inset:-60px;pointer-events:none;opacity:.16;mix-blend-mode:overlay;background-image:${GRAIN_TILE};z-index:20;will-change:transform`;
  return d.animate([0, 1, 2, 3, 4, 5].map(k => ({ transform: `translate(${((k * 37) % 50) - 25}px, ${((k * 53) % 50) - 25}px)` })), { duration: 500, iterations: Infinity, easing: 'steps(6)' });
}
