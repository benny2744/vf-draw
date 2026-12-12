import { describe, expect, it } from "vitest";
import { LaserTrail, LASER_FADE_MS } from "./laser-trail";

describe("LaserTrail", () => {
  it("deduplicates samples, preserves a stationary head, and fades exactly at the cutoff", () => {
    let now = 0;
    const trail = new LaserTrail(() => now);
    expect(trail.add({ x: 1, y: 2 })).toBe(true);
    expect(trail.add({ x: 1, y: 2 })).toBe(false);
    expect(trail.read()).toHaveLength(1);
    now = LASER_FADE_MS * 2;
    expect(trail.read()).toEqual([{ x: 1, y: 2, opacity: 1 }]);
    expect(trail.stop()).toBe(true);
    now += LASER_FADE_MS / 2;
    expect(trail.read()[0]!.opacity).toBeCloseTo(0.5);
    expect(trail.stop()).toBe(false);
    now += LASER_FADE_MS / 2;
    expect(trail.read()).toEqual([]);
  });

  it("bounds samples and starts a separate path after a stop", () => {
    let now = 0;
    const trail = new LaserTrail(() => now++);
    for (let x = 0; x < 140; x++) trail.add({ x, y: 0 });
    expect(trail.read()).toHaveLength(128);
    expect(trail.read()[0]!.x).toBe(12);
    trail.stop();
    trail.add({ x: 999, y: 1 });
    expect(trail.read()).toEqual([{ x: 999, y: 1, opacity: 1 }]);
  });

  it("keeps paths and clocks independent", () => {
    let firstTime = 0;
    let secondTime = 0;
    const first = new LaserTrail(() => firstTime);
    const second = new LaserTrail(() => secondTime);
    first.add({ x: 1, y: 1 });
    second.add({ x: 2, y: 2 });
    first.stop();
    second.stop();
    firstTime = LASER_FADE_MS;
    secondTime = LASER_FADE_MS / 2;
    expect(first.read()).toEqual([]);
    expect(second.read()[0]!.opacity).toBeCloseTo(0.5);
  });
});
