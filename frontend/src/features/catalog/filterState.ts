/**
 * Filters shared by the catalogue (/) and the swipe feed (/feed): the URL is the source of
 * truth (?minPrice=&maxPrice=&brand=…); the last applied filters are also remembered in
 * localStorage, only to OFFER them back («Повернути фільтри: …») — never applied by themselves.
 */
import { catalogTexts as t } from "../../shared/messages";
import {
  safeGet,
  safeRemove,
  safeSet,
  type KeyValueStorage,
} from "../../shared/storage";
import {
  BRAND_PARAM,
  CATEGORY_PARAM,
  COLLECTION_PARAM,
  COLOR_PARAM,
  SEASON_PARAM,
  GENDER_PARAM,
  NEARBY_PARAM,
  SIZE_PARAM,
  countActiveFilters,
  filterChips,
  filtersKey,
  MAX_PRICE_PARAM,
  MIN_PRICE_PARAM,
  NO_FILTERS,
  parseFilters,
  type BrandOption,
  type CatalogFilters,
} from "./catalog";

/** One versioned key; the value is the filters' query string («maxPrice=2500&brand=mint»). */
export const SAVED_FILTERS_KEY = "fulla.filters.v1";

/**
 * The saved filters the buyer answered in the «Повернути фільтри» toast («Повернути» or ✕): the
 * stored query string, the same on every page. Not offered again until the saved set changes.
 */
export const OFFERED_FILTERS_KEY = "fulla.filters.offered.v1";

/**
 * sessionStorage: the toast has been shown in this browser session (answered or gone by itself
 * after 6 s). Never again in the session: not on another page, a tab switch, a swipe or a
 * re-render.
 */
export const RESTORE_HINT_SHOWN_KEY = "fulla.restoreFiltersHintShown";

/**
 * The query string of the filters, in a fixed order: categories, prices, brands, the brand's
 * collection (ADR-0020), sizes, colours.
 */
export function filterParams(filters: CatalogFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.gender !== undefined) params.set(GENDER_PARAM, filters.gender);
  for (const key of filters.categories) params.append(CATEGORY_PARAM, key);
  if (filters.nearby === true) params.set(NEARBY_PARAM, "1");
  if (filters.minPrice !== null) {
    params.set(MIN_PRICE_PARAM, String(filters.minPrice));
  }
  if (filters.maxPrice !== null) {
    params.set(MAX_PRICE_PARAM, String(filters.maxPrice));
  }
  for (const key of filters.brands) params.append(BRAND_PARAM, key);
  if (filters.collection !== undefined) {
    params.set(COLLECTION_PARAM, filters.collection);
  }
  for (const key of filters.sizes) params.append(SIZE_PARAM, key);
  for (const key of filters.colors ?? []) params.append(COLOR_PARAM, key);
  for (const key of filters.seasons ?? [])
    params.append(SEASON_PARAM, key.toLowerCase());
  return params;
}

/** `path` with the filters: «/feed?maxPrice=2500&brand=mint»; just `path` without filters. */
export function withFilters(path: string, filters: CatalogFilters): string {
  const query = filterParams(filters).toString();
  return query === "" ? path : `${path}?${query}`;
}

/** `params` with its filters replaced by `filters`; other parameters stay. */
export function withFiltersApplied(
  params: URLSearchParams,
  filters: CatalogFilters,
): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const name of [
    GENDER_PARAM,
    CATEGORY_PARAM,
    NEARBY_PARAM,
    MIN_PRICE_PARAM,
    MAX_PRICE_PARAM,
    BRAND_PARAM,
    COLLECTION_PARAM,
    SIZE_PARAM,
    COLOR_PARAM,
    SEASON_PARAM,
  ]) {
    next.delete(name);
  }
  for (const [name, value] of filterParams(filters)) next.append(name, value);
  return next;
}

