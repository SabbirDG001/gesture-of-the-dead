export interface Vec2 { x: number; y: number }

export interface HandSample {
  /** ms */
  t: number;
  /** Aim point, 0..1 on screen (may lie outside). */
  aim: Vec2;
  /** Elevation of the pointing direction in degrees, up is positive. */
  pitch: number;
  /** Height of the wrist in hand lengths, up is positive. */
  lift: number;
  isGun: boolean;
}

export interface RecoilResult {
  /** Where the shot goes: the aim from just before the kick. */
  fired: Vec2 | null;
  /** The aim to show; frozen during a kick. */
  aim: Vec2;
  holding: boolean;
}

const WINDOW = 220; // ms in which a kick must happen
const MAX_LIFT = 0.25; // lift alone can never fire
const GUN_GRACE = 400; // the pose is often misread while the hand is moving fast
const MIN_INTERVAL = 180;
const MAX_HOLD = 450;

/** Turns a quick upward flick of the wrist into one shot. */
export class RecoilDetector {
  kickAngle = 20;
  private history: HandSample[] = [];
  private lastGun = -Infinity;
  private kick: { t: number; from: number; peak: number; aim: Vec2 } | null = null;

  update(s: HandSample): RecoilResult {
    if (s.isGun) this.lastGun = s.t;

    if (this.kick) {
      const k = this.kick;
      k.peak = Math.max(k.peak, s.pitch);
      const fallen = s.pitch <= k.peak - 0.4 * (k.peak - k.from);
      const age = s.t - k.t;
      if (age < MIN_INTERVAL || (!fallen && age < MAX_HOLD)) return { fired: null, aim: k.aim, holding: true };
      this.kick = null;
      this.history = [];
    }

    this.history = this.history.filter(h => s.t - h.t <= WINDOW);
    if (s.t - this.lastGun <= GUN_GRACE) {
      let best = 0, start: HandSample | null = null;
      for (const h of this.history) {
        const score = (s.pitch - h.pitch) / this.kickAngle + Math.min(MAX_LIFT, Math.max(0, s.lift - h.lift));
        // On a near tie take the later sample: closer to the moment the kick began.
        if (score >= best - 0.05) { best = Math.max(best, score); start = h; }
      }
      if (best >= 1 && start) {
        this.kick = { t: s.t, from: start.pitch, peak: s.pitch, aim: start.aim };
        this.history = [];
        return { fired: start.aim, aim: start.aim, holding: true };
      }
    }
    this.history.push(s);
    return { fired: null, aim: s.aim, holding: false };
  }

  /** Size of the kick in progress, in degrees; 0 when none. */
  get rise() { return this.kick ? this.kick.peak - this.kick.from : 0; }

  reset() {
    this.history = [];
    this.kick = null;
    this.lastGun = -Infinity;
  }
}
