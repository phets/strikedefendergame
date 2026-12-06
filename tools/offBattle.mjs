/**
 * The sand table's frames off the battle, gated (a video game; the one-page plan, the lead's ruling of 2026-11-27):
 * smoke:owner's whole round trip (the table, the world built behind it, the dive, the battle, three trips "again" and
 * back) run RUNS times on the look's one file, built once, and the best run judged, as Rendering's battle gate judges
 * its own (on this shared machine a single run can come out several times worse than the next: ab-197, 2026-11-27).
 * It fails if the best run has a gap between two frames over MAX_GAP_MS or a p99 over MAX_P99_MS, or if any run fails
 * smoke:owner's own gates (no navigation, no loading screen, flat memory). The 16.6 ms target and the gaps over 25 ms
 * are reported beside, so a regression shows before it fails.
 *
 * Part of `npm run check:merge` (the lead's at merge), not of the pre-push check: three runs are about 11 minutes.
 * Gated once the view's warm-up (Rendering) and the table's reopening (UI) are fixed: until then IS_GATED is false and
 * it only reports (their best run's longest gap was 150-183 ms on 2026-11-27).
 *
 * @module
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

/** The runs, and the best run's limits: its longest gap between two frames, ms, and its p99, ms. */
const RUNS = 3, MAX_GAP_MS = 100, MAX_P99_MS = 20;
/** Whether the limits fail the check, or are only reported (see the file's comment). */
const IS_GATED = false;

if (!existsSync('packed')) {
  console.log('check:offbattle SKIPPED: no packed/ here (npm run pack:assets), so the look file cannot be built');
  process.exit(0);
}
execFileSync('node', ['tools/lookGame.mjs'], { stdio: ['ignore', 'ignore', 'inherit'] });
const runs = [], failures = [];
for (let k = 0; k < RUNS; k++) {
  const figures = join(tmpdir(), `offbattle-${process.pid}-${k}.json`);
  try {
    execFileSync('node', ['tools/smokeOwner.mjs'], { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, SMOKE_OWNER_PREBUILT: '1', SMOKE_OWNER_FIGURES: figures } });
  } catch { /* its figures say why */ }
  const r = existsSync(figures) ? JSON.parse(readFileSync(figures, 'utf8')) : { ok: false, errors: ['smoke:owner wrote no figures'], offBattle: null };
  rmSync(figures, { force: true });
  if (!r.ok) failures.push(`run ${k + 1}: ${r.errors.join('; ')}`);
  if (r.offBattle) runs.push(r.offBattle);
  console.log(`check:offbattle run ${k + 1}: ${r.offBattle ? `longest gap ${r.offBattle.latest} ms, p99 ${r.offBattle.p99} ms (target 16.6), ${r.offBattle.over25} gaps over 25 ms, ${r.offBattle.frames} frames` : 'no figures'}${r.ok ? '' : ' (smoke:owner FAILED)'}`);
}
/** The best run: the shortest longest gap, then the lowest p99. */
const best = [...runs].sort((a, b) => a.latest - b.latest || a.p99 - b.p99)[0];
const over = best ? [best.latest > MAX_GAP_MS && `a gap of ${best.latest} ms (at most ${MAX_GAP_MS})`, best.p99 > MAX_P99_MS && `a p99 of ${best.p99} ms (at most ${MAX_P99_MS})`].filter(Boolean) : ['no run gave figures'];
const said = best ? `best of ${runs.length}: longest gap ${best.latest} ms, p99 ${best.p99} ms (target 16.6), ${best.over25} gaps over 25 ms` : 'no figures';
if (failures.length || (IS_GATED && over.length)) {
  console.error(`check:offbattle FAILED (${said}):\n  ${[...failures, ...(IS_GATED ? over : [])].join('\n  ')}`);
  process.exit(1);
}
console.log(`check:offbattle ok: ${said}${over.length ? `; REPORTED, not gated: ${over.join(', ')}` : ''}`);
