# House rules

Short on purpose. This is a video game: a tower defence in 1985 at Point Alpha where the player calls strikes
(docs/STRIKE-GAME-CONCEPT.md, docs/STRIKE-GAME-PLAN.md).

0. **A browser game, WebGPU required** (the owner's choice of 2026-11-25). It runs in Chrome or Edge on Windows first. Where WebGPU is missing, a plain page says so; there is no fallback renderer. The desktop app is on the shelf for later.
0b. **AAA, and the world speaks (the owner's standard, 2026-11-25).** Every interaction teaches through the world and
   the cursor: marks on the ground, cursor states, fills, tethers, brightness, and later sound. Never through
   instruction sentences or error notes. Numbers are fine; sentences are not; no input ends in the game refusing and
   explaining.
1. **The rules decide; the picture only draws.** `src/rules` steps at a fixed 1/50 s (`src/rules/clock.ts`). Real time
   with pause and speed is only how many steps a frame takes. There are no turns. The rules are seeded and never read
   the wall clock, so a scripted game is the same game every run. The lint enforces it: `src/rules` and `src/area`
   import neither three nor the page.
2. **One ground.** The rules and the picture read the same area package (`areas/<id>/`) through `src/area`. Its
   format changes only by agreement between the game track and the engine track, in a PR both look at.
3. **Balance before realism.** Every number a player would feel lives in one table (`src/balance.json`), each weapon's pattern shape among them (stick, cluster, point, salvo, strafe, barrage: `src/rules/pattern.ts`). Sizes and speeds are faked freely
   wherever that reads and plays better.
4. **The check:** the light check, `npm run check:light` (lint, types and build, the rules' tests, a headless smoke),
   runs in the pre-push hook (`npm run hooks` installs it). The full check, `npm run check` (the light check plus the
   frame-timed `smoke:owner` and its unlock check), runs once per PR, at landing (the owner, 2026-11-18: light on pushes,
   full only at merge); `SDG_PUSH_CHECK=full` runs it in the hook instead. Never skip hooks, never force-push.
   At merge the lead runs `npm run check:merge`: the check, then `check:offbattle` (tools/offBattle.mjs: the sand
   table's frames off the battle, best of three smoke:owner round trips, about 11 minutes), which pushes never wait for.
5. **The preview:** `npm run preview` builds the game as one HTML file, `dist/strikedefendergame.html`, with the area
   inside it. It publishes the file as the pre-release `preview-<branch>`, with the link in the pull request. The
   owner downloads it and opens it in Chrome or Edge. The check opens that same file from disk.
6. **"Done" for a step:** the check passes, a preview is published, the lead has played it as a newcomer, and the
   owner has played it. A report alone is never done.
7. **No mechanic the owner didn't ask for.** An idea goes to him as a question.
8. **Small pull requests to main**, with their tests; drafts for anything the owner should look at. A commit that
   adds, changes or deletes a binary (model, texture, sound, area data) names it in its message (`Binary-change:
   <path>`).
9. **Who owns which folders:**
   - The game track: `src/rules`, `src/game`, `src/ui`, `tools` (but not `tools/bake`), `package.json`.
   - The engine track: `src/render` and `tools/bake`.
   - Shared: `src/area` and `areas/`.
   - Until the engine's renderer lands, the game track keeps a stand-in in `src/render/standin` only.
   - Each track works in its own clone or worktree.
10. **The screen:** nothing scrolls, no Alt key, and the map stays a tilted 3D view.
11. **Code lifted from phets/merge** is copied, never imported. Its first line names the source path, the commit and
    what was cut.
