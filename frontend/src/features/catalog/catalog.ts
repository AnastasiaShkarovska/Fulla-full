/**
 * Pure logic of the catalogue page: paging by «Показати ще», the price filter and the filter
 * panel state.
 */

import type { ProductCategory, ProductGender } from "../../api/types";
import { inSection, sectionInUrl, type Section } from "../../shared/genders";
import {
  BRAND_PARAM,
  CATEGORY_PARAM,
  COLLECTION_PARAM,
  COLOR_PARAM,
  GENDER_PARAM,
  MAX_PRICE_PARAM,
  MIN_PRICE_PARAM,
  NEARBY_PARAM,
  SEASON_PARAM,
  SIZE_PARAM,
} from "../../shared/filterLinks";
import { inSeasons, seasonParam, seasonsInUrl } from "../../shared/seasons";
import type { Season } from "../feed/feedRules";
import {
  cardColorKeys,
  COLOR_KEYS,
  colorsMatching,
  isColorKey,
  matchesColors,
  type ColorKey,
} from "../../shared/colors";
import {
  selectionCityKeys,
  selectionIn,
  type CitySelection,
} from "../../shared/cities";
import { CATEGORY_KEYS, categoryOf, isCategory } from "../../shared/categories";
import {
  catalogTexts as t,
  catalogMenuTexts,
  categoryLabels,
  colorLabels,
} from "../../shared/messages";
import { compareSizes, sizeKey } from "../../shared/sizes";
import { formatPrice } from "../../shared/price";

/* ---------- Shuffled order of the catalogue tiles ---------- */

/** A new random seed: one per visit of the page, so every reload shows another order. */
export function newShuffleSeed(): number {
  return Math.floor(Math.random() * 0x1_0000_0000);
}

