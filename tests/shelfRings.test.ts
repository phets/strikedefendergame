/**
 * The unit shelf's rings filling without the shelf drawn again (a video game; src/ui/shelf/slotShow.ts and shelfDraw.ts
 * shelfDrawOf): a ring's fill is its own uniform, drawn by the rings' own pass; the whole shelf, its lamp's shadow with
 * it, is drawn again only for a real change on a stand.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { shelfDrawOf } from '../src/ui/shelf/shelfDraw';
import { moment, show, type Slot } from '../src/ui/shelf/slotShow';
import type { Stand, StandParts } from '../src/ui/shelf/shelfScene';
import type { AssetView } from '../src/game/hudModel';
import type { AssetSpec, WeaponSpec } from '../src/rules/spec';
import { noParts } from '../src/ui/shelf/unitParts';

/** One kind of stand's parts, bare: a group, its ring's uniforms, a band. */
const partsOf = (): StandParts => ({ group: new THREE.Group(), wood: [], fill: { value: 0 }, tint: { value: new THREE.Color() }, pips: [], band: new THREE.Group(), rod: null, shells: [], ring: new THREE.Mesh() });
const standOf = (): Stand => ({ air: partsOf(), gun: partsOf(), plug: new THREE.Group(), tag: new THREE.Group(), label: () => undefined, lost: () => undefined });
/** A slot with no model loaded (its ring, band and pips only). */
const slotOf = (): Slot => ({ id: 'hog', unit: null, stores: [], storeScales: [], smoke: [], points: [], paint: null, isGun: false, ringKey: '', fillStep: -1, firstIn: 0, isBuilt: false, parts: noParts(), trail: new THREE.Group(), glow: [], fire: { core: new THREE.Mesh(), glow: new THREE.Sprite(), rings: [] } as unknown as Slot['fire'], m: moment() });
/** A HOG reloading, `done` of its cooldown through, with `rounds` charges left (of 4). */
const reloading = (done: number, rounds = 2): AssetView => ({
  spec: { id: 'hog', charges: 4 } as AssetSpec, state: { kind: 'rearming', inS: 10, done, phase: 'reloading' }, isPicked: false,
  weapon: { spec: {} as WeaponSpec, rounds, isSpending: false }, hp: null,
});

describe('a ring filling on the shelf', () => {
  it('moves its fill alone: the stand’s key holds, the fill’s step and uniform move', () => {
    const s = slotOf(), st = standOf();
    show(s, st, 0, reloading(0.3), undefined, true, 1);
    const key = s.ringKey, step = s.fillStep;
    show(s, st, 0, reloading(0.35), undefined, true, 1.1);
    expect(s.ringKey).toBe(key);
    expect(s.fillStep).not.toBe(step);
    expect(st.air.fill.value).toBeCloseTo(0.35);
  });
  it('changes the stand’s key for a real change (a round spent, the reload done)', () => {
    const s = slotOf(), st = standOf();
    show(s, st, 0, reloading(0.3), undefined, true, 1);
    const key = s.ringKey;
    show(s, st, 0, reloading(0.3, 1), undefined, true, 1.1);
    expect(s.ringKey).not.toBe(key);
    const now = s.ringKey;
    show(s, st, 0, { ...reloading(1), state: { kind: 'ready' } }, undefined, true, 1.2);
    expect(s.ringKey).not.toBe(now);
  });
});

describe('the shelf’s draw for a frame', () => {
  const still = { isStale: false, isMoving: false, isHeld: false, isFxShown: false, key: 'a', shown: 'a', fills: '1', shownFills: '1' };
  it('draws nothing when nothing changed', () => expect(shelfDrawOf(still)).toBe('none'));
  it('draws the rings alone while a ring fills: no rebuild, no lamp shadow', () => expect(shelfDrawOf({ ...still, fills: '2' })).toBe('rings'));
  it('draws the whole shelf for a real change', () => {
    expect(shelfDrawOf({ ...still, key: 'b' })).toBe('full');
    expect(shelfDrawOf({ ...still, key: 'b', fills: '2' })).toBe('full');
    expect(shelfDrawOf({ ...still, isMoving: true })).toBe('full');
    expect(shelfDrawOf({ ...still, isStale: true })).toBe('full');
    expect(shelfDrawOf({ ...still, isHeld: true })).toBe('full');
  });
  it('draws the whole shelf while a ring fills under smoke (the smoke drifts with each draw, as before)', () => expect(shelfDrawOf({ ...still, fills: '2', isFxShown: true })).toBe('full'));
});
