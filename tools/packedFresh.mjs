/**
 * The packed models checked against this checkout's sources (a video game's asset check): tools/bake/pack.ts records
 * each packed model's sources' sha256 in packed/sizes.json; a shot tool calls assertPackedFresh before drawing, so a
 * packed/ left over from an older adoption, or copied in from another checkout (npm run pack:copy), stops the run
 * instead of photographing the old model (the F-4G's round 1, 2026-12-01).
 *
 * @module
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

/** Throws, naming each stale file, unless every packed model in `outs` (e.g. 'packed/aircraft/f4g.glb') was packed
 * from sources byte for byte equal to this checkout's. */
export function assertPackedFresh(outs) {
  const SIZES = 'packed/sizes.json';
  const rows = existsSync(SIZES) ? JSON.parse(readFileSync(SIZES, 'utf8')) : [];
  const stale = [];
  for (const out of outs) {
    const row = rows.find(r => r.out === out);
    if (!row?.sha256) { stale.push(`${out}: no record of its sources' hashes`); continue; }
    for (const [src, sha] of Object.entries(row.sha256)) {
      const now = existsSync(src) ? createHash('sha256').update(readFileSync(src)).digest('hex') : 'missing';
      if (now !== sha) stale.push(`${out}: ${src} changed since it was packed`);
    }
  }
  if (stale.length) throw new Error(`packed/ is stale; run npm run pack:assets in this checkout first:\n  ${stale.join('\n  ')}`);
}
