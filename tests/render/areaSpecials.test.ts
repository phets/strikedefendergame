/**
 * The patches' own pieces in one registry (a video game; src/render/areaSpecials.ts): the summit, the landmark set,
 * Geisa's town and the landmarks' bakes read from it as they were written in their own files on main d3696b39.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { AREA_SPECIALS } from '../../src/render/areaSpecials';
import { LANDMARK_BAKES } from '../../src/render/destruction/landmarkBakes';
import { GEISA_TOWN, townOf } from '../../src/render/houses/village';

describe('the area specials', () => {
  it('gives each patch the pieces it had', () => {
    expect(AREA_SPECIALS['patch-brocken']!.summit).toEqual({ file: 'landmarks/brocken.glb', stone: { x: 1763.1, y: 2126.2 } });
    expect(AREA_SPECIALS['patch-andreasberg']!.landmarks).toEqual({ file: 'landmarks/andreasberg_church.glb', root: 'martinikirche', origin: { x: -4875.11, y: -7848.07 } });
    expect(Object.keys(AREA_SPECIALS).filter(k => AREA_SPECIALS[k]!.summit)).toEqual(['patch-brocken']);
    expect(Object.keys(AREA_SPECIALS).filter(k => AREA_SPECIALS[k]!.landmarks)).toEqual(['patch-geisa-wide', 'patch-andreasberg']);
    // (The big Geisa table: Observation Post Alpha's camp and its stretch of the border.)
    expect(AREA_SPECIALS['patch-geisa-wide']!.landmarks).toEqual({ file: 'landmarks/op_alpha.glb', root: 'op_alpha', origin: { x: -540, y: -3430 } });
    expect(AREA_SPECIALS['patch-geisa-wide']!.border).toMatch(/geisa_course/);
    expect(Object.keys(AREA_SPECIALS).filter(k => AREA_SPECIALS[k]!.border)).toEqual(['patch-geisa-wide']);
  });
  it('keeps the landmarks\' bakes and Geisa\'s town', () => {
    const brocken = Object.fromEntries(['station', 'post', 'weather', 'moschee', 'wolkenhaeuschen', 'oldtower', 'newtower', 'hvamast', 'gru'].map(n => [`summit:${n}`, `brocken-${n}`]));
    expect(LANDMARK_BAKES).toEqual({ 'patch-geisa': { church: 'geisa-church' }, 'patch-geisa-wide': { church: 'geisa-church' }, 'patch-andreasberg': { church: 'andreasberg-church' }, 'patch-brocken': brocken });
    expect(townOf('patch-geisa')).toBe(GEISA_TOWN);
    // (The campaign's big table round Geisa has the same church.)
    expect(townOf('patch-geisa-wide')).toBe(GEISA_TOWN);
    expect(GEISA_TOWN.oldTown).toEqual({ x: 705, y: -4459 });
    expect(GEISA_TOWN.landmark?.file).toBe('landmarks/geisa_church.glb');
    expect(townOf('patch-brocken', { x: 3, y: 4 })).toEqual({ landmark: null, oldTown: { x: 3, y: 4 } });
  });
});
