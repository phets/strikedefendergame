/**
 * The outer loop's data files read and checked (a video game's rules): outer.json, each chapter's `chapter.json`,
 * each mission's `m<n>.json` and trees.json (src/missions). Every field the rules read is there with a value in its
 * range and every name inside the file points at something in it (a wave's entry, a wave's position); every problem
 * of a file is thrown at once, so a typo fails at load, not mid-game. Names pointing into other files (a vehicle type,
 * an asset, a mission of a chapter) are checked by tests/dataFiles.test.ts. The data itself is given back untouched.
 *
 * @module
 */
import { checkArray, checkBoolean, checkNumber, checkObject, checkPoint, checkString, fieldsOf, throwProblems, type Problems } from './check';
import { checkPosition } from './spec';
import { CONDITIONS } from './stars';
import type { Chapter, OuterRules } from './chapter';
import type { Mission } from './mission';
import type { UnitTree } from './trees';

/** Notes the problems of the points named in `v` (a record of names to points, m) at `path`, and gives the names. */
function checkPlaces(out: Problems, path: string, v: unknown, isOptional = false): Set<string> {
  const places = checkObject(out, path, v, isOptional) ?? {};
  for (const [name, p] of Object.entries(places)) checkPoint(out, `${path}.${name}`, p);
  return new Set(Object.keys(places));
}

/** Notes the problems of a mission's waves (`v`), each coming in at one of `entries` and driving to one of
 * `positions` (the main one when it names none). */
function checkMissionWaves(out: Problems, v: unknown, entries: ReadonlySet<string>, positions: ReadonlySet<string>): void {
  const w = checkObject(out, 'waves', v);
  if (!w) return;
  checkNumber(out, 'waves.first', w.first, 0);
  checkNumber(out, 'waves.every', w.every, Number.MIN_VALUE);
  for (const k of ['bonus', 'bonusGrowth', 'early']) checkNumber(out, `waves.${k}`, w[k], 0, Infinity, true);
  const list = checkArray(out, 'waves.list', w.list);
  if (Array.isArray(w.list) && !list.length) out.push('waves.list: at least one wave');
  list.forEach((q, k) => {
    const wave = checkObject(out, `waves.list[${k}]`, q);
    if (!wave) return;
    checkString(out, `waves.list[${k}].entry`, wave.entry, [...entries]);
    checkString(out, `waves.list[${k}].to`, wave.to, [...positions], true);
    const mix = checkArray(out, `waves.list[${k}].mix`, wave.mix);
    mix.forEach((t, n) => checkString(out, `waves.list[${k}].mix[${n}]`, t));
    if (Array.isArray(wave.mix) && !mix.length) out.push(`waves.list[${k}].mix: at least one vehicle`);
    checkNumber(out, `waves.list[${k}].before`, wave.before, 0, Infinity, true);
  });
}

/** Notes the problems of a mission's star conditions (`v`), each one of the pool's (src/rules/stars.ts). */
function checkConditions(out: Problems, v: unknown): void {
  checkArray(out, 'stars', v).forEach((c, k) => {
    const star = checkObject(out, `stars[${k}]`, c);
    if (!star) return;
    checkString(out, `stars[${k}].is`, star.is, CONDITIONS);
    for (const f of ['x', 'n', 't', 'k']) checkNumber(out, `stars[${k}].${f}`, star[f], 0, Infinity, true);
  });
}

/** Notes the problems of a mission's fleet, money and pay (`m`, its fields), each optional. */
function checkMissionPurse(out: Problems, m: Record<string, unknown>): void {
  const fleet = checkObject(out, 'fleet', m.fleet, true);
  if (fleet) {
    checkArray(out, 'fleet.start', fleet.start, true).forEach((id, k) => checkString(out, `fleet.start[${k}]`, id));
    for (const k of ['slots', 'batteries', 'stands']) checkNumber(out, `fleet.${k}`, fleet[k], 0, Infinity, true);
  }
  const economy = checkObject(out, 'economy', m.economy, true);
  if (economy) checkNumber(out, 'economy.start', economy.start, 0);
  const pay = checkObject(out, 'pay', m.pay, true);
  if (pay) for (const k of ['win', 'star']) checkNumber(out, `pay.${k}`, pay[k], 0);
}

/** Notes the problems of a mission's dam (`v`, optional; src/rules/dam.ts): its crest, its hit points and least hit,
 * its flood's name, and the two entries it closes and opens, each one of `entries`. */
