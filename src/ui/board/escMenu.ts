/**
 * The ESC menu on the wall's screen (in the strike video game; the owner, 2026-12-13: "We need an options menu always
 * reachable via ESC which pulls down the wall projector screen", "the menu is a list with, depending on the situation,
 * the classic entries of a game"; the plan settled with him, the lead's notes art-direction/esc-menu/PLAN.md).
 *
 * - **ESC** pulls the screen down with the list and holds the battle. On a sheet under the list it goes back one sheet;
 *   on the list it rolls the screen up, as RESUME does.
 * - **The lists:** in a battle RESUME, RESTART MISSION, EXIT MISSION, OPTIONS, CONTROLS, QUIT GAME; on the map RESUME,
 *   UPGRADES (where the table gives the upgrade sheets: the HOG's, upgradeLayout.ts), CHAPTERS (the map menu), OPTIONS,
 *   CONTROLS, QUIT GAME. QUIT GAME only in the desktop build (src/game/desktop.ts).
 * - **UNITS** (the ops room's only: the owner, 2026-12-17): the roster's sheet (unitsLayout.ts); a press on a unit not
 *   owned buys it by the table's rule, the sheet redrawn with the funds after it.
 * - **UPGRADES:** the unit's upgrade sheet; a press on a node of its tree puts that node in view (its drawing, what it
 *   changes), BUY or REFIT has it, the sheet redrawn with the funds after it.
 * - **OPTIONS:** the volume, mute and aim prediction typed, GRAPHICS (today's graphics panel, reached only here: no G
 *   key), RESET PROGRESS and BACK lettered.
 * - **Confirmations:** RESET / KEEP, RESTART / STAY, EXIT / STAY, and QUIT / STAY in a battle; the safe one the keys'.
 * - **Moving between sheets** is a slide change on the projector's glass (whiteboard.ts `change`): deeper, the old
 *   sheet out to the left and the new one in from the right; back, the other way.
 * - **Docked** (the ops room, `sheet` given: the left screen and the middle one): the list is always up on the left
 *   screen, its presses always live; what it opens comes down on the middle screen, and BACK from the first sheet, ESC
 *   there or RESUME roll the middle screen up again. ESC on the list alone does nothing; the keys not the menu's (the
 *   table's digits) pass on.
 *
 * Drawing and input only: what each choice does is the caller's (`EscMenuParts`).
 *
 * @module
 */
import { presetMatching, presetOf, SETTINGS, withSetting, type Setting } from '../../render/core/graphicsSettings';
import type { Rung } from '../../render/core/quality';
import { isAimPredicted, setAimPredicted } from '../aimPrediction';
import { isProjectorLit, setProjectorLit } from '../projectorLight';
import { bindKeys } from '../keymap';
import { pauseKeys, type GraphicsActions, type PauseActions } from './boardKeys';
import { confirmSlide, controlsSlide, escListSlide, graphicsSlide, optionsSlide, scaleOf, scaleValue, VOLUME_STEPS, type Head, type Slide } from './boardLayout';
import { upgradeFocusOf } from './upgradeLayout';
import type { BoardInput, Whiteboard } from './whiteboard';

/** What the ESC menu is mounted with: where it is (in a battle, or on the map), the list's head line, the sound, holding
 * and letting go of the game, whether it may open now and whether a choice is under way (a chapter loading), the
 * battle's RESTART MISSION and EXIT MISSION, the map's CHAPTERS sheet and its choice, the graphics, RESET PROGRESS, and
 * the desktop build's QUIT GAME (null: the browser's, no such entry). */
interface EscMenuParts {
  where: 'battle' | 'map';
  head(): Head;
  sound: Pick<PauseActions, 'volume' | 'setVolume' | 'isMuted' | 'setMuted'>;
  hold(): void;
  resume(): void;
  canOpen(): boolean;
  isBusy?(): boolean;
  restart?(): void;
  exit?(): void;
  chapters?: { slide(): Slide; choose(id: string): void };
  /** The map's upgrade sheet (none: no UPGRADES): laid out with node `shown` in view (null: the sheet's own choice),
   * and a press on its word `id` (a node, BUY, REFIT) with `shown` in view: the node in view after it. */
  upgrades?: { slide(shown: string | null): Slide; press(id: string, shown: string | null): string | null; ahead(): Slide[] };
  /** The ops room's UNITS sheet (none: no UNITS): laid out with word `shown` underlined, the word the keys start on,
   * and a press on its word `id` (a unit: bought when the rule allows). */
  units?: { slide(shown?: string | null): Slide; focus(): string; press(id: string): void };
  graphics: GraphicsActions;
  reset(): void;
  quit: (() => void) | null;
  /** The ops room's middle screen (`?room=ops`, the owner's main screen of 2026-12-17): the sheets under the list go
   * there, the list stays on `board` for good (none: one screen, the list and its sheets in turn). */
  sheet?: Whiteboard;
  /** Split (the composition variants, src/ui/room/roomComps.ts): only UNITS and UPGRADES come down on `sheet`; the
   * menu's other sheets take the list's place on `board` in turn, BACK to the list. */
  split?: boolean;
}

