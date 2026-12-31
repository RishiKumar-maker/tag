# APEX PARK — master prompt (working title)

A mobile-first, landscape, low-poly driving game: **race** like Mario Kart with
Asphalt speed, **missions** like Dr. Driving (parking and more), and a
**playground** of mini-games. Built by forking Drift Tag Arena.

## How to use this file

- Start every chat by uploading the latest project zip (it contains this file) and pasting the
  **Chat starter** at the very bottom. If there is no zip, paste this whole file instead.
- Read **sections 1, 2, 4** and the phase marked **NEXT** in the Status table (section 6).
  Also read **3.9 Cameras** if the phase touches the camera. Skip the rest unless the phase
  points you to it.
- At the end of every chat: update Status, hand back the zip (section 5.1).

---

## 1. Rules for Claude (you are building this game yourself)

1. **Work autonomously.** Everything you need is in this file. Do not ask the user about
   anything answered here. Decide, then record it in the Decisions log (section 7). Ask only
   when truly blocked (a missing file, a contradiction), and ask one question at most.
2. **One phase per chat, finished end to end**: code, tests, docs, zip. Each phase has
   checkpoints `[A]` `[B]`. If you are running out of room, stop at the last finished
   checkpoint, make sure the project still runs, and record the exact next step in Status.
3. **Never break what works.** Run every `tools/test-*.mjs` before and after your changes.
   Do not touch files a phase does not list unless a test or the game needs it.
4. **Test without a browser, and boot the game.** There is no WebGL here, but the game can be
   started headlessly: `node tools/smoke.mjs` runs the real game on jsdom with a stand-in
   renderer and checks that Practice and Start Match draw frames without errors.
   `node tools/test-wiring.mjs` checks that every import, cross-file method call and HTML id
   exists. **Run both before handing back, every chat.** (A deleted `scene.render()` once made
   the game load and then throw on the first frame; only these two catch that.) When you
   replace or cut a block of a file, list the methods before and after and make sure nothing
   else vanished. Put rules (track maths, laps,
   AI, scoring, parking checks) in plain-number modules with no three.js imports, like
   `maps.js`, and cover them in Node tests (`tools/test-*.mjs`, same style as the existing
   ones: `check(ok, label, detail)`, exit code 1 on failure). Write the test first when you can.
5. **Verify tracks by looking at them.** `tools/track-preview.mjs` dumps a track to JSON and
   `tools/track_preview.py` (Pillow) draws a top-down PNG; open it with the `view` tool and
   check it yourself. Also run a bot around every track in Node with the real `Car` physics.
6. **Be honest about what you could not see.** How things look and how touch feels cannot be
   checked here (the smoke test sees frames and errors, not pictures). Each phase ends with a short **phone test checklist** for the user (3 to 6 items).
7. **Keep it small and phone-friendly**: cars under 25k triangles, under ~150 draw calls
   (merge road, kerb and barrier meshes; instance repeated props), pixel ratio capped at 1.5
   (already done), real-time shadows only for cars on Medium/High, no per-frame allocations in hot loops.
8. **Reuse before writing.** The project already has item boxes and 5 Mario-style items,
   boost flames, drift smoke and skid marks, a 3-2-1 countdown, a minimap, a Garage with a 3D
   preview, a touch layout editor, settings and audio. Use them.
9. **Replies are short.** Say what is done, what is not, what to test on the phone, and the
   next step. Put detail in the files, not the chat.
10. **Style.** Plain ES modules, no build step, no dependencies beyond `lib/`. Match the
    existing code style (no semicolons, 2 spaces, single quotes, short comments that say
    why). Keep `localStorage` reads validated and wrapped in try/catch.

---

## 2. Project facts (read first)

**Stack.** Vanilla JS ES modules, three.js in `lib/` (local copy, no CDN), GLTFLoader, no
bundler. Landscape-only on touch devices, fullscreen, PWA manifest. Tests are plain Node
scripts in `tools/`.

**State of the code (after Phase 0 and 0b).**
- Default car is the **Lamborghini Aventador** (`DEFAULT_CAR_ID`, `src/constants.js`).
  Default touch scheme is **Buttons** (`src/settings.js`). Keep both in the fork.
- All 10 cars are GLB. 9 in `src/cars.js`, plus the Police Cruiser (own loader in
  `carLibrary.js`). A plain placeholder block exists only for load failures.
- Car physics: `PHYSICS` in `car.js`: top speed 26 u/s, engine 34, brake 46, grip 9, drift
  grip 1.6, car radius 1.25, ~3.4 u long. Boost effect: x1.35 for 3 s (`constants.js`).
- Maps: `maps.js` (plain numbers: bounds, colliders, `constrainToBounds`,
  `resolveColliders`) + builders in `scene.js` `MAP_BUILDERS`. A builder sets `bounds`,
  `colliders`, `spawnPoint(i, n)`, optional `itemBoxes` via `_addItemBox`, `boostPads`,
  `followHeight/followDistance`, `cameraBounds`.
- Abilities (Mario-style items): `abilities.js`, `abilityModels.js`, models in
  `assets/models/abilities/` (boost, shield, oilslick, shockwave, homingshot, itembox).
- Controls: `touchControls.js` (schemes buttons / stickdrive / stick, drag-anywhere layout
  editor, 7 controls: stick, accel, reverse, left, right, drift, use), `stickDrive.js`,
  keyboard WASD/arrows, Space/Shift = drift, E = use. `main.js` `readInput()` feeds the game.
- **Cameras are already built (Phase 0b)** and carried into the fork: `cameraMath.js` (pure
  maths, every tuning number) and `cameraRig.js` (moves the real camera; `scene.updateCamera`
  just calls it). Five views (Chase default, Near, Far, Bumper, Top-down) plus hold-to-look-back,
  aspect-aware FOV, opening swoop, impact nudge, `snap()` after teleports, reduce-motion support.
  HUD camera pill (`btn-camera`) and a touch-only look-back pill (`btn-lookback`); keys `C`,
  `1` to `5`, hold `V`, mouse wheel; settings `cameraView`, `cameraDistance`, `fov`,
  `topDownNorthUp` with a Settings > Camera group; maps may set `followDistance`,
  `followHeight`, `cameraMinY`, `cameraBounds`; `Car.setFirstPerson()` hides the car for the
  Bumper view; `tools/test-camera.mjs` (102 checks). Section 3.9 is the design; the fork only
  adds per-mode view lists, track-aware look-ahead, the parking auto-blend and polish.
- **Also built in the original game (reuse in the fork):** look-around (`lookControls.js` + `rig.drag/look/endLook`:
  swipe or mouse drag orbits the camera and it eases back), the **CAM and BACK on-screen buttons** (touch
  controls the layout editor can move; defaults at the bottom centre, clear of the minimap, guarded by
  `tools/test-touch-layout.mjs`), **settings during play** (`ingameSettings.js`: the menu's settings panel is
  moved into an overlay; gear button and Esc; the car coasts while it is open), the Garage's **any-colour picker**
  (native `<input type=color>`, colours from peers sanitised with `safeCssColor`), and **ground zones**
  (`zoneAt` in `maps.js`, `Car.setSurface`, `waterFx.js`; water is x0.68 speed and x0.42 grip with a 2 m shore;
  `tools/test-surface.mjs`). Ground zones are exactly what the racing game needs for ice on the Snow Pass, mud and
  wet roads: add a `kind`, a speed and a grip to a zone.
