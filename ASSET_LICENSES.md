# Assets and licences

| Asset | Source | Licence |
| --- | --- | --- |
| Studio render of the table (`src/assets/studio*.webp`, `layout.json`) | Modelled and rendered for this project. Geometry, materials and lights are procedural, all in `blender/studio.py`; no third-party models, textures or HDRIs. | Original work |
| Lettering on the felt | Unbounded Black (`blender/fonts/Unbounded-900.ttf`), converted from the Fontsource package | SIL Open Font License 1.1 |
| Playing cards: faces, backs, squeeze faces | Drawn at runtime on a 2D canvas (`src/scene/cardArt.ts`). Suits are vector paths written for this project; there are no card image files. | Original work |
| Chips, bet spots, roadmaps | CSS and SVG (`src/styles.css`, `src/ui/roads.tsx`) | Original work |
| UI fonts | Unbounded and Hanken Grotesk, via Fontsource | SIL Open Font License 1.1 |
| Sound effects | Synthesised at runtime with the Web Audio API (`src/game/audio.ts`). There are no audio files. | Original work |
| Particles and glows | Drawn at runtime with PixiJS | Original work |
| Spine coin (`public/spine/`) | Esoteric Software's runtime example (`spine-runtimes/examples/coin`), re-skinned | Spine Runtimes License. Shipping a product with the Spine runtimes needs a Spine Editor licence. |
| Blender | Used through the `bpy` Python module to render the table | GPL (the tool; its output is not covered) |

Libraries are listed in `package.json` with their own licences (PixiJS, GSAP, React, Redux Toolkit: MIT or equivalent permissive terms; GSAP under its standard "no charge" licence).

"Baccarat" is the name of a game and is not a trademark of this project. "Velvet Baccarat" is a made-up table name and is not affiliated with any operator or studio.
