/**
 * The radio voices' generator (outside the game's build): reads the clip list (elevenlabs-voices-lines.md: a section
 * per voice, a table of file name and text) and voices.json (each voice key to the owner's own ElevenLabs voice ID),
 * asks ElevenLabs' text-to-speech for each clip and saves it as <file>.mp3 in the output folder, skipping any that
 * exists. The API key is read only from ELEVENLABS_API_KEY and is never printed, logged or stored.
 *
 * node tools/voices/generate.mjs --lines <lines.md> --voices <voices.json> --out <folder> [--trial] [--dry]
 *
 * @module
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The command line's options. */
function argsOf(argv) {
  const o = { trial: false, dry: false };
  for (let k = 0; k < argv.length; k++) {
    const a = argv[k];
    if (a === '--trial') o.trial = true; else if (a === '--dry') o.dry = true;
    else if (a.startsWith('--')) o[a.slice(2)] = argv[++k];
  }
  return o;
}

/** The clips of the list's markdown: `{ voice, file, text }` each. */
export function clipsOf(md) {
  const out = []; let voice = null;
  for (const line of md.split(/\r?\n/)) {
    const h = /^## (\w+)/.exec(line);
    if (h) { voice = h[1]; continue; }
    const r = /^\| `([^`]+)` \| (.+) \|$/.exec(line);
    if (r && voice) out.push({ voice, file: r[1], text: r[2].trim() });
  }
  return out;
}

/** Whether a clip is in the free-tier trial subset: HOG 11, VIPER 21 and the controller; kills one to three; the
 * controller's lost, anti-aircraft and the post's lines. */
export function isTrial({ voice, file }) {
  if (voice === 'hog11' || voice === 'viper21') return !/-kill([4-9]|10)-/.test(file);
  if (voice === 'ctl') return /-ctl-(lost-|aa-|attack-post-|fallen-post-)/.test(file);
  return false;
}

async function main() {
  const o = argsOf(process.argv.slice(2));
  if (!o.lines || !o.voices || !o.out) { console.error('usage: --lines <md> --voices <json> --out <folder> [--trial] [--dry]'); process.exit(2); }
  const ids = JSON.parse(readFileSync(o.voices, 'utf8'));
  const clips = clipsOf(readFileSync(o.lines, 'utf8')).filter(c => !o.trial || isTrial(c));
  const key = process.env.ELEVENLABS_API_KEY;
  if (!o.dry && !key) { console.error('Set ELEVENLABS_API_KEY in this terminal first.'); process.exit(2); }
  mkdirSync(o.out, { recursive: true });
  let made = 0, skipped = 0, chars = 0;
  for (const c of clips) {
    const path = join(o.out, `${c.file}.mp3`);
    if (existsSync(path)) { skipped++; continue; }
    if (o.dry) { chars += c.text.length; console.log(`${c.file}: ${c.text}`); continue; }
    const id = ids[c.voice];
    if (!id) { console.error(`no voice ID for "${c.voice}" in voices.json; skipping ${c.file}`); continue; }
    chars += c.text.length;
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(id)}?output_format=mp3_44100_128`, {
      method: 'POST',
      headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'audio/mpeg' },
      body: JSON.stringify({ text: c.text, model_id: 'eleven_multilingual_v2', voice_settings: { stability: 0.5, similarity_boost: 0.75, style: 0.2, speed: 1.05 } }),
    });
    if (!res.ok) { console.error(`${c.file}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`); if (res.status === 401 || res.status === 429) break; continue; }
    writeFileSync(path, Buffer.from(await res.arrayBuffer()));
    made++; console.log(`saved ${c.file}`);
  }
  console.log(`${made} made, ${skipped} already there, ${chars} characters${o.dry ? ' (dry run, nothing sent)' : ''}`);
}

if (import.meta.url.endsWith('/generate.mjs') && process.argv[1]?.endsWith('generate.mjs')) await main();