/** The sheets: the list, the options, the graphics, the controls, the chapters, and the four confirmations. */
type SheetId = 'top' | 'options' | 'graphics' | 'controls' | 'chapters' | 'units' | 'upgrades' | 'restart' | 'exit' | 'quit' | 'reset';

/** The board's panel the menu is (the checks' hook: the presses' layer is `.pause.open` while it is up). */
const KIND = 'pause';

/** The confirmations: their title, what they do (typed), and their two choices, the safe one second. */
const CONFIRM: Readonly<Record<'restart' | 'exit' | 'quit' | 'reset', { title: string; lines: string[]; yes: string; no: [string, string] }>> = {
  restart: { title: 'RESTART MISSION', lines: ['THIS BATTLE STARTS AGAIN AND IS NOT COUNTED.'], yes: 'RESTART', no: ['stay', 'STAY'] },
  exit: { title: 'EXIT MISSION', lines: ['THIS BATTLE IS LEFT AND NOT COUNTED.'], yes: 'EXIT', no: ['stay', 'STAY'] },
  quit: { title: 'QUIT GAME', lines: ['THIS BATTLE IS LEFT AND NOT COUNTED.'], yes: 'QUIT', no: ['stay', 'STAY'] },
  reset: { title: 'RESET PROGRESS', lines: ['ALL CHAPTERS, STARS AND MONEY GO BACK TO THE START.', 'THIS CANNOT BE UNDONE.'], yes: 'RESET', no: ['keep', 'KEEP'] },
};

/** The game's place, the head line's left words on the sheets under the list. */
const PLACE = 'POINT ALPHA';

/** The ESC menu on `board` over `m`, its keys bound until `signal` aborts: whether it is open, its toggle (the
 * stopwatch's menu pusher), and its frame's update (`isPaused`: the battle's clock, closed if it runs again). */
