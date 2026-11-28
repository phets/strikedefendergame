/**
 * The next wave's board, its face (a video game; the owner's pick from the playtest of 2026-11-28, Gameplay's board B,
 * "done to AAA standards": only the threat stands out). Its size carries meaning: a board with air defence in the wave
 * stands wide, one of armour only half as wide.
 *
 * - **The air defence** first and large: guns (amber) before launchers (violet), the more numerous first, each painted
 *   in its colour under its reach as a dashed half-ring (a gun's short dashes, a missile's long), its count beside it
 *   when more than one. At most three slots; a fourth type shares the last as a stacked pair.
 * - **The armour** after it, one small red silhouette (its most numerous type, 40 % of the air defence's height) with
 *   its count stencilled just over it. A wave of armour only gives it the field.
 * - **Motion:** each air-defence silhouette flashes once as the board swings up (staggered); its reach pulses in the
 *   wave's last seconds. The swing and the fold are the stand's (src/ui/waveEntry.ts).
 *
 * The ZSU-23-4's and the SA-9's silhouettes are drawn here, their tells exaggerated so the type reads at a glance (the
 * four steep barrels and the dish; the four wheels and the raised launcher box); the others are the portraits'
 * (src/render/cards/portraits.ts). Drawing only: the rules decide the wave.
 *
 * @module
 */
import { portraitOf } from '../render/cards/portraits';
import { marksNow } from './marks';

/** One type in the wave: its id, how many, its air defence's kind (null: armour). */
export interface Count { type: string; n: number; kind: 'gun' | 'missile' | null }

/** The board's size on the screen at 1080 px high: its height; its width with air defence (one slot), each further
 * slot's, at most; its width with armour only. */
export const SIZE = { h: 100, aa: 140, perSlot: 20, most: 180, armour: 70 } as const;

/** What the board shows and how wide it stands: its air-defence slots (one type each, the last perhaps a pair), the
 * armour's lead type and total, its width at 1080 px high. */
export interface Layout { slots: Count[][]; armour: { type: string; n: number } | null; wPx: number }

/** The board's layout for the wave's `counts`. */
export function layoutOf(counts: readonly Count[]): Layout {
  const aa = counts.filter(c => c.kind).sort((a, b) => (a.kind === b.kind ? b.n - a.n : a.kind === 'gun' ? -1 : 1));
  const slots = aa.slice(0, 3).map(c => [c]);
  if (aa.length > 3) slots[2]!.push(...aa.slice(3));
  const rest = counts.filter(c => !c.kind), total = rest.reduce((n, c) => n + c.n, 0), lead = [...rest].sort((a, b) => b.n - a.n)[0];
  const wPx = slots.length ? Math.min(SIZE.most, SIZE.aa + SIZE.perSlot * (slots.length - 1)) : SIZE.armour;
  return { slots, armour: lead ? { type: lead.type, n: total } : null, wPx };
}

/** The colours of the wave's kinds, as the world's marks have them in the style in use (src/ui/marks.ts): the gun's
 * amber, the missile's violet, the armour's red. */
export function tones(): Record<'gun' | 'missile' | 'armour', string> {
  const e = marksNow().enemy;
  return { gun: `rgb(${e.gun})`, missile: `rgb(${e.missile})`, armour: `rgb(${e.rgb})` };
}

/** The flood filters that paint a portrait in a kind's colour (`wave-gun`, `wave-missile`, `wave-armour`), and white
 * (`wave-flash`), for the page's <defs>. */
export function boardFilters(): string {
  const t = tones(), flood = (id: string, colour: string) => `<filter id="wave-${id}"><feFlood flood-color="${colour}"/><feComposite in2="SourceAlpha" operator="in"/></filter>`;
  return flood('gun', t.gun) + flood('missile', t.missile) + flood('armour', t.armour) + flood('flash', '#fff6e0');
}

/** The ZSU-23-4 and the SA-9 side-on in a 100 × 60 box, nose right, their tells exaggerated about one and a half
 * times: the gun's four barrels raised steeply and its radar dish; the launcher's four wheels and its tube box. */
const DRAWN: Readonly<Record<string, string>> = {
  zsu234: '<rect x="4" y="46" width="88" height="12" rx="6"/><path d="M6 46 L11 34 H87 L94 46 Z"/><path d="M27 34 L30 20 H69 L74 34 Z"/>'
    + '<g stroke-width="3.2" stroke-linecap="round" fill="none"><path d="M63 23 L84 1"/><path d="M67 24 L88 2"/><path d="M65 27 L86 5"/><path d="M69 28 L90 6"/></g>'
    + '<path d="M35 20 L33 11" stroke-width="2.4" fill="none"/><ellipse cx="31" cy="8" rx="11" ry="4.5" transform="rotate(-18 31 8)"/>',
  sa9: '<path d="M5 41 L14 27 H79 L95 37 L93 45 H7 Z"/><g><circle cx="19" cy="49" r="7.5"/><circle cx="35" cy="50" r="7.5"/><circle cx="63" cy="50" r="7.5"/><circle cx="80" cy="49" r="7.5"/></g>'
    + '<path d="M47 27 L49 17" stroke-width="3" fill="none"/><g transform="rotate(-30 49 16)"><rect x="25" y="6" width="50" height="14" rx="2"/>'
    + '<g stroke-width="1.4" fill="none" stroke-opacity=".6"><path d="M25 9.5 H75"/><path d="M25 13 H75"/><path d="M25 16.5 H75"/></g></g>',
};

