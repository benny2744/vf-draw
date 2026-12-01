import { describe, expect, it } from "vitest";
import type { FreedrawPoint } from "../elements/freedraw-element";
import { halfFitPenPath } from "./half-path";

describe("halfFitPenPath", () => {
  const sample: FreedrawPoint[] = [
    [0, 0, 0.2], [2, 1, 0.3], [5, -1, 0.4], [8, 2, 0.5], [11, 0, 0.6],
    [14, 3, 0.7], [17, 0, 0.8], [22, 1, 0.9], [28, 0, 1],
  ];

  it("matches the tested half-strength quadratic fit", () => {
    const expected = [
      [0, 0], [1.9271207919143005, 0.6129875215132565], [4.924974513219181, -0.4204986852832896],
      [8.095250114730273, 1.4717784027169836], [10.90684410297662, 0.6185004549598135],
      [13.969759835679563, 2.1999618673913863], [17.175828971330336, 0.5363155717100951],
      [21.967320778601053, 0.8022805129350918], [28, 0],
    ];
    const result = halfFitPenPath(sample, 1);
    expect(result).toHaveLength(sample.length);
    result.forEach((point, index) => {
      expect(point[0]).toBeCloseTo(expected[index]![0]!, 10);
      expect(point[1]).toBeCloseTo(expected[index]![1]!, 10);
      expect(point[2]).toBe(sample[index]![2]);
    });
  });

  it("keeps taps, duplicates, endpoints, and pressure", () => {
    const tap: FreedrawPoint[] = [[4, 5, 0.4]];
    expect(halfFitPenPath(tap, 1)).toEqual(tap);
    const duplicates: FreedrawPoint[] = [[2, 2, 0.1], [2, 2, 0.5], [2, 2, 0.9]];
    expect(halfFitPenPath(duplicates, 1)).toEqual(duplicates);
    const input: FreedrawPoint[] = [[0, 0, 0.1], [4, 1, 0.2], [4, 1, 0.4], [8, 0, 0.9]];
    const result = halfFitPenPath(input, 1);
    expect(result[0]).toEqual(input[0]);
    expect(result.at(-1)).toEqual(input.at(-1));
    expect(result.map((point) => point[2])).toEqual(input.map((point) => point[2]));
    expect(result.flat().every(Number.isFinite)).toBe(true);
  });

  it("measures smoothing in screen pixels at capture zoom", () => {
    const halfScale = sample.map(([x, y, pressure]) => [x / 2, y / 2, pressure] as const);
    const result = halfFitPenPath(sample, 1);
    const scaled = halfFitPenPath(halfScale, 2);
    scaled.forEach((point, index) => {
      expect(point[0] * 2).toBeCloseTo(result[index]![0], 10);
      expect(point[1] * 2).toBeCloseTo(result[index]![1], 10);
    });
  });

  it("handles long sparse strokes without allocating a pixel grid", () => {
    const input: FreedrawPoint[] = [[0, 0, 0.1], [1_000_000_000, 30, 0.5], [2_000_000_000, 0, 0.9]];
    const result = halfFitPenPath(input, 1);
    expect(result).toHaveLength(3);
    expect(result.flat().every(Number.isFinite)).toBe(true);
    expect(result[0]).toEqual(input[0]);
    expect(result.at(-1)).toEqual(input.at(-1));
  });
});
