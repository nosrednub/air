// Recognises a drum stroke from one hand's motion.
//
// Two ideas make air drumming feel right:
//  1. The stroke itself is the trigger, not touching a target. Any quick downward flick counts, however small.
//  2. It fires on the way DOWN. By the time a camera sees your hand stop, that moment is ~80 ms old. Speed peaks
//     before the bottom, so firing there cancels most of the delay and the sound lands with your hand.
// Speeds are in palm-lengths per second, so it works the same near the camera or far from it.
export const STROKE = {
  START: 5.2,        // slower than this is just moving the hand (a relaxed lowering is 1–3, a tap 6–10, a hard hit 20+)
  TRAVEL: .26,     // and it must have moved this far down (palm lengths); jitter never does
  SURE: 11,        // this fast, it's certainly a stroke: don't wait for the peak
  FALL: .85,       // past the peak once speed drops below this share of it
  LONG: 1.1,       // or simply travelled this far at stroke speed
  REST: 1.4,       // the next stroke can begin once the hand has slowed to this (or is going up)
  GAP: 55,         // ms; faster than anyone can play one-handed
};
export class Stroke {
  constructor() { this.armed = true; this.travel = 0; this.peak = 0; this.at = -1e9; this.last = 0; }
  /** vx, vy: view widths/s (down is +). Returns the stroke's power 0..1 at the moment it should sound, else 0. */
  next(vx, vy, size, dt, t, sens = 1) {
    const v = vy / size * sens, side = Math.abs(vx) / size * sens;
    if (v < STROKE.REST) {
      this.last = v; this.heading = this.peak;
      // Turned round. A quick flick can start and finish between two or three camera frames, so if a real
      // stroke was under way and hasn't sounded yet, this is its landing.
      const landed = this.armed && this.peak >= STROKE.START && this.travel >= STROKE.TRAVEL, power = this.power();
      this.travel = 0; this.peak = 0;
      if (landed) { this.armed = false; this.at = t; return power; }
      if (t - this.at > STROKE.GAP) this.armed = true;
      return 0;
    }
    // Sounding early means the hand is often still speeding up, so judge loudness by the speed it is heading for.
    const gain = Math.max(0, v - Math.max(0, this.last)); this.last = v;
    this.travel += v * dt; this.peak = Math.max(this.peak, v); this.heading = Math.max(this.peak, v + Math.min(gain * .55, v * .6));
    if (!this.armed || this.peak < STROKE.START || this.travel < STROKE.TRAVEL || side > v * 1.7) return 0;
    if (!(v > STROKE.SURE || v < this.peak * STROKE.FALL || this.travel > STROKE.LONG)) return 0;
    this.armed = false; this.at = t;
    return this.power();
  }
  power() { return Math.min(1, Math.max(.18, .18 + .82 * Math.log(Math.max(this.heading || this.peak, 1) / STROKE.START) / Math.log(26 / STROKE.START))); }
}
