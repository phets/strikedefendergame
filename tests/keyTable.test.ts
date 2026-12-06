/**
 * Every key of the strike video game, screen by screen and state by state (src/ui/keymap.ts): what each listener does
 * with it, in order, and whether the page's default is kept from happening. Each row runs twice: with the listeners
 * added to the page as the game set them up before the key registry (the sound first, then the page's panels, then
 * each screen's, in their set-up order, the capture ones taking keys from later ones), and through the registry bound
 * in the opposite order. Both must give the row's answer: the registry changed no key.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { audioKeys } from '../src/audio/audioKeys';
import { balanceKeys } from '../src/ui/balancePanel';
import { panKeys } from '../src/ui/camera';
import { graphicsKeys } from '../src/ui/graphicsPanel';
import { createKeyRegistry, KEYMAP, type KeyListener, type KeyOwner } from '../src/ui/keymap';
import { dragKeys } from '../src/ui/orderInput';
import { chapterKeys } from '../src/ui/outer/chapterKeys';
import { pauseKeys } from '../src/ui/pausePanel';
import { shelfKeys, storeKeys } from '../src/ui/shelf/shelfKeys';
import { watchKeys } from '../src/ui/stopwatchInput';
import { styleKeys } from '../src/ui/style';
import { tableKeys } from '../src/ui/table/tableKeys';
import { fakePage, type FakeKey } from './support/keyPage';

/** A screen's state for a row: what is open or under way. */
interface State {
  drag?: boolean; store?: boolean; emptyStand?: boolean; graphics?: boolean; pause?: boolean; focus?: number;
  view?: 'table' | 'room' | 'seat'; tree?: boolean; picked?: string | null; busy?: boolean; hidden?: boolean;
}

/** The listeners of `screen` in their old set-up order, each noting what it does in `log`. */
function listenersOf(screen: 'battle' | 'table' | 'chapter', st: State, log: string[], wakes: { n: number }): [KeyOwner, KeyListener][] {
  const kept = { isMuted: false, volume: 0.5 };
  const page: [KeyOwner, KeyListener][] = [
    ['audio', audioKeys({ start: () => { wakes.n++; }, latch: k => log.push(`audio:latch ${k}`), kept, keep: () => log.push(`audio:${kept.isMuted ? 'muted' : 'sound'} ${kept.volume}`) })],
    ['balance', balanceKeys(() => log.push('balance:toggle'))],
    ['style', styleKeys(() => log.push('style:next'))],
  ];
  const isOpen = (k: 'graphics' | 'pause') => !!st[k];
  const graphics: [KeyOwner, KeyListener] = ['graphics', graphicsKeys({ isOpen: () => isOpen('graphics'), open: on => { st.graphics = on; log.push(`graphics:${on ? 'open' : 'close'}`); }, isPauseOpen: () => isOpen('pause') })];
  const missions = [{ id: 'a', isOpen: true }, { id: 'b', isOpen: true }, { id: 'c', isOpen: false }];
  if (screen === 'chapter') return [...page, ['chapter', chapterKeys({ isShown: () => !st.hidden, missions: () => missions, play: id => log.push(`chapter:play ${id}`) })]];
  if (screen === 'table') {
    return [...page, graphics, ['table', tableKeys({
      isLive: () => !st.busy, view: () => st.view ?? 'table', hasTree: () => !!st.tree, dropTree: () => log.push('table:dropTree'), back: () => log.push('table:back'),
      seatCount: () => 3, toSeat: k => log.push(`table:toSeat ${k}`), picked: () => st.picked ?? null, missions: () => missions, start: id => log.push(`table:start ${id}`),
    })]];
  }
  const held = new Set<string>(), hold = held.add.bind(held), drop = held.delete.bind(held);
  held.add = c => { log.push(`camera:hold ${c}`); return hold(c); };
  held.delete = c => { if (held.has(c)) log.push(`camera:drop ${c}`); return drop(c); };
  return [
    ...page,
    ['camera', panKeys(held)],
    ['orderDrag', dragKeys({ isDrawing: () => !!st.drag, cancel: () => { st.drag = false; log.push('order:cancel'); } })],
    ['store', storeKeys({ isOpen: () => !!st.store, close: () => { st.store = false; log.push('store:close'); } })],
    ['shelf', shelfKeys({ canStore: () => !!st.emptyStand, toggleStore: () => log.push('store:toggle'), count: () => 3, pick: k => log.push(`shelf:pick ${k}`) })],
    graphics,
    ['pause', pauseKeys({
      isOpen: () => isOpen('pause'), open: on => { st.pause = on; log.push(`pause:${on ? 'open' : 'close'}`); }, focus: () => st.focus ?? 4, setFocus: k => log.push(`pause:focus ${k}`),
      count: 5, isLeverAt: k => k === 0, stepVolume: by => log.push(`pause:volume ${by}`), pressAt: k => log.push(`pause:press ${k}`), release: () => log.push('pause:release'), redraw: () => {},
    })],
    ['watch', watchKeys({ act: p => log.push(`watch:act ${p}`), press: p => log.push(`watch:press ${p}`), faster: p => log.push(`watch:faster ${p}`) })],
  ];
}

