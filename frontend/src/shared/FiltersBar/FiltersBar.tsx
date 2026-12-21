import { FiltersIcon } from "../icons";
import { filtersBarTexts as t } from "../messages";
import {
  FILTERS_BAR_ATTRIBUTE,
  FILTERS_BUTTON_ID,
  headerFilters,
  useHeaderFiltersState,
} from "../headerFilters";
import styles from "./FiltersBar.module.css";

interface FiltersBarViewProps {
  panelId: string;
  /** Active filters of the page: «Фільтри · N» (no N at 0). */
  count: number;
  open: boolean;
  onToggle: () => void;
  className?: string;
}

/**
 * The row over a page's content (the catalogue, /search, /feed): only «Фільтри» with N in a gold
 * circle (a transparent pill with a gold frame, at the right of the content),
 * which opens and closes the page's filter panel (a disclosure: aria-expanded / aria-controls;
 * the focus comes back here when the panel closes). Size, colour, price and brand are groups
 * of that panel. Hook-free, for the tests.
 */
export function FiltersBarView({
  panelId,
  count,
  open,
  onToggle,
  className,
}: FiltersBarViewProps) {
  const rootProps = { [FILTERS_BAR_ATTRIBUTE]: "" };
  return (
    <div
      {...rootProps}
      role="group"
      aria-label={t.label}
      className={
        className === undefined ? styles.bar : `${styles.bar} ${className}`
      }
    >
      <button
        id={FILTERS_BUTTON_ID}
        type="button"
        className={styles.chip}
        data-active=""
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={
          count > 0 ? `${t.filters}, ${t.activeFilters(count)}` : t.filters
        }
        onClick={onToggle}
      >
        <FiltersIcon className={styles.icon} />
        <span>{t.filters}</span>
        {/* The number is in the button's aria-label; here only seen. */}
        {count > 0 && (
          <span
            className={styles.badge}
            aria-hidden="true"
            data-filters-count=""
          >
            {count}
          </span>
        )}
      </button>
    </div>
  );
}

interface FiltersBarProps {
  /** The id the page gives its FilterPanel (and to useHeaderFilters). */
  panelId: string;
  count: number;
  className?: string;
}

/** The row with the store's open state (shared/headerFilters.ts). */
export function FiltersBar({ panelId, count, className }: FiltersBarProps) {
  const { open, panelId: owner } = useHeaderFiltersState();
  return (
    <FiltersBarView
      panelId={panelId}
      count={count}
      open={open && owner === panelId}
      onToggle={headerFilters.toggle}
      className={className}
    />
  );
}
