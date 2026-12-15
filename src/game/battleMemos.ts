/**
 * The battle's memos for the picture (a video game): what the page works out from the rules' state and hands the view,
 * the orders and the test hook, each made again only when what it depends on changes (the forecasts by the drawing
 * and the time, the enemy's groups once a frame, the bridges while the mission's are the same, the buildings brought
 * down when one more falls). They decide nothing: the rules do (docs/HOUSE-RULES.md 1).
 *
 * @module
 */
import type { Area } from '../area/area';
import type { StagePose } from '../contract/snapshot';
import type { FallenPose, UnitShot } from '../contract/snapshot';
import { bridgeHurt } from '../rules/bridges';
import { stageOf, structureAt } from '../rules/buildings';
import { isCovered } from '../rules/cover';
import { rowOf, unitPlace } from '../rules/ground';
import type { Balance } from '../rules/spec';
import type { Battle } from '../rules/state';
import { vehiclePlace } from '../rules/vehicles';
import { TRAIL_S, type EnemyGroup } from '../ui/threat';
import type { PassView } from '../ui/order';
import { createVelocities } from './velocities';

/** A value kept for one key: made again only when asked for another (compared with `===`). No closure is made per ask:
 * the caller asks `holds(key)`, and works the value out and `keep`s it only when it does not. */
interface Memo<K, V> {
  /** The value kept (the initial one until a first `keep`). */
  readonly value: V;
  /** Whether the value kept is the one for `key`. */
  holds(key: K): boolean;
  /** Keeps `value` as the one for `key`; returns it. */
  keep(key: K, value: V): V;
}

/** A memo holding `initial` for no key yet. */
export function createMemo<K, V>(initial: V): Memo<K, V> {
  let isKept = false, kept: K | undefined;
  const memo = {
    value: initial,
    holds: (key: K) => isKept && kept === key,
    keep(key: K, value: V) { isKept = true; kept = key; memo.value = value; return value; },
  };
  return memo;
}

/** A group's route ahead of its lead, for its chevrons (src/ui/threat.ts): from how far, every how many m, how many
 * points; and its own road, for its band: how far past its last and first vehicles, and a point every how many m. */
const GROUP_AHEAD = { from: 25, step: 12, points: 14 } as const, GROUP_ROAD = { over: 10, step: 12 } as const;
/** The stages in the order they are reached. */
const STAGE_ORDER = ['damaged', 'burning'] as const;

/** A missile's track as it flew (for its lingering smoke), and when it hit (for its flash). */
interface Trail { pts: { x: number; y: number; z: number; t: number }[]; ended: number | null }
/** A destructible bridge as the picture draws it (its id and span ends, m). */
type BridgeView = { id: string; from: readonly [number, number]; to: readonly [number, number] };
/** A crossing made for the game, drawn as pontoons: a line bank to bank, m, and the bridge's middle upstream of it. */
type CrossingView = { line: readonly (readonly [number, number])[]; upstream?: readonly [number, number] };
/** The mission's bridges as the table may carry them (src/rules/bridges.ts). */
type BridgeRows = readonly { id: string; from?: readonly [number, number]; to?: readonly [number, number]; link?: readonly (readonly [number, number])[] }[] | undefined;

/** The enemy's groups on the roads now (src/ui/threat.ts EnemyGroup): the vehicles of one wave on one route still
 * running, its road from its tail to its lead, with its route's points ahead of the lead. */
