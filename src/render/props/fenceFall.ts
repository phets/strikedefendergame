/**
 * The border fence's sections laid flat where a vehicle drove through it (in the strike video game; the owner,
 * 2026-12-14: "the fence section they crossed should collapse"): the rules keep each crossing of the border's line
 * (src/rules/fence.ts, Snapshot.fenceBreaks: where, when, which way); here every panel of the fence (the border kit's
 * `border_fence`, a 3 m run on its post, the real fence's post spacing, assets/props/border/README.md) that the
 * vehicle's way passes through, as wide as the vehicle, falls over the way it drove: it tips from its foot, faster as
 * it goes, as a pushed panel does, strikes the ground, rocks once, and lies there for the rest of the battle. Drawn
 * by time, so a replay or a scrub back shows it standing before the crossing. The picture only: it decides nothing.
 *
 * @module
 */
import type { FenceBreakPose } from '../../contract/snapshot';
import type { PropPlace } from './propPlacement';

/** A fence panel's run along its post's +X, m (the kit's `border_fence`); how far from a crossing along the vehicle's
 * way the fence may stand, m (the rules keep the crossing of the border's line, and the fence stands up to some 60 m
 * off it on its GDR side, assets/props/border/tools/course.py); a vehicle's speed through it, m/s, for when a panel
 * off the crossing's point falls. */
const PANEL = { run: 3, reach: 120, speed: 8 } as const;
/** The fall: its time, s (a 3.4 m panel tipping from its foot, pushed, about 0.8 s), the angle it lies at, rad (on
 * the ground, the post's stub and the mesh's edge keeping it a little off flat), and its rock once down: how high,
 * rad, and how long, s. */
export const FALL = { s: 0.8, flat: 1.5, rock: 0.07, rockS: 0.35 } as const;

/** One panel's fall: when it starts, game time, s, and which way about its run (1: toward its front, +Z, the West; -1:
 * toward its back). */
export interface PanelFall { t: number; way: 1 | -1 }

/** Where crossing `b`'s way, straight on and back along its heading, meets the fence `fence` nearest the crossing:
 * how far along it, m (under 0: before the crossing), or NaN where it meets none within PANEL.reach. */
function meetingOf(fence: readonly PropPlace[], b: FenceBreakPose, dx: number, dy: number): number {
  let best = NaN;
  for (const p of fence) {
    const ex = p.x + Math.cos(p.turn) * PANEL.run, ey = p.y + Math.sin(p.turn) * PANEL.run;
    const across0 = (p.x - b.x) * dy - (p.y - b.y) * dx, across1 = (ex - b.x) * dy - (ey - b.y) * dx;
    if (across0 * across1 > 0 || across0 === across1) continue;
    const share = across0 / (across0 - across1), along = (p.x + (ex - p.x) * share - b.x) * dx + (p.y + (ey - p.y) * share - b.y) * dy;
    if (Math.abs(along) <= PANEL.reach && (Number.isNaN(best) || Math.abs(along) < Math.abs(best))) best = along;
  }
  return best;
}

/** The panels of `fence` (the border kit's fence places, in the props' order) that the crossings `breaks` went
 * through, with their falls (by the panel's index; the first crossing through a panel lays it): where each way meets
 * the fence nearest its crossing, the panels within half the vehicle's width of it. */
export function fallsOf(fence: readonly PropPlace[], breaks: readonly FenceBreakPose[], into: Map<number, PanelFall>): Map<number, PanelFall> {
  into.clear();
  for (const b of breaks) {
    const dx = Math.sin(b.heading), dy = Math.cos(b.heading), half = b.width / 2, meet = meetingOf(fence, b, dx, dy);
    if (Number.isNaN(meet)) continue;
    const t = b.t + Math.max(0, meet) / PANEL.speed;
    fence.forEach((p, i) => {
      // (The panel's run, post to post, in the area's frame: the kit's +X turned by its place's `turn`.)
      const ex = p.x + Math.cos(p.turn) * PANEL.run, ey = p.y + Math.sin(p.turn) * PANEL.run;
      const across0 = (p.x - b.x) * dy - (p.y - b.y) * dx, across1 = (ex - b.x) * dy - (ey - b.y) * dx;
      const along = ((p.x + ex) / 2 - b.x) * dx + ((p.y + ey) / 2 - b.y) * dy;
      const isOn = across0 * across1 <= 0 || Math.min(Math.abs(across0), Math.abs(across1)) <= half;
      if (!isOn || Math.abs(along - meet) > half + PANEL.run) return;
      const was = into.get(i);
      if (was && was.t <= t) return;
      // (Its front, +Z, turned by `turn`, in the area's frame: x sin(turn), y -cos(turn).)
      into.set(i, { t, way: Math.sin(p.turn) * dx - Math.cos(p.turn) * dy >= 0 ? 1 : -1 });
    });
  }
  return into;
}

/** How far a panel falling from `t` has tipped at game time `time`, rad (0 standing; signed by its way). */
export function tipOf(fall: PanelFall, time: number): number {
  const age = time - fall.t;
  if (age <= 0) return 0;
  if (age < FALL.s) return fall.way * FALL.flat * (age / FALL.s) ** 2;
  const after = age - FALL.s;
  return fall.way * (FALL.flat - (after < FALL.rockS ? FALL.rock * Math.sin(Math.PI * after / FALL.rockS) : 0));
}
