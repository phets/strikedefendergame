/**
 * The look of the marks drawn over the 3D scene (a video game's interface): the call the player draws (src/ui/order.ts),
 * the enemy's markers (src/ui/threat.ts), and the position held (src/ui/position.ts).
 * Each named style has ONE table of values, in its own file (src/ui/styles/<name>.ts), gathered here as MARKS: colours (each "r,g,b"),
 * stroke widths (px on the screen, whatever the camera's distance), dash patterns, the dark under-stroke, the glow, the
 * labels' face, and which of a mark's shapes it wears. The marks are drawn again every frame from the style in use, so
 * F4 changes them at once.
 *
 * - "kit" (and "glass", the same values) is the look the marks had before the styles: gold calls, a blue position.
 * - "console" is a 1985 command post's targeting overlay: phosphor vector marks, ours the projector's friendly blue,
 *   the enemy red, attention amber. Every stroke lies on a dark under-stroke (`casing` px wider each side), so blue
 *   reads on a meadow and red on a roof.
 *
 * The glow is one SVG filter (marksDefs) on the marks' own group (marksGroup; the boards standing in the scene are
 * outside it), a single blur. It is left out while the root element has `data-lowgfx`, and that is the rule, not the
 * exception: the page sets the attribute unless the address has `?glow=1` or the look's quality rung is known to be one
 * of a strong machine's (`?glow=0` sets it there too) (syncGfx; a full-screen blur every frame is a risk on a laptop's integrated graphics). The
 * under-stroke alone then carries the marks, and nothing marches. What appears or changes eases in over `appearMs`
 * (appear).
 *
 * @module
 */
import { STYLE_DEFS, styleNow } from './style';
import { easeOutCubic } from './easing';

/** One style's values for every mark. Colours are "r,g,b"; widths, sizes and dashes are px on the screen. */
export interface MarkStyle {
  /** Every stroke's dark under-stroke: how much wider each side (0: none) and how dark. */
  casing: number; casingAlpha: number;
  /** The shared glow's blur (0: none), and how long a mark takes to appear or change, ms (0: at once). */
  glow: number; appearMs: number;
  /** The labels: face (the console's is the kit's bundled mono, src/ui/kit.ts), the numerals' face where a mark shows
   * a bare number (the console's: the HUD's seven-segment digits), weight, the ends of every stroke ('' the browser's),
   * the dark plate behind a number. */
  face: string; digits: string; weight: string; cap: '' | 'round'; plate: string;
  /** The position held: a disc with its hold as an arc, or a reticle (ring, ticks, cross-hair, a flag tag on a drop
   * line), drawn `overWorld` even where the picture draws the position itself. How strong it is: its area's tint
   * (`fill`), its rim (`rimAlpha`; a reticle's quarters whose share of the hold is gone, `rimDim`), a reticle's dashed
   * inner ring (`innerAlpha`), and the dark under-stroke of its ring (`under`, in place of the style's `casingAlpha`). */
  position: { shape: 'disc' | 'reticle'; overWorld: boolean; calm: string; pressed: string; lost: string; rim: string; arc: string; post: string; flag: string; rimWidth: number; arcWidth: number; ticks: number; fill: number; rimAlpha: number; rimDim: number; innerAlpha: number; under: number };
  /** The call: its colours (drawn, its bright core, not ready), plain or a lane (range ticks every `ticks` m, A and B,
   * a ring-and-cross at the aim point, its area hatched every `hatch` px), widths, the area's fill (base and by
   * density: the plain call's tint, the lane's hatching) and the lane's tint under its hatching (`area`), an ordered call's strength (`pending`) and the preview's under the pointer before a press (`preview`, in `previewRgb`: a dark graphite, the one mark darker than the ground, a pencil line before the order is inked, Rendering's choice of 2026-12-01); the cursor's chip and the rearm arc while it waits; an impact mark's radius
   * (base and by density). */
  call: { shape: 'plain' | 'lane'; rgb: string; core: string; idle: string; chipIdle: string; wait: string; aim: number; aimDense: number; edge: number; line: number; ring: number; fill: number; fillDense: number; area: number; hatch: number; ticks: number; pending: number; preview: number; previewRgb: string; launch: string };
  /** The countdown: small text by the call, or a window on a leader line with the callsign above (one call's at a
   * time; the other ordered calls a small tag of `tag` px); `clock` m:ss or `seconds`. */
  count: { shape: 'text' | 'window'; rgb: string; core: string; size: number; tag: number; format: 'clock' | 'seconds' };
  /** An aircraft's pass: safe (thin, dashed), under fire (thick), the line from each gun to it, the loss on a plate. */
  pass: { rgb: string; width: number; dash: string; chevrons: boolean; hot: string; hotWidth: number; link: string; loss: string; lossEdge: string };
  /** The warning that a call would hit our own unit: a ring, or a ring with a hazard edge. */
  warn: { shape: 'ring' | 'hazard'; rgb: string; ink: string; edge: string; width: number };
  /** The enemy: where each vehicle will be when the hits land (lead, with its line back); the anti-aircraft vehicles
   * and their reach (a gun, a missile); a group as a diamond with its count over a band along its road, chevrons
   * marching along its route `march` spacings a second (`group`), the band's fill, its outline's width and strength
   * and its dark under-stroke (`band…`); a reach ring's widths and fills, plain and while it threatens the pass drawn.
   * The bullseye's two lights (src/ui/bullseyePlate.ts): a hit into a vehicle's side (`sideHit`: good for the player, a
   * grass green, kept a clear hue away from the blue of our own units and calls, so a lit enemy never reads as ours)
   * and into its front (`frontHit`: a flat grey). */
  enemy: { group: boolean; march: number; bandFill: number; bandWidth: number; bandAlpha: number; bandUnder: number; rgb: string; core: string; lead: string; leadLine: string; gun: string; missile: string; markEdge: string; ring: number; ringThreat: number; reach: number; reachThreat: number; sideHit: string; frontHit: string };
  /** The air drawn on the overlay where the picture does not: tracer, a missile's trail, smoke, our missile's head. */
  air: { tracer: string; trail: string; smoke: string; ownTrail: string; head: string; headEdge: string; flash: string };
  /** The chips at the screen's edge: the position's (held, lost, its ink and arc), an aircraft's. */
  chip: { ours: string; lost: string; ink: string; arc: string; plane: string; planeDark: string; planeInk: string };
}

