/**
 * The chapter card's layout (a video game's chapter screen, chapterCard.ts): every star on one evenly spaced row, the
 * gate post between the stars that open the next chapter and the rest, passed once enough are got, none without a
 * next chapter.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { cardLayout, CHAPTER_CARD } from '../src/ui/table/chapterCard';

const geisa = (stars: number, isOpen = false) => ({ slots: 12, gate: 8, stars, next: { stars, need: 8, isOpen, name: 'LÜBECK BAY' } });

describe('chapter card', () => {
  it('puts all twelve stars on one row, evenly spaced apart from the gate gap', () => {
    const L = cardLayout(geisa(7));
    expect(L.starX).toHaveLength(12);
    const steps = L.starX.slice(1).map((x, k) => x - L.starX[k]!);
    const plain = steps.filter((_, k) => k !== 7);
    for (const s of plain) expect(s).toBeCloseTo(plain[0]!, 6);
    expect(steps[7]!).toBeGreaterThan(plain[0]!);
  });
  it('stands the gate post between the 8th and the 9th star, inside the margins', () => {
    const L = cardLayout(geisa(7));
    expect(L.gateX).toBeGreaterThan(L.starX[7]!);
    expect(L.gateX).toBeLessThan(L.starX[8]!);
    expect(L.starX[0]!).toBeGreaterThan(0);
    expect(L.starX[11]!).toBeLessThan(L.right);
    expect(L.right).toBeLessThan(CHAPTER_CARD.w);
  });
  it('is passed at 8 or more, or once the next chapter is open', () => {
    expect(cardLayout(geisa(7)).isPassed).toBe(false);
    expect(cardLayout(geisa(8)).isPassed).toBe(true);
    expect(cardLayout(geisa(9)).isPassed).toBe(true);
    expect(cardLayout(geisa(3, true)).isPassed).toBe(true);
  });
  it('has no gate on the last chapter: the stars spread margin to margin', () => {
    const L = cardLayout({ slots: 12, gate: 8, stars: 5, next: null });
    expect(L.gateX).toBeNull();
    const steps = L.starX.slice(1).map((x, k) => x - L.starX[k]!);
    for (const s of steps) expect(s).toBeCloseTo(steps[0]!, 6);
  });
});