/** A row: the screen, its state, the key (and how it is pressed), what is done, and whether the default is kept from
 * happening. */
type Row = [screen: 'battle' | 'table' | 'chapter', state: State, code: string, does: string[], isPrevented?: boolean, how?: Partial<FakeKey> & { inField?: boolean; inTable?: boolean }];

const ROWS: Row[] = [
  // Escape in the battle: the first thing open or under way takes it.
  ['battle', {}, 'Escape', ['pause:open', 'watch:press menu']],
  ['battle', { drag: true }, 'Escape', ['order:cancel'], true],
  ['battle', { store: true }, 'Escape', ['store:close']],
  ['battle', { store: true, drag: true }, 'Escape', ['order:cancel'], true],
  ['battle', { graphics: true }, 'Escape', ['graphics:close'], true],
  ['battle', { graphics: true, drag: true }, 'Escape', ['order:cancel'], true],
  ['battle', { graphics: true, store: true }, 'Escape', ['store:close']],
  ['battle', { pause: true }, 'Escape', ['pause:close'], true],
  ['battle', { pause: true, store: true }, 'Escape', ['store:close']],
  // The clock: P and Space press the crown, the pause panel closes on them; [ and ] the speed.
  ['battle', {}, 'KeyP', ['watch:act crown'], true],
  ['battle', { pause: true }, 'KeyP', ['pause:close'], true],
  ['battle', {}, 'Space', ['watch:act crown'], true],
  ['battle', { pause: true }, 'Space', ['pause:close'], true],
  ['battle', { graphics: true }, 'Space', [], true],
  ['battle', {}, 'BracketRight', ['watch:faster faster']],
  ['battle', {}, 'BracketLeft', ['watch:act slower']],
  ['battle', { pause: true }, 'BracketRight', [], true],
  // G: the graphics panel, never over the pause panel, nor typed in a field, held or with Ctrl.
  ['battle', {}, 'KeyG', ['graphics:open']],
  ['battle', { graphics: true }, 'KeyG', ['graphics:close']],
  ['battle', { pause: true }, 'KeyG', [], true],
  ['battle', {}, 'KeyG', [], false, { inField: true }],
  ['battle', {}, 'KeyG', [], false, { ctrlKey: true }],
  ['battle', {}, 'KeyG', [], false, { repeat: true }],
  // R and the digits: the sound latches first, the shelf acts after.
  ['battle', { emptyStand: true }, 'KeyR', ['audio:latch tile', 'store:toggle']],
  ['battle', {}, 'KeyR', ['audio:latch tile']],
  ['battle', { emptyStand: true }, 'KeyR', [], false, { ctrlKey: true }],
  ['battle', {}, 'Digit2', ['audio:latch card', 'shelf:pick 1']],
  ['battle', {}, 'Digit5', ['audio:latch card']],
  ['battle', { pause: true }, 'Digit2', ['audio:latch card'], true],
  ['battle', { graphics: true }, 'Digit2', ['audio:latch card'], true],
  // The sound's keys, heard before any panel takes them; the pause panel's lever after them.
  ['battle', {}, 'KeyM', ['audio:muted 0.5']],
  ['battle', { pause: true }, 'KeyM', ['audio:muted 0.5'], true],
  ['battle', {}, 'Minus', ['audio:sound 0.4']],
  ['battle', { pause: true, focus: 0 }, 'Minus', ['audio:sound 0.4', 'pause:volume -1'], true],
  ['battle', { pause: true, focus: 2 }, 'Equal', ['audio:sound 0.6'], true],
  // The pause panel's focus and presses.
  ['battle', { pause: true }, 'ArrowRight', ['pause:focus 0'], true],
  ['battle', { pause: true, focus: 1 }, 'ArrowUp', ['pause:focus 0'], true],
  ['battle', {}, 'ArrowLeft', []],
  ['battle', { pause: true }, 'Enter', ['pause:press 4', 'pause:release'], true],
  ['battle', { pause: true }, 'Enter', ['pause:release'], true, { repeat: true }],
  // (Enter's release always reaches the pause panel: a no-op with no cap held.)
  ['battle', {}, 'Enter', ['pause:release']],
  // The camera's pan keys: held from press to release; a press a panel takes is never held.
  ['battle', {}, 'KeyW', ['camera:hold KeyW', 'camera:drop KeyW']],
  ['battle', { pause: true }, 'KeyD', [], true],
  ['battle', { graphics: true }, 'KeyA', [], true],
  // The page's keys.
  ['battle', {}, 'F2', ['balance:toggle'], true],
  ['battle', { pause: true }, 'F2', [], true],
  ['battle', {}, 'F4', ['style:next'], true],
  ['battle', {}, 'F4', [], false, { altKey: true }],
  // A key typed in the balance table: the first half hears it, the last half never.
  ['battle', {}, 'Escape', ['pause:open'], false, { inTable: true }],
  ['battle', {}, 'KeyP', [], false, { inTable: true }],
  ['battle', {}, 'KeyM', ['audio:muted 0.5'], false, { inTable: true }],
  // The chapter table.
  ['table', {}, 'Escape', ['table:back']],
  ['table', { tree: true }, 'Escape', ['table:dropTree']],
  ['table', { graphics: true }, 'Escape', ['graphics:close'], true],
  ['table', { busy: true }, 'Escape', []],
  ['table', {}, 'Escape', [], false, { altKey: true }],
  ['table', {}, 'Digit2', ['audio:latch card', 'table:start b']],
  ['table', {}, 'Digit3', ['audio:latch card']],
  ['table', {}, 'Digit2', ['audio:latch card'], false, { repeat: true }],
  ['table', { view: 'room' }, 'Digit2', ['audio:latch card', 'table:toSeat 1']],
  ['table', { view: 'room' }, 'Digit4', ['audio:latch card']],
  ['table', { view: 'seat' }, 'Digit2', ['audio:latch card']],
  ['table', { view: 'seat' }, 'Escape', ['table:back']],
  ['table', { picked: 'a' }, 'Enter', ['table:start a'], true],
  ['table', { picked: 'a' }, 'Space', ['table:start a'], true],
  ['table', {}, 'Enter', []],
  ['table', {}, 'KeyG', ['graphics:open']],
  ['table', { graphics: true }, 'Digit2', ['audio:latch card'], true],
  ['table', {}, 'KeyR', ['audio:latch tile']],
  ['table', {}, 'KeyP', []],
  ['table', {}, 'F2', ['balance:toggle'], true],
  // The plain chapter screen.
  ['chapter', {}, 'Digit1', ['audio:latch card', 'chapter:play a']],
  ['chapter', {}, 'Digit3', ['audio:latch card']],
  ['chapter', { hidden: true }, 'Digit1', ['audio:latch card']],
  ['chapter', {}, 'Digit1', ['audio:latch card'], false, { ctrlKey: true }],
];

