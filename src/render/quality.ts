/** Share of full resolution, per side, from sharpest to fastest. */
export const LEVELS = [1, 0.87, 0.75, 0.65];

const WINDOW = 1200, SETTLE = 10, HITCH = 100; // ms judged at a time, frames skipped after a change, a gap that may be a hitch
const SLOW = 19.5, SMOOTH = 17.8; // average ms per frame: below about 51 FPS, above about 56 FPS
const HELPS = 0.93; // two steps down must cut the frame time at least this much
const RETRY = 60_000, PATIENCE = 10_000, MAX_PATIENCE = 120_000;

/**
 * Decides when to trade sharpness for speed. It steps down soon after the game gets slow and up
 * only after a calm spell, waiting longer each time a step up fails. If fewer pixels do not make
 * frames faster, the cause lies elsewhere, so it restores the picture and leaves it alone a while.
 */
export class Quality {
  private level = 0;
  private skip = SETTLE;
  private long = 0;
  private sum = 0;
  private count = 0;
  private calm = 0;
  private patience = PATIENCE;
  private blocked = 0;
  private rising = false;
  /** Where the current run of steps down began, and how slow it was there. */
  private from: { level: number; ms: number } | null = null;

  get scale() { return LEVELS[this.level]; }

  /** Starts judging afresh, for example after a pause. */
  rest() { this.sum = this.count = 0; this.skip = SETTLE; }

  /** Takes the time since the last frame. Returns the new scale when it changes. */
  frame(ms: number): number | null {
    // One long gap is a hitch or another tab; several in a row are a very slow machine.
    this.long = ms > HITCH ? this.long + 1 : 0;
    if (this.long === 1 || ms > 1000) return null;
    if (this.skip > 0) { this.skip--; return null; }
    this.sum += ms;
    this.count++;
    this.blocked = Math.max(0, this.blocked - ms);
    if (this.sum < WINDOW) return null;
    const avg = this.sum / this.count, spent = this.sum;
    this.sum = this.count = 0;

    if (avg > SLOW) {
      this.calm = 0;
      if (this.rising) { this.patience = Math.min(MAX_PATIENCE, this.patience * 2); this.rising = false; }
      if (this.from && this.level - this.from.level >= 2 && avg > this.from.ms * HELPS) return this.giveUp();
      if (this.blocked || this.level === LEVELS.length - 1) return null;
      this.from ??= { level: this.level, ms: avg };
      return this.go(this.level + 1);
    }
    this.from = null;
    this.calm = avg < SMOOTH ? this.calm + spent : 0;
    if (this.calm > 3000) this.rising = false;
    if (!this.level || this.calm < this.patience) return null;
    this.rising = true;
    return this.go(this.level - 1);
  }

  private go(level: number) {
    this.level = level;
    this.calm = 0;
    this.rest();
    return this.scale;
  }

  private giveUp() {
    const { level } = this.from!;
    this.from = null;
    this.blocked = RETRY;
    return this.go(level);
  }
}
