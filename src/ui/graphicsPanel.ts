/**
 * The graphics panel (in the strike video game; the owner, 2026-12-04): every setting of the picture on one metal panel
 * of the field kit (src/ui/kit.ts), opened and closed with G and closed with Escape, the game held while it is open.
 *
 * - The presets in a row at the top, numbered (the rungs: 0 the full look … 5, L70, L100; 5, 3 and 0 carry the old
 *   pause menu's low, medium and high bars): one sets every setting at once; its lamp lights while the settings are
 *   all its own, none once one is changed by hand. Beside them the stats.js overlay's cap, and the live GPU and frame
 *   time (ms) and the picture's size.
 * - Below, three sections (the picture; light and shadow; the world), one control a setting
 *   (src/render/look/graphicsSettings.ts SETTINGS): a square cap with its lamp (on or off), or a lever with its value
 *   beside it; each with its name under it, one or two words (the owner's exception to the no-words rule, this panel
 *   only).
 *
 * Every change is put into the picture at once, behind the panel, and kept (the caller's `set`). Drawing and input
 * only: what each control does is the caller's (`GraphicsActions`).
 *
 * @module
 */
import { useKit } from './kit';
import sheet from './graphics.css?inline';
import type { Rung } from '../render/look/quality';
import { presetMatching, presetOf, SETTINGS, withSetting, type Group, type Setting } from '../render/look/graphicsSettings';
import { GRAPHICS_GLYPHS } from './graphicsGlyphs';
import { glyphFile } from './glyphs';
import type { KeyListener } from './keymap';

/** The pictograms drawn here (src/ui/glyphs). */
const pictureGlyph = glyphFile('picture');

/** What the panel's controls act on: the settings held and setting them, the stats overlay, the live numbers, and
 * holding the game while the panel is open. */
interface GraphicsActions {
  get(): Rung;
  /** Puts `r` in; resolves once it is (its pipelines built: the pressed control's lamp blinks till then). */
  set(r: Rung): Promise<void> | void;
  stats(): boolean;
  setStats(on: boolean): void;
  /** The last frame's GPU time (null without timestamps: its line left out), the frames' average time, ms, and the picture's size, px. */
  live(): { gpuMs: number | null; cpuMs: number; w: number; h: number };
  hold(): void;
  release(): void;
}

/** The presets' caps: their rung, its label, and the old low/medium/high bars (1 to 3) where it had them. */
const PRESETS: readonly { k: number; label: string; bars?: number }[] = [
  { k: 0, label: '0', bars: 3 }, { k: 1, label: '1' }, { k: 2, label: '2' }, { k: 3, label: '3', bars: 2 }, { k: 4, label: '4' }, { k: 5, label: '5', bars: 1 }, { k: 6, label: 'L70' }, { k: 7, label: 'L100' },
];

/** A lever's value as shown beside it. */
const shownValue = (s: Extract<Setting, { kind: 'lever' }>, v: number) => (s.step >= 1 ? String(v) : v.toFixed(2));

/** The panel's markup. */
function markup(): string {
  const cap = (k: string, glyph: string, label: string, more = '') => `<div class="ctl"><button class="cap" data-do="${k}" tabindex="-1"><i></i>${glyph}${more}</button><b>${label}</b></div>`;
  const lever = (s: Extract<Setting, { kind: 'lever' }>) => `<div class="ctl wide"><div class="lever" data-do="${s.key}"><span class="sign">${GRAPHICS_GLYPHS[s.key] ?? ''}</span><div class="ticks" style="--ticks:${Math.min(20, Math.round((s.max - s.min) / s.step))}"></div><div class="slot"></div><div class="knob"></div><span class="val"></span></div><b>${s.label}</b></div>`;
  const control = (s: Setting) => (s.kind === 'lever' ? lever(s) : cap(s.key, GRAPHICS_GLYPHS[s.key] ?? '', s.label));
  const group = (g: Group) => `<div class="section">${SETTINGS.filter(s => s.group === g && s.kind === 'lever').map(control).join('')}<div class="caps">${SETTINGS.filter(s => s.group === g && s.kind === 'cap').map(control).join('')}</div></div>`;
  const preset = (p: (typeof PRESETS)[number]) => cap(`preset${p.k}`, `<span class="num">${p.label}</span>${p.bars ? `<span class="bars">${'<s></s>'.repeat(p.bars)}</span>` : ''}`, '');
  return '<div class="panel kit-solid">'
    + `<div class="presets"><div class="sign">${pictureGlyph}</div>${PRESETS.map(preset).join('')}${cap('stats', GRAPHICS_GLYPHS.stats ?? '', 'STATS')}<div class="live"><div data-live-row="gpu" hidden><small>GPU</small><span data-live="gpu"></span></div><div><small>MS</small><span data-live="cpu">–</span></div><div data-live="size"></div></div></div>`
    + `<div class="sections">${group('picture')}${group('light')}${group('world')}</div></div>`;
}

/** The value lever `s` takes from a press `x` px across the page, its slot standing at `slot` (px): the share of the
 * slot's width, held to its ends, of the lever's range. */
export const leverValue = (s: Extract<Setting, { kind: 'lever' }>, x: number, slot: { left: number; width: number }): number => s.min + Math.max(0, Math.min(1, (x - slot.left) / Math.max(1, slot.width))) * (s.max - s.min);

/** Every control in `host` shown as the settings `actions` hold stand: the caps lit, the levers' knobs and values, the
 * preset matching them, the stats cap. */
