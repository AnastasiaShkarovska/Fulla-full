import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { CloseIcon } from "../../shared/icons";
import { catalogTexts as t } from "../../shared/messages";
import {
  formatPriceRange,
  hasPriceRange,
  type BrandOption,
  type ColorOption,
  type PriceRange,
  type SizeOption,
} from "./catalog";
import type { ColorKey } from "../../shared/colors";
import { ColorFilter } from "./ColorFilter";
import { SizeFilter } from "./SizeFilter";
import { BrandFilter } from "./BrandFilter";
import { FilterGroup } from "./FilterGroup";
import { PriceFilter } from "./PriceFilter";
import { AppliedFilters } from "./AppliedFilters";
import type { FilterChip } from "./catalog";
import { DEFAULT_SORT, type ResultsSort } from "../../shared/productSort";
import { SortSelect } from "../../shared/SortSelect/SortSelect";
import styles from "./CatalogPage.module.css";

interface FilterPanelProps {
  id: string;
  /**
   * A drawer over the page (catalogue below --bp-desktop, /feed on every size) or a column
   * beside the grid (catalogue on a laptop).
   */
  isDrawer: boolean;
  onClose: () => void;
  /** The price range applied in the URL (?minPrice=&maxPrice=). */
  appliedPrice: PriceRange;
  onApplyPrice: (range: PriceRange) => void;
  onResetPrice: () => void;
  /** Brands of the catalogue; null while loading. With none, the group is not shown. */
  brandOptions: readonly BrandOption[] | null;
  selectedBrands: readonly string[];
  onToggleBrand: (key: string) => void;
  /** Sizes in stock (sizeOptions); null while loading. */
  sizeOptions: readonly SizeOption[] | null;
  selectedSizes: readonly string[];
  onToggleSize: (key: string) => void;
  /**
   * «Колір»: the colours with cards under the other filters (colorOptions); null while loading.
   * Omitted: no «Колір» group.
   */
  color?: {
    options: readonly ColorOption[] | null;
    selected: readonly ColorKey[];
    onToggle: (key: ColorKey) => void;
  } | null;
  /**
   * «Лише бренди з магазином у моєму місті» (?nearby=1). null / omitted while «Уся Україна» is
   * chosen in the header: the switch is not shown.
   */
  nearby?: { label: string; on: boolean; onToggle: () => void } | null;
  /** «Скинути все» of «Застосовані фільтри». */
  onResetAll: () => void;
  /** Products that pass the filters now: the drawer's «Показати N товарів». */
  resultCount: number;
  /** «Знайдено N товарів» after a change; inside the dialog so screen readers hear it. */
  announcement: ReactNode;
  /** More groups after the catalogue's own. */
  extraGroups?: ReactNode;
  /**
   * «Сортування» under the price slider (the catalogue and the search; not the swipe feed,
   * whose order is the deck's). The value is ?sort=, shared with the search's list; null and
   * `noneLabel` only in the catalogue (no order chosen: its random order).
   */
  sort?: {
    value: ResultsSort | null;
    /** A method: the catalogue's handler of ProductSort fits (it offers no «discount»). */
    onChange(sort: ResultsSort | null): void;
    noneLabel?: string;
    /** The orders offered (the search adds «Найбільша знижка»); the catalogue's by default. */
    sorts?: readonly ResultsSort[];
  } | null;
  /**
   * «Застосовані фільтри» at the top of the panel, on every page with filters (the catalogue,
   * a brand or category page, the search, the swipe feed — none shows chips on the screen): the
   * chips with ✕, «Скинути все» under them (it calls `onResetAll`) and a thin line. Nothing
   * while no filter is applied.
   */
  applied: {
    chips: readonly FilterChip[];
    onRemove: (chipId: string) => void;
  };
}

/**
 * Filter groups of the catalogue, all collapsed behind «+» (a group with an active filter
 * opens expanded). Every group works on the client over the full list of GET /api/feed (all
 * published cards in one response), kept in the URL: ?category=<key>&category=<key2>
 * (ADR-0019), ?size=, ?minPrice=A&maxPrice=B, ?brand=<key>&brand=<key2> and
 * ?color=<key>&color=<key2> (the search page: the same values, filtered on the server).
 */
