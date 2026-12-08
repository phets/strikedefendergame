# The strike game: concept and features (DRAFT for the owner, 2026-11-25)

A draft by the Point Alpha lead from the owner's words of 2026-11-25 and the throwaway prototype he played that day
(draft PR #1389, never merged), with his answers to ten questions of the same day worked in (marked **[his answer]**
where the words are his choice). It stays a draft until he says go. The game has no name yet.

## In one sentence

**A tower defence with no towers:** you hold a position against waves of enemy ground forces, you never control a
unit, and your only tool is calling strikes from aircraft and artillery, by saying where the bombs fall and in which
direction. The skill is choosing what to hit first and leading a moving target.

## The pillars

1. **A point and a direction.** Every order is: pick an asset, click the ground, drag the direction its weapons fall
   along. No altitude, no flight path, no pilot to manage. (The model for the controls is an aerial-firefighting
   game's water drop; nothing else is taken from it.) **Each asset lays one fixed footprint** (the owner, 2026-12-01):
   its length, width or radius is the asset's own, a fact of it like its lag and its damage, and only an upgrade
   changes it. The player never stretches it; they only place its start and turn it.
2. **The lead is the skill.** A strike lands some time after it is ordered, and the enemy moves meanwhile. The screen
   shows the time to impact and where the target will be by then; reading the road ahead of a column is the player's
   job.
3. **Priority under pressure.** There are never enough assets ready at once. Each has a turnaround before it can
   strike again, and some enemies shoot back at aircraft. What to hit first, and with what, is the decision of every
   minute.
4. **Kills pay.** Knocking out enemies earns money to buy more flights, weapons and artillery, and to place ground
   units that fight by themselves. Stronger waves keep coming.
5. **Real time with pause.** The battle runs; the player may pause at any moment to look and to order, and set the
   speed.
6. **Balance before realism.** Sizes, speeds, ranges and effects are whatever makes the game read well and play
   well. Real hardware and a real place give the game its flavour, never its rules. No hidden simulation detail: a
   setting is either the player's, with its effect shown as he changes it, or it does not exist.
7. **Readable in five seconds.** A newcomer looking at the screen can tell where the enemy is and where it is going,
   what he is defending, what he has ready, and what happens when he clicks.
8. **A small place, drawn well.** One area per mission, looked at for the whole mission, so it is dressed to a high
   standard (docs/HI-FI-TERRAIN-ENGINE.md).

## How it plays

- **Second to second:** an enemy column is on a road. Pick an asset from the list, click ahead of the column, drag
  along the road. The impact marks, the time to impact and the rings where the enemy will be by then show while
  dragging. Release; the asset counts down, the strike lands, the asset goes to rearm.
- **Minute to minute:** a wave comes down one or more routes. Some of its vehicles can shoot aircraft down: leave
  them and lose aircraft, or spend a strike on them first, or use artillery, which they cannot touch. Assets come
  back one by one; the wave gets closer.
- **Over a mission:** each wave survived leaves more money and a harder wave behind it. The player grows from one
  flight to a mix of flights, guns and placed units, and must keep the growth ahead of the enemy's.

**Two ways to play [his answer]:** missions with a set number of waves, won when the last wave is beaten; and an
endless mode on each map, played for how long the position holds. **Lost**, in both, when the enemy takes the
position.

## The player's assets

Each asset is described to the player by the same few facts, shown in one list: what it carries, the length and width
of the line it lays, how long from order to impact, how long to rearm, and its state (READY, a countdown, REARMING).

| Kind | What it is good for | Its price |
|---|---|---|
| **Low attack aircraft** (bombs, cluster bombs, guided missiles, cannon) | precise, quick to strike, quick to return; a guided missile takes one chosen vehicle | flies into the enemy's anti-aircraft fire |
| **High-altitude aircraft** (bombers, fighters dropping from height) | a long, heavy line; out of reach of guns | slow to arrive, slow to return, less precise; long-range missiles can still reach it |
| **Artillery** (ground or ship based, off the map) | cannot be shot at; always available | a delay, scatter, a small punch per round |
| **Placed ground units** (bought, then on their own; added after the core is proved **[his answer]**) | hold a place and buy time while assets rearm | cannot be directed; lost for good when destroyed |

**Aircraft have hit points [his answer, in his words]:** "Aircraft have hit points. Once they reach zero they die in
spectacular fashion. They cannot heal (unless special ability?). Enemy weapons have variable damage." So a damaged
aircraft keeps flying and keeps its damage for the mission; each enemy weapon takes a different amount; the list
shows each aircraft's hit points. Whether anything can repair one is an open idea of his, not a feature yet.

## The enemy

- Comes in **waves**, down the map's roads, from one or more directions, and spreads out when it leaves a road.
- A few **kinds that ask for different answers**: troop carriers (many, soft), tanks (few, hard), anti-aircraft guns
  (dangerous to low aircraft), anti-aircraft missile launchers (dangerous to high aircraft), and more as the game
  grows.
- **The UAZ 4x4 [his answer, 2026-12-01]:** a scout, the fastest and most fragile vehicle in the roster. It has no
  smoke and is first down the road ahead of a column. It is cheap to stop and costly to ignore. Its numbers come
  with its own row in the balance table and the bot tables.
- **Reacts** in simple, readable ways: a column under fire leaves the road, a halted group is easier to hit than a
  moving one.
- **The player sees every enemy, always [his answer]:** each vehicle is visible from the moment it enters the map.
  The challenge is priority and lead, never finding the enemy.

## Buildings: everything drawn can be destroyed

**The owner's rule of 2026-12-01:** "We WILL have to implement destruction of buildings." Also **no cheating scenery:**
nothing on the map may look destructible and not be. He approved the design that follows (Gameplay's game-design
review, in the PR that wrote it here), and with it his answers of the same day: landmarks are destructible too;
roads stay open under rubble, except that a bridge can drop; some missions get a strict star for sparing the town;
the forest only scorches; and props react to weapons without rules.

**Which buildings, and by what**
- **Every building drawn in a mission's hi-fi patch** can be destroyed, not only the houses the paratroopers and the
  enemy's squads use.
- **Landmarks are destructible too,** each with its own collapse: a church, the Brocken's station. Nothing outside the
  patch changes; no battle reaches it.
- **Damage:** a building takes damage from the same burst as a vehicle. Every building whose footprint lies inside a
  hit's radius takes the hit's damage times the weapon's **structure factor**, its own column in the balance table:
  - big bombs level blocks;
  - artillery wears a house down;
  - the cannon and the TOW only chip it;
  - the anti-radar missile never hits a building.
- **The enemy's guns,** firing at our paratroopers in a house, wear that house down too.
- **Hit points come from size:** the building's floor area (footprint × storeys), baked from the area's outlines,
  with a cap.
- **No dice:** every number is in the balance table and set with the bot tables.

**What destruction does**
- **The stages:** intact, then **damaged**, **burning** and **destroyed** as its hit points fall. Only "destroyed"
  changes the rules; the others are the picture.
- **An enemy nest dies with its house,** and pays as a kill. Levelling the house is a second way to clear a nest
  besides picking it.
- **A destroyed house is nobody's place:**
  - a BMP-2's squad can't take it, so demolishing houses ahead of a carrier denies its nests;
  - our paratroopers can't land in it.
- **Our paratroopers die if their house falls,** whether to our own strikes (friendly fire, as for all our units) or to
  the enemy's guns.
- **What doesn't change:**
  - **positions:** a position's hold depends on the enemy in it, not on its houses;
  - **cover:** it stays the forest's;
  - **roads:** they stay open under rubble, so the columns' routes never change (bridges are the one exception,
    below);
  - **money:** no pay for a building, only for what was in it.
