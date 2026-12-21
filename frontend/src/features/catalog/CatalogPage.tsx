import {
  isPersonalOn,
  useStylePreferences,
} from "../../shared/style/stylePreferences";
import { personalOrder } from "../../shared/style/styleRanking";
import {
  selectionIn,
  selectionToString,
  useCitySelection,
} from "../../shared/cities";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import type { FeedCard, ProductCategory } from "../../api/types";
import {
  catalogTexts as t,
  categoryLabels,
  sortTexts,
} from "../../shared/messages";
import { CloseIcon } from "../../shared/icons";
import { useFavoritesLimit } from "../../shared/favoritesLimit";
import { favoriteList, useProductList } from "../../shared/productLists";
import { oneCardPerModel } from "../../shared/modelColors";
import { ProductModal } from "../../shared/SavedProducts/ProductModal";
import { isFeedLoading, useFeed } from "../../shared/feedQuery";
import {
  brandKey,
  brandOptions,
  collectionOptions,
  sizeOptions,
  colorOptions,
  withoutColorFilter,
  withoutSeasonFilter,
  sortByStoreIn,
  storeBadge,
  withSelectedSizes,
  filterCatalog,
  newShuffleSeed,
  appendBySeed,
  filterChips,
  isSingleBrandView,
  parseFilters,
  priceRangeOf,
  type FilterChip,
  type PriceRange,
} from "./catalog";
import { RestoreFiltersToast } from "./RestoreFiltersToast";
import {
  useBrokenPhotoIds,
  withoutBrokenPhotos,
} from "../../shared/brokenPhotos";
import { restoreLabel } from "./filterState";
import { useCatalogFilters } from "./useCatalogFilters";
import { BrandTiles } from "./BrandTiles";
import { showBrandTiles } from "./brandGrid";
import { CollectionPills } from "./CollectionPills";
import { CatalogTile, CatalogTileSkeleton } from "./CatalogTile";
import {
  backSteps,
  closeAction,
  productOfUrl,
  withProduct,
  type ProductModalState,
} from "./productParam";
import { FilterPanel } from "./FilterPanel";
import { SEASONS, seasonCounts } from "../../shared/seasons";
import { seasonOf } from "../feed/season";
import { HeroBanner } from "./HeroBanner";
import { revealDelay, useReveal } from "../../shared/reveal";
import {
  FILTERS_BUTTON_ID,
  focusFiltersButton,
  headerFilters,
  useHeaderFilters,
} from "../../shared/headerFilters";
import { FiltersBar } from "../../shared/FiltersBar/FiltersBar";
import { useMediaQuery } from "../../shared/useMediaQuery";
import {
  prefersReducedMotion,
  RESULTS_SCROLL_STATE,
  scrollToResultsWhenReady,
  wantsOpenFilters,
  wantsResultsScroll,
} from "../../shared/resultsScroll";
import styles from "./CatalogPage.module.css";
import {
  clampPage,
  pageInUrl,
  pageSlice,
  totalPagesOf,
  withoutPage,
} from "../../shared/pagination";
import { Pagination } from "../../shared/Pagination/Pagination";
import {
  chosenSortOf,
  sortProducts,
  withChosenSort,
  type ProductSort,
} from "../../shared/productSort";
import { useBlockingQuery } from "../../shared/HedgehogScreen/blockingLoad";
import { AwardRow } from "../../shared/RewardBadge/AwardChip";
import { useBrandAwards } from "../../shared/rewards";

const PANEL_ID = "catalog-filters";
/** Below --bp-desktop (1024px) the filter panel is a drawer over the page. */
const DRAWER_QUERY = "(max-width: 1023px)";
const NO_ITEMS: readonly FeedCard[] = [];

/**
 * home (/): the banner, «Бренди» and «Усі товари» — every product, never filtered by a
 * category or a section (?category= and ?gender= are dropped). categories (/categories): only
 * the results of a choice in the header's «Категорії» panel (shared/CatalogMenu) — the one
 * place where «ЖІНОЧЕ» / «ЧОЛОВІЧЕ» and a category are chosen — under «ФУТБОЛКИ Й ТОПИ ×
 * N товарів»; the page itself has no tabs and no category buttons.
 */
