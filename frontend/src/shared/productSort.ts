import type { SearchSort } from "../api/types";

/**
 * The product order of the catalogue (/) and the search (/search): one set of values, one URL
 * parameter (?sort=), one set of labels («Вибір FULLA», «Спочатку дешевші», …). «Вибір FULLA»
 * (`relevance`, the default) leaves the URL: the catalogue's own order, the search's
 * relevance. The filter panel's choice and the search's «Сортування» list read and write the
 * same parameter, so they always agree.
 */
export type ProductSort = SearchSort;

export const SORT_PARAM = "sort";
export const DEFAULT_SORT: ProductSort = "relevance";

export const SORTS: readonly ProductSort[] = [
  "relevance",
  "price_asc",
  "price_desc",
  "newest",
];

/** ?sort= of the URL; anything unknown is the default. */
export function sortOf(params: URLSearchParams): ProductSort {
  const sort = params.get(SORT_PARAM);
  return SORTS.find((s) => s === sort) ?? DEFAULT_SORT;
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
 * gives every card of the feed). Stable: cards that compare equal keep their order, so the
 * default (`relevance`) is the list as it is.
 */
export function sortProducts<T extends Sortable>(
  items: readonly T[],
  sort: ProductSort,
): readonly T[] {
  if (sort === "relevance") return items;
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
