import { describe, expect, it, vi } from "vitest";
import { createFreedrawElement } from "../elements/freedraw-element";
import { halfFitPenPath } from "./half-path";
import { createCamera, sceneToScreen } from "./camera";
import { buildFreedrawStrokeOptions, computeFreedrawOutline, computeFreedrawSceneOutline, drawElementFreedraw, freedrawSceneRadius } from "./freedraw-renderer";
import type { FreedrawDrawContext2D } from "./freedraw-renderer";

function fakeCtx(): FreedrawDrawContext2D {
  return {
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    scale: vi.fn(),
    globalAlpha: 1,
    fillStyle: "",
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
  };
}

function zigzagPoints(count: number): Array<readonly [number, number, number]> {
  return Array.from({ length: count }, (_, i) => [i * 5, i % 2 === 0 ? 0 : 5, 0.5] as const);
}

describe("buildFreedrawStrokeOptions", () => {
  it("uses named nib settings without changing legacy pen options", () => {
    const element = createFreedrawElement({ x: 0, y: 0, points: [[0, 0, 0.5], [40, 0, 0.5]], strokeWidth: 1 });
    const camera = createCamera();
    expect(buildFreedrawStrokeOptions(element, camera)).toMatchObject({ thinning: 0.6, streamline: 0.5 });
    expect(buildFreedrawStrokeOptions({ ...element, penNib: "fineliner" }, camera)).toMatchObject({ thinning: 0, streamline: 0.25, last: true });
    expect(buildFreedrawStrokeOptions({ ...element, penNib: "fountain", penInProgress: true }, camera)).toMatchObject({ thinning: 0.3, last: false });
    expect(buildFreedrawStrokeOptions({ ...element, penNib: "brush" }, camera)).toMatchObject({ thinning: 0.8, end: { taper: 6 } });
    expect(buildFreedrawStrokeOptions({ ...element, penNib: "brush", penConstantWidth: true }, camera).end).toBeUndefined();
    expect(buildFreedrawStrokeOptions({ ...element, penNib: "brush", penConstantWidth: true, simulatePressure: true }, camera)).toMatchObject({ thinning: 0, simulatePressure: false });
    expect(buildFreedrawStrokeOptions({ ...element, penNib: "chisel", simulatePressure: true }, camera).simulatePressure).toBe(false);
    expect(buildFreedrawStrokeOptions({ ...element, points: [[0, 0, 0.5], [2, 0, 0.5]], penNib: "brush" }, camera).end).toBeUndefined();
    expect(buildFreedrawStrokeOptions({ ...element, points: [[0, 0, 0.5], [16, 0, 0.5]], penNib: "brush" }, camera).end).toBeUndefined();
    expect(buildFreedrawStrokeOptions({ ...element, points: [[0, 0, 0.5], [17, 0, 0.5]], penNib: "brush" }, camera).end).toEqual({ taper: 1 });
    expect(buildFreedrawStrokeOptions({ ...element, points: [[0, 0, 0.5], [22, 0, 0.5]], penNib: "brush" }, camera).end).toEqual({ taper: 6 });
  });
  it("scales size by strokeWidth and camera zoom", () => {
    const element = createFreedrawElement({ x: 0, y: 0, points: [[0, 0, 0.5]], strokeWidth: 2 });
    const options = buildFreedrawStrokeOptions(element, createCamera({ zoom: 3 }));
    expect(options.size).toBeGreaterThan(0);
    expect(options.size).toBe(buildFreedrawStrokeOptions(element, createCamera({ zoom: 1 })).size * 3);
  });

  it("carries the element's simulatePressure flag through verbatim", () => {
    const simulated = createFreedrawElement({ x: 0, y: 0, points: [[0, 0, 0.5]], simulatePressure: true });
    const real = createFreedrawElement({ x: 0, y: 0, points: [[0, 0, 0.5]], simulatePressure: false });
    expect(buildFreedrawStrokeOptions(simulated, createCamera()).simulatePressure).toBe(true);
    expect(buildFreedrawStrokeOptions(real, createCamera()).simulatePressure).toBe(false);
  });
});

describe("freedrawSceneRadius", () => {
  it("scales with strokeWidth but is independent of camera zoom (scene-space, not screen-space)", () => {
    expect(freedrawSceneRadius(2)).toBe(freedrawSceneRadius(1) * 2);
  });

  it("is always positive for a positive strokeWidth", () => {
    expect(freedrawSceneRadius(1)).toBeGreaterThan(0);
  });
});

