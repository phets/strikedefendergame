/**
 * @module
 * A house's own props (propPlan.ts): firewood on its sunny side, a barn's bale stacks and yard tractor, a house's cars
 * on its drive and a shed behind it.
 */

import { FARM, VILLAGE, alongX, alongZ, driveOf, roadward, walkTo, type PropSite, type Put, type Shape } from './propPlacement';

/** A house's own props: firewood on its sunny side; a barn's bale stacks and yard tractor; a house's cars on its street
 * side and a shed behind it. */
export function houseProps(site: PropSite, isBarn: boolean, s: Shape, r: () => number, put: Put): void {
  // Firewood against the wall facing south most nearly (its outward normal's y the least), 0.7 m out.
  const south = s.walls.filter(w => w.len >= 3.5).sort((a, b) => a.ny - b.ny)[0];
  if (south && south.ny < -0.3 && r() < FARM.firewood) {
    // (At the wall's middle, else slid along it either way, off the drive leaving it.)
    for (const along of [0, 3.4, -3.4, 2.6, -2.6]) {
      if (Math.abs(along) + 1.5 > south.len / 2 + 0.05) continue;
      const x = south.x + south.nx * 0.7 + south.ux * along, y = south.y + south.ny * 0.7 + south.uy * along;
      if (put('farm', 'firewood', x, y, alongX(south.ux, south.uy), { wall: true })) break;
    }
  }
  const toRoad = roadward(site, s.x, s.y);
  if (isBarn) {
    // Bale stacks against its longest wall but the south one, a tractor in the yard before its longest wall.
    const walls = s.walls.filter(w => w !== south).sort((a, b) => b.len - a.len), long = walls[0];
    if (!long) return;
    const stacks = r() < FARM.stackTwo ? 2 : 1;
    for (let k = 0; k < stacks; k++) {
      const off = (k - (stacks - 1) / 2) * 4.2, x = long.x + long.nx * 0.65 + long.ux * off, y = long.y + long.ny * 0.65 + long.uy * off;
      put('farm', 'bale_stack', x, y, alongX(long.ux, long.uy), { wall: true });
    }
    if (r() < FARM.yardTractor) for (const w of walls.slice(0, 2)) {
      const x = w.x + w.nx * 6, y = w.y + w.ny * 6;
      if (put('farm', 'tractor', x, y, alongZ(w.ux, w.uy) + (r() < 0.5 ? Math.PI : 0))) break;
    }
    return;
  }
  if (!toRoad) return;
  // Cars on the street side: from the house toward the road, past its wall, parked along the road.
  if (r() < VILLAGE.cars) {
    const cars = r() < VILLAGE.carsTwo ? 2 : 1, model = ['car_trabant', 'car_trabant', 'car_wartburg', 'car_lada'][Math.floor(r() * 4)]!;
    // (On the house's own drive, from just off its wall toward the road, nose to the house: its way out open.)
    const drive = driveOf(site.drives, s);
    if (drive) {
      const len = Math.hypot(drive.bx - drive.ax, drive.by - drive.ay), ux = (drive.bx - drive.ax) / (len || 1), uy = (drive.by - drive.ay) / (len || 1);
      let k = 0;
      for (let d = 2.6; k < cars && d <= len; d += 0.5) {
        const x = drive.ax + ux * d, y = drive.ay + uy * d;
        if (put('village', k ? ['car_trabant', 'car_wartburg', 'car_lada'][Math.floor(r() * 3)]! : model, x, y, alongZ(-ux, -uy), { car: true })) { k++; d += 4.5; }
      }
      // (A drive too short for one: on the strip at its mouth, along the road, off its edge and outside any hedge.)
      for (const side of [0, 4.8, -4.8]) {
        if (k >= cars) break;
        const x = drive.bx - ux * 1.3 - uy * side, y = drive.by - uy * 1.3 + ux * side;
        if (put('village', k ? ['car_trabant', 'car_wartburg', 'car_lada'][Math.floor(r() * 3)]! : model, x, y, alongZ(-uy, ux) + (r() < 0.5 ? Math.PI : 0), { car: true })) k++;
      }
    }
  }
  // A shed behind it: away from the road, in its garden, clear of the houses and the roads.
  if (r() < VILLAGE.sheds) {
    const spot = walkTo(site, s.x, s.y, -toRoad.x, -toRoad.y, (x, y) => site.houseAt(x, y) > 4, 30);
    if (spot && site.plotAt(spot.x, spot.y) > 0) put('village', 'shed_corrugated', spot.x, spot.y, alongX(-toRoad.y, toRoad.x));
  }
}
