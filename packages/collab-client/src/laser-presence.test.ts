import { describe, expect, it, vi } from "vitest";
import { decryptEnvelope, generateRoomKey, importRoomKey } from "./message-codec";
import { PresenceBroadcaster } from "./presence-broadcaster";
import type { PresenceSendDeps } from "./presence-broadcaster";

async function freshSendDeps(send: (data: string) => boolean): Promise<PresenceSendDeps> {
  const roomKey = await importRoomKey(await generateRoomKey());
  return { roomKey, send };
}

describe("laser presence", () => {
  it("keeps a minute of continuous pointing below the relay limit", () => {
    vi.useFakeTimers();
    try {
      const getSendDeps = vi.fn(() => null);
      const broadcaster = new PresenceBroadcaster({ userName: "Alice", userColor: "#fff", throttleMs: 50, getSendDeps });
      for (let x = 0; x < 6000; x++) {
        broadcaster.updateCursor({ x, y: 2, laser: true });
        vi.advanceTimersByTime(10);
      }
      expect(getSendDeps.mock.calls.length).toBeLessThanOrEqual(481);
      expect(getSendDeps.mock.calls.length).toBeGreaterThan(400);
    } finally {
      vi.useRealTimers();
    }
  });

  it("sends the newest encrypted laser cursor even when a viewport update follows within the throttle window", async () => {
    const send = vi.fn<(data: string) => boolean>(() => true);
    const sendDeps = await freshSendDeps(send);
    const broadcaster = new PresenceBroadcaster({ userName: "Alice", userColor: "#fff", throttleMs: 100, getSendDeps: () => sendDeps });
    broadcaster.updateCursor({ x: 1, y: 2 });
    await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
    broadcaster.updateCursor({ x: 3, y: 4, laser: true });
    broadcaster.setLocalViewport({ x: 10, y: 20, zoom: 1 });
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    const decrypted = await decryptEnvelope(sendDeps.roomKey, JSON.parse(send.mock.calls[1]![0]), { compress: false });
    expect(decrypted).toEqual({ ok: true, payload: expect.objectContaining({ point: { x: 3, y: 4, laser: true }, viewport: { x: 10, y: 20, zoom: 1 } }) });
  });

  it("broadcasts clearing the laser cursor", async () => {
    const send = vi.fn<(data: string) => boolean>(() => true);
    const sendDeps = await freshSendDeps(send);
    const broadcaster = new PresenceBroadcaster({ userName: "Alice", userColor: "#fff", throttleMs: 50, getSendDeps: () => sendDeps });
    broadcaster.updateCursor({ x: 1, y: 2, laser: true });
    await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
    broadcaster.updateCursor(null);
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    const decrypted = await decryptEnvelope(sendDeps.roomKey, JSON.parse(send.mock.calls[1]![0]), { compress: false });
    expect(decrypted).toEqual({ ok: true, payload: expect.objectContaining({ point: null }) });
  });

  it("clears a laser on page change and never revives a pending old-page cursor", async () => {
    const send = vi.fn<(data: string) => boolean>(() => true);
    const sendDeps = await freshSendDeps(send);
    const broadcaster = new PresenceBroadcaster({ userName: "Alice", userColor: "#fff", throttleMs: 150, getSendDeps: () => sendDeps });
    broadcaster.setLocalPage("first");
    await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
    broadcaster.updateCursor({ x: 1, y: 2, laser: true });
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    broadcaster.updateCursor({ x: 3, y: 4, laser: true });
    broadcaster.setLocalPage("second");
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(4));
    for (const call of send.mock.calls.slice(2)) {
      const decrypted = await decryptEnvelope(sendDeps.roomKey, JSON.parse(call[0]), { compress: false });
      expect(decrypted).toEqual({ ok: true, payload: expect.objectContaining({ point: null, pageId: "second" }) });
    }
  });
});
