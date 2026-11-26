import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { hudModel } from '../src/game/hudModel';
import { newBattle, type Balance } from '../src/rules/battle';
import { routeOf } from '../src/rules/road';
import { tagLook } from '../src/ui/tray';

// A video game's HUD: the request tray's cards and price tags, as data apart from the page.
const B = balance as unknown as Balance;
const route = routeOf([[3000, 0], [0, 0]]);
const picks = { picked: 0, isDrawing: false, forecastLoss: null }, clock = { speed: 1, isPaused: false };

describe('the request tray', () => {
  it('knows the money missing for each item of the shop', () => {
    const s = newBattle([route], B, 1);
    s.money = 650;
    for (const i of hudModel(s, B, picks, clock).shop) expect(i.short).toBe(Math.max(0, i.price - 650));
  });
  it('marks what the money does not cover and shows the shortfall', () => {
    expect(tagLook({ isAffordable: false, short: 350 })).toEqual({ state: 'short', lack: '−350' });
  });
  it('leaves the tag of what can be bought as it is', () => {
    expect(tagLook({ isAffordable: true, short: 0 })).toEqual({ state: 'open', lack: '' });
  });
  it('only dims an item the money covers when no slot is free for it', () => {
    const s = newBattle([route], B, 1);
    s.money = 1e6;
    const copies = (isAir: boolean, n: number) => Array.from({ length: n }, (_, k) => ({ ...B.assets.find(a => !!a.pass === isAir)!, id: `x${isAir}-${k}` }));
    s.fleet = [...copies(true, B.fleet!.slots!), ...copies(false, B.fleet!.batteries!)];
    for (const i of hudModel(s, B, picks, clock).shop.filter(q => q.id.startsWith('buy-'))) expect(tagLook(i)).toEqual({ state: 'full', lack: '' });
  });
});
