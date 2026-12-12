import { randomVersionNonce } from "@benny2744/engine";
import type { AnyElement, Scene } from "@benny2744/engine";

/** Tracks the public history of elements hidden by an admin, across every page. */
export class LayerVisibility {
  private readonly publicElements = new Set<string>();
  private readonly pendingHides = new Set<string>();
  private readonly tombstoneVersions = new Map<string, number>();
  private readonly generations = new Map<string, number>();

  private key(id: string, pageId?: string): string {
    return pageId === undefined ? id : `${pageId}/${id}`;
  }

  clear(): void {
    this.publicElements.clear();
    this.pendingHides.clear();
    this.tombstoneVersions.clear();
    this.generations.clear();
  }

  markPublic(id: string, pageId?: string): void {
    this.publicElements.add(this.key(id, pageId));
  }

  hide(id: string, pageId?: string): void {
    const key = this.key(id, pageId);
    this.pendingHides.add(key);
    this.generations.set(key, (this.generations.get(key) ?? 0) + 1);
  }

  reveal(scene: Scene, element: AnyElement, pageId?: string): void {
    const key = this.key(element.id, pageId);
    const lastTombstone = this.tombstoneVersions.get(key);
    this.generations.set(key, (this.generations.get(key) ?? 0) + 1);
    this.pendingHides.delete(key);
    this.tombstoneVersions.delete(key);
    if (lastTombstone !== undefined && lastTombstone >= element.version) {
      scene.applyRemoteElement({ ...element, version: lastTombstone + 1, versionNonce: randomVersionNonce(), updated: Date.now() });
    } else {
      scene.updateElement(element.id, {});
    }
  }

  /** Reserve a candidate without consuming its pending hide during async encryption. */
  prepareTombstone(element: AnyElement, pageId?: string): { element: AnyElement; generation: number } | null {
    const key = this.key(element.id, pageId);
    if (!this.pendingHides.has(key) && !this.publicElements.has(key)) return null;
    return {
      element: { ...element, isDeleted: true, version: Math.max(element.version, this.tombstoneVersions.get(key) ?? 0) + 1, versionNonce: randomVersionNonce(), updated: Date.now() },
      generation: this.generations.get(key) ?? 0,
    };
  }

  /** Commit only if the scene and hide generation still match the encrypted candidate. */
  commitTombstone(scene: Scene, original: AnyElement, candidate: { element: AnyElement; generation: number }, pageId?: string): boolean {
    const key = this.key(original.id, pageId);
    const current = scene.getElement(original.id);
    if (!current || current.version !== original.version || scene.resolveLayer(current).audience !== "admins" ||
        (this.generations.get(key) ?? 0) !== candidate.generation ||
        (!this.pendingHides.has(key) && !this.publicElements.has(key))) return false;
    this.pendingHides.delete(key);
    this.publicElements.delete(key);
    this.tombstoneVersions.set(key, candidate.element.version);
    return true;
  }
}