export function mountEscMenu(m: EscMenuParts, board: Whiteboard, signal?: AbortSignal) {
  let isOpen = false, timer = 0, shown = '';
  const sheetBoard = m.sheet ?? null;
  /** Whether sheet `id` comes down on the middle screen (docked; split: only UNITS and UPGRADES). */
  const docks = (id: SheetId) => !!sheetBoard && (!m.split || id === 'units' || id === 'upgrades');
  /** Whether the sheets on are on the middle screen (the first under the list docks). */
  const onSheet = () => stack.length > 1 && docks(stack[1]!.id);
  /** The board the sheet on is on: the middle screen's under the list when docked, else the one. */
  const cur = () => (sheetBoard && onSheet() ? sheetBoard : board);
  /** The sheets down to the one on, each with the word in focus on it. */
  let stack: { id: SheetId; focus: string | null }[] = [];
  /** The upgrade sheet's node in view (null: its own choice, each time it is opened). */
  let shownNode: string | null = null;
  const on = () => stack[stack.length - 1] ?? { id: 'top' as SheetId, focus: null };
  const stepNow = () => Math.round(m.sound.volume() * VOLUME_STEPS);
  const rung = () => m.graphics.get();
  const confirmOf = (id: keyof typeof CONFIRM): Slide => {
    const c = CONFIRM[id], head = id === 'reset' ? { left: 'OPTIONS', right: 'RESET PROGRESS' } : m.head();
    return confirmSlide({ head, title: c.title, lines: c.lines, yes: { id: 'confirm', text: c.yes }, no: { id: c.no[0], text: c.no[1] } });
  };
  /** Sheet `id` laid out now. */
  const slideOf = (id: SheetId): Slide => {
    if (id === 'top') return escListSlide({ where: m.where, head: m.head(), hasQuit: !!m.quit, hasUpgrades: !!m.upgrades, hasUnits: !!m.units });
    if (id === 'units') return m.units!.slide();
    if (id === 'upgrades') return m.upgrades!.slide(shownNode);
    if (id === 'options') return optionsSlide({ head: { left: PLACE, right: 'OPTIONS' }, volumeStep: stepNow(), isMuted: m.sound.isMuted(), aimPrediction: isAimPredicted(), projectorLight: isProjectorLit() });
    if (id === 'graphics') return graphicsSlide({ rung: rung(), preset: presetMatching(rung()), stats: m.graphics.stats(), live: m.graphics.live() });
    if (id === 'controls') return controlsSlide({ left: PLACE, right: 'CONTROLS' });
    if (id === 'chapters') return m.chapters!.slide();
    return confirmOf(id);
  };
  /** The word the keys start on, on sheet `id`: RESUME on the list, the safe choice on a confirmation, BACK elsewhere,
   * the chapter in the case on CHAPTERS (its list's last). */
  const focusOf = (id: SheetId, s: Slide): string | null => {
    if (id === 'top') return 'resume';
    if (id === 'reset') return 'keep';
    if (id === 'restart' || id === 'exit' || id === 'quit') return 'stay';
    if (id === 'chapters') return s.controls[s.controls.length - 1] ?? null;
    if (id === 'upgrades') return upgradeFocusOf(s);
    if (id === 'units') return m.units!.focus();
    return 'back';
  };
  /** What the options' sound and aim read now (a redraw when M, - or = changed them from their own keys). */
  const stateNow = () => `${stepNow()} ${m.sound.isMuted()} ${isAimPredicted()} ${isProjectorLit()}`;
  const redraw = () => { if (!isOpen) return; shown = stateNow(); cur().redraw(slideOf(on().id)); };
  /** The graphics' live numbers redrawn four times a second while GRAPHICS is on. */
  const liveNumbers = () => { clearInterval(timer); if (isOpen && on().id === 'graphics') timer = window.setInterval(redraw, 250); };
  const input: BoardInput = { press: (id, u) => act(id, u), drag: (id, u) => drag(id, u), release: () => {}, hover: id => { if (id) on().focus = id; } };
  /** The docked list's presses: the list's own, whatever sheet is under it on the middle screen. */
  const listInput: BoardInput = { press: id => pressList(id), drag: () => {}, release: () => {}, hover: id => { if (id && stack[0]) stack[0].focus = id; } };
  /** A press on the docked list's word `id`: as on the list, the sheets under it given up first. */
  const pressList = (id: string) => {
    if (m.isBusy?.() || !stack[0]) return;
    stack = stack.slice(0, 1);
    act(id);
  };
  /** Sheet `id` slid in, deeper. */
  const go = (id: SheetId) => {
    const s = slideOf(id), focus = focusOf(id, s);
    stack.push({ id, focus });
    shown = stateNow();
    // (Docked: the first sheet under the list comes down on the middle screen, or changes in for another of the menu's.)
    if (sheetBoard && stack.length === 2 && docks(id) && sheetBoard.kind !== KIND) sheetBoard.show(KIND, s, input, focus);
    else {
      // (Split, a sheet off the list on the left screen: the middle one rolled up first.)
      if (sheetBoard && stack.length === 2 && !docks(id) && sheetBoard.kind === KIND) sheetBoard.hide(KIND);
      cur().change(s, input, 1, focus);
    }
    liveNumbers();
  };
  /** One sheet back (the old one's word in focus again), or the screen rolled up from the list. */
  const back = () => {
    if (stack.length <= 1) { open(false); return; }
    // (Docked, from the first sheet: the middle screen rolled up, the list's word in focus again.)
    if (sheetBoard && stack.length === 2 && onSheet()) { stack.pop(); clearInterval(timer); sheetBoard.hide(KIND); board.hover(on().focus); return; }
    const was = cur();
    stack.pop();
    const to = on();
    shown = stateNow();
    was.change(slideOf(to.id), sheetBoard && to.id === 'top' ? listInput : input, -1, to.focus);
    liveNumbers();
  };
  const open = (willOpen: boolean) => {
    // (Docked, the list stays: closing rolls the middle screen up.)
    if (sheetBoard && !willOpen) {
      if (stack.length > 1) {
        const wasOnSheet = onSheet();
        stack = stack.slice(0, 1); clearInterval(timer);
        if (wasOnSheet) sheetBoard.hide(KIND); else board.change(slideOf('top'), listInput, -1, on().focus);
      }
      return;
    }
    if (willOpen === isOpen) return;
    if (willOpen && !m.canOpen()) return;
    isOpen = willOpen;
    clearInterval(timer);
    if (willOpen) {
      const s = slideOf('top');
      stack = [{ id: 'top', focus: focusOf('top', s) }];
      m.hold(); shown = stateNow();
      if (warmed === 'none') { warmed = 'list'; board.warmSoon([s]); }
      board.show(KIND, s, sheetBoard ? listInput : input, on().focus);
    } else { stack = []; m.resume(); board.hide(KIND); }
  };
  /** The volume set from its tick at slide point `u`. */
  const volumeAt = (u: number) => {
    const s = scaleOf(slideOf('options'), 'volume')!, step = scaleValue(s, u);
    if (step !== stepNow()) { m.sound.setVolume(step / VOLUME_STEPS); redraw(); }
  };
  /** Settings `r` put in; the sheet redrawn now and once they are in (their pipelines built). */
  const apply = (r: Rung) => { const done = m.graphics.set(r); redraw(); if (done) void Promise.resolve(done).finally(redraw); };
  /** Lever `s` set from its tick at slide point `u`. */
  const leverAt = (s: Extract<Setting, { kind: 'lever' }>, u: number) => {
    const sc = scaleOf(slideOf('graphics'), s.key);
    if (!sc) return;
    const next = withSetting(rung(), s, scaleValue(sc, u));
    if (next[s.key] !== rung()[s.key]) apply(next);
  };
  const drag = (id: string, u: number) => {
    if (on().id === 'options' && id === 'volume') volumeAt(u);
    const s = on().id === 'graphics' ? SETTINGS.find(x => x.key === id) : undefined;
    if (s?.kind === 'lever') leverAt(s, u);
  };
  /** What a word does (`u`: where on the slide it was pressed, for a scale). */
  const act = (id: string, u = -1) => {
    if (m.isBusy?.()) return;
    if (id === 'back') { back(); return; }
    const sheet = on().id;
    if (sheet === 'top') {
      if (id === 'resume') open(false);
      else if (id === 'again') go('restart');
      else if (id === 'exit') go('exit');
      else if (id === 'chapters' && m.chapters) go('chapters');
      else if (id === 'units' && m.units) go('units');
      else if (id === 'upgrades' && m.upgrades) { shownNode = null; go('upgrades'); }
      else if (id === 'options') go('options');
      else if (id === 'controls') go('controls');
      // (QUIT GAME asks first only in a battle: on the map nothing is lost.)
      else if (id === 'quit' && m.quit) { if (m.where === 'battle') go('quit'); else m.quit(); }
    } else if (sheet === 'options') {
      if (id === 'volume' && u >= 0) volumeAt(u);
      else if (id === 'mute-off' || id === 'mute-on') { m.sound.setMuted(id === 'mute-on'); redraw(); }
      else if (id === 'aim-on' || id === 'aim-off') { setAimPredicted(id === 'aim-on'); redraw(); }
      else if (id === 'light-sun' || id === 'light-projector') { setProjectorLit(id === 'light-projector'); redraw(); }
      else if (id === 'graphics') go('graphics');
      else if (id === 'reset') go('reset');
    } else if (sheet === 'graphics') {
      if (id === 'stats') { m.graphics.setStats(!m.graphics.stats()); redraw(); return; }
      if (id.startsWith('preset')) { apply(presetOf(Number(id.slice(6)))); return; }
      const s = SETTINGS.find(x => x.key === id);
      if (s?.kind === 'cap') apply(withSetting(rung(), s, !rung()[s.key]));
      else if (s?.kind === 'lever' && u >= 0) leverAt(s, u);
    } else if (sheet === 'chapters') m.chapters?.choose(id.slice('map:'.length));
    else if (sheet === 'units' && m.units) {
      // (A unit bought: the sheet redrawn in place with the funds after it, the word pressed kept in focus where it is
      // still to be pressed, else the keys' start.)
      m.units.press(id);
      const s = slideOf('units');
      on().focus = s.controls.includes(id) ? id : m.units.focus();
      cur().redraw(s);
      cur().hover(on().focus);
    }
    else if (sheet === 'upgrades' && m.upgrades) {
      // (A node put in view, or one bought: the sheet redrawn in place, the word pressed kept in focus where it still is,
      // else the keys' start.)
      shownNode = m.upgrades.press(id, shownNode);
      const s = slideOf('upgrades');
      on().focus = s.controls.includes(id) ? id : upgradeFocusOf(s);
      cur().redraw(s);
      cur().hover(on().focus);
    }
    else if (id === 'stay' || id === 'keep') back();
    else if (id === 'confirm') {
      if (sheet === 'restart') m.restart?.();
      else if (sheet === 'exit') m.exit?.();
      else if (sheet === 'quit') m.quit?.();
      else if (sheet === 'reset') m.reset();
    }
  };
  const controlsNow = () => slideOf(on().id).controls;
  /** The sheets' marks painted ahead: none during play (each mark a few ms, a ruled line more: a battle's frame came
   * 27-34 ms while they were painted in its idle moments). At the first ESC, the list's in the frames' slices while the
   * screen comes down (its slide waits for them); once it lies on the screen, the other sheets', OPTIONS first. */
  let warmed: 'none' | 'list' | 'all' = 'none';
  const warmRest = () => {
    warmed = 'all';
    (sheetBoard ?? board).warmSoon([...(m.units ? [slideOf('units')] : []), ...(m.upgrades?.ahead() ?? []), slideOf('options'), optionsSlide({ head: { left: PLACE, right: 'OPTIONS' }, volumeStep: stepNow(), isMuted: !m.sound.isMuted(), aimPrediction: !isAimPredicted(), projectorLight: !isProjectorLit() }), slideOf('controls'), ...(m.where === 'battle' ? [confirmOf('restart'), confirmOf('exit')] : []), confirmOf('reset'), slideOf('graphics')]);
  };
  const keys = pauseKeys({
    isOpen: () => isOpen, open, back: () => { if (!m.isBusy?.()) back(); },
    focus: () => Math.max(0, controlsNow().indexOf(on().focus ?? '')), count: () => controlsNow().length,
    setFocus: k => { if (!cur().isLive) return; const id = controlsNow()[k] ?? null; on().focus = id; cur().hover(id); },
    isLeverAt: k => on().id === 'options' && controlsNow()[k] === 'volume',
    stepVolume: by => { m.sound.setVolume(Math.max(0, Math.min(VOLUME_STEPS, stepNow() + by)) / VOLUME_STEPS); redraw(); },
    // (A press only once the sheet has landed: the owner's slide change takes no input on its way.)
    pressAt: k => { const id = controlsNow()[k]; if (id && cur().isLive && !slideOf(on().id).items.some(it => it.kind === 'scale' && it.id === id)) { if (stack.length === 1) (sheetBoard ? pressList : act)(id); else act(id); } },
    release: () => {}, redraw: () => {},
  });
  bindKeys('pause', sheetBoard ? dockedKeys(keys, () => isOpen && stack.length > 1) : keys, signal);
  signal?.addEventListener('abort', () => clearInterval(timer));
  return {
    isOpen: () => isOpen,
    /** The sheet on under the list (null: the list alone, or the menu shut): the room's camera frames it. */
    sheet: (): SheetId | null => (isOpen && stack.length > 1 ? on().id : null),
    /** Opens the menu (the stopwatch's menu pusher), or rolls it up. */
    toggle() { open(!isOpen); },
    /** The menu for this frame: closed if the battle runs again (`isPaused` false) or another panel took the screen;
     * redrawn when the sound or the aim changed by their own keys (M, - and =). */
    update(isPaused?: boolean) {
      // (Docked: the list up whenever it may be; a sheet under it given up when another panel (a briefing) took the
      // middle screen.)
      if (sheetBoard && !isOpen) { open(true); return; }
      if (!isOpen) return;
      if (board.kind !== KIND) { isOpen = false; stack = []; clearInterval(timer); return; }
      if (sheetBoard && onSheet() && sheetBoard.kind !== KIND) { stack = stack.slice(0, 1); clearInterval(timer); }
      if (isPaused === false) { open(false); return; }
      if (warmed === 'list' && board.isLive) warmRest();
      if (stateNow() !== shown) redraw();
    },
  };
}

/** The docked menu's keys (the ops room): the menu's keys over `keys`, but the list never closed by them and the keys it
 * does not use passed on (the table's digits): Escape only with a sheet down (`hasSheet`: back one), Space and P only
 * then; the arrows, Enter, - and = the menu's. */
function dockedKeys(keys: ReturnType<typeof pauseKeys>, hasSheet: () => boolean): ReturnType<typeof pauseKeys> {
  const MENU = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', 'NumpadEnter', 'Minus', 'Equal']);
  return {
    down(e) {
      if (e.altKey || e.ctrlKey || e.metaKey) return false;
      const isSheetKey = e.code === 'Escape' || e.code === 'Space' || e.code === 'KeyP';
      if (isSheetKey ? !hasSheet() : !MENU.has(e.code)) return false;
      return keys.down?.(e) ?? false;
    },
    ...(keys.up ? { up: keys.up } : {}),
  };
}
