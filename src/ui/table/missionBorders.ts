/**
 * The missions' borders the owner drew on the chooser (a video game's mission chooser; the owner, 2026-12-13: "correct
 * the mission selection projection with these borders", his drawing on the whole-table map:
 * art-direction notes, gameplay/geisa-campaign/owner-mission-select-borders.webp): per chapter, his felt lines traced
 * (tools/traceBorders.py: his strokes thinned, smoothed of the hand's tremor, run on past the map's edges) in the
 * area's metres, and a point inside each mission's area (his circled number). Where a chapter has them, the slide's
 * areas are cut by these lines (missionSlide.ts) instead of grown over the ground's.
 *
 * @module
 */

/** A chapter's drawn borders: the lines (m, the area's frame; they meet exactly at their junctions and run on past
 * the map's edges) and a point inside each mission's area, by the mission's id. */
interface DrawnBorders {
  lines: readonly (readonly (readonly [number, number])[])[];
  inside: Readonly<Record<string, readonly [number, number]>>;
}

/** The drawn borders by chapter id. */
export const DRAWN_BORDERS: Readonly<Record<string, DrawnBorders>> = {
  geisa: {
    lines: [
      // (The 1985 border, north edge to south edge, J1 on it where the L1026 meets it.)
      [
        [60, -1368], [60, -1768], [35, -1771], [21, -1780], [-24, -1838], [-31, -1855], [-34, -1872], [-36, -1978],
        [-46, -2016], [-110, -2135], [-197, -2236], [-215, -2268], [-217, -2282], [-212, -2300], [-153, -2387],
        [-141, -2412], [-136, -2433], [-136, -2457], [-143, -2478], [-157, -2499], [-202, -2552], [-211, -2569],
        [-216, -2590], [-215, -2603], [-209, -2615], [-176, -2639], [-165, -2654], [-159, -2671], [-159, -2688],
        [-165, -2709], [-179, -2729], [-199, -2747], [-240, -2775], [-261, -2800], [-270, -2828], [-274, -2891],
        [-281, -2919], [-293, -2944], [-341, -3020], [-363, -3076], [-373, -3136], [-372, -3182], [-363, -3210],
        [-333, -3269], [-326, -3304], [-332, -3360], [-351, -3434], [-369, -3462], [-427, -3524], [-521, -3614],
        [-678, -3751], [-717, -3787], [-802, -3878], [-887, -3983], [-919, -4014], [-972, -4039], [-1070, -4117],
        [-1162, -4175], [-1242, -4242], [-1319, -4330], [-1459, -4498], [-1524, -4582], [-1629, -4704],
        [-1851, -4928], [-1918, -5005], [-1937, -5030], [-1969, -5086], [-2023, -5190], [-2114, -5348],
        [-2155, -5432], [-2242, -5593], [-2257, -5628], [-2264, -5656], [-2264, -5705], [-2245, -5796],
        [-2242, -5870], [-2234, -5936], [-2220, -5974], [-2193, -6008], [-2162, -6029], [-2110, -6048],
        [-2005, -6063], [-1882, -6076], [-1840, -6087], [-1795, -6107], [-1771, -6126], [-1704, -6192],
        [-1627, -6236], [-1600, -6256], [-1578, -6283], [-1544, -6342], [-1508, -6376], [-1490, -6384],
        [-1477, -6386], [-1424, -6374], [-1403, -6373], [-1386, -6377], [-1370, -6387], [-1356, -6409],
        [-1344, -6465], [-1308, -6545], [-1308, -6945],
      ],
      // (From J1 along the L1026 to Geisa, J2 where the Geisa-south line starts, up the Ulster, east to the north edge.)
      [
        [-887, -3983], [-837, -3998], [-801, -4003], [-626, -3992], [-472, -3973], [-108, -3900], [-56, -3883],
        [-16, -3850], [1, -3841], [22, -3837], [53, -3837], [88, -3845], [120, -3860], [151, -3885], [242, -3968],
        [309, -4000], [406, -4067], [538, -4125], [644, -4171], [690, -4179], [736, -4178], [760, -4172],
        [787, -4156], [804, -4133], [812, -4106], [815, -4032], [810, -3987], [790, -3895], [786, -3861],
        [792, -3826], [807, -3787], [839, -3742], [879, -3705], [946, -3669], [1012, -3654], [1036, -3645],
        [1062, -3625], [1074, -3601], [1078, -3574], [1075, -3549], [1067, -3532], [1034, -3490], [1023, -3469],
        [1011, -3416], [1010, -3381], [1016, -3350], [1028, -3314], [1082, -3196], [1121, -3118], [1127, -3080],
        [1127, -2996], [1131, -2979], [1141, -2963], [1156, -2951], [1177, -2941], [1233, -2925], [1320, -2916],
        [1446, -2915], [1470, -2912], [1484, -2906], [1499, -2893], [1532, -2847], [1545, -2833], [1572, -2819],
        [1611, -2807], [1632, -2805], [1719, -2807], [1810, -2800], [1940, -2800], [1982, -2793], [2024, -2779],
        [2058, -2761], [2132, -2716], [2188, -2676], [2245, -2621], [2304, -2541], [2378, -2412], [2414, -2342],
        [2434, -2289], [2497, -2079], [2525, -2002], [2589, -1782], [2598, -1764], [2598, -1364],
      ],
      // (From J2 south past Geisa to the south edge.)
      [
        [538, -4125], [525, -4176], [516, -4238], [508, -4263], [489, -4294], [400, -4406], [390, -4431],
        [388, -4462], [397, -4498], [425, -4550], [443, -4574], [481, -4608], [497, -4627], [542, -4697],
        [557, -4732], [564, -4774], [564, -4914], [567, -4949], [590, -5096], [619, -5232], [642, -5324],
        [659, -5355], [687, -5386], [715, -5407], [742, -5419], [767, -5424], [798, -5425], [928, -5415],
        [988, -5416], [1180, -5462], [1204, -5472], [1220, -5486], [1226, -5499], [1227, -5516], [1209, -5635],
        [1208, -5845], [1214, -5901], [1236, -5989], [1315, -6227], [1395, -6412], [1410, -6440], [1443, -6489],
        [1509, -6576], [1509, -6976],
      ],
    ],
    // (His circled numbers: 1 west of the border by Point Alpha, 2 north of the L1026 and west of the Ulster, 3 south
    // of the L1026 and west of the Geisa-south line, 4 east of the Ulster and of the Geisa-south line.)
    inside: { 'geisa-hold': [-920, -2870], 'geisa-nw': [935, -2100], 'geisa-south': [-1410, -5372], 'geisa-town': [2615, -3657] },
  },
};

