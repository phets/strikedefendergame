/**
 * The sound each one-shot cue played before the sound table (a video game's audio), recorded from the 18-case `switch`
 * of src/audio/audio.ts at main bfc6b007 by tests/soundCues.test.ts (RECORD_SOUND_CUES=1): its calls, in order. Since
 * then, by intent: a tank's gun the recorded report (S1, src/audio/gunVoices.ts).
 *
 * @module
 */

/** Each case's calls, by the case's name. */
export const EXPECTED: Record<string, string[]> = {
  'impact large': [
    "gain=0.401636",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "playBlast(filter(lowpass,12074.763570773068), 90, 112.910016, false)",
    "music.gain->0.25@112.910016/0.01",
    "music.gain->0.8@113.310016/0.2"
  ],
  'impact medium': [
    "gain=0.401636",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "playBlast(filter(lowpass,12074.763570773068), 30, 122.910016, false)",
    "music.gain->0.25@122.910016/0.01",
    "music.gain->0.8@123.310016/0.2"
  ],
  'impact small': [
    "gain=0.401636",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "playBlast(filter(lowpass,12074.763570773068), 5, 132.910016, false)"
  ],
  'impact small follower, skipped': [],
  'impact small follower, heard': [
    "gain=0.401636",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "playBlast(filter(lowpass,12074.763570773068), 5, 133.010016, true)"
  ],
  'impact large follower': [
    "gain=0.401636",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "playBlast(filter(lowpass,12074.763570773068), 90, 142.910016, false)",
    "music.gain->0.25@142.910016/0.01",
    "music.gain->0.8@143.310016/0.2"
  ],
  'impact large follower 2': [
    "gain=0.401636",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "playBlast(filter(lowpass,12074.763570773068), 90, 143.010016, true)"
  ],
  gunOpens: [
    "gain=0.722945",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "playClip(filter(lowpass,12074.763570773068), gun-a10-, {\"t\":150.4,\"gain\":0.7,\"isTight\":true})"
  ],
  'star met': [
    "sfx.playStarMet(panel)"
  ],
  'star failed': [
    "sfx.playStarFailed(panel)"
  ],
  aaMissile: [
    "gain=0.321309",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "sfx.playAaMissile(filter(lowpass,12074.763570773068), 182.910016)",
    "playClip(filter(lowpass,12074.763570773068), launch-, {\"t\":182.910016,\"rate\":0.7,\"gain\":0.6})"
  ],
  'aaMissile, no clip': [
    "gain=0.321309",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "sfx.playAaMissile(filter(lowpass,12074.763570773068), 192.910016)",
    "playClip(filter(lowpass,12074.763570773068), launch-, {\"t\":192.910016,\"rate\":0.7,\"gain\":0.6})"
  ],
  knockedOut: [
    "gain=0.321309",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "playCookOff(filter(lowpass,12074.763570773068), 202.910016)"
  ],
  'ourShot tow': [
    "gain=0.321309",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "sfx.playOurShot(filter(lowpass,12074.763570773068), tow, 212.910016)"
  ],
  'ourShot gun': [
    "gain=0.321309",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "playClip(filter(lowpass,12074.763570773068), fire-arty-, {\"t\":222.910016,\"take\":0,\"rate\":1.3,\"gain\":0.6,\"isTight\":true})"
  ],
  shotDown: [
    "gain=0.401636",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "sfx.playShotDown(filter(lowpass,12074.763570773068), 232.910016)"
  ],
  crash: [
    "gain=0.481963",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "playBlast(filter(lowpass,12074.763570773068), 70, 242.910016)",
    "gain=0.481963",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "playCookOff(filter(lowpass,12074.763570773068), 243.210016)",
    "music.gain->0.25@242.910016/0.01",
    "music.gain->0.8@243.310016/0.2"
  ],
  ourMissile: [
    "gain=0.321309",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "playClip(filter(lowpass,12074.763570773068), launch-, {\"t\":252.910016,\"gain\":0.6})"
  ],
  'ourMissile, no clip': [
    "gain=0.321309",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "playClip(filter(lowpass,12074.763570773068), launch-, {\"t\":262.910016,\"gain\":0.6})",
    "sfx.playOurShot(filter(lowpass,12074.763570773068), tow, 262.910016)"
  ],
  'battery heavy': [
    "sfx.playBattery(world, true)",
    "filter(lowpass,700)->world",
    "freeAfter(filter(lowpass,700), 6)",
    "playClip(filter(lowpass,700), fire-arty-, {\"rate\":0.8,\"gain\":0.55})"
  ],
  'battery light': [
    "sfx.playBattery(world, false)",
    "filter(lowpass,1000)->world",
    "freeAfter(filter(lowpass,1000), 6)",
    "playClip(filter(lowpass,1000), fire-arty-, {\"rate\":1,\"gain\":0.45})"
  ],
  earned: [
    "sfx.playCoin(panel, 25, 290.12)"
  ],
  bought: [
    "sfx.playPurchase(panel)"
  ],
  ready: [
    "playClip(panel, shelf-ready)"
  ],
  'ready, no clip': [
    "playClip(panel, shelf-ready)",
    "sfx.playRelay(panel)"
  ],
  'positionHit, held': [
    "sfx.playPositionHit(panel)"
  ],
  'positionHit, lost': [
    "sfx.playAlarm(panel, 0)"
  ],
  'countdown 5': [
    "sfx.playClockTick(panel, false)"
  ],
  'countdown 3': [
    "sfx.playClockTick(panel, true)"
  ],
  waveBeaten: [
    "sfx.playWaveBeaten(panel)"
  ],
  'pause in': [
    "sfx.playPause(panel, true)"
  ],
  'pause out': [
    "sfx.playPause(panel, false)"
  ],
  'lost, music': [
    "music.sting(false)"
  ],
  'lost, no music': [
    "sfx.playLost(panel)"
  ],
  // The paratroopers (new with their sounds, recorded from the table itself).
  "canopyOpens": [
    "gain=0.200818",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "playClip(filter(lowpass,12074.763570773068), para-snap, {\"t\":422.910016,\"rate\":0.8,\"gain\":0.45})"
  ],
  "touchdown": [
    "gain=0.160654",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "playClip(filter(lowpass,12074.763570773068), unlock-drop, {\"t\":432.910016,\"rate\":0.55,\"gain\":0.9})",
    "playClip(filter(lowpass,12074.763570773068), para-snap, {\"t\":433.030016,\"rate\":0.6,\"gain\":0.35})"
  ],
  "flagUp": [
    "gain=0.160654",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "playClip(filter(lowpass,12074.763570773068), unlock-shackle, {\"t\":442.910016,\"rate\":0.8,\"gain\":0.25})",
    "playClip(filter(lowpass,12074.763570773068), para-snap, {\"t\":443.160016,\"rate\":1.25,\"gain\":0.3})"
  ]
};
