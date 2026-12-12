import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { getBrands, getSearchPage } from "../../api/client";
import type {
  BrandSummary,
  FeedCard,
  LogoBackground,
  SearchFacets,
} from "../../api/types";
import hedgehogAvatar from "../../assets/avatar/hedgehog-avatar.png";
import {
  categoryLabels,
  colorLabels,
  discountTexts,
  searchTexts as t,
  sortTexts,
} from "../../shared/messages";
import { SEARCH_SORTS } from "../../shared/productSort";
import { isColorKey } from "../../shared/colors";
import { useFavoritesLimit } from "../../shared/favoritesLimit";
import { favoriteList, useProductList } from "../../shared/productLists";
import { ProductModal } from "../../shared/SavedProducts/ProductModal";
import { headerFilters, useHeaderFilters } from "../../shared/headerFilters";
import { FiltersBar } from "../../shared/FiltersBar/FiltersBar";
import { SortSelect } from "../../shared/SortSelect/SortSelect";
import { useMediaQuery } from "../../shared/useMediaQuery";
import { compareSizes } from "../../shared/sizes";
import { CATEGORY_KEYS } from "../../shared/categories";
import {
  isLogoColor,
  logoBackgroundsByKey,
  logosByKey,
} from "../catalog/brandGrid";
import { BRANDS_ANCHOR } from "../catalog/BrandTiles";
import {
  brandKey,
  filterChips,
  newShuffleSeed,
  priceRangeOf,
  activeSections,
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
  backSteps,
  closeAction,
  productOfUrl,
  withProduct,
  type ProductModalState,
} from "../catalog/productParam";
import { useCatalogFilters } from "../catalog/useCatalogFilters";
import catalogStyles from "../catalog/CatalogPage.module.css";
import { addRecent } from "./recentSearches";
import {
  apiQuery,
  canSearch,
  chosenSearchSortOf,
  isSaleOnly,
  isSearchable,
  salesParams,
  withSale,
  withSearchSort,
} from "./searchParams";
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
export function SearchPage({
  sales = false,
}: {
  /**
   * /sales («Акції»): the results of /search?sale=1&sort=discount — every card on sale, the
   * biggest discount first while no other order is chosen; no query needed.
   */
  sales?: boolean;
}) {
  const [params, setParams] = useSearchParams();
  // What is asked for: the URL, and on /sales also ?sale=1 (and «Найбільша знижка»). Every
  // change still goes to the page's own URL (`params`).
  const asked = useMemo(
    () => (sales ? salesParams(params) : params),
    [sales, params],
  );
  const q = params.get("q") ?? "";
  const queryTyped = isSearchable(q);
  const searchable = canSearch(asked);
  // «Акції» as the heading: /sales, or /search?sale=1 without a query.
  const saleHeading = sales || !queryTyped;
  // No ?sort= chosen: a random order, like the catalogue — a new seed on every page load and for
  // every new query (never in the URL); ?page=, filters and the card keep it.
  const sort = chosenSearchSortOf(asked);
  const [shuffle, setShuffle] = useState(() => ({
    q,
    seed: newShuffleSeed(),
  }));
  if (shuffle.q !== q) setShuffle({ q, seed: newShuffleSeed() });
  const seed = shuffle.q === q ? shuffle.seed : null;

  // ?page= of the URL; the server's totalPages decides the last one.
  const page = pageInUrl(params);
  // The API query of the page without ?product= (opening a card doesn't search again).
  const apiKey = useMemo(() => {
    const withoutProduct = new URLSearchParams(asked);
    withoutProduct.delete("product");
    return apiQuery(withoutProduct, page, PAGE_SIZE, seed ?? 0).toString();
  }, [asked, page, seed]);

  const results = useQuery({
    queryKey: ["search", apiKey],
    queryFn: () => getSearchPage(new URLSearchParams(apiKey)),
    // Not with a seed of the previous query (the render that replaces it).
    enabled: searchable && seed !== null,
    staleTime: 60_000,
    // The grid keeps the old page until the next one is in (no jump to the skeleton) — only for
    // another page, filter or sort of the SAME query: a new query never shows the old results
    // (or the old «нічого не знайдено») under its own heading.
    placeholderData: (previous, previousQuery) =>
      previousQuery !== undefined &&
      sameSearchText(previousQuery.queryKey[1], apiKey)
        ? keepPreviousData(previous)
        : undefined,
  });
  const data = results.data;
  const items = data?.items ?? NO_CARDS;
  const total = data?.totalItems ?? 0;
  const totalPages = data?.totalPages ?? 0;
  const options = facetOptions(data?.facets);

  // Every query that ran is a recent one (also when the page was opened by a link).
  useEffect(() => {
    if (queryTyped) addRecent(q);
  }, [q, queryTyped]);

  useEffect(() => {
    if (!searchable) return;
    const previous = document.title;
    document.title = saleHeading
      ? discountTexts.salesPageTitle
      : t.pageTitle(q);
    return () => {
      document.title = previous;
    };
  }, [q, searchable, saleHeading]);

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
  // «Фільтри · N» of the row of chips over the results (shared/FiltersBar) opens this page's panel.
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
    if (action.kind === "back") void navigate(backSteps(action));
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
  const changeSort = (next: (typeof SEARCH_SORTS)[number] | null) =>
    setParams(withoutPage(withSearchSort(params, next)));

  return (
    // The catalogue's own container, heading, toolbar and grid (CatalogPage.module.css): the
    // results line up with «Усі товари» at every width.
    <div className={catalogStyles.page}>
      {status === "pending" ? (
        // Loading: no heading text yet (it depends on the result), only its height, so the
        // heading appears once — «Результати за запитом…» or «Пошук: «…»» — and never switches.
        <div
          className={`${catalogStyles.title} ${styles.heading} ${styles.headingPending}`}
          aria-hidden="true"
        >
          {"\u00a0"}
        </div>
      ) : empty && !saleHeading ? (
        // Nothing found: «ПОШУК: «запит»» and «Нічого не знайдено» under it; no sort.
        <div className={styles.emptyHeader}>
          <h1
            ref={headingRef}
            tabIndex={-1}
            className={`${catalogStyles.title} ${styles.heading}`}
          >
            <span>{t.emptyHeadingLabel}</span>{" "}
            <span className={styles.emptyQuery}>{t.emptyHeadingQuery(q)}</span>
          </h1>
          <span className={styles.emptyNote} role="status">
            {t.emptyHeadingNote}
          </span>
        </div>
      ) : (
        <>
          <h1
            ref={headingRef}
            tabIndex={-1}
            className={`${catalogStyles.title} ${styles.heading}`}
          >
            {saleHeading ? discountTexts.salesTitle : t.resultsFor(q)}
            {status === "success" && (
              <span className={catalogStyles.count} role="status">
                {t.found(total)}
              </span>
            )}
          </h1>
        </>
      )}

      {/* The row of filter chips (shared/FiltersBar) and, once there are results, the sort
          beside it. Also while loading and when nothing is found: a filter may be the cause. */}
      <div className={`${catalogStyles.toolbar} ${styles.filtersRow}`}>
        <FiltersBar
          panelId={PANEL_ID}
          count={allActive}
          active={activeSections(filters)}
          className={styles.filtersBar}
        />
        {status === "success" && (!empty || saleHeading) && (
          <SortSelect
            layout="inline"
            value={sort}
            noneLabel={sortTexts.label}
            sorts={SEARCH_SORTS}
            onChange={changeSort}
          />
        )}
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
              onChange: changeSort,
              noneLabel: sortTexts.label,
              sorts: SEARCH_SORTS,
            }}
            // «Зі знижкою» (?sale=1), as a switch; /sales is always on sale.
            nearby={
              sales
                ? null
                : {
                    label: discountTexts.saleFilter,
                    on: isSaleOnly(params),
                    onToggle: () =>
                      setParams(
                        withoutPage(withSale(params, !isSaleOnly(params))),
                      ),
                  }
            }
            announcement={
              <div className={catalogStyles.visuallyHidden} aria-live="polite">
                {announce && status === "success" && (
                  <p key={filterKey}>{t.found(total)}</p>
                )}
              </div>
            }
          />
        )}

        {empty && chips.length === 0 && saleHeading ? (
          <p className={styles.lead}>{discountTexts.salesEmpty}</p>
        ) : empty && chips.length === 0 ? (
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
              emptyText={
                saleHeading ? discountTexts.salesEmpty : t.emptyTitle(q)
              }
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

/** Whether two API queries of the page (the query keys) search for the same text `q`. */
export function sameSearchText(previousKey: unknown, apiKey: string): boolean {
  if (typeof previousKey !== "string") return false;
  return (
    new URLSearchParams(previousKey).get("q") ===
    new URLSearchParams(apiKey).get("q")
  );
}

/**
 * Nothing found: a white card with the hedgehog, «Їжачок нічого не знайшов», the query and three
 * numbered hints; then the popular brands (logo tiles) and categories (text links).
 */
export function EmptyResults({ query }: { query: string }) {
  return (
    <section className={styles.empty} aria-labelledby="search-empty-title">
      <div className={styles.emptyCard}>
        <span className={styles.hedgehog} aria-hidden="true">
          <img
            className={styles.hedgehogImage}
            src={hedgehogAvatar}
            alt=""
            draggable={false}
          />
        </span>
        <div className={styles.emptyBody}>
          <h2 className={styles.emptyCardTitle}>{t.emptyCardTitle}</h2>
          {/* Always one line: a long query ends in «…»; the full text on hover. */}
          <p
            id="search-empty-title"
            className={styles.emptyTitle}
            title={t.emptyCardText(query)}
          >
            {t.emptyCardText(query)}
          </p>
        </div>
      </div>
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
  const logos = logosByKey(brands.data);
  const backgrounds = logoBackgroundsByKey(brands.data);
  const categories = CATEGORY_KEYS.filter((key) => key !== "other").slice(0, 6);
  return (
    <div className={styles.popular}>
      {popular.length > 0 && (
        <div className={styles.popularBlock}>
          <div className={styles.popularHead}>
            <h3 className={styles.popularTitle}>{t.popularBrands}</h3>
            <Link
              className={styles.allBrands}
              to={`/#${BRANDS_ANCHOR}`}
              aria-label={t.allBrandsLabel}
            >
              {t.allBrands}
            </Link>
          </div>
          <ul className={styles.brandTiles}>
            {popular.map((brand) => {
              const key = brandKey(brand.key || brand.name);
              return (
                <li key={brand.key}>
                  <PopularBrandTile
                    brand={brand}
                    logoUrl={logos.get(key) ?? null}
                    background={backgrounds.get(key) ?? "light"}
                  />
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <div className={styles.popularBlock}>
        <h3 className={styles.popularTitle}>{t.popularCategories}</h3>
        <ul className={styles.categoryLinks}>
          {categories.map((key) => (
            <li key={key}>
              <Link
                className={styles.categoryLink}
                to={`/?${withCategoryToggled(new URLSearchParams(), key).toString()}`}
              >
                {categoryLabels[key]}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/**
 * A small brand tile: the brand's logo on the same background as its tile on the home page
 * (white, dark, or its own colour); the name when it has no logo or the logo fails to load.
 */
function PopularBrandTile({
  brand,
  logoUrl,
  background,
}: {
  brand: BrandSummary;
  logoUrl: string | null;
  background: LogoBackground;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showLogo = logoUrl !== null && logoUrl !== failedUrl;
  const colored = showLogo && isLogoColor(background);
  return (
    <Link
      className={styles.brandTile}
      data-background={showLogo ? (colored ? "color" : background) : undefined}
      style={
        colored ? ({ "--logo-box-bg": background } as CSSProperties) : undefined
      }
      to={`/?brand=${encodeURIComponent(brand.key)}`}
      aria-label={brand.name}
    >
      {showLogo ? (
        <img
          className={styles.brandLogo}
          src={logoUrl}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailedUrl(logoUrl)}
        />
      ) : (
        <span className={styles.brandName}>{brand.name}</span>
      )}
    </Link>
  );
}