/** Which half of the page each listener heard keys in before the registry. */
const FIRST = new Set(KEYMAP.filter(r => r.phase === 'first').map(r => r.id as string));

/** Presses the row's key on a page of `screen` wired `how`: the log, the default kept or not, the wakes. */
function run(row: Row, how: 'old' | 'registry') {
  const [screen, state, code, , , o = {}] = row, log: string[] = [], wakes = { n: 0 }, page = fakePage();
  const listeners = listenersOf(screen, { ...state }, log, wakes);
  if (how === 'old') {
    for (const [id, l] of listeners) {
      const capture = FIRST.has(id);
      if (l.down) page.addEventListener('keydown', e => { if (l.down!(e as unknown as KeyboardEvent)) e.stopImmediatePropagation(); }, { capture });
      if (l.up) page.addEventListener('keyup', e => l.up!(e as unknown as KeyboardEvent), { capture });
    }
  } else {
    const keys = createKeyRegistry(page as unknown as EventTarget);
    for (const [id, l] of [...listeners].reverse()) keys.bind(id, l);
  }
  const { inField, inTable, ...rest } = o, field = { closest: () => ({}) };
  const e = page.press(code, { ...rest, ...(inField ? { target: field } : {}), ...(inTable ? { onElement: k => k.stopPropagation() } : {}) });
  return { log, isPrevented: e.defaultPrevented, wakes: wakes.n };
}

describe('every key, screen by screen', () => {
  for (const how of ['old', 'registry'] as const) {
    describe(how === 'old' ? 'as the listeners were set up before the registry' : 'through the key registry', () => {
      for (const row of ROWS) {
        const [screen, state, code, does, isPrevented = false, o] = row;
        it(`${screen} ${JSON.stringify(state)} ${code}${o ? ` ${JSON.stringify(o)}` : ''}: ${does.join(', ') || 'nothing'}`, () => {
          const r = run(row, how);
          expect(r.log).toEqual(does);
          expect(r.isPrevented).toBe(isPrevented);
          // Every key starts the sound, also one a panel takes.
          expect(r.wakes).toBe(1);
        });
      }
    });
  }
});
