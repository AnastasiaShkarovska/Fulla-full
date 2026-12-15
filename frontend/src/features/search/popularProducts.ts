import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { getFeedSignals } from "../../api/client";
import type { FeedCard, PopularProduct } from "../../api/types";
import { useFeed } from "../../shared/feedQuery";
import { feedSignalsKey, SIGNALS_STALE_MS } from "../feed/feedSignals";

/*
 * «Можливо, тобі сподобається» of the empty search page: the popular products. The source is the
 * swipe feed's «Популярне» (ADR-0031): GET /api/feed/signals?place=all — the products liked in the
 * last 24 hours, most likes first — matched with the catalogue's own cards (the cached feed, the
 * same cards as «Усі товари»). When fewer were liked, the newest published cards fill the row.
 */

/** Cards in the row. */
export const POPULAR_COUNT = 10;
/** The place of the signals: the whole country (no buyer's place on the search page). */
export const POPULAR_PLACE = "all";

/**
 * The popular cards, in order: the liked ones (most likes first), then the newest published
 * (publishedAt), each with a photo, one card per model (as the catalogue shows them), at most
 * `count`.
 */
export function popularProducts(
  cards: readonly FeedCard[],
  likes: readonly PopularProduct[] | undefined,
  count: number = POPULAR_COUNT,
): FeedCard[] {
  const likesById = new Map<string, number>();
  for (const like of likes ?? []) {
    likesById.set(
      like.productId,
      (likesById.get(like.productId) ?? 0) + like.likes,
    );
  }
  const withPhoto = cards.filter(
    (card) => typeof card.photoUrl === "string" && card.photoUrl.trim() !== "",
  );
  const ranked = withPhoto
    .map((card, index) => ({ card, index, likes: likesById.get(card.id) ?? 0 }))
    .sort(
      (a, b) =>
        b.likes - a.likes ||
        (b.card.publishedAt ?? "").localeCompare(a.card.publishedAt ?? "") ||
        a.index - b.index,
    );
  const models = new Set<string>();
  const shown: FeedCard[] = [];
  for (const { card } of ranked) {
    const model = card.modelKey ?? `id:${card.id}`;
    if (models.has(model)) continue;
    models.add(model);
    shown.push(card);
    if (shown.length === count) break;
  }
  return shown;
}

export type PopularState =
  { status: "pending" } | { status: "ready"; items: readonly FeedCard[] };

/**
 * The popular cards for the empty search page; asks only while `enabled` (nothing found). The
 * row waits for the first cards of the feed and for the likes (a failed signals request is no
 * likes: the newest cards).
 */
export function usePopularProducts(enabled: boolean): PopularState {
  const feed = useFeed({ enabled });
  const signals = useQuery({
    queryKey: feedSignalsKey(POPULAR_PLACE),
    queryFn: () => getFeedSignals(POPULAR_PLACE),
    staleTime: SIGNALS_STALE_MS,
    retry: false,
    refetchOnWindowFocus: false,
    enabled,
  });
  const cards = feed.data?.items;
  const likes = signals.data?.popular;
  const items = useMemo(
    () => popularProducts(cards ?? [], likes),
    [cards, likes],
  );
  if (cards === undefined && !feed.isError) return { status: "pending" };
  if (signals.isPending && signals.fetchStatus !== "idle") {
    return { status: "pending" };
  }
  return { status: "ready", items };
}
