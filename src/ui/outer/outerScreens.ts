/**
 * The screens between missions (a video game; OL7 dressed): a briefing table in a field tent, 1985, under a lamp, made
 * of the field kit's things (src/ui/kit.ts) with DOM, CSS and plate images only (src/ui/outer/outer.css).
 *
 * - The chapter: a paper map with each mission a paper tag pinned at its place (its number and star pips; a blue pin
 *   once open, a cerise pin and a grease-pencil ring for the one picked, a grey pin and a padlock while locked), the
 *   route pencilled between the open ones; a clipped tally card of the chapter's stars (a red line and a padlock where
 *   the next chapter opens, and the next place as a folded map, when there is one); the currency in green numerals on
 *   display glass; the offers along the near edge (an aircraft or a battery a metal card with its portrait, an upgrade
 *   a paper card), each with its price on a hanging tag (red on a dimmed card when too dear; gone, with a green tick
 *   stamped, once bought); and a rubber cap that plays the mission picked. A press on a tag picks it, a second press
 *   or the cap plays it, and so does its number key (the tag on the cap shows it).
 * - The result: a clipboard sheet with a green or red stamp, the stars stamped one after another, a pictogram under
 *   each (the first star is the win; the others the mission's conditions, ticked or crossed; dimmed on a loss), the pay counted up on glass, and rubber caps: again, next (when there is a next
 *   mission), the chapter.
 *
 * Drawn from src/game/outerModel.ts only. No sentence, nothing scrolls, every length scales with the screen's height
 * (docs/HOUSE-RULES.md 0b, 10); a change of state moves in 120 to 250 ms. Drawn again with a new model (after a
 * purchase), the chapter screen keeps its things and only changes them, so the change is seen.
 *
 * @module
 */
import type { ChapterModel, MissionTile, OfferTile, ResultModel } from '../../game/outerModel';
import { PORTRAITS, portraitOf } from '../../render/cards/portraits';
import { loadPictures, useKit } from '../kit';
import consoleSheet from '../styles/console.outer.css?inline';
import againGlyph from '../glyphs/again.svg?raw';
import armourGlyph from '../glyphs/armour.svg?raw';
import chapterGlyph from '../glyphs/chapter.svg?raw';
import condAircraftGlyph from '../glyphs/cond-aircraft.svg?raw';
import condAirdefenceGlyph from '../glyphs/cond-airdefence.svg?raw';
import condLineGlyph from '../glyphs/cond-line.svg?raw';
import condEarlyGlyph from '../glyphs/cond-early.svg?raw';
import condMultiGlyph from '../glyphs/cond-multi.svg?raw';
import condOverlapGlyph from '../glyphs/cond-overlap.svg?raw';
import condPositionGlyph from '../glyphs/cond-position.svg?raw';
import condThriftGlyph from '../glyphs/cond-thrift.svg?raw';
import condTimeGlyph from '../glyphs/cond-time.svg?raw';
import crossGlyph from '../glyphs/cross.svg?raw';
import currencyGlyph from '../glyphs/currency.svg?raw';
import denseGlyph from '../glyphs/dense.svg?raw';
import lockGlyph from '../glyphs/lock.svg?raw';
import nextGlyph from '../glyphs/next.svg?raw';
import playGlyph from '../glyphs/play.svg?raw';
import rearmGlyph from '../glyphs/rearm.svg?raw';
import roundsGlyph from '../glyphs/rounds.svg?raw';
import tickGlyph from '../glyphs/tick.svg?raw';
import sheet from './outer.css?inline';
import { useOuterPlates } from './outerPlates';

/** Each chapter's map drawn from its area's own data (src/ui/outer/maps, baked by bakeMap.mjs): the SVG's inside, by
 * the chapter's id. A style shows it or not (the kit's map is a paper sheet). */
const MAPS: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(import.meta.glob<string>('./maps/*.svg', { query: '?raw', import: 'default', eager: true }))
  .map(([path, text]) => [path.replace(/^.*\/|\.svg$/g, ''), text.replace(/^[\s\S]*?<svg[^>]*>|<\/svg>\s*$/g, '')]));

/** What the bake says of a chapter's map (src/ui/outer/maps/<chapter>.json): where its cut lies on the ground (its
 * west and north edges, m; metres a unit; its size in units), the position held, and the road from each entry (its
 * place as `x,y`) to the position, in the map's units. */
