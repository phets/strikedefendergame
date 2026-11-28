/**
 * The look of the marks drawn over the 3D scene (a video game's interface): the call the player draws (src/ui/order.ts),
 * the enemy's markers (src/ui/threat.ts), the position held (src/ui/position.ts) and the prepared spots
 * (src/ui/spots.ts). Each named style (src/ui/style.ts) has ONE table of values here, MARKS: colours (each "r,g,b"),
 * stroke widths (px on the screen, whatever the camera's distance), dash patterns, the dark under-stroke, the glow, the
 * labels' face, and which of a mark's shapes it wears. The marks are drawn again every frame from the style in use, so
 * F4 changes them at once.
 *
 * - "kit" (and "glass", the same values) is the look the marks had before the styles: gold calls, a blue position.
 * - "console" is a 1985 command post's targeting overlay: phosphor vector marks, ours green, the enemy red, its air
 *   defence amber (guns) and violet (missiles) as in every style (the owner, 2026-11-28), attention amber. Every stroke lies on a dark under-stroke (`casing` px wider each side), so green reads on a meadow and red
 *   on a roof.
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
import { STYLES, styleNow } from './style';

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
  /** A prepared spot: a square, or a dashed diamond on the ground with a drop line to a caret. */
  spot: { shape: 'square' | 'diamond'; empty: string; coming: string; good: string; low: string; bad: string; edge: number; dash: string; fill: number; fillPicked: number };
  /** The call: its colours (drawn, its bright core, not ready), plain or a lane (range ticks every `ticks` m, A and B,
   * a ring-and-cross at the aim point, its area hatched every `hatch` px), widths, the area's fill (base and by
   * density: the plain call's tint, the lane's hatching) and the lane's tint under its hatching (`area`), an ordered call's strength; the cursor's chip and the rearm arc while it waits; an impact mark's radius
   * (base and by density). */
  call: { shape: 'plain' | 'lane'; rgb: string; core: string; idle: string; chipIdle: string; wait: string; aim: number; aimDense: number; edge: number; line: number; ring: number; fill: number; fillDense: number; area: number; hatch: number; ticks: number; pending: number; tether: string; launch: string };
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
   * and its dark under-stroke (`band…`); a reach ring's widths and fills, plain and while it threatens the pass drawn. */
  enemy: { group: boolean; march: number; bandFill: number; bandWidth: number; bandAlpha: number; bandUnder: number; rgb: string; core: string; lead: string; leadLine: string; gun: string; missile: string; markEdge: string; ring: number; ringThreat: number; reach: number; reachThreat: number };
  /** The air drawn on the overlay where the picture does not: tracer, a missile's trail, smoke, our missile's head. */
  air: { tracer: string; trail: string; smoke: string; ownTrail: string; head: string; headEdge: string; flash: string };
  /** The chips at the screen's edge: the position's (held, lost, its ink and arc), an aircraft's. */
  chip: { ours: string; lost: string; ink: string; arc: string; plane: string; planeDark: string; planeInk: string };
}

/** The look the marks had before the styles. */
const KIT: MarkStyle = {
  casing: 0, casingAlpha: 0, glow: 0, appearMs: 0,
  face: 'monospace', digits: 'monospace', weight: 'bold', cap: '', plate: '10,12,16',
  position: { shape: 'disc', overWorld: false, calm: '60,130,230', pressed: '156,70,80', lost: '200,40,30', rim: '120,180,255', arc: '140,200,255', post: '223,233,245', flag: '74,138,216', rimWidth: 1.5, arcWidth: 5, ticks: 0, fill: 0.22, rimAlpha: 0.35, rimDim: 0.35, innerAlpha: 0, under: 0 },
  spot: { shape: 'square', empty: '255,210,74', coming: '140,200,255', good: '111,211,111', low: '255,210,74', bad: '255,90,69', edge: 2, dash: '4 3', fill: 0.06, fillPicked: 0.35 },
  call: { shape: 'plain', rgb: '255,210,74', core: '255,210,74', idle: '200,200,200', chipIdle: '187,187,187', wait: '200,200,200', aim: 3, aimDense: 2, edge: 2, line: 2, ring: 2.5, fill: 0.08, fillDense: 0.22, area: 0, hatch: 0, ticks: 0, pending: 0.45, tether: '3 4', launch: '255,251,224' },
  count: { shape: 'text', rgb: '255,210,74', core: '255,210,74', size: 13, tag: 13, format: 'clock' },
  pass: { rgb: '150,205,255', width: 1.5, dash: '10 6', chevrons: false, hot: '240,45,35', hotWidth: 6, link: '240,70,50', loss: '255,106,85', lossEdge: '240,60,45' },
  warn: { shape: 'ring', rgb: '240,45,35', ink: '255,106,85', edge: '240,60,45', width: 3 },
  enemy: { group: false, march: 0, bandFill: 0, bandWidth: 0, bandAlpha: 0, bandUnder: 0, rgb: '245,85,60', core: '255,106,85', lead: '245,85,60', leadLine: '240,80,60', gun: '255,170,40', missile: '190,110,255', markEdge: '0,0,0', ring: 2.5, ringThreat: 3.5, reach: 0.08, reachThreat: 0.16 },
  air: { tracer: '255,220,90', trail: '240,240,240', smoke: '60,60,60', ownTrail: '225,225,225', head: '255,251,224', headEdge: '255,176,64', flash: '255,240,190' },
  chip: { ours: '74,138,216', lost: '200,40,30', ink: '223,233,245', arc: '140,200,255', plane: '156,200,240', planeDark: '28,42,56', planeInk: '201,214,230' },
};

