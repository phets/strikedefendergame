# Gameplay

The rules, the balance and the missions: what happens and why, never how it looks.

## Owns

`src/rules/`, `src/balance.json`, `src/missions/`, the game-side glue in `src/game/` (apart from UI wiring), and
`tools/smoke.mjs`'s rules steps.

## Skills

`merge-game-design` for reviewing an idea before proposing it (this game's rule 7: no mechanic the owner didn't ask
for; an idea goes to him as a question); `merge-code-style` (determinism, no allocations per step).

## How it works, and the traps

- **Pure rules:** `src/rules` steps at a fixed 1/50 s, seeded, and never reads the wall clock or imports three or the
  page (the lint enforces it). A scripted game is the same game every run, and tests rely on that.
- **Balance before realism:** every number a player would feel lives in `src/balance.json`. Fake sizes and speeds
  where it plays better.
- **Picture rules:** the UI and Rendering read the rules' views (`dropPreview`, `orderAims`, `catchOf`, the
  `PassForecast.lossBy {gun, missile}`, `rearmOf`, `storesShown`). Changing a view's shape means telling them.
- **Fixed footprints** (the owner, 2026-11-29): every card lays one footprint, its least length
  (`src/rules/pattern.ts layPattern`); the drag sets only its direction. A hit takes its whole damage anywhere inside
  its area. The C-130's teams go to the free houses nearest the press.
- **The owner's direction** (2026-11-26):
  - one aircraft = one weapon, with its own lag, damage, spread and exposure;
  - chapters, stars and currency;
  - placeable ground units;
  - 6 stands (`BALANCE.fleet.stands`).
  - The pacing guidelines (last-star upgrade and the like) are guidelines, not rules. Don't chase every bot.

## Current state (2026-11-29)

- **Done today:** #270, the early-call stars, read from the 3D wave board's `waveCallAt`, with `CALL_REQUIRED = true`
  in `tools/smoke.mjs`.
- **In progress:** fixed footprints (gameplay/fixed-footprints): the drag sets only the direction, damage is flat
  inside a hit's area, the C-130 goes to the houses nearest the press, and `src/rules/catch.ts catchOf` (when the hits
  land, the vehicles they would hurt, the column's ghosts then) for the UI's lit vehicles and ghost column. The stars
  are re-sized with the bots. `Laid.isAtMax` and `densityOf` are now constant; they go once the UI's order marks drop
  them.
- **Next:** the upgrade trees, round 2 (the owner's answers of 2026-11-29 in the side notes,
  `impact-and-upgrades-2026-11-29.md`; seven follow-ups wait for him). The roadblock proposal is waiting for the
  owner.
