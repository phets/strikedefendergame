/**
 * The table kit's mock-up switches (in the strike video game; the owner's list of 2026-12-10, "Frontlines & Territory
 * Borders", "Attack Paths", "Scale-Model Flags"): which way the front, the call and the post's flag are drawn, from
 * the page's address. Mock-ups only: a player's page has none of them and draws the screen's own marks.
 *
 * | Flag | What it draws |
 * |---|---|
 * | `?frontlook=pencil` | the zones' outlines in grease pencil on acetate, smudged ghosts where the front was |
 * | `?frontlook=string` | coloured string between brass pins along the outlines, re-pinned as the front moves |
 * | `?marklook=projector` | every mark on the ground as light from an overhead projector through an acetate sheet (the owner's pick, 2026-12-10): the front's zones, the calls, bullseyes, passes, drops, positions, groups' bands; the sheet's specks, smudges and fingerprints dim and bend the light; faint dust in the beam (implies `?frontlook=projector`) |
 * | `?frontlook=projector` | the front's outlines alone as the projector's light: fringed, defocused on slopes, dust |
 * | `?calllook=dividers` | brass dividers spanning the call's A to B |
 * | `?calllook=band` | a red rubber band looped between two thumbtacks at A and B |
 * | `?calllook=pencil` | grease-pencil circles and crosses in place of the bullseyes |
 * | `?calllook=sticker` | red acetate stickers pressed on the ground in place of the bullseyes |
 * | `?flaglook=pennant` | a cloth pennant on a steel wire stuck in the ground at the post, a chalk ring round it |
 *
 * @module
 */

/** The front's looks. */
type FrontLook = 'screen' | 'pencil' | 'string' | 'projector';
/** The call's looks. */
type CallLook = 'screen' | 'dividers' | 'band' | 'pencil' | 'sticker';
/** The post's flag's looks. */
type FlagLook = 'screen' | 'pennant';

/** The page's address's flag `name`, or null (none without `location`: the tests). */
const flagOf = (name: string): string | null => new URLSearchParams(globalThis.location?.search ?? '').get(name);

/** The ground's marks' look the page asks for. */
export const markLook = (): 'screen' | 'projector' => (flagOf('marklook') === 'projector' ? 'projector' : 'screen');
/** The front's look the page asks for (the projector's whenever every mark is). */
export const frontLook = (): FrontLook => { const v = flagOf('frontlook'); return markLook() === 'projector' ? 'projector' : v === 'pencil' || v === 'string' || v === 'projector' ? v : 'screen'; };
/** The call's look the page asks for. */
export const callLook = (): CallLook => { const v = flagOf('calllook'); return v === 'dividers' || v === 'band' || v === 'pencil' || v === 'sticker' ? v : 'screen'; };
/** The post's flag's look the page asks for. */
export const flagLook = (): FlagLook => (flagOf('flaglook') === 'pennant' ? 'pennant' : 'screen');
