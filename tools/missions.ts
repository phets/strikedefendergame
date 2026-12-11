/**
 * The missions' bot tables (a video game; OL5): each mission of the chapters played by the scripted player
 * (tests/support/bot.ts) over many seeds, without and with the tree node its third star is balanced against
 * (thirdStarNeeds). Prints, per strategy, the wins, the runs with every star, and each condition's figures on the won
 * runs (quartiles) and how often it is met, so the thresholds can be set where the last star is out of reach without
 * the upgrade and within reach with it (the owner: "Gaining the last star must require an upgrade"). The player has the
 * chapter's start and the types the mission expects (its `expects`). Not part of the check (minutes):
 * npx vite-node tools/missions.ts [runs] [--bmp2 | --btr80 | --uaz] [--nosmoke] [--spare] [mission ids...]
 * (--bmp2: every wave's first t72 a BMP-2, which drops its squad into the buildings it reaches: src/rules/dismount.ts;
 * --btr80: a BTR-80 instead, which fires its smoke when hit near, src/rules/smoke.ts; --uaz: a UAZ scout instead, fast
 * and fragile; --nosmoke: smoke taken off every type;
 * --spare: every bot spares the town, as it does on its own in a mission with the spare-the-town star: tests/support/bot.ts
 * play's `spare`.) Each line also gives the empty houses razed (src/rules/buildings.ts), quartiles of the won runs.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { makeArea, tableGround, type Area, type AreaFile, type TableGround } from '../src/area/area';
import balance from '../src/balance.json';
import { balanceForLook } from '../src/rules/spec';
import { stepBattle } from '../src/rules/step';
import type { Balance } from '../src/rules/spec';
import { chase, play, type Strategy } from '../tests/support/bot';
import { roadGraph } from '../src/rules/roadGraph';
import { outcomeOf, startMission, type Mission } from '../src/rules/mission';
import { figureOf, isMet } from '../src/rules/stars';
import { newTally, watch } from '../src/rules/tally';
import type { Chapter } from '../src/rules/chapter';
import { ALL_CHAPTERS, CHAPTERS, MISSIONS, OUTER, TREES } from '../src/missions';
import { withNode } from '../src/rules/trees';

const SHIPPED = balanceForLook(balance as unknown as Balance), LIMIT_S = 30 * 60;
const B: Balance = process.argv.includes('--nosmoke') ? { ...SHIPPED, types: Object.fromEntries(Object.entries(SHIPPED.types).map(([k, v]) => [k, { ...v, smoke: undefined }])) } : SHIPPED;
const RUNS = Number(process.argv.find(a => /^\d+$/.test(a)) ?? 12), only = process.argv.slice(2).filter(a => !/^\d+$/.test(a) && !a.startsWith('--'));
const SWAP = process.argv.includes('--bmp2') ? 'bmp2' : process.argv.includes('--btr80') ? 'btr80' : process.argv.includes('--uaz') ? 'uaz' : null;
/** Mission `m`, with --bmp2, --btr80 or --uaz each wave's first t72 that type. */
const asFlagged = (m: Mission): Mission => (SWAP ? { ...m, waves: { ...m.waves, list: m.waves.list.map(w => { const k = w.mix.indexOf('t72'); return k < 0 ? w : { ...w, mix: w.mix.map((t, j) => (j === k ? SWAP : t)) }; }) } } : m);
/** Chapter `c`'s area (its heights and land classes, for the climbs and the cover; its places, shared and by table),
 * read once. */
