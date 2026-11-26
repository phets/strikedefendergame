/**
 * The outer loop's screens, bare (a video game; OL7's placeholder): the chapter (a square tile a mission, its number
 * and three star pips, dark while not open; the currency; the offers with their prices; the stars toward the next
 * chapter) and a mission's result (each condition's glyph with its figure and target, the stars, the pay, and three
 * square controls: again, next, the chapter). Drawn from src/game/outerModel.ts only; the UI dresses them later. No
 * sentences, nothing scrolls; the result lies over the battle, held where it ended (docs/HOUSE-RULES.md 0b, 10).
 *
 * @module
 */
import type { ChapterModel, ResultModel } from '../../game/outerModel';

/** The glyph of each star condition. */
const GLYPH: Record<string, string> = { hold: '⛨', keepOut: '⛔', noLoss: '✈', aaQuick: '⌖', tempo: '⏱', thrift: '◆', multiKill: '✸' };

/** The glyph of each offer's kind. */
const KIND: Record<string, string> = { aircraft: '✈', battery: '✹', upgrade: '▲' };

const CSS = `
.outer { position: fixed; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 28px;
  background: #1d2126; color: #e8e2d0; font: 600 18px/1.2 system-ui, sans-serif; overflow: hidden; user-select: none; }
.outer .row { display: flex; gap: 16px; flex-wrap: wrap; justify-content: center; max-width: calc(100vw - 32px); }
.outer .tile { width: 112px; height: 112px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px;
  background: #3a4048; border: 3px solid #626a74; color: inherit; font: inherit; cursor: pointer; }
.outer .tile.next { border-color: #e8c25a; }
.outer .tile:disabled { opacity: 0.35; cursor: default; }
.outer .n { font-size: 34px; }
.outer .pips { letter-spacing: 3px; color: #e8c25a; }
.outer .cur { font-size: 26px; color: #e8c25a; }
.outer .line { display: flex; gap: 14px; align-items: center; font-size: 24px; }
.outer .line.met { color: #9be07a; }
.outer.over { background: rgba(20, 23, 27, 0.82); }
.outer .big { font-size: 46px; color: #e8c25a; letter-spacing: 8px; }
`;

/** The pips of `stars`: filled for each got, hollow for the others. */
const pipsOf = (stars: readonly boolean[]) => stars.map(s => (s ? '★' : '☆')).join('');

/** A fresh screen in `host`, its style once. */
function screenIn(host: HTMLElement, extra = ''): HTMLElement {
  if (!document.getElementById('outer-css')) document.head.appendChild(Object.assign(document.createElement('style'), { id: 'outer-css', textContent: CSS }));
  host.replaceChildren();
  return host.appendChild(Object.assign(document.createElement('div'), { className: `outer ${extra}` }));
}

/** A square control with `html` inside, calling `act` when pressed (none: dark). */
function tile(row: HTMLElement, html: string, act?: () => void, extra = ''): HTMLButtonElement {
  const b = row.appendChild(Object.assign(document.createElement('button'), { className: `tile ${extra}`, innerHTML: html, disabled: !act }));
  if (act) b.addEventListener('click', act);
  return b;
}

/** A row in `screen`. */
const rowIn = (screen: HTMLElement, extra = '') => screen.appendChild(Object.assign(document.createElement('div'), { className: `row ${extra}` }));

/** The chapter screen of `m` in `host`: `play` with a mission's id, `buy` with an offer's. */
export function chapterScreen(host: HTMLElement, m: ChapterModel, play: (id: string) => void, buy: (id: string) => void): void {
  const s = screenIn(host);
  s.appendChild(Object.assign(document.createElement('div'), { className: 'cur', textContent: `◆ ${m.currency}` }));
  const missions = rowIn(s);
  for (const t of m.missions) tile(missions, `<span class="n">${t.n}</span><span class="pips">${pipsOf(t.stars)}</span>`, t.isOpen ? () => play(t.id) : undefined, t.isNext ? 'next' : '');
  const offers = rowIn(s);
  for (const o of m.offers) tile(offers, `<span class="n">${KIND[o.kind] ?? '?'}</span><span>${o.id.toUpperCase()}</span><span>${o.isHad ? '✓' : `◆ ${o.price}`}</span>`, o.canBuy ? () => buy(o.id) : undefined);
  if (m.next) s.appendChild(Object.assign(document.createElement('div'), { className: 'line', textContent: `★ ${m.next.stars} / ${m.next.need} ${m.next.isOpen ? '▶' : '▷'}` }));
}

/** The result screen of `r` in `host`: `again`, `next` (dark without a next mission) and `chapter`. */
export function resultScreen(host: HTMLElement, r: ResultModel, again: () => void, next: (() => void) | undefined, chapter: () => void): void {
  const s = screenIn(host, 'over');
  s.appendChild(Object.assign(document.createElement('div'), { className: 'big', textContent: pipsOf(r.stars) }));
  for (const c of r.conditions) {
    s.appendChild(Object.assign(document.createElement('div'), { className: `line ${c.isStar ? 'met' : ''}`, textContent: `${GLYPH[c.is] ?? '?'} ${c.figure} / ${c.target} ${c.isStar ? '★' : '☆'}` }));
  }
  s.appendChild(Object.assign(document.createElement('div'), { className: 'cur', textContent: `+${r.pay} ◆ ${r.currency}` }));
  const controls = rowIn(s);
  tile(controls, '<span class="n">↻</span>', again);
  tile(controls, '<span class="n">▶</span>', next);
  tile(controls, '<span class="n">▦</span>', chapter);
}