- Settings: `settings.js` (validated, `localStorage`). Audio: `audio.js` + `soundManifest.js`
  (see `SOUND_GUIDE.md`). Multiplayer: `network.js` (Trystero/WebRTC).
- Boost pads exist but their **logic lives in `soccerGame.js`** (`_checkBoostPads`) and their
  visuals in `stadiumMap.js`. **Extract them before deleting those files** (Phase 1).
- Tests: `test-drive`, `test-maps`, `test-soccer`, `test-net`, `test-defaults`, `check-sounds`.

**What the fork removes** (Phase 1): Classic and Infection tag modes and everything that
only they use (chaser, tag radius, immunity, tag UI); the Soccer Stadium map and Car Soccer
(`soccerGame/Match/Layout`, `ballPhysics`, `stadiumMap`, ball camera, `test-soccer`).
**What it keeps:** Meadow Arena and Harbor Yard maps (reused as playground and mission
venues), abilities and item boxes (reused as the kart items), network (hidden until Phase 11).

---

## 3. Game design

### 3.1 Vision and pillars

| Pillar | Feels like | Session length | Core loop |
|---|---|---|---|
| **Race** | Mario Kart fun, Asphalt speed | 2 to 4 min | Pick cup and track, race 5 AI, drift for boosts, grab items, earn points and stars |
| **Missions** | Dr. Driving | 1 to 2 min | Short goal-driven drives (parking first), 1 to 3 stars each, quick retry |
| **Playground** | Arcade mini-games | 1 min | One-minute score or time challenges in open arenas |

Everything shares one car, one set of controls and one settings screen. Low-poly,
flat-shaded, pastel palette like the current game.

### 3.2 What we take from each reference

| From | Take | How it maps here |
|---|---|---|
| **Mario Kart** | Short readable tracks (45 to 60 s laps), 3 laps | Track spec in 3.5 |
| | Item boxes, items that depend on position (last place gets help) | Reuse `AbilityManager`; weighted item table (4.6) |
| | Mini-turbo drift boost (blue, orange, purple sparks) | Drift charge tiers (3.4), colours through `driftFx` |
| | AI that stays near you, difficulty tiers | Rubber-banded AI, 3 levels (4.5) |
| | Cups of 4 races with points 15-12-10-8-6-4 | Cup mode (3.6) |
| | Rocket start (gas at the right moment of the countdown) | Hold gas at "2" for a 0.8 s boost |
| **Asphalt** | Sense of speed: FOV kick, speed streaks, shake | Camera and particles (3.4); off when Reduce motion is on |
| | Nitro earned by drifting | Same system as the mini-turbo, plus boost pads |
| | Takedowns, jumps, car classes | Takedown bonus (Could), jump pads (Could), car handling table (App. A) |
| | Career with stars and unlocks | Progression (3.7) |
| | Auto-accelerate for phones | Setting `autoGas`, off by default (3.4) |
| **Dr. Driving** | Mission list with stars, tiny scenarios, instant retry | Missions hub (3.3) |
| | Parking as a skill test with tolerance and obstacles | Parking levels (3.3) |
| | Traffic dodging, fuel economy, delivery | Traffic Run, Smooth Driver, Delivery (3.3) |
| | Fuel/health as the constraint | Health bar and fuel bar in the mission HUD |

### 3.3 Modes

**Race (needs a track from 3.5)**
- **Time Trial**: 1 car, 3 laps, lap and split timer, ghost of your best lap, medals.
- **Grand Prix**: you + 5 AI, 3 laps, points, cups. Items on or off.
- **Item Race**: Grand Prix with item boxes (the Mario Kart one). Items on by default.
- **Single Race**: pick any unlocked track, laps 1/3/5, AI count 0 to 5, difficulty.

**Missions (Dr. Driving)**, shown as a grid of numbered level tiles with stars
- **Parking**, 10 levels, in a car-park built by `modes/parking.js` (the Harbor Yard
  can host some levels):
  forward bay (3), reverse bay (3), parallel (2), tight with obstacles (2).
  Rules: stop with the car centre within 0.5 u of the bay centre, heading within 10 degrees
  (front or back), speed under 0.6 u/s for 1 s. Bumping an obstacle costs a star.
  Stars: park / park without bumps / park under par time. Parking speed profile: top speed
  x0.4, finer steering; DRIFT is the handbrake; a bay glow and arrow guide you.
- **Traffic Run**: a looping road with lane-following traffic. Score is distance plus
  near-miss bonus; 3 hits and it is over.
- **Delivery**: drive through N markers on a map against a clock; cargo health drops on
  bumps and hard hits.
- **Smooth Driver** (Could): a fuel bar drains with throttle and braking; arrive before empty.

**Playground (the existing arenas)**
- **Drift Score** (Meadow Arena): score zone, points from drift angle x speed, combo chain, 60 s.
- **Cone Slalom** (Harbor Yard): weave a lane of cones, time + 1 s per cone hit.
- **Checkpoint Rush** (Meadow Arena): rings appear at random, +3 s each, until time is out.
- **Free Roam**: drive anywhere, no rules (also the test pad).

### 3.4 Driving feel (what makes it great)

- **Drift boost.** Hold DRIFT while steering (steer > 0.3, speed > 8). The charge fills: tier 1
  at 0.6 s (blue sparks), tier 2 at 1.2 s (orange), tier 3 at 2.0 s (purple). Releasing gives
  a boost of x1.25 for 0.7 / 1.1 / 1.6 s. Straightening out or braking cancels the charge.
- **Boost pads** on straights: x1.4 for 1.2 s, cooldown per pad (reuse the soccer logic).
- **Rocket start**: gas held when the countdown shows "2" gives a 0.8 s x1.3 boost.
- **Surfaces**: road 1.0, kerb 0.95, grass top speed x0.6 and grip x0.7, ice patches (snow
  track) grip x0.45. Barrier: pushes the car back, bleeds speed, small camera nudge.
- **Per-car handling** (Appendix A): `handling: { top, accel, grip, drift }` multipliers on
  each `cars.js` entry. The Aventador is the fastest and the least grippy. Garage shows the
  4 stats as small bars.
- **Speed feel**: FOV 64 to 78 with speed and boost, camera pulls back 15%, speed-streak
  particles at the screen edges above 80% of top speed, tiny shake on boost start.
  All of it off when Reduce motion is on.
- **Auto-gas** (setting, off by default): accelerates automatically; the accel button
  becomes brake/reverse. Keeps the Buttons layout the default.
- **USE button is contextual**: it uses your held item in Item Race and is hidden everywhere
  else. A small **Reset** HUD button and the `R` key respawn the car on the
  track (last checkpoint, facing forward, 1.5 s blink-invulnerable); in parking they restart
  the level.
- **Camera**: several views for phone and PC, see 3.9.

### 3.5 Tracks

All flat (no vertical physics) in v1. A track is **data**: a closed centreline spline, width
per point, and props. The road mesh, barriers, checkpoints, AI racing line, minimap and
thumbnail are all generated from it.

