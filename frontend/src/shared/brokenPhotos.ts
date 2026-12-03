import { useSyncExternalStore } from "react";

/**
 * Cards whose photo did not load in this tab (the <img> failed: a 404, not an image). The
 * catalogue and the swipe feed leave them out, so a buyer never sees a card without a photo;
 * the brand's cabinet, its preview and «Вподобане» still show the placeholder (NFR-10). Kept in
 * memory only: a reload tries the photos again.
 */
let broken: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();

/** The photo of this card did not load. */
export function reportBrokenPhoto(cardId: string): void {
  if (broken.has(cardId)) return;
  broken = new Set([...broken, cardId]);
  for (const listener of listeners) listener();
}

/** The IDs of the cards whose photo did not load; a new set after every report. */
export function useBrokenPhotoIds(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** `items` without the cards whose photo did not load (the same array when there are none). */
export function withoutBrokenPhotos<T extends { id: string }>(
  items: readonly T[],
  brokenIds: ReadonlySet<string>,
): readonly T[] {
  return brokenIds.size === 0
    ? items
    : items.filter((item) => !brokenIds.has(item.id));
}

/** Tests only: forget every report. */
export function resetBrokenPhotos(): void {
  broken = new Set();
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function snapshot(): ReadonlySet<string> {
  return broken;
}
