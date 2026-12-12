/**
 * The three panels on the whiteboard (in the strike video game; the owner's design of 2026-12-12, a draft behind
 * `?panels=whiteboard`): the result after a mission, the Escape pause panel and the G graphics panel, each a slide
 * projected onto the board (whiteboard.ts). They keep their jobs and their keys: the pause's and the graphics'
 * listeners are the old panels' own (src/ui/pausePanel.ts `pauseKeys`, src/ui/graphicsPanel.ts `graphicsKeys`), the
 * graphics panel modal on G (the owner, 2026-12-04), the pause opened by Escape or the stopwatch's menu pusher; the
 * keys' focus is the hatched word. Drawing and input only: what each choice does is the caller's, as before.
 *
 * @module
 */
import type { ResultModel } from '../../game/outerModel';
import { presetMatching, presetOf, SETTINGS, withSetting, type Setting } from '../../render/core/graphicsSettings';
import type { Rung } from '../../render/core/quality';
import { bindKeys } from '../keymap';
import { graphicsKeys, type GraphicsActions } from '../graphicsPanel';
import { pauseKeys, type PauseActions } from '../pausePanel';
import { mmssRound } from '../timeText';
import { graphicsSlide, pauseSlide, resultSlide, scaleOf, scaleValue, VOLUME_STEPS, type Slide } from './boardLayout';
import { createWhiteboard, type Whiteboard } from './whiteboard';
import { slideFaceIn } from './boardArt';
import specialElite from '../fonts/special-elite.ttf?url';

/** The battle's board now (one a battle, freed with it), for the result that comes after the battle's own panels. */
let live: Whiteboard | null = null;

/** The battle's board on its view's `overlay`, its presses over `host`, taken away when `signal` aborts. */
export function mountBoard(overlay: Parameters<typeof createWhiteboard>[0], host: HTMLElement, signal: AbortSignal): Whiteboard {
  const board = createWhiteboard(overlay, host);
  live = board;
  // (The slides' face loaded first: no slide is painted, nor any mark painted ahead, before it is in.)
  void slideFaceIn(specialElite).catch(e => console.error(e));
  // (A result's words and marks painted ahead too: its figures and labels are the mission's, painted at its end.)
  board.warm(['won', 'lost'].map(o => resultSlide({ won: o === 'won', chapter: '', n: 1, name: '', time: '0:00', pay: 0, currency: 0, hasNext: true, stars: ['met', 'failed', 'met'].map((state, j) => ({ label: '', now: '', target: '', state: state as 'met' | 'failed', earned: j !== 1 })) })));
  // The pictures' hook (window.__board, read-only but for staging a result, as window.__outer stages the old one): the
  // panel on, whether it lies still, a word's or a scale's place on the page, a result staged with no ways on.
  const hook = {
    kind: () => board.kind, isLive: () => board.isLive, hovered: () => board.hovered,
    pageOf: (u: number, v: number) => board.pageOf(u, v),
    centreOf: (id: string) => { const b = board.boxOf(id); return b ? board.pageOf((b.u0 + b.u1) / 2, (b.v0 + b.v1) / 2) : null; },
    slow: (pace: number) => board.slow(pace),
    result: (r: ResultModel) => showResultBoard(r, () => {}, r.next ? () => {} : undefined, () => {}),
  };
  (window as { __board?: typeof hook }).__board = hook;
  signal.addEventListener('abort', () => { board.dispose(); if (live === board) live = null; if ((window as { __board?: typeof hook }).__board === hook) delete (window as { __board?: typeof hook }).__board; });
  return board;
}

/** The pause panel on `board` (the old panel's actions and keys; its open, toggle and frame's update). Not over the
 * result or the graphics panel. */
