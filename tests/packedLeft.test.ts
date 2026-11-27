import { describe, expect, it } from 'vitest';
import { leftToFetch } from '../tools/packedNames.mjs';

describe('the packed files a built page still fetches', () => {
  it('finds the URLs Vite left for files missing at build time, once each', () => {
    const code = 'a=new URL("../../packed/props/stopwatch.glb",import.meta.url);b=new URL("../../packed/props/stopwatch.glb",import.meta.url);c=new URL( \'../packed/room/floor_albedo.ktx2\' , import.meta.url )';
    expect(leftToFetch(code)).toEqual(['packed/props/stopwatch.glb', 'packed/room/floor_albedo.ktx2']);
  });
  it('finds nothing where every file was inlined (data URLs, or names only as keys)', () => {
    expect(leftToFetch('x="data:model/gltf-binary;base64,AAA";k={"../../../packed/aircraft/a10.glb":"data:..."}')).toEqual([]);
  });
});
