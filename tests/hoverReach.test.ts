import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { HOVER_REACH, newBattle, orderStrike, step, vehiclePlace, type Balance } from '../src/rules/battle';
import { routeOf } from '../src/rules/road';
import { hoverReachOf } from '../src/ui/hoverReach';

// A video game's hovering aircraft's reach (src/ui/hoverReach.ts, Gameplay's rules-must-show audit, row 13): drawn
// while it hovers, HOVER_REACH stand-offs round where it hovers, the rules' own numbers.

const B: Balance = { ...(balance as unknown as Balance), waves: undefined, position: { x: 0, y: 0, radius: 200, hold: 20, drain: 1 }, entries: [[3000, 0]] };
const route = routeOf([[3000, 0], [1500, 300], [0, 0]]);
const run = (s: ReturnType<typeof newBattle>, seconds: number) => { for (let k = 0; k < seconds * 50; k++) step(s, B); };

describe('the hover reach', () => {
  it('is drawn round the hover point while a COBRA hovers after its call, HOVER_REACH stand-offs wide, and not before', () => {
    const s = newBattle([route], B, 1);
    run(s, B.column.firstAt + 20);
    const t = B.assets.find(a => a.id === 'cobra')!, a = { ...structuredClone(t), id: 'cobra-t', template: t.id };
    // (A hover of 20 s: the balance's COBRA has none today, pass.hover 0, so the reach shows only where one is set.)
    a.pass!.hover = 20;
    s.fleet.push(a); s.readyAt[a.id] = 0; s.rounds[a.id] = { [a.weapon.id]: 4 }; if (a.pass) s.airHp[a.id] = a.pass.hp;
    expect(hoverReachOf(s, a, a.weapon)).toBeNull();
    const v = s.vehicles.filter(q => q.hp > 0 && q.along > 0).sort((x, y) => y.along - x.along)[0]!, p = vehiclePlace(s, v);
    expect(orderStrike(s, a, a.weapon, p, p)).toBe(true);
    // (Stepped until it has let go and hovers.)
    for (let k = 0; k < 50 * 40 && !hoverReachOf(s, a, a.weapon); k++) step(s, B);
    const reach = hoverReachOf(s, a, a.weapon);
    expect(reach).not.toBeNull();
    expect(reach!.r).toBeCloseTo(HOVER_REACH * a.weapon.guided!.standOff, 6);
  });
});
