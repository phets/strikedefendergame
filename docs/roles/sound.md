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

## Current state (2026-11-29)

- **Done today:** #290, `shelf-seat.ogg` (an 85 ms click, a round seating) and `shelf-ready.ogg` (a 0.55 s brass strike,
  the unit ready). The owner approved both.
- **Held:** #282 (the paratrooper sounds), waiting for the owner's ear.
