/**
 * @module
 * The garden kit round a house with a drive (propPlan.ts): the front run with its gate and letterbox, a side run, and
 * the yard's pieces.
 */

import { HALF, alongX, driveOf, type PropSite, type Put, type Shape } from './propPlacement';

/** The garden kit round a house with a drive (the village study's A, 3D Models' rules, assets/props/garden/README.md):
 * - **the front:** a run across the drive's line GARDEN.front m in from the road's edge, 8-14 m long, open where the
 *   drive passes (cars get out) with a gate and a letterbox beside the opening: picket fence twice in three, wire once,
 *   a hornbeam hedge on about a third of the houses instead; the yellow postbox at about one house in five;
 * - **a side:** from one end of the front, a run back along the plot, 8-15 m (privet three times in ten);
 * - **the yard:** bins and a bicycle by the house's road side, tubs at the front, the washing line, hutch and compost
 *   behind, and one or two more, each turned at random.
 * Every piece goes through `put`, so it stays clear of the houses, hedges, roads, the drive and each other. */
export function gardenProps(site: PropSite, s: Shape, r: () => number, put: Put): void {
  const drive = driveOf(site.drives, s);
  if (!drive) return;
  const len = Math.hypot(drive.bx - drive.ax, drive.by - drive.ay);
  if (len < GARDEN.front + 2) return;
  // (u toward the road along the drive, v across it.)
  const ux = (drive.bx - drive.ax) / len, uy = (drive.by - drive.ay) / len, vx = -uy, vy = ux;
  const fx = drive.bx - ux * GARDEN.front, fy = drive.by - uy * GARDEN.front;
  const hedge = r() < 0.33, piece = hedge ? 'hedge_hornbeam' : r() < 0.67 ? 'picket_fence' : 'wire_fence', seg = 2 * HALF[piece]![0];
  const half = (8 + r() * 6) / 2, gap = GARDEN.opening / 2;
  // (The front run's segments either side of the opening, each along v.)
  const sides: (1 | -1)[] = [1, -1];
  for (const side of sides) for (let d = gap + seg / 2; d + seg / 2 <= half; d += seg) put('garden', piece, fx + vx * d * side, fy + vy * d * side, alongX(vx, vy));
  // (The gate and the letterbox beside the opening, on the side the run's first segment stands.)
  const gx = fx + vx * (gap + 0.75), gy = fy + vy * (gap + 0.75);
  if (!hedge) put('garden', 'garden_gate', gx, gy, alongX(vx, vy));
  put('garden', r() < 0.2 ? 'postbox_wall' : 'mailbox_post', fx - vx * (gap + 0.4) + ux * 0.4, fy - vy * (gap + 0.4) + uy * 0.4, alongX(vx, vy) + Math.PI);
  // (A side run back from one end, toward the house.)
  const end = r() < 0.5 ? 1 : -1, ex = fx + vx * half * end, ey = fy + vy * half * end, sideLen = 8 + r() * 7;
  const sp = r() < 0.3 ? 'hedge_privet' : piece === 'hedge_hornbeam' ? 'picket_fence' : piece, ss = 2 * HALF[sp]![0];
  for (let d = ss / 2; d + ss / 2 <= sideLen; d += ss) put('garden', sp, ex - ux * d, ey - uy * d, alongX(ux, uy));
  // (The yard: each piece its spot, tried a few times.)
  const front = { x: drive.ax, y: drive.ay }, back = { x: s.x - (drive.ax - s.x), y: s.y - (drive.ay - s.y) };
  const yard: [string, { x: number; y: number }, number][] = [
    ['dustbins', front, 3], ['bicycle', front, 3], ['flower_tubs', { x: fx - ux * 2, y: fy - uy * 2 }, 3],
    ['washing_line', back, 6], ['rabbit_hutch', back, 5], ['compost_heap', back, 7],
  ];
  const more = ['wheelbarrow', 'garden_bench', 'hand_cart', 'rain_barrel'];
  for (let k = Math.floor(r() * 2) + 1; k > 0; k--) yard.push([more[Math.floor(r() * more.length)]!, r() < 0.5 ? front : back, 5]);
  for (const [name, at, spread] of yard) {
    if (r() < 0.25) continue;
    for (let t = 0; t < GARDEN.tries; t++) {
      const a = r() * Math.PI * 2, d = 1 + r() * spread;
      if (put('garden', name, at.x + Math.cos(a) * d, at.y + Math.sin(a) * d, r() * Math.PI * 2)) break;
    }
  }
}

/** The garden kit's numbers: the front run in from the road's edge, m; its opening for the drive, m; tries a yard piece. */
const GARDEN = { front: 1.8, opening: 3.4, tries: 6 } as const;
