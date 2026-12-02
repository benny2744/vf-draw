/**
 * Scene-space geometry for named pen nibs. Scene elements are immutable snapshots,
 * so the outline used by hit testing, culling and export can be reused until an
 * edit replaces the element.
 */
import type { FreedrawElement } from "../elements/freedraw-element";
import { elementCenter, rotatePointAroundCenter } from "../elements/element-geometry";
import type { Point } from "./camera";
import { computeFreedrawSceneOutline } from "./freedraw-renderer";
import type { SceneRect } from "./viewport-culling";

export interface FreedrawInkGeometry {
  /** Unrotated scene-space polygon, matching the renderer before element rotation. */
  outline: Point[];
  bounds: SceneRect;
}

const cache = new WeakMap<FreedrawElement, FreedrawInkGeometry>();

export function freedrawInkGeometry(element: FreedrawElement): FreedrawInkGeometry {
  const cached = cache.get(element);
  if (cached) return cached;

  const outline = computeFreedrawSceneOutline(element).map(([x, y]) => ({ x, y }));
  const center = elementCenter(element);
  const rotated = outline.map((point) => rotatePointAroundCenter(point, center, element.angle));
  let bounds: SceneRect;
  if (rotated.length === 0) {
    bounds = { x: element.x, y: element.y, width: 0, height: 0 };
  } else {
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const point of rotated) {
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }
    bounds = { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  }
  const geometry = { outline, bounds };
  if (Object.isFrozen(element)) cache.set(element, geometry);
  return geometry;
}
