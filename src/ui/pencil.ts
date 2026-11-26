/**
 * The marks on the ground drawn as grease pencil (the UI expert's "field kit 1985" marks, approved by the lead on
 * 2026-11-26: the notes' scene-marks-README.md): what a forward air controller would draw on the acetate over his
 * map, laid onto the terrain. Every line, ring and symbol is three layers, bottom to top: a dark casing (it parts the
 * mark from meadow and roofs), the colour's core (it reads on forest), a pale heart (it parts cerise and red from red
 * roofs). Widths are screen pixels, the same at 400 m and at 1,600 m, scaled by the view's height (4.5 px at 720 p);
 * shapes keep their true size on the ground. Colour says whose it is and shape says it again: ours round and
 * continuous, theirs angular. Yellow means "this would hurt us" and nothing else.
 *
 * Plain SVG, three passes without the wax grain (the README's integrated-graphics form): no texture, no filter.
 *
 * @module
 */

/** The marks' colours: the call's cerise, chalk, the paper's slip and its ink, the enemy's red, our blue, the
 * hazard's yellow, the casing. */
export const INK = { cerise: '#ee3a86', chalk: '#f1ecd9', paper: '#e9dfc4', ink: '#1d1b14', red: '#e5362c', blue: '#4f9ef0', hazard: '#f2c81a', casing: '#18160f', heart: '#fffaf0' } as const;

/** The screen's scale for the marks: 1 at 720 px high. */
export const scaleOf = (h: number) => h / 720;

/** A stroke along SVG path data `d` in three layers: `core` px wide (at 720 p) in `colour`, at `alpha`; dashed if
 * `dash` (px at 720 p) is given. */
export function pencil(d: string, colour: string, core: number, s: number, alpha = 1, dash?: number): string {
  const w = core * s, da = dash ? ` stroke-dasharray="${(dash * s).toFixed(1)} ${(dash * 0.8 * s).toFixed(1)}"` : '';
  const at = (c: string, width: number, a: number) => `<path d="${d}" fill="none" stroke="${c}" stroke-opacity="${a.toFixed(2)}" stroke-width="${width.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"${da}/>`;
  return at(INK.casing, w + 3.2 * s, 0.8 * alpha) + at(colour, w, 0.92 * alpha) + at(INK.heart, w * 0.28, 0.45 * alpha);
}

/** The hatching that fills an area (45°, 2.6 px lines every 9 px at 720 p), as a pattern `id` in `colour`. */
export function hatchDefs(id: string, colour: string, s: number): string {
  const step = 9 * s;
  return `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${step.toFixed(1)}" height="${step.toFixed(1)}" patternTransform="rotate(45)"><rect width="${step.toFixed(1)}" height="${step.toFixed(1)}" fill="${colour}" fill-opacity="0.18"/><rect width="${(2.6 * s).toFixed(1)}" height="${step.toFixed(1)}" fill="${colour}" fill-opacity="0.6"/></pattern>`;
}

/** An area closed by `d`: its hatched fill (pattern `hatch`) and its outline, cerise, or, when it would hit our own,
 * a yellow and black hazard edge. */
export function area(d: string, hatch: string, s: number, alpha: number, isHazard: boolean): string {
  const fill = `<path d="${d}" fill="url(#${hatch})" fill-opacity="${alpha.toFixed(2)}" stroke="none"/>`;
  if (!isHazard) return fill + pencil(d, INK.cerise, 4, s, alpha);
  const w = 6 * s;
  return fill + `<path d="${d}" fill="none" stroke="${INK.casing}" stroke-width="${(w + 3.2 * s).toFixed(1)}" stroke-linejoin="round"/>`
    + `<path d="${d}" fill="none" stroke="${INK.hazard}" stroke-width="${w.toFixed(1)}" stroke-dasharray="${(11 * s).toFixed(1)} ${(11 * s).toFixed(1)}" stroke-linejoin="round"/>`;
}

