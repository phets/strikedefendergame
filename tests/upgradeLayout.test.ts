/**
 * The HOG's upgrade sheet (in the strike video game, a 1985 tower defence on a painted sand table; the owner,
 * 2026-12-14, "HOG only first"; src/ui/board/upgradeLayout.ts): the node it opens on, what each node changes read from
 * the rules' table, BUY and REFIT for the node in view (struck through when the funds do not pay), the two hands, the
 * column inside the sheet, and UPGRADES on the map's ESC list only.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { TREES } from '../src/missions';
import { treeViewOf, type TreeState } from '../src/rules/trees';
import type { Balance } from '../src/rules/spec';
import balanceTable from '../src/balance.json';
import { effectsOf, firstShown, hasUpgradeSheet, nodeWordOf, upgradeFocusOf, upgradeModelOf, upgradeSlide } from '../src/ui/board/upgradeLayout';
import { escListIds, HANDS, uOfMm, widthOf, type Slide } from '../src/ui/board/boardLayout';
import drawings from '../assets/ui/upgrades/upgrades.json';

const BASE = balanceTable as unknown as Balance;
const HOG = TREES.find(t => t.asset === 'hog')!;
const sheet = (s: TreeState, funds: number, shown?: string): Slide => upgradeSlide(upgradeModelOf(HOG, treeViewOf(HOG, s, funds), funds, BASE, shown));
const texts = (s: Slide) => s.items.flatMap(it => (it.kind === 'text' || it.kind === 'word' ? [it.text] : []));
const NONE: TreeState = { standard: false, path: null, depth: 0 };

describe('the HOG\'s upgrade sheet', () => {
  it('is the only unit with a sheet, and every one of its nodes has a drawing', () => {
    expect(hasUpgradeSheet('hog')).toBe(true);
    for (const u of ['light', 'heavy', 'viper', 'pig', 'buff', 'weasel', 'cobra']) expect(hasUpgradeSheet(u)).toBe(false);
    for (const n of [HOG.standard, ...HOG.paths.flatMap(p => p.nodes)]) expect(Object.keys(drawings)).toContain(n.id);
  });
  it('opens on the next node to buy: the standard first, then the chosen path\'s next, else the last owned', () => {
    expect(firstShown(treeViewOf(HOG, NONE, 0))).toBe('hog-second-run');
    expect(firstShown(treeViewOf(HOG, { standard: true, path: null, depth: 0 }, 0))).toBe('hog-long-run');
    expect(firstShown(treeViewOf(HOG, { standard: true, path: 'b', depth: 1 }, 0))).toBe('hog-quick-rearm');
    expect(firstShown(treeViewOf(HOG, { standard: true, path: 'b', depth: 2 }, 0))).toBe('hog-quick-rearm');
  });
  it('types what each node changes from the rules\' own table: runs, rearm, the lane', () => {
    expect(effectsOf(BASE, HOG, 'hog-second-run')).toEqual(['RUNS 1 > 2', 'REARM 40 S > 62 S']);
    expect(effectsOf(BASE, HOG, 'hog-long-run')).toEqual(['LANE 150 M > 250 M LONG', 'KEEPS 2 RUNS, REARM 62 S']);
    expect(effectsOf(BASE, HOG, 'hog-rockets')).toEqual(['LANE 12 M > 24 M WIDE', 'KEEPS 2 RUNS, REARM 62 S']);
    expect(effectsOf(BASE, HOG, 'hog-third-run')).toEqual(['RUNS 2 > 3', 'REARM 62 S > 80 S', 'FIELDING $600 > $700']);
    expect(effectsOf(BASE, HOG, 'hog-quick-rearm')).toEqual(['REARM 80 S > 69 S']);
  });
  it('offers BUY for the next node, struck through and not pressed while the funds do not pay', () => {
    const rich = sheet(NONE, 1000);
    expect(texts(rich)).toContain('BUY 400');
    expect(rich.controls).toContain('buy');
    expect(upgradeFocusOf(rich)).toBe('buy');
    const poor = sheet(NONE, 399);
    expect(texts(poor)).toContain('BUY 400');
    expect(poor.controls).not.toContain('buy');
    expect(upgradeFocusOf(poor)).toBe('back');
    // (Struck: a ruled line across the lettered words.)
    expect(poor.items.filter(it => it.kind === 'rule')).toHaveLength(2);
  });
  it('offers nothing for a node owned or one that needs another first', () => {
    expect(sheet({ standard: true, path: null, depth: 0 }, 5000, 'hog-second-run').controls).not.toContain('buy');
    expect(sheet(NONE, 5000, 'hog-rockets').controls).not.toContain('buy');
  });
  it('closes the path not chosen, and offers REFIT on its first node', () => {
    const s = sheet({ standard: true, path: 'a', depth: 1 }, 1000, 'hog-third-run');
    expect(texts(s)).toEqual(expect.arrayContaining(['PATH A', 'PATH B, CLOSED', 'REFIT 500', 'LONG RUN', 'ROCKETS 650']));
    expect(s.controls).toContain('refit');
    expect(sheet({ standard: true, path: 'a', depth: 1 }, 1000, 'hog-quick-rearm').controls).not.toContain('refit');
  });
  it('ticks the nodes owned and underlines the one in view', () => {
    const s = sheet({ standard: true, path: 'b', depth: 1 }, 0, 'hog-quick-rearm');
    expect(s.items.filter(it => it.kind === 'tick')).toHaveLength(2);
    const chosen = s.items.filter(it => it.kind === 'word' && it.chosen);
    expect(chosen.map(it => it.kind === 'word' && it.id)).toEqual([nodeWordOf('hog-quick-rearm')]);
    expect(s.items.filter(it => it.kind === 'drawing').map(it => it.kind === 'drawing' && it.key)).toEqual(['hog-quick-rearm']);
  });
  it('types LONG RUN\'s two marks over its drawing, and none on the others', () => {
    expect(texts(sheet({ standard: true, path: null, depth: 0 }, 0, 'hog-long-run'))).toEqual(expect.arrayContaining(['150 M', '250 M']));
    expect(texts(sheet(NONE, 0))).not.toContain('150 M');
  });
  it('writes in the two hands only, its column inside the sheet\'s right edge', () => {
    for (const s of [sheet(NONE, 1490), sheet({ standard: true, path: 'b', depth: 2 }, 99999, 'hog-third-run'), sheet({ standard: true, path: 'a', depth: 1 }, 1000, 'hog-third-run')]) {
      for (const it of s.items) if (it.kind === 'text' || it.kind === 'word') {
        expect(['typed', 'lettered']).toContain(it.hand);
        const right = it.align === 'right' ? it.u : it.u + widthOf(it.text, it.hand);
        expect(right, it.text).toBeLessThan(uOfMm(292));
      }
      expect(s.controls[s.controls.length - 1]).toBe('back');
    }
    expect(HANDS.typed.capMm).toBeLessThan(HANDS.lettered.capMm);
  });
  it('is on the map\'s ESC list after RESUME, never on the battle\'s', () => {
    expect(escListIds('map', false, true)).toEqual(['resume', 'upgrades', 'chapters', 'options', 'controls']);
    expect(escListIds('battle', true, true)).not.toContain('upgrades');
    expect(escListIds('map', false)).not.toContain('upgrades');
  });
});
