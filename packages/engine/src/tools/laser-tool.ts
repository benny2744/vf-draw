/** A laser is transient pointer feedback. It never writes to the scene or undo stack. */
import { NoOpToolHandler } from "../input/tool-handler";
import type { ModifierKeys } from "../input/tool-handler";
import type { Point } from "../render/camera";

export const LASER_FADE_MS = 600;
const MAX_SAMPLES = 128;

interface TimedPoint extends Point {
  t: number;
}

export interface LaserTrailPoint extends Point {
  opacity: number;
}

export interface LaserToolDeps {
  now?: () => number;
}

export class LaserTool extends NoOpToolHandler {
  private readonly now: () => number;
  private points: TimedPoint[] = [];
  private active = false;
  private readonly listeners = new Set<(point: Point | null) => void>();

  constructor(deps: LaserToolDeps = {}) {
    super();
    this.now = deps.now ?? Date.now;
  }

  /** Publish just the head. Peers animate their own trails using local clocks. */
  subscribe(listener: (point: Point | null) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  override onHover(point: Point): void {
    this.addPoint(point);
  }

  override onGestureStart(point: Point): void {
    this.addPoint(point);
  }

  override onGestureMove(point: Point): void {
    this.addPoint(point);
  }

  override onGestureEnd(point: Point, _modifiers: ModifierKeys, _pressure?: number, pointerType?: string): void {
    this.addPoint(point);
    // A mouse still hovers after release. A lifted finger or stylus has left the surface.
    if (pointerType !== "mouse") this.stop();
  }

  override onGestureCancel(): void {
    this.stop();
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    this.points.at(-1)!.t = this.now();
    for (const listener of this.listeners) listener(null);
  }

  isPointing(): boolean {
    return this.active;
  }

  /** The head stays bright while pointing, even after the entire tail has dissolved. */
  getTrail(): LaserTrailPoint[] {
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

  private addPoint({ x, y }: Point): void {
    // Never draw a connecting line across a pointer exit or two distinct touches.
    if (!this.active) this.points = [];
    const previous = this.points.at(-1);
    if (previous?.x === x && previous.y === y) return;
    const t = this.now();
    if (previous) previous.t = t;
    this.points.push({ x, y, t });
    if (this.points.length > MAX_SAMPLES) this.points.shift();
    this.active = true;
    for (const listener of this.listeners) listener({ x, y });
  }
}
