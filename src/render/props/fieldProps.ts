/**
 * @module
 * The farm kit in the fields (propPlan.ts): round bales in loose rows in every stubble field, and a tractor at work in
 * about one field in five.
 */

import { FARM, STUBBLE, PLOUGHED, alongX, alongZ, type PropSite, type Put } from './propPlacement';

/** The bales in each stubble field and a tractor at work in about one field in five. */
export function fieldProps(site: PropSite, r: () => number, put: Put): void {
  const f = site.fields, n = f.n, rows = f.ny ?? n, idAt = (x: number, y: number) => {
    const i = Math.round((x - f.x0) / f.step), j = Math.round((y - f.y0) / f.step);
    if (i < 0 || j < 0 || i >= n || j >= rows) return { id: 0, edge: 0 };
    const c = 4 * (j * n + i);
    return { id: f.cells[c]! + 256 * f.cells[c + 1]!, edge: f.cells[c + 2]! * f.edgeUnit };
  };
  // (Each field's cells' box and count.)
  const boxes = new Map<number, { x0: number; y0: number; x1: number; y1: number; cells: number }>();
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
    const c = 4 * (j * n + i), id = f.cells[c]! + 256 * f.cells[c + 1]!;
    if (!id) continue;
    const x = f.x0 + i * f.step, y = f.y0 + j * f.step, b = boxes.get(id);
    if (!b) boxes.set(id, { x0: x, y0: y, x1: x, y1: y, cells: 1 });
    else { b.x0 = Math.min(b.x0, x); b.y0 = Math.min(b.y0, y); b.x1 = Math.max(b.x1, x); b.y1 = Math.max(b.y1, y); b.cells++; }
  }
  for (const [id, b] of [...boxes].sort((p, q) => p[0] - q[0])) {
    const row = f.list[id - 1];
    if (!row) continue;
    const crop = row[0]!, angle = row[1] ?? 0, ux = Math.cos(angle), uy = Math.sin(angle), hectares = (b.cells * f.step * f.step) / 10000;
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, reach = Math.hypot(b.x1 - b.x0, b.y1 - b.y0) / 2 + f.step;
    if (crop === STUBBLE) {
      // (Rows along the field's own rows, a bale every `along` m of them.)
      const density = FARM.bales[0] + (FARM.bales[1] - FARM.bales[0]) * r(), along = 10000 / (density * FARM.rowsM), shift = r() * FARM.rowsM;
      for (let s = -reach + shift; s <= reach; s += FARM.rowsM) for (let t = -reach + r() * along; t <= reach; t += along) {
        const x = cx + ux * t - uy * s + (r() - 0.5) * 3, y = cy + uy * t + ux * s + (r() - 0.5) * 3, at = idAt(x, y);
        if (at.id === id && at.edge > FARM.edgeM) put('farm', 'bale_round', x, y, alongX(ux, uy) + (r() - 0.5) * 0.6);
      }
    } else if (crop !== PLOUGHED && hectares > 1 && r() < FARM.atWork) {
      for (let tries = 0; tries < 20; tries++) {
        const x = cx + (r() - 0.5) * 2 * reach, y = cy + (r() - 0.5) * 2 * reach, at = idAt(x, y);
        if (at.id === id && at.edge > FARM.workEdgeM) { put('farm', 'tractor', x, y, alongZ(ux, uy) + (r() < 0.5 ? Math.PI : 0)); break; }
      }
    }
  }
}
