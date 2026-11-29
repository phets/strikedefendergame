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
- **Picture rules:** the UI and Rendering read the rules' views (`dropPreview`, `orderAims`, the
  `PassForecast.lossBy {gun, missile}`, `rearmOf`, `storesShown`). Changing a view's shape means telling them.
- **The owner's direction** (2026-11-26):
  - one aircraft = one weapon, with its own lag, damage, spread and exposure;
  - chapters, stars and currency;
  - placeable ground units;
  - 6 stands (`BALANCE.fleet.stands`).
  - The pacing guidelines (last-star upgrade and the like) are guidelines, not rules. Don't chase every bot.

## Current state (2026-11-29)

- **Done today:** #270, the early-call stars, read from the 3D wave board's `waveCallAt`, with `CALL_REQUIRED = true`
  in `tools/smoke.mjs`.
- **Next:** none assigned. The roadblock proposal is waiting for the owner.
