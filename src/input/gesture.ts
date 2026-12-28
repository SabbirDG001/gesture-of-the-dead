import { RecoilDetector, type HandSample, type Vec2 } from './recoil';

export interface GestureFrame {
  /** 0..1 on screen; outside that range when pointing off screen. */
  aim: Vec2;
  visible: boolean;
  isGun: boolean;
  fired: Vec2 | null;
  reload: boolean;
  /** The hand has been gone long enough to pause. */
  lost: boolean;
}

const RANGE = { x: 0.42, y: 0.4 }; // share of the camera frame that spans the whole screen
const EDGE = 0.04;
const OFF_DWELL = 180;
const GONE_RELOAD = 250;
const GONE_LOST = 2500;

/** One Euro filter: steady when the hand is still, quick when it moves. */
class OneEuro {
  private x: number | null = null;
  private dx = 0;
  private t = 0;
  next(v: number, t: number) {
    if (this.x === null || t - this.t > 300) { this.x = v; this.dx = 0; this.t = t; return v; }
    const dt = Math.max(1, t - this.t) / 1000;
    const a = (cut: number) => 1 / (1 + 1 / (2 * Math.PI * cut * dt));
    this.dx += a(1) * ((v - this.x) / dt - this.dx);
    this.x += a(1.3 + 6 * Math.abs(this.dx)) * (v - this.x);
    this.t = t;
    return this.x;
  }
}

export function kickAngleFrom(peaks: number[]) {
  if (!peaks.length) return 20;
  const mid = [...peaks].sort((a, b) => a - b)[Math.floor(peaks.length / 2)];
  return Math.min(32, Math.max(12, mid * 0.55));
}

export class GestureController {
  readonly recoil = new RecoilDetector();
  private center: Vec2 = { x: 0.5, y: 0.5 };
  private fx = new OneEuro();
  private fy = new OneEuro();
  private offSince: number | null = null;
  private reloaded = false;
  private seenAt: number | null = null;
  private firedAt = -Infinity;
  private aim: Vec2 = { x: 0.5, y: 0.5 };

  /** `c` is a raw hand position, as in the sample's own `aim`. */
  setCenter(c: Vec2) { this.center = c; }

  update(raw: Omit<HandSample, 't'> | null, t: number): GestureFrame {
    if (!raw) return this.gone(t);
    this.seenAt = t;
    const mapped = {
      x: this.fx.next(0.5 + (raw.aim.x - this.center.x) / RANGE.x, t),
      y: this.fy.next(0.5 + (raw.aim.y - this.center.y) / RANGE.y, t),
    };
    const r = this.recoil.update({ ...raw, aim: mapped, t });
    this.aim = r.aim;
    if (r.fired) this.firedAt = t;

    const off = !r.holding && [mapped.x, mapped.y].some(v => v < -EDGE || v > 1 + EDGE);
    let reload = false;
    if (!off) { this.offSince = null; if (!r.holding) this.reloaded = false; }
    else {
      this.offSince ??= t;
      if (!this.reloaded && t - this.offSince >= OFF_DWELL) reload = this.reloaded = true;
    }
    return { aim: r.aim, visible: true, isGun: raw.isGun, fired: r.fired, reload, lost: false };
  }

  private gone(t: number): GestureFrame {
    this.seenAt ??= t;
    const age = t - this.seenAt;
    const reload = !this.reloaded && age >= GONE_RELOAD && t - this.firedAt > 600;
    if (reload) this.reloaded = true;
    return { aim: this.aim, visible: age < 150, isGun: false, fired: null, reload, lost: age >= GONE_LOST };
  }
}
