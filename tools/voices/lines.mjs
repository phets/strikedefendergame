/**
 * The radio's lines sheet (a video game's audio, outside the build): every recorded radio clip, built from the Writer's
 * radio-lines.md (its lines kept here as data) and the missions' spoken names (src/missions, `spoken` and `spokenAt`),
 * written to src/audio/voices/manifest.json (what the game loads) and tools/voices/LINES.md (the sheet to read: each
 * clip's file and text, the characters to generate). The paratroopers' C-130 (`para`, "Herk seven-one", herk71) and the team it drops
 * ("Chalk one", chalk1: the team's kills and "in the house") have their own voices. The second A-10 (`hog12`, "Hog one-two") and the second Viper (`viper22`) have their own lines. Same
 * text in the same callsign's voice is one file. The waves' times come from waves.json (each wave's leader's drive to
 * its position at the mission's start, from the Writer's waveTimes.ts).
 *
 * node tools/voices/lines.mjs
 *
 * @module
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const MISSIONS = join(ROOT, 'src/missions');
const WAVES = JSON.parse(readFileSync(new URL('./waves.json', import.meta.url), 'utf8'));
const NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const cap = s => s[0].toUpperCase() + s.slice(1);
/** The approved premade voices (ElevenLabs' names), by speaker. */
const VOICES = { hog: 'Roger', viper: 'Liam', pig: 'Eric', buff: 'Brian', weasel: 'Chris', cobra: 'Callum', light: 'Will', heavy: 'Adam', controller: 'Matilda', para: 'George' };
const CALL = { hog: 'Hog one-one', viper: 'Viper two-one', pig: 'Pig four-one', buff: 'Buff three-one', weasel: 'Weasel five-one', cobra: 'Cobra six-one', para: 'Herk seven-one' };
const FLIGHTS = Object.keys(CALL);
const MISSION = Object.fromEntries(readdirSync(MISSIONS, { withFileTypes: true }).filter(d => d.isDirectory())
  .flatMap(d => readdirSync(join(MISSIONS, d.name)).filter(f => /^m\d+\.json$/.test(f)).map(f => JSON.parse(readFileSync(join(MISSIONS, d.name, f), 'utf8'))))
  .map(m => [m.id, m]));
const PLACES = [...new Set(Object.values(MISSION).flatMap(m => Object.values(m.spokenAt ?? {})))];

const clips = [];
/** Adds clip `id` for `speaker`, priority tier `tier` (1 first), urgent ones livelier. */
const add = (tier, speaker, event, id, text, urgent = false) => clips.push({ tier, speaker, event, id, text, urgent });
const each = (tier, speaker, event, lines, urgent) => lines.forEach((t, i) => add(tier, speaker, event, `${event}-${i + 1}`, t, urgent));

