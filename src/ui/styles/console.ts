/**
 * The HUD's style "console" (a video game's interface): a 1985 command post, phosphor on dark glass in moulded housings.
 * Everything the style is lives in this one file: its battle sheet (console.css), its sheet for the screens between
 * missions (console.outer.css), its marks' values (src/ui/marks.ts) and its baked plates (console/plates/*.png,
 * tools/consoleBake.mjs). Its portraits (console/portraits) are found by src/ui/kit.ts.
 *
 * @module
 */
import { AIM_BLACK, AIM_BLACK_IDLE, AIM_BLACK_INK, GEL_AIM_INK, GEL_OURS_INK } from '../../render/marks/projector';
import type { MarkStyle } from '../marks';
import type { StyleDef } from '../style';
import sheet from './console.css?inline';
import outerSheet from './console.outer.css?inline';

/** The console's palette, the HUD's own (src/ui/styles/console.css --con-g, --con-g-core, --con-a, --con-a-core, --con-r,
 * --con-r-core; tests/marks.test.ts holds the two together): phosphor green and its bright core, amber, red. */
export const PHOSPHOR = { green: '53,245,138', greenCore: '214,255,230', amber: '255,171,46', amberCore: '255,230,184', red: '255,68,51', redCore: '255,201,192' } as const;
const { amber: AMBER, amberCore: AMBER_CORE, red: RED, redCore: RED_CORE } = PHOSPHOR;

/** The share of the way to white a colour of ours is lifted by: the marks drawn as phosphor on their dark under-stroke
 * (a deep blue on black is lost where the projector's gel, lighting the ground, is not), and their bright core. */
const LIFT = { mark: 0.3, core: 0.75 } as const;
const lifted = (rgb: string, share: number): string => rgb.split(',').map(c => Math.round(Number(c) + (255 - Number(c)) * share)).join(',');
/** Ours: the projector's friendly blue (src/render/marks/projector.ts GEL.ours, the one token to tune; the owner,
 * 2026-12-11: "change all friendly coloring to blue"), lifted a little for the marks, its bright core, and dark plates.
 * The HUD's own phosphor green (the watch, the screens between missions) is the console's, not ours. */
const OURS = lifted(GEL_OURS_INK, LIFT.mark), OURS_CORE = lifted(GEL_OURS_INK, LIFT.core);
/** Ours dimmed: a plate's dark fill under our marks, the chip's disc. */
const OURS_PLATE = '4,12,30', OURS_CHIP = '14,40,84';
/** Our aim: the projector's felt-tip green (GEL_AIM_INK; the owner, 2026-12-12: "Draw our aiming symbols in green"),
 * the call's lane, rings and dots, the cursor's ring, a guided weapon's target and launch, the hover's reach; dimmed for
 * the cursor's ring while the unit is not ready. Laid as ink on the acetate, unlifted: the ink darkens, it never glows. */
const AIM = AIM_BLACK ? AIM_BLACK_INK : GEL_AIM_INK, AIM_IDLE = AIM_BLACK ? AIM_BLACK_IDLE : '96,150,108';

/** A 1985 command post's targeting overlay. */
const CONSOLE_MARKS: MarkStyle = {
  casing: 1.5, casingAlpha: 0.6, glow: 2.6, appearMs: 180,
  face: 'Kit Mono, Share Tech Mono, Consolas, Lucida Console, ui-monospace, monospace', digits: 'Kit Segments, Kit Mono, Consolas, monospace', weight: 'bold', cap: 'round', plate: '4,14,8',
  position: { shape: 'reticle', overWorld: true, calm: OURS, pressed: AMBER, lost: RED, rim: OURS, arc: OURS_CORE, post: OURS, flag: OURS, rimWidth: 1.5, arcWidth: 3, ticks: 36, fill: 0.06, rimAlpha: 0.75, rimDim: 0.35, innerAlpha: 0.45, under: 0.4 },
  call: { shape: 'lane', rgb: AIM, core: AIM, idle: AIM_IDLE, chipIdle: AIM_IDLE, wait: AMBER, aim: 1.8, aimDense: 1.2, edge: 2.4, line: 3, ring: 2.2, fill: 0.22, fillDense: 0.12, area: 0.06, hatch: 6, ticks: 50, pending: 0.85, preview: 0.85, previewRgb: AIM_BLACK ? AIM_BLACK_INK : '58,62,58', launch: AIM },
  count: { shape: 'window', rgb: AMBER, core: AMBER_CORE, size: 30, tag: 14, format: 'seconds' },
  pass: { rgb: OURS, width: 1.6, dash: '3 7', chevrons: true, hot: RED, hotWidth: 5, link: RED, loss: RED_CORE, lossEdge: RED },
  warn: { shape: 'hazard', rgb: AMBER, ink: AMBER_CORE, edge: AMBER, width: 2.6 },
  enemy: { group: true, march: 0.9, bandFill: 0.1, bandWidth: 1.5, bandAlpha: 0.7, bandUnder: 0.4, rgb: RED, core: RED_CORE, lead: RED, leadLine: RED, gun: '255,170,40', missile: '190,110,255', markEdge: '40,0,0', ring: 2, ringThreat: 2.6, reach: 0.03, reachThreat: 0.07, sideHit: '124,236,62', frontHit: '170,174,180' },
  air: { tracer: AMBER_CORE, trail: '240,240,240', smoke: '60,60,60', ownTrail: OURS_CORE, head: OURS_CORE, headEdge: OURS, flash: '255,240,190' },
  // (The chip's arc is on the HUD's dark glass, not the table: green whichever ink the aim takes.)
  chip: { ours: OURS_CHIP, lost: '90,16,10', ink: OURS_CORE, arc: GEL_AIM_INK, plane: OURS, planeDark: OURS_PLATE, planeInk: OURS_CORE },
};

/** The style "console": its plates by file name (console/plates/<name>.png). */
export const style: StyleDef = {
  id: 'console',
  sheet,
  outerSheet,
  marks: CONSOLE_MARKS,
  plates: Object.fromEntries(Object.entries(import.meta.glob<string>('./console/plates/*.png', { query: '?url', import: 'default', eager: true })).map(([path, url]) => [path.replace(/^.*\/|\.png$/g, ''), url])),
};
