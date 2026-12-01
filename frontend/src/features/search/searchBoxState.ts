import type { FeedCard, SearchSuggestions } from "../../api/types";
import { categoryLabels, searchTexts as t } from "../../shared/messages.uk";
import {
  withBrandToggled,
  withCategoryToggled,
  withCollection,
} from "../catalog/catalog";
import { cleanQuery, isSearchable, searchUrl } from "./searchParams";

/**
 * The state of the header's search box (ADR-0025) without React: what the list offers and
 * what a key does. The component (SearchBox.tsx) only renders this and runs its effects.
 */

/** One row of the listbox: where it leads and what it shows. */
export type SearchOption =
  | { kind: "recent"; id: string; query: string; href: string }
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
  | { kind: "all"; id: string; query: string; href: string };

/**
 * The rows in listbox order. An empty (or too short) query: the recent searches. Otherwise
 * the suggestions (brands, categories, products) and «Показати всі результати».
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
  const options: SearchOption[] = [];
  for (const brand of suggestions?.brands ?? []) {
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
  for (const category of suggestions?.categories ?? []) {
    options.push({
      kind: "category",
      id: `category-${category.key}`,
      label: categoryLabels[category.key],
      count: category.count,
      href: `/?${withCategoryToggled(new URLSearchParams(), category.key).toString()}`,
    });
  }
  for (const card of suggestions?.products ?? []) {
    const params = new URLSearchParams({ q: query, product: card.id });
    options.push({
      kind: "product",
      id: `product-${card.id}`,
      card,
      href: `/search?${params.toString()}`,
    });
  }
  options.push({ kind: "all", id: "all", query, href: searchUrl(query) });
  return options;
}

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
  | { type: "clear" }
  | { type: "key"; key: string; count: number }
  | { type: "hover"; index: number };

export function searchBoxReducer(
  state: SearchBoxState,
  event: SearchBoxEvent,
): SearchBoxState {
  switch (event.type) {
    case "open":
      return { open: true, query: "", active: -1 };
    case "close":
      return CLOSED;
    case "type":
      return { ...state, query: event.query, active: -1 };
    case "clear":
      return { ...state, query: "", active: -1 };
    case "hover":
      return { ...state, active: event.index };
    case "key": {
      if (event.key === "Escape") return CLOSED;
      if (event.count === 0) return { ...state, active: -1 };
      if (event.key === "ArrowDown") {
        return {
          ...state,
          active: state.active + 1 >= event.count ? 0 : state.active + 1,
        };
      }
      if (event.key === "ArrowUp") {
        return {
          ...state,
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
  return { kind: "all", id: "all", query, href: searchUrl(query) };
}

/** The query a choice puts into «Нещодавні запити» (a brand or category link doesn't). */
export function recentQueryOf(
  option: SearchOption,
  typed: string,
): string | null {
  switch (option.kind) {
    case "recent":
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
    case "brand":
      return t.brands;
    case "category":
      return t.categories;
    case "product":
      return t.products;
    default:
      return null;
  }
}
