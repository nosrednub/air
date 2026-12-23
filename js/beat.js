// Following a conductor: spotting the beats in a hand's movement, and keeping the music with them.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** A beat is the bottom of a downward swing. It's called as the hand slows, just before it turns, because the camera is already a little late. */
export class BeatFinder {
  constructor() { this.v = 0; this.down = 0; this.peak = 0; this.armed = true; this.at = -1e9; this.speed = 0; }
  /** vy: downward speed in palm lengths a second. dt: seconds. Returns how far the hand swung, in palm lengths, or 0. */
  next(vy, dt, t) {
    this.v += (vy - this.v) * .7; const v = this.v; this.speed += (Math.abs(v) - this.speed) * (1 - Math.exp(-dt / .12));
    if (v < -.35) { this.armed = true; this.down = this.peak = 0; return 0; }
    if (v > 0) { this.down += v * dt; this.peak = Math.max(this.peak, v); }
    if (!this.armed || this.down < .32 || this.peak < 1.5 || v > this.peak * .45 || t - this.at < 230) return 0;
    const size = this.down; this.armed = false; this.at = t; this.down = this.peak = 0; return size;
  }
}

/** The orchestra's place in the music, in beats. It leans towards each beat you give, and waits if the next one doesn't come. */
export class Follower {
  constructor(period) { this.reset(period); }
  reset(period) { this.home = period; this.P = period; this.pos = 0; this.k = 0; this.last = 0; this.on = false; this.waiting = false; this.odd = 0; this.jumped = true; }
  /** Stops where it is; the next beat picks up from the start of the following one. */
  cut() { this.on = false; }
  /** t: ms. Returns false for a wobble too soon after the last beat to be another. */
  beat(t) {
    if (!this.on) { this.k = Math.ceil(this.pos - .02); this.pos = this.k; this.last = t; this.on = true; this.jumped = true; return true; }
    const dt = t - this.last, r = dt / this.P; if (r < .42) return false;
    if (r > .58 && r < 1.65) { this.P += (dt - this.P) * .45; this.odd = 0; } else { if (this.odd && Math.abs(dt / this.odd - 1) < .25) this.P = dt; this.odd = dt; }          // one long gap is a pause; two alike are a new tempo
    this.P = clamp(this.P, 270, 2600); this.k = Math.max(this.k + 1, Math.round(this.pos - .3)); this.last = t; return true;
  }
  /** moving: the hand is on its way to another beat. free: carry on without being told. */
  advance(now, dt, moving, free) {
    if (!this.on) { this.waiting = false; return this.pos; }
    const due = this.k + (now - this.last) / this.P, limit = free ? Infinity : this.k + (moving ? 2.2 : .985), to = Math.min(due, limit);
    this.waiting = due > limit + .15; this.pos = Math.max(this.pos, Math.min(limit, this.pos + dt / this.P * (to > this.pos ? 1 : .35) + Math.max(0, to - this.pos - dt / this.P) * (1 - Math.exp(-dt / 110)))); return this.pos;
  }
}