function checkMissionDam(out: Problems, v: unknown, entries: ReadonlySet<string>): void {
  const d = checkObject(out, 'dam', v, true);
  if (!d) return;
  for (const k of ['id', 'flood']) checkString(out, `dam.${k}`, d[k]);
  for (const k of ['from', 'to']) checkPoint(out, `dam.${k}`, d[k]);
  for (const k of ['hp', 'least']) checkNumber(out, `dam.${k}`, d[k], 0);
  for (const k of ['closes', 'opens']) if (checkString(out, `dam.${k}`, d[k]) && !entries.has(String(d[k]))) out.push(`dam.${k}: no entry ${String(d[k])}`);
}

/** Notes the problems of a mission's front (`v`, optional; src/rules/front.ts FrontSpec): its axis, its stretches, the
 * two lines, the room a standing tank keeps, the fire at the line, a stretch's speed and the win's margin. */
function checkMissionFront(out: Problems, v: unknown): void {
  const f = checkObject(out, 'front', v, true);
  if (!f) return;
  for (const k of ['from', 'to']) checkPoint(out, `front.${k}`, f[k]);
  checkNumber(out, 'front.stretches', f.stretches, 1);
  checkNumber(out, 'front.width', f.width, Number.MIN_VALUE);
  checkNumber(out, 'front.clear', f.clear, 0);
  checkNumber(out, 'front.won', f.won, 0);
  const fire = checkObject(out, 'front.fire', f.fire), move = checkObject(out, 'front.move', f.move);
  if (fire) {
    for (const k of ['range', 'reload']) checkNumber(out, `front.fire.${k}`, fire[k], Number.MIN_VALUE);
    checkNumber(out, 'front.fire.damage', fire.damage, 0);
    checkNumber(out, 'front.fire.standing', fire.standing, 0, 1);
  }
  if (move) {
    checkNumber(out, 'front.move.step', move.step, 0);
    checkNumber(out, 'front.move.max', move.max, Number.MIN_VALUE);
    checkNumber(out, 'front.move.forest', move.forest, 0, 1);
  }
  for (const [side, far] of [['ours', 'at'], ['theirs', 'gap']] as const) {
    const line = checkObject(out, `front.${side}`, f[side]);
    if (!line) continue;
    checkString(out, `front.${side}.type`, line.type);
    checkNumber(out, `front.${side}.each`, line.each, 1);
    checkNumber(out, `front.${side}.${far}`, line[far], 0);
  }
}

/** Mission file `json` (at `path`, for the problems' message) read and checked. */
export function loadMission(json: unknown, path: string): Mission {
  const out: Problems = [], m = checkObject(out, 'the mission', json) ?? {};
  checkString(out, 'id', m.id);
  checkNumber(out, 'seed', m.seed);
  const entries = checkPlaces(out, 'entries', m.entries);
  for (const name of checkPlaces(out, 'landings', m.landings, true)) if (!entries.has(name)) out.push(`landings.${name}: no entry ${name}`);
  if (m.position !== undefined) checkPosition(out, 'position', m.position, true);
  const positions = checkArray(out, 'positions', m.positions, true);
  positions.forEach((p, k) => { checkPosition(out, `positions[${k}]`, p); checkString(out, `positions[${k}].id`, fieldsOf(p)?.id); });
  checkMissionWaves(out, m.waves, entries, new Set(positions.map(p => String(fieldsOf(p)?.id))));
  checkConditions(out, m.stars);
  checkMissionPurse(out, m);
  checkMissionDam(out, m.dam, entries);
  checkMissionFront(out, m.front);
  throwProblems(path, out);
  return json as Mission;
}

/** Chapter file `json` (at `path`, for the problems' message) read and checked. */
export function loadChapter(json: unknown, path: string): Chapter {
  const out: Problems = [], c = checkObject(out, 'the chapter', json) ?? {};
  for (const k of ['id', 'area', 'patch']) checkString(out, k, c[k]);
  checkString(out, 'name', c.name, undefined, true);
  checkNumber(out, 'year', c.year, 0, Infinity, true);
  const missions = checkArray(out, 'missions', c.missions);
  missions.forEach((id, k) => checkString(out, `missions[${k}]`, id));
  if (Array.isArray(c.missions) && !missions.length) out.push('missions: at least one mission');
  const pay = checkObject(out, 'pay', c.pay);
  if (pay) {
    for (const k of ['win', 'star']) checkNumber(out, `pay.${k}`, pay[k], 0);
    for (const k of ['killShare', 'unspentShare']) checkNumber(out, `pay.${k}`, pay[k], 0, 1);
  }
  throwProblems(path, out);
  return json as Chapter;
}

