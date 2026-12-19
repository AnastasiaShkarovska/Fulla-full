import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import type { ProductCategory } from "../../api/types";
import { CATEGORY_PARAM, GENDER_PARAM } from "../../shared/filterLinks";
import { browserStorage } from "../../shared/storage";
import { withoutPage } from "../../shared/pagination";
import type { ColorKey } from "../../shared/colors";
import type { Season } from "../feed/feedRules";
import {
  applyPriceFilter,
  countActiveFilters,
  filtersKey,
  isSingleBrandView,
  NO_PRICE_RANGE,
  parseFilters,
  withBrandToggled,
  withCategoryToggled,
  withCollection,
  withColorToggled,
  withNearbyToggled,
  withSeasonToggled,
  withSizeToggled,
  withoutFilter,
  withoutFilters,
  withOfferedCollection,
  withPriceRange,
  type CatalogFilters,
  type PriceRange,
} from "./catalog";
import {
  filtersToRestore,
  forgetIfCleared,
  readSavedFilters,
  saveFilters,
  withFiltersApplied,
} from "./filterState";

interface Options {
  /** Brand keys of the loaded catalogue (unknown ?brand= values are ignored); null while loading. */
  knownBrands: ReadonlySet<string> | null;
  /** Size keys of the loaded catalogue (unknown ?size= values are ignored); null while loading. */
  knownSizes?: ReadonlySet<string> | null;
  /**
   * A city or region is chosen in the header (not «Уся Україна»): only then ?nearby=1 counts.
   * Default false.
   */
  nearbyAvailable?: boolean;
  /** Remember applied filters for «Повернути фільтри» (not on a catalogue brand page). */
  remember: boolean;
  /**
   * The page chooses «Жіноче» / «Чоловіче» (?gender=) and categories (?category=). Default true
   * (/feed, /categories). False (/, the home page): neither is read nor kept in the URL, and
   * remembered filters come back without them, so the home page always shows every category
   * of every section — never a filter chosen elsewhere, unseen.
   */
  categories?: boolean;
  /** After every change made here; `scroll` = the list should start at its top. */
  onChange?: (scroll: boolean) => void;
  /**
   * The whole loaded catalogue, for ?collection= (ADR-0020, addendum 2026-12-02): a collection
   * that is not offered (collectionOptions) is dropped from the filters and the URL, so the brand
   * shows «Усі». Null while the catalogue is still loading (default): the URL is kept as it is.
   */
  collectionItems?:
    readonly { brandName: string; collectionName?: string }[] | null;
}

/**
 * The filters of / and /feed, one implementation for both pages. The URL is the source of
 * truth (read with parseFilters, written with URLSearchParams); every change is a new history
 * entry, so «Назад» works. Applied filters are also remembered (shared/storage.ts) and offered
 * back on a page opened without them — never applied by themselves. Resetting forgets them.
 */
