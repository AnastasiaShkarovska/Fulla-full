import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { getBrands, getSearchPage } from "../../api/client";
import type {
  FeedCard,
  SearchFacets,
  SearchPageResponse,
  SearchSort,
} from "../../api/types";
import { FiltersIcon } from "../../shared/icons";
import {
  catalogTexts,
  categoryLabels,
  searchTexts as t,
} from "../../shared/messages.uk";
import { useFavoritesLimit } from "../../shared/favoritesLimit";
import { favoriteList, useProductList } from "../../shared/productLists";
import { ProductModal } from "../../shared/SavedProducts/ProductModal";
import { useMediaQuery } from "../../shared/useMediaQuery";
import { compareSizes } from "../../shared/sizes";
import { CATEGORY_KEYS } from "../../shared/categories";
import {
  filterChips,
  priceRangeOf,
  withCategoryToggled,
  type BrandOption,
  type CategoryOption,
  type FilterChip,
  type PriceRange,
  type SizeOption,
} from "../catalog/catalog";
import { CatalogResults } from "../catalog/CatalogPage";
import { likeFromCatalog } from "../catalog/CatalogTile";
import { FilterGroup } from "../catalog/FilterGroup";
import { FilterPanel } from "../catalog/FilterPanel";
import {
  closeAction,
  productOfUrl,
  withProduct,
  type ProductModalState,
} from "../catalog/productParam";
import { useCatalogFilters } from "../catalog/useCatalogFilters";
import catalogStyles from "../catalog/CatalogPage.module.css";
import { ColorFilter } from "./ColorFilter";
import { addRecent } from "./recentSearches";
import {
  apiQuery,
  colorsOf,
  isSearchable,
  SORTS,
  sortOf,
  withColorToggled,
  withSort,
} from "./searchParams";
import styles from "./SearchPage.module.css";

/** Cards per page of results. */
export const SEARCH_PAGE = 24;
const PANEL_ID = "search-filters";
const DRAWER_QUERY = "(max-width: 1023px)";
const COLOR_CHIP = "color:";

/** The filter panel's options from the server's facets (over every match of the query). */
export function facetOptions(facets: SearchFacets | undefined) {
  if (facets === undefined) {
    return { brands: null, categories: null, sizes: null, colors: null };
  }
  const brands: BrandOption[] = facets.brands.map((b) => ({ ...b }));
  const categories: CategoryOption[] = CATEGORY_KEYS.flatMap((key) => {
    const facet = facets.categories.find((c) => c.key === key);
    return facet === undefined
      ? []
      : [{ key, label: categoryLabels[key], count: facet.count }];
  });
  const sizes: SizeOption[] = [...facets.sizes]
    .sort((a, b) => compareSizes(a.key, b.key))
    .map((s) => ({ key: s.key, label: s.key, count: s.count }));
  const colors = facets.colors.map((c) => ({
    ...c,
    hex: c.hex !== null && /^#[0-9a-f]{6}$/i.test(c.hex) ? c.hex : null,
  }));
  return { brands, categories, sizes, colors };
}

/** The colour chips after the catalogue's chips; ✕ removes that colour. */
export function colorChips(colors: readonly string[]): FilterChip[] {
  return colors.map((color) => ({
    id: COLOR_CHIP + color,
    label: color,
    removeLabel: t.colorChipLabel(color),
  }));
}

/**
 * The results page /search?q=… (ADR-0025): the catalogue's grid of the matching Published
 * cards, «Знайдено N товарів», the catalogue's filters (+ colour) and a sort, more cards as the
 * buyer scrolls. Everything is in the URL, so the page can be copied and «Назад» works. The
 * heart, «Вподобане» and the full card (?product=) work as in the catalogue.
 */
