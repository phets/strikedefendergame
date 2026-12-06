/**
 * The open-data area baker's reading of the map's features (a video game's terrain, tools/bake/openArea.ts): the land
 * class each area paints and the order it paints in (later over earlier: grass, farmland, built-up, scrub, wetland,
 * sand, woods, inland water, then the sea a coastline encloses); the roads, railways and water lines as dump.mjs gives
 * them; and a building's height.
 *
 * @module
 */

import type { El, LatLon } from './fetchOsm.ts';
import { fillRings, ringsOf, seaMask, type Frame, type Raster } from './raster.ts';

/** The land classes (src/area/area.ts LAND). */
export const LAND = { grass: 0, farm: 1, forest: 2, lake: 5, sea: 6, urban: 7, runway: 8, shrub: 10, bare: 11, wetland: 12, apron: 14 } as const;

/** The ways of ships mapped as buildings (markShips fills it): a water area's hole round one is left out, so the ship's
 * berth is water. */
const SHIPS = new Set<number>();

/** Marks the buildings that are ships (mapped as `building=ship` or floating), so the water areas' holes round them are
 * left out (SHIPS). */
export function markShips(buildings: El[]): void {
  for (const e of buildings) if (e.tags?.building === 'ship' || e.tags?.floating === 'yes') SHIPS.add(e.id);
}

/** The class an area paints, and its order (later over earlier), or none. */
function areaClass(t: Record<string, string>): [number, number] | null {
  const lu = t.landuse, na = t.natural;
  if (t.waterway === 'riverbank' || na === 'water' || lu === 'reservoir' || lu === 'basin') return [LAND.lake, 7];
  if (lu === 'forest' || na === 'wood') return [LAND.forest, 6];
  if (na === 'beach' || na === 'sand' || na === 'dune' || na === 'bare_rock' || na === 'scree' || na === 'rock') return [LAND.bare, 5];
  if (na === 'wetland' || na === 'reedbed') return [LAND.wetland, 4];
  if (na === 'scrub' || na === 'heath') return [LAND.shrub, 3];
  if (t.aeroway === 'runway') return [LAND.runway, 3];
  if (t.aeroway === 'apron') return [LAND.apron, 3];
  if (['residential', 'commercial', 'industrial', 'retail', 'railway', 'garages', 'construction', 'port', 'harbour'].includes(lu ?? '')) return [LAND.urban, 2];
  if (lu === 'quarry' || lu === 'landfill' || lu === 'brownfield') return [LAND.bare, 2];
  if (lu === 'farmland' || lu === 'orchard' || lu === 'vineyard' || lu === 'plant_nursery') return [LAND.farm, 1];
  if (lu === 'meadow' || lu === 'grass' || lu === 'village_green' || lu === 'recreation_ground' || lu === 'allotments' || lu === 'cemetery' || na === 'grassland' || t.leisure === 'park' || t.leisure === 'golf_course') return [LAND.grass, 1];
  return null;
}

/** Paints the land classes over raster `r`: the areas in order, the sea last. */
export function paintCover(r: Raster, areas: El[], coast: [number, number][][], f: Frame): void {
  const ordered = areas.map(e => ({ e, c: areaClass(e.tags ?? {}) })).filter(a => a.c).sort((a, b) => a.c![1] - b.c![1]);
  const x1 = r.x0 + r.nx * r.step, y1 = r.y0 + r.ny * r.step;
  for (const { e, c } of ordered) {
    const rings = ringsOf(e, f, SHIPS);
    if (!rings.some(ring => ring.some(([x, y]) => x > r.x0 - 5000 && x < x1 + 5000 && y > r.y0 - 5000 && y < y1 + 5000))) continue;
    fillRings(r, rings, c![0]);
  }
  const sea = seaMask(r, coast);
  for (let c = 0; c < sea.length; c++) if (sea[c]) r.ids[c] = LAND.sea;
}

