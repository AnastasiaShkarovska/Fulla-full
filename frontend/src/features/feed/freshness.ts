/**
 * «Новинка» and «Популярне» in the swipe feed (ADR-0031 п. 5, 6). Pure functions only.
 */
import type { PopularProduct } from "../../api/types";
import { FEED_RULES } from "./feedRules";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Days since publishing; null for a card without a (valid) date. */
function ageDays(publishedAt: string | undefined, now: number): number | null {
  if (publishedAt === undefined) return null;
  const time = Date.parse(publishedAt);
  if (Number.isNaN(time)) return null;
  return Math.max(0, (now - time) / DAY_MS);
}

/** «Новинка»: published less than newForDays days ago. */
export function isNew(publishedAt: string | undefined, now: number): boolean {
  const age = ageDays(publishedAt, now);
  return age !== null && age < FEED_RULES.newForDays;
}

/**
 * When most of the catalogue was published: the median publishing time of the cards (null
 * without dates). A whole catalogue imported at once is not «Новинка», only what came after it.
 */
export function catalogBaseline(
  cards: readonly { publishedAt?: string }[],
): number | null {
  const times = cards
    .map((card) =>
      card.publishedAt === undefined ? NaN : Date.parse(card.publishedAt),
    )
    .filter((time) => !Number.isNaN(time))
    .sort((a, b) => a - b);
  if (times.length === 0) return null;
  return times[Math.floor(times.length / 2)] ?? null;
}

/**
 * «Новинка» in the deck: published less than newForDays days ago AND at least a day after most
 * of the catalogue (catalogBaseline); without a baseline it is just isNew.
 */
export function isFresh(
  publishedAt: string | undefined,
  now: number,
  baseline: number | null | undefined,
): boolean {
  if (!isNew(publishedAt, now)) return false;
  if (baseline === null || baseline === undefined) return true;
  return Date.parse(publishedAt!) - baseline >= DAY_MS;
}

/**
 * The boost of a new card: newMaxBoost on the day of publishing, falling linearly to 1 on day
 * newForDays (and 1 after it, or without a date).
 */
export function noveltyFactor(
  publishedAt: string | undefined,
  now: number,
): number {
  const age = ageDays(publishedAt, now);
  if (age === null || age >= FEED_RULES.newForDays) return 1;
  return 1 + (FEED_RULES.newMaxBoost - 1) * (1 - age / FEED_RULES.newForDays);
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
