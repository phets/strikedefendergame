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
- **Picture rules:** the UI and Rendering read the rules' views (`dropPreview`, `orderAims`, `catchOf`, `treeViewOf`,
  the `PassForecast.lossBy {gun, missile}`, `rearmOf`, `storesShown`). Changing a view's shape means telling them.
- **Fixed footprints** (the owner, 2026-11-29): every card lays one footprint, its least length
  (`src/rules/pattern.ts layPattern`); the drag sets only its direction. A hit takes its whole damage anywhere inside
  its area. The C-130's teams go to the free houses nearest the press.
- **Upgrade trees** (`src/rules/trees.ts`, data `src/missions/trees.json`): per unit type a standard upgrade, then two
  paths of two nodes each (`PATH_NODES`; three upgrades in all); a path's first node chooses it for the type; a refit gives the old path up and restarts the other at its first
  node, at that node's price. `withTrees` lays the nodes owned over the table before the chapter's upgrades
  (`src/game/outerLoop.ts`). A node sets numbers on its row, or a word where the row has one (`weapon.guided.only`).
- **The nodes' rules** (the owner, 2026-11-30): a guided card may pick several vehicles a call, one press each
  (`weapon.picks`; the page asks `picksOf`, then passes the further presses as `orderStrike`'s `more`); an aircraft may
  take a share of the guns' damage (`pass.gunShare`, the PIG); the WEASEL's missile may take any vehicle
  (`guided.only: any`); at most 2 of each unit type (`fleet.perType`, counted like the stands).
- **The owner's direction** (2026-11-26):
  - one aircraft = one weapon, with its own lag, damage, spread and exposure;
  - chapters, stars and currency;
  - placeable ground units;
  - 6 stands (`BALANCE.fleet.stands`).
  - The pacing guidelines (last-star upgrade and the like) are guidelines, not rules. Don't chase every bot.

## Current state (2026-11-30)

- **Done:** #301, fixed footprints (`catchOf` for the UI's lit vehicles and ghost column; the stars re-sized with the
  bots); #304, the upgrade trees' rules (only the HOG's first nodes as data).
- **Waiting for the owner:** the upgrade nodes' design round (the side notes, `upgrade-nodes-round.md`: the new rules
  R1-R6, nodes 2 and 3 of every card, two clashes in his answers). The roadblock proposal.
- **In review:** the nodes' rules PR (R1 one press a vehicle, R2 the guns' share, R3 any vehicle, the refit restart, at
  most 2 of each type). R4 (the COBRA hovering) and R5 (nodes on the teams' rows) wait. The HEAVY's standard is still
  the owner's to choose (the side notes, `heavy-clash.md`).
- **Next:** every card's nodes 2 and 3 once the owner answers the lead's ledger, then every card's tree priced with the
  bots, then the chapters' upgrade offers moved onto the trees (not before the UI's tree screen exists:
  the trees can't be bought without it). `Laid.isAtMax` and `densityOf` are constant now; they go once the UI's order
  marks drop them.
