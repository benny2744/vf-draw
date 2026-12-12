import { describe, expect, it, vi } from "vitest";
import type { RemotePeerPresence } from "@benny2744/collab-client";
import { RemoteCursors } from "./remote-cursors";

const peer = (peerId: string, x: number, overrides: Partial<RemotePeerPresence> = {}): RemotePeerPresence => ({
  peerId, name: peerId, color: "blue", idle: false, selectedElementIds: [], viewport: null,
  point: { x, y: 2, laser: true }, ...overrides,
});

describe("remote laser pointers", () => {
  it("samples each peer independently, without turning repeated frames into new points", () => {
    const cursors = new RemoteCursors();
    cursors.update([peer("a", 1), peer("b", 8)], "one");
    cursors.read();
    cursors.update([peer("a", 3), peer("b", 8)], "one");
    expect(cursors.read().map((c) => c.laserTrail?.map((p) => p.x))).toEqual([[1, 3], [8]]);
    cursors.update([peer("a", 0, { point: { x: 4, y: 5 } })], "one");
    expect(cursors.read()).toEqual([{ id: "a", name: "a", color: "blue", point: { x: 4, y: 5 } }]);
  });

  it("lets a tap fade after release without drawing a line to the next touch", () => {
    vi.useFakeTimers();
    try {
      const cursors = new RemoteCursors();
      cursors.update([peer("a", 1)], "one");
      cursors.update([peer("a", 1, { point: null })], "one");
      expect(cursors.read()[0]?.laserTrail).toHaveLength(1);
      vi.advanceTimersByTime(1000);
      expect(cursors.read()).toEqual([]);
      cursors.update([peer("a", 3)], "one");
      expect(cursors.read()[0]?.laserTrail).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("drops stale, absent and off-page lasers, with no bridge when they return", () => {
    const cursors = new RemoteCursors();
    for (const peers of [[], [peer("a", 1, { idle: true })], [peer("a", 1, { pageId: "two" })]]) {
      cursors.update([peer("a", 1)], "one");
      cursors.update(peers, "one");
      expect(cursors.read()).toEqual([]);
      cursors.update([peer("a", 4)], "one");
      expect(cursors.read()[0]?.laserTrail).toHaveLength(1);
    }
    cursors.update([peer("a", 9)], "two");
    expect(cursors.read()[0]?.laserTrail).toHaveLength(1);
  });
});
