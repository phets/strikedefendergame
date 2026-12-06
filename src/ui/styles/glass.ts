/**
 * The HUD's style "glass" (a video game's interface): clear panes and a condensed sans; no metal, no paper, no rubber.
 * Everything the style is lives in this one file: its sheet (glass.css) and its marks, the kit's.
 *
 * @module
 */
import type { StyleDef } from '../style';
import sheet from './glass.css?inline';
import { KIT_MARKS } from './kit';

/** The style "glass": the kit's marks, no plates of its own. */
export const style: StyleDef = { id: 'glass', sheet, marks: KIT_MARKS };
