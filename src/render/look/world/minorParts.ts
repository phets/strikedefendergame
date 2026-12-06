/**
 * The look's smaller world parts (a video game; worldPart.ts): the tank trial's column, the farm tracks' ruts and the
 * near ground round the camera.
 *
 * @module
 */

import { createColumn } from '../../units/column';
import { createTracks } from '../../ground/tracks';
import { createNearGround } from '../../ground/nearGround';
import { textFlag } from '../../core/flags';
import balance from '../../../balance.json';
import { jsonOf } from './patchData';
import type { WorldPart } from './worldPart';

/** The tank trial: a column of T-72s on the primary road into Geisa from the south (network.json r5316), from its end
 * at the village backwards, drawn at the rules' size or the real one (?tanks=real). */
export const tanksPart: WorldPart = {
  name: 'tanks',
  isIn: s => !!s.tanks,
  async build({ urls, groundAt, scene, info }) {
    const net = await jsonOf<{ roads: { id: string; pts: [number, number][] }[] }>(urls.network);
    const road = net.roads.find(r => r.id === 'r5316')!, line = [...road.pts].reverse();
    const size = textFlag('tanks') === 'real' ? 'real' : 'drawn';
    const c = await createColumn(new URL('../../../../packed/vehicles/t72.glb', import.meta.url).href, line.slice(1), { count: balance.column.types.length, gap: balance.column.gap, body: balance.column.body, size }, groundAt);
    scene.add(c.group);
    Object.assign(info, { tanks: { size, scale: c.scale, at: c.at.length } });
  },
};

/** The farm tracks' ruts and concrete strips, along their lines (tracks.ts). */
export const tracksPart: WorldPart = {
  name: 'tracks',
  isIn: s => !!s.edges,
  async build({ s, p, urls, bilinear, scene }) {
    const net = await jsonOf<{ roads: { cls?: string; surface?: string; pts: [number, number][] }[] }>(urls.network);
    scene.add(createTracks(net.roads, p.box, bilinear));
    await s.step?.();
  },
};

/** The near ground: grass and stalks round the camera (nearGround.ts), where the fields and edges are drawn. */
export const nearPart: WorldPart = {
  name: 'near',
  isIn: s => !!s.near,
  async build({ s, p, heights, textures: { color, weights, fields, edges, plots }, scene, parts, world }) {
    if (!fields || !edges) return;
    const near = createNearGround({ p, heights, weights, colors: color, fields, edges, plots });
    world.near = near;
    await s.step?.();
    scene.add(near.mesh);
    parts.near = [near.mesh];
  },
};