/** The road classes kept, and their map widths (the old game's class defaults, m). */
const ROAD_WIDTH: Record<string, number> = {
  motorway: 20, trunk: 16, primary: 12, secondary: 10, tertiary: 8, unclassified: 6, residential: 5, living_street: 5, service: 3.5, pedestrian: 4, track: 3,
};
/** Surfaces read as paved and as unpaved (else none). */
const PAVED = new Set(['asphalt', 'concrete', 'paved', 'paving_stones', 'sett', 'cobblestone', 'concrete:plates', 'concrete:lanes', 'chipseal']);
const UNPAVED = new Set(['unpaved', 'gravel', 'fine_gravel', 'dirt', 'ground', 'grass', 'compacted', 'sand', 'earth', 'mud', 'pebblestone']);
/** Water lines: their kind and default width, m. */
const WATER: Record<string, ['river' | 'stream', number]> = { river: ['river', 20], stream: ['stream', 4], canal: ['stream', 5], ditch: ['stream', 1.5], drain: ['stream', 1.5] };

/** A width tag in metres, or none. */
const widthTag = (t: Record<string, string>) => { const w = parseFloat(t.width ?? ''); return Number.isFinite(w) && w > 0 && w < 400 ? w : null; };

/** What the area's config says of its lines (tools/bake/areas/<id>.json): the 1985 bridge (a tunnel today, drawn as the
 * bridge it was) and the footpaths drawn and routed as tracks. */
export interface LineRules { bridge1985?: { tunnelName: string; name: string }; pathsAsTracks?: string[] }

/** The lines as dump.mjs gives them (x, y, z triples): roads, railways, water; the Herrentunnel as the 1985 bridge. */
export function linesOf(els: El[], f: Frame, heightAt: (x: number, y: number) => number, cfg: LineRules) {
  const out: { kind: string; cls: string; width: number; bridge: boolean; surface?: string; name?: string; pts: number[] }[] = [];
  const xyz = (g: LatLon[]) => g.flatMap(p => { const [x, y] = f.to(p); return [x, y, heightAt(x, y)]; });
  for (const e of els) {
    const t = e.tags ?? {}, g = e.geometry;
    if (!g || g.length < 2) continue;
    if (t.highway) {
      const cls = t.highway === 'path' && cfg.pathsAsTracks?.includes(t.name ?? '') ? 'track' : t.highway.replace(/_link$/, '');
      if (!(cls in ROAD_WIDTH)) continue;
      const isOld = !!cfg.bridge1985 && `${t.name ?? ''} ${t['tunnel:name'] ?? ''}`.includes(cfg.bridge1985.tunnelName);
      if (t.tunnel && t.tunnel !== 'no' && !isOld) continue;
      const surface = PAVED.has(t.surface ?? '') || t.tracktype === 'grade1' ? 'paved' : UNPAVED.has(t.surface ?? '') || /grade[2-5]/.test(t.tracktype ?? '') ? 'unpaved' : undefined;
      out.push({ kind: 'road', cls, width: ROAD_WIDTH[cls]!, bridge: isOld || (!!t.bridge && t.bridge !== 'no'), surface, ...(isOld ? { name: cfg.bridge1985!.name } : {}), pts: xyz(g) });
    } else if (t.railway === 'rail') {
      out.push({ kind: 'rail', cls: 'rail', width: 4, bridge: !!t.bridge && t.bridge !== 'no', pts: xyz(g) });
    } else if (t.waterway && WATER[t.waterway] && !(t.tunnel && t.tunnel !== 'no')) {
      const [kind, w] = WATER[t.waterway]!;
      out.push({ kind, cls: t.waterway, width: widthTag(t) ?? w, bridge: false, pts: xyz(g) });
    }
  }
  return out;
}

/** A building's height, m: its tag, else its storeys (3 m each and a roof), else by its kind. */
export function buildingHeight(t: Record<string, string>): number {
  const h = parseFloat(t.height ?? ''), lv = parseFloat(t['building:levels'] ?? '');
  if (Number.isFinite(h) && h > 1 && h < 200) return h;
  if (Number.isFinite(lv) && lv > 0 && lv < 60) return lv * 3 + 1.5;
  const b = t.building ?? 'yes';
  if (['garage', 'garages', 'shed', 'hut', 'carport', 'kiosk', 'roof'].includes(b)) return 3;
  if (['apartments', 'office', 'hotel', 'hospital'].includes(b)) return 13;
  if (['industrial', 'warehouse', 'retail', 'commercial', 'barn', 'farm_auxiliary'].includes(b)) return 8;
  if (['church', 'cathedral', 'chapel'].includes(b)) return 16;
  return 7;
}
