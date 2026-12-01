import {
  selectionIn,
  selectionToString,
  useCitySelection,
} from "../../shared/cities";
import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import type { FeedCard } from "../../api/types";
import { FiltersIcon } from "../../shared/icons";
import { catalogTexts as t, categoryLabels } from "../../shared/messages.uk";
import { CloseIcon } from "../../shared/icons";
import { useFavoritesLimit } from "../../shared/favoritesLimit";
import { favoriteList, useProductList } from "../../shared/productLists";
import { ProductModal } from "../../shared/SavedProducts/ProductModal";
import { isFeedLoading, useFeed } from "../../shared/feedQuery";
import {
  brandKey,
  brandOptions,
  CATALOG_PAGE_SIZE,
  collectionOptions,
  sizeOptions,
  sortByStoreIn,
  storeBadge,
  withSelectedSizes,
  filterCatalog,
  newShuffleSeed,
  appendBySeed,
  filterChips,
  filterPanelReducer,
  hasMore,
  isSingleBrandView,
  nextVisibleCount,
  parseFilters,
  priceRangeOf,
  type FilterChip,
  type PriceRange,
} from "./catalog";
import { FilterChips, RestoreFiltersButton } from "./FilterChips";
import { restoreLabel } from "./filterState";
import { useCatalogFilters } from "./useCatalogFilters";
import { BrandTiles } from "./BrandTiles";
import { showBrandTiles } from "./brandGrid";
import { CollectionPills } from "./CollectionPills";
import {
  CatalogTile,
  CatalogTileSkeleton,
  likeFromCatalog,
} from "./CatalogTile";
import {
  closeAction,
  productOfUrl,
  withProduct,
  type ProductModalState,
} from "./productParam";
import { FilterPanel } from "./FilterPanel";
import { HeroBanner } from "./HeroBanner";
import { revealDelay, useReveal } from "../../shared/reveal";
import { useMediaQuery } from "../../shared/useMediaQuery";
import styles from "./CatalogPage.module.css";
import {
  DEFAULT_SORT,
  sortOf,
  sortProducts,
  withSort,
  type ProductSort,
} from "../../shared/productSort";

const PANEL_ID = "catalog-filters";
/** Below --bp-desktop (1024px) the filter panel is a drawer over the page. */
const DRAWER_QUERY = "(max-width: 1023px)";
const NO_ITEMS: readonly FeedCard[] = [];

/**
 * Home page (/): banner to the swipe feed and the catalogue of all published products
 * (GET /api/feed — brand-made and imported cards). Works anonymously, no forms (BR-03).
 * The filters live in the URL (?category=…&minPrice=A&maxPrice=B&brand=<key>…) and are
 * applied on the client: categories, brands and sizes OR among themselves, AND with each other
 * and with the price range.
 */
