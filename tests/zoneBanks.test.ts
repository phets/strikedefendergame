/**
 * The video game's tests: the zones cut at the river (src/ui/zoneBanks.ts), on the try-out mission front-river's real
 * ground (the Ulster through Geisa, the town bridge): a zone of units on the west bank covers its own bank and no
 * further, the water and the east bank not, except over the bridge, by the bridge's width.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import type { Balance } from '../src/rules/spec';
import { roadGraph } from '../src/rules/roadGraph';
import { startMission } from '../src/rules/mission';
import { leftOf, pointOf } from '../src/rules/frontFrame';
import { bankOf } from '../src/rules/frontRiver';
import { makeArea, type AreaFile, type River, type Road } from '../src/area/area';
import { MISSIONS } from '../src/missions';
import { bankField, banksBoxOf, clipOf, pieceAt } from '../src/ui/zoneBanks';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const roads = (JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')) as { roads: Road[] }).roads;
const rivers = (JSON.parse(readFileSync(`${DIR}/water.json`, 'utf8')) as { lines: (River & { kind: string })[] }).lines.filter(l => l.kind === 'river');
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)), roads, [], {}, rivers);
const houses = Object.values((JSON.parse(readFileSync(`${DIR}/structures.json`, 'utf8')) as { patches: Record<string, never[]> }).patches)[0]!;
const f = startMission(roadGraph(roads), B, MISSIONS['front-river']!, undefined, [], area, houses).balance.front!, g = f.ground!;
const field = bankField(area.rivers, g.bridges!, banksBoxOf(f, g), (x, y) => area.classAt(x, y) !== null)!;

/** How far (x, y) is from bridge `br`'s road line between its ends, m. */
function offDeck(br: NonNullable<typeof g.bridges>[number], x: number, y: number): number {
  const dx = br.b.x - br.a.x, dy = br.b.y - br.a.y, s = Math.max(0, Math.min(1, ((x - br.a.x) * dx + (y - br.a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(br.a.x + dx * s - x, br.a.y + dy * s - y);
}

describe('the zones cut at the river', () => {
  it('keeps a west-bank zone on the west bank, and over the bridge by its width only', () => {
    const on0 = pointOf(f, f.banks![0]!.near, leftOf(f, 0) + f.width / 2), piece = pieceAt(field, on0.x, on0.y), westSide = bankOf(area.rivers, on0.x, on0.y);
    expect(piece).toBeGreaterThan(0);
    const br = g.bridges![0]!;
    let east = 0;
    // (Every point within 150 m of the stretches' banks, every 4 m: on the east bank, the zone reaches only the deck.)
    f.banks!.forEach((bank, k) => {
      for (let d = bank!.near - 150; d <= bank!.far + 150; d += 4) for (let a = leftOf(f, k); a < leftOf(f, k) + f.width; a += 4) {
        const p = pointOf(f, d, a), isCovered = clipOf(field, piece, p.x, p.y) < 0;
        if (bankOf(area.rivers, p.x, p.y) === westSide) continue;
        east++;
        if (isCovered) expect(offDeck(br, p.x, p.y)).toBeLessThanOrEqual(br.width / 2 + 1);
      }
      // (And the line's own place on the bank is covered.)
      const on = pointOf(f, bank!.near, leftOf(f, k) + f.width / 2);
      expect(clipOf(field, piece, on.x, on.y)).toBeLessThan(0);
    });
    expect(east).toBeGreaterThan(1000);
    // (The deck itself is covered, from bank to bank.)
    expect(clipOf(field, piece, (br.a.x + br.b.x) / 2, (br.a.y + br.b.y) / 2)).toBeLessThan(0);
    expect(clipOf(field, piece, br.b.x, br.b.y)).toBeLessThan(0);
  });
});
