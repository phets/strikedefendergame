/**
 * The prepared spots for our ground units on the overlay (a video game's HUD; src/rules/ground.ts), with no words
 * (docs/HOUSE-RULES.md 0b): an empty spot a hollow square on the ground that takes a press (a pane; in the console's
 * style a dashed diamond on the ground with a drop line to a caret, src/ui/marks.ts). Pressed, it is
 * picked, lit, and its choices stand up on the ground either side of it (the lead, 2026-11-26: "pressing an empty
 * prepared spot shows its two choices AT the spot in the scene"): a board for each unit that fits it, in the scene's
 * perspective, leaning back with its face turned up to the camera, with the unit's portrait (src/render/cards/portraits.ts) and its price
 * stamped under it, rising out of the ground as the spot is picked; a press on a board buys that unit there (the
 * page's `data-buy`), one it cannot afford dimmed and grey. A unit on its way, a dashed square with its seconds; a unit
 * standing, a small square with its hit points as a bar. The 3D look (the cerise recognition panels, the units'
 * models) is the picture's; this is the press target and the state.
 *
 * @module
 */
import type { XY } from '../rules/pattern';
import { portraitOf } from '../render/cards/portraits';
import { bezel, CONSOLE, consoleDefs, isConsole, scanLines, segments } from './consoleBoard';
import { appear, ink, label, line, marksNow, stroke, tint, type MarkStyle } from './marks';

/** What drawing the spots needs of the page: the camera's heading (rad, clockwise from north) and the view's size
 * among it. */
export interface SpotsContext {
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  heightAt(x: number, y: number): number;
  az(): number;
  view(): { w: number; h: number };
}

/** A unit the picked spot can take: its row's id, its model's id, its price and whether it can be bought now. */
export interface SpotChoice { row: string; model: string; price: number; isAffordable: boolean }

/** One spot as the overlay shows it: its id and place, whether it is picked (and for how long, s, by the page's clock)
 * with its choices, and its unit, if any (its health as a share, and its seconds to arrive while on its way). */
export interface SpotView { id: string; at: XY; isPicked: boolean; pickedFor?: number; choices?: readonly SpotChoice[]; unit: { health: number; inS: number } | null }

/** The half-size of a spot's square on the screen, px (its press, in every style), and a diamond's reach from its centre. */
const HALF = 11, DIAMOND = 21;
/** A choice's board: its width on the screen at 1080 px high (px; in the scene's perspective, so a little more or
 * less), how far it leans back from the upright, away from the camera (rad), the gap between two boards over a board's width, the time it
 * takes to rise out of the ground (s). */
const CHOICE = { px: 150, lean: 0.55, gap: 0.7, rise: 0.22 } as const;
/** The board's drawing in its own frame, units: its width and height, the portrait's height (512 × 320) over the
 * price strip. */
const BOARD = { w: 512, h: 420, portrait: 320 } as const;

/** The picked spot's choices' boards as SVG for this frame (the page draws them under the marks, outside the marks'
 * glow: they have their own look). */
export function spotBoardsSvg(c: SpotsContext, spots: readonly SpotView[]): string {
  let svg = '';
  for (const sp of spots) if (!sp.unit && sp.isPicked && sp.choices?.length && c.project({ x: sp.at.x, y: sp.at.y, z: c.heightAt(sp.at.x, sp.at.y) }).isVisible) svg += choicesSvg(c, sp);
  return svg;
}

