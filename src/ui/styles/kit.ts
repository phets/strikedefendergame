/**
 * The HUD's style "kit" (a video game's interface): the forward air controller's field kit, 1985, and every token's
 * first value (its sheet, kit.css), so another style sets only what it changes. Everything the style is lives in this
 * one file: its sheet, its marks' values (src/ui/marks.ts) and its material plates (src/ui/plates: generated images).
 *
 * @module
 */
import type { MarkStyle } from '../marks';
import type { StyleDef } from '../style';
import sheet from './kit.css?inline';
import frame from '../plates/hud-plate-metal-frame.webp?inline';
import solid from '../plates/hud-plate-metal-solid.webp?inline';
import glass from '../plates/hud-plate-glass.webp?inline';
import struck from '../plates/hud-plate-tag-struck.webp?inline';
import tag from '../plates/hud-plate-tag.webp?inline';
import capUp from '../plates/hud-plate-button-round-up.webp?inline';
import capDown from '../plates/hud-plate-button-round-pressed.webp?inline';
import keyUp from '../plates/hud-plate-button-square-up.webp?inline';
import keyDown from '../plates/hud-plate-button-square-pressed.webp?inline';
import acetate from '../plates/hud-plate-acetate.webp?inline';
import lever from '../plates/hud-plate-lever.webp?inline';

/** The look the marks had before the styles ("glass" wears it too). */
export const KIT_MARKS: MarkStyle = {
  casing: 0, casingAlpha: 0, glow: 0, appearMs: 0,
  face: 'monospace', digits: 'monospace', weight: 'bold', cap: '', plate: '10,12,16',
  position: { shape: 'disc', overWorld: false, calm: '60,130,230', pressed: '156,70,80', lost: '200,40,30', rim: '120,180,255', arc: '140,200,255', post: '223,233,245', flag: '74,138,216', rimWidth: 1.5, arcWidth: 5, ticks: 0, fill: 0.22, rimAlpha: 0.35, rimDim: 0.35, innerAlpha: 0, under: 0 },
  call: { shape: 'plain', rgb: '255,210,74', core: '255,210,74', idle: '200,200,200', chipIdle: '187,187,187', wait: '200,200,200', aim: 3, aimDense: 2, edge: 2, line: 2, ring: 2.5, fill: 0.08, fillDense: 0.22, area: 0, hatch: 0, ticks: 0, pending: 0.45, preview: 0.85, previewRgb: '58,62,58', launch: '255,251,224' },
  count: { shape: 'text', rgb: '255,210,74', core: '255,210,74', size: 13, tag: 13, format: 'clock' },
  pass: { rgb: '150,205,255', width: 1.5, dash: '10 6', chevrons: false, hot: '240,45,35', hotWidth: 6, link: '240,70,50', loss: '255,106,85', lossEdge: '240,60,45' },
  warn: { shape: 'ring', rgb: '240,45,35', ink: '255,106,85', edge: '240,60,45', width: 3 },
  enemy: { group: false, march: 0, bandFill: 0, bandWidth: 0, bandAlpha: 0, bandUnder: 0, rgb: '245,85,60', core: '255,106,85', lead: '245,85,60', leadLine: '240,80,60', gun: '255,170,40', missile: '190,110,255', markEdge: '0,0,0', ring: 2.5, ringThreat: 3.5, reach: 0.08, reachThreat: 0.16, sideHit: '124,236,62', frontHit: '170,174,180' },
  air: { tracer: '255,220,90', trail: '240,240,240', smoke: '60,60,60', ownTrail: '225,225,225', head: '255,251,224', headEdge: '255,176,64', flash: '255,240,190' },
  chip: { ours: '74,138,216', lost: '200,40,30', ink: '223,233,245', arc: '140,200,255', plane: '156,200,240', planeDark: '28,42,56', planeInk: '201,214,230' },
};

/** The style "kit": its plates by their token's name (src/ui/styles/kit.css); with them, the solid metal needs no paint
 * under it. */
export const style: StyleDef = {
  id: 'kit',
  sheet,
  marks: KIT_MARKS,
  plates: { frame, solid, glass, struck, tag, acetate, lever, 'cap-up': capUp, 'cap-down': capDown, 'key-up': keyUp, 'key-down': keyDown },
  withPlates: '--kit-solid-bg: none; ',
};
