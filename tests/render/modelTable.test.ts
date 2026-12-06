/**
 * The units' models pinned (a video game; Wave 2 lane E, the review's R13 and UI-D5): which packed model draws each
 * unit, as the five places that each kept a list of them gave it on 2026-12-06 (main 1832f023), before they were
 * pointed at one table (src/render/units/modelIds.ts). Every vehicle and model must show exactly as before.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { CARD_MODEL_OF, MODEL_OF, MODEL_ROWS, NOT_VEHICLES, PIECE_OF, STAND_MODEL_OF, VEHICLE_MODEL_OF as MODELS } from '../../src/render/units/modelIds';
import { PORTRAITS, portraitOf } from '../../src/render/cards/portraits';
import { isGunOf, modelOf as shelfModelOf } from '../../src/ui/shelf/shelfScene';
import type { AssetSpec } from '../../src/rules/battle';

/** The five lists as they were (copied by hand from main 1832f023). */
const BEFORE = {
  /** src/render/units/lookUnits.ts MODELS: the rules' vehicle types and their files, in this order. */
  vehicles: { t72: 't72', zsu234: 'zsu23_4', sa9: 'sa9', pt76: 'pt76', btr60: 'btr60', bmp2: 'bmp2', btr80: 'btr80', m1: 'm1', m3: 'm3', uaz: 'uaz' },
  /** lookUnits.ts NOT_VEHICLES: types drawn by another layer. */
  notVehicles: ['nest'],
  /** src/render/units/modelIds.ts MODEL_OF: the aircraft. */
  aircraft: { hog: 'a10', viper: 'f16', pig: 'f111', weasel: 'f4g', buff: 'b52', cobra: 'ah1', c130: 'c130' },
  /** src/render/cards/portraits.ts PIECE_OF. */
  portraitPieces: { light: 'm102', heavy: 'm110', zsu234: 'zsu23_4', nest: 'bmp2' },
  /** src/ui/shelf/shelfScene.ts PIECE_OF and src/ui/table/tableScene.ts PIECE_OF (the same two). */
  guns: { light: 'm102', heavy: 'm110' },
} as const;

const lookup = (m: Readonly<Record<string, string>>, k: string): string | undefined => (Object.hasOwn(m, k) ? m[k] : undefined);

/** Every id the places are asked about: asset ids and their copies, the vehicle types, model ids, and some none has. */
const IDS = ['hog', 'hog-2', 'viper', 'viper-2', 'pig', 'weasel', 'buff', 'buff-3', 'cobra', 'c130', 'light', 'heavy', 'heavy-2',
  't72', 'zsu234', 'sa9', 'pt76', 'btr60', 'bmp2', 'btr80', 'm1', 'm3', 'uaz', 'nest', 'bmp1', 'btr70', 'para', 'paras',
  'a10', 'f16', 'm102', 'm110', 'zsu23_4', 'nope'];

describe('the units\' models, as the five lists gave them', () => {
  it('draws each vehicle type with its own model, in the same order (lookUnits, from the table)', () => {
    expect(MODELS).toEqual(BEFORE.vehicles);
    expect(Object.keys(MODELS)).toEqual(Object.keys(BEFORE.vehicles));
    expect([...NOT_VEHICLES]).toEqual(BEFORE.notVehicles);
  });
  it('flies each aircraft type its model (modelIds)', () => {
    expect(MODEL_OF).toEqual(BEFORE.aircraft);
    expect(Object.keys(MODEL_OF)).toEqual(Object.keys(BEFORE.aircraft));
  });
  it('gives every card the same portrait (portraits)', () => {
    for (const id of IDS) {
      const type = id.replace(/-\d+$/, '');
      const was = PORTRAITS[lookup(BEFORE.aircraft, type) ?? lookup(BEFORE.portraitPieces, type) ?? type];
      expect(portraitOf(id), id).toBe(was);
    }
  });
  it('puts every unit on the shelf with the same model, gun or not (shelfScene)', () => {
    for (const id of IDS) {
      const t = id.replace(/-\d+$/, '');
      expect(shelfModelOf({ id } as AssetSpec), id).toBe(lookup(BEFORE.aircraft, t) ?? lookup(BEFORE.guns, t));
      expect(shelfModelOf({ id, model: 'f16' } as AssetSpec), id).toBe('f16');
      expect(isGunOf({ id } as AssetSpec), id).toBe(!!lookup(BEFORE.guns, t));
    }
  });
  it('has one row a unit, and gives the five lists back', () => {
    expect(new Set(MODEL_ROWS.map(r => r.type)).size).toBe(MODEL_ROWS.length);
    expect(PIECE_OF).toEqual(BEFORE.guns);
    // (The sand table's stands, tableScene.ts offerLook: its MODEL_OF[unit] ?? PIECE_OF[unit], now STAND_MODEL_OF.)
    expect(STAND_MODEL_OF).toEqual({ ...BEFORE.aircraft, ...BEFORE.guns });
    for (const id of IDS) {
      const type = id.replace(/-\d+$/, '');
      expect(lookup(CARD_MODEL_OF, type) ?? type, id).toBe(lookup(BEFORE.aircraft, type) ?? lookup(BEFORE.portraitPieces, type) ?? type);
    }
  });
});