/** Every style's marks, by the style's name (each style's file, src/ui/styles/<name>.ts). */
export const MARKS: Readonly<Record<string, MarkStyle>> = Object.fromEntries(STYLE_DEFS.map(d => [d.id, d.marks]));

/** The marks of the style in use (the first style's where there is no page, or no table for it). */
export function marksNow(): MarkStyle {
  const first = STYLE_DEFS[0]!, name = typeof document === 'undefined' ? first.id : styleNow();
  return MARKS[name] ?? first.marks;
}

/** The colour a share `t` (0 to 1) of the way from `a` to `b` (each "r,g,b"). */
export function mixRgb(a: string, b: string, t: number): string {
  const p = a.split(',').map(Number), q = b.split(',').map(Number);
  return p.map((v, k) => Math.round(v + ((q[k] ?? v) - v) * t)).join(',');
}

/** A colour "r,g,b" at strength `a`. */
export const inkRgba = (rgb: string, a = 1): string => `rgba(${rgb},${Math.max(0, Math.min(1, a)).toFixed(2)})`;

/** The strength to draw a flat fill at so that it is SEEN at strength `a`: under the glow a fill is laid three times
 * (the blur twice, then itself: marksDefs), so it is drawn that much fainter; with no glow, as it is. */
export function faintAlpha(m: MarkStyle, a: number): number {
  return m.glow > 0 && !isLowGfx() ? 1 - (1 - Math.max(0, Math.min(1, a))) ** (1 / 3) : a;
}

/** A colour "r,g,b" as a flat fill seen at strength `a` (faintAlpha), to a thousandth. */
export const tintRgba = (m: MarkStyle, rgb: string, a: number): string => `rgba(${rgb},${faintAlpha(m, a).toFixed(3)})`;

/** How a shape is stroked: its colour and strength, its width, its dashes, its fill (none), its ends, and how dark its
 * under-stroke is where the style has one (the style's `casingAlpha` unless given). */
export interface Paint { rgb: string; alpha?: number; width: number; dash?: string; fill?: string; cap?: 'round' | 'butt'; join?: boolean; under?: number }

/** `shape` (an SVG element without its paint: `path d="…"`, `circle cx="…" cy="…" r="…"`) stroked as `p`, on the style's
 * dark under-stroke where it has one. */
export function strokeShape(m: MarkStyle, shape: string, p: Paint): string {
  const a = p.alpha ?? 1, cap = p.cap ?? m.cap;
  const rest = `${p.dash ? ` stroke-dasharray="${p.dash}"` : ''}${cap ? ` stroke-linecap="${cap}"` : ''}${p.join || m.cap ? ' stroke-linejoin="round"' : ''}`;
  const under = m.casing > 0 && a > 0.02 ? `<${shape} fill="none" stroke="${inkRgba('0,0,0', (p.under ?? m.casingAlpha) * Math.min(1, a * 1.5))}" stroke-width="${p.width + 2 * m.casing}"${rest}/>` : '';
  return `${under}<${shape} fill="${p.fill ?? 'none'}" stroke="${inkRgba(p.rgb, a)}" stroke-width="${p.width}"${rest}/>`;
}

