import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { getBrands, getSearchPage } from "../../api/client";
import type { FeedCard, SearchFacets } from "../../api/types";
import {
  categoryLabels,
  colorLabels,
  searchTexts as t,
} from "../../shared/messages.uk";
import { isColorKey } from "../../shared/colors";
import { useFavoritesLimit } from "../../shared/favoritesLimit";
import { favoriteList, useProductList } from "../../shared/productLists";
import { ProductModal } from "../../shared/SavedProducts/ProductModal";
import { headerFilters, useHeaderFilters } from "../../shared/headerFilters";
import { SortSelect } from "../../shared/SortSelect/SortSelect";
import { useMediaQuery } from "../../shared/useMediaQuery";
import { compareSizes } from "../../shared/sizes";
import { CATEGORY_KEYS } from "../../shared/categories";
import {
  filterChips,
  priceRangeOf,
  withCategoryToggled,
  type BrandOption,
  type CategoryOption,
  type ColorOption,
  type PriceRange,
  type SizeOption,
} from "../catalog/catalog";
import { CatalogResults } from "../catalog/CatalogPage";
import { FilterPanel } from "../catalog/FilterPanel";
import {
  closeAction,
  productOfUrl,
  withProduct,
  type ProductModalState,
} from "../catalog/productParam";
import { useCatalogFilters } from "../catalog/useCatalogFilters";
import catalogStyles from "../catalog/CatalogPage.module.css";
import { addRecent } from "./recentSearches";
import { apiQuery, isSearchable, sortOf, withSort } from "./searchParams";
import styles from "./SearchPage.module.css";
import {
  clampPage,
  pageInUrl,
  PAGE_SIZE,
  withoutPage,
  withPage,
} from "../../shared/pagination";
import { Pagination, usePageScroll } from "../../shared/Pagination/Pagination";
const NO_CARDS: readonly FeedCard[] = [];
const PANEL_ID = "search-filters";
const DRAWER_QUERY = "(max-width: 1023px)";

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
  // The fixed colours the server counted (unknown keys of an older server are dropped).
  const colors: ColorOption[] = facets.colors
    .filter((c) => isColorKey(c.key))
    .map((c) => ({ key: c.key, label: colorLabels[c.key], count: c.count }));
  return { brands, categories, sizes, colors };
}

/**
 * The results page /search?q=… (ADR-0025): the catalogue's grid of the matching Published
 * cards, «Знайдено N товарів», the catalogue's filters (+ colour) and a sort, 36 cards a page
 * (?page=). Everything is in the URL, so the page can be copied and «Назад» works. The
 * heart, «Вподобане» and the full card (?product=) work as in the catalogue.
 */
export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const searchable = isSearchable(q);
  const sort = sortOf(params);

  // ?page= of the URL; the server's totalPages decides the last one.
  const page = pageInUrl(params);
  // The API query of the page without ?product= (opening a card doesn't search again).
  const apiKey = useMemo(() => {
    const withoutProduct = new URLSearchParams(params);
    withoutProduct.delete("product");
    return apiQuery(withoutProduct, page, PAGE_SIZE).toString();
  }, [params, page]);

  const results = useQuery({
    queryKey: ["search", apiKey],
    queryFn: () => getSearchPage(new URLSearchParams(apiKey)),
    enabled: searchable,
    staleTime: 60_000,
    // The grid keeps the old page until the next one is in (no jump to the skeleton).
    placeholderData: keepPreviousData,
  });
  const data = results.data;
  const items = data?.items ?? NO_CARDS;
  const total = data?.totalItems ?? 0;
  const totalPages = data?.totalPages ?? 0;
  const options = facetOptions(data?.facets);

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
    toggleSize,
    toggleColor,
    applyPrice: applyPriceRange,
    resetPrice,
    removeChip,
    resetAll,
  } = useCatalogFilters({
    knownBrands,
    remember: false,
    onChange: onFiltersChange,
  });

  const isDrawer = useMediaQuery(DRAWER_QUERY);
  const applyPrice = (range: PriceRange) => {
    if (!applyPriceRange(range, isDrawer)) headerFilters.close();
  };
  const allActive = activeCount;
  // «Фільтри» is in the header (shared/headerFilters.ts) and opens this page's panel.
  const { open: filtersOpen, close: closeFilters } = useHeaderFilters(
    PANEL_ID,
    allActive,
  );

  const chips = filterChips(filters, options.brands ?? [], { kind: "all" }, []);
  const onRemoveChip = removeChip;
  const onResetAll = resetAll;

  // The full card of ?product=<id>, as in the catalogue.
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

  // ?page= past the last page (the results shrank since the link was made): the last page.
  useEffect(() => {
    if (results.isPlaceholderData || totalPages < 1 || page <= totalPages)
      return;
    setParams((current) => withPage(current, totalPages), { replace: true });
  }, [page, totalPages, results.isPlaceholderData, setParams]);

  // A page link scrolls back to the heading once the new page is in.
  const headingRef = useRef<HTMLHeadingElement>(null);
  usePageScroll(headingRef, results.isSuccess && !results.isPlaceholderData);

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
      <h1
        ref={headingRef}
        tabIndex={-1}
        className={`${catalogStyles.title} ${styles.heading}`}
      >
        {t.resultsFor(q)}
        {status === "success" && (
          <span className={catalogStyles.count} role="status">
            {t.found(total)}
          </span>
        )}
      </h1>

      <div className={catalogStyles.toolbar}>
        <SortSelect
          layout="inline"
          value={sort}
          onChange={(next) => {
            if (next !== null) setParams(withoutPage(withSort(params, next)));
          }}
        />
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
            sizeOptions={options.sizes}
            selectedSizes={filters.sizes}
            onToggleSize={toggleSize}
            // The server counts the colours under the other filters (facets.colors).
            color={{
              options: options.colors,
              selected: filters.colors ?? [],
              onToggle: toggleColor,
            }}
            onResetAll={onResetAll}
            resultCount={total}
            applied={{ chips, onRemove: onRemoveChip }}
            // The same ?sort= as the «Сортування» list above: one choice, shown in both.
            sort={{
              value: sort,
              onChange: (next) => {
                if (next !== null)
                  setParams(withoutPage(withSort(params, next)));
              },
            }}
            announcement={
              <div className={catalogStyles.visuallyHidden} aria-live="polite">
                {announce && status === "success" && (
                  <p key={filterKey}>{t.found(total)}</p>
                )}
              </div>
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
              pagination={
                <Pagination
                  page={clampPage(page, totalPages)}
                  totalPages={totalPages}
                  totalItems={total}
                />
              }
              chips={chips}
              favoriteIds={favoriteIds}
              favoritesLimit={limit}
              emptyText={t.emptyTitle(q)}
              onRetry={() => void results.refetch()}
              onResetAll={onResetAll}
              onOpenProduct={openProduct}
            />
          </div>
        )}
      </div>

      <ProductModal product={openCard} onClose={closeProduct} />
    </div>
  );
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
