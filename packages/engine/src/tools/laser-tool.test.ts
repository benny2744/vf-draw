import { describe, expect, it } from "vitest";
import { LaserTool, LASER_FADE_MS } from "./laser-tool";

const NO_MODIFIERS = { shift: false, alt: false, ctrl: false, meta: false };

/** A controllable clock so the fade is deterministic (no real time / Date.now). */
function fakeClock(start = 0) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe("LaserTool", () => {
  it("records dragged points into the trail, freshest at full opacity", () => {
    const clock = fakeClock();
    const tool = new LaserTool({ now: clock.now });

    tool.onGestureStart({ x: 0, y: 0 });
    tool.onGestureMove({ x: 10, y: 10 });

    const trail = tool.getTrail();
    expect(trail).toHaveLength(2);
    expect(trail.at(-1)).toMatchObject({ x: 10, y: 10 });
    expect(trail.at(-1)!.opacity).toBeCloseTo(1, 5); // just added → fully opaque
  });

  it("fades a point's opacity toward zero as it ages", () => {
    const clock = fakeClock();
    const tool = new LaserTool({ now: clock.now });
    tool.onGestureStart({ x: 0, y: 0 });

    tool.onGestureMove({ x: 8, y: 2 });
    clock.advance(LASER_FADE_MS / 2);
    expect(tool.getTrail()[0]!.opacity).toBeCloseTo(0.5, 5);
  });

  it("prunes points once they fully fade, so the trail dissolves after release", () => {
    const clock = fakeClock();
    const tool = new LaserTool({ now: clock.now });
    tool.onGestureStart({ x: 0, y: 0 });
    tool.onGestureMove({ x: 5, y: 5 });
    tool.onGestureEnd({ x: 5, y: 5 }, NO_MODIFIERS); // released, but points remain and age out

    expect(tool.getTrail().length).toBeGreaterThan(0);
    clock.advance(LASER_FADE_MS + 1);
    expect(tool.getTrail()).toHaveLength(0);
  });

  it("keeps a stationary head, fades on exit and starts a separate trail on re-entry", () => {
    const clock = fakeClock();
    const tool = new LaserTool({ now: clock.now });
    const updates: unknown[] = [];
    const unsubscribe = tool.subscribe((point) => updates.push(point));
    tool.onHover({ x: 1, y: 2 });
    tool.onHover({ x: 5, y: 6 });
    clock.advance(LASER_FADE_MS * 2);
    expect(tool.getTrail()).toEqual([{ x: 5, y: 6, opacity: 1 }]);
    tool.stop();
    clock.advance(LASER_FADE_MS / 2);
    expect(tool.getTrail()[0]?.opacity).toBeCloseTo(0.5);
    unsubscribe();
    tool.onHover({ x: 90, y: 80 });
    expect(tool.getTrail()).toEqual([{ x: 90, y: 80, opacity: 1 }]);
    expect(updates).toEqual([{ x: 1, y: 2 }, { x: 5, y: 6 }, null]);
  });

  it("holds through mouse release, but fades after touch, pen lift or cancellation", () => {
    for (const type of ["mouse", "pen", "touch"]) {
      const clock = fakeClock();
      const tool = new LaserTool({ now: clock.now });
      tool.onGestureStart({ x: 10, y: 10 });
      tool.onGestureEnd({ x: 12, y: 10 }, NO_MODIFIERS, 0, type);
      clock.advance(LASER_FADE_MS);
      expect(tool.getTrail().length).toBe(type === "mouse" ? 1 : 0);
      tool.onGestureCancel();
      clock.advance(LASER_FADE_MS);
      expect(tool.getTrail()).toEqual([]);
    }
  });

  it("never touches a scene or history (purely ephemeral) — it takes no such deps", () => {
    // Constructing with no deps must work: the tool has nothing to persist.
    expect(() => new LaserTool()).not.toThrow();
  });
});
