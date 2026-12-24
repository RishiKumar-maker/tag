# Drift Tag Arena

A cozy low-poly 3D multiplayer car tag game. No server, no build step, no
npm install required to run it — just static files you can deploy straight
to GitHub Pages.

## Play

- **WASD** or **Arrow keys** — drive
- **Space** or **Shift** — drift (hold it while turning)
- One player creates a room and shares the invite link/code; friends open
  it and join. 2–8 players works best.
- Three modes: **Classic** (one chaser, tag passes on), **Infection**
  (tagged players join the chase, last survivor wins) and **Car Soccer**
  (below). The host picks the mode each round from the lobby.
- **Tagging works from both sides.** Any touch between a chaser and a runner
  passes the chase to the runner, whether the chaser drove into the runner or
  the runner drove into the chaser. A freshly tagged chaser is immune for a
  moment, and a shielded runner can't be tagged either way. If two runners
  touch the chaser in the same instant, every screen keeps the earlier tag
  (then the lower id), so the results always agree.
- **Car Soccer**: two teams (Coral and Sky, assigned at random and kept
  balanced) drive a big ball into the other team's goal on the Soccer
  Stadium. A goal counts as soon as the ball's centre is over the goal line,
  however gently it got there. Three minutes, then sudden-death overtime if it's level; each
  goal is followed by a celebration and a 3-2-1 kickoff where everyone
  returns to their half. Cars are painted in their team colour with a team
  ring, and a scoreboard shows the score, the clock and which team is
  yours. There's a **ball cam** (button in the HUD or the `B` key; on by
  default) that swings the camera to keep the ball in view. Mint **boost
  pads** around the pitch give a short speed burst and recharge after six
  seconds. No power-ups or tagging in this mode. The ball rolls on the
  ground: this is a flat drive-around game, so there are no jumps or
  aerials. The results screen shows the winning team first, with goals
  (and own goals) per player. **Practice Solo on the Stadium** is a
  training pitch: you, the ball and both goals. There is no opponent, so a
  goal in either net counts for you (only your score shows), and the ball is
  re-spotted after each.
