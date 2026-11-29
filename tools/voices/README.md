# Radio voices: the paid ElevenLabs month

The radio's lines are recorded once with ElevenLabs, using the nine approved premade voices:

| Speaker | Voice |
|---|---|
| hog | Roger |
| viper | Liam |
| pig | Eric |
| buff | Brian |
| weasel | Chris |
| cobra | Callum |
| light | Will |
| heavy | Adam |
| controller | Matilda |
| hog12 (Hog one-two) | Bill, proposed: **for the owner to hear before generating** |
| viper22 (Viper two-two) | Charlie, proposed: **for the owner to hear before generating** |
| herk71 (Herk seven-one, the paratroopers' C-130) | George, proposed: **for the owner to hear before generating** |
| chalk1 (Chalk one, the team on the ground) | Daniel, proposed: **for the owner to hear before generating** |

The voices, their IDs and settings are in `voices.json`. To swap a proposed voice, change its ID there.

All clips use eleven_multilingual_v2. The game loads every clip listed in `src/audio/voices/manifest.json`. An unrecorded clip is simply silent, and `tests/voiceCoverage.test.ts` fails when a radio event has no clip in the manifest.

## The month: one command, one PR

1. Take a paid plan (see *Cost* below), then put the API key in your own terminal:
   ```powershell
   $env:ELEVENLABS_API_KEY = "<your key>"
   ```
   Alternatively, save the key in a file outside every repository: `~/.elevenlabs-key` by default, or name another with `--key-file`. The generator reads the key only from there, and never prints or stores it.
2. Check what it will send. `--dry` sends nothing, lists every clip still missing, and counts its characters:
   ```powershell
   node tools/voices/generate.mjs --dry
   ```
3. Generate:
   ```powershell
   node tools/voices/generate.mjs
   ```
   It writes each clip into `src/audio/voices/` and skips clips that are already there. If a quota or rate error stops the run, run it again.
   - For a retake, delete that one `.mp3` and run the command again.
   - `--only <speaker or callsign>`, for example `--only hog12`, limits the run.
4. Commit the `.mp3` files with `Binary-change:` lines and open one PR. Delete the trial branch `trial/elevenlabs` once that PR has merged.

## The lines

`tools/voices/LINES.md` is the sheet: every file and its text, by callsign. The manifest and the sheet are both built with:
```powershell
node tools/voices/lines.mjs
```
The builder uses two sources:
- the Writer's lines in radio-lines.md, kept in `lines.mjs`;
- the missions' spoken names, `spoken` and `spokenAt` in `src/missions`.

Rerun it after changing a line or a mission's spoken name. The waves' arrival times are in `waves.json`. If a wave's route or speed changes, regenerate that file with the Writer's waveTimes.ts.

The trial clips used these exact files, so the paid run only replaces them.

## Cost (checked 2026-11-27, elevenlabs.io/pricing)

The full set is 688 files and 19,740 characters (Hog one-two and Viper two-two, the shipped upgrades, included). On Multilingual v2, one character costs one credit.

| Plan | Price a month | Credits a month | Commercial licence |
|---|---|---|---|
| Starter | $6 (first month $1) | 30,000 | yes |
| Creator | $22 (first month $11, Black Friday until 1 December) | 121,000 | yes |
| Pro | $99 | 600,000 | yes |

- **Starter** covers one full pass, plus about 10,000 characters of retakes: roughly half the set again.
- **Creator** covers the full set about six times. That's room to retake whole voices, or to rerecord after line changes.

Cancelling keeps the plan until the month ends. Credits that are left over are then lost.
