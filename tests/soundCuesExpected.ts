/**
 * The sound each one-shot cue played before the sound table (a video game's audio), recorded from the 18-case `switch`
 * of src/audio/audio.ts at main bfc6b007 by tests/soundCues.test.ts (RECORD_SOUND_CUES=1): its calls, in order.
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
    "blast(filter(lowpass,12074.763570773068), 90, 112.910016, false)",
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
    "blast(filter(lowpass,12074.763570773068), 30, 122.910016, false)",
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
    "blast(filter(lowpass,12074.763570773068), 5, 132.910016, false)"
  ],
  'impact small follower, skipped': [],
  'impact small follower, heard': [
    "gain=0.401636",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "blast(filter(lowpass,12074.763570773068), 5, 133.010016, true)"
  ],
  'impact large follower': [
    "gain=0.401636",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "blast(filter(lowpass,12074.763570773068), 90, 142.910016, false)",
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
    "blast(filter(lowpass,12074.763570773068), 90, 143.010016, true)"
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
    "sfx.starMet(panel)"
  ],
  'star failed': [
    "sfx.starFailed(panel)"
  ],
  aaMissile: [
    "gain=0.321309",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "sfx.aaMissile(filter(lowpass,12074.763570773068), 182.910016)",
    "playClip(filter(lowpass,12074.763570773068), launch-, {\"t\":182.910016,\"rate\":0.7,\"gain\":0.6})"
  ],
  'aaMissile, no clip': [
    "gain=0.321309",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "sfx.aaMissile(filter(lowpass,12074.763570773068), 192.910016)",
    "playClip(filter(lowpass,12074.763570773068), launch-, {\"t\":192.910016,\"rate\":0.7,\"gain\":0.6})"
  ],
  knockedOut: [
    "gain=0.321309",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "cookOff(filter(lowpass,12074.763570773068), 202.910016)"
  ],
  'ourShot tow': [
    "gain=0.321309",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "sfx.ourShot(filter(lowpass,12074.763570773068), tow, 212.910016)"
  ],
  'ourShot gun': [
    "gain=0.321309",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "sfx.ourShot(filter(lowpass,12074.763570773068), gun, 222.910016)"
  ],
  shotDown: [
    "gain=0.401636",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "sfx.shotDown(filter(lowpass,12074.763570773068), 232.910016)"
  ],
  crash: [
    "gain=0.481963",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "blast(filter(lowpass,12074.763570773068), 70, 242.910016)",
    "gain=0.481963",
    "pan=0.291843",
    "filter(lowpass,12074.763570773068)->pan",
    "pan->gain",
    "gain->world",
    "freeAfter(gain, 8)",
    "cookOff(filter(lowpass,12074.763570773068), 243.210016)",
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
    "sfx.ourShot(filter(lowpass,12074.763570773068), tow, 262.910016)"
  ],
  'battery heavy': [
    "sfx.battery(world, true)",
    "filter(lowpass,700)->world",
    "freeAfter(filter(lowpass,700), 6)",
    "playClip(filter(lowpass,700), fire-arty-, {\"rate\":0.8,\"gain\":0.55})"
  ],
  'battery light': [
    "sfx.battery(world, false)",
    "filter(lowpass,1000)->world",
    "freeAfter(filter(lowpass,1000), 6)",
    "playClip(filter(lowpass,1000), fire-arty-, {\"rate\":1,\"gain\":0.45})"
  ],
  earned: [
    "sfx.coin(panel, 25, 290.12)"
  ],
  bought: [
    "sfx.purchase(panel)"
  ],
  ready: [
    "playClip(panel, shelf-ready)"
  ],
  'ready, no clip': [
    "playClip(panel, shelf-ready)",
    "sfx.relay(panel)"
  ],
  'positionHit, held': [
    "sfx.positionHit(panel)"
  ],
  'positionHit, lost': [
    "sfx.alarm(panel, 0)"
  ],
  'countdown 5': [
    "sfx.clockTick(panel, false)"
  ],
  'countdown 3': [
    "sfx.clockTick(panel, true)"
  ],
  waveBeaten: [
    "sfx.waveBeaten(panel)"
  ],
  'pause in': [
    "sfx.pause(panel, true)"
  ],
  'pause out': [
    "sfx.pause(panel, false)"
  ],
  'lost, music': [
    "music.sting(false)"
  ],
  'lost, no music': [
    "sfx.lost(panel)"
  ]
};
