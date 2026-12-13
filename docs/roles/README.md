# Role cards

Every piece of work on this game runs in a **fresh Claude session for one task**: the lead starts it with this README,
the role's card and the task. The session ends with its pull request. Nothing depends on a long-lived "expert"
session (the owner's decision of 2026-11-29, after a long UI session was blocked for good by the safety filter and
its knowledge went with it). What a role knows lives here, in the repo, and every PR keeps it current.

The cards: [lead](lead.md) · [ui](ui.md) · [rendering](rendering.md) · [models](models.md) ·
[gameplay](gameplay.md) · [sound](sound.md).

## How a task session works

1. **Read first:** this README, your card, `docs/HOUSE-RULES.md`, and whatever the card names for the task.
   Sessions start in the MERGE project (`C:\Users\fabio\Documents\merge`), so they load MERGE's `CLAUDE.md` and
   MERGE's memory. **MERGE's rules are for MERGE.** For this game, `docs/HOUSE-RULES.md` and these cards win.
   Where MERGE's memory names a strike-game rule ("Strike ..."), it applies here too.
2. **Work in your own worktree** of `C:\Users\fabio\Documents\strikedefendergame`
   (`git -C <that> worktree add <path> -b <branch> origin/main`, then `npm ci` and `npm run hooks`).
   Never work in that checkout itself.
3. **Hand over before you finish:** update your card's "Current state" in the same PR, covering what you
   learned, what's left and the traps you hit. The next session for your role starts from it.
4. **Report to the lead** with SendMessage: the PR link, green or not, and the shots. The lead lands it and publishes the
   owner's build.
5. **Clean up:** stop every dev server and browser you started, and delete your worktree's `node_modules` once
   the PR is up. C: is nearly full.

## How things are done here (don't reverse-engineer these)

- **Branches:** `<role>/<topic>`, for example `ui/shelf-motion`, `look/cobra-pass` (Rendering), `models/gun-barrel`,
  `gameplay/early-overlap-stars`, `audio/<topic>`. Off `origin/main`, one topic per branch.
- **Shots:**
  - **Taken with the repo's headless tools:** `tools/*Shots.mjs`. Each takes an output prefix, for example
    `node tools/shelfMotionShots.mjs <prefix>`. If none fits, add a new one there.
  - **Run through the heavy queue,** at 1366×768, the owner's laptop size, unless the task needs another size.
  - **Committed into the PR** under `docs/shots/<topic>/` (`.webp`, or `.png` for small ones).
  - **In the PR body,** each linked with its commit's sha:
    `![what](https://github.com/phets/strikedefendergame/raw/<sha>/docs/shots/<topic>/<file>)`. The repo is
    private, so relative links and `raw.githubusercontent` links don't show.
  - **A copy in the lead's shared notes folder,** which the lead's brief names, under a `<topic>/` folder.
  - **Show what the owner asked about,** and before/after when you fix something.
- **PR body:**
  1. One line on what the owner asked for (quote his note and give its date).
  2. A short list of what changed, in player terms first, then the code reason.
  3. The tests added.
  4. The check's result, with smoke:owner's worst early frame.
  5. The shots.
  6. "Not done here" for anything left open.
  7. End with the 🤖 line.
- **Tests:** vitest in `tests/<subject>.test.ts`. Put logic you can test in pure functions (for example
  `src/ui/shelf/shelfMotion.ts`), and test those. A test-only hook on `window` (`window.__strike`, `window.__shelf`) is
  read-only.
- **The check:** the pre-push hook runs the light check, `npm run check:light` (lint, types and build, tests, `smoke`);
  the full `npm run check` (adding the frame-timed `smoke:owner`) runs once per PR at landing, so a push never waits for
  it (`SDG_PUSH_CHECK=full` runs it in the hook instead). **Run the check first, then push:** a passing check stamps its
  tree (`tools/checkStamp.mjs`; a full stamp counts for the light check too), and the hook doesn't run it again for a
  commit with that exact tree. A check inside the hook holds GitHub's connection for six minutes and the push then
  fails ("curl 52"). In a fresh
  worktree it needs `packed/` first (not in git): copy it from the lead's clone (`~/.sdg-lead/ol2/packed`) or run
  `npm run pack:assets`. Without it the smoke times out.
- **Reporting to the lead:** SendMessage with the PR link, its head sha, "green and 0 behind main", the shot paths,
  and anything the owner must decide. Long measurements go in the shared notes, not in the message.
