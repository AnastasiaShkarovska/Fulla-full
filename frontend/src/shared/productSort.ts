import type { SearchSort } from "../api/types";

/**
 * The product order of the catalogue (/) and the search (/search): one set of values, one URL
 * parameter (?sort=), one set of labels («Спочатку дешевші», «Спочатку дорожчі», «Спочатку
 * нові»). The first, «Спочатку дешевші», is the default and leaves the URL. «Вибір FULLA»
 * (`relevance`) is gone from the site: an old link with ?sort=relevance quietly gets the
 * default (the API still accepts it, the client never sends it). The filter panel's choice and
 * the search's «Сортування» list read and write the same parameter, so they always agree.
 */
export type ProductSort = Exclude<
  SearchSort,
  "relevance" | "random" | "discount"
>;

/**
 * The orders of the search's results (/search, /sales): the catalogue's, plus «Найбільша
 * знижка» (`discount`, sorted by the server). The catalogue never offers it.
 */
export type ResultsSort = ProductSort | "discount";

export const SORT_PARAM = "sort";

export const SORTS: readonly ProductSort[] = [
  "price_asc",
  "price_desc",
  "newest",
];

export const DEFAULT_SORT: ProductSort = "price_asc";

/** The search's «Сортування» list: the catalogue's orders and «Найбільша знижка». */
export const SEARCH_SORTS: readonly ResultsSort[] = [...SORTS, "discount"];

/** ?sort= of the URL; anything unknown (an old «relevance» too) is the default. */
export function sortOf(params: URLSearchParams): ProductSort {
  const sort = params.get(SORT_PARAM);
  return SORTS.find((s) => s === sort) ?? DEFAULT_SORT;
}

/**
 * The order the buyer chose in ?sort=, or null when none is chosen — then the catalogue (/)
 * shows its own random order (features/catalog/catalog.ts) and the search (/search) asks the
 * API for sort=random with the page load's seed.
 */
export function chosenSortOf(params: URLSearchParams): ProductSort | null {
  const sort = params.get(SORT_PARAM);
  return SORTS.find((s) => s === sort) ?? null;
}

/** The catalogue's `params` with the order chosen (every one stays in the URL); null removes it. */
export function withChosenSort(
  params: URLSearchParams,
  sort: ProductSort | null,
): URLSearchParams {
  const next = new URLSearchParams(params);
  if (sort === null) next.delete(SORT_PARAM);
  else next.set(SORT_PARAM, sort);
  return next;
}

/** `params` with the sort chosen; the default leaves the URL. Other parameters stay. */
export function withSort(
  params: URLSearchParams,
  sort: ProductSort,
): URLSearchParams {
  const next = new URLSearchParams(params);
  if (sort === DEFAULT_SORT) next.delete(SORT_PARAM);
  else next.set(SORT_PARAM, sort);
  return next;
}

interface Sortable {
  priceUah: number;
  /** ISO-8601; missing = never published (sorted last by «Спочатку нові»). */
  publishedAt?: string;
}

/**
 * The catalogue's cards in the chosen order, over the whole list it is given (the catalogue
 * gives every card of the feed). Stable: cards that compare equal keep their order.
 */
export function sortProducts<T extends Sortable>(
  items: readonly T[],
  sort: ProductSort,
): readonly T[] {
  const compare =
    sort === "price_asc"
      ? (a: T, b: T) => a.priceUah - b.priceUah
      : sort === "price_desc"
        ? (a: T, b: T) => b.priceUah - a.priceUah
        : (a: T, b: T) => publishedTime(b) - publishedTime(a);
  return [...items].sort(compare);
}

function publishedTime(item: Sortable): number {
  const time =
    item.publishedAt === undefined ? NaN : Date.parse(item.publishedAt);
  return Number.isNaN(time) ? Number.NEGATIVE_INFINITY : time;
}
