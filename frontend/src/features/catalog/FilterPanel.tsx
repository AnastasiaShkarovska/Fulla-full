import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  BanknotesIcon,
  CloseIcon,
  PaletteIcon,
  PercentIcon,
  PinIcon,
  RulerIcon,
  SeasonIcon,
  TagIcon,
} from "../../shared/icons";
import {
  catalogMenuTexts,
  catalogTexts as t,
  colorLabels,
} from "../../shared/messages";
import {
  hasPriceRange,
  type BrandOption,
  type ColorOption,
  type PriceRange,
  type SizeOption,
} from "./catalog";
import { COLOR_SWATCHES, type ColorKey } from "../../shared/colors";
import { ColorFilter } from "./ColorFilter";
import { SeasonFilter } from "./SeasonFilter";
import type { SeasonOption } from "../../shared/seasons";
import type { Season } from "../feed/feedRules";
import { SizeFilter } from "./SizeFilter";
import { BrandFilter } from "./BrandFilter";
import { FilterGroup } from "./FilterGroup";
import { PriceFilter } from "./PriceFilter";
import { AppliedFilters } from "./AppliedFilters";
import { chosenLabels, listSummary, priceSummary } from "./filterSummary";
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
  /** The side the drawer comes from: the side of the page's «Фільтри» (/feed: left). */
  side?: "left" | "right";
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
   * «Сезон»: four checkboxes with their counts under the other filters (null while loading),
   * «· зараз» after `current`. Omitted: no «Сезон» group. Always collapsed when the panel opens.
   */
  season?: {
    options: readonly SeasonOption[] | null;
    selected: readonly Season[];
    current: Season;
    onToggle: (key: Season) => void;
  } | null;
  /**
   * The switch card under the sections: «Магазин у Києві» (?nearby=1; null / omitted while
   * «Уся Україна» is chosen in the header) or, on the search, «Зі знижкою» (icon "sale").
   */
  nearby?: {
    label: string;
    on: boolean;
    onToggle: () => void;
    icon?: "pin" | "sale";
  } | null;
  /** «Скинути» at the bottom: every filter off; the panel stays open. */
  onResetAll: () => void;
  /** Products that pass the filters now: «Показати N товарів». */
  resultCount: number;
  /** The count is still being worked out (the search asks the server): «Показати…» + spinner. */
  resultsPending?: boolean;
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
   * The applied filters as chips with ✕ under the panel's heading (every page with filters),
   * and their number in it: «ФІЛЬТРИ · 3». Nothing while no filter is applied.
   */
  applied: {
    chips: readonly FilterChip[];
    onRemove: (chipId: string) => void;
  };
}

/** The panel's sections, each a card with an icon (variant C «картки з іконками»). */
const SECTION_ICONS = {
  size: <RulerIcon />,
  price: <BanknotesIcon />,
  brand: <TagIcon />,
  color: <PaletteIcon />,
  season: <SeasonIcon />,
} as const;

/**
 * Filter panel of the catalogue, the search and the swipe feed: a light cream panel with a
 * white card per section (Розмір, Ціна, Бренд, Колір), the «Магазин у …» switch card and a
 * bar at the bottom with «Скинути» and «Показати N товарів». Every section is collapsed
 * on every opening, one with a choice too (its heading shows «Розмір · 2»); several may be
 * open at once. Every group
 * works on the URL: ?category=, ?size=, ?minPrice=A&maxPrice=B, ?brand=, ?color= (ADR-0019;
 * the search page: the same values, filtered on the server).
 */
