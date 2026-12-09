# The Ecker dam (Eckertalsperre)

In the strike video game: the DAM mission's dam (harz-1985, `patch-eckerdam`, `src/missions/harz/m2.json`), the real
concrete gravity dam of 1939-42 in place of the flood layer's stand-in wall. Made here, no download:
`tools/gen_dam.py` builds the model and its concrete tile; `src/render/dam/damModel.ts` bends it onto the patch's
drawn crest and draws its wear and breach.

## The real dam

- **Its measures:** a gravity dam of vibrated coarse concrete (aggregate to 300 mm), 168,000 m³. 65.0 m high over its
  foundation and 57.0 m over the valley floor. 235.0 m along its straight crest, with a 2.2 m footway on top.
  Its valley face is battered 1:0.68, its lake face 1:0.02. German and English Wikipedia, *Eckertalsperre*.
- **Its look**, from the photos under Sources:
  - plain grey concrete in horizontal lifts (not masonry);
  - a narrow walkway between thick parapets with pilasters, the valley parapet's coping corbelled out;
  - two ribs framing the spillway's chute down the middle of the valley face;
  - under the walkway on the lake side, a cornice over a row of dark drum gates;
  - the intake tower in the lake at the crest's middle, a square white house with a brown hipped roof;
  - at the foot, the white valve house beside the stilling basin (the map's own building in the game).

## The model in the game

- **Its frame:** the crest's own. X runs metres along the crest from its first drawn point, Y metres up from the road
  (557 m NN), Z metres across, with +Z downstream. It is built on the game's crest (197.5 m, slightly bent,
  `src/render/areaSpecials.ts`). The real dam's features stand at their share of its length.
- **The loader** (`damModel.ts`):
  - It puts each vertex at its point along and across the drawn crest.
  - It lifts the valley face clear of the drawn bank. The survey's bank is less steep than 1:0.68, so below its top
    10 to 12 m the face rides the bank. A terrain cut under the dam would show the whole real face.
  - The map's building on the crest (its intake house) is left out, as the model draws it. The valve house at the
    foot is the map's own building, in its place.
- **Node `dam`** (9,390 triangles, one draw): the wall in 22 blocks of about 9 m, with the parapets, pilasters,
  ribs, drum gates, cornice and the intake tower. Vertex attributes:
  - `COLOR_0`: the surface's colour (linear) over the concrete tile;
  - `_BLOCK`: the block's middle, m along;
  - `_CAP`: on a block's broken end, the middle of the block across it;
  - `_LIFTZ`: on the valley face, the face's Z under the vertex, by which the loader lifts it.
- **The breach** follows the rules' gap (`floodWater.ts` WIDEN, `damFace.ts` GAP_REACH). A block is gone once the
  gap's reach from the breach point passes its middle, and a standing block shows its broken end where its neighbour
  is gone. The wear (cracks, spalling, seeping round the heavy hits) is the stand-in's, on the concrete.
- **Textures:** `concrete_albedo.png` and `concrete_normal.png`, one 6 m tile repeated (UVs in tiles): the lifts every
  1.5 m, the formwork boards' marks, rain streaks, a mottle.
- **Packed:** `packed/landmarks/ecker_dam.glb` (`tools/bake/pack.ts`, normals UASTC).

## Making it again

```
python assets/landmarks/ecker-dam/tools/gen_dam.py assets/landmarks/ecker-dam
npm run pack:assets
```

## Sources

Photos, used as references only (none is in the game), from Wikimedia Commons, *Category:Eckertalsperre*:

| File | Author | Licence |
|---|---|---|
| Eckertalsperre - Staumauer.jpg | Thorwalez | CC BY 3.0 |
| Eckertalsperre (7).jpg, (11), (12), (15) | ProfessorX | CC BY-SA 4.0 |
| Blick über den Eckerstausee 1.JPG | C.Mezzo-1 | Public domain |
| Eckerstausee Pano (142581605).jpeg | Ma Be Ha | CC BY-SA 3.0 |
