/**
 * «Новинка» and «Популярне» in the swipe feed (ADR-0031 п. 5, 6). Pure functions only.
 */
import type { PopularProduct } from "../../api/types";
import { FEED_RULES } from "./feedRules";

/** What «Новинка» needs of a card: the server's rule and its dates (api/types.ts FeedCard). */
export interface NewArrivalFields {
  isNew?: boolean;
  firstPublishedAt?: string;
  newUntil?: string;
}

/**
 * «Новинка» (ADR-0036): the server's ONE rule — first published within the last
 * `newArrivalDays` (14) days, `isNew` on every card. A republished or re-imported card is not
 * new again; the feed has no rule of its own. With `now`, a card whose `newUntil` has passed
 * since it was loaded is no longer new.
 */
export function isNew(card: NewArrivalFields, now?: number): boolean {
  if (card.isNew !== true) return false;
  if (now === undefined || card.newUntil === undefined) return true;
  const until = Date.parse(card.newUntil);
  return Number.isNaN(until) || now < until;
}

/**
 * The boost of a new card: newMaxBoost on the day of its first publication, falling linearly to
 * 1 at `newUntil` (and 1 for a card that isn't new, or without its dates).
 */
export function noveltyFactor(card: NewArrivalFields, now: number): number {
  if (!isNew(card, now)) return 1;
  if (card.firstPublishedAt === undefined || card.newUntil === undefined) {
    return 1;
  }
  const first = Date.parse(card.firstPublishedAt);
  const until = Date.parse(card.newUntil);
  if (Number.isNaN(first) || Number.isNaN(until) || until <= first) return 1;
  const left = Math.min(1, Math.max(0, (until - now) / (until - first)));
  return 1 + (FEED_RULES.newMaxBoost - 1) * left;
}

/** The likes of the last popularWindowHours per product, and the «Популярне» ones. */
export interface Popularity {
  likes: ReadonlyMap<string, number>;
  /** The top popularTopShare of the liked products (at least one when any is liked). */
  top: ReadonlySet<string>;
  maxLikes: number;
}

export const NO_POPULARITY: Popularity = {
  likes: new Map(),
  top: new Set(),
  maxLikes: 0,
};

/** From the server's list (any order; products without likes are not in it). */
export function popularityFrom(
  items: readonly PopularProduct[] | undefined,
): Popularity {
  const liked = (items ?? []).filter((item) => item.likes > 0);
  if (liked.length === 0) return NO_POPULARITY;
  const sorted = [...liked].sort(
    (a, b) => b.likes - a.likes || a.productId.localeCompare(b.productId),
  );
  const topCount = Math.max(
    1,
    Math.ceil(sorted.length * FEED_RULES.popularTopShare),
  );
  return {
    likes: new Map(sorted.map((item) => [item.productId, item.likes])),
    top: new Set(sorted.slice(0, topCount).map((item) => item.productId)),
    maxLikes: sorted[0]!.likes,
  };
}

/**
 * A moderate boost by likes: 1 + (popularMaxBoost − 1) × likes / maxLikes — never above
 * popularMaxBoost, so a hit never pushes the small brands out (the brand quotas apply on top).
 */
export function popularityFactor(id: string, popularity: Popularity): number {
  const likes = popularity.likes.get(id) ?? 0;
  if (likes <= 0 || popularity.maxLikes <= 0) return 1;
  return (
    1 +
    (FEED_RULES.popularMaxBoost - 1) * Math.min(1, likes / popularity.maxLikes)
  );
}