/** The spots' marks as SVG for this frame, in the look of the style in use (src/ui/marks.ts). */
export function spotsSvg(c: SpotsContext, spots: readonly SpotView[]): string {
  const m = marksNow(), t = m.spot;
  let svg = '';
  for (const sp of spots) {
    const q = c.project({ x: sp.at.x, y: sp.at.y, z: c.heightAt(sp.at.x, sp.at.y) });
    if (!q.isVisible) continue;
    const box = `x="${(q.x - HALF).toFixed(1)}" y="${(q.y - HALF).toFixed(1)}" width="${2 * HALF}" height="${2 * HALF}"`;
    if (!sp.unit) {
      // Empty: a mark to press (lit when picked). The press is the square's in every style; a diamond is drawn beside
      // it, not in it, so it takes none.
      const plus = `path d="M${q.x.toFixed(1)} ${(q.y - 5).toFixed(1)}V${(q.y + 5).toFixed(1)}M${(q.x - 5).toFixed(1)} ${q.y.toFixed(1)}H${(q.x + 5).toFixed(1)}"`;
      if (t.shape === 'diamond') svg += `<g class="pane" data-spot="${sp.id}"><rect ${box} fill="none"/></g>` + diamondSvg(m, c, sp, q, plus);
      else svg += `<g class="pane" data-spot="${sp.id}">${stroke(m, `rect ${box} rx="2"`, { rgb: t.empty, alpha: sp.isPicked ? 1 : 0.7, width: t.edge, fill: ink(t.empty, sp.isPicked ? t.fillPicked : t.fill) })}${stroke(m, plus, { rgb: t.empty, alpha: 0.8, width: 1.5 })}</g>`;
    } else if (sp.unit.inS > 0) {
      // On its way: dashed, its seconds.
      const s = Math.ceil(sp.unit.inS);
      svg += stroke(m, `rect ${box} rx="2"`, { rgb: t.coming, alpha: 0.9, width: t.edge, dash: '4 3' }) + label(m, q.x + HALF + 4, q.y + 5, `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, { rgb: t.coming, size: 12, under: 0.6 });
    } else {
      // Standing: its health as a bar under it.
      const w = 2 * HALF, h = Math.max(0, Math.min(1, sp.unit.health));
      svg += `<rect x="${(q.x - HALF).toFixed(1)}" y="${(q.y + HALF + 3).toFixed(1)}" width="${w}" height="4" fill="${ink(m.plate, 0.8)}"/><rect x="${(q.x - HALF).toFixed(1)}" y="${(q.y + HALF + 3).toFixed(1)}" width="${(w * h).toFixed(1)}" height="4" fill="${ink(h > 0.5 ? t.good : h > 0.25 ? t.low : t.bad)}"/>`;
    }
  }
  return svg;
}

/** An empty spot as a diamond on the ground (a square seen corner-on, a fixed size on the screen): its corners solid,
 * its sides dashed, the plus at its centre, and a dashed drop line up to a caret, so it is found from far. Picked, it
 * is lit. It appears, and lights, over the style's time. */
function diamondSvg(m: MarkStyle, c: SpotsContext, sp: SpotView, q: { x: number; y: number }, plus: string): string {
  const t = m.spot, z = c.heightAt(sp.at.x, sp.at.y), az = c.az(), a = appear(m, `spot ${sp.id}`), lit = appear(m, `spot ${sp.id} ${sp.isPicked}`);
  const right = { x: Math.cos(az), y: -Math.sin(az) }, away = { x: Math.sin(az), y: Math.cos(az) };
  const ten = c.project({ x: sp.at.x + right.x * 10, y: sp.at.y + right.y * 10, z }), mpp = 10 / Math.max(1, Math.hypot(ten.x - q.x, ten.y - q.y));
  // Its corners: right, away, left, toward the camera; DIAMOND px from the centre across the view.
  const r = DIAMOND * mpp * (1.3 - 0.3 * a);
  const corner = (k: number) => { const u = [1, 0, -1, 0][k % 4]!, v = [0, 1, 0, -1][k % 4]!, x = sp.at.x + (right.x * u + away.x * v) * r, y = sp.at.y + (right.y * u + away.y * v) * r; return c.project({ x, y, z: c.heightAt(x, y) }); };
  const pts = [0, 1, 2, 3].map(corner), f = (p: { x: number; y: number }) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
  // A corner bracket: a third of the way along each side from the corner.
  const toward = (p: { x: number; y: number }, o: { x: number; y: number }) => ({ x: p.x + (o.x - p.x) * 0.3, y: p.y + (o.y - p.y) * 0.3 });
  const brackets = pts.map((p, k) => `M${f(toward(p, pts[(k + 3) % 4]!))}L${f(p)}L${f(toward(p, pts[(k + 1) % 4]!))}`).join('');
  const picked = sp.isPicked ? lit : 0, top = q.y - 46;
  return `<g opacity="${a.toFixed(2)}">`
    + stroke(m, `path d="M${pts.map(f).join('L')}Z"`, { rgb: t.empty, alpha: 0.75 + 0.25 * picked, width: 1.1, dash: sp.isPicked ? undefined : t.dash, fill: tint(m, sp.isPicked ? t.empty : '0,30,12', t.fill + (t.fillPicked - t.fill) * picked) })
    + stroke(m, `path d="${brackets}"`, { rgb: t.empty, width: t.edge })
    + stroke(m, plus, { rgb: t.empty, width: t.edge })
    + line(m, { x: q.x, y: q.y - 9 }, { x: q.x, y: top + 14 }, { rgb: t.empty, width: 1.4, dash: '4 4' })
    + stroke(m, `path d="M${q.x - 8},${top}h16l-8,12z"`, { rgb: t.empty, width: 1.6, fill: ink(t.empty, 0.85), join: true })
    + '</g>';
}

/** The picked spot `sp`'s choices: a board for each, standing on the ground either side of it. */
function choicesSvg(c: SpotsContext, sp: SpotView): string {
  const z = c.heightAt(sp.at.x, sp.at.y), at = c.project({ x: sp.at.x, y: sp.at.y, z });
  // Across the view and away from the camera on the ground; the metres a pixel covers at the spot, across the view.
  const az = c.az(), right = { x: Math.cos(az), y: -Math.sin(az) }, away = { x: Math.sin(az), y: Math.cos(az) };
  const ten = c.project({ x: sp.at.x + right.x * 10, y: sp.at.y + right.y * 10, z });
  const mpp = 10 / Math.max(1, Math.hypot(ten.x - at.x, ten.y - at.y));
  const w = CHOICE.px * (c.view().h / 1080) * mpp, h = (w * BOARD.h) / BOARD.w;
  const lift = 1 - (1 - Math.min(1, (sp.pickedFor ?? 1) / CHOICE.rise)) ** 3;
  if (lift < 0.02) return '';
  const n = sp.choices!.length;
  let svg = '';
  sp.choices!.forEach((ch, k) => {
    // Its middle along the view's right: the boards either side of the spot (a lone one beside it), its square between.
    const off = n === 1 ? w * (0.5 + CHOICE.gap / 2) : (k - (n - 1) / 2) * w * (1 + CHOICE.gap);
    const mx = sp.at.x + right.x * off, my = sp.at.y + right.y * off;
    const bl = { x: mx - (right.x * w) / 2, y: my - (right.y * w) / 2 }, br = { x: mx + (right.x * w) / 2, y: my + (right.y * w) / 2 };
    // Its top leaning back, away from the camera (its face turned up to it), rising as the spot is picked.
    const up = h * lift, back = Math.sin(CHOICE.lean) * up, tall = Math.cos(CHOICE.lean) * up;
    const g = (p: XY, dz: number, dt: number) => c.project({ x: p.x + away.x * dt, y: p.y + away.y * dt, z: c.heightAt(p.x, p.y) + dz });
    const pbl = g(bl, 0, 0), pbr = g(br, 0, 0), ptl = g(bl, tall, back);
    if (!pbl.isVisible || !pbr.isVisible || !ptl.isVisible) return;
    // Its shadow on the ground behind it (the sun over the camera's shoulder), soft, growing as it rises.
    const s1 = g(br, 0, back + up * 0.5), s0 = g(bl, 0, back + up * 0.5);
    svg += `<polygon points="${[pbl, pbr, s1, s0].map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}" fill="rgba(8,10,6,${(0.38 * lift).toFixed(2)})" filter="url(#spot-soft)"/>`;
    // The board's frame onto the screen: an affine map (the scene's perspective over a board's few metres).
    const m = [(pbr.x - pbl.x) / BOARD.w, (pbr.y - pbl.y) / BOARD.w, (pbl.x - ptl.x) / BOARD.h, (pbl.y - ptl.y) / BOARD.h, ptl.x, ptl.y].map(v => v.toFixed(4)).join(' ');
    svg += boardSvg(ch, m);
  });
  // The grey of a board that cannot be bought; the shadows' softness.
  return `<defs><filter id="spot-dim"><feColorMatrix type="saturate" values="0.1"/></filter><filter id="spot-soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="4"/></filter></defs>${isConsole() ? consoleDefs() : ''}${svg}`;
}

/** One choice's board, drawn in its own frame and laid onto the screen by `matrix`. */
function boardSvg(ch: SpotChoice, matrix: string): string {
  const url = portraitOf(ch.model), isLit = ch.isAffordable;
  if (isConsole()) return consoleBoardSvg(ch, matrix, url);
  return `<g class="pane spot-choice" data-buy="${ch.row}" transform="matrix(${matrix})"${isLit ? '' : ' filter="url(#spot-dim)" opacity="0.72"'}>`
    // Its thickness (a darker slab behind it, down and to the side), its worn olive plate with a rim lit when it can be
    // bought, the portrait's darker field.
    + `<rect x="10" y="14" width="${BOARD.w}" height="${BOARD.h}" rx="14" fill="#14160f"/>`
    + `<rect width="${BOARD.w}" height="${BOARD.h}" rx="14" fill="#2b3022" stroke="${isLit ? '#ffd24a' : '#6b6b5e'}" stroke-width="8"/>`
    + `<rect x="16" y="16" width="${BOARD.w - 32}" height="${BOARD.portrait - 16}" rx="6" fill="#4a5642"/>`
    + (url ? `<image href="${url}" x="8" y="8" width="${BOARD.w - 16}" height="${BOARD.portrait - 4}" preserveAspectRatio="xMidYMid meet"/>` : '')
    // The price stamped on a paper strip.
    + `<rect x="16" y="${BOARD.portrait + 8}" width="${BOARD.w - 32}" height="${BOARD.h - BOARD.portrait - 24}" rx="6" fill="${isLit ? '#e8dcb8' : '#8f8a7a'}"/>`
    + `<text x="${BOARD.w / 2}" y="${BOARD.portrait + (BOARD.h - BOARD.portrait) / 2 + 22}" text-anchor="middle" fill="${isLit ? '#1d1f16' : '#5a1a14'}" style="font:bold 64px monospace">$${ch.price}</text>`
    + '</g>';
}

/** One choice's board as a console module (the `console` style, src/ui/consoleBoard.ts): a dark bezel, the unit a
 * phosphor green picture on dark glass, its price amber in a seven-segment window; too dear, the price red and the
 * glass dark. */
function consoleBoardSvg(ch: SpotChoice, matrix: string, url: string | undefined): string {
  const isLit = ch.isAffordable, inset = 20, glassH = BOARD.portrait - inset;
  return `<g class="pane spot-choice" data-buy="${ch.row}" transform="matrix(${matrix})">${bezel(BOARD.w, BOARD.h, inset, isLit ? CONSOLE.green : undefined)}`
    + (url ? `<image href="${url}" x="${inset + 6}" y="${inset + 6}" width="${BOARD.w - 2 * inset - 12}" height="${glassH - 12}" preserveAspectRatio="xMidYMid meet" filter="url(#con-phos)" opacity="${isLit ? 1 : 0.35}"/>` : '')
    + scanLines(inset, inset, BOARD.w - 2 * inset, glassH)
    + segments(inset + 40, BOARD.portrait + 10, BOARD.w - 2 * inset - 80, BOARD.h - BOARD.portrait - 30, String(ch.price), isLit ? CONSOLE.amber : CONSOLE.red)
    + `<circle cx="${BOARD.w - inset - 14}" cy="${inset + 14}" r="9" fill="${isLit ? CONSOLE.green : CONSOLE.red}"/>`
    + '</g>';
}
