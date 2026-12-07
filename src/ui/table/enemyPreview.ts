/**
 * The enemy preview drawn on the sand table's relief (in the strike video game; the chapter table's redesign, part 3,
 * the owner's preview A): for the picked mission, one painted arrow an entry point along its road to the town, as wide
 * as its vehicles are many, a muted red with a lighter edge, lying on the relief; across it a paper band a column,
 * with a paper chip beside it giving the column's time (m:ss) and a dot for each of its SAMs (violet) and AAA guns
 * (amber); at its tail a chip with the entry's total ("x32"). All of it in the world (the owner's rule: no page or
 * picture laid over it), and nothing moves. The layout is enemyPreviewLayout.ts's.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { Balance } from '../../rules/spec';
import { previewOf, type PreviewArrow } from './enemyPreviewLayout';
import { face, INK, paint, TYPEFACE } from './tableArt';

/** The preview's paint: the arrow's muted red (the old yarn's), its lighter edge, the bands' and chips' paper, the
 * dots' violet (a SAM) and amber (an AAA gun). */
const PREVIEW_INK = { arrow: 0x5c1813, edge: 0xb06e62, band: 0xefe6cf, paper: '#efe6cf', sam: '#8a4fd8', gun: '#e0962a' } as const;
/** Sizes on the table, m: the edge's width round the arrow, the arrowhead's length and width (shares of the arrow's
 * width), a band's thickness along the arrow, the chips' size and their distance from the arrow's side, and how high
 * the arrow lies over the roads' curves (which are already lifted off the relief). */
const SIZE = { edge: 0.0028, headLong: 2.4, headWide: 2.1, band: 0.0032, chipW: 0.076, chipH: 0.038, chipOff: 0.02, lift: 0.0015 } as const;
/** Steps along a road for the arrow's shape, and the points of the road the arrow's smooth sweep passes through (it
 * follows the road's way, not its every bend: drawn along every bend, a wide arrow read as the worms it replaces). */
const STEPS = 140, SWEEP = 7;

/** The picked mission's preview (its balance `b`, each wave's road `roads` on the relief, as the flags make them), a
 * group for the yarn's. */
export function enemyPreview(b: Balance, roads: readonly THREE.CatmullRomCurve3[]): THREE.Group {
  const group = new THREE.Group();
  group.name = 'enemyPreview';
  const fill = flat(PREVIEW_INK.arrow, 2), edge = flat(PREVIEW_INK.edge, 1), band = flat(PREVIEW_INK.band, 3);
  for (const arrow of previewOf(b)) {
    const road = roads[arrow.waves[0]!];
    if (road) group.add(arrowOf(arrow, sweepOf(road), fill, edge, band));
  }
  return group;
}

/** `road`'s smooth sweep: a curve through `SWEEP` points evenly along it, from its start to its end. */
function sweepOf(road: THREE.CatmullRomCurve3): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3(road.getSpacedPoints(SWEEP - 1), false, 'centripetal');
}

/** A material for the flat paint, drawn over the relief without fighting it (`order` above the others' lower). */
function flat(color: number, order: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1 - order, polygonOffsetUnits: -4 * order });
}

