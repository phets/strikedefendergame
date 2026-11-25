/**
 * Which roof a building gets, by rule from what it is and where it stands (the owner on the look trial: "A rule should
 * be defined based on the buildings shape, size, surroundings, etc."). The map gives an outline and no roof; these rules
 * read the outline's box, the building's look and storeys, the old town's reach, and each side's surroundings (the
 * nearest other building straight out from it, the nearest road's edge, the ground's fall). A seed only chooses among
 * equals (a hip or a half-hip, a roof dormer or a roof window). The table, for the owner to read and correct, is
 * docs/ROOF-RULES.md; the rules' counts over the patch print in tests/render/roofs.test.ts.
 *
 * @module
 */

/** A building's box (houseShapes.ts orientedBox): its middle, its long axis and its length and width, m. */
export interface Box { cx: number; cy: number; ux: number; uy: number; length: number; width: number }

/** What is round a building: whether a point is inside another building, the distance to the nearest road's edge, the
 * drawn ground's height. */
export interface Surroundings {
  others?: (x: number, y: number) => boolean;
  roadAt?: (x: number, y: number) => number;
  groundAt?: (x: number, y: number) => number;
}

/** One side of the box (0: the long side at t = −W/2, 1: the end at s = +L/2, 2: the long side at t = +W/2, 3: the end
 * at s = −L/2): the gap to the nearest other building straight out from it (up to REACH), the road's edge 1 m out
 * from its middle, the ground 3 m out, and its outward normal. */
export interface Side { gap: number; road: number; ground: number; normal: [number, number] }

/** What the rules read of the building itself. */
export interface Building { look: string; storeys: number; oldTown: boolean; parts: number; L: number; W: number }

/** A dormer group: its kind, on which long side (−1: side 0, 1: side 2), how many. */
export interface DormerPlan { kind: 'wall' | 'roof' | 'cross' | 'windows'; side: -1 | 1; n: number }

/** How far out a side's gap is looked for, m; a side facing a street: the road's edge within, m; free on a side: no
 * building within, m; a wall dormer's eaves: no wall within, m; an exposed farm building: no building within, m; set
 * back from the road, m. */
export const REACH = 15, STREET = 7, FREE = 4, DORMER_GAP = 3, EXPOSED = 10, SET_BACK = 3;
/** Narrow and deep (gable to the street): a box this many times longer than wide. */
export const NARROW_DEEP = 1.3;
/** A cross gable's house: 9 to 14 m long, at least 8 m wide, no more than 1.4 times longer than wide. */
export const CROSS = { minL: 9, maxL: 14, minW: 8, ratio: 1.4 } as const;
/** A large free-standing house (a villa, a public building, a big farmhouse), m²; a hall (always a plain gable), m². */
export const LARGE = 150, HALL = 400;
/** The weather side: west (the prevailing wind); a gable faces it within 45°. */
export const WEATHER_COS = Math.SQRT1_2;
/** A half-hip keeps this share of the rise as gable. */
export const HALF_HIP = 0.62;
/** An attic room: the roof's rise at least this, m. */
export const ATTIC = 2.6;
/** Wall dormers: one per this many metres of front, at most three. */
export const DORMER_EVERY = 5;

/** The four sides' surroundings of `b`. */
export function sidesOf(b: Box, s: Surroundings): Side[] {
  const L = b.length, W = b.width, vx = -b.uy, vy = b.ux;
  return ([[0, -1, L], [1, 0, W], [0, 1, L], [-1, 0, W]] as const).map(([ss, tt, len]) => {
    const nx = b.ux * ss + vx * tt, ny = b.uy * ss + vy * tt, ax = tt !== 0 ? b.ux : vx, ay = tt !== 0 ? b.uy : vy;
    const mx = b.cx + (b.ux * ss * L) / 2 + (vx * tt * W) / 2, my = b.cy + (b.uy * ss * L) / 2 + (vy * tt * W) / 2;
    let gap = REACH;
    if (s.others) for (const f of [-0.35, 0, 0.35]) {
      const px = mx + ax * f * len, py = my + ay * f * len;
      for (let d = 0.5; d < gap; d += 0.5) if (s.others(px + nx * d, py + ny * d)) { gap = d; break; }
    }
    return { gap, road: s.roadAt ? s.roadAt(mx + nx, my + ny) : 99, ground: s.groundAt ? s.groundAt(mx + nx * 3, my + ny * 3) : 0, normal: [nx, ny] as [number, number] };
  });
}