// The flights' and batteries' lines (radio-lines.md §2).
const L = {
  checkIn: { hog: ['Hog one-one, wilco, on my way.', 'One-one, on my way.', 'Hog one-one, inbound.'], viper: ['Viper two-one, wilco, inbound.', 'Two-one, on the way.', 'Viper two-one, inbound.'], pig: ['Pig four-one, inbound low.', 'Four-one, wilco.', 'Pig four-one, on the way.'], buff: ['Buff three-one, coming round.', 'Three-one, wilco.', 'Buff three-one, on our way.'], weasel: ['Weasel five-one, hunting.', 'Five-one, wilco.', 'Weasel five-one, on the way.'], cobra: ['Cobra six-one, moving.', 'Six-one, wilco.', 'Cobra six-one, on the way.'], light: ['Light, fire mission.', 'Light, fire mission, out.', 'Light, wilco.'], heavy: ['Heavy, fire mission.', 'Heavy, fire mission, out.', 'Heavy, wilco.'], para: ['Herk seven-one, wilco, jumpers aboard.', 'Seven-one, on the way.', 'Herk seven-one, inbound.'] },
  rollingIn: { hog: ['One-one, in.', 'Hog one-one, rolling in.', 'One-one, in hot.'], viper: ['Two-one, in.', 'Viper two-one, in hot.', 'Two-one, rolling in.'], pig: ['Four-one, in.', 'Pig four-one, running in.', 'Four-one, on the run.'], buff: ['Three-one, on the run.', 'Buff three-one, in.', 'Three-one, steady.'], weasel: ['Five-one, in.', 'Weasel five-one, in.', 'Five-one, got him.'], cobra: ['Six-one, up.', 'Cobra six-one, popping up.', 'Six-one, in.'], para: ['Seven-one, doors open.', 'Herk seven-one, on the run-in.', 'Seven-one, stand by.'] },
  weaponsAway: { hog: ['Guns, guns.', 'Guns.', 'One-one, guns.'], viper: ['Rifle.', 'Rifle, rifle.', 'Two-one, rifle.'], pig: ['Bombs off.', 'Pickle.', 'Four-one, bombs off.'], buff: ['Bombs away.', 'Release.', 'Three-one, bombs away.'], weasel: ['Magnum.', 'Magnum, magnum.', 'Five-one, magnum.'], cobra: ['Missile away.', 'TOW away.', 'Six-one, missile away.'], light: ['Shot.', 'Shot, over.', 'On the way.'], heavy: ['Shot.', 'On the way.', 'Shot, over.'], para: ['Stick away.', 'Green light, stick away.', 'Seven-one, stick away.'] },
  takingFire: { hog: ['One-one, taking fire!', 'One-one, hit, still flying.', 'Hog one-one, I\'m hit!'], viper: ['Two-one, taking fire!', 'Two-one, I\'m hit!', 'Viper two-one, hit, hit!'], pig: ['Four-one, taking fire!', 'Four-one, we\'re hit!', 'Pig four-one, hit, still going.'], buff: ['Three-one, missile, we\'re hit!', 'Three-one, taking hits.', 'Buff three-one, we\'re hit, still flying.'], weasel: ['Five-one, taking fire!', 'Five-one, I\'m hit!', 'Weasel five-one, hit!'], cobra: ['Six-one, taking fire!', 'Six-one, hit, still up.', 'Cobra six-one, I\'m hit!'], para: ['Seven-one, taking fire!', "Seven-one, we're hit!", 'Herk seven-one, hit, still flying.'] },
  returning: { hog: ['One-one, off and heading home.', 'Hog one-one, Winchester, going home.', 'One-one, off.'], viper: ['Two-one, off, heading home.', 'Viper two-one, Winchester.', 'Two-one, off.'], pig: ['Four-one, off, heading home.', 'Pig four-one, off target.', 'Four-one, going home.'], buff: ['Three-one, off target, heading home.', 'Buff three-one, turning for home.', 'Three-one, off.'], weasel: ['Five-one, off, heading home.', 'Weasel five-one, Winchester.', 'Five-one, off.'], cobra: ['Six-one, Winchester, going back.', 'Cobra six-one, moving back.', 'Six-one, off.'], para: ['Seven-one, jumpers gone, heading home.', 'Herk seven-one, empty, going home.', 'Seven-one, off.'] },
  ready: { hog: ['Hog one-one, rearmed and ready.', 'One-one, back up, ready.', 'Hog one-one, ready.'], viper: ['Viper two-one, rearmed, ready.', 'Two-one, ready.', 'Viper two-one, up and ready.'], pig: ['Pig four-one, rearmed, ready.', 'Four-one, ready.', 'Pig four-one, loaded up, ready.'], buff: ['Buff three-one, loaded and ready.', 'Three-one, ready when you are.', 'Buff three-one, ready.'], weasel: ['Weasel five-one, rearmed, ready.', 'Five-one, ready to hunt.', 'Weasel five-one, ready.'], cobra: ['Cobra six-one, rearmed, ready.', 'Six-one, ready.', 'Cobra six-one, back up.'], light: ['Light, guns up.', 'Light, ready to fire.', 'Light, up.'], heavy: ['Heavy, guns up.', 'Heavy, ready.', 'Heavy, guns up, ready.'], para: ['Herk seven-one, next stick aboard, ready.', 'Seven-one, ready.', 'Herk seven-one, loaded and ready.'] },
};
// Kills: {n} one clip a number; [singular, plural] templates.
const KILLS = {
  hog: [['Good hit, one down.', 'Good hits, {n} down.'], ['One-one, one down.', 'One-one, {n} down.'], ['That\'s one.', 'That\'s {n}.']],
  viper: [['Good hit, one down!', 'Good hits, {n} down!'], ['Two-one, one down.', 'Two-one, {n} down.'], ['Splash one.', 'Splash {n}.']],
  pig: [['Good bombs, one down.', 'Good bombs, {n} down.'], ['Four-one, one down.', 'Four-one, {n} down.'], ['One down.', '{N} down.']],
  buff: [['Good bombs, one down.', 'Good bombs, {n} down.'], ['Three-one, one down, by the look of it.', 'Three-one, {n} down, by the look of it.'], ['One down.', '{N} down.']],
  weasel: [['Good kill.', 'Good kills, {n}.'], ['Five-one, launcher down.', 'Five-one, {n} launchers down.'], ['That one\'s quiet.', '{N} quiet.']],
  cobra: [['Good hit, one down.', 'Good hit, {n} down.'], ['Six-one, one down.', 'Six-one, {n} down.'], ['Got one.', 'Got {n}.']],
  light: [['Light, good effect, one down.', 'Light, good effect, {n} down.'], ['Light, one down.', 'Light, {n} down.'], ['One down.', '{N} down.']],
  // The paratroopers' kills are the team's on the ground (Chalk one's voice, below).
  para: [['Chalk one, one down.', 'Chalk one, {n} down.'], ['Got one.', 'Got {n}.']],
  heavy: [['Heavy, good effect, one down.', 'Heavy, good effect, {n} down.'], ['Heavy, one down.', 'Heavy, {n} down.'], ['One down.', '{N} down.']],
};
const fill = (t, n) => t.replace('{n}', NUM[n]).replace('{N}', cap(NUM[n]));

