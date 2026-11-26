// The runaway check (docs/HOUSE-RULES.md 3; the lead's note: "ahead gets further ahead"): seeded runs of the whole
// battle on Point Alpha's real roads, with the shipped balance, played by the scripted player (src/rules/bot.ts) three
// ways. Reports, per strategy, the wave reached, the time held and, wave by wave, the money in hand and the fleet's
// size, so a snowball (money and fleet growing faster than the waves) shows as a curve. Not part of the check (it takes
// minutes); run it after a balance change: npx vite-node tools/economy.ts [runs] [--look] [--only=aaFirst,chained]
import { readFileSync } from 'node:fs';
import balance from '../src/balance.json';
import { isLost, lookBalance, newBattle, routesOf, step, type Balance, type Battle } from '../src/rules/battle';
import { play, type Strategy } from '../src/rules/bot';
import { roadGraph } from '../src/rules/roadGraph';

// --look: the look's figures laid over the table (src/balance.json look), as the look plays.
const B = process.argv.includes('--look') ? lookBalance(balance as unknown as Balance) : (balance as unknown as Balance);
const RUNS = Number(process.argv.find(a => /^\d+$/.test(a)) ?? 20), LIMIT_S = 25 * 60;
const net = JSON.parse(readFileSync('areas/pointalpha-1985/network.json', 'utf8'));
const routes = routesOf(roadGraph(net.roads), B);

/** One run: stepped to the loss or the time limit, the bot deciding once a second; a row per wave started. */
function run(how: Strategy, seed: number) {
  const s: Battle = newBattle(routes, B, seed), rows: { wave: number; t: number; money: number; fleet: number; earned: number }[] = [];
  let earned = 0, wave = -1, spent = 0, replaced = 0, hurt = 0, chains = 0;
  for (let k = 0; k < LIMIT_S * 50 && !isLost(s); k++) {
    const before = s.earned.length, hp = { ...s.airHp };
    step(s, B);
    // The hit points the aircraft took this step (a risk taken, whether or not one is lost).
    for (const [id, v] of Object.entries(hp)) hurt += Math.max(0, v - Math.max(0, s.airHp[id] ?? v));
    for (const e of s.earned.slice(before)) earned += e.amount;
    if (k % 50 === 0) {
      const money = s.money, coming = s.arriving.length, flown = s.flown;
      play(s, B, how);
      // A combined strike: two or more aircraft sent in the same decision.
      if (s.flown - flown >= 2) chains++;
      spent += money - s.money;
      // What it pays to replace aircraft: the aircraft bought once it has lost any.
      if (s.lost > 0) replaced += s.arriving.slice(coming).filter(r => r.asset.pass).reduce((a, r) => a + (B.shop?.find(i => i.asset === r.asset.id)?.price ?? 0), 0);
    }
    if (s.sent - 1 > wave) { wave = s.sent - 1; rows.push({ wave, t: Math.round(s.time), money: Math.round(s.money), fleet: s.fleet.length, earned }); }
  }
  return { held: Math.round(s.time), waves: s.sent, beaten: s.beaten.length, lost: s.lost, hurt: Math.round(hurt), spent, replaced, chains, rows };
}

// --only=aaFirst,chained: just those strategies.
const only = process.argv.find(a => a.startsWith('--only='))?.slice(7).split(',') as Strategy[] | undefined;
for (const how of only ?? (['idle', 'careful', 'greedy', 'aaFirst', 'chained'] as Strategy[])) {
  const all = Array.from({ length: RUNS }, (_, k) => run(how, 1000 + k));
  const mean = (f: (r: ReturnType<typeof run>) => number) => (all.reduce((a, r) => a + f(r), 0) / all.length).toFixed(1);
  console.log(`\n${how}: held ${mean(r => r.held)} s on average, waves sent ${mean(r => r.waves)}, beaten ${mean(r => r.beaten)}, aircraft lost ${mean(r => r.lost)}, hit points taken ${mean(r => r.hurt)}, spent $${mean(r => r.spent)}, on aircraft after a loss $${mean(r => r.replaced)}, combined strikes ${mean(r => r.chains)}; runs to the 25 min limit: ${all.filter(r => r.held >= LIMIT_S).length}/${RUNS}`);
  // Wave by wave (the mean over the runs that reached it): money in hand, fleet, earned so far.
  for (let w = 0; w < 20; w++) {
    const at = all.map(r => r.rows.find(q => q.wave === w)).filter((q): q is NonNullable<typeof q> => !!q);
    if (!at.length) break;
    const m = (f: (q: (typeof at)[number]) => number) => Math.round(at.reduce((a, q) => a + f(q), 0) / at.length);
    console.log(`  wave ${String(w + 1).padStart(2)} (${String(at.length).padStart(2)} runs) t ${String(m(q => q.t)).padStart(5)} s  money ${String(m(q => q.money)).padStart(5)}  fleet ${m(q => q.fleet)}  earned ${m(q => q.earned)}`);
  }
}
