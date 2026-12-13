/**
 * The radio's voices cover the game: every event the radio can emit (src/game/radioEvents.ts), in every mission and
 * for every callsign that can fly, has at least one clip in the manifest, so a missing line fails here instead of
 * playing as silence. The manifest itself is whole: each file named once per text, each clip's file an mp3.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import manifest from '../src/audio/voices/manifest.json';
import { clipsFor, type RadioEventLike } from '../src/audio/radioVoice';
import { voiceOf } from '../src/game/radioEvents';
import { MISSIONS } from '../src/missions';
import { allWaves } from '../src/rules/mission';
import type { AssetSpec } from '../src/rules/spec';

const FILES = new Set(manifest.clips.map(c => c.file));
const inManifest = (f: string) => FILES.has(f);
/** The assets whose voices are still to be recorded (Sound's ElevenLabs clips): the C-130 (the owner's paratroopers of
 * 2026-11-28; asked of Sound with the rules). Until then its calls are simply not said. */
const PENDING_VOICES = new Set(['c130']);
const ASSETS = (balance as unknown as { assets: AssetSpec[] }).assets.filter(a => !PENDING_VOICES.has(a.id));
const isAircraft = (a: AssetSpec) => a.pass !== undefined;
/** Each asset's callsigns: its first, and for the A-10 and the Viper the second one (the shipped upgrades fly two). */
const callsigns = (a: AssetSpec) => [voiceOf(a, () => false), ...(a.id === 'hog' || a.id === 'viper' ? [voiceOf(a, k => k === voiceOf(a, () => false))] : [])];

/** The events no clip says, as readable names. */
function missing(events: RadioEventLike[], missionId: string): string[] {
  return events.filter(e => clipsFor(e, missionId, inManifest).length === 0).map(e => `${missionId} ${e.is} ${JSON.stringify({ ...e, t: undefined, priority: undefined })}`);
}

describe('the radio voices cover every event', () => {
  for (const m of Object.values(MISSIONS)) {
    // (A mission whose lines wait for the sound push, the owner's decision of 2026-11-30: owed, not missing.)
    if (m.voice === 'pending') { it.todo(`in ${m.id}: its lines are owed to the sound push`); continue; }
    it(`in ${m.id}`, () => {
      const ev = (o: Record<string, unknown>): RadioEventLike => ({ t: 0, priority: 2, by: 'control', is: 'none', ...o });
      const out: RadioEventLike[] = [];
      for (const a of ASSETS) for (const voice of callsigns(a)) {
        const by = { asset: a.id, template: a.template ?? a.id, voice };
        const kinds = isAircraft(a) ? ['checkIn', 'rollingIn', 'weaponsAway', 'takingFire', 'returning', 'ready'] : ['checkIn', 'weaponsAway', 'ready'];
        for (const is of kinds) out.push(ev({ by, is, n: 1 }));
        for (let n = 1; n <= 12; n++) out.push(ev({ by, is: 'kills', n }));
        if (isAircraft(a)) out.push(ev({ is: 'down', ...by }), ev({ is: 'starAtRisk', star: 'noLoss', ...by }));
      }
      const places = Object.values(m.spokenAt ?? { main: 'the position' });
      for (const at of places) out.push(ev({ is: 'underAttack', at }), ev({ is: 'positionLost', at }), ev({ is: 'starAtRisk', star: 'keepOut', at }));
      const waves = allWaves(m);
      // A front's columns join by their entry, no wave number; its news: a hold's attack spent, else half the line on
      // the far edge; each later act begun.
      if (m.front) {
        for (const entry of new Set(waves.map(w => w.entry))) out.push(ev({ is: 'columnJoins', entry, from: m.spoken?.[entry] ?? entry }));
        out.push(ev({ is: m.front.reserve && !m.acts ? 'frontHeld' : 'frontEdge' }));
        for (let act = 1; act < (m.acts?.length ?? 0); act++) out.push(ev({ is: 'actBegins', act }));
      } else m.waves.list.forEach((w, n) => out.push(ev({ is: 'waveIn', wave: n + 1, from: m.spoken?.[w.entry] ?? w.entry })));
      const mixes = waves.flatMap(w => (w as { mix?: string[] }).mix ?? []);
      for (const kind of ['zsu234', 'sa9'].filter(k => mixes.includes(k))) out.push(ev({ is: 'aaSpotted', kind }));
      if (mixes.some(k => k === 'btr60' || k === 'pt76')) out.push(ev({ is: 'landed' }));
      for (const star of ['tempo', 'thrift']) out.push(ev({ is: 'starAtRisk', star }));
      expect(missing(out, m.id)).toEqual([]);
    });
  }
});

describe('the voices manifest', () => {
  it('names each file for one text in one voice', () => {
    const textOf = new Map<string, string>();
    for (const c of manifest.clips) {
      expect(c.file).toMatch(/^vo-[a-z0-9]+-[a-z0-9-]+\.mp3$/);
      const seen = textOf.get(c.file);
      if (seen !== undefined) expect(seen).toBe(c.text);
      textOf.set(c.file, c.text);
    }
  });
  it('speaks only in the approved voices', () => {
    expect(Object.keys(manifest.voices).sort()).toEqual(['buff', 'cobra', 'controller', 'heavy', 'hog', 'light', 'para', 'pig', 'viper', 'weasel']);
    for (const c of manifest.clips) expect(manifest.voices).toHaveProperty(c.speaker);
  });
});