for (const [ev, by] of Object.entries(L)) for (const [sp, lines] of Object.entries(by)) each(ev === 'returning' ? 3 : 1, sp, ev, lines, ev === 'takingFire');
for (const [sp, vs] of Object.entries(KILLS)) {
  vs.forEach(([one, many], i) => {
    for (let n = 1; n <= 10; n++) add(n <= 4 ? 1 : 3, sp, 'kills', `kills-${n}-${i + 1}`, n === 1 ? one : fill(many, n));
  });
  add(3, sp, 'kills', 'kills-lots-1', sp === 'weasel' ? 'Good kills, lots of them.' : 'Good hits, lots of them down.');
  add(3, sp, 'kills', 'kills-lots-2', 'Lots of them down.');
  if (sp !== 'weasel') add(3, sp, 'kills', 'kills-more-1', 'More down.');
}

// The controller (radio-lines.md §3).
const C = 'controller';
const AT = PLACES;
const slug = s => s.replace(/^the /, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase();
for (const f of FLIGHTS) {
  const c = CALL[f];
  [`${c} is down.`, `We've lost ${c}.`, `${c} went down.`].forEach((t, i) => add(1, C, 'lost', `lost-${f}-${i + 1}`, t, true));
  [`${c}'s badly hit.`, `${c} won't take much more.`, `Watch ${c}, he's hurt.`].forEach((t, i) => add(2, C, 'starNoLoss', `starNoLoss-${f}-${i + 1}`, t));
}
each(1, C, 'aaShilka', ['Shilka with that column.', 'That column has a Shilka.', 'Watch it, a Shilka in that one.']);
each(1, C, 'aaSa9', ['SA-9 with that column.', 'That column has an SA-9.', 'Watch it, a missile launcher in that one.']);
each(1, C, 'aaBoth', ['Shilka and an SA-9 with that column.', 'That column has a Shilka and an SA-9.']);
for (const a of AT) {
  [`They're at ${a}!`, `Enemy at ${a}!`, `${cap(a)}'s under attack!`].forEach((t, i) => add(1, C, 'underAttack', `underAttack-${slug(a)}-${i + 1}`, t, true));
  [`We've lost ${a}.`, `${cap(a)} has fallen.`, `${cap(a)}'s gone.`].forEach((t, i) => add(1, C, 'positionLost', `positionLost-${slug(a)}-${i + 1}`, t));
  [`They're close to ${a}.`, `Watch ${a}, they're close.`, `One's nearly at ${a}.`].forEach((t, i) => add(2, C, 'starKeepOut', `starKeepOut-${slug(a)}-${i + 1}`, t));
}
each(1, C, 'landing', ['They\'re on the beach!', 'They\'re ashore!', 'Landing, they\'re out of the water!'], true);
each(2, C, 'starTempo', ['Next column\'s due, and the last one\'s still moving.', 'Fifteen seconds to the next column, the last one\'s still alive.', 'There\'s some left from the last one, and the next is due.']);
each(2, C, 'starSpend', ['Watch the spending.', 'We\'re near the budget.', 'Easy on the money, we\'re nearly at the limit.']);

// Wave entering, one clip a wave, plus the short form (radio-lines.md §3, §5).
const KIND = { t72: ['a tank', 'tanks'], pt76: ['a light tank', 'light tanks'], btr60: ['a BTR', 'BTRs'], zsu234: ['a Shilka', 'Shilkas'], sa9: ['an SA-9', 'SA-9s'] };
const AA = ['zsu234', 'sa9'];
function mixOf(mix) {
  const n = {}; for (const k of mix) n[k] = (n[k] ?? 0) + 1;
  const main = Object.keys(n).filter(k => !AA.includes(k)).sort((a, b) => n[b] - n[a]), aa = AA.filter(k => n[k]);
  const parts = [...main, ...aa].map(k => (n[k] === 1 ? KIND[k][0] : `${NUM[n[k]]} ${KIND[k][1]}`));
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}
function whenOf(s) {
  if (s < 45) return 'in under a minute';
  const h = Math.round(s / 30) / 2;
  if (h > 5) return 'in over five minutes';
  const whole = Math.floor(h), half = h % 1 ? ' and a half' : '';
  return whole === 1 ? `in about a minute${half}` : `in about ${NUM[whole]}${half} minutes`;
}
for (const w of WAVES) {
  const m = MISSION[w.mission], who = w.water ? 'Amphibians' : 'Column', from = m.spoken[w.entry];
  const at = m.spokenAt[w.to ?? 'main'], when = whenOf(w.seconds);
  add(1, C, 'wave', `wave-${w.mission}-${w.n + 1}`, `${who} ${from}, ${mixOf(w.mix)}, at ${at} ${when}.`);
  add(3, C, 'waveShort', `waveShort-${w.mission}-${w.n + 1}`, `${who} ${from}, at ${at} ${when}.`);
}

// A front mission's own (src/game/radio/controller.ts frontEvents): its columns joining the enemy's line, one set an
// entry with no wave number and no time (they never end), a mission's own for an entry where it says more (SOUTH
// BRIDGE's flank); a hold's attack spent (held), half our line on its far edge (edge), a mission in acts' next act.
const JOIN = [f => `Column ${f}, heading for their line.`, f => `More armor ${f}.`, f => `Fresh column ${f}, joining up.`];
const FRONT = {
  'geisa-hold': { held: ["Their attack's spent. The line held.", "That's the last of them. Line's holding.", "Attack's broken. We held the line."] },
  'geisa-nw': { edge: ["Line's on the Ulster.", "We're on the river.", "First of ours on the Ulster, line's closing up."] },
  'geisa-south': {
    edge: ["Line's on the river at the south bridge.", "We're on the river.", "First of ours on the river, line's closing up."],
    join: { town: ['Enemy armor over the town bridge, coming round our flank!', 'Watch the flank! Column over the town bridge!', "They're round our flank, over the town bridge!"] },
  },
  'geisa-town': {
    act: { 1: ["First platoon's across! Counter-attack coming in!", "We're over the bridge. Here comes the counter-attack!", "First of ours across. They're counter-attacking!"] },
    edge: ["We're on the east edge.", 'East edge is ours.', 'Lead platoons on the east edge, closing up.'],
  },
};
for (const m of Object.values(MISSION).filter(q => q.front && FRONT[q.id])) {
  const own = FRONT[m.id], entries = [...new Set([...m.waves.list, ...(m.acts ?? []).slice(1).flatMap(a => a.waves?.list ?? [])].map(w => w.entry))];
  for (const e of entries) {
    const lines = own.join?.[e];
    (lines ?? JOIN.map(f => f(m.spoken?.[e] ?? e))).forEach((t, i) => add(1, C, 'join', `join-${m.id}-${e}-${i + 1}`, t, !!lines));
  }
  own.held?.forEach((t, i) => add(1, C, 'held', `held-${m.id}-${i + 1}`, t));
  own.edge?.forEach((t, i) => add(1, C, 'edge', `edge-${m.id}-${i + 1}`, t));
  for (const [n, lines] of Object.entries(own.act ?? {})) lines.forEach((t, i) => add(1, C, 'act', `act-${m.id}-${n}-${i + 1}`, t, true));
}

// The paratroopers' team on the ground (Chalk one, the stick dropped by Herk seven-one), in its own voice: a team that
// has landed and holds a house.
each(2, 'para', 'inHouse', ['Chalk one, in the house.', "We're in the house.", 'Chalk one, house is ours.']);
for (const c of clips) if (c.speaker === 'para' && (c.event === 'inHouse' || c.event === 'kills')) c.voice = 'chalk1';

// Names: the sound expert's list, vo-<callsign>-<event>-<variant>.mp3, flat.
const SPK = { hog: 'hog11', viper: 'viper21', pig: 'pig41', buff: 'buff31', weasel: 'weasel51', cobra: 'cobra61', light: 'light', heavy: 'heavy', controller: 'ctl', para: 'herk71' };
const EV = { checkIn: 'checkin', rollingIn: 'rollin', weaponsAway: 'away', takingFire: 'hit', returning: 'rtb', ready: 'ready', lost: 'lost', starNoLoss: 'nolossrisk', underAttack: 'attack', positionLost: 'fallen', starKeepOut: 'keepout', aaShilka: 'aa-shilka', aaSa9: 'aa-sa9', aaBoth: 'aa-both', landing: 'landing', starTempo: 'tempo', starSpend: 'spend', wave: 'wave', waveShort: 'waveshort', inHouse: 'inhouse', join: 'join', held: 'held', edge: 'edge', act: 'act' };
/** A clip's file name, without the extension. */
function nameOf(c) {
  const who = c.voice ?? SPK[c.speaker];
  let rest = c.id.slice(c.event.length + 1);
  if (c.event === 'kills') { const [n, v] = rest.split('-'); return `vo-${who}-kill${n}-${v}`; }
  if (c.event === 'lost' || c.event === 'starNoLoss') rest = c.of ? `${c.of}-${c.n}` : rest.replace(/^[a-z]+/, f => SPK[f]);
  return `vo-${who}-${EV[c.event]}-${rest}`;
}
// The second copies that can fly (the shipped upgrades: BRIDGE's second Viper, the second A-10): each of the first
// callsign's lines in its own (its clips named hog12, viper22; their voices are voices.json's),
// and the controller's lines about it numbered after the first's (lost-hog-4 to 6). A second battery (light2) has no
// upgrade yet, so no lines.
const SECOND = { hog: ['hog12', 'one-one', 'one-two'], viper: ['viper22', 'two-one', 'two-two'] };
for (const c of clips.slice()) {
  for (const [sp, [voice, a, b]] of Object.entries(SECOND)) {
    const two = t => t.replaceAll(a, b).replaceAll(cap(a), cap(b));
    if (c.speaker === sp) clips.push({ ...c, voice, text: two(c.text) });
    if (c.speaker === 'controller' && (c.id === `lost-${sp}-${c.id.slice(-1)}` || c.id === `starNoLoss-${sp}-${c.id.slice(-1)}`) && Number(c.id.slice(-1)) <= 3) {
      const n = Number(c.id.slice(-1));
      clips.push({ ...c, id: c.id.replace(/\d$/, String(n + 3)), of: voice, n, text: two(c.text) });
    }
  }
}
const seen = new Map();
for (const c of clips) { const k = `${c.voice ?? c.speaker}|${c.text}`; c.file = seen.get(k) ?? `${nameOf(c)}.mp3`; if (!seen.has(k)) seen.set(k, c.file); }
// Spoken respellings for the voice only (the display text keeps the real spelling).
const SAY = [[/SA-9s/g, 'S-A nines'], [/SA-9/g, 'S-A nine'], [/BTRs/g, 'B-T-Rs'], [/BTR\b/g, 'B-T-R'], [/Priwall/g, 'Pree-wall'], [/Schlutup/g, 'Shloo-toop'], [/Geisa/g, 'Guy-za'], [/TOW/g, 'tow']];
const spoken = t => SAY.reduce((s, [a, b]) => s.replace(a, b), t);
const files = clips.filter((c, i, a) => a.findIndex(d => d.file === c.file) === i);
const chars = files.reduce((s, c) => s + spoken(c.text).length, 0);
const about = 'The strike game radio clips (tools/voices/lines.mjs, from radio-lines.md and the missions\' spoken names). Each clip: tier (1 first), speaker, event, variant id, display text, the text the voice is sent (say, when it differs), urgent (said livelier), file (relative to this folder; same text in the same voice shares a file). Voices: ElevenLabs premade, eleven_multilingual_v2.';
const json = clips.map(({ tier, speaker, event, id, text, urgent, file }) => ({ tier, speaker, event, id, text, ...(spoken(text) !== text ? { say: spoken(text) } : {}), ...(urgent ? { urgent } : {}), file }));
writeFileSync(join(ROOT, 'src/audio/voices/manifest.json'), JSON.stringify({ about, voices: VOICES, clips: json }, null, 1) + '\n');
const md = ['# Radio lines sheet', '', `Built by \`node tools/voices/lines.mjs\`: ${clips.length} clips, ${files.length} files to generate, ${chars} characters sent (each file once, as spoken). Voices: ElevenLabs premade (${Object.entries(VOICES).map(([k, v]) => `${k} ${v}`).join(', ')}), eleven_multilingual_v2. Second callsigns: hog12 and viper22 (the shipped upgrades), each in its own proposed voice (hog12 Bill, viper22 Charlie, tools/voices/voices.json), **for the owner to hear before generating**; a second battery (light2) has no lines yet, since no upgrade adds one. The paratroopers (\`para\`): the C-130, Herk seven-one (herk71, George), and the team it drops, Chalk one (chalk1, Daniel), who says the team's kills and "in the house" (event inHouse); both voices proposed, **for the owner to hear before generating**.`, ''];
for (const who of [...new Set(files.map(c => c.voice ?? SPK[c.speaker]))]) {
  const mine = files.filter(c => (c.voice ?? SPK[c.speaker]) === who);
  md.push(`## ${who}`, '', `${mine.length} files, ${mine.reduce((s, c) => s + spoken(c.text).length, 0)} characters.`, '', '| File | Text |', '|---|---|', ...mine.map(c => `| \`${c.file}\` | ${c.text} |`), '');
}
writeFileSync(join(ROOT, 'tools/voices/LINES.md'), md.join('\n'));
console.log(`${clips.length} clips, ${files.length} files, ${chars} characters to generate`);
