# Notices

For a video game: the strike game (a 1985 tower defence at Point Alpha and Geisa). The third-party software it is
built with, beyond its runtime dependencies in package.json, and their licences.

## Build tools (dev only, never shipped)

- **KTX-Software** (toktx 4.4.2), The Khronos Group, Apache License 2.0, https://github.com/KhronosGroup/KTX-Software.
  Packs the textures as KTX2 / Basis Universal (`npm run pack:assets`, tools/bake/pack.ts). Installed from Khronos's
  official release; the owner's approval of 2026-11-25.
- **glTF Transform** (@gltf-transform/cli 4.5.1), Don McCurdy, MIT, https://gltf-transform.dev. Merges, deduplicates and
  compresses the models for the same packing (it calls toktx). From npm; the owner's approval of 2026-11-25.
- **ez-tree** (@dgreenheck/ez-tree 1.1.0), Daniel Greenheck, MIT. Builds the trees' skeletons (assets/trees).

## In the game

- **Basis Universal transcoder**, shipped inside three.js (three/examples/jsm/libs/basis), Apache License 2.0. Reads
  the packed textures in the browser.
- **Special Elite** (the typeface), Astigmatic (Brian J. Bonislawsky), Apache License 2.0,
  https://github.com/google/fonts/tree/main/apache/specialelite (src/ui/fonts/special-elite.woff, subset to the slides' Latin glyphs with fontTools, its licence beside it
  in special-elite-LICENSE.txt). The text of the projection board's slides (src/ui/board); the owner's choice of
  2026-12-12.
- **Routed Gothic** (the typeface), Darren Embry, SIL Open Font License 1.1 with the Reserved Font Name "Routed
  Gothic", https://github.com/dse/routed-gothic. Modified: subset with fontTools to the wall sheets' capitals,
  figures and a little punctuation, and renamed **Leroy Lettering** (src/ui/fonts/leroy-lettering.woff, its licence
  beside it in leroy-lettering-OFL.txt). The lettered size of the wall's sheets (src/ui/board); the owner's choice of
  2026-12-13 ("Leroy plus typed").
