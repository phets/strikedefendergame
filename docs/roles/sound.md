# Sound

Every sound in the game: effects, engines, radio voices, music.

## Owns

`src/audio/` (clips in `src/audio/clips/`, voices in `src/audio/voices/`), `tools/voices/`, and `tools/audioRender.mjs`.

## Skills and tools

- **ComfyUI** (ACE-Step) for generated music or textures of sound, run through the heavy queue.
- **ElevenLabs** for radio voices: the key is in `~/.elevenlabs-key` (never print or commit it). Free plan, premade
  voices only.
- **Recorded clips** from free-licence sources (CC0 or CC-BY), credited in `NOTICES.md`. Downloads of sound
  libraries need the owner's yes.

## The owner's rules for sound

- **Recorded samples, never synth.** He rejected the synthesized sounds ("the A-10 sounds like an electric RC car").
- **Explosions** are epic. The marks' sounds were liked but should be subtler.
- **Radio:** military radio says "wilco" or simply acts. Use "copy" sparingly.
- **The owner hears every new sound before it merges.** Put a listening set in the shared notes, and the lead sends it
  to him.
- **Tests that play sound** mute first, then close the tab after: the browser pane plays aloud on his PC.

## How the code is laid out (Wave 1 refactor, 2026-12-06)

- **A new one-shot sound** is two edits: a new kind in `SoundCue` (`src/audio/soundCues.ts`, which finds what began
  this frame), and its row in `SOUNDS` (`src/audio/cueSounds.ts`). TypeScript refuses a kind without a row. `HudCue`
  (`src/game/hudCues.ts`) is the HUD's motion cue, a different thing.
- **Names:**
  - Every function that sounds is a verb, `play…` (`sfx.playCoin`, `playBlast`, `playLatch`).
  - A node maker is `make…` (`makeFilter`, `makeNoise`, `makePlacedBus`).
  - Times on the audio clock end in `S` (`atS`, `passAtS`). `playClip`'s option is still `t`.
- **Proving a refactor changed no sound:**
  - `tests/soundCues.test.ts` compares every cue's calls with `tests/soundCuesExpected.ts`, recorded from the old code.
  - That test stubs the effects themselves (sfx.ts, blast.ts). To check those, trace every Web Audio call through a
    recording fake context with `Math.random` seeded, before and after the change, and diff the two. C16 did this in a
    throwaway test: all 33 traces were identical.
- **The heard log:** `window.__audio.heard` is `heardLog` in `src/audio/heard.ts`.

## Current state (2026-12-06)

- **Wave 1, lane 6 done:** #459 (C15, the sound table, `SoundCue` and `HudCue`) and C16 (`play…` verbs, `…S` times).
  No sound changed in either.
- **Left from the code review:**
  - Move `createAudio`'s window listeners into an `audioInput.ts`.
  - Give `HudCue` the same discriminant (`kind`); it touches `src/ui/feedback.ts`.
  - The R key latches a tile click even when the shelf has no room to open. Fixing it changes a sound, so the owner
    hears it first.
- **The balance table:** `src/audio/blast.ts` reads it through `loadBalance` (src/rules/spec.ts), on its own copy, not
  the page's kept overrides.
- **Done 2026-11-29:** #290, `shelf-seat.ogg` (an 85 ms click, a round seating) and `shelf-ready.ogg` (a 0.55 s brass strike,
  the unit ready). The owner approved both.
- **Held:** #282 (the paratrooper sounds), waiting for the owner's ear.
- **The Geisa chapter's radio (2026-12-11):** a front's columns are said as `columnJoins` (by entry, no wave number,
  no time), with `frontHeld` (a hold's attack spent), `actBegins` and `frontEdge` (half the line on its far edge, not
  in a hold), from `src/game/radio/controller.ts` `frontEvents`. Their lines are `FRONT` and `JOIN` in
  `tools/voices/lines.mjs`. The 47 clips (`--only geisa`, `--only line`) are owed: the free plan's 10,000 credits were
  spent when they were written. Run `node tools/voices/generate.mjs --only geisa` and `--only line` once the credits
  reset.
