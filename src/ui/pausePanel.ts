/**
 * The pause panel (a video game's menu in play, of the field kit, src/ui/kit.ts): one metal panel at the centre,
 * tilted back, with two rows and no word (docs/HOUSE-RULES.md 0b); the picture's settings are the graphics panel's (G,
 * src/ui/graphicsPanel.ts: the owner, 2026-12-04):
 *
 * - sound: a lever in a slot with eleven ticks (the volume, 0 to 10) and a round mute cap;
 * - leave or go on: back to the chapter, the mission again (square caps), and go on (a larger round cap ringed in
 *   cerise: the default).
 *
 * It opens with the clock's menu cap or Escape, holding the game, and never on a plain pause: the player pauses with
 * Space, P or the pause cap to aim and order on the map, which the panel would cover. Go on, Escape, Space or P close
 * it and let the game run. The arrow keys move between the controls (the one in focus is ringed), Enter presses it.
 * A cap that throws the mission away (the chapter, again) acts on
 * release after a 600 ms hold, a cerise arc closing round it meanwhile, so no confirming sentence is needed.
 *
 * Drawing and input only: what each control does is the caller's (`PauseActions`).
 *
 * @module
 */
import { useKit } from './kit';
import sheet from './pause.css?inline';
import { glyphFile } from './glyphs';
import type { KeyListener } from './keymap';

/** The pictograms drawn here (src/ui/glyphs). */
const againGlyph = glyphFile('again'), chapterGlyph = glyphFile('chapter'), muteGlyph = glyphFile('mute'), playGlyph = glyphFile('play'), soundGlyph = glyphFile('sound');

