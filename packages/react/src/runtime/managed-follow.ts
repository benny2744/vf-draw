import type { PresenceViewport } from "@benny2744/collab-client";

/** Resolve only the host-selected peer; a page change must finish before its viewport is used. */
export function managedFollowState(
  peerId: string | null,
  peers: ReadonlyArray<{ peerId: string; pageId?: string; viewport: PresenceViewport | null }>,
  activePageId: string,
): { pageId: string | null; viewport: PresenceViewport | null } {
  const peer = peerId === null ? undefined : peers.find((candidate) => candidate.peerId === peerId);
  if (!peer) return { pageId: null, viewport: null };
  if (peer.pageId !== undefined && peer.pageId !== activePageId) return { pageId: peer.pageId, viewport: null };
  return { pageId: null, viewport: peer.viewport };
}
