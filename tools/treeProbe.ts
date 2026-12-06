/**
 * The upgrade trees' bot table (a video game; the owner's card-by-card answers of 2026-11-30): every unit type's tree
 * played by the scripted player (tests/support/bot.ts) on each mission whose player has that type (the chapter's start and
 * the mission's `expects`), with nothing of the tree, its standard, each path's first node and each path whole. Prints,
 * per tree and variant, the wins, the runs with every star, the kills and the aircraft lost, so each node's price can
 * follow what it is worth and neither path wins everywhere. Not part of the check (minutes):
 * npx vite-node tools/treeProbe.ts [runs] [asset ids...]
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import balance from '../src/balance.json';
import { balanceForLook } from '../src/rules/spec';
import { stepBattle } from '../src/rules/step';
import type { Balance } from '../src/rules/spec';
import { chase, play, type Strategy } from '../tests/support/bot';
import { roadGraph } from '../src/rules/roadGraph';
import { outcomeOf, startMission, type Mission } from '../src/rules/mission';
import { isMet } from '../src/rules/stars';
import { newTally, watch } from '../src/rules/tally';
import { newProgress } from '../src/rules/progress';
import { withTrees, type TreeState, type UnitTree } from '../src/rules/trees';
import type { Chapter } from '../src/rules/chapter';
import { CHAPTERS, MISSIONS, OUTER, TREES } from '../src/missions';

const B = balanceForLook(balance as unknown as Balance), LIMIT_S = 30 * 60;
const RUNS = Number(process.argv.find(a => /^\d+$/.test(a)) ?? 3), only = process.argv.slice(2).filter(a => !/^\d+$/.test(a));
const STRATEGIES: Strategy[] = ['careful', 'greedy', 'aaFirst', 'defender', 'liner'];
const graphs = new Map<string, ReturnType<typeof roadGraph>>();
const graphOf = (c: Chapter) => graphs.get(c.area) ?? graphs.set(c.area, roadGraph(JSON.parse(readFileSync(`areas/${c.area}/network.json`, 'utf8')).roads)).get(c.area)!;
const placesOf = (c: Chapter) => (JSON.parse(readFileSync(`areas/${c.area}/houses.json`, 'utf8')) as { places: [number, number, number][] }).places;

/** One run of mission `m` with table `b`: won, every star, kills, aircraft lost. */
function run(b0: Balance, m: Mission, c: Chapter, how: Strategy, seed: number) {
  const had = [...OUTER.roster.start, ...(m.expects ?? [])];
  const { balance: b, battle: s } = startMission(graphOf(c), b0, { ...m, seed }, had, placesOf(c)), t = newTally(s);
  for (let k = 0; k < LIMIT_S * 50 && !outcomeOf(s, m); k++) { stepBattle(s, b); watch(t, s, b); if (k % 50 === 0 && chase(s, b, m.stars, t)) play(s, b, how); }
  const won = outcomeOf(s, m) === 'won';
  return { won, all: won && m.stars.every(q => isMet(t, q)), kills: s.kills, lost: s.lost };
}

/** The variants of tree `t`: nothing, the standard, then each path to each depth. */
const variants = (t: UnitTree): [string, TreeState | null][] => [
  ['none', null], ['std', { standard: true, path: null, depth: 0 }],
  ...t.paths.flatMap(p => p.nodes.map((_, k): [string, TreeState] => [`${p.id}${k + 1}`, { standard: true, path: p.id, depth: k + 1 }])),
];

for (const t of TREES) {
  if (only.length && !only.includes(t.asset)) continue;
  const plays = CHAPTERS.flatMap(c => c.missions.map(id => ({ c, m: MISSIONS[id]! }))).filter(({ m }) => [...OUTER.roster.start, ...(m.expects ?? [])].includes(t.asset));
  console.log(`\n${t.asset}: ${plays.map(p => p.m.id).join(' ') || '(no mission has it)'}`);
  for (const [name, st] of variants(t)) {
    const b = st ? withTrees(B, [t], { ...newProgress([]), trees: { [t.asset]: st } }) : B;
    let won = 0, all = 0, kills = 0, lost = 0, n = 0;
    for (const { c, m } of plays) for (const how of STRATEGIES) for (let k = 0; k < RUNS; k++) {
      const r = run(b, m, c, how, m.seed + k); n++; won += +r.won; all += +r.all; kills += r.kills; lost += r.lost;
    }
    console.log(`  ${name.padEnd(5)} won ${won}/${n}  all stars ${all}  kills ${(kills / Math.max(1, n)).toFixed(1)}  lost ${(lost / Math.max(1, n)).toFixed(2)}`);
  }
}