export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const searchable = isSearchable(q);
  const sort = sortOf(params);
  const colors = colorsOf(params);

  // The API query of the page without ?product= (opening a card doesn't search again).
  const apiKey = useMemo(() => {
    const withoutProduct = new URLSearchParams(params);
    withoutProduct.delete("product");
    return apiQuery(withoutProduct, null, SEARCH_PAGE).toString();
  }, [params]);

  const results = useInfiniteQuery({
    queryKey: ["search", apiKey],
    queryFn: ({ pageParam }) =>
      getSearchPage(
        apiQuery(new URLSearchParams(apiKey), pageParam, SEARCH_PAGE),
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last: SearchPageResponse) => last.nextCursor,
    enabled: searchable,
    staleTime: 60_000,
  });
  const pages = results.data?.pages;
  const items = useMemo(() => mergePages(pages), [pages]);
  const first = pages?.[0];
  const total = first?.total ?? 0;
  const options = facetOptions(first?.facets);

  // Every query that ran is a recent one (also when the page was opened by a link).
  useEffect(() => {
    if (searchable) addRecent(q);
  }, [q, searchable]);

  useEffect(() => {
    if (!searchable) return;
    const previous = document.title;
    document.title = t.pageTitle(q);
    return () => {
      document.title = previous;
    };
  }, [q, searchable]);

  const knownBrands = useMemo(
    () =>
      options.brands === null
        ? null
        : new Set(options.brands.map((b) => b.key)),
    [options.brands],
  );
  const [announce, setAnnounce] = useState(false);
  const onFiltersChange = useCallback(() => setAnnounce(true), []);
  const {
    filters,
    filterKey,
    activeCount,
    toggleBrand,
    toggleCategory,
    toggleSize,
    applyPrice: applyPriceRange,
    resetPrice,
    removeChip,
    resetAll,
  } = useCatalogFilters({
    knownBrands,
    remember: false,
    onChange: onFiltersChange,
  });

  const [filtersOpen, setFiltersOpen] = useReducer(
    (_: boolean, open: boolean) => open,
    false,
  );
  const isDrawer = useMediaQuery(DRAWER_QUERY);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const closeFilters = useCallback(() => {
    setFiltersOpen(false);
    toggleRef.current?.focus();
  }, []);
  const applyPrice = (range: PriceRange) => {
    if (!applyPriceRange(range, isDrawer)) setFiltersOpen(false);
  };
  const toggleColor = (color: string) => {
    setParams(withColorToggled(params, color));
    setAnnounce(true);
  };
  const allActive = activeCount + colors.length;

  const chips = [
    ...filterChips(filters, options.brands ?? [], { kind: "all" }, []),
    ...colorChips(colors),
  ];
  const onRemoveChip = (id: string) => {
    if (id.startsWith(COLOR_CHIP)) toggleColor(id.slice(COLOR_CHIP.length));
    else removeChip(id);
  };
  const onResetAll = () => {
    const next = new URLSearchParams(params);
    next.delete("color");
    setParams(next);
    resetAll();
  };

  // The full card of ?product=<id>, with the heart, as in the catalogue.
  const location = useLocation();
  const navigate = useNavigate();
  const openCard = productOfUrl(params, items);
  const openProduct = (card: FeedCard) => {
    const state: ProductModalState = { productModal: true };
    setParams(withProduct(params, card.id), { state });
  };
  const closeProduct = () => {
    const action = closeAction(location.state, params);
    if (action.kind === "back") void navigate(-1);
    else setParams(action.params, { replace: true });
  };
  const favorites = useProductList(favoriteList);
  const favoriteIds = useMemo(
    () => new Set(favorites.map((f) => f.id)),
    [favorites],
  );
  const { limit } = useFavoritesLimit();

  // More cards when the end of the grid comes into view.
  const sentinelRef = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = results;
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (
      sentinel === null ||
      !hasNextPage ||
      typeof IntersectionObserver === "undefined"
    )
      return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !isFetchingNextPage) {
          void fetchNextPage();
        }
      },
      { rootMargin: "600px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, items.length]);

  if (!searchable) {
    return (
      <div className={catalogStyles.page}>
        <h1 className={`${catalogStyles.title} ${styles.heading}`}>
          {t.heading}
        </h1>
        <p className={styles.lead}>{t.noQuery}</p>
        <PopularLinks />
      </div>
    );
  }

  const status = results.isPending
    ? "pending"
    : results.isError
      ? "error"
      : "success";
  const empty = status === "success" && total === 0;

  return (
    // The catalogue's own container, heading, toolbar and grid (CatalogPage.module.css): the
    // results line up with «Усі товари» at every width.
    <div className={catalogStyles.page}>
      <h1 className={`${catalogStyles.title} ${styles.heading}`}>
        {t.resultsFor(q)}
        {status === "success" && (
          <span className={catalogStyles.count} role="status">
            {t.found(total)}
          </span>
        )}
      </h1>

      <div className={catalogStyles.toolbar}>
        <button
          ref={toggleRef}
          type="button"
          className={catalogStyles.filtersButton}
          aria-expanded={filtersOpen}
          aria-controls={PANEL_ID}
          onClick={() => setFiltersOpen(!filtersOpen)}
        >
          <FiltersIcon />
          {catalogTexts.filters}
          {allActive > 0 && (
            <span className={catalogStyles.filtersBadge} aria-hidden="true">
              {allActive}
            </span>
          )}
        </button>
        <label className={styles.sort}>
          <span className={styles.sortLabel}>{t.sortLabel}</span>
          <select
            className={styles.sortSelect}
            value={sort}
            onChange={(event) =>
              setParams(withSort(params, event.target.value as SearchSort))
            }
          >
            {SORTS.map((value) => (
              <option key={value} value={value}>
                {t.sorts[value]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className={catalogStyles.catalog} data-filters-open={filtersOpen}>
        {filtersOpen && (
          <FilterPanel
            id={PANEL_ID}
            isDrawer={isDrawer}
            onClose={closeFilters}
            appliedPrice={priceRangeOf(filters)}
            onApplyPrice={applyPrice}
            onResetPrice={resetPrice}
            brandOptions={options.brands}
            selectedBrands={filters.brands}
            onToggleBrand={toggleBrand}
            categoryOptions={options.categories}
            selectedCategories={filters.categories}
            onToggleCategory={toggleCategory}
            sizeOptions={options.sizes}
            selectedSizes={filters.sizes}
            onToggleSize={toggleSize}
            activeCount={allActive}
            onResetAll={onResetAll}
            resultCount={total}
            // The same ?sort= as the «Сортування» list above: one choice, shown in both.
            sort={{
              value: sort,
              onChange: (next) => setParams(withSort(params, next)),
            }}
            announcement={
              <div className={catalogStyles.visuallyHidden} aria-live="polite">
                {announce && status === "success" && (
                  <p key={filterKey + colors.join()}>{t.found(total)}</p>
                )}
              </div>
            }
            extraGroups={
              options.colors !== null && options.colors.length > 0 ? (
                <FilterGroup
                  id={`${PANEL_ID}-color`}
                  title={t.colors}
                  initialOpen={colors.length > 0}
                >
                  <ColorFilter
                    options={options.colors}
                    selected={colors}
                    onToggle={toggleColor}
                  />
                </FilterGroup>
              ) : null
            }
          />
        )}

        {empty && chips.length === 0 ? (
          <EmptyResults query={q} />
        ) : (
          <div className={styles.results}>
            <CatalogResults
              status={status}
              items={items}
              visible={items.length}
              chips={chips}
              favoriteIds={favoriteIds}
              favoritesLimit={limit}
              emptyText={t.emptyTitle(q)}
              onRetry={() => void results.refetch()}
              onShowMore={() => void fetchNextPage()}
              onRemoveChip={onRemoveChip}
              onResetAll={onResetAll}
              onOpenProduct={openProduct}
            />
            <div ref={sentinelRef} aria-hidden="true" />
            {hasNextPage && (
              <div className={styles.more}>
                <button
                  type="button"
                  className={catalogStyles.secondaryButton}
                  disabled={isFetchingNextPage}
                  onClick={() => void fetchNextPage()}
                >
                  {isFetchingNextPage ? t.loadingMore : t.loadMore}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <ProductModal
        product={openCard}
        onClose={closeProduct}
        heart={
          openCard === null
            ? undefined
            : {
                pressed: favoriteIds.has(openCard.id),
                label: catalogTexts.favoriteLabel(openCard.name),
                onToggle: () => likeFromCatalog(openCard, limit),
              }
        }
      />
    </div>
  );
}

/** The pages' cards, each once (a card may move between pages while they load). */
export function mergePages(
  pages: readonly SearchPageResponse[] | undefined,
): FeedCard[] {
  const byId = new Map<string, FeedCard>();
  for (const page of pages ?? []) {
    for (const card of page.items)
      if (!byId.has(card.id)) byId.set(card.id, card);
  }
  return [...byId.values()];
}

/** «Нічого не знайдено за запитом "…"», what to try, and popular brands and categories. */
export function EmptyResults({ query }: { query: string }) {
  return (
    <section className={styles.empty} aria-labelledby="search-empty-title">
      <h2 id="search-empty-title" className={styles.emptyTitle}>
        {t.emptyTitle(query)}
      </h2>
      <ul className={styles.hints}>
        {t.emptyHints.map((hint) => (
          <li key={hint}>{hint}</li>
        ))}
      </ul>
      <PopularLinks />
    </section>
  );
}

/** The brands with the most cards (GET /api/brands) and the main categories, as links. */
function PopularLinks() {
  const brands = useQuery({
    queryKey: ["brands"],
    queryFn: getBrands,
    staleTime: 300_000,
  });
  const popular = [...(brands.data ?? [])]
    .sort((a, b) => b.productCount - a.productCount)
    .slice(0, 6);
  const categories = CATEGORY_KEYS.filter((key) => key !== "other").slice(0, 6);
  return (
    <div className={styles.popular}>
      {popular.length > 0 && (
        <>
          <h3 className={styles.popularTitle}>{t.popularBrands}</h3>
          <ul className={styles.links}>
            {popular.map((brand) => (
              <li key={brand.key}>
                <Link
                  className={styles.link}
                  to={`/?brand=${encodeURIComponent(brand.key)}`}
                >
                  {brand.name}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      <h3 className={styles.popularTitle}>{t.popularCategories}</h3>
      <ul className={styles.links}>
        {categories.map((key) => (
          <li key={key}>
            <Link
              className={styles.link}
              to={`/?${withCategoryToggled(new URLSearchParams(), key).toString()}`}
            >
              {categoryLabels[key]}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
