/**
 * The profiling scene's director (a video game's tool; the owner, 2026-12-10: "a dedicated mission with lots and lots
 * of units and action ... for profiling"): the stand-in for a player in `profile-1` (src/missions/profile/m1.json). It
 * makes the mission's calls on its fixed timetable (src/rules/mission.ts ProfilePlan) through the rules' own
 * `orderStrike`, and moves the camera along the mission's fixed path, both by the game's time alone: no dice of its
 * own, no wall clock, so every run is the same battle seen from the same places. Pure: the page calls it before each
 * step of the rules (src/game/battleLoop.ts), and the test steps it without a page.
 *
 * It is not a player: before each call its asset is made ready again (joined to the fleet if it was shot down, its
 * rounds full), as the frame-time check's `strikeLead` does (src/game/strikeHook.ts).
 * A stress scene, never play: no figure measured on it is a player's frame time.
 *
 * @module
 */
import type { CameraState } from '../contract/snapshot';
import type { ProfileCall, ProfileKey, ProfilePlan } from '../rules/mission';
import { orderStrike } from '../rules/order';
import type { XY } from '../rules/pattern';
import type { AssetSpec, Balance } from '../rules/spec';
import { addToFleet, fullRounds, type Battle, type Vehicle } from '../rules/state';
import { placeAfter, vehiclePlace } from '../rules/vehicles';

/** How long after a call the rules refused the director tries it again, s. */
const RETRY_S = 1;
/** How far onto its road a column's lead is before a call is laid on it, m, and how far back along the column from
 * its lead the call's line runs, m. */
const LEAD_M = 60, BACK_M = 160;

/** The profiling scene's stand-in player: `order` makes the calls due at the battle's time (before each step of the
 * rules), `aim` puts the camera where its path has it at game time `t`. */
export interface ProfileDirector { order(s: Battle, b: Balance): void; aim(camera: CameraState, t: number): void }

/** The asset of type `id` in the fleet, ready for a call: joined if missing, whole, its rounds full, the money for
 * its drop there; null when the table has no such type. */
function readyAsset(s: Battle, b: Balance, id: string): AssetSpec | null {
  const t = b.assets.find(q => q.id === id);
  if (!t) return null;
  const a = s.fleet.find(q => (q.template ?? q.id) === id) ?? addToFleet(s, t);
  if (a.pass) s.airHp[a.id] = a.pass.hp;
  s.readyAt[a.id] = 0;
  s.rounds[a.id] = fullRounds(a);
  return a;
}

/** The lead of each road's column (the furthest along of its running vehicles still on the road, LEAD_M on), by
 * route, in the routes' order. */
function leadsOf(s: Battle): Vehicle[] {
  const leads: Vehicle[] = [];
  for (let r = 0; r < s.routes.length; r++) {
    let lead: Vehicle | undefined;
    for (const v of s.vehicles) if (v.route === r && v.hp > 0 && !v.at && v.along > LEAD_M && (!lead || v.along > lead.along)) lead = v;
    if (lead) leads.push(lead);
  }
  return leads;
}

/** The line of a call on a column, the `n`th such call: from where the lead of the road in turn will be when asset
 * `a`'s weapon lands, back along its column; null with no column on a road. */
function columnLine(s: Battle, b: Balance, a: AssetSpec, n: number): { from: XY; to: XY } | null {
  const leads = leadsOf(s), lead = leads[n % Math.max(1, leads.length)];
  if (!lead) return null;
  const from = placeAfter(s, b, lead, a.weapon.toImpact), to = vehiclePlace(s, { ...lead, along: Math.max(0, lead.along - BACK_M) });
  return { from: { x: from.x, y: from.y }, to: { x: to.x, y: to.y } };
}

/** The line of a call on the enemy's line, the `n`th such call: along the tanks standing on the stretch in turn (the
 * next that has any), from its first to its last; null with none standing anywhere. */
function stretchLine(s: Battle, n: number): { from: XY; to: XY } | null {
  const stretches = s.front?.line.length ?? 0;
  for (let k = 0; k < stretches; k++) {
    const stretch = (n + k) % stretches;
    let first: XY | undefined, last: XY | undefined;
    for (const v of s.vehicles) if (v.hp > 0 && v.at && v.stretch === stretch) { first ??= v.at; last = v.at; }
    if (first && last) return { from: { x: first.x, y: first.y }, to: { x: last.x + 1, y: last.y } };
  }
  return null;
}

/** Makes call `c` now, the `n`th of its row: whether the rules took it. */
function makeCall(s: Battle, b: Balance, c: ProfileCall, n: number): boolean {
  const a = readyAsset(s, b, c.asset);
  if (!a) return false;
  const line = c.on === 'line' ? stretchLine(s, n) : columnLine(s, b, a, n);
  return !!line && orderStrike(s, a, a.weapon, line.from, line.to);
}

/** Where the camera is at game time `t` on the path `keys` (in time's order): the first point before it, the last
 * after it, straight from one to the next between. Written into `camera`. */
export function aimAlong(keys: readonly ProfileKey[], t: number, camera: CameraState): void {
  let k = 0;
  while (k + 1 < keys.length && keys[k + 1]!.t <= t) k++;
  const a = keys[k]!, b = keys[k + 1] ?? a, share = b === a ? 0 : Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)));
  const mix = (p: number, q: number) => p + (q - p) * share;
  camera.at.x = mix(a.at[0], b.at[0]);
  camera.at.y = mix(a.at[1], b.at[1]);
  camera.dist = mix(a.dist, b.dist);
  camera.az = mix(a.az, b.az);
  camera.el = mix(a.el, b.el);
}

/** The director of a profiling scene with plan `plan`: each row's next call's time and how many it has made. */
export function createProfileDirector(plan: ProfilePlan): ProfileDirector {
  const next = plan.calls.map(c => c.first), made = plan.calls.map(() => 0);
  return {
    order(s, b) {
      for (let k = 0; k < plan.calls.length; k++) {
        if (s.time < next[k]!) continue;
        const c = plan.calls[k]!, isTaken = makeCall(s, b, c, made[k]!);
        if (isTaken) made[k]!++;
        next[k] = s.time + (isTaken ? c.every : RETRY_S);
      }
    },
    aim(camera, t) { aimAlong(plan.camera, t, camera); },
  };
}
