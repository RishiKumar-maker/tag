# Next game: racing, parking and mini-games

Handoff file. Upload the project zip and paste the "Continue prompt" at the
bottom into a new chat. Update the **Status** block at the end of each chat.

Working title: **Apex Park** (rename freely). Same look, settings and controls as
Drift Tag Arena. New concept: racing, parking and a pack of mini-games.

## Status

| Phase | What | State |
|---|---|---|
| 0 | Defaults changed, GLB-only cars, this plan | **Done** |
| 1 | Fork + skeleton + mode system | Next |
| 2 | Track engine + Track 1 | |
| 3 | Time Trial | |
| 4 | Race vs AI | |
| 5 | Parking | |
| 6 | Mini-game pack | |
| 7 | Props, scenery, tracks 2 and 3, polish | |
| 8 | Multiplayer (optional) | |
| 9 | Ship | |

## Phase 0: what changed in this project (done)

- Default car is the **Lamborghini Aventador** (`DEFAULT_CAR_ID` in `src/constants.js`).
  The Garage always lists it first; unknown or old car ids fall back to it.
- Default touch controls are **Buttons** (`scheme: 'buttons'` in `src/settings.js`).
  Buttons is also the first choice in both pickers. Keyboard is unchanged.
- Roadster, Sport Coupe and Big Truck (procedural, non-GLB) are gone. 10 cars
  remain, all GLB. The Police Cruiser stays: it is a GLB with its own loader.
- A plain placeholder block exists in `carLibrary.js` for one case only: a `.glb`
  fails to load. It is never shown in the Garage.
- Saved settings moved to `...settings:v2`. First run copies v1 minus car and
  scheme, so existing players also get the new defaults.
- `tools/test-defaults.mjs` checks all of this. The other four tests still pass.

## Decisions and why

**1. Fork, do not extend.** Copy the project to a new folder. `game.js` (34 KB) is
woven through with tag rules, abilities and soccer, so trimming it costs more than
writing a slim one. Keep the proven parts untouched:
`car.js, carLibrary.js, cars.js, carPreview.js, carAnimation.js, driftFx.js,
particles.js, audio.js, soundManifest.js, settings.js, stickDrive.js,
touchControls.js, display.js, minimap.js, network.js` and the menu shell
(Home, Garage, Settings). Drop: `abilities*.js, soccer*.js, harbor*/stadium*`, and
the tag logic.

**2. Modes are plug-ins.** One small interface, so each new mini-game is one file:

```
modes/<id>.js  ->  { id, name, blurb, setup(ctx), update(dt, ctx), hud(ctx), result(ctx) }
ctx = { scene, cars, player, input, clock, track|lot, settings, finish(result) }
```

The menu shows a card per mode. Race, Time Trial, Parking and each mini-game are
modes. The shared pieces are cars, input, timer, checkpoints and cones.

**3. The track is generated from data, with GLB props on top.** Compared:

| Option | Collisions and laps | AI line | Size | Authoring in chat | Verdict |
|---|---|---|---|---|---|
| A. Spline centreline, mesh generated in code | exact, from the same data | free | tiny | a track is ~30 lines of numbers | **Use this** |
| B. One hand-modelled GLB track | needs a separate collision file | must be traced by hand | big | cannot be made reliably in chat | No |
| C. GLB track pieces (kit) | grid-bound, many seams | awkward | medium | OK, but shapes are limited | Maybe later for variety |

So: road, kerbs, barriers, start line and checkpoints come from one spline
(`trackMath.js`, plain numbers, testable in Node like `maps.js`). Scenery and
dressing (cones, tyre stacks, trees, grandstands, signs, parked cars) are **GLB
props** from a `props.js` registry, same idea as `cars.js`. If a prop GLB is not
supplied yet, a flat-shaded primitive stands in, so nothing blocks.

**4. Per-car handling.** `PHYSICS` in `car.js` is tuned for tag (top speed 26,
grippy). For racing each `cars.js` entry gets an optional
`handling: { top, accel, grip, drift }` multiplier set. The Aventador is fast with
less grip, the Hatchback is slow but nimble. This is what makes the Garage matter.

**5. The USE button changes meaning.** No abilities here, so USE becomes **Reset to
track** (hold 0.5 s; vital on a phone when stuck). Nitro is an optional later
addition. DRIFT stays drift in racing and acts as the handbrake in parking.

**6. Single-player first.** Time Trial, AI races, Parking and mini-games all work
offline with no network. Multiplayer (Phase 8) reuses `network.js`; ghosts come
before live racing because they are far cheaper and still feel competitive.

