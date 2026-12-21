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
import { OFF_MOST_M } from './frontFlank';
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

/** Notes the problems of a mission's ways out of its yards (`v`, src/rules/mission.ts `ways`): each one of `entries`,
 * with at least one point. */
function checkWays(out: Problems, v: unknown, entries: ReadonlySet<string>): void {
  for (const [name, way] of Object.entries(checkObject(out, 'ways', v, true) ?? {})) {
    if (!entries.has(name)) out.push(`ways.${name}: no entry ${name}`);
    const pts = checkArray(out, `ways.${name}`, way);
    if (!pts.length) out.push(`ways.${name}: at least one point`);
    pts.forEach((p, k) => checkPoint(out, `ways.${name}[${k}]`, p));
  }
}

/** Notes the problems of a mission's waves (`v`), each coming in at one of `entries` and driving to one of
 * `positions` (the main one when it names none). */
function checkMissionWaves(out: Problems, v: unknown, entries: ReadonlySet<string>, positions: ReadonlySet<string>): void {
  const w = checkObject(out, 'waves', v);
  if (!w) return;
  checkNumber(out, 'waves.first', w.first, 0);
  checkNumber(out, 'waves.every', w.every, Number.MIN_VALUE);
  for (const k of ['bonus', 'bonusGrowth', 'early', 'ahead']) checkNumber(out, `waves.${k}`, w[k], 0, Infinity, true);
  checkNumber(out, 'waves.growthEvery', w.growthEvery, 1, Infinity, true);
  const pace = checkObject(out, 'waves.pace', w.pace, true);
  if (pace) { checkNumber(out, 'waves.pace.start', pace.start, Number.MIN_VALUE, 1); checkNumber(out, 'waves.pace.waves', pace.waves, 1); }
  checkArray(out, 'waves.growth', w.growth, true).forEach((t, k) => checkString(out, `waves.growth[${k}]`, t));
  checkWaveRows(out, 'waves.list', w.list, entries, positions);
  checkNumber(out, 'waves.loopFrom', w.loopFrom, 0, Infinity, true);
  // (The push comes once: the rows repeated past the list come after its last, src/rules/frontSources.ts.)
  const list = Array.isArray(w.list) ? w.list : [], lastPush = list.map(q => fieldsOf(q)?.push === true).lastIndexOf(true);
  if (w.loopFrom !== undefined && (Number(w.loopFrom) >= list.length || Number(w.loopFrom) <= lastPush)) out.push("waves.loopFrom: a row of the list after the push's last");
  if (lastPush >= 0 && w.loopFrom === undefined) out.push('waves.loopFrom: a list with a push repeats only the rows after it');
}

/** Notes the problems of a list of waves (`v`, at `path`: a mission's, or one of its acts'), each coming in at one of
 * `entries` and driving to one of `positions` (the main one when it names none). */
function checkWaveRows(out: Problems, path: string, v: unknown, entries: ReadonlySet<string>, positions: ReadonlySet<string>): void {
  const list = checkArray(out, path, v);
  if (Array.isArray(v) && !list.length) out.push(`${path}: at least one wave`);
  list.forEach((q, k) => {
    const wave = checkObject(out, `${path}[${k}]`, q);
    if (!wave) return;
    checkString(out, `${path}[${k}].entry`, wave.entry, [...entries]);
    checkString(out, `${path}[${k}].to`, wave.to, [...positions], true);
    for (const flag of ['with', 'counter', 'flank', 'push', 'assault']) if (wave[flag] !== undefined && typeof wave[flag] !== 'boolean') out.push(`${path}[${k}].${flag}: not true or false`);
    if (wave.with === true && k === 0) out.push(`${path}[0].with: the first wave has none before it`);
    const mix = checkArray(out, `${path}[${k}].mix`, wave.mix);
    mix.forEach((t, n) => checkString(out, `${path}[${k}].mix[${n}]`, t));
    if (Array.isArray(wave.mix) && !mix.length) out.push(`${path}[${k}].mix: at least one vehicle`);
    checkNumber(out, `${path}[${k}].before`, wave.before, 0, Infinity, true);
    checkNumber(out, `${path}[${k}].ahead`, wave.ahead, 0, Infinity, true);
    checkString(out, `${path}[${k}].from`, wave.from, undefined, true);
    const sector = checkArray(out, `${path}[${k}].stretches`, wave.stretches, true);
    if (sector.length && (sector.length !== 2 || sector.some(x => !Number.isInteger(x) || Number(x) < 0 || Number(x) > 30) || Number(sector[0]) > Number(sector[1]))) out.push(`${path}[${k}].stretches: the first and the last stretch, whole numbers, the first no greater`);
  });
}

