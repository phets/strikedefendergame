/**
 * The money loop on screen, with no sentences (docs/HOUSE-RULES.md 0b):
 *
 * - the money, always in view at the top right: the kit's counter (src/ui/kit.ts), counting up, flaring when a sum
 *   arrives (the wave's number is on the stopwatch's sub-dial, src/ui/stopwatch.ts);
 * - each sum earned rising from where it was earned (a wreck, or the position for a wave's bonus) and fading;
 * - (the shop is the request tray, src/ui/tray.ts);
 * - the next wave at the map's edge where it will come in: an icon for each vehicle type with its count, and the
 *   seconds until it comes.
 *
 * @module
 */
import { catchBox } from './pane';
import type { HudModel } from '../game/hudModel';
import sheet from './gauges.css?inline';
import currencyGlyph from './glyphs/currency.svg?raw';
import { useKit } from './kit';

/** Seconds as m:ss. */
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

/** What drawing the money loop needs of the page. */
export interface EconomyContext {
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  heightAt(x: number, y: number): number;
  view(): { w: number; h: number };
}

/** How long a sum earned rises, s. */
const RISE_S = 2.5;

/** A vehicle type's icon (the gun and the missile launcher in their rings' colours, a tank plain). */
function typeIcon(type: string): string {
  const colour = type === 'zsu234' ? '#ffaa28' : type === 'sa9' ? '#be6eff' : '#d03a2a';
  const body = type === 'zsu234' || type === 'sa9' ? `<path d="M7 1L13 7L7 13L1 7Z" fill="${colour}" stroke="#000"/>` : `<rect x="1" y="4" width="12" height="7" rx="1" fill="${colour}" stroke="#000"/><rect x="5" y="2" width="5" height="4" fill="${colour}" stroke="#000"/>`;
  return `<svg width="14" height="14" viewBox="0 0 14 14">${body}</svg>`;
}

/** How fast the counter's numerals close on the money, as the share of the gap left after a second. */
const LEFT_AFTER_1S = 1e-4;

/** The number the counter shows next: `shown` moved toward `money` over `dt` s (most of the way in a quarter of a
 * second, never less than one unit a step, never past it). */
export function countToward(shown: number, money: number, dt: number): number {
  const gap = money - shown;
  if (Math.abs(gap) < 1) return money;
  const step = gap * (1 - LEFT_AFTER_1S ** dt);
  return shown + (Math.abs(step) < 1 ? Math.sign(gap) : step);
}

/** How long a sum risen from the counter stays, ms, and the flare of the numerals, ms. */
const SUM_MS = 900, FLARE_MS = 250;

/** The money counter in `host` (top right): green phosphor numerals on glass, counting up to the money; a sum
 * arriving flares them and rises from the counter. */
export function economyPanel(host: HTMLElement) {
  host.className = 'economy';
  useKit(host, { id: 'kit-gauges-sheet', sheet });
  host.innerHTML = `<div class="counter kit-frame kit-glass"><span class="sign">${currencyGlyph}</span><span class="digits"><span class="ghost">88888</span><span class="cash"></span></span></div>`;
  // Every press on the counter is the counter's (none reaches the map).
  host.addEventListener('pointerdown', e => e.stopPropagation());
  const counter = host.querySelector<HTMLElement>('.counter')!, cash = host.querySelector<HTMLElement>('.cash')!;
  let shown: number | null = null, target = 0, last = performance.now(), flare = 0;
  return {
    /** The money now (the panels' model): the numerals count toward it; a rise flares them and shows its sum. */
    update(m: Pick<HudModel, 'money'>) {
      const now = performance.now(), money = Math.floor(m.money), gain = money - target;
      if (shown !== null && gain > 0) {
        counter.classList.remove('gain');
        void counter.offsetWidth;
        counter.classList.add('gain');
        clearTimeout(flare);
        flare = window.setTimeout(() => counter.classList.remove('gain'), FLARE_MS);
        const sum = host.appendChild(Object.assign(document.createElement('div'), { className: 'sum', textContent: `+${gain}` }));
        setTimeout(() => sum.remove(), SUM_MS);
      }
      target = money;
      const next = shown === null ? money : Math.round(countToward(shown, money, Math.min(0.25, (now - last) / 1000)));
      last = now;
      if (next !== shown) { shown = next; cash.textContent = `${next}`; }
    },
  };
}