export function mountBoardPause(actions: PauseActions, board: Whiteboard, signal?: AbortSignal) {
  let isOpen = false, shown = '';
  const stepNow = () => Math.round(actions.volume() * VOLUME_STEPS);
  const slideNow = (): Slide => pauseSlide({ volumeStep: stepNow(), isMuted: actions.isMuted() });
  const controls = slideNow().controls;
  let focus = controls.length - 1;
  const redraw = () => { shown = `${stepNow()} ${actions.isMuted()}`; board.redraw(slideNow()); };
  /** The volume set from its tick at slide point `u`. */
  const volumeAt = (u: number) => {
    const s = scaleOf(slideNow(), 'volume')!, step = scaleValue(s, u);
    if (step !== stepNow()) { actions.setVolume(step / VOLUME_STEPS); redraw(); }
  };
  const open = (willOpen: boolean) => {
    if (willOpen === isOpen || (willOpen && board.kind !== null && board.kind !== 'pause')) return;
    isOpen = willOpen;
    if (willOpen) {
      focus = controls.length - 1; actions.hold(); shown = `${stepNow()} ${actions.isMuted()}`;
      board.show('pause', slideNow(), { press: (id, u) => (id === 'volume' ? volumeAt(u) : act(id)), drag: (_, u) => volumeAt(u), release: () => {}, hover: id => { if (id) focus = Math.max(0, controls.indexOf(id)); } });
    } else { actions.resume(); board.hide('pause'); }
  };
  /** What a word does. */
  const act = (what: string) => {
    if (what === 'mute') { actions.setMuted(!actions.isMuted()); redraw(); }
    if (what === 'resume') open(false);
    if (what === 'map') actions.chapter();
    if (what === 'again') actions.again();
  };
  board.warm([slideNow(), pauseSlide({ volumeStep: stepNow(), isMuted: !actions.isMuted() })]);
  bindKeys('pause', pauseKeys({
    isOpen: () => isOpen, open, focus: () => focus, setFocus: k => { focus = k; board.hover(controls[k] ?? null); }, count: controls.length,
    isLeverAt: k => controls[k] === 'volume',
    stepVolume: by => { actions.setVolume(Math.max(0, Math.min(VOLUME_STEPS, stepNow() + by)) / VOLUME_STEPS); redraw(); },
    pressAt: k => { const id = controls[k]; if (id && id !== 'volume') act(id); }, release: () => {}, redraw: () => {},
  }), signal);
  return {
    isOpen: () => isOpen,
    /** Opens the panel (the clock's menu pusher), or closes it. */
    toggle() { open(!isOpen); },
    /** The panel for this frame: closed if the game runs again; redrawn when the sound changed by its own keys (M, -, =). */
    update(isPaused: boolean) {
      if (!isOpen) return;
      if (!isPaused) { isOpen = false; board.hide('pause'); return; }
      if (`${stepNow()} ${actions.isMuted()}` !== shown) redraw();
    },
  };
}

/** The graphics panel on `board` (the old panel's actions and keys), modal on G, not over the pause panel
 * (`isPauseOpen`) or the result; the live numbers redrawn four times a second while it is open. */
export function mountBoardGraphics(actions: GraphicsActions, board: Whiteboard, isPauseOpen: () => boolean, signal?: AbortSignal): void {
  let isOpen = false, timer = 0;
  const slideNow = () => graphicsSlide({ rung: actions.get(), preset: presetMatching(actions.get()), stats: actions.stats(), live: actions.live() });
  const redraw = () => { if (isOpen) board.redraw(slideNow()); };
  /** `r` put in; the slide redrawn now and once it is in (its pipelines built). */
  const apply = (r: Rung) => { const done = actions.set(r); redraw(); if (done) void Promise.resolve(done).finally(redraw); };
  /** Lever `s` set from its tick at slide point `u`. */
  const leverAt = (s: Extract<Setting, { kind: 'lever' }>, u: number) => {
    const sc = scaleOf(slideNow(), s.key);
    if (!sc) return;
    const next = withSetting(actions.get(), s, scaleValue(sc, u));
    if (next[s.key] !== actions.get()[s.key]) apply(next);
  };
  const press = (id: string, u: number) => {
    if (id === 'stats') { actions.setStats(!actions.stats()); redraw(); return; }
    if (id.startsWith('preset')) { apply(presetOf(Number(id.slice(6)))); return; }
    const s = SETTINGS.find(x => x.key === id);
    if (s?.kind === 'cap') apply(withSetting(actions.get(), s, !actions.get()[s.key]));
    else if (s?.kind === 'lever') leverAt(s, u);
  };
  const open = (willOpen: boolean) => {
    if (willOpen === isOpen || (willOpen && board.kind !== null && board.kind !== 'graphics')) return;
    isOpen = willOpen;
    clearInterval(timer);
    if (willOpen) {
      actions.hold();
      board.show('graphics', slideNow(), { press, drag: (id, u) => { const s = SETTINGS.find(x => x.key === id); if (s?.kind === 'lever') leverAt(s, u); }, release: () => {} });
      timer = window.setInterval(redraw, 250);
    } else { actions.release(); board.hide('graphics'); }
  };
  board.warm([slideNow()]);
  bindKeys('graphics', graphicsKeys({ isOpen: () => isOpen, open, isPauseOpen }), signal);
  signal?.addEventListener('abort', () => clearInterval(timer));
}

/** The result `r` on the battle's board, its words doing `again`, `next` (no word without a next mission) and `chapter`
 * (the map); false when there is no board (the old screen is shown then). */
export function showResultBoard(r: ResultModel, again: () => void, next: (() => void) | undefined, chapter: () => void): boolean {
  if (!live) return false;
  const slide = resultSlide({
    won: r.won, chapter: r.chapter, n: r.n, name: r.name, time: mmssRound(r.time), pay: r.pay, currency: r.currency, hasNext: !!next,
    stars: r.starViews.map((s, j) => ({ label: s.label, now: s.now, target: s.target, state: s.state, earned: !!r.stars[j] })),
  });
  live.show('result', slide, { press: id => { if (id === 'again') again(); else if (id === 'next') next?.(); else if (id === 'map') chapter(); }, drag: () => {}, release: () => {} });
  return true;
}