/** The outer loop's choices (outer.json) read and checked: each a choice the rules know (src/rules/chapter.ts). */
export function loadOuter(json: unknown): OuterRules {
  const out: Problems = [], o = checkObject(out, 'the choices', json) ?? {};
  const choices: Record<string, readonly string[]> = { stars: ['each', 'winIsFirst', 'ladder'], lostWhen: ['any', 'all', 'main'], pay: ['everyRun', 'A', 'AB', 'C'],
    abilities: ['shop', 'uses', 'slot'], order: ['inTurn', 'allOpen'], slots: ['everywhere', 'perMission', 'byChapter'] };
  for (const [k, allowed] of Object.entries(choices)) checkString(out, k, o[k], allowed);
  checkNumber(out, 'nextChapterStars', o.nextChapterStars, 0);
  checkArray(out, 'slotsByChapter', o.slotsByChapter, true).forEach((n, k) => checkNumber(out, `slotsByChapter[${k}]`, n, 0));
  checkBoolean(out, 'friendlyStar', o.friendlyStar);
  const roster = checkObject(out, 'roster', o.roster);
  if (roster) {
    checkArray(out, 'roster.start', roster.start).forEach((id, k) => checkString(out, `roster.start[${k}]`, id));
    checkArray(out, 'roster.offers', roster.offers).forEach((q, k) => {
      const offer = checkObject(out, `roster.offers[${k}]`, q);
      if (!offer) return;
      checkString(out, `roster.offers[${k}].id`, offer.id);
      checkString(out, `roster.offers[${k}].kind`, offer.kind, ['aircraft', 'battery']);
      checkNumber(out, `roster.offers[${k}].price`, offer.price, 0);
    });
  }
  checkArray(out, 'chapters', o.chapters).forEach((id, k) => checkString(out, `chapters[${k}]`, id));
  throwProblems('src/missions/outer.json', out);
  return json as OuterRules;
}

/** Notes the problems of tree node `v` at `path`, its id added to `ids` (no two nodes share one). */
function checkNode(out: Problems, path: string, v: unknown, ids: Set<string>): void {
  const n = checkObject(out, path, v);
  if (!n) return;
  if (checkString(out, `${path}.id`, n.id) && ids.has(n.id as string)) out.push(`${path}.id: ${String(n.id)} twice`);
  ids.add(String(n.id));
  checkString(out, `${path}.sign`, n.sign);
  checkNumber(out, `${path}.price`, n.price, 0);
  checkNumber(out, `${path}.fielding`, n.fielding, 0, Infinity, true);
  checkObject(out, `${path}.set`, n.set, true);
}

/** The units' upgrade trees (trees.json `trees`) read and checked: per unit a standard node and two paths, `a` and
 * `b`, each of nodes (src/rules/trees.ts). */
export function loadTrees(json: unknown): UnitTree[] {
  const out: Problems = [], ids = new Set<string>(), file = checkObject(out, 'the file', json) ?? {};
  const trees = checkArray(out, 'trees', file.trees);
  trees.forEach((v, k) => {
    const t = checkObject(out, `trees[${k}]`, v);
    if (!t) return;
    checkString(out, `trees[${k}].asset`, t.asset);
    checkNode(out, `trees[${k}].standard`, t.standard, ids);
    const paths = checkArray(out, `trees[${k}].paths`, t.paths);
    if (paths.length !== 2) out.push(`trees[${k}].paths: two paths, not ${paths.length}`);
    paths.forEach((p, n) => {
      const path = checkObject(out, `trees[${k}].paths[${n}]`, p);
      if (!path) return;
      checkString(out, `trees[${k}].paths[${n}].id`, path.id, [n ? 'b' : 'a']);
      checkString(out, `trees[${k}].paths[${n}].mark`, path.mark);
      checkArray(out, `trees[${k}].paths[${n}].nodes`, path.nodes).forEach((q, j) => checkNode(out, `trees[${k}].paths[${n}].nodes[${j}]`, q, ids));
    });
  });
  throwProblems('src/missions/trees.json', out);
  return trees as UnitTree[];
}