/** A drawn line: its points (m, or u v on the slide). */
type Line = readonly (readonly [number, number])[];

/** `lines` with each free end (one not on another line: not a junction) run on straight, along its last step, as far
 * again as the box `box` is wide and deep together: past its edge whatever the map's cut. His lines run past the
 * edges of his picture, but a map cut larger than it (the ground north of y -1368 on the Geisa table) left their ends
 * inside it, and an area grew round an end into its neighbour's corner (the owner's shot of 2026-12-19: BORDER's
 * corner by ULSTER not hatched). */
export function runOnPast(lines: readonly Line[], box: { x0: number; y0: number; x1: number; y1: number }): [number, number][][] {
  const reach = Math.abs(box.x1 - box.x0) + Math.abs(box.y1 - box.y0);
  const isJunction = (p: readonly [number, number], own: number) => lines.some((l, k) => k !== own && l.some(q => q[0] === p[0] && q[1] === p[1]));
  const onFrom = (end: readonly [number, number], back: readonly [number, number]): [number, number] => {
    const dx = end[0] - back[0], dy = end[1] - back[1], len = Math.hypot(dx, dy) || 1;
    return [end[0] + (dx / len) * reach, end[1] + (dy / len) * reach];
  };
  return lines.map((l, k) => {
    const out = l.map(p => [p[0], p[1]] as [number, number]);
    if (l.length < 2) return out;
    const first = l[0]!, last = l[l.length - 1]!;
    if (!isJunction(first, k)) out.unshift(onFrom(first, l[1]!));
    if (!isJunction(last, k)) out.push(onFrom(last, l[l.length - 2]!));
    return out;
  });
}
