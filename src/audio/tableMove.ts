/**
 * The endless table's mechanism (a video game's audio): a chapter's sand map rising out of the table when its dossier
 * is chosen, or sinking back into it on the way to the chooser (src/ui/table/tableInput.ts, the page event
 * `strike:table`). Recorded clips, the owner's picks by ear (src/audio/clips/table-rise.ogg, a car lift's motor to its
 * latch; table-sink.ogg, heavy bay doors lowering), on the panel bus; their levels' rows in levels.ts.
 *
 * @module
 */
import { playClip } from './clips';

/** The clips' level as played: their rows' targets (levels.ts) met at it. */
const MOVE_GAIN = 0.7;

/** Plays the table's `move` (its map rising or sinking) into `out` at `t` (now when not given). */
export function playTableMove(ctx: BaseAudioContext, out: AudioNode, move: 'rise' | 'sink', t?: number): void {
  playClip(ctx, out, `table-${move}`, { ...(t === undefined ? {} : { t }), gain: MOVE_GAIN });
}