- **The bots know the rule,** and the town missions' tables are re-run with it.

**Bridges can drop [his answer]**
- A bridge on a column's road is destructible like a building, with its own hit points: a lot, so dropping one takes
  heavy strikes. The first is Lübeck's Herrenbrücke.
- **Once it drops, nothing crosses it.** Each destructible bridge names, in its mission's file, a **fixed second
  route** to the next crossing. Every column whose road ran over the bridge takes that route from where it stands, so
  it arrives later.
- The detour is fixed and known in advance, so the battle stays deterministic and the player can read where the
  column will go.
- **The decision:** spend the heavy strikes on the bridge to buy time, or on the column itself.
- **BRIDGE's Herrenbrücke (Lübeck) [his answer, 2026-12-02: "Invented near crossing"]:**
  - The real next crossing is 15 km round through the city, off the map, so the game gives it a near one: **pontoons
    on the old Herrenfähre's line.** The Herrenbrücke replaced the Herrenfähre ferry, and the pontoons lie about 300 m
    downstream, from a road's end on the Herrenwyk bank to a quay road on the north-east bank, round the warehouse at
    that road's end.
  - **The detour:** a column whose bridge has dropped drives to the near ramp, crosses the pontoons one vehicle at a
    time at a fifth of its road speed, and drives on from the far ramp. It is about the same length as the bridge road
    but held up on the water, so the columns bunch at the ramp in view.
  - **The numbers:** 1,500 hit points, about 100 s of everything that can hit it. The bots show that dropping it never
    costs a win but costs the stars, because the strikes go to the bridge instead of the anti-aircraft and the column.
    It is a tactic for a player who then strikes the queue at the ramp, not a way to win by waiting.
  - **For the picture (Rendering):** a pontoon bridge of grey military pontoons with a ramp on each bank, along the
    mission's `link` line, there from the start, so the player sees where the detour goes before the bridge falls.

