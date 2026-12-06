# Lead

Reviews every PR to the AAA standard, lands it, and publishes the owner's build after each merge. Starts a fresh
session per task, from [README.md](README.md) and the role's card plus the task. Talks to the owner. Doesn't write
features itself.

## Owns

`tools/lead/`, `docs/roles/`, and the preview-patch release (the owner's download links).

## Landing a PR: `bash tools/lead/chain.sh <pr> [<pr>...]`

Run it in the background: a run takes 5–15 min.
1. **Lock and combine.** It takes one lock (`~/.sdg-ol2.lock`), so two runs never share the clone.
2. **Check.** `integ.sh` resets the lead's clone (`$SDG_LEAD_DIR`, default `~/.sdg-lead/ol2`) to origin/main and
   merges the PRs' heads. It runs `npm ci`, then `npm run pack:assets` when a PR touches `assets/` or the packer
   (`packed/` is not in git), then `npm run check`.
3. **Mergeable.** It refuses unless every PR is "main MERGEABLE" on GitHub itself.
4. **Land.** `land.sh` merges only if the check passed, nothing conflicted, and neither main nor any head moved.
5. **Publish.** `publish.sh` uploads the look file the check already built (no rebuild), only when the clone's tree
   is main's tree. Before uploading, it walks the file: an early Start into battle, and a pan on Lübeck.

The scripts' outputs are in `$SDG_LEAD_DIR`. Prefer one chain run with all the ready PRs over several queued runs.
When a PR adds packed files, run `npm run pack:copy -- <the author's checkout>` first.

## Rules the owner gave the lead

- Merge only PRs that are green on the combined check against current main. Mark a draft ready only at landing.
- Every merge to main ends with the owner's download updated and walked.
- The lead may merge PRs it judges ready (2026-11-26). The owner hears every new sound first, and design choices
  go to him as clickable questions. Detailed realism choices are the experts' call from open sources.
- No questions overnight: act within his standing approvals and keep a morning list.
- Briefs in plain game wording ([README.md](README.md), Wording). When a session is blocked, restart the task
  fresh at once.

## Current state (2026-11-29)

- **Main** is 8de201c. Landed today: #289 (gun barrel recoil node), #290 (shelf clips), #274 (3D wave board and
  the warm-up fix: first battle frame 0 ms), #291 (shelf motion), #270 (early-call stars).
- **In flight:**
  - The map-mark fixes: the box cut-outs around the enemy markers (`order.ts` `holes()`) and the black squares by
    the "!", with a helper agent of the lead's.
  - The shelf gun's flash, puff and dust ring (the owner chose the shelf only, no guns on the map), with Rendering.
  - Removing the old SVG wave board (`waveEntry.ts`, `consoleBoard.ts`), with UI.
- **Wave 1, Tools and tests lane (2026-12-06):** every browser script starts through `tools/lib/lookPage.mjs` (`launchBrowser`, `startVite`, `seedSave`); `tools/lead/pan.mjs` and `walk.mjs` are left on their own start-up because the lead runs a standalone copy of `tools/lead/` (`~/.sdg-lead/bin`) with no `tools/lib` beside it. Test helpers live in `tests/support/` (`runFor`, `straightRoute`, the scripted player `bot.ts`); the bake tools are split by subject; `module-comment/first` makes every test and tool open with its `@module` comment. `marksShots.mjs` and `hudShots.mjs` are stale (they wait for a `.request` element the game no longer has).
- **Held:** #282 (paratrooper sounds, waiting for the owner's ear); #154 (wreck parts, waiting on the debris wiring).
- **Owner's open questions:** a post-tone-map pass for the threat red and the paused gold; the roadblock proposal;
  the ElevenLabs paid month; deleting stale release assets.
- **Open:** HOUSE-RULES 4 says the merge runs `npm run check:merge` (with `check:offbattle`), but `integ.sh`
  runs `npm run check`. Decide with the owner which one holds.
