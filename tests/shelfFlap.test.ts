/**
 * The unit shelf's acetate flap as a stand shows it (a video game; src/ui/shelf/slotShow.ts and shelfDraw.ts): the
 * rules' cooldown (#648's CooldownView) painted on the flap only when a pip, the wipe's step or the second moves on, the
 * whole shelf drawn again only then; the end of a cooldown played as a moment; nothing for a unit lost.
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
import type { CooldownView } from '../src/rules/cooldown';
import { FLAP_END, type FlapLook } from '../src/ui/shelf/cutOut';
import { noParts } from '../src/ui/shelf/unitParts';

/** One kind of stand's parts, bare. */
const partsOf = (): StandParts => ({ group: new THREE.Group(), wood: [], pips: [], band: new THREE.Group(), rod: null, shells: [] });
/** A stand whose flap counts its paintings (each one's look and the end's share). */
const standOf = () => {
  const painted: { look: FlapLook; end: number }[] = [];
  const st: Stand = { air: partsOf(), gun: partsOf(), flap: { mesh: new THREE.Mesh(), paint: (look, end) => { painted.push({ look, end }); } }, plug: new THREE.Group(), tag: new THREE.Group(), label: () => undefined, lost: () => undefined, slate: () => undefined };
  return { st, painted };
};
/** A slot with no model loaded. */
const slotOf = (): Slot => ({ id: 'hog', unit: null, stores: [], storeScales: [], smoke: [], points: [], paint: null, isGun: false, ringKey: '', flapKey: '', isBuilt: false, parts: noParts(), trail: new THREE.Group(), glow: [], fire: { core: new THREE.Mesh(), glow: new THREE.Sprite(), rings: [] } as unknown as Slot['fire'], m: moment() });
/** A HOG as the panels show it (`kind` its state). */
const hogView = (kind: 'ready' | 'down' = 'ready'): AssetView => ({
  spec: { id: 'hog', charges: 2 } as AssetSpec, state: { kind } as AssetView['state'], isPicked: false,
  weapon: { spec: {} as WeaponSpec, rounds: 2, isSpending: false }, hp: null,
});
/** The HOG's cooldown `done` run, `leftS` s left. */
const cooling = (done: number, leftS: number): CooldownView => ({ asset: 'hog', phase: 'cooldown', charges: 0, full: 2, gapDone: 1, cooldownDone: done, leftS });
const ready: CooldownView = { asset: 'hog', phase: 'ready', charges: 2, full: 2, gapDone: 1, cooldownDone: 1, leftS: 0 };

describe('a cooldown on the flap', () => {
  it('paints the flap and changes the stand’s key only as the second or the wipe moves on', () => {
    const s = slotOf(), { st, painted } = standOf();
    show(s, st, 0, hogView(), undefined, cooling(0.6, 31.6), true, 1);
    const key = s.ringKey;
    expect(painted).toHaveLength(1);
    expect(painted[0]!.look).toMatchObject({ pips: [0, 0], secs: 32 });
    expect(st.flap.mesh.visible).toBe(true);
    // (A frame later, the same second and wipe step: nothing painted, nothing drawn.)
    show(s, st, 0, hogView(), undefined, cooling(0.6002, 31.58), true, 1.02);
    expect(painted).toHaveLength(1);
    expect(s.ringKey).toBe(key);
    show(s, st, 0, hogView(), undefined, cooling(0.61, 30.8), true, 1.8);
    expect(painted).toHaveLength(2);
    expect(s.ringKey).not.toBe(key);
  });
  it('plays the end when the cooldown ends: every pip filled, the moment drawn in its steps, then at rest', () => {
    const s = slotOf(), { st, painted } = standOf();
    show(s, st, 0, hogView(), undefined, cooling(0.99, 0.5), true, 1);
    expect(show(s, st, 0, hogView(), undefined, ready, true, 2)).toBe(true);
    expect(painted.at(-1)).toMatchObject({ look: { pips: [1, 1], hatch: 0 }, end: 1 / FLAP_END.steps });
    expect(show(s, st, 0, hogView(), undefined, ready, true, 2 + FLAP_END.s * 0.9)).toBe(true);
    expect(painted.at(-1)!.end).toBeGreaterThan(0.8);
    expect(show(s, st, 0, hogView(), undefined, ready, true, 2 + FLAP_END.s + 0.01)).toBe(false);
    expect(painted.at(-1)!.end).toBe(0);
  });
  it('shows no flap for a unit lost, or a bay with none', () => {
    const s = slotOf(), { st } = standOf();
    show(s, st, 0, hogView(), undefined, ready, true, 1);
    expect(st.flap.mesh.visible).toBe(true);
    show(s, st, 0, hogView('down'), undefined, { ...ready, phase: 'down', charges: 0 }, true, 2);
    expect(st.flap.mesh.visible).toBe(false);
    show(slotOf(), st, 0, undefined, undefined, undefined, true, 3);
    expect(st.flap.mesh.visible).toBe(false);
  });
  it('shows a unit on its way as a cooldown for its time to come', () => {
    const s = slotOf(), { st, painted } = standOf();
    const arriving: AssetView = { ...hogView(), state: { kind: 'arriving', inS: 7.2, done: 0.4 } };
    show(s, st, 0, arriving, undefined, undefined, true, 1);
    expect(painted[0]!.look).toMatchObject({ pips: [0, 0], secs: 8 });
    expect(painted[0]!.look.hatch).toBeCloseTo(0.6);
  });
});

describe('the shelf’s draw for a frame', () => {
  const still = { isStale: false, isMoving: false, isHeld: false, key: 'a', shown: 'a' };
  it('draws nothing when nothing changed', () => expect(shelfDrawOf(still)).toBe('none'));
  it('draws the whole shelf for a real change', () => {
    expect(shelfDrawOf({ ...still, key: 'b' })).toBe('full');
    expect(shelfDrawOf({ ...still, isMoving: true })).toBe('full');
    expect(shelfDrawOf({ ...still, isStale: true })).toBe('full');
    expect(shelfDrawOf({ ...still, isHeld: true })).toBe('full');
  });
});