describe("computeFreedrawOutline — determinism", () => {
  it("projects the exact scene outline at every zoom for named pens, including dots", () => {
    for (const penNib of ["fineliner", "fountain", "brush", "chisel"] as const) {
      for (const points of [[[0, 0, 0.5]] as const, [[0, 0, 0.4], [2, 4, 0.7], [14, 5, 0.2]] as const]) {
        const element = Object.freeze(createFreedrawElement({ x: 12, y: -9, points, strokeWidth: 0.2, penNib }));
        const sceneOutline = computeFreedrawSceneOutline(element);
        expect(computeFreedrawSceneOutline(element)).toBe(sceneOutline);
        for (const zoom of [0.1, 1, 3]) {
          const camera = createCamera({ zoom, scrollX: 11, scrollY: -17 });
          const expected = sceneOutline.map(([x, y]) => {
            const screen = sceneToScreen({ x, y }, camera);
            return [screen.x, screen.y];
          });
          expect(computeFreedrawOutline(element, camera)).toEqual(expected);
        }
      }
    }
  });
  it("makes chisel strokes narrower along the nib axis than across it", () => {
    function widthAtAngle(angle: number): number {
      const cosine = Math.cos(angle);
      const sine = Math.sin(angle);
      const points = Array.from({ length: 61 }, (_, i) => [i * 2 * cosine, i * 2 * sine, 0.5] as const);
      const element = createFreedrawElement({ x: 0, y: 0, points, strokeWidth: 1, penNib: "chisel" });
      const outline = computeFreedrawOutline(element, createCamera());
      const projected = outline.map(([x, y]) => [x * cosine + y * sine, -x * sine + y * cosine] as const);
      const intersections: number[] = [];
      projected.forEach(([x, y], i) => {
        const [nextX, nextY] = projected[(i + 1) % projected.length]!;
        if ((x < 60) !== (nextX < 60)) intersections.push(y + (nextY - y) * (60 - x) / (nextX - x));
      });
      return Math.max(...intersections) - Math.min(...intersections);
    }
    expect(widthAtAngle(Math.PI / 6)).toBeCloseTo(2.2, 1);
    expect(widthAtAngle(2 * Math.PI / 3)).toBeCloseTo(4, 1);
  });
  it("returns an empty array for an element with no points", () => {
    const element = createFreedrawElement({ x: 0, y: 0, points: [] });
    expect(computeFreedrawOutline(element, createCamera())).toEqual([]);
  });

  it("returns a non-empty closed polygon for a multi-point stroke", () => {
    const element = createFreedrawElement({ x: 0, y: 0, points: zigzagPoints(6) });
    const outline = computeFreedrawOutline(element, createCamera());
    expect(outline.length).toBeGreaterThan(0);
    for (const vertex of outline) expect(vertex).toHaveLength(2);
  });

  it("produces byte-identical outlines for the same element/camera across two calls (no hidden randomness)", () => {
    const element = createFreedrawElement({ x: 0, y: 0, points: zigzagPoints(6), seed: 1 });
    const camera = createCamera();
    expect(computeFreedrawOutline(element, camera)).toEqual(computeFreedrawOutline(element, camera));
  });

  it("renders fitted ink at its capture scale and keeps legacy and highlighter geometry", () => {
    const points = zigzagPoints(20);
    const base = createFreedrawElement({ x: 2, y: 3, points });
    const fitted = { ...base, halfFitCaptureZoom: 1.5 };
    const baked = { ...base, points: halfFitPenPath(points, 1.5) };
    for (const zoom of [0.5, 2]) {
      const camera = createCamera({ zoom });
      const outline = computeFreedrawOutline(fitted, camera);
      expect(outline).toEqual(computeFreedrawOutline(baked, camera));
      expect(outline).not.toEqual(computeFreedrawOutline(base, camera));
      expect(computeFreedrawOutline({ ...fitted, highlighter: true }, camera)).toEqual(
        computeFreedrawOutline({ ...base, highlighter: true }, camera),
      );
    }
  });

  it("produces a different outline when the camera zoom changes (screen-space geometry, not scene-space)", () => {
    const element = createFreedrawElement({ x: 0, y: 0, points: zigzagPoints(6) });
    const atZoom1 = computeFreedrawOutline(element, createCamera({ zoom: 1 }));
    const atZoom2 = computeFreedrawOutline(element, createCamera({ zoom: 2 }));
    expect(atZoom1).not.toEqual(atZoom2);
  });
});

