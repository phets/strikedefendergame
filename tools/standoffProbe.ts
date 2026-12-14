/**
 * The enemy's approach at the front (a video game; the stand-off probe, 2026-12-14): each front mission named (default
 * the Geisa four) played idle, no call made, for `[seconds]` of game time, and printed: how many metres the enemy's
 * line tanks drove toward one of our tanks while it was within their reach (`fire.range`), a minute (closing under
 * fire: what the stand-off stops); the nearest one of them came to one of ours on its own stretch, its quartiles; how
 * many shots each side fired; and the border fence's sections broken (Battle.fenceBreaks, src/rules/fence.ts). Not
 * part of the check (seconds): npx vite-node tools/standoffProbe.ts [seconds] [mission ids...]
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { makeArea, tableGround, type AreaFile } from '../src/area/area';
import balance from '../src/balance.json';
import { balanceForLook, type Balance } from '../src/rules/spec';
import { stepBattle } from '../src/rules/step';
import { roadGraph } from '../src/rules/roadGraph';
import { outcomeOf, startMission } from '../src/rules/mission';
import { ALL_CHAPTERS, MISSIONS } from '../src/missions';
import type { Battle } from '../src/rules/state';

const B = balanceForLook(balance as unknown as Balance);
const args = process.argv.slice(2), LIMIT_S = Number(args.find(a => /^\d+$/.test(a)) ?? 600);
const named = args.filter(a => !/^\d+$/.test(a)), ids = named.length ? named : ['geisa-hold', 'geisa-nw', 'geisa-south', 'geisa-town'];
const q = (xs: number[], f: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(f * s.length))]!) : NaN; };

/** The nearest of battle `s`'s running tanks of ours on stretch `k` to (x, y), m (Infinity: none). */
function nearestOurs(s: Battle, k: number, x: number, y: number): number {
  let d = Infinity;
  for (const t of s.front!.ours) if (t.hp > 0 && t.stretch === k) d = Math.min(d, Math.hypot(t.x - x, t.y - y));
  return d;
}

for (const id of ids) {
  const m = MISSIONS[id]!, c = Object.values(ALL_CHAPTERS).find(h => h.missions.includes(id))!, dir = `areas/${c.area}`;
  const houses = JSON.parse(readFileSync(`${dir}/houses.json`, 'utf8')) as { places: [number, number, number][]; tables?: Record<string, never> };
  const border = (JSON.parse(readFileSync(`${dir}/border.json`, 'utf8')) as { lines: [number, number][][] }).lines;
  const area = makeArea(JSON.parse(readFileSync(`${dir}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${dir}/ground.bin`)), [], houses.places, {}, [], houses.tables ?? {}, border);
  const graph = roadGraph(JSON.parse(readFileSync(`${dir}/network.json`, 'utf8')).roads), ground = tableGround(area, m.patch ?? c.patch);
  const { balance: b, battle: s } = startMission(graph, B, m, undefined, ground.places, ground);
  const reach = b.front!.fire.range, nearest = new Map<string, number>(), was = new Map<string, { x: number; y: number }>();
  let k = 0, closing = 0, ours = 0, theirs = 0;
  for (; k < LIMIT_S * 50 && !outcomeOf(s, m); k++) {
    const last = s.unitShots[s.unitShots.length - 1];
    stepBattle(s, b);
    for (let i = s.unitShots.length - 1; i >= 0 && s.unitShots[i] !== last; i--) if (s.unitShots[i]!.side === 'ours') ours++; else theirs++;
    for (const v of s.vehicles) {
      if (v.hp <= 0 || v.stretch === undefined || !v.at || !b.types[v.type]?.ground) continue;
      const d = nearestOurs(s, v.stretch, v.at.x, v.at.y), p = was.get(v.id);
      if (d < (nearest.get(v.id) ?? Infinity)) nearest.set(v.id, d);
      // (Its own drive toward ours, inside its reach: how much nearer it is than from where it stood a step ago.)
      if (p && d <= reach) closing += Math.max(0, nearestOurs(s, v.stretch, p.x, p.y) - d);
      was.set(v.id, { x: v.at.x, y: v.at.y });
    }
  }
  const ds = [...nearest.values()].filter(Number.isFinite), minutes = k / 50 / 60;
  const breaks = (s as { fenceBreaks?: unknown[] }).fenceBreaks?.length ?? 0;
  console.log(`${id.padEnd(12)} ${(k / 50).toFixed(0)} s ${outcomeOf(s, m) ?? 'on'}: closing under fire ${(closing / minutes).toFixed(0)} m a minute; nearest on its stretch q25/q50/q75 ${q(ds, 0.25)}/${q(ds, 0.5)}/${q(ds, 0.75)} m (least ${q(ds, 0)}); shots ours ${ours}, his ${theirs}; our tanks left ${s.front!.ours.filter(t => t.hp > 0).length}; fence sections broken ${breaks}`);
}
