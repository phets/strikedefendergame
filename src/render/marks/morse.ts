/**
 * Morse patterns for a ground stroke (in the strike video game; the owner, 2026-12-17: the AAA's reach drawn as "AAA"
 * in Morse, `.- .- .-`, the SAM's as "SAM", `... .- --`, each repeated round its ring). Standard timing in units: a dot
 * 1, a dash 3, the gap inside a letter 1, between letters 3, between repeats (words) 7. A pattern is a mask of its
 * units, bit `j` set where unit `j` is inked, read by the marks' shader (markNode.ts, Ink.morse) along the stroke in
 * metres, so it is held to the ground and never crawls.
 *
 * @module
 */

/** The patterns the marks draw, by their code (Ink.morse.code): 1 "AAA", 2 "SAM". */
export const MORSE_WORDS = { 1: '.- .- .-', 2: '... .- --' } as const;

/** A pattern's units (1 inked, 0 not), a word gap of 7 closing it: `.` and `-` its elements, a space between letters. */
export function morseUnits(word: string): number[] {
  const out: number[] = [];
  word.split(' ').forEach((letter, k) => {
    if (k > 0) out.push(0, 0, 0);
    [...letter].forEach((mark, j) => {
      if (j > 0) out.push(0);
      out.push(...(mark === '-' ? [1, 1, 1] : [1]));
    });
  });
  out.push(0, 0, 0, 0, 0, 0, 0);
  return out;
}

/** A pattern's units as a mask (bit j: unit j inked) and its length in units. */
function morseMask(word: string): { mask: number; period: number } {
  const units = morseUnits(word);
  return { mask: units.reduce((m, on, j) => m + (on ? 2 ** j : 0), 0), period: units.length };
}

/** The two patterns' masks, for the shader. */
export const MORSE = { aaa: morseMask(MORSE_WORDS[1]), sam: morseMask(MORSE_WORDS[2]) } as const;
