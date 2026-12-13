/**
 * The panels on the wall's screen (in the strike video game; the owner's design of 2026-12-12, landed as the default:
 * "Land as default"): the result after a mission here, and the ESC menu (escMenu.ts: its list, OPTIONS with the
 * graphics, CONTROLS and the confirmations), each a slide projected onto the screen hanging on the wall behind the
 * table (whiteboard.ts), the camera rising to it. The result's keys: Enter (again), M (map), N (next); the keys' focus
 * is the lightly underlined word. Drawing and input only: what each choice does is the caller's.
 *
 * @module
 */
import type { ResultModel } from '../../game/outerModel';
import { bindKeys } from '../keymap';
import { resultKeys } from './boardKeys';
import { mmssRound } from '../timeText';
import { RESULT_REVEAL, resultSlide, revealAt } from './boardLayout';
import { createWhiteboard, type BoardMount, type Whiteboard } from './whiteboard';
import { slideFaceIn } from './boardArt';
import specialElite from '../fonts/special-elite.woff?url';
import leroyLettering from '../fonts/leroy-lettering.woff?url';

/** How long after the board is made the result's marks start to be painted ahead, ms. */
const RESULT_WARM_AFTER_MS = 6000;

/** The battle's board now (one a battle, freed with it), for the result that comes after the battle's own panels; what
 * a press of the result's words does (its keys too), and the timer of its reveal. */
let live: Whiteboard | null = null, resultPress: ((id: string) => void) | null = null, revealTimer = 0;

/** The board on `overlay` (the battle view's overlay, or the table room's scene and camera, `mount`), its presses over
 * `host`, taken away when `signal` aborts. */
export function mountBoard(overlay: Parameters<typeof createWhiteboard>[0], host: HTMLElement, signal: AbortSignal, mount: BoardMount = {}): Whiteboard {
  const board = createWhiteboard(overlay, host, mount), isResults = mount.forResult !== false;
  if (isResults) live = board;
  // (The result's keys, the battle's only: Enter again, M the map, N the next mission, while its slide is on.)
  if (isResults && !mount.attach) bindKeys('result', resultKeys({ isShown: () => board.kind === 'result' && board.isLive, has: id => !!board.boxOf(id), press: id => resultPress?.(id) }), signal);
  // (The sheets' two faces loaded first: no slide is painted, nor any mark painted ahead, before they are in.)
  void slideFaceIn({ typed: specialElite, lettered: leroyLettering }).catch(e => console.error(e));
  // (A result's words and marks painted ahead too: its figures and labels are the mission's, painted at its end.)
  // (After the battle's first seconds, whose own start-up already makes its longest frames: a mark painted ahead there
  // (a tick's felt, 19 ms) landed on top of them. A battle lasts minutes: they are in long before its end.)
  const warmAt = window.setTimeout(() => board.warm(['won', 'lost'].map(o => resultSlide({ won: o === 'won', chapter: '', n: 1, name: '', time: '0:00', pay: 0, currency: 0, hasNext: true, stars: ['met', 'failed', 'met'].map((state, j) => ({ label: '', now: '', target: '', state: state as 'met' | 'failed', earned: j !== 1 })) }))), RESULT_WARM_AFTER_MS);
  signal.addEventListener('abort', () => clearTimeout(warmAt));
  // The pictures' hook (window.__board, read-only but for staging a result, as window.__outer stages the old one): the
  // panel on, whether it lies still, a word's or a scale's place on the page, a result staged with no ways on.
  const hook = {
    kind: () => board.kind, isLive: () => board.isLive, hovered: () => board.hovered, changeS: () => board.changeS,
    pageOf: (u: number, v: number) => board.pageOf(u, v),
    centreOf: (id: string) => { const b = board.boxOf(id); return b ? board.pageOf((b.u0 + b.u1) / 2, (b.v0 + b.v1) / 2) : null; },
    slow: (pace: number) => board.slow(pace),
    result: (r: ResultModel) => showResultBoard(r, () => {}, r.next ? () => {} : undefined, () => {}),
  };
  (window as { __board?: typeof hook }).__board = hook;
  signal.addEventListener('abort', () => { board.dispose(); clearInterval(revealTimer); if (live === board) { live = null; resultPress = null; } if ((window as { __board?: typeof hook }).__board === hook) delete (window as { __board?: typeof hook }).__board; });
  return board;
}

/** The result `r` on the battle's board, its words doing `again`, `next` (no word without a next mission) and `chapter`
 * (the map), its keys too: its stars' rows drawn in one by one and its pay counted up once the slide is on (about
 * 1.5 s); false when there is no board. */
export function showResultBoard(r: ResultModel, again: () => void, next: (() => void) | undefined, chapter: () => void): boolean {
  const board = live;
  if (!board) return false;
  const model = {
    won: r.won, chapter: r.chapter, n: r.n, name: r.name, time: mmssRound(r.time), pay: r.pay, currency: r.currency, hasNext: !!next,
    stars: r.starViews.map((s, j) => ({ label: s.label, now: s.now, target: s.target, state: s.state, earned: !!r.stars[j] })),
  };
  const rows = Math.min(3, model.stars.length);
  resultPress = id => { if (id === 'again') again(); else if (id === 'next') next?.(); else if (id === 'map') chapter(); };
  board.show('result', resultSlide(model, { rows: 0, pay: 0 }), { press: id => resultPress?.(id), drag: () => {}, release: () => {} });
  // (The reveal: redrawn a step at a time from when the slide lies on the screen; a row's or a figure's change only.)
  clearInterval(revealTimer);
  let from = 0, shown = '';
  revealTimer = window.setInterval(() => {
    if (live !== board || board.kind !== 'result') { clearInterval(revealTimer); return; }
    if (!board.isLive) return;
    from ||= performance.now();
    const t = (performance.now() - from) / 1000, at = revealAt(t, rows, model.pay), key = `${at.rows} ${at.pay}`;
    if (key !== shown) { shown = key; board.redraw(resultSlide(model, at)); }
    if (t >= RESULT_REVEAL.totalS) clearInterval(revealTimer);
  }, 50);
  return true;
}