interface MapMeta { cut: { x0: number; y1: number; mPerUnit: number; w: number; h: number }; home: [number, number]; routes: Record<string, string> }
const METAS: Readonly<Record<string, MapMeta>> = Object.fromEntries(Object.entries(import.meta.glob<MapMeta>('./maps/*.json', { import: 'default', eager: true })).map(([path, meta]) => [path.replace(/^.*\/|\.json$/g, ''), meta]));

/** A place of the ground (m) on map `meta`, as shares of its width and height. */
const onMap = (meta: MapMeta, [x, y]: readonly [number, number]): [number, number] => [(x - meta.cut.x0) / meta.cut.mPerUnit / meta.cut.w, (meta.cut.y1 - y) / meta.cut.mPerUnit / meta.cut.h];

/** The model (the baked portraits' key, src/ui/kit.ts `data-art`) of the portrait at `url`. */
const artOf = (url: string | undefined) => Object.keys(PORTRAITS).find(k => PORTRAITS[k] === url) ?? '';

/** An upgrade's pictogram by its sign (src/rules/chapter.ts signOf): one more pass, a denser pattern, a tougher
 * airframe, a quicker turnaround; another aircraft is its portrait with +1. */
const PICTOS: Readonly<Record<string, string>> = Object.fromEntries(Object.entries({ rounds: roundsGlyph, dense: denseGlyph, armour: armourGlyph, rearm: rearmGlyph }).map(([name, text]) => [name, text.replace(/^[\s\S]*?<svg[^>]*>|<\/svg>\s*$/g, '')]));

/** An upgrade's pictogram (a card with a plus) until each has its own. */
const UPGRADE = '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M12 8v8M8 12h8"/>';

/** The pictograms' drawings (src/ui/glyphs, the kit's: a 24-unit grid, drawn in the colour of the text), by name:
 * each file named here, so one taken away stops the build instead of leaving a control blank. */
const GLYPHS = Object.fromEntries(Object.entries({
  again: againGlyph, chapter: chapterGlyph, 'cond-aircraft': condAircraftGlyph, 'cond-airdefence': condAirdefenceGlyph, 'cond-early': condEarlyGlyph, 'cond-line': condLineGlyph, 'cond-multi': condMultiGlyph, 'cond-overlap': condOverlapGlyph, 'cond-position': condPositionGlyph, 'cond-thrift': condThriftGlyph, 'cond-time': condTimeGlyph, cross: crossGlyph, currency: currencyGlyph, lock: lockGlyph, next: nextGlyph, play: playGlyph, tick: tickGlyph,
}).map(([name, text]) => [name, text.replace(/^[\s\S]*?<svg[^>]*>|<\/svg>\s*$/g, '')]).concat([['upgrade', UPGRADE]])) as Record<'again' | 'chapter' | 'cond-aircraft' | 'cond-airdefence' | 'cond-early' | 'cond-line' | 'cond-multi' | 'cond-overlap' | 'cond-position' | 'cond-thrift' | 'cond-time' | 'cross' | 'currency' | 'lock' | 'next' | 'play' | 'tick' | 'upgrade', string>;

/** The pictogram of each star condition. */
const CONDITION: Readonly<Record<string, keyof typeof GLYPHS>> = { hold: 'cond-position', keepOut: 'cond-line', noLoss: 'cond-aircraft', aaQuick: 'cond-airdefence', tempo: 'cond-time', thrift: 'cond-thrift', multiKill: 'cond-multi',
  early: 'cond-early', overlap: 'cond-overlap' };

/** A star as the screens show it (the model's `StarView`): its id, its pictogram's key, its short label, what it
 * needs, the figure reached (the best so far before a mission, this run's after it; none when there is none), and
 * whether it is still open, met or failed. */
interface StarLine { id: string; picto: string; label: string; target: string; now: string; state: 'open' | 'met' | 'failed' }

/** A condition as an older model gave it (its id, its figure against its target, whether it was met). */
interface OldLine { is: string; figure: number; target: number; isMet: boolean }