export function useCatalogFilters({
  knownBrands,
  knownSizes = null,
  nearbyAvailable = false,
  remember,
  categories = true,
  onChange,
  collectionItems = null,
}: Options) {
  const [urlParams, setSearchParams] = useSearchParams();
  // Without categories the page reads the URL as if ?gender= and ?category= were not there…
  const searchParams = useMemo(
    () => (categories ? urlParams : withoutCategoryParams(urlParams)),
    [categories, urlParams],
  );
  // …and drops them from the address bar (an older link, «/?gender=men&category=shirts»).
  const strayParams =
    !categories &&
    (urlParams.has(GENDER_PARAM) || urlParams.has(CATEGORY_PARAM));
  useEffect(() => {
    if (strayParams) {
      setSearchParams((current) => withoutCategoryParams(current), {
        replace: true,
      });
    }
  }, [strayParams, setSearchParams]);
  // «Сторінка бренду» (exactly one brand, nothing else) keeps even an unknown brand, so it
  // shows its own empty page; otherwise unknown brands are dropped once the catalogue is known.
  const rawFilters = parseFilters(searchParams);
  const parsedFromUrl: CatalogFilters = isSingleBrandView(rawFilters)
    ? rawFilters
    : parseFilters(searchParams, knownBrands, knownSizes);
  // A collection that is not offered (too small): the brand's «Усі», and the URL loses it.
  const parsed = withOfferedCollection(parsedFromUrl, collectionItems);
  const collectionDropped =
    parsedFromUrl.collection !== undefined && parsed.collection === undefined;
  useEffect(() => {
    if (collectionDropped) {
      setSearchParams((current) => withCollection(current, null), {
        replace: true,
      });
    }
  }, [collectionDropped, setSearchParams]);
  // «Уся Україна»: the switch is hidden, so ?nearby=1 left in the URL changes nothing.
  const filters: CatalogFilters =
    nearbyAvailable || parsed.nearby !== true ? parsed : withoutNearby(parsed);
  const activeCount = countActiveFilters(filters);
  const filterKey = filtersKey(filters);

  // Applied filters are remembered; the page itself never reads them back on its own.
  useEffect(() => {
    if (remember && activeCount > 0) saveFilters(browserStorage(), filters);
    // The key stands for the filters object, which is new on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remember, filterKey]);

  // Read again whenever the filters change or are forgotten.
  const [forgotten, setForgotten] = useState(0);
  const saved = useMemo(
    () => {
      const stored = readSavedFilters(browserStorage());
      return categories || stored === null ? stored : withoutCategories(stored);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filterKey, forgotten, categories],
  );

  const change = useCallback(
    (next: URLSearchParams, scroll: boolean) => {
      // Any filter, category, section or colour change starts again on page 1.
      setSearchParams(withoutPage(next));
      // Reaching «no filters» by the buyer's own action forgets the saved ones too.
      if (remember && forgetIfCleared(browserStorage(), next)) {
        setForgotten((count) => count + 1);
      }
      onChange?.(scroll);
    },
    [setSearchParams, remember, onChange],
  );

  /** A brand click applies at once; the panel stays open for more. */
  const toggleBrand = useCallback(
    (key: string) => change(withBrandToggled(searchParams, key), true),
    [searchParams, change],
  );

  /** A category pill applies at once, like a brand; the panel stays open for more. */
  const toggleCategory = useCallback(
    (key: ProductCategory) =>
      change(withCategoryToggled(searchParams, key), true),
    [searchParams, change],
  );

  /** «Лише бренди з магазином у моєму місті»: applies at once, the panel stays open. */
  const toggleNearby = useCallback(
    () => change(withNearbyToggled(searchParams), true),
    [searchParams, change],
  );

  /** A size click applies at once, like a brand; the panel stays open for more. */
  const toggleSize = useCallback(
    (key: string) => change(withSizeToggled(searchParams, key), true),
    [searchParams, change],
  );

  /** A colour click applies at once, like a size; the panel stays open for more. */
  const toggleColor = useCallback(
    (key: ColorKey) => change(withColorToggled(searchParams, key), true),
    [searchParams, change],
  );

  /** A season click applies at once, like a colour; the panel stays open for more. */
  const toggleSeason = useCallback(
    (key: Season) => change(withSeasonToggled(searchParams, key), true),
    [searchParams, change],
  );

  /**
   * A collection pill of a brand page (ADR-0020): one collection or, with null, «Усі». A new
   * history entry like every filter, so «Назад» returns to the previous collection.
   */
  const selectCollection = useCallback(
    (key: string | null) => change(withCollection(searchParams, key), false),
    [searchParams, change],
  );

  /** «Показати …» of the price group; returns whether the panel stays open. */
  const applyPrice = useCallback(
    (range: PriceRange, isDrawer: boolean): boolean => {
      const next = applyPriceFilter(searchParams, range, isDrawer);
      change(next.params, true);
      return next.panelOpen;
    },
    [searchParams, change],
  );

  const resetPrice = useCallback(
    () => change(withPriceRange(searchParams, NO_PRICE_RANGE), false),
    [searchParams, change],
  );

  const removeChip = useCallback(
    (chipId: string) => change(withoutFilter(searchParams, chipId), false),
    [searchParams, change],
  );

  const resetAll = useCallback(
    () => change(withoutFilters(searchParams), false),
    [searchParams, change],
  );

  const toRestore = remember ? filtersToRestore(filters, saved) : null;
  /** «Повернути фільтри: …»: applies the remembered filters with one click. */
  const restore = useCallback(() => {
    if (toRestore !== null)
      change(withFiltersApplied(searchParams, toRestore), true);
  }, [toRestore, searchParams, change]);

  return {
    searchParams,
    rawFilters,
    filters,
    activeCount,
    filterKey,
    toRestore,
    toggleBrand,
    toggleCategory,
    toggleNearby,
    toggleSize,
    toggleColor,
    toggleSeason,
    selectCollection,
    applyPrice,
    resetPrice,
    removeChip,
    resetAll,
    restore,
  };
}

/** `params` without ?gender= and ?category= (the home page). */
export function withoutCategoryParams(
  params: URLSearchParams,
): URLSearchParams {
  const next = new URLSearchParams(params);
  next.delete(GENDER_PARAM);
  next.delete(CATEGORY_PARAM);
  return next;
}

/** The filters without a section and categories (the home page). */
export function withoutCategories(filters: CatalogFilters): CatalogFilters {
  const rest = { ...filters, categories: [] };
  delete rest.gender;
  return rest;
}

/** The filters without ?nearby=1 (it does nothing while «Уся Україна» is chosen). */
function withoutNearby(filters: CatalogFilters): CatalogFilters {
  const rest = { ...filters };
  delete rest.nearby;
  return rest;
}
