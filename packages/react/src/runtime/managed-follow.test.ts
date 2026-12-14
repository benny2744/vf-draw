import { describe, expect, it } from "vitest";
import { managedFollowState } from "./managed-follow";

const first = { peerId: "first", pageId: "one", viewport: { x: 1, y: 2, zoom: 1 } };
const second = { peerId: "second", pageId: "two", viewport: { x: 3, y: 4, zoom: 2 } };

describe("managed locked follow", () => {
  it("uses the exact target even with multiple peers and never falls back for null or missing targets", () => {
    expect(managedFollowState("second", [first, second], "two")).toEqual({ pageId: null, viewport: second.viewport });
    expect(managedFollowState(null, [first], "one")).toEqual({ pageId: null, viewport: null });
    expect(managedFollowState("missing", [first], "one")).toEqual({ pageId: null, viewport: null });
    expect(managedFollowState("second", [first], "one")).toEqual({ pageId: null, viewport: null });
  });
  it("waits for the target page before applying its viewport", () => {
    expect(managedFollowState("second", [first, second], "one")).toEqual({ pageId: "two", viewport: null });
    expect(managedFollowState("second", [first, second], "two")).toEqual({ pageId: null, viewport: second.viewport });
    expect(managedFollowState("second", [{ ...second, viewport: null }], "one")).toEqual({ pageId: "two", viewport: null });
  });
  it("supports peers without page information on the current page", () => {
    expect(managedFollowState("first", [{ ...first, pageId: undefined }], "one").viewport).toEqual(first.viewport);
  });
});
