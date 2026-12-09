/**
 * The HUD's style "console" (a video game's interface): a 1985 command post, phosphor on dark glass in moulded housings.
 * Everything the style is lives in this one file: its battle sheet (console.css), its sheet for the screens between
 * missions (console.outer.css), its marks' values (src/ui/marks.ts) and its baked plates (console/plates/*.png,
 * tools/consoleBake.mjs). Its portraits (console/portraits) are found by src/ui/kit.ts.
 *
 * @module
 */
import type { MarkStyle } from '../marks';
import type { StyleDef } from '../style';
import sheet from './console.css?inline';
import outerSheet from './console.outer.css?inline';

/** The console's palette, the HUD's own (src/ui/styles/console.css --con-g, --con-g-core, --con-a, --con-a-core, --con-r,
 * --con-r-core; tests/marks.test.ts holds the two together): phosphor green and its bright core, amber, red. */
export const PHOSPHOR = { green: '53,245,138', greenCore: '214,255,230', amber: '255,171,46', amberCore: '255,230,184', red: '255,68,51', redCore: '255,201,192' } as const;
const { green: GREEN, greenCore: GREEN_CORE, amber: AMBER, amberCore: AMBER_CORE, red: RED, redCore: RED_CORE } = PHOSPHOR;

/** A 1985 command post's targeting overlay. */
const CONSOLE_MARKS: MarkStyle = {
  casing: 1.5, casingAlpha: 0.6, glow: 2.6, appearMs: 180,
  face: 'Kit Mono, Share Tech Mono, Consolas, Lucida Console, ui-monospace, monospace', digits: 'Kit Segments, Kit Mono, Consolas, monospace', weight: 'bold', cap: 'round', plate: '4,14,8',
  position: { shape: 'reticle', overWorld: true, calm: GREEN, pressed: AMBER, lost: RED, rim: GREEN, arc: GREEN_CORE, post: GREEN, flag: GREEN, rimWidth: 1.5, arcWidth: 3, ticks: 36, fill: 0.06, rimAlpha: 0.75, rimDim: 0.35, innerAlpha: 0.45, under: 0.4 },
  call: { shape: 'lane', rgb: GREEN, core: GREEN_CORE, idle: '120,170,140', chipIdle: '120,170,140', wait: AMBER, aim: 1.8, aimDense: 1.2, edge: 2.4, line: 3, ring: 2.2, fill: 0.22, fillDense: 0.12, area: 0.06, hatch: 6, ticks: 50, pending: 0.6, preview: 0.85, previewRgb: '58,62,58', launch: GREEN_CORE },
  count: { shape: 'window', rgb: AMBER, core: AMBER_CORE, size: 30, tag: 14, format: 'seconds' },
  pass: { rgb: GREEN, width: 1.6, dash: '3 7', chevrons: true, hot: RED, hotWidth: 5, link: RED, loss: RED_CORE, lossEdge: RED },
  warn: { shape: 'hazard', rgb: AMBER, ink: AMBER_CORE, edge: AMBER, width: 2.6 },
  enemy: { group: true, march: 0.9, bandFill: 0.1, bandWidth: 1.5, bandAlpha: 0.7, bandUnder: 0.4, rgb: RED, core: RED_CORE, lead: RED, leadLine: RED, gun: '255,170,40', missile: '190,110,255', markEdge: '40,0,0', ring: 2, ringThreat: 2.6, reach: 0.03, reachThreat: 0.07, sideHit: '124,236,62', frontHit: '170,174,180' },
  air: { tracer: AMBER_CORE, trail: '240,240,240', smoke: '60,60,60', ownTrail: GREEN_CORE, head: GREEN_CORE, headEdge: GREEN, flash: '255,240,190' },
  chip: { ours: '14,70,40', lost: '90,16,10', ink: GREEN_CORE, arc: GREEN, plane: GREEN, planeDark: '4,26,14', planeInk: GREEN_CORE },
};

/** The style "console": its plates by file name (console/plates/<name>.png). */
export const style: StyleDef = {
  id: 'console',
  sheet,
  outerSheet,
  marks: CONSOLE_MARKS,
  plates: Object.fromEntries(Object.entries(import.meta.glob<string>('./console/plates/*.png', { query: '?url', import: 'default', eager: true })).map(([path, url]) => [path.replace(/^.*\/|\.png$/g, ''), url])),
};
