/**
 * The bridge to take, ringed on the projector's sheet (in the strike video game; the owner, 2026-12-13, of ULSTER:
 * "conquer the northern bridge over the ulster", "Yes, take the bridge"): a front mission that names a crossing to take
 * (`front.take`, src/rules/frontTake.ts) has it ringed in our blue felt tip, the objective circled on the briefing's
 * acetate. The ring is dashed while the bridge is not ours and drawn whole once our line stands on the far bank
 * (`isTaken`). It draws the rules' state; it decides nothing (docs/HOUSE-RULES.md 1).
 *
 * @module
 */
import type { MarkLayer } from '../render/marks/markLayer';
import { GEL_OURS_INK } from '../render/marks/projector';
import { isTaken, takeOf } from '../rules/frontTake';
import type { Battle } from '../rules/state';
import { thrown } from './thrownKit';

/** The ring: how far it stands round the bridge's ends, m; how many dashes round it, and the share of each that is
 * ink; its ink's strength (our blue, laid deeper than the rear edge's: a ring that thin read grey on the fields). */
const RING = { off: 40, dashes: 18, inked: 0.6, alpha: 1.6 } as const;

/** Our blue ink, the one pen (made once). */
const INK = { ...thrown(GEL_OURS_INK, RING.alpha), pen: true };

/** Battle `s`'s bridge to take ringed on `layer` (the module's note): nothing in a battle whose front names none. */
export function mountBridgeInk(layer: MarkLayer, s: Battle): void {
  const f = s.cfg.front, t = f && takeOf(f);
  if (!t || !s.front) return;
  const r = Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y) / 2 + RING.off;
  if (isTaken(s)) { layer.ground.arc(t.mid, r, 0, 1, INK); return; }
  for (let k = 0; k < RING.dashes; k++) layer.ground.arc(t.mid, r, k / RING.dashes, (k + RING.inked) / RING.dashes, INK);
}
