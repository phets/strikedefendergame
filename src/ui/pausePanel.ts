/**
 * The pause panel (a video game's menu in play, of the field kit, src/ui/kit.ts): one metal panel at the centre,
 * tilted back, with three rows and no word (docs/HOUSE-RULES.md 0b):
 *
 * - sound: a lever in a slot with eleven ticks (the volume, 0 to 10) and a round mute cap;
 * - picture: three square caps, one to three bars (low, medium, high), the chosen one's lamp green;
 * - leave or go on: back to the chapter, the mission again (square caps), and go on (a larger round cap ringed in
 *   cerise: the default).
 *
 * It opens with the clock's menu cap or Escape, holding the game, and never on a plain pause: the player pauses with
 * Space, P or the pause cap to aim and order on the map, which the panel would cover. Go on, Escape, Space or P close
 * it and let the game run. The arrow keys move between the controls (the one in focus is ringed), Enter presses it.
 * A cap that throws the mission away (the chapter, again, and a picture level, which loads the page again) acts on
 * release after a 600 ms hold, a cerise arc closing round it meanwhile, so no confirming sentence is needed.
 *
 * Drawing and input only: what each control does is the caller's (`PauseActions`).
 *
 * @module
 */
import againGlyph from './glyphs/again.svg?raw';
import chapterGlyph from './glyphs/chapter.svg?raw';
import level1Glyph from './glyphs/level-1.svg?raw';
import level2Glyph from './glyphs/level-2.svg?raw';
import level3Glyph from './glyphs/level-3.svg?raw';
import muteGlyph from './glyphs/mute.svg?raw';
import pictureGlyph from './glyphs/picture.svg?raw';
import playGlyph from './glyphs/play.svg?raw';
import soundGlyph from './glyphs/sound.svg?raw';
import { useKit } from './kit';
import sheet from './pause.css?inline';

/** What the panel's controls do and read. */
export interface PauseActions {
  /** The volume, 0 to 1, and the mute (src/audio/audio.ts keeps them). */
  volume(): number;
  setVolume(v: number): void;
  isMuted(): boolean;
  setMuted(isMuted: boolean): void;
  /** The picture's level chosen (0 low, 1 medium, 2 high), or null while the game chooses by itself. */
  level(): number | null;
  setLevel(level: number): void;
  /** Holds the game (the panel opening) and lets it run (go on). */
  hold(): void;
  resume(): void;
  /** Back to the chapter; the mission again. */
  chapter(): void;
  again(): void;
}

/** The lever's steps: the volume 0 to 10. */
export const VOLUME_STEPS = 10;

/** The volume step (0 to VOLUME_STEPS) under a press `x` px along a slot `width` px long. */
export function stepAt(x: number, width: number): number {
  return Math.max(0, Math.min(VOLUME_STEPS, Math.round((x / Math.max(1, width)) * VOLUME_STEPS)));
}

/** How long a cap that throws the mission away must be held, ms. */
export const HOLD_MS = 600;

/** The arc that closes round a held cap. */
const ARC = '<svg class="arc" viewBox="0 0 100 100"><circle cx="50" cy="50" r="46"/></svg>';