/** What the panel's controls do and read. */
export interface PauseActions {
  /** The volume, 0 to 1, and the mute (src/audio/audio.ts keeps them). */
  volume(): number;
  setVolume(v: number): void;
  isMuted(): boolean;
  setMuted(isMuted: boolean): void;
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
const HOLD_MS = 600;

/** The arc that closes round a held cap. */
const ARC = '<svg class="arc" viewBox="0 0 100 100"><circle cx="50" cy="50" r="46"/></svg>';

/** A cap: a square push-button doing `name`, its pictogram `glyph`, and `more` inside it (a held cap's arc). */
const cap = (name: string, glyph: string, more = '') => `<button class="cap ${name}" data-do="${name}" data-sound="tile" tabindex="-1">${glyph}${more}</button>`;

/** The panel's inside: the sound's line (its sign, the volume lever, the mute cap) and the mission's (back to the
 * chapter and again, each held; go on). */
const panelHtml = (): string => '<div class="panel kit-solid">'
  + `<div class="line"><div class="sign">${soundGlyph}</div><div class="lever" data-do="lever"><div class="ticks"></div><div class="slot"></div><div class="knob"></div></div>${cap('mute round', muteGlyph)}</div>`
  + `<div class="line">${cap('chapter', chapterGlyph, ARC)}${cap('again', againGlyph, ARC)}${cap('resume round', playGlyph)}</div></div>`;

/** Where the arrow key `code` moves the keyboard's focus from `focus` among `n` controls (round the end), or null for
 * another key. */
export function focusAfter(code: string, focus: number, n: number): number | null {
  if (code === 'ArrowRight' || code === 'ArrowDown') return (focus + 1) % n;
  if (code === 'ArrowLeft' || code === 'ArrowUp') return (focus + n - 1) % n;
  return null;
}

/** The presses of the panel's caps, `act` doing what a cap does: a cap that throws the mission away (with an arc) acts
 * only once held HOLD_MS, a press on another at once; the lever is no cap. */
function holdCaps(act: (what: string) => void): { press(el: HTMLElement): void; release(): void } {
  /** The cap being held, and when its hold began. */
  let held: { el: HTMLElement; at: number } | null = null;
  return {
    press(el) {
      const what = el.dataset.do!.split(' ')[0]!;
      if (what === 'lever') return;
      if (el.querySelector('.arc')) { held = { el, at: performance.now() }; el.classList.add('holding'); } else act(what);
    },
    release() {
      if (!held) return;
      const { el, at } = held;
      held = null;
      el.classList.remove('holding');
      if (performance.now() - at >= HOLD_MS) act(el.dataset.do!.split(' ')[0]!);
    },
  };
}

/** What the pause panel's keys move: whether it is open, its opening, the control in focus (of `count`, in the arrow
 * keys' order), whether that is the volume lever, the lever's step, a control's press and release, and its redraw. */
interface PauseKeyParts {
  isOpen(): boolean;
  open(willOpen: boolean): void;
  focus(): number;
  setFocus(k: number): void;
  count: number;
  isLeverAt(k: number): boolean;
  stepVolume(by: 1 | -1): void;
  pressAt(k: number): void;
  release(): void;
  redraw(): void;
}

/** The pause panel's keys: Escape opens it when nothing before it took the key (src/ui/keymap.ts); while it is open
 * every key is its own: Escape, Space and P close it, the arrows move the focus, - and = step the lever in focus,
 * Enter presses the control in focus (its release acts on a held cap). */
export function pauseKeys(p: PauseKeyParts): KeyListener {
  return {
    down(e) {
      if (!p.isOpen()) { if (e.code === 'Escape') p.open(true); return false; }
      e.preventDefault();
      const at = p.focus(), moved = focusAfter(e.code, at, p.count);
      if (e.code === 'Escape' || e.code === 'Space' || e.code === 'KeyP') p.open(false);
      else if (moved !== null) p.setFocus(moved);
      else if ((e.code === 'Minus' || e.code === 'Equal') && p.isLeverAt(at)) p.stepVolume(e.code === 'Equal' ? 1 : -1);
      else if (e.code === 'Enter' && !e.repeat) p.pressAt(at);
      p.redraw();
      return true;
    },
    up(e) { if (e.code === 'Enter') p.release(); },
  };
}

/** The panel, added to the page; returns its opening, and its update for each frame. */
export function pausePanel(actions: PauseActions, at: HTMLElement = document.body, signal?: AbortSignal) {
  const host = at.appendChild(Object.assign(document.createElement('div'), { className: 'pause' }));
  useKit(host, { id: 'kit-pause-sheet', sheet });
  host.innerHTML = panelHtml();
  const q = <T extends HTMLElement>(sel: string) => host.querySelector<T>(sel)!;
  const lever = q('.lever'), knob = q('.knob'), mute = q('.mute');
  /** The controls in the arrow keys' order, the default (go on) last. */
  const controls = [lever, mute, q('.chapter'), q('.again'), q('.resume')];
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
  };
  const { press, release } = holdCaps(act);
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
  // Before the other keys' listeners: Escape opens the panel only when it closes nothing else (a call being drawn,
  // src/ui/orderInput.ts, takes its Escape first), and while the panel is open the keys are its own.
  const keys = pauseKeys({
    isOpen, open, focus: () => focus, setFocus: k => { focus = k; }, count: controls.length,
    isLeverAt: k => controls[k] === lever,
    stepVolume: by => actions.setVolume(Math.round(actions.volume() * VOLUME_STEPS + by) / VOLUME_STEPS),
    pressAt: k => press(controls[k]!), release, redraw: () => { shown = ''; },
  });
  window.addEventListener('keydown', e => { if (keys.down!(e)) e.stopImmediatePropagation(); }, { capture: true, signal });
  window.addEventListener('keyup', e => keys.up!(e), { capture: true, signal });
  return {
    isOpen,
    /** Opens the panel (the clock's menu cap), or closes it. */
    toggle() { open(!isOpen()); },
    /** The panel for this frame, written only when something changes; it closes itself if the game runs again. */
    update(isPaused: boolean) {
      if (!isOpen()) return;
      if (!isPaused) { host.classList.remove('open'); return; }
      const step = Math.round(actions.volume() * VOLUME_STEPS), key = `${step} ${actions.isMuted()} ${focus}`;
      if (key === shown) return;
      shown = key;
      knob.style.left = `${(100 * step) / VOLUME_STEPS}%`;
      // (The volume as a share, for a style whose ticks light up to it.)
      lever.style.setProperty('--volume', `${step / VOLUME_STEPS}`);
      mute.classList.toggle('on', actions.isMuted());
      controls.forEach((c, k) => c.classList.toggle('focus', k === focus));
    },
  };
}