export function FilterPanel({
  id,
  isDrawer,
  side = "right",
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
  season = null,
  nearby = null,
  onResetAll,
  resultCount,
  resultsPending = false,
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
      'button:not(:disabled), input, [role="slider"]',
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

  const priceChosen = hasPriceRange(appliedPrice);
  const sortChosen =
    sort !== null &&
    sort.value !== null &&
    (sort.noneLabel !== undefined || sort.value !== DEFAULT_SORT);

  const sizeSummary = listSummary(chosenLabels(selectedSizes, sizeOptions));
  const brandSummary = listSummary(chosenLabels(selectedBrands, brandOptions));
  const colorSummary = color === null ? null : colorSummaryOf(color);
  const appliedCount = applied.chips.length;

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
        data-side={side}
        onKeyDown={onKeyDown}
      >
        <div className={styles.panelHeader}>
          <h2 id={`${id}-title`} className={styles.panelTitle}>
            {t.filters}
            {appliedCount > 0 && (
              <span className={styles.panelCount}>
                {" "}
                {t.brandSelected(appliedCount)}
              </span>
            )}
          </h2>
          <button
            ref={closeRef}
            type="button"
            className={styles.panelClose}
            aria-label={t.filtersClose}
            title={t.filtersClose}
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </div>

        <div className={styles.panelBody}>
          <AppliedFilters
            id={id}
            chips={applied.chips}
            onRemove={applied.onRemove}
          />
          {t.filterGroups.map((group, index) =>
            group === t.priceGroup ? (
              <FilterGroup
                key={group}
                id={`${id}-price`}
                title={group}
                icon={SECTION_ICONS.price}
                summary={priceSummary(appliedPrice)}
                empty={t.summaryAnyFeminine}
                count={(priceChosen ? 1 : 0) + (sortChosen ? 1 : 0)}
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
                  icon={SECTION_ICONS.brand}
                  summary={brandSummary}
                  empty={t.summaryAll}
                  count={selectedBrands.length}
                >
                  <BrandFilter
                    id={`${id}-brand`}
                    options={brandOptions}
                    selected={selectedBrands}
                    onToggle={onToggleBrand}
                    expanded={brandsExpanded}
                    onToggleExpanded={() =>
                      setBrandsExpanded((value) => !value)
                    }
                  />
                </FilterGroup>
              )
            ) : group === t.sizeGroup ? (
              <FilterGroup
                key={group}
                id={`${id}-size`}
                title={group}
                icon={SECTION_ICONS.size}
                summary={sizeSummary}
                empty={t.summaryAnyMasculine}
                count={selectedSizes.length}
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
                  icon={SECTION_ICONS.color}
                  summary={colorSummary}
                  empty={t.summaryAnyMasculine}
                  count={color.selected.length}
                >
                  <ColorFilter
                    id={`${id}-color`}
                    options={color.options}
                    selected={color.selected}
                    onToggle={color.onToggle}
                    expanded={colorsExpanded}
                    onToggleExpanded={() =>
                      setColorsExpanded((value) => !value)
                    }
                  />
                </FilterGroup>
              )
            ) : group === t.seasonGroup ? (
              season === null ? null : (
                <FilterGroup
                  key={group}
                  id={`${id}-season`}
                  title={group}
                  icon={SECTION_ICONS.season}
                  summary={seasonSummaryOf(season.selected)}
                  empty={t.summaryAll}
                  count={season.selected.length}
                >
                  <SeasonFilter
                    id={`${id}-season`}
                    options={season.options}
                    selected={season.selected}
                    current={season.current}
                    onToggle={season.onToggle}
                  />
                </FilterGroup>
              )
            ) : (
              <FilterGroup
                key={group}
                id={`${id}-group-${index}`}
                title={group}
                icon={null}
                summary={null}
                empty=""
              >
                <p className={styles.groupSoon}>{t.soon}</p>
              </FilterGroup>
            ),
          )}
          {extraGroups}
          {nearby !== null && (
            <div
              className={`${styles.group} ${styles.nearbyCard}`}
              data-active={nearby.on ? "" : undefined}
            >
              <button
                type="button"
                role="switch"
                aria-checked={nearby.on}
                className={styles.nearbySwitch}
                onClick={nearby.onToggle}
              >
                <span className={styles.groupIcon} aria-hidden="true">
                  {nearby.icon === "sale" ? <PercentIcon /> : <PinIcon />}
                </span>
                <span className={styles.nearbyLabel}>{nearby.label}</span>
                <span className={styles.nearbyTrack} aria-hidden="true">
                  <span className={styles.nearbyThumb} />
                </span>
              </button>
            </div>
          )}
          {announcement}
        </div>

        <FilterPanelFooter
          resultCount={resultCount}
          resultsPending={resultsPending}
          onReset={onResetAll}
          onShow={onClose}
        />
      </aside>
    </>
  );
}

/**
 * The bar at the bottom of the panel (hook-free, for the tests): «Скинути» (1/3) turns every
 * filter off and leaves the panel open; «Показати N товарів» (2/3) closes it — «Показати…» with
 * a spinner while the count is still being worked out. Stuck to the bottom on every size; the
 * sections scroll between it and the heading.
 */
export function FilterPanelFooter({
  resultCount,
  resultsPending,
  onReset,
  onShow,
}: {
  resultCount: number;
  resultsPending: boolean;
  onReset: () => void;
  onShow: () => void;
}) {
  return (
    <div className={styles.panelFooter}>
      <button type="button" className={styles.resetButton} onClick={onReset}>
        {t.resetFilters}
      </button>
      <button
        type="button"
        className={styles.showResultsButton}
        aria-busy={resultsPending || undefined}
        onClick={onShow}
      >
        {resultsPending ? (
          <>
            <span className={styles.spinner} aria-hidden="true" />
            {t.showResultsPending}
          </>
        ) : (
          t.showResults(resultCount)
        )}
      </button>
    </div>
  );
}

/** «Зима» / «Зима, Літо»; null with none chosen. */
function seasonSummaryOf(selected: readonly Season[]): string | null {
  return selected.length === 0
    ? null
    : selected.map((key) => catalogMenuTexts.seasonNames[key]).join(", ");
}

/** «Бежевий» with its dot; «Бежевий +1» with more colours chosen; null with none. */
function colorSummaryOf(color: { selected: readonly ColorKey[] }): ReactNode {
  const first = color.selected[0];
  if (first === undefined) return null;
  const name = colorLabels[first];
  const rest = color.selected.length - 1;
  return (
    <span className={styles.summaryColor}>
      <span
        className={styles.summaryDot}
        data-color={first}
        style={{ background: COLOR_SWATCHES[first] }}
        aria-hidden="true"
      />
      {rest > 0 ? `${name} ${t.summaryMore(rest)}` : name}
    </span>
  );
}