/** The console's palette, the HUD's own (src/ui/styles/console.css --con-g, --con-g-core, --con-a, --con-a-core, --con-r,
 * --con-r-core; tests/marks.test.ts holds the two together): phosphor green and its bright core, amber, red. */
export const PHOSPHOR = { green: '53,245,138', greenCore: '214,255,230', amber: '255,171,46', amberCore: '255,230,184', red: '255,68,51', redCore: '255,201,192' } as const;
const { green: GREEN, greenCore: GREEN_CORE, amber: AMBER, amberCore: AMBER_CORE, red: RED, redCore: RED_CORE } = PHOSPHOR;

/** A 1985 command post's targeting overlay. */
const CONSOLE: MarkStyle = {
  casing: 1.5, casingAlpha: 0.6, glow: 2.6, appearMs: 180,
  face: 'Kit Mono, Share Tech Mono, Consolas, Lucida Console, ui-monospace, monospace', digits: 'Kit Segments, Kit Mono, Consolas, monospace', weight: 'bold', cap: 'round', plate: '4,14,8',
  position: { shape: 'reticle', overWorld: true, calm: GREEN, pressed: AMBER, lost: RED, rim: GREEN, arc: GREEN_CORE, post: GREEN, flag: GREEN, rimWidth: 1.5, arcWidth: 3, ticks: 36, fill: 0.06, rimAlpha: 0.75, rimDim: 0.35, innerAlpha: 0.45, under: 0.4 },
  spot: { shape: 'diamond', empty: GREEN, coming: GREEN, good: GREEN, low: AMBER, bad: RED, edge: 1.9, dash: '3 6', fill: 0.14, fillPicked: 0.4 },
  call: { shape: 'lane', rgb: GREEN, core: GREEN_CORE, idle: '120,170,140', chipIdle: '120,170,140', wait: AMBER, aim: 1.8, aimDense: 1.2, edge: 2.4, line: 3, ring: 2.2, fill: 0.22, fillDense: 0.12, area: 0.06, hatch: 6, ticks: 50, pending: 0.6, tether: '3 7', launch: GREEN_CORE },
  count: { shape: 'window', rgb: AMBER, core: AMBER_CORE, size: 30, tag: 14, format: 'seconds' },
  pass: { rgb: GREEN, width: 1.6, dash: '3 7', chevrons: true, hot: RED, hotWidth: 5, link: RED, loss: RED_CORE, lossEdge: RED },
  warn: { shape: 'hazard', rgb: AMBER, ink: AMBER_CORE, edge: AMBER, width: 2.6 },
  enemy: { group: true, march: 0.9, bandFill: 0.1, bandWidth: 1.5, bandAlpha: 0.7, bandUnder: 0.4, rgb: RED, core: RED_CORE, lead: RED, leadLine: RED, gun: '255,179,64', missile: '180,140,255', markEdge: '40,0,0', ring: 2, ringThreat: 2.6, reach: 0.03, reachThreat: 0.07 },
  air: { tracer: AMBER_CORE, trail: '240,240,240', smoke: '60,60,60', ownTrail: GREEN_CORE, head: GREEN_CORE, headEdge: GREEN, flash: '255,240,190' },
  chip: { ours: '14,70,40', lost: '90,16,10', ink: GREEN_CORE, arc: GREEN, plane: GREEN, planeDark: '4,26,14', planeInk: GREEN_CORE },
};

/** Every style's marks, by the style's name (src/ui/style.ts STYLES): "glass" wears the kit's. */
export const MARKS: Readonly<Record<string, MarkStyle>> = { kit: KIT, glass: KIT, console: CONSOLE };

/** The marks of the style in use (the first style's where there is no page, or no table for it). */
export function marksNow(): MarkStyle {
  const name = typeof document === 'undefined' ? Object.keys(STYLES)[0]! : styleNow();
  return MARKS[name] ?? KIT;
}

/** The colour a share `t` (0 to 1) of the way from `a` to `b` (each "r,g,b"). */
export function mix(a: string, b: string, t: number): string {
  const p = a.split(',').map(Number), q = b.split(',').map(Number);
  return p.map((v, k) => Math.round(v + ((q[k] ?? v) - v) * t)).join(',');
}

/** A colour "r,g,b" at strength `a`. */
export const ink = (rgb: string, a = 1): string => `rgba(${rgb},${Math.max(0, Math.min(1, a)).toFixed(2)})`;

