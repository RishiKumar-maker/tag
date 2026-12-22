# Nature pack: findings and plan for the new maps

Pack: **Ultimate Stylized Nature Pack** (12 `.glb` files, 24 MB, 55 variants). Measured with
Python from the files themselves, so the numbers below are real.

**Status: the first map, the Autumn Grove, is built** (see "What was built" at the end).
Pine Forest, Palm Beach and Dead Woods are optional next maps; the tools, loader and tests
are reusable, so each is mostly a new layout file and a new set of colours.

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

## What was built: Autumn Grove (map id `grove`)

| Piece | File | What it does |
|---|---|---|
| Optimiser | `tools/optimize-nature.py` | 18.7 MB of source files became **one 2.0 MB GLB** with 26 variants (14 textures, 25k triangles in total): transform baked, trunks at the origin, leaves cut-out, trunks slimmed (maple 4,504 to 2,579 triangles), "lite" copies (about 1.2k to 1.5k) for the far forest, normal maps dropped, textures 512 px, neon greens pulled to olive |
| Data | `src/natureData.js` (generated) | each variant's real height, canopy radius, trunk radius and triangles |
| Layout | `src/autumnLayout.js` | pure data: giant maple at the centre, 23 inner trees picked by sector (red maples west, gold birches east, mixed south), rocks in overlapping clusters, a drivable lake (a water zone: x0.68 speed, x0.42 grip), five dirt trails, forest wall of 58 lite trees in two rings, bushes, flowers, grass, 8 item boxes; also the painted ground and the light settings |
| Loader | `src/natureProps.js` | loads the pack once, Lambert materials, alpha cut-out, instancing in chunks (the forest is split into 6 wedges so off-screen ones are skipped), wind sway in a shader, a stand-in pack of cones if the file cannot load |
| Builder | `src/autumnMap.js` | sky dome gradient, warm light, painted ground texture, lake with foam and rings, soft blob shadows, 46 falling leaves; the game waits (max 8 s) for the trees before a round starts |
| Tests | `tools/test-autumn.mjs`, smoke scenarios | lanes at least 2.5 m wide everywhere, spawn ring clear for 1 to 8 players, no sealed pockets (99.5% of the floor reachable), item boxes clear, ground texture orientation, `natureData.js` matches the GLB; the boot test checks the trees are really instanced and textured |

Numbers: 168k triangles in the whole map (about 80 to 100k drawn at a time thanks to the
wedges), 354 instances, about 40 to 60 draw calls, 2 MB download.

### The minimap picture

`assets/maps/grove_minimap.jpg` (384 px, 39 KB) plus `grove_minimap.json` (what it covers and a
fingerprint of the layout). It is rendered by `tools/scene_preview.py` in orthographic mode, so a
pixel is exactly a world position (x right, z down) and the minimap can draw cars on top of it. The
generator checks its own alignment (the lake must be teal at the lake's coordinates and not at its
mirror image) and `tools/test-autumn.mjs` fails if the layout changes without the picture being
regenerated. A new map gets one the same way: add `GROVE_MINIMAP`-style constants, a `--minimap` branch,
and set `s.minimapBackdrop`.

### Lessons (worth remembering for the next maps)

- **The leaves are loose 2-triangle cards; the bark is the heavy part.** Slim the bark, not the
  leaves.
- **Three.js (r155 and later) lights are physically scaled**: a plain Lambert surface shows about
  `albedo x intensity / pi`. The map's lights are therefore around 2.0 where an old tutorial
  would say 1.0. The preview renderer uses the same maths, so what it shows is close to the game.
- **A map must be added in every place that lists maps.** `settings.js` once had its own hard-coded
  list and made the new map impossible to select; the boot test caught it. `tools/test-wiring.mjs`
  now checks that every map has a builder, a menu chip and a lobby button and that no file has its
  own list.
- Camera: a round map sets `cameraBounds = { radius }` (new) so the chase camera never ends up inside
  the forest wall.

### Adding the next nature map

1. Add the variants you need to the list at the top of `tools/optimize-nature.py` and rerun it
   (needs the original pack; `PineTree_4`, `PalmTree_*` and `DeadTree_*` are the next candidates).
2. Copy `autumnLayout.js` to a new layout (species tables, clearings, paths, colours) and
   `autumnMap.js` to a new builder; register the map in `maps.js`, `scene.js`, and the two chip
   lists in `index.html` (the wiring test tells you if you forget one).
3. Copy `tools/test-autumn.mjs` and add `['practice', '<id>']` and a camera scenario to
   `tools/smoke.mjs`.
4. Look at it: `node tools/preview-map.mjs` (extend it for the new id) draws top and chase views.
5. Check on a phone: frame rate, load time, and that trees do not hide the car.
