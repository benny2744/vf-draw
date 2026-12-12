import type { Point } from "../render/camera";

export const LASER_FADE_MS = 600;
const MAX_SAMPLES = 128;

interface TimedPoint extends Point {
  t: number;
}

export interface LaserTrailPoint extends Point {
  opacity: number;
}

/** An independent, transient laser path. No drawing input or collaboration state is retained. */
export class LaserTrail {
  private points: TimedPoint[] = [];
  private active = false;

  constructor(private readonly now: () => number = Date.now) {}

  /** Returns whether the point changed, allowing callers to suppress duplicate broadcasts. */
  add({ x, y }: Point): boolean {
    // A new pointing session must never connect to a fading earlier trail.
    if (!this.active) this.points = [];
    const previous = this.points.at(-1);
    if (previous?.x === x && previous.y === y) return false;
    const t = this.now();
    if (previous) previous.t = t;
    this.points.push({ x, y, t });
    if (this.points.length > MAX_SAMPLES) this.points.shift();
    this.active = true;
    return true;
  }

  /** Starts the final point fading. Returns false when already stopped. */
  stop(): boolean {
    if (!this.active) return false;
    this.active = false;
    this.points.at(-1)!.t = this.now();
    return true;
  }

  isActive(): boolean {
    return this.active;
  }

  /** A stationary head remains bright until stopped. */
  read(): LaserTrailPoint[] {
    if (!this.points.length) return [];
    const now = this.now();
    const head = this.points.at(-1);
    this.points = this.points.filter((p) => (this.active && p === head) || now - p.t < LASER_FADE_MS);
    return this.points.map((p) => ({
      x: p.x,
      y: p.y,
      opacity: this.active && p === head ? 1 : 1 - (now - p.t) / LASER_FADE_MS,
    }));
  }
}