/** The sums earned rising from where they were earned, and the next wave at the map's edge, as SVG for this frame. */
export function economySvg(c: EconomyContext, s: {
  time: number;
  earned: readonly { x: number; y: number; amount: number; t: number }[];
  next: { at: { x: number; y: number }; inS: number; mix: string[] } | null;
  inPlay?: readonly { wave: number; at: { x: number; y: number }; type: string; left: number }[];
}): string {
  let svg = '';
  for (const e of s.earned) {
    const age = s.time - e.t;
    if (age < 0 || age > RISE_S) continue;
    const q = c.project({ x: e.x, y: e.y, z: c.heightAt(e.x, e.y) + 10 });
    if (!q.isVisible) continue;
    const fade = 1 - age / RISE_S, y = q.y - 20 - 40 * (age / RISE_S);
    svg += `<text x="${q.x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" fill="rgba(140,230,120,${fade.toFixed(2)})" stroke="rgba(0,0,0,${(0.8 * fade).toFixed(2)})" stroke-width="3" paint-order="stroke" style="font:bold 16px monospace">+${e.amount}</text>`;
  }
  // A wave in play whose lead is out of view: a chip at the screen's edge pointing to it, with how many still run, held
  // on that wave until it is beaten (so a wave on another road than the next one's is never lost from sight).
  const { w: vw, h: vh } = c.view();
  for (const p of s.inPlay ?? []) {
    const q = c.project({ x: p.at.x, y: p.at.y, z: c.heightAt(p.at.x, p.at.y) });
    if (q.isVisible && q.x >= 0 && q.x <= vw && q.y >= 0 && q.y <= vh) continue;
    let dx = q.x - vw / 2, dy = q.y - vh / 2;
    if (!q.isVisible) { dx = -dx; dy = -dy; }
    const m = 40, k = Math.min((vw / 2 - m) / Math.max(1e-6, Math.abs(dx)), (vh / 2 - m) / Math.max(1e-6, Math.abs(dy)));
    const x = vw / 2 + dx * k, y = vh / 2 + dy * k, a = Math.atan2(dy, dx), r = 17;
    svg += `<g class="pane">${catchBox(x, y, r + 11)}<polygon points="${(x + Math.cos(a) * (r + 11)).toFixed(1)},${(y + Math.sin(a) * (r + 11)).toFixed(1)} ${(x + Math.cos(a + 0.5) * r).toFixed(1)},${(y + Math.sin(a + 0.5) * r).toFixed(1)} ${(x + Math.cos(a - 0.5) * r).toFixed(1)},${(y + Math.sin(a - 0.5) * r).toFixed(1)}" fill="#d03a2a"/>`
      + `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="rgba(40,8,6,0.9)" stroke="#d03a2a" stroke-width="2"/>`
      + `<g transform="translate(${(x - 13).toFixed(1)},${(y - 7).toFixed(1)})">${typeIcon(p.type)}</g>`
      + `<text x="${(x + 8).toFixed(1)}" y="${(y + 12).toFixed(1)}" fill="#f0d0c8" style="font:bold 11px monospace">${p.left}</text></g>`;
  }
  if (s.next) {
    // Where the wave will come in, held inside the screen's edge.
    const { w, h } = c.view(), m = 60, q = c.project({ x: s.next.at.x, y: s.next.at.y, z: c.heightAt(s.next.at.x, s.next.at.y) });
    let x = q.x, y = q.y;
    if (!q.isVisible || x < m || x > w - m || y < m || y > h - m) {
      let dx = q.x - w / 2, dy = q.y - h / 2;
      if (!q.isVisible) { dx = -dx; dy = -dy; }
      const k = Math.min((w / 2 - m) / Math.max(1e-6, Math.abs(dx)), (h / 2 - m) / Math.max(1e-6, Math.abs(dy)));
      x = w / 2 + dx * k; y = h / 2 + dy * k;
    }
    const counts = new Map<string, number>();
    for (const t of s.next.mix) counts.set(t, (counts.get(t) ?? 0) + 1);
    const rows = [...counts], wd = 58 + rows.length * 38;
    svg += `<g class="pane" transform="translate(${(x - wd / 2).toFixed(1)},${(y - 16).toFixed(1)})"><rect width="${wd}" height="32" rx="5" fill="rgba(40,8,6,0.85)" stroke="#d03a2a" stroke-width="1.5"/>`
      + rows.map(([t, n], k) => `<g transform="translate(${8 + k * 38},9)">${typeIcon(t)}<text x="17" y="11" fill="#f0d0c8" style="font:bold 12px monospace">${n}</text></g>`).join('')
      + `<text x="${wd - 46}" y="21" fill="#ffb0a0" style="font:bold 13px monospace">${mmss(s.next.inS)}</text></g>`;
  }
  return svg;
}