function showControls(host: HTMLElement, actions: GraphicsActions): void {
  const q = (sel: string) => host.querySelector<HTMLElement>(sel);
  const r = actions.get(), preset = presetMatching(r);
  for (const s of SETTINGS) {
    if (s.kind === 'cap') { q(`[data-do="${s.key}"]`)?.classList.toggle('on', r[s.key]); continue; }
    const lever = q(`.lever[data-do="${s.key}"]`)!, v = r[s.key];
    lever.querySelector<HTMLElement>('.knob')!.style.left = `${((v - s.min) / (s.max - s.min)) * 100}%`;
    lever.querySelector<HTMLElement>('.val')!.textContent = shownValue(s, v);
  }
  for (const p of PRESETS) q(`[data-do="preset${p.k}"]`)?.classList.toggle('on', p.k === preset);
  q('[data-do="stats"]')?.classList.toggle('on', actions.stats());
}

/** The live numbers `l` written in `host`. The GPU's time where its timestamps are measured (the stats overlay kept on
 * when the page loaded: src/game/gpu.ts); its line left out where they are not, the table's included. */
function showLive(host: HTMLElement, l: ReturnType<GraphicsActions['live']>): void {
  const q = (sel: string) => host.querySelector<HTMLElement>(sel)!;
  q('[data-live-row="gpu"]').hidden = l.gpuMs === null;
  if (l.gpuMs !== null) q('[data-live="gpu"]').textContent = l.gpuMs.toFixed(1);
  q('[data-live="cpu"]').textContent = l.cpuMs.toFixed(1);
  q('[data-live="size"]').textContent = `${l.w}×${l.h}`;
}

/** The graphics panel's keys: G opens and closes it (not typed in a field, held or with Ctrl or Meta, and not over the
 * open pause panel: `isPauseOpen`); while it is open every key is its own, Escape closing it. */
export function graphicsKeys(p: { isOpen(): boolean; open(willOpen: boolean): void; isPauseOpen(): boolean }): KeyListener {
  return {
    down(e) {
      if (e.code === 'KeyG' && !e.repeat && !e.ctrlKey && !e.metaKey && !(e.target as HTMLElement | null)?.closest?.('input, textarea')) {
        if (!p.isOpen() && p.isPauseOpen()) return false;
        p.open(!p.isOpen());
        return true;
      }
      if (!p.isOpen()) return false;
      e.preventDefault();
      if (e.code === 'Escape') p.open(false);
      return true;
    },
  };
}

/** The panel, added to the page; returns its toggle and whether it is open. */
export function graphicsPanel(actions: GraphicsActions, at: HTMLElement = document.body, signal?: AbortSignal) {
  const host = at.appendChild(Object.assign(document.createElement('div'), { className: 'graphics' }));
  useKit(host, { id: 'kit-graphics-sheet', sheet });
  host.innerHTML = markup();
  const q = <T extends HTMLElement>(sel: string) => host.querySelector<T>(sel);
  const isOpen = () => host.classList.contains('open');
  let liveTimer = 0;
  const show = () => showControls(host, actions);
  /** The live numbers, four times a second while open. */
  const live = () => showLive(host, actions.live());
  const open = (willOpen: boolean) => {
    if (willOpen === isOpen()) return;
    host.classList.toggle('open', willOpen);
    clearInterval(liveTimer);
    if (willOpen) { actions.hold(); show(); live(); liveTimer = window.setInterval(live, 250); } else actions.release();
  };
  /** `r` put in from control `el`: its lamp blinks until it is (a change whose pipelines are still being built takes a
   * moment; never a still panel that looks hung). */
  const apply = (el: Element | null, r: Rung) => {
    const done = actions.set(r);
    if (!done) return;
    el?.classList.add('applying');
    void Promise.resolve(done).finally(() => { el?.classList.remove('applying'); show(); });
  };
  /** What a press on control `what` does. */
  const press = (what: string) => {
    const el = q(`[data-do="${what}"]`);
    if (what === 'stats') actions.setStats(!actions.stats());
    else if (what.startsWith('preset')) apply(el, presetOf(Number(what.slice(6))));
    else { const s = SETTINGS.find(x => x.key === what); if (s?.kind === 'cap') apply(el, withSetting(actions.get(), s, !actions.get()[s.key])); }
    show();
  };
  /** Lever `el` set from a press `x` px across the page. */
  const slide = (el: HTMLElement, x: number) => {
    const s = SETTINGS.find(v => v.key === el.dataset.do)!, r = el.querySelector('.slot')!.getBoundingClientRect();
    if (s.kind !== 'lever') return;
    const next = withSetting(actions.get(), s, leverValue(s, x, r));
    if (next[s.key] !== actions.get()[s.key]) apply(el, next);
    show();
  };
  // Every press on the panel is the panel's (none reaches the map).
  host.addEventListener('pointerdown', e => {
    e.stopPropagation();
    e.preventDefault();
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-do]');
    if (!el) return;
    if (el.classList.contains('lever')) { el.setPointerCapture(e.pointerId); slide(el, e.clientX); } else press(el.dataset.do!);
  });
  host.addEventListener('pointermove', e => { const el = (e.target as HTMLElement).closest<HTMLElement>('.lever'); if (el?.hasPointerCapture(e.pointerId)) slide(el, e.clientX); });
  // (Registered before the pause panel's: Escape here closes this panel only, and while it is open the keys are its own.)
  const keys = graphicsKeys({ isOpen, open, isPauseOpen: () => !!document.querySelector('.pause.open') });
  window.addEventListener('keydown', e => { if (keys.down!(e)) e.stopImmediatePropagation(); }, { capture: true, signal });
  signal?.addEventListener('abort', () => { clearInterval(liveTimer); host.remove(); });
  return { isOpen, toggle: () => open(!isOpen()) };
}
