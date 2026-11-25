# The strike game: implementation plan (DRAFT for the owner, 2026-11-25)

A draft by the Point Alpha lead, to go with docs/STRIKE-GAME-CONCEPT.md, with the owner's answers to ten questions
of the same day worked in. **Nothing starts until he says go.** Estimates are given only where someone has scoped the
work; the rest say "not sized" on purpose.

## What the owner has decided (2026-11-25)

| # | Question | His answer |
|---|---|---|
| 1 | Period and place | 1985, Point Alpha |
| 2 | Gameplay or look first | "I thought we agreed we would be building a new rendering engine": the new engine is agreed and is built from the start |
| 3 | Where the game is built | A new repository, now |
| 4 | What the player sees of the enemy | Everything, always |
| 5 | Money | Kills, plus a fixed sum per wave survived |
| 6 | Aircraft that are hit | Hit points; at zero they die spectacularly; no healing (a special ability, perhaps); enemy weapons do variable damage |
| 7 | A mission's shape | Both: a set number of waves, and an endless mode |
| 8 | When to buy | Any time |
| 9 | Placed ground units | After the core is proved |
| 10 | Platform | The desktop app first |

## How the work is run (the lessons of the stopped prototype)

- **Playable first, always.** Each step ends with something the owner can play, and he plays it before the next step
  starts. No step is "done" on a report.
- **Few sessions.** One builder on the game and one on the engine; the lead looks at every build as a newcomer before
  the owner sees it. Other experts are called in for a named piece (assets, balance), not kept running.
- **No mechanic the owner did not ask for.** An idea from an expert is a question to him, never a merged feature.
- **Balance before realism;** sizes, speeds and effects are faked wherever that reads and plays better.
- **Balance is measured by play and by scripts that play as the game plays**, with their counting checked first.
- **Every brief says plainly that this is a video game** (two sessions were stopped by an automatic content filter on
  2026-11-25).

## Stage 0: the throwaway prototype (done, 2026-11-25)

Draft PR #1389 in the old repository, never to be merged: the battle in real time with pause; three assets ordered by
click and drag; the impact marks, the time to impact and the rings where the enemy will be; the asset list with
countdowns. The owner's verdict: "this gameplay, with the proper balance, features and graphics, will work." It stays
as the reference for how ordering a strike should feel; nothing more is built on it.

## Stage 1: the new repository, and the loop playable in it

A new, small repository (the owner creates it or says who does; its name is his). Two tracks from the first day, each
with its own builder, meeting in one build the owner can play.

**The game track (the Architect):**

1. **The skeleton:** a desktop app first (Electron), three.js with its WebGPU renderer, a fixed-step loop running in
   real time with pause and speed by design (no turns), a check that takes minutes, and a preview build the owner can
   open with one click. House rules written for this game only, short.