export type CatalogView = "home" | "categories";

/**
 * The catalogue of all published products (GET /api/feed — brand-made and imported cards):
 * the home page (/) and «Категорії» (/categories), see CatalogView. Works anonymously, no
 * forms (BR-03). The filters live in the URL (?minPrice=A&maxPrice=B&brand=<key>…, on
 * /categories also ?gender= and ?category=) and are applied on the client: categories, brands
 * and sizes OR among themselves, AND with each other and with the price range.
 */
export function CatalogPage({ view = "home" }: { view?: CatalogView }) {
  const isCategories = view === "categories";
  // Same query as the swipe feed: one cache, read page by page (shared/feedQuery.ts).
  const feed = useFeed();
  // The page's main data: the full-screen hedgehog on a long first load or a failure.
  useBlockingQuery(feed);
  const allItems = feed.data?.items ?? NO_ITEMS;
  // More pages on their way: «N товарів» says the server's total, a line says how far it is.
  const loadingMore = isFeedLoading(feed.data);
  // A new random order on every page load (F5, coming back to /): the seed lives only in this
  // page's state, never in storage. Fixed while the buyer is here: cards of a later page go
  // after the ones already arranged, with the same seed, so the tiles on screen never move and
  // none is shown twice (state adjusted during render). One brand's cards take turns with the
  // others (appendBySeed → spreadBrands). Used while no order is chosen in «Сортування».
  const [shuffleSeed] = useState(newShuffleSeed);
  const [arranged, setArranged] = useState<{
    source: readonly FeedCard[];
    items: readonly FeedCard[];
  }>(() => ({
    source: allItems,
    items: appendBySeed([], allItems, shuffleSeed),
  }));
  if (arranged.source !== allItems) {
    setArranged({
      source: allItems,
      items: appendBySeed(arranged.items, allItems, shuffleSeed),
    });
  }
  const shuffled = arranged.items;

  // The buyer's place (header): shops nearby first, the badge, the «Лише бренди…» switch.
  const city = useCitySelection();
  const cityKey = selectionToString(city);
  // Cards whose photo did not load are left out everywhere here: the grid (never «Фото
  // недоступне»), the brand tiles' and the brand page's counts.
  const brokenPhotos = useBrokenPhotoIds();
  const options = useMemo(
    () => brandOptions(withoutBrokenPhotos(allItems, brokenPhotos)),
    [allItems, brokenPhotos],
  );
  const sizes = useMemo(() => sizeOptions(allItems), [allItems]);
  // Unknown brands in the URL are ignored once the catalogue is known.
  const knownBrands = useMemo(
    () => (feed.isSuccess ? new Set(options.map((o) => o.key)) : null),
    [feed.isSuccess, options],
  );
  // Unknown sizes in the URL are ignored once the catalogue is known.
  const knownSizes = useMemo(
    () => (feed.isSuccess ? new Set(sizes.map((o) => o.key)) : null),
    [feed.isSuccess, sizes],
  );
  const scrollToList = useRef(false);
  // «Знайдено N товарів» is announced only after the buyer changes a filter.
  const [announce, setAnnounce] = useState(false);
  /** Every filter change: list from its start (when asked), announced. */
  const onFiltersChange = useCallback((scroll: boolean) => {
    scrollToList.current = scroll;
    setAnnounce(true);
  }, []);
  // The filters of / and /feed: the same hook, the same URL parameters (useCatalogFilters).
  const [searchParamsForView, setSearchParamsForSort] = useSearchParams();
  // «Сортування» (?sort=, the same values as the search); none chosen = the random order above.
  const sort = chosenSortOf(searchParamsForView);
  const changeSort = useCallback(
    (next: ProductSort | null) => {
      setSearchParamsForSort((current) =>
        withoutPage(withChosenSort(current, next)),
      );
      onFiltersChange(false);
    },
    [setSearchParamsForSort, onFiltersChange],
  );
  // A chosen order is over the whole catalogue: until every page is in, the grid waits (the
  // cheapest of the first 120 cards are not the cheapest of all). The random order does not.
  const sortWaits = sort !== null && loadingMore;
  // «Сторінка бренду»: exactly one brand, no other filter. It is decided before unknown
  // brands are dropped, so a brand that has no products shows its own empty page.
  // Only the home page has brand pages (/?brand=<key>).
  const brandView = isCategories ? null : brandViewKey(searchParamsForView);
  const {
    filters,
    filterKey,
    activeCount,
    toRestore,
    toggleBrand,
    toggleCategory,
    toggleNearby,
    toggleSize,
    toggleColor,
    toggleSeason,
    selectCollection,
    applyPrice: applyPriceRange,
    resetPrice,
    removeChip,
    resetAll,
    restore,
  } = useCatalogFilters({
    knownBrands,
    knownSizes,
    nearbyAvailable: city.kind !== "all",
    remember: brandView === null,
    // ?gender= and ?category= (and their remembered values) filter only «Категорії».
    categories: isCategories,
    onChange: onFiltersChange,
    // ?collection= of a collection that is not offered falls back to «Усі» once all is loaded.
    collectionItems: feed.isSuccess && !loadingMore ? allItems : null,
  });
  const stylePrefs = useStylePreferences();
  const items = useMemo(() => {
    // «Усі товари» and a category: the random order of this page load. «Сторінка бренду» (also
    // with a collection): the fixed server order, so its first cards are the brand's first
    // (collections.test.tsx). A chosen order wins over both.
    const filtered = filterCatalog(
      withoutBrokenPhotos(
        brandView === null ? shuffled : allItems,
        brokenPhotos,
      ),
      filters,
      city,
    );
    // «Персональна стрічка» (shared/style): «Усі товари» without a chosen order put the buyer's
    // style first — a soft boost with a diverse share, never a filter. Shops nearby still lead.
    const personal =
      sort === null &&
      brandView === null &&
      !isCategories &&
      isPersonalOn(stylePrefs)
        ? personalOrder(filtered, stylePrefs, { brandKeyOf: brandKey })
        : filtered;
    const nearbyFirst = sortByStoreIn(personal, city);
    const sorted =
      sort === null ? nearbyFirst : sortProducts(nearbyFirst, sort);
    // «Усі товари» and a category: one card per model, after the filters (so «Колір: жовтий»
    // shows the yellow one); the other colours are on the open card. A brand page keeps every
    // card (its collections, ADR-0020).
    return brandView === null ? oneCardPerModel(sorted) : sorted;
    // filterKey / cityKey stand for objects that are new on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    shuffled,
    allItems,
    brandView,
    filterKey,
    cityKey,
    sort,
    brokenPhotos,
    isCategories,
    stylePrefs,
  ]);
  // «Колір»: only colours with cards under the OTHER filters, each with its count.
  const colors = useMemo(
    () =>
      colorOptions(
        filterCatalog(
          withoutBrokenPhotos(allItems, brokenPhotos),
          withoutColorFilter(filters),
          city,
        ),
        filters.colors ?? [],
      ),
    // filterKey / cityKey stand for objects that are new on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allItems, filterKey, cityKey, brokenPhotos],
  );
  // «Сезон»: each season's cards under the OTHER filters (all-season cards count in every one).
  const seasons = useMemo(() => {
    const counts = seasonCounts(
      filterCatalog(
        withoutBrokenPhotos(allItems, brokenPhotos),
        withoutSeasonFilter(filters),
        city,
      ),
    );
    return SEASONS.map((key) => ({ key, count: counts[key] }));
    // filterKey / cityKey stand for objects that are new on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allItems, filterKey, cityKey, brokenPhotos]);
  const place = selectionIn(city);
  const chosenCategory =
    brandView === null && filters.categories.length === 1
      ? (filters.categories[0] ?? null)
      : null;
  // ADR-0020: the collections of the one chosen brand (a marketplace); [] for other brands.
  const chosenBrand =
    filters.brands.length === 1 ? filters.brands[0] : undefined;
  const collections = useMemo(
    () =>
      chosenBrand === undefined ? [] : collectionOptions(allItems, chosenBrand),
    [allItems, chosenBrand],
  );
  /** Cards of the brand page's brand, every collection: «Усі · N» and the header count. */
  const brandTotal = useMemo(
    () =>
      brandView === null
        ? 0
        : withoutBrokenPhotos(allItems, brokenPhotos).filter(
            (item) => brandKey(item.brandName) === brandView,
          ).length,
    [allItems, brandView, brokenPhotos],
  );
  const brandLabel =
    brandView === null
      ? undefined
      : options.find((option) => option.key === brandView)?.label;

  // Numbered pages (?page=, 36 cards each) within the filtered list; a filter or sort change
  // drops ?page= (useCatalogFilters, changeSort), so it starts on page 1. A ?page= past the last
  // page shows the last one.
  const totalPages = totalPagesOf(items.length);
  const page = clampPage(pageInUrl(searchParamsForView), totalPages);
  const pageCards = useMemo(() => pageSlice(items, page), [items, page]);

  const favorites = useProductList(favoriteList);
  const { limit } = useFavoritesLimit();

  // The full card lives in the URL (?product=<id>): a link opens it, «Назад» closes it, the
  // filters stay. A product the catalogue does not have is ignored.
  const [productParams, setProductParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const openCard = productOfUrl(productParams, allItems);
  const openProduct = (card: FeedCard) => {
    const state: ProductModalState = { productModal: true };
    setProductParams(withProduct(productParams, card.id), { state });
  };
  const closeProduct = () => {
    const action = closeAction(location.state, productParams);
    if (action.kind === "back") void navigate(backSteps(action));
    else setProductParams(action.params, { replace: true });
  };
  const favoriteIds = useMemo(
    () => new Set(favorites.map((item) => item.id)),
    [favorites],
  );

  // «Фільтри · N» of the row of chips over the grid (shared/FiltersBar) opens this page's panel.
  // A click outside closes it, except inside the product card opened over the page.
  const { open: filtersOpen, close: closeFilters } = useHeaderFilters(
    PANEL_ID,
    activeCount,
    { closeOnOutside: openCard === null },
  );
  // «Фільтри» of the side menu from a page without filters (OPEN_FILTERS_STATE): the panel
  // opens on arrival, after useHeaderFilters has registered it (closed); once per entry.
  useEffect(() => {
    if (wantsOpenFilters(location.state)) headerFilters.open();
  }, [location.key, location.state]);
  const isDrawer = useMediaQuery(DRAWER_QUERY);
  const toolbarRef = useRef<HTMLDivElement>(null);
  // The toolbar both rises into place (reveal) and is the scroll target after a filter change.
  const revealToolbar = useReveal<HTMLDivElement>(revealDelay.toolbar);
  const toolbarRefCallback = useCallback(
    (element: HTMLDivElement | null) => {
      toolbarRef.current = element;
      return revealToolbar(element);
    },
    [revealToolbar],
  );
  const catalogRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);

  /** «Показати …» of the price group: the drawer closes, the laptop column stays. */
  const applyPrice = useCallback(
    (range: PriceRange) => {
      if (!applyPriceRange(range, isDrawer)) headerFilters.close();
      focusFiltersButton({ preventScroll: true });
    },
    [applyPriceRange, isDrawer],
  );

  // After a filter change from the panel the list starts at the top of the screen.
  useEffect(() => {
    if (!scrollToList.current) return;
    scrollToList.current = false;
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    // With the laptop column open, its row goes to the top: the sticky panel then fits the
    // window, «Показати N товарів» included. Otherwise the toolbar with the count does.
    // A brand page has no «Усі товари» heading (only «Фільтри» there): the list itself then.
    const target =
      (filtersOpen && !isDrawer) || titleRef.current === null
        ? catalogRef
        : toolbarRef;
    target.current?.scrollIntoView({
      block: "start",
      behavior: reduce ? "auto" : "smooth",
    });
    // Only a filter change scrolls; the panel state is read, not watched.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey]);

  // A choice in the header menu («Новинки», «Всі товари», a category; shared/CatalogMenu),
  // here or from another page: the results heading goes to the top of the window and takes the
  // focus, once per history entry (the effect's dependencies change only with the entry). Not
  // before the first page of the feed is in. No guard ref: its cleanup must stop the scroll's
  // watch only when the entry is left, and a guard would keep the dev double run (StrictMode)
  // from starting it again.
  const feedReady = !feed.isPending;
  useEffect(() => {
    if (!wantsResultsScroll(location.state) || !feedReady) return;
    const target = titleRef.current ?? catalogRef.current;
    // Once the page is tall enough for it (a page left scrolled, like the cart, would cut the
    // scroll short), by layout position (the toolbar's entrance animation moves it 40px).
    // From the side menu's «Фільтри» the focus goes to «Фільтри · N», as after a press on it.
    const filtersButton = wantsOpenFilters(location.state)
      ? document.getElementById(FILTERS_BUTTON_ID)
      : null;
    if (target !== null)
      return scrollToResultsWhenReady(
        target,
        prefersReducedMotion(),
        filtersButton ?? target,
      );
  }, [location.key, location.state, feedReady]);

  // «MINT — FULLA» on a brand page; the previous title comes back when it is left.
  useEffect(() => {
    if (brandLabel === undefined) return;
    const previous = document.title;
    document.title = t.brandPageTitle(brandLabel);
    return () => {
      document.title = previous;
    };
  }, [brandLabel]);

  // A new <p> per filter state, so the same count is announced again after another change.
  // While the drawer (a modal dialog) is open, the region lives inside it.
  const announcement = (
    <div className={styles.visuallyHidden} aria-live="polite">
      {announce && feed.isSuccess && (
        <p key={filterKey}>{t.found(items.length)}</p>
      )}
    </div>
  );
  const announceInPanel = filtersOpen && isDrawer;
  // The active filters, shown in the panel («Застосовані фільтри»), never on the screen. The
  // brand page's heading already names its brand: no chip for it, only for its chosen
  // collection (ADR-0020), which ✕ clears.
  const chips = !feed.isSuccess
    ? []
    : brandView === null
      ? filterChips(filters, options, city, collections)
      : filterChips(filters, options, city, collections).filter(
          (chip) => chip.id === "collection",
        );
  // On a brand page «Скинути все» clears only the collection: the page stays.
  const resetAllHere =
    brandView === null ? resetAll : () => selectCollection(null);

  return (
    <div className={styles.page}>
      {isCategories ? null : brandView === null ? (
        <HeroBanner />
      ) : (
        <>
          <BrandHeader
            label={brandLabel}
            count={feed.isSuccess ? brandTotal : null}
          />
          {feed.isSuccess && (
            <CollectionPills
              // Open/closed is not kept: another brand page starts collapsed.
              key={chosenBrand}
              collections={collections}
              total={brandTotal}
              selected={filters.collection}
              onSelect={selectCollection}
            />
          )}
        </>
      )}

      {/* Everything after the top block. Under the hero banner it slides over the sticky
          banner while the page scrolls (.overHero); on a brand page it is a plain column. */}
      <div
        className={
          brandView === null && !isCategories
            ? `${styles.pageBody} ${styles.overHero}`
            : styles.pageBody
        }
      >
        {!isCategories &&
          showBrandTiles({
            status: feed.status,
            activeFilters: activeCount,
            singleBrandView: brandView !== null,
            brandCount: options.length,
          }) && <BrandTiles options={feed.isPending ? null : options} />}

        <div
          ref={toolbarRefCallback}
          className={`${styles.toolbar} ${styles.headRow}`}
        >
          {brandView === null && (
            // tabIndex -1: the focus comes here after a choice in the header menu (see above).
            <h2 ref={titleRef} className={styles.title} tabIndex={-1}>
              {/* One category chosen (the header's «Категорії» menu, ?category=): its name instead
                of «Усі товари», with «×» that clears it. */}
              {catalogTitle(chosenCategory)}
              {chosenCategory !== null && (
                <button
                  type="button"
                  className={styles.titleReset}
                  aria-label={t.categoryReset(categoryLabels[chosenCategory])}
                  title={t.categoryReset(categoryLabels[chosenCategory])}
                  // «Категорії» shows only a choice: «×» goes back to every product (/).
                  onClick={() =>
                    isCategories
                      ? void navigate("/", { state: RESULTS_SCROLL_STATE })
                      : toggleCategory(chosenCategory)
                  }
                >
                  <CloseIcon />
                </button>
              )}
              {feed.isSuccess && (
                <span className={styles.count}>
                  {t.count(
                    // Before every page is in, only the unfiltered total is known for sure
                    // (a section filters too, though it is not counted as a filter).
                    loadingMore &&
                      activeCount === 0 &&
                      filters.gender === undefined
                      ? (feed.data?.total ?? items.length)
                      : items.length,
                  )}
                </span>
              )}
            </h2>
          )}
          {/* «Фільтри ②» in the same row, at the right of the heading (alone on a brand page). */}
          <FiltersBar
            panelId={PANEL_ID}
            count={activeCount}
            className={styles.filtersBar}
          />
        </div>
        {loadingMore && (
          <p className={styles.loadingMore} role="status">
            {t.loadingMore(
              allItems.length,
              feed.data?.total ?? allItems.length,
            )}
          </p>
        )}
        {!announceInPanel && announcement}
        <RestoreFiltersToast
          filters={toRestore}
          label={toRestore === null ? "" : restoreLabel(toRestore, options)}
          ready={feed.isSuccess}
          onRestore={restore}
        />

        <div
          ref={catalogRef}
          className={styles.catalog}
          data-filters-open={filtersOpen}
        >
          {filtersOpen && (
            <FilterPanel
              id={PANEL_ID}
              isDrawer={isDrawer}
              onClose={closeFilters}
              appliedPrice={priceRangeOf(filters)}
              onApplyPrice={applyPrice}
              onResetPrice={resetPrice}
              brandOptions={feed.isPending ? null : options}
              selectedBrands={filters.brands}
              onToggleBrand={toggleBrand}
              nearby={
                place === null
                  ? null
                  : {
                      label: t.nearbySwitchPlace(place),
                      on: filters.nearby === true,
                      onToggle: toggleNearby,
                    }
              }
              sizeOptions={
                feed.isPending ? null : withSelectedSizes(sizes, filters.sizes)
              }
              selectedSizes={filters.sizes}
              onToggleSize={toggleSize}
              color={{
                options: feed.isPending ? null : colors,
                selected: filters.colors ?? [],
                onToggle: toggleColor,
              }}
              season={{
                options: feed.isPending ? null : seasons,
                selected: filters.seasons ?? [],
                current: seasonOf(new Date()),
                onToggle: toggleSeason,
              }}
              onResetAll={resetAllHere}
              resultCount={items.length}
              resultsPending={feed.isPending}
              applied={{ chips, onRemove: removeChip }}
              announcement={announceInPanel ? announcement : null}
              sort={{
                value: sort,
                onChange: changeSort,
                noneLabel: sortTexts.none,
              }}
            />
          )}

          <CatalogResults
            favoritesLimit={limit}
            badgeFor={(card) => storeBadge(card, city)}
            // With a chosen order, the tiles wait for the whole catalogue (see sortWaits): the
            // loading tiles and «Завантажуємо каталог…» until every page is in.
            status={sortWaits ? "pending" : feed.status}
            items={sortWaits ? NO_ITEMS : pageCards}
            pagination={
              sortWaits ? null : (
                <Pagination
                  page={page}
                  totalPages={totalPages}
                  totalItems={items.length}
                />
              )
            }
            chips={chips}
            emptyText={brandView === null ? undefined : t.brandPageEmpty}
            favoriteIds={favoriteIds}
            onRetry={() => void feed.refetch()}
            onResetAll={resetAllHere}
            onOpenProduct={openProduct}
          />
        </div>
      </div>

      {/* The full card of ?product=<id>: the same open card as in the swipe feed. */}
      <ProductModal product={openCard} onClose={closeProduct} />
    </div>
  );
}

/**
 * The heading over the grid: the one chosen category or «Усі товари». ?sort=newest is only an
 * order; «Новинки» is its own page (?new=true, features/new-arrivals, ADR-0036).
 */
export function catalogTitle(category: ProductCategory | null): string {
  return category !== null ? categoryLabels[category] : t.title;
}

/** The brand key of a «Сторінка бренду» URL, or null for the ordinary catalogue. */
function brandViewKey(params: URLSearchParams): string | null {
  const raw = parseFilters(params);
  return isSingleBrandView(raw) ? (raw.brands[0] ?? null) : null;
}

/** ADR-0037: the brand's awards under its name, each with its hint; nothing without any. */
function BrandAwards({ label }: { label: string }) {
  const kinds = useBrandAwards(label);
  return <AwardRow kinds={kinds} className={styles.brandAwards} />;
}

interface BrandHeaderProps {
  /** Brand name as the catalogue spells it; undefined while loading or for an unknown brand. */
  label: string | undefined;
  /** Products of the brand; null while loading. */
  count: number | null;
}

/** Top of a brand page: «← Увесь каталог», the small «Бренд», the name as h1 and the count. */
export function BrandHeader({ label, count }: BrandHeaderProps) {
  return (
    <header className={styles.brandHeader}>
      <Link
        to="/"
        className={styles.backLink}
        onClick={() => window.scrollTo({ top: 0 })}
      >
        <span aria-hidden="true">←</span> {t.backToAll}
      </Link>
      {/* One row from the tablet width: the link left, the name in the exact middle, the count
          right of the name (its own column, so it never pushes the name off centre). */}
      {label !== undefined && <h1 className={styles.brandTitle}>{label}</h1>}
      {label !== undefined && count !== null && (
        <span className={styles.brandCount}>{t.count(count)}</span>
      )}
      {label !== undefined && <BrandAwards label={label} />}
    </header>
  );
}

interface CatalogResultsProps {
  status: "pending" | "error" | "success";
  /** Already filtered: the cards of the page shown. */
  items: readonly FeedCard[];
  /** «Наступна сторінка» and the page numbers under the grid (shared/Pagination). */
  pagination?: ReactNode;
  /**
   * The active filters (their chips are in the filter panel, not here): with some, an empty
   * result says «Немає одягу за цими фільтрами» with «Скинути все».
   */
  chips: readonly FilterChip[];
  favoriteIds: ReadonlySet<string>;
  onRetry: () => void;
  onResetAll: () => void;
  /** Empty result without chips (the brand page): this text instead of «Товарів поки немає». */
  emptyText?: string;
  /** A click on a tile (not on its heart or brand): the full card. */
  onOpenProduct?: (card: FeedCard) => void;
  /** «Вподобане» limit for the hearts on the tiles (guest 25, account 100). */
  favoritesLimit?: number;
  /** «Магазин у Львові» of a tile (the buyer's city); none by default. */
  badgeFor?: (card: FeedCard) => string | null;
}

/** Hook-free list part of the page: grid, empty states, the pages (the chips are in the panel). */
export function CatalogResults({
  status,
  items,
  pagination = null,
  chips,
  favoriteIds,
  onRetry,
  onResetAll,
  emptyText = t.empty,
  onOpenProduct,
  favoritesLimit,
  badgeFor,
}: CatalogResultsProps) {
  const shown = items;
  const filtered = chips.length > 0;

  return (
    <section className={styles.results} aria-label={t.listLabel}>
      {status === "pending" && (
        <>
          <p className={styles.visuallyHidden} role="status">
            {t.loading}
          </p>
          <div className={styles.grid}>
            {Array.from({ length: 8 }, (_, index) => (
              <CatalogTileSkeleton key={index} />
            ))}
          </div>
        </>
      )}

      {status === "error" && (
        <div className={styles.message}>
          <p role="alert" className={styles.messageText}>
            {t.error}
          </p>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={onRetry}
          >
            {t.retry}
          </button>
        </div>
      )}

      {status === "success" && items.length === 0 && !filtered && (
        <p className={`${styles.message} ${styles.messageText}`}>{emptyText}</p>
      )}

      {status === "success" && items.length === 0 && filtered && (
        <div className={styles.message}>
          <p className={styles.messageText}>{t.emptyFiltered}</p>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={onResetAll}
          >
            {t.resetAll}
          </button>
        </div>
      )}

      {shown.length > 0 && (
        <ul className={styles.grid}>
          {shown.map((card, index) => (
            <li key={card.id}>
              <CatalogTile
                card={card}
                isFavorite={favoriteIds.has(card.id)}
                index={index}
                onOpen={onOpenProduct}
                favoritesLimit={favoritesLimit}
                storeBadge={badgeFor?.(card) ?? null}
              />
            </li>
          ))}
        </ul>
      )}

      {status === "success" && pagination}
    </section>
  );
}