- **Changelog or roadmap files:** none in this repo (those are MERGE's). Your card's "Current state" is the record.

## Wording (so a session isn't blocked)

This is a **video game**: a 1985 tower defence on a painted sand table. The safety filter judges the words it sees,
not our intent, and a game about aircraft and columns can read like the real thing when the word "game" is missing.
Three sessions were blocked this way (2026-11-26 and twice on 2026-11-29).

- **Say "video game" in every prompt.** Every brief, every message to another session, every subagent prompt and
  every PR description opens with it, for example "In the strike video game (phets/strikedefendergame), ...".
  Repeat it in long messages, because a reader may see only part of one.
- **Name things by their game role:** "the player's unit", "the HOG card", "an enemy column", "a call", "hit points",
  "the shelf's gun model". Avoid real weapon names, munition types, ranges and effects, and verbs like "kill",
  "destroy", "target" or "strike", unless the task can't be stated without them. Then put them in game terms
  ("the card's damage value in balance.json").
- **Effects are pictures:** "a flash, a grey puff, a dust ring", never how a real weapon behaves.
- **No real-world operational questions.** Research for the game uses public figures at the depth flight games
  publish, and says so.
- **A block is permanent for that conversation:** every later turn resends the flagged text. Tell the lead. The lead
  starts the task again in a fresh session from this card and your branch. Keep sessions short (one task), so a
  block costs one task, not a role's knowledge.

## Skills (load the ones your task needs; they're in MERGE's `.claude/skills/`)

| Skill | When |
|---|---|
| `threejs-fundamentals`, `-materials`, `-shaders`, `-animation`, `-geometry`, `-lighting`, `-textures`, `-loaders`, `-postprocessing`, `-performance`, `-interaction`, `-asset-pipeline` | Any three.js work. They target r186, the version here. **This game renders with WebGPU** (HOUSE-RULES 0), so their WebGPU and TSL sections apply. MERGE's note that they don't is MERGE's only. |
| `merge-art-direction` | Generating images, textures or props (SINNON: its section 4; Gemini), and checking art before the owner sees it. This game's look is the painted sand table, not MERGE's cockpit kit. |
| `merge-game-design` | Thinking through a mechanic before proposing it. This game's rule 7 still holds: no mechanic the owner didn't ask for. An idea goes to him as a question. |
| `merge-code-style` | Its principles apply: zero allocations per frame, units in names, `@module` and `/** */` doc comments, verbs act and nouns look up. This repo's own lint (`npm run lint`) is the check; it also refuses an `export` in `src/` that no other file imports (tools/unusedExports.mjs: un-export it, or delete it if nothing uses it). |
| `anthropic-skills:built-in-browser` | Before the first use of the app's browser pane. |
| `comfy:*` (`comfy:gen`, `comfy:comfyui-core`, ...) | ComfyUI work. |

## Tools and MCP connections

- **The app's browser pane** (`mcp__Claude_Browser__*`) for looking at pages and the Gemini site. Headless
  Playwright (the repo's `tools/*Shots.mjs`) for shots. **Never a visible browser window on the owner's desktop.**
  Don't use computer use or Claude in Chrome for this game.
- **ComfyUI** (`mcp__plugin_comfy_comfyui__*`, local at 127.0.0.1:8188): images, textures, sound with ACE-Step.
  **Agents may start it themselves** when it's down. Start it in the background, with no visible window. Never download a
  model without the owner's yes.
- **SINNON**, the owner's local asset generator: `http://127.0.0.1:47110/api/v1`, header `X-Agent: <your role>`.
  Kinds `model3d`, `texture` (recipe custom) and `pixel`, documented at `/api/v1/docs` and in `merge-art-direction`
  section 4. It's always yours to use, with no approval needed. **A 402 means the budget is spent:** stop and tell the lead.
- **Gemini image generation** (in the browser pane): pilot portraits only. If it's signed out, the owner signs in.
  Never switch to another generator.
- **The heavy queue** (MERGE's `tools/heavyLock.mjs`): screenshots, Playwright and ComfyUI share one machine-wide queue:
  `npm run heavy -- --label <name> -- <command>` from the MERGE checkout. A job without `--check` or `--long` is
  cut off at 10 min.
- **GPU:** headless Chrome runs on the RTX 5080 (never SwiftShader by default), with at most 4 browser sessions at once.
- **toktx** for `npm run pack:assets`: `KTX_BIN=C:\Users\fabio\tools\KTX-Software\bin`, with System32 on `PATH`.
  `packed/` is not in git. A PR that adds packed files tells the lead, who runs `npm run pack:copy`.
- **ElevenLabs** (Sound only): the key is in `~/.elevenlabs-key`. Never print it, log it or commit it. Free plan,
  premade voices only.
- **GitHub:** the `gh` CLI, logged in as the repo's owner account. The repo is private: link shots as
  `https://github.com/phets/strikedefendergame/raw/<sha>/<path>`.

## Memory

Claude Code's memory for these sessions is MERGE's project memory (`MEMORY.md` and its files), shared by every
session started in the MERGE project. A fresh session gets it automatically. Save a lasting **owner
preference** there: the owner's own words, a date, and "Strike" in the title. Save **knowledge about this game's code**
(how it works, traps, what's in flight) here in your card, where it's versioned and reviewed.

## The owner's standing rules (beyond HOUSE-RULES)

- **AAA everywhere.** Every frame on his RTX 5080 under 16.6 ms, playable at about 20 fps on his laptop's
  integrated graphics, and the battle's first frame under 100 ms (the smoke:owner gate). Never quote a stress test's
  frame times as play.
- **All symbology in the three.js world:** terrain-shader marks and clamped geometry, no DOM or SVG overlay. Nothing in front
  of the stopwatch except near-miss debris.
- **No instruction text, and nothing scrolls.** Controls are square, same-size, cockpit-style push-buttons. No Alt key.
- **Looks:** the painted sand table, with grading that matches it. Wood for stands. No modelled humans. Before building a new
  look, mock 4–5 rival styles on the same content and open every preview yourself before giving a link.
- **Sound:** recorded samples, never synth. The owner hears a sound before it merges.
- **PRs:**
  - Draft (`gh pr create --draft`), small, on main, and never stacked.
  - Tests and shots in each.
  - Never force-push, never `--no-verify`.
  - Never push to a merged PR: check `gh pr view --json state` first.
  - Don't push while the lead is landing your PR.
  - Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`, and PR bodies with
    "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- **Downloads** need the owner's yes, except aircraft reference images (kept outside the repo, credited).
- **Privacy:** never put the owner's name, email or other details in a request to an outside service.
