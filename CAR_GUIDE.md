# Adding your own cars (GLB)

The Garage lists every car in `src/cars.js`. Adding a car is one file and one line: no other code to touch.

## The 4-step version

1. Export your car as a **.glb** file.
2. Put it in `assets/models/cars/` (lowercase file names; GitHub Pages is case-sensitive).
3. Add a line to `GLB_CARS` in `src/cars.js`:

   ```js
   { id: 'taxi', name: 'City Taxi', blurb: 'Boxy, loud and everywhere.', file: 'assets/models/cars/taxi.glb', length: 3.4 },
   ```
4. Hard-refresh the game (Ctrl+Shift+R). The car appears in the **Garage**, with its own thumbnail.

An example is already in the project: `assets/models/cars/example_van.glb`. Remove the two slashes in front of its line in `src/cars.js` to see it. `tools/make_example_car.py` shows how it was built.

## What the loader fixes for you

You do **not** need to get these right: the game scales the model to `length` (default 3.2 units), centres it, and puts its wheels on the ground. Size and origin don't matter.

## What you do need to get right

| Convention | Why |
|---|---|
| The car **faces +Z** (nose toward +Z), **Y is up** | That's the way the game drives it. In Blender, a car facing the default front (-Y) exports facing +Z with the standard glTF settings. If it comes out wrong, use `rotateY` (below). |
| Each wheel is its **own node**, with `wheel`, `tyre` or `tire` in its name (e.g. `Wheel_FL`) | The game spins every wheel and steers the front pair. No wheel nodes = the car works, its wheels just don't turn. |
| A wheel's **axle runs along X** | That is the axis it rolls around. |
| The paintable parts use a **material whose name contains `body` or `paint`** (e.g. `CarBody`) | That material takes the player's colour. Glass, tyres and trim keep their own colour. |
| Paint materials should be **plain colours, not textures** | A textured material can't be tinted, so it keeps its texture and ignores the player's paint. |

Wheels can be a merged pair (one node holding both rear wheels) and it still works, but the front pair then steers as one.

## Options in `cars.js`

| Option | Meaning |
|---|---|
| `id` | Unique. Letters, digits, `-` and `_` only (anything else is rejected). |
| `name`, `blurb` | Shown in the Garage. |
| `file` | Path from the project root. |
| `length` | Car length in game units. Default 3.2 (the Hatchback is 2.5, the Aventador 3.4). |
| `rotateY` | Degrees to turn the model if it faces the wrong way: `180` if backwards, `90` or `-90` if sideways. |
| `bodyMaterials` | Exact material names to paint, e.g. `['Paint', 'Roof']`. Replaces the "contains body or paint" rule. |
| `wheels` | A regular expression for wheel node names, e.g. `'rad|felge'`. Default `'wheel|tyre|tire'`. |
| `smooth` | `true` for smooth shading. The default is the game's flat-shaded low-poly look. |

## Models downloaded from model sites

Models from Sketchfab and similar sites often break one of the rules above in a way the loader can't fix by itself. These are the three that came up, and what to do (`tools/prep_car_models.py` does all three for the Dominus and Aventador, so it's a working example):

| What you see | Cause | Fix |
|---|---|---|
| The car is turned at an odd angle (not a clean quarter turn), and its size and centring look off | The model is rotated in its file. `rotateY` only measures correctly for 90-degree turns. | Bake the rotation into the vertices (the script finds the angle from the geometry), then you don't need `rotateY`. |
| The car has no wheels (empty arches) | It is a body-only download. | Add four wheel nodes named `Wheel_FL`, `Wheel_FR`, `Wheel_RL`, `Wheel_RR`. The script builds them from a cylinder and a spoked rim. |
| The paint colour never changes | The paint is part of a texture, not a material. | Split the body: the triangles that sit on paint in the texture go to a plain material named `Body_paint`; trim, lights and tyres keep the texture. (Don't just tint the texture: multiplying yellow by blue gives black.) |

Also worth doing: drop textures the game doesn't use (it reads the colour map only) and shrink the rest, as the Aventador's file went from 1.8 MB to 0.5 MB.

## Keep it light

Under about **25,000 triangles** and ideally under 1 MB, so phones stay smooth. The console warns if a car is heavier. The police car is about 3,000 triangles.

## Checking what happened

Open the browser console (F12) after a refresh:

- A wheel message ("no wheel nodes matched ... ") means the node names didn't match; rename them or set `wheels`.
- A load failure falls back to a plain placeholder block, so a typo in `file` never breaks the game.

| Problem | Fix |
|---|---|
| Car drives sideways or backwards | Set `rotateY`. |
| Colour doesn't change | Check the material name contains `body` or `paint`, or list it in `bodyMaterials`; make sure it has no texture. |
| Wheels don't spin | Wheel nodes must be separate, named with `wheel`/`tyre`/`tire`, and roll around X. |
| Skid marks / smoke start in the wrong place | The loader works this out from the rear wheels. If it's off, make sure the rear wheels are named so they're found. |
| Not in the Garage | The `id` has a space or symbol, or `cars.js` has a typo; check the console. |
