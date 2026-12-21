/**
 * The catalogue filters live in the URL (features/catalog): ?minPrice=&maxPrice=&brand=…
 * The home page (/) and the swipe feed (/feed) share them, so every link between the two
 * carries the current filter parameters along. Shared code (the header) only copies the
 * parameters; parsing and checking them is features/catalog's job.
 */
export const MIN_PRICE_PARAM = "minPrice";
export const MAX_PRICE_PARAM = "maxPrice";
export const BRAND_PARAM = "brand";
/** Repeated: ?size=M&size=XS%2FS (catalog.ts sizeKey). */
export const SIZE_PARAM = "size";
/** ?color=<key>&color=<key2>: colours of the fixed list (shared/colors.ts), OR. */
export const COLOR_PARAM = "color";
/** ?season=winter&season=summer: the seasons (shared/seasons.ts), OR; all-season cards always pass. */
export const SEASON_PARAM = "season";
/** Repeated: ?category=dresses&category=skirts (shared/categories.ts keys, ADR-0019). */
export const CATEGORY_PARAM = "category";
/** ?nearby=1: only brands with a shop in the buyer's city / region (shared/cities.ts). */
export const NEARBY_PARAM = "nearby";
/**
 * ?collection=<key>: one collection of the one chosen brand (ADR-0020, «Всі. Свої» → «SIL'»);
 * the key follows brandKey. Without exactly one ?brand= it is ignored.
 */
export const COLLECTION_PARAM = "collection";
/**
 * ?gender=women|men: the section «Жіноче» / «Чоловіче» (only that gender; unisex cards in neither); missing = all
 * cards. Carried between / and /feed like the filters (shared/genders.ts).
 */
export const GENDER_PARAM = "gender";
export const FILTER_PARAMS: readonly string[] = [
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
];

/** Only the filter parameters of a query string, in their order (other parameters dropped). */
export function filterParamsOf(
  search: string | URLSearchParams,
): URLSearchParams {
  const params = new URLSearchParams(search);
  const kept = new URLSearchParams();
  for (const [name, value] of params) {
    if (FILTER_PARAMS.includes(name)) kept.append(name, value);
  }
  return kept;
}

/** `path` with the filter parameters of `search`: «/feed?maxPrice=2500&brand=mint». */
export function withFilterParams(
  path: string,
  search: string | URLSearchParams,
): string {
  const query = filterParamsOf(search).toString();
  return query === "" ? path : `${path}?${query}`;
}