/** A small paper slip with `text` in dark ink, its left middle at (x, y). */
export function slip(x: number, y: number, text: string, s: number, ink: string = INK.ink, paper: string = INK.paper): string {
  const f = Math.max(14, 17 * s), w = f * 0.62 * text.length + 10 * s, h = f + 8 * s;
  return `<g transform="rotate(-4 ${x.toFixed(1)} ${y.toFixed(1)})"><rect x="${(x + 1.5 * s).toFixed(1)}" y="${(y - h / 2 + 2 * s).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${(2 * s).toFixed(1)}" fill="${INK.casing}" fill-opacity="0.55"/>`
    + `<rect x="${x.toFixed(1)}" y="${(y - h / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${(2 * s).toFixed(1)}" fill="${paper}"/>`
    + `<text x="${(x + 5 * s).toFixed(1)}" y="${(y + f * 0.36).toFixed(1)}" fill="${ink}" style="font:bold ${f.toFixed(1)}px Kit, 'Share Tech Mono', monospace">${text}</text></g>`;
}

/** An arc of radius `r` px round (x, y), from 12 o'clock clockwise over `share` of the turn, as path data. */
export function arcPath(x: number, y: number, r: number, share: number): string {
  const f = Math.max(0.001, Math.min(0.999, share)), a = f * 2 * Math.PI;
  return `M${x.toFixed(1)},${(y - r).toFixed(1)} A${r.toFixed(1)},${r.toFixed(1)} 0 ${f > 0.5 ? 1 : 0} 1 ${(x + Math.sin(a) * r).toFixed(1)},${(y - Math.cos(a) * r).toFixed(1)}`;
}

/** The ground cursor: four short chalk ticks round an open centre at (x, y), `alpha` strong. */
export function ticks(x: number, y: number, s: number, alpha = 1, colour: string = INK.chalk): string {
  const gap = Math.max(7, 7 * s), len = Math.max(6, 6 * s);
  const d = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([u, v]) => `M${(x + u! * gap).toFixed(1)},${(y + v! * gap).toFixed(1)}L${(x + u! * (gap + len)).toFixed(1)},${(y + v! * (gap + len)).toFixed(1)}`).join('');
  return pencil(d, colour, 3.5, s, alpha);
}

/** The warning sign over one of ours under the call: a yellow triangle with a dark bar and dot, `size` px tall. */
export function warning(x: number, y: number, size: number): string {
  const h = size, w = size * 1.12;
  return `<path d="M${x.toFixed(1)},${(y - h).toFixed(1)}L${(x + w / 2).toFixed(1)},${y.toFixed(1)}L${(x - w / 2).toFixed(1)},${y.toFixed(1)}Z" fill="${INK.hazard}" stroke="${INK.casing}" stroke-width="${(size / 9).toFixed(1)}" stroke-linejoin="round"/>`
    + `<path d="M${x.toFixed(1)},${(y - h * 0.68).toFixed(1)}V${(y - h * 0.32).toFixed(1)}" stroke="${INK.casing}" stroke-width="${(size / 8).toFixed(1)}" stroke-linecap="round"/><circle cx="${x.toFixed(1)}" cy="${(y - h * 0.16).toFixed(1)}" r="${(size / 15).toFixed(1)}" fill="${INK.casing}"/>`;
}

/** An enemy group: a red diamond `size` px across at (x, y) with its count on a small red slip. */
export function diamond(x: number, y: number, size: number, count: number, s: number): string {
  const r = size / 2, d = `M${x.toFixed(1)},${(y - r).toFixed(1)}L${(x + r).toFixed(1)},${y.toFixed(1)}L${x.toFixed(1)},${(y + r).toFixed(1)}L${(x - r).toFixed(1)},${y.toFixed(1)}Z`;
  return pencil(d, INK.red, 4, s) + slip(x + r + 3 * s, y - r * 0.6, String(count), s, INK.heart, '#b3241c');
}

/** A chevron pointing along `a` (rad on the screen, 0 to the right) at (x, y), `size` px. */
export function chevron(x: number, y: number, a: number, size: number, s: number, alpha = 1): string {
  const p = (u: number, v: number) => `${(x + Math.cos(a) * u - Math.sin(a) * v).toFixed(1)},${(y + Math.sin(a) * u + Math.cos(a) * v).toFixed(1)}`;
  return pencil(`M${p(-size * 0.3, -size * 0.5)}L${p(size * 0.3, 0)}L${p(-size * 0.3, size * 0.5)}`, INK.red, 4, s, alpha);
}
