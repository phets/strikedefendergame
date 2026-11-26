# The strike game's trees

For a video game: a 1985 tower defence round Geisa and Point Alpha, seen from a free camera above farmland. These are
the three species of the Rhön, each in two shapes, and a garden apple tree. They were made for Rendering's brief of
2026-11-25 and its second pass, which allows near up to 5,000 triangles and middle up to 700:

| File | Species | Near (triangles) | Middle (triangles) | Height |
|---|---|---|---|---|
| `spruce_a.glb`, `spruce_b.glb` | Norway spruce | 3,998 / 3,646 | 548 / 492 | 26.8 / 20.7 m |
| `beech_a.glb`, `beech_b.glb` | European beech | 4,904 / 4,720 | 556 / 546 | 26.8 / 27.4 m |
| `oak_a.glb`, `oak_b.glb` | English oak, the lone field and road tree | 4,762 / 4,596 | 556 / 550 | 22.7 / 20.4 m |
| `apple_a.glb` | Apple, the garden and orchard tree | 2,328 | 294 | 6.0 m |

- **The second pass:** for the step 5 notes, the confetti crowns from 60 m.
  - Broadleaf cards are 2.2–2.3 m, down from 2.9 m. There are more of them, kept to the crown's shell.
  - Their twig clusters are denser and rounder.
  - Every leaf atlas's alpha is softened to a 2–3 texel falloff, and its colour is bled into the clear texels.
  - The spruce's middle level keeps its pointed top: the enlarged cards shrink toward the tip, and the leader's cards
    are kept.
- **The apple:** it uses the beech's leaf set, recoloured, and the oak's bark, greyed. No new source was needed.

## What a tree file holds

- **Format:** glTF binary. Metres, +Y up, the pivot at the trunk's foot on the ground. Made as tall as the species
  grows; the game scales them 0.6 to 1.2.
- **Nodes:** `near` and `middle`, built from one skeleton. The far stand-in is rendered by the game from `near`.
- **Materials:** `bark` (opaque) and `leaves` (alpha-tested at 0.5, both sides). Both are physically based with
  metalness 0.
- **Textures:** in `textures/`, shared by a species' two shapes, named by a path relative to the file.
  - bark: albedo and normal, 1K, tiling in metres up the trunk;
  - leaves: a 2K atlas with albedo and alpha, normal, and ORM (occlusion, roughness, metalness 0).
- **Leaf normals:** 85 % the normal of an ellipsoid fitted to the crown (its middle half way up the leaves, its radii
  the leaves' 95th percentile out and up) and 15 % the card's own, so the crown shades as one rounded mass.
  - The leaf material must use them as given on both faces, with no flip on the back face; three flips double-sided
    normals by default.
  - The ellipsoid is in each node's extras, as `crown`.
- **`_CROWN`** (VEC4) on the leaves: the crown ellipsoid's centre (x, y, z) and the vertex's depth in it (0 on the
  surface, 1 the core). It is for wrap lighting and darker inner cards in the shader.
- **Wind:** a custom attribute `_WIND` (VEC2; three's loader names it `_wind`) on every vertex.
  - x is the weight: the larger of height over the tree's height and distance from the trunk over the crown's radius,
    squared.
  - y is the phase: one per branch, a smaller branch taking its parent's plus a little, a leaf its branch's.
  - It is not stored in the vertex colour, because glTF multiplies the base colour by the vertex colour, which would
    tint every tree.

## Making them again

1. **The CC0 sets:** download from ambientCG (the IDs are in `species.json`) and unzip each into a folder named as
   ambientCG ships it, for example `LeafSet019_2K-PNG/`.
   - LeafSet019, LeafSet024 and LeafSet016 at 2K-PNG;
   - Bark014, Bark005 and Bark001 at 1K-PNG.
2. **Tools:** Python 3 with Pillow and numpy makes the textures; Node and ez-tree (a dev dependency) make the trees.
3. **Build:** `CC0_DIR=<that folder> node assets/trees/tools/build.mjs [species ...]` writes `textures/` and every
   `<variant>.glb`.
4. **Check:** `node assets/trees/tools/check.mjs` checks every file against the brief:
   - the node and material names, the leaves' alpha test;
   - the triangle ranges (near 1,500 to 4,000, middle 300 to 600);
   - `_WIND` present and within 0 to 1;
   - the foot on the ground, the height within 15 % of the species', the textures present.
5. **Review render:** `blender -b --factory-startup -P assets/trees/tools/render.py -- <tree.glb> <out dir> <name>`,
   headless. It renders the near and middle levels side by side, a stand from treetop height, the view from straight
   above, and both levels at 300 m.

A tree's shape is its preset in `presets/`: ez-tree's own options, plus a `strike` block of ours:
- the bark's tile in metres;
- the leaf normals' bend;
- the middle level's share of cards and their scale;
- a conifer's flared foot and its dead branches.

## How the textures are made

- **Spruce:** ambientCG's conifer sprays, stood upright and cut into smaller sprays in a 2K atlas. Each texel is
  recoloured from its own brightness into a warm deep green, with lighter new growth over the last fifth of each spray.
  The bark is toned grey-brown.
- **Beech and oak:** ambientCG's single leaves, composed into four twig clusters. Each cluster has 30 to 34 leaves on a
  forked twig; every leaf is turned along the twig with its normal map turned with it. The inner leaves are a touch
  darker and the tips lighter.

## Sources

Every texture comes from ambientCG (CC0 1.0); `species.json` lists each set with its URL. The skeletons come from
ez-tree 1.1.0 (MIT, Daniel Greenheck), a build-time tool only. None of ez-tree's bundled textures are used: its birch
and pine barks come from texturecan.com, which is outside the owner's approval, and its leaves name no source.