- **Four maps.** The host picks one in the lobby (every player loads the
  host's choice with the round; Car Soccer forces the Stadium):
  - **Meadow Arena**: a wide-open round field with trees and rocks. Big,
    sweeping drifts.
  - **Harbor Yard**: a golden-hour container port, 96 x 68 with a
    rectangular boundary. Sixteen shipping containers make lanes and tight
    slots (all at least 4.75 wide) around a central roundabout, with cranes,
    a moored ship, lamps and barrels for scenery. It's mirror-symmetric, so
    neither end favours the chaser. Built for cutting corners and flicking
    drifts through gaps.
  - **Autumn Grove** (the default map: it is what you get until you pick another, and
    what an unknown map falls back to): a golden-hour forest clearing (92 m across) built from
    the Ultimate Stylized Nature Pack. A giant maple stands in the middle
    where everyone starts; twenty more trees (copper maples to the west,
    golden birches to the east, a mixed side to the south), boulders are the
    obstacles, and a lake you can drive straight through (slower and slidier)
    sits to the south-west, with winding dirt trails and item boxes along the
    main loop. A wall of forest surrounds it, the sky is a warm gradient,
    leaves drift down, the canopy sways in the wind (Reduce camera motion
    freezes all of it) and trees cast soft shadows. Every gap between
    obstacles is wide enough to drive through, checked by
    `tools/test-autumn.mjs`.
  - **Soccer Stadium**: a floodlit 104 x 64 pitch with rounded corners, a
    goal at each end (framed in its team's colour), stands with a crowd,
    floodlight towers and eight boost pads. Home of Car Soccer, but tag
    modes can be played here too (a big open pitch, no items).
- **Practice Solo**, on the menu screen, drops you straight into a map of
  your choice alone, no room or second player needed. No timer, no chaser,
  just the map and your car. Good for testing drift feel or your
  connection/specs before inviting anyone. The minimap is there in Practice too, so you can see where you are on the map.
- A **How to Play** button on the menu and lobby screens opens an in-game
  reference for controls, tag rules, and what each ability does — so new
  players don't need to read this file to get going.
- **Pick your car** on the menu screen — a live rotating preview with
  arrows to cycle through it. Every car is a GLB model, and you start in the
  Lamborghini Aventador. Your choice applies whether you create, join, or practice.
- The **chaser drives faster** than everyone else (top speed and
  acceleration both boosted) — it passes to whoever is "it" automatically,
  in both Classic and Infection.
- A **speedometer** in the bottom-left HUD shows your live speed, always
  relative to your own current top speed (so it still reads sensibly
  whether or not you're currently boosted as the chaser).
- Every car shows a **name tag** floating above it, so you can tell who's
  who at a glance without checking the minimap.
- **Menu: Home, Garage, Settings.** Home has your name, the mode and map
  chips (Classic / Infection / Car Soccer; Meadow / Harbor / Stadium),
  Create room, Join with a code, and Practice. **Garage** is your car and
  paint: 10 GLB cars, the Aventador (the default, always listed first), the
  Police Cruiser, Hatchback, Sedan, City Taxi, SUV, Fastback, Street Racer,
  RX-7 and Dominus. The list is
  data-driven: see `CAR_GUIDE.md` for adding more. Every car takes your paint
  colour on its body panels; glass, trim, lights and tyres keep their look. **Settings** (also in a game: the gear at the top, or Esc) has music and effects volume, the touch control
  scheme, camera (view, distance, field of view), ball camera, reduce camera
  motion and stay-in-fullscreen. Everything
  you choose is remembered on the device.
- **Phones and tablets are landscape-only and fullscreen.** A touch device
  opens on a "Tap to play" screen: that tap goes fullscreen, locks the
  orientation to landscape (where the browser allows it) and starts audio;
  held upright, you only see "Turn your phone sideways". If fullscreen is
  left, your next tap quietly re-enters it (unless you left with the
  fullscreen button, or turned "Stay in fullscreen" off). iPhone Safari has
  no fullscreen API for web pages, so on iPhone use Share -> Add to Home
  Screen: the included web manifest then launches the game fullscreen.
- **Touch controls** come in three schemes (Settings or the layout editor):
  **Buttons** (arrows, the default), **Joystick** (a round stick steers and
  drives; the other thumb drifts) and **Joystick + pedals** (the stick only
  steers; GAS and BRAKE are buttons). Joystick steering and throttle are analog.
  - **Smart reverse.** Push the stick up for gas. Pull it down to *brake*
    (the further, the harder). Keep holding it once the car has stopped and,
    after a short beat, it *reverses*: a light pull creeps, a full pull goes.
    The pull has to be deliberate (below 40% of the stick's travel), so a
    thumb that drifts down a little in a hard turn no longer brakes the car.
    The knob turns coral for BRAKE and mint with an R for REVERSE. While
    backing up, the stick points where the car goes: right pulls the rear to
    the right.
  - **Dynamic or fixed stick** (Settings, or the layout editor). A dynamic
    stick appears wherever your thumb lands on its half of the screen and its
    base follows if you drag past the edge, so you never run out of room; a
    fixed stick stays where it is drawn. Dynamic is the default (when a joystick scheme is chosen).
  - **Edit layout** gives you the whole screen: drag every control anywhere
    (the slim toolbar fades out while you drag, and can be docked to the top
    or bottom), resize the selected one with the - / + in the bar, open
    **Options** for the scheme, stick style, opacity and a left-handed layout.
    Each scheme keeps its own layout. Keyboard and touch both work at once.
  Desktop browsers never see the touch controls (add `?touch` to the URL to
  force them, and the splash, on for testing).
- **Camera views** for phones and computers. **Chase** (default), **Near
  chase** (low and close, the fastest feel), **Far chase** (high and wide),
  **Bumper** (from the front of the car, your car hidden) and **Top-down**
  (turns with the car, or north-up in Settings). Change it in a game with the
  camera button at the top (tap), or on a keyboard with `C` (cycle) and `1` to
  `5` (pick); hold `V` or the back-arrow button on a phone to look behind you;
  the mouse wheel moves the camera in and out. Settings > Camera sets your
  favourite view, the distance (Close / Normal / Far back), and the field of
  view. **Auto** field of view fits the screen shape, so a 4:3 tablet and a
  21:9 monitor see a similar width. Every round opens with a short swoop in,
  the camera jumps (rather than sweeps) after a kickoff reset, leans into
  corners and looks a little ahead, and shakes briefly on impacts. Reduce
  camera motion turns all of that off. Car Soccer offers Chase, Far and
  Top-down (the ball cam works with all three).
- **Look around**: swipe the screen on a phone, or drag with the mouse (left or
  right button) on a computer, to orbit the camera round your car, and to
  raise or lower it. Let go and it holds for a moment, then eases back behind
  the car. It works in every view (in Bumper you turn your head, in Top-down the
  map turns). Switch it off in Settings > Camera if accidental swipes bother you.
- **Movable camera buttons on a phone**: **CAM** (tap: next view) and **BACK**
  (hold: look behind you) are on-screen controls like gas and drift, so Settings >
  Edit controls lets you drag and resize them; they start at the bottom centre,
  clear of the minimap. (A saved layout from before they existed gets them at
  their default spot.)
- **Settings during play**: the gear button at the top, or Esc, opens your real
  Settings over the running game, then Back to game. The game keeps running
  (other players are still playing) and your car coasts while it is open.
- **Any paint colour**: the Garage keeps its eight presets and Random, and adds a
  rainbow swatch that opens the browser's own colour picker (the system picker
  on a phone), so every colour is available at no cost to loading. Colours from
  other players are checked, so a bad value can never break your game.
- **Ground zones** (shallow water, later mud or ice): a patch of ground that
  makes the car a little slower and a lot slidier without stopping it, easing in
  over the shore so there is no jolt, with spray and a wake. The Autumn Grove's
  14 m lake is one; the trail crosses it like a ford. Defined by `zoneAt` in
  `maps.js`, applied in `Car.step`, tested by `tools/test-surface.mjs`.
- **Drift animations**: the body rolls out of turns and pitches under
  braking/acceleration, wheels roll (rear wheels over-spin mid-drift),
  front wheels counter-steer into the slide, tyres leave fading skid
  marks, and smoke plus colour-changing sparks build the longer you hold a
  drift (cosmetic only, no gameplay effect). The camera widens its FOV with
  speed and swings toward the direction of travel while sliding. Other
  players' cars animate the same way, inferred from their network
  positions. Players with `prefers-reduced-motion` get a toned-down version.
- **Sound** is fully wired in but ships with no audio files: 24 named
  slots (engine, tyre squeal, power-ups, tags, bumps, UI, music) that stay
  silent until you drop files into `assets/audio/`. **See
  `SOUND_GUIDE.md`.**
- **Power-ups**: floating item boxes are scattered around the arena.
  Driving over one grants a random ability (one at a time) — press **E**
  (or the on-screen **USE** button) to activate it:
  - *Oil Slick* — drops a hazard behind you; driving over it costs grip.
  - *Shockwave* — briefly stuns everyone near your own car.
  - *Boost* — a few seconds of extra speed.
  - *Homing Shot* — a slow seeking shot that briefly stuns on a hit.
  - *Shield* — blocks the next hostile effect, and doubles as
    tag-immunity — you can't be tagged while it's active.

  Every power-up has its own 3D model in `assets/models/abilities/`
  (generated by `tools/make_ability_models.py`): a puddle, an expanding
  shockwave ring, twin exhaust flames, a homing missile, a faceted shield
  bubble that blinks before it expires, and the "?" item box.

  Item boxes are part of each map's data (a map calls `scene._addItemBox(x, z)`
  for each one), so a map can define any set, or none at all, without
  touching the ability logic.

## How multiplayer works (no backend)

GitHub Pages only serves static files, so there's no game server. Instead,
players connect directly to each other over **WebRTC**, using a small
library called [Trystero](https://github.com/dmotz/trystero) to handle the
initial handshake (it uses public Nostr relays just to help players find
each other — no account, no config). Once connected, all game state
(positions, tags, timers) flows peer-to-peer. Actual gameplay traffic is
encrypted by WebRTC (DTLS) by default.

One thing worth knowing: every copy of this game that hasn't changed the
`APP_ID` in `src/network.js` shares the same signaling namespace. Room
codes are random 5-character codes (millions of combinations) so collisions
are very unlikely, but if you want a fully private namespace for your
deployment, change `APP_ID` to something unique before sharing it around.

**Cross-network connectivity**: two peers on the same device or same LAN
can usually connect with just STUN (which is all Trystero configures by
default). Two peers on genuinely different networks — different homes,
one on WiFi and one on mobile data, behind a school/office firewall — often
can't with STUN alone, because at least one side is behind a NAT type it
can't traverse; that needs a TURN relay server as a fallback.

`src/network.js` computes free TURN credentials at connect time (an HMAC
scheme against Metered's `staticauth.openrelay.metered.ca`, no signup, no
backend). Worth knowing honestly: **free, no-signup TURN service is a
genuinely fragile category** — the previous static username/password this
project used got deprecated industry-wide, which is likely why it wasn't
enough on its own. If multiplayer across real networks is still unreliable
after this:

1. Open the browser console (F12) on both devices while stuck in the
   lobby — `src/network.js` now logs each peer's actual connection state
   every few seconds. If a peer never appears in that log at all,
   signaling isn't finding them (rare). If it appears but sits on
   `checking` or reaches `failed`, that's ICE/TURN not completing.
2. **For guaranteed reliability**, get your own free TURN credentials —
   takes about 2 minutes, no credit card: sign up at
   [Metered.ca's TURN server tool](https://dashboard.metered.ca/signup?tool=turnserver),
   grab the API key from your dashboard, and swap it into the
   `TURN_STATIC_AUTH_SECRET`/`TURN_STATIC_AUTH_HOST` constants at the top
   of `src/network.js` (or use their REST credential endpoint directly —
   their dashboard shows the exact snippet). The free tier is 20GB/month,
   far more than a casual game needs.

### How Car Soccer stays in sync

There's no server, so the **host referees**: it runs the match clock and decides
goals, and it broadcasts the ball's position and velocity about 15 times a
second. Every player also runs their own copy of the ball between those
updates and eases it toward the host's. Your own kicks are applied instantly on
your screen and reported to the host, so hitting the ball feels immediate
instead of waiting on a round trip. The host checks a reported kick (your car
has to be near the ball, the ball has to be where the host sees it, and the
speed is capped) before adopting it. Like the rest of the game this assumes
friends: a modified client could cheat, and nothing here tries to stop it.

If the host leaves mid-match the match ends for everyone, since the ball and
the clock live there.

## Local testing

Opening `index.html` directly (`file://`) won't work — browsers block ES
module imports from the filesystem. Serve it over local HTTP instead, from
this folder:

```bash
python3 -m http.server 8000
# or: npx serve .
```

Then open `http://localhost:8000` in two browser tabs (or two devices on
the same network) to test multiplayer against yourself before sharing it.

### Checking your changes (no browser needed)

Run these from this folder with Node 20 or newer. Run them before and after any change.

```bash
node tools/test-wiring.mjs   # every import, called method and HTML id really exists (about 1 s)
node tools/test-drive.mjs    # driving physics and steering
node tools/test-maps.mjs     # maps, colliders and spawn points
node tools/test-soccer.mjs   # Car Soccer rules
node tools/test-net.mjs      # multiplayer smoothing
node tools/test-camera.mjs   # camera views, field of view, look-back
node tools/test-autumn.mjs   # Autumn Grove: lanes, spawn ring, item boxes, lake, ground, and the nature pack file
node tools/test-minimap.mjs  # minimap: the overhead picture, exact alignment of cars on it, plain fallback
node tools/test-surface.mjs  # water zones: the maths, how the car drives in them, spray, crossing the lake
node tools/test-touch-layout.mjs # touch buttons: defaults clear of the minimap and each other, saved layouts
node tools/test-defaults.mjs # default car and controls, saved settings
node tools/smoke.mjs         # boots the real game and plays it (about 30 s)
```

`tools/smoke.mjs` is the one that answers "does the game actually start?". It runs the
game's own files in Node on top of jsdom (a fake browser), swapping only the WebGL
renderer (a stand-in that counts frames) and the multiplayer library (an empty room). It
presses **Practice** on every map, **hosts a match with a pretend second player** in every
mode, and drives the camera keys, wheel and buttons. It cannot show how anything looks or
feels. jsdom is fetched once into your temp folder if it is missing (needs `npm`).

## Deploy to GitHub Pages

1. Create a new GitHub repo and push everything in this folder to it
   (keep the folder structure exactly as-is — `index.html` at the root,
   `src/` and `lib/` beside it).
2. On GitHub: **Settings → Pages → Source → Deploy from a branch**, pick
   your branch and `/ (root)`, then **Save**.
3. GitHub gives you a URL like `https://yourname.github.io/reponame/`.
   That's the game.
4. Share that link. Anyone who opens it can create or join a room —
   nothing else to set up.

## Project structure

```
index.html                  entry point: menu/lobby/game/results screens, touch layer, controls editor
style.css                   all UI styling
SOUND_GUIDE.md              how to add sounds by hand
src/
  main.js                   keyboard + analog input, camera keys and wheel, wiring, audio unlock, the render loop
  cameraMath.js             the camera's views, FOV-by-screen-shape and poses, as plain numbers (tested in Node)
  cameraRig.js              moves the real camera: view cycling, look-back, snap, impact nudge, opening swoop
  menu.js                   the Home / Garage / Settings screen: tabs, car list, paint, setup chips, settings widgets
  settings.js               everything the player chooses, saved in localStorage (validated on load)
  display.js                the touch splash, fullscreen, landscape lock, "stay fullscreen"
  cars.js                   the list of GLB cars: add a line per car (see CAR_GUIDE.md)
  game.js                   core game state, tag logic, round flow, collisions
  network.js                Trystero networking wrapper
  car.js                    car physics (drift model) + mesh assembly + animation hookup
  carAnimation.js           visual-only drift animation: roll, pitch, wheel spin, counter-steer, drift charge
  carLibrary.js             car registry: GLB loading/caching/recoloring, default-car ordering, load-failure placeholder
  carPreview.js             the car on its pedestal (Home and Garage) and the Garage thumbnails
  driftFx.js                skid marks (one instanced mesh), tyre smoke, drift sparks, for every car
  abilities.js              ability registry + hazard/projectile/shockwave simulation and hit detection
  abilityModels.js          loads the ability GLBs; shield + boost-flame visuals (falls back to plain shapes)
  scene.js                  Three.js scene + shared renderer, chase/drift camera, Meadow Arena, item boxes, map builders
  maps.js                   map registry (names) + boundary and collision maths for circle and box shapes
  harborMap.js              builds Harbor Yard: quay, containers, roundabout, cranes, ship, sky
  harborLayout.js           Harbor Yard's positions as plain data (shared with the tests)
  autumnMap.js              builds the Autumn Grove: sky, light, painted ground, lake, shadows, falling leaves, trees
  autumnLayout.js           the grove's positions, trails and painted ground as plain data (shared with the tests and the preview)
  waterFx.js                spray and wake from cars in water
  lookControls.js           swipe / mouse-drag look-around on the game canvas
  ingameSettings.js         moves the Settings panel into an overlay during play (gear, Esc)
  natureProps.js            loads the nature pack and places it as instanced meshes with wind sway
  natureData.js             GENERATED by tools/optimize-nature.py: each variant's real height, canopy, trunk radius, triangles
  stadiumMap.js             builds the Soccer Stadium (canvas-drawn pitch, walls, goals, stands) and the ball model
  soccerLayout.js           stadium dimensions, teams, kickoff spots, boost pads (plain data)
  ballPhysics.js            the ball: rolling drag, wall and goal-net bounces, car hits, goal detection (pure)
  soccerMatch.js            Car Soccer's rules as a state machine: countdown, play, goal, overtime (pure)
  soccerGame.js             runs a match in the game: ball, referee, host/guest sync, HUD, boost pads, results
  particles.js              smoke, sparks and tag-burst particle pool
  touchControls.js          round joystick (fixed or dynamic) + buttons, three schemes, the drag-anywhere layout editor
  stickDrive.js             joystick -> steering, gas, brake and smart reverse (pure, tested)
  audio.js                  Web Audio engine: one-shots, positional sounds, engine/drift loops, music, mute
  soundManifest.js          every sound slot: file name, loudness, when it plays
  minimap.js                top-down minimap overlay (draws a map's own overhead picture when it has one, with a dark rim on every dot)
  ui.js                     all DOM manipulation, isolated from game logic
  constants.js              tunables: colors, tag radius, round durations
lib/
  three.module.min.js       vendored Three.js r185 (MIT)
  three.core.min.js         Three.js's core module (r185 splits into two files)
  trystero-nostr.min.js     vendored Trystero, nostr strategy (MIT), bundled
                            with esbuild so there's nothing to npm install
  GLTFLoader.min.js         vendored Three.js's GLTF loader addon (MIT),
                            bundled the same way, sharing the same THREE
                            instance as everything else (no duplicated code)
assets/
  models/police_car.glb     the Police Cruiser model
  models/cars/              the GLB cars (and an example van); each is listed in src/cars.js
  icons/                    app icons for "Add to Home Screen"
manifest.webmanifest        launches fullscreen + landscape when installed to the home screen
CAR_GUIDE.md                how to add GLB cars
  models/abilities/*.glb    the six power-up models
  audio/                    drop your sound files here (see SOUND_GUIDE.md)
tools/
  make_ability_models.py    regenerates the ability GLBs (Python: trimesh, shapely, mapbox-earcut)
  make_example_car.py       builds the example GLB car (shows the model conventions)
  prep_car_models.py        how the Dominus and Aventador were made game-ready (Python: numpy, Pillow)
  check-sounds.mjs          lists which sound slots have files; flags misnamed ones (Node)
  test-maps.mjs             checks Harbor Yard's geometry and the collision helpers (Node, no browser)
  test-autumn.mjs           checks the Autumn Grove layout and that natureData.js matches the shipped GLB
  optimize-nature.py        turns the 12-file nature pack into one 2 MB game pack (see below)
  preview-map.mjs           draws a map without a browser (with scene_preview.py, a small software renderer)
  test-soccer.mjs           checks the ball physics, goals and match rules incl. overtime (Node, no browser)
  test-drive.mjs            checks the joystick logic and reversing with the real Car physics (Node, no browser)
  test-net.mjs              checks how remote cars are drawn from network snapshots (Node, no browser)
```

## Adding more cars

**GLB models (the usual way):** put the `.glb` in `assets/models/cars/` and add
one line to `src/cars.js`. The loader scales the model, centres it, grounds it,
finds the wheels by name, and paints the body material. Full instructions and
troubleshooting are in **`CAR_GUIDE.md`**.

**Every car is a GLB.** The old procedural cars (Roadster, Sport Coupe, Big
Truck) were removed. `src/carLibrary.js` keeps one plain placeholder block
that appears only if a `.glb` fails to load, so a bad path never crashes the
game; it is never listed in the Garage. The default car is set by
`DEFAULT_CAR_ID` in `src/constants.js` (currently `aventador`), and unknown
car ids (an old save, another player's version) fall back to it.

**Defaults** live in `src/settings.js`: car `aventador`, touch scheme
`buttons`. Settings are stored under `drift-tag-arena:settings:v2`; on first
run the v1 save is copied over once, minus the car and control scheme, so
existing players also start in the new defaults.

### The nature pack and how it was made small

`assets/models/nature/autumn_pack.glb` (2 MB, 26 variants) is generated from the
**Ultimate Stylized Nature Pack** (12 files, 18.7 MB of the parts used) by
`tools/optimize-nature.py`:

```bash
pip install numpy pillow meshoptimizer
python3 tools/optimize-nature.py "<folder with the pack's .glb files>"
```

It bakes the pack's 1/100 scale and -90 degree rotation, moves every trunk to the
origin, turns alpha-blended leaves into alpha cut-out, slims the bark and
branches (the bulk of the triangles; the leaves are loose 2-triangle cards),
makes lighter copies of the trees for the far forest wall, drops normal maps,
shrinks textures to 512 px (bleeding leaf colour into transparent pixels so
cut-out edges have no grey halo), pulls the pack's neon lime greens toward olive
to suit the autumn palette, and writes the measured sizes into
`src/natureData.js`. The original pack is not part of this project; keep it
if you want to add variants (edit the list at the top of the script).

**The minimap picture.** The Autumn Grove's minimap is a picture of the map from straight
above (`assets/maps/grove_minimap.jpg`, 384 px, 39 KB), drawn with an orthographic camera
so a pixel is an exact world position and the cars line up with the trees under them. The
canvas is drawn at 224 px (shown at 140) so it stays sharp on phones, and until the picture
has loaded the minimap draws plain shapes. If you change the grove, regenerate it with
`node tools/preview-map.mjs grove --minimap` (it checks its own alignment); `test-autumn`
fails when the picture is out of date. A map opts in with `s.minimapBackdrop = { url, halfSize }`.

`node tools/preview-map.mjs grove` draws the whole map from plain data with
`tools/scene_preview.py` (a tiny software renderer using three.js's lighting
maths) into `out/`: a top view and chase-camera views. It is for checking layout,
density and colour without a browser, not a pixel-exact copy of the game.

**Credits for the nature pack:** the pack was supplied by the project owner. Check
its licence on the site it came from before sharing the game publicly.

### Credits for the car models

The car models are third-party downloads. Please keep these credits, and check
each model's licence on the site you got it from before sharing the game
publicly (many require attribution, some forbid commercial use).

| Cars | Author / source |
| --- | --- |
| Hatchback, Sedan, City Taxi, SUV, Fastback, Street Racer (and the Police Cruiser) | the "Cars Bundle" low-poly pack |
| RX-7 | "Mazda RX-7" by IvOfficial |
| Dominus | "Dominus Body v2" by Max M83 |
| Aventador | "CAR Model" by Ignition Labs |

Two of them were reworked, as `tools/prep_car_models.py` records. The Dominus
file is a body only, so its wheels were added and its rotation was fixed. The
Aventador's yellow paint is a texture, so the paint panels became a plain
material (to take your colour) while the trim, lights and tyres kept the
texture.

## Adding a map

1. **Register it** in `MAPS` in `src/maps.js` (id, display name, one-line
   description). The lobby and menu pickers are the only places that list
   maps by hand: add a `data-map` button to the `#map-segmented` and
   `#practice-map-segmented` groups in `index.html`.
2. **Write a builder**, `buildMyMap(scene)`, and register it in
   `MAP_BUILDERS` in `src/scene.js`. See `harborMap.js` for a full example.
   The builder receives the `GameScene` and fills in:
   - `scene.scene`: the three.js scene (background, fog, lights, props)
   - `scene.bounds`: `{ shape: 'circle', radius }`, `{ shape: 'rect', halfX, halfZ }`
     or `{ shape: 'rrect', halfX, halfZ, radius }` (rounded corners)
   - `scene.colliders`: `{ x, z, radius }` circles or `{ x, z, hx, hz }`
     axis-aligned boxes. Cars slide along both.
   - `scene._addItemBox(x, z)`, once per pickup
   - `scene.spawnPoint = (index, count) => ({ x, z, heading })`
   - optionally `followHeight`, `followDistance` and `cameraBounds` (keeps the
     camera inside the walls so one can't hide your car)
3. **Keep it deterministic**: no `Math.random()` while building, since every
   player builds their own copy and they must match exactly. Use fixed
   positions, or the seeded helper the Meadow uses.
4. Put positions in a plain-data module (like `harborLayout.js`) and copy
   `tools/test-maps.mjs` to check that nothing overlaps, every pickup and
   spawn is clear, and the whole map is connected so nobody can be sealed in.

Skid marks use multiply blending, so they work on any ground colour, and the
minimap draws any bounds shape plus box colliders automatically.

## Debugging

- `?debug` in the URL exposes the running game as `window.__game` in the
  console (cars, animator values, ability manager).
- `?touch` forces the on-screen controls and the touch splash on a desktop browser.
- With `?debug`, `__touch` shows what the joystick is producing (`stickX`, `stickY`, and `gear`: idle, drive, brake or reverse).
- The console's `[audio]` line says which sound slots still have no file.
- In Car Soccer, `__game.soccer` exposes the ball (`.ball`) and the match (`.match`).

## Tuning

Everything gameplay-relevant is centralized so it's easy to nudge:

- `src/cameraMath.js`: every camera number in one place: the views (`VIEWS`:
  how far back and up, FOV, look height), the pull-back with speed, look-ahead,
  corner lean, drift swing, FOV kick, and the top-down height and tilt.
  `tools/test-camera.mjs` checks them (`node tools/test-camera.mjs`). A map can
  set `followDistance`, `followHeight` (the Chase view; Near and Far scale from
  them) and `cameraMinY` (a camera floor above tall objects).
- `src/car.js` → the `PHYSICS` object: top speed, acceleration, drift grip,
  turn rate, how boosted rotation feels mid-drift.
- `src/constants.js`: player color palette, tag radius, post-tag immunity
  window, round durations, network update rate, `CHASER_SPEED_MULTIPLIER`
  (how much faster the chaser is), `SPEED_DISPLAY_SCALE` (speedometer units),
  and the ability block (`STUN_MS`, `SLIP_MS`, `BOOST_MULTIPLIER`,
  `SHIELD_MS`, `SHOCKWAVE_RADIUS`, `PROJECTILE_SPEED`, `ITEM_BOX_RESPAWN_MS`,
  and friends).

## Known limitations (v1)

- **No host migration.** If the host leaves the lobby, remaining players
  can't start a new round until everyone jumps into a fresh room. In Car
  Soccer the match ends immediately, since the host owns the ball. Fine for
  a casual session, worth knowing.
- **Car Soccer ball feel online.** A guest's own kicks feel instant, but a
  kick by someone else shows up after the host's update reaches you (about
  a tenth of a second on a good connection), so balls can nudge slightly
  as the two copies agree. Two things keep contested balls fair: remote cars
  are drawn slightly ahead of their last network update (dead reckoning,
  `tools/test-net.mjs`), so the host isn't judging touches against a car that
  trails two car-lengths behind its real position; and a guest's car can
  still block the ball right after it has hit it. The host used to ignore
  that car for a third of a second, so an opponent could bounce the ball
  back through it into its own net. The host is always a little ahead of a
  guest in a 50/50 scramble (its own touches count instantly), which this
  reduces but can't remove.
- **No audio files ship with the game.** The sound system is complete but
  the slots are empty until you add your own (`SOUND_GUIDE.md`). The
  console shows harmless `404` lines for each empty slot.
- Car-vs-car bumps are a light local approximation rather than physically
  synced, so a collision may look very slightly different on two players'
  screens. Tag detection itself doesn't depend on this and is unaffected.
- Remote players' drift visuals (skid marks, roll, sparks) are inferred
  from their ~10 Hz position updates, so they're a touch less crisp than
  your own car's.

## Ideas for next steps

- More maps from the same pack (`NATURE_PACK_NOTES.md` has the ideas: Pine Forest, Palm Beach, Dead Woods; the loader, light, ground painter and tests are reusable), a low-grip frozen lake, a multi-level car park
- Car Soccer extras: replays after goals, a kickoff boost-meter, more team sizes and a 2v2 / 3v3 chooser, a ball that can pop up off ramps
- Shrinking-arena power-up
- A "spectate until next round" view for mid-round joiners
- Mini-turbo reward for long drifts (the drift charge levels already exist, cosmetic for now)