/** The panel, added to the page; returns its opening, and its update for each frame. */
export function pausePanel(actions: PauseActions, at: HTMLElement = document.body, signal?: AbortSignal) {
  const host = at.appendChild(Object.assign(document.createElement('div'), { className: 'pause' }));
  useKit(host, { id: 'kit-pause-sheet', sheet });
  const cap = (name: string, glyph: string, more = '') => `<button class="cap ${name}" data-do="${name}" data-sound="tile" tabindex="-1">${glyph}${more}</button>`;
  const level = (k: number, glyph: string) => `<div class="level" data-level="${k}"><i></i>${cap(`level${k}`, glyph, ARC)}</div>`;
  host.innerHTML = '<div class="panel kit-solid">'
    + `<div class="line"><div class="sign">${soundGlyph}</div><div class="lever" data-do="lever"><div class="ticks"></div><div class="slot"></div><div class="knob"></div></div>${cap('mute round', muteGlyph)}</div>`
    + `<div class="line"><div class="sign">${pictureGlyph}</div><div class="levels">${level(0, level1Glyph)}${level(1, level2Glyph)}${level(2, level3Glyph)}</div></div>`
    + `<div class="line">${cap('chapter', chapterGlyph, ARC)}${cap('again', againGlyph, ARC)}${cap('resume round', playGlyph)}</div></div>`;
  const q = <T extends HTMLElement>(sel: string) => host.querySelector<T>(sel)!;
  const lever = q('.lever'), knob = q('.knob'), mute = q('.mute'), levels = [...host.querySelectorAll<HTMLElement>('.level')];
  /** The controls in the arrow keys' order, the default (go on) last. */
  const controls = [lever, mute, ...levels.map(l => l.querySelector<HTMLElement>('.cap')!), q('.chapter'), q('.again'), q('.resume')];
  let focus = controls.length - 1, shown = '';
  const isOpen = () => host.classList.contains('open');
  const open = (willOpen: boolean) => {
    if (willOpen === isOpen()) return;
    host.classList.toggle('open', willOpen);
    if (willOpen) { focus = controls.length - 1; actions.hold(); } else actions.resume();
    shown = '';
  };
  /** What a control does at once. */
  const act = (what: string) => {
    if (what === 'mute') actions.setMuted(!actions.isMuted());
    if (what === 'resume') open(false);
    if (what === 'chapter') actions.chapter();
    if (what === 'again') actions.again();
    if (what.startsWith('level')) actions.setLevel(Number(what.slice(5)));
  };
  /** The cap being held (one that throws the mission away), and when its hold began. */
  let held: { el: HTMLElement; at: number } | null = null;
  const press = (el: HTMLElement) => {
    const what = el.dataset.do!.split(' ')[0]!;
    if (what === 'lever') return;
    if (el.querySelector('.arc')) { held = { el, at: performance.now() }; el.classList.add('holding'); } else act(what);
  };
  const release = () => {
    if (!held) return;
    const { el, at } = held;
    held = null;
    el.classList.remove('holding');
    if (performance.now() - at >= HOLD_MS) act(el.dataset.do!.split(' ')[0]!);
  };
  const slide = (e: PointerEvent) => { const r = q('.slot').getBoundingClientRect(); actions.setVolume(stepAt(e.clientX - r.left, r.width) / VOLUME_STEPS); };
  // Every press on the panel is the panel's (none reaches the map).
  host.addEventListener('pointerdown', e => {
    e.stopPropagation();
    e.preventDefault();
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-do]');
    if (!el) return;
    focus = controls.indexOf(el);
    shown = '';
    if (el === lever) { lever.setPointerCapture(e.pointerId); slide(e); } else press(el);
  });
  lever.addEventListener('pointermove', e => { if (lever.hasPointerCapture(e.pointerId)) slide(e); });
  window.addEventListener('pointerup', release, { signal });
  // Before the other keys' listeners: Escape opens the panel only when it closes nothing else (the request tray), and
  // while the panel is open the keys are its own.
  window.addEventListener('keydown', e => {
    if (!isOpen()) { if (e.code === 'Escape' && !document.querySelector('.tray.open')) open(true); return; }
    e.stopImmediatePropagation();
    e.preventDefault();
    const at = controls[focus]!;
    if (e.code === 'Escape' || e.code === 'Space' || e.code === 'KeyP') open(false);
    else if (e.code === 'ArrowRight' || e.code === 'ArrowDown') focus = (focus + 1) % controls.length;
    else if (e.code === 'ArrowLeft' || e.code === 'ArrowUp') focus = (focus + controls.length - 1) % controls.length;
    else if ((e.code === 'Minus' || e.code === 'Equal') && at === lever) actions.setVolume(Math.round(actions.volume() * VOLUME_STEPS + (e.code === 'Equal' ? 1 : -1)) / VOLUME_STEPS);
    else if (e.code === 'Enter' && !e.repeat) press(at);
    shown = '';
  }, { capture: true, signal });
  window.addEventListener('keyup', e => { if (e.code === 'Enter') release(); }, { capture: true, signal });
  return {
    isOpen,
    /** Opens the panel (the clock's menu cap), or closes it. */
    toggle() { open(!isOpen()); },
    /** The panel for this frame, written only when something changes; it closes itself if the game runs again. */
    update(isPaused: boolean) {
      if (!isOpen()) return;
      if (!isPaused) { host.classList.remove('open'); return; }
      const step = Math.round(actions.volume() * VOLUME_STEPS), key = `${step} ${actions.isMuted()} ${actions.level()} ${focus}`;
      if (key === shown) return;
      shown = key;
      knob.style.left = `${(100 * step) / VOLUME_STEPS}%`;
      // (The volume as a share, for a style whose ticks light up to it.)
      lever.style.setProperty('--volume', `${step / VOLUME_STEPS}`);
      mute.classList.toggle('on', actions.isMuted());
      levels.forEach((l, k) => { l.classList.toggle('on', actions.level() === k); l.querySelector('.cap')!.classList.toggle('on', actions.level() === k); });
      controls.forEach((c, k) => c.classList.toggle('focus', k === focus));
    },
  };
}
