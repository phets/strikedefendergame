# Radio voices: generating them with ElevenLabs

This runs outside the game's build, on your own account. Free-tier output is a private trial only.

1. In ElevenLabs, make one voice per callsign with Voice Design, using the descriptions in `elevenlabs-voices.md`, and copy each voice's ID.
2. Copy `voices.example.json` to a `voices.json` outside the repo and fill in your IDs.
3. In your own terminal, set the key. It is read only from this variable and is never printed or saved:
   ```powershell
   $env:ELEVENLABS_API_KEY = "<your key>"
   ```
4. Check what it would send with `--dry`, which sends nothing and counts the characters. Then run it for real:
   ```powershell
   node tools/voices/generate.mjs --lines <notes>\elevenlabs-voices-lines.md --voices <path>\voices.json --out <folder> --trial --dry
   node tools/voices/generate.mjs --lines <notes>\elevenlabs-voices-lines.md --voices <path>\voices.json --out <folder> --trial
   ```
   Leave out `--trial` for the full list of 473 clips. A clip already in the folder is skipped, so a run cut short by the credits can simply be run again.

Every clip is saved dry as `<file>.mp3`. The game adds the radio sound.