/** A vehicle's silhouette in the box (x, y, w, h), painted in `colour` (its portrait flooded by `filter` when it isn't
 * drawn here), white over it at `flash` (0 to 1). */
function silhouette(type: string, x: number, y: number, w: number, h: number, colour: string, filter: string, flash: number): string {
  const drawn = DRAWN[type];
  if (drawn) {
    const k = Math.min(w / 100, h / 60), ox = x + (w - 100 * k) / 2, oy = y + (h - 60 * k);
    const shape = (fill: string, opacity = 1) => `<g transform="translate(${ox.toFixed(1)},${oy.toFixed(1)}) scale(${k.toFixed(4)})" fill="${fill}" stroke="${fill}" opacity="${opacity.toFixed(2)}">${drawn}</g>`;
    // (A dark edge under the paint: the silhouette reads as a stencilled plate on any ground.)
    return `<g transform="translate(${ox.toFixed(1)},${(oy + 1.5 * k).toFixed(1)}) scale(${k.toFixed(4)})" fill="#120806" stroke="#120806" stroke-width="3" opacity=".7">${drawn}</g>`
      + shape(colour) + (flash > 0 ? shape('#fff6e0', flash * 0.85) : '');
  }
  const url = portraitOf(type);
  if (!url) return '';
  const img = (f: string, opacity = 1) => `<image href="${url}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" filter="url(#wave-${f})" opacity="${opacity.toFixed(2)}" preserveAspectRatio="xMidYMax meet"/>`;
  return img(filter) + (flash > 0 ? img('flash', flash * 0.85) : '');
}

/** How the board moves now: seconds since it swung up (`shown`), the wave's seconds to come (`inS`), the rim's beat
 * (0 to 1). */
export interface BoardTime { shown: number; inS: number; beat: number }

/** The flash of the air-defence slot `k`, 0 to 1: once each, as the board settles, 80 ms after the one before. */
const flashOf = (k: number, shown: number): number => { const u = (shown - 0.35 - 0.08 * k) / 0.16; return u > 0 && u < 1 ? Math.sin(u * Math.PI) : 0; };

/** The wave's mix in a `w` × `h` field at (x, y) (Layout), `font` its stencil's face ({px} its size), at `t`. */
export function mixSvg(x: number, y: number, w: number, h: number, l: Layout, font: string, t: BoardTime): string {
  const tone = tones(), n = l.slots.length, aaW = n ? (l.armour ? (w * n) / (n + 0.62) : w) / n : 0;
  const stencil = (tx: number, ty: number, size: number, fill: string, s: string, anchor = 'middle') => `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="${anchor}" fill="${fill}" stroke="#120806" stroke-width="${(size * 0.06).toFixed(1)}" paint-order="stroke" style="font:${font.replace('{px}', String(Math.round(size)))}">${s}</text>`;
  // (The reach pulses in the wave's last five seconds.)
  const pulse = t.inS < 5 ? 0.55 + 0.45 * t.beat : 1;
  let svg = '';
  l.slots.forEach((slot, k) => {
    const cx = x + aaW * (k + 0.5), r = Math.min(aaW * 0.47, h * 0.52), base = y + h * 0.95, flash = flashOf(k, t.shown);
    const pair = slot.length > 1, sh = pair ? h * 0.36 : h * 0.6;
    slot.forEach((c, j) => {
      const colour = tone[c.kind!], top = pair ? base - sh * (2 - j) : base - sh;
      if (j === 0) svg += `<path d="M${(cx - r).toFixed(1)},${base.toFixed(1)} A${r.toFixed(1)},${r.toFixed(1)} 0 0 1 ${(cx + r).toFixed(1)},${base.toFixed(1)}" fill="none" stroke="${colour}" stroke-opacity="${pulse.toFixed(2)}" stroke-width="${(h * 0.04 * (t.inS < 5 ? 0.85 + 0.3 * t.beat : 1)).toFixed(1)}" stroke-linecap="round" stroke-dasharray="${c.kind === 'gun' ? `${h * 0.03} ${h * 0.05}` : `${h * 0.1} ${h * 0.05}`}"/>`;
      svg += silhouette(c.type, cx - r * 0.86, top, r * 1.72, sh, colour, c.kind!, flash);
      if (c.n > 1) svg += stencil(cx + r * 0.98, top + sh * 0.42, h * 0.26, colour, `${c.n}`, 'start');
    });
  });
  if (l.armour) {
    // (Its count stencilled just over its silhouette: the two read as one.)
    const ax = x + aaW * n, aw = x + w - ax, cx = ax + aw / 2, alone = !n, sh = alone ? h * 0.5 : h * 0.6 * 0.4, sw = Math.min(aw * 0.86, sh * 2.6);
    svg += silhouette(l.armour.type, cx - sw / 2, y + h * 0.95 - sh, sw, sh, tone.armour, 'armour', 0);
    svg += stencil(cx, y + h * 0.95 - sh - h * 0.05, h * (alone ? 0.34 : 0.3), tone.armour, `${l.armour.n}`);
  }
  return svg;
}