/** Remembers the applied filters; no filters → forgets them. */
export function saveFilters(
  storage: KeyValueStorage | undefined,
  filters: CatalogFilters,
): void {
  if (countActiveFilters(filters) === 0) {
    clearSavedFilters(storage);
    return;
  }
  // The answer to the toast stays: the same set applied again is not offered again.
  safeSet(storage, SAVED_FILTERS_KEY, filterParams(filters).toString());
}

/**
 * «Повернути» or ✕ in the toast: the saved set as it is stored (the same string on every page,
 * whatever part of it a page offers) is not offered again until it changes.
 */
export function markOffered(storage: KeyValueStorage | undefined): void {
  const saved = safeGet(storage, SAVED_FILTERS_KEY);
  if (saved !== null) safeSet(storage, OFFERED_FILTERS_KEY, saved);
}

/** The buyer already answered the toast for the filters saved now. */
export function wasOffered(storage: KeyValueStorage | undefined): boolean {
  const saved = safeGet(storage, SAVED_FILTERS_KEY);
  return saved !== null && safeGet(storage, OFFERED_FILTERS_KEY) === saved;
}

/** The toast was shown in this browser session (sessionStorage). */
export function restoreHintShown(
  session: KeyValueStorage | undefined,
): boolean {
  return safeGet(session, RESTORE_HINT_SHOWN_KEY) !== null;
}

/** Marks the toast as shown for the rest of this browser session. */
export function markRestoreHintShown(
  session: KeyValueStorage | undefined,
): void {
  safeSet(session, RESTORE_HINT_SHOWN_KEY, "1");
}

/**
 * Whether «Повернути фільтри» may appear now: the page has saved filters to offer (not applied),
 * it is ready (labels known), the toast has not been shown in this session, and the buyer has
 * not answered it for these saved filters.
 */
export function shouldOfferRestore(
  offer: CatalogFilters | null,
  ready: boolean,
  storage: KeyValueStorage | undefined,
  session: KeyValueStorage | undefined,
): boolean {
  return (
    offer !== null &&
    ready &&
    !restoreHintShown(session) &&
    !wasOffered(storage)
  );
}

/** The remembered filters, checked like URL ones; null when none (or nothing valid) is stored. */
export function readSavedFilters(
  storage: KeyValueStorage | undefined,
): CatalogFilters | null {
  const raw = safeGet(storage, SAVED_FILTERS_KEY);
  if (raw === null) return null;
  const filters = parseFilters(new URLSearchParams(raw));
  return countActiveFilters(filters) === 0 ? null : filters;
}

export function clearSavedFilters(storage: KeyValueStorage | undefined): void {
  safeRemove(storage, SAVED_FILTERS_KEY);
}

/**
 * The saved filters to offer, or null: only on a page without filters in the URL, and only
 * when something is saved.
 */
export function filtersToRestore(
  current: CatalogFilters,
  saved: CatalogFilters | null,
): CatalogFilters | null {
  if (saved === null || countActiveFilters(current) > 0) return null;
  return filtersKey(saved) === filtersKey(NO_FILTERS) ? null : saved;
}

/** «Повернути фільтри: MINT, Ціна: до 2500 грн» — the same labels as the chips. */
export function restoreLabel(
  filters: CatalogFilters,
  options: readonly BrandOption[],
): string {
  const labels = filterChips(filters, options).map((chip) => chip.label);
  return t.restoreFilters(labels.join(", "));
}

/**
 * After the buyer changes the filters to `next`: reaching «no filters» by their own action
 * (✕ of the last chip, «Скинути все», «Скинути фільтри») forgets the saved ones too. Returns
 * whether they were forgotten. Opening a page without filters never calls this.
 */
export function forgetIfCleared(
  storage: KeyValueStorage | undefined,
  next: URLSearchParams,
): boolean {
  if (countActiveFilters(parseFilters(next)) > 0) return false;
  clearSavedFilters(storage);
  return true;
}