/** Whether the ridge turns across the box: an old-town house on the street front whose end faces the street, and which
 * is not narrow and deep, has its eaves to the street (its ridge parallel to it). */
export function ridgeTurns(b: Building, sides: readonly Side[]): boolean {
  return b.look === 'house' && b.oldTown && b.parts === 1 && Math.min(sides[1]!.road, sides[3]!.road) < STREET
    && Math.min(sides[0]!.road, sides[2]!.road) >= STREET && b.L < NARROW_DEEP * b.W;
}

/** The roof's ends (-1 a gable, 0 a hip, else a half-hip keeping that share of the rise), its dormers, and the rules
 * that gave them (for the counts). `rise` the main roof's rise over the eaves, m. */
export function roofPlan(b: Building, sides: readonly Side[], rise: number, rnd: () => number): { half: number; dormers: DormerPlan[]; rules: string[] } {
  const rules: string[] = [], dormers: DormerPlan[] = [];
  if (b.look === 'barn') {
    const exposed = !b.oldTown && b.L * b.W < HALL && sides.every(s => s.gap >= EXPOSED);
    const toWeather = [sides[1]!, sides[3]!].some(s => -s.normal[0] >= WEATHER_COS);
    if (exposed && toWeather) return { half: HALF_HIP, dormers, rules: ['half-hip: exposed farm building, a gable to the weather'] };
    return { half: -1, dormers, rules: ['gable: barn or hall'] };
  }
  if (b.look !== 'house') return { half: -1, dormers, rules };
  let half = -1;
  const row = b.parts > 1 || sides[1]!.gap < DORMER_GAP || sides[3]!.gap < DORMER_GAP;
  const free = sides.every(s => s.gap >= FREE), setBack = Math.min(...sides.map(s => s.road)) >= SET_BACK;
  const cross = !row && free && setBack && b.L >= CROSS.minL && b.L <= CROSS.maxL && b.W >= CROSS.minW && b.L <= CROSS.ratio * b.W;
  if (cross) {
    dormers.push({ kind: 'cross', side: towardRoad(sides), n: 1 });
    rules.push('cross gable: detached, set back, 9-14 m');
  }
  if (!cross && b.storeys >= 2 && b.L >= 8) for (const k of [0, 2] as const) {
    if (sides[k]!.road >= STREET || sides[k]!.gap < DORMER_GAP) continue;
    dormers.push({ kind: 'wall', side: k === 0 ? -1 : 1, n: Math.min(3, Math.floor(b.L / DORMER_EVERY)) });
    rules.push('wall dormers: two storeys, eaves to the street');
  }
  // A hip only where no wall dormer breaks the eaves (they keep a gable roof).
  if (!cross && !dormers.length && !row && free && b.L * b.W >= LARGE) {
    half = rnd() < 0.5 ? 0 : HALF_HIP;
    rules.push(half === 0 ? 'hip: large free-standing' : 'half-hip: large free-standing');
  }
  const streets = dormers.filter(d => d.kind === 'wall').map(d => d.side);
  if (!cross && b.parts === 1 && b.storeys >= 2 && rise >= ATTIC && streets.length < 2) {
    const side = streets.length === 1 ? (-streets[0]! as -1 | 1) : gardenSide(sides, rnd), kind = rnd() < 0.5 ? 'roof' : 'windows';
    dormers.push({ kind, side, n: kind === 'roof' ? Math.min(2, Math.max(1, Math.floor(b.L / 6))) : b.L >= 10 ? 2 : 1 });
    rules.push(kind === 'roof' ? 'roof dormers: an attic room, garden side' : 'roof windows: an attic room, garden side');
  }
  if (!rules.length) rules.push(row ? 'gable: a row or wings' : 'gable: plain');
  return { half, dormers, rules };
}

/** The long side toward the nearer road; with none in reach, the downhill one. */
function towardRoad(sides: readonly Side[]): -1 | 1 {
  const a = sides[0]!, b = sides[2]!;
  if (Math.min(a.road, b.road) < 25 && a.road !== b.road) return a.road < b.road ? -1 : 1;
  return a.ground <= b.ground ? -1 : 1;
}

/** The long side away from the roads (the garden); the seed between equals. */
function gardenSide(sides: readonly Side[], rnd: () => number): -1 | 1 {
  const a = sides[0]!.road, b = sides[2]!.road;
  return a > b ? -1 : b > a ? 1 : rnd() < 0.5 ? -1 : 1;
}