export function CatalogPage() {
  // Same query as the swipe feed: one cache, read page by page (shared/feedQuery.ts).
  const feed = useFeed();
  const allItems = feed.data?.items ?? NO_ITEMS;
  // More pages on their way: «N товарів» says the server's total, a line says how far it is.
  const loadingMore = isFeedLoading(feed.data);
  // A new order on every visit (reload, coming back to /); fixed while the buyer is here.
  // Cards of a later page go after the ones already arranged, so the tiles on screen never
  // move while the rest of the catalogue arrives (state adjusted during render).
  // The brand page keeps the server order (see `items` below).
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
  const options = useMemo(() => brandOptions(allItems), [allItems]);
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
  // «Сортування» (?sort=, the same values as the search): «Вибір FULLA» keeps the order above.
  const sort = sortOf(searchParamsForView);
  const changeSort = useCallback(
    (next: ProductSort) => {
      setSearchParamsForSort((current) => withSort(current, next));
      onFiltersChange(false);
    },
    [setSearchParamsForSort, onFiltersChange],
  );
  // A chosen order is over the whole catalogue: until every page is in, the grid waits (the
  // cheapest of the first 120 cards are not the cheapest of all).
  const sortWaits = sort !== DEFAULT_SORT && loadingMore;
  // «Сторінка бренду»: exactly one brand, no other filter. It is decided before unknown
  // brands are dropped, so a brand that has no products shows its own empty page.
  const brandView = brandViewKey(searchParamsForView);
  const {
    filters,
    filterKey,
    activeCount,
    toRestore,
    toggleBrand,
    toggleCategory,
    toggleNearby,
    toggleSize,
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
    onChange: onFiltersChange,
  });
  const items = useMemo(
    () =>
      sortProducts(
        sortByStoreIn(
          // «Сторінка бренду» (also with a collection): the fixed server order, no shuffle.
          filterCatalog(
            brandView === null ? shuffled : allItems,
            filters,
            city,
          ),
          city,
        ),
        sort,
      ),
    // filterKey / cityKey stand for objects that are new on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shuffled, allItems, brandView, filterKey, cityKey, sort],
  );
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
        : allItems.filter((item) => brandKey(item.brandName) === brandView)
            .length,
    [allItems, brandView],
  );
  const brandLabel =
    brandView === null
      ? undefined
      : options.find((option) => option.key === brandView)?.label;

  // «Показати ще» counts within the filtered list; a filter change starts on the first page.
  // A new sort starts on the first page too.
  const pagingKey = `${filterKey}|${sort}`;
  const [paging, setPaging] = useState({
    filterKey: pagingKey,
    visible: CATALOG_PAGE_SIZE,
  });
  const visible =
    paging.filterKey === pagingKey ? paging.visible : CATALOG_PAGE_SIZE;
  const showMore = () =>
    setPaging({
      filterKey: pagingKey,
      visible: nextVisibleCount(visible, items.length),
    });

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
    if (action.kind === "back") void navigate(-1);
    else setProductParams(action.params, { replace: true });
  };
  const favoriteIds = useMemo(
    () => new Set(favorites.map((item) => item.id)),
    [favorites],
  );

  const [filtersOpen, dispatch] = useReducer(filterPanelReducer, false);
  const isDrawer = useMediaQuery(DRAWER_QUERY);
  const toggleRef = useRef<HTMLButtonElement>(null);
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

  const closeFilters = useCallback(() => {
    dispatch({ type: "close" });
    toggleRef.current?.focus();
  }, []);

  /** «Показати …» of the price group: the drawer closes, the laptop column stays. */
  const applyPrice = useCallback(
    (range: PriceRange) => {
      if (!applyPriceRange(range, isDrawer)) dispatch({ type: "close" });
      toggleRef.current?.focus({ preventScroll: true });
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
    const target = filtersOpen && !isDrawer ? catalogRef : toolbarRef;
    target.current?.scrollIntoView({
      block: "start",
      behavior: reduce ? "auto" : "smooth",
    });
    // Only a filter change scrolls; the panel state is read, not watched.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey]);

  // «MINT — FULLA» on a brand page; the previous title comes back when it is left.
  useEffect(() => {
    if (brandLabel === undefined) return;
    const previous = document.title;
    document.title = t.brandPageTitle(brandLabel);
    return () => {
      document.title = previous;
    };
  }, [brandLabel]);

  // Escape closes the panel wherever the focus is.
  useEffect(() => {
    if (!filtersOpen) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      dispatch({ type: "key", key: event.key });
      toggleRef.current?.focus();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [filtersOpen]);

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

  return (
    <div className={styles.page}>
      {brandView === null ? (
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

      {showBrandTiles({
        status: feed.status,
        activeFilters: activeCount,
        singleBrandView: brandView !== null,
        brandCount: options.length,
      }) && <BrandTiles options={feed.isPending ? null : options} />}

      <div ref={toolbarRefCallback} className={styles.toolbar}>
        <button
          ref={toggleRef}
          type="button"
          className={styles.filtersButton}
          aria-expanded={filtersOpen}
          aria-controls={PANEL_ID}
          onClick={() => dispatch({ type: "toggle" })}
        >
          <FiltersIcon />
          {t.filters}
          {activeCount > 0 && (
            <>
              <span className={styles.filtersBadge} aria-hidden="true">
                {activeCount}
              </span>
              <span className={styles.visuallyHidden}>
                {`, ${t.activeFilters(activeCount)}`}
              </span>
            </>
          )}
        </button>
        {brandView === null && (
          <h2 className={styles.title}>
            {/* One category chosen (the header's «Одяг» menu, ?category=): its name instead of
                «Усі товари», with «×» that clears it. */}
            {chosenCategory === null ? t.title : categoryLabels[chosenCategory]}
            {chosenCategory !== null && (
              <button
                type="button"
                className={styles.titleReset}
                aria-label={t.categoryReset(categoryLabels[chosenCategory])}
                title={t.categoryReset(categoryLabels[chosenCategory])}
                onClick={() => toggleCategory(chosenCategory)}
              >
                <CloseIcon />
              </button>
            )}
            {feed.isSuccess && (
              <span className={styles.count}>
                {t.count(
                  // Before every page is in, only the unfiltered total is known for sure.
                  loadingMore && activeCount === 0
                    ? (feed.data?.total ?? items.length)
                    : items.length,
                )}
              </span>
            )}
          </h2>
        )}
      </div>
      {loadingMore && (
        <p className={styles.loadingMore} role="status">
          {t.loadingMore(allItems.length, feed.data?.total ?? allItems.length)}
        </p>
      )}
      {!announceInPanel && announcement}
      {toRestore !== null && feed.isSuccess && (
        <RestoreFiltersButton
          label={restoreLabel(toRestore, options)}
          onRestore={restore}
        />
      )}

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
            activeCount={activeCount}
            onResetAll={resetAll}
            resultCount={items.length}
            announcement={announceInPanel ? announcement : null}
            sort={{ value: sort, onChange: changeSort }}
          />
        )}

        <CatalogResults
          favoritesLimit={limit}
          badgeFor={(card) => storeBadge(card, city)}
          // With a chosen order, the tiles wait for the whole catalogue (see sortWaits): the
          // loading tiles and «Завантажуємо каталог…» until every page is in.
          status={sortWaits ? "pending" : feed.status}
          items={sortWaits ? NO_ITEMS : items}
          visible={visible}
          // The brand page's heading already names its brand: no chip for it, only for its
          // chosen collection (ADR-0020), which ✕ clears.
          chips={
            !feed.isSuccess
              ? []
              : brandView === null
                ? filterChips(filters, options, city, collections)
                : filterChips(filters, options, city, collections).filter(
                    (chip) => chip.id === "collection",
                  )
          }
          emptyText={brandView === null ? undefined : t.brandPageEmpty}
          favoriteIds={favoriteIds}
          onRetry={() => void feed.refetch()}
          onShowMore={showMore}
          onRemoveChip={removeChip}
          // On a brand page «Скинути…» clears only the collection: the page stays.
          onResetAll={
            brandView === null ? resetAll : () => selectCollection(null)
          }
          onOpenProduct={openProduct}
        />
      </div>

      {/* The full card of ?product=<id> — the same modal as in «Вподобане», with the heart. */}
      <ProductModal
        product={openCard}
        onClose={closeProduct}
        heart={
          openCard === null
            ? undefined
            : {
                pressed: favoriteIds.has(openCard.id),
                label: t.favoriteLabel(openCard.name),
                onToggle: () => likeFromCatalog(openCard, limit),
              }
        }
      />
    </div>
  );
}

/** The brand key of a «Сторінка бренду» URL, or null for the ordinary catalogue. */
function brandViewKey(params: URLSearchParams): string | null {
  const raw = parseFilters(params);
  return isSingleBrandView(raw) ? (raw.brands[0] ?? null) : null;
}

interface BrandHeaderProps {
  /** Brand name as the catalogue spells it; undefined while loading or for an unknown brand. */
  label: string | undefined;
  /** Products of the brand; null while loading. */
  count: number | null;
}

/** Top of a brand page: «← Весь одяг», the small «Бренд», the name as h1 and the count. */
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
      {label !== undefined && (
        <>
          <p className={styles.brandKicker}>{t.brandPageKicker}</p>
          <div className={styles.brandTitleRow}>
            <h1 className={styles.brandTitle}>{label}</h1>
            {count !== null && (
              <span className={styles.count}>{t.count(count)}</span>
            )}
          </div>
        </>
      )}
    </header>
  );
}

interface CatalogResultsProps {
  status: "pending" | "error" | "success";
  /** Already filtered. */
  items: readonly FeedCard[];
  visible: number;
  /** Active filters: one chip per brand, one for the price range. */
  chips: readonly FilterChip[];
  favoriteIds: ReadonlySet<string>;
  onRetry: () => void;
  onShowMore: () => void;
  /** ✕ of a chip: removes only that filter. */
  onRemoveChip: (chipId: string) => void;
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

/** Hook-free list part of the page: filter chips, grid, empty states, «Показати ще». */
export function CatalogResults({
  status,
  items,
  visible,
  chips,
  favoriteIds,
  onRetry,
  onShowMore,
  onRemoveChip,
  onResetAll,
  emptyText = t.empty,
  onOpenProduct,
  favoritesLimit,
  badgeFor,
}: CatalogResultsProps) {
  const shown = items.slice(0, visible);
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

      {status === "success" && (
        <FilterChips
          chips={chips}
          onRemove={onRemoveChip}
          onResetAll={onResetAll}
        />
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

      {hasMore(visible, items.length) && (
        <div className={styles.more}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={onShowMore}
          >
            {t.showMore}
          </button>
        </div>
      )}
    </section>
  );
}
