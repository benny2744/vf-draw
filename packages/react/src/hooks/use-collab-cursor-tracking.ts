/**
 * Converts local pointermove/pointerleave events on `containerRef` into scene-coordinate cursor
 * broadcasts for collaborators — mirrors `@benny2744/engine`'s `PointerEventPipeline.toScenePoint`
 * exactly (`clientX`/`clientY` minus the container's bounding rect, then `screenToScene`) so a remote
 * peer's cursor lands in the same place a local click would. A separate listener pair, not folded into
 * the pointer pipeline itself: this is presence bookkeeping, not a tool gesture, so it must keep firing
 * regardless of which tool is active or whether a gesture is in progress.
 */
import { useEffect } from "react";
import type { RefObject } from "react";
import { screenToScene } from "@benny2744/engine";
import type { PresencePoint } from "@benny2744/collab-client";
import type { Camera, LaserTool } from "@benny2744/engine";

export interface UseCollabCursorTrackingOptions {
  containerRef: RefObject<HTMLElement | null>;
  getCamera(): Camera;
  laserTool?: LaserTool;
  onCursorMove(point: PresencePoint | null): void;
  /** Only attach listeners (and broadcast) while a session is actually connected — collaboration is opt-in, so an idle/disconnected session must never pay for pointer tracking. */
  active: boolean;
}

export function useCollabCursorTracking(options: UseCollabCursorTrackingOptions): void {
  const { containerRef, getCamera, onCursorMove, active, laserTool } = options;

  useEffect(() => {
    if (!active) return;
    const element = containerRef.current;
    if (!element) return;

    // The input pipeline owns laser gestures, including taps, cancellation and temporary panning.
    const unsubscribe = laserTool?.subscribe((point) => onCursorMove(point && { ...point, laser: true }));
    const handleMove = (event: PointerEvent) => {
      if (laserTool?.isPointing()) return;
      const rect = element.getBoundingClientRect();
      const point = screenToScene({ x: event.clientX - rect.left, y: event.clientY - rect.top }, getCamera());
      onCursorMove(point);
    };
    const handleLeave = () => onCursorMove(null);

    element.addEventListener("pointermove", handleMove);
    element.addEventListener("pointerleave", handleLeave);
    return () => {
      unsubscribe?.();
      element.removeEventListener("pointermove", handleMove);
      element.removeEventListener("pointerleave", handleLeave);
      onCursorMove(null);
    };
  }, [containerRef, getCamera, onCursorMove, active, laserTool]);
}