/** Each condition's label and how its target reads, for a model that gives only numbers. */
const OLD: Readonly<Record<string, { label: string; target: (n: number) => string; now: (n: number) => string }>> = {
  hold: { label: 'HOLD', target: n => `\u2265 ${n} %`, now: n => `${n} %` }, keepOut: { label: 'KEEP OUT', target: n => `\u2264 ${n}`, now: n => `${n}` },
  noLoss: { label: 'NO LOSS', target: n => `\u2264 ${n}`, now: n => `${n}` }, aaQuick: { label: 'AA DOWN', target: n => `\u2264 ${n} s`, now: n => `${n} s` },
  tempo: { label: 'TEMPO', target: n => `\u2265 ${n}`, now: n => `${n}` }, thrift: { label: 'SPEND', target: n => `\u2264 $${n}`, now: n => `$${n}` },
  multiKill: { label: 'MULTI', target: n => `\u2265 ${n}`, now: n => `${n}` },
};

/** The win's star, for a model that does not describe it. */
const winLine = (state: StarLine['state']): StarLine => ({ id: 'win', picto: 'hold', label: 'HOLD', target: 'TO END', now: '', state });

/** A list of stars as the screens show them: the model's own views (`starViews`, beside its pips) as they are; where
 * a model gives only the pips, those become views (the win first; `old` its conditions when it gives them, for their
 * labels and figures; `lost` a run lost). */
function linesOf(from: { stars: readonly boolean[]; starViews?: readonly StarLine[] }, old: readonly OldLine[] = [], lost = false): StarLine[] {
  if (from.starViews?.length) return [...from.starViews];
  const stars = from.stars;
  return stars.map((s, j) => {
    const state = s ? 'met' : lost ? 'failed' : 'open', c = old[j - (stars.length - old.length)], text = c ? OLD[c.is] : undefined;
    if (!c) return j === 0 ? winLine(state) : { id: `${j}`, picto: '', label: '', target: '', now: '', state };
    return { id: c.is, picto: c.is, label: text?.label ?? c.is.toUpperCase(), target: text?.target(c.target) ?? `${c.target}`, now: text?.now(c.figure) ?? `${c.figure}`, state: lost ? 'failed' : c.isMet ? 'met' : 'failed' };
  });
}

/** A star's pictogram: its key is a condition's id or a pictogram's own name; the win's flag for any other. */
const pictoOf = (line: StarLine): keyof typeof GLYPHS => CONDITION[line.picto] ?? ([line.picto, `cond-${line.picto}`].find(k => k in GLYPHS) as keyof typeof GLYPHS | undefined) ?? 'cond-position';

/** A figure on a screen: a plain number is marked `num` (a style may draw it in its figures' face). */
const figure = (text: string, cls = '') => `<span class="${cls}${/^\d+$/.test(text) ? ' num' : ''}">${text}</span>`;

/** The three rows that say what a mission's stars need (the chapter screen, before it is played): for each its lamp
 * (lit once earned), its pictogram, its label, what it needs, and the best figure so far beside it when there is one. */
const aimRows = (lines: readonly StarLine[]) => lines.map(l => `<div class="aim ${l.state}"><i></i>${l.label ? `${glyph(pictoOf(l), 'pic')}<b>${l.label}</b>${figure(l.target, 'tgt')}${l.now ? figure(l.now, 'best') : ''}` : ''}</div>`).join('');

/** The rough edges of ink and wax: a grease pencil's line, a rubber stamp's ink, a pencilled mark. */
const DEFS = '<svg class="defs" aria-hidden="true"><defs>'
  + '<filter id="loop-rough" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="3"/><feDisplacementMap in="SourceGraphic" scale="2.2"/></filter>'
  + '<filter id="loop-wax" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".05 .6" numOctaves="2" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="5" result="d"/><feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="1" seed="2" result="g"/><feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.4 1.75" result="m"/><feComposite in="d" in2="m" operator="in"/></filter>'
  + '<filter id="loop-ink" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="3" seed="11" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -3.2 2.35" result="m"/><feComposite in="SourceGraphic" in2="m" operator="in" result="c"/><feTurbulence type="fractalNoise" baseFrequency=".7" numOctaves="1" seed="5"/><feDisplacementMap in="c" scale="2.5"/></filter>'
  + '</defs></svg>';

/** The table every screen lies on: the wood and the lamp's pool of light. */
const TABLE = '<div class="wood"></div><div class="lamp"></div>';

/** Each mission tag's turn on its pin, degrees, by its turn in the chapter. */
const TAG_TILT = [-3, 2.5, -2, 3];
/** Each offer's turn on the table and its price tag's on its string, degrees, by its place in the row. */
const OFFER_TILT = [-2, 1.5, -1, 2.2, -1.6, 1.2, -2.4, 1.8], PRICE_TILT = [-3.3, 2.2, -4.8, 3, -2.6, 5.3, -4, 2.4];
/** The most offers the row holds (more would need a second page, never a scroll bar), and how many it holds at their
 * full size: more are drawn smaller, to the row's width. */