**A dam can break [his answer, 2026-12-02: "we will keep the DAM mission!"; confirmed 2026-12-08]**
- DAM's Ecker dam is destructible like a building, but only **heavy hits** wear it: a hit of at least 300 to a
  building (a Mk 82 or Mk 84, a heavy shell). The cannon, the missiles and the light guns never do. One BUFF or PIG
  pass on the crest breaches its 4000 hit points.
- **The breach floods the valley below**, as Rendering's dam-break solver baked it (the same every time, so the
  player can learn it). The water arrives at the dam's foot within seconds and stands there 8–27 m deep:
  - a vehicle under 1.2 m or more of water is **swept away**, paid as our kill (floating vehicles only by the wave
    front); in shallower water it waits until it drains;
  - our paratroopers in a house under more than a storey (3 m) of water are **lost**, and the houses it reaches take
    its depth's damage (the dam keeper's houses are flattened);
  - a bridge it covers deep falls.
- **The crest is gone:** the waves that would have crossed it come by the **Torfhaus road** from the south, a
  kilometre longer.
- **The decision:** when to breach, or whether to. A column on the crest goes with the dam, but so do the roofs below
  it, and the heavy bombs are not on the column's lead. The bot tables (a `breacher` bot) show it is a tool, neither a
  trap nor the one way to win. DAM's stars are unchanged (the owner: "Neither").

**Sparing the town: a star [his answer]**
- Some missions put a **spare-the-town** condition among their stars, and it is strict: destroy **zero empty houses**
  to keep it; **one** empty house destroyed loses it.
- An empty house is one with neither an enemy nest nor our paratroopers in it. Levelling a nest's house never costs
  the star.
- In a mission without that star, flattening houses is free.

**The forest and the props: the picture only [his answers]**
- **The forest scorches:** blackened ground and charred trees where strikes land. Cover is unchanged; a burnt wood
  still hides what is under it.
- **Props** (farm, village, military and border, forest and roadside kit) are added at their real density. They react
  to weapons cheaply (blown over, burnt or gone) and have **no rules effect**.

**What it looks like**
- **The stages drawn:**
  - **damaged:** scorched walls, a holed roof;
  - **burning:** fire and smoke at the roof line;
  - **destroyed:** stumps of wall and a rubble pile, after a short collapse in a burst of dust, with its sound.
- **A landmark** has its own damaged and ruined models.
- **Built to the frame budget** (the 5080's 16.6 ms a frame; the laptop is set aside for now, the owner's call):
  - a stage change costs the picture one entry in a table, not new geometry;
  - the rubble is one instanced draw;
  - fire is capped at a dozen buildings at once, with older ones smouldering.

## Money

- **Earned by knocking out enemies, plus a fixed sum for every wave survived [his answer]**; the wave's sum is what
  lets a player who has fallen behind recover.
- **Spent at any time [his answer]** on flights, weapons, artillery and (later) placed units: the shop is always
  open, also at a pause; what is bought takes a while to arrive.
- A lost aircraft must be bought again at its price, and a damaged one stays damaged: that is what makes a low pass
  over a gun a gamble.
- To be designed against the usual failure of such economies: the player who is ahead gets further ahead, and the one
  who slips cannot recover.

## What is on screen

- The 3D map with the position to hold, the enemy, and the player's own units.
- **The asset list** with each asset's facts and state.
- **While ordering:** the impact marks of this asset on this line, the time to impact, and where each enemy group
  will be by then.
- The wave now and the next one coming, the money, and the state of the position.

Nothing scrolls; no Alt key; the map stays a tilted 3D view (the owner's standing rules).

## The look and the setting

- Hi-fi, to the bar and the plan in docs/HI-FI-TERRAIN-ENGINE.md: real heights, roads and building outlines dressed
  by rules, assets made by the 3D MODELS expert, no aerial photographs as the ground.
- **The period and the place [his answer]: 1985, Point Alpha**, the inner German border round Geisa, whose ground
  data, 1985 vehicles and border kit already exist.
- **Built for the desktop app first [his answer]**; the browser is a bonus where it works.

## What the game is not

- Not a flight game: no cockpit, no flying, no altitude or flight-path control, no pilots to manage.
- Not a game of commanding ground units: placed units and the troops fight by themselves.
- Not a simulation of weapon settings: no fuzing, no release profiles.
- Not turn-based: no planning phase, no commit, no replay to sit through.

## What the stopped prototype taught, kept as rules

- If the defenders can win without the player, nothing he does matters. The position must need him.
- The time from order to impact decides hit or miss; show it, and show where the target will be.
- A goal told at the start stays true to the end.
- A number on screen is one the game can stand behind.
- Every screen is looked at by a newcomer before the owner sees it.