const areasRead = new Map<string, Area>();
const areaOf = (c: Chapter): Area => {
  let h = areasRead.get(c.area);
  if (!h) {
    const dir = `areas/${c.area}`, houses = JSON.parse(readFileSync(`${dir}/houses.json`, 'utf8')) as { places: [number, number, number][]; tables?: Area['tables'] };
    areasRead.set(c.area, (h = makeArea(JSON.parse(readFileSync(`${dir}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${dir}/ground.bin`)), [], houses.places, {}, [], houses.tables ?? {})));
  }
  return h;
};
/** Mission `m`'s ground as the rules read it on its table (src/area/area.ts tableGround): its places and open ground. */
const groundOf = (c: Chapter, m: Mission): TableGround => tableGround(areaOf(c), m.patch ?? c.patch);
/** The roads of chapter `c`'s area, read once. */
const graphs = new Map<string, ReturnType<typeof roadGraph>>();
const graphOf = (c: Chapter) => { let g = graphs.get(c.area); if (!g) graphs.set(c.area, (g = roadGraph(JSON.parse(readFileSync(`areas/${c.area}/network.json`, 'utf8')).roads))); return g; };
/** The buildings a battle can destroy, of a mission's patch (structures.json: tools/bake/structures.ts). */
const structuresOf = (c: Chapter, m: Mission) => (JSON.parse(readFileSync(`areas/${c.area}/structures.json`, 'utf8')) as { patches: Record<string, [number, number, number, number, number][]> }).patches[m.patch ?? c.patch] ?? [];
const STRATEGIES: Strategy[] = ['careful', 'greedy', 'aaFirst', 'defender', 'liner', 'breacher'];
/** --spare: every bot spares the town. */
const SPARE = process.argv.includes('--spare');

/** One run of mission `m`: won or not, and each condition's figure and whether it was met. */
export function runMission(m: Mission, c: Chapter, how: Strategy, seed: number, withUpgrade: boolean) {
  const had = [...OUTER.roster.start, ...(m.expects ?? [])], table = withUpgrade && m.thirdStarNeeds ? withNode(B, TREES, m.thirdStarNeeds) : B;
  const { balance: b, battle: s } = startMission(graphOf(c), table, { ...asFlagged(m), seed }, had, groundOf(c, m).places, groundOf(c, m), structuresOf(c, m)), t = newTally(s);
  const spare = SPARE || m.stars.some(q => q.is === 'spareTown');
  for (let k = 0; k < LIMIT_S * 50 && !outcomeOf(s, m); k++) { stepBattle(s, b); watch(t, s, b); if (k % 50 === 0 && chase(s, b, m.stars, t)) play(s, b, how, spare); }
  return { won: outcomeOf(s, m) === 'won', figures: m.stars.map(q => figureOf(t, q)), met: m.stars.map(q => isMet(t, q)), razed: s.razed };
}

const q = (xs: number[], f: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(f * s.length))]!) : NaN; };

// Named missions may be in a chapter not yet played (ALL_CHAPTERS); with none named, the chapters played.
for (const c of only.length ? Object.values(ALL_CHAPTERS) : CHAPTERS) for (const id of c.missions) {
  if (only.length && !only.includes(id)) continue;
  const m = MISSIONS[id]!;
  console.log(`\n${id}: ${m.stars.map(s => JSON.stringify(s)).join(' ')}; third star needs ${m.thirdStarNeeds ?? '-'}`);
  // (The breacher only where there is a dam to breach.)
  for (const how of STRATEGIES.filter(q => q !== 'breacher' || m.dam)) for (const up of [false, true]) {
    const runs = Array.from({ length: RUNS }, (_, k) => runMission(m, c, how, m.seed + k, up)), won = runs.filter(r => r.won);
    const cols = m.stars.map((s, j) => `${s.is} ${q(won.map(r => r.figures[j]!), 0.25)}/${q(won.map(r => r.figures[j]!), 0.5)}/${q(won.map(r => r.figures[j]!), 0.75)} met ${won.filter(r => r.met[j]).length}`);
    const all = won.filter(r => r.met.every(Boolean)).length;
    const razed = won.map(r => r.razed);
    console.log(`  ${how.padEnd(8)} ${up ? 'up' : '--'} won ${String(won.length).padStart(2)}/${RUNS}  all stars ${String(all).padStart(2)}  ${cols.join('   ')}   razed ${q(razed, 0.25)}/${q(razed, 0.5)}/${q(razed, 0.75)}`);
  }
}