/** 32-bit FNV-1a of the seed and the product ID: the product's place in this visit's order. */
function shuffleRank(seed: number, id: string): number {
  let hash = 0x811c9dc5 ^ seed;
  for (let i = 0; i < id.length; i += 1) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * `previous` order kept (with the cards' fresh data, cards no longer there dropped), the cards
 * that are new go after it in the order of `shuffleBySeed`, with the brands spread
 * (`spreadBrands`): a page of the feed that arrives later (shared/feedQuery.ts) never moves the
 * tiles already on screen, and no card is shown twice.
 */
export function appendBySeed<T extends { id: string; brandName: string }>(
  previous: readonly { id: string }[],
  items: readonly T[],
  seed: number,
): T[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const kept: T[] = [];
  for (const { id } of previous) {
    const item = byId.get(id);
    if (item !== undefined) {
      kept.push(item);
      byId.delete(id);
    }
  }
  const last = kept[kept.length - 1];
  return [
    ...kept,
    ...spreadBrands(
      shuffleBySeed([...byId.values()], seed),
      last === undefined ? null : brandKey(last.brandName),
    ),
  ];
}

/**
 * The same cards with the brands taking turns, so one brand's cards do not stand in a row
 * wherever another brand can go between them. Each step takes, among the brands other than the
 * previous card's (`previousBrand` before the first), the one with the most cards left (a tie:
 * the one whose next card comes first in `items`), and its next card in the order of `items`.
 * Pure: the same input gives the same order. Returns a new array.
 */
export function spreadBrands<T extends { brandName: string }>(
  items: readonly T[],
  previousBrand: string | null = null,
): T[] {
  const queues = new Map<string, { item: T; index: number }[]>();
  items.forEach((item, index) => {
    const key = brandKey(item.brandName);
    const queue = queues.get(key);
    if (queue === undefined) queues.set(key, [{ item, index }]);
    else queue.push({ item, index });
  });
  const result: T[] = [];
  let previous = previousBrand;
  while (result.length < items.length) {
    let best: string | null = null;
    let bestQueue: { item: T; index: number }[] = [];
    for (const avoidPrevious of [true, false]) {
      for (const [key, queue] of queues) {
        if (queue.length === 0 || (avoidPrevious && key === previous)) continue;
        const head = queue[0];
        const bestHead = bestQueue[0];
        if (
          best === null ||
          bestHead === undefined ||
          head === undefined ||
          queue.length > bestQueue.length ||
          (queue.length === bestQueue.length && head.index < bestHead.index)
        ) {
          best = key;
          bestQueue = queue;
        }
      }
      if (best !== null) break;
    }
    const next = bestQueue.shift();
    if (next === undefined) break;
    result.push(next.item);
    previous = best;
  }
  return result;
}

/**
 * The catalogue in a random order fixed by `seed`: the same seed always gives the same order,
 * so «Показати ще», the filters and a refetch on focus never move the tiles already shown
 * (a newly published product just takes its own place). Only the tiles of the catalogue page —
 * the swipe feed keeps the server order `published_at, id`. Returns a new array.
 */
export function shuffleBySeed<T extends { id: string }>(
  items: readonly T[],
  seed: number,
): T[] {
  return items
    .map((item) => ({ item, rank: shuffleRank(seed, item.id) }))
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        (a.item.id < b.item.id ? -1 : a.item.id > b.item.id ? 1 : 0),
    )
    .map(({ item }) => item);
}

/* ---------- Price filter (client side over GET /api/feed: all published cards at once) ---------- */

/** Range of the «Ціна» filter, in whole hryvnias. PRICE_MAX on the right means «no limit». */
export const PRICE_MIN = 0;
export const PRICE_MAX = 10_000;
export const PRICE_STEP = 100;
/** PageUp / PageDown on a slider thumb. */
export const PRICE_PAGE_STEP = 1_000;

/** Search parameters of / and /feed that hold the applied filters (shared/filterLinks). */
export {
  BRAND_PARAM,
  CATEGORY_PARAM,
  COLLECTION_PARAM,
  COLOR_PARAM,
  GENDER_PARAM,
  MAX_PRICE_PARAM,
  MIN_PRICE_PARAM,
  NEARBY_PARAM,
  SEASON_PARAM,
  SIZE_PARAM,
};

/* ---------- The buyer's city: shops nearby first, «Лише бренди з магазином…» ---------- */

/**
 * The brand of the card has a shop in the chosen place: the chosen city is among its store
 * cities, or (a region chosen) any city of that region is. Always false for «Уся Україна».
 */
export function hasStoreIn(
  card: { brandStoreCities?: readonly string[] },
  selection: CitySelection,
): boolean {
  const wanted = selectionCityKeys(selection);
  if (wanted.length === 0) return false;
  const cities = card.brandStoreCities ?? [];
  return wanted.some((key) => cities.includes(key));
}

/**
 * Cards of brands with a shop in the chosen place first; inside both groups the order stays as
 * it was (stable). «Уся Україна» → the same array, nothing moves.
 */
export function sortByStoreIn<
  T extends { brandStoreCities?: readonly string[] },
>(items: readonly T[], selection: CitySelection): readonly T[] {
  if (selection.kind === "all") return items;
  const near: T[] = [];
  const rest: T[] = [];
  for (const item of items) {
    if (hasStoreIn(item, selection)) near.push(item);
    else rest.push(item);
  }
  return near.length === 0 || rest.length === 0 ? items : [...near, ...rest];
}

/** «Магазин у Львові» on a tile / card of such a brand; null otherwise. */
export function storeBadge(
  card: { brandStoreCities?: readonly string[] },
  selection: CitySelection,
): string | null {
  const place = selectionIn(selection);
  return place !== null && hasStoreIn(card, selection)
    ? t.storeIn(place)
    : null;
}

/** A click on «Лише бренди з магазином у моєму місті». */
export function withNearbyToggled(params: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(params);
  if (next.get(NEARBY_PARAM) === "1") next.delete(NEARBY_PARAM);
  else next.set(NEARBY_PARAM, "1");
  return next;
}

/** Applied range: null on a side means no limit there (PRICE_MIN / PRICE_MAX). */
export interface PriceRange {
  min: number | null;
  max: number | null;
}

export const NO_PRICE_RANGE: PriceRange = { min: null, max: null };

export function hasPriceRange(range: PriceRange): boolean {
  return range.min !== null || range.max !== null;
}

/** A whole number in 0…PRICE_MAX from a URL parameter, or null for anything else. */
function parsePriceParam(raw: string | null): number | null {
  if (raw === null || !/^\d+$/.test(raw.trim())) return null;
  const value = Number(raw.trim());
  return value <= PRICE_MAX ? value : null;
}

/**
 * The applied range from the URL. An invalid parameter (not a whole number, negative, above
 * PRICE_MAX) is ignored; minPrice=0 and maxPrice=PRICE_MAX mean «no limit»; min above max
 * ignores both.
 */
export function parsePriceRange(params: URLSearchParams): PriceRange {
  const rawMin = parsePriceParam(params.get(MIN_PRICE_PARAM));
  const rawMax = parsePriceParam(params.get(MAX_PRICE_PARAM));
  const min = rawMin !== null && rawMin > PRICE_MIN ? rawMin : null;
  const max = rawMax !== null && rawMax < PRICE_MAX ? rawMax : null;
  if (min !== null && max !== null && min > max) return NO_PRICE_RANGE;
  return { min, max };
}

/** Cards with min <= priceUah <= max (both inclusive); every card without a range. */
export function filterByPriceRange<T extends { priceUah: number }>(
  items: readonly T[],
  range: PriceRange,
): readonly T[] {
  if (!hasPriceRange(range)) return items;
  const { min, max } = range;
  return items.filter(
    (item) =>
      (min === null || item.priceUah >= min) &&
      (max === null || item.priceUah <= max),
  );
}

/** Slider values (edges included) → applied range (edges become null). */
export function toPriceRange(min: number, max: number): PriceRange {
  return {
    min: min > PRICE_MIN ? min : null,
    max: max < PRICE_MAX ? max : null,
  };
}

/**
 * A copy of the search params with the range: minPrice only when above PRICE_MIN, maxPrice
 * only when below PRICE_MAX; both on the edges = no filter.
 */
export function withPriceRange(
  params: URLSearchParams,
  range: PriceRange,
): URLSearchParams {
  const next = new URLSearchParams(params);
  const { min, max } = toPriceRange(
    range.min ?? PRICE_MIN,
    range.max ?? PRICE_MAX,
  );
  if (min === null) next.delete(MIN_PRICE_PARAM);
  else next.set(MIN_PRICE_PARAM, String(min));
  if (max === null) next.delete(MAX_PRICE_PARAM);
  else next.set(MAX_PRICE_PARAM, String(max));
  return next;
}

/**
 * The apply button («Показати …»): the new URL params and the panel state. The drawer (phone, tablet) closes; the column
 * beside the grid on a laptop stays. The URL keeps the filter, so Back, reload and links work.
 */
export function applyPriceFilter(
  params: URLSearchParams,
  range: PriceRange,
  isDrawer: boolean,
): { params: URLSearchParams; panelOpen: boolean } {
  return { params: withPriceRange(params, range), panelOpen: !isDrawer };
}

/** «500 – 2500 грн», «від 500 грн», «до 2500 грн» (prices as everywhere, shared/price.ts). */
export function formatPriceRange(range: PriceRange): string {
  if (range.min !== null && range.max !== null) {
    return t.priceBetween(String(range.min), formatPrice(range.max));
  }
  if (range.min !== null) return t.priceFrom(formatPrice(range.min));
  if (range.max !== null) return t.priceTo(formatPrice(range.max));
  return "";
}

/**
 * A price in the filter fields and the apply button: thousands split by a no-break space
 * («10 000», never broken across lines). Cards and chips keep «2400 грн» (shared/price.ts).
 */
export function formatThousands(value: number): string {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
}

/**
 * Text of the apply button under the slider, for the range it would apply:
 * «Показати від 500 до 2 500 грн», «Показати до 2 500 грн», «Показати від 500 грн»,
 * «Показати всі ціни».
 */
export function priceApplyLabel(range: PriceRange): string {
  const { min, max } = range;
  if (min !== null && max !== null) {
    return t.priceShowBetween(formatThousands(min), formatThousands(max));
  }
  if (min !== null) return t.priceShowFrom(formatThousands(min));
  if (max !== null) return t.priceShowTo(formatThousands(max));
  return t.priceShowAll;
}

export function samePriceRange(a: PriceRange, b: PriceRange): boolean {
  return a.min === b.min && a.max === b.max;
}

/** A slider value as the buyer reads it: «2500 грн», and «10000+ грн» for «no limit». */
export function formatPriceLimit(value: number): string {
  return value >= PRICE_MAX ? t.priceOrMore(PRICE_MAX) : formatPrice(value);
}

/* ---------- The range being edited in the panel (fields + two-thumb slider) ---------- */

export type PriceThumb = "min" | "max";

/**
 * Values of the two thumbs and the text in the two fields. The text changes while typing; the
 * value follows on blur / Enter («commit»), so a half-typed number never moves a thumb.
 */
export interface PriceDraft {
  min: number;
  max: number;
  minText: string;
  maxText: string;
}

export type PriceDraftAction =
  | { type: "slide"; thumb: PriceThumb; value: number }
  | { type: "type"; thumb: PriceThumb; text: string }
  | { type: "commit"; thumb: PriceThumb };

/** Opens on the applied range; without a filter, the thumbs are on the edges. */
export function initialPriceDraft(range: PriceRange): PriceDraft {
  const min = range.min ?? PRICE_MIN;
  const max = range.max ?? PRICE_MAX;
  return {
    min,
    max,
    minText: formatThousands(min),
    maxText: formatThousands(max),
  };
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/**
 * Moves one thumb, kept inside the range and at least one step from the other thumb, so the
 * thumbs never cross. The field of that thumb shows the new value.
 */
export function setThumb(
  draft: PriceDraft,
  thumb: PriceThumb,
  value: number,
): PriceDraft {
  const whole = Number.isFinite(value) ? Math.round(value) : PRICE_MIN;
  if (thumb === "min") {
    const min = clamp(whole, PRICE_MIN, draft.max - PRICE_STEP);
    return { ...draft, min, minText: formatThousands(min) };
  }
  const max = clamp(whole, draft.min + PRICE_STEP, PRICE_MAX);
  return { ...draft, max, maxText: formatThousands(max) };
}

/**
 * A typed field as a number: spaces are ignored; anything that is not a number goes to the
 * field's own edge (0 for «від», 10000 for «до»); the range clamp in setThumb does the rest.
 */
export function parsePriceField(text: string, thumb: PriceThumb): number {
  const cleaned = text.replace(/\s/g, "");
  const value = cleaned === "" ? Number.NaN : Number(cleaned);
  if (Number.isNaN(value)) return thumb === "min" ? PRICE_MIN : PRICE_MAX;
  return value;
}

export function priceDraftReducer(
  draft: PriceDraft,
  action: PriceDraftAction,
): PriceDraft {
  switch (action.type) {
    case "slide":
      return setThumb(draft, action.thumb, action.value);
    case "type": {
      // The field takes digits only; it is formatted («10 000») again on commit.
      const text = action.text.replace(/\D/g, "");
      return action.thumb === "min"
        ? { ...draft, minText: text }
        : { ...draft, maxText: text };
    }
    case "commit": {
      const text = action.thumb === "min" ? draft.minText : draft.maxText;
      return setThumb(draft, action.thumb, parsePriceField(text, action.thumb));
    }
  }
}

/** The apply button: the range with both fields committed (a field still being typed in counts too). */
export function committedRange(draft: PriceDraft): PriceRange {
  const withMin = priceDraftReducer(draft, { type: "commit", thumb: "min" });
  const both = priceDraftReducer(withMin, { type: "commit", thumb: "max" });
  return toPriceRange(both.min, both.max);
}

/**
 * The value a key gives a thumb: arrows ±PRICE_STEP, PageUp/PageDown ±PRICE_PAGE_STEP,
 * Home/End the edges; null for other keys. setThumb then keeps the thumbs apart.
 */
export function thumbValueForKey(value: number, key: string): number | null {
  switch (key) {
    case "ArrowLeft":
    case "ArrowDown":
      return value - PRICE_STEP;
    case "ArrowRight":
    case "ArrowUp":
      return value + PRICE_STEP;
    case "PageDown":
      return value - PRICE_PAGE_STEP;
    case "PageUp":
      return value + PRICE_PAGE_STEP;
    case "Home":
      return PRICE_MIN;
    case "End":
      return PRICE_MAX;
    default:
      return null;
  }
}

/** Position of a value on the line, 0…100 %: PRICE_MIN at the very start, PRICE_MAX at the end. */
export function pricePercent(value: number): number {
  return (
    ((clamp(value, PRICE_MIN, PRICE_MAX) - PRICE_MIN) /
      (PRICE_MAX - PRICE_MIN)) *
    100
  );
}

/** A pointer at `x` on a line from `left` of `width` px → a value snapped to PRICE_STEP. */
export function priceAtPointer(x: number, left: number, width: number): number {
  const ratio = width > 0 ? clamp((x - left) / width, 0, 1) : 0;
  const raw = PRICE_MIN + ratio * (PRICE_MAX - PRICE_MIN);
  return clamp(Math.round(raw / PRICE_STEP) * PRICE_STEP, PRICE_MIN, PRICE_MAX);
}

/** The thumb a press on the line moves: the nearer one; past either thumb, that thumb. */
export function nearestThumb(
  thumbs: { min: number; max: number },
  value: number,
): PriceThumb {
  if (value <= thumbs.min) return "min";
  if (value >= thumbs.max) return "max";
  return value - thumbs.min <= thumbs.max - value ? "min" : "max";
}

/* ---------- Brand filter (client side: brands collected from GET /api/feed) ---------- */

/* Repeated search parameter of / and /feed: ?brand=<key>&brand=<key2> (BRAND_PARAM above). */
/** Brands shown before «Показати всі (N)». */
export const BRAND_LIST_LIMIT = 8;
/** With more brands than this, a «Пошук бренду» field sits over the list. */
export const BRAND_SEARCH_MIN = 12;

/** Every apostrophe-like sign: ' ’ ‘ ʼ ‛ ` ´ ′ ʹ (fullwidth ＇ becomes ' with NFKC). */
const APOSTROPHES = /['\u2019\u2018\u02BC\u201B`\u00B4\u2032\u02B9]/gu;
/** Invisible characters that sometimes come with copied names (zero-width space, joiners, BOM). */
const INVISIBLE = /[\u200B-\u200D\u2060\uFEFF]/gu;

/**
 * A brand name with tidy spaces, for display: every kind of space (U+00A0, U+2009…) is one
 * ordinary space, none at the ends, invisible characters gone. Case and letters are kept.
 */
export function brandSpelling(name: string): string {
  return name.replace(INVISIBLE, "").replace(/\s+/gu, " ").trim();
}

/**
 * The ONE identity of a brand on the client: tiles, filter checkboxes, the brand link on a
 * product tile, ?brand= in the URL, filterCatalog, isSingleBrandView, brandOptions.
 * «CHER'17», «CHER’17» and « cher'17 » are one brand; so are «One By One», «One\u00A0By One»
 * and «ONE BY ONE». Apostrophes are unified before NFKC (which would split ´ into a space and
 * an accent), then NFKC, spaces, lower case by Ukrainian rules.
 */
export function brandKey(name: string): string {
  return brandSpelling(
    name.replace(APOSTROPHES, "'").normalize("NFKC"),
  ).toLocaleLowerCase("uk");
}

/** Link to the clothes of one brand: exactly /?brand=<key>, no other filters. */
export function brandHref(name: string): string {
  return `/?${new URLSearchParams({ [BRAND_PARAM]: brandKey(name) }).toString()}`;
}

export interface BrandOption {
  /** brandKey(name): the value in the URL. */
  key: string;
  /** The most frequent spelling in the catalogue. */
  label: string;
  /** Products of the brand in the whole catalogue. */
  count: number;
}

/**
 * Unique brands of the catalogue with their product counts, sorted by name (Ukrainian
 * alphabet). Spellings that differ only in case or spaces are one brand, labelled by the most
 * frequent spelling (the first one seen on a tie).
 */
export function brandOptions(
  items: readonly { brandName: string }[],
): BrandOption[] {
  const brands = new Map<
    string,
    { count: number; spellings: Map<string, number> }
  >();
  for (const item of items) {
    const key = brandKey(item.brandName);
    if (key === "") continue;
    const brand = brands.get(key) ?? { count: 0, spellings: new Map() };
    const spelling = brandSpelling(item.brandName);
    brand.count += 1;
    brand.spellings.set(spelling, (brand.spellings.get(spelling) ?? 0) + 1);
    brands.set(key, brand);
  }
  const options: BrandOption[] = [];
  for (const [key, brand] of brands) {
    let label = "";
    let best = 0;
    for (const [spelling, count] of brand.spellings) {
      if (count > best) {
        label = spelling;
        best = count;
      }
    }
    options.push({ key, label, count: brand.count });
  }
  return options.sort((a, b) => a.label.localeCompare(b.label, "uk"));
}

/**
 * The brands the «Бренд» group shows, in catalogue order:
 * - a search query: every brand whose name contains it (case and spaces ignored);
 * - expanded («Показати всі»): every brand;
 * - collapsed: the first BRAND_LIST_LIMIT plus every chosen brand, so a choice is never
 *   hidden after «Згорнути».
 */
export function visibleBrands(
  options: readonly BrandOption[],
  selected: readonly string[],
  view: { expanded: boolean; query: string },
): readonly BrandOption[] {
  const query = brandKey(view.query);
  if (query !== "") {
    return options.filter(
      (option) =>
        option.key.includes(query) || brandKey(option.label).includes(query),
    );
  }
  if (view.expanded) return options;
  const chosen = new Set(selected);
  return options.filter(
    (option, index) => index < BRAND_LIST_LIMIT || chosen.has(option.key),
  );
}

/**
 * The size list of the panel: the sizes in stock, plus every chosen size that has none left
 * (count 0), so a chosen size can always be unticked.
 */
export function withSelectedSizes(
  options: readonly SizeOption[],
  selected: readonly string[],
): SizeOption[] {
  const present = new Set(options.map((option) => option.key));
  const missing = selected
    .filter((key) => !present.has(key))
    .map((key) => ({ key, label: key, count: 0 }));
  return [...options, ...missing].sort((a, b) => compareSizes(a.key, b.key));
}

/* ---------- Category filter (client side: the category of every card, ADR-0019) ---------- */

export interface CategoryOption {
  /** The key of the fixed list: the value in ?category=. */
  key: ProductCategory;
  /** «Сукні» (messages.uk.ts categoryLabels). */
  label: string;
  /** Cards of this category. */
  count: number;
}

/**
 * The categories the «Категорія одягу» group shows: only those with at least one card, in the
 * order of the fixed list (not by count), with how many cards each has. `selected` keys that
 * have no card are kept with count 0, so a chosen category can always be unpressed.
 */
export function categoryOptions(
  items: readonly { category?: ProductCategory }[],
  selected: readonly ProductCategory[] = [],
): CategoryOption[] {
  const counts = new Map<ProductCategory, number>();
  for (const item of items) {
    const key = categoryOf(item);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const chosen = new Set(selected);
  return CATEGORY_KEYS.filter(
    (key) => (counts.get(key) ?? 0) > 0 || chosen.has(key),
  ).map((key) => ({
    key,
    label: categoryLabels[key],
    count: counts.get(key) ?? 0,
  }));
}

/* ---------- Size filter (client side: sizes of the imported cards, api.md §2.2) ---------- */

// The size rules (sizeKey, compareSizes, ONE_SIZE) are shared with the product card:
// shared/sizes.ts. Re-exported here, so the filter code keeps one import.
export { compareSizes, ONE_SIZE, sizeKey } from "../../shared/sizes";

/** The sizes a card has IN STOCK, as filter keys, each once. Brand cards have none. */
export function availableSizes(item: {
  sizes?: readonly { label: string; available: boolean }[];
}): string[] {
  const keys = (item.sizes ?? [])
    .filter((size) => size.available)
    .map((size) => sizeKey(size.label))
    .filter((key) => key !== "");
  return [...new Set(keys)];
}

export interface SizeOption {
  /** sizeKey: the value in ?size= and the text on the button. */
  key: string;
  label: string;
  /** Cards that have this size in stock. */
  count: number;
}

/** The sizes in stock across the cards, in size order, with how many cards have each. */
export function sizeOptions(
  items: readonly {
    sizes?: readonly { label: string; available: boolean }[];
  }[],
): SizeOption[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    for (const key of availableSizes(item)) {
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return [...counts]
    .map(([key, count]) => ({ key, label: key, count }))
    .sort((a, b) => compareSizes(a.key, b.key));
}

/* ---------- Colour filter (client side: the colours of the imported cards) ---------- */

export interface ColorOption {
  /** A colour of the fixed list: the value in ?color=. */
  key: ColorKey;
  /** «Синій» (messages.uk.ts colorLabels). */
  label: string;
  /**
   * Cards with this colour — a base colour counts its shades too, as the filter finds them.
   * Count them over the cards that pass the OTHER filters (all but the colour).
   */
  count: number;
}

/**
 * The colours the «Колір» group shows: only those with at least one card, in the order of the
 * fixed list, with their counts; a chosen colour without cards stays with 0, so it can always
 * be unchosen.
 */
export function colorOptions(
  items: readonly { colors?: readonly { name: string }[] }[],
  selected: readonly ColorKey[] = [],
): ColorOption[] {
  const counts = new Map<ColorKey, number>();
  for (const item of items) {
    const own = new Set(cardColorKeys(item));
    for (const key of COLOR_KEYS) {
      if (colorsMatching(key).some((shade) => own.has(shade))) {
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
  }
  const chosen = new Set(selected);
  return COLOR_KEYS.filter(
    (key) => (counts.get(key) ?? 0) > 0 || chosen.has(key),
  ).map((key) => ({
    key,
    label: colorLabels[key],
    count: counts.get(key) ?? 0,
  }));
}

/** The filters without the season: what the «Сезон» counts are taken over. */
export function withoutSeasonFilter(filters: CatalogFilters): CatalogFilters {
  const rest = { ...filters };
  delete rest.seasons;
  return rest;
}

/** The filters without the colour: what the «Колір» counts are taken over. */
export function withoutColorFilter(filters: CatalogFilters): CatalogFilters {
  const rest = { ...filters };
  delete rest.colors;
  return rest;
}

/* ---------- Collections of a marketplace brand (ADR-0020) ---------- */

/** «Всі. Свої» → «SIL'», «Tim Faden»…: one collection with its cards in the brand. */
export interface CollectionOption {
  /** collectionKey(name): the value of ?collection=. */
  key: string;
  /** The most frequent spelling. */
  label: string;
  count: number;
}

/** The key of a collection: the same rules as brandKey («SIL’» and «sil'» are one). */
export function collectionKey(name: string): string {
  return brandKey(name);
}

/**
 * A collection is offered as a filter only with MORE than this many cards (ADR-0020, addendum
 * 2026-12-02). Its cards stay in the catalogue and under «Усі»; only the option is not offered.
 */
export const MIN_COLLECTION_SIZE = 20;

/**
 * Brands whose every collection with at least one card is offered (ADR-0020, addendum
 * 2026-12-03): «Всі. Свої» is imported by a fixed list of 25 collections of up to 15 cards each
 * (application-dev.yml), so the «more than 20» rule would hide almost all of them. Do not change
 * without the team lead (guarded in collections.test.tsx and VsiSvoiCollectionsGuardTest).
 */
export const EVERY_COLLECTION_BRANDS: ReadonlySet<string> = new Set([
  "всі. свої",
]);

/** The fewest cards a collection of this brand needs to be offered (more than this). */
export function minCollectionSize(brand: string): number {
  return EVERY_COLLECTION_BRANDS.has(brand) ? 0 : MIN_COLLECTION_SIZE;
}

/**
 * The collections of one brand (its key) that are offered as filters: more than
 * minCollectionSize(brand) of the given cards (the loaded catalogue), sorted by name (Ukrainian rules),
 * with their card counts. [] for a brand without such collections — every brand except a
 * marketplace. The one rule for every place that offers collections.
 */
export function collectionOptions(
  items: readonly { brandName: string; collectionName?: string }[],
  brand: string,
): CollectionOption[] {
  const found = new Map<
    string,
    { count: number; spellings: Map<string, number> }
  >();
  for (const item of items) {
    if (item.collectionName === undefined) continue;
    if (brandKey(item.brandName) !== brand) continue;
    const key = collectionKey(item.collectionName);
    if (key === "") continue;
    const entry = found.get(key) ?? { count: 0, spellings: new Map() };
    const spelling = brandSpelling(item.collectionName);
    entry.count += 1;
    entry.spellings.set(spelling, (entry.spellings.get(spelling) ?? 0) + 1);
    found.set(key, entry);
  }
  return [...found]
    .filter(([, entry]) => entry.count > minCollectionSize(brand))
    .map(([key, entry]) => ({
      key,
      label: mostFrequent(entry.spellings),
      count: entry.count,
    }))
    .sort((a, b) => a.label.localeCompare(b.label, "uk"));
}

/**
 * ?collection= that is not offered (ADR-0020, addendum 2026-12-02: too small, or unknown): the
 * filters without it, so the brand page shows «Усі». `items` null (the catalogue still loading)
 * keeps the collection: it may grow past the limit with the next page.
 */
export function withOfferedCollection(
  filters: CatalogFilters,
  items: readonly { brandName: string; collectionName?: string }[] | null,
): CatalogFilters {
  const key = filters.collection;
  const brand = filters.brands.length === 1 ? filters.brands[0] : undefined;
  if (key === undefined || brand === undefined || items === null)
    return filters;
  if (collectionOptions(items, brand).some((option) => option.key === key)) {
    return filters;
  }
  const rest = { ...filters };
  delete rest.collection;
  return rest;
}

function mostFrequent(spellings: ReadonlyMap<string, number>): string {
  let label = "";
  let best = 0;
  for (const [spelling, count] of spellings) {
    if (count > best) {
      label = spelling;
      best = count;
    }
  }
  return label;
}

/** A collection pill: ?collection=<key>, or none for «Усі»; the brand and the rest stay. */
export function withCollection(
  params: URLSearchParams,
  key: string | null,
): URLSearchParams {
  const next = new URLSearchParams(params);
  next.delete(COLLECTION_PARAM);
  const collection = key === null ? "" : collectionKey(key);
  if (collection !== "") next.set(COLLECTION_PARAM, collection);
  return next;
}

/* ---------- All filters together ---------- */

/** Every filter of the catalogue; null price sides mean no limit, no brands/sizes means all. */
export interface CatalogFilters {
  /**
   * ?gender=women|men: the section «Жіноче» / «Чоловіче» (only that gender, never unisex). A section,
   * not a filter: no chip, not in the badge count, kept by «Скинути все». Missing = all cards.
   */
  gender?: Section;
  /** Category keys, in URL order, without repeats; unknown keys are dropped (ADR-0019). */
  categories: readonly ProductCategory[];
  /**
   * ?nearby=1: only brands with a shop in the buyer's place. Optional in the type (false when
   * missing); useCatalogFilters turns it off while «Уся Україна» is chosen.
   */
  nearby?: boolean;
  minPrice: number | null;
  maxPrice: number | null;
  /** Brand keys (brandKey), in URL order, without repeats. */
  brands: readonly string[];
  /**
   * ?collection=: one collection of the one chosen brand (ADR-0020), keyed like brands
   * (collectionKey). Only with exactly one brand; optional in the type (missing = all).
   */
  collection?: string;
  /** Size keys (sizeKey), in URL order, without repeats. */
  sizes: readonly string[];
  /**
   * ?color=: colours of the fixed list (shared/colors.ts), in URL order, without repeats; a base
   * colour includes its shades. Optional in the type (missing = every colour).
   */
  colors?: readonly ColorKey[];
  /**
   * ?season=: the seasons (shared/seasons.ts), in the year's order, OR; all-season cards always
   * pass. Optional in the type (missing = every season).
   */
  seasons?: readonly Season[];
}

export const NO_FILTERS: CatalogFilters = {
  categories: [],
  minPrice: null,
  maxPrice: null,
  brands: [],
  sizes: [],
};

export function priceRangeOf(filters: CatalogFilters): PriceRange {
  return { min: filters.minPrice, max: filters.maxPrice };
}

/** Brand keys of the URL: normalized, without repeats and empty values. */
function brandsInUrl(params: URLSearchParams): string[] {
  const keys = params.getAll(BRAND_PARAM).map(brandKey);
  return [...new Set(keys)].filter((key) => key !== "");
}

/** Category keys of the URL: only keys of the fixed list, without repeats. */
function categoriesInUrl(params: URLSearchParams): ProductCategory[] {
  const keys = params
    .getAll(CATEGORY_PARAM)
    .map((value) => value.trim().toLowerCase())
    .filter(isCategory);
  return [...new Set(keys)];
}

/** Colour keys of the URL: only keys of the fixed list, without repeats. */
function colorsInUrl(params: URLSearchParams): ColorKey[] {
  const keys = params
    .getAll(COLOR_PARAM)
    .map((value) => value.trim().toLowerCase())
    .filter(isColorKey);
  return [...new Set(keys)];
}

/** Size keys of the URL: normalized, without repeats and empty values. */
function sizesInUrl(params: URLSearchParams): string[] {
  const keys = params.getAll(SIZE_PARAM).map(sizeKey);
  return [...new Set(keys)].filter((key) => key !== "");
}

/**
 * Filters from the URL. Invalid prices are ignored (parsePriceRange). With `knownBrands` (the
 * keys of the loaded catalogue), brands that are not in it are ignored; while the catalogue
 * is loading (null), every brand is kept.
 */
export function parseFilters(
  params: URLSearchParams,
  knownBrands: ReadonlySet<string> | null = null,
  knownSizes: ReadonlySet<string> | null = null,
): CatalogFilters {
  const price = parsePriceRange(params);
  const brands = brandsInUrl(params).filter(
    (key) => knownBrands === null || knownBrands.has(key),
  );
  // Like brands: a size that no card of the catalogue has is ignored once it is known.
  const sizes = sizesInUrl(params).filter(
    (key) => knownSizes === null || knownSizes.has(key),
  );
  // A collection belongs to its brand: kept only while exactly one brand is chosen.
  const collection =
    brands.length === 1
      ? collectionKey(params.get(COLLECTION_PARAM) ?? "")
      : "";
  const section = sectionInUrl(params);
  const colors = colorsInUrl(params);
  const seasons = seasonsInUrl(params);
  return {
    ...(section !== null ? { gender: section } : {}),
    categories: categoriesInUrl(params),
    // Only when on, so filters without it compare equal to the older shape.
    ...(params.get(NEARBY_PARAM) === "1" ? { nearby: true } : {}),
    minPrice: price.min,
    maxPrice: price.max,
    brands,
    ...(collection !== "" ? { collection } : {}),
    sizes,
    // Only when chosen, so filters without it compare equal to the older shape.
    ...(colors.length > 0 ? { colors } : {}),
    ...(seasons.length > 0 ? { seasons } : {}),
  };
}

/**
 * Cards that pass every filter: the category is one of the chosen ones (OR between
 * categories) AND the brand is one of the chosen ones (OR between brands) AND
 * one of the chosen sizes is in stock (OR between sizes; a card without sizes — every brand
 * card — has none) AND one of its colours is one of the chosen ones or their shades (OR; a
 * colour the dictionary does not know never matches) AND the price is in the range (both ends
 * included).
 */
export function filterCatalog<
  T extends {
    priceUah: number;
    brandName: string;
    collectionName?: string;
    category?: ProductCategory;
    gender?: ProductGender;
    sizes?: readonly { label: string; available: boolean }[];
    colors?: readonly { name: string }[];
    brandStoreCities?: readonly string[];
    name?: string;
    /** The composition and the description: signs of the season (shared/seasons.ts). */
    material?: string;
    description?: string;
  },
>(
  items: readonly T[],
  filters: CatalogFilters,
  selection: CitySelection = { kind: "all" },
): readonly T[] {
  let result = filterByPriceRange(items, priceRangeOf(filters));
  if (filters.gender !== undefined) {
    const section = filters.gender;
    result = result.filter((item) => inSection(item, section));
  }
  // AND with the rest; without a chosen place the switch is hidden and does nothing.
  if (filters.nearby === true && selection.kind !== "all") {
    result = result.filter((item) => hasStoreIn(item, selection));
  }
  if (filters.categories.length > 0) {
    const categories = new Set(filters.categories);
    result = result.filter((item) => categories.has(categoryOf(item)));
  }
  if (filters.brands.length > 0) {
    const brands = new Set(filters.brands);
    result = result.filter((item) => brands.has(brandKey(item.brandName)));
  }
  if (filters.collection !== undefined) {
    const collection = filters.collection;
    result = result.filter(
      (item) => collectionKey(item.collectionName ?? "") === collection,
    );
  }
  if (filters.sizes.length > 0) {
    const sizes = new Set(filters.sizes);
    result = result.filter((item) =>
      availableSizes(item).some((key) => sizes.has(key)),
    );
  }
  const colors = filters.colors ?? [];
  if (colors.length > 0) {
    result = result.filter((item) => matchesColors(item, colors));
  }
  const seasons = filters.seasons ?? [];
  if (seasons.length > 0) {
    result = result.filter((item) =>
      inSeasons(
        {
          name: item.name ?? "",
          category: item.category,
          material: item.material,
          description: item.description,
        },
        seasons,
      ),
    );
  }
  return result;
}

/**
 * «Сторінка бренду»: exactly one brand and no other filter (a collection of that brand is part
 * of the brand page, ADR-0020). Pass the filters parsed WITHOUT
 * known brands, so a brand that is not in the catalogue still shows its empty brand page.
 */
export function isSingleBrandView(filters: CatalogFilters): boolean {
  return (
    filters.brands.length === 1 &&
    filters.categories.length === 0 &&
    filters.nearby !== true &&
    filters.sizes.length === 0 &&
    (filters.colors ?? []).length === 0 &&
    (filters.seasons ?? []).length === 0 &&
    filters.minPrice === null &&
    filters.maxPrice === null
  );
}

/** Badge on «Фільтри»: each category, brand and size count, the price range counts once. */
export function countActiveFilters(filters: CatalogFilters): number {
  return (
    filters.categories.length +
    (filters.nearby === true ? 1 : 0) +
    filters.brands.length +
    (filters.collection !== undefined ? 1 : 0) +
    filters.sizes.length +
    (filters.colors ?? []).length +
    (filters.seasons ?? []).length +
    (hasPriceRange(priceRangeOf(filters)) ? 1 : 0)
  );
}

/** Changes whenever any filter does (first page again, scroll, announcement). */
export function filtersKey(filters: CatalogFilters): string {
  return `${filters.gender ?? ""}:${filters.categories.join("|")}-${filters.nearby === true ? "n" : ""}-${filters.minPrice}-${filters.maxPrice}-${filters.brands.join("|")}-${filters.collection ?? ""}-${filters.sizes.join("|")}-${(filters.colors ?? []).join("|")}-${(filters.seasons ?? []).join("|")}`;
}

/** New brands: the collection of the old brand never stays (ADR-0020). */
function withBrands(params: URLSearchParams, brands: readonly string[]) {
  const next = new URLSearchParams(params);
  next.delete(BRAND_PARAM);
  next.delete(COLLECTION_PARAM);
  for (const key of brands) next.append(BRAND_PARAM, key);
  return next;
}

/** A click on a brand: adds it to ?brand=, or removes it when it is already there. */
export function withBrandToggled(
  params: URLSearchParams,
  key: string,
): URLSearchParams {
  const brand = brandKey(key);
  const brands = brandsInUrl(params);
  return withBrands(
    params,
    brands.includes(brand)
      ? brands.filter((item) => item !== brand)
      : [...brands, brand],
  );
}

function withSizes(params: URLSearchParams, sizes: readonly string[]) {
  const next = new URLSearchParams(params);
  next.delete(SIZE_PARAM);
  for (const key of sizes) next.append(SIZE_PARAM, key);
  return next;
}

/** A click on a size: adds it to ?size=, or removes it when it is already there. */
export function withSizeToggled(
  params: URLSearchParams,
  key: string,
): URLSearchParams {
  const size = sizeKey(key);
  const sizes = sizesInUrl(params);
  return withSizes(
    params,
    sizes.includes(size)
      ? sizes.filter((item) => item !== size)
      : [...sizes, size],
  );
}

function withCategories(
  params: URLSearchParams,
  categories: readonly ProductCategory[],
) {
  const next = new URLSearchParams(params);
  next.delete(CATEGORY_PARAM);
  for (const key of categories) next.append(CATEGORY_PARAM, key);
  return next;
}

/** A click on a category pill: adds it to ?category=, or removes it when it is already there. */
export function withCategoryToggled(
  params: URLSearchParams,
  key: ProductCategory,
): URLSearchParams {
  const categories = categoriesInUrl(params);
  return withCategories(
    params,
    categories.includes(key)
      ? categories.filter((item) => item !== key)
      : [...categories, key],
  );
}

function withColors(params: URLSearchParams, colors: readonly ColorKey[]) {
  const next = new URLSearchParams(params);
  next.delete(COLOR_PARAM);
  for (const key of colors) next.append(COLOR_PARAM, key);
  return next;
}

function withSeasons(params: URLSearchParams, seasons: readonly Season[]) {
  const next = new URLSearchParams(params);
  next.delete(SEASON_PARAM);
  for (const key of seasons) next.append(SEASON_PARAM, seasonParam(key));
  return next;
}

/** A click on a season: adds it to ?season=, or removes it when it is already there. */
export function withSeasonToggled(
  params: URLSearchParams,
  key: Season,
): URLSearchParams {
  const seasons = seasonsInUrl(params);
  return withSeasons(
    params,
    seasons.includes(key)
      ? seasons.filter((item) => item !== key)
      : [...seasons, key],
  );
}

/** A click on a colour: adds it to ?color=, or removes it when it is already there. */
export function withColorToggled(
  params: URLSearchParams,
  key: ColorKey,
): URLSearchParams {
  const colors = colorsInUrl(params);
  return withColors(
    params,
    colors.includes(key)
      ? colors.filter((item) => item !== key)
      : [...colors, key],
  );
}

/** «Скинути все»: no categories, price range, brands, sizes or colours; other parameters stay. */
export function withoutFilters(params: URLSearchParams): URLSearchParams {
  const next = withColors(
    withCategories(
      withSizes(withBrands(withPriceRange(params, NO_PRICE_RANGE), []), []),
      [],
    ),
    [],
  );
  next.delete(NEARBY_PARAM);
  next.delete(SEASON_PARAM);
  return next;
}

/**
 * One chip above the grid; `id` is "price", "nearby", "category:<key>", "brand:<key>",
 * "collection" or "size:<key>".
 */
export interface FilterChip {
  id: string;
  label: string;
  /**
   * The value alone, for the «Застосовані фільтри» block of the panel («3XL», «0 – 999 грн»);
   * none when `label` is already just the value (a category, a brand).
   */
  short?: string;
  /** aria-label of the chip: what its ✕ resets. */
  removeLabel: string;
}

/**
 * Chips of the active filters: one per chosen category, then per brand, then per size (order
 * of choice), then price.
 */
export function filterChips(
  filters: CatalogFilters,
  options: readonly BrandOption[],
  selection: CitySelection = { kind: "all" },
  collections: readonly CollectionOption[] = [],
): FilterChip[] {
  const labels = new Map(options.map((option) => [option.key, option.label]));
  const chips: FilterChip[] = filters.categories.map((key) => ({
    id: `category:${key}`,
    label: categoryLabels[key],
    removeLabel: t.categoryChipLabel(categoryLabels[key]),
  }));
  const place = selectionIn(selection);
  if (filters.nearby === true && place !== null) {
    chips.push({
      id: "nearby",
      label: t.storeIn(place),
      removeLabel: t.nearbyChipLabel(t.storeIn(place)),
    });
  }
  for (const key of filters.brands) {
    const label = labels.get(key) ?? key;
    chips.push({
      id: `brand:${key}`,
      label,
      removeLabel: t.brandChipLabel(label),
    });
  }
  // Only off the brand page (that page shows the collections as pills instead).
  if (filters.collection !== undefined) {
    const key = filters.collection;
    const label =
      collections.find((option) => option.key === key)?.label ?? key;
    chips.push({
      id: "collection",
      label: t.collectionChip(label),
      short: label,
      removeLabel: t.collectionChipLabel(label),
    });
  }
  for (const key of filters.sizes) {
    chips.push({
      id: `size:${key}`,
      label: t.sizeChip(key),
      short: key,
      removeLabel: t.sizeChipLabel(key),
    });
  }
  for (const key of filters.colors ?? []) {
    const label = colorLabels[key];
    chips.push({
      id: `color:${key}`,
      label,
      removeLabel: t.colorChipLabel(label),
    });
  }
  for (const key of filters.seasons ?? []) {
    const label = catalogMenuTexts.seasonNames[key];
    chips.push({
      id: `season:${key}`,
      label: t.seasonChip(label),
      short: label,
      removeLabel: t.seasonChipLabel(label),
    });
  }
  const price = priceRangeOf(filters);
  if (hasPriceRange(price)) {
    const range = formatPriceRange(price);
    chips.push({
      id: "price",
      label: t.priceChip(range),
      short: range,
      removeLabel: t.priceChipLabel(range),
    });
  }
  return chips;
}

/** The ✕ of one chip: removes only that filter. */
export function withoutFilter(
  params: URLSearchParams,
  chipId: string,
): URLSearchParams {
  if (chipId === "price") return withPriceRange(params, NO_PRICE_RANGE);
  if (chipId === "nearby") {
    const next = new URLSearchParams(params);
    next.delete(NEARBY_PARAM);
    return next;
  }
  if (chipId === "collection") return withCollection(params, null);
  if (chipId.startsWith("category:")) {
    const category = chipId.slice("category:".length);
    return withCategories(
      params,
      categoriesInUrl(params).filter((item) => item !== category),
    );
  }
  if (chipId.startsWith("season:")) {
    const season = chipId.slice("season:".length);
    return withSeasons(
      params,
      seasonsInUrl(params).filter((item) => item !== season),
    );
  }
  if (chipId.startsWith("color:")) {
    const color = chipId.slice("color:".length);
    return withColors(
      params,
      colorsInUrl(params).filter((item) => item !== color),
    );
  }
  if (chipId.startsWith("size:")) {
    const size = chipId.slice("size:".length);
    return withSizes(
      params,
      sizesInUrl(params).filter((item) => item !== size),
    );
  }
  if (!chipId.startsWith("brand:")) return new URLSearchParams(params);
  const key = chipId.slice("brand:".length);
  return withBrands(
    params,
    brandsInUrl(params).filter((item) => item !== key),
  );
}
