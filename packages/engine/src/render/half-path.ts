import type { FreedrawPoint } from "../elements/freedraw-element";

const MAX_RADIUS = 12;

/**
 * Fit a local quadratic along the distance traveled and move each input point
 * halfway toward that fit. The 1 px sampling grid is measured at capture zoom,
 * so the same hand movement gets the same smoothing at different canvas zooms.
 */
export function halfFitPenPath(points: readonly FreedrawPoint[], captureZoom: number): readonly FreedrawPoint[] {
  if (points.length < 3 || !Number.isFinite(captureZoom) || captureZoom <= 0) return points;

  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    const previous = points[i - 1]!;
    const point = points[i]!;
    lengths.push(lengths[i - 1]! + Math.hypot(point[0] - previous[0], point[1] - previous[1]) * captureZoom);
  }
  const total = lengths[lengths.length - 1]!;
  const segments = Math.round(total);
  const radius = Math.min(MAX_RADIUS, Math.floor(segments / 2));
  if (radius < 2 || !Number.isSafeInteger(segments)) return points;
  const step = total / segments;

  // For the center of an equally spaced, symmetric quadratic least-squares
  // fit, the coefficient for offset k is proportional to S4 - S2 * k².
  let second = 0;
  let fourth = 0;
  for (let offset = -radius; offset <= radius; offset++) {
    second += offset * offset;
    fourth += offset ** 4;
  }
  const coefficients: number[] = [];
  let coefficientSum = 0;
  for (let offset = -radius; offset <= radius; offset++) {
    const coefficient = fourth - second * offset * offset;
    coefficients.push(coefficient);
    coefficientSum += coefficient;
  }

  // Evaluate grid positions lazily. Very sparse strokes can span a huge canvas
  // distance, but we need only the neighborhoods of the captured points.
  const gridCache = new Map<number, readonly [number, number]>();
  function gridAt(index: number): readonly [number, number] {
    const cached = gridCache.get(index);
    if (cached) return cached;
    const distance = index * step;
    let low = 1;
    let high = lengths.length - 1;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (lengths[middle]! < distance) low = middle + 1;
      else high = middle;
    }
    const a = points[low - 1]!;
    const b = points[low]!;
    const span = lengths[low]! - lengths[low - 1]!;
    const fraction = Math.min(1, (distance - lengths[low - 1]!) / (span || 1));
    const result: readonly [number, number] = [
      a[0] + fraction * (b[0] - a[0]),
      a[1] + fraction * (b[1] - a[1]),
    ];
    gridCache.set(index, result);
    return result;
  }

  function paddedAt(index: number): readonly [number, number] {
    if (index < 0) {
      const start = gridAt(0);
      const reflected = gridAt(-index);
      return [2 * start[0] - reflected[0], 2 * start[1] - reflected[1]];
    }
    if (index > segments) {
      const end = gridAt(segments);
      const reflected = gridAt(2 * segments - index);
      return [2 * end[0] - reflected[0], 2 * end[1] - reflected[1]];
    }
    return gridAt(index);
  }

  const fitCache = new Map<number, readonly [number, number]>();
  function fittedAt(index: number): readonly [number, number] {
    const cached = fitCache.get(index);
    if (cached) return cached;
    let x = 0;
    let y = 0;
    for (let offset = -radius; offset <= radius; offset++) {
      const position = paddedAt(index + offset);
      const weight = coefficients[offset + radius]! / coefficientSum;
      x += position[0] * weight;
      y += position[1] * weight;
    }
    const result: readonly [number, number] = [x, y];
    fitCache.set(index, result);
    return result;
  }

  return points.map((point, index): FreedrawPoint => {
    if (index === 0 || index === points.length - 1) return point;
    const position = lengths[index]! / step;
    const lower = Math.min(segments - 1, Math.floor(position));
    const fraction = position - lower;
    const a = fittedAt(lower);
    const b = fittedAt(lower + 1);
    const x = a[0] + fraction * (b[0] - a[0]);
    const y = a[1] + fraction * (b[1] - a[1]);
    return [(point[0] + x) / 2, (point[1] + y) / 2, point[2]];
  });
}