/** Notes the problems of our platoons' schedule `v` at `path` (optional; src/rules/frontFrame.ts PlatoonPlan). */
function checkPlatoons(out: Problems, path: string, v: unknown): void {
  const arrive = checkObject(out, path, v, true);
  if (!arrive) return;
  checkNumber(out, `${path}.first`, arrive.first, 0);
  checkNumber(out, `${path}.every`, arrive.every, Number.MIN_VALUE);
  checkNumber(out, `${path}.tanks`, arrive.tanks, 1);
  checkNumber(out, `${path}.ahead`, arrive.ahead, 0, Infinity, true);
  checkNumber(out, `${path}.platoons`, arrive.platoons, 1, Infinity, true);
  checkNumber(out, `${path}.opening`, arrive.opening, 1, Infinity, true);
  if (arrive.keepRoad !== undefined && arrive.keepRoad !== true) out.push(`${path}.keepRoad: true or absent`);
  const refill = checkObject(out, `${path}.refill`, arrive.refill, true);
  if (refill) checkNumber(out, `${path}.refill.delay`, refill.delay, 0);
  checkString(out, `${path}.to`, arrive.to, ['thinnest'], true);
}

/** Notes the problems of an act's end `u` at `path` (src/rules/mission.ts Act `until`): one of a game time (later
 * than `before`, the last act's that ended at a time), so many stretches across the river, or a line so far along the
 * strip on so many stretches. Returns the time the next act's must pass. */
function checkActEnd(out: Problems, path: string, u: Record<string, unknown>, before: number): number {
  const kinds = ['t', 'across', 'line'].filter(f => u[f] !== undefined);
  if (kinds.length !== 1) { out.push(`${path}: one of t, across or line`); return before; }
  if (u.of !== undefined && u.line === undefined) out.push(`${path}.of: only with line`);
  checkNumber(out, `${path}.across`, u.across, 1, Infinity, true);
  checkNumber(out, `${path}.line`, u.line, 0, Infinity, true);
  checkNumber(out, `${path}.of`, u.of, 1, Infinity, true);
  return u.t !== undefined && checkNumber(out, `${path}.t`, u.t, before + Number.MIN_VALUE) ? Number(u.t) : before;
}

/** Notes the problems of a front mission's acts (`v`, optional; src/rules/mission.ts Act): two or more, only in a
 * front mission; each one's goal; every act but the last ends at a time (each later than the one before) or on ground
 * our line reaches (checkActEnd); the last
 * one's goal is the advance (the only goal that wins); the first is the mission's own front and waves, each later one
 * has its waves (its rules' numbers are checked with the table's, src/rules/spec.ts). */