const MOST_OFFERS = 10, FULL_OFFERS = 8;
/** How long the currency takes to reach a new figure, and the pay to count up (after the stars are stamped), ms. */
const FUNDS_MS = 250, PAY_MS = 700, PAY_AFTER_MS = 1500;

/** Pictogram `name` as an SVG: class `cls`, its strokes `width` thick, drawn through filter `filter` if given. */
function glyph(name: keyof typeof GLYPHS, cls = '', width = 2.3, filter = ''): string {
  const body = GLYPHS[name];
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${filter ? `<g filter="url(#${filter})">${body}</g>` : body}</svg>`;
}

/** A drawing's SVG from its body (24-unit grid, in the colour of the text). */
const drawing = (body: string, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

/** Seconds as the sheet's time: m:ss. */
const clockOf = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;

/** A housing's label (a style with housings shows it; the kit's paper and metal carry none). */
const label = (word: string, cls = '') => `<span class="lbl cx ${cls}">${word}</span>`;

/** The pips of `stars` as slots: stamped gold for each got, a pencil outline for the others. */
const pips = (stars: readonly boolean[]) => stars.map(s => `<i class="${s ? 'on' : ''}"></i>`).join('');

/** A fresh screen in `host` (anything there before is taken out): the kit's sheet and this one's in the page once, its
 * plates set. */
function screenIn(host: HTMLElement, extra: string): HTMLElement {
  host.replaceChildren();
  const root = host.appendChild(Object.assign(document.createElement('div'), { className: `loop ${extra}` }));
  root.dataset.smoke = extra.split(' ')[0]!; // the check's hook (tools/smokeOwner.mjs): `chapter` or `result`
  useKit(root, { id: 'outer-sheet', sheet });
  if (!document.getElementById('outer-console-sheet')) document.head.appendChild(Object.assign(document.createElement('style'), { id: 'outer-console-sheet', textContent: consoleSheet }));
  useOuterPlates();
  return root;
}

/** Counts the number shown in `el` from `from` to `to` over `ms`, written by `write`; `each` is told the share done. */
function count(el: HTMLElement, from: number, to: number, ms: number, write: (n: number) => string, each?: (done: number) => void): void {
  const t0 = performance.now();
  const tick = (now: number) => {
    const done = Math.min(1, (now - t0) / ms);
    el.textContent = write(Math.round(from + (to - from) * done));
    each?.(done);
    if (done < 1 && el.isConnected) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** The pencilled route across the map (the map's own 1060 x 662.5 units): through the open missions' pins, in order. */
function route(tiles: readonly MissionTile[]): string {
  const points = tiles.filter(t => t.isOpen).map(t => `${(t.pin[0] * 1060).toFixed(1)},${(t.pin[1] * 662.5).toFixed(1)}`);
  return `<svg class="route" viewBox="0 0 1060 662.5" preserveAspectRatio="none">${points.length > 1 ? `<polyline points="${points.join(' ')}" fill="none" stroke="#1f6fd0" stroke-width="8" stroke-linecap="round" stroke-dasharray="30 16" filter="url(#loop-wax)"/>` : ''}</svg>`;
}

/** A mission's tag, pinned at its place (hung to the pin's left near the map's right edge): its number, its short
 * name, its star pips; a padlock while it is locked. */
function missionTag(t: MissionTile, j: number, meta: MapMeta | undefined): string {
  const name = t.name.toUpperCase(), real = meta && t.entry ? onMap(meta, t.entry) : t.pin, home = meta ? onMap(meta, meta.home) : [0.5, 0.5];
  const flip = `${t.pin[0] > 0.78 ? ' flip' : ''}${real[0] < home[0]! ? ' west' : ''}`, pc = (n: number) => `${(n * 100).toFixed(2)}%`;
  return `<button class="mission${flip}" data-mission="${t.id}" data-sound="tile" style="--px:${pc(t.pin[0])};--py:${pc(t.pin[1])};--mx:${pc(real[0])};--my:${pc(real[1])};--tilt:${TAG_TILT[j % TAG_TILT.length]}deg;animation-delay:${j * 60}ms">`
    + '<svg class="ring" viewBox="0 0 250 140" preserveAspectRatio="none"><ellipse cx="125" cy="70" rx="118" ry="62" fill="none" stroke="#ee3a86" stroke-width="5" stroke-linecap="round" transform="rotate(-3 125 70)" filter="url(#loop-wax)"/></svg>'
    + `<div class="slip paper"><div class="no">${t.n}</div><div class="nm${name.length > 7 ? ' long' : ''}">${name === `${t.n}` ? '' : name}</div><div class="stars"></div></div>${glyph('lock', 'lockmark')}<i class="pin"></i></button>`;
}

/** An offer on the table: its picture on a screen (an aircraft's or a battery's portrait on glass in a metal card; an
 * upgrade's pictogram on a paper card), its name, its price on a hanging tag, and the tick stamped on it once it is
 * bought. (The padlock, the lamp and OWNED are for a style whose offers are modules with a price window.) */
function offerCard(o: OfferTile, j: number): string {
  const name = o.id.replace(/-/g, ' ').toUpperCase(), isCard = o.kind === 'upgrade', picture = isCard ? undefined : portraitOf(o.id);
  // An upgrade's unit: the asset it changes, else the unit its id names (a second aircraft's). Its short name is the
  // unit's (with +1 for one more of it: its portrait says the rest, its pictogram what is added), else its last word.
  const words = name.split(' '), unit = isCard ? o.asset ?? o.id.split('-').find(w => portraitOf(w)) : undefined, whose = unit ? portraitOf(unit) : undefined;
  const isMore = isCard && o.picto === 'aircraft', short = unit ? `${unit.toUpperCase()}${isMore ? ' +1' : ''}` : words[words.length - 1]!;
  const shown = picture ? `<img data-src="${picture}" data-art="${artOf(picture)}" alt="" draggable="false">`
    : isCard ? `${whose ? `<img class="whose cx" data-src="${whose}" data-art="${artOf(whose)}" alt="" draggable="false">` : ''}${drawing(PICTOS[o.picto ?? ''] ?? GLYPHS.upgrade, 'pic')}` : glyph('cond-aircraft', 'pic');
  return `<button class="offer ${isCard ? 'card' : 'unit'}${isMore ? ' more' : ''}" data-offer="${o.id}" data-sound="buy" style="--tilt:${OFFER_TILT[j % OFFER_TILT.length]}deg;--tt:${PRICE_TILT[j % PRICE_TILT.length]}deg;animation-delay:${80 + j * 40}ms">`
    + `<div class="body"><div class="screen ${isCard ? 'paper' : 'frame'}">${isCard ? '' : '<div class="glass kit-glass"></div>'}${shown}${isMore ? '<b class="badge cx">+1</b>' : ''}${glyph('lock', 'shut cx')}</div><div class="name${isCard ? '' : ' light'}${name.length > 8 ? ' long' : ''}"><span class="full">${name}</span><span class="short cx">${short}</span></div></div>`
    + `<div class="tag"><i class="led cx"></i><b>${o.price}</b><em class="cx">OWNED</em></div>`
    + '<svg class="stamp" viewBox="0 0 90 90"><g filter="url(#loop-ink)" fill="none" stroke="#2f8a3c" stroke-linecap="round" stroke-linejoin="round"><circle cx="45" cy="45" r="38" stroke-width="6"/><path d="M26 47l13 13 26-30" stroke-width="9"/></g></svg></button>';
}

/** The enemy's front on a situation screen (the map's own 1060 x 662.5 units): a toothed line east of the eastern entries, a
 * stand-in: the area package has no border to draw. */
const FRONT = '<svg class="front cx" viewBox="0 0 1060 662.5" preserveAspectRatio="none"><path d="M950 -10C925 70 970 130 945 210S975 330 940 420 970 560 945 680" fill="none"/>'
  + [40, 110, 180, 250, 320, 390, 460, 530, 600].map(y => `<path d="M${952 - Math.round(12 * Math.sin(y / 60))} ${y}l-16 -5" fill="none"/>`).join('') + '</svg>';

/** The tally card's row: a slot for every star the chapter has to give, and after as many as open the next chapter (the
 * gate: every chapter has it, with or without a next one, until that one is open) a red line with a padlock. */
function tallyRow(m: ChapterModel): string {
  const gateAt = m.gate < m.slots && !m.next?.isOpen ? m.gate : -1;
  return Array.from({ length: m.slots }, (_, k) => (k === gateAt ? `<div class="gate">${glyph('lock', 'lock', 2.2)}<svg class="bar" viewBox="0 0 12 74" preserveAspectRatio="none"><path d="M6 2 L5 72" stroke="currentColor" stroke-width="5" stroke-linecap="round" filter="url(#loop-wax)"/></svg></div>` : '') + `<i class="${k < m.stars ? 'on' : ''}"></i>`).join('');
}

/** The chapter screen's things: everything that does not change with the progress. (The parts marked `cx` are for a
 * style of housings and screens: its labels, the vector map and the enemy's front on the situation screen, the
 * mission's name beside the start key; the kit shows none of them.) */
function chapterHtml(m: ChapterModel): string {
  const meta = METAS[m.id], home = meta ? onMap(meta, meta.home) : null;
  const roads = meta ? m.missions.map(t => (t.entry && meta.routes[t.entry.join()] ? `<path data-road="${t.id}" d="${meta.routes[t.entry.join()]}"/>` : '')).join('') : '';
  const offers = m.offers.slice(0, MOST_OFFERS), fit = Math.min(1, (FULL_OFFERS * 19.4 + (FULL_OFFERS - 1) * 2.08) / (offers.length * 19.4 + (offers.length - 1) * 2.08));
  return `${DEFS}<div class="scene">${TABLE}<div class="abs wall cx">${label('SITUATION')}<i class="vent"></i><i class="led on"></i><i class="led amber on"></i></div>`
    + `<div class="abs map"><svg class="terrain cx" viewBox="0 0 1172 570" preserveAspectRatio="none" fill="none" stroke-linecap="round" stroke-linejoin="round">${MAPS[m.id] ?? ''}</svg>${FRONT}<svg class="roads cx" viewBox="0 0 1172 570" preserveAspectRatio="none" fill="none" stroke-linecap="round" stroke-linejoin="round">${roads}</svg>${home ? `<i class="home cx" style="left:${(home[0] * 100).toFixed(2)}%;top:${(home[1] * 100).toFixed(2)}%"></i>` : ''}${route(m.missions)}${m.missions.map((t, j) => missionTag(t, j, meta)).join('')}<i class="scan cx"></i></div>`
    + `<div class="abs title plate light"><b>${m.name ?? m.id.toUpperCase()}</b>${m.year ? `<span>${m.year}</span>` : ''}</div>`
    + `<div class="abs funds frame">${label('FUNDS')}<div class="glass kit-glass"></div><div class="phos">${glyph('currency')}<span></span></div><i class="vent cx"></i></div>`
    + `<div class="abs tally paper"><div class="clip"></div>${label('STARS')}${label('GATE', 'gate-lbl')}<div class="big"><i></i><span></span></div><div class="gatewin cx"><i class="led"></i><b class="need"></b><u>OF</u><b class="all"></b></div><div class="row"></div></div>`
    + (m.next ? `<div class="abs next"><div class="fold"></div><div class="band paper">${m.next.isOpen ? '' : glyph('lock')}<span>${m.next.need}</span><i></i></div></div>` : '')
    + `<div class="abs console plate">${label('MISSION')}<div class="picked cx"><b></b></div><i class="guard cx"></i><button class="cap go" data-smoke="start" data-sound="tile">${glyph('play')}<b class="word cx">START</b><span class="keytag"><b></b></span></button></div>`
    + `<div class="abs aims paper"></div><div class="abs depot cx">${label('DEPOT')}<i class="vent"></i></div>`
    + `<div class="abs offers" style="--fit:${fit.toFixed(3)}">${offers.map(offerCard).join('')}</div></div>`;
}

/** A chapter screen on the page: its root, what it shows, the mission picked, the currency its glass shows, and what
 * its controls call. */
interface ChapterScreen { root: HTMLElement; key: string; model: ChapterModel; picked: string | null; funds: number; play: (id: string) => void; buy: (id: string) => void }

/** The chapter screen in each host. */
const chapters = new WeakMap<HTMLElement, ChapterScreen>();

/** What a chapter screen is made of (its chapter, missions and offers): a model of another make is built anew. */
const makeOf = (m: ChapterModel) => [m.id, ...m.missions.map(t => t.id), '', ...m.offers.map(o => o.id), m.next ? 'next' : ''].join(' ');

/** Shows `s`'s model on its things: the tags' pins and pips, the mission picked, the tally, the currency (counted to
 * its figure when it changed), each offer's state. */
function showChapter(s: ChapterScreen, isFirst: boolean): void {
  const m = s.model, q = <T extends Element = HTMLElement>(sel: string) => s.root.querySelector<T>(sel)!;
  const picked = m.missions.find(t => t.id === s.picked && t.isOpen) ?? m.missions.find(t => t.isNext);
  s.picked = picked?.id ?? null;
  for (const t of m.missions) {
    const el = q<HTMLButtonElement>(`[data-mission="${t.id}"]`);
    el.classList.toggle('locked', !t.isOpen);
    el.classList.toggle('now', t.id === s.picked);
    el.disabled = !t.isOpen;
    el.querySelector('.stars')!.innerHTML = pips(t.stars);
    el.querySelector<HTMLElement>('.lockmark')!.style.display = t.isOpen ? 'none' : '';
    const road = s.root.querySelector(`[data-road="${t.id}"]`);
    road?.classList.toggle('locked', !t.isOpen);
    road?.classList.toggle('now', t.id === s.picked);
  }
  const go = q<HTMLButtonElement>('.cap.go');
  go.disabled = !picked;
  go.querySelector('.keytag b')!.textContent = picked ? `${picked.n}` : '';
  q('.console .picked b').textContent = picked ? picked.name.toUpperCase() : '';
  q('.aims').innerHTML = picked ? aimRows(linesOf(picked)) : '';
  q('.tally .big span').innerHTML = `${m.stars}<small>/</small><em>${m.next ? m.next.need : m.slots}</em>`;
  q('.tally .gatewin .need').textContent = `${m.gate}`;
  q('.tally .gatewin .all').textContent = `${m.slots}`;
  q('.tally .gatewin .led').classList.toggle('on', m.stars >= m.gate);
  q('.tally .row').innerHTML = tallyRow(m);
  for (const o of m.offers.slice(0, MOST_OFFERS)) {
    const el = q<HTMLButtonElement>(`[data-offer="${o.id}"]`);
    el.classList.toggle('own', o.isHad);
    el.classList.toggle('dear', !o.isHad && !o.canBuy);
    el.disabled = !o.canBuy;
  }
  const glass = q('.funds .phos span');
  if (isFirst) glass.textContent = `${m.currency}`;
  else if (s.funds !== m.currency) count(glass, s.funds, m.currency, FUNDS_MS, n => `${n}`);
  s.funds = m.currency;
}

/** A new chapter screen in `host`: its things, and its presses and keys (a tag picks its mission, and plays it once
 * picked; the cap plays the one picked; a number key plays that mission; an offer is bought). */
function newChapter(host: HTMLElement, m: ChapterModel): ChapterScreen {
  const root = screenIn(host, m.next ? 'chapter' : 'chapter last');
  const s: ChapterScreen = { root, key: makeOf(m), model: m, picked: null, funds: m.currency, play: () => {}, buy: () => {} };
  root.innerHTML = chapterHtml(m);
  loadPictures(root);
  root.addEventListener('click', e => {
    const at = e.target as Element, mission = at.closest<HTMLElement>('[data-mission]')?.dataset.mission, offer = at.closest<HTMLElement>('[data-offer]')?.dataset.offer;
    if (mission && mission === s.picked) s.play(mission);
    else if (mission) { s.picked = mission; showChapter(s, false); }
    else if (offer) s.buy(offer);
    else if (at.closest('.cap.go') && s.picked) s.play(s.picked);
  });
  window.addEventListener('keydown', e => {
    if (!root.isConnected || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
    const t = s.model.missions[Number(e.key) - 1];
    if (t?.isOpen) s.play(t.id);
  });
  return s;
}

/** The chapter screen of `m` in `host`: `play` with a mission's id, `buy` with an offer's. Drawn again in the same
 * host with the same chapter (after a purchase), it changes what is there. */
export function chapterScreen(host: HTMLElement, m: ChapterModel, play: (id: string) => void, buy: (id: string) => void): void {
  const old = chapters.get(host), isFirst = !old || !old.root.isConnected || old.key !== makeOf(m), s = isFirst ? newChapter(host, m) : old;
  chapters.set(host, Object.assign(s, { model: m, play, buy }));
  showChapter(s, isFirst);
  if (isFirst) s.root.querySelector<HTMLElement>('.cap.go')?.focus({ preventScroll: true });
}

/** One star of the result with what is under it: the star stamped if earned; its pictogram with a tick or a cross (on
 * a loss only the win is crossed); its label and the figure reached against what it needed (the figure alone marked
 * met or failed); and, for a style of lamps, a lamp lit when it was met. */
function resultSlot(l: StarLine, j: number, won: boolean): string {
  const isMet = l.state === 'met', mark = !won && j > 0 ? '' : glyph(isMet ? 'tick' : 'cross', `mark ${isMet ? 'yes' : 'no'}`, 3.4, 'loop-rough');
  return `<div class="slot ${isMet ? 'on' : ''} ${l.state}" style="--k:${j}"><i></i><div class="cond">${glyph(pictoOf(l), 'pic')}${mark}</div>`
    + `<div class="said"><b>${l.label}</b><p>${l.now ? `${figure(l.now, 'now')}<u>/</u>` : ''}${figure(l.target, 'tgt')}</p></div><b class="led cx${isMet ? ' on' : ''}"></b></div>`;
}

/** The result screen of `r` in `host`: `again`, `next` (no cap without a next mission) and `chapter`. */
export function resultScreen(host: HTMLElement, r: ResultModel, again: () => void, next: (() => void) | undefined, chapter: () => void): void {
  const root = screenIn(host, `result ${r.won ? 'won' : 'lost'}`), ink = r.won ? '#2f8a3c' : '#c8302a';
  root.innerHTML = `${DEFS}<div class="scene">${TABLE}<div class="abs map"></div>`
    + `<div class="abs board"><div class="sheet paper"><div class="head"><span>${r.chapter.toUpperCase()}</span><b>${r.n}</b><span>${r.name === `${r.n}` ? '' : r.name.toUpperCase()}</span><em>${clockOf(r.time)}</em></div><div class="status cx"><b>${r.won ? 'WON' : 'LOST'}</b></div>`
    + `<svg class="verdict" viewBox="0 0 540 150"><g filter="url(#loop-ink)"><rect x="8" y="8" width="524" height="134" rx="10" fill="none" stroke="${ink}" stroke-width="9"/><text x="277" y="112" text-anchor="middle" fill="${ink}">${r.won ? 'WON' : 'LOST'}</text></g></svg>`
    + `<div class="trio">${linesOf(r, (r as { conditions?: OldLine[] }).conditions, !r.won).map((l, j) => resultSlot(l, j, r.won)).join('')}</div></div><div class="clip"></div></div>`
    + `<div class="abs pay frame">${label('PAY')}<div class="glass kit-glass"></div><div class="phos">${glyph('currency')}<span>0</span></div><div class="bar"><b></b></div>${label('FUNDS', 'total-lbl')}<div class="total cx"><b>${r.currency}</b></div></div>`
    + `<div class="abs desk cx"></div><div class="abs ctl plate"><button class="cap" data-sound="tile" data-do="again">${glyph('again')}</button>${next ? `<button class="cap" data-sound="tile" data-do="next">${glyph('next')}</button>` : ''}<button class="cap" data-sound="tile" data-do="chapter">${glyph('chapter')}</button></div></div>`;
  const acts: Record<string, (() => void) | undefined> = { again, next, chapter };
  root.addEventListener('click', e => acts[(e.target as Element).closest<HTMLElement>('[data-do]')?.dataset.do ?? '']?.());
  const glass = root.querySelector<HTMLElement>('.pay .phos span')!, bar = root.querySelector<HTMLElement>('.pay .bar b')!;
  setTimeout(() => count(glass, 0, r.pay, PAY_MS, n => `${n}`, done => bar.style.setProperty('--done', (r.pay > 0 ? done : 0).toFixed(3))), PAY_AFTER_MS);
  // The control a player most likely wants: the next mission, the chapter after the last one, again after a loss.
  const main = root.querySelector<HTMLElement>(`[data-do="${next ? 'next' : r.won ? 'chapter' : 'again'}"]`);
  main?.classList.add('main');
  main?.focus({ preventScroll: true });
}

/** What the pictures' tools do (window.__outer, as window.__strike is the battle's): `chapter(m)` and `result(r)`
 * lay the chapter screen of `m` or the result screen of `r` over the page, their controls doing nothing. */
if (typeof window !== 'undefined') (window as { __outer?: { chapter(m: ChapterModel): void; result(r: ResultModel): void } }).__outer = {
  chapter: m => chapterScreen(document.body.appendChild(document.createElement('div')), m, () => {}, () => {}),
  result: r => resultScreen(document.body.appendChild(document.createElement('div')), r, () => {}, r.next ? () => {} : undefined, () => {}),
};