Targets: width 14 to 16 (4 cars across), min corner radius 18, lap 700 to 1000 u (40 to 55 s),
8 to 14 checkpoints taken in order, 2 to 4 boost pads, 6 to 8 item boxes in 2 or 3 rows,
one grid of 6 slots (2 wide, 8 u apart), one optional shortcut on tracks 3 and up.

| # | Track | Cup | Feel | Special |
|---|---|---|---|---|
| 1 | **Meadow Circuit** | Meadow | Green park, wide, two chicanes, one hairpin. Teaches drifting. | none |
| 2 | **Harbor Sprint** | Meadow | Dock roads around container stacks, 90 degree corners, narrow gaps. | container props from the Harbor map |
| 3 | **Sunny Coast** | Meadow | Long sweepers, palms, sea on one side. | boost-pad straight, first shortcut |
| 4 | **Neon Downtown** | City | Night streets, tight grid, hairpins. Fog and lit lamps. | none |
| 5 | **Desert Canyon** | City | Fast and wide, big sweepers, rocks. | sand shortcut with a boost reward |
| 6 | **Snow Pass** | City | Mountain switchbacks, pines. | ice patches (low grip) |

Every track also has a **Reverse** variant for free (reverse the point order and the
checkpoints), so 6 tracks give 12 races. Medal times (gold, silver, bronze) are measured
from the bot lap in Phase 3 (x1.00, x1.06, x1.14 of the bot's best).

### 3.6 Menu flow and UI (the "UI for other maps")

```
Home ── Race ───── Cups (Meadow, City) ── Track select ── Race options ── Race ── Results
     │                                    (cards)         (laps, AI, level, items)
     ├─ Missions ─ Level grid (stars) ── Mission ── Results (stars, retry, next)
     ├─ Playground ─ Venue cards (Drift Score, Slalom, Checkpoint Rush, Free Roam)
     ├─ Garage  (cars, paint, handling bars)       ← exists
     └─ Settings (volume, controls, auto-gas, reduce motion, edit layout) ← exists
```

- **Track card**: top-down thumbnail drawn from the spline onto a 2D canvas (no 3D cost),
  name, length, difficulty dots, best lap, medal, lock icon, Reverse toggle.
- **Race HUD**: position (1st/6), lap (2/3), lap time + best, minimap with all cars,
  speed, item slot (Item Race), drift-charge ring, Reset button, pause. Wrong-way warning.
- **Results**: finishing order with times, points (Grand Prix), stars, coins, Retry / Next /
  Menu. Keep the current mint/coral card style (`style.css`).
- Mission HUD: goal text, timer, stars preview, health or fuel bar.
- All new screens reuse the existing `.card`, `.segmented`, `.hud-pill` styles first.

### 3.7 Progression (local only, `localStorage`)

- **Coins** from races and missions. **Stars** from missions and races. Used to unlock
  **cups** (Meadow open, City needs 20 stars or 25 cup points) and mission levels (each needs
  the previous one finished). **All cars stay unlocked** (no gating, keeps it simple and
  free; the Aventador is the default). Coins can later buy paint colours (Could).
- Save: `apex-park:save:v1` = `{ bests, medals, stars, coins, cups, missions }`; ghosts
  under their own keys (a ghost is ~600 samples at 10 Hz, stored as a compact array).

### 3.8 Ambition tiers (cut line if chats run out)

| Tier | Contents | Release |
|---|---|---|
| **Must** | Phases 1 to 5: Time Trial, Grand Prix on 3 tracks, drift boost, AI, results | **v0.5** playable race game |
| **Should** | Phases 6 to 8: items, parking and missions, mini-games | **v1.0** all three pillars |
| **Could** | Phases 9 to 12: tracks 4 to 6, progression, multiplayer, polish | v1.5 |

### 3.9 Cameras (mobile and PC)

**Status: built and tested in the original game (Phase 0b).** The tables below are the design;
what is still open for the new game is in the Phase list (per-mode view lists, track-aware
look-ahead, parking auto-blend, finish orbit, gamepad).

**Principle.** One camera system, one set of views, two input paths. The view you see should
feel the same on a 19.5:9 phone, a 4:3 tablet, a 16:9 laptop and a 21:9 monitor. The camera
never needs a second render pass (no mirrors or picture-in-picture in v1).

**Views** (distances in world units; the car is ~3.4 long; starting values, tune on device)

| View | Position behind and above the car | Used for | Notes |
|---|---|---|---|
| **Chase** (default) | 7.2 back, 4.4 up, look-at height 0.6 | everything | today's camera; the safe all-rounder |
| **Near chase** | 5.2 back, 2.7 up, FOV +4 | racing | Asphalt feel, strongest sense of speed, needs more look-ahead |
| **Far chase** | 10.5 back, 7.5 up | beginners, small phones, mini-games, Item Race | sees corners and rivals early |
| **Bumper** | at the nose, 0.75 up, look 20 ahead, FOV +8 | racing, PC fans | own car hidden (and its name tag); no drift swing; wheel-level speed |
| **Top-down** | 16 to 22 up, pitch about 75 degrees, FOV 45 | parking, Drift Score, Free Roam | **rotating** (up = heading) by default, **north-up** optional |
| **Look back** (hold) | swings to the front of the car, 6 back, same height | racing, Item Race | blends in over 0.15 s, no toggle needed |
| **Finish orbit** | slow orbit round the winner | results | Could |

**Dynamic behaviour (chase family).** Distance grows 12% from standstill to top speed. The
look-at point moves ahead along the velocity by 0.12 s of travel (max 3 u) and leans 1.5 u
toward the inside of the corner (steer). Drift swing 0.3 stays. FOV +5 with speed, +5 on
boost. A barrier hit nudges the camera for 0.15 s. During the 3-2-1 countdown the camera
pushes in from 12 back to its view distance. After a **Reset** or respawn the camera
**snaps** to the car (no sweep across the map). Delta time is clamped to 0.05 s so tab
switches do not fling the camera. Smoothing stays `1 - exp(-k dt)` (frame-rate independent).

**Reduce motion** (existing setting) turns off FOV kick, roll, drift swing, shake, the push-in
and the look-ahead lean. Views still work.

**Per-device behaviour**

| | Mobile (touch, landscape only) | PC (keyboard + mouse, any window shape) |
|---|---|---|
| Switch view | camera pill in the HUD top row (tap cycles; shows the name for 1.2 s). It takes the slot of the removed ball-cam button | `C` cycles, `1` to `5` pick a view directly (by position in the mode's list) |
| Look back | optional 8th control in the layout editor (hold), hidden by default (Could) | hold `V` |
| Distance | Settings > Camera: Near / Normal / Far | same, plus mouse wheel steps it |
| Default FOV | auto, a little wider (small screen held close) | auto, a little narrower |
| Framing | HUD and thumbs sit in the bottom corners, so the car sits centred and the road ahead stays in the clear middle; keep the top row clear of the car | no overlay; the HUD is small |
| Extras | safe-area insets already used by the HUD | gamepad (right stick = look back, Y = cycle) and mouse-drag orbit in Free Roam are Could |

**Aspect-aware FOV.** The vertical FOV is not enough: tablets and ultrawides would see very
different widths (with a fixed 64 degrees vertical, 4:3 sees 80 degrees across and 21:9 sees
111). `fovForAspect(baseVFov, aspect)` keeps the horizontal FOV between 84 and 112 degrees and
only changes the vertical FOV when it must: below aspect 1.44 (4:3 becomes 68 degrees vertical)
or above 2.37 (32:9 becomes 45). Phones (20:9, 108 degrees) and 16:9 laptops (96) are left
alone. Recalculated on every resize. Verified figures; the test must reproduce them.

**Per-mode views** (the mode's `cameras` entry, see 4.2). The cycle button only offers these.

| Mode | Default | Also offered |
|---|---|---|
| Time Trial, Grand Prix, Single Race | Chase | Near chase, Far chase, Bumper |
| Item Race | Far chase | Chase, Near chase, Bumper (look back matters here) |
| Parking | Top-down (rotating) | Chase, Near chase. Auto-blends toward top-down below 3 u/s |
| Traffic Run | Near chase | Chase, Bumper |
| Delivery | Chase | Far chase, Top-down |
| Drift Score, Checkpoint Rush | Far chase | Top-down, Chase |
| Cone Slalom | Chase | Far chase, Top-down |
| Free Roam | Chase | all, including north-up Top-down |

**Settings keys** (validated like the others): `cameraView` (default `'chase'`; a mode's
default wins when its list does not include the saved view), `cameraDistance`
(`'near' | 'normal' | 'far'`, default `'normal'`), `fov` (`'auto'` or a number from 55 to 85,
default `'auto'`), `topDownNorthUp` (false). The Settings screen gets a **Camera** group
with the first three; a short FOV slider is the way both PC and phone players tune it.

**Occlusion.** No raycasts. Barriers are low (about 1.2 u); where a map has tall objects
(containers 2.3 u) the map sets `cameraMinY` (tallest nearby object + 1.5) and the existing
`cameraBounds` keeps the camera inside the walls.

**Code.** `cameraMath.js` (pure, Node-testable): `fovForAspect`, smoothing factor, chase
target pose, look-ahead, angle blending, top-down pose, look-back blend, bumper pose.
`cameraRig.js` (three.js): owns the camera, the views, settings, reduced motion, resize.
API: `setViews(list, defaultId)`, `cycle()`, `select(id)`, `setLookBack(bool)`,
`update(car, dt, ctx)`, `nudge(amount)`, `snap()`, `onChange(fn)`. `scene.js` calls the rig
instead of its own `updateCamera`. `tools/test-camera.mjs`: FOV for 4:3 (68.1 vertical),
16:9, 20:9, 21:9 (unchanged) and 32:9 (45.3); the same result at 30 and 144 fps; no NaN at speed 0; angle wrap; look-ahead clamp;
top-down pose directly above the car; bumper pose at the nose; `snap()` leaves no lag.

---

## 4. Technical design

### 4.1 Modules (new files in **bold**)

```
src/
  core: car.js carLibrary.js cars.js carPreview.js carAnimation.js driftFx.js particles.js
        audio.js soundManifest.js settings.js stickDrive.js touchControls.js display.js
        minimap.js network.js (hidden) abilities.js abilityModels.js
  game.js            slim rewrite: loop, cars, input, countdown, mode host (Phase 1)
  **modes/index.js**       registry { id -> mode } and the menu cards
  **modes/freeRoam.js, timeTrial.js, race.js, parking.js, trafficRun.js, delivery.js,
     driftScore.js, slalom.js, checkpointRush.js**
  **trackMath.js**         pure: sampling, nearest point, surface, walls, progress (Node-testable)
  **trackData.js**         the track definitions (plain objects)
  **trackBuilder.js**      three.js: road, kerbs, barriers, start line, props from a track
  **raceRules.js**         pure: laps, checkpoints, positions, points, wrong way
  **aiDriver.js**          pure: racing line follow, braking, skill, rubber band, stuck
  **driftBoost.js**        pure: charge tiers, boost grants
  **boostPads.js**         extracted from soccerGame.js, track-agnostic
  **parkingRules.js**      pure: bay check, stars
  **missionData.js**       parking levels, delivery routes
  **save.js**              progression save/load (validated)
  **cameraMath.js**        pure: FOV by aspect, chase/bumper/top-down poses, smoothing (Node-testable)
  **cameraRig.js**         three.js: views, cycle/select/look-back, snap, nudge (replaces scene.js updateCamera)
  **props.js**             GLB prop registry like cars.js, primitive fallbacks
  **ghost.js**             pure record/playback of position samples
tools/
  test-*.mjs  **test-track, test-race, test-ai, test-drift, test-parking, test-save, test-camera**
  **track-preview.mjs, track_preview.py, measure-track.mjs** (bot lap -> medal times)
```

### 4.2 Mode interface

```js
// modes/<id>.js
export default {
  id: 'timetrial', name: 'Time Trial', blurb: '...', group: 'race' | 'missions' | 'playground',
  setup(ctx),        // build scene bits, place cars, return nothing
  update(dt, ctx),   // rules each frame (physics stays in Game)
  hud(ctx),          // returns { position, lap, timer, goal, ... } for ui.js to show
  cameras: { views: ['chase', 'near', 'far', 'bumper'], default: 'chase' },  // see 3.9
  result(ctx),       // { rows, stars, coins } when finished
}
// ctx = { game, scene, cars, player, input, now, track?, level?, settings, finish(result), restart() }
```

`game.js` owns the loop, car creation (`buildCar`), physics step, countdown and the mode.
Modes never touch the DOM; `ui.js` draws what `hud()` returns.

### 4.3 Track data and `trackMath.js`

```js
{ id: 'meadow', name: 'Meadow Circuit', cup: 'meadow', laps: 3, theme: 'meadow',
  width: 15,                         // default; points may be [x, z, width]
  points: [[0,0], [60,0], ...],      // closed loop, metres, control points for Catmull-Rom
  start: { index: 0 }, checkpoints: 'auto',   // every ~90 u, or explicit indices
  boostPads: [{ at: 0.32 }], itemBoxes: [{ at: 0.2, lanes: 3 }],   // `at` = fraction of lap
  shortcuts: [], icePatches: [], props: [{ id: 'tree', at: 0.1, side: 1, offset: 12 }],
  medals: [ms, ms, ms] }
```

`trackMath.js` (no three.js): `sampleTrack(def, step = 2) -> Track` with arrays `x, z, heading,
curvature, width, cumulative`, `length`; `nearest(track, x, z, hintIndex) -> { i, t, lateral,
surface }` (windowed search around the hint, so it is O(1) per car per frame);
`constrainToTrack(track, pos, vel, radius, onImpact)`; `lapProgress(track, i, t)`;
`gridSlot(track, k, n)`; `reverseTrack(def)`; `checkTrack(def) -> { ok, problems[] }`
(min radius, self-clearance, lap length). The same `onImpact(speed)` callback as
`constrainToBounds`, so hit sounds and camera nudges keep working.

### 4.4 Race rules (`raceRules.js`)

State per car: `{ lap, nextCheckpoint, progress, finished, finishTime, bestLap, lastLapStart }`.
A checkpoint counts only if it is the next one (anti-shortcut). A lap counts when the finish
line is crossed forward with all checkpoints taken. Position = sort by
`lap + progress` descending. Wrong way: heading differs from track direction by more than
110 degrees for 1.5 s while speed > 5. Points table `[15,12,10,8,6,4]`.

### 4.5 AI (`aiDriver.js`)

`drive(state, track, skill, dt) -> { steer, throttle, drift, useItem }`.
Racing line = centreline plus an offset that cuts the inside of corners (offset = -k x
curvature, clamped to +-30% of width). Look-ahead = 6 + 0.45 x speed. Target speed from
curvature ahead: `v = sqrt(aLat / |curv|)` with `aLat` around 22, so R=18 gives about 20 u/s;
brake if faster. Skill: `Easy 0.88 / Normal 0.95 / Hard 1.0` of the car's top speed, with a
smooth lateral wander of +-1.2 u and a 0.25 s reaction delay. **Rubber band**: if an AI is more
than 40 u ahead of the player it eases to 95%; if more than 40 u behind it rises to 106%
(Easy never rises). Stuck for 2 s: reverse, then reset to the line. Uses items when someone
is ahead within range, or after a random delay.

### 4.6 Item table (Item Race), by position

| Position | boost | shield | oilslick | homingshot | shockwave |
|---|---|---|---|---|---|
| 1st to 2nd | 15 | 35 | 40 | 5 | 5 |
| 3rd to 4th | 30 | 25 | 20 | 15 | 10 |
| 5th to 6th | 40 | 10 | 5 | 30 | 15 |

(Weights, not percentages. Tune after play.)

### 4.7 Verification toolkit

- `node tools/track-preview.mjs <id> && python3 tools/track_preview.py <id>` writes
  `out/track-<id>.png` (road, width, checkpoints, grid, pads, boxes, racing line, numbers).
  Open it and look.
- `node tools/measure-track.mjs <id>` drives the AI bot one clean lap with the real `Car`
  physics, prints lap time, top speed, time on grass and wall hits, and suggests medal times.
  Fail the test if the bot leaves the road for more than 2% of the lap.
- `node tools/smoke.mjs [filter]` boots the game and plays it (Practice on every map, host +
  friend in every mode, camera controls). **Add a scenario for every new mode and map** in the
  `SCENARIOS` list; each one must start, draw frames and report no errors.
- `node tools/test-wiring.mjs` (static): imports, methods called across classes, HTML ids, every map
  registered everywhere and no hand-written map lists.
- `node tools/preview-map.mjs <map>` + `tools/scene_preview.py`: a software renderer that draws real
  GLB geometry and textures with three.js's lighting maths. Reuse it for race tracks (feed it the
  track mesh and prop instances) instead of writing another viewer; keep the light numbers in one
  shared constant like `GROVE_LIGHT` so the preview and the game agree.
- `?debug` overlay in the game shows track index, lateral offset, surface, next checkpoint,
  lap, speed, drift charge, and AI target.

---

## 5. Phases

Each phase lists **Steps**, **Tests**, **Done when** and the **Phone test**. `[A]` and `[B]`
are safe stopping points.

### Phase 0 — Defaults and plan (DONE)

Aventador default, Buttons default, procedural cars removed, settings migrated to v2,
`test-defaults.mjs`. Nothing to do.

### Phase 0b — Camera views in the original game (DONE)

Built in the original Drift Tag Arena, so the fork inherits it: `cameraMath.js`, `cameraRig.js`,
`tools/test-camera.mjs`, the camera and look-back HUD pills, Settings > Camera, keys and wheel,
`Car.setFirstPerson`, `scene.snapCamera`, `harbor` camera floor, soccer kickoff snap. Car
Soccer offers Chase, Far, Top-down (and the ball cam works in all three). Nothing to do except
carry it over in Phase 1.

### Phase 0c — Nature-pack maps in the original game (first map DONE)

The **Autumn Grove** (map id `grove`) is built, tested and in the game. Everything about the
pack, the optimiser, the lessons and how to add another map is in `NATURE_PACK_NOTES.md`. The
other maps (Pine Forest, Palm Beach, Dead Woods) are optional and need the pack zip again.
Reusable for the racing game: `natureProps.js` (props as instances), the optimised pack, the
sky/ground/leaf techniques in `autumnMap.js`, and `tools/scene_preview.py`.

### Phase 1 — Fork, strip, shell and map UI

*Goal: a clean new project that boots to a new menu and drives on the Meadow Arena.*

1. Copy `car-tag-game/` to `apex-park/`. Rename the title, manifest, README header and
   storage keys to `apex-park:` (drop the old-key migration in `settings.js`).
2. **[A] Extract before deleting.** Read `game.js`, `soccerGame.js`, `stadiumMap.js`. Write
   `boostPads.js` (track-agnostic: `{ x, z, radius, mult, ms, cooldown }`, check function,
   visuals) from the soccer pad code. Write down in the Decisions log what in `game.js` you
   keep: car building, loop, input, countdown, item boxes plus abilities, effects hooks.
3. **Delete** `soccerGame.js soccerMatch.js soccerLayout.js ballPhysics.js stadiumMap.js
   tools/test-soccer.mjs`; the Stadium entries in `maps.js`, `scene.js` `MAP_BUILDERS`,
   `settings.js` (`mode` list, `ballCam`), HUD ball-cam button, the `B` key, help text, and
   the matching CSS and `index.html` blocks (grep `soccer`, `ballcam`, `stadium`, `goal`).
4. **Rewrite `game.js` slim** with the mode host from 4.2 (tag logic is not carried over:
   no chaser, no tag radius, no infection). Keep item boxes and abilities wired but only
   active when a mode asks for them. Hide Create/Join room UI (keep `network.js`, unused).
5. **[B] Shell UI.** New Home with cards: Race, Missions, Playground, Garage, Settings. Build
   the mode registry (`modes/index.js`) and a generic **card-grid screen** (used for cups,
   tracks, levels, venues). Add `modes/freeRoam.js` (Meadow Arena and Harbor Yard) so the
   Playground > Free Roam path works end to end. Race and Missions open grids that show
   "coming soon" tiles for now. Adjust `maps.js`/`test-maps.mjs` for two maps.
6. Add a **Reset** HUD button and `R` key (respawn at the spawn point for now).
   **Cameras (already built, Phase 0b):** keep `cameraMath.js`, `cameraRig.js`,
   `tools/test-camera.mjs` and the HUD pills. Remove only what belongs to soccer: the
   `ballTarget` path in `cameraRig.update` (and its test), `SOCCER_VIEWS` and the soccer
   `snapCamera()` call. Replace `TAG_VIEWS` in `game.js` with the mode's `cameras` entry
   (4.2): `modes/freeRoam.js` offers all five views. The camera pill sits where the ball-cam
   pill was; delete the ball-cam button and its CSS, and keep the `btn-camera` and
   `btn-lookback` pills. Reset (`R`, the HUD button) must call `scene.snapCamera()`.
7. Update `README.md` and this file's Status.

*Tests:* update `SCENARIOS` in `tools/smoke.mjs` (and `smoke-run.mjs` if the menu ids change): drop the
soccer, stadium and infection scenarios, add Free Roam on both maps, keep the camera scenario.
`test-wiring` and `smoke` must pass. `test-maps`, `test-drive`, `test-net`, `test-defaults` pass (update for the renamed
keys); `check-sounds` still runs; add a grep test that no file mentions `soccer`, `chaser`
or `infection` (except README history).
*Done when:* the game boots, the Home cards work, Free Roam drives the Aventador on both
maps, Reset works, nothing refers to tag or the stadium.
*Phone test:* menu fits a 568x320 screen; Buttons layout shows; Free Roam drives; Reset
respawns without the camera sweeping; the camera pill cycles all five views; the view looks
right in landscape on your phone. *PC test (if you have one):* `C`, `1` to `3` and the wheel
work, and resizing the window keeps a sensible view.

### Phase 2 — Track engine and Track 1

*Goal: a generated, drivable closed track with walls and surfaces.*

1. **[A] Tests first.** `tools/test-track.mjs` with a hand-made oval and a figure-8: sample
   length, `nearest` (including hint windowing and loop wrap), lateral sign, surface classes,
   `constrainToTrack` (pushes back, reports impact), `gridSlot`, `reverseTrack`, `checkTrack`
   catching a too-tight corner and a self-overlap.
2. Write `trackMath.js` until it passes. Then `trackData.js` with **Meadow Circuit**.
3. `tools/track-preview.mjs` + `track_preview.py`. Draw the track, **view the PNG, iterate**
   the control points until the shape is fun (two chicanes, one hairpin, a long straight).
4. **[B] `trackBuilder.js`**: one merged road mesh (generated canvas texture: asphalt with
   dashed centre line), kerb strips on corners (red/white), barrier wall (merged boxes),
   start line + gantry, grass ground, fog and sky to match Meadow. Return `{ group,
   colliders, boostPads, itemBoxes, spawnPoint }` using the same fields a map builder sets.
5. Register tracks as a scene type in `scene.js` (`MAP_BUILDERS` accepts a track id), use
   `constrainToTrack` for walls and surface multipliers in `car.js` (`car.surface`: road,
   kerb, grass; apply to max speed and grip). Camera follow height/distance for the track.
6. Minimap draws the spline. Add the `?debug` track overlay.
7. **Camera on tracks (3.9):** chase look-ahead uses the track's curvature ahead as well as
   the velocity, so corners show early; set `cameraMinY` per theme; the countdown push-in.

*Tests:* `test-track`, `measure-track` (bot stays on road >98%).
*Done when:* `test-track` passes, the PNG looks right, the car drives a lap, bumps the
barrier and slows on grass.
*Phone test:* the track reads clearly at speed; walls do not trap the car; grass slows you.

### Phase 3 — Time Trial, race rules, track select UI

1. **[A] Tests first:** `test-race.mjs` (checkpoint order, shortcut rejected, lap counted,
   best lap, positions with laps and progress ties, wrong-way timer, points table). Write
   `raceRules.js`.
2. `modes/timeTrial.js`: 3-2-1 countdown (reuse), rocket start placeholder hook, lap and
   split timer, wrong-way hint, Reset to last checkpoint, finish, results card.
3. `ghost.js` (record at 10 Hz, play back as a translucent copy of the same car); save the
   best lap and its ghost via `save.js` (write `test-save.mjs`: validation, corrupt data).
4. `tools/measure-track.mjs` produces medal times; store them in `trackData.js`.
5. **[B] Track select UI**: Race > Cups > Track cards with 2D thumbnails, best lap, medal,
   Reverse toggle, Race options (laps). Results screen with Retry / Next / Menu.
6. Race HUD: lap, lap time, best, minimap, speed, Reset, wrong-way banner.

*Done when:* a clean 3-lap Time Trial records the best lap, shows the medal, and the ghost
replays it on the next run.
*Phone test:* thumbnails look right, Reverse works, ghost follows the same line.

### Phase 4 — Feel: drift boost, speed, handling, boost pads

1. **[A] Tests first:** `test-drift.mjs` for `driftBoost.js` (tier timings, cancel on
   straighten or brake, boost grants, no charge below speed 8).
2. Add `car.addSpeedBoost(mult, ms)` (several boosts do not stack; the strongest wins),
   wire drift boost, boost pads (from `boostPads.js`) and the rocket start.
3. `driftFx.js` spark colours by tier; a small charge ring in the HUD.
4. **[B] Per-car handling**: add `handling` to every `cars.js` entry (Appendix A), apply in
   `car.js`, show the 4 bars in the Garage. Add the `autoGas` setting (off by default).
5. Speed feel: FOV, camera distance, speed streak particles, boost shake; all gated by
   Reduce motion. The Bumper view, Look back and the impact nudge already exist (Phase 0b);
   here only tune them on a track: Near chase and Bumper need a bigger look-ahead at 40 u/s
   boosts, so re-check `LOOK_AHEAD_*` and the FOV kick against the faster boost values.
6. Re-run `measure-track` for Track 1 (times change) and refresh medals.

*Done when:* all tests pass and a lap with good drifting is clearly faster than one without.
*Phone test:* drifting feels rewarding on Buttons; boost sparks show the tier; the Aventador
feels fast and slidey, the Hatchback nimble; Near chase and Bumper feel fast but still let you
see the corner.

### Phase 5 — Grand Prix: AI, grid, positions, cups  (**v0.5**)

1. **[A] Tests first:** `test-ai.mjs`: a bot completes every track with the real `Car`
   physics within 110% of the measured lap, never leaves the road for more than 2%, takes
   corners without hitting walls on Normal, gets unstuck, rubber band stays within 94 to
   106%. Write `aiDriver.js`.
2. `modes/race.js`: grid of 6 at the start, countdown, AI cars (random cars, colours),
   positions HUD, lap counter, finish order, Easy/Normal/Hard, light rubber banding.
3. Car-to-car collision (reuse the existing bump) so AI and player jostle, with the bump
   cooldown already in the project.
4. **[B] Grand Prix and cups**: Meadow Cup (tracks 1 to 3; until Phase 9 the third race is
   Meadow Circuit in Reverse), points table, cup standings screen, trophy (text) and save.
5. **Track 2 "Harbor Sprint"**: author it with the preview workflow and add container
   props reusing the Harbor builder's container code.

*Done when:* a full cup can be raced and saved; positions and points are correct.
*Phone test:* AI is beatable on Easy, tight on Hard; no car gets stuck for long; the cup flow
is clear. **Release v0.5.**

### Phase 6 — Item Race (the Mario Kart one)

1. **[A]** Item boxes along the track (`itemBoxes` in track data, rows of 3), item slot in the
   HUD, USE button uses the held item, weighted table from 4.6 by position.
2. AI uses items (4.5). Oil slick and shockwave must not affect the user who dropped them
   for 0.5 s. Shield and boost reuse the existing effects.
3. **[B]** Item toggle in Race options, item icons in the HUD, a short sound for pickup and use
   (see `SOUND_GUIDE.md` for slots), balance pass with `measure-track`.

*Done when:* items spawn, are weighted by position, and the AI uses them.
*Phone test:* USE is easy to hit on Buttons; last place gets help; nothing feels unfair.

### Phase 7 — Missions: Parking first (Dr. Driving)

1. **[A] Tests first:** `test-parking.mjs` for `parkingRules.js`: centre tolerance, heading
   tolerance (both directions), stop timer, bump counting, stars by par time.
2. `missionData.js` with 10 parking levels; `modes/parking.js`: a lot builder (bay markings,
   cones, kerbs, parked GLB cars as obstacles via `resolveColliders`), the parking speed
   profile, DRIFT as handbrake, a bay glow and arrow, restart. **Camera (3.9, part 3):** Top-down already exists;
   make it the parking default via the mode's `cameras` entry and add the auto-blend from
   chase toward top-down below 3 u/s (a blend value in `cameraRig`, tested in `test-camera`).
3. **[B]** Missions screen (level grid with stars and locks), results card with stars, save.
4. **Traffic Run**: looping road (use a track), lane-following traffic AI (reuse
   `aiDriver` with a lane offset and a fixed speed), health 3, score by distance and near
   misses. **Delivery** on the Harbor Yard: markers, clock, cargo health.

*Done when:* 10 parking levels give 1 to 3 stars and unlock in order; Traffic Run and Delivery
are playable.
*Phone test:* parking is precise at low speed; the handbrake stops cleanly; the bay is easy
to see; restart is instant.

### Phase 8 — Playground mini-games

1. **Drift Score** (Meadow Arena): zone, scoring from drift angle x speed, combo, 60 s.
2. **Cone Slalom** (Harbor Yard): cone lane, penalty per hit, time.
3. **Checkpoint Rush** (Meadow Arena): rings, +3 s each.
4. Per-mode camera lists from 3.9 (Far chase default for Drift Score and Checkpoint Rush).
   Venue cards in Playground, results with best score saved. Each mode is one file on the
   shared pieces; put the scoring rules in a pure module with a test.

*Done when:* all three modes run, end, and save a best. **Release v1.0** (all pillars).

### Phase 9 — Tracks 3 to 6, props, scenery

1. **`props.js`** registry (GLB with primitive fallbacks): cones, tyre stacks, trees, palms,
   pines, rocks, lamps, signs, grandstand, containers. Instance repeated props.
2. Author **Sunny Coast, Neon Downtown, Desert Canyon, Snow Pass** one by one with the
   preview + `measure-track` loop; themes: sky, fog, ground colour, lamps glow (night),
   ice patches (grip x0.45), shortcuts.
3. Cup 2 "City Cup"; Meadow Cup now uses the real Track 3.

*Done when:* 6 tracks pass `checkTrack`, the bot test and look right in the previews.

### Phase 10 — Progression and polish

camera polish (3.9, part 4: finish orbit, gamepad as Could), `save.js` coins,
stars, unlocks (cups, mission order), a profile card on Home, results
polish, a first-run tutorial hint ("hold DRIFT in corners"), sound pass, achievements text
(Could), paint purchases (Could).

### Phase 11 — Multiplayer (optional)

Share ghosts first (export/import a short code). Then live races over `network.js`: only
position snapshots are shared; each player's own checkpoints decide their laps; the host
starts the countdown. Re-enable the Create/Join UI.

### Phase 12 — Ship

Performance pass (draw calls, triangles, memory, loading screen), PWA icons and manifest,
credits for every GLB (keep the existing credits table), README, final test sweep.

---

### 5.1 Hand-off protocol (end of every chat)

1. Run all `tools/test-*.mjs`, `check-sounds`, **`node tools/test-wiring.mjs` and
   `node tools/smoke.mjs`**; fix or note failures. Never hand back a project that does not
   pass the smoke test.
2. Update section 6 (Status: mark phase, set NEXT, list known issues) and section 7 (Decisions).
3. Zip the whole project folder with the same root name; present the zip and this file.
4. Reply in under 15 lines: done, not done, phone test checklist, the next step. Do not
   paste code.

## 6. Status

| Phase | What | State |
|---|---|---|
| 0 | Defaults, GLB-only cars, plan | **Done** |
| 0b | Camera views (5 views, look-back, PC and phone controls) in the original game | **Done** |
| 0c | Nature-pack maps in the original game: **Autumn Grove done**; Pine Forest, Palm Beach, Dead Woods optional (`NATURE_PACK_NOTES.md`) | **Done** (first map) |
| 1 | Fork, strip tag and stadium, shell, map UI | **NEXT** |
| 2 | Track engine + Track 1 | |
| 3 | Time Trial, rules, ghost, track select | |
| 4 | Drift boost, handling, speed feel | |
| 5 | Grand Prix, AI, cups (v0.5) | |
| 6 | Item Race | |
| 7 | Missions: parking, traffic, delivery | |
| 8 | Playground mini-games (v1.0) | |
| 9 | Tracks 3 to 6, props | |
| 10 | Progression, polish | |
| 11 | Multiplayer (optional) | |
| 12 | Ship | |

**Known issues:** none yet.
**Next step:** Phase 1 step 1 (or more nature maps first, if the user asks).

## 7. Decisions log

- Fork instead of extending; keep abilities and item boxes (they are the Mario items);
  keep Meadow Arena and Harbor Yard as playground and mission venues; remove tag and stadium.
- Tracks are generated from a spline, with GLB props; flat in v1.
- All cars unlocked; progression gates cups and mission levels only.
- USE is contextual; Reset is its own HUD button and `R`.
- `autoGas` is a setting, off by default, so Buttons stays the default scheme.
- The Autumn Grove is the **default map** (`DEFAULT_MAP`; settings v3 forgets an old saved map choice so existing
  players get it too, keeping their car, controls and name) and its minimap is a picture of the map from above
  (`minimapBackdrop`, `tools/preview-map.mjs --minimap`, tested by `test-minimap` and `test-autumn`). **For the racing
  game:** track-select cards and the track minimap can be made the same way (ortho render of the track mesh and props,
  exact pixel = world position, a fingerprint test so a picture can never go stale) instead of drawing thumbnails by hand.
- The user asked for a lake you can drive through (slower, slippery, not stopped), any paint colour (only if cheap:
  the native colour input), look-around by swipe and mouse, settings during play, and a movable camera button;
  all built in the original game and tested (`test-surface`, `test-camera`, `test-touch-layout`, smoke scenarios).
- Cameras: one rig with views (Chase default, Near, Far, Bumper, Top-down, hold-to-look-back),
  one input path per device (camera pill on touch, `C`/`1`-`4`/`V`/wheel on PC), aspect-aware
  FOV, per-mode view lists, no extra render passes. The camera pill reuses the removed
  ball-cam slot. See 3.9. Built in Phase 0b. A manual FOV setting is used exactly as chosen;
  only Auto fits the screen shape (so the slider is never silently clamped). The number keys
  pick by position in the mode's list (1 to 5 in the full list).
- Three.js lights are physically scaled (diffuse is albedo x intensity / pi): new maps use light
  intensities around 2, and are judged with `tools/preview-map.mjs`, which uses the same maths.
- Maps are registered through `maps.js` only (`isMapId`); a second hand-written list once made a new
  map impossible to pick. `test-wiring.mjs` guards it.
- A regression that stopped the game starting (a method removed by a careless block edit)
  led to `tools/test-wiring.mjs` and `tools/smoke.mjs`; both are now part of every hand-off.
- Verification without a browser: pure Node modules, bot laps with the real `Car` physics,
  PNG previews through Pillow, `?debug` overlay, and a phone checklist for the user.

**Graphics overhaul, Phase 0 (25 Dec 2026):** order is fixes, colour/lighting, soft shadows, PBR, procedural models, refractive water.
Done: merged car meshes per material, instanced Mud Pit walls/tyres/towers, Mud Pit trees batched in halves, Mud Pit car shadows,
texture disposal, Graphics setting (Low/Medium/High caps pixel ratio at 1/1.25/1.5; touch devices start on Medium),
`tools/measure-look.py`. Still open: real-time shadows (rule 7), keeping Stadium, lowest target phone.

**Graphics overhaul, Phase 1 (26 Dec 2026):** neutral tone mapping, per-map light strength and world brightness in `src/look.js`,
a little self-light on car paint, dark garage pedestal, clearer UI text. Typical car contrast improved on all eight maps but
reaches 2:1 only on Forest and Mud Pit; going darker made the maps muddy. Fog colours, light colours and sun directions unchanged.
Next: Phase 2, soft shadows (needs rule 7 changed).

**Graphics overhaul, Phase 2 (26 Dec 2026):** `src/shadows.js`: one sun shadow (PCF, 1024 Medium / 2048 High) following your car,
cast by a simple hull per car; soft patches under cars and obstacles on all levels; Speedway/Pass kit pieces now lit.
Trees do not cast real shadows (too costly); Forest, Mountain Pass and Mud Pit trees have no patches yet.
Next: Phase 3, PBR materials.

**Graphics overhaul, Phase 3 (26 Dec 2026):** `src/materials.js`: physically based cars (clearcoat paint on High) and ground on
Medium/High, surface maps generated in code (256/512), sky reflections per map. Low keeps Lambert with the old detail shader.
Paint metalness 0.05 (not the planned 0.2, which dulled colours). Stadium pitch is now lit. A Graphics change applies from the
next game. Not yet checked on a phone. Next: Phase 4, procedural modelling.

**Graphics overhaul, Phase 4 (26 Dec 2026):** `src/procgen.js` (seeded, visual only, colliders unchanged): Meadow and Harbor trees,
Meadow rocks, pebbles and reeds round the Grove lake, a lattice start gate on Forest, Mountain Pass and Speedway, ribs on Harbor
containers. Not done: bevelled quay, fences and kerbs. Next: Phase 5, refractive water.

**Graphics overhaul, Phase 5 (26 Dec 2026):** `src/water.js` refractive water shader (no second render) on the Grove lake,
Harbor sea and Mountain Pass lake: bed seen through moving waves, depth colour, sky reflection, sun glint, foam (Medium/High).
Grove driving surface unchanged; depth is faked. Waves stop with Reduce camera motion. Submerged cars are not bent.
All planned phases done. Open: phone testing, Speedway at 152 draw calls.

**Race stunts (26 Dec 2026):** `src/stunts.js` (test: `tools/test-stunts.mjs`): gravity and suspension, three ramps per race track
(blue = barrel roll, clean jumps give boost), wrecks on hits of 13 m/s or more, rain and grip 0.4 on Forest, a pond off its
sharpest corner that sinks the car and returns it to the road. No network changes. Waiting: shortcuts and a new skills map.

**Race update (26 Dec 2026):** barriers open between road and water (Mountain Pass lake, Forest pond), near side only; five side
ramps per track, middle clear; Asphalt-style nitro (button or N: tap, tap again for Perfect, double tap on a full bar for
Shockwave); no steering or braking to speak of in the air; grip Forest 0.22, Pass soil 0.35 / mud 0.2, Mud Pit 0.3 / 0.18.
Open: bots have no nitro, nitro is not synced to other players, optimization pass, shortcuts and new map.

**Tilt and bug fixes (27 Dec 2026):** `src/tilt.js`, a fourth control scheme "Tilt" (turn the phone like a wheel, automatic
gas, BRAKE button; full lock at 25 degrees). Fixed: clipping a ramp's side could throw a car about 40 m up (ramps are now solid
from the side and back); the nitro tap was silent. Known: the Mountain Pass lake is outside a hairpin, so not braking sinks you.

**Optimization pass (27 Dec 2026):** Medium/Low share one material for unpainted car parts and join the rear wheels; the painted
shell casts the shadow; trees and flowers thinned (Medium 60%, Low 35%) and batched in halves; ramps are one mesh; ground
textures built before the race. Worst-case draw calls, 8 cars, Medium: Grove 126, Meadow 93, Harbor 158, Stadium 106,
Speedway 177, Forest 145, Pass 192, Mud Pit 153. Still open: Harbor ribs per container, track barriers, phone testing.

**Stunts round 2 (27 Dec 2026):** Forest is a constant drift (surface `drift: true`). Ramp jumps clear the barriers; off the
road you have 4 s to get back. Ramp crashes: side or back at speed, barrel ramp too slow, crooked landing, landing on the
barrier. Long-body contact (`src/contact.js`) for hits and tags, with takedowns in races. Steel ramp model
(`tools/make-ramp.py` -> `assets/models/ramp.glb`). "Close-up" camera (key 6). Smoke test now measures the look-around
camera relative to the car. Still open: two-player testing, Speedway/Pass draw calls, shortcuts and new map.

**Stadium bots (28 Dec 2026):** `src/soccerBots.js`: Stadium practice in Car Soccer is now 2 v 2 (one team-mate, two rivals,
free play with no clock). Classic and Infection practice on the Stadium use the tag bots instead of the ball pitch.
Online rooms are unchanged.

## 8. Appendix A — handling starting values (multipliers, tune after play)

| Car | top | accel | grip | drift |
|---|---|---|---|---|
| Hatchback | 0.86 | 1.05 | 1.10 | 1.00 |
| Sedan | 0.92 | 0.98 | 1.05 | 1.00 |
| City Taxi | 0.92 | 1.00 | 1.00 | 1.00 |
| SUV | 0.95 | 0.90 | 0.95 | 0.95 |
| Fastback | 1.00 | 1.00 | 1.00 | 1.00 |
| Street Racer | 1.05 | 1.05 | 0.98 | 1.05 |
| RX-7 | 1.06 | 1.05 | 1.00 | 1.10 |
| Dominus | 1.08 | 1.10 | 0.95 | 1.05 |
| Aventador (default) | 1.12 | 1.08 | 0.90 | 1.00 |
| Police Cruiser | 1.04 | 1.04 | 1.00 | 1.00 |

AI cars pick randomly from this list; the table keeps the spread to about 25%, and AI skill
tiers (4.5) do the rest, so the Aventador is fastest but not unbeatable.

---

## Chat starter (paste this at the start of each new chat)

> Continue the **Apex Park** game. I attached the project zip; it contains
> `MASTER_PROMPT.md`. Read sections 1, 2 and 4 and the phase marked **NEXT** in the Status
> table, then do that phase end to end yourself. Do not ask me anything the file already
> answers. Write tests first where the logic runs in Node, run every `tools/test-*.mjs`,
> check tracks with the preview PNGs, update Status and Decisions, and give me back the zip
> plus a short phone test checklist.