function checkMissionActs(out: Problems, m: Record<string, unknown>, entries: ReadonlySet<string>, positions: ReadonlySet<string>): void {
  if (m.acts === undefined) return;
  const acts = checkArray(out, 'acts', m.acts);
  if (!m.front) out.push('acts: only a front mission has acts');
  if (acts.length < 2) out.push('acts: two acts or more');
  let before = 0;
  acts.forEach((v, k) => {
    const act = checkObject(out, `acts[${k}]`, v), isLast = k === acts.length - 1;
    if (!act) return;
    checkString(out, `acts[${k}].goal`, act.goal, isLast ? ['advance'] : ['hold', 'advance']);
    const until = checkObject(out, `acts[${k}].until`, act.until, isLast);
    if (until && isLast) out.push(`acts[${k}].until: the last act has no end`);
    else if (until) before = checkActEnd(out, `acts[${k}].until`, until, before);
    if (!k) { for (const own of ['front', 'objective', 'arrive', 'waves']) if (act[own] !== undefined) out.push(`acts[0].${own}: the first act is the mission's own front and waves`); return; }
    checkObject(out, `acts[${k}].front`, act.front, true);
    checkObjective(out, act.objective, Number(fieldsOf(m.front)?.stretches ?? 0), `acts[${k}].objective`);
    checkPlatoons(out, `acts[${k}].arrive`, act.arrive);
    const waves = checkObject(out, `acts[${k}].waves`, act.waves);
    if (!waves) return;
    checkNumber(out, `acts[${k}].waves.first`, waves.first, 0);
    checkWaveRows(out, `acts[${k}].waves.list`, waves.list, entries, positions);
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

/** Notes the problems of a line's figure `v` at `path`: one number for every stretch, or one a stretch (`n` of them),
 * none under 0. */
function checkPerStretch(out: Problems, path: string, v: unknown, n: number): void {
  if (!Array.isArray(v)) { checkNumber(out, path, v, 0); return; }
  if (v.length !== n) out.push(`${path}: ${v.length} figures for ${n} stretches`);
  v.forEach((x, k) => checkNumber(out, `${path}[${k}]`, x, 0));
}

/** Notes the problems of a mission's front (`v`, optional; src/rules/frontFrame.ts FrontPlan): its axis, its
 * stretches, the two lines (each one's figures a number or one a stretch), the enemy's vehicles that stand with its
 * line, its open flank, our platoons' entry and their schedule (the rules' numbers it may set are checked with the table's,
 * src/rules/spec.ts). */
function checkMissionFront(out: Problems, v: unknown): void {
  const f = checkObject(out, 'front', v, true);
  if (!f) return;
  for (const k of ['from', 'to']) checkPoint(out, `front.${k}`, f[k]);
  checkNumber(out, 'front.stretches', f.stretches, 1);
  checkNumber(out, 'front.width', f.width, Number.MIN_VALUE);
  const n = Number(f.stretches);
  const bend = checkArray(out, 'front.bend', f.bend, true);
  if (f.bend !== undefined && bend.length !== n + 1) out.push(`front.bend: ${bend.length} figures for ${n} stretches (one a bound, ${n + 1})`);
  bend.forEach((x, k) => checkNumber(out, `front.bend[${k}]`, x, -Infinity));
  checkPlatoons(out, 'front.ours.arrive', fieldsOf(f.ours)?.arrive);
  for (const side of ['ours', 'theirs'] as const) {
    const line = checkObject(out, `front.${side}`, f[side]);
    if (!line) continue;
    checkString(out, `front.${side}.type`, line.type);
    checkPerStretch(out, `front.${side}.each`, line.each, n);
    if (side === 'ours') checkPerStretch(out, 'front.ours.at', line.at, n);
    else { checkNumber(out, 'front.theirs.gap', line.gap, 0); checkString(out, 'front.theirs.back', line.back, ['mirror'], true); }
  }
  const entry = fieldsOf(f.ours)?.entry;
  if (entry !== undefined) checkPoint(out, 'front.ours.entry', entry);
  // (A meeting, src/rules/frontMeet.ts: both lines start empty, and our platoons must come or no line ever forms.)
  if (f.meeting !== undefined && f.meeting !== true) out.push('front.meeting: true or absent');
  if (f.meeting === true) {
    for (const side of ['ours', 'theirs'] as const) if (fieldsOf(f[side])?.each !== 0) out.push(`front.${side}.each: 0 in a meeting (there is no line at the start)`);
    if (fieldsOf(f.ours)?.arrive === undefined) out.push('front.ours.arrive: a meeting needs our platoons');
    if (fieldsOf(f.theirs)?.with !== undefined) out.push('front.theirs.with: none in a meeting (the enemy has no line at the start)');
  }
  const refill = checkObject(out, 'front.theirs.refill', fieldsOf(f.theirs)?.refill, true);
  if (refill) checkNumber(out, 'front.theirs.refill.queued', refill.queued, 0);
  checkArray(out, 'front.theirs.with', fieldsOf(f.theirs)?.with, true).forEach((w, k) => {
    const row = checkObject(out, `front.theirs.with[${k}]`, w);
    if (!row) return;
    checkString(out, `front.theirs.with[${k}].type`, row.type);
    if (checkNumber(out, `front.theirs.with[${k}].stretch`, row.stretch, 0, n - 1) && !Number.isInteger(row.stretch)) out.push(`front.theirs.with[${k}].stretch: not a whole number`);
    checkNumber(out, `front.theirs.with[${k}].behind`, row.behind, 0);
  });
  checkReserve(out, f);
  checkSources(out, f);
  checkObjective(out, f.objective, n);
  checkArray(out, 'front.crossings', f.crossings, true).forEach((line, k) => {
    const pts = checkArray(out, `front.crossings[${k}]`, line);
    if (pts.length < 2) out.push(`front.crossings[${k}]: a line of two points or more, bank to bank`);
    pts.forEach((p, j) => checkPoint(out, `front.crossings[${k}][${j}]`, p));
  });
  checkTake(out, f);
  checkLimitAndPush(out, f);
  if (Array.isArray(f.edge)) f.edge.forEach((e, k) => { if (e !== 'river' && e !== 'strip') out.push(`front.edge[${k}]: "river" or "strip"`); });
  else if (f.edge !== undefined && f.edge !== 'river') out.push('front.edge: "river", one a stretch, or absent');
  if (Array.isArray(f.edge) && f.edge.length !== n) out.push(`front.edge: one a stretch (${n})`);
  const flank = checkObject(out, 'front.flank', f.flank, true);
  if (!flank) return;
  checkString(out, 'front.flank.side', flank.side, ['left', 'right']);
  checkNumber(out, 'front.flank.off', flank.off, 0, OFF_MOST_M, true);
  if (f.meeting === true) out.push('front.flank: none in a meeting');
}

/** Notes the problems of a front's limit of advance (`limit`, optional; src/rules/frontLimit.ts: an outline of three
 * points or more) and of its push along our road (`push`, optional; src/rules/frontPush.ts: its start and end, and its
 * platoons, which need our road's entry); and of the lines it holds from the start (`held`, optional; frontPush.ts
 * heldPostsOf: two points or more each). */
function checkLimitAndPush(out: Problems, f: Record<string, unknown>): void {
  if (f.limit !== undefined) {
    const pts = checkArray(out, 'front.limit', f.limit);
    if (pts.length < 3) out.push('front.limit: an outline of three points or more');
    pts.forEach((p, k) => checkPoint(out, `front.limit[${k}]`, p));
  }
  for (const [at, v] of [['front.held', f.held], ['front.theirs.held', fieldsOf(f.theirs)?.held]] as const) checkArray(out, at, v, true).forEach((line, k) => {
    const pts = checkArray(out, `${at}[${k}]`, line);
    if (pts.length < 2) out.push(`${at}[${k}]: a line of two points or more`);
    pts.forEach((p, j) => checkPoint(out, `${at}[${k}][${j}]`, p));
  });
  const wheel = checkObject(out, 'front.wheel', f.wheel, true);
  if (wheel) {
    for (const k of ['ours', 'theirs']) if (!Number.isInteger(wheel[k]) || Number(wheel[k]) < 0) out.push(`front.wheel.${k}: a held line's number`);
    checkPoint(out, 'front.wheel.to', wheel.to);
    checkNumber(out, 'front.wheel.speed', wheel.speed, Number.MIN_VALUE);
    checkNumber(out, 'front.wheel.feed', wheel.feed, 1, Infinity, true);
  }
  const keep = checkObject(out, 'front.keep', f.keep, true);
  if (keep) { checkPoint(out, 'front.keep.at', keep.at); checkNumber(out, 'front.keep.radius', keep.radius, 1); }
  const push = checkObject(out, 'front.push', f.push, true);
  if (!push) return;
  for (const k of ['from', 'to']) checkPoint(out, `front.push.${k}`, push[k]);
  if (push.arrive === undefined) out.push('front.push.arrive: the push needs its platoons');
  checkPlatoons(out, 'front.push.arrive', push.arrive);
  if (fieldsOf(f.ours)?.entry === undefined) out.push('front.push: needs our road (front.ours.entry)');
}

/** Notes the problems of a front's bridge to take (`take`, optional; src/rules/frontTake.ts): its line bank to bank,
 * two points or more. */
function checkTake(out: Problems, f: Record<string, unknown>): void {
  if (f.take === undefined) return;
  const pts = checkArray(out, 'front.take', f.take);
  if (pts.length < 2) out.push('front.take: a line of two points or more, bank to bank');
  pts.forEach((p, j) => checkPoint(out, `front.take[${j}]`, p));
}

/** Notes the problems of a front's objective (`v`, optional, at `at`: the mission's or an act's; src/rules/frontObjective.ts
 * ObjectivePlan) on `n` stretches: `push`, or `{ hold }` with a line (m, 0 or more), `start` or `border`; one for the whole front or one a
 * stretch. */
function checkObjective(out: Problems, v: unknown, n: number, at = 'front.objective'): void {
  if (v === undefined) return;
  const each = Array.isArray(v) ? v : [v], path = (k: number): string => (Array.isArray(v) ? `${at}[${k}]` : at);
  if (Array.isArray(v) && v.length !== n) out.push(`${at}: ${v.length} for ${n} stretches`);
  each.forEach((o, k) => {
    if (o === 'push') return;
    const hold = fieldsOf(o)?.hold;
    if (typeof hold === 'number') checkNumber(out, `${path(k)}.hold`, hold, 0);
    else if (hold !== 'start' && hold !== 'border') out.push(`${path(k)}: "push" or { "hold": a number, "start" or "border" }`);
  });
}

/** Notes a flank column (a wave `flank`, the mission's or an act's) in mission `m` whose front has no open flank
 * (src/rules/frontFlank.ts). */
function checkFlankWaves(out: Problems, m: Record<string, unknown>): void {
  const lists = [fieldsOf(m.waves)?.list, ...(Array.isArray(m.acts) ? m.acts.map(a => fieldsOf(fieldsOf(a)?.waves)?.list) : [])];
  const isAsked = lists.some(l => Array.isArray(l) && l.some(w => fieldsOf(w)?.flank === true));
  if (isAsked && fieldsOf(m.front)?.flank === undefined) out.push('waves: a flank column needs the open flank (front.flank)');
}

/** Notes the problems of the enemy's reserve in a mission's front `f` (optional; src/rules/frontReserve.ts
 * ReservePlan): its vehicles (one at the least), in the order they come; never in a
 * meeting. In a mission in acts it feeds every act's columns, and the last act's advance wins. */
function checkReserve(out: Problems, f: Record<string, unknown>): void {
  const r = checkObject(out, 'front.reserve', f.reserve, true);
  if (!r) return;
  const mix = checkArray(out, 'front.reserve.mix', r.mix);
  if (!mix.length) out.push('front.reserve.mix: a reserve has a vehicle at the least');
  mix.forEach((t, k) => checkString(out, `front.reserve.mix[${k}]`, t));
  if (f.meeting === true) out.push('front.reserve: none in a meeting');
}

/** Notes the problems of a front's sources (`f.sources`, optional; src/rules/frontSources.ts SourcePlan): each one's
 * id (one a source), its box (four numbers) and least reach; and its loss (`f.lose`, `border` or absent). */
function checkSources(out: Problems, f: Record<string, unknown>): void {
  const ids = new Set<string>();
  checkArray(out, 'front.sources', f.sources, true).forEach((z, k) => {
    const row = checkObject(out, `front.sources[${k}]`, z);
    if (!row) return;
    if (checkString(out, `front.sources[${k}].id`, row.id) && ids.has(String(row.id))) out.push(`front.sources[${k}].id: two sources ${String(row.id)}`);
    ids.add(String(row.id));
    const box = checkArray(out, `front.sources[${k}].box`, row.box, true);
    if (row.box !== undefined && box.length !== 4) out.push(`front.sources[${k}].box: four numbers, x0 y0 x1 y1`);
    box.forEach((x, j) => checkNumber(out, `front.sources[${k}].box[${j}]`, x, -Infinity));
    checkNumber(out, `front.sources[${k}].reach`, row.reach, 0, Infinity, row.box === undefined);
    if (row.at !== undefined) checkPoint(out, `front.sources[${k}].at`, row.at);
    const arrow = checkArray(out, `front.sources[${k}].arrow`, row.arrow, true);
    if (row.arrow !== undefined && arrow.length !== 2) out.push(`front.sources[${k}].arrow: its tail and its head`);
    arrow.forEach((p, j) => checkPoint(out, `front.sources[${k}].arrow[${j}]`, p));
    if (row.box === undefined && row.at === undefined) out.push(`front.sources[${k}]: a box (on the table) or where its letter stands (at)`);
  });
  if (f.lose !== undefined && f.lose !== 'border') out.push('front.lose: "border" or absent');
}

/** Notes a wave `from` a source its front does not name (`m`, the mission). */
function checkWaveSources(out: Problems, m: Record<string, unknown>): void {
  const ids = new Set(checkArray(out, 'front.sources', fieldsOf(m.front)?.sources, true).map(z => String(fieldsOf(z)?.id)));
  const list = fieldsOf(m.waves)?.list;
  if (Array.isArray(list)) list.forEach((w, k) => { const from = fieldsOf(w)?.from; if (from !== undefined && !ids.has(String(from))) out.push(`waves.list[${k}].from: no source ${String(from)}`); });
}

/** Notes the problems of a profiling scene's plan (`v`, optional; src/rules/mission.ts ProfilePlan): each call's asset
 * type, its times and what it is laid on; each point of the camera's path, later than the one before. */
function checkMissionProfiling(out: Problems, v: unknown): void {
  const plan = checkObject(out, 'profiling', v, true);
  if (!plan) return;
  checkArray(out, 'profiling.calls', plan.calls).forEach((c, k) => {
    const call = checkObject(out, `profiling.calls[${k}]`, c);
    if (!call) return;
    checkString(out, `profiling.calls[${k}].asset`, call.asset);
    checkNumber(out, `profiling.calls[${k}].first`, call.first, 0);
    checkNumber(out, `profiling.calls[${k}].every`, call.every, 1);
    checkString(out, `profiling.calls[${k}].on`, call.on, ['column', 'line']);
  });
  const keys = checkArray(out, 'profiling.camera', plan.camera);
  if (Array.isArray(plan.camera) && !keys.length) out.push('profiling.camera: at least one point');
  let before = -Infinity;
  keys.forEach((q, k) => {
    const key = checkObject(out, `profiling.camera[${k}]`, q);
    if (!key) return;
    if (checkNumber(out, `profiling.camera[${k}].t`, key.t, 0) && Number(key.t) <= before) out.push(`profiling.camera[${k}].t: later than the point before`);
    before = Number(key.t);
    checkPoint(out, `profiling.camera[${k}].at`, key.at);
    checkNumber(out, `profiling.camera[${k}].dist`, key.dist, Number.MIN_VALUE);
    for (const f of ['az', 'el']) checkNumber(out, `profiling.camera[${k}].${f}`, key[f]);
  });
}

/** Notes the problems of a mission's objectives on the map (`v`, src/rules/objectives.ts): each mark named in the
 * stencil's letters (no digits), its verb and how it is done known, a `flattened` one's source among the front's
 * sources, its outline of at least three points, its tag and tick points, its threat's stretches on the front; each
 * arrow's side, a path of at least two points, its sizes, and the mark whose being done takes it away. */
function checkObjectives(out: Problems, m: Record<string, unknown>): void {
  const o = checkObject(out, 'objectives', m.objectives, true);
  if (!o) return;
  const front = fieldsOf(m.front), stretches = Number(front?.stretches ?? 0), sources = new Set((Array.isArray(front?.sources) ? front.sources : []).map(z => String(fieldsOf(z)?.id)));
  const marks = checkArray(out, 'objectives.marks', o.marks);
  marks.forEach((v, k) => {
    const at = `objectives.marks[${k}]`, q = checkObject(out, at, v);
    if (!q) return;
    if (checkString(out, `${at}.name`, q.name) && !/^[A-Z][A-Z -]*$/.test(String(q.name))) out.push(`${at}.name: stencil capitals only (the stencil has no digits)`);
    checkString(out, `${at}.verb`, q.verb, ['hold', 'destroy', 'reach', 'take']);
    checkString(out, `${at}.done`, q.done, ['won', 'reached', 'taken', 'flattened', 'held']);
    if (q.done === 'flattened' && !sources.has(String(q.source))) out.push(`${at}.source: no source ${String(q.source)} on the front`);
    const ring = checkArray(out, `${at}.ring`, q.ring);
    if (ring.length < 3) out.push(`${at}.ring: at least three points`);
    ring.forEach((p, j) => checkPoint(out, `${at}.ring[${j}]`, p));
    checkPoint(out, `${at}.tag`, q.tag);
    checkPoint(out, `${at}.tick`, q.tick);
    checkNumber(out, `${at}.size`, q.size, 1, Infinity, true);
    checkString(out, `${at}.ink`, q.ink, ['ours', 'black'], true);
    if (q.threat !== undefined) {
      const t = checkArray(out, `${at}.threat`, q.threat);
      if (t.length !== 2 || !t.every(n => Number.isInteger(n) && Number(n) >= 0 && Number(n) < stretches) || Number(t[0]) > Number(t[1])) out.push(`${at}.threat: the first and the last stretch it watches, on the front`);
    }
  });
  checkArray(out, 'objectives.arrows', o.arrows).forEach((v, k) => {
    const at = `objectives.arrows[${k}]`, q = checkObject(out, at, v);
    if (!q) return;
    checkString(out, `${at}.side`, q.side, ['ours', 'theirs']);
    const path = checkArray(out, `${at}.path`, q.path);
    if (path.length < 2) out.push(`${at}.path: at least two points`);
    path.forEach((p, j) => checkPoint(out, `${at}.path[${j}]`, p));
    checkNumber(out, `${at}.half`, q.half, 1);
    const head = checkArray(out, `${at}.head`, q.head);
    if (head.length !== 2 || !head.every(n => typeof n === 'number' && n > 0)) out.push(`${at}.head: its length and half width, m`);
    if (q.until !== undefined && !(Number.isInteger(q.until) && Number(q.until) >= 0 && Number(q.until) < marks.length)) out.push(`${at}.until: one of the marks`);
  });
}

/** Mission file `json` (at `path`, for the problems' message) read and checked. */
export function loadMission(json: unknown, path: string): Mission {
  const out: Problems = [], m = checkObject(out, 'the mission', json) ?? {};
  checkString(out, 'id', m.id);
  checkNumber(out, 'seed', m.seed);
  const entries = checkPlaces(out, 'entries', m.entries);
  for (const name of checkPlaces(out, 'landings', m.landings, true)) if (!entries.has(name)) out.push(`landings.${name}: no entry ${name}`);
  checkWays(out, m.ways, entries);
  if (m.position !== undefined) checkPosition(out, 'position', m.position, true);
  const positions = checkArray(out, 'positions', m.positions, true);
  positions.forEach((p, k) => { checkPosition(out, `positions[${k}]`, p); checkString(out, `positions[${k}].id`, fieldsOf(p)?.id); });
  const positionIds = new Set(positions.map(p => String(fieldsOf(p)?.id)));
  checkMissionWaves(out, m.waves, entries, positionIds);
  checkMissionActs(out, m, entries, positionIds);
  checkConditions(out, m.stars);
  checkMissionPurse(out, m);
  checkMissionDam(out, m.dam, entries);
  checkMissionFront(out, m.front);
  checkFlankWaves(out, m);
  checkWaveSources(out, m);
  checkMissionProfiling(out, m.profiling);
  checkObjectives(out, m);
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
