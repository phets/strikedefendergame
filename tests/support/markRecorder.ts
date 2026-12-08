/**
 * A stand-in for the marks layer (a video game; src/render/marks/markLayer.ts) for the tests: every shape a frame adds,
 * in order, with its space, its kind and what it was given, so a test reads what the marks drew without a GPU.
 *
 * @module
 */
import { vi } from 'vitest';
import type { Ink, MarkLayer, Pt } from '../../src/render/marks/markLayer';

/** One shape as it was added: its space, its kind, its points and numbers, its ink, and a text's words and size. */
export interface Drawn { space: 'ground' | 'screen'; kind: string; args: unknown[]; ink: Ink; text?: string; px?: number }

/** A layer that only records, and what it recorded. */
export function markRecorder(): { layer: MarkLayer; drawn: Drawn[] } {
  const drawn: Drawn[] = [];
  const space = (name: Drawn['space']) => new Proxy({}, {
    get: (_, kind: string) => (...args: unknown[]) => {
      if (kind === 'text') { const set = args[2] as { ink: Ink; px: number }; drawn.push({ space: name, kind, args, ink: set.ink, text: args[1] as string, px: set.px }); return; }
      if (kind === 'glyph' || kind === 'picture') { drawn.push({ space: name, kind, args, ink: (args[2] as { ink: Ink }).ink }); return kind === 'picture' ? false : undefined; }
      const ink = args.find(a => !!a && typeof a === 'object' && 'rgb' in a) as Ink;
      drawn.push({ space: name, kind, args, ink });
      return undefined;
    },
  });
  // (Its ground everywhere: every ground mark laid on it, none put on the screen for want of room.)
  const layer = { ground: space('ground'), screen: space('screen'), begin: () => { drawn.length = 0; }, anchorAt: () => -1, gpu: { box: { x0: -1e7, y0: -1e7, size: 2e7 } } } as unknown as MarkLayer;
  return { layer, drawn };
}

/** Every number in what was drawn (the points' too), to check none is NaN. */
export const numbersOf = (drawn: readonly Drawn[]): number[] => drawn.flatMap(d => d.args.flatMap(function all(a: unknown): number[] { return typeof a === 'number' ? [a] : Array.isArray(a) ? a.flatMap(all) : a && typeof a === 'object' ? Object.values(a).flatMap(all) : []; }));

/** A screen rectangle's middle as drawn. */
export const middleOf = (d: Drawn): Pt => d.args[0] as Pt;

/** The clock's next start for `settled`, ms (each far from the last, so every mark appears afresh). */
let settleAt = 1e6;
/** `frame` run at three moments 200 ms apart (the marks' appearing settled: src/ui/marks.ts appear), the last's result. */
export function settled<T>(frame: () => T): T {
  const now = vi.spyOn(performance, 'now');
  let out!: T;
  for (const t of [0, 200, 400]) { now.mockReturnValue(settleAt + t); out = frame(); }
  now.mockRestore();
  settleAt += 1e4;
  return out;
}
