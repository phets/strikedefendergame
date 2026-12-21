/**
 * The radio voices' generator (a video game's audio, outside the build): reads src/audio/voices/manifest.json (built by
 * lines.mjs), asks ElevenLabs' text-to-speech for each file in its approved premade voice and saves it as
 * src/audio/voices/<file>, skipping any already there, so a run cut short can simply be run again. The first variant
 * of every line goes first, then the rest by tier.
 *
 * The API key is read from the environment variable ELEVENLABS_API_KEY, else from a file outside every repository
 * (`--key-file`, by default ~/.elevenlabs-key). It is never printed, logged or written anywhere.
 *
 * node tools/voices/generate.mjs --dry            lists what it would make and counts the characters; sends nothing
 * node tools/voices/generate.mjs [--only hog] [--max 50] [--out <folder>] [--key-file <path>]
 *
 * @module
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** The voices (voices.json): by speaker, and by callsign where a second copy has its own (hog12, viper22): ElevenLabs
 * voice ID, name, stability (lower is livelier) and speed. */
export const VOICES = JSON.parse(readFileSync(new URL('./voices.json', import.meta.url), 'utf8'));

/** Clip `c`'s voice: its callsign's own (the file's vo-<callsign>-), else its speaker's. */
export const voiceOf = c => VOICES[/^vo-([a-z0-9]+)-/.exec(c.file)?.[1]] ?? VOICES[c.speaker];

/** The command line's options. */
function argsOf(argv) {
  const o = { dry: false, only: null, max: Infinity, out: join(ROOT, 'src/audio/voices'), keyFile: join(homedir(), '.elevenlabs-key') };
  for (let k = 0; k < argv.length; k++) {
    const a = argv[k];
    if (a === '--dry') o.dry = true;
    else if (a === '--only') o.only = argv[++k];
    else if (a === '--max') o.max = Number(argv[++k]);
    else if (a === '--out') o.out = resolve(argv[++k]);
    else if (a === '--key-file') o.keyFile = resolve(argv[++k]);
  }
  return o;
}

/** The files to make, each once (same text shares a file), first variants first, then by tier. */
export function todoOf(clips) {
  const variant = c => (c.event.startsWith('wave') ? 1 : Number(/-(\d+)$/.exec(c.id)?.[1] ?? 1));
  return clips.filter((c, i, a) => a.findIndex(d => d.file === c.file) === i).sort((a, b) => variant(a) - variant(b) || a.tier - b.tier);
}

/** The request's voice settings for clip `c` (urgent lines livelier and a little quicker). */
export function settingsOf(c) {
  const v = voiceOf(c);
  return { stability: c.urgent ? Math.max(0.25, v.stability - 0.2) : v.stability, similarity_boost: 0.75, style: c.urgent ? 0.35 : 0.1, speed: c.urgent ? Math.min(1.2, v.speed + 0.08) : v.speed };
}

/** The key: the environment's, else the key file's (refused inside this repository). Never printed. */
function keyOf(o) {
  if (process.env.ELEVENLABS_API_KEY) return process.env.ELEVENLABS_API_KEY.trim();
  if (resolve(o.keyFile).toLowerCase().startsWith(resolve(ROOT).toLowerCase() + sep)) { console.error('The key file must be outside the repository.'); process.exit(2); }
  if (existsSync(o.keyFile)) return readFileSync(o.keyFile, 'utf8').trim();
  console.error('No key: set ELEVENLABS_API_KEY in this terminal, or put it in a file outside every repository (--key-file).');
  process.exit(2);
}

async function main() {
  const o = argsOf(process.argv.slice(2));
  const clips = JSON.parse(readFileSync(join(ROOT, 'src/audio/voices/manifest.json'), 'utf8')).clips;
  const todo = todoOf(clips).filter(c => !o.only || c.speaker === o.only || c.file.includes(`-${o.only}-`));
  // (A placeholder, the owner's own recording, is made again over his: lines.mjs.)
  const left = todo.filter(c => c.placeholder || !existsSync(join(o.out, c.file)));
  const chars = left.reduce((s, c) => s + (c.say ?? c.text).length, 0);
  if (o.dry) {
    for (const c of left) console.log(`${c.file}  [${voiceOf(c).name}]  ${c.say ?? c.text}`);
    console.log(`${left.length} to make (${todo.length - left.length} already there), ${chars} characters; dry run, nothing sent`);
    return;
  }
  const key = keyOf(o);
  mkdirSync(o.out, { recursive: true });
  let made = 0, spent = 0;
  for (const c of left) {
    if (made >= o.max) break;
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceOf(c).id}?output_format=mp3_44100_128`, {
      method: 'POST', headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'audio/mpeg' },
      body: JSON.stringify({ text: c.say ?? c.text, model_id: 'eleven_multilingual_v2', voice_settings: settingsOf(c) }),
    });
    // A quota, auth or rate error stops the run; what is made stays, and the next run carries on.
    if (!res.ok) { console.error(`STOP: HTTP ${res.status} at ${c.file}: ${(await res.text()).slice(0, 200)}`); break; }
    writeFileSync(join(o.out, c.file), Buffer.from(await res.arrayBuffer()));
    made++; spent += Number(res.headers.get('character-cost') ?? (c.say ?? c.text).length);
    if (made % 25 === 0) console.log(`${made} made, ${spent} characters`);
  }
  console.log(`${made} made, ${left.length - made} left, ${spent} characters spent`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
