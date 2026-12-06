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
- **Picture rules:** the UI and Rendering read the rules' views (`dropPreview`, `catchOf`, `treeViewOf`,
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
  (`guided.only: any`), at a share of its damage off air defence (`guided.share`, half on path A's first node); at most
  2 of each unit type (`fleet.perType`, counted like the stands).
- **The trees' data** (the owner's card-by-card answers of 2026-11-30, the side notes `upgrade-paths-table.md`): every
  card's standard and both paths, priced with the bots (`tools/treeProbe.ts`). Left out until their rules exist: the
  COBRA's hovering (A2, R4) and the HERK's teams (both paths, R5). **In review:** the HEAVY's path B, the barrage
  (a pattern `barrage`: 12 shells over a pillbox 100 m long from the press, the drag turning it, 30 m wide; a node may
  replace a whole part of a row) and then 16 shells.
- **The owner's direction** (2026-11-26):
  - one aircraft = one weapon, with its own lag, damage, spread and exposure;
  - chapters, stars and currency;
  - placeable ground units;
  - 6 stands (`BALANCE.fleet.stands`).
  - The pacing guidelines (last-star upgrade and the like) are guidelines, not rules. Don't chase every bot.

## Current state (2026-12-06)

- **Done:** #301, fixed footprints; #304, the upgrade trees' rules; #311, the nodes' rules (R1 one press a vehicle, R2
  the guns' share, R3 any vehicle, the refit restart, at most 2 of each type).
- **Done (#316):** the chapter shop sells unit types only (the owner, 2026-11-30: "Upgrades ONLY UPGRADE VEHICLES"): the
  stand, upgrade and second-card offers are gone; the table has 9 stands, one a type, to buy and upgrade it; the battle
  keeps 6 stands, a second unit bought in battle (at most 2 a type). Third stars name a tree node (`thirdStarNeeds`,
  `withNode`); the thrift stars need none (the owner: "Keep thrift, no upgrade"), their `x` at the careful bots' spend.
  The offer machinery is deleted (#319): an `Offer` is a type and a price. **In review:** one roster of the nine
  types for the whole game (outer.json `roster`: the start types, then those for sale), so every chapter's table
  has all nine stands (the owner, 2026-11-30: "available on all tables"); chapters carry no `start` or `offers`.
- **Done (2026-12-06, the code review's Wave 1, Rules lane):**
  - #454 (C4) moved the table's types into `src/rules/spec.ts`, and the battle's state, `newBattle` and
    `cloneBattle` into `src/rules/state.ts`.
  - #457 (C6) split the rest of `battle.ts` by subject: `vehicles.ts`, `refusal.ts`, `shop.ts`, `order.ts`, `step.ts`
    and `forecast.ts`. Imports run one way: spec -> state -> vehicles -> refusal -> shop -> order -> step -> forecast.
    `battle.ts` is a barrel of the same public names until Wave 2's C5/C7 codemods point the importers at the files
    and delete it.
  - **New rules go in their subject's file, never back in `battle.ts`.** `dropHouses` lives in `refusal.ts`, because
    `refusalOf` needs it and `order.ts` imports `refusal.ts`.
  - C19 (this PR) checks the data as it is read:
    - `loadBalance` (`spec.ts`) and `loadMission`/`loadChapter`/`loadOuter`/`loadTrees` (`src/rules/dataFiles.ts`), on
      the helpers in `src/rules/check.ts`.
    - `src/game/pageBalance.ts` and `src/missions/index.ts` read through them, with no `as unknown as` cast left.
    - A typo fails at load, with every problem listed by file and field.
    - Names that point into another file (a wave's vehicle type, a fleet's asset, a chapter's missions, a third star's
      node) are checked by `tests/dataFiles.test.ts`.
  - **A new field in a data file** gets its type and its check in the same file (`spec.ts` for the balance table,
    `dataFiles.ts` for the outer loop), and a test case if it names another file's rows.
  - Left for its owner: `src/audio/blast.ts` still casts `balance.json` (the Sound lane's file). It can call
    `loadBalance`.
- **Next:** R5 the teams' figures (S), then R4 the COBRA hovering (L). `Laid.isAtMax`
  and `densityOf` are constant now; they go once the UI's order marks drop them. The roadblock proposal waits for the owner.
