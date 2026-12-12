import { describe, expect, it, vi } from "vitest";
import { createRectangleElement, Scene } from "@benny2744/engine";
import { LayerVisibility } from "./layer-visibility";
import { decryptEnvelope, encryptEnvelope, generateRoomKey, importRoomKey } from "./message-codec";
import { flushElementDeltas } from "./outbound-sync";

describe("layer visibility ordering", () => {
  it("reveals above each sent tombstone independently on each page", () => {
    const visibility = new LayerVisibility();
    const scene = new Scene();
    const layer = scene.addLayer("answers");
    scene.setActiveLayer(layer.id);
    const element = scene.addElement(createRectangleElement({ x: 0, y: 0, width: 10, height: 10 }));
    scene.setLayerAudience(layer.id, "admins");
    visibility.hide(element.id, "first");
    visibility.hide(element.id, "second");
    const first = visibility.prepareTombstone(element, "first")!;
    const second = visibility.prepareTombstone(element, "second")!;
    expect(visibility.commitTombstone(scene, element, first, "first")).toBe(true);
    expect(visibility.commitTombstone(scene, element, second, "second")).toBe(true);
    visibility.reveal(scene, element, "first");
    const revealed = scene.getElement(element.id)!;
    expect(revealed.version).toBeGreaterThan(first.element.version);
    // The second page retains its own hide until its reveal is applied.
    const nextSecond = visibility.prepareTombstone(revealed, "second");
    expect(nextSecond).toBeNull();
    visibility.hide(element.id, "second");
    expect(visibility.prepareTombstone(revealed, "second")!.element.version).toBeGreaterThan(second.element.version);
  });

  it("retries a hide when the element changes while its tombstone is being encrypted", async () => {
    const visibility = new LayerVisibility();
    const scene = new Scene();
    const layer = scene.addLayer("answers");
    scene.setActiveLayer(layer.id);
    const element = scene.addElement(createRectangleElement({ x: 0, y: 0, width: 10, height: 10 }));
    scene.setLayerAudience(layer.id, "admins");
    visibility.hide(element.id, "page");
    const roomKey = await importRoomKey(await generateRoomKey());
    const send = vi.fn<(data: string) => boolean>(() => true);
    const versions = new Map<string, number>();
    let release: (() => void) | undefined;
    let count = 0;
    const encrypt = vi.fn(async (key: CryptoKey, type: string, payload: unknown) => {
      if (++count === 2) await new Promise<void>((resolve) => { release = resolve; });
      return encryptEnvelope(key, type, payload);
    });
    const pending = flushElementDeltas({ scene, pageId: "page", isAdmin: true, layerVisibility: visibility, roomKey, send, encryptEnvelope: encrypt }, versions);
    await vi.waitFor(() => expect(release).toBeDefined());
    const changed = scene.updateElement(element.id, { x: 25 })!;
    release!();
    await pending;
    expect(send.mock.calls.map(([frame]) => JSON.parse(frame).audience)).toEqual(["admins"]);
    await flushElementDeltas({ scene, pageId: "page", isAdmin: true, layerVisibility: visibility, roomKey, send }, versions);
    const sent = JSON.parse(send.mock.calls.at(-1)![0]);
    const decrypted = await decryptEnvelope(roomKey, sent);
    expect(sent.audience).toBe("others");
    expect(decrypted).toMatchObject({ ok: true, payload: { pageId: "page", element: { id: element.id, x: 25, isDeleted: true, version: changed.version + 1 } } });
  });

  it("drops an encrypted hide after a reveal and a subsequent hide", () => {
    const visibility = new LayerVisibility();
    const scene = new Scene();
    const layer = scene.addLayer("answers");
    scene.setActiveLayer(layer.id);
    const element = scene.addElement(createRectangleElement({ x: 0, y: 0, width: 1, height: 1 }));
    scene.setLayerAudience(layer.id, "admins");
    visibility.hide(element.id);
    const old = visibility.prepareTombstone(element)!;
    visibility.reveal(scene, element);
    visibility.hide(element.id);
    expect(visibility.commitTombstone(scene, element, old)).toBe(false);
    expect(visibility.prepareTombstone(scene.getElement(element.id)!)!.element.version).toBeGreaterThan(old.element.version);
  });
});