## Track spec (for Phase 2, sized to the existing car physics)

- Max speed is 26 u/s and a car is ~3.4 u long. Road width **14 to 16**, so about
  four cars across with room to drift. Minimum corner radius about **18**.
- Lap length **700 to 1000** units, roughly 40 to 55 s a lap.
- Surfaces by lateral distance from the centreline: road, kerb (1.2 wide, a little
  slower), grass (top speed x0.6, grip x0.7), then a **barrier** at half-width + 3
  that pushes the car back (same method as `constrainToBounds`).
- Checkpoints about every 120 units, at least 8 a lap, **must be taken in order**
  so shortcuts do not count. A lap counts when the start line is crossed with all
  checkpoints taken.
- Track data shape (draft):
  `{ id, name, width, closed: true, points: [[x,z], ...], startIndex, props: [...] }`
- `trackMath.js` exports: `sampleTrack(points) -> samples`, `nearest(pos) ->
  { index, t, lateral, surface }`, `progress(pos)`, `constrainToTrack(...)`,
  `racingLine(samples)`. Node test: `tools/test-track.mjs`.

## Phases (one phase fits one free-tier chat)

**Phase 1: fork, skeleton, modes.** New project folder. Remove tag, abilities, soccer
and the extra maps. Add the mode interface and a mode-card menu. A flat test pad
with the Aventador, buttons, camera and Settings all working. *Done when:* you can
drive on the pad with touch buttons and keyboard, and the Garage works.

**Phase 2: track engine and Track 1 ("Meadow Circuit").** `trackMath.js`,
`trackBuilder.js` (road mesh with a generated texture, kerbs, barriers, start
gantry), Track 1 data, minimap drawn from the spline. *Done when:* `test-track.mjs`
passes and you can drive a lap, bump the barrier and slow on grass.

**Phase 3: Time Trial.** 3-2-1 start, lap and split timer, checkpoint order, wrong-way
hint, Reset button, best lap saved, result card. Ghost of your best lap. *Done
when:* a clean lap is recorded and the ghost replays it.

**Phase 4: Race vs AI.** `aiDriver.js` (pure and testable: follows the racing line,
brakes for corners, small random error), 3 to 5 AI cars on a grid, positions and
lap counter, finish order, 3 difficulties, light rubber-banding. *Done when:*
AI finish a race and the leaderboard is right.

**Phase 5: Parking.** A lot builder (cones, kerbs, parked GLB cars as obstacles) and
10 data-driven levels. Rules: stop inside the bay, alignment within a tolerance,
bumps cost stars, a time limit. Handbrake on DRIFT. *Done when:* 10 levels give a
1 to 3 star result that is saved.

**Phase 6: mini-game pack.** Each is about 150 lines on the shared pieces.
Drift Score (score in a zone, combo chain), Cone Slalom, Checkpoint Rush (collect
rings against the clock). One more if there is room (jump ramp, or sumo-style
push-out in a ring).

**Phase 7: props, scenery, polish.** `props.js` registry with GLB props, sky, trees and
stands, sound pass, Tracks 2 and 3 (a city loop and a mountain pass), nicer results
screens.

**Phase 8: multiplayer (optional).** Share ghosts, then live races over `network.js`
(positions only; the lap logic stays local and each player's own checkpoints are
authoritative).

**Phase 9: ship.** Performance pass (draw calls, triangle budget), PWA manifest, credits
for every GLB, README.

## Rules to keep on the free tier

- One phase per chat. Upload the latest zip and this file, then paste the prompt below.
- Ask me to update **Status** and hand back the zip at the end of every chat.
- Say "tests first" if you want logic (track, AI, scoring) written as Node tests
  before any 3D, because they run without a browser and catch most mistakes.

## Open questions (answer in the next chat, defaults in brackets)

1. Final name? [Apex Park]
2. Which GLB pack should props come from? [whatever is in your pack; primitives if none]
3. USE button as Reset to track? [yes]
4. Keep the Police Cruiser in the Garage? [yes, it is a GLB]

## Continue prompt (paste into the next chat)

> I'm continuing the racing / parking / mini-games game. I've attached the project
> zip with PLAN.md. Read PLAN.md, then do **Phase 1** (fork, skeleton, modes).
> Keep the Lamborghini Aventador as the default car and Buttons as the default
> controls. Write tests first where the logic runs in Node, run all tools/test-*.mjs,
> update the Status table, and give me back the zip.