/** The strength to draw a flat fill at so that it is SEEN at strength `a`: under the glow a fill is laid three times
 * (the blur twice, then itself: marksDefs), so it is drawn that much fainter; with no glow, as it is. */
export function faint(m: MarkStyle, a: number): number {
  return m.glow > 0 && !isLowGfx() ? 1 - (1 - Math.max(0, Math.min(1, a))) ** (1 / 3) : a;
}

/** A colour "r,g,b" as a flat fill seen at strength `a` (faint), to a thousandth. */
export const tint = (m: MarkStyle, rgb: string, a: number): string => `rgba(${rgb},${faint(m, a).toFixed(3)})`;

/** How a shape is stroked: its colour and strength, its width, its dashes, its fill (none), its ends, and how dark its
 * under-stroke is where the style has one (the style's `casingAlpha` unless given). */
export interface Paint { rgb: string; alpha?: number; width: number; dash?: string; fill?: string; cap?: 'round' | 'butt'; join?: boolean; under?: number }

/** `shape` (an SVG element without its paint: `path d="…"`, `circle cx="…" cy="…" r="…"`) stroked as `p`, on the style's
 * dark under-stroke where it has one. */
export function stroke(m: MarkStyle, shape: string, p: Paint): string {
  const a = p.alpha ?? 1, cap = p.cap ?? m.cap;
  const rest = `${p.dash ? ` stroke-dasharray="${p.dash}"` : ''}${cap ? ` stroke-linecap="${cap}"` : ''}${p.join || m.cap ? ' stroke-linejoin="round"' : ''}`;
  const under = m.casing > 0 && a > 0.02 ? `<${shape} fill="none" stroke="${ink('0,0,0', (p.under ?? m.casingAlpha) * Math.min(1, a * 1.5))}" stroke-width="${p.width + 2 * m.casing}"${rest}/>` : '';
  return `${under}<${shape} fill="${p.fill ?? 'none'}" stroke="${ink(p.rgb, a)}" stroke-width="${p.width}"${rest}/>`;
}

/** The line from `a` to `b` (screen px), stroked as `p`. */
export const line = (m: MarkStyle, a: { x: number; y: number }, b: { x: number; y: number }, p: Paint): string =>
  stroke(m, `line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}"`, p);

/** `text` at (x, y) in the style's face (its numerals' face for `digits`), `size` px, on a dark edge of strength
 * `under`. */
export function label(m: MarkStyle, x: number, y: number, text: string, p: { rgb: string; alpha?: number; size: number; anchor?: 'middle' | 'end'; under?: number; digits?: boolean }): string {
  const a = p.alpha ?? 1;
  return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}"${p.anchor ? ` text-anchor="${p.anchor}"` : ''} fill="${ink(p.rgb, a)}" stroke="${ink('0,0,0', p.under ?? a)}" stroke-width="3" paint-order="stroke" style="font:${p.digits ? 'normal' : m.weight} ${p.size}px ${p.digits ? m.digits : m.face}">${text}</text>`;
}

/** A number on a dark plate (a loss: what a pass or a call would cost), its left edge at `x`, its middle at `y`. */
export function plate(m: MarkStyle, x: number, y: number, text: string, edge: string, rgb: string): string {
  const w = 10 + 9.5 * text.length;
  return `<rect x="${x.toFixed(1)}" y="${(y - 11).toFixed(1)}" width="${w}" height="22" rx="3" fill="${ink(m.plate, 0.85)}" stroke="${ink(edge, 0.9)}"/><text x="${(x + 5).toFixed(1)}" y="${(y + 5).toFixed(1)}" fill="${ink(rgb)}" style="font:${m.weight} 15px ${m.face}">${text}</text>`;
}

/** Whether the glow and the marching are left out: the root element's `data-lowgfx` (the rule until the machine is
 * known to be strong: syncGfx). */
export const isLowGfx = (): boolean => typeof document !== 'undefined' && document.documentElement.dataset.lowgfx !== undefined;

/** The look's quality rungs of a strong machine (src/render/look/quality.ts: full shadows and the full ground). */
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
  const hatch = m.call.hatch > 0 ? `<pattern id="marks-hatch" width="${m.call.hatch}" height="${m.call.hatch}" patternUnits="userSpaceOnUse" patternTransform="rotate(135)"><line x1="0" y1="0" x2="0" y2="${m.call.hatch}" stroke="${ink(m.call.rgb, 0.7)}" stroke-width="1.4"/></pattern>` : '';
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
export function appear(m: MarkStyle, key: string, now: number = performance.now()): number {
  if (m.appearMs <= 0) return 1;
  const s = seen.get(key);
  if (!s || now - s.last > GONE_MS) {
    if (seen.size > 400) for (const [k, v] of seen) if (now - v.last > GONE_MS) seen.delete(k);
    seen.set(key, { since: now, last: now });
    return 0;
  }
  s.last = now;
  const t = Math.min(1, (now - s.since) / m.appearMs);
  return 1 - (1 - t) ** 3;
}