/** The line from `a` to `b` (screen px), stroked as `p`. */
export const strokeLine = (m: MarkStyle, a: { x: number; y: number }, b: { x: number; y: number }, p: Paint): string =>
  strokeShape(m, `line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}"`, p);

/** `text` at (x, y) in the style's face (its numerals' face for `digits`), `size` px, on a dark edge of strength
 * `under`. */
export function labelMark(m: MarkStyle, x: number, y: number, text: string, p: { rgb: string; alpha?: number; size: number; anchor?: 'middle' | 'end'; under?: number; digits?: boolean }): string {
  const a = p.alpha ?? 1;
  return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}"${p.anchor ? ` text-anchor="${p.anchor}"` : ''} fill="${inkRgba(p.rgb, a)}" stroke="${inkRgba('0,0,0', p.under ?? a)}" stroke-width="3" paint-order="stroke" style="font:${p.digits ? 'normal' : m.weight} ${p.size}px ${p.digits ? m.digits : m.face}">${text}</text>`;
}

/** Whether the glow and the marching are left out: the root element's `data-lowgfx` (the rule until the machine is
 * known to be strong: syncGfx). */
export const isLowGfx = (): boolean => typeof document !== 'undefined' && document.documentElement.dataset.lowgfx !== undefined;

/** The look's quality rungs of a strong machine (src/render/core/quality.ts: the sun's shadows, live or drawn once, and
 * the full ground, near at least). */
const STRONG_RUNGS = 2;

/** Whether the marks may glow: the address says so (`?glow=1`; `?glow=0` says no), else the look's quality rung `rung`
 * is known and one of a strong machine's (0 to 2). Not known (the look has not chosen yet, or the picture is not the
 * look's): no glow. */
export function wantsGlow(search: string, rung: number | undefined): boolean {
  const asked = new URLSearchParams(search).get('glow');
  if (asked === '1' || asked === '0') return asked === '1';
  return rung !== undefined && Number.isFinite(rung) && rung >= 0 && rung <= STRONG_RUNGS;
}

/** Sets or clears the root element's `data-lowgfx` from the address and the look's rung as it is now (the look reports
 * it as `window.__look.rung`, src/render/look/lookView.ts, and moves it by the frame times): called every frame, it
 * writes only on a change. */
export function syncGfx(): void {
  const root = document.documentElement, isLow = !wantsGlow(location.search, (window as { __look?: { rung?: number } }).__look?.rung);
  if (isLow === (root.dataset.lowgfx !== undefined)) return;
  if (isLow) root.dataset.lowgfx = ''; else delete root.dataset.lowgfx;
}

/** The overlay's shared definitions for style `m`: the one glow filter (a single blur, laid twice under the marks themselves) and
 * the hatch of a call's area; '' for a style with neither. */
export function marksDefs(m: MarkStyle = marksNow()): string {
  const glow = m.glow > 0 && !isLowGfx() ? `<filter id="marks-glow" x="-15%" y="-15%" width="130%" height="130%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${m.glow}" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>` : '';
  const hatch = m.call.hatch > 0 ? `<pattern id="marks-hatch" width="${m.call.hatch}" height="${m.call.hatch}" patternUnits="userSpaceOnUse" patternTransform="rotate(135)"><line x1="0" y1="0" x2="0" y2="${m.call.hatch}" stroke="${inkRgba(m.call.rgb, 0.7)}" stroke-width="1.4"/></pattern>` : '';
  return glow || hatch ? `<defs>${glow}${hatch}</defs>` : '';
}

/** `svg` as the marks' one group, glowing where the style glows (and the page is not on low graphics). */
export function marksGroup(svg: string, m: MarkStyle = marksNow()): string {
  return m.glow > 0 && !isLowGfx() ? `<g filter="url(#marks-glow)">${svg}</g>` : svg;
}

/** When each mark was first drawn and last drawn, by its key (the page's clock, ms). */
const seen = new Map<string, { since: number; last: number }>();
/** A mark not drawn for this long has gone: drawn again, it appears again, ms. */
const GONE_MS = 250;

/** How far the mark `key` has appeared, 0 to 1, eased out over the style's `appearMs` from the frame it was first
 * asked for (asked every frame it is drawn: a change of state is a new key). `now` the page's clock, ms. */
export function appearedShare(m: MarkStyle, key: string, now: number = performance.now()): number {
  if (m.appearMs <= 0) return 1;
  const s = seen.get(key);
  if (!s || now - s.last > GONE_MS) {
    if (seen.size > 400) for (const [k, v] of seen) if (now - v.last > GONE_MS) seen.delete(k);
    seen.set(key, { since: now, last: now });
    return 0;
  }
  s.last = now;
  const t = Math.min(1, (now - s.since) / m.appearMs);
  return easeOutCubic(t);
}