/** One entry's arrow along `road`: its edge, its fill, its bands and their chips, its total's chip. */
function arrowOf(arrow: PreviewArrow, road: THREE.CatmullRomCurve3, fill: THREE.Material, edge: THREE.Material, bandPaint: THREE.Material): THREE.Group {
  const g = new THREE.Group(), length = road.getLength();
  g.add(mesh(ribbon(road, length, arrow.width + 2 * SIZE.edge, SIZE.lift), edge), mesh(ribbon(road, length, arrow.width, SIZE.lift * 2), fill));
  const p = new THREE.Vector3(), side = new THREE.Vector3();
  arrow.bands.forEach((b, k) => {
    frameAt(road, b.at, p, side);
    const across = arrow.width + 2 * SIZE.edge + 0.004, strip = new THREE.Mesh(new THREE.PlaneGeometry(across, SIZE.band), bandPaint);
    lay(strip, p, side, SIZE.lift * 3);
    g.add(strip);
    // (The chips on alternate sides, so two close bands' chips never lie on each other.)
    const out = (k % 2 === 0 ? 1 : -1) * (arrow.width / 2 + SIZE.chipOff + SIZE.chipW / 2);
    g.add(chip(p.clone().addScaledVector(side, out), pen => {
      pen.text(b.label, 14, 34, 50, INK.dark, TYPEFACE.num, 'left');
      const dots = [...Array<string>(b.sams).fill(PREVIEW_INK.sam), ...Array<string>(b.guns).fill(PREVIEW_INK.gun)];
      dots.slice(0, 7).forEach((c, n) => pen.lamp(26 + n * 26, 74, 11, c, true));
    }));
  });
  // The entry's total at the tail, just off the road's start.
  frameAt(road, 0, p, side);
  g.add(chip(p.clone().addScaledVector(side, -(arrow.width / 2 + SIZE.chipOff + SIZE.chipW / 2)), pen => pen.text(`x${arrow.total}`, 96, 50, 62, INK.dark, TYPEFACE.num, 'center')));
  return g;
}

/** A mesh of the preview, taking the relief's shadows. */
function mesh(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.receiveShadow = true;
  return m;
}

/** `road`'s point at share `u` of its length and the flat sideways direction there (its left, on the table). */
function frameAt(road: THREE.CatmullRomCurve3, u: number, p: THREE.Vector3, side: THREE.Vector3): void {
  const t = road.getTangentAt(Math.min(1, Math.max(0, u)));
  road.getPointAt(Math.min(1, Math.max(0, u)), p);
  side.set(t.z, 0, -t.x);
  if (side.lengthSq() < 1e-12) side.set(1, 0, 0);
  side.normalize();
}

/** `o` laid flat at `p` (lifted `lift`), turned to run across the road (its x along `side`). */
function lay(o: THREE.Object3D, p: THREE.Vector3, side: THREE.Vector3, lift: number): void {
  o.rotation.set(-Math.PI / 2, 0, 0);
  o.rotateZ(Math.atan2(-side.z, side.x));
  o.position.set(p.x, p.y + lift, p.z);
}

/** The arrow's shape along `road` (`length` m on the table), `width` wide, lifted `lift` over the road: its shaft, then
 * a head `SIZE.headWide` times as wide narrowing to a point at the road's end. */
function ribbon(road: THREE.CatmullRomCurve3, length: number, width: number, lift: number): THREE.BufferGeometry {
  const head = Math.min(0.45, (width * SIZE.headLong) / Math.max(1e-6, length)), shaftEnd = 1 - head;
  const positions: number[] = [], index: number[] = [], p = new THREE.Vector3(), side = new THREE.Vector3();
  const push = (u: number, half: number) => {
    frameAt(road, u, p, side);
    positions.push(p.x + side.x * half, p.y + lift, p.z + side.z * half, p.x - side.x * half, p.y + lift, p.z - side.z * half);
  };
  for (let k = 0; k <= STEPS; k++) push((k / STEPS) * shaftEnd, width / 2);
  // The head: its wide base at the shaft's end, then a point at the road's end.
  const base = positions.length / 3;
  push(shaftEnd, (width * SIZE.headWide) / 2);
  push(1, 0);
  for (let k = 0; k < STEPS; k++) { const a = 2 * k; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  index.push(base, base + 1, base + 2);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  // (Wound so its faces look up whichever way the road runs: the sides are taken from the road's own heading.)
  geometry.computeVertexNormals();
  return geometry;
}

/** A paper chip lying on the relief at `p`, tilted up a little toward the player, drawn by `draw` (192 by 96 px). */
function chip(p: THREE.Vector3, draw: Parameters<typeof paint>[2]): THREE.Mesh {
  const art = paint(192, 96, pen => { pen.rect(2, 2, 188, 92, PREVIEW_INK.paper, 14); draw(pen); });
  const m = face(SIZE.chipW, SIZE.chipH, art.texture);
  m.rotation.set(-Math.PI / 2 + 0.45, 0, 0);
  m.position.set(p.x, p.y + SIZE.chipH * 0.25, p.z);
  m.castShadow = true;
  return m;
}
