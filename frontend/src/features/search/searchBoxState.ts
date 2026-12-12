import type { FeedCard, SearchSuggestions } from "../../api/types";
import { categoryLabels, searchTexts as t } from "../../shared/messages";
import { withBrandToggled, withCollection } from "../catalog/catalog";
import { cleanQuery, isSearchable, searchUrl } from "./searchParams";

/**
 * The state of the header's search field (ADR-0025) without React: what the suggestions panel
 * offers and what a key does. HeaderSearch.tsx only renders this and runs its effects.
 */

/** One row of the listbox: where it leads and what it shows. */
export type SearchOption =
  | { kind: "recent"; id: string; query: string; href: string }
  /** A completion of the typed text («бежевий тренч»): its results page. */
  | { kind: "query"; id: string; query: string; href: string }
  | {
      kind: "brand";
      id: string;
      label: string;
      collection: string | null;
      count: number;
      href: string;
    }
  | { kind: "category"; id: string; label: string; count: number; href: string }
  | { kind: "product"; id: string; card: FeedCard; href: string }
  /** «Усі N результатів →»; `total` null = not known (Enter without suggestions). */
  | {
      kind: "all";
      id: string;
      query: string;
      total: number | null;
      href: string;
    };

/** The suggestions panel shows at most this many product thumbnails. */
export const SUGGESTED_PRODUCTS = 3;

/**
 * The rows in listbox order. An empty query: the recent searches; one letter: nothing.
 * Otherwise the completions of the query, then the chips «Категорії і бренди» (a category
 * keeps the query on /search, a brand opens its page), 3 products and «Усі N результатів →».
 * Nothing found = no rows (the panel says so).
 */
export function searchOptions(
  rawQuery: string,
  suggestions: SearchSuggestions | undefined,
  recent: readonly string[],
): SearchOption[] {
  const query = cleanQuery(rawQuery);
  if (!isSearchable(query)) {
    return query === ""
      ? recent.map((item, index) => ({
          kind: "recent",
          id: `recent-${index}`,
          query: item,
          href: searchUrl(item),
        }))
      : [];
  }
  if (suggestions === undefined || isEmpty(suggestions)) return [];
  const options: SearchOption[] = [];
  for (const completion of suggestions.queries ?? []) {
    options.push({
      kind: "query",
      id: `query-${completion}`,
      query: completion,
      href: searchUrl(completion),
    });
  }
  for (const category of suggestions.categories) {
    const params = new URLSearchParams({ q: query, category: category.key });
    options.push({
      kind: "category",
      id: `category-${category.key}`,
      label: categoryLabels[category.key],
      count: category.count,
      href: `/search?${params.toString()}`,
    });
  }
  for (const brand of suggestions.brands) {
    let params = withBrandToggled(new URLSearchParams(), brand.key);
    if (brand.collection !== null)
      params = withCollection(params, brand.collection);
    options.push({
      kind: "brand",
      id: `brand-${brand.key}-${brand.collection ?? ""}`,
      label: brand.name,
      collection: brand.collection,
      count: brand.productCount,
      href: `/?${params.toString()}`,
    });
  }
  for (const card of suggestions.products.slice(0, SUGGESTED_PRODUCTS)) {
    const params = new URLSearchParams({ q: query, product: card.id });
    options.push({
      kind: "product",
      id: `product-${card.id}`,
      card,
      href: `/search?${params.toString()}`,
    });
  }
  options.push({
    kind: "all",
    id: "all",
    query,
    total: suggestions.total ?? null,
    href: searchUrl(query),
  });
  return options;
}

/** The answer found nothing at all: «Нічого не знайдено, спробуй інше слово». */
export function isEmpty(suggestions: SearchSuggestions): boolean {
  return (
    (suggestions.queries ?? []).length === 0 &&
    suggestions.brands.length === 0 &&
    suggestions.categories.length === 0 &&
    suggestions.products.length === 0
  );
}

/**
 * The header field (HeaderSearch.tsx): what is typed and whether the suggestions panel is open.
 * Closing the panel keeps the text.
 */
export interface SearchBoxState {
  open: boolean;
  query: string;
  /** The highlighted row (aria-activedescendant); -1 = none, the typing stays in the field. */
  active: number;
}

export const CLOSED: SearchBoxState = { open: false, query: "", active: -1 };

export type SearchBoxEvent =
  | { type: "open" }
  | { type: "close" }
  | { type: "type"; query: string }
  /** A new URL puts its query in the field (closed). */
  | { type: "set"; query: string }
  | { type: "clear" }
  | { type: "key"; key: string; count: number }
  | { type: "hover"; index: number };

export function searchBoxReducer(
  state: SearchBoxState,
  event: SearchBoxEvent,
): SearchBoxState {
  switch (event.type) {
    case "open":
      return { ...state, open: true, active: -1 };
    case "close":
      return { ...state, open: false, active: -1 };
    case "type":
      return { open: true, query: event.query, active: -1 };
    case "set":
      return { open: false, query: event.query, active: -1 };
    case "clear":
      return { ...state, query: "", active: -1 };
    case "hover":
      return { ...state, active: event.index };
    case "key": {
      if (event.key === "Escape") return { ...state, open: false, active: -1 };
      if (event.count === 0) return { ...state, open: true, active: -1 };
      if (event.key === "ArrowDown") {
        return {
          ...state,
          open: true,
          active: state.active + 1 >= event.count ? 0 : state.active + 1,
        };
      }
      if (event.key === "ArrowUp") {
        return {
          ...state,
          open: true,
          active: state.active <= 0 ? event.count - 1 : state.active - 1,
        };
      }
      return state;
    }
  }
}

/**
 * Where Enter goes: the highlighted row, else the results page of the typed query; null when
 * the query is too short (nothing happens, the hint says why).
 */
export function enterTarget(
  state: SearchBoxState,
  options: readonly SearchOption[],
): SearchOption | null {
  const active = options[state.active];
  if (active !== undefined) return active;
  const query = cleanQuery(state.query);
  if (!isSearchable(query)) return null;
  return { kind: "all", id: "all", query, total: null, href: searchUrl(query) };
}

/** The query a choice puts into «Нещодавні запити» (a brand or category link doesn't). */
export function recentQueryOf(
  option: SearchOption,
  typed: string,
): string | null {
  switch (option.kind) {
    case "recent":
    case "query":
    case "all":
      return option.query;
    case "product":
      return cleanQuery(typed);
    default:
      return null;
  }
}

/** The group a row is listed under (its heading). */
export function groupLabel(kind: SearchOption["kind"]): string | null {
  switch (kind) {
    case "recent":
      return t.recent;
    case "query":
      return t.queries;
    case "brand":
    case "category":
      return t.chips;
    case "product":
      return t.products;
    default:
      return null;
  }
}