describe("drawElementFreedraw", () => {
  it("wraps the fill call in save/restore, sets fillStyle from strokeColor, and sets globalAlpha from opacity", () => {
    const ctx = fakeCtx();
    const element = createFreedrawElement({ x: 0, y: 0, points: zigzagPoints(6), strokeColor: "#123456", opacity: 50 });

    drawElementFreedraw(ctx, element, createCamera());

    expect(ctx.save).toHaveBeenCalledTimes(1);
    expect(ctx.restore).toHaveBeenCalledTimes(1);
    expect(ctx.globalAlpha).toBe(0.5);
    expect(ctx.fillStyle).toBe("#123456");
    expect(ctx.beginPath).toHaveBeenCalledTimes(1);
    expect(ctx.closePath).toHaveBeenCalledTimes(1);
    expect(ctx.fill).toHaveBeenCalledTimes(1);
  });

  it("skips drawing entirely (no save/fill) for an element with no points", () => {
    const ctx = fakeCtx();
    const element = createFreedrawElement({ x: 0, y: 0, points: [] });

    drawElementFreedraw(ctx, element, createCamera());

    expect(ctx.save).not.toHaveBeenCalled();
    expect(ctx.fill).not.toHaveBeenCalled();
  });

  it("applies a rotate transform around the element's screen-space bbox center when angle is non-zero", () => {
    const ctx = fakeCtx();
    const element = createFreedrawElement({
      x: 0,
      y: 0,
      width: 20,
      height: 20,
      points: zigzagPoints(6),
      angle: Math.PI / 4,
    });

    drawElementFreedraw(ctx, element, createCamera());

    expect(ctx.translate).toHaveBeenCalledWith(10, 10);
    expect(ctx.rotate).toHaveBeenCalledWith(Math.PI / 4);
    expect(ctx.translate).toHaveBeenCalledWith(-10, -10);
  });

  it("skips the rotate transform entirely when angle is 0", () => {
    const ctx = fakeCtx();
    const element = createFreedrawElement({ x: 0, y: 0, points: zigzagPoints(6), angle: 0 });

    drawElementFreedraw(ctx, element, createCamera());

    expect(ctx.rotate).not.toHaveBeenCalled();
  });
});

describe("computeFreedrawOutline — constant-width strokes", () => {
  /**
   * Half-widths of the ink band along a stroke drawn straight down the `y = 0` axis: for such a
   * stroke every outline vertex's `|y|` IS the band's half-width at that `x`. Measured this way
   * rather than by pairing outline vertices, because `getStroke`'s closed loop does not order its
   * two sides as mirror indices — the round end caps interleave, which pairs unrelated vertices.
   *
   * The `x` range is trimmed to the stroke's interior so those same end caps (which taper to a
   * point by design, at any pressure) never enter the measurement.
   */
  function interiorHalfWidths(outline: Array<[number, number]>, fromX: number, toX: number): number[] {
    return outline.filter(([x]) => x >= fromX && x <= toX).map(([, y]) => Math.abs(y));
  }

  /** A straight horizontal stroke, so every sample's ink band is perpendicular to the same axis. */
  function straightStroke(pressures: number[], simulatePressure: boolean) {
    return createFreedrawElement({
      x: 0,
      y: 0,
      strokeWidth: 4,
      simulatePressure,
      points: pressures.map((pressure, index) => [index * 20, 0, pressure] as [number, number, number]),
    });
  }

  it("varying recorded pressure produces a visibly varying width (the behavior the preference removes)", () => {
    const outline = computeFreedrawOutline(straightStroke([0.05, 0.35, 0.7, 1, 0.4, 0.1], false), createCamera());
    const widths = interiorHalfWidths(outline, 30, 70);

    expect(widths.length).toBeGreaterThan(2);
    expect(Math.max(...widths) - Math.min(...widths)).toBeGreaterThan(0.5);
  });

  it("the constant-width recipe (neutral pressure everywhere + simulation off) produces a uniform band", () => {
    // Exactly what `FreedrawTool` commits with the preference on: every sample at the neutral
    // pressure, `simulatePressure: false`.
    const pressures = Array.from({ length: 6 }, () => 0.5);
    const outline = computeFreedrawOutline(straightStroke(pressures, false), createCamera());
    const widths = interiorHalfWidths(outline, 30, 70);

    expect(widths.length).toBeGreaterThan(2);
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(0.05);
  });
});
