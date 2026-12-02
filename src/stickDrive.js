// Turns the touch joystick into steering and throttle, with a smarter reverse.
//
// Plain logic with no DOM and no three.js, so tools/test-drive.mjs can run it
// in Node.
//
// The old mapping read "stick below the centre" straight as brake/reverse.
// That's easy to trigger by accident: the thumb drifts down a little in a hard
// turn, and the car brakes to a stop and starts backing up. This version looks
// at what the player MEANS rather than where the thumb happens to be:
//
//   - Going forward needs only a small push up. Going back needs a deliberate
//     pull, well below the centre, and a gentler one is enough to keep it.
//   - At speed, pulling back is a BRAKE, and how far you pull sets how hard.
//     It only turns into REVERSE once the car has nearly stopped and the stick
//     is still held back for a beat. So braking to a stop never throws you
//     into a surprise reverse mid-turn, but holding the stick down still gets
//     you backing up.
//   - How far you pull also sets the reverse speed: a light pull creeps, a full
//     pull goes.
//   - Steering is eased a little, so a shaky thumb doesn't make the car twitch.

export const STICK_DRIVE = {
  forwardEnter: 0.2, // push up past this to start driving...
  forwardExit: 0.12, // ...and ease off below this to stop
  forwardFull: 0.6, // full gas from here up
  forwardMin: 0.3, // the gas you get the moment you pass forwardEnter (then it ramps to 1)
  reverseEnter: 0.4, // pull down past this to brake/reverse (deliberately further than forward)
  reverseExit: 0.26, // ...and ease back above this to let go
  reverseFull: 0.85, // full brake / full reverse from here
  brakeMin: 0.5, // the lightest brake you get (then it ramps to 1)
  reverseMin: 0.45, // the lightest reverse push (then it ramps to 1)
  brakeAbove: 1.2, // m/s: faster than this forward and pulling back is a brake, not reverse
  reverseArm: 0.14, // s: stopped and still pulling back for this long -> reverse engages
  steerAttack: 26, // how fast the steering follows the thumb (per second)
  steerRelease: 34, // ...and how fast it returns to centre
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)

export class StickDriver {
  constructor(config = STICK_DRIVE) {
    this.cfg = config
    this.reset()
  }

  reset() {
    this.steer = 0 // eased: -1 (full left) .. 1 (full right)
    this.throttle = 0 // -1 (full brake/reverse) .. 1 (full gas)
    this.gear = 'idle' // 'idle' | 'drive' | 'brake' | 'reverse', for the on-screen hint
    this._wantsBack = false
    this._wantsFwd = false
    this._arm = 0
  }

  /**
   * @param {number} dt seconds since the last call
   * @param {{x:number, y:number}|null} stick knob position, each -1..1 (x right, y up); null with no finger on it
   * @param {number} speed the car's signed forward speed in m/s (negative = backing up)
   * @param {boolean} drives false when the stick only steers (pedals do the throttle)
   * @returns this, so read .steer, .throttle and .gear
   */
  update(dt, stick, speed, drives = true) {
    const c = this.cfg
    const sx = stick ? stick.x : 0
    const sy = stick && drives ? stick.y : 0

    // ---- steering: ease toward the thumb, a little quicker on the way back to centre
    const rate = Math.abs(sx) < Math.abs(this.steer) ? c.steerRelease : c.steerAttack
    this.steer += (sx - this.steer) * (1 - Math.exp(-rate * dt))
    if (sx === 0 && Math.abs(this.steer) < 0.004) this.steer = 0

    // ---- what the player wants, with hysteresis so the edge of a zone doesn't flicker
    const back = -sy
    this._wantsBack = this._wantsBack ? back > c.reverseExit : back > c.reverseEnter
    this._wantsFwd = !this._wantsBack && (this._wantsFwd ? sy > c.forwardExit : sy > c.forwardEnter)

    // ---- what the car should do about it
    const prev = this.gear
    let throttle = 0
    let gear = 'idle'
    if (this._wantsBack) {
      const pull = clamp01((back - c.reverseEnter) / (c.reverseFull - c.reverseEnter))
      const alreadyBackward = speed < -0.5
      if (prev !== 'reverse' && !alreadyBackward && speed > c.brakeAbove) {
        // still rolling forward: brake, harder the further you pull
        gear = 'brake'
        this._arm = 0
        throttle = -(c.brakeMin + (1 - c.brakeMin) * pull)
      } else {
        this._arm += dt
        if (prev === 'reverse' || alreadyBackward || this._arm >= c.reverseArm) {
          gear = 'reverse'
          throttle = -(c.reverseMin + (1 - c.reverseMin) * pull)
        } else {
          gear = 'brake' // stopped, waiting a beat to be sure you mean it: hold the car still
          throttle = speed > 0.3 ? -c.brakeMin : 0
        }
      }
    } else {
      this._arm = 0
      if (this._wantsFwd) {
        gear = 'drive'
        throttle = c.forwardMin + (1 - c.forwardMin) * clamp01((sy - c.forwardEnter) / (c.forwardFull - c.forwardEnter))
      }
    }

    this.throttle = throttle
    this.gear = gear
    return this
  }
}