export function groupsNow(battle: Battle, table: Balance): EnemyGroup[] {
  const by = new Map<string, typeof battle.vehicles>();
  for (const v of battle.vehicles) if (v.hp > 0 && v.along >= 0 && !v.at) by.set(`${v.wave} ${v.route}`, [...(by.get(`${v.wave} ${v.route}`) ?? []), v]);
  return [...by].map(([id, vs]) => {
    const lead = vs.reduce((a, b) => (b.along > a.along ? b : a)), tail = vs.reduce((a, b) => (b.along < a.along ? b : a));
    const mid = vehiclePlace(battle, { ...lead, along: (lead.along + tail.along) / 2 });
    const ahead = Array.from({ length: GROUP_AHEAD.points }, (_, k) => { const p = vehiclePlace(battle, { ...lead, along: lead.along + GROUP_AHEAD.from + GROUP_AHEAD.step * k }); return { x: p.x, y: p.y }; });
    const from = tail.along - GROUP_ROAD.over, to = lead.along + GROUP_ROAD.over, n = Math.max(2, Math.ceil((to - from) / GROUP_ROAD.step) + 1);
    const alongs = Array.from({ length: n }, (_, k) => from + ((to - from) * k) / (n - 1));
    const path = alongs.map(along => { const p = vehiclePlace(battle, { ...lead, along }); return { x: p.x, y: p.y }; });
    // (Which of its points lie under forest, where a call that picks a vehicle is refused: src/rules/cover.ts.)
    const covered = table.column.cover ? alongs.map(along => isCovered(battle.routes[lead.route]!, along)) : undefined;
    return { id, at: { x: mid.x, y: mid.y }, along: { x: Math.sin(mid.heading), y: Math.cos(mid.heading) }, path, count: vs.length, ahead, ...(covered ? { covered } : {}) };
  });
}

/** The crossings the mission's bridges make for the game (their `link` lines), upstream of each its bridge's middle. */
export function crossingsFrom(bridges: BridgeRows): CrossingView[] {
  return (bridges ?? []).flatMap(b => (b.link && b.link.length > 1 ? [{ line: b.link, ...(b.from && b.to ? { upstream: [(b.from[0] + b.to[0]) / 2, (b.from[1] + b.to[1]) / 2] as const } : {}) }] : []));
}

