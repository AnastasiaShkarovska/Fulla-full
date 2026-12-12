/**
 * What the swipe feed gets from the server besides the cards (ADR-0031), once per visit and
 * place — never per swipe:
 * - GET /api/feed/signals: the «сезонний профіль» of the buyer's place and the likes of the last
 *   24 hours (cached on the server; here kept fresh for SIGNALS_STALE_MS);
 * - a buyer's swipes of the last 14 days (POST /api/me/swipes), merged with this browser's.
 * Errors never reach the buyer: without signals the feed uses the season of the date alone.
 */
import { useQuery } from "@tanstack/react-query";
import { deleteSwipe, getFeedSignals, postSwipes } from "../../api/client";
import type { FeedSignals, SwipeItem } from "../../api/types";

/** The server refreshes the weather every 3 hours and the likes every few minutes. */
export const SIGNALS_STALE_MS = 10 * 60 * 1000;

export function feedSignalsKey(place: string) {
  return ["feed", "signals", place] as const;
}

/** The signals for the place («all», «region:…», «city:…»); undefined until (or unless) loaded. */
export function useFeedSignals(place: string): FeedSignals | undefined {
  const query = useQuery({
    queryKey: feedSignalsKey(place),
    queryFn: () => getFeedSignals(place),
    staleTime: SIGNALS_STALE_MS,
    retry: false,
    refetchOnWindowFocus: false,
  });
  return query.data;
}

/** Local `{id → ms}` as the API's items. */
export function toSwipeItems(
  viewedAt: Readonly<Record<string, number>>,
): SwipeItem[] {
  return Object.entries(viewedAt).map(([productId, at]) => ({
    productId,
    swipedAt: new Date(at).toISOString(),
  }));
}

/** The API's items as `{id, at}`; an unreadable date is dropped. */
export function fromSwipeItems(
  items: readonly SwipeItem[],
): { id: string; at: number }[] {
  return items
    .map((item) => ({ id: item.productId, at: Date.parse(item.swipedAt) }))
    .filter((item) => !Number.isNaN(item.at));
}

/**
 * A buyer's swipes: this browser's go up, the server's come back (a later date wins). At most
 * 500 per call, like the favourites; the newest are sent first.
 */
export async function syncSwipes(
  viewedAt: Readonly<Record<string, number>>,
): Promise<{ id: string; at: number }[]> {
  const items = toSwipeItems(viewedAt)
    .sort((a, b) => b.swipedAt.localeCompare(a.swipedAt))
    .slice(0, 500);
  const response = await postSwipes(items);
  return fromSwipeItems(response.items);
}

/** One decision of a buyer, in the background. */
export function sendSwipe(productId: string, at: number): void {
  postSwipes([{ productId, swipedAt: new Date(at).toISOString() }]).catch(
    () => undefined,
  );
}

/** «Повернути попередню» of a buyer, in the background. */
export function forgetSwipe(productId: string): void {
  deleteSwipe(productId).catch(() => undefined);
}