2. **The rules, written new and small:** vehicles that follow roads and spread out off them, strikes that fall and
   burst, the position to hold. From the old code only the clean pieces are lifted (line of sight, a bomb's fall and
   its pattern, seeded randomness: about 1,300 lines by the Architect's measure), plus the existing models.
3. **The strike loop as in the prototype:** the asset list, click and drag, the impact marks, the time to impact, the
   rings where the enemy will be. **Playable in the new repository:** this is the first build the owner plays.

**The engine track (the Rendering expert), beside it:**

1. **A first ground from Point Alpha's real data**, plain but true (heights, land classes, roads, building blocks),
   baked offline into a package the game ships, so the game track has a map from its first days and the picture and
   the rules read one ground.
2. **The look, grown on a patch:** the trial of docs/HI-FI-TERRAIN-ENGINE.md (a 2 × 2 km patch round Geisa to the
   owner's references: fields, trees, houses, shadows, haze, grading), with the 3D MODELS expert on three tree
   species and a house texture sheet.

Sizing: **not sized**; the Architect and the Rendering expert each scope their track against this plan before work
starts, in hours and days as they did for the prototype. What is known: the prototype's loop took about a working day
on the old code, where the map and the effects already existed; here the first playable build waits on the skeleton
and a first ground, so it will take longer than that. The look trial was estimated at about two weeks.

## Stage 2: the whole game loop

On the game track, one playable step at a time, in this order:

1. **Aircraft that are seen, shot at and destroyed:** each strike flown by an aircraft on a straight pass, low or
   high; **hit points** per aircraft, shown in the list; enemy anti-aircraft weapons with **different damage**; at
   zero the aircraft is destroyed "in spectacular fashion" (the spectacle itself comes with the effects, stage 4); no
   healing.
2. **Waves:** numbered, each stronger, down the map's roads, with the next one previewed; every enemy visible from
   the moment it enters; the position lost when the enemy holds it; the defenders weak enough that the player is
   needed.
3. **Money and the shop:** money per kill and a fixed sum per wave survived; the shop open at any time, what is
   bought taking a while to arrive; a destroyed aircraft bought again at its price.
4. **The balance table:** unit sizes on screen, speeds, hit points, damage, turnarounds, delays, patterns and prices
   in one table changed without code; a first tuning by play, then by scripts.
5. **A mission from start to end**, in both shapes: a set number of waves with a win, and the endless mode with a
   score; the screen passing the five-second test.

**Gate A (the owner plays a whole mission):** is it fun for an hour, not five minutes? If not, the design changes
here, where it is cheap.

## Stage 3: the look, from a patch to the whole area

**Gate B (the owner looks at the patch beside his references):** does it reach the bar at a frame rate that holds on
his machine and on a middling one? If not, the look or the area's size changes here.

Then the baker and the engine grow from the patch to the whole play area (the Rendering expert proposes about
16 × 12 km played inside a dressed 30 × 20 km), and the game moves from its plain first ground onto it.

Not sized until gate B.

## Stage 4: content and what was left for later

- Aircraft, vehicles, trees, buildings and landmarks by the 3D MODELS expert to the new look; effects (the
  spectacular end of an aircraft among them) and sound.
- **Placed ground units**, once the core is proved (his answer 9), designed so that they buy time and never win
  alone.
- More enemy kinds, more assets, the special ability that might repair an aircraft (his open idea), more areas.
- The game's name and its words.

Not sized.

## The risks, and where each is caught

| Risk | Caught at |
|---|---|
| Starting clean costs the head start: the first playable build in the new repository takes longer than the prototype did | Stage 1's scope, before work starts; the prototype stays playable meanwhile |
| The loop is fun for five minutes and not for an hour | Gate A |
| Money runs away: ahead gets further ahead, behind cannot recover | Stage 2, step 3 and 4, by play and by scripts |
| The defenders win alone, or the player cannot win at all | Stage 2, step 2, measured |
| Forests at a steady frame rate; fields that look real close up | Gate B |
| The newer WebGPU renderer proves immature | Stage 1's skeleton, on the desktop app first; a decision before the look trial is far along |
| The volume of assets on one expert | The look trial gives the first real measure of its pace |
| The lead's estimates (they slipped all week) | Every stage ends on something played, not on a date |

## What happens to what exists

- The old repository is left as it is: the Point Alpha / JTAC mode on main, its open drafts (#1386, #1387, #1284)
  and the prototype's draft (#1389) are untouched and unmerged until the owner says otherwise.
- The air-combat game is not part of this plan.
- These two drafts and docs/HI-FI-TERRAIN-ENGINE.md move to the new repository as its first documents once it
  exists.

## Needed from the owner to start

1. His go-ahead on this plan.
2. The new repository: its name, and whether he creates it or allows it to be created for him.
3. New sessions for the builders if he wants them fresh (they cannot be started for him while he works over Remote
   Control); otherwise the Architect and the Rendering expert carry on in their own.
