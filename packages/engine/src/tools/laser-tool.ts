/** A laser is transient pointer feedback. It never writes to the scene or undo stack. */
import { NoOpToolHandler } from "../input/tool-handler";
import type { ModifierKeys } from "../input/tool-handler";
import type { Point } from "../render/camera";
import { LaserTrail } from "./laser-trail";
import type { LaserTrailPoint } from "./laser-trail";
export { LASER_FADE_MS } from "./laser-trail";
export type { LaserTrailPoint } from "./laser-trail";

export interface LaserToolDeps {
  now?: () => number;
}

export class LaserTool extends NoOpToolHandler {
  private readonly trail: LaserTrail;
  private readonly listeners = new Set<(point: Point | null) => void>();

  constructor(deps: LaserToolDeps = {}) {
    super();
    this.trail = new LaserTrail(deps.now);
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
    if (!this.trail.stop()) return;
    for (const listener of this.listeners) listener(null);
  }

  isPointing(): boolean {
    return this.trail.isActive();
  }

  /** The head stays bright while pointing, even after the entire tail has dissolved. */
  getTrail(): LaserTrailPoint[] {
    return this.trail.read();
  }

  private addPoint({ x, y }: Point): void {
    if (!this.trail.add({ x, y })) return;
    for (const listener of this.listeners) listener({ x, y });
  }
}
