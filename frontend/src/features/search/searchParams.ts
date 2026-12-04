import {
  chosenSortOf,
  SORTS,
  sortOf,
  withChosenSort,
  withSort,
} from "../../shared/productSort";

/**
 * The URL of the page /search (ADR-0025): ?q= plus the catalogue's filter parameters
 * (category, brand, size, color, minPrice, maxPrice) and ?sort=. The URL is the source of
 * truth, so a link can be copied and «Назад» works.
 */

// The sort is shared with the catalogue (shared/productSort.ts): the same ?sort= values.
export { chosenSortOf, SORTS, sortOf, withChosenSort, withSort };
export const MIN_QUERY = 2;
export const MAX_QUERY = 100;

/** The parameters passed on to GET /api/search. */
const PASSED = ["category", "brand", "size", "color", "minPrice", "maxPrice"];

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
  const sort = chosenSortOf(params);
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
