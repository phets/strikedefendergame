import { readFileSync } from 'node:fs';
import balance from '../src/balance.json';
import { lookBalance, step, type Balance } from '../src/rules/battle';
import { play, type Strategy } from '../src/rules/bot';
import { roadGraph } from '../src/rules/roadGraph';
import { outcomeOf, startMission } from '../src/rules/mission';
import { newTally, watch, strikesOf } from '../src/rules/tally';
import { CHAPTERS, MISSIONS } from '../src/missions';
const B = lookBalance(balance as unknown as Balance), c = CHAPTERS[0]!;
const graph = roadGraph(JSON.parse(readFileSync('areas/pointalpha-1985/network.json', 'utf8')).roads);
const RUNS = 8;
for (const id of process.argv.slice(2)) {
  const m = MISSIONS[id]!;
  console.log(id, m.thirdStarNeeds);
  for (const how of ['aaFirst', 'defender', 'careful'] as Strategy[]) for (const up of [false, true]) {
    const rows: string[] = [];
    for (let k = 0; k < RUNS; k++) {
      const had = [...(c.start ?? []), ...(m.expects ?? []), ...(up ? [m.thirdStarNeeds!] : [])];
      const { balance: b, battle: s } = startMission(graph, B, { ...m, seed: m.seed + k }, had, c.offers), t = newTally(s);
      for (let j = 0; j < 30 * 60 * 50 && !outcomeOf(s, m); j++) { step(s, b); watch(t, s, b); if (j % 50 === 0) play(s, b, how); }
      if (outcomeOf(s, m) !== 'won') { rows.push('L'); continue; }
      rows.push(`h${Math.round(t.hold)} in${t.entered} d${t.downed} aa${Math.round(t.aaLongest)} tp${t.tempo} s${t.spent} m3:${strikesOf(t, 3)} m4:${strikesOf(t, 4)}`);
    }
    console.log(`  ${how.padEnd(8)} ${up ? 'up' : '--'} ${rows.join(' | ')}`);
  }
}
