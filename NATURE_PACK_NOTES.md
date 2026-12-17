# Nature pack: findings and plan for the new maps

Pack: **Ultimate Stylized Nature Pack** (12 `.glb` files, 24 MB, 55 variants). Measured with
Python from the files themselves, so the numbers below are real. The maps are **not built
yet**; this file is what the next chat starts from (Phase 0c in `MASTER_PROMPT.md`).

## What is in it

| File | MB | Variants | Triangles per variant | Real size (m, after transform) | Textures | Alpha-blended materials |
|---|---|---|---|---|---|---|
| Pine Trees | 2.7 | 5 | 838 to 2,716 | 2.4 to 6.9 tall | 3 x 1024 | 1 of 2 |
| Birch Trees | 4.2 | 5 | 3,562 to 7,660 | 4.2 to 7.6 tall | 3 x 1024 | 1 of 2 |
| Maple Trees | 3.4 | 5 | 1,256 to 6,678 | 3.6 to 7.3 tall, up to 9 wide | 3 x 1024 | 1 of 2 |
| Trees (generic) | 3.4 | 5 | 2,182 to 8,520 | 3.0 to 6.9 tall | 3 x 1024 | 1 of 2 |
| Palm Trees | 1.1 | 5 | 264 to 472 | 1.8 to 5.3 tall, 3.6 to 5.6 wide | 2 x 1024 | 1 of 2 |
| Dead Trees (1 to 5) | 2.5 | 5 | 1,360 to 5,344 | 2.6 to 6.2 tall | 2 x 1024 | 0 of 1 |
| Dead Trees (6 to 10) | 2.7 | 5 | 824 to 4,944 | 3.3 to 7.1 tall | 2 x 1024 | 0 of 1 |
| Bushes | 0.5 | 3 | 400 to 478 | 0.9 to 1.5 tall | 2 x 1024 | 2 of 2 |
| Flower Bushes | 0.3 | 3 | 90 to 330 | 0.7 to 1.5 tall | 1 x 1024 | 1 of 1 |
| Flowers | 0.4 | 7 | 34 to 620 | 0.4 to 0.7 tall | 1 x 1024 | 1 of 1 |
| Grass | 0.8 | 2 | 58 to 516 | 0.4 to 0.5 tall | 1 x 1024 | 0 of 1 |
| Rocks | 3.2 | 5 | 202 to 712 | 1.1 to 2.2 tall | 1 x **2048** | 0 of 1 |

Every file is a plain glTF 2.0 binary with no extensions, no animations and no skins; each
variant is one node with one mesh.

## Things to handle (all found by inspecting the files)

1. **Scale and orientation.** Every mesh is stored at 1/100 size and each node carries
   `scale = 100` and a `-90 degree` rotation about X (Z-up export). Origins sit on the
   ground (base y between -0.04 and 0), so no re-centring is needed. Flowers use scale 75;
   bushes and flower bushes are tilted slightly. Loading them as-is works; baking the
   transform into the vertices makes instancing simpler.
2. **Size against the game.** Our car is about 3.4 long. These trees are 3 to 7.5 m, so as
   delivered they look small (about one to two car lengths). Plan on a scale factor of
   about **x2 to x2.5** for trees so a forest reads as a forest; rocks about x1.5.
3. **Leaves use alpha blending** (`alphaMode: BLEND`). That sorts badly and costs overdraw
   on phones. Convert to **alpha cut-out** (`alphaTest 0.5`, no blending, depth write on).
4. **The trees are heavy.** 8.5k triangles for one tree is far too much to scatter 60 of
   them on a phone. Budget: about 150k triangles visible at once. Plan: instanced meshes
   (one draw call per variant), mostly the light variants (Pine 838, Maple 1,256, Palm 264
   to 472), few heavy ones, and big trees only around the edge of the play area behind fog.
5. **Memory.** 12 files with 1024 px textures (Rocks 2048) is about 24 MB to download and
   far more on the GPU. Plan: a one-off optimising step that bakes the transform, converts
   leaves to cut-out, downsizes textures to 512 (rocks to 1024) and writes a smaller pack
   into `assets/models/nature/`. Target under 8 MB.
6. **Dead Trees** come in two files (1 to 5 and 6 to 10) with the same material name; treat
   them as one set of 10.
7. **Colliders.** The pack has no collision. Trunk circles are added by hand per variant
   (about 0.10 x tree width, measured from the mesh).

## Planned maps (each uses the existing map interface: bounds, colliders, spawn, item boxes)

| Map | Look | Pack pieces |
|---|---|---|
| **Pine Forest** | dark green, mist, a clearing to play in | pines, rocks, grass, bushes |
| **Autumn Grove** | warm orange light, leaf-coloured ground | maple, birch, bushes, flowers |
| **Palm Beach** | sand, bright sky, sea at one edge | palms, rocks, grass tufts |
| **Dead Woods** | dusk, fog, spooky | dead trees, rocks, bushes |

Each map: a playable clearing roughly the size of the Meadow Arena, with trees as
obstacles and as a dense border, 8 to 12 item boxes, and a `cameraMinY` where branches
hang low. Car Soccer stays on the stadium; these maps are for tag and practice.

## Plan for the next chat (Phase 0c)

1. `tools/optimize-nature.py` (Pillow plus a small glTF writer, no new dependencies in the
   game) produces the optimised pack and a `nature.json` with each variant's real height,
   width and trunk radius. Report the sizes before and after.
2. `src/natureProps.js`: loads the pack once, returns instanced meshes (cut-out leaves, no
   blending), with a primitive fallback if a file fails to load (the game must still start).
3. `src/natureMaps.js` plus entries in `maps.js` and `scene.js` `MAP_BUILDERS`; the map
   chips in the menu list them automatically if `maps.js` is the single source.
4. Tests: extend `test-maps.mjs` (every map registered, colliders inside bounds, spawn points
   clear of colliders, item boxes clear) and add the new maps to the scenarios in
   `tools/smoke.mjs` (they must start, draw frames and have no errors).
5. Check on a phone: frame rate in each forest, load time, and that the car is not hidden by
   trees (raise `cameraMinY`, or thin the trees near the camera path).
