import { LaserTool } from "@benny2744/engine";
import type { RemoteCursorOverlay } from "@benny2744/engine";
import type { RemotePeerPresence } from "@benny2744/collab-client";

/** Sample incoming points once per presence change, then animate them at the local frame rate. */
export class RemoteCursors {
  private lasers = new Map<string, LaserTool>();
  private cursors: RemoteCursorOverlay[] = [];
  private pageId?: string;

  update(peers: readonly RemotePeerPresence[], pageId: string): void {
    const next = new Map<string, LaserTool>();
    this.cursors = [];
    for (const { peerId: id, name, color, point, pageId: page, idle } of peers) {
      if (page !== undefined && page !== pageId) continue;
      const previous = this.pageId === pageId ? this.lasers.get(id) : undefined;
      if (!point) {
        // A lifted finger can send a clear only milliseconds after the first sample.
        // Let that point fade, but never keep it across page changes or disconnects.
        if (previous) {
          previous.stop();
          const head = previous.getTrail().at(-1);
          if (head) {
            next.set(id, previous);
            this.cursors.push({ id, name: "", color, point: head });
          }
        }
        continue;
      }
      if (point.laser) {
        if (idle) continue;
        const laser = previous ?? new LaserTool();
        laser.onHover(point);
        next.set(id, laser);
      }
      this.cursors.push({ id, name, color, point });
    }
    this.pageId = pageId;
    this.lasers = next;
  }

  read(): readonly RemoteCursorOverlay[] {
    if (!this.lasers.size) return this.cursors;
    return this.cursors.flatMap((cursor) => {
      const laser = this.lasers.get(cursor.id);
      if (!laser) return [cursor];
      const laserTrail = laser.getTrail();
      return laserTrail.length ? [{ ...cursor, laserTrail }] : [];
    });
  }
}