/** The memos of `battle`, laid over `table`, on `area`'s ground. */
export function createBattleMemos(battle: Battle, table: Balance, area: Pick<Area, 'heightAt'>) {
  /** The pass the drawing would fly, as last forecast, by the asset, weapon, drawing and time. */
  const forecast = createMemo<string, PassView | null>(null);
  /** Our units the drawing would hurt, as last forecast, by the drawing and the time. */
  const friendly = createMemo<string, { at: { x: number; y: number }; loss: number; isDown: boolean }[]>([]);
  /** The passes in the air as last forecast, by the time and the flights then. */
  const flights = createMemo<string, PassView[]>([]);
  /** The enemy's groups, by the frame. */
  const groups = createMemo<number, EnemyGroup[]>([]);
  /** The mission's destructible bridges and crossings, the same arrays while its bridges are the same. */
  const bridges = createMemo<unknown, readonly BridgeView[]>([]), crossings = createMemo<unknown, readonly CrossingView[]>([]);
  /** Each missile's track, by its id. */
  const trails = new Map<string, Trail>();
  /** The buildings brought down, as the picture draws them: made again only when one more has fallen. */
  let fallenFor: Battle['fallen'] | null = null, fallenSeen = -1, fallen: FallenPose[] = [];
  /** The buildings damaged or burning, reused frame to frame. */
  const staged: StagePose[] = [];
  /** Each destructible bridge's damage as a share of its hit points, reused frame to frame. */
  const hurt: Record<string, number> = {};
  /** The units' velocities measured from their movement (src/game/velocities.ts): the prediction marks' and the aim's
   * preview's (src/game/aimForecast.ts). */
  const velocities = createVelocities();
  const bridgeRows = (): BridgeRows => (table as { bridges?: BridgeRows }).bridges;
  return {
    forecast, friendly, flights, trails, velocities,
    /** The enemy's groups on the roads (groupsNow), once a frame (`frame`: the frame's number). */
    groupsOf(frame: number): EnemyGroup[] {
      return groups.holds(frame) ? groups.value : groups.keep(frame, groupsNow(battle, table));
    },
    /** The buildings brought down so far (Battle.fallen), as the picture is given them. */
    fallenOf(): readonly FallenPose[] {
      const n = Object.keys(battle.fallen).length;
      if (battle.fallen !== fallenFor || n !== fallenSeen) { fallenFor = battle.fallen; fallenSeen = n; fallen = Object.entries(battle.fallen).map(([k, f]) => ({ index: Number(k), t: f.t, x: f.x, y: f.y })); }
      return fallen;
    },
    /** Our units' recent shots as the picture is handed them (from the unit's spot to its target, on the ground). */
    unitShotsOf(): UnitShot[] {
      return battle.unitShots.flatMap(q => {
        // (A shot at the front, src/rules/front.ts: its ends as they were when it was fired, a tank's gun.)
        if (q.from && q.to) return [{ unit: q.unit, from: { ...q.from, z: area.heightAt(q.from.x, q.from.y) }, to: { ...q.to, z: area.heightAt(q.to.x, q.to.y) }, t: q.t, weapon: 'gun' as const }];
        const u = battle.units.find(w => w.id === q.unit), v = battle.vehicles.find(w => w.id === q.target);
        if (!u || !v) return [];
        const a = unitPlace(table, u), p = vehiclePlace(battle, v);
        return [{ unit: u.id, from: { x: a.x, y: a.y, z: area.heightAt(a.x, a.y) }, to: { x: p.x, y: p.y, z: area.heightAt(p.x, p.y) }, t: q.t, weapon: rowOf(table, u).shot }];
      });
    },
    /** The missiles' tracks kept up: a point a frame while it flies, its end marked when it hits, gone 3 s after. */
    keepTrails(): void {
      for (const m of battle.missiles) {
        if (!m.at) continue;
        let t = trails.get(m.id);
        if (!t) trails.set(m.id, t = { pts: [], ended: null });
        t.pts.push({ x: m.at.x, y: m.at.y, z: area.heightAt(m.at.x, m.at.y) + m.at.z, t: battle.time });
      }
      for (const [id, t] of trails) {
        if (t.ended === null && !battle.missiles.some(m => m.id === id)) t.ended = battle.time;
        t.pts = t.pts.filter(p => battle.time - p.t < TRAIL_S + 1);
        if (t.ended !== null && battle.time - t.ended > TRAIL_S) trails.delete(id);
      }
    },
    /** The mission's destructible bridges as the picture draws them. */
    bridgesOf(): readonly BridgeView[] {
      const rows = bridgeRows();
      return bridges.holds(rows) ? bridges.value : bridges.keep(rows, (rows ?? []).map(b => ({ id: b.id, from: b.from!, to: b.to! })));
    },
    /** Each destructible bridge's damage so far, a share of its hit points (src/rules/bridges.ts bridgeHurt). */
    bridgeHurtOf(): Readonly<Record<string, number>> {
      return bridgeHurt(table.bridges, battle.bridgeDamage, hurt);
    },
    /** The battle's crossings made for the game (crossingsFrom), and its front's (`front.crossings`). */
    crossingsOf(): readonly CrossingView[] {
      const rows = bridgeRows();
      return crossings.holds(rows) ? crossings.value : crossings.keep(rows, [...crossingsFrom(rows), ...(table.front?.crossings ?? []).map(line => ({ line }))]);
    },
    /** The buildings damaged or burning and not down, as the picture draws them (houseStages.ts, collapse.ts): each
     * stage reached, damaged before burning, from the rules' record of when and where (Battle.staged; an older black
     * box without it: as the damage done stands, drawn whole at once). The list is reused frame to frame. */
    stagedOf(): readonly StagePose[] {
      const spec = table.buildings, rec = battle.staged;
      let n = 0;
      if (spec) for (const k in battle.wrecks) {
        const index = Number(k), st = structureAt(table.structures, index);
        if (!st || battle.fallen[index]) continue;
        const stage = stageOf(st, battle.wrecks, spec);
        if (stage !== 'damaged' && stage !== 'burning') continue;
        // (Each stage reached its own entry, damaged first: the staged fall plays one clip after the other.)
        for (const at of stage === 'burning' ? STAGE_ORDER : STAGE_ORDER.slice(0, 1)) {
          const when = rec?.[index]?.[at], p = (staged[n] ??= { index, stage: at, t: 0, x: null, y: null });
          p.index = index; p.stage = at; p.t = when?.t ?? -1e9; p.x = when?.x ?? null; p.y = when?.y ?? null;
          n++;
        }
      }
      staged.length = n;
      return staged;
    },
  };
}


/** The memos of one battle (createBattleMemos). */
export type BattleMemos = ReturnType<typeof createBattleMemos>;
