import type { SearchSort } from "../../api/types";

/**
 * The URL of the page /search (ADR-0025): ?q= plus the catalogue's filter parameters
 * (category, brand, size, minPrice, maxPrice), ?color= and ?sort=. The URL is the source of
 * truth, so a link can be copied and «Назад» works.
 */

export const SORTS: readonly SearchSort[] = [
  "relevance",
  "price_asc",
  "price_desc",
  "newest",
];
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

export function sortOf(params: URLSearchParams): SearchSort {
  const sort = params.get("sort");
  return SORTS.find((s) => s === sort) ?? "relevance";
}

/** ?color= values, in URL order, each once (compared without case). */
export function colorsOf(params: URLSearchParams): string[] {
  const seen = new Set<string>();
  return params.getAll("color").filter((color) => {
    const key = color.toLocaleLowerCase("uk");
    if (key === "" || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** A colour added or removed (compared without case); a new history entry. */
export function withColorToggled(
  params: URLSearchParams,
  color: string,
): URLSearchParams {
  const next = new URLSearchParams(params);
  const key = color.toLocaleLowerCase("uk");
  const colors = colorsOf(params);
  next.delete("color");
  const present = colors.some((c) => c.toLocaleLowerCase("uk") === key);
  for (const c of present
    ? colors.filter((c) => c.toLocaleLowerCase("uk") !== key)
    : [...colors, color]) {
    next.append("color", c);
  }
  next.delete("product");
  return next;
}

/** The sort chosen; relevance is the default and leaves the URL. */
export function withSort(
  params: URLSearchParams,
  sort: SearchSort,
): URLSearchParams {
  const next = new URLSearchParams(params);
  if (sort === "relevance") next.delete("sort");
  else next.set("sort", sort);
  return next;
}

/** The query string of GET /api/search for the page's URL and a cursor (null = first page). */
export function apiQuery(
  params: URLSearchParams,
  cursor: string | null,
  limit: number,
): URLSearchParams {
  const query = new URLSearchParams({ q: params.get("q") ?? "" });
  for (const name of PASSED) {
    for (const value of params.getAll(name)) query.append(name, value);
  }
  const sort = sortOf(params);
  if (sort !== "relevance") query.set("sort", sort);
  query.set("limit", String(limit));
  if (cursor !== null) query.set("cursor", cursor);
  return query;
}
