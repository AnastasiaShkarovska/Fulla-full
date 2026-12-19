import {
  chosenSortOf,
  SEARCH_SORTS,
  SORT_PARAM,
  SORTS,
  sortOf,
  withChosenSort,
  withSort,
  type ResultsSort,
} from "../../shared/productSort";

/**
 * The URL of the page /search (ADR-0025): ?q= plus the catalogue's filter parameters
 * (category, brand, size, color, season, minPrice, maxPrice) and ?sort=. The URL is the source of
 * truth, so a link can be copied and «Назад» works.
 */

// The sort is shared with the catalogue (shared/productSort.ts): the same ?sort= values.
export { chosenSortOf, SORTS, sortOf, withChosenSort, withSort };
export const MIN_QUERY = 2;
export const MAX_QUERY = 100;

/**
 * The parameters passed on to GET /api/search; `gender` (women|men) keeps the results in one
 * section, as the header's «Каталог» links ask.
 */
const PASSED = [
  "gender",
  "category",
  "brand",
  "size",
  "color",
  "minPrice",
  "maxPrice",
  // ?season=winter (repeated): the seasons, filtered on the server like the colours.
  "season",
  // «Зі знижкою» (?sale=1): only cards with an active brand sale.
  "sale",
];

/** «Зі знижкою»: ?sale=1. */
export const SALE_PARAM = "sale";

/** Whether the results are only cards on sale (?sale=1). */
export function isSaleOnly(params: URLSearchParams): boolean {
  return params.get(SALE_PARAM) === "1";
}

/** `params` with «Зі знижкою» on (?sale=1) or off. */
export function withSale(
  params: URLSearchParams,
  on: boolean,
): URLSearchParams {
  const next = new URLSearchParams(params);
  if (on) next.set(SALE_PARAM, "1");
  else next.delete(SALE_PARAM);
  return next;
}

/**
 * The order chosen in ?sort= of the search: the catalogue's orders or «Найбільша знижка»
 * (`discount`); null = none chosen.
 */
export function chosenSearchSortOf(
  params: URLSearchParams,
): ResultsSort | null {
  const sort = params.get(SORT_PARAM);
  return SEARCH_SORTS.find((s) => s === sort) ?? null;
}

/** The search's `params` with the order chosen; null removes it. */
export function withSearchSort(
  params: URLSearchParams,
  sort: ResultsSort | null,
): URLSearchParams {
  const next = new URLSearchParams(params);
  if (sort === null) next.delete(SORT_PARAM);
  else next.set(SORT_PARAM, sort);
  return next;
}

/**
 * /sales shows the results of /search?sale=1&sort=discount: the page's URL (filters, ?page=, a
 * chosen order) with ?sale=1, and «Найбільша знижка» while no other order is chosen.
 */
export function salesParams(params: URLSearchParams): URLSearchParams {
  const next = withSale(params, true);
  if (chosenSearchSortOf(next) === null) next.set(SORT_PARAM, "discount");
  return next;
}

/** Results can be asked for: a searchable ?q=, or «Зі знижкою» alone (no query needed). */
export function canSearch(params: URLSearchParams): boolean {
  return isSearchable(params.get("q") ?? "") || isSaleOnly(params);
}

/** The typed query, trimmed and cut to the server's limit. */
export function cleanQuery(raw: string): string {
  return raw.trim().replace(/\s+/g, " ").slice(0, MAX_QUERY);
}

/** Enough letters or digits to search (the server's rule: at least 2). */
export function isSearchable(query: string): boolean {
  return query.replace(/[^\p{L}\p{N}]/gu, "").length >= MIN_QUERY;
}

/** /search?q=… for a new query: no filters carried over. */
export function searchUrl(query: string): string {
  return `/search?${new URLSearchParams({ q: cleanQuery(query) }).toString()}`;
}

/**
 * The query string of GET /api/search for the page's URL and a page number (from 1). With no
 * ?sort= chosen: sort=random and `seed` — one seed per page load (never in the URL), so ?page=
 * keeps the order and F5 or a new query gives a new one.
 */
export function apiQuery(
  params: URLSearchParams,
  page: number,
  pageSize: number,
  seed: number,
): URLSearchParams {
  const query = new URLSearchParams({ q: params.get("q") ?? "" });
  for (const name of PASSED) {
    for (const value of params.getAll(name)) query.append(name, value);
  }
  // Always sent: without it the API would rank by relevance («Вибір FULLA», gone from the site).
  const sort = chosenSearchSortOf(params);
  if (sort === null) {
    query.set("sort", "random");
    query.set("seed", String(seed));
  } else {
    query.set("sort", sort);
  }
  query.set("page", String(page));
  query.set("pageSize", String(pageSize));
  return query;
}