export function FilterPanel({
  id,
  isDrawer,
  onClose,
  appliedPrice,
  onApplyPrice,
  onResetPrice,
  brandOptions,
  selectedBrands,
  onToggleBrand,
  sizeOptions,
  selectedSizes,
  onToggleSize,
  color = null,
  nearby = null,
  onResetAll,
  resultCount,
  announcement,
  extraGroups = null,
  sort = null,
  applied,
}: FilterPanelProps) {
  const panelRef = useRef<HTMLElement>(null);
  // «Показати всі» in «Бренд»: on a laptop the column then stops being sticky (CSS, by
  // data-expanded); the panel unmounts on close, so the next opening starts collapsed again.
  const [brandsExpanded, setBrandsExpanded] = useState(false);
  // «Інші розміри» in «Розмір»: collapsed on every opening, like «Показати всі».
  const [sizesExpanded, setSizesExpanded] = useState(false);
  // «Більше кольорів» in «Колір»: collapsed on every opening, like «Інші розміри».
  const [colorsExpanded, setColorsExpanded] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  // Keyboard users land in the panel when it opens.
  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  // The drawer covers the page: the page behind it does not scroll.
  useEffect(() => {
    if (!isDrawer) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [isDrawer]);

  /** In the drawer, Tab cycles inside the panel, so focus never goes behind the backdrop. */
  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (!isDrawer || event.key !== "Tab" || panelRef.current === null) return;
    const focusable = panelRef.current.querySelectorAll<HTMLElement>(
      'button, input, [role="slider"]',
    );
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (first === undefined || last === undefined) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <>
      {isDrawer && (
        <div className={styles.backdrop} aria-hidden="true" onClick={onClose} />
      )}
      <aside
        ref={panelRef}
        id={id}
        className={styles.panel}
        aria-labelledby={`${id}-title`}
        role={isDrawer ? "dialog" : undefined}
        aria-modal={isDrawer ? true : undefined}
        data-expanded={brandsExpanded}
        // CSS lays the panel out by this, not by the window: /feed keeps the drawer on a laptop.
        data-layout={isDrawer ? "drawer" : "column"}
        onKeyDown={onKeyDown}
      >
        <div className={styles.panelHeader}>
          <h2 id={`${id}-title`} className={styles.panelTitle}>
            {t.filters}
          </h2>
          <button
            ref={closeRef}
            type="button"
            className={styles.iconButton}
            aria-label={t.filtersClose}
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </div>
        <AppliedFilters
          id={id}
          chips={applied.chips}
          onRemove={applied.onRemove}
          onResetAll={onResetAll}
        />
        {t.filterGroups.map((group, index) =>
          group === t.priceGroup ? (
            <FilterGroup
              key={group}
              id={`${id}-price`}
              title={group}
              summary={formatPriceRange(appliedPrice)}
              initialOpen={
                hasPriceRange(appliedPrice) ||
                (sort !== null &&
                  sort.value !== null &&
                  (sort.noneLabel !== undefined || sort.value !== DEFAULT_SORT))
              }
            >
              <PriceFilter
                key={`${appliedPrice.min}-${appliedPrice.max}`}
                id={`${id}-price`}
                applied={appliedPrice}
                onApply={onApplyPrice}
                onReset={onResetPrice}
              />
              {sort !== null && (
                <SortSelect
                  value={sort.value}
                  onChange={sort.onChange}
                  noneLabel={sort.noneLabel}
                  sorts={sort.sorts}
                />
              )}
            </FilterGroup>
          ) : group === t.brandGroup ? (
            brandOptions !== null && brandOptions.length === 0 ? null : (
              <FilterGroup
                key={group}
                id={`${id}-brand`}
                title={group}
                summary={
                  selectedBrands.length > 0
                    ? t.brandSelected(selectedBrands.length)
                    : undefined
                }
                initialOpen={selectedBrands.length > 0}
              >
                <BrandFilter
                  id={`${id}-brand`}
                  options={brandOptions}
                  selected={selectedBrands}
                  onToggle={onToggleBrand}
                  expanded={brandsExpanded}
                  onToggleExpanded={() => setBrandsExpanded((value) => !value)}
                />
              </FilterGroup>
            )
          ) : group === t.sizeGroup ? (
            <FilterGroup
              key={group}
              id={`${id}-size`}
              title={group}
              summary={
                selectedSizes.length > 0
                  ? t.brandSelected(selectedSizes.length)
                  : undefined
              }
              initialOpen={selectedSizes.length > 0}
            >
              <SizeFilter
                id={`${id}-size`}
                options={sizeOptions}
                selected={selectedSizes}
                onToggle={onToggleSize}
                expanded={sizesExpanded}
                onToggleExpanded={() => setSizesExpanded((value) => !value)}
              />
            </FilterGroup>
          ) : group === t.colorGroup ? (
            color === null ? null : (
              <FilterGroup
                key={group}
                id={`${id}-color`}
                title={group}
                summary={
                  color.selected.length > 0
                    ? t.brandSelected(color.selected.length)
                    : undefined
                }
                initialOpen={color.selected.length > 0}
              >
                <ColorFilter
                  id={`${id}-color`}
                  options={color.options}
                  selected={color.selected}
                  onToggle={color.onToggle}
                  expanded={colorsExpanded}
                  onToggleExpanded={() => setColorsExpanded((value) => !value)}
                />
              </FilterGroup>
            )
          ) : (
            <FilterGroup key={group} id={`${id}-group-${index}`} title={group}>
              <p className={styles.groupSoon}>{t.soon}</p>
            </FilterGroup>
          ),
        )}
        {extraGroups}
        {/* Last, under every group and before «Показати»: the same thin line over it. */}
        {nearby !== null && (
          <div className={styles.nearbyRow}>
            <button
              type="button"
              role="switch"
              aria-checked={nearby.on}
              className={styles.nearbySwitch}
              onClick={nearby.onToggle}
            >
              <span className={styles.nearbyTrack} aria-hidden="true">
                <span className={styles.nearbyThumb} />
              </span>
              <span className={styles.nearbyLabel}>{nearby.label}</span>
            </button>
          </div>
        )}
        {announcement}
        {/* Sticky at the bottom on every size; the groups scroll between it and the header. */}
        <div className={styles.panelFooter}>
          <button
            type="button"
            className={styles.showResultsButton}
            onClick={onClose}
          >
            {t.showResults(resultCount)}
          </button>
        </div>
      </aside>
    </>
  );
}
